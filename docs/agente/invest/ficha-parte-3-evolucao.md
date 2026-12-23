# Ficha da Parte: Lottus Invest / 3. Evolução
13/12/2026 · v0.1 (rascunho para G2) · Idealizador

Base lida: `ficha-plataforma.md`, `decisoes.md`, `pendencias.md`, `mapa-de-vinculos.md`, `status.md`, `relatorio-parte-2.md`, `ficha-parte-2-painel.md`, `arquitetura-parte-2.md` (só títulos e medições), `design-parte-2-painel.md` (só busca por gráfico/svg), as migrações `20261213100000_invest_painel_gate.sql` e `20261210120000_partners_pu_sem_lacunas.sql`, o stub `supabase/tests/_stub_invest_painel.sql` (traz os corpos reais de `_positions`, `_position_qty`, `_position_value`, `_lot_pu_of`, `_series_pu`) e `apps/invest/_headers` (CSP). Não li o banco de produção. Nada foi executado. O corpo real de `_lot_pu` e `_series_factor` não está no repositório (o stub os simplifica): custo e valor reais dependem disso.

## Objetivo
Mostrar ao investidor como o que ele tem nas debêntures da Lottus evoluiu ao longo do tempo: valor da posição por data, valor aplicado por data, e o que entrou e saiu no período (aportes, resgates e juros pagos), por fundo e por série. É só consulta (v1). O servidor devolve a série pronta; o front desenha e formata, e nunca recalcula.

## O que o banco permite (lido no repositório)
| Necessidade | O que existe | Conclusão |
| --- | --- | --- |
| Valor numa data passada | `_position_value(series, investor, p_asof)`: soma, por aporte pago com `pay_date <= p_asof`, `quantidade restante x _lot_pu_of(aporte, p_asof)`. Só conta resgates com `status='paid'` e `pay_date <= p_asof`. Juros pagos até a data entram via `_lot_pu_of` (base do lote cai após o pagamento) | Viável, sem lógica nova de cálculo |
| Quantidade numa data | `_position_qty(series, investor, p_asof)`, mesma regra | Viável |
| P.U. no tempo | `_series_pu(series, data)`: último `debenture_valuations.on_date <= data`; sem linha, calcula pelo índice (pós `partners_pu_sem_lacunas`); `pu_updates=false` devolve o P.U. de emissão | Viável. Histórico depende de o fundo não corrigir linhas passadas (P3-08) |
| Aportes no período | `debenture_subscriptions` (`amount`, `quantity`, `pay_date`, `status`) | Viável: `status='paid'`, por `pay_date` |
| Resgates e juros pagos | `debenture_redemptions` (`kind` `resgate`/`juros`, `gross`, `ir`, `iof`, `net`, `cost`, `status`, `pay_date`). Em produção, juros só nasce `paid` (CHECK `kind_shape`) | Viável: `status='paid'`, por `pay_date`; pendente e cancelado ficam fora |
| "Aplicado" numa data | `_positions.invested` é de hoje (aportes pagos menos `cost` de resgates pendentes e pagos), sem `p_asof` | Não serve para o passado. Precisa de definição própria, por data (P3-01) |
| Série diária ou mensal pronta | Não existe tabela de snapshot. `_positions` só traz séries com quantidade maior que zero hoje | Tem de ser calculada na RPC nova, chamando as helpers por data. Séries hoje encerradas precisam entrar no passado |
| Custo | A medição da Parte 2 deu ~1,9 ms por aporte em `_position_value` (stub; `arquitetura-parte-2.md`). Custo estimado = pontos x aportes x 1,9 ms | Mensal é viável na escala atual. Diário em 12 meses (~365 pontos) não é viável sem otimizar `_lot_pu_of`. Tudo isto é hipótese a medir |

Conclusão: dá para entregar série mensal pronta pelo servidor, sem tabela nova e sem mudar as funções de Partners. A série diária fica fora da v1 até medir e, se preciso, otimizar (decisão do Arquiteto/Maestro, pois mexe em função compartilhada, regra 14).

## O que pode e o que não pode ser mostrado (risco CVM; tudo `[preencher]` com Yuri/jurídico)
| Permitido (hipótese a aprovar) | Não permitido na v1 |
| --- | --- |
| Valor da posição por data, como devolvido pelo servidor | Percentual de qualquer tipo (rentabilidade, variação, ao mês, ao ano) |
| Valor aplicado por data (principal; definição P3-01) | Projeção, estimativa, meta, simulação, linha de tendência |
| Aportes, resgates e juros pagos no período (fatos, valores líquidos) | Comparação com CDI, IPCA, outros fundos, outros investidores ou "média" |
| Quantidade por série e data | Rendimento acumulado como destaque ou "diferença" calculada na tela (P2-03 em aberto) |
| Nota informativa aprovada (texto `[preencher]`) | Adjetivos e cores de juízo ("ganho", "perda", verde/vermelho), "melhor mês", "recorde" |
| Datas de referência e `as_of` | Texto de recomendação, convite a aplicar ou resgatar, link para oferta |
| P.U. por data: NÃO na v1 (P3-07) | Qualquer coisa de oferta, taxa contratual, indexador (P2-05 segue sem liberação) |

Regra visual: o eixo do valor começa em zero (hipótese, P3-04), para não induzir sensação de ganho por escala truncada.

## Papéis e permissões
Iguais aos da Parte 2. Investidor vinculado, termos em dia e aal2 (quando tem fator) vê só a própria evolução. `mfa_required`, `terms_pending`, `terms_unavailable`, `forbidden` e 401 seguem a matriz do `ficha-parte-2-painel.md` e do Mapa de Vínculos. Nenhum papel novo. Admin, Wealth e Sign não participam. A carteira `w_*` do Wealth fica fora (P2-08).

## Dados (fonte única)
`invest_accounts`, `funders` (fundo ativo), `debenture_series`, `debenture_subscriptions`, `debenture_redemptions`, `debenture_valuations` (via `_series_pu`), `_position_value`, `_position_qty`, `_today_br()`. Nenhum campo novo. Nenhuma tabela nova na v1. A resposta nunca traz `document`, `email`, `investor`, `investor_id`, `indexer`, `rate`, comissão, originador ou oferta.

