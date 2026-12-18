-- Partners · Contabilidade: lançamentos MANUAIS editáveis/excluíveis (inclusive em lote), automáticos travados, regras automáticas completas · APLICADA em produção em 18/12/2026 com o OK do Yuri.
-- Aplicar só em branch/local e, em produção, só com OK explícito do Yuri. Reversão: supabase/rollback/20261217_contabil_manuais_reverter.sql.
-- Teste local: scripts/partners-local/contabil-run.sh. Documentação: docs/agente/partners/contabil-regras-automaticas.md.
--
-- PROBLEMA (lido em produção): a tela Movimentações mostra "Excluir" em toda linha rotulada "Lançamento" (source 'manual:' ou 'bank:', 982 linhas, nenhuma com source nulo),
--   mas partner_acct_entry_delete só apaga source nulo, então falha. Lançamentos de sistema são regenerados por _acct_sync (sempre voltariam).
-- DEFINIÇÃO (decisão do Maestro, reversível): MANUAL = source nulo OU source começando por 'manual:' (_acct_is_manual). Só estes são editáveis e excluíveis.
--   'bank:' (conciliação do extrato) fica TRAVADO: apagar deixaria a linha do extrato conciliada sem lançamento; o caminho é desfazer a conciliação.
--   Qualquer outro prefixo (op, sub, red, jur, val, pay, comop, comsub, escr) é automático e travado.
-- O QUE MUDA
--   1) Internas (só service_role): _acct_is_manual, _acct_origin, _acct_closed_until, _acct_entry_refusal, _acct_rule_catalog.
--   2) RPCs (authenticated, _partner() + can_sign, igual ao que a tela já exige para lançar movimentação):
--        partner_acct_entry_update(p jsonb)                  edita data, histórico e/ou linhas de UM lançamento manual (partida dobrada, contas analíticas ativas do fundo, sem data futura)
--        partner_acct_entries_delete(p_ids uuid[], p_strict) exclui até 200 manuais numa transação; devolve {deleted, refused:[{id, reason}]}; p_strict = tudo ou nada
--        partner_acct_entry_delete(p_id uuid)                 (substitui a de produção) mesmo critério, um lançamento; erro por código
--        partner_acct_rule_catalog()                          catálogo único dos tipos de regra (o que a tela "Regras de Lançamento" deve listar)
--      Códigos de erro estáveis: cannot_sign, forbidden/mfa_required (de _partner), empty_ids, too_many_ids, invalid_input, invalid_account, unbalanced, future_date,
--        not_found, entry_locked, period_closed, batch_refused (strict), concurrent_change. Auditoria em funder_changes: acct_entry_updated, acct_entries_deleted (com as linhas apagadas).
--      Período fechado: se existir funders.acct_closed_until (HOJE NÃO SE SABE se existe), lançamentos até essa data não são alterados nem apagados (_acct_closed_until devolve nulo se a coluna não existir).
--   3) partner_acct_entry_list ganha 'editable' (boolean), 'origin' ('manual'|'bank'|'auto'), 'src' (prefixo do source) e 'ref' (id depois do prefixo) por patch exato; 'kind' NÃO muda.
--   4) _acct_post (7 args) por patch exato: source 'jur:' usa a regra 'juros'; pagamento de juros na Tesouraria usa 'pg_juros' (se não houver regra pg_juros, continua na 'pg_resgate').
--      PADRÃO = COMPORTAMENTO ATUAL: sem regra cadastrada nada muda; nenhum lançamento já gravado é alterado por esta migração (o próximo _acct_sync só regrava se o fundo cadastrar uma regra nova).
-- NÃO FEITO DE PROPÓSITO (precisa de decisão contábil do Yuri ou de leitura de produção): tarifa de pagamento, estorno, recebimento do sacado, apropriação do deságio, juros de nota comercial,
--   fatura da Lottus. Constam no catálogo com emitted = false e a pergunta em 'pending'. Ver o documento.
-- PRÉ-CONDIÇÃO NÃO VERIFICÁVEL AQUI: partner_acct_rules_save de produção pode validar tx_type por lista; o bloco 0 aborta se achar lista (nesse caso o Maestro precisa ler o corpo e acrescentar 'juros' e 'pg_juros').
-- Sem BEGIN/COMMIT. Não idempotente (falha no bloco 0 se já aplicada).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text; v_def text;
begin
  if to_regprocedure('public.partner_acct_entries_delete(uuid[],boolean)') is not null or to_regprocedure('public._acct_is_manual(text)') is not null then
    raise exception 'pre_check: migração já aplicada?';
  end if;
  foreach v_fn in array array['public._partner()', 'public._today_br()', 'public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)', 'public._acct_event_jsonb(uuid,uuid,numeric,uuid)',
      'public.partner_acct_entry_list(integer)', 'public.partner_acct_entry_save(jsonb)', 'public.partner_acct_entry_delete(uuid)', 'public.partner_acct_rules_save(jsonb)', 'public.partner_acct_rules()', 'public._acct_sync(uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['acct_entries.id', 'acct_entries.funder_id', 'acct_entries.entry_date', 'acct_entries.history', 'acct_entries.source', 'acct_entries.sig', 'acct_entries.event_id',
      'acct_lines.id', 'acct_lines.entry_id', 'acct_lines.account_id', 'acct_lines.debit', 'acct_lines.credit', 'acct_accounts.id', 'acct_accounts.funder_id', 'acct_accounts.kind', 'acct_accounts.active',
      'funder_changes.funder_id', 'funder_changes.member_id', 'funder_changes.action', 'funder_changes.details', 'funder_members.can_sign', 'debenture_redemptions.id', 'debenture_redemptions.kind',
      'fund_payments.ref_id', 'fund_payments.kind', 'acct_rules.tx_type'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  -- partner_acct_entry_delete precisa ter a forma que a tela chama: (p_id uuid) returns jsonb (create or replace não troca nome de parâmetro nem tipo de retorno)
  if not exists (select 1 from pg_proc where oid = 'public.partner_acct_entry_delete(uuid)'::regprocedure and prorettype = 'jsonb'::regtype and proargnames = array['p_id']) then
    raise exception 'pre_check: partner_acct_entry_delete não é (p_id uuid) returns jsonb';
  end if;
  -- o acesso à tabela de lançamentos não pode ser por escrita direta de authenticated (a escrita é só por RPC)
  if has_table_privilege('authenticated', 'public.acct_entries', 'delete') or has_table_privilege('authenticated', 'public.acct_lines', 'delete') then
    raise exception 'pre_check: authenticated tem DELETE direto em acct_entries/acct_lines (revisar antes)';
  end if;
  -- se a validação de partner_acct_rules_save usa lista fixa de tipos, 'juros' e 'pg_juros' seriam recusados
  v_def := pg_get_functiondef('public.partner_acct_rules_save(jsonb)'::regprocedure);
  if v_def ~* 'tx_type\s*(not\s+)?(in\s*\(|=\s*any)' or v_def ~* 'integralizacao' then
    raise exception 'pre_check: partner_acct_rules_save parece validar tx_type por lista; ler o corpo e acrescentar juros e pg_juros antes de aplicar';
  end if;
  raise notice 'GUARDE antes de aplicar (rollback): pg_get_functiondef de partner_acct_entry_delete, _acct_post(7 args) e partner_acct_entry_list.';
end $$;

-- 1) Internas -----------------------------------------------------------------------------------------------------------------------------------
create function public._acct_is_manual(p_source text) returns boolean language sql immutable set search_path to ''
as $$ select p_source is null or p_source ~ '^manual:' $$;

