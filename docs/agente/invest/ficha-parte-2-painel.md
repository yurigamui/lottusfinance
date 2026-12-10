# Ficha da Parte: Lottus Invest / 2. Painel
10/12/2026 · v0.1 (rascunho para G2) · Idealizador

Base lida: `ficha-plataforma.md`, `decisoes.md`, `pendencias.md`, `mapa-de-vinculos.md`, `relatorio-parte-1.md`, `status.md`, `design-estilo-unificado.md`, a migração 2 (`20261212100000_invest_aal2_termos_parciais.sql`), `20261211100000_partners_resgate_juros.sql`, o rollback `20261211_resgate_juros_reverter.sql` (traz o corpo real de `invest_portfolio` e `portal_investor_view`) e `apps/partners/js/investidor.js`. Não li o banco de produção. Não li o corpo de `invest_interest`, `invest_offers` nem `invest_redeem_request`: eles não estão no repositório. Nada foi executado.

## Objetivo
Ser a tela inicial do investidor depois do login e dos termos. Mostra o que ele tem nas debêntures da Lottus: resumo do patrimônio, posição por série e fundo, próximos pagamentos e avisos. É só consulta (v1). A Parte também fecha dois itens de segurança que bloqueiam qualquer RPC de dado (I-037, I-035) e entrega a casca interna do app (etapa B, P-VIS-03).

## Papéis e permissões
| Papel | Pode | Não pode |
| --- | --- | --- |
| Investidor vinculado, termos em dia, aal2 quando tem fator | Ver o próprio painel, trocar de fundo, ir à Conta, sair | Ver dado de outro investidor; aplicar, resgatar ou ver oferta |
| Vinculado com termos pendentes | Aceitar os termos e continuar | Ver qualquer dado (servidor responde `terms_pending`) |
| Vinculado com fator TOTP verificado e sessão aal1 | Informar o código | Ver dado (servidor responde `mfa_required`) |
| Conta sem vínculo | Ver `#/sem-acesso` | Qualquer dado (`forbidden`) |
| Visitante / link legado | Fora desta Parte | O link legado segue como está (RN20 da Parte 1) |

## Dados que o painel pode mostrar (fontes únicas, lidas no repositório)
| Dado | Fonte única | Observação |
| --- | --- | --- |
| Quem é o investidor e de qual fundo | `invest_accounts` → `funder_parties` (`kind='investidor'`) → `funders` | Uma conta pode ter vários vínculos, então vários fundos |
| Série | `debenture_series` (emissão, série, `unit_price`, indexador, `rate`, `maturity`, `kind`, `tax_exempt`, `status`) | `kind` pode ser `debenture` ou `fidc_quota` |
| Aportes | `debenture_subscriptions` (`amount`, `quantity`, `unit_price`, `pay_date`, `status`) | Cancelados ficam fora |
| Resgates e pagamentos de juros | `debenture_redemptions` (`kind` `resgate`/`juros`, `gross`, `ir`, `iof`, `net`, `status`, `pay_date`) e `debenture_redemption_lots` | `status` `pending`, `paid` ou `cancelled` |
| P.U. no tempo | `debenture_valuations` (série, data, P.U.), lido por `_series_pu` | A lacuna foi fechada pela migração `partners_pu_sem_lacunas` (aplicada em 09/12) |
| Posição calculada | `_positions(funder, investor)`: chaves `investor_id`, `series_id`, `series`, `quantity`, `pu`, `value`, `invested`, `gain`, `maturity`, `interest_paid`, `last_interest_date`, `accrued` | Chaves lidas no código de `investidor.js` e na migração de juros; a lista completa precisa ser confirmada em produção (L2) |
| Valor e quantidade | `_position_value`, `_position_qty` | O cálculo é do servidor; o front não recalcula |
| Pessoa | `profiles` | Não é criada na Parte 1 (L11); o painel usa o nome de `funder_parties` via `invest_me` |

Fora do Invest: as tabelas `w_*` do Wealth guardam a carteira pessoal do cliente Wealth (ações, fundos), não as debêntures da Lottus. O Painel do Invest não lê `w_banks`, `w_custodians` nem `w_billing_profiles`. Misturar as duas carteiras é decisão de escopo do Yuri (P2-08).

## Seções, em ordem
| # | Seção | Objetivo | Chega-se por | Leva a |
| --- | --- | --- | --- | --- |
| 2.1 | Gate das RPCs legadas e guardas do servidor | Nenhum dado financeiro sai sem aal2 e termos em dia | Antes de qualquer outra seção desta Parte | 2.2 |
| 2.2 | RPC de leitura do painel (`invest_painel`) | Um ponto único de leitura, seguro e medido | 2.1 | 2.4 a 2.7 |
| 2.3 | Casca interna (etapa B) | Sidenav, topbar, perfil, rodapé, estados globais | `#/vincular` ok, `#/termos` aceito | Todas as rotas privadas |
| 2.4 | Resumo do patrimônio | Valor atual, investido, rendimento | 2.3 | 2.5 |
| 2.5 | Posições por série e fundo | Lista de séries com valor, quantidade, P.U., vencimento | 2.4 | Parte 3 e 4 (detalhe, a definir nelas) |
| 2.6 | Próximos pagamentos | O que está agendado ou pendente para receber | 2.3 | 2.5 |
| 2.7 | Avisos | Pendências do próprio investidor, sem oferta | 2.3 | Termos, Conta, Parte 4 |

