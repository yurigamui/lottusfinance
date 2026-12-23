# Arquitetura: Lottus Invest · Parte 3 (Evolução), seções 3.1 a 3.3
13/12/2026 · Arquiteto · nota de construção. NÃO verificado (quem constrói não aprova). Nada foi aplicado em produção; nenhuma migração já aplicada foi alterada; o banco de produção não foi lido por esta sessão (os fatos de produção vêm do Anexo do Maestro).

## Entregue
- `supabase/migrations/20261213110000_invest_evolucao.sql` (NÃO APLICADA): `invest_evolucao(p_funder uuid default null, p_period text default '12m', p_series uuid default null)`. **O índice foi removido no ciclo 2** (ver Correções do ciclo 2).
- `supabase/rollback/20261213_invest_evolucao_reverter.sql` (remove só a função; vem ANTES do rollback do gate e do da migração 2).
- `supabase/tests/invest_evolucao.sql` (92 verificações no ciclo 2; eram 67), `supabase/tests/_stub_invest_painel.sql` (corpos reais de `_lot_pu` e de `_lot_pu_of` do Anexo, `_series_factor` com `market_indexes` simplificados), ajustes em `scripts/test-db.sh` (o stub também carrega quando a seleção inclui `invest_evolucao`), `invest_aal2_termos.sql` (aplica o rollback novo antes do rollback do gate: a trava da migração 2 aborta enquanto uma RPC de dado chamar os helpers) e `invest_painel.sql` (F9 passou a aceitar `invest_evolucao`, que tem `p_funder`; sem isso o teste do Painel quebra com a função nova no banco). `supabase/migrations/README.md` ganhou a entrada da nova migração.
- Execução local (Postgres 16, `PG_ONLY='invest' bash scripts/test-db.sh`): 36/36 (aal2), 54/54 (acesso), 67/67 (evolução), 50/50 (painel); `node scripts/check.mjs` 0 erro. O run completo (sem `PG_ONLY`) continua parando em I-012 (`wealth_v2`), como antes.
- Duas mutações pedidas e mais quatro, todas derrubam testes: M1 sem `_invest_require_terms` (6 falhas: A6, A7, A8, A11, A12, K5); M2 `p_series` fora do escopo deixa de dar `forbidden` (B2, B5, G1, G4); M3 valor com a convenção do Painel (`p_asof` nulo; 12 falhas); M4 fluxo conta aporte pendente (C9, C10, C11, F6; só caiu depois de eu dar `pay_date` ao pendente e ao cancelado na fixture, porque sem data o filtro de status não era exercitado); M5 aplicado sem subtrair o custo (C2, C4, C11, F3, F4); M6 resgate cancelado entra no fluxo (C9, C10). Os testes enxergam o defeito.

## Contrato (o que a RPC devolve)
`{as_of, selected, selected_series, period{key,from,to,step,points}, funds[{id,name}], totals_series[], series_list[], series_data, truncated{points,series}, limits{points,series,cost}}`.
- `totals_series[]` (sem `p_series`): um bloco por fundo ativo do filtro, mesmo sem aporte pago (pontos vazios, zeros): `fund_id, fund, first_date, pending_redemptions, points[{date,value,invested}], flows[{month,contributions,contributions_count,redemptions_net,redemptions_count,interest_net,interest_count}], period_totals{...}, undated_paid{contributions,redemptions}`.
- `series_data` (com `p_series`; `totals_series` vem `[]`): mesmo bloco da série, mais `series_id, series, status`, e pontos `{date,value,quantity,invested}` com `null` antes do primeiro aporte da série e `0` real depois do resgate total.
- `series_list[]`: `series_id, fund_id, fund, series, status ('open'|'closed'), value` (valor em `as_of`), ordenada por fundo, abertas antes das encerradas, valor decrescente, nome. Máximo 50 (`truncated.series`), totais somam todas.
- Eixo: último dia de cada mês, último ponto = `_today_br()`. Aritmética de data pura (sem `date_trunc` com fuso). O ponto do fundo só existe do primeiro mês-fim com aporte pago em diante; `period.from/points` descrevem a janela pedida (ou a janela após o corte de custo).
- Só chama `_position_value`/`_position_qty` e lê as tabelas `debenture_*` do próprio investidor; não usa `_positions` (que devolve `document`, e-mail, nome, taxa e indexador). A chave sensível não existe na resposta nem é projetada de volta.