create function public._acct_origin(p_source text) returns text language sql immutable set search_path to ''
as $$ select case when p_source is null or p_source ~ '^manual:' then 'manual' when p_source ~ '^bank:' then 'bank' else 'auto' end $$;

-- fechamento de período: só vale se a coluna existir (hoje não é conhecida); quando existir, lançamentos até essa data ficam congelados
create function public._acct_closed_until(p_funder uuid) returns date language sql stable security definer set search_path to ''
as $$ select nullif(to_jsonb(f) ->> 'acct_closed_until', '')::date from public.funders f where f.id = p_funder $$;

-- por que este lançamento não pode ser alterado/apagado (nulo = pode). p_date: nova data, se for edição.
create function public._acct_entry_refusal(p_funder uuid, p_id uuid, p_date date default null) returns text
 language plpgsql stable security definer set search_path to ''
as $function$
declare e record; v_cu date;
begin
  select id, source, entry_date into e from public.acct_entries where id = p_id and funder_id = p_funder;
  if not found then return 'not_found'; end if;
  if not public._acct_is_manual(e.source) then return 'entry_locked'; end if;
  v_cu := public._acct_closed_until(p_funder);
  if v_cu is not null and (e.entry_date <= v_cu or (p_date is not null and p_date <= v_cu)) then return 'period_closed'; end if;
  return null;