Ordem de construção: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7. A 2.3 pode ser construída com o conteúdo "em breve" antes das 2.4 a 2.7.

## Funcionalidades
Entrar no painel só com a sessão, o vínculo, o aal2 e os termos em dia · trocar de fundo quando houver mais de um · ver o resumo · ver as séries com valor, quantidade, P.U. e vencimento · ver pagamentos pendentes e vencimentos · ver avisos · abrir a Conta e sair · voltar para onde estava depois de um 401.

---

## 2.1 Gate das RPCs legadas e guardas do servidor

**Problema.** Existem `invest_interest`, `invest_offers`, `invest_portfolio` e `invest_redeem_request`, executáveis por `authenticated` sem aal2 e sem termos (I-037). Um investidor com fator TOTP, sessão aal1 e termos pendentes lê posição e extrato direto pela API. A v1 é só consulta, e oferta só pode existir com convite (CVM).

**Jornada.** O investidor nunca vê essa seção. O Yuri aprova a migração e o Verificador prova que o acesso indevido não existe.

**Entrada.** Estado atual do banco (migração 2 aplicada, 0 contas, 0 aceites, 0 versões legais).
**Saída.** Migração `AAAAMMDDHHMMSS_invest_painel_gate.sql`, nova, não aplicada, com teste e rollback.

**Regras de negócio**
- RN2.1.1. `invest_interest`, `invest_offers` e `invest_redeem_request` perdem `execute` de `authenticated`, `anon` e `public` (v2). Nenhuma tela da v1 as chama. Hipótese: revogar, em vez de proteger, porque o risco CVM está na oferta e não há uso. A decisão é do Yuri (P2-01).
- RN2.1.2. `invest_portfolio` é substituída por `invest_painel` (seção 2.2). Até a troca, seu `execute` é revogado de `authenticated`. Se o Yuri preferir mantê-la, ela passa a abrir com `perform _invest_require_aal2(); perform _invest_require_terms();` e a devolver só o necessário. A recomendação é revogar e remover do contrato.
- RN2.1.3. Toda RPC de dado do Invest começa por `perform public._invest_require_aal2(); perform public._invest_require_terms();`, antes de qualquer leitura. Depois vem a conferência de vínculo por `auth.uid()`. A ordem é fixa e testada.
- RN2.1.4. Códigos de erro estáveis: `forbidden` (sem sessão ou vínculo), `mfa_required`, `terms_pending`, `terms_unavailable`. Nenhum devolve dado.
- RN2.1.5. Nenhuma RPC recebe `user_id`, `party_id` ou `funder_id` do cliente. O escopo vem de `invest_accounts` e `auth.uid()`.
- RN2.1.6. `grant execute` explícito só para `authenticated`; `revoke` de `public` e `anon` na mesma migração. Função interna sem acesso de cliente.
- RN2.1.7. `portal_investor_view` e `investor_access` não mudam (RN20 da Parte 1). O risco A6/I-009 segue como pendência do Yuri.
- RN2.1.8. O corpo atual das 4 RPCs legadas é exportado do banco e guardado em rollback antes da migração. O rollback do `invest_portfolio` já existe em `supabase/rollback/20261211_resgate_juros_reverter.sql`; as outras 3 não estão no repositório (L1).

**Critérios de aceite (todos em banco local, com o corpo exportado de produção)**
1. Como `authenticated` com vínculo, `invest_interest`, `invest_offers` e `invest_redeem_request` respondem permissão negada (`has_function_privilege` falso).
2. Como `anon`, nenhuma RPC `invest_*` executa, exceto `invest_invite_get`.
3. Conta com fator `verified` e JWT aal1 chamando `invest_painel` recebe `mfa_required` e nenhum dado. Com aal2, recebe o painel.
4. Conta vinculada com termos pendentes recebe `terms_pending`. Sem versões ativas, recebe `terms_unavailable`.
5. Conta de outro investidor, ou de Partners/Sign sem vínculo, recebe `forbidden`. Teste cruzado nos dois sentidos (nenhuma conta Invest lê `partner_*` ou `bo_*`).
6. Nenhuma RPC do Invest tem parâmetro de usuário ou de cadastro (verificação em `pg_proc`).
7. A migração tem teste e rollback e é idempotente.
8. A lista de privilégios das funções e tabelas do Invest é conferida depois, só leitura, e comparada com a esperada.

**Estados.** Não há tela. Estados do front para os erros (ver 2.3): `mfa_required` leva ao passo do código; `terms_pending`, a `#/termos` em modo aceite; `forbidden`, a `#/sem-acesso`; 401, a `#/entrar` com aviso.
**Limites de desempenho.** O custo das duas guardas é medido: meta `[preencher]` (hipótese: menos de 10 ms somados, em banco local).
**Produção.** Nada é aplicado sem OK explícito do Yuri.

---

## 2.2 RPC de leitura do painel (`invest_painel`)

**Problema.** O front não pode montar o painel com várias leituras soltas nem recalcular valor. `invest_portfolio` mistura posição, aportes e resgates, sem as guardas, e devolve mais do que o painel precisa.

**Jornada.** O front chama uma vez, ao abrir o painel, e recebe o necessário para as seções 2.4 a 2.7.

**Entrada.** Sessão, aal2 e termos (via guardas); parâmetro opcional `p_funder` (uuid) só como filtro, que o servidor confere contra `invest_accounts` e nunca usa como autorização.
**Saída.** JSON com `as_of`, `funds` (os fundos do investidor), `totals` por fundo, `positions`, `upcoming` e `notices`.

