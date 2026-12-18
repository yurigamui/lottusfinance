\set ON_ERROR_STOP 0
insert into public.funder_members values ('aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000001');
insert into public.debenture_series values ('d0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','open',1000),('d0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','open',100);
insert into public.operations (id, funder_id, status, gross_amount, series_id) values
 ('a0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','paid',500,'d0000000-0000-0000-0000-000000000001'),
 ('a0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','settled',500,'d0000000-0000-0000-0000-000000000001'),
 ('a0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001','rejected',900,null),
 ('a0000000-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000001','paid',500,null),
 ('a0000000-0000-0000-0000-000000000005','99999999-0000-0000-0000-000000000009','paid',5,null);
create temp table r(n text, ok boolean);
create function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
-- antes da migração: paga é recusada
insert into r select 'antes: paga recusada (invalid_status)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002')$$) = 'invalid_status';
\i /home/user/lottusfinance/supabase/migrations/20261219200000_partners_lastro_troca_livre.sql
insert into r select 'paga troca de série (cabe: 100 livre? não: 500>100 => series_full)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002')$$) = 'series_full';
insert into r select 'paga troca para série com folga', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-000000000001')$$) = 'ok';
insert into r select 'liquidada troca para série sem folga (não ocupa a série)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000002')$$) = 'ok';
insert into r select 'liquidada: série gravada', (select series_id from public.operations where id='a0000000-0000-0000-0000-000000000002') = 'd0000000-0000-0000-0000-000000000002';
insert into r select 'recusada com 900 troca (não ocupa)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000003','d0000000-0000-0000-0000-000000000002')$$) = 'ok';
insert into r select 'paga limpa o lastro (null)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004',null)$$) = 'ok';
insert into r select 'paga: lastro limpo', (select series_id from public.operations where id='a0000000-0000-0000-0000-000000000004') is null;
insert into r select 'operação de outro fundo = not_found', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000005','d0000000-0000-0000-0000-000000000001')$$) = 'not_found';
insert into r select 'série inexistente = not_found', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-0000000000ff')$$) = 'not_found';
insert into r select 'auditoria guarda série anterior e situação', exists (select 1 from public.funder_changes where details ? 'previous_series_id' and details->>'status' = 'paid');
insert into r select 'ACL preservada (authenticated sim, anon não)', has_function_privilege('authenticated','public.partner_set_operation_series(uuid,uuid)','execute') and not has_function_privilege('anon','public.partner_set_operation_series(uuid,uuid)','execute');
-- (B) tipo de parcela e tranches
create function pg_temp.sched(inst text, amort text, rate numeric, n int) returns jsonb language sql as $$ select public._manual_schedule(inst, 1200, rate, n, date '2027-01-10', 1, amort) $$;
create function pg_temp.sumamt(j jsonb) returns numeric language sql as $$ select sum((e->>'amount')::numeric) from jsonb_array_elements(j) e $$;
insert into r select 'price (nota): igual ao cálculo atual', pg_temp.sched('nota_comercial','price',0.02,4) = public._manual_schedule('nota_comercial',1200,0.02,4,date '2027-01-10',1);
insert into r select 'amort nula = price', public._manual_schedule('nota_comercial',1200,0.02,4,date '2027-01-10',1,null) = public._manual_schedule('nota_comercial',1200,0.02,4,date '2027-01-10',1);
insert into r select 'sac: 4 parcelas decrescentes (300+24, 300+18, 300+12, 300+6)', (select array_agg((e->>'amount')::numeric order by (e->>'number')::int) from jsonb_array_elements(pg_temp.sched('nota_comercial','sac',0.02,4)) e) = array[324.00,318.00,312.00,306.00];
insert into r select 'sac: principal soma 1200 (parcelas - juros)', pg_temp.sumamt(pg_temp.sched('nota_comercial','sac',0.02,4)) = 1260.00;
insert into r select 'bullet: juros 24 por mês e 1200+24 no fim', (select array_agg((e->>'amount')::numeric order by (e->>'number')::int) from jsonb_array_elements(pg_temp.sched('nota_comercial','bullet',0.02,4)) e) = array[24.00,24.00,24.00,1224.00];
insert into r select 'bullet com taxa 0: parcela única no último vencimento', pg_temp.sched('ccb','bullet',0,4) = '[{"number":"1","due_date":"2027-04-10","amount":1200}]'::jsonb;
insert into r select 'sac com taxa 0: divisão igual', (select array_agg((e->>'amount')::numeric) from jsonb_array_elements(pg_temp.sched('ccb','sac',0,4)) e) = array[300.00,300.00,300.00,300.00];
insert into r select 'cessão sac = divisão igual (igual ao atual)', pg_temp.sched('cessao','sac',0.02,3) = public._manual_schedule('cessao',1200,0.02,3,date '2027-01-10',1);
insert into r select 'cessão bullet: parcela única no último vencimento', pg_temp.sched('cessao','bullet',0.02,3) = '[{"number":"1","due_date":"2027-03-10","amount":1200}]'::jsonb;
insert into r select 'amortização inválida recusa', pg_temp.try($$select public._manual_schedule('ccb',1200,0.02,4,date '2027-01-10',1,'xyz')$$) = 'invalid_input';
insert into r select 'sac nota: sem resíduo (última parcela fecha o saldo)', (select (e->>'amount')::numeric from jsonb_array_elements(pg_temp.sched('nota_comercial','sac',0.03,7)) e order by (e->>'number')::int desc limit 1) > 0;
-- preview/create
insert into r select 'preview sac devolve itens do sac', (public.partner_manual_preview('{"instrument":"ccb","amount":1200,"monthly_rate":0.02,"n":4,"first_due":"2027-01-10","amortization":"sac"}'::jsonb)->>'gross')::numeric = 1260.00;
insert into r select 'preview sem amortization = comportamento atual', public.partner_manual_preview('{"instrument":"ccb","amount":1200,"monthly_rate":0.02,"n":4,"first_due":"2027-01-10"}'::jsonb) = public._manual_pricing('ccb',1200,0.02,public._manual_schedule('ccb',1200,0.02,4,date '2027-01-10',1),date '2026-12-18');
create temp table cr as select public.partner_manual_create('{"instrument":"ccb","amount":1200,"monthly_rate":0.02,"n":4,"first_due":"2027-01-10","amortization":"bullet","tranches":[{"release_date":"2027-01-05","amount":700},{"release_date":"2026-12-30","amount":500}]}'::jsonb) j;
insert into r select 'create: amortization gravada', (select amortization from public.operations where id = (select (j->>'id')::uuid from cr)) = 'bullet';
insert into r select 'create: 2 tranches, seq por data (30/12 = 1)', (select array_agg(seq order by seq) from public.operation_tranches where operation_id = (select (j->>'id')::uuid from cr)) = array[1,2] and (select amount from public.operation_tranches where operation_id = (select (j->>'id')::uuid from cr) and seq = 1) = 500;
insert into r select 'create: soma das tranches errada = tranches_sum', pg_temp.try($$select public.partner_manual_create('{"instrument":"ccb","amount":1200,"monthly_rate":0.02,"n":4,"first_due":"2027-01-10","tranches":[{"release_date":"2027-01-05","amount":700}]}'::jsonb)$$) = 'tranches_sum';
insert into r select 'create: tranche sem data = invalid_input', pg_temp.try($$select public.partner_manual_create('{"instrument":"ccb","amount":1200,"monthly_rate":0.02,"n":4,"first_due":"2027-01-10","tranches":[{"amount":1200}]}'::jsonb)$$) = 'invalid_input';
insert into r select 'create: erro não deixa tranche nem operação nova (atomicidade da chamada)', (select count(*) from public.operations where instrument = 'ccb') = 1;
create temp table cr2 as select public.partner_manual_create('{"instrument":"cessao","amount":1000,"monthly_rate":0.02,"n":2,"first_due":"2027-02-10"}'::jsonb) j;
insert into r select 'create cessão sem amortization/tranches: nada novo', (select amortization from public.operations where id = (select (j->>'id')::uuid from cr2)) is null and not exists (select 1 from public.operation_tranches where operation_id = (select (j->>'id')::uuid from cr2));
create temp table pv as select (public.partner_manual_preview('{"instrument":"cessao","amount":1000,"monthly_rate":0.02,"n":2,"first_due":"2027-02-10"}'::jsonb)->>'net')::numeric net;
create temp table cr3 as select public.partner_manual_create(jsonb_build_object('instrument','cessao','amount',1000,'monthly_rate',0.02,'n',2,'first_due','2027-02-10','tranches',jsonb_build_array(jsonb_build_object('release_date','2027-01-20','amount',(select net from pv))))) j;
insert into r select 'create cessão: tranche única = valor presente (líquido)', (select amount from public.operation_tranches where operation_id = (select (j->>'id')::uuid from cr3)) = (select net from pv);
select (case when ok then 'ok   ' else 'FALHA' end)||' '||n from r;
select 'falhas: '||count(*) filter (where not ok)||' de '||count(*) from r;
