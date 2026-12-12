# Relatório de Verificação: Fase 5, Parte 2 (Painel) do Lottus Invest, seções 2.1 a 2.7

Contexto limpo. Nenhum arquivo do repositório foi editado (`git status` vazio no fim). Commit verificado: HEAD (0c2503e). Medi tudo nesta sessão, em Chromium, com o Supabase simulado por interceptação de rota. Nada foi enviado a produção. Os scripts de medição estão em `/tmp/claude-0/s/711336776652/scratchpad/v/` (`lib.cjs`, `mapa.cjs`, `clk.cjs`, `mat.cjs`, `r2.cjs`, `mapa.json`). As capturas estão em `/tmp/vv-xjH5pf/`.

## Veredito da parte: APROVADA COM RESSALVAS
Não há achado Bloqueante nem Alto. Os 9 critérios de aceite estão atendidos, com ressalvas nos critérios 7 e 8. Os achados abertos são 1 Médio, 6 Baixos e divergências de documentação (seção 3).

## 1. Critérios de aceite 1 a 9

| # | Critério | Veredito | Evidência |
| --- | --- | --- | --- |
| 1 | Gate: legadas sem execute, `invest_portfolio` revogada, `invest_painel` com as duas guardas | Atendido | Banco local, `PG_ONLY='invest'`: F1 a F11 ok. F1 e F2 usam `SET ROLE` real. F4: sem `PUBLIC`. F7: `SECURITY DEFINER`, `STABLE`, `search_path` vazio. F8: as guardas são as 2 primeiras instruções, nessa ordem. G1 e G2: reaplicação e rollback ok. |
| 2 | Nada financeiro com aal1 com fator, termos pendentes ou sem vínculo (RPC e URL) | Atendido | RPC: testes do banco passam. URL: a matriz do Mapa mostra `#/painel` e `#/conta` por URL direta indo ao código de verificação (aal1 com fator), a `#/termos` (termos pendentes) e a `#/sem-acesso` (sem vínculo). Em nenhum caso há casca nem R$ na tela. |
| 3 | Isolamento entre investidores | Atendido | C9, C13 e D1 a D4 ok. C10 falhou hoje por defeito do teste (achado V2-01); com a asserção corrigida em cópia, os 50 testes passam. |
| 4 | O painel bate com `_positions` e a fixture | Atendido | C1 a C17 e a suíte `painel`. A fixture da suíte usa totais deliberadamente diferentes da soma das linhas, e o front mostra o que o servidor devolve. |
| 5 | Cinco estados e nenhum beco sem saída; Mapa percorrido | Atendido | Seção 2. |
| 6 | Casca, Conta e Sair em 320, 768 e 1280 px e na medição 160 a 2560 | Atendido | Seção 4. Cliques percorridos: sidenav, avatar, Esc, Conta, Painel, rodapé, modal de Sair, Voltar depois de sair. |
| 7 | Regressão da Parte 1 verde, com AC10 e AC11 justificados | Atendido com ressalva | As 8 suítes passam. Os ajustes de AC10 e AC11 estão justificados em `decisoes.md` (11/12). Ressalva: o banco falha hoje por V2-01. |
| 8 | Desempenho medido | Atendido com ressalva | P11, medido agora: cartões em 1991 ms (limite 2000), CLS 0,0000, 50 linhas com tarefas longas de 98 e 58 ms (limite 100), JS de 98,5 KB gzip (limite 200). Ressalvas: a margem do LCP é de 9 ms, e o p95 da RPC não foi medido (V2-05). |
| 9 | `check.mjs` sem erro; nenhum `[preencher]` visível | Atendido | `check.mjs`: 712 arquivos, 0 erro, 0 aviso. A varredura de 5 estados e 16 rotas não achou `[preencher]` visível em nenhuma tela. |