**Regras de negócio**
- RN2.2.1. Nome `invest_painel`, `SECURITY DEFINER`, `search_path` vazio, `stable`, guardas da RN2.1.3 na primeira linha.
- RN2.2.2. A posição vem de `_positions(funder, party)`, sem recálculo no front nem na RPC. Valores monetários saem como número e o front formata em pt-BR.
- RN2.2.3. Só `invest_accounts` do `auth.uid()` entram. Um `p_funder` fora do conjunto devolve `forbidden`, sem dizer se o fundo existe.
- RN2.2.4. Posições zeradas (quantidade 0) e séries sem aporte pago ficam fora da lista principal. Regra exata de "encerrada" [preencher] (P2-04).
- RN2.2.5. Não devolve CPF/CNPJ completo, e-mail de terceiros, dados de outros investidores, oferta, taxa de oferta nem dado de originador ou comissão. Do `debenture_series`, devolve só o necessário para exibir a série (nome, vencimento, indexador e taxa contratual, se o Yuri autorizar, P2-05).
- RN2.2.6. Aportes com `status = 'pending'` (aguardando pagamento) não entram em valor nem em investido; viram aviso (2.7).
- RN2.2.7. A resposta tem tamanho limitado: no máximo [preencher] séries (hipótese: 200), com indicação de truncamento. Hoje o banco tem 11 séries e 118 subscrições no total.
- RN2.2.8. Leitura sem efeito colateral (não grava).
- RN2.2.9. Nenhum valor é arredondado no meio do cálculo; só na exibição, em duas casas. A moeda é o real.
- RN2.2.10. Trocar o formato da resposta de `invest_portfolio` é proibido: ela fica sem uso e é revogada (RN2.1.2); `invest_painel` tem contrato novo.

**Critérios de aceite**
1. Duas contas de investidores diferentes no mesmo fundo: cada uma recebe só as suas posições (teste de RPC).
2. A soma dos `value` das séries é igual a `totals.value`, e `invested` igual a `totals.invested`, em fixture com 3 séries, 1 resgate pago, 1 pagamento de juros e 1 aporte pendente.
3. O resultado de `positions` é igual ao de `_positions` para o mesmo par (comparação de hash).
4. `p_funder` de outro fundo devolve `forbidden`, e `p_funder` inexistente devolve a mesma resposta.
5. A resposta não contém as chaves `document`, `cnpj`, `cpf`, `commission`, `originator`, nem texto de oferta (varredura da resposta).
6. Série com lacuna de P.U. (caso da 6ª Série) mostra valor coerente com `_series_pu` pós-migração.
7. Sem vínculo, sem sessão, sem aal2 e com termos pendentes: nenhum dado em nenhum caso (critérios 3 a 5 da 2.1).

**Estados.** A RPC devolve vazio (`positions: []`) para vinculado sem posição; erro por código para o resto.
**Limites de desempenho** (hipóteses, a medir): p95 da RPC `[preencher]` (hipótese 300 ms) com 50 séries e 500 aportes de fixture; plano de execução sem varredura de tabela inteira de outro investidor (conferir índices em `debenture_subscriptions(investor_id)` e `debenture_redemptions(series_id, investor_id)`, o segundo já existe no stub).

---

## 2.3 Casca interna (etapa B)

**Problema.** As rotas privadas (`#/painel`, `#/conta`) hoje usam o casco de autenticação. O app interno precisa de navegação e identidade, sem inventar itens.

**Jornada.** O investidor entra e vê a casca (sidenav, topbar com seu nome e fundo, conteúdo, rodapé); consegue ir à Conta ou sair de qualquer tela.

**Entrada.** Sessão válida, `invest_me` sem erro, termos em dia.
**Saída.** Casca reutilizável pelas Partes 3 a 5.

**Regras de negócio**
- RN2.3.1. Estrutura (do `design-estilo-unificado.md`): `div.shell.iv-page > aside.sidenav + div.frame > div.surface > header.topbar + div.content + footer`. Sidenav com 84 px no desktop, horizontal abaixo de 760 px, marca oculta abaixo de 420 px.
- RN2.3.2. Itens da sidenav só os de rotas existentes: Painel e Conta. Entram Evolução, Extrato e Informe quando as Partes 3 a 5 existirem. Item de rota inexistente não aparece (nada de "em breve" navegável).
- RN2.3.3. Topbar: nome do investidor (de `invest_me`), fundo atual e seletor de fundo quando `funds` tem mais de um, avatar com iniciais e menu com "Conta" e "Sair". O avatar tem 44 px.
- RN2.3.4. "Sair" usa o fluxo da 1.6 (modal, `signOut` primeiro, depois limpeza) e leva a `#/entrar`. Nenhum dado fica na tela.
- RN2.3.5. A guarda do roteador (I-035, N2): rota privada só abre com sessão, `invest_me` ok e `pending_legal` vazio. Termos pendentes levam a `#/termos` em modo aceite; digitar `#/painel` ou `#/conta` direto não pula o aceite. O servidor também recusa (2.1). Guarda do front é conforto, não segurança.
- RN2.3.6. Todo 401 em rota privada leva a `#/entrar` com aviso e devolve à origem (lista branca) depois do login. `mfa_required` leva ao passo do código.
- RN2.3.7. `#/conta` e `#/painel` migram para dentro da casca. Os testes de conta AC10 e AC11 mudam de propósito, registrados na decisão.
- RN2.3.8. Sem `aria-live` no app (regra existente), sem toasts, sem troca de tema, sem `html,body{height:100%}`, sem script ou estilo inline, CSP preservada, `?v=` nos imports.
- RN2.3.9. O nome do usuário e do fundo entram na tela só por texto seguro (sem `innerHTML`). Nome muito longo quebra linha, sem corte, de 160 px a 2560 px.
- RN2.3.10. Alvos de toque de 44 px. Contraste AA nos temas claro e escuro. Foco visível, ordem de foco: pular para o conteúdo, sidenav, topbar, conteúdo, rodapé. Um `h1` por tela, com foco ao navegar.
- RN2.3.11. Modal aberto deixa a casca inteira inerte (`inert`), incluindo sidenav e rodapé (mesma regra da 1.6, B3).

