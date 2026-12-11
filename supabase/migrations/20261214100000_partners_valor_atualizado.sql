-- Partners · "Valor atualizado" das operações e "Valor integralizado" das debêntures (pedidos (2) e (3) do Yuri, 11/12/2026).
-- NÃO APLICADA. Desenho, regras, fórmulas e consultas de conferência: docs/agente/partners/desenho-valor-atualizado.md.
-- Reversão: supabase/rollback/20261214_valor_atualizado_reverter.sql · testes locais: scripts/partners-local/valor-atualizado-run.sh.
--
-- O QUE MUDA (só acrescenta chaves ao JSON; nada do contrato atual muda)
--   1) partner_operations(p_tab) ganha a chave 'updated' em cada operação do fundo (1ª ramificação): {value, as_of, kind, freq, reason}.
--      'value' = valor da operação no dia (valor + juros apropriados até o dia, em degraus conforme a frequência) ou null ("—") quando não se aplica.
--   2) partner_series_list() ganha 'integralized_value' = integralizações pagas + rendimento acumulado, hoje (null em cota FIDC).
--   Funções novas (internas, só service_role): _op_note, _op_updated_value, _series_integralized_value.
-- COMO: as duas funções existentes são alteradas por substituição EXATA de trecho (aborta se o trecho não existir exatamente uma vez); CREATE OR REPLACE preserva
--   dono, search_path, STABLE/SECURITY DEFINER e grants (o bloco confere a ACL antes e depois e aborta se mudar).
-- Esta migração NÃO é idempotente (repetir falha de propósito no bloco 0). Sem BEGIN/COMMIT: para provar sem gravar, rodar dentro de begin; ...; rollback;.

-- 0) Conferência do estado esperado (aborta com mensagem clara) ----------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text; v_def text;
begin
  foreach v_fn in array array['public.partner_operations(text)', 'public.partner_series_list()', 'public._series_pu(uuid,date)', 'public._lot_pu_of(uuid,date)',
      'public._today_br()', 'public._ff_state(uuid,date)', 'public.partner_operation_note(uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['operations.id', 'operations.funder_id', 'operations.instrument', 'operations.paid_at', 'operations.settled_at',
      'debenture_series.id', 'debenture_series.kind', 'debenture_series.indexer', 'debenture_series.rate', 'debenture_series.unit_price', 'debenture_series.individual_accrual',
      'debenture_subscriptions.series_id', 'debenture_subscriptions.quantity', 'debenture_subscriptions.status', 'funder_members.user_id', 'funder_members.funder_id', 'funder_members.active'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  v_def := pg_get_functiondef('public.partner_operations(text)'::regprocedure);
  if position($q$'updated'$q$ in v_def) > 0 then raise exception 'pre_check: partner_operations já tem a chave updated (migração já aplicada?)'; end if;
  v_def := pg_get_functiondef('public.partner_series_list()'::regprocedure);
  if position('integralized_value' in v_def) > 0 then raise exception 'pre_check: partner_series_list já tem integralized_value (migração já aplicada?)'; end if;
end $$;

-- 1) Funções internas novas -----------------------------------------------------------------------------------------------------------------------
-- 1a) adaptador do cronograma da nota comercial: devolve o JSON da própria RPC que alimenta a tela da operação (terms, schedule, tranches...). A matemática financeira
--     (abertura, juros, parcela, saldo por parcela) NÃO é reimplementada aqui; se um dia o cronograma mudar de fonte, só este adaptador muda.
create or replace function public._op_note(p_op uuid) returns jsonb language sql stable security definer set search_path to '' as $function$
  select (public.partner_operation_note(p_op))::jsonb;
$function$;

