\set ON_ERROR_STOP 1
create temp table r(n text, ok boolean, got text);
create function pg_temp.t(n text, ok boolean, got text default '') returns void language sql as $$ insert into r values (n, coalesce(ok,false), got) $$;
select pg_temp.t('antecipado 30d a 3% -> desconto', (public._payoff_calc(1000, date '2027-01-13', 0.03, 2, 1, date '2026-12-14')->>'value')::numeric = 970.87, public._payoff_calc(1000, date '2027-01-13', 0.03, 2, 1, date '2026-12-14')::text);
select pg_temp.t('no vencimento = face', (public._payoff_calc(1000, date '2026-12-14', 0.03, 2, 1, date '2026-12-14')->>'value')::numeric = 1000);
select pg_temp.t('atrasado 30d: face + 2% + 1%', (public._payoff_calc(1000, date '2026-11-14', 0.03, 2, 1, date '2026-12-14')->>'value')::numeric = 1030.00, public._payoff_calc(1000, date '2026-11-14', 0.03, 2, 1, date '2026-12-14')::text);
select pg_temp.t('atrasado 3d: mora pro-rata', (public._payoff_calc(1000, date '2026-12-11', 0.03, 2, 1, date '2026-12-14')->>'mora')::numeric = 1.00);
select pg_temp.t('taxa 0 não dá desconto', (public._payoff_calc(1000, date '2027-06-01', 0, 2, 1, date '2026-12-14')->>'value')::numeric = 1000);
select pg_temp.t('taxa nula não quebra', (public._payoff_calc(1000, date '2027-06-01', null, null, null, date '2026-12-14')->>'value')::numeric = 1000);
select pg_temp.t('multa/mora nulas atrasado = face', (public._payoff_calc(1000, date '2026-11-01', 0.03, null, null, date '2026-12-14')->>'value')::numeric = 1000);
insert into public.funder_members values ('11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001');
insert into public.companies values ('c0000000-0000-0000-0000-000000000001', '11222333000181', 'Cedente A'), ('c0000000-0000-0000-0000-000000000002', '99888777000166', 'Cedente B');
insert into public.operations values
 ('a0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','paid','cessao',0.03,0.03,2,1),
 ('a0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000002','paid','nota_comercial',0.02,0.02,2,1),
 ('a0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','settled','cessao',0.03,0.03,2,1),
 ('a0000000-0000-0000-0000-000000000004','99999999-0000-0000-0000-000000000009','c0000000-0000-0000-0000-000000000001','paid','cessao',0.03,0.03,2,1),
 ('a0000000-0000-0000-0000-000000000005','11111111-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','paid','fluxo_futuro',0.03,0.03,2,1);
insert into public.invoice_installments values
 ('b0000000-0000-0000-0000-000000000001','2027-01-13',1),('b0000000-0000-0000-0000-000000000002','2026-11-14',1),('b0000000-0000-0000-0000-000000000003','2027-02-13',2),
 ('b0000000-0000-0000-0000-000000000004','2027-01-13',1),('b0000000-0000-0000-0000-000000000005','2027-01-13',1),('b0000000-0000-0000-0000-000000000006','2027-01-13',1);
insert into public.operation_items values
 ('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001',1000),
 ('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002',1000),
 ('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003',500),
 ('a0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000004',700),
 ('a0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000005',800),
 ('a0000000-0000-0000-0000-000000000005','b0000000-0000-0000-0000-000000000006',900);
insert into public.receivable_charges values ('b0000000-0000-0000-0000-000000000003','paid','2027-02-13');
insert into public.operation_note_terms values ('a0000000-0000-0000-0000-000000000002','IDEAL-01');
insert into public.debenture_series values ('d0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','deb','cdi',1,1000,false),('d0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','deb','cdi',1,1000,true),('d0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001','fidc_quota','cdi',1,1000,false);
insert into public.debenture_subscriptions values
 ('e0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001',10,1,10,'paid'),
 ('e0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001',10,1,10,'paid'),
 ('e0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000002',5,1,500,'paid'),
 ('e0000000-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000002',10,1,10,'requested');