## 2. Mapa de Vínculos: percorrido de fato
Percorri 16 rotas em 5 estados de sessão, com `invest_*` e Auth simulados (80 combinações). As rotas foram: `#/`, `#/entrar`, `#/criar`, `#/convite`, `#/convite/<token>`, `#/vincular`, `#/termos`, `#/privacidade`, `#/recuperar`, `#/nova-senha`, `#/painel`, `#/conta`, `#/sem-acesso`, `#/sair`, `#/xyz-desconhecida` e `#/painel/x`. Os estados foram: sem sessão, sessão sem vínculo, vínculo com termos pendentes, aal1 com fator e normal.

- **Becos sem saída:** nenhum. Toda combinação mostra pelo menos 2 saídas (link ou botão), sem erro de console e sem requisição externa.
- **Links mortos:** nenhum. Todos os `href` visíveis são rotas conhecidas.
- **Guardas observadas:**

| Estado | Rota pedida | Resultado |
| --- | --- | --- |
| sem sessão | `#/painel`, `#/conta`, `#/vincular` | `#/entrar` |
| sem vínculo | `#/painel`, `#/conta` | `#/sem-acesso`, com "Sair" |
| termos pendentes | `#/`, `#/entrar`, `#/vincular`, `#/painel`, `#/conta`, `#/sem-acesso` | `#/termos` em modo aceite, com "Aceitar e continuar" e "Sair" |
| aal1 com fator | `#/entrar`, `#/vincular`, `#/painel`, `#/conta`, `#/sem-acesso` | "Código de verificação", com "Usar outro e-mail" |
| normal | `#/`, `#/entrar`, `#/vincular` | "Conta vinculada." |
| normal | `#/sem-acesso` | `#/painel` (revalida) |

- **`#/sair`:** não é rota. Cai em "Página não encontrada". Sair é botão com modal (Cancelar devolve o foco ao avatar; confirmar vai a `#/entrar`).
- **Depois de Sair:** Voltar do navegador fica em `#/entrar`, sem casca e com 0 chamadas ao painel. URL direta `#/painel` também vai a `#/entrar`.
- **Rotas públicas** (`#/criar`, `#/convite`, `#/recuperar`, `#/nova-senha`, `#/termos`, `#/privacidade`) continuam acessíveis em todos os estados e sempre trazem "Entrar" e "Termos".
- **"Página não encontrada" logado:** oferece só "Entrar", e o caminho passa por `#/vincular` até `#/painel`. Funciona, mas o rótulo é inadequado para quem já está logado (V2-06).

### Divergências do `mapa-de-vinculos.md` com a realidade
1. O cabeçalho diz "Parte 1 FECHADO". Faltam as rotas e os vínculos da Parte 2.
2. A linha `#/painel` diz "Em breve (com link Conta)". Hoje é o Painel real, dentro da casca. Vínculos reais não registrados:
 - sidenav: Painel e Conta;
 - menu do avatar: Conta e Sair;
 - seletor de fundo;
 - rodapé "Termos e Privacidade" levando a `#/termos`, com link de volta a `#/painel`;
 - Painel (em breve) → Conta, agora como "Conta" na casca.
3. A "Lacuna N2" (termos pendentes entram em `#/painel` e `#/conta`) está **resolvida**: observei o redirecionamento a `#/termos`. O mapa ainda a lista como aberta.
4. A linha "Painel (em breve) → Conta → Voltar `#/painel`" e as linhas de sucesso da 1.4 ("Ir para o painel") precisam de revisão. Hoje o aviso de vincular mostra "Conta vinculada." e o link vai a `#/painel`.
5. Estados do painel sem registro no mapa:
 - `mfa_required` no meio da sessão → código → volta ao painel;
 - `terms_pending` e `terms_unavailable` vindos do painel;
 - `forbidden` com fundo guardado: tenta sem filtro e só então vai a `#/sem-acesso`;
 - 401 → `#/entrar` com aviso;
 - erro local por bloco.
