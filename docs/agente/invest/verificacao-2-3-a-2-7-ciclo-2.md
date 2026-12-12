# Relatório de Verificação, ciclo 2: Lottus Invest, seções 2.3 (casca interna) e 2.4 a 2.7 (Resumo, Posições, Próximos pagamentos, Avisos)

Contexto limpo. Nenhum arquivo do repositório foi editado (`git status` vazio no fim). Commit verificado: 6243dfe, com as correções de a29026f. Tudo foi medido de novo nesta sessão. Nada do ciclo 1 foi reaproveitado como resultado.

## Veredito: APROVADA COM RESSALVAS
Não há achado Bloqueante nem Alto. A causa da reprovação do ciclo 1 (V-01) está corrigida. A varredura contínua de 700 a 1300 px (passo 10) deu zero células de tabela, datas ou cabeçalhos quebrados, e zero rolagem horizontal da página. V-02, V-03 e V-04 também estão corrigidos.

Sobram um achado Médio (R-01) e dois Baixos (R-02 e R-03), listados abaixo. R-01 é decisão do Maestro: a ficha 2.4 AC5 só prevê quebra para R$ 999.999.999,99 em 160 px, e a quebra medida é mais ampla que isso.

## 1. Suítes, check e smoke (cada uma rodada sozinha, em sequência)
| Item | Resultado |
| --- | --- |
| convite | 174/174 |
| criar | 346/346 |
| entrar | 319/319 |
| vincular | 177/177 (eram 176 no ciclo 1) |
| recuperar | 427/427 |
| conta | 362/362 |
| semacesso | 244/244 |
| termos | 389/389 |
| painel.test.cjs | 170/170 (era 160). P11 passou: cartões do resumo em até 2 s, CLS, 50 linhas sem tarefa longa, JS dentro do orçamento |
| `node scripts/check.mjs` | 0 erro, 0 aviso (711 arquivos) |
| `node scripts/smoke.mjs invest` | "nenhum problema" |

O smoke não cobre 160 px, 2560 px nem telas privadas. Essa cobertura veio da minha própria matriz (seção 2).

## 2. Medição própria (Playwright, Supabase simulado por interceptação de rota)
**Cobertura**
- Larguras: 122 valores, de 160 a 2560 px.
- De 160 a 700 px, passo 20.
- **De 700 a 1300 px, passo 10.**
- De 1300 a 2560 px, passo 60.
- Mais os pontos de quebra: 200, 255, 260, 261, 420, 421, 560, 561, 760, 761, 768, 820, 821, 1180 e 1181.
- Temas: claro e escuro.
- Fixtures: vazio, 1 fundo, 3 posições, 2 fundos, 50 posições, extremo com 2 fundos e extremo com 1 fundo. O extremo tem nome com 60+ caracteres, R$ 999.999.999,99, R$ -1.234,56 e quantidade e P.U. grandes.
- Telas: Painel nas 7 fixtures e Conta em 1 fundo, 2 fundos e extremo.
- O que a medição verifica:
- `scrollWidth` contra `innerWidth`.
- Elemento além da borda.
- `text-overflow: ellipsis`.
- Texto cortado.
- Alvos de 44 px.
- `[aria-live]`, `h1`, estilo inline e `[preencher]`.
- **Contagem de linhas por nó de texto** (`Range.getClientRects`) em cabeçalhos, células, datas, `.vlr` e `.kpi-valor`.
- Estouro do `.kpi-valor` dentro do cartão.

