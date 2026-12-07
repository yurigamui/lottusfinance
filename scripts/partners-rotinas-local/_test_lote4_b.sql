\set ON_ERROR_STOP on
-- LOTE 4, parte B: rotinas de vencimento para cedente/usuário/sacado com modelo, pessoas escolhidas, reenvio e isolamento. Relógio simulado (Brasília = UTC-3).
create or replace function public.t(p_name text, p_ok boolean) returns void language plpgsql as $$ begin if not p_ok then raise exception 'FALHOU: %', p_name; end if; raise notice 'ok  %', p_name; end $$;
create or replace function public.expect_err(p_sql text, p_err text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then if sqlerrm <> p_err then raise exception 'FALHOU: esperava % e veio %', p_err, sqlerrm; end if; raise notice 'ok  erro % para: %', p_err, left(p_sql, 70); return; end;
  raise exception 'FALHOU: deveria dar erro % em: %', p_err, left(p_sql, 70);
end $$;
-- ---------- regressão do sacado (mesmo cenário da parte A, agora com a função nova) ----------
truncate public.remind_log, public.charge_reminders;
select public.t('B: sacado sem modelo, 1ª execução envia', public.run_fund_reminders() >= 3);
select public.t('B: 2ª execução seguida não reenvia', public.run_fund_reminders() = 0);
select public.t('B: mesmos passos e tipos que a função antiga (sem diferença nos dois sentidos)',
  not exists (select 1 from (select installment_id, step, kind from public.remind_log where installment_id in (select md5('golden' || k)::uuid from generate_series(1, 8) k) except select * from public.golden_log) a)
  and not exists (select 1 from (select * from public.golden_log except select installment_id, step, kind from public.remind_log where installment_id in (select md5('golden' || k)::uuid from generate_series(1, 8) k)) b));
select public.t('B: sacado sem modelo não gerou e-mail pelo caminho novo nem registro em fund_routine_sends', (select count(*) from public.sent_log) = 0 and (select count(*) from public.fund_routine_sends) = 0);
-- ---------- cenário ----------
insert into public.funders (id, reminders_on, legal_name, trade_name) values ('aaaaaaaa-0000-0000-0000-0000000000b1', false, 'Fundo Um Ltda', 'Fundo Um'), ('aaaaaaaa-0000-0000-0000-0000000000b2', false, 'Fundo Dois Ltda', null), ('aaaaaaaa-0000-0000-0000-0000000000b3', false, 'Fundo Três Ltda', 'Fundo Três');
insert into auth.users values ('99000000-0000-0000-0000-000000000001', 'ana@fundo1.test'), ('99000000-0000-0000-0000-000000000002', 'bruno@fundo1.test'), ('99000000-0000-0000-0000-000000000003', 'carla@fundo1.test'), ('99000000-0000-0000-0000-000000000004', 'dora@fundo2.test'), ('99000000-0000-0000-0000-000000000005', 'eva@fundo3.test');
insert into public.funder_members (id, funder_id, user_id, name, active) values
 ('bbbbbbbb-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b1', '99000000-0000-0000-0000-000000000001', 'Ana Admin', true),
 ('bbbbbbbb-0000-0000-0000-0000000000b2', 'aaaaaaaa-0000-0000-0000-0000000000b1', '99000000-0000-0000-0000-000000000002', 'Bruno Equipe', true),
 ('bbbbbbbb-0000-0000-0000-0000000000b3', 'aaaaaaaa-0000-0000-0000-0000000000b1', '99000000-0000-0000-0000-000000000003', 'Carla Inativa', false),
 ('bbbbbbbb-0000-0000-0000-0000000000b4', 'aaaaaaaa-0000-0000-0000-0000000000b2', '99000000-0000-0000-0000-000000000004', 'Dora Outro Fundo', true),
 ('bbbbbbbb-0000-0000-0000-0000000000b5', 'aaaaaaaa-0000-0000-0000-0000000000b3', '99000000-0000-0000-0000-000000000005', 'Eva Fundo Três', true);
insert into public.companies values ('dddddddd-0000-0000-0000-0000000000c1', 'Cedente Um Ltda', '11111111000111'), ('dddddddd-0000-0000-0000-0000000000c2', 'Cedente Dois SA', '22222222000122'), ('dddddddd-0000-0000-0000-0000000000c3', 'Cedente Três ME', '55555555000155');
insert into public.funder_parties (id, funder_id, kind, legal_name, cnpj, email, representatives) values
 ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'cedente', 'Cedente Um Ltda', '11111111000111', 'c1@exemplo.test', null),
 ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'cedente', 'Cedente Dois SA', '22222222000122', null, '[{"email":"REP2@exemplo.test"}]'),
 ('c1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'cedente', 'Cedente Três ME', '55555555000155', 'c3@exemplo.test', null),
 ('c1000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-0000000000b2', 'cedente', 'Cedente Um Ltda (fundo 2)', '11111111000111', 'c1-fundo2@exemplo.test', null),
 ('5a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'sacado', 'Sacado Um <b>SA</b>', '33333333000133', 's1@exemplo.test', null),
 ('5a000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'sacado', 'Sacado Dois', '44444444000144', 's2@exemplo.test', null),
 ('5a000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'sacado', 'Sacado Falha', '66666666000166', 'falha@exemplo.test', null),
 ('5a000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-0000000000b2', 'sacado', 'Sacado Um (fundo 2)', '33333333000133', 's1-fundo2@exemplo.test', null),
 ('5a000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000b3', 'sacado', 'Sacado Fundo 3 A', '33333333000133', 'f3a@exemplo.test', null),
 ('5a000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-0000000000b3', 'sacado', 'Sacado Fundo 3 B', '44444444000144', 'f3b@exemplo.test', null);
insert into public.operations (id, company_id, funder_id, status, gross_amount, net_amount, monthly_rate, created_at, paid_at) values
 ('eeeeeeee-0000-0000-0000-0000000000a1', 'dddddddd-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'paid', 1, 1, 0.01, now(), now()),
 ('eeeeeeee-0000-0000-0000-0000000000a2', 'dddddddd-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'paid', 1, 1, 0.01, now(), now()),
 ('eeeeeeee-0000-0000-0000-0000000000a3', 'dddddddd-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000b2', 'paid', 1, 1, 0.01, now(), now()),
 ('eeeeeeee-0000-0000-0000-0000000000a4', 'dddddddd-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000b3', 'paid', 1, 1, 0.01, now(), now());
create or replace function public.mk_par(p_op uuid, p_key text, p_due date, p_amt numeric, p_scnpj text, p_sname text, p_nf text default null) returns void language plpgsql as $$
begin
  insert into public.invoices values (md5('inv' || p_key)::uuid, coalesce(p_nf, p_key), p_sname, p_scnpj);
  insert into public.invoice_installments values (md5('ins' || p_key)::uuid, md5('inv' || p_key)::uuid, '1', p_due, p_amt);
  insert into public.operation_items values (p_op, md5('ins' || p_key)::uuid, p_amt, 0, 0);
end $$;
-- hoje simulado = 2026-12-07 (segunda). F1: a,b,c vencem em 10/12 (passo -3), d vence hoje (passo 0), f vencida em 01/12 (cedente 2), g do sacado falha em 10/12
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a1', 'a', '2026-12-10', 1000, '33333333000133', 'Sacado Um <b>SA</b>', '100');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a1', 'b', '2026-12-10', 2000, '44444444000144', 'Sacado Dois', '101');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a2', 'c', '2026-12-10', 3000, '33333333000133', 'Sacado Um <b>SA</b>', '102');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a2', 'd', '2026-12-07', 4000, '44444444000144', 'Sacado Dois', 'NO-0123abcd');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a2', 'f', '2026-12-01', 500, '33333333000133', 'Sacado Um <b>SA</b>', '103');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a1', 'g', '2026-12-10', 700, '66666666000166', 'Sacado Falha', '104');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a3', 'e', '2026-12-10', 9999, '33333333000133', 'Sacado Um (fundo 2)', '999');   -- outro fundo: nunca pode aparecer nos e-mails do fundo 1
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a4', 'h1', '2026-12-10', 100, '33333333000133', 'Sacado Fundo 3 A', '301');
select public.mk_par('eeeeeeee-0000-0000-0000-0000000000a4', 'h2', '2026-12-10', 200, '44444444000144', 'Sacado Fundo 3 B', '302');
insert into public.fund_notification_templates (id, funder_id, name, subject, body, attachment) values
 ('77000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'Aviso de vencimento', 'Vence {{periodo}} · {{fundo}} · {{nome}}', E'Olá, {{nome}}.\nSão {{qtd}} parcela(s), total {{total}}, de {{fundo}}, em {{periodo}}:\n{{lista}}', null),
 ('77000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'Com relatório', 'Relatório', 'Segue o relatório.', 'operacoes:last_30'),
 ('77000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'Com anexo por parcela', 'Vence {{periodo}}', E'Olá, {{nome}}.\nSão {{qtd}} parcela(s), total {{total}}, de {{fundo}}, em {{periodo}}:\n{{lista}}', 'vencidos'),
 ('77000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-0000000000b2', 'Modelo do fundo 2', 'F2', 'F2', null);
-- ---------- RPC: validações (como administrador do fundo 1) ----------
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b1';
set role authenticated;
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"investidor","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001"}'::jsonb) $q$, 'audience_not_allowed');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"originador","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001"}'::jsonb) $q$, 'audience_not_allowed');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}]}'::jsonb) $q$, 'template_required');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"usuario","due_rules":[{"days":0}]}'::jsonb) $q$, 'template_required');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000009"}'::jsonb) $q$, 'not_found');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000002"}'::jsonb) $q$, 'attachment_internal_only');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"sacado","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000002"}'::jsonb) $q$, 'attachment_internal_only');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"party_id":"5a000000-0000-0000-0000-000000000001"}]}'::jsonb) $q$, 'invalid_recipient');   -- sacado numa rotina de cedente
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"party_id":"c1000000-0000-0000-0000-000000000009"}]}'::jsonb) $q$, 'invalid_recipient');   -- cedente de outro fundo
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"usuario","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"member_id":"bbbbbbbb-0000-0000-0000-0000000000b4"}]}'::jsonb) $q$, 'invalid_recipient');   -- usuário de outro fundo
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"usuario","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"party_id":"c1000000-0000-0000-0000-000000000001"}]}'::jsonb) $q$, 'invalid_recipient');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","audience":"investidor","content":"resumo_carteira","frequency":"daily","recipients":[{"party_id":"c1000000-0000-0000-0000-000000000001"}]}'::jsonb) $q$, 'recipients_not_allowed');
select public.expect_err($q$ select public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","audience":"cedente","due_rules":[{"days":0}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":"abc"}'::jsonb) $q$, 'invalid_input');
select public.expect_err($q$ select public.partner_notif_recipients('investidor') $q$, 'invalid_input');
-- limite de 200 pessoas
reset role;
insert into public.funder_parties (id, funder_id, kind, legal_name, cnpj, email) select md5('lim' || k)::uuid, 'aaaaaaaa-0000-0000-0000-0000000000b1', 'cedente', 'Lote ' || k, lpad(k::text, 14, '7'), 'lote' || k || '@exemplo.test' from generate_series(1, 201) k;
set role authenticated;
select public.t('200 pessoas: aceita', (select public.partner_notif_routine_save((select jsonb_build_object('name','Limite 200','trigger_kind','due','audience','cedente','due_rules','[{"days":0}]'::jsonb,'template_id','77000000-0000-0000-0000-000000000001','active',false,'recipients', jsonb_agg(jsonb_build_object('party_id', md5('lim' || k)::uuid))) from generate_series(1,200) k)) is not null));
reset role;
select public.t('200 pessoas gravadas', (select count(*) from public.fund_routine_recipients rr join public.fund_notification_routines r on r.id = rr.routine_id where r.name = 'Limite 200') = 200);
set role authenticated;
select public.expect_err($q$ select public.partner_notif_routine_save((select jsonb_build_object('name','Limite 201','trigger_kind','due','audience','cedente','due_rules','[{"days":0}]'::jsonb,'template_id','77000000-0000-0000-0000-000000000001','recipients', jsonb_agg(jsonb_build_object('party_id', md5('lim' || k)::uuid))) from generate_series(1,201) k)) $q$, 'too_many_recipients');
-- busca de pessoas: só do fundo 1, por nome ou CNPJ, com limite de 50
select public.t('busca de cedentes: só os do fundo 1 (204 no total; devolve no máximo 50)', jsonb_array_length(public.partner_notif_recipients('cedente')) = 50);
select public.t('busca por nome', jsonb_array_length(public.partner_notif_recipients('cedente', 'três')) = 1 and public.partner_notif_recipients('cedente', 'Cedente Três')->0->>'doc' = '55555555000155');
select public.t('busca por CNPJ com máscara', public.partner_notif_recipients('cedente', '11.111.111/0001-11')->0->>'name' = 'Cedente Um Ltda' and jsonb_array_length(public.partner_notif_recipients('cedente', '11.111.111/0001-11')) = 1);
select public.t('busca não vaza cedente de outro fundo', not (public.partner_notif_recipients('cedente', 'fundo 2')::text like '%fundo 2%'));
select public.t('busca de usuários: só ativos do fundo 1', jsonb_array_length(public.partner_notif_recipients('usuario')) = 2 and not (public.partner_notif_recipients('usuario')::text like '%Carla%' or public.partner_notif_recipients('usuario')::text like '%Dora%'));
select public.t('busca com curinga % não vira "tudo"', jsonb_array_length(public.partner_notif_recipients('sacado', '%')) = 0);
-- rotinas do cenário (fundo 1)
select public.partner_notif_routine_save('{"name":"Venc sacado c/ modelo","trigger_kind":"due","audience":"sacado","send_hour":9,"due_rules":[{"days":-3,"kind":"lembrete"},{"days":0,"kind":"vencimento"}],"template_id":"77000000-0000-0000-0000-000000000001"}'::jsonb) is not null;
select public.partner_notif_routine_save('{"name":"Venc cedente","trigger_kind":"due","audience":"cedente","send_hour":9,"due_rules":[{"days":-3}],"template_id":"77000000-0000-0000-0000-000000000001"}'::jsonb) is not null;
select public.partner_notif_routine_save('{"name":"Venc usuários","trigger_kind":"due","audience":"usuario","send_hour":9,"due_rules":[{"days":-3},{"days":0}],"template_id":"77000000-0000-0000-0000-000000000003"}'::jsonb) is not null;
select public.partner_notif_routine_save('{"name":"Venc usuário com relatório","trigger_kind":"due","audience":"usuario","send_hour":23,"active":false,"due_rules":[{"days":-3}],"template_id":"77000000-0000-0000-0000-000000000002"}'::jsonb) is not null;
reset role;
select public.t('rotina de usuário com relatório de gestão é aceita (anexo só vai à equipe)', exists (select 1 from public.fund_notification_routines where name = 'Venc usuário com relatório'));
-- desliga o que não faz parte do cenário (outras rotinas dos testes anteriores e as 200 do limite)
update public.fund_notification_routines set active = false where name in ('Limite 200', 'Venc usuário com relatório') or funder_id not in ('aaaaaaaa-0000-0000-0000-0000000000b1');
update public.fund_notification_routines set active = false where funder_id = 'aaaaaaaa-0000-0000-0000-0000000000b1' and trigger_kind = 'date';
-- ---------- R2: envio com modelo, relógio simulado ----------
truncate public.sent_log, public.run_log;
select public.t('08:30 BRT (antes das 9h): não envia', public.run_fund_reminders('2026-12-07 11:30:00+00') = 0 and (select count(*) from public.sent_log) = 0);
select public.t('09:30 BRT: envia sacado (S1 1 + S2 2 + S3 1) + cedente (C1 1 + C2 1) + usuários (2 membros x 2 passos) = 10 e-mails', public.run_fund_reminders('2026-12-07 12:30:00+00') = 10);
select public.t('sacado Um: 1 e-mail, só as parcelas dele (a e c = R$ 4.000,00), vencimento 10/12/2026',
  (select count(*) from public.sent_log where to_email = 's1@exemplo.test') = 1
  and (select txt from public.sent_log where to_email = 's1@exemplo.test') like '%São 2 parcela(s), total R$ 4.000,00, de Fundo Um, em 10/12/2026:%'
  and (select subject from public.sent_log where to_email = 's1@exemplo.test') = 'Vence 10/12/2026 · Fundo Um · Sacado Um <b>SA</b>');