6. `apps/invest/README.md`, linha 4, ainda diz que `#/painel` mostra "Esta etapa ainda não está disponível".
7. `emBreve` (`views/em-breve.js`) continua importado em `app.js` e passado ao router, mas nenhuma rota o usa. É código morto (I-036 N6, ainda aberta).

## 3. Achados por severidade

### Bloqueante e Alto
Nenhum.

### Médio
**V2-01. O teste do banco C10 falha hoje por depender da data (12/12/2026)**
- Como reproduzir: `PG_ONLY='invest' bash scripts/test-db.sh` em 12/12/2026. Resultado: 49 de 50, com `FALHA: C10`.
- Causa: `supabase/tests/invest_painel.sql`, linha 184, exige que a resposta da Ana não contenha o texto `2026-12-12`. Essa é a data do resgate pendente do Beto (linha 93), mas também é o `as_of` (`_today_br()`) da própria resposta. Só quebra quando o dia da execução é 12/12/2026.
- Prova de que não é vazamento: em cópia no scratchpad, troquei a asserção por `"date": "2026-12-12"` (a data do item do Beto) e os 3 arquivos de teste passaram (36, 54 e 50). O banco real nunca foi tocado.
- Por que Médio: é uma regressão vermelha em dia determinado, sem falha de produto. Um teste que passa e falha conforme o calendário mina a confiança na suíte.
- Sugestão: usar uma data fixa de fixture longe de hoje, ou comparar com os itens de `upcoming` em vez de procurar texto.

### Baixo
- **V2-02. `status.md` está desatualizado.** O cabeçalho ainda diz "Parte 2 a detalhar, seção atual nenhuma". O quadro de painel só tem linhas da Parte 1. O "Próximo passo" do topo é de 09/12 (Criar conta). Não há registro de fechamento da Parte 2 nem do próximo passo exato.
- **V2-03. Itens sem dono.** As anotações de `pendencias.md` de 10/12 a 12/12 estão em prosa, sem a coluna Dono:
- I-041 (desempenho da RPC);
- I-042 (testes de aporte e do 2º fundo);
- I-043 (README de migrações; hoje já diz "APLICADA", então pode fechar);
- I-044 (série vencida com posição aberta);
- I-045 (conta só em fundo inativo; o front trata como `forbidden`, então pode fechar);
- I-046 (sinal negativo; V-03 já corrigiu, então pode fechar);
- I-047 (textos D1 a D9);
- paginação de posições;
- pontos de quebra 821 e 1181 sem teste próprio (ciclo 2);
- R-02 e R-03, corrigidos em 0c2503e e sem registro de fechamento.
- Também falta fechar I-024 e I-035 (as guardas existem e foram observadas hoje) e as pendências de pós-Parte 2 de I-036 N6 (`em-breve.js`).
- **V2-04. A margem do LCP simulado é de 9 ms** (1991 de 2000 ms, em rede 4G simulada e CPU 4x). O teste P11 pode oscilar entre execuções, porque o limite é uma hipótese. Reavaliar com o app publicado (I-020).
- **V2-05. O p95 da RPC `invest_painel` não foi medido nesta verificação.** `pendencias.md` registra 135 ms, uma medição única em produção, que não é p95. O critério 8 pede p95 medido.
- **V2-06. Rótulo "Entrar" na "Página não encontrada" para quem já está logado.** Funciona (cai em `#/vincular` e depois em `#/painel`), mas é impreciso. Também falta "Sair" ali.
- **V2-07. `tabindex=0` na tabela de posições é permanente**, mesmo onde ela não rola (por exemplo, 1280 px com 1 fundo: `scrollWidth` 710 contra `clientWidth` 710). Cria uma parada de Tab sem função. O teste P13 só exige `tabindex` onde há rolagem, então não detecta. É aceitável, mas vale registrar.

