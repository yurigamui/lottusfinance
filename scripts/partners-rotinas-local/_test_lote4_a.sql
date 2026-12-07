\set ON_ERROR_STOP on
-- LOTE 4, parte A: "foto" do comportamento ANTIGO do lembrete do sacado (run_fund_reminders sem argumento, antes da migração do lote 4).
-- A parte B repete o mesmo cenário com a função nova e compara: mesmos passos, mesmos tipos, sem reenvio.
create or replace function public.t(p_name text, p_ok boolean) returns void language plpgsql as $$ begin if not p_ok then raise exception 'FALHOU: %', p_name; end if; raise notice 'ok  %', p_name; end $$;
insert into public.funders (id, reminders_on, legal_name) values ('aaaaaaaa-0000-0000-0000-0000000000f1', true, 'Fundo Golden');
insert into public.companies values ('dddddddd-0000-0000-0000-0000000000f1', 'Cedente Golden', '99999999000199');
insert into public.operations (id, company_id, funder_id, status, gross_amount, net_amount, monthly_rate, created_at, paid_at) values ('eeeeeeee-0000-0000-0000-0000000000f1', 'dddddddd-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-0000000000f1', 'paid', 1, 1, 0.01, now(), now());
insert into public.invoices values ('ffffffff-0000-0000-0000-0000000000f1', 'G1', 'Sacado Golden', '33333333000133'), ('ffffffff-0000-0000-0000-0000000000f2', 'G2', 'Outro Sacado', '44444444000144');
-- parcelas: vencem em hoje+3 (passo -3), hoje (0), hoje-1 (1), hoje-5 (sem regra), hoje+10 (sem regra); mais uma com Pix, uma com recompra paga, uma já paga
insert into public.invoice_installments (id, invoice_id, number, due_date, amount)
select md5('golden' || k)::uuid, case when k % 2 = 0 then 'ffffffff-0000-0000-0000-0000000000f1' else 'ffffffff-0000-0000-0000-0000000000f2' end::uuid, k::text, public._today_br() + d, 100
  from (values (1, 3), (2, 0), (3, -1), (4, -5), (5, 10), (6, 3), (7, 3), (8, 3)) v(k, d);
insert into public.operation_items (operation_id, installment_id, amount, discount, iof) select 'eeeeeeee-0000-0000-0000-0000000000f1', md5('golden' || k)::uuid, 100, 0, 0 from generate_series(1, 8) k;
insert into public.receivable_charges (installment_id, due_date, status, provider, public_token) values (md5('golden6')::uuid, public._today_br() + 3, 'open', 'pix', 'tok');
insert into public.buybacks values (md5('golden7')::uuid, 'paid');
insert into public.receivable_charges (installment_id, due_date, status) values (md5('golden8')::uuid, public._today_br() + 3, 'paid');
insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, send_hour, active, trigger_kind, due_rules)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', 'Golden', 'sacado', 'lembrete_parcela', 'daily', 0, true, 'due', '[{"days":-3,"kind":"lembrete"},{"days":0,"kind":"vencimento"},{"days":1,"kind":"cobranca"}]');
truncate public.remind_log, public.charge_reminders;
select public.t('A: 1ª execução (função antiga) enviou os 3 passos', public.run_fund_reminders() >= 3);
select public.t('A: 2ª execução não reenvia nada (charge_reminders)', public.run_fund_reminders() = 0);
create table public.golden_log as select installment_id, step, kind from public.remind_log where installment_id in (select md5('golden' || k)::uuid from generate_series(1, 8) k);
select public.t('A: foto guardada com 3 lembretes (tipos lembrete, vencimento, cobranca)', (select count(*) from public.golden_log) = 3 and (select string_agg(kind, ',' order by step) from public.golden_log) = 'lembrete,vencimento,cobranca');