## Seções, em ordem
| # | Seção | Objetivo | Chega-se por | Leva a |
| --- | --- | --- | --- | --- |
| 3.1 | RPC `invest_evolucao`: eixo de datas e totais por fundo | Série mensal pronta de valor e aplicado, segura e medida | Parte 2 fechada | 3.2 a 3.6 |
| 3.2 | Fluxos do período na RPC | Aportes, resgates e juros pagos por mês | 3.1 | 3.5, 3.6 |
| 3.3 | Série por série | Valor e quantidade por série, inclusive séries já encerradas | 3.1 | 3.5, 3.6 |
| 3.4 | Rota `#/evolucao`, seletores e navegação | Entrar, escolher fundo, período e série, voltar | 3.1 | 3.5, 3.6 |
| 3.5 | Gráfico acessível em SVG, sem biblioteca | Ver a evolução, compatível com CSP | 3.4 | 3.6 |
| 3.6 | Tabela equivalente | Os mesmos dados em texto, para leitor de tela e teclado | 3.4 | Parte 4 (extrato) |
| 3.7 | Textos, limites de linguagem e conferência cruzada | Garantir que nada vira promessa ou recomendação, e que o número bate com o Painel | 3.5, 3.6 | Fechamento da Parte |

Ordem de construção: 3.1, 3.2, 3.3, 3.4, 3.6, 3.5, 3.7. A tabela (3.6) vem antes do gráfico para provar os dados e o acesso sem imagem. A 3.4 pode ser construída com a RPC simulada. A 3.1 a 3.3 são banco (migração nova, não aplicada, com OK do Yuri para produção).

## Funcionalidades
Abrir a Evolução pela sidenav · escolher fundo (quando houver mais de um) · escolher período (6 meses, 12 meses, 24 meses, desde o primeiro aporte) · ver valor e aplicado por mês · ver aportes, resgates e juros pagos por mês · escolher uma série e ver só ela · ler tudo em tabela · voltar ao Painel, ir à Conta, sair.

---

## 3.1 RPC `invest_evolucao`: eixo de datas e totais por fundo

**Problema.** O painel só mostra o hoje. Para a evolução, o front precisaria de várias leituras e de cálculo, o que a regra RN2.C proíbe.

**Jornada.** O front chama uma vez ao abrir a Evolução e a cada troca de fundo ou período. Recebe a série mensal pronta.

**Entrada.** Sessão, aal2 e termos (guardas). Parâmetros opcionais, todos filtros e nunca autorização: `p_funder uuid`, `p_period text` (lista fechada: `6m`, `12m`, `24m`, `all`), `p_series uuid` (usado na 3.3). Nenhum parâmetro de usuário, de pessoa ou de data livre.
**Saída.** JSON: `as_of`, `selected` (fundo), `funds` (para o seletor), `period` (`from`, `to`, `step='month'`, `points`), `totals_series` por fundo (`fund_id`, `fund`, `points[]` com `date`, `value`, `invested`), `truncated`, `limits`.

**Regras de negócio**
- RN3.1.1. Nome `invest_evolucao`, `SECURITY DEFINER`, `STABLE`, `search_path` vazio. As duas primeiras instruções são `perform public._invest_require_aal2(); perform public._invest_require_terms();`, nessa ordem (teste textual como o F8 da Parte 2). Depois vem o vínculo por `invest_accounts` do `auth.uid()` em fundo ativo.
- RN3.1.2. `p_funder` ou `p_series` fora do conjunto do usuário (de outro fundo, de fundo inativo, inexistente ou de outro investidor) devolve `forbidden`, a mesma resposta nos casos. `p_period` fora da lista devolve `invalid_period`, sem dado.
- RN3.1.3. Escopo da série: as séries `kind='debenture'` em que o investidor tem pelo menos um aporte `paid`, mesmo as hoje zeradas (história). Não parte de `_positions`, que só traz quantidade maior que zero hoje. `fidc_quota` fica fora (P2-02, mesmo marcador de uma linha da Parte 2).
- RN3.1.4. Eixo de datas: último dia de cada mês, no fuso de São Paulo, do início do período até o mês corrente; o último ponto é `as_of = _today_br()` (não o fim do mês). Primeiro ponto: o primeiro mês-fim em que há posição, nunca antes do início do período. Máximo de [preencher] pontos (hipótese 61; `all` corta e sinaliza `truncated.points`).
- RN3.1.5. `value` do ponto d = soma, por série do escopo, de `round(_position_value(série, party, d), 2)`: mesma regra de arredondamento por série que `_positions` e os totais do Painel, para os números baterem. Não há recálculo nem arredondamento intermediário no front.
- RN3.1.6. `invested` do ponto d (definição própria, hipótese, P3-01): aportes `paid` com `pay_date <= d` menos o `cost` dos resgates `paid` com `pay_date <= d`. Juros (`kind='juros'`, `cost=0`) não alteram o aplicado. Pendente e cancelado fora. Fórmula final, rótulo e uso de IR/IOF: `[preencher]` (contador/jurídico, P2-03).
- RN3.1.7. Série com `value = 0` depois de resgate total é ponto real (zero), diferente de "sem posição ainda" (ponto ausente). O JSON distingue (`null` ausente x `0`).
- RN3.1.8. O último ponto usa a convenção de data fechada (`p_asof = hoje`, só resgates `paid`). O Painel usa `p_asof` nulo, que também desconta resgate pendente da quantidade. Com resgate pendente, os dois números diferem; o servidor devolve `pending_redemptions: n` por fundo para o front explicar sem calcular (P3-05).
- RN3.1.9. Leitura pura: não grava, não chama função com efeito colateral. As helpers `_position_value`, `_position_qty` e `_series_pu` são chamadas só de dentro, sem concessão ao cliente (conferir L5 da Parte 2, já tratada).
- RN3.1.10. `grant execute` só para `authenticated`; `revoke all` de `public` e `anon` na mesma migração. Migração `AAAAMMDDHHMMSS_invest_evolucao.sql`, idempotente, com teste e rollback. Não aplicada sem OK do Yuri.
- RN3.1.11. Lista branca de chaves na saída. Varredura de teste contra `document`, `cnpj`, `cpf`, `email`, `investor`, `commission`, `originator`, `rate`, `indexer` e texto de oferta.
- RN3.1.12. Resposta limitada: no máximo [preencher] séries por chamada (hipótese 50) e [preencher] pontos; passou disso, `truncated` e o front avisa.
- RN3.1.13. Controle de custo: se `pontos x aportes do escopo` passar de [preencher] (hipótese 2.000), a RPC reduz o período do mais antigo para o mais novo e sinaliza `truncated.points`, em vez de estourar o tempo.