## Decisões técnicas (reversíveis)
1. **Uma única chamada cara**: `_position_value(série, investidor, d)` por série e data, materializada uma vez (CTE `vv`); pontos antes do primeiro aporte da série nem chamam a helper (valor ausente). Medido: a RPC acrescenta praticamente nada ao custo das helpers (474 ms só com as helpers x 449 ms da RPC inteira em 11 séries, 12 pontos).
2. **Ordem dos erros**: guardas, depois `forbidden` (vínculo, `p_funder`), depois `invalid_period`, depois `forbidden` de `p_series`. Quem não tem vínculo recebe `forbidden` mesmo com período inválido (nenhuma pista). `p_period` nulo explícito é `invalid_period`.
3. **`p_series` válida** = série `debenture`, de fundo ativo, em que o próprio investidor tem aporte pago, dentro de `p_funder` quando este vier. Cotas, série só com aporte pendente, série de outro investidor, inexistente e de fundo inativo dão o mesmo `forbidden` (B2, B5, A10).
4. **Com `p_series`, `totals_series` vem vazio** (a ficha 3.3 RN3.3.1/3.3.6: o front reutiliza os totais já recebidos; uma série por chamada reduz o custo, medido 78 ms p95 contra 456 ms). O eixo da chamada por série é o do fundo (primeiro mês com posição no fundo), para a tabela do fundo e a da série alinharem; antes do aporte da série o ponto é `null`.
5. **`invested`** = aportes `paid` com `pay_date <= d` menos `cost` dos resgates `kind='resgate'`, `paid`, `pay_date <= d` (P3-01, hipótese). Juros têm `cost = 0` por CHECK e não entram. Pendente e cancelado fora. Último ponto difere do `invested` do Painel quando há resgate pendente: o Painel desconta também o custo do pendente (teste E4: diferença exata de 5250 na fixture).
6. **Fluxos**: meses do eixo do fundo, `pay_date` entre o 1º dia do mês e a data do ponto (o mês corrente conta até `as_of`); resgates e juros em `net`; zeros explícitos; `period_totals` soma exata dos meses devolvidos (C10). Aporte/resgate `paid` sem `pay_date` não entra em ponto nem fluxo e é contado em `undated_paid` (G3; produção tem 0, pelo Anexo).
7. **`pending_redemptions`** = resgates (`kind='resgate'`) `pending`, qualquer `pay_date`, o mesmo critério de `_position_qty` com `p_asof` nulo (L3-14). Diferença último ponto menos Painel = valor das unidades pendentes, exata no teste (5750 e 2300).
8. **Encerrada** (`closed`) = `_position_qty(série, investidor, hoje) = 0` e nenhum resgate pendente (P2-04).
9. **Limites**: 61 pontos; 50 séries na lista; custo = pontos efetivos x aportes pagos do escopo (aportes da série, com `p_series`) <= **3000**; se passar, reduz o período do mais antigo para o mais novo (`from` recalculado) e `truncated.points = true`, nunca menos que 1 ponto. Os pontos "efetivos" são os com história (período limitado ao primeiro mês com aporte), então fundo novo não é cortado à toa. Constantes no topo da função; trocar é uma linha. Os testes leem o limite da resposta (`limits.cost`), não o fixam.
10. Pré-condições no topo da migração (19 colunas e 5 funções; aborta alto). Sem índice novo (ciclo 2). `grant execute` só a `authenticated`; `revoke` de `public` e `anon` (K1, K2).

