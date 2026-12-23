-- Partners: séries com valorização atrelada aos juros das operações passam a valorizar NO DIA do recebimento
-- (antes: acumulado por mês, com ponderação proporcional). O ganho do dia = juros recebidos / valor atual das
-- debêntures já integralizadas antes daquele dia (cada lote pelo seu PU), então uma integralização posterior
-- (PU 1.000) só participa das valorizações seguintes. A contabilização (despesa x passivo da série) passa a
-- ter um ponto por data de recebimento.

-- 1) Índice da série por operações, um passo por data de recebimento
create or replace function public._series_ops_index(p_series uuid, p_date date)
 returns numeric
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_idx numeric := 1; v_c0 numeric := 0; r record; l record; v_base numeric; ed date[] := '{}'; ei numeric[] := '{}'; k int;
begin
  for r in
    select q.d, public._series_ops_cum(p_series, q.d) c
      from (select distinct (rc.paid_at at time zone 'America/Sao_Paulo')::date d
              from public.receivable_charges rc join public.operations o on o.id = rc.operation_id
             where o.series_id = p_series and o.status::text in ('paid', 'settled') and o.instrument::text <> 'fluxo_futuro' and rc.status = 'paid') q
     where q.d <= p_date order by q.d
  loop
    v_base := 0;
    for l in select b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b
              where b.series_id = p_series and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) < r.d
    loop
      k := (select max(i) from generate_subscripts(ed, 1) i where ed[i] <= l.d);
      v_base := v_base + l.amount * v_idx / coalesce(ei[k], 1);
    end loop;
    if v_base > 0 and r.c > v_c0 then v_idx := round(v_idx * (1 + (r.c - v_c0) / v_base), 12); end if;
    v_c0 := r.c; ed := ed || r.d; ei := ei || v_idx;
  end loop;
  return v_idx;
end $function$;

-- 2) Pontos contábeis 'ops' = datas de recebimento
create or replace function public._series_points(p_series uuid, p_freq text, p_from date, p_to date, p_maturity date)
 returns setof date
 language sql
 stable
 set search_path to ''
as $function$
  select d from (
    select g::date d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g where p_freq = 'daily'
    union
    select (g + interval '1 month - 1 day')::date from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') g
     where p_freq in ('biweekly', 'monthly')
        or (p_freq = 'quarterly' and extract(month from g) in (3, 6, 9, 12))
        or (p_freq = 'semiannual' and extract(month from g) in (6, 12))
        or (p_freq = 'annual' and extract(month from g) = 12)
    union
    select (g + interval '14 days')::date from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') g where p_freq = 'biweekly'
    union
    select p_maturity where p_freq = 'maturity' and p_maturity is not null
    union
    select a.point_date from public.debenture_series_acct_points a where p_freq = 'manual' and a.series_id = p_series
    union
    select (rc.paid_at at time zone 'America/Sao_Paulo')::date
      from public.receivable_charges rc join public.operations o on o.id = rc.operation_id
     where p_freq = 'ops' and o.series_id = p_series and o.status::text in ('paid', 'settled') and o.instrument::text <> 'fluxo_futuro' and rc.status = 'paid'
  ) q where d between p_from and p_to order by d $function$;

-- 3) _acct_post_val: série por operações usa pontos 'ops' (tratados como os mensais: variação por lote entre pontos)
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public._acct_post_val(uuid,uuid,date,date,uuid)'::regprocedure);
  n := d;
  n := replace(n, 'case when s.kind = ''debenture'' then s.valuation_freq else ''monthly'' end fq', 'case when s.kind = ''debenture'' and s.valuation_by_ops then ''ops'' when s.kind = ''debenture'' then s.valuation_freq else ''monthly'' end fq');
  n := replace(n, 'select q.series_id sid, q.e, ''monthly''::text fq, sr.vev, sum(q.x) xs, sum(q.c) cs', 'select q.series_id sid, q.e, sr.fq, sr.vev, sum(q.x) xs, sum(q.c) cs');
  n := replace(n, 'where cc.series_id in (select id from ser where fq = ''monthly'')', 'where cc.series_id in (select id from ser where fq in (''monthly'', ''ops''))');
  n := replace(n, 'group by q.series_id, q.e, sr.vev', 'group by q.series_id, q.e, sr.fq, sr.vev');
  n := replace(n, 'join ser sr on sr.id = cc.series_id and sr.fq <> ''monthly''', 'join ser sr on sr.id = cc.series_id and sr.fq not in (''monthly'', ''ops'')');
  n := replace(n, 'case when ag.fq = ''monthly'' and exists', 'case when ag.fq in (''monthly'', ''ops'') and exists');
  n := replace(n, 'when ag.fq = ''monthly'' then ag.xs', 'when ag.fq in (''monthly'', ''ops'') then ag.xs');
  if n = d or position('''ops''' in n) = 0 or (length(n) - length(replace(n, '''ops''', ''))) / 5 < 5 then raise exception 'patch _acct_post_val nao aplicado por inteiro'; end if;
  execute n;
end $$;
