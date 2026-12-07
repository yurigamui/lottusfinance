-- Dados FICTÍCIOS (exemplo) para os testes de série: fundo F1 (regressão), F2 (isolamento), F3 (periodicidades), F4 (desempenho).
do $$ declare f uuid; k text; b uuid;
begin
  insert into public.funders (id) select gen_random_uuid() from generate_series(1, 2); -- F3 e F4 (sem membros: só para a lógica de sync)
  insert into t.ids select 'f' || (row_number() over () + 2), id from (select id from public.funders where id not in (t.id('f1'), t.id('f2')) order by id) q;
  update public.funders set acct_start = date '2024-01-01';
  for f in select id from public.funders loop
    foreach k in array array['deb_pagar','dc_vencer','rend_apropriar','ir_retido','iof_retido','comissoes_pagar','fornecedores','resgates_pagar','desp_comissao','desp_escrit','desp_rend_deb','desp_diversa','a_classificar'] loop
      insert into public.acct_accounts (funder_id, code, name, system_key) values (f, '9.' || k, k, k);
    end loop;
    if not exists (select 1 from public.acct_accounts where funder_id = f and system_key = 'banco') then insert into public.acct_accounts (funder_id, code, name, system_key) values (f, '1.1', 'Banco', 'banco'); end if;
    insert into public.funder_parties (funder_id, legal_name) values (f, 'Investidor Exemplo');
  end loop;
end $$;
-- contas auxiliares e eventos (F1 e F2)
do $$ declare f uuid; ev uuid; a1 uuid; a2 uuid; a3 uuid; who text;
begin
  foreach who in array array['f1','f2'] loop
    f := t.id(who);
    insert into public.acct_accounts (funder_id, code, name) values (f, '3.9.1', 'Conta A (' || who || ')') returning id into a1;
    insert into public.acct_accounts (funder_id, code, name) values (f, '3.9.2', 'Conta B (' || who || ')') returning id into a2;
    insert into public.acct_accounts (funder_id, code, name) values (f, '3.9.3', 'Conta C (' || who || ')') returning id into a3;
    insert into t.ids values (who || '_a', a1), (who || '_b', a2), (who || '_c', a3);
    insert into public.acct_events (funder_id, name, kind) values (f, 'Recebimento de debêntures', 'recebimento') returning id into ev;
    insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (ev, null, 'D', 100, 0), (ev, a3, 'C', 100, 1); insert into t.ids values (who || '_ev_rec', ev);
    insert into public.acct_events (funder_id, name, kind) values (f, 'Recebimento sem banco', 'recebimento') returning id into ev;
    insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (ev, a1, 'D', 100, 0), (ev, a3, 'C', 100, 1); insert into t.ids values (who || '_ev_rec_nobank', ev);
    insert into public.acct_events (funder_id, name, kind) values (f, 'Apropriação de valorização', 'apropriacao') returning id into ev;
    insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (ev, a1, 'D', 100, 0), (ev, a2, 'C', 100, 1); insert into t.ids values (who || '_ev_apr', ev);
    insert into public.acct_events (funder_id, name, kind) values (f, 'Apropriação 70/30', 'apropriacao') returning id into ev;
    insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (ev, a1, 'D', 70, 0), (ev, a2, 'D', 30, 1), (ev, a3, 'C', 100, 2); insert into t.ids values (who || '_ev_apr73', ev);
  end loop;
end $$;
-- séries, P.U. e integralizações de F1 (regressão) e F2
create function t.mkpu(p_series uuid, p_from date, p_to date, p_base numeric, p_rate numeric) returns void language sql as $$
  insert into public.stub_pu select p_series, d::date, round(p_base * power(1 + p_rate, d::date - p_from), 8) from generate_series(p_from, p_to, interval '1 day') d $$;
create function t.mklot(p_f uuid, p_s uuid, p_date date, p_qty numeric, p_up numeric) returns uuid language sql as $$
  insert into public.debenture_subscriptions (funder_id, series_id, investor_id, amount, quantity, unit_price, pay_date) values (p_f, p_s, (select id from public.funder_parties where funder_id = p_f limit 1), p_qty * p_up, p_qty, p_up, p_date) returning id $$;