end $function$;

-- catálogo ÚNICO dos tipos de regra (a tela deve listar isto, não uma lista própria). emitted = o motor gera lançamento para o tipo hoje.
create function public._acct_rule_catalog() returns jsonb language sql immutable set search_path to ''
as $cat$
  select jsonb_build_array(
    jsonb_build_object('key','integralizacao','label','Integralização recebida','base','valor integralizado','group','Debêntures','emitted',true,'default','D Banco / C Debêntures da integralização'),
    jsonb_build_object('key','comissao_integralizacao','label','Comissão de originação (integralização)','base','comissão provisionada','group','Debêntures','emitted',true,'default','D Despesa de comissão / C Comissões a pagar'),
    jsonb_build_object('key','valorizacao','label','Valorização de debêntures','base','valorização positiva do período','group','Debêntures','emitted',true,'default','D Despesa de valorização / C Debêntures (a série pode ter evento próprio, que vale mais que a regra)'),
    jsonb_build_object('key','resgate','label','Resgate de debêntures','base','valor bruto do resgate','group','Debêntures','emitted',true,'default','D Debêntures por aporte e Despesa de rendimento / C IR retido / C IOF retido / C Resgates a pagar'),
    jsonb_build_object('key','juros','label','Pagamento de juros de debêntures','base','rendimento bruto pago','group','Debêntures','emitted',true,'default','D Debêntures por aporte / C IR retido / C IOF retido / C Resgates a pagar'),
    jsonb_build_object('key','operacao','label','Operação paga ao cedente','base','valor de face','group','Operações','emitted',true,'default','D Direitos creditórios a vencer (por instrumento) / C Banco (líquido) / C Rendimento a apropriar'),
    jsonb_build_object('key','comissao_operacao','label','Comissão de originação (operação)','base','comissão provisionada','group','Operações','emitted',true,'default','D Despesa de comissão / C Comissões a pagar'),
    jsonb_build_object('key','escrituracao','label','Custo de escrituração','base','custo provisionado','group','Operações','emitted',true,'default','D Despesa de escrituração / C Fornecedores'),
    jsonb_build_object('key','pg_comissao_integralizacao','label','Pagamento de comissão (integralização)','base','valor pago','group','Tesouraria','emitted',true,'default','D Comissões a pagar / C Banco'),
    jsonb_build_object('key','pg_comissao_operacao','label','Pagamento de comissão (operação)','base','valor pago','group','Tesouraria','emitted',true,'default','D Comissões a pagar / C Banco'),
    jsonb_build_object('key','pg_resgate','label','Pagamento de resgate','base','valor pago','group','Tesouraria','emitted',true,'default','D Resgates a pagar / C Banco'),
    jsonb_build_object('key','pg_juros','label','Pagamento de juros','base','valor pago','group','Tesouraria','emitted',true,'default','Sem esta regra vale a de Pagamento de resgate (D Resgates a pagar / C Banco)'),
    jsonb_build_object('key','pg_escrituracao','label','Pagamento de escrituração','base','valor pago','group','Tesouraria','emitted',true,'default','D Fornecedores / C Banco'),
    jsonb_build_object('key','pg_avulso','label','Movimentação avulsa sem evento','base','valor da movimentação','group','Tesouraria','emitted',true,'default','Saída: D conta escolhida (ou Despesas diversas) / C Banco. Entrada: D Banco / C conta escolhida (ou A classificar)'),
    jsonb_build_object('key','tarifa_pagamento','label','Tarifa de pagamento (Pix/TED)','base','tarifa informada no pagamento','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','Qual conta de despesa bancária? A tarifa entra por este lançamento ou pelo extrato (para não duplicar)?'),
    jsonb_build_object('key','estorno_operacao','label','Estorno de operação','base','valor de face','group','Operações','emitted',false,'default','Não gera lançamento: ao estornar, o lançamento da operação simplesmente some','pending','O estorno deve aparecer como lançamento de reversão (com data) em vez de sumir?'),
    jsonb_build_object('key','recebimento_sacado','label','Recebimento do sacado (liquidação)','base','valor recebido','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Quais contas na liquidação do título (baixa dos direitos creditórios, banco, rendimento)? Vale também para recompra?'),
    jsonb_build_object('key','apropriacao_operacao','label','Apropriação do rendimento de operações','base','rendimento do período','group','Operações','emitted',false,'default','Não gera lançamento: o Rendimento a apropriar não é reconhecido ao longo do tempo','pending','Reconhecer a receita por competência? Periodicidade e contas.'),
    jsonb_build_object('key','juros_nota_comercial','label','Juros de nota comercial','base','juros do período','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Como contabilizar os juros da nota comercial (provisão e pagamento)?'),
    jsonb_build_object('key','fatura_lottus','label','Fatura da Lottus ao fundo','base','valor da fatura','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','A fatura da Lottus entra na contabilidade do fundo? Conta de despesa e momento (emissão ou pagamento).'));
