-- Já aplicada em produção.
-- 1) partner_bank_recon: operações pagas com data anterior a funders.treasury_since também aparecem em "Lançado na Lottus"
--    (antes só apareciam as pagas depois dessa data, então pagamentos manuais antigos nunca podiam ser conciliados);
--    partner_bank_reconcile aceita esses itens (valor vem da própria operação).
-- 2) Gatilhos "acct_sync_paid": ao mudar para pago uma operação, um pagamento (fund_payments) ou uma integralização,
--    a contabilidade do fundo é sincronizada na hora (_acct_sync); falha na sincronização não impede o pagamento.
-- 3) _acct_post_val: retirado o refazer dos PUs automáticos a cada sincronização (custava ~6,5 s por chamada);
--    a valorização mensal das séries com valuation_by_ops já vem de _series_ops_cum, sem depender dos PUs gravados.
create or replace function public._acct_sync_after() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if new.funder_id is not null then
    begin perform public._acct_sync(new.funder_id);
    exception when others then null; end;
  end if;
  return null;
end $f$;
revoke all on function public._acct_sync_after() from public, anon, authenticated;
create trigger acct_sync_paid after update of status on public.operations for each row when (new.status::text in ('paid','settled') and old.status is distinct from new.status) execute function public._acct_sync_after();
create trigger acct_sync_paid after update of status on public.fund_payments for each row when (new.status = 'paid' and old.status is distinct from new.status) execute function public._acct_sync_after();
create trigger acct_sync_paid after update of status on public.debenture_subscriptions for each row when (new.status = 'paid' and old.status is distinct from new.status) execute function public._acct_sync_after();
-- 4) Correção posterior (já aplicada): em partner_bank_reconcile o ramo das operações pagas antes de treasury_since
--    estava depois do ramo 'operacao' e nunca era alcançado ("Não encontrado" ao conciliar). Agora é um fallback
--    dentro do ramo 'operacao': se a operação não está em _treasury_items, usa -net_amount da operação paga.
