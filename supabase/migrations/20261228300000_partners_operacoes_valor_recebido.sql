-- Registro (já aplicada em produção): partner_operations devolve 'received' nas operações liquidadas
-- (soma dos recebimentos de fluxo futuro ou das cobranças pagas). Corpo completo: ver função no banco.
-- Trecho acrescentado após 'net':
--   'received', case when o.status = 'settled' then coalesce(
--      (select sum(f.amount) from public.future_flow_payments f where f.operation_id = o.id),
--      (select sum(rc.paid_amount) from public.receivable_charges rc where rc.operation_id = o.id and rc.status = 'paid')) end,
select 1;
