-- Reverte 20261223110000_invest_informe.sql (NÃO APLICADA em produção quando escrito). Remove só invest_informe; nada mais é tocado.
drop function if exists public.invest_informe(int, uuid);
