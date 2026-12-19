-- Partners · PDD (provisão para devedores duvidosos) · pedido do Yuri em 23/12/2026.
--  1) Tabela pdd_bands: % de PDD por faixa de dias de atraso (por fundo). Só por RPC (partner_pdd_get / partner_pdd_save).
--  2) Regra contábil "pdd" por tipo de operação (tx_type 'pdd:instrumento', fallback 'pdd'), OPCIONAL: sem regra não lança e não acusa falta.
--  3) _acct_sync: no último dia de cada mês (≤ hoje, ≥ início da contabilidade), por operação paga (exceto fluxo futuro), PDD requerida =
--     soma das parcelas em aberto na data × % da faixa do atraso naquele dia; lança a VARIAÇÃO sobre o mês anterior com as linhas do evento
--     (aumento: linhas como no evento; redução: lado invertido). Parcela paga depois do fim do mês conta como em aberto naquele mês.
--  Os percentuais NÃO são definidos aqui: nascem em 0% e quem decide é o Yuri/contabilidade (pendência P-PDD-01).
-- Patch exato nas funções de produção (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida). Reversão: supabase/rollback/20261223_pdd_reverter.sql

create table if not exists public.pdd_bands (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null references public.funders(id) on delete cascade,
  from_days int not null check (from_days >= 1),
  to_days int check (to_days is null or to_days >= from_days),
  pct numeric(6,3) not null default 0 check (pct >= 0 and pct <= 100),
  created_at timestamptz not null default now()
);
create index if not exists pdd_bands_funder_idx on public.pdd_bands (funder_id, from_days);
alter table public.pdd_bands enable row level security;
revoke all on public.pdd_bands from anon, authenticated;

create or replace function public._pdd_defaults() returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_array(
    jsonb_build_object('from_days', 1, 'to_days', 30, 'pct', 0), jsonb_build_object('from_days', 31, 'to_days', 60, 'pct', 0),
    jsonb_build_object('from_days', 61, 'to_days', 90, 'pct', 0), jsonb_build_object('from_days', 91, 'to_days', 120, 'pct', 0),
    jsonb_build_object('from_days', 121, 'to_days', 150, 'pct', 0), jsonb_build_object('from_days', 151, 'to_days', 180, 'pct', 0),
    jsonb_build_object('from_days', 181, 'to_days', 360, 'pct', 0), jsonb_build_object('from_days', 361, 'to_days', null, 'pct', 0));
$$;
revoke all on function public._pdd_defaults() from public, anon, authenticated;

-- faixas do fundo + situação atual da carteira vencida (quanto está em cada faixa e a PDD resultante hoje)
create or replace function public.partner_pdd_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); v_today date := public._today_br(); v_bands jsonb; v_custom boolean;
begin
  select coalesce(jsonb_agg(jsonb_build_object('from_days', from_days, 'to_days', to_days, 'pct', pct) order by from_days), '[]'::jsonb) into v_bands from public.pdd_bands where funder_id = m.funder_id;
  v_custom := jsonb_array_length(v_bands) > 0;
  if not v_custom then v_bands := public._pdd_defaults(); end if;
  return jsonb_build_object('custom', v_custom, 'bands', v_bands, 'today', v_today,
    'exposure', coalesce((select jsonb_agg(x order by (x->>'from_days')::int) from (
      select jsonb_build_object('from_days', (b->>'from_days')::int, 'to_days', b->>'to_days', 'pct', (b->>'pct')::numeric, 'count', count(oi.*), 'amount', coalesce(sum(oi.amount), 0),
             'provision', round(coalesce(sum(oi.amount), 0) * (b->>'pct')::numeric / 100, 2)) x
        from jsonb_array_elements(v_bands) b
        left join lateral (
          select oi.* from public.operation_items oi
            join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status::text in ('paid', 'settled') and o.instrument is distinct from 'fluxo_futuro'
            join public.invoice_installments ii on ii.id = oi.installment_id
            left join public.receivable_charges rc on rc.installment_id = oi.installment_id
           where coalesce(rc.status, 'open') = 'open' and v_today - coalesce(rc.due_date, ii.due_date) between (b->>'from_days')::int and coalesce(nullif(b->>'to_days', '')::int, 100000)) oi on true
       group by b) q), '[]'::jsonb));
end $$;
revoke all on function public.partner_pdd_get() from public, anon;
grant execute on function public.partner_pdd_get() to authenticated;

