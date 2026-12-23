-- Reverte 20261223100000_invest_movimentos.sql (NÃO APLICADA em produção quando escrito).
-- Remove só invest_movimentos; não cria índice nem tabela e não toca outras funções.
drop function if exists public.invest_movimentos(uuid, uuid, date, date, text, int, int);
