create or replace function t.as_user(k text) returns void language plpgsql as $$ begin perform set_config('test.uid', t.id(k)::text, false); end $$;
grant usage on schema t to authenticated, anon; grant execute on all functions in schema t to authenticated, anon; grant select on all tables in schema t to authenticated, anon;
-- A) resgate pago COM evento diferente da regra
do $$ declare it record; pid uuid; r jsonb; n text;
begin
  select * into it from public.stub_items where label = 'Resgate · 1ª · B';
  perform t.as_user('u1'); set local role authenticated;
  r := public.partner_treasury_pay(jsonb_build_object('kind','resgate','ref_id',it.ref_id,'account_id',t.id('acc'),'event_id',t.id('ev_desp')));
  reset role;
  select id, event_id into pid, r from (select p.id, to_jsonb(p.event_id) event_id from public.fund_payments p where ref_id = it.ref_id) z;
  perform t.ok(r::text = to_jsonb(t.id('ev_desp'))::text, 'A1 pagamento grava o evento escolhido');
  perform public._acct_post(it.funder_id, current_date, 'A', 'pay:' || pid, jsonb_build_array(jsonb_build_object('a', t.id('bank'), 's', -200), jsonb_build_object('a', t.id('resg'), 's', 200)));
  perform t.ok((select debit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid and l.account_id = t.id('desp')) = 200, 'A2 contabilidade usa o evento escolhido (debita Despesa), não a regra');
  perform t.ok(not exists (select 1 from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid and l.account_id = t.id('resg')), 'A3 a regra pg_resgate não foi aplicada por cima');
  perform t.ok((select sum(debit) - sum(credit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid) = 0, 'A4 lançamento balanceado');
  set local role authenticated;
  n := (select x->>'event' from jsonb_array_elements(public.partner_treasury_list()) x where x->>'ref_id' = it.ref_id::text);
  perform t.ok(n = 'Despesa administrativa', 'A5 lista devolve o nome do evento: ' || n);
  reset role;
end $$;
-- B) pagamento SEM evento: lista mostra nulo e a regra (se houver) continua valendo
do $$ declare it record; pid uuid; ev jsonb;
begin
  select * into it from public.stub_items where kind = 'comissao_operacao';
  perform t.as_user('u1'); set local role authenticated;
  perform public.partner_treasury_pay(jsonb_build_object('kind','comissao_operacao','ref_id',it.ref_id,'account_id',t.id('acc')));
  select x into ev from jsonb_array_elements(public.partner_treasury_list()) x where x->>'ref_id' = it.ref_id::text;
  reset role;
  perform t.ok(ev->'event' = 'null'::jsonb and ev->>'status' = 'paid', 'B1 sem evento escolhido: event nulo na lista');
  select id into pid from public.fund_payments where ref_id = it.ref_id;
  perform public._acct_post(it.funder_id, current_date, 'B', 'pay:' || pid, jsonb_build_array(jsonb_build_object('a', t.id('bank'), 's', -50), jsonb_build_object('a', t.id('desp'), 's', 50)));
  perform t.ok((select debit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid and l.account_id = t.id('desp')) = 50, 'B2 sem evento e sem regra: lançamento original preservado');
end $$;
-- C) evento inválido: inativo, de outro fundo, inexistente
do $$ declare it record; k text; ok boolean;
begin
  select * into it from public.stub_items where kind = 'escrituracao';
  perform t.as_user('u1'); set local role authenticated;
  foreach k in array array['ev_off','ev_f2'] loop
    ok := false;
    begin perform public.partner_treasury_pay(jsonb_build_object('kind','escrituracao','ref_id',it.ref_id,'account_id',t.id('acc'),'event_id',t.id(k))); exception when others then ok := sqlerrm = 'not_found'; end;
    perform t.ok(ok, 'C evento recusado (' || k || ')');
  end loop;
  reset role;
  perform t.ok(not exists (select 1 from public.fund_payments where ref_id = it.ref_id), 'C2 recusa não deixa pagamento pela metade');
end $$;
-- D) avulso: mantém o evento do agendamento e permite trocar ao pagar
do $$ declare ref uuid := gen_random_uuid(); ref2 uuid := gen_random_uuid(); ev jsonb;
begin
  insert into public.fund_payments (funder_id, kind, ref_id, status, amount, who, label, due_date, direction, event_id) values
    (t.id('f1'), 'avulso', ref, 'pending', 10, 'Fornecedor Exemplo', 'Taxa', current_date, 'out', t.id('ev_resg')),
    (t.id('f1'), 'avulso', ref2, 'pending', 11, 'Fornecedor Exemplo', 'Taxa 2', current_date, 'out', t.id('ev_resg'));
  perform t.as_user('u1'); set local role authenticated;
  perform public.partner_treasury_pay(jsonb_build_object('kind','avulso','ref_id',ref,'account_id',t.id('acc')));
  perform public.partner_treasury_pay(jsonb_build_object('kind','avulso','ref_id',ref2,'account_id',t.id('acc'),'event_id',t.id('ev_desp')));
  select x into ev from jsonb_array_elements(public.partner_treasury_list()) x where x->>'ref_id' = ref::text; reset role;
  perform t.ok(ev->>'event' = 'Pagamento de resgate', 'D1 avulso sem escolha mantém o evento do agendamento');
  perform t.ok((select event_id from public.fund_payments where ref_id = ref2) = t.id('ev_desp'), 'D2 avulso com escolha troca o evento');
