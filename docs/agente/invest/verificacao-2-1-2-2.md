# Verificação Invest · Parte 2 · seções 2.1 e 2.2 (gate e invest_painel)
Verificador com contexto limpo, 10/12/2026. **Veredito: APROVADA COM RESSALVAS** (sem bloqueante nem alto; só banco local; nada em produção).

## Evidências
- `PG_ONLY='invest' bash scripts/test-db.sh`: aal2_termos 36/36, acesso 54/54, painel 50/50 (idempotência incluída). `check.mjs` 700 arquivos, 0 erro.
- Migrações 20261211100000 e 20261212100000: 0 linhas alteradas (git diff).
- Guardas aal2 e termos nas 2 primeiras instruções (teste F8); só `p_funder` como parâmetro (F9); chaves proibidas nunca saem (D1 a D4); isolamento entre investidores (C9, C10, C13); totais = soma das posições (C4); truncamento 200 de 205 com totais exatos (E1); fundo inativo/inexistente/de outro = mesma resposta `forbidden`; grants por SET ROLE (F1 a F7); rollback e reaplicação (G1 a G3).
- Mutações do verificador: 5 de 6 pegas; M4 sobrevive (B1).

## Achados
- M1 (médio): meta de 300 ms não atingida no stub (954 ms com 50 séries/1000 aportes; 66 ms na escala atual de 11 séries/118 aportes). Custo em `_positions`/`_lot_pu_of` (Partners). Recomendação: aceitar agora, medir em branch com corpos reais antes do release (I-020); se passar de 300 ms, limitar a um fundo por chamada; otimizar Partners só depois (regra 14).
- B1: sem teste de aporte pendente em cota (`fidc_quota`) para o filtro de `subscription_pending`.
- B2: truncamento ordenado por fundo pode esconder o 2º fundo se o 1º passar de 200 séries (não afeta a base atual).
- B3: teste G2 grava `true` fixo (cobertura real está nos blocos anteriores).
- B4: sem vínculo e termos pendentes recebe `terms_pending` (não `forbidden`); sem vazamento.

## Não testado
Produção/branch com corpos reais de `_positions`, `_lot_pu`, `_lot_pu_of`; Auth real; RLS real e default privileges do Supabase; corpos das 3 legadas; critério cruzado conta Invest x `partner_*`/`bo_*`; 6ª Série com lacuna de P.U.; índices equivalentes em produção; EXPLAIN/p95/LCP; front 2.3 a 2.7.