select public.t('sacado Um: lista com data, valor, NF e sem o valor do outro fundo (9.999) nem de outro sacado',
  (select txt from public.sent_log where to_email = 's1@exemplo.test') like '%• 10/12/2026 · R$ 1.000,00 · NF 100/1%' and (select txt from public.sent_log where to_email = 's1@exemplo.test') like '%• 10/12/2026 · R$ 3.000,00 · NF 102/1%'
  and (select txt from public.sent_log where to_email = 's1@exemplo.test') not like '%9.999%' and (select txt from public.sent_log where to_email = 's1@exemplo.test') not like '%2.000,00%');
select public.t('sacado Dois: 2 e-mails (um por momento da regra): 10/12 (b) e hoje (d, "Título")',
  (select count(*) from public.sent_log where to_email = 's2@exemplo.test') = 2
  and exists (select 1 from public.sent_log where to_email = 's2@exemplo.test' and txt like '%1 parcela(s), total R$ 2.000,00%em 10/12/2026%')
  and exists (select 1 from public.sent_log where to_email = 's2@exemplo.test' and txt like '%1 parcela(s), total R$ 4.000,00%em 07/12/2026%• 07/12/2026 · R$ 4.000,00 · Título%'));
select public.t('cedente Um: a, b e g (R$ 3.700,00), com o nome do sacado escapado; nada do fundo 2 (e = 9.999)',
  (select count(*) from public.sent_log where to_email = 'c1@exemplo.test') = 1
  and (select txt from public.sent_log where to_email = 'c1@exemplo.test') like '%3 parcela(s), total R$ 3.700,00%'
  and (select txt from public.sent_log where to_email = 'c1@exemplo.test') like '%Sacado Um &lt;b&gt;SA&lt;/b&gt;%'
  and (select txt from public.sent_log where to_email = 'c1@exemplo.test') not like '%9.999%' and (select txt from public.sent_log where to_email = 'c1@exemplo.test') not like '%<b>%');