**Critérios de aceite**
1. Em 320, 768 e 1280 px (e 160 e 2560 na medição de corte), sem rolagem horizontal, sem texto cortado, sidenav usável.
2. Links da casca percorridos: Painel, Conta, Sair, Termos e Privacidade (rodapé). Todos chegam a rota conhecida, e Voltar não reabre área privada depois de sair.
3. Digitar `#/painel` com termos pendentes leva a `#/termos` e não mostra dado (teste de URL direta).
4. Digitar `#/painel` sem sessão leva a `#/entrar` e, depois do login, volta ao painel.
5. Conta com dois fundos vê o seletor; com um fundo, não.
6. Teclado: percurso completo sem armadilha; foco no `h1` ao trocar de rota.
7. Medição de contraste, alvos de 44 px e `[aria-live]` igual a zero nas telas novas.
8. Teste de regressão das suítes da Parte 1 (termos, sem-acesso, conta, recuperar, entrar, criar, vincular, convite), com os ajustes de AC10 e AC11 explicados.

**Estados.** Carregando: esqueleto da casca com o `h1` e indicador de progresso com `role=status` (nunca tela em branco). Erro de rede: mensagem com "Tentar de novo". Sem permissão: `#/sem-acesso`. Sucesso: casca com conteúdo.
**Limites de desempenho.** Orçamento de JS da Parte 1 (200 KB gzip; hoje 80,6 KB) preservado: acréscimo `[preencher]` (hipótese até 30 KB). LCP medido em 4G com a casca `[preencher]`; sem salto de layout ao carregar o conteúdo.

---

## 2.4 Resumo do patrimônio

**Problema.** O investidor quer saber, de relance, quanto tem, quanto aplicou e quanto rendeu.

**Jornada.** Abre o painel e vê três números, a data de referência e o fundo selecionado.

**Entrada.** `invest_painel.totals` e `as_of`.
**Saída.** Cartões de resumo; atalho para a lista de séries (2.5).

**Regras de negócio**
- RN2.4.1. Cartões: Valor atual, Investido, Rendimento. Mesmos três conceitos do portal legado (`investidor.js`): valor = soma de `value`; investido = soma de `invested`; rendimento = valor menos investido.
- RN2.4.2. Em dúvida: com pagamento de juros, o investido e o rendimento precisam somar o juros já pago (`interest_paid`) para não parecer perda. A fórmula exata, o rótulo ("bruto de impostos"?) e o tratamento do IR e do IOF são do contador e do jurídico (P2-03). Até lá, marca "Valores informativos, atualizados pelo fundo" como no portal legado, com texto final `[preencher]`.
- RN2.4.3. Aparece "Posição em dd/mm/aaaa" (`as_of`, fuso de São Paulo). Nenhum valor mostra hora.
- RN2.4.4. Com mais de um fundo, o resumo vale para o fundo selecionado e há um total geral só se os fundos usarem a mesma moeda e regra (todos em real). Padrão: um fundo por vez, com "Todos" como primeira opção [preencher] (P2-06).
- RN2.4.5. Sem rentabilidade percentual, projeção, comparação com índice ou recomendação na v1 (risco CVM; `[preencher]` se o Yuri pedir).
- RN2.4.6. CPF/CNPJ não aparece. O nome vem de `invest_me`.
- RN2.4.7. Formato `R$ 0,00` pt-BR; valor negativo, se existir, aparece com sinal e cor mais texto (não só cor).
- RN2.4.8. Número muito grande não quebra a tela nem sai do cartão.

**Critérios de aceite**
1. Com a fixture da 2.2 (critério 2), os três cartões batem com os totais do servidor ao centavo.
2. Investidor sem posição vê o estado vazio (abaixo), sem zeros enganosos.
3. Valor 0 com resgate total (posição encerrada) mostra Valor atual zerado e, se houver rendimento realizado, o texto explicativo definido pelo Yuri `[preencher]`.
4. Troca de fundo atualiza os três cartões e o `as_of`, sem recarregar a página e sem mostrar valor do fundo anterior durante o carregamento.
5. Valores em 160 a 2560 px sem corte (R$ 999.999.999,99 em 160 px quebra linha).
6. Leitor de tela lê rótulo e valor juntos (não verificado até teste com leitor real, como na Parte 1).

**Estados.** Carregando: esqueleto dos 3 cartões (sem valor antigo). Vazio: "Você ainda não tem investimentos neste fundo." com a explicação de quando aparecem, sem oferta; texto final `[preencher]`. Erro: mensagem e "Tentar de novo" (não limpa o que já estava na tela se houve sucesso antes). Sem permissão: rota da 2.3. Sucesso: cartões com `as_of`.
**Limites de desempenho.** Cartões visíveis em até `[preencher]` (hipótese 2 s) em 4G com CPU 4x; troca de fundo sem nova carga da página.