**Critérios de aceite (banco local, fixture com data de hoje fixada por `test.today`, longe de datas das fixtures: lição do V2-01)**
1. Aal1 com fator verificado recebe `mfa_required`; termos pendentes, `terms_pending`; sem versões, `terms_unavailable`; sem vínculo, `forbidden`. Nenhum devolve dado.
2. Duas contas de investidores no mesmo fundo: cada uma recebe só os próprios pontos (fixtures com valores e datas distintas; a asserção não procura texto que coincida com `as_of`).
3. `p_funder`, `p_series` de outro, inexistente ou inativo: mesma resposta `forbidden`. `p_period='1y'` ou texto livre: `invalid_period`.
4. Fixture com 3 séries, 1 resgate pago, 1 juros pago, 1 aporte pendente, 1 resgate pendente e 1 cancelado: a cada ponto, `value` = soma dos `_position_value(..., d)` calculados direto; `invested` bate com a conta manual; pendente e cancelado não entram.
5. Série zerada por resgate total aparece como `0` depois da data do resgate e ausente antes do primeiro aporte.
6. Sem resgate pendente, o último ponto de `value` é igual a `invest_painel.totals.value` do mesmo fundo, ao centavo. Com resgate pendente, difere e `pending_redemptions` é maior que zero (teste cruzado).
7. Série do fundo com lacuna de P.U. (caso da 6ª Série) tem valor coerente com `_series_pu` pós-migração em cada mês.
8. Ausência de `document`, `email`, `investor`, `rate`, `indexer`, comissão e oferta na resposta (varredura); `fidc_quota` na fixture não aparece (ou aparece conforme P2-02).
9. Nenhuma função `invest_*` tem parâmetro `user_id`, `party_id` ou data livre (`pg_proc`). `has_function_privilege` falso para `anon` e `public`, verdadeiro só para `authenticated`.
10. Migração reaplicada sem erro; rollback remove só o novo.

**Estados.** Sem tela. A RPC devolve `totals_series` com zeros ou vazio para vinculado sem aporte pago; erro por código nos demais casos.
**Limites de desempenho** (hipóteses, medir). p95 `[preencher]` (hipótese 500 ms) com 12 pontos na escala atual (11 séries, 118 aportes) e `[preencher]` (hipótese 2 s) com 24 pontos, 50 séries e 500 aportes do investidor. Registrar o custo por ponto e por aporte. Plano de execução sem varredura de tabelas de outros investidores. Se não atingir: opção (a) reduzir períodos, (b) otimizar `_lot_pu_of` set-based em Partners (reverifica Painel e Partners, regra 14), (c) tabela de snapshots (decisão do Yuri/Arquiteto, P3-08).

---

## 3.2 Fluxos do período na RPC

**Problema.** Um gráfico de valor sem o que entrou e saiu leva à leitura errada (a queda do valor depois de pagamento de juros ou de resgate parece perda).

**Jornada.** O investidor vê, por mês, quanto aportou e quanto recebeu em resgates e juros, e entende por que a linha desceu.

**Entrada.** Mesma chamada da 3.1. **Saída.** Campo `flows` por fundo: lista por mês com `month` (primeiro dia), `contributions`, `redemptions_net`, `interest_net` e contagens.

**Regras de negócio**
- RN3.2.1. Mês é o mês-calendário da `pay_date` (fuso de São Paulo). O mês corrente conta até `as_of`.
- RN3.2.2. Aportes: `debenture_subscriptions.status='paid'`, soma de `amount` por `pay_date`. Aporte `paid` sem `pay_date` fica fora do mês e conta em `undated_paid` (lacuna L3-2) até o Arquiteto resolver.
- RN3.2.3. Resgates: `kind='resgate'`, `status='paid'`, soma de `net` (valor recebido) por `pay_date`. Juros: `kind='juros'`, `status='paid'`, soma de `net`. Bruto, IR e IOF não aparecem aqui (são do extrato, Parte 4). Líquido versus bruto: `[preencher]` (P3-06).
- RN3.2.4. `pending` e `cancelled` nunca entram. Não aparece "a receber" nem previsão (o que há de pendente continua no Painel, seção 2.6).
- RN3.2.5. O servidor entrega os números por mês; o front não soma nem cruza meses. A soma de `flows` do período é entregue também (`period_totals`), para a tabela e o resumo.
- RN3.2.6. Escopo, filtros e guardas iguais à 3.1. Dado de outro investidor nunca entra.

**Critérios de aceite**
1. Fixture com 2 aportes pagos, 1 pendente, 1 resgate pago, 1 pendente, 1 cancelado, 1 juros pago: só os pagos aparecem, no mês da `pay_date`.
2. A soma dos meses é igual a `period_totals` (ao centavo).
3. Resgate e juros do investidor B não aparecem para A.
4. Mês sem movimento: zeros explícitos (não ausência), para a tabela não ter buraco.
5. Para cada mês, `invested(mês)` menos `invested(mês anterior)` é igual a aportes menos custo dos resgates do mês (conferência de consistência entre 3.1 e 3.2; juros não altera).
6. Aporte `paid` sem `pay_date` é contado em `undated_paid` e não some em silêncio.

**Estados.** Sem tela. Vazio: `flows` com zeros.
**Limites de desempenho.** Mesma RPC; custo marginal esperado pequeno (agregações por investidor), medir à parte. Índices candidatos: `debenture_subscriptions(investor_id, series_id)` e o `debenture_redemptions(series_id, investor_id)` já existente; a migração da Parte 2 já criou índices só para pendentes (conferir se servem a `paid`).

---

## 3.3 Série por série

**Problema.** O investidor tem várias séries e quer ver o valor de cada uma, inclusive as já encerradas.

**Jornada.** Escolhe "Todas as séries" (padrão) ou uma série, e o gráfico e a tabela mostram só ela.

**Entrada.** `p_series` opcional. **Saída.** `series_series` (lista de séries do escopo para o seletor: `series_id`, `series`, `status_hoje`: `aberta` ou `encerrada`) e, quando `p_series` vier, `points[]` com `date`, `value`, `quantity`, `invested` daquela série e os fluxos dela.

