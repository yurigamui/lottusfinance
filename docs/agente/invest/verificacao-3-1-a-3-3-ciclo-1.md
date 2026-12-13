# Relatório de Verificação: Invest, Parte 3, seções 3.1 a 3.3 (RPC `invest_evolucao`)

Data: 13/12/2026. Verificador, contexto limpo. Não editei nenhum arquivo do repositório. `git status` está limpo. Todos os meus testes ficaram no scratchpad (`/tmp/claude-0/s/711336776652/scratchpad`) e rodaram em Postgres local descartável. Não toquei em produção.

## Veredito: REPROVADA

Motivo: 1 achado ALTO (A1). A função falha com erro 21000 quando o mesmo usuário tem dois cadastros (`party_id`) no mesmo fundo e os dois têm aporte pago na mesma série. O resto está sólido: segurança, cálculo, consistência com o Painel, rollback e reaplicação.

Correção pedida ao construtor: só A1, mais a lacuna de teste M1. Depois repetir os blocos de dados, segurança e regressão.

## Execução da suíte (feita por mim)
- `PG_ONLY='invest' bash scripts/test-db.sh`: 36/36 (aal2_termos), 54/54 (acesso), 67/67 (evolucao), 50/50 (painel). As migrações aplicaram e reaplicaram sem erro.
- `node scripts/check.mjs`: 718 arquivos, 0 erro, 0 aviso.
- `node scripts/smoke.mjs <app>`: não se aplica. A Parte 3 só tem banco nesta etapa; o front 3.4 a 3.7 não existe.
- Migrações 20261211100000 (as duas com esse prefixo), 20261212100000 e 20261213100000: inalteradas. Nenhum commit as toca depois da Parte 2 (`git log` por arquivo; `git diff 6c3cd97 HEAD --stat` não as lista).

## Achados

### A1. ALTO: erro 21000 com dois cadastros do mesmo usuário no mesmo fundo (série em comum)
- Reprodução, no meu arquivo `mine/v1.sql`, casos V11a, V11b e V11e. Fixture: usuário X vinculado ao cadastro `a…0a` e também ao `a…0c`, os dois no fundo F1. Os dois têm aporte `paid` na mesma série. A PK de `invest_accounts` é `(user_id, party_id)`, então isso é permitido.
- Resultado: `invest_evolucao()` e `invest_evolucao(null,'12m',<série>)` devolvem `21000: more than one row returned by a subquery used as an expression`.
- Causa provável, pelo corpo da função: `sc` (e `scc`) traz uma linha por (série, party). Na CTE `ls`, o subselect `(select vv.v from vv where vv.series_id = ... and vv.d = v_today)` devolve 2 linhas. Com `p_series`, `uj` e `un` também duplicam a série.
- Controle: nas mesmas condições `invest_painel()` responde OK (V11d). A divergência é só da Evolução.
- Efeito: o investidor nessa situação não vê a tela inteira. Não vaza dado, mas é funcionalidade prevista que não funciona.
- A nota do construtor lista "mais de uma conta do mesmo usuário no mesmo fundo" em "não testado", dizendo que "o código agrega por fundo e série". A agregação não acontece.
- Sugestão (não aplicada): agregar `vv` por série somando as parties, e deduplicar `series_list` e `series_data` por `series_id`. Adicionar o caso à fixture.
- Pergunta ao Maestro: leitura de produção (SELECT) para dimensionar. Contar usuários com 2 ou mais cadastros no mesmo fundo (`invest_accounts` com `funder_parties`, agrupando por `user_id` e `funder_id`) e se há série em comum. Se hoje for 0, o risco é latente, mas o defeito continua e o convite por cadastro o torna provável.

### M1. MÉDIO: lacuna de teste na fronteira de data (3 mutações minhas sobreviveram)
- Trocar `pay_date <= a.d` por `< a.d` em `invested` (aportes), em `invested` (custo dos resgates) e em fluxos de aportes: os 4 arquivos de teste continuam verdes (67/67).
- Nenhum registro da fixture tem `pay_date` exatamente igual a uma data de ponto (fim de mês ou hoje).
- O código está correto. Meu teste V13 prova: aporte em 31/05 e em hoje (31/08), resgate em 31/07, com valores de `invested` 222000, 191500, 190500, 192500 e fluxos do mês certo.
- Correção: adicionar à fixture oficial um aporte e um resgate pagos na data do ponto, inclusive hoje. É comum o aporte ser pago hoje ou no último dia útil do mês.

