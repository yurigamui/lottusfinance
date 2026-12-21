-- Já aplicada em produção (patch via pg_get_functiondef + replace). Arquivo de registro.
-- _acct_sync: no laço dos lançamentos `rec:` (recebimento de parcela), ignora parcelas que
-- constam em lote de conciliação (kind 'parcela') com lançamento `bank:baixa:<lote>`,
-- pois partner_baixa_extrato_v2 já lança o recebimento (D banco / C direitos creditórios).
-- Condição acrescentada: and not exists (select 1 from bank_recon_batches bb
--   join acct_entries ex on ex.funder_id = bb.funder_id and ex.source = 'bank:baixa:' || bb.id
--   where bb.funder_id = f and bb.items @> [{kind:parcela, ref:installment_id}])
select 1;