**Regras de negócio**
- RN3.3.1. Sem `p_series`, a RPC devolve só totais por fundo (3.1) e a lista de séries para o seletor, sem os pontos de cada série (limita tamanho e custo). Com `p_series`, devolve os pontos daquela série (uma série por chamada, validada contra o escopo do usuário; fora do escopo: `forbidden`).
- RN3.3.2. A lista inclui séries hoje encerradas (quantidade zero) que tiveram aporte pago. Marca "Encerrada" (texto neutro, sem juízo; texto final `[preencher]`). Regra de "encerrada": quantidade zero hoje e sem resgate pendente (P2-04, recomendação).
- RN3.3.3. O nome da série é `emissão · série` (igual ao Painel), com escape no front.
- RN3.3.4. Ordem do seletor: fundo, depois valor atual decrescente, desempate pelo nome (P2-07). Séries encerradas por último.
- RN3.3.5. `quantity` com até [preencher] casas (P2: quantidade fracionária?).
- RN3.3.6. Trocar de série não repete a chamada de totais desnecessariamente: o front reutiliza a lista recebida; só `p_series` refaz a leitura.
- RN3.3.7. P.U. por data não é devolvido na v1 (P3-07).

**Critérios de aceite**
1. A soma dos `value` das séries, em cada data, é igual ao `value` do total do fundo (fixture de 3 séries).
2. Série hoje encerrada aparece no seletor como encerrada e tem pontos históricos até o mês do resgate total.
3. `p_series` de outro investidor ou inexistente: `forbidden`.
4. Série `fidc_quota` não aparece (ou aparece conforme P2-02).
5. Cada série tem `quantity` coerente com `_position_qty(..., d)`.
6. Ordenação do seletor provada em teste.

**Estados.** Sem tela na RPC. Vazio: lista vazia quando não há aporte pago.
**Limites de desempenho.** Uma série por chamada reduz custo; medir p95 com `p_series` (hipótese 300 ms, `[preencher]`).

---

## 3.4 Rota `#/evolucao`, seletores e navegação

**Problema.** A Evolução precisa de lugar na casca, com escolhas simples e sem becos sem saída.

**Jornada.** Pela sidenav ("Evolução"), o investidor chega a `#/evolucao`, vê o fundo e o período padrão, troca o que quiser, volta ao Painel ou vai à Conta.

**Entrada.** Rota privada na casca da 2.3; resposta da 3.1 a 3.3. **Saída.** Tela com seletores, resumo de dados, gráfico (3.5) e tabela (3.6).

**Regras de negócio**
- RN3.4.1. Item "Evolução" entra na sidenav da casca só quando a rota existir (regra RN2.3.2). Texto do rótulo: `[preencher]` (hipótese "Evolução"; P2-13).
- RN3.4.2. Guardas da rota idênticas às de `#/painel`: sem sessão para `#/entrar` (volta depois); sem vínculo para `#/sem-acesso`; termos pendentes para `#/termos`; aal1 com fator para o código; 401 para `#/entrar`.
- RN3.4.3. Seletores: Fundo (só se houver mais de um; padrão "Todos os fundos", mostrando um bloco por fundo, sem somar fundos, igual ao Painel), Período (6 meses, 12 meses, 24 meses, Desde o primeiro aporte; padrão 12 meses, `[preencher]`) e Série (padrão "Todas"). Rótulos visíveis, ordem de foco lógica.
- RN3.4.4. A escolha de fundo é compartilhada com o Painel (mesmo estado), para a navegação não parecer incoerente. Período e série não persistem entre sessões e ficam só em memória da aba (RN2.I: nada em armazenamento além da sessão; limpa ao sair).
- RN3.4.5. Troca rápida de seletor: resposta antiga nunca sobrepõe a nova (guarda por contador de requisição); nenhum valor do fundo anterior aparece durante o carregamento.
- RN3.4.6. Todo texto do banco (nome de fundo e de série) entra por texto seguro (sem `innerHTML`).
- RN3.4.7. O Painel pode ganhar um link "Ver evolução" apenas depois de a rota existir; essa mudança dispara a reverificação do Painel e do Mapa (regra 14).
- RN3.4.8. Um `h1` por tela, com foco ao navegar; sem `aria-live` no app; carregamento com o mesmo indicador `role=status` da casca; sem toasts; sem script ou estilo inline; CSP preservada; `?v=` nos imports; alvos de 44 px; contraste AA nos temas claro e escuro.
- RN3.4.9. Sem botão de aplicar, resgatar ou "tenho interesse" (RN2.H).

**Critérios de aceite**
1. Em 320, 768 e 1280 px (e 160 e 2560 na medição de corte), sem rolagem horizontal da página, sem texto cortado.
2. Links percorridos: sidenav (Painel, Evolução, Conta), avatar, Sair, rodapé Termos e Privacidade; todos chegam a rota conhecida; Voltar depois de sair não reabre área privada.
3. URL direta `#/evolucao` com termos pendentes leva a `#/termos` sem dado; sem sessão, a `#/entrar` e volta; aal1 com fator, ao código.
4. Conta com dois fundos vê o seletor de fundo; com um, não.
5. Troca rápida de período, fundo e série: só a última resposta aparece (teste com respostas fora de ordem).
6. Teclado: percurso completo sem armadilha, foco no `h1` ao entrar, controles com rótulo.
7. `[aria-live]` igual a zero; `[preencher]` visível igual a zero.
8. Regressão das suítes da Parte 1 e da Parte 2 (painel) verdes.

**Estados.** Carregando: esqueleto dos seletores e do gráfico, sem valor antigo. Vazio (sem aporte pago no fundo): "Ainda não há movimentação para mostrar." (final `[preencher]`), sem oferta e sem zero enganoso. Erro: mensagem por código e "Tentar de novo"; se já havia dado, não limpa o que estava na tela. Sem permissão: rotas da casca. Sucesso: tela com dados. Parcial: períodos truncados avisam ("Mostrando os últimos N meses", `[preencher]`).
**Limites de desempenho.** Orçamento de JS da Parte 1 (200 KB gzip; hoje 98,5 KB): acréscimo da Parte `[preencher]` (hipótese até 15 KB, sem biblioteca de gráfico). Primeira visualização do gráfico em até `[preencher]` (hipótese 2,5 s em 4G com CPU 4x). Sem salto de layout (CLS 0 medido).

---

## 3.5 Gráfico acessível em SVG, sem biblioteca

**Problema.** O investidor precisa ver a evolução num gráfico simples, legível e compatível com a CSP (`script-src 'self'; style-src 'self'; img-src 'self' data:`).

**Jornada.** Vê duas linhas (valor e aplicado) por mês e, abaixo, as colunas de entradas e saídas do período. Toca ou passa o mouse num ponto e lê data e valores.