## Medições locais (Postgres 16 neste ambiente, stub com `_lot_pu` do Anexo, 1 conexão, 30 chamadas por cenário, hoje fixado)
Custo medido: ~0,3 ms por "unidade" (ponto x aporte) quando há linhas de P.U. em `debenture_valuations`; ~1,5 a 2 ms por unidade quando a série não tem linha e o P.U. vem do índice (`_series_factor` percorre os dias do intervalo).
| Cenário | Com linhas de P.U. (mediana / p95) | Sem linhas, índice (mediana, 7 chamadas) |
| --- | --- | --- |
| 11 séries, 118 aportes, 12 pontos | 408 / 456 ms (5,4 KB) | 2,3 s |
| 11 séries, 118 aportes, 24 pontos | 573 / 661 ms (7,7 KB) | 2,9 s |
| 11 séries, 118 aportes, `all` (22 pontos) | 554 / 601 ms | 2,8 s |
| 11 séries, 118 aportes, 6 pontos | 233 / 259 ms | 1,4 s |
| 11 séries, 118 aportes, 12 meses com `p_series` | 78 / 85 ms | 0,46 s |
| 50 séries, 500 aportes, 6 pontos (limite de custo 3000 corta 12m/24m/all em 6) | 996 a 1020 / 1050 a 1250 ms (11 KB) | ~4 s (com 4 pontos, limite antigo de 2000) |
| 50 séries, 500 aportes, 12 meses com `p_series` | 228 / 271 ms | 1,2 s |
| `invest_painel` no mesmo banco (referência) | 509 / 559 ms (118 aportes); 2,5 / 3,2 s (500) | 2,8 s |
- Metas da ficha: 500 ms com 12 pontos na escala atual: **atingida só na mediana (408 ms); p95 456 ms, mas com 1 execução de 564 ms em 7 antes** (ruído do ambiente: as medições variam 15 a 25% entre rodadas). 2 s com 24 pontos, 50 séries e 500 aportes (12.000 unidades): **não atingível** chamando as helpers (seriam ~4 s mesmo com linhas de P.U.); o controle de custo entrega 6 pontos em ~1 s. Para chegar lá, só otimizar `_position_value`/`_lot_pu_of` set-based em Partners (regra 14) ou snapshot (P3-08).
- Ambiente local não é produção: o Painel mediu 135 ms em produção (1 investidor, Anexo/decisões) contra 509 ms aqui na escala parecida, então o stub é ~3,5x mais lento; p95 real e o caso "sem linhas de P.U." (que depende do corpo real de `_series_factor` e de `market_indexes`) seguem para o branch ou leitura em produção (L3-1).
- Proposta de limites: **61 pontos, 50 séries, custo 3000**. Com 3000 a escala atual (118 aportes) mostra 24 meses e `all` (hoje 22 meses, desde 25/03/2025) sem corte (~0,6 s aqui); passa de 3000 quando houver ~125 aportes com 24 meses ou ~136 com `all` aos 22 meses de hoje, e aí o período encurta sozinho. Com 2000 (hipótese da ficha) o 24m já seria cortado em 16 meses hoje. Se o p95 real exigir, baixar a constante.
- Plano de execução (EXPLAIN com `enable_seqscan=off`, só para provar o caminho, tabelas minúsculas): aportes por `(investor_id, series_id)` usam o índice novo (Bitmap Index Scan); resgates usam `debenture_redemptions_series_id_investor_id_idx`; vínculo usa a PK de `invest_accounts` (Index Only Scan); `debenture_valuations (series_id, on_date)` é única. Nenhuma varredura de dado de outro investidor: todos os filtros partem de `invest_accounts.user_id` e `investor_id`.

