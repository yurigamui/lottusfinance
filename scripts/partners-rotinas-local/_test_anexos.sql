\set ON_ERROR_STOP on
create or replace function public.t(p_name text, p_ok boolean) returns void language plpgsql as $$ begin if not p_ok then raise exception 'FALHOU: %', p_name; end if; raise notice 'ok  %', p_name; end $$;
-- dados
insert into public.companies values ('dddddddd-0000-0000-0000-000000000001', 'Cedente "Aspas" Ltda', '11222333000144');
insert into public.operations values ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'paid', 10000, 9500.5, 0.025, now() - interval '3 days', now() - interval '2 days');
insert into public.operations values ('eeeeeeee-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'paid', 99, 99, 0.01, now() - interval '3 days', now() - interval '2 days');
insert into public.invoices values ('ffffffff-0000-0000-0000-000000000001', '123', 'Sacado; SA', '99888777000166');
insert into public.invoice_installments values ('ffffffff-0000-0000-0000-000000000002', 'ffffffff-0000-0000-0000-000000000001', '1/1', current_date + 10, 10000);
insert into public.operation_items values ('eeeeeeee-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000002', 10000, 480.25, 19.25);
insert into public.acct_accounts values ('99999999-0000-0000-0000-000000000001', '1.1.1', 'Caixa');
insert into public.acct_entries values ('88888888-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', public._today_br() - 1, 'Compra', null);
insert into public.acct_lines (entry_id, account_id, debit, credit) values ('88888888-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001', 10000, 0);
insert into public.fund_payments (funder_id, kind, status, paid_at, due_date, who, label, amount, direction) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'avulso', 'paid', now() - interval '1 day', current_date, 'Fornecedor', 'Aluguel', 500, 'out'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'avulso', 'pending', null, current_date + 3, 'Cliente', 'Mensalidade', 700, 'in');
-- geradores
select public.t('operações: 1 arquivo CSV, só do fundo A', (select jsonb_array_length(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes', null))) = 1);
select public.t('operações: cabeçalho, BOM e valor com vírgula', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes', 'last_7')->0->>'Content', 'base64'), 'UTF8') like E'﻿Data;Cedente;CNPJ;Valor de face;Valor líquido;Taxa a.m. (%);Parcelas;Situação\r\n%9500,50;2,50;1;"paid"%'));
select public.t('operações: aspas do nome escapadas', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes', null)->0->>'Content', 'base64'), 'UTF8') like '%"Cedente ""Aspas"" Ltda"%'));
select public.t('operações: não vaza dados do fundo B', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes', null)->0->>'Content', 'base64'), 'UTF8') not like '%99,00%'));
select public.t('operações: período sem dados devolve nulo (e-mail sai sem anexo)', public._report_attach('aaaaaaaa-0000-0000-0000-000000000003', 'operacoes', null) is null);
select public.t('extrato de duplicatas: valor pago ao cedente = face - desconto - IOF', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'extrato_duplicatas', null)->0->>'Content', 'base64'), 'UTF8') like '%10000,00;480,25;19,25;9500,50;%'));
select public.t('extrato: separador no nome do sacado protegido por aspas', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'extrato_duplicatas', null)->0->>'Content', 'base64'), 'UTF8') like '%"Sacado; SA"%'));
select public.t('lançamentos: débito preenchido e crédito vazio', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'lancamentos', null)->0->>'Content', 'base64'), 'UTF8') like '%"1.1.1";"Caixa";10000,00;;%'));
select public.t('tesouraria: pagamento avulso pago aparece negativo', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'tesouraria', null)->0->>'Content', 'base64'), 'UTF8') like '%Pagamento;"Fornecedor";"Aluguel";"";-500,00%'));
select public.t('agenda: pendentes aparecem, os pagos não', (select convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'agenda', 'last_7')->0->>'Content', 'base64'), 'UTF8') like '%Recebimento;"Cliente";"Mensalidade"%'
  and convert_from(decode(public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'agenda', 'last_7')->0->>'Content', 'base64'), 'UTF8') not like '%Aluguel%'));