select public.t('cedente Dois: e-mail vem do representante (minúsculo) e só a parcela c (R$ 3.000,00)',
  (select count(*) from public.sent_log where to_email = 'rep2@exemplo.test') = 1 and (select txt from public.sent_log where to_email = 'rep2@exemplo.test') like '%1 parcela(s), total R$ 3.000,00%');
select public.t('cedente Três e cedentes do lote (sem parcela) e cedente do fundo 2: nenhum e-mail', (select count(*) from public.sent_log where to_email in ('c3@exemplo.test', 'c1-fundo2@exemplo.test') or to_email like 'lote%') = 0);
select public.t('usuários: ativos recebem 2 e-mails cada (passos -3 e 0), inativo e de outro fundo não',
  (select count(*) from public.sent_log where to_email = 'ana@fundo1.test') = 2 and (select count(*) from public.sent_log where to_email = 'bruno@fundo1.test') = 2
  and (select count(*) from public.sent_log where to_email in ('carla@fundo1.test', 'dora@fundo2.test')) = 0);
select public.t('usuário do fundo vê TODAS as parcelas do fundo 1 do dia (a,b,c,g = R$ 6.700,00), nunca as do fundo 2',
  exists (select 1 from public.sent_log where to_email = 'ana@fundo1.test' and txt like '%4 parcela(s), total R$ 6.700,00%') and not exists (select 1 from public.sent_log where to_email like '%@fundo1.test' and txt like '%9.999%'));
