# Arquitetura: Lottus Invest · Parte 2 (Painel), seções 2.1 e 2.2
10/12/2026 · Arquiteto · nota de construção. NÃO verificado (quem constrói não aprova). Nada foi aplicado em produção; nenhuma migração já aplicada foi alterada.

## Entregue
- `supabase/migrations/20261213100000_invest_painel_gate.sql` (NÃO APLICADA): gate das 4 RPCs legadas, `invest_painel(p_funder uuid default null)` e 2 índices parciais de pendentes.
- `supabase/rollback/20261213_invest_painel_gate_reverter.sql`.
- `supabase/tests/invest_painel.sql` (50 verificações), `supabase/tests/_stub_invest_painel.sql` (novo), ajustes em `_stub_invest.sql`, `invest_aal2_termos.sql` e `scripts/test-db.sh`.
- Execução local: `PG_ONLY='invest' bash scripts/test-db.sh` = 36/36 (aal2), 54/54 (acesso), 50/50 (painel); `node scripts/check.mjs` sem erro. Duas mutações da migração (projetar `document`; tirar `_invest_require_terms`) derrubam 3 e 4 verificações: os testes enxergam o defeito.

## Decisões técnicas (reversíveis)
1. **Revogar, não proteger** (P2-01): as 4 legadas perdem execute de `public`, `anon` e `authenticated`; `service_role` não é tocado. Corpos intactos. Nenhum arquivo de `apps/` chama as 4 (grep); `portal_investor_view` (link legado) não muda (RN2.1.7).
2. **Pré-condições no topo da migração**: aborta se faltar qualquer legada com a assinatura exata, os 2 helpers, `_positions(uuid,uuid)`, `_today_br()` ou as colunas `funders.active`, `debenture_series.kind`, `debenture_redemptions.kind`. O `revoke` não é silencioso: assinatura errada em produção falha alto em vez de deixar a função aberta.
3. **Ordem fixa**: `perform _invest_require_aal2(); perform _invest_require_terms();` são as duas primeiras instruções (teste F8 confere pelo texto). Consequência registrada: conta SEM vínculo e com termos pendentes recebe `terms_pending` (e não `forbidden`), porque as guardas vêm antes do vínculo (RN2.1.3). Nenhum dado sai. O front já trata `forbidden` vindo de `invest_me`, que vem antes.
4. **Fundo inativo** (`funders.active is true` é exigido): conta só com fundos inativos recebe `forbidden`; com fundos mistos vê só os ativos. `p_funder` fora do conjunto (de outro, inativo ou inexistente) = `P0001:forbidden`, idêntico (testado por SQLSTATE e texto).
5. **Projeção por lista branca**: `_positions` devolve `document`, `email`, `investor`, `indexer`, `rate`; a RPC monta cada linha só com `fund_id, fund, series_id, series, kind, quantity, pu, value, invested, gain, interest_paid, maturity`. Testes D1 a D4 varrem chaves (recursivo), valores (CNPJ, e-mail, nome) e o conjunto exato de chaves.
6. **Cotas (`fidc_quota`) fora** de posições, totais, próximos e avisos (P2-02 sem decisão). A chave `kind` segue na resposta. Liberar = trocar `s.kind = 'debenture'` em 4 pontos marcados `[P2-02]`.
7. **Totais** somam todas as posições do fundo (numeric exato, não arredondado), inclusive as cortadas pelo limite de 200; fundo sem posição vem com zeros. `positions` ordena por fundo, valor decrescente, série (P2-07).
8. **Próximos**: resgates e juros `pending` com `pay_date` não nula (vencidos marcados `overdue`) + vencimento de série com posição aberta em até 90 dias; limite 50 com `truncated.upcoming`. **Avisos**: só código e contagem (`subscription_pending`, `payment_overdue`), sem texto (texto é `[preencher]` do jurídico). `since` do aporte pendente usa `created_at` em São Paulo.
9. `p_funder` é a única exceção à RN2.1.5 (nenhum id de cliente): é filtro conferido no servidor, nunca autorização (RN2.2.3). Teste F9 prova que nenhuma outra `invest_*` recebe usuário, cadastro ou fundo.
10. **Efeito da trava do rollback da migração 2**: ela aborta enquanto `invest_painel` existir (usa os helpers). O teste `invest_aal2_termos.sql` agora aplica antes o rollback do gate (ordem de reversão correta). Em produção, reverter nesta ordem: gate, depois migração 2.
11. `scripts/test-db.sh`: a reaplicação idempotente dropava `invest_accept_terms(text,text)` antes de CADA migração; com a nova como última da lista, o Invest ficava sem a função. Agora dropa uma vez antes do laço. Comportamento igual para o que existia.

## Descobertas que mudam a ficha (decisão do Maestro/Yuri)
- **Juros pendente não existe**: o CHECK `debenture_redemptions_kind_shape` (migração de juros, aplicada) exige juros com `status='paid'`. Então "juros pendente" (RN2.6.1, critério 2.6-1, notice (b)) só ocorre para resgates. A consulta cobre `interest` caso a regra mude; o teste C14 prova a restrição.
- **A posição já desconta resgates pendentes** (`_position_qty` soma `pending` e `paid`): a quantidade e o valor da série caem assim que o resgate é pedido, antes do pagamento. O front 2.5 precisa de texto neutro para isso (P2-13).
- `invested` de `_positions` = aportes pagos menos custo dos resgates pendentes e pagos; `gain` = valor menos `invested`. O juros pago não entra em `invested` nem em `gain`; vai em `interest_paid` (P2-03 define a exibição).
- Coluna do valor do aporte pendente é incerta (`amount` ou `requested_amount`): por isso o aviso devolve só contagem e `since`, sem valor.

