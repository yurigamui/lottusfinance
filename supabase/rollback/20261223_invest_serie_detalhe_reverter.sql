-- Reverte 20261223120000_invest_serie_detalhe.sql: remove só invest_serie. Nada mais depende dela. Idempotente.
drop function if exists public.invest_serie(uuid);
