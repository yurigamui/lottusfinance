set test.today = '2026-12-11'; set test.uid = '00000000-0000-0000-0000-0000000000c1';
create table public.perf_h (k text, h text, ms numeric);
do $$ declare t0 timestamptz; h1 text; h2 text; begin
  t0 := clock_timestamp(); select md5(string_agg(r::text, '|' order by r->>'id')) into h1 from public.partner_operations('all') r;
  insert into public.perf_h values ('ops', h1, extract(milliseconds from clock_timestamp() - t0));
  t0 := clock_timestamp(); select md5(string_agg(r::text, '|' order by r->>'id')) into h2 from public.partner_series_list() r;
  insert into public.perf_h values ('series', h2, extract(milliseconds from clock_timestamp() - t0));
end $$;
select 'antes · partner_operations (todas, ' || (select count(*) from public.partner_operations('all')) || ' linhas): ' || round(ms, 1) || ' ms' from public.perf_h where k = 'ops';
select 'antes · partner_series_list: ' || round(ms, 1) || ' ms' from public.perf_h where k = 'series';