-- 1b) valor atualizado de UMA operação em p_asof (padrão: hoje em Brasília). Nunca levanta exceção: falha vira value null com reason.
--     Só calcula para quem é membro ativo do fundo dono da operação (defesa em profundidade; partner_operations já é do fundo).
--     kind: nao_paga | liquidada | fluxo_futuro | nota_comercial | cessao | confissao_divida | <outro instrumento>. reason: null | index_unavailable | sem_cronograma | sem_dados | erro.
create or replace function public._op_updated_value(p_op uuid, p_asof date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare o public.operations; v_asof date := coalesce(p_asof, public._today_br()); v_ins text; v_val numeric; v_kind text; v_freq text; v_reason text; v_note jsonb;
begin
  select * into o from public.operations where id = p_op;
  if not found then return null; end if;
  if not exists (select 1 from public.funder_members m where m.user_id = (select auth.uid()) and m.active and m.funder_id = o.funder_id) then return null; end if;
  v_ins := o.instrument::text;
  if o.paid_at is null then
    v_kind := 'nao_paga';                                   -- solicitada, em análise ou aprovada: ainda não existe valor investido
  elsif o.settled_at is not null then
    v_kind := 'liquidada';                                  -- encerrada: não há mais valor em aberto a atualizar
  elsif v_ins = 'fluxo_futuro' then
    v_kind := 'fluxo_futuro'; v_freq := 'daily';            -- juros compostos por dia (mesma fonte da tela do fluxo futuro: _ff_state, pré e pós CDI/IPCA)
    begin
      select round(s.principal + s.interest, 2) into v_val from public._ff_state(o.id, v_asof) s;
      if v_val is null then v_reason := 'sem_dados'; end if;
    exception when others then
      v_val := null; v_reason := case when sqlerrm like '%index_unavailable%' then 'index_unavailable' else 'erro' end;
    end;
  elsif v_ins = 'nota_comercial' then
    v_kind := 'nota_comercial';
    begin
      v_note := public._op_note(o.id);
      v_freq := lower(btrim(v_note->'terms'->>'interest_freq'));
      -- Degraus = limites de período do cronograma (a frequência de juros da nota define as linhas). Entre dois limites o valor é constante.
      --   valor = saldo (closing) da última linha com vencimento <= dia + parcelas já vencidas e ainda a pagar; antes da 1ª linha = abertura (opening) da 1ª linha.
      --   As linhas 'accrual' (provisão mensal com juros capitalizados no saldo) CONTAM: no cronograma real (lido em produção) a nota trimestral tem uma linha por mês, com o saldo
      --   crescendo nas linhas 'accrual' e voltando ao principal na linha que paga os juros. Ignorá-las mostraria só o principal e esconderia os juros acruados.
      with r as (select (e->>'due_date')::date due, coalesce((e->>'seq')::int, 0) seq, (e->>'opening')::numeric opening, (e->>'installment')::numeric inst, (e->>'closing')::numeric closing, e->>'status' st
                   from jsonb_array_elements(coalesce(v_note->'schedule', '[]'::jsonb)) e
                  where nullif(e->>'due_date', '') is not null)
      select case when count(*) = 0 then null
                  else round(coalesce((select x.closing from r x where x.due <= v_asof order by x.due desc, x.seq desc limit 1),
                                      (select x.opening from r x order by x.due, x.seq limit 1))
                             + coalesce((select sum(x.inst) from r x where x.due <= v_asof and x.st = 'pending'), 0), 2) end
        into v_val from r;
      if v_val is null then v_reason := 'sem_cronograma'; end if;
    exception when others then
      v_val := null; v_reason := 'erro';
    end;
  else
    v_kind := coalesce(v_ins, 'cessao');                    -- cessão/duplicatas e confissão: sem juros próprios na operação; decisão D2 do desenho (null = "—")
  end if;
  return jsonb_build_object('value', v_val, 'as_of', v_asof, 'kind', v_kind, 'freq', v_freq, 'reason', v_reason);
end $function$;

-- 1c) valor integralizado de uma série = integralizações pagas + rendimento acumulado até p_asof (padrão hoje). NÃO deduz resgates (leitura literal do pedido).
--     Série com rendimento por aporte (individual_accrual, indexador diferente de 'period'): soma de quantidade x P.U. do aporte (_lot_pu_of, o mesmo de Posições).
--     Demais: soma das quantidades x P.U. atual da série (o mesmo cálculo de current_pu em partner_series_list). Sem integralização paga = 0. Cota FIDC = null.
create or replace function public._series_integralized_value(p_series uuid, p_asof date default null) returns numeric language plpgsql stable security definer set search_path to '' as $function$
declare s public.debenture_series; v_asof date := coalesce(p_asof, public._today_br()); v_q numeric; v_val numeric; v_pu numeric;
begin
  select * into s from public.debenture_series where id = p_series;
  if not found or s.kind::text = 'fidc_quota' then return null; end if;
  select coalesce(sum(b.quantity), 0) into v_q from public.debenture_subscriptions b where b.series_id = s.id and b.status = 'paid';
  if v_q = 0 then return 0; end if;
  if coalesce(s.individual_accrual, false) and s.indexer::text <> 'period' then
    select round(sum(b.quantity * coalesce(public._lot_pu_of(b.id, v_asof), b.unit_price)), 2) into v_val
      from public.debenture_subscriptions b where b.series_id = s.id and b.status = 'paid';
  else
    v_pu := case when s.indexer::text = 'period' then s.unit_price * (1 + s.rate / 100) else public._series_pu(s.id, v_asof) end;
    v_val := round(v_q * v_pu, 2);
  end if;
  return v_val;
exception when others then
  return null;
end $function$;

revoke execute on function public._op_note(uuid), public._op_updated_value(uuid, date), public._series_integralized_value(uuid, date) from public, anon, authenticated;
grant execute on function public._op_note(uuid), public._op_updated_value(uuid, date), public._series_integralized_value(uuid, date) to service_role;

-- 2) Alteração das funções existentes por substituição exata (uma ocorrência; ACL conferida antes e depois) ----------------------------------------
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

-- partner_operations: só a 1ª ramificação (operações do fundo). A 2ª (recusadas) usa 'note', oo.note e não é tocada.
select pg_temp.patch_fn('public.partner_operations(text)',
  $o$'paid_at', o.paid_at, 'settled_at', o.settled_at, 'note', o.funder_decline_note, 'instrument', o.instrument, 'sig', case when$o$,
  $n$'paid_at', o.paid_at, 'settled_at', o.settled_at, 'note', o.funder_decline_note, 'instrument', o.instrument, 'updated', public._op_updated_value(o.id), 'sig', case when$n$);

-- partner_series_list: chave nova logo depois de 'integralized'
select pg_temp.patch_fn('public.partner_series_list()',
  $o$'integralized', (select coalesce(sum(amount),0) from public.debenture_subscriptions x where x.series_id = s.id and x.status = 'paid'),$o$,
  $n$'integralized', (select coalesce(sum(amount),0) from public.debenture_subscriptions x where x.series_id = s.id and x.status = 'paid'), 'integralized_value', public._series_integralized_value(s.id),$n$);