do $$ declare f uuid := t.id('f1'); s1 uuid; s2 uuid; s3 uuid; l2 uuid; red uuid; g uuid; s uuid;
begin
  insert into public.debenture_series (funder_id, kind, emission, series, issue_date, maturity) values (f, 'debenture', '1ª', 'Única', '2024-01-01', '2028-12-31') returning id into s1;
  insert into public.debenture_series (funder_id, kind, emission, series, issue_date) values (f, 'debenture', '1ª', '2', '2025-06-01') returning id into s2;
  insert into public.debenture_series (funder_id, kind, emission, series) values (f, 'fidc_quota', '2ª', 'Única') returning id into s3;
  insert into t.ids values ('s1', s1), ('s2', s2), ('s3', s3);
  perform t.mkpu(s1, '2024-01-01', '2029-01-01', 1000, 0.0003);
  -- S2: sobe, cai 1,5 a cada dia por 20 dias (desvalorização) e volta a subir
  insert into public.stub_pu select s2, d::date, 1000 + (d::date - date '2025-06-01') * 0.25 - greatest(least(d::date - date '2026-02-28', 20), 0) * 1.5 - (case when d::date > date '2026-03-20' then 0 else 0 end) from generate_series(date '2025-06-01', date '2029-01-01', interval '1 day') d;
  perform t.mkpu(s3, '2025-01-01', '2029-01-01', 1000, 0.0002);
  perform t.mklot(f, s1, '2024-01-31', 10, 1000); l2 := t.mklot(f, s1, '2024-02-29', 8, 1000); perform t.mklot(f, s1, '2024-03-15', 5, 1000); perform t.mklot(f, s1, '2025-01-10', 7, 1000);
  perform t.mklot(f, s1, '2025-12-31', 3, 1000); perform t.mklot(f, s1, '2026-12-01', 4, 1000);
  perform t.mklot(f, s2, '2025-06-15', 6, 1000); perform t.mklot(f, s2, '2025-08-31', 4, 1000); perform t.mklot(f, s2, '2026-02-10', 5, 1000);
  perform t.mklot(f, s3, '2025-03-01', 9, 1000);
  insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price) values (f, s1, (select id from public.funder_parties where funder_id = f limit 1), 'pending', 1000, 1, 1000);
  insert into public.debenture_redemptions (funder_id, investor_id, status, cost, gain, gross, iof, ir, pay_date) values (f, (select id from public.funder_parties where funder_id = f limit 1), 'paid', 4000, 146, 4146, 0, 20, '2025-04-30') returning id into red;
  insert into public.stub_alloc values (l2, red, '2025-04-30', 4, 4000);
  -- F2
  f := t.id('f2');
  insert into public.debenture_series (funder_id, kind, emission, series, issue_date, maturity) values (f, 'debenture', '1ª', 'Única', '2024-01-01', '2028-12-31') returning id into g;
  insert into t.ids values ('s_f2', g);
  perform t.mkpu(g, '2024-01-01', '2029-01-01', 1000, 0.0003); perform t.mklot(f, g, '2025-02-15', 10, 1000);
  -- F3: um lote (periodicidades)
  f := t.id('f3');
  insert into public.debenture_series (funder_id, kind, emission, series, issue_date, maturity) values (f, 'debenture', '3ª', 'Única', '2025-12-01', '2026-12-31') returning id into s;
  insert into t.ids values ('s3a', s);
  perform t.mkpu(s, '2025-12-01', '2029-01-01', 1000, 0.0004); perform t.mklot(f, s, '2025-12-20', 1, 1000);
end $$;
create or replace function t.as_user(k text) returns void language plpgsql as $$ begin perform set_config('test.uid', t.id(k)::text, false); end $$;
create function t.clock(d text) returns void language sql as $$ select set_config('test.today', d, false) $$;
create function t.snap(f uuid) returns jsonb language sql volatile as $$ select coalesce(jsonb_agg(jsonb_build_object('s', e.source, 'd', e.entry_date, 'h', e.history, 'sig', e.sig, 'ev', e.event_id) order by e.source), '[]'::jsonb) from public.acct_entries e where e.funder_id = f $$;
-- regressão: a de produção (cópia fiel) x a nova, do zero, no relógio informado
create function t.cmp(f uuid, d text) returns boolean language plpgsql as $$
declare a jsonb; b jsonb;
begin
  perform t.clock(d);
  delete from public.acct_entries where funder_id = f; perform public._acct_sync_prod(f); a := t.snap(f);
  delete from public.acct_entries where funder_id = f; perform public._acct_sync(f); b := t.snap(f);
  if a <> b then raise notice 'DIFERENÇA em %: prod=% novo=%', d, jsonb_array_length(a), jsonb_array_length(b); end if;
  return a = b and jsonb_array_length(a) > 0;
end $$;
-- lançamentos de valorização de uma série: (data, valor líquido na conta de despesa de valorização)
create function t.vals(f uuid, s uuid) returns table(src text, d date, amt numeric, ev uuid) language sql volatile as $$
  select e.source, e.entry_date, coalesce(sum(l.debit - l.credit) filter (where a.id is not null), 0), e.event_id from public.acct_entries e left join public.acct_lines l on l.entry_id = e.id left join public.acct_accounts a on a.id = l.account_id and a.system_key like 'emvalg:%'
   where e.funder_id = f and e.source like 'val:' || s || ':%' group by e.source, e.entry_date, e.event_id order by e.entry_date $$;
grant usage on schema t to authenticated, anon; grant execute on all functions in schema t to authenticated, anon; grant select on all tables in schema t to authenticated, anon;
