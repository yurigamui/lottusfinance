set test.today = '2026-12-11';
insert into public.operations (funder_id, status, gross_amount, net_amount, paid_at, instrument, monthly_rate, rate_kind, start_date)
select '00000000-0000-0000-0000-0000000000f1', 'perf', 10000 + g, 9500, case when g % 10 = 9 then null else '2026-09-15'::timestamptz end,
       case when g <= 100 then 'cessao' when g <= 160 then 'nota_comercial' else 'fluxo_futuro' end::public.op_instrument, 1, 'pre', '2026-09-15'
  from generate_series(1, 200) g;
insert into public.stub_note select o.id, jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Mensal'), 'schedule',
    (select jsonb_agg(jsonb_build_object('seq', n, 'due_date', (date '2026-10-15' + (n * 30)), 'opening', 100000, 'interest', 1000, 'installment', 1000, 'closing', 100000, 'status', case when n < 3 then 'paid' else 'pending' end) order by n) from generate_series(1, 12) n))
  from public.operations o where o.status = 'perf' and o.instrument = 'nota_comercial';
insert into public.debenture_series (funder_id, kind, emission, series, unit_price, indexer, individual_accrual)
select '00000000-0000-0000-0000-0000000000f1', 'debenture', 'perf', 'S' || g, 1000, 'pre', g % 2 = 0 from generate_series(1, 10) g;
insert into public.debenture_valuations select s.id, d::date, 1000 + (d::date - date '2026-01-01') from public.debenture_series s, generate_series('2026-01-01'::date, '2026-12-11'::date, interval '1 day') d where s.emission = 'perf';
insert into public.debenture_subscriptions (series_id, amount, quantity, unit_price, status, pay_date)
select s.id, 1000, 1, 1000, 'paid', date '2026-02-01' + g from public.debenture_series s, generate_series(1, 30) g where s.emission = 'perf';