$cat$;

revoke all on function public._acct_is_manual(text), public._acct_origin(text), public._acct_closed_until(uuid), public._acct_entry_refusal(uuid, uuid, date), public._acct_rule_catalog() from public, anon, authenticated;
grant execute on function public._acct_is_manual(text), public._acct_origin(text), public._acct_closed_until(uuid), public._acct_entry_refusal(uuid, uuid, date), public._acct_rule_catalog() to service_role;

-- 2) RPCs ----------------------------------------------------------------------------------------------------------------------------------------
create function public.partner_acct_rule_catalog() returns jsonb
 language plpgsql stable security definer set search_path to ''
as $function$
declare m public.funder_members := public._partner();
begin
  return public._acct_rule_catalog();
end $function$;

create function public.partner_acct_entry_update(p jsonb) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare m public.funder_members := public._partner(); e public.acct_entries; v_id uuid; v_date date; v_hist text; v_why text; l jsonb; v_n int := 0; v_d numeric := 0; v_c numeric := 0; v_dd numeric; v_cc numeric;
  v_lines jsonb; v_sig text; v_before jsonb; v_tot numeric;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or coalesce(p->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_input'; end if;
  v_id := (p->>'id')::uuid;
  select * into e from public.acct_entries where id = v_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  v_date := case when p ? 'date' then (p->>'date')::date else e.entry_date end;
  v_hist := case when p ? 'history' then btrim(p->>'history') else e.history end;
  if v_date is null or v_hist is null or char_length(v_hist) not between 1 and 200 or v_hist ~ '[\x01-\x1f]' then raise exception 'invalid_input'; end if;
  if v_date > public._today_br() then raise exception 'future_date'; end if;
  v_why := public._acct_entry_refusal(m.funder_id, v_id, v_date);
  if v_why is not null then raise exception '%', v_why; end if;
  if p ? 'lines' then
    if jsonb_typeof(p->'lines') <> 'array' or jsonb_array_length(p->'lines') not between 2 and 50 then raise exception 'invalid_input'; end if;
    v_lines := '[]'::jsonb;
    for l in select * from jsonb_array_elements(p->'lines') loop
      if jsonb_typeof(l) <> 'object' or coalesce(l->>'account_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_input'; end if;
      v_dd := round(coalesce(nullif(l->>'debit', '')::numeric, 0), 2); v_cc := round(coalesce(nullif(l->>'credit', '')::numeric, 0), 2);
      if v_dd < 0 or v_cc < 0 or (v_dd > 0) = (v_cc > 0) then raise exception 'invalid_input'; end if;   -- cada linha tem débito OU crédito, positivo
      if not exists (select 1 from public.acct_accounts a where a.id = (l->>'account_id')::uuid and a.funder_id = m.funder_id and a.kind = 'analitica' and a.active) then raise exception 'invalid_account'; end if;
      v_n := v_n + 1; v_d := v_d + v_dd; v_c := v_c + v_cc;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('a', l->>'account_id', 'd', v_dd, 'c', v_cc));
    end loop;
    if v_d <> v_c then raise exception 'unbalanced'; end if;
  end if;
  select jsonb_build_object('date', e.entry_date, 'history', left(e.history, 200), 'total', (select coalesce(sum(x.debit), 0) from public.acct_lines x where x.entry_id = e.id),
           'lines', (select coalesce(jsonb_agg(jsonb_build_object('account_id', x.account_id, 'debit', x.debit, 'credit', x.credit) order by x.id), '[]'::jsonb) from public.acct_lines x where x.entry_id = e.id)) into v_before;
  if v_lines is not null then
    delete from public.acct_lines where entry_id = v_id;
    insert into public.acct_lines (entry_id, account_id, debit, credit)
    select v_id, (x->>'a')::uuid, (x->>'d')::numeric, (x->>'c')::numeric from jsonb_array_elements(v_lines) x;
  end if;
  -- sig no mesmo formato de _acct_post (conta:valor com sinal, ordenado)
  select string_agg(q.a || ':' || q.s, ',' order by q.a, q.s) into v_sig from (select x.account_id::text a, to_char(round(x.debit - x.credit, 2), 'FM999999999990.00') s from public.acct_lines x where x.entry_id = v_id and round(x.debit - x.credit, 2) <> 0) q;
  update public.acct_entries set entry_date = v_date, history = v_hist, sig = v_sig where id = v_id;
  select coalesce(sum(x.debit), 0) into v_tot from public.acct_lines x where x.entry_id = v_id;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'acct_entry_updated', jsonb_build_object('id', v_id, 'before', v_before, 'after', jsonb_build_object('date', v_date, 'history', left(v_hist, 200), 'total', v_tot, 'lines_changed', v_lines is not null)));
  return jsonb_build_object('ok', true, 'id', v_id);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then raise exception 'invalid_input';