## Índices (L3-8) — ciclo 2: a migração NÃO cria índice
- (Texto do ciclo 1, mantido como histórico.) `select indexdef from pg_indexes where tablename in ('debenture_subscriptions','debenture_redemptions','debenture_redemption_lots','debenture_valuations','invest_accounts')`. Se `debenture_subscriptions` já tiver índice com `investor_id` na frente, remover a seção (B) da migração e a linha do rollback.
- **Novo achado**: `_lot_pu_of` filtra `debenture_redemption_lots` por `sub_id`, e o único índice local é `(redemption_id, sub_id)` (o EXPLAIN usa Index Only Scan nele inteiro, sem a coluna líder). Convenção "índice em toda FK": falta `(sub_id)` ali. A tabela é de Partners e a função é compartilhada (regra 14); não criei o índice. Medir em produção antes de decidir.

## Divergências em relação à ficha (para o Maestro decidir; todas reversíveis e sem front construído)
1. Nomes: `series_list` (a ficha diz `series_series`) e `status` com `'open'|'closed'` (a ficha diz `status_hoje` `aberta|encerrada`; códigos em inglês como no Painel: `redemption`, `maturity`). O front traduz.
2. Com `p_series`, `totals_series` vem vazio e `series_data` traz a série (a ficha 3.1 e 3.3 pode ser lida das duas formas; escolhi a mais barata e a que RN3.3.6 descreve).
3. `first_date` por fundo e `selected_series` são chaves novas (o front precisa da data do primeiro ponto para o "—" antes dela e do eco do filtro).
4. A ficha RN3.1.4 pede "primeiro ponto = primeiro mês-fim em que há posição" e RN3.1.7 "ponto ausente = null": implementei ausente como (a) fundo sem ponto antes do primeiro aporte e (b) `null` por série antes do aporte da série, no eixo do fundo.
5. Limite de custo 3000 em vez de 2000 (ver medições): a hipótese de 2000 cortaria o 24m na escala atual.
6. `undated_paid` é um objeto `{contributions, redemptions}` (contagens), não um número.

## Pontos da ficha para o Idealizador revisar (leitura crítica)
- A meta de 2 s para 24 pontos com 50 séries e 500 aportes (3.1 "Limites de desempenho") é inconsistente com a hipótese de custo 2000 de RN3.1.13 e com a escala medida (12.000 unidades, ~4 s). Tratar como "limite de custo", não como meta de tempo.
- 3.1 critério 6 vale só para `value`; `invested` do último ponto também difere do Painel quando há pendente (E4). A 3.7 deve dizer isso à tela (não comparar "aplicado" entre Painel e Evolução com resgate pendente).
- Aporte ou resgate `paid` com `pay_date` posterior a hoje: o Painel conta (`p_asof` nulo), a Evolução não. Hoje 0 casos (Anexo cobre só `pay_date` nulo, não futuro): conferir em produção.
- Indexador `period`: `_lot_pu` devolve `lot_unit*(1+rate/100)` sem depender da data, então o valor da série é plano depois do aporte; o gráfico mostrará degrau, não curva. Não testado com a série real.
- `invested` usa `cost` do resgate como principal baixado (L3-7): não confirmado em produção (o Painel faz o mesmo, então os dois números são consistentes entre si).
- O Painel de Parte 2 mostra "gain" e "interest_paid"; a Evolução não os devolve (P2-03/P3-15). Nada na RPC pode ser usado para o front calcular ganho: `value` e `invested` lado a lado são o único par sensível (P3-01, jurídico).

