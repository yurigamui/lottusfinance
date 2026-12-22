-- Registro (já aplicada em produção): recebimento manual de fluxo futuro dá baixa sempre; o saldo restante vira
-- desconto concedido (future_flow_payments.forgiven = principal restante). Só não dá baixa com p_partial = true
-- ("Quitação parcial"). partner_ff_receive_manual ganhou o parâmetro p_partial boolean DEFAULT false (mesma
-- permissão: apenas authenticated). _acct_sync, no lançamento ffp:, credita dc_vencer também pelo forgiven e
-- debita desc_concedidos (4.1.01.002).
select 1;