### M2. MÉDIO: desempenho só medido no stub; meta de 500 ms (12 pontos) não está provada
- Local, minha fixture: 11 séries, 121 aportes, metade das séries sem linhas de P.U. (caminho do índice), indexadores pre, cdi_plus, ipca_plus e manual.

| Chamada | Mediana | Máximo |
| --- | --- | --- |
| 6m | 729 ms | 982 ms |
| 12m | 1197 ms | 1450 ms |
| 24m | 1510 ms | 1749 ms |
| `all` (18 pontos) | 1310 ms | 1694 ms |
| 12m com `p_series` | 176 ms | 342 ms |
| `invest_painel` no mesmo banco | 1915 ms | 2487 ms |

- Mesma carga: `invest_evolucao` 12m custa cerca de 0,6x o `invest_painel`. Se o Painel real mede 135 ms (dado do Maestro), a inferência é Evolução 12m na faixa de 85 a 150 ms em produção. É inferência, não medição.
- Os números do construtor (408 ms de mediana, 456 ms de p95, 12 pontos, mix com linhas de P.U.) são plausíveis. Meu mix com índice é mais pesado, e o stub é mais lento que produção.
- Limite de custo 3000, divergente da hipótese 2000: aceitável como proposta. A escala atual (118 aportes) fica sem corte em 24 meses e em `all`. No limite, o custo local no caminho do índice é ~1,5 a 2 ms por unidade, ou seja 4,5 a 6 s no stub. O `statement_timeout` padrão do Supabase para `authenticated` é de 8 s; este valor eu recordo, não verifiquei no ambiente. Condição: medir em branch com os corpos reais de `_series_factor` e `market_indexes` antes de aplicar; se passar de ~1 s, baixar a constante (uma linha).
- Com `p_series`, a lista `series_list` ainda calcula o valor de hoje das outras séries. Esse custo não entra no limite. É pequeno, e o 176 ms mostra isso.
- Bloco 9 (desempenho): parcial. Faltam o p95 em branch/produção e o plano real.

### B1. BAIXO: aporte ou resgate `paid` com `pay_date` futuro
- Evolução ignora (provado em V10: pontos, fluxos e `undated_paid` não mudam). O Painel conta. Divergência documentada, e produção tem 0 casos.
- A série pode aparecer como `closed` em `series_list`, com valor 0, enquanto o Painel mostra posição. Só afeta dado inconsistente.

### B2. BAIXO: fraqueza formal no teste do rollback
- `L2` em `supabase/tests/invest_evolucao.sql` é `t('...', true)` fixo. A prova real está no bloco `do $$ raise exception`, que aborta com `ON_ERROR_STOP`. Funciona, mas o resumo mostra "passou" mesmo sem asserção própria.

### B3. BAIXO: ficha e arquitetura precisam de atualização textual
- Nomes `series_list` e `open|closed`; `totals_series` vazio com `p_series`; `first_date`, `selected_series` e `undated_paid` como objeto; limite 3000; ordem dos erros. A ficha ainda diz `series_series`, `status_hoje` e 2000.

## Resultado por item pedido (blocos de banco e segurança)