### Correções R-02 e R-03 (commit 0c2503e): funcionam
Medido com o fixture extremo (nome de 60+ caracteres, R$ 999.999.999,99 e R$ -1.234,56), com tabela de 659 px de largura, em claro e escuro.
- Rolagem interna ocorre em 821 a 840 px e em 1181 a 1200 px (`scrollWidth` 659 contra `clientWidth` 631 a 657). Em 1280 px a tabela não rola (710 contra 710).
- Em todas as larguras testadas, o `.table-wrap` tem `tabindex="0"`, `role="region"`, `aria-labelledby="h-pos"` e nome "Posições".
- Tab chega nele na primeira tecla depois do avatar. `:focus-visible` verdadeiro, com anel `box-shadow` duplo, nítido nos dois temas (claro: `rgb(43,35,33)` sobre branco; escuro: `rgb(245,242,235)` sobre `rgb(34,27,25)`).
- As setas Direita rolam o conteúdo (`scrollLeft` 19 depois de 2 pressionamentos).
- Sinal de rolagem: gradientes de sombra nas bordas (`background-image` com `linear-gradient` da cor do fundo). Capturas `r2-light-830-inicio.png` (sombra à direita, coluna "Vencimento" cortada) e `r2-light-830-foco-rolado.png` (sombra à esquerda depois de rolar).
- Limitação: o sinal é só visual (sombra); não há texto de dica. Aceitável pelo escopo de R-02.

## 4. Matriz de larguras final, 160 a 2560 px
- **Cobertura:** 32 larguras (160 a 400 de 20 em 20; 430, 480, 560, 600, 700, 768, 820, 821, 900, 1024, 1100, 1180, 1181, 1280, 1440, 1600, 1920, 2200, 2560), em claro e escuro, em 21 telas. Total: 1344 combinações.
- **Telas de autenticação, sem sessão:** `#/entrar`, `#/criar`, `#/convite`, `#/recuperar`, `#/nova-senha`, `#/termos`, `#/privacidade`, `#/sem-acesso`.
- **Telas privadas e de autenticação logada:**
- Painel em 6 fixtures: vazio, um, três, dois, 50 e extremo, mais o Painel em erro 500;
- Conta;
- Vincular;
- Código de verificação (aal1);
- Termos em modo aceite;
- Sem-acesso logado;
- 404 logado.
- **Medição por combinação:** `scrollWidth` contra `innerWidth`, elementos além da borda, `text-overflow: ellipsis`, texto cortado e alvos de menos de 44 px de altura.
- **Resultado: 0 achados.** Nenhuma rolagem horizontal de página, nenhum elemento fora da borda, nenhuma elipse, nenhum alvo pequeno. A rolagem interna do `.table-wrap` fica fora da conta, por desenho.
- **Limite do método:** o harness não mede a quebra de número no meio de R$ (aceito por R-01) nem contraste. O ciclo 2 mediu o contraste: mínimo de 5,45:1.

## 5. Regressão e suítes
Cada suíte foi rodada sozinha.

| Item | Resultado |
| --- | --- |
| convite | 174 de 174 |
| criar | 346 de 346 |
| entrar | 319 de 319 |
| vincular | 177 de 177 |
| recuperar | 427 de 427 |
| conta | 362 de 362 |
| semacesso | 244 de 244 |
| termos | 389 de 389 |
| painel | 172 de 172 (rodada completa; depois P11 sozinha, 4 de 4) |
| `PG_ONLY='invest' bash scripts/test-db.sh` | 36 de 36, 54 de 54 e **49 de 50 (C10, ver V2-01)**; com C10 corrigido em cópia, 50 de 50 |
| `node scripts/check.mjs` | 712 arquivos, 0 erro, 0 aviso |
| `node scripts/smoke.mjs invest` | "nenhum problema" |

