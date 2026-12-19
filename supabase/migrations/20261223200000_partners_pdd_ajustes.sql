-- Partners · PDD, ajustes após a verificação de 23/12/2026:
--  1) PDD sem evento para o instrumento da operação NÃO é registrada como "regra faltando" (opcional de verdade) e nunca lança.
--  2) Recebimento parcial: a parcela entra na PDD só pelo saldo (valor − principal já recebido até a data de corte).
--  3) partner_pdd_save passa a exigir faixas contínuas a partir de 1 dia, última em aberto ("em diante") e ao menos uma faixa.
create or replace function public.partner_pdd_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); x jsonb; v_prev int := 0; v_exp int := 1; v_from int; v_to int; v_pct numeric; v_n int := 0; v_len int;
begin
  if jsonb_typeof(p->'bands') is distinct from 'array' then raise exception 'invalid_input' using detail = 'bands'; end if;
  v_len := jsonb_array_length(p->'bands');
  if v_len < 1 or v_len > 20 then raise exception 'invalid_input' using detail = 'bands'; end if;
  for x in select * from jsonb_array_elements(p->'bands') loop
    v_n := v_n + 1;
    v_from := nullif(x->>'from_days', '')::int; v_to := nullif(x->>'to_days', '')::int; v_pct := nullif(x->>'pct', '')::numeric;
    if v_from is null or v_from < 1 or v_pct is null or v_pct < 0 or v_pct > 100 or v_from <> v_exp then raise exception 'invalid_input' using detail = 'bands'; end if;
    if (v_to is null) <> (v_n = v_len) then raise exception 'invalid_input' using detail = 'bands'; end if;
    if v_to is not null and v_to < v_from then raise exception 'invalid_input' using detail = 'bands'; end if;
    v_exp := coalesce(v_to, v_from) + 1;
  end loop;
  delete from public.pdd_bands where funder_id = m.funder_id;
  insert into public.pdd_bands (funder_id, from_days, to_days, pct)
  select m.funder_id, (b->>'from_days')::int, nullif(b->>'to_days', '')::int, (b->>'pct')::numeric from jsonb_array_elements(p->'bands') b;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'pdd_saved', jsonb_build_object('bands', v_len));
  return jsonb_build_object('ok', true);
end $$;

create or replace function pg_temp._patch(p_sig text, p_old text[], p_new text[], p_done text) returns void language plpgsql as $f$
declare v_oid oid := to_regprocedure(p_sig); v_def text; v_acl text; i int; n int;
begin
  if v_oid is null then raise exception 'pre_check: % não encontrada', p_sig; end if;
  select coalesce(proacl::text, ''), replace(pg_get_functiondef(oid), E'\r', '') into v_acl, v_def from pg_proc where oid = v_oid;
  if position(p_done in v_def) > 0 then raise notice 'patch já aplicado em %', p_sig; return; end if;
  for i in 1 .. array_length(p_old, 1) loop
    n := (length(v_def) - length(replace(v_def, p_old[i], ''))) / length(p_old[i]);
    if n <> 1 then raise exception 'pre_check: trecho % de % ocorre % vez(es), esperado 1', i, p_sig, n; end if;
    v_def := replace(v_def, p_old[i], p_new[i]);
  end loop;
  execute v_def;
  if (select coalesce(proacl::text, '') from pg_proc where oid = v_oid) <> v_acl then raise exception 'post_check: ACL de % mudou', p_sig; end if;
  if position(p_done in pg_get_functiondef(v_oid)) = 0 then raise exception 'post_check: patch não aplicado em %', p_sig; end if;
end $f$;


select pg_temp._patch('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  array[$q$  if v_ev is null and v_key is not null and v_pref not in ('recj', 'recd') then$q$],
  array[$q$  if v_ev is null and v_pref = 'pdd' then return; end if;
  if v_ev is null and v_key is not null and v_pref not in ('recj', 'recd') then$q$],
  $q$v_pref = 'pdd' then return;$q$);

select pg_temp._patch('public._acct_sync(uuid)',
  array[$q$round(sum(oi.amount * pb.pct / 100), 2) c$q$],
  array[$q$round(sum(greatest(oi.amount - coalesce((select sum(rp.applied_principal) from public.receivable_partials rp where rp.installment_id = oi.installment_id and rp.paid_on <= m.me), 0), 0) * pb.pct / 100), 2) c$q$],
  $q$from public.receivable_partials rp where rp.installment_id = oi.installment_id and rp.paid_on <= m.me$q$);

select pg_temp._patch('public.partner_pdd_get()',
  array[$q$select oi.* from public.operation_items oi$q$],
  array[$q$select oi.operation_id, oi.installment_id, greatest(oi.amount - coalesce((select sum(rp.applied_principal) from public.receivable_partials rp where rp.installment_id = oi.installment_id and rp.paid_on <= v_today), 0), 0) as amount from public.operation_items oi$q$],
  $q$rp.paid_on <= v_today$q$);
