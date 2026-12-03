-- LINHA DE BASE (antes da migração): resgate pago sem evento escolhido, lançado pela regra 'pg_resgate'
do $$ declare it record; pid uuid; r jsonb;
begin
  select * into it from public.stub_items where label = 'Resgate · 1ª · A';
  insert into public.fund_payments (funder_id, kind, ref_id, account_id, status, method, amount, paid_at) values (it.funder_id, 'resgate', it.ref_id, t.id('acc'), 'paid', 'manual', 100, now()) returning id into pid;
  perform public._acct_post(it.funder_id, current_date, 'base', 'pay:' || pid, jsonb_build_array(jsonb_build_object('a', t.id('bank'), 's', -100), jsonb_build_object('a', t.id('desp'), 's', 100)));
  perform t.ok((select debit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid and l.account_id = t.id('resg')) = 100, 'BASE: sem evento no pagamento, a regra pg_resgate debita Resgates a pagar');
end $$;
