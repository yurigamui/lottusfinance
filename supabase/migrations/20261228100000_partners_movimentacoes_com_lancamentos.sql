-- Já aplicada em produção (patch via pg_get_functiondef + replace; ACL conferida). Arquivo de registro.
-- partner_recon_movements: a lista "Movimentações" ligava cada conciliação ao lançamento contábil só para
-- itens 'operacao' e 'integralizacao' (e pagamentos criados no lote). Tranches, parcelas, recebimento de fluxo
-- futuro, baixas pelo extrato e pagamentos sem registro no lote apareciam sem lançamento.
-- Mapeamento acrescentado, por item do lote: tranche -> 'trn:<id>'; pagamento -> 'pay:<id>';
-- parcela -> 'rec:<id da cobrança da parcela>'; recebimento_ff -> 'ffp:<id>'.
-- Por linha (match_kind): tranche -> 'trn:<ref>'; parcela -> 'rec:<cobranças da parcela>'; baixa -> 'bank:baixa:<lote>'.
select 1;