| Item | Resultado | Evidência |
| --- | --- | --- |
| Guardas na 1ª e 2ª instrução | OK | Teste K5 (regex no `prosrc`). Mutação minha D (guardas trocadas) derrubou A5 e K5. Ordem aal2, terms, forbidden confirmada nos testes A1 a A12. |
| Escopo só por `invest_accounts` e `auth.uid()` | OK | Leitura do código: nenhum parâmetro de usuário nem de cadastro; K4 e K6. |
| `forbidden` idêntico (`p_funder` e `p_series`: outro, inexistente, inativo, cota) | OK | Meu V7 compara SQLSTATE, mensagem, detail e hint, todos iguais. Testes B1, B2 e B5. Mutação C (sem checagem de `p_funder`) derrubou B1, B5 e G4. |
| `invalid_period` | OK | B4: `1y`, `12M`, vazio, texto livre, nulo. Quem não tem vínculo recebe `forbidden` primeiro, sem pista. |
| Chaves proibidas | OK | Meu V8 varre as chaves e valores sensíveis em 8 respostas (CNPJ, e-mail, nome) e não acha nenhum. J1 a J5 passam. |
| Isolamento entre investidores | OK | X, Y e W no meu teste; D1 a D3. Y só vê os próprios 7 pontos, e W sem vínculo recebe `forbidden`. |
| `value` e `invested` por data, cálculo independente | OK | V1 compara 40 pontos de 5 séries com `round(_position_value)` e `_position_qty` direto. As séries cobrem pre com linhas, cdi_plus sem linhas, period, manual com `individual_accrual=false` e `pu_updates=false`. V2 compara 4 datas com valores escritos à mão: 102000, 153000, 141600 e 150000, com `invested` 100000, 151000 e 120500. Também há juros com lote e resgate parcial. |
| Consistência com `invest_painel` | OK | V4: com pendente, diferença exata de 6250 (5 un × 1250) e `pending_redemptions=1`. V4b: sem pendente, 224101.29 = 224101.29. |
| Soma das séries = total | OK | V3 (5 séries, 8 pontos, valor e aplicado). |
| Zero × ausente | OK | V6: Y ausente antes de 20/02, 0 real depois do resgate total. F3 também. |
| Fluxos só `paid`, líquidos, por mês | OK | V5 e V13. Pendente e cancelado fora. Zeros explícitos. `period_totals` fecha. |
| Truncamento e controle de custo | OK | Testes I1 a I4 do construtor. Não reexercitei. |
| Limites de resposta | OK | 61 pontos, 50 séries, truncated. Respostas de 5 a 11 KB (medidas pelo construtor). |
| Privilégios | OK | K1 a K3. Anon sem execute, PUBLIC sem execute, authenticated sim. |
| Reaplicação e rollback | OK | Migração reaplicada 2 vezes. Rollback idempotente. Minha ordem errada (rollback da migração 2 com `invest_evolucao` existindo) abortou com mensagem clara ("Reverta-as antes"). Ordem certa (rbe, rbe, rbp, rb) concluiu. O rollback do índice só vale se o índice não existia antes. |
| Migrações anteriores inalteradas | OK | `git log` e `git diff`. |
| Bordas de data | OK | V12: hoje 01/03 e 29/02/2028 (bissexto, janela 12m de 2027-03-01). V3b: hoje = fim de mês, sem ponto duplicado. H1 a H3 do construtor. |

## Mutações minhas (3 pedidas, mais 4 extras) em cópia no scratchpad

| Mutação | Resultado |
| --- | --- |
| D: guardas trocadas | Derrubada (A5, K5) |
| C: remover forbidden de `p_funder` | Derrubada (B1, B5, G4) |
| B: fluxo `pay_date > m0` (perde o 1º dia do mês) | Derrubada (C12, D2) |
| G: janela 12m começa em -12 | Derrubada (C1, H3, I4) |
| A: `invested`, aportes `<` em vez de `<=` | **SOBREVIVEU** |
| E: fluxos de aportes `<` em vez de `<=` | **SOBREVIVEU** |
| F: custo dos resgates `<` em vez de `<=` | **SOBREVIVEU** |

Três sobreviveram (M1).

## Avaliação das divergências do construtor (arquitetura-parte-3.md)
1. `series_list` e `open|closed`: aceito. O código é consistente com o Painel (códigos em inglês, o front traduz). Atualizar a ficha.
2. `p_series` devolve `series_data` e `totals_series` vazio: aceito, porque RN3.3.6 e o custo (176 ms contra 1197 ms) pedem isso. O front precisa guardar os totais já recebidos. Se a URL abrir direto numa série, não há total. Isso é decisão da Parte 3.4, mas registrar como dependência.
3. Chaves novas (`first_date`, `selected_series`, `undated_paid` como objeto): aceito. Estão na lista branca do teste J2 e J3.
4. Ausente (null) no eixo do fundo (primeiro mês com aporte): aceito.
5. Custo máximo 3000: aceito com a condição de medir em branch (M2). Decisão do Maestro (P3-13).
6. Índice novo `debenture_subscriptions (investor_id, series_id)`: o código usa o índice. Plano coerente (a leitura do plano é do construtor; não rodei EXPLAIN). A criação é `if not exists`, não concorrente, e a tabela é pequena. Falta conferir em produção, com `pg_indexes`, se já existe índice equivalente. O fato "debenture_redemption_lots_sub_idx já existe" resolve o achado novo do construtor sobre `sub_id`. Com "0 lotes de juros hoje", o custo do `_lot_pu_of` com juros é desprezível agora.

