# Resgate de debêntures: pagamento só dos juros + tela de resgate melhor (lote 6)

Pedido do Yuri (09/12/2026): "Como podemos fazer resgates apenas dos juros? Melhore a tela de resgate das debêntures."
Decisão do Yuri (09/12/2026): **pagar o rendimento e manter as debêntures** (principal e quantidade não mudam; o rendimento recomeça do zero sobre o principal; IR e IOF incidem sobre todo o valor pago, pela idade de cada aporte).

## Regras de negócio (rascunho do Maestro, para o arquiteto e o designer detalharem)
1. Tipos de resgate na mesma tela: **Por quantidade** (como hoje), **Por valor** (valor bruto desejado → quantidade), **Só os rendimentos** (paga o rendimento acumulado até a data, debêntures mantidas), **Tudo** (posição inteira).
2. **Só os rendimentos**: o valor a pagar é o rendimento acumulado de cada aporte (valor atual do aporte menos o principal, com rendimento já pago descontado). Pode ser total (padrão) ou parcial (investidor informa um valor bruto até o rendimento disponível; o sistema reparte proporcionalmente entre os aportes).
3. Depois do pagamento a quantidade de debêntures é a mesma e o valor da posição volta ao principal dos aportes (mais o que não foi pago, se parcial). O rendimento passa a contar a partir da data do pagamento, sobre o principal (juros pagos não rendem de novo).
4. Tributação: IR (tabela regressiva pela idade de cada aporte, isenção quando a série é isenta e o investidor é pessoa física) e IOF (tabela dos 30 primeiros dias) sobre **todo** o valor pago, que é 100% rendimento. Custo = 0.
5. Só em séries cujo P.U. é individual por aporte (`individual_accrual`) e com indexador automático ou manual que permita o recálculo; nas demais (P.U. único da série) a opção fica indisponível, com o motivo escrito na tela. O arquiteto confirma o critério.
6. Respeita a regra da série: se a série não permite resgate antecipado, pagar juros antes do vencimento também não é permitido (definir com o arquiteto se juros seguem a mesma regra; recomendação: seguem).
7. Pode ser editado, cancelado e excluído como o resgate comum; excluir/editar reverte o "recomeço do rendimento" de forma consistente (o rendimento volta a contar da data anterior).
8. Aparece nas mesmas listas (Resgates, Tesouraria > pagamento ao investidor, relatório do investidor, Lottus Invest, boletim) com o rótulo "Pagamento de juros"; o boletim usa o modelo de resgate com texto adaptado (jurídico: `[preencher]` se faltar texto).
9. Contabilidade: lançamento próprio (débito na conta de debêntures a pagar do aporte, crédito IR retido, IOF retido e resgates a pagar), sem baixar principal. A apropriação de valorização das séries não pode registrar desvalorização por causa do pagamento (o valor pago volta somado, como já se faz nos resgates).
10. Estados da tela: carregando posição, sem posição, sem rendimento disponível (explica quando haverá), erro de cálculo, sucesso; sem beco sem saída.

## Tela de resgate (designer)
- Painel lateral "Novo resgate": escolha investidor/série; cartão com Quantidade, Aplicado, Valor atual, Rendimento acumulado e Rendimento já pago; segmentado de tipo (Quantidade, Valor, Só rendimentos, Tudo); campos conforme tipo; data; prévia em tempo real com P.U., bruto, rendimento, IOF, IR, líquido e **posição depois do resgate** (quantidade e valor); aviso de carência/regra de resgate antecipado; botão "Criar resgate" / "Pagar juros".
- Lista de resgates: coluna Tipo (Resgate / Juros).

## Pontos técnicos a resolver (arquiteto)
- `debenture_redemptions` ganha tipo (`resgate`/`juros`); juros com `quantity = 0`, `cost = 0`, `gross = gain`.
- `_lot_pu(series, lot_date, lot_unit, asof)` é chamado por `_acct_alloc`, `_position_value`, `_redemption_calc`, `_acct_post_val`; precisa de base por (série, investidor, aporte) = data do último pagamento de juros ≤ asof.
- Funções que leem `debenture_redemptions`: `_position_qty`, `_position_value`, `_positions`, `_acct_alloc`, `_acct_sync` (bloco de resgates), `_acct_src_party`, `_treasury_items` ('resgate'), `partner_cashflow`, `partner_fund_summary`, `partner_position_detail`, `partner_redemption_*` (create/update/confirm/cancel/delete/list/preview), `partner_boletim_text`, `invest_portfolio`, `portal_investor_view`.
- Nada aplicado em produção sem OK do Yuri; prefixos de RPC e padrões de segurança do CLAUDE.md.