**Resultados**
- Rolagem horizontal da página: **0 em todas as combinações** (`scrollWidth <= innerWidth`). Nenhum elemento fora da tela e nenhum `ellipsis` ativo.
- Alvos de 44 px: 0 violações em `.nav-btn`, `.avatar`, `.menu-item`, `#sel-fundo`, `.btn` e `.iv-link`.
- `[aria-live]` igual a 0, `h1` igual a 1, estilo inline igual a 0 e `[preencher]` igual a 0 em todas as combinações. O `innerHTML`, `outerHTML` e `insertAdjacentHTML` não aparecem em `js` fora de `vendor`. As ocorrências de "preencher" no código são comentários e filtros da Parte 1.
- "Cortado": só `.nav-txt` de 160 a 240 px, que é sr-only por desenho.
- **Faixa 761 a 1300 px (V-01):** 0 células quebradas em todas as fixtures, tanto na varredura de 10 px da minha matriz quanto nos 20 px do meu harness separado. O erro de 761 a 801 e de 1101 a 1141 não ocorre mais.
- **Novos pontos de quebra (821 e 1181):**
- Até 820 px a lista de posições vira cartões, e a faixa 761 a 820 px está boa. Capturas em 768 e 820 px.
- Em 821 px a tabela volta (tabela de 633 px em 821 px).
- A grade de duas colunas passa a valer em 1181 px.
- Não encontrei nenhuma faixa ruim nova. O 768 px em cartões usa bem o espaço.
- **Rolagem interna da tabela:** só com o fixture extremo, em 821 a 840 px e em 1181 a 1200 px (scrollWidth 659 px contra clientWidth 631 a 657 px). Nas outras 6 fixtures a tabela nunca rola por dentro. Nada fica escondido: o dado fica acessível pela rolagem (ver R-02 e R-03).
- **KPI com fonte proporcional (container query `8cqi`, mínimo 14 px, máximo 28 px):**
- Medido: 14 px de 160 a 261 px, 15,2 px em 280, 16,8 px em 300, 18,4 px em 320, 21,3 px em 820 e 28 px nos desktops.
- O mínimo de 14 px é legível e nunca fica abaixo disso.
- Nenhum `.kpi-valor` estoura o cartão em qualquer largura (a contagem de estouro foi 0).
- **Contraste, medido no navegador:** 1280 px e 320 px, claro e escuro, fixtures de 2 fundos e extremo.
- Menor razão no claro: 5,45:1 (`.nav-txt` inativo).
- Menor razão no escuro: 6,33:1.
- Nenhum par abaixo de 4,5:1. AA ok.
- **Teclado:**
- Ordem de Tab: pular conteúdo, Painel, Conta, seletor, avatar, rodapé. Sem armadilha.
- Menu do avatar: abre com foco em "Conta". Esc fecha e devolve o foco ao avatar.
- Modal de Sair: o `.shell` fica inert, o foco inicial vai ao "Cancelar" e o Esc devolve o foco ao avatar.
- **Troca de fundo (resposta atrasada):** foi simulado Alfa com 1,5 s e Beta com 0,1 s.
- Logo após o `change`, o DOM só tem esqueleto (8 `.skel`) e `aria-busy=true`. Não há valor do fundo anterior.
- Depois da resposta atrasada, vence a última: Alfa nunca aparece e o Beta aparece correto.
- O foco permanece no select na troca por teclado (`sel-fundo`).
- **V-04 corrigido:** com `forbidden` num id guardado, o retry sem filtro mostra "Todos os fundos" no subtítulo e o select volta a "Todos os fundos". O hash continua `#/painel`.
- **Sair e Voltar:**
- Depois de Sair a rota é `#/entrar`, sem `.shell`, e só sobra a chave de controle `__seeded` do próprio harness.
- O Voltar do navegador não reabre o painel.
- Zero chamadas a `invest_painel` depois da saída.
- **Guardas do roteador, observadas:**