**Entrada.** Dados da 3.1 a 3.3 já formatáveis. **Saída.** Componente de gráfico reutilizável pelas Partes 4 e 5, se precisarem.

**Regras de negócio**
- RN3.5.1. SVG criado por DOM (`createElementNS`) em módulo próprio; sem biblioteca externa, sem `canvas`, sem imagem remota, sem fonte externa. Cor, espessura e fonte vêm de classes CSS e tokens da casca (arquivo de estilo próprio), nunca de atributo `style` inline. Atributos de geometria (`d`, `x`, `y`, `viewBox`) ficam no SVG, o que a CSP permite. Teste de CSP sem violação no console.
- RN3.5.2. Escalas, ticks e posições são calculados pelo componente a partir dos números do servidor (isto é desenho, não cálculo financeiro; o componente não soma, não interpola, não suaviza). Linha reta entre pontos, sem curva suavizada e sem extrapolação depois do último ponto.
- RN3.5.3. Eixo Y começa em zero (hipótese P3-04). Eixo X em meses (`mmm/aa`), com o último ponto rotulado como data (`dd/mm/aaaa`, `as_of`). Rótulos de eixo sem cortar, com rarefação por largura.
- RN3.5.4. Duas séries distintas por traço e marcador, não só por cor: valor (linha contínua) e aplicado (tracejada), com rótulo direto no fim de cada linha e legenda em texto. Sem verde/vermelho, sem sombreamento entre as linhas que insinue ganho ou perda.
- RN3.5.5. Fluxos do período em colunas por mês, em área separada do gráfico das linhas, com rótulos "Aportes", "Resgates", "Juros pagos" e padrão distinto por tipo (não só cor). Sem cálculo de saldo líquido na tela.
- RN3.5.6. Contraste de elementos gráficos de pelo menos 3:1 sobre o fundo, nos temas claro e escuro; foco visível; alvos de toque de 44 px para cada ponto interativo.
- RN3.5.7. Acessibilidade: `figure` com `figcaption`; o SVG tem `role="img"` com título e descrição curta que cita só fatos (período, quantidade de pontos, primeira e última data e valor) sem adjetivo nem tendência; o detalhe está na tabela (3.6). Os pontos do SVG não são paradas de Tab (evita dezenas de paradas): o acesso por teclado e leitor é a tabela; o gráfico acompanha o ponteiro/toque.
- RN3.5.8. Leitura do ponto por ponteiro ou toque: um quadro de texto (não `title` nativo) mostra data, valor e aplicado; some ao tirar o ponteiro ou fechar com Esc; em toque, fica até outro toque. Em telas estreitas, o quadro é uma linha fixa abaixo do gráfico, para não cortar.
- RN3.5.9. Responsivo: o SVG usa `viewBox` e ocupa a largura do contêiner; em 160 a 320 px o gráfico fica legível (menos rótulos) e a tabela continua disponível. Sem rolagem horizontal da página.
- RN3.5.10. Ponto único (um mês com posição): vira marcador com rótulo, sem linha. Muitos pontos (61): rótulos rarefeitos, sem sobreposição.
- RN3.5.11. Redesenho ao trocar o filtro sem animação obrigatória (e nenhuma animação se `prefers-reduced-motion`).
- RN3.5.12. Texto vindo do banco (nome do fundo e da série) entra por `textContent`/`createTextNode`.

**Critérios de aceite**
1. CSP: carregar a rota e desenhar o gráfico sem violação de CSP no console, sem atributo `style` (varredura do DOM).
2. O gráfico desenha exatamente os pontos recebidos (teste: posições calculadas a partir de uma fixture, número de marcadores = número de pontos).
3. Largura 160, 320, 768, 1280 e 2560 px: sem corte nem rolagem horizontal de página; rótulos sem sobreposição (medição por caixa de contorno).
4. Medição de contraste das duas linhas e das colunas, tema claro e escuro, mínimo 3:1; nenhuma informação só por cor (teste em escala de cinza).
5. Teclado: nenhuma armadilha; o gráfico não cria paradas de Tab inúteis; a tabela é alcançável.
6. Ponteiro e toque mostram o quadro com os valores corretos do ponto; Esc fecha.
7. Fixture com 1 ponto, 2 pontos e 61 pontos: sem erro, sem sobreposição.
8. Fixture com valor extremo (R$ 999.999.999,99) e com zero: eixos e rótulos não cortam.
9. `prefers-reduced-motion` respeitado.
10. Descrição acessível do SVG só contém fatos (varredura de palavras da 3.7).
11. Orçamento: o módulo do gráfico fica dentro do acréscimo da 3.4 (medido).

**Estados.** Carregando: esqueleto com o mesmo tamanho (sem salto). Vazio: sem gráfico, texto do estado vazio da 3.4. Erro: texto com "Tentar de novo". Sem permissão: rotas da casca. Sucesso: gráfico com legenda.
**Limites de desempenho.** Renderizar 61 pontos e 3 séries em até `[preencher]` (hipótese 50 ms) e sem tarefa longa acima de 100 ms (como medido no Painel); sem recarregar a RPC ao mover o ponteiro.

---

## 3.6 Tabela equivalente (leitor de tela e teclado)

**Problema.** Gráfico sozinho exclui quem não vê e quem usa leitor de tela; também dificulta conferir números.

**Jornada.** Abaixo do gráfico, a tabela traz os mesmos números, mês a mês, para ler, copiar e conferir.

**Entrada.** Mesmos dados do gráfico. **Saída.** Tabela com cabeçalhos associados.

**Regras de negócio**
- RN3.6.1. A tabela está sempre no DOM e visível por padrão (não escondida em aba nem em "ver como tabela"), com `caption` descritiva (fundo, série e período; texto sem adjetivo).
- RN3.6.2. Colunas: Mês (ou data), Valor da posição, Aplicado, Aportes, Resgates, Juros pagos. Com uma série escolhida, entra a coluna Quantidade. Cabeçalhos com `th scope`.
- RN3.6.3. Ordem do tempo: do mais recente ao mais antigo (padrão, [preencher] P3-04) com o último ponto identificado como "Posição em dd/mm/aaaa". Nenhuma coluna de variação, diferença ou percentual.
- RN3.6.4. Valores no formato `R$ 0,00` pt-BR; sinal e valor juntos; célula sem dado mostra "—" com texto acessível "sem posição", não vazio.
- RN3.6.5. Mês sem movimento mostra `R$ 0,00` nas colunas de fluxo, igual aos zeros da 3.2.
- RN3.6.6. Em telas estreitas a tabela vira lista de cartões (como as Posições) ou rola dentro do próprio contêiner com `role="region"`, `aria-label`, `tabindex=0` e sinal visual (lição R-02/R-03 e V2-07). Decisão do Designer; sem rolagem horizontal do corpo da página.
- RN3.6.7. Mais de [preencher] linhas (hipótese 36): mostra os mais recentes e "Ver mais" local (sem nova chamada), sem cortar.
- RN3.6.8. Última linha de totais do período (`period_totals`), só dos fluxos (aportes, resgates, juros). Sem total de "rendimento".