## Stub (I-012 e L1) e fidelidade
`_stub_invest_painel.sql` carrega só quando `PG_ONLY` seleciona `invest_painel` (o run completo ainda para em `20261123125000_wealth_v2…` por `_w_pos`, I-012, e as migrações de Partners esperam o esquema real). 
- Fiel: `_positions`, `_position_qty`, `_position_value`, `_lot_pu_of`, `_series_pu` (corpos lidos no repositório: migrações de juros e de P.U. sem lacunas e o rollback de juros, que guarda os corpos de produção de 09/12) e as tabelas `debenture_*` com o CHECK de forma de juros.
- **Simplificado**: `_lot_pu` (corpo não está no repositório) = P.U. do aporte × pu(data)/pu(data do aporte); `_series_factor` = 1; sem IR/IOF/lotes de juros. Os valores do teste dependem de `debenture_valuations`, não de índice.
- As 3 legadas de oferta/interesse/resgate no stub só têm assinatura, atributos e grant (corpo de produção não está no repo). Pedir ao Maestro exportar `invest_interest`, `invest_offers`, `invest_redeem_request` para fechar L1 (o rollback não depende do corpo).

## Índices a conferir (L3), só leitura em produção, antes de aplicar
- `select indexdef from pg_indexes where tablename in ('debenture_subscriptions','debenture_redemptions','invest_accounts','funders','funder_parties')`.
- Local: `invest_accounts` usa a PK `(user_id, party_id)` (Index Only Scan em `user_id`). As consultas de pendentes usam os 2 índices parciais criados na seção (C) (Index Scan; com tabela minúscula o planner escolhe seqscan, forçado com `enable_seqscan=off` para provar o plano). Se produção já tiver índice equivalente por `investor_id`, retirar a seção (C).
- `_positions` filtra por `(series_id, investor_id)` em subscrições e resgates; só o índice de resgates está confirmado. Conferir `debenture_subscriptions(series_id, investor_id)` e `debenture_valuations(series_id, on_date)` (única, existe).
- `_positions`, `_position_*`, `_series_pu`, `_lot_pu*`: confirmar que `authenticated` NÃO executa (L5). Se executar, qualquer usuário lê posição de qualquer fundo por `rpc('_positions', ...)`. Consulta: `select p.proname, has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p where p.proname in ('_positions','_position_value','_position_qty','_series_pu','_lot_pu','_lot_pu_of')`. Não alterei esses grants (função compartilhada com Partners, regra 14); se aparecer `true`, é pendência alta e a correção é um `revoke` próprio.

## Medições locais (p95), Postgres 16 neste ambiente, stub acima, 30 chamadas por cenário, 1 conexão
| Cenário | `invest_painel` p50 / p95 | só `_positions` p95 | Guardas (aal2 + termos) p95 |
| --- | --- | --- | --- |
| 11 séries, 121 aportes (escala atual de produção: 11 e 118) | 60,5 / 66,4 ms | 62,0 ms | 0,05 ms |
| 50 séries, 1000 aportes (500 do investidor) | 931 / 954 ms | 979 ms | 0,05 ms |
- A meta hipótese da ficha era 300 ms com 50 séries e 500 aportes: **não atingida** (954 ms), mas o custo é quase todo de `_positions` (a RPC acrescenta menos de 5%): o laço de `_position_value` chama `_lot_pu_of` por aporte (~1,9 ms por aporte aqui). Como `_lot_pu` do stub é simplificada, o valor real em produção pode diferir; medir no branch com o corpo real.
- Guardas: 0,05 ms somados (meta da ficha: 10 ms). Atende, medido.
- Escala atual cabe com folga (66 ms). Opções se o volume crescer, a decidir com o Maestro (mexem em função compartilhada): (a) aceitar; (b) otimizar `_lot_pu_of`/`_position_value` em Partners (set-based, como `_lot_bases` já faz para a contabilidade); (c) limitar a RPC a um fundo por chamada (o front já troca de fundo, e `p_funder` existe para isso).
- Resposta com 200 posições não medida em bytes; com 50 posições ≈ cabe em dezenas de KB.
- Ambiente local não é produção: p95 em produção e LCP seguem para o branch/Verificador (I-020).

## Não testado / limites
Auth real (JWT aal, `auth.mfa_factors` é stub); RLS real (a RPC lê como dono, definer); grants padrão do Supabase em função nova (o `revoke from public, anon` os cobre, conferir depois de aplicar); corpo real de `_lot_pu`; produção; front (2.3 a 2.7 não construídas); `terms_unavailable` e `terms_pending` com versões reais.
Divergência de documentação: `supabase/migrations/README.md` ainda diz "NÃO APLICADA" na migração 20261212100000, que está aplicada (decisoes.md, 10/12). Não corrigi (README é do Maestro); registrei a entrada da nova migração.

## Sugestões de pendência (para o Maestro registrar)
- I-037: parcial, fecha com a aplicação desta migração e a conferência de privilégios depois (só leitura).
- Novo: conferir grants de `_positions` e helpers para `authenticated` (L5).
- Novo: exportar corpos das 3 legadas e de `_lot_pu` para o repositório (L1, fidelidade do stub).
- Novo: otimização de `_position_value` se o volume passar de ~30 séries/300 aportes por investidor.