select public.t('anexo por parcela do modelo chega ao cedente/usuário pela função de anexos', exists (select 1 from public.sent_log where to_email = 'ana@fundo1.test' and att = '[{"base":true}]'::jsonb));
select public.t('e-mail leva kind notificacao_fundo e routine_id', (select count(*) from public.sent_log where kind = 'notificacao_fundo' and meta ? 'routine_id') = 10);
-- ---------- R4: reenvio ----------
select public.t('fund_routine_sends registrou os 10 envios', (select count(*) from public.fund_routine_sends) = 10);
select public.t('2ª execução no mesmo dia/hora: 0 novos', public.run_fund_reminders('2026-12-07 12:30:00+00') = 0 and (select count(*) from public.sent_log) = 10);
select public.t('execução 3 horas depois, mesmo dia: 0 novos', public.run_fund_reminders('2026-12-07 15:30:00+00') = 0 and (select count(*) from public.sent_log) = 10);
select public.t('charge_reminders NÃO foi usado pelo caminho novo', not exists (select 1 from public.charge_reminders c join public.invoice_installments ii on ii.id = c.installment_id where ii.id in (select md5('ins' || k)::uuid from unnest(array['a','b','c','d','f','g']) k)));
select public.t('último envio da rotina de sacado registrado (4 do sacado)', (select last_sent from public.fund_notification_routines where name = 'Venc sacado c/ modelo') = 4 and (select last_run_on from public.fund_notification_routines where name = 'Venc sacado c/ modelo') = '2026-12-07');
select public.t('dia seguinte (08/12): nenhuma parcela no alvo, nada enviado', public.run_fund_reminders('2026-12-08 12:30:00+00') = 0);
-- dia 10/12: as parcelas vencem hoje -> regra "no dia" do sacado e do usuário
select public.t('10/12 09:30: sacados Um (a,c), Dois (b) e Falha (g) no dia + 2 usuários = 5 e-mails (cedente só tem a regra -3)', public.run_fund_reminders('2026-12-10 12:30:00+00') = 5);
select public.t('10/12: rerun não repete', public.run_fund_reminders('2026-12-10 13:30:00+00') = 0);
-- falha do provedor: o registro de reenvio não fica (tenta de novo na hora seguinte)
reset role;
update public.fund_notification_routines set active = false where funder_id = 'aaaaaaaa-0000-0000-0000-0000000000b1';
update public.fund_notification_routines set active = true where name = 'Venc sacado c/ modelo';
truncate public.sent_log; delete from public.fund_routine_sends;
set test.fail = 'on';
select public.run_fund_reminders('2026-12-07 12:30:00+00') as n \gset
select public.t('falha do provedor num destinatário: os outros 3 saem, o da falha não e não fica registrado', :n = 3 and (select count(*) from public.sent_log) = 3 and (select count(*) from public.fund_routine_sends) = 3);
reset test.fail;
select public.run_fund_reminders('2026-12-07 13:30:00+00') as n \gset
select public.t('na hora seguinte (provedor voltou) só o que faltou é enviado', :n = 1 and (select count(*) from public.sent_log where to_email = 'falha@exemplo.test') = 1 and (select count(*) from public.fund_routine_sends) = 4);
-- ---------- pausa (modo de ambientação): o envio passa pela porta única e fica "paused" ----------
update public.email_pause set paused = true;
delete from public.fund_routine_sends; truncate public.sent_log;
select public.run_fund_reminders('2026-12-07 12:30:00+00') as n \gset
select public.t('modo de ambientação: nenhum e-mail "sent", 4 registros "paused"', :n = 4 and (select count(*) from public.sent_log where status = 'sent') = 0 and (select count(*) from public.sent_log where status = 'paused') = 4);
update public.email_pause set paused = false;
-- ---------- R3: pessoas escolhidas ----------
update public.fund_notification_routines set active = false where funder_id = 'aaaaaaaa-0000-0000-0000-0000000000b1';
delete from public.fund_routine_sends; truncate public.sent_log;
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b1';
set role authenticated;
select public.partner_notif_routine_save('{"name":"Cedente só o Dois","trigger_kind":"due","audience":"cedente","send_hour":9,"due_rules":[{"days":-3}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"party_id":"c1000000-0000-0000-0000-000000000002"},{"party_id":"c1000000-0000-0000-0000-000000000002"}]}'::jsonb) is not null;
select public.partner_notif_routine_save('{"name":"Usuário só o Bruno","trigger_kind":"due","audience":"usuario","send_hour":9,"due_rules":[{"days":-3}],"template_id":"77000000-0000-0000-0000-000000000001","recipients":[{"member_id":"bbbbbbbb-0000-0000-0000-0000000000b2"}]}'::jsonb) is not null;
select public.t('lista devolve as pessoas escolhidas com nome (sem duplicar)', (select jsonb_array_length(x->'recipients') from jsonb_array_elements(public.partner_notif_routines()) x where x->>'name' = 'Cedente só o Dois') = 1
  and (select x->'recipients'->0->>'name' from jsonb_array_elements(public.partner_notif_routines()) x where x->>'name' = 'Usuário só o Bruno') = 'Bruno Equipe');
