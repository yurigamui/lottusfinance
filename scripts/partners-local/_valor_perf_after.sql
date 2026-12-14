set test.today = '2026-12-11'; set test.uid = '00000000-0000-0000-0000-0000000000c1';
do $$ declare t0 timestamptz; h1 text; h2 text; ms1 numeric; ms2 numeric; b1 text; b2 text; n int; begin
  t0 := clock_timestamp(); select md5(string_agg((r - 'updated')::text, '|' order by r->>'id')), count(*) into h1, n from public.partner_operations('all') r; ms1 := extract(milliseconds from clock_timestamp() - t0);
  t0 := clock_timestamp(); select md5(string_agg((r - 'integralized_value')::text, '|' order by r->>'id')) into h2 from public.partner_series_list() r; ms2 := extract(milliseconds from clock_timestamp() - t0);
  select h into b1 from public.perf_h where k = 'ops'; select h into b2 from public.perf_h where k = 'series';
  raise notice 'depois · partner_operations (% linhas): % ms (antes: % ms)', n, round(ms1, 1), (select round(ms, 1) from public.perf_h where k = 'ops');
  raise notice 'depois · partner_series_list: % ms (antes: % ms)', round(ms2, 1), (select round(ms, 1) from public.perf_h where k = 'series');
  raise notice 'contrato · linhas de partner_operations sem a chave nova iguais às de antes: %', h1 = b1;
  raise notice 'contrato · linhas de partner_series_list sem a chave nova iguais às de antes: %', h2 = b2;
  raise notice 'perf · notas com valor: %, fluxo futuro com valor: %, cessão null: %', (select count(*) from public.partner_operations('all') r where r->>'status' = 'perf' and r->>'instrument' = 'nota_comercial' and r->'updated'->>'value' is not null),
     (select count(*) from public.partner_operations('all') r where r->>'status' = 'perf' and r->>'instrument' = 'fluxo_futuro' and r->'updated'->>'value' is not null),
     (select count(*) from public.partner_operations('all') r where r->>'status' = 'perf' and r->>'instrument' = 'cessao' and r->'updated'->>'value' is null);
end $$;
