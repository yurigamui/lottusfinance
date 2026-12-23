-- Partners: amplia a precisão da taxa mensal das operações (4 -> 8 casas).
-- Motivo: no fluxo futuro pré-fixado o saldo é calculado por (1 + taxa)^(dias/30);
-- com 4 casas não era possível reproduzir o valor de face dos termos de cessão (diferença de dezenas/milhares de reais).
-- Alteração só de ampliação: valores existentes permanecem idênticos.
alter table public.operations alter column monthly_rate type numeric(12,8);
alter table public.operations alter column effective_monthly_rate type numeric(12,8);