select public.t('relatório desconhecido devolve nulo', public._report_attach('aaaaaaaa-0000-0000-0000-000000000001', 'xyz', null) is null);
-- regra do público
select public.t('usuário do fundo recebe o anexo', public._notif_attachment('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes:last_30', 'usuario', null) is not null);
select public.t('sacado NÃO recebe relatório de gestão', public._notif_attachment('aaaaaaaa-0000-0000-0000-000000000001', 'operacoes:last_30', 'sacado', null) is null);
select public.t('cedente NÃO recebe relatório de gestão', public._notif_attachment('aaaaaaaa-0000-0000-0000-000000000001', 'lancamentos', 'cedente', null) is null);
select public.t('anexos antigos seguem pela função original', public._notif_attachment('aaaaaaaa-0000-0000-0000-000000000001', 'carteira', 'sacado', null) = '[{"base":true}]'::jsonb);
-- permissões: nada disso é chamável pelo app
select public.t('anon/authenticated sem execute nos geradores', not has_function_privilege('authenticated', 'public._report_attach(uuid,text,text)', 'execute') and not has_function_privilege('anon', 'public._notif_attachment(uuid,text,text,text)', 'execute') and not has_function_privilege('authenticated', 'public._treasury_flat(uuid)', 'execute'));
-- trava no salvamento da rotina
insert into public.fund_notification_templates (id, funder_id, attachment) values ('77777777-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'operacoes:last_30');
set test.member = 'bbbbbbbb-0000-0000-0000-000000000001';
set role authenticated;
do $$ begin
  begin perform public.partner_notif_routine_save('{"name":"X","audience":"sacado","content":"vencimentos_semana","template_id":"77777777-0000-0000-0000-000000000001"}'::jsonb); raise exception 'NAO_BLOQUEOU'; exception when others then if sqlerrm <> 'attachment_internal_only' then raise; end if; end;
  raise notice 'ok  rotina para sacado com modelo de relatório de gestão é recusada';
  perform public.partner_notif_routine_save('{"name":"Y","audience":"usuario","content":"vencimentos_semana","template_id":"77777777-0000-0000-0000-000000000001"}'::jsonb);
  raise notice 'ok  rotina para usuário do fundo com o mesmo modelo é aceita';
end $$;
reset role;
select public.t('CSV: fórmula (=) neutralizada com apóstrofo', public._csv_q('=HYPERLINK("x")') = '"''=HYPERLINK(""x"")"');
select public.t('CSV: texto normal e hífen no meio intactos', public._csv_q('Ana-Maria') = '"Ana-Maria"' and public._csv_q('-5 desconto') = '"''-5 desconto"');
select public.t('sentinela: fundo migrado sem regras próprias não ressuscita rotina excluída', (select count(*) from public.fund_reminder_rules where funder_id = 'aaaaaaaa-0000-0000-0000-000000000002' and active = false and days = 0) = 1);
select public.t('salvar rotina marca o horário já vencido (sem reenvio no mesmo horário)', (select last_slot is not distinct from public._notif_slot(send_hours) from public.fund_notification_routines where name = 'Y'));
select public.t('modelo aceita anexo novo com período e os antigos', (select count(*) from public.fund_notification_templates where attachment = 'operacoes:last_30') = 1);
do $$ begin
  insert into public.fund_notification_templates (funder_id, attachment) values ('aaaaaaaa-0000-0000-0000-000000000001', 'carteira'), ('aaaaaaaa-0000-0000-0000-000000000001', 'agenda:previous_month');
  begin insert into public.fund_notification_templates (funder_id, attachment) values ('aaaaaaaa-0000-0000-0000-000000000001', 'drop table:last_7'); raise exception 'NAO_BLOQUEOU'; exception when check_violation then null; end;
  raise notice 'ok  anexo fora da lista continua recusado';
end $$;