reset role;
select public.run_fund_reminders('2026-12-07 12:30:00+00') as n \gset
select public.t('cedente restrito: só o Dois recebe (1 e-mail); Um não', :n = 2 and (select count(*) from public.sent_log where to_email = 'rep2@exemplo.test') = 1 and (select count(*) from public.sent_log where to_email = 'c1@exemplo.test') = 0);
select public.t('usuário restrito: só o Bruno', (select count(*) from public.sent_log where to_email = 'bruno@fundo1.test') = 1 and (select count(*) from public.sent_log where to_email = 'ana@fundo1.test') = 0);
-- trocar o público sem mandar pessoas apaga as antigas; mandar [] volta a "todos"
set role authenticated;
select public.partner_notif_routine_save(jsonb_build_object('id', (select id from public.fund_notification_routines where name = 'Cedente só o Dois'), 'name', 'Cedente só o Dois', 'trigger_kind', 'due', 'audience', 'sacado', 'send_hour', 9, 'due_rules', '[{"days":-3}]'::jsonb, 'template_id', '77000000-0000-0000-0000-000000000001')) is not null;
reset role;
select public.t('trocar o público apaga as pessoas do público antigo', not exists (select 1 from public.fund_routine_recipients rr join public.fund_notification_routines r on r.id = rr.routine_id where r.name = 'Cedente só o Dois'));
-- sacado SEM modelo, restrito (caminho antigo respeita as pessoas)
update public.fund_notification_routines set active = false where funder_id <> 'aaaaaaaa-0000-0000-0000-0000000000b3';
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b5';
set role authenticated;
select public.partner_notif_routine_save('{"name":"Sacado F3 só o A","trigger_kind":"due","audience":"sacado","send_hour":9,"due_rules":[{"days":-3,"kind":"lembrete"}],"recipients":[{"party_id":"5a000000-0000-0000-0000-0000000000a1"}]}'::jsonb) is not null;
reset role;
truncate public.remind_log, public.charge_reminders;
select public.run_fund_reminders('2026-12-07 12:30:00+00') as n \gset
select public.t('sacado sem modelo + pessoa escolhida: só a parcela do sacado escolhido passa por _fund_remind', :n = 1 and (select count(*) from public.remind_log) = 1 and exists (select 1 from public.remind_log where installment_id = md5('insh1')::uuid and step = -3 and kind = 'lembrete'));
select public.t('sacado sem modelo + pessoa escolhida: 2ª execução sem reenvio', public.run_fund_reminders('2026-12-07 12:30:00+00') = 0);
-- ---------- R3 no gatilho Data ----------
update public.fund_notification_routines set active = false where funder_id in ('aaaaaaaa-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b3');
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b1';
set role authenticated;
select public.partner_notif_routine_save('{"name":"Data vencidos c2","trigger_kind":"date","audience":"cedente","content":"vencidos","frequency":"weekly","weekdays":[1],"send_hours":[9],"recipients":[{"party_id":"c1000000-0000-0000-0000-000000000002"}]}'::jsonb) is not null;
select public.partner_notif_routine_save('{"name":"Data semana sem escolha","trigger_kind":"date","audience":"cedente","content":"vencimentos_semana","frequency":"weekly","weekdays":[1],"send_hours":[9]}'::jsonb) is not null;
reset role;
update public.fund_notification_routines set last_slot = null, last_run_on = null where trigger_kind = 'date';
truncate public.sent_log, public.run_log;
select public.t('Data: 08:07 BRT antes do horário, nada', public.run_notification_routines('2026-12-07 11:07:00+00') = 0);
select public.run_notification_routines('2026-12-07 12:07:00+00') as n \gset
select public.t('Data 09:07 BRT: restrita (_notif_run_sel) envia 1 e-mail só ao cedente Dois, com a vencida (R$ 500,00, "até hoje"); a sem escolha segue por _notif_run (1 chamada, intacto)',
  :n = 2
  and (select count(*) from public.sent_log) = 1 and (select to_email from public.sent_log) = 'rep2@exemplo.test'
  and (select txt from public.sent_log) like '%até hoje: 1 parcelas, R$ 500,00%'
  and (select count(*) from public.run_log l join public.fund_notification_routines r on r.id = l.routine_id where r.name = 'Data semana sem escolha') = 1
  and (select count(*) from public.run_log l join public.fund_notification_routines r on r.id = l.routine_id where r.name = 'Data vencidos c2') = 0);
