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

select t.clock('2026-12-07');
create function t.timeit(p_new boolean) returns table(ms numeric, entradas int) language plpgsql as $$
declare t0 timestamptz;
begin
  delete from public.acct_entries where funder_id = t.id('f4'); t0 := clock_timestamp();
  if p_new then perform public._acct_sync(t.id('f4')); else perform public._acct_sync_prod(t.id('f4')); end if;
  return query select round(extract(epoch from clock_timestamp() - t0) * 1000, 0), (select count(*)::int from public.acct_entries where funder_id = t.id('f4'));
end $$;
