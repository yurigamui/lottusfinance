-- Partners · Contabilidade: PARAMETRIZAÇÃO DE EVENTOS POR TIPO DE OPERAÇÃO · APLICADA em produção em 22/12/2026 com OK do Yuri.
-- Pedido do Yuri (21/12/2026): parametrizar, para cada tipo de operação, o evento de Pagamento, de Recebimento de Principal, de Recebimento de Juros, de provisão etc.
-- Desenho (melhor forma): a regra continua sendo "tipo de lançamento → evento", mas ganha uma variante POR TIPO DE OPERAÇÃO: tx_type 'chave:instrumento' (ex.: 'operacao:cessao', 'recebimento_sacado:ccb').
--   Valem, nesta ordem: regra do tipo de operação ('chave:instrumento'), depois a regra padrão ('chave', vale para todos os tipos). Instrumentos: cessao, nota_comercial, ccb, confissao_divida, fluxo_futuro.
--   Tipos na matriz (catálogo com 'matrix'): operacao (pagamento ao cedente), recebimento_sacado (RECEBIMENTO DE PRINCIPAL), recebimento_juros (juros e multa recebidos), recebimento_desconto (desconto concedido no recebimento),
--   apropriacao_operacao (provisão/apropriação mensal do rendimento), juros_nota_comercial (juros efetivos de nota comercial/CCB).
--   Recebimento de juros e de desconto passam a aceitar evento; SEM evento continuam lançando com as contas padrão (a regra de principal liga o recebimento).
--   Pagamento da operação: acct_event_lines ganha 'base' (bruto | liquido | desagio) para o evento descrever o lançamento da operação (D Direitos creditórios = bruto; C Banco = líquido; C Rendimento a apropriar = deságio).
--   Os gates do C3/C4/C5 passam a valer com regra padrão OU de qualquer tipo; instrumento sem regra aparece em "faltam eventos" (não lança).
--   Nova RPC partner_acct_rules_seed(p_instrument): cria os eventos padrão (contas do plano de cada tipo) e as regras do tipo que ainda não tem regra. Só quem pede (admin) liga; nunca troca regra existente.
-- Altera: acct_event_lines (coluna base), partner_acct_events, partner_acct_event_save, _acct_rule_catalog, _acct_post (7 args), _acct_sync; cria partner_acct_rules_seed.
-- Reversão: supabase/rollback/20261222_contabil_regras_por_tipo_reverter.sql. Teste: bash scripts/partners-local/regrastipo-run.sh
alter table public.acct_event_lines add column if not exists base text;
alter table public.acct_event_lines drop constraint if exists acct_event_lines_base_check;
alter table public.acct_event_lines add constraint acct_event_lines_base_check check (base is null or base in ('bruto', 'liquido', 'desagio'));
do $$
declare
  o_cat oid := to_regprocedure('public._acct_rule_catalog()'); o_post oid := to_regprocedure('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'); o_sync oid := to_regprocedure('public._acct_sync(uuid)');
  o_evs oid := to_regprocedure('public.partner_acct_events()'); o_sav oid := to_regprocedure('public.partner_acct_event_save(jsonb)');
  v_def text; v_acl text; v_b text; v_n int; i int; a_cat text; a_post text; a_sync text; a_evs text; a_sav text;
  cat_old text[] := array[
    $q$jsonb_build_object('key','operacao',$q$,
    $q$jsonb_build_object('key','recebimento_sacado','label','Recebimento do sacado (liquidação)','base','valor da parcela',$q$,
    $q$jsonb_build_object('key','apropriacao_operacao',$q$,
    $q$jsonb_build_object('key','juros_nota_comercial',$q$];
  cat_new text[] := array[
    $q$jsonb_build_object('matrix',true,'key','operacao',$q$,
    $q$jsonb_build_object('matrix',true,'key','recebimento_juros','label','Recebimento de juros e multa','base','juros e multa recebidos','group','Operações','emitted',true,'default','Sem evento: D Banco / C Receita de direitos creditórios, na data do recebimento, quando o valor recebido passa do valor da parcela'),
    jsonb_build_object('matrix',true,'key','recebimento_desconto','label','Desconto concedido no recebimento','base','desconto concedido','group','Operações','emitted',true,'default','Sem evento: D Descontos concedidos / C Direitos creditórios a vencer, quando o valor recebido é menor que o da parcela'),
    jsonb_build_object('matrix',true,'key','recebimento_sacado','label','Recebimento de principal','base','valor da parcela',$q$,
    $q$jsonb_build_object('matrix',true,'key','apropriacao_operacao',$q$,
    $q$jsonb_build_object('matrix',true,'key','juros_nota_comercial',$q$];
  k_old text := $q$when 'rec' then 'recebimento_sacado' when 'apr'$q$;
  k_new text := $q$when 'rec' then 'recebimento_sacado' when 'recj' then 'recebimento_juros' when 'recd' then 'recebimento_desconto' when 'apr'$q$;
  d_old text := $q$v_key text; v_ev uuid := p_event;$q$;
  d_new text := $q$v_key text; v_instr text; v_ev uuid := p_event;$q$;
  l_old text := $q$  if v_ev is null and v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
  if v_ev is null and v_key is not null then
    -- sem evento$q$;
  l_new text := $q$  if v_ev is null and v_key is not null then
    v_instr := case when v_pref in ('op', 'apr', 'jnc', 'comop', 'escr') then (select o.instrument::text from public.operations o where o.id = nullif(split_part(p_source, ':', 2), '')::uuid and o.funder_id = p_funder)
                    when v_pref in ('rec', 'recj', 'recd') then (select o.instrument::text from public.receivable_charges rc join public.operations o on o.id = rc.operation_id where rc.id = nullif(split_part(p_source, ':', 2), '')::uuid and o.funder_id = p_funder) end;
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active
     where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = any (case when v_instr is null then array[v_key] else array[v_key || ':' || v_instr, v_key] end)
     order by (r.tx_type = v_key) limit 1;
  end if;
  if v_ev is null and v_key is not null and v_pref not in ('recj', 'recd') then
    -- sem evento$q$;
  b_old text := $q$  if v_ev is not null and (p_event is not null or v_key is distinct from 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then$q$;
  b_new text := $q$  if v_ev is not null and v_pref = 'op' and exists (select 1 from public.acct_event_lines el where el.event_id = v_ev and el.base is not null) then
    -- evento do pagamento da operação com bases (bruto / líquido / deságio): D bruto, C banco líquido, C deságio
    select jsonb_agg(jsonb_build_object('a', coalesce(el.account_id, (p_lines->1->>'a')::uuid),
             's', (case when el.side = 'D' then 1 else -1 end) * round(case el.base when 'liquido' then -(p_lines->1->>'s')::numeric when 'desagio' then -(p_lines->2->>'s')::numeric else (p_lines->0->>'s')::numeric end * el.pct / 100, 2)) order by el.pos, el.id)
      into v_lines from public.acct_event_lines el where el.event_id = v_ev;
    if abs((select coalesce(sum((x->>'s')::numeric), 0) from jsonb_array_elements(v_lines) x)) > 0.005 then
      -- evento com bases que não fecha: não lança (evita travar a sincronização) e avisa
      if to_regclass('pg_temp._missing') is not null then insert into pg_temp._missing (k) values (v_key) on conflict do nothing; end if;
      return;
    end if;
  elsif v_ev is not null and (p_event is not null or v_key is distinct from 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then$q$;
  s_old text[] := array[
    $q$rt.tx_type = 'recebimento_sacado'$q$, $q$rt.tx_type = 'apropriacao_operacao'$q$, $q$rt.tx_type = 'juros_nota_comercial'$q$, $q$rn.tx_type = 'juros_nota_comercial'$q$];
  s_new text[] := array[
    $q$split_part(rt.tx_type, ':', 1) = 'recebimento_sacado'$q$, $q$split_part(rt.tx_type, ':', 1) = 'apropriacao_operacao'$q$, $q$split_part(rt.tx_type, ':', 1) = 'juros_nota_comercial'$q$, $q$split_part(rn.tx_type, ':', 1) = 'juros_nota_comercial'$q$];
  e_old text := $q$'side', l.side, 'pct', l.pct)$q$;
  e_new text := $q$'side', l.side, 'pct', l.pct, 'base', l.base)$q$;
  v_old text[] := array[
    $q$    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 then raise exception 'invalid_input'; end if;$q$,
    $q$  if n < 2 or nb > 1 or abs(sd - sc) > 0.0001 or sd = 0 then raise exception 'unbalanced'; end if;$q$,
    $q$  insert into public.acct_event_lines (event_id, account_id, side, pct, pos)
  select v_id, nullif(x.v->>'account_id','')::uuid, x.v->>'side', coalesce(nullif(x.v->>'pct','')::numeric, 100), x.i$q$];
  v_new text[] := array[
    $q$    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 or coalesce(nullif(l->>'base',''), 'bruto') not in ('bruto','liquido','desagio') then raise exception 'invalid_input'; end if;$q$,
    $q$  if n < 2 or nb > 1 or sd = 0 or (abs(sd - sc) > 0.0001 and not exists (select 1 from jsonb_array_elements(p->'lines') bb where nullif(bb->>'base','') is not null)) then raise exception 'unbalanced'; end if;$q$,
    $q$  insert into public.acct_event_lines (event_id, account_id, side, pct, pos, base)
  select v_id, nullif(x.v->>'account_id','')::uuid, x.v->>'side', coalesce(nullif(x.v->>'pct','')::numeric, 100), x.i, nullif(x.v->>'base','')$q$];
begin
  if o_cat is null or o_post is null or o_sync is null or o_evs is null or o_sav is null then raise exception 'pre_check: funções não encontradas'; end if;
  -- catálogo
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_cat, v_def from pg_proc where oid = o_cat;
  if position('''matrix'',true' in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  for i in 1 .. array_length(cat_old, 1) loop
    v_n := (length(v_def) - length(replace(v_def, cat_old[i], ''))) / length(cat_old[i]);
    if v_n <> 1 then raise exception 'pre_check: item % do catálogo ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, cat_old[i], cat_new[i]);
  end loop;
  execute v_def;
  -- _acct_post
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_post, v_def from pg_proc where oid = o_post;
  for i in 1 .. 4 loop
    v_n := (length(v_def) - length(replace(v_def, (array[k_old, d_old, l_old, b_old])[i], ''))) / length((array[k_old, d_old, l_old, b_old])[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_post ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, (array[k_old, d_old, l_old, b_old])[i], (array[k_new, d_new, l_new, b_new])[i]);
  end loop;
  execute v_def;
  -- _acct_sync
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_sync, v_def from pg_proc where oid = o_sync;
  for i in 1 .. array_length(s_old, 1) loop
    v_n := (length(v_def) - length(replace(v_def, s_old[i], ''))) / length(s_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_sync ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, s_old[i], s_new[i]);
  end loop;
  execute v_def;
  -- eventos (listar / salvar)
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_evs, v_def from pg_proc where oid = o_evs;
  v_n := (length(v_def) - length(replace(v_def, e_old, ''))) / length(e_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do partner_acct_events ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, e_old, e_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_sav, v_def from pg_proc where oid = o_sav;
  for i in 1 .. 3 loop
    v_n := (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do partner_acct_event_save ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_cat;  if v_b <> a_cat then raise exception 'post_check: ACL do catálogo mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_post; if v_b <> a_post then raise exception 'post_check: ACL do _acct_post mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_sync; if v_b <> a_sync then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_evs;  if v_b <> a_evs then raise exception 'post_check: ACL de partner_acct_events mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_sav;  if v_b <> a_sav then raise exception 'post_check: ACL de partner_acct_event_save mudou'; end if;
  if position('v_instr' in pg_get_functiondef(o_post)) = 0 or position('''matrix'',true' in pg_get_functiondef(o_cat)) = 0 or position('split_part(rt.tx_type' in pg_get_functiondef(o_sync)) = 0
     or position('''base'', l.base' in pg_get_functiondef(o_evs)) = 0 or position('x.i, nullif(x.v->>''base''' in pg_get_functiondef(o_sav)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;

-- Eventos e regras padrão por tipo de operação (a pedido do admin). Nunca troca uma regra que já existe.
create or replace function public.partner_acct_rules_seed(p_instrument text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); f uuid := m.funder_id; v_list text[]; v_i text; v_lab text; v_made int := 0; v_skip int := 0;
  a_dc uuid; a_ra uuid; a_rc uuid; a_desc uuid; v_ev uuid; v_name text; s record;
begin
  v_list := case when p_instrument is null then array['cessao','nota_comercial','ccb','confissao_divida','fluxo_futuro'] else array[p_instrument] end;
  if exists (select 1 from unnest(v_list) u where u not in ('cessao','nota_comercial','ccb','confissao_divida','fluxo_futuro')) then raise exception 'invalid_input'; end if;
  perform public._acct_events_seed(f);
  foreach v_i in array v_list loop
    v_lab := case v_i when 'cessao' then 'Cessão' when 'nota_comercial' then 'Nota comercial' when 'ccb' then 'CCB' when 'confissao_divida' then 'Confissão de dívida' else 'Fluxo futuro' end;
    a_dc := public._acct_ikey(f, 'dc_vencer', v_i); a_ra := public._acct_ikey(f, 'rend_apropriar', v_i); a_rc := public._acct_ikey(f, 'rec_dc', v_i);
    begin a_desc := public._acct_key(f, 'desc_concedidos'); exception when others then a_desc := null; end;
    for s in select * from (values
      ('operacao', 'Pagamento da operação', 'pagamento', 1),
      ('recebimento_sacado', 'Recebimento de principal', 'recebimento', 2),
      ('recebimento_juros', 'Recebimento de juros e multa', 'recebimento', 3),
      ('recebimento_desconto', 'Desconto concedido no recebimento', 'recebimento', 4),
      ('apropriacao_operacao', 'Provisão do rendimento', 'apropriacao', 5),
      ('juros_nota_comercial', 'Juros efetivos', 'apropriacao', 6)) q(key, label, kind, ord) loop
      continue when s.key = 'juros_nota_comercial' and v_i not in ('nota_comercial', 'ccb');
      continue when s.key = 'apropriacao_operacao' and v_i in ('nota_comercial', 'ccb');
      continue when s.key = 'recebimento_desconto' and a_desc is null;
      if exists (select 1 from public.acct_rules where funder_id = f and scope = 'lottus' and tx_type = s.key || ':' || v_i) then v_skip := v_skip + 1; continue; end if;
      v_name := s.label || ' · ' || v_lab;
      select id into v_ev from public.acct_events where funder_id = f and kind = s.kind and name = v_name;
      if v_ev is null then
        insert into public.acct_events (funder_id, name, kind) values (f, v_name, s.kind) returning id into v_ev;
        if s.key = 'operacao' then
          insert into public.acct_event_lines (event_id, account_id, side, pct, pos, base) values (v_ev, a_dc, 'D', 100, 1, 'bruto'), (v_ev, null, 'C', 100, 2, 'liquido'), (v_ev, a_ra, 'C', 100, 3, 'desagio');
        elsif s.key = 'recebimento_sacado' then
          insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (v_ev, null, 'D', 100, 1), (v_ev, a_dc, 'C', 100, 2);
        elsif s.key = 'recebimento_juros' then
          insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (v_ev, null, 'D', 100, 1), (v_ev, a_rc, 'C', 100, 2);
        elsif s.key = 'recebimento_desconto' then
          insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (v_ev, a_desc, 'D', 100, 1), (v_ev, a_dc, 'C', 100, 2);
        else
          insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (v_ev, a_ra, 'D', 100, 1), (v_ev, a_rc, 'C', 100, 2);
        end if;
      end if;
      insert into public.acct_rules (funder_id, scope, tx_type, event_id) values (f, 'lottus', s.key || ':' || v_i, v_ev) on conflict do nothing;
      v_made := v_made + 1;
    end loop;
  end loop;
  insert into public.funder_changes (funder_id, member_id, action, details) values (f, m.id, 'acct_rules_seeded', jsonb_build_object('instrument', p_instrument, 'created', v_made, 'kept', v_skip));
  return jsonb_build_object('ok', true, 'created', v_made, 'kept', v_skip);
end $$;
revoke all on function public.partner_acct_rules_seed(text) from public, anon;
grant execute on function public.partner_acct_rules_seed(text) to authenticated;
