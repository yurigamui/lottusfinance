-- Partners: série com rendimento "por período" (indexer 'period', ex.: 1ª Emissão 1ª Série, 25% ao período) só valoriza
-- no resgate: a valorização do passivo e a despesa de valorização são lançadas na data de cada resgate, apenas sobre
-- a quantidade resgatada (ganho = bruto resgatado - custo). As debêntures em circulação ficam ao custo.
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
    union
    select r.pay_date from public.debenture_redemptions r
     where p_freq = 'redemption' and r.series_id = p_series and r.kind = 'resgate' and r.status = 'paid' and r.pay_date is not null
  ) q where d between p_from and p_to order by d $function$;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public._acct_post_val(uuid,uuid,date,date,uuid)'::regprocedure);
  n := d;
  n := replace(n, 'case when s.kind = ''debenture'' and s.valuation_by_ops then ''ops''', 'case when s.kind = ''debenture'' and s.indexer = ''period'' then ''redemption'' when s.kind = ''debenture'' and s.valuation_by_ops then ''ops''');
  n := replace(n, '(''monthly'', ''ops'')', '(''monthly'', ''ops'', ''redemption'')');
  n := replace(n, 'coalesce(public._lot_pu(p.series_id, coalesce(lb.from_date, p.d), coalesce(lb.base_unit, p.up), p.e), p.up), 2)', 'case when exists (select 1 from public.debenture_series ps where ps.id = p.series_id and ps.indexer = ''period'') then coalesce(lb.base_unit, p.up) else coalesce(public._lot_pu(p.series_id, coalesce(lb.from_date, p.d), coalesce(lb.base_unit, p.up), p.e), p.up) end, 2)');
  if n = d or position('''redemption'' when' in n) = 0 or position('ps.indexer' in n) = 0 or position('''monthly'', ''ops'', ''redemption''' in n) = 0 then raise exception 'patch _acct_post_val incompleto'; end if;
  execute n;
end $$;