## Dúvidas L3-1 a L3-15 (estado depois desta construção)
| ID | Estado |
| --- | --- |
| L3-1 | Parcial. Custo medido com os corpos reais de `_lot_pu`/`_lot_pu_of` (Anexo); `_series_factor` e `market_indexes` são simplificados (CDI 0,0545% a.d. e IPCA 0,40% a.m. em todos os dias/meses de 2024 a 2027, dias úteis seg a sex sem feriados, `pre` = (1+taxa)^(du/252), `cdi_plus`/`ipca_plus` produto diário, `manual`/`period` = 1). Número real exige branch/leitura. |
| L3-2, L3-3 | Resolvidas pelo Anexo (0 casos); mantido `undated_paid` (G3 prova que não somem nem entram em ponto/fluxo). |
| L3-4 | 0 séries com `pu_updates` falso. `_series_pu` antes da primeira linha cai no índice ou no P.U. de emissão (corpo real do repo; testado só com `pre` e `cdi_plus`). `manual` e `period` não testados com o corpo real de produção. |
| L3-5 | Sem alternativa set-based nesta entrega (mexe em Partners). Mitigação: pontos antes do primeiro aporte não chamam a helper; custo limitado por pontos x aportes. |
| L3-6 | Resolvida: eixo por aritmética de data sobre `_today_br()` (São Paulo); mês parcial = ponto em `as_of`; testes H1 (último dia do mês), H2 (virada de ano), H3. |
| L3-7 | Definição implementada (acima). `cost` = principal baixado: não confirmado em produção. Resgate pago com data posterior ao ponto não entra naquele ponto (C4). |
| L3-8 | Ver Índices. |
| L3-9 | `p_funder` e `p_series` filtram; `truncated {points, series}`, `limits {points, series, cost}`. |
| L3-10 | `STABLE` declarado; as helpers são `stable` no stub e nas migrações do repositório. Não confirmado no banco (mesma L7 da Parte 2). |
| L3-11 | Resolvida: `test.today = 2026-08-17`, fixture entre 2026-01 e 2026-08, sem busca textual de data (só estrutura jsonb). |
| L3-12 | Resolvida: stub atualizado e `scripts/test-db.sh` carrega o stub para `invest_evolucao`. |
| L3-13 | Testado: fundo inativo e fundo desativado depois do vínculo dão `forbidden` (A10, G4). |
| L3-14 | Resolvida: mesmo critério de `_position_qty` (`pending`, `kind='resgate'`, qualquer data), conferido nos testes E1 e E3. |
| L3-15 | Fora do banco (front). |
Novas: **L3-16** conferir em produção se `debenture_redemption_lots` tem índice por `sub_id` (L3-8). **L3-17** `pay_date` futuro em aporte/resgate pago (acima). **L3-18** medir em branch: p95 de `invest_evolucao` com 12 e 24 pontos e com o corpo real de `_series_factor` (com e sem linhas de P.U. por série). **L3-19** o Painel, em função de `_positions` (`q.val` usado várias vezes no SQL), parece custar mais por aporte (509 ms para 118 aportes contra 78 ms por série na Evolução); hipótese de várias avaliações por pull-up de subconsulta, NÃO verificada; só observação para o Maestro (regra 14, Painel já aplicado).

## Não testado / limites
Auth real (JWT aal, `auth.mfa_factors` é stub) e RLS real (a RPC lê como dono, definer); grants padrão do Supabase em função nova (o `revoke from public, anon` os cobre; conferir depois de aplicar); corpo real de `_series_factor`, `market_indexes` e índices de produção; `manual` e `period` com o corpo real; produção (p95, plano real, séries da 6ª série com lacuna: coberta só pelo corpo de `_series_pu` do repositório); front 3.4 a 3.7 não construído; período com mais de 61 meses (só o corte por pontos é exercitado, com custo); fundos com mais de uma conta do mesmo usuário no mesmo fundo (o código agrega por fundo e série, mas a fixture não tem esse caso).