create or replace function public.partner_pdd_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); x jsonb; v_prev int := 0; v_from int; v_to int; v_pct numeric; v_n int := 0; v_len int;
begin
  if jsonb_typeof(p->'bands') is distinct from 'array' then raise exception 'invalid_input' using detail = 'bands'; end if;
  v_len := jsonb_array_length(p->'bands');
  if v_len > 20 then raise exception 'invalid_input' using detail = 'bands'; end if;
  for x in select * from jsonb_array_elements(p->'bands') loop
    v_n := v_n + 1;
    v_from := nullif(x->>'from_days', '')::int; v_to := nullif(x->>'to_days', '')::int; v_pct := nullif(x->>'pct', '')::numeric;
    if v_from is null or v_from < 1 or v_pct is null or v_pct < 0 or v_pct > 100 or v_from <= v_prev then raise exception 'invalid_input' using detail = 'bands'; end if;
    if v_to is null and v_n < v_len then raise exception 'invalid_input' using detail = 'bands'; end if;
    if v_to is not null and v_to < v_from then raise exception 'invalid_input' using detail = 'bands'; end if;
    v_prev := coalesce(v_to, v_from);
  end loop;
  delete from public.pdd_bands where funder_id = m.funder_id;
  insert into public.pdd_bands (funder_id, from_days, to_days, pct)
  select m.funder_id, (b->>'from_days')::int, nullif(b->>'to_days', '')::int, (b->>'pct')::numeric from jsonb_array_elements(p->'bands') b;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'pdd_saved', jsonb_build_object('bands', v_len));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.partner_pdd_save(jsonb) from public, anon;
grant execute on function public.partner_pdd_save(jsonb) to authenticated;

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

select pg_temp._patch('public._acct_rule_catalog()',
  array[$q$à parte)'))$q$],
  array[$q$à parte)'),
    jsonb_build_object('matrix',true,'key','pdd','label','Provisão para devedores duvidosos (PDD)','base','variação da provisão no mês','group','Operações','emitted',true,'default','Opcional. Sem esta regra não gera lançamento. Com a regra: no último dia de cada mês, lança a variação da PDD (parcelas vencidas e em aberto × % da faixa de atraso definida em Configurações › PDD). Aumento usa as linhas do evento como estão; redução lança o inverso'))$q$],
  $q$'key','pdd'$q$);

select pg_temp._patch('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)',
  array[$q$when 'jnc' then 'juros_nota_comercial' else null end;$q$,
        $q$when v_pref in ('op', 'apr', 'jnc', 'comop', 'escr') then$q$,
        $q$if p_event is not null and v_pref = 'val' and (p_lines->0->>'s')::numeric < 0 then$q$],
  array[$q$when 'jnc' then 'juros_nota_comercial' when 'pdd' then 'pdd' else null end;$q$,
        $q$when v_pref in ('op', 'apr', 'jnc', 'pdd', 'comop', 'escr') then$q$,
        $q$if ((p_event is not null and v_pref = 'val') or v_pref = 'pdd') and (p_lines->0->>'s')::numeric < 0 then$q$],
  $q$when 'pdd' then 'pdd'$q$);

select pg_temp._patch('public._acct_sync(uuid)',
  array[$q$  analyze pg_temp._valid;$q$],
  array[$q$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and split_part(rt.tx_type, ':', 1) = 'pdd')
     and exists (select 1 from public.pdd_bands pq where pq.funder_id = f and pq.pct > 0) then
    for r in
      with base as (select o.id op, c.legal_name, coalesce(o.paid_at, o.approved_at, o.created_at)::date d0
                      from public.operations o join public.companies c on c.id = o.company_id
                     where o.funder_id = f and o.status::text in ('paid','settled') and o.instrument is distinct from 'fluxo_futuro'),
           mon as (select b.op, (date_trunc('month', g) + interval '1 month - 1 day')::date me
                     from base b, generate_series(date_trunc('month', b.d0), date_trunc('month', v_today::timestamp), interval '1 month') g),
           prov as (select m.op, m.me, round(sum(oi.amount * pb.pct / 100), 2) c
                      from mon m
                      join public.operation_items oi on oi.operation_id = m.op
                      join public.invoice_installments ii on ii.id = oi.installment_id
                      left join public.receivable_charges rc on rc.installment_id = oi.installment_id
                      join public.pdd_bands pb on pb.funder_id = f and m.me - coalesce(rc.due_date, ii.due_date) between pb.from_days and coalesce(pb.to_days, 100000)
                     where m.me <= v_today and coalesce(rc.status, 'open') <> 'cancelled' and (rc.status is distinct from 'paid' or (rc.paid_at at time zone 'America/Sao_Paulo')::date > m.me)
                     group by 1, 2),
           cum as (select m.op, m.me, coalesce(p.c, 0) c from mon m left join prov p on p.op = m.op and p.me = m.me where m.me <= v_today)
      select cu.op, b2.legal_name, cu.me, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.me), 0) delta
        from cum cu join base b2 on b2.op = cu.op
    loop
      continue when abs(r.delta) < 0.01 or r.me < v_start;
      v_src := 'pdd:' || r.op || ':' || to_char(r.me, 'YYYYMM'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.me, 'PDD ' || to_char(r.me, 'MM/YYYY') || ' · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_key(f, 'dc_vencer'), 's', r.delta), jsonb_build_object('a', public._acct_key(f, 'rend_apropriar'), 's', -r.delta)));
    end loop;
  end if;
  analyze pg_temp._valid;$q$],
  $q$'pdd:' || r.op$q$);