## Não testado
- Produção (p95, plano real, índices de `debenture_subscriptions`, corpos reais de `_series_factor` e `market_indexes`). Meu `_series_factor` é o simplificado do stub.
- Auth real (JWT, `auth.mfa_factors`). O `auth.uid()` e o `aal` são simulados por `test.uid` e `test.aal`. RLS real. Grants padrão do Supabase em função nova. O `revoke from public, anon` os cobre, mas é preciso conferir depois de aplicar.
- Indexador `manual` e `period` com o corpo real de produção. Série da 6ª Série (lacuna de P.U.) só com o corpo de `_series_pu` do repositório. Corpo real de `_series_pu` e `_position_*`: stub fiel aos corpos do repositório.
- A leitura crítica do construtor sobre "indexador `period` mostra degrau, não curva" não foi confirmada com a série real. Meu teste mostra valor plano após o aporte, coerente com o corpo do Anexo.
- Execução da suíte completa sem `PG_ONLY` (para em I-012, conhecido).
- Front 3.4 a 3.7 (não existe): blocos 1 a 3 e 6 a 8 do checklist (navegação, estados, design, responsivo, acessibilidade) não se aplicam a esta etapa. Bloco 10 (conteúdo): nada visível ainda; o conjunto de textos P3-11 segue pendente do Yuri e do jurídico.
- Plano de execução (EXPLAIN) por mim: não rodado. Cobertura da afirmação do construtor ("sem varredura de dado de outro investidor"): leitura do código mostra filtros por `investor_id`, mas não verifiquei por EXPLAIN.
- Auditor de dados (consultas de auditoria da seção 12 em produção): não executado.

## Pendências geradas
1. (Alto, construtor) Corrigir A1 e incluir o caso de dois cadastros do mesmo usuário na fixture oficial.
2. (Médio, construtor) Fixtures de fronteira (M1).
3. (Médio, Maestro) Medir p95 em branch com os corpos reais antes de aplicar; conferir `pg_indexes` de `debenture_subscriptions`; decidir 3000 ou 2000 (M2).
4. (Maestro) SELECT em produção: usuários com 2 ou mais cadastros no mesmo fundo; aportes ou resgates pagos com `pay_date` futuro (já 0).
5. (Maestro) Atualizar a ficha com os nomes e o contrato reais (B3).
6. Regra 14: depois da correção, reverificar `invest_painel` (50/50 hoje) e `invest_aal2_termos` (36/36).

## Seções reverificadas (regressão)
Painel (50/50), Acesso (54/54) e aal2 e termos (36/36) verdes com a migração nova aplicada. O ajuste do construtor no teste F9 do Painel (aceita `invest_evolucao` entre as RPCs com `p_funder`) é coerente; K6 da Evolução cobre o resto.

## Arquivos relevantes
- Verificado: `/home/user/lottusfinance/supabase/migrations/20261213110000_invest_evolucao.sql`, `/home/user/lottusfinance/supabase/rollback/20261213_invest_evolucao_reverter.sql`, `/home/user/lottusfinance/supabase/tests/invest_evolucao.sql`, `/home/user/lottusfinance/supabase/tests/_stub_invest_painel.sql`, `/home/user/lottusfinance/scripts/test-db.sh`.
- Meu teste independente: `/tmp/claude-0/s/711336776652/scratchpad/mine/v1.sql`, rodado por `/tmp/claude-0/s/711336776652/scratchpad/test-mine.sh`. Saída: `mine.log`. Medições: `perf/p.sql`. Mutações: pastas `rm_A` a `rm_G` e logs `mut_*.log`, todos no mesmo scratchpad.