| Situação | Resultado |
| --- | --- |
| Sem sessão em `#/painel` | `#/entrar` |
| Termos pendentes em `#/painel` e em `#/conta` por URL direta | `#/termos`, sem `.shell`, sem dado |
| `forbidden` em `invest_me` e em `invest_painel` | `#/sem-acesso` |
| `mfa_required` em `invest_me` e em `invest_painel` | passo do código, sem casca |
| `terms_pending` vindo do painel | `#/termos` |
| `terms_unavailable` | casca com a mensagem e exatamente 1 "Tentar de novo" |
| 401 em `invest_painel` e em `invest_me` | `#/entrar` com "Sua sessão terminou. Entre de novo para continuar." |
| 500, rede e resposta lixo | erro global dentro da casca, com "Tentar de novo" |
| `invest_me` com 500 | painel abre; a topbar fica sem nome |
| Chaves inválidas (`totals`, `positions`, `upcoming`) | 3 erros locais, sem derrubar o resto |

- **Estados e limites:**
- Posição encerrada (valor 0, investido 5.000) mostra R$ 0,00 e R$ 5.000,00, sem texto explicativo.
- Com 200 posições truncadas, a tela mostra "Mostrando 200 posições. Os totais acima incluem todas as posições." e "Mostrando os primeiros 50 itens."
- Próximos pagamentos mostra 10 itens. "Mostrar mais" expande para 50, com `aria-expanded=true`.
- Aviso com `notices` na resposta e texto `null`: não aparece, como projetado (D3).
- **Textos:** nenhuma palavra de oferta, rendimento, taxa ou projeção na tela. Rendimento, juros pagos e avisos seguem `null` em `textos-painel.js`.

## 3. Os testes novos (P13) realmente falham quando o defeito volta
Mutações feitas em cópia, dentro do scratchpad (`/tmp/claude-0/s/711336776652/scratchpad/c2/mut/`). Rodei `painel.test.cjs` com `ONLY="P13"`; o repositório não foi tocado.

| Mutação | Resultado do P13 |
| --- | --- |
| M1: remover o `nowrap` da tabela | 2 FALHAS (só nos fixtures extremos, porque o `um` e o `dois` agora têm folga com 821) |
| M2: remover a regra `.vlr` / `.vlr-pre` | 2 FALHAS (`-R$` em 2 linhas em 160 px) |
| M3: remover `flex-shrink:0` e `nowrap` do rótulo "Fundo" | 2 FALHAS |
| M4: remover `sincronizarSeletor(id)` | 1 FALHA (V-04) |
| M5: só reverter 821/1181 para 761/1100 | **passa** (o `nowrap` sozinho segura) |
| M6: M1 mais M5, que é o estado original do ciclo 1 | 4 FALHAS (inclui os fixtures `um` e `dois`) |

Conclusão: o teste novo detecta o defeito original quando ele é reintroduzido por inteiro. Um ponto fraco: os pontos de quebra 821/1181 não têm teste próprio. Se alguém os reverter isoladamente, nada falha, mas o `nowrap` impede o defeito.

## 4. Achados

### Bloqueante e Alto
Nenhum.

### Médio
**R-01. Valores em R$ quebram no meio do número de 160 a 220 px**
- Como reproduzir: `#/painel` com 1 fundo e dados comuns, em 160 px.
- O KPI vira "R$ 9.876.543," e "21". Também "R$ 8.765.432," e "10".
- O cartão de posição vira "R$ 1.234.5" e "67,89" (16 px).
- O P.U. vira "R$ 1.000,12" e "3456".
- Faixa afetada:
- Valores comuns: 160 a 200 px.
- Extremo: até 220 px.
- Causa: a regra `@media (max-width:260px){.iv-page .vlr{white-space:normal;overflow-wrap:anywhere}}` libera a quebra no meio do número. Sinal e "R$" ficam juntos na primeira linha (V-03 está ok).
- Por que não é Alto: a ficha 2.4 AC5 aceita a quebra de R$ 999.999.999,99 em 160 px. A fonte é de 14 px (legível), e não há corte nem rolagem. A faixa 160 a 220 px é de zoom 200% ou aparelho muito pequeno.
- Atenção: o pedido deste ciclo exige "nenhuma quebra no meio de número". Fora do caso aceito pela ficha, o critério não é cumprido em 160 a 220 px.
- Decisão do Maestro:
- Aceitar como está e registrar.
- Ou reduzir a fonte do valor abaixo de 14 px em 160 a 220 px.
- Ou deixar o `.table-wrap` e o cartão rolarem por dentro.

