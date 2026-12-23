-- Reverte 20261213110000_invest_evolucao.sql (NÃO APLICADA em produção quando escrito).
-- Remove invest_evolucao. A migração não cria índice, tabela nem altera grants de outras funções; não toca invest_painel nem os helpers.
-- ORDEM: este rollback vem ANTES do rollback da migração 20261212100000 (a trava dela aborta enquanto uma RPC de dado ainda chamar _invest_require_*).
drop function if exists public.invest_evolucao(uuid, text, uuid);