---

## 2.5 Posições por série e fundo

**Problema.** O investidor precisa ver onde está cada valor: em qual série, quantas debêntures, a que P.U., até quando.

**Jornada.** Abaixo do resumo, vê a lista de séries (tabela no desktop, cartões em telas estreitas). Cada linha traz o essencial.

**Entrada.** `invest_painel.positions`.
**Saída.** Lista ordenada. O detalhe da série (aportes, resgates, P.U. no tempo) pertence às Partes 3 e 4; aqui a linha só mostra o resumo e não leva a rota inexistente.

**Regras de negócio**
- RN2.5.1. Colunas, iguais às do portal legado: Série, Quantidade, P.U. atual, Valor atual, Rendimento, Vencimento. Fundo aparece como agrupamento ou coluna quando há mais de um.
- RN2.5.2. Ordem padrão: fundo, depois valor atual decrescente [preencher] (P2-07). Desempate pelo nome da série.
- RN2.5.3. Série sem vencimento mostra "—". Vencimento passado com posição aberta mostra "Vencida" como texto, sem juízo jurídico. Regra de vencimento e liquidação `[preencher]`.
- RN2.5.4. `kind = 'fidc_quota'` (cotas) aparece com o rótulo próprio de "Cotas" apenas se o Yuri confirmar que o investidor as vê no Invest (P2-02); senão, ficam fora e há teste que prova.
- RN2.5.5. Taxa e indexador (por exemplo "CDI + x%") só se o Yuri liberar (P2-05). São taxa contratual de série emitida ao investidor, e não oferta; mesmo assim a regra CVM e o jurídico decidem.
- RN2.5.6. P.U. mostra até 8 casas quando necessário (como o portal legado) e a data do P.U. quando o servidor devolver.
- RN2.5.7. Quantidade em formato pt-BR com até 2 casas [preencher: a quantidade pode ser fracionária?].
- RN2.5.8. Mais de [preencher] linhas (hipótese 50): paginação ou "Ver mais", sem corte e sem rolagem horizontal do corpo da página. Tabela larga pode rolar dentro do próprio contêiner, com cabeçalho legível.
- RN2.5.9. Nenhum link leva a rota inexistente. Enquanto as Partes 3 e 4 não existem, a linha não é clicável.
- RN2.5.10. Todo texto vindo do banco (nome de série, fundo) é escapado.

**Critérios de aceite**
1. Fixture com 3 séries em 2 fundos mostra 3 linhas com os valores exatos da `_positions`.
2. Posição com pagamento de juros mostra o valor atual e o rendimento coerentes com o servidor.
3. Em 320 px, cada série é um cartão legível, sem corte; em 1280 px, tabela com cabeçalhos.
4. Ordenação e desempate comprovados em teste.
5. Com `fidc_quota` na fixture, o comportamento segue a decisão P2-02 (ou fica de fora ou aparece rotulada).
6. Nenhuma linha leva a erro 404 ou tela em branco ao clicar ou pressionar Enter.
7. Teclado e leitor: a tabela tem `caption` ou rótulo, cabeçalhos associados.

**Estados.** Carregando: esqueleto da lista. Vazio: "Nenhuma debênture em posição no momento." (texto do portal legado; final `[preencher]`). Erro: "Tentar de novo". Sem permissão: rota da 2.3. Sucesso: lista. Parcial: se a lista foi truncada pela RN2.2.7, avisa e oferece "Ver mais".
**Limites de desempenho.** Renderizar 50 linhas sem travar (p95 de interação `[preencher]`, hipótese 100 ms); sem recarregar a RPC ao ordenar.

---

## 2.6 Próximos pagamentos

**Problema.** O investidor quer saber o que vai receber e quando.

**Jornada.** Vê uma lista curta com os próximos pagamentos e vencimentos.

**Entrada.** `invest_painel.upcoming`.
**Saída.** Lista cronológica.

**O que existe hoje no banco.** Não há cronograma de pagamentos de juros. O pagamento de juros (`debenture_redemptions.kind='juros'`) é criado pelo fundo caso a caso, e `valuation_freq` é a periodicidade contábil da valorização, não de pagamento. O que o banco sabe: (a) resgates e juros com `status='pending'` e `pay_date` futura ou vencida; (b) vencimento da série (`maturity`). Qualquer outra coisa (cupom programado) exigiria dado novo (P2-09).

**Regras de negócio**
- RN2.6.1. Fonte (hipótese): registros de `debenture_redemptions` do investidor com `status = 'pending'` e `pay_date` não nula, e o vencimento das séries em que há posição, até [preencher] dias à frente (hipótese 90).
- RN2.6.2. Cada item traz: data, série, tipo (Resgate, Pagamento de juros ou Vencimento da série) e valor líquido (`net`) quando houver. Vencimento de série não traz valor garantido: não se promete valor.
- RN2.6.3. Itens com `pay_date` vencida e ainda `pending` aparecem como "Em atraso de confirmação" em linguagem neutra definida pelo Yuri `[preencher]` (sem afirmar inadimplência).
- RN2.6.4. Nenhum valor futuro é projetado ou calculado pelo front. Se não houver dado do servidor, a seção mostra o vazio, e não uma estimativa.
- RN2.6.5. Limite de itens exibidos [preencher] (hipótese 10) e "Ver todos" só quando a Parte 4 (extrato) existir.
- RN2.6.6. Dado de pagamento é o líquido já calculado pelo servidor (`_redemption_calc`/juros); IR e IOF não são recalculados no front.
- RN2.6.7. Data no fuso de São Paulo, formato dd/mm/aaaa.