### Baixo
**R-02. Rolagem interna da tabela sem sinal visual**
- Como reproduzir: fixture extremo (nome de 60+ caracteres e valores grandes), 1 fundo, em 821 a 840 px ou em 1181 a 1200 px.
- O que se vê: a coluna "Vencimento" aparece cortada na borda ("Vencimer", "15/06/20"). O dado é alcançável por rolagem, mas nada indica que existe mais à direita.
- Causa: `.pos-serie` com `min-width:120px`, e a tabela precisa de 659 px.
- Sugestão: reduzir o `min-width` da coluna de série ou adicionar uma indicação de rolagem.

**R-03. Região rolável da tabela não é alcançável pelo teclado**
- No mesmo caso do R-02, o `.table-wrap` tem `scrollWidth` maior que `clientWidth`, mas `tabIndex=-1` e nenhum `role` ou `aria-label`.
- Quem usa só o teclado não consegue rolar a tabela horizontalmente (WCAG 2.1.1 e 2.4.3).
- Só ocorre nas faixas estreitas do R-02, com dados extremos.

Mesmo achado do ciclo 1 que continua aberto (código da Parte 1, fora do escopo desta seção): V-05, o "Pular para o conteúdo" usa o anel `--focus` rosa, abaixo de 3:1 no claro. Vai para I-039.

## 5. Não testado
- Leitor de tela real (NVDA, VoiceOver, TalkBack). A leitura de `dt/dd`, `th/scope` e do select sem `aria-live` foi só inferida do DOM.
- Safari, iOS e Firefox. A matriz rodou só em Chromium.
- Teclado virtual aberto no celular e zoom real de 200%. Só o equivalente em largura (160 e 240 px).
- Banco real e a RPC `invest_painel` (nenhuma chamada real, nenhum SELECT). Os blocos 4, 5 e 9 de banco, alertas do Supabase e planos de execução ficam com o `auditor-dados`. Tudo rodou com o Supabase simulado.
- Desempenho real de rede, LCP e Lighthouse em produção. Só a simulação local com CPU 4x e 4G (P11 passou).
- Duas abas com sessão compartilhada. O `onStorage` não foi percorrido.
- Datas de virada de ano e 29 de fevereiro. O formato é por fatiamento de texto (código lido), mas não rodei esses casos.
- Textos de D1 a D9: seguem `null` e fora da tela, pendentes do Yuri e do jurídico. O critério 2.7.1 (aporte pendente gera aviso) não é visível enquanto D3 for `null`. É pendência, não defeito.
- O medidor de linhas só marca quebra dentro de elementos de valor, data e cabeçalho. Nomes de série e de fundo quebram por desenho e não são considerados defeito.
- `.table-wrap` com 0 e 3 posições em todas as larguras foram medidos, mas só o fixture extremo exercita a rolagem interna.

## 6. Arquivos de evidência
Todos em `/tmp/claude-0/s/711336776652/scratchpad/c2/`.
- `matriz.json`: matriz completa de 122 larguras.
- `m.cjs`, `r2.cjs`, `r3.cjs`, `k.cjs`, `s1.cjs`: scripts de medição.
- `shots/`: capturas.
- `mut/M1` a `mut/M6`: cópias das mutações.
- `*.out`, `check.out`, `smoke.out` e `exits.txt`: saídas das suítes.

## 7. Próximo passo
Maestro grava este relatório em `docs/agente/invest/verificacao-2-3-a-2-7-ciclo-2.md`, decide R-01 (aceitar ou reduzir a fonte) e registra R-02, R-03 e V-05 no `pendencias.md` com dono e prazo. Com isso o G4 das seções 2.3 a 2.7 pode ser liberado.