**Critérios de aceite**
1. Cada ponto do gráfico tem uma linha da tabela com o mesmo valor (teste automático de igualdade).
2. Leitura estrutural: `caption`, `th scope`, ordem de leitura coerente (verificação do DOM; leitor real não testado, como na Parte 1).
3. Em 320 px, sem corte; em 1280 px, tabela com cabeçalhos; rolagem interna só onde preciso, com `tabindex=0`.
4. Fixture com mês sem movimento mostra zeros nos fluxos e "—" onde não há posição.
5. Nenhuma coluna ou célula com percentual, diferença ou sinal de ganho.
6. `[aria-live]` igual a zero.
7. Valor extremo em 160 a 2560 px sem corte.

**Estados.** Carregando: esqueleto da tabela. Vazio: mesmo texto da 3.4, sem tabela. Erro: "Tentar de novo". Sem permissão: rotas da casca. Sucesso: tabela. Parcial: aviso de truncamento da 3.1 antes da tabela.
**Limites de desempenho.** 61 linhas renderizadas sem tarefa longa acima de 100 ms (hipótese; medir); sem recarregar a RPC ao ordenar ou "Ver mais".

---

## 3.7 Textos, limites de linguagem e conferência cruzada

**Problema.** Um gráfico de valor ao longo do tempo pode ser lido como promessa de rentabilidade ou indicação de aplicar mais. E o número da Evolução precisa bater com o do Painel.

**Jornada.** O investidor lê uma nota informativa curta e vê números coerentes entre telas.

**Entrada.** Textos aprovados por Yuri/jurídico. **Saída.** Nota, rótulos e varredura automática de palavras.

**Regras de negócio**
- RN3.7.1. Toda a tela usa só texto aprovado. Texto não aprovado fica `null` e fora da tela, vira pendência (RN2.E; `[preencher]` nunca aparece). Lista de textos a obter: nota informativa ("valores informativos, atualizados pelo fundo"), explicação da queda do valor depois de juros ou resgate, aviso de truncamento, rótulo "Encerrada", rótulos "Aplicado" e "Valor da posição", estado vazio, estado de erro.
- RN3.7.2. Lista de palavras e expressões proibidas na tela, na descrição do SVG e na tabela (lista final combinada com o jurídico `[preencher]`; ponto de partida, hipótese): rentabilidade, retorno, rendimento (enquanto P2-03 aberto), ganho, lucro, perda, valorização, desempenho, projeção, previsão, tendência, meta, melhor, pior, recomendamos, aproveite, invista, aplique, oferta, `%`.
- RN3.7.3. Nota com a data de referência e a origem ("posição informada pelo fundo"), sem adjetivo; em lugar fixo, acima do gráfico. Dizer que resultados passados não garantem futuros é decisão do jurídico (`[preencher]`), não texto inventado aqui.
- RN3.7.4. Nenhuma tela da Parte oferece aplicar, resgatar ou manifestar interesse.
- RN3.7.5. Conferência cruzada obrigatória: o último ponto da Evolução bate com o total do Painel (3.1 critério 6) e a soma por série bate com o total do fundo (3.3). Um teste de ponta a ponta com o mesmo fixture nos dois contratos fecha isso.
- RN3.7.6. Regra 14: mudança em `_position_value`, `_lot_pu_of`, `_series_pu` ou em Partners (resgate, juros, P.U.) dispara reverificação do Painel e da Evolução.
- RN3.7.7. Histórico retroativo: se o fundo corrigir P.U. ou lançamentos passados, os pontos antigos mudam. A nota deve dizer que "valores podem ser ajustados pelo fundo" (`[preencher]`, P3-08).

**Critérios de aceite**
1. Varredura automática de todas as telas da Parte (DOM, `title`, `aria-label`, descrição do SVG) sem nenhuma palavra da lista (fixtures com todas as combinações de estado).
2. Nenhum `[preencher]` visível em 5 estados e todas as larguras medidas.
3. Teste cruzado Painel x Evolução verde nos dois casos (sem e com resgate pendente).
4. Verificação visual: nenhuma cor de ganho/perda, nenhuma área entre linhas, eixo em zero.
5. Regressão das Partes 1 e 2 verde.

**Estados.** Aplicável a cada tela da Parte: os cinco estados já definidos nas seções 3.4 a 3.6.
**Limites de desempenho.** Sem custo adicional além do da 3.1.

---

## Regras de negócio da Parte (valem para todas as seções)
RN3.A. Evolução é rota privada na casca (`#/evolucao`). RN3.B. Nenhuma tela, resposta, URL, log ou armazenamento local contém senha, token, CPF/CNPJ ou dado de outro investidor. RN3.C. O front não recalcula valor, aplicado, IR, IOF, P.U. nem soma de períodos; só formata e desenha. RN3.D. Dado de pessoa vem de `invest_me`; a Parte não cria `profiles`. RN3.E. Texto financeiro e jurídico é `[preencher]` até aprovação e não aparece. RN3.F. Cada seção define carregando, vazio, erro, sem permissão e sucesso. RN3.G. Erros do servidor são traduzidos por código (nunca texto cru), centralizados. RN3.H. v1 só consulta. RN3.I. O cache do navegador não guarda a resposta além da sessão da aba; ao sair, tudo é limpo. RN3.J. Datas em São Paulo, `dd/mm/aaaa`; valores `R$ 0,00` pt-BR.

## Entidades e campos
| Entidade | Fonte única | Campos novos |
| --- | --- | --- |
| Login, sessão, termos | Supabase Auth, `invest_*` da Parte 1 | Nenhum |
| Fundo, vínculo | `funders`, `invest_accounts`, `funder_parties` | Nenhum |
| Série, aporte, resgate, juros, P.U. | `debenture_*` | Nenhum |
| Valor e quantidade por data | `_position_value`, `_position_qty` (derivadas) | Nenhum |
| Evolução | RPC nova `invest_evolucao` | RPC nova, sem tabela (snapshot só se medição exigir, P3-08) |