end $$;
-- E) isolamento, grants e idempotência
do $$ declare c int;
begin
  perform t.as_user('u2'); set local role authenticated;
  select count(*) into c from jsonb_array_elements(public.partner_treasury_list()) x where x->>'who' like '%Exemplo%';
  reset role; perform t.ok(c = 0, 'E1 outro fundo não vê movimentações do F1');
  perform t.ok(has_function_privilege('authenticated', 'public.partner_treasury_pay(jsonb)', 'execute') and has_function_privilege('authenticated', 'public.partner_treasury_list()', 'execute'), 'E2 authenticated executa pay e list');
  perform t.ok(not has_function_privilege('anon', 'public.partner_treasury_pay(jsonb)', 'execute') and not has_function_privilege('anon', 'public.partner_treasury_list()', 'execute'), 'E3 anon não executa');
  perform t.ok(not has_function_privilege('authenticated', 'public._acct_post(uuid,date,text,text,jsonb)', 'execute'), 'E4 _acct_post segue interna');
end $$;
-- F) regressão: o pagamento de linha de base (sem evento, regra pg_resgate) segue lançando igual depois da migração
do $$ declare pid uuid;
begin
  select p.id into pid from public.fund_payments p join public.stub_items i on i.ref_id = p.ref_id where i.label = 'Resgate · 1ª · A';
  delete from public.acct_entries where source = 'pay:' || pid;
  perform public._acct_post(t.id('f1'), current_date, 'base', 'pay:' || pid, jsonb_build_array(jsonb_build_object('a', t.id('bank'), 's', -100), jsonb_build_object('a', t.id('desp'), 's', 100)));
  perform t.ok((select debit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'pay:' || pid and l.account_id = t.id('resg')) = 100, 'F1 regressão: sem evento no pagamento, a regra continua valendo');
end $$;

-- G) tipo do evento validado no servidor (recebimento num pagamento é recusado)
do $$ declare it record; ok boolean := false; rcv uuid;
begin
  insert into public.acct_events (funder_id, name, kind) values (t.id('f1'), 'Aporte exemplo', 'recebimento') returning id into rcv;
  select * into it from public.stub_items where kind = 'escrituracao';
  perform t.as_user('u1'); set local role authenticated;
  begin perform public.partner_treasury_pay(jsonb_build_object('kind','escrituracao','ref_id',it.ref_id,'account_id',t.id('acc'),'event_id',rcv)); exception when others then ok := sqlerrm = 'not_found'; end;
  reset role; perform t.ok(ok, 'G1 evento de recebimento recusado num pagamento');
end $$;
-- H) lista sem agrupar: um lançamento por linha, com evento e contraparte
do $$ declare arr jsonb; n int; r jsonb; pid uuid;
begin
  select p.id into pid from public.fund_payments p where p.event_id = t.id('ev_desp') and p.kind = 'resgate';
  perform t.as_user('u1'); set local role authenticated;
  arr := public.partner_acct_entry_list(); reset role;
  select count(*) into n from public.acct_entries where funder_id = t.id('f1');
  perform t.ok(jsonb_array_length(arr) = n, 'H1 uma linha por lançamento (sem agrupar): ' || n);
  select x into r from jsonb_array_elements(arr) x where x->>'key' = 'e:' || (select id from public.acct_entries where source = 'pay:' || pid);
  perform t.ok(r->>'event' = 'Despesa administrativa' and r->>'kind' = 'Pagamento' and jsonb_array_length(r->'lines') = 2, 'H2 lançamento traz o evento escolhido, tipo e contas');
  perform t.ok((select count(*) from jsonb_array_elements(arr) x where x->>'event' is null) >= 1, 'H3 lançamentos sem evento aparecem com evento nulo');
  perform t.as_user('u2'); set local role authenticated;
  perform t.ok(jsonb_array_length(public.partner_acct_entry_list()) = 0, 'H4 outro fundo não vê os lançamentos'); reset role;
  perform t.ok(not has_function_privilege('anon', 'public.partner_acct_entry_list(int)', 'execute') and has_function_privilege('authenticated', 'public.partner_acct_entry_list(int)', 'execute'), 'H5 grants de partner_acct_entries');
end $$;
-- I) o evento do lançamento acompanha uma troca de evento mesmo com as mesmas contas
do $$ declare pid uuid; e1 uuid;
begin
  select p.id into pid from public.fund_payments p where p.event_id = t.id('ev_desp') and p.kind = 'resgate';
  update public.fund_payments set event_id = t.id('ev_resg') where id = pid;
  perform public._acct_post(t.id('f1'), current_date, 'A', 'pay:' || pid, jsonb_build_array(jsonb_build_object('a', t.id('bank'), 's', -200), jsonb_build_object('a', t.id('resg'), 's', 200)));
  perform t.ok((select ev.name from public.acct_entries e join public.acct_events ev on ev.id = e.event_id where e.source = 'pay:' || pid) = 'Pagamento de resgate', 'I1 troca de evento atualiza o lançamento');
end $$;
