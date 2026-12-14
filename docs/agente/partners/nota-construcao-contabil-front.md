# Nota de construção · Contabilidade (front): editar/excluir manuais, lote, catálogo de regras

Arquivo principal: `apps/partners/js/contabilidade.js` (cache `?v=20261217b`). CSS no fim de `apps/partners/styles.css` (bloco "Contabilidade › Movimentações", cache `?v=20261218b`). Depende da migração `20261217100000` (NÃO aplicada).

## O que foi feito
1. Movimentações: coluna "Origem" (selo Manual, Extrato, Automático; automático mostra a origem `src` · 8 primeiros caracteres de `ref` e a legenda "gerado pelo sistema"; extrato mostra "vem do extrato conciliado"; o texto completo do motivo está no `title`). Editar e Excluir só com `editable === true` e permissão de assinar. Sem `origin` na resposta (RPC antiga), o selo é deduzido de `kind`, mas os botões nunca aparecem sem `editable === true`.
2. Seleção em lote: checkbox na primeira linha de cada lançamento editável, "Selecionar todos os editáveis do filtro (N)" (vale o filtro inteiro, todas as páginas), contador (`role=status`), "Limpar seleção", "Excluir selecionados (N)". Confirmação com quantidade e intervalo de datas (`B.confirmAction`, teste `== null`). Lotes de 200 em `partner_acct_entries_delete` (`p_strict=false`). Recusas (`refused[]`) e erro no meio aparecem num modal ("Exclusão parcial" ou "Nada foi excluído") com motivo em português; os recusados continuam selecionados se ainda existirem e forem editáveis. Excluir de uma linha usa o mesmo caminho (lote de 1).
3. Editar: o formulário de nova movimentação virou também o de edição (`entryDrawer(done, entry)`), chama `partner_acct_entry_update` com `id, date, history, lines`. Conta inativa/sintética de lançamento antigo aparece como opção "(inativa ou sintética)" para não perder a linha, mas o servidor recusa até trocar. Erros por código em português (`ENTRY_ERR`); em `entry_locked`, `not_found`, `period_closed`, `concurrent_change` a lista por trás é recarregada.
4. Regras de Lançamento: catálogo de `partner_acct_rule_catalog()` (agrupado por `group`); `emitted=false` mostra o selo "Ainda não gera lançamento", a pergunta `pending` do catálogo e seletor desabilitado (a menos que já exista regra gravada). Fallback para `LOTTUS_TYPES` com aviso. Ao salvar, reenvia as regras do extrato e as do escopo lottus que não estão na lista exibida (inclui `juros`/`pg_juros` no fallback).
5. Estados: carregando (indicador global existente), erro ao carregar com "Tentar de novo", vazio, sem filtro, só consulta (sem `can_sign`: texto explicativo, sem botões), sucesso (toast).

## Teste
`NODE_PATH=$(npm root -g) node scripts/partners-local/contabil-ui.cjs [--shots pasta]`: RPC simulada no Playwright. Cobre selos, botões só em editáveis, escape de HTML, seleção (todos, indeterminado), confirmação com intervalo, cancelar não apaga, lote 450 em 200+200+50, refused parcial, erro total, editar (preenchido, partida dobrada, period_closed, entry_locked, payload), catálogo, fallback, sem permissão, erro ao carregar, larguras 320/768/1280/2560, sem erro de JS/CSP. Regressão: `serie-ui.cjs`, `conexoes-ui.cjs`, `node scripts/check.mjs`.

## NÃO testado
- Contra o banco real ou local com a migração (a RPC é simulada: o formato de `deleted` foi tratado como número ou lista; `refused[].reason` como código).
- Tema escuro: só capturado, sem asserção visual; foco/teclado dentro do modal de resultado só conferido no botão "Entendi".
- Leitor de tela real. Contraste do selo "Automático" (`tag brand`) em tema escuro.
- A coluna extra "Origem" é reduzida pelo ajuste automático de colunas (`tables.js`, uma linha por célula): o motivo completo fica no `title`.

## Suposições
- O id do lançamento é `key.slice(2)` (`key = 'e:<uuid>'`), como a tela já fazia.
- `editable` vem sempre do servidor; o front não decide quem é manual.
- Texto dos motivos de recusa e de erro é meu (PT-BR), baseado na lista de códigos do documento `contabil-regras-automaticas.md`.
- O tipo `pg_juros`/`juros` só aparece quando o catálogo carrega; sem ele, uso a lista antiga de 12 tipos.
