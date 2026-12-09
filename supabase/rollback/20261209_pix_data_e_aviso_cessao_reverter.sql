-- Reverte 20261209120000: religa a notificação automática de cessão e a rotina diária.
-- A função partner_register_payment volta ao corpo de produção anterior (referência = approved_at): reaplicar a versão de
-- docs/agente/partners/ref-producao-pix-cessao.md se for preciso.
begin;
alter table public.operations enable trigger operation_notify_debtors;
select cron.schedule('lottus-debtor-notices', '30 12 * * 1-5', 'select public.run_debtor_notices()');
commit;