**Critérios de aceite**
1. Fixture com 1 resgate pendente, 1 juros pendente, 1 pago e 1 cancelado: só os 2 pendentes aparecem, em ordem de data.
2. Série com vencimento dentro da janela aparece como "Vencimento", sem valor.
3. Pagamento de outro investidor nunca aparece (teste de RPC).
4. Sem itens: mostra o vazio, sem inventar data.
5. Item vencido e pendente segue o texto neutro definido.
6. 320 a 1280 px sem corte.

**Estados.** Carregando: esqueleto. Vazio: "Nenhum pagamento previsto." (final `[preencher]`). Erro: "Tentar de novo" só nesta seção, sem derrubar o resto do painel. Sem permissão: rota da 2.3. Sucesso: lista.
**Limites de desempenho.** Mesma RPC da 2.2 (sem chamada extra); sem custo perceptível sobre a 2.4.

---

## 2.7 Avisos

**Problema.** O investidor precisa ser informado de algo que exige sua atenção, sem receber oferta nem aviso inventado.

**Jornada.** Vê uma faixa ou lista curta no topo do painel; cada aviso tem texto e uma ação com destino existente.

**Entrada.** `invest_painel.notices` (derivados de dados que o servidor já tem) e o estado local de `pending_legal`.
**Saída.** Lista de avisos, cada um com texto e destino.

**O que existe hoje no banco.** Não há tabela de avisos ou comunicados do fundo ao investidor. Por isso a v1 só deriva avisos de fatos do próprio cadastro. Comunicado livre do fundo exigiria tabela, RPC de escrita pela equipe e revisão do jurídico: fora da v1 (P2-10).

**Regras de negócio**
- RN2.7.1. Avisos derivados permitidos (hipótese a aprovar pelo Yuri): (a) aporte aguardando pagamento (`debenture_subscriptions.status='pending'`); (b) pagamento previsto vencido e ainda pendente (mesma regra da RN2.6.3); (c) nova versão de Termos ou Privacidade (leva a `#/termos`); (d) verificação em duas etapas não ativada, como convite opcional, e não como obrigação, e só se o Yuri aprovar (P1-01 é opcional).
- RN2.7.2. Nenhum aviso contém oferta, taxa de oferta, convite para aplicar ou texto de marketing. Texto de cada aviso `[preencher]` e passa pelo jurídico.
- RN2.7.3. O aviso (c) é redundante com a guarda da 2.3 (termos pendentes não chegam ao painel). Fica só se houver versão nova publicada depois do aceite e o servidor não bloquear; senão, é removido. Decisão do Arquiteto.
- RN2.7.4. Todo aviso tem texto, motivo e uma saída com destino existente. Fechar um aviso derivado não o apaga (reaparece enquanto a condição existir), salvo regra do Yuri.
- RN2.7.5. No máximo [preencher] avisos visíveis (hipótese 3), com "Ver todos" se houver mais.
- RN2.7.6. Aviso só aparece com dado do próprio investidor.
- RN2.7.7. Sem `aria-live` (regra do app); aviso é conteúdo estático com `role` adequado ao tipo (`status` para informativo), conforme o padrão `.iv-alert` da Parte 1.

**Critérios de aceite**
1. Aporte pendente na fixture gera o aviso (a); pago ou cancelado, não.
2. Sem condição, sem aviso e sem espaço vazio na tela.
3. Texto do aviso não contém as palavras de oferta (varredura contra lista combinada com o jurídico `[preencher]`).
4. Cada ação leva a rota existente e tem volta.
5. Aviso de outro investidor nunca aparece.
6. Em 320 px o texto quebra sem corte.

**Estados.** Carregando: nada (a faixa só aparece quando houver dado, sem salto de layout). Vazio: nenhuma faixa. Erro: some sem afetar o resto, com mensagem discreta apenas se o painel inteiro falhou. Sem permissão: rota da 2.3. Sucesso: lista.
**Limites de desempenho.** Mesma RPC da 2.2.

---

## Regras de negócio da Parte (valem para todas as seções)
RN2.A. Painel é rota privada (`#/painel`), destino de `#/vincular` e `#/termos` (aceite) e raiz da casca.
RN2.B. Nenhuma tela, resposta, URL, log ou armazenamento local contém senha, token completo, CPF/CNPJ completo ou dado de outro investidor.
RN2.C. O front não recalcula valor, rendimento, IR, IOF nem P.U. Mostra o que o servidor devolve.
RN2.D. Dado de pessoa vem de `invest_me` (que lê `funder_parties` e `auth.users`). A Parte não cria `profiles`.
RN2.E. Texto financeiro e jurídico é `[preencher]` até o Yuri e o jurídico aprovarem. `[preencher]` nunca aparece na tela (regra da 1.7, AC5): texto não aprovado fica de fora e vira pendência.
RN2.F. Cada seção define carregando, vazio, erro, sem permissão e sucesso. Nenhum estado fica sem saída.
RN2.G. Erros vindos do servidor são traduzidos por código; nunca se mostra texto cru de servidor. Os textos de erro são centralizados (I-036 pede o mesmo).
RN2.H. A v1 não tem botão de aplicar, resgatar ou "tenho interesse", nem área de ofertas.
RN2.I. O cache do navegador não guarda a resposta do painel além da sessão da aba; ao sair, tudo é limpo (regra da 1.6).