## 6. Migrações e produção
- `20261211100000_invest_acesso_convite_termos.sql` está inalterada desde a aplicação (último commit: 8e2b0b5, de 09/12; o `git diff e6a201f..HEAD` está vazio).
- `20261212100000_invest_aal2_termos_parciais.sql` está inalterada desde a aplicação (último commit: e6a201f; diff vazio).
- `20261213100000_invest_painel_gate.sql` está inalterada desde a aplicação (último commit: 05a5f2c; diff vazio).
- Nenhum arquivo de `supabase/` mudou desde 0c2503e^.
- O front chama só 6 RPCs, todas do Invest: `invest_invite_get`, `invest_claim`, `invest_me`, `invest_legal_pending`, `invest_accept_terms` e `invest_painel`. Não há `.from()` nem `rest/v1` direto no código. A CSP restringe `connect-src` ao projeto Supabase.
- `supabaseKey` em `config.js` é `sb_publishable_…` (chave publicável, não `service_role`).
- Nesta verificação não houve consulta SQL a produção. A suíte de banco rodou em Postgres local descartável.

## 7. Pendências e `status.md`
Ver V2-02 e V2-03. O que está registrado e tem dono: I-001, I-003, I-004, I-005, I-006 e os demais I-0xx até I-040 (todos com coluna Dono). O que está só em prosa, sem dono, está listado em V2-03.

Decisões em aberto do Yuri, corretamente registradas (padrão de trabalho = recomendação da ficha): P2-02 (cotas FIDC), P2-03 (rendimento), P2-05 (taxa e indexador), P2-13 e D1 a D9 (textos). Sem elas, a tela não mostra taxa, cotas nem avisos.

## 8. O que não foi testado
- Supabase real: nenhuma chamada real a `invest_painel` ou ao Auth; todo o front rodou com resposta simulada. Não rodei SELECT em produção.
- p95 real da RPC e plano de execução (seção 3, V2-05).
- LCP e Lighthouse com o app publicado; só a simulação local de 4G e CPU 4x.
- Leitor de tela real (NVDA, VoiceOver, TalkBack); `th/scope`, `dt/dd` e o select sem `aria-live` foram só inferidos do DOM.
- Firefox, Safari, iOS e aparelho real; tudo em Chromium.
- Teclado virtual aberto e zoom real de 200%; só o equivalente em largura (160 e 240 px).
- Duas abas com sessão compartilhada (evento `storage`).
- Link real do e-mail de convite, de confirmação e de recuperação (Redirect URLs do Auth, I-010, I-019 e I-028). O convite válido foi coberto pela suíte `convite`, não pela minha matriz.
- Datas de virada de ano, 29 de fevereiro e fuso.
- Avisos D1 a D9 (textos `null`, fora da tela).
- Quebra de número no meio de R$ em 160 a 220 px (R-01, aceito); a matriz de larguras não a mede.
- `invest_painel` com volume real (muitos fundos e séries); só fixtures de 205 séries no banco local.
- Não verifiquei os pontos de quebra 821 e 1181 com teste próprio (o `nowrap` impede o defeito original; ver V2-03).

## 9. Próximo passo sugerido
Antes de fechar a Parte 2 (G5): corrigir V2-01 (teste com data fixa), atualizar `status.md` e `mapa-de-vinculos.md` (rotas da Parte 2, N2 resolvida), atribuir dono às pendências em prosa e remover o código morto `em-breve.js` e a linha 4 do README de `apps/invest`. Depois, reverificar só o que for tocado (V2-01 pede nova rodada da suíte de banco).

---
## Fechamento pelo Maestro (12/12/2026)
- V2-01 corrigido (teste C10 compara `"date": "2026-12-12"`; banco 36/36, 54/54, 50/50 sem falha).
- Veredito da Parte 2: APROVADA COM RESSALVAS. G5 liberado após atualizar status, mapa e pendências (feito neste commit).
- Alertas de segurança do Supabase (12/12): só os esperados (RLS sem política por desenho; funções definer executáveis por authenticated; `invest_invite_get` por anon de propósito). Nenhuma legada aparece.