end $function$;

create function public.partner_acct_entries_delete(p_ids uuid[], p_strict boolean default false) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare m public.funder_members := public._partner(); v_ids uuid[]; v_ok uuid[] := '{}'; v_ref jsonb := '[]'::jsonb; i uuid; v_why text; v_n int; v_snap jsonb;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'empty_ids'; end if;
  if cardinality(p_ids) > 200 then raise exception 'too_many_ids'; end if;
  if array_position(p_ids, null) is not null then raise exception 'invalid_input'; end if;
  select array_agg(distinct x order by x) into v_ids from unnest(p_ids) x;
  perform 1 from public.acct_entries where funder_id = m.funder_id and id = any(v_ids) order by id for update;   -- trava as linhas na mesma ordem (sem deadlock entre lotes)
  foreach i in array v_ids loop
    v_why := public._acct_entry_refusal(m.funder_id, i);
    if v_why is null then v_ok := v_ok || i; else v_ref := v_ref || jsonb_build_array(jsonb_build_object('id', i, 'reason', v_why)); end if;
  end loop;
  if p_strict and jsonb_array_length(v_ref) > 0 then raise exception 'batch_refused' using detail = v_ref::text; end if;
  if cardinality(v_ok) = 0 then return jsonb_build_object('ok', true, 'deleted', 0, 'refused', v_ref); end if;
  select jsonb_agg(jsonb_build_object('id', e.id, 'date', e.entry_date, 'history', left(e.history, 200), 'source', e.source,
           'lines', (select coalesce(jsonb_agg(jsonb_build_object('account_id', x.account_id, 'debit', x.debit, 'credit', x.credit) order by x.id), '[]'::jsonb) from public.acct_lines x where x.entry_id = e.id)) order by e.entry_date, e.id)
    into v_snap from public.acct_entries e where e.funder_id = m.funder_id and e.id = any(v_ok);
  delete from public.acct_entries where funder_id = m.funder_id and id = any(v_ok);
  get diagnostics v_n = row_count;
  if v_n <> cardinality(v_ok) then raise exception 'concurrent_change'; end if;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'acct_entries_deleted', jsonb_build_object('count', v_n, 'refused', jsonb_array_length(v_ref), 'entries', v_snap));
  return jsonb_build_object('ok', true, 'deleted', v_n, 'refused', v_ref);
