-- Reverte 20261213100000_invest_painel_gate.sql (NÃO APLICADA em produção quando escrito).
-- Remove invest_painel e os 2 índices parciais e DEVOLVE execute a authenticated nas 4 RPCs legadas (grants originais, lidos em produção em 10/12/2026: só authenticated).
-- ATENÇÃO: reabre I-037 (RPCs legadas sem aal2 nem termos, com oferta/interesse/resgate e posição com document/email). Só reverter se o front depender de invest_portfolio.
-- O corpo das 4 RPCs legadas nunca foi alterado pela migração; não há o que restaurar além dos grants.
drop function if exists public.invest_painel(uuid);
drop index if exists public.debenture_redemptions_pending_investor_idx;
drop index if exists public.debenture_subscriptions_pending_investor_idx;
revoke all on function public.invest_interest(uuid, numeric, text) from public, anon;
revoke all on function public.invest_offers() from public, anon;
revoke all on function public.invest_redeem_request(uuid, bigint, text) from public, anon;
revoke all on function public.invest_portfolio() from public, anon;
grant execute on function public.invest_interest(uuid, numeric, text) to authenticated;
grant execute on function public.invest_offers() to authenticated;
grant execute on function public.invest_redeem_request(uuid, bigint, text) to authenticated;
grant execute on function public.invest_portfolio() to authenticated;