## Vínculos
Parte 1: guardas, `#/entrar`, `#/termos`, `#/sem-acesso`, Conta e Sair · Parte 2: casca, sidenav (item "Evolução" entra), seletor de fundo compartilhado, número do Painel que a 3.7 confere; mudanças no Painel reverificam · Parte 4 (Extrato): destino futuro de "Ver todos" e do detalhe de movimentos; esta Parte não cria rota para ela · Parte 5 (Informe): consome fluxos, e a definição de IR/IOF é dela · Partners: dono do cadastro de série, aporte, resgate, juros e P.U.; qualquer mudança neles reverifica Painel e Evolução (regra 14) · Admin: não usa o Invest · Wealth: não compartilha a carteira (`w_*`; P2-08) · Sign: não participa.

## Estados e casos de borda
Em toda seção: carregando, vazio, erro de rede, sem permissão, sucesso. Casos: vinculado sem aporte pago · só aporte pendente · série zerada por resgate total · série com pagamento de juros (queda do valor na data) · série vencida · mês sem movimento · primeiro mês parcial · mês corrente (ponto em `as_of`) · aporte `paid` sem `pay_date` · resgate pendente (diferença com o Painel) · série com lacuna de P.U. (6ª Série) · série com `pu_updates=false` · período maior que a história · dois fundos · fundo desativado depois do vínculo (`forbidden`) · cotas FIDC · troca rápida de filtros · F5 em `#/evolucao` · aba duplicada e logout em outra aba · virada de mês e de ano em São Paulo · 160 a 2560 px · valores muito grandes e muito pequenos · correção retroativa de P.U. pelo fundo · armazenamento bloqueado · sessão expirada ou `mfa_required` no meio da leitura.

## Integrações e dependências
Migração nova (3.1 a 3.3), não aplicada, com OK do Yuri para produção · casca da Parte 2 · textos de termos publicados (`terms_unavailable` sem eles) · corpos reais de `_lot_pu` e `_series_factor` (L1/I-012, para medir custo real) · `test.today` nos stubs para fixar a data nos testes · OK do Yuri e do jurídico para o que se mostra (P3-01, P3-04, P3-07, P3-11) · domínio e Redirect URLs (I-019, I-010).

## Critérios de aceite da parte
1. `invest_evolucao` com as duas guardas e todos os testes da 3.1 a 3.3 verdes em banco local, com reaplicação e rollback.
2. Nenhum dado com aal1 de quem tem fator, nem com termos pendentes, nem sem vínculo (RPC e URL direta).
3. Dois investidores não leem dados um do outro, nem datas, nem valores (fixtures distintos).
4. Os números da tela batem com as chamadas diretas às helpers e, no último ponto, com o Painel (sem e com resgate pendente).
5. Todas as seções com os cinco estados; Mapa de Vínculos da Parte 3 percorrido.
6. Gráfico em SVG sem biblioteca, sem violação de CSP, com tabela equivalente e sem informação só por cor.
7. Nenhuma palavra proibida, nenhum percentual, projeção ou comparação em tela, SVG ou tabela (varredura); nenhum `[preencher]` visível.
8. Qualquer largura de 160 a 2560 px sem corte; 320, 768 e 1280 px com capturas.
9. Desempenho medido (não estimado): p95 da RPC com 12 e 24 pontos, orçamento de JS, primeira visualização em 4G com CPU 4x.
10. Regressão das Partes 1 e 2 verde; `node scripts/check.mjs` sem erro.

## Fora do escopo
Série diária · P.U. por data · rentabilidade percentual, projeção, comparação com índice, recomendação · extrato, CSV e impressão (Parte 4) · informe (Parte 5) · aplicar, resgatar e ofertas (v2) · comunicados do fundo · carteira do Wealth · cotas FIDC (até P2-02) · exportação do gráfico em imagem · tabela de snapshots (só se a medição exigir) · notificações.

## Decisões em aberto
| ID | Decisão | Quem | Recomendação |
| --- | --- | --- | --- |
| P3-01 | Mostrar "Aplicado" ao lado de "Valor da posição" (as linhas lado a lado deixam inferir ganho); definição de "Aplicado" (aportes menos custo dos resgates); rótulo | Yuri / jurídico / contador (liga a P2-03) | Mostrar as duas linhas, sem diferença nem percentual, até validar; se o jurídico recusar, só valor e fluxos |
| P3-02 | Granularidade | Maestro / Arquiteto | Mensal na v1; diário só depois de medir e otimizar |
| P3-03 | Períodos oferecidos e padrão | Yuri | 6, 12, 24 meses e desde o primeiro aporte; padrão 12 meses |
| P3-04 | Eixo em zero; ordem da tabela (recente primeiro) | Designer / Yuri | Eixo em zero; mais recente primeiro |
| P3-05 | Último ponto: convenção fechada (só resgate pago) ou igual ao Painel (desconta resgate pendente) | Arquiteto / Yuri | Fechada em todos os pontos, com `pending_redemptions` explicando a diferença; texto da explicação `[preencher]` |
| P3-06 | Fluxos em valor líquido ou bruto; nome do tipo "juros" | Yuri / contador | Líquido recebido; detalhe (bruto, IR, IOF) no extrato |
| P3-07 | P.U. por data na tela | Yuri / jurídico | Não na v1 (P2-05 segue sem liberação) |
| P3-08 | Histórico retroativo: aceitar que correções do fundo mudam os pontos antigos ou congelar em snapshot (tabela nova) | Yuri / Arquiteto | Calcular sob demanda e avisar na nota; snapshot só se o custo exigir |
| P3-09 | Cotas FIDC na Evolução | Yuri | Segue P2-02: fora até haver decisão |
| P3-10 | Total consolidado entre fundos | Yuri | Não; um bloco por fundo (igual ao Painel) |
| P3-11 | Texto da nota informativa, aviso de ajuste, explicação da queda após juros, lista de palavras proibidas | Yuri / jurídico | Sem texto aprovado, fora da tela |
| P3-12 | Rótulo "Encerrada" e regra de "encerrada" (quantidade zero e sem resgate pendente) | Yuri | Como P2-04 |
| P3-13 | Limites: pontos, séries por chamada, custo máximo | Arquiteto | Hipóteses acima; medir |
| P3-14 | Link "Ver evolução" no Painel | Designer / Yuri | Sim, depois da rota existir, com reverificação do Painel |
| P3-15 | Definição de "Rendimento" (P2-03) segue em aberto e não aparece em lugar nenhum desta Parte | Yuri / contador / jurídico | Não mostrar |

