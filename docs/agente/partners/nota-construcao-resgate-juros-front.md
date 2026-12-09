# Nota de construção · Pagamento só dos juros · Seção 2 (front)

Autor: desenvolvedor. Data: 09/12/2026. Estado: **construída, NÃO verificada.** Quem aprova é o `verificador` (contexto limpo). Nada foi commitado nem enviado; a migração segue NÃO aplicada em produção, então o front nunca falou com as RPCs reais (só com um servidor simulado).

## O que foi feito
1. **Novo resgate (drawer)** em `apps/partners/js/series.js` (`newRedemption`): abre na hora com "Carregando posições…"; seletor de posição; cartão da posição (dl com 5 itens: Quantidade, Aplicado, Valor atual, Rendimento acumulado, Rendimento já pago, via `partner_position_card`, acompanha a data); seletor de tipo (radiogroup, setas, `aria-disabled` com motivo) com Quantidade, Valor, Só rendimentos e Tudo; campos por tipo; prévia ao vivo (300 ms) com P.U., bruto, rendimento, IOF, IR, líquido e "Posição depois do resgate"; botão "Criar resgate" / "Pagar juros".
   - Quantidade e Tudo: `partner_redemption_preview` / `partner_redemption_create` (como antes). Só rendimentos: `partner_interest_preview` / `partner_interest_create`; switch "Pagar todo o rendimento" (amount omitido) ou valor parcial.
   - Estados: carregando, falha ao carregar (Tentar de novo), sem posição (só "Fechar"), posição sem debêntures, sem rendimento disponível (aviso neutro com saída), série sem suporte a juros (opção desabilitada + motivo), resgate antecipado bloqueado (aviso com data de liberação do cartão), data futura/incompleta, erro de cálculo (Calcular de novo), erro do cartão/permissão (mensagem do servidor + Tentar de novo), erro ao criar (caixa no topo, painel e dados preservados), sucesso (toast, fecha, lista recarrega).
   - Acessibilidade: rótulos ligados, `aria-invalid` + erro `role="alert"`, prévia `aria-live` com `aria-busy`, foco inicial na posição, foco preso na gaveta, Esc fecha e devolve o foco ao botão de origem, Enter aciona o botão se habilitado.
2. **Lista de resgates**: coluna Tipo (tag Resgate / Juros, texto completo em `title` e para leitor de tela), filtro Tipo no painel (conta no badge), Qtd. e P.U. "—" para juros, total de Qtd. "—" quando só há juros, CSV com Tipo depois de Investidor.
3. **Detalhe/edição de juros** (`redemptionDrawer`): subtítulo "pagamento de juros", minicards e linhas do desenho, "Rendimento volta a contar de", tabela "Por integralização" (do `lots` da lista); edição por valor bruto e data (`partner_interest_update`); excluir com confirmação específica e toast. Editar/Excluir ficam desabilitados com o motivo escrito quando há movimento posterior (juros que não é o último; resgate com juros depois). Resgate comum sem juros: comportamento igual ao anterior.
4. **Portal do investidor** (`investidor.js`): juros aparece como "Pagamento de juros" com Qtd "—"; título "Resgates e pagamentos de juros"; nova coluna Tipo.
5. **Boletim**: pagamento de juros não oferece o botão (a RPC responde `interest_no_boletim`; texto jurídico `[preencher]`).
6. **Mensagens**: 20 códigos novos em `ERRORS` de `core.js`, em português, com o que fazer. Cache-bust: `styles.css`, `core.js`, `series.js` em `index.html` e `styles.css`/`investidor.js` em `investidor.html` (`?v=20261211a`).
7. `positionsTab` ignora `kind = 'juros'` ao descontar quantidade resgatada (juros tem Qtd 0, sem efeito, mas fica explícito).