## Entidades e campos
| Entidade | Fonte única | Campos novos |
| --- | --- | --- |
| Login, sessão, MFA | Supabase Auth | Nenhum |
| Pessoa e fundo do investidor | `funder_parties`, `funders`, `invest_accounts` | Nenhum |
| Série, aporte, resgate, P.U. | `debenture_series`, `debenture_subscriptions`, `debenture_redemptions`, `debenture_valuations` | Nenhum |
| Posição | Função `_positions` (derivada) | Nenhum; confirmar as chaves devolvidas (L2) |
| Termos aceitos | `invest_legal_versions`, `invest_acceptances` | Nenhum |
| Painel | RPC nova `invest_painel` | RPC nova, sem tabela |
| Avisos e comunicados do fundo | Não existe | Fora da v1 (P2-10) |
| Cronograma de pagamento de juros | Não existe | Fora da v1 (P2-09) |

## Vínculos
Parte 1: o Painel é destino de `#/vincular` e do aceite; Conta e Sair já existem (1.6) e migram para a casca · Parte 3 (Evolução) e Parte 4 (Extrato): itens da sidenav e destino de cliques nas linhas da 2.5 e do "Ver todos" da 2.6, só depois de existirem · Parte 5 (Informe): item da sidenav · Partners: dono do cadastro de série, aporte, resgate, juros e P.U.; qualquer mudança nesses cálculos reverifica o Painel (regra 14) · Admin: não usa o Invest · Wealth: não compartilha a carteira (`w_*`) · Sign: não participa.

## Estados e casos de borda
Em toda seção: carregando, vazio, erro de rede, sem permissão, sucesso. Casos: investidor vinculado sem nenhuma subscrição paga · apenas aporte pendente · posição totalmente resgatada · série com pagamento de juros · série vencida · série sem P.U. gravado na data (usa `_series_pu`) · dois fundos · fundo desativado depois do vínculo (`forbidden`, 2.3) · sessão expirada durante a leitura · `mfa_required` em meio à sessão · termos novos publicados com a sessão aberta · troca de fundo rápida (resposta antiga não pode sobrepor a nova) · F5 em `#/painel` · aba duplicada e logout em outra aba · 160 a 2560 px · armazenamento bloqueado · valores muito grandes ou muito pequenos · hora do servidor no limite de meia-noite de São Paulo (`as_of`).

## Integrações e dependências
Migração nova (2.1 e 2.2), não aplicada, com OK do Yuri para produção · versões de Termos e Privacidade publicadas em `invest_legal_versions` e `config.js` (sem isso `_invest_require_terms` responde `terms_unavailable` e o painel não abre; I-033, P1-03/P1-04) · domínio e Redirect URLs (I-019) · corpo das RPCs legadas exportado do banco (L1) · Config do Auth (I-010).

## Critérios de aceite da parte
1. Gate: as 3 RPCs legadas sem execução para `authenticated`; `invest_portfolio` revogada ou protegida; `invest_painel` com as duas guardas; todos os testes da 2.1 verdes em banco local.
2. Nenhum dado financeiro com sessão aal1 de quem tem fator, nem com termos pendentes, nem sem vínculo (RPC e URL direta).
3. Duas contas de investidores diferentes não leem dado uma da outra.
4. O painel mostra resumo, posições, próximos pagamentos e avisos que batem com `_positions` e com os dados da fixture.
5. Todas as seções têm os cinco estados e nenhum beco sem saída; Mapa de Vínculos da Parte 2 percorrido (rotas por estado).
6. Casca interna: sidenav, topbar, Conta e Sair funcionam em 320, 768 e 1280 px, sem corte (e na medição de 160 a 2560).
7. Regressão da Parte 1 verde, com os ajustes de AC10 e AC11 justificados.
8. Desempenho medido (não estimado): p95 da RPC, LCP em 4G com CPU 4x, JS dentro do orçamento.
9. `node scripts/check.mjs` sem erro; nenhum `[preencher]` visível na tela.

## Fora do escopo
Evolução (Parte 3), extrato e CSV (Parte 4), informe (Parte 5), detalhe da série · aplicar, resgatar, ofertas, manifestação de interesse (v2) · rentabilidade percentual, projeção, comparação, recomendação · comunicados livres do fundo · cronograma de cupons · integrar a carteira do Wealth · desligar o link legado · notificações e app · cobrança.