end $function$;

-- substitui a de produção (que só apagava source nulo): mesmo critério do lote, um lançamento, erro por código
create or replace function public.partner_acct_entry_delete(p_id uuid) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare m public.funder_members := public._partner(); v_why text; r jsonb;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_id is null then raise exception 'invalid_input'; end if;
  v_why := public._acct_entry_refusal(m.funder_id, p_id);
  if v_why is not null then raise exception '%', v_why; end if;
  r := public.partner_acct_entries_delete(array[p_id], true);
  return jsonb_build_object('ok', true, 'deleted', r->'deleted');
end $function$;

revoke execute on function public.partner_acct_rule_catalog(), public.partner_acct_entry_update(jsonb), public.partner_acct_entries_delete(uuid[], boolean), public.partner_acct_entry_delete(uuid) from public, anon;
grant execute on function public.partner_acct_rule_catalog(), public.partner_acct_entry_update(jsonb), public.partner_acct_entries_delete(uuid[], boolean), public.partner_acct_entry_delete(uuid) to authenticated;

-- 3) Alteração das funções existentes por substituição exata (uma ocorrência; ACL conferida antes e depois) ----------------------------------------
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;

-- _acct_post: tipo de regra do lançamento jur: (pagamento de juros) e do pagamento de juros na Tesouraria (fica na pg_resgate se não houver pg_juros)
select pg_temp.patch_fn('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  $o$when 'op' then 'operacao' else null end;$o$,
  $n$when 'op' then 'operacao' when 'jur' then 'juros' else null end;$n$);
select pg_temp.patch_fn('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  $o$elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;$o$,
  $n$elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then
        v_key := case when v_pay.kind = 'resgate'
                       and exists (select 1 from public.debenture_redemptions dr where dr.id = v_pay.ref_id and dr.kind = 'juros')
                       and exists (select 1 from public.acct_rules rj join public.acct_events ej on ej.id = rj.event_id and ej.active where rj.funder_id = p_funder and rj.scope = 'lottus' and rj.tx_type = 'pg_juros')
                      then 'pg_juros' else 'pg_' || v_pay.kind end;
      end if;$n$);

-- partner_acct_entry_list: 'editable', 'origin', 'src' e 'ref' (o contrato anterior segue igual; 'kind' não muda)
select pg_temp.patch_fn('public.partner_acct_entry_list(integer)',
  $o$'description', e.history, 'amount',$o$,
  $n$'description', e.history, 'editable', (public._acct_is_manual(e.source) and coalesce(e.entry_date > (select public._acct_closed_until(m.funder_id)), true)),
        'origin', public._acct_origin(e.source), 'src', nullif(split_part(coalesce(e.source, ''), ':', 1), ''), 'ref', nullif(split_part(coalesce(e.source, ''), ':', 2), ''), 'amount',$n$);

-- 4) Índices: nenhum novo. As RPCs filtram por acct_entries.id (PK) e funder_id; conferir antes de aplicar que acct_entries tem índice em funder_id (consulta no documento).