Pendências já abertas que esta Parte consome: P2-02, P2-03, P2-05, P2-13/I-047, I-006 (lacunas de P.U., fechada pela migração de 09/12, a conferir nos testes), I-012, I-039/V-05 (foco), I-042, I-044, I-041 (p95 da RPC do Painel), I-019, I-010, I-003/I-004.

## Lacunas para o Arquiteto
L3-1 Medir custo real com os corpos de produção de `_lot_pu` e `_series_factor` (o stub os simplifica; a medição de 1,9 ms por aporte é do stub). L3-2 Aporte `paid` com `pay_date` nulo: `_position_value`/`_position_qty` o excluem quando há `p_asof` e o incluem quando `p_asof` é nulo; confirmar em produção se existe e como a RPC o trata (`undated_paid`). L3-3 Idem para resgate `paid` sem `pay_date`. L3-4 Comportamento de `_series_pu` antes da primeira linha de `debenture_valuations` e para séries com `pu_updates=false` ou indexador `manual`/`period`. L3-5 Alternativa set-based ou uma passagem por aporte para evitar pontos x aportes chamadas; custo de otimizar `_lot_pu_of` em Partners (regra 14). L3-6 Geração do eixo de datas (último dia do mês no fuso de São Paulo, `generate_series`, ponto final em `_today_br()`), e o valor do mês parcial. L3-7 Definição por data de "aplicado" com `cost` dos resgates (incluindo cancelados e o caso de resgate pago com data posterior); confirmar que `cost` do resgate é o principal baixado. L3-8 Índices para filtros por `investor_id` e status `paid` em aportes e resgates; plano de execução. L3-9 Limitar o escopo a um fundo por chamada (`p_funder`) e uma série por chamada (`p_series`) para controlar custo; formato final de `truncated` e `limits`. L3-10 `STABLE` com `_series_pu` (mesma lacuna L7 da Parte 2). L3-11 Fixar `test.today` e usar datas de fixture longe de hoje (lição do V2-01). L3-12 Stub local e I-012 (`scripts/test-db.sh`) para testar `invest_evolucao`. L3-13 Séries de fundos inativos e de investidores desativados: sem dado (`forbidden`). L3-14 Alinhar `pending_redemptions` com a regra de resgate pendente de `_position_qty`. L3-15 Confirmar que SVG por `createElementNS` com atributos de geometria não viola a CSP (`style-src 'self'`) e que nenhum atributo `style` é necessário (teste no front).

## Não verificado
Nada foi executado. Os fatos vêm da leitura de arquivos do repositório (migrações, stub de teste, documentos de controle, CSP em `_headers`). Não li o banco de produção. Não vi os corpos reais de `_lot_pu`, `_series_factor`, `_series_fill` nem de `_series_autovalue_all`. Não sei se há aportes ou resgates `paid` sem `pay_date` em produção. Os limites de desempenho (pontos, linhas, ms, KB) são hipóteses a medir; o custo de 1,9 ms por aporte é do stub local. Não testei SVG sob a CSP, contraste, leitor de tela real, Firefox, Safari ou aparelho real. O que é permitido mostrar e a lista de palavras proibidas são hipóteses do Idealizador, sem revisão do jurídico (CVM).
---
## Anexo do Maestro (13/12/2026): fatos lidos em produção (só leitura) e decisões de trabalho
- L3-2/L3-3 resolvidas: 0 aportes `paid` sem `pay_date` e 0 resgates `paid` sem `pay_date` (manter `undated_paid` como defesa). L3-4: 0 séries com `pu_updates` falso; indexadores existentes: `cdi_plus, ipca_plus, manual, period, pre`; primeiro aporte pago em 25/03/2025.
- Corpos reais (produção): `_lot_pu_of(sub, asof)` = `_lot_pu(series, coalesce(data do último juros pago <= asof, pay_date do aporte), coalesce(base_unit_after do lote do juros, unit_price do aporte), asof)`, lendo `debenture_redemption_lots` + `debenture_redemptions` (kind='juros', status='paid', pay_date <= asof). `_lot_pu(series, lot_date, lot_unit, asof)`: indexador `period` => `lot_unit*(1+rate/100)`; `individual_accrual` => `lot_unit * _series_pu(asof)/_series_pu(lot_date)`; senão `_series_pu(asof)`. `_series_factor` usa `market_indexes` (CDI/IPCA) e dias úteis por `generate_series` (custo cresce com o intervalo). Custo real por ponto pode diferir muito do stub: medir em branch/produção (leitura) antes de aplicar.
- Decisões de trabalho do Maestro (reversíveis): P3-02 mensal; P3-03 6/12/24 meses e desde o primeiro aporte, padrão 12; P3-04 eixo em zero e tabela do mais recente ao mais antigo; P3-05 convenção fechada com `pending_redemptions`; P3-06 fluxos líquidos; P3-07 sem P.U. por data; P3-08 calcular sob demanda; P3-09 sem cotas; P3-10 um bloco por fundo; P3-14 link "Ver evolução" no Painel depois da rota. Dependem do Yuri/jurídico (sem texto, nada aparece): P3-01 (mostrar "Aplicado" ao lado do valor e definição), P3-11 (nota, palavras proibidas, explicação da queda após juros), P3-12 rótulo "Encerrada", P3-15.

---
## Contrato real implementado em 3.1 a 3.3 (Arquiteto, ciclo 2, 23/12/2026; a ficha acima não foi reescrita)
Onde a ficha diz `series_series` leia `series_list`; `status_hoje` `aberta|encerrada` é `status` `open|closed`. Com `p_series`, `totals_series` vem `[]` e a série vem em `series_data`. Chaves novas: `first_date`, `selected_series`; `undated_paid` é objeto `{contributions, redemptions}`. Limite de custo (pontos x aportes) = 3000 (ficha: 2000). Sem aporte pago datado: `period.points = 0`, `period.from = null`. Erro novo `busy` (trava por usuário). Mais de um cadastro do mesmo usuário no fundo: valores somados, série uma vez. Detalhes: `arquitetura-parte-3.md`.