## Decisões em aberto
| ID | Decisão | Quem | Recomendação |
| --- | --- | --- | --- |
| P2-01 | RPCs legadas: revogar `invest_interest`, `invest_offers`, `invest_redeem_request` (v2) e substituir `invest_portfolio` por `invest_painel`; ou proteger com aal2 e termos | Yuri (Arquiteto detalha) | Revogar e substituir (v1 só consulta, risco CVM) |
| P2-02 | Cotas de FIDC (`fidc_quota`) aparecem no Invest? | Yuri | `[preencher]`; sem decisão, ficam fora |
| P2-03 | Definição de "Rendimento" com juros pagos, IR e IOF, e o rótulo (bruto/líquido) | Yuri / contador / jurídico | Valor informativo, como no portal legado, até validar |
| P2-04 | Quando uma série "encerra" e some da lista principal | Yuri | Quantidade zero e sem resgate pendente |
| P2-05 | Mostrar taxa, indexador e P.U. de emissão da série ao investidor | Yuri / jurídico | Não mostrar taxa na v1; P.U. atual sim |
| P2-06 | Total consolidado quando há vários fundos | Yuri | Um fundo por vez, "Todos" como opção |
| P2-07 | Ordem padrão da lista de séries | Yuri | Valor atual decrescente |
| P2-08 | Misturar a carteira Wealth (`w_*`) no painel Invest | Yuri | Não, na v1 |
| P2-09 | Pagamento agendado: como o fundo registra (cronograma de juros não existe) | Yuri / Arquiteto | Só pendentes e vencimentos na v1 |
| P2-10 | Comunicados do fundo ao investidor (tabela e RPC de escrita) | Yuri / jurídico | Fora da v1 |
| P2-11 | Aviso de 2FA e demais avisos derivados da RN2.7.1 | Yuri | Só (a) e (b) |
| P2-12 | Limites de desempenho (RPC, LCP, tamanho de lista) | Arquiteto | Valores marcados como hipótese; medir |
| P2-13 | Textos: vazio, aviso, nota de rodapé do painel, "em atraso", nome do menu | Yuri / jurídico | `[preencher]` |

Pendências já abertas que esta Parte consome ou depende: I-024 (parcial, fecha com 2.1), I-035 e N2 (guarda de termos, 2.3), I-037 (2.1), P-VIS-01/02 (rodapé e subtítulo, OK do Yuri), P-VIS-03 (etapa B, 2.3), I-033 (publicar versões de termos), I-006 (lacunas de P.U., relevante para 2.5), I-036 (textos de erro duplicados), I-038 a I-040 (acessibilidade visual), I-003/I-004 (jurídico).

## Lacunas para o Arquiteto
L1 Exportar para o repositório os corpos de produção de `invest_interest`, `invest_offers`, `invest_redeem_request`, `invest_portfolio` e `_positions` (a lista completa de chaves de `_positions` e o conteúdo de `invest_interests` e das tabelas de oferta não estão no repositório). L2 Confirmar as chaves de `_positions` e a existência de `series_id`, `kind`, `status` da série, para `invest_painel`. L3 Confirmar índices e plano de execução de `invest_painel` com volume maior que o atual (11 séries e 118 aportes). L4 Dizer se há mais de um vínculo por conta (a Parte 1 admite) e como `invest_painel` agrupa. L5 `_position_value` e `_series_pu` são `security definer` e internas: confirmar que `invest_painel` as chama sem expô-las. L6 Definir se a guarda de aal2 é só no servidor ou também se o front informa o passo do código ao ver `mfa_required` (o front já trata aal2 na Parte 1). L7 Garantir que `get diagnostics`/estabilidade (`stable`) de `invest_painel` não causa efeito colateral com `_series_pu`. L8 Confirmar `kind` de `funder_parties` para vínculo e que nenhum investidor desativado (`funders.active = false`) vê dados. L9 Pré-requisito de teste: o stub local de `_positions` e a incompatibilidade I-012 (`scripts/test-db.sh`) precisam de solução para testar `invest_painel` localmente. L10 Cuidar do fluxo `#/termos` e `#/vincular` (laços documentados em I-027) com a nova guarda.

## Não verificado
Nada foi executado. Os fatos acima vêm de leitura de arquivos do repositório. Não li o banco de produção, não vi o corpo das RPCs `invest_interest`, `invest_offers` e `invest_redeem_request`, e não sei o conteúdo de `_positions` além das chaves citadas. Todos os limites de desempenho e valores numéricos são hipóteses a medir.
---
## Anexo do Maestro (10/12/2026): fatos lidos em produção (só leitura)
- L1 resolvida: corpos de `invest_interest`, `invest_offers`, `invest_redeem_request`, `invest_portfolio`, `_positions`, `_position_value`, `_position_qty`, `_series_pu` lidos. Todas `SECURITY DEFINER`, `search_path ''`. Revogar `execute` não altera corpo; rollback da 2.1 = `grant execute ... to authenticated` (grants originais: authenticated).
- L2: `_positions(p_funder, p_investor)` devolve por linha: `investor_id, investor, document (CNPJ!), email, series_id, series ("emissão · série"), quantity, pu, value, invested, gain, indexer, rate, maturity, interest_paid, last_interest_date, accrued`. **`invest_painel` NÃO pode repassar `document`, `email`, `investor`, `rate`, `indexer`** sem decisão (RN2.2.5, P2-05): projetar só as chaves permitidas. Só entram linhas com `q.qty > 0`; `kind` da série e status NÃO vêm de `_positions` (precisa join em `debenture_series`).
- `invest_portfolio` (legada) devolve `subscriptions` e `redemptions` do investidor (inclui `pending`) e `positions` (inclui `document`/`email`): base útil para 2.6/2.7, mas sem guardas.
- `invest_interest`/`invest_redeem_request` gravam em `invest_interests` (manifestação de interesse/resgate): são escrita, fora da v1. `invest_offers` expõe séries `offer_visible` abertas (oferta, risco CVM).
- Decisão técnica do Maestro (reversível): adotar as recomendações P2-01 (revogar as 3 de oferta/interesse/resgate; substituir `invest_portfolio`), P2-04, P2-06, P2-07, P2-08, P2-09, P2-10, P2-11 como padrão de trabalho. Dependem do Yuri (registradas em `pendencias.md`, sem bloquear a construção, texto `[preencher]` fora da tela): P2-02 cotas, P2-03 definição de rendimento, P2-05 taxa/indexador, P2-13 textos.