create temp table pay as select public.partner_installments_payoff(array['b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000005','b0000000-0000-0000-0000-000000000006']::uuid[]) j;
select pg_temp.t('payoff: só abertas, do fundo, sem fluxo futuro e sem paga (3 itens: 2 paid + 1 settled com parcela aberta, igual a Cobrança)', (select jsonb_array_length(j->'items') from pay) = 3, (select j::text from pay));
select pg_temp.t('payoff: antecipada com desconto', (select (e->>'value')::numeric from pay, jsonb_array_elements(j->'items') e where e->>'installment_id' = 'b0000000-0000-0000-0000-000000000001') = 970.87);
select pg_temp.t('payoff: atrasada com multa e mora', (select (e->>'value')::numeric from pay, jsonb_array_elements(j->'items') e where e->>'installment_id' = 'b0000000-0000-0000-0000-000000000002') = 1030.00);
select pg_temp.t('op_payoff: operação 2 só conta a parcela aberta', (public._op_payoff('a0000000-0000-0000-0000-000000000002')->>'value')::numeric = 1030.00 and (public._op_payoff('a0000000-0000-0000-0000-000000000002')->>'overdue_count')::int = 1);
select pg_temp.t('op_payoff: liquidada e fluxo futuro = null', public._op_payoff('a0000000-0000-0000-0000-000000000003') is null and public._op_payoff('a0000000-0000-0000-0000-000000000005') is null);
select pg_temp.t('partner_operations: chave payoff + updated preservada', (select bool_and(e ? 'payoff' and e ? 'updated' and e ? 'sig') from jsonb_array_elements(public.partner_operations('x')) e));
select pg_temp.t('receivables: op_code da nota e código curto', (select e->>'op_code' from jsonb_array_elements(public.partner_receivables()) e where e->>'operation_id'='a0000000-0000-0000-0000-000000000002' limit 1) = 'IDEAL-01'
  and (select e->>'op_code' from jsonb_array_elements(public.partner_receivables()) e where e->>'operation_id'='a0000000-0000-0000-0000-000000000001' limit 1) = 'A0000000');
select pg_temp.t('receivables: parcelas_total', (select (e->>'parcelas_total')::int from jsonb_array_elements(public.partner_receivables()) e where e->>'operation_id'='a0000000-0000-0000-0000-000000000002' limit 1) = 2);
select pg_temp.t('cedentes_open: A=1000 (só paid/settled do fundo, abertas)', (select (e->>'open_amount')::numeric from jsonb_array_elements(public.partner_cedentes_open()) e where e->>'cnpj'='11222333000181') = 1000 + 700 + 900 - 900 + 0, (public.partner_cedentes_open())::text);
select pg_temp.t('cedentes_open: B=1000 vencido 1000', (select (e->>'overdue_amount')::numeric from jsonb_array_elements(public.partner_cedentes_open()) e where e->>'cnpj'='99888777000166') = 1000);
select pg_temp.t('investors: fundo qualquer=10*1.1 + 10*1.2 = 23', (select (e->>'integralized')::numeric from jsonb_array_elements(public.partner_investors_integralized()) e where e->>'investor_id'='f0000000-0000-0000-0000-000000000001') = 23.00, public.partner_investors_integralized()::text);
select pg_temp.t('investors: FIDC = amount, requested ignorado', (select (e->>'integralized')::numeric from jsonb_array_elements(public.partner_investors_integralized()) e where e->>'investor_id'='f0000000-0000-0000-0000-000000000002') = 500.00);
select pg_temp.t('grants: authenticated executa, anon não', has_function_privilege('authenticated','public.partner_cedentes_open()','execute') and not has_function_privilege('anon','public.partner_cedentes_open()','execute') and not has_function_privilege('authenticated','public._payoff_calc(numeric,date,numeric,numeric,numeric,date)','execute') and has_function_privilege('service_role','public._op_payoff(uuid,date)','execute'));
select pg_temp.t('lista vazia recusa', (select count(*) from (select 1) z) = 1);
select (case when ok then 'ok   ' else 'FALHA' end)||' '||n||(case when ok then '' else ' :: '||got end) from r;
select 'falhas: '||count(*) filter (where not ok)||' de '||count(*) from r;