## Correções do ciclo 2 (13 a 23/12/2026, depois da verificação reprovada e da auditoria; NÃO verificado)
Origem: `verificacao-3-1-a-3-3-ciclo-1.md` e `auditoria-3-1-a-3-3.md`. Migração ainda NÃO aplicada; só `invest_evolucao` mudou.
1. **A1 (alto), dois cadastros do mesmo usuário no mesmo fundo com série em comum** (erro 21000). Causa: a CTE `ls` (lista) e a de unidades por série traziam uma linha por (série, cadastro). Agora `vv` guarda `party_id`; `lp` calcula valor, quantidade e pendência por cadastro e `ls` agrega por série (soma dos valores e das quantidades; `closed` só se a soma é zero e nenhum cadastro tem resgate pendente); a unidade de `p_series` agrega por série (`min(first_paid)`) e a quantidade do ponto soma `_position_qty` dos cadastros. Valor, aplicado, fluxos e contagens já somavam por grupo. `invest_painel` já respondia nesse caso (conferido: M8).
2. **M1, fronteira de data**: usuário Ivo (aporte em 31/05 = fim de mês, resgate em 30/06, aporte em 01/07 = 1º dia do mês, aporte e resgate em 17/08 = hoje). Testes N1 a N3. As 3 mutações do verificador (`<=` virando `<` em aplicado dos aportes, aplicado do custo dos resgates e fluxo de aportes) agora falham (N1, N3 e N2).
3. **Auditoria**: `set statement_timeout to '5s'` na função (K9). **Medido: não interrompe a consulta já em andamento** (alterei para 1 ms e a chamada terminou em ~390 ms); então a proteção real é a trava por usuário, o limite de custo e o `statement_timeout` do papel. Trava: `pg_try_advisory_xact_lock(hashtextextended('invest_evolucao:' || uid, 0))`, erro `busy`, colocada depois das guardas, do vínculo e da validação de `p_funder`/`p_period` (parâmetro inválido ou fundo alheio continuam dando `invalid_period`/`forbidden`). Teste O1 a O3 com `dblink` (extensão do contrib do Postgres; segura o lock noutra sessão; em outro ambiente sem dblink o teste falha em vez de ser pulado). A trava é de transação: o Otto novo é usado porque, no teste único, quem já chamou segura o lock até o fim.
4. **A5**: sem aporte pago datado até hoje, `period.points = 0` e `period.from = null` (`to` = hoje); o fundo vem com pontos e fluxos vazios e zeros (G1; vale para 6m, 12m, 24m e all). Antes dizia 6, 12 ou 24.
5. **Índice removido** (recomendação aceita): a migração e o rollback não criam nem apagam índice; K8 passou a provar que não há índice `investor_series`. Se P3 do Maestro (produção) mostrar necessidade, reabrir com `(series_id, investor_id)`.
6. **B2**: L1, L2 e L2b agora têm asserção real. Descoberta: vários testes dentro de `savepoint` (A11, A12, E2, F9, F10, G3, G4 e o antigo L1) perdiam a linha em `t_res` ao fazer `rollback to savepoint` e não entravam na contagem "n de n" (só o aviso `FALHA:` aparecia). Agora o resultado é guardado com `\gset` e inserido depois do rollback; a contagem passou de 67 para 92 com todos contando. O mesmo defeito existe no `invest_painel.sql` (A12, A13 e outros) e não foi corrigido lá (teste de seção já aprovada; avisar o Maestro).
7. Limite de custo mantido em **3000** (decisão do Maestro).
- Execução local: `PG_ONLY='invest' bash scripts/test-db.sh`: 36/36, 54/54, 92/92, 50/50; `node scripts/check.mjs` sem erro (ver nota de entrega).
- Mutações do ciclo 2 (todas derrubam testes): `<` no aplicado dos aportes (N1, N3); `<` no custo dos resgates (N1, N3); `<` no fluxo de aportes (N2); sem trava (O1); sem estado vazio (G1); sem agregação por série na unidade de `p_series` (a chamada volta a falhar com 21000: M1).

## Contrato real (nomes finais; ver também o bloco no fim da ficha)
`series_list` (não `series_series`), `status` `'open'|'closed'`, `series_data` (com `p_series`; `totals_series` vem `[]`), `first_date` e `pending_redemptions` por bloco, `selected_series`, `undated_paid` objeto `{contributions, redemptions}`, `period.points = 0`/`from = null` sem aporte, limite de custo 3000, erros `forbidden`, `invalid_period`, `busy`, além de `mfa_required`, `terms_pending`, `terms_unavailable`. Ordem dos erros: guardas, `forbidden` (vínculo e `p_funder`), `invalid_period`, `busy`, `forbidden` de `p_series`. Dependência do front 3.4: com `p_series` os totais não vêm; guardar a resposta geral.
