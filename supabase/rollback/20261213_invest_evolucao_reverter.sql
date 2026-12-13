-- Reverte 20261213110000_invest_evolucao.sql (NÃO APLICADA em produção quando escrito).
-- Remove invest_evolucao e o índice debenture_subscriptions_investor_series_idx. Não toca invest_painel, helpers, tabelas nem grants de outras funções.
-- ORDEM: este rollback vem ANTES do rollback da migração 20261212100000 (a trava dela aborta enquanto uma RPC de dado ainda chamar _invest_require_*).
-- ATENÇÃO: se o índice já existia em produção antes da migração (conferir pg_indexes ANTES de aplicar), este rollback não deve removê-lo: apague a linha do índice nesse caso.
drop function if exists public.invest_evolucao(uuid, text, uuid);
drop index if exists public.debenture_subscriptions_investor_series_idx;
