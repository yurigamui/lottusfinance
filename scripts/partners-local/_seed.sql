create schema t;
create function t.ok(c boolean, msg text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALHOU: %', msg; end if; raise notice 'ok  %', msg; end $$;
create table t.ids (k text primary key, v uuid);
create function t.id(k text) returns uuid language sql as $$ select v from t.ids where k = $1 $$;
do $$ declare f1 uuid; f2 uuid; u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); bank uuid; resg uuid; desp uuid; ev uuid; f1b uuid;
begin
  insert into public.funders default values returning id into f1; insert into public.funders default values returning id into f2;
  insert into public.funder_members (funder_id, user_id) values (f1, u1), (f2, u2);
  insert into public.funder_bank_accounts (funder_id, label) values (f1, 'Conta F1') returning id into f1b;
  insert into public.acct_accounts (funder_id, code, name, system_key) values (f1, '1.1', 'Banco', 'banco') returning id into bank;
  insert into public.acct_accounts (funder_id, code, name) values (f1, '2.1', 'Resgates a pagar') returning id into resg;
  insert into public.acct_accounts (funder_id, code, name) values (f1, '3.1', 'Despesa administrativa') returning id into desp;
  insert into t.ids values ('f1', f1), ('f2', f2), ('u1', u1), ('u2', u2), ('bank', bank), ('resg', resg), ('desp', desp), ('acc', f1b);
  -- eventos de F1: resgate (D resgates a pagar / C banco) e despesa (D despesa / C banco), um inativo
  insert into public.acct_events (funder_id, name, kind) values (f1, 'Pagamento de resgate', 'pagamento') returning id into ev;
  insert into public.acct_event_lines (event_id, account_id, side, pos) values (ev, resg, 'D', 0), (ev, null, 'C', 1); insert into t.ids values ('ev_resg', ev);
  insert into public.acct_events (funder_id, name, kind) values (f1, 'Despesa administrativa', 'pagamento') returning id into ev;
  insert into public.acct_event_lines (event_id, account_id, side, pos) values (ev, desp, 'D', 0), (ev, null, 'C', 1); insert into t.ids values ('ev_desp', ev);
  insert into public.acct_events (funder_id, name, kind, active) values (f1, 'Evento inativo', 'pagamento', false) returning id into ev; insert into t.ids values ('ev_off', ev);
  insert into public.acct_events (funder_id, name, kind) values (f2, 'Evento de outro fundo', 'pagamento') returning id into ev; insert into t.ids values ('ev_f2', ev);
  -- regra parametrizada hoje em produção (escopo lottus): resgate -> Pagamento de resgate
  insert into public.acct_rules values (f1, 'lottus', 'pg_resgate', t.id('ev_resg'));
  insert into public.stub_items (funder_id, kind, ref_id, label, who, amount, ref_date) values
    (f1, 'resgate', gen_random_uuid(), 'Resgate · 1ª · A', 'Investidor Exemplo', 100, current_date),
    (f1, 'resgate', gen_random_uuid(), 'Resgate · 1ª · B', 'Investidor Exemplo B', 200, current_date),
    (f1, 'comissao_operacao', gen_random_uuid(), 'Comissão · operação', 'Originador Exemplo', 50, current_date),
    (f1, 'escrituracao', gen_random_uuid(), 'Escrituração', 'Escriturador Exemplo', 30, current_date);
end $$;
grant usage on schema auth, public to authenticated, anon;