select public.t('Data: mesma hora, não repete', public.run_notification_routines('2026-12-07 12:40:00+00') = 0 and (select count(*) from public.sent_log) = 1);
select public.t('Data restrita atualizou último envio', (select last_sent from public.fund_notification_routines where name = 'Data vencidos c2') = 1);
-- enviar agora (RPC) com pessoas escolhidas
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b1';
set role authenticated;
select public.t('Enviar agora respeita as pessoas escolhidas', (public.partner_notif_routine_run((select id from public.fund_notification_routines where name = 'Data vencidos c2'))->>'sent')::int = 1);
select public.expect_err($q$ select public.partner_notif_routine_run((select id from public.fund_notification_routines where name = 'Cedente só o Dois')) $q$, 'use_schedule');
reset role;
-- ---------- R5 no banco ----------
select public.expect_err($q$ insert into public.fund_notification_routines (funder_id, name, audience, content, trigger_kind, due_rules) values ('aaaaaaaa-0000-0000-0000-0000000000b1', 'z', 'investidor', 'lembrete_parcela', 'due', '[]') $q$, 'new row for relation "fund_notification_routines" violates check constraint "fund_notification_routines_due_check"');
select public.t('sacado sem modelo continua sendo aceito', true);
-- ---------- integridade da tabela de pessoas ----------
select public.expect_err($q$ insert into public.fund_routine_recipients (routine_id, kind, party_id, member_id) select id, 'cedente', 'c1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000b1' from public.fund_notification_routines limit 1 $q$, 'new row for relation "fund_routine_recipients" violates check constraint "fund_routine_recipients_check"');
select public.expect_err($q$ insert into public.fund_routine_recipients (routine_id, kind) select id, 'cedente' from public.fund_notification_routines limit 1 $q$, 'new row for relation "fund_routine_recipients" violates check constraint "fund_routine_recipients_check"');
select public.expect_err($q$ insert into public.fund_routine_recipients (routine_id, kind, member_id) select id, 'cedente', 'bbbbbbbb-0000-0000-0000-0000000000b1' from public.fund_notification_routines limit 1 $q$, 'new row for relation "fund_routine_recipients" violates check constraint "fund_routine_recipients_check1"');
select public.expect_err($q$ insert into public.fund_routine_recipients (routine_id, kind, party_id) values ('00000000-0000-0000-0000-000000000000', 'cedente', 'c1000000-0000-0000-0000-000000000001') $q$, 'insert or update on table "fund_routine_recipients" violates foreign key constraint "fund_routine_recipients_routine_id_fkey"');
-- apagar cadastro ou rotina limpa os vínculos
insert into public.funder_parties (id, funder_id, kind, legal_name, cnpj, email) values ('c1000000-0000-0000-0000-0000000000ff', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'cedente', 'Temporário', '12345678000100', 't@exemplo.test');
insert into public.fund_routine_recipients (routine_id, kind, party_id) select id, 'cedente', 'c1000000-0000-0000-0000-0000000000ff' from public.fund_notification_routines where name = 'Data vencidos c2';
delete from public.funder_parties where id = 'c1000000-0000-0000-0000-0000000000ff';
select public.t('apagar a pessoa do cadastro remove o vínculo (cascade)', (select count(*) from public.fund_routine_recipients where party_id = 'c1000000-0000-0000-0000-0000000000ff') = 0);
create temp table _ids as select id from public.fund_notification_routines where name in ('Usuário só o Bruno', 'Data vencidos c2');
select public.t('antes de apagar a rotina há pessoas e controle de reenvio', (select count(*) from public.fund_routine_recipients where routine_id in (select id from _ids)) = 2 and (select count(*) from public.fund_routine_sends where routine_id in (select id from _ids)) >= 1);
delete from public.fund_notification_routines where id in (select id from _ids);
select public.t('apagar a rotina remove pessoas e controle de reenvio (cascade)', (select count(*) from public.fund_routine_recipients where routine_id in (select id from _ids)) = 0 and (select count(*) from public.fund_routine_sends where routine_id in (select id from _ids)) = 0);
-- ---------- R6: segurança ----------
select public.t('RLS ligado nas duas tabelas novas, sem nenhuma política', (select bool_and(relrowsecurity) from pg_class where oid in ('public.fund_routine_recipients'::regclass, 'public.fund_routine_sends'::regclass))
  and not exists (select 1 from pg_policies where tablename in ('fund_routine_recipients', 'fund_routine_sends')));