## Decisões onde a spec deixou em aberto (registradas)
- **Modo "Valor" desabilitado** (não há RPC que converta valor em quantidade; ver P-JUROS-16). Não implementei a conta no front para não pôr regra de negócio na tela.
- Pergunta 3 do designer (P.U. em juros): "—" na prévia e na lista (a RPC não devolve P.U. do dia).
- Pergunta 6 (atalho "Pagar juros"): sem atalho novo. Pergunta 8 (cancelar): sem ação nova; só Excluir.
- Pergunta 7 (movimentos posteriores): bloqueia com explicação (o servidor também bloqueia, `not_last_event`).
- Pergunta 9: rótulo curto "Juros" na coluna da aba; "Pagamento de juros" no filtro, no detalhe e no portal.
- Carência: aviso informativo do desenho (seção 8) não implementado, o cartão não traz `grace_days` (P-JUROS-13).
- Bloqueio de resgate antecipado: o texto com data de liberação usa `maturity` do cartão; a decisão de bloquear vem da RPC (`not_redeemable` na prévia comum; `reason = early_redemption_blocked` na de juros).
- "Posição depois" do resgate comum é aritmética sobre os números do cartão e da prévia (P-JUROS-19).
- Corrigi de passagem a rolagem horizontal do portal do investidor (P-JUROS-21), porque a nova coluna a piorava (894 para 1010 px de largura em 320 px, já quebrado antes).

## Evidência (somente simulada, navegador real com Supabase simulado)
- `NODE_PATH=$(npm root -g) node scripts/partners-local/juros-ui.cjs --shots scripts/partners-local/shots-juros`: **487 verificações, 0 falhas**, larguras 320, 390 (painel testado com o aviso "use o computador" desligado só neste servidor de teste), 768, 1280 e 1920, mais o aviso real em 320/390 e o portal em 320/768/1280. Cobre: cada modo, cada estado, 8 erros ao criar, edição e exclusão, filtro/CSV, teclado, sem erro de JS/CSP, sem rolagem horizontal nem corte. Capturas em `scripts/partners-local/shots-juros/` (ignorado pelo git).
- `node scripts/check.mjs`: 0 erro, 0 aviso. `serie-ui.cjs` (teste existente que toca `series.js`): 180 verificações, 0 falhas. `node scripts/smoke.mjs partners`: nenhum problema (7 larguras, 4 páginas).

## O que NÃO foi testado
- **Nenhuma chamada às RPCs reais** (migração não aplicada): os nomes de campos de `partner_positions` (`investor`, `investor_id`, `series`, `series_id`, `quantity`) e de `partner_redemption_preview` (`pu`, `gross`, `gain`, `iof`, `ir`, `net`) foram lidos do código existente; o contrato de `partner_position_card` e `partner_interest_*` foi lido da migração. `partner_positions` NÃO foi lida na migração (P-JUROS-02): se não devolver `series_id`/`investor_id`, o painel quebra como já quebraria antes.
- Quantidade fracionária em resgate: `partner_redemption_preview` recebe `bigint`; o front ainda aceita vírgula como antes.
- Leitor de tela real, contraste dos temas claro/escuro, 2560 px, teclado em navegador que não seja Chromium, impressão.
- Modo escuro/claro nas novas classes (`rj-*`, `pv-*`) usa só tokens existentes, mas não foi conferido visualmente no tema escuro.
- "Aceitar" solicitação com pré-preenchimento (aba não ligada, P-JUROS-17).
- Tesouraria, relatórios e Lottus Invest com linha de juros (outras telas/seções).
- Texto do boletim de juros (`[preencher]`).

## Arquivos tocados
- `apps/partners/js/series.js` (newRedemption, redemptionDrawer, redemptionsTab, positionsTab: 1 filtro)
- `apps/partners/js/core.js` (mensagens de erro)
- `apps/partners/js/investidor.js`
- `apps/partners/styles.css` (classes `pc-*`, `rj-*`, `pv-*`; regras `.inv-wrap`)
- `apps/partners/index.html`, `apps/partners/investidor.html` (cache-bust)
- `scripts/partners-local/juros-ui.cjs` (novo teste), `.gitignore` (shots-juros)
- `docs/agente/partners/pendencias.md` (P-JUROS-16 a 22), esta nota
