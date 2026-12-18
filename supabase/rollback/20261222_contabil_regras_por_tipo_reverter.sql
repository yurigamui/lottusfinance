-- Reversão da migração 20261222200000_partners_contabil_regras_por_tipo.sql (regras de evento por tipo de operação). Troca de volta cada trecho (exatamente 1 ocorrência) e confere a ACL.
-- Regras 'chave:instrumento' já cadastradas ficam na tabela acct_rules (inertes sem o patch). A coluna acct_event_lines.base só é removida se nenhuma linha a usar.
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
  if position('''matrix'',true' in v_def) = 0 then raise exception 'pre_check: patch não aplicado'; end if;
  for i in 1 .. array_length(cat_new, 1) loop
    v_n := (length(v_def) - length(replace(v_def, cat_new[i], ''))) / length(cat_new[i]);
    if v_n <> 1 then raise exception 'pre_check: item % do catálogo ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, cat_new[i], cat_old[i]);
  end loop;
  execute v_def;
  -- _acct_post
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_post, v_def from pg_proc where oid = o_post;
  for i in 1 .. 4 loop
    v_n := (length(v_def) - length(replace(v_def, (array[k_new, d_new, l_new, b_new])[i], ''))) / length((array[k_new, d_new, l_new, b_new])[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_post ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, (array[k_new, d_new, l_new, b_new])[i], (array[k_old, d_old, l_old, b_old])[i]);
  end loop;
  execute v_def;
  -- _acct_sync
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_sync, v_def from pg_proc where oid = o_sync;
  for i in 1 .. array_length(s_new, 1) loop
    v_n := (length(v_def) - length(replace(v_def, s_new[i], ''))) / length(s_new[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_sync ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, s_new[i], s_old[i]);
  end loop;
  execute v_def;
  -- eventos (listar / salvar)
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_evs, v_def from pg_proc where oid = o_evs;
  v_n := (length(v_def) - length(replace(v_def, e_new, ''))) / length(e_new);
  if v_n <> 1 then raise exception 'pre_check: trecho do partner_acct_events ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, e_new, e_old);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_sav, v_def from pg_proc where oid = o_sav;
  for i in 1 .. 3 loop
    v_n := (length(v_def) - length(replace(v_def, v_new[i], ''))) / length(v_new[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do partner_acct_event_save ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, v_new[i], v_old[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_cat;  if v_b <> a_cat then raise exception 'post_check: ACL do catálogo mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_post; if v_b <> a_post then raise exception 'post_check: ACL do _acct_post mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_sync; if v_b <> a_sync then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_evs;  if v_b <> a_evs then raise exception 'post_check: ACL de partner_acct_events mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_sav;  if v_b <> a_sav then raise exception 'post_check: ACL de partner_acct_event_save mudou'; end if;
  if position('v_instr' in pg_get_functiondef(o_post)) > 0 or position('''matrix'',true' in pg_get_functiondef(o_cat)) > 0 or position('split_part(rt.tx_type' in pg_get_functiondef(o_sync)) > 0
     or position('''base'', l.base' in pg_get_functiondef(o_evs)) > 0 or position('nullif(x.v->>''base''' in pg_get_functiondef(o_sav)) > 0 then raise exception 'post_check: reversão não aplicada'; end if;
end $$;

drop function if exists public.partner_acct_rules_seed(text);
do $$ begin if exists (select 1 from public.acct_event_lines where base is not null) then raise exception 'reversão: há linhas de evento com base; edite-as antes de remover a coluna'; end if; end $$;
alter table public.acct_event_lines drop constraint if exists acct_event_lines_base_check;
alter table public.acct_event_lines drop column if exists base;