select public.t('funções novas: SECURITY DEFINER com search_path vazio',
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_notif_run_sel', '_notif_send', '_fund_due_rules_for', '_fund_due_rules', 'run_fund_reminders', 'partner_notif_recipients', 'partner_notif_routine_save', 'partner_notif_routines', 'partner_notif_routine_run', 'run_notification_routines')
     and p.prosecdef and p.proconfig @> array['search_path=""']) = 10);
set role authenticated;
select public.expect_err($q$ select count(*) from public.fund_routine_recipients $q$, 'permission denied for table fund_routine_recipients');
select public.expect_err($q$ select count(*) from public.fund_routine_sends $q$, 'permission denied for table fund_routine_sends');
select public.expect_err($q$ insert into public.fund_routine_sends values ('00000000-0000-0000-0000-000000000000', 'x', 'y', 1) $q$, 'permission denied for table fund_routine_sends');
select public.expect_err($q$ select public._notif_run_sel('00000000-0000-0000-0000-000000000000') $q$, 'permission denied for function _notif_run_sel');
select public.expect_err($q$ select public._notif_send('00000000-0000-0000-0000-000000000000') $q$, 'permission denied for function _notif_send');
select public.expect_err($q$ select public._fund_due_rules_for('aaaaaaaa-0000-0000-0000-0000000000b1', null) $q$, 'permission denied for function _fund_due_rules_for');
select public.expect_err($q$ select public.run_fund_reminders() $q$, 'permission denied for function run_fund_reminders');
select public.expect_err($q$ select public.run_notification_routines() $q$, 'permission denied for function run_notification_routines');
reset role;
set role anon;
select public.expect_err($q$ select public.partner_notif_recipients('cedente') $q$, 'permission denied for function partner_notif_recipients');
select public.expect_err($q$ select public.partner_notif_routine_save('{}'::jsonb) $q$, 'permission denied for function partner_notif_routine_save');
select public.expect_err($q$ select public.partner_notif_routines() $q$, 'permission denied for function partner_notif_routines');
reset role;
-- isolamento: administrador do fundo 2 não enxerga nem mexe nas rotinas e pessoas do fundo 1
set test.member = 'bbbbbbbb-0000-0000-0000-0000000000b4';
set role authenticated;
select public.t('fundo 2 não vê rotinas do fundo 1', (select count(*) from jsonb_array_elements(public.partner_notif_routines()) x where x->>'name' like 'Venc%') = 0);
select public.t('fundo 2 só busca os próprios cedentes', jsonb_array_length(public.partner_notif_recipients('cedente')) = 1 and public.partner_notif_recipients('cedente')->0->>'name' = 'Cedente Um Ltda (fundo 2)');
select public.expect_err($q$ select public.partner_notif_routine_save(jsonb_build_object('id', (select id from public.fund_notification_routines where name = 'Venc usuários'), 'name', 'sequestro', 'trigger_kind', 'due', 'audience', 'usuario', 'due_rules', '[{"days":0}]'::jsonb, 'template_id', '77000000-0000-0000-0000-000000000009')) $q$, 'not_found');
reset role;
select public.t('rotina do fundo 1 intacta após a tentativa', (select name from public.fund_notification_routines where name = 'Venc usuários') = 'Venc usuários');
