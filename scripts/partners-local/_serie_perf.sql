\set ON_ERROR_STOP on
-- Massa de teste: F4 com 20 séries x 12 integralizações ao longo de ~3 anos (dados fictícios). P.U. do stub é um select indexado: o custo real de _lot_pu em produção pode ser maior.
do $$ declare f uuid := t.id('f4'); s uuid; i int; j int;
begin
  for i in 1..20 loop
    insert into public.debenture_series (funder_id, kind, emission, series, issue_date, maturity) values (f, 'debenture', ((i - 1) / 10 + 5) || 'ª', (i % 10 + 1)::text, '2024-01-01', '2028-12-31') returning id into s;
    perform t.mkpu(s, '2024-01-01', '2027-06-01', 1000, 0.0003);
    for j in 0..11 loop perform t.mklot(f, s, date '2024-01-05' + j * 80 + i, 1 + (i + j) % 7, 1000); end loop;
  end loop;
end $$;
analyze;
select (select count(*) from public.debenture_subscriptions where funder_id = t.id('f4')) as integralizacoes, (select count(*) from public.debenture_series where funder_id = t.id('f4')) as series \gset
\echo massa: :integralizacoes integralizações em :series séries
select t.clock('2026-12-07');
create function t.timeit(p_new boolean) returns table(ms numeric, entradas int) language plpgsql as $$
declare t0 timestamptz;
begin
  delete from public.acct_entries where funder_id = t.id('f4'); t0 := clock_timestamp();
  if p_new then perform public._acct_sync(t.id('f4')); else perform public._acct_sync_prod(t.id('f4')); end if;
  return query select round(extract(epoch from clock_timestamp() - t0) * 1000, 0), (select count(*)::int from public.acct_entries where funder_id = t.id('f4'));
end $$;
select 'produção (mensal, sem evento), 1ª' as caso, * from t.timeit(false);
select 'produção (mensal, sem evento), 2ª' as caso, * from t.timeit(false);
select 'novo, padrão mensal, 1ª' as caso, * from t.timeit(true);
select 'novo, padrão mensal, 2ª' as caso, * from t.timeit(true);
update public.debenture_series set valuation_freq = 'daily' where funder_id = t.id('f4');
select 'novo, DIÁRIA em todas as séries' as caso, * from t.timeit(true);
update public.debenture_series set valuation_freq = 'biweekly' where funder_id = t.id('f4');
select 'novo, quinzenal' as caso, * from t.timeit(true);
update public.debenture_series set valuation_freq = 'quarterly' where funder_id = t.id('f4');
select 'novo, trimestral' as caso, * from t.timeit(true);
update public.debenture_series set valuation_freq = 'daily' where funder_id = t.id('f4');
select 'novo, DIÁRIA de novo (recomeça de trimestral)' as caso, * from t.timeit(true);
-- 2ª execução seguida (tudo já lançado e igual: não grava nada)
do $$ declare t0 timestamptz := clock_timestamp(); begin perform public._acct_sync(t.id('f4')); raise notice '  novo, DIÁRIA, 2ª execução seguida (nada a gravar): % ms', round(extract(epoch from clock_timestamp() - t0) * 1000); end $$;
do $$ declare t0 timestamptz := clock_timestamp(); begin perform public._acct_series_sync(t.id('f4'), (select id from public.debenture_series where funder_id = t.id('f4') limit 1)); raise notice '  sync incremental de UMA série diária: % ms', round(extract(epoch from clock_timestamp() - t0) * 1000); end $$;
do $$ declare t0 timestamptz; s uuid := (select id from public.debenture_series where funder_id = t.id('f4') limit 1); begin delete from public.acct_entries where source like 'val:' || s || ':%'; t0 := clock_timestamp(); perform public._acct_series_sync(t.id('f4'), s); raise notice '  sync incremental de UMA série diária, do zero (~1.000 lançamentos): % ms', round(extract(epoch from clock_timestamp() - t0) * 1000); end $$;
-- plano de execução da consulta de valorização diária (cópia da consulta do _acct_sync; o stub de _lot_pu entra como função)
select t.id('f4') as f4 \gset
begin;
create temp table _al on commit drop as select * from public._acct_alloc(:'f4');
explain (analyze, buffers, timing off, summary on)
with lots as (select b.id, b.series_id, b.quantity q, b.unit_price up, b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b where b.funder_id = :'f4' and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= date '2026-12-07'),
ser as (select s.id, s.valuation_freq fq, s.maturity from public.debenture_series s where s.id in (select l.series_id from lots l)),
sched as materialized (select s.id sid, p.e from ser s cross join lateral public._series_points(s.id, s.fq, (select min(l.d) from lots l where l.series_id = s.id), date '2026-12-07', s.maturity) p(e)),
pts as (select l.*, sc.e from lots l join sched sc on sc.sid = l.series_id and sc.e >= l.d),
acc as (select p.id, p.e, sum(al.qty) q, sum(al.val) v from pts p join pg_temp._al al on al.sub_id = p.id and al.red_date <= p.e group by p.id, p.e),
cc as (select p.id, p.series_id, p.e, round(greatest(p.q - coalesce(a.q, 0), 0) * coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up), 2) - p.amount + coalesce(a.v, 0) c
         from pts p left join acc a on a.id = p.id and a.e = p.e)
select count(*), sum(x) from (select cc.id, cc.e, cc.c - coalesce(lag(cc.c) over (partition by cc.id order by cc.e), 0) x from cc) q;
rollback;
