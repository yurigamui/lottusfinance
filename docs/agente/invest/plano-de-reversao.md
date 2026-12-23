# Plano de reversão do Lottus Invest

Vale para o dia do release (Fase 7) e depois. Decisão de reverter em produção é do Yuri; este plano só descreve o caminho. Nada foi aplicado ainda.

## 1. Desfazer a publicação do front (rápido, sem perda de dados)
1. Cloudflare Pages, projeto do Invest, aba Deployments: escolher o último deploy bom e **Rollback to this deployment** (segundos; o HTML tem `no-store`, os JS/CSS têm `?v=` novo por versão, então o navegador busca os arquivos certos).
2. Se não houver deploy bom anterior (primeiro release): desligar o domínio `invest.lottusfinance.com.br` no projeto, ou remover o CNAME `invest` no DNS. O site sai do ar; o Partners e os demais não são afetados.
3. Conferir: abrir o domínio em janela anônima e confirmar a versão anterior (ou a ausência do site).
4. Redirect URLs do Supabase Auth: **não remover** `https://invest.lottusfinance.com.br/**` se o site volta; remover só se o domínio for desativado de vez.

## 2. Desfazer migrações Invest (somente se necessário; ordem inversa da aplicação)
Cada migração tem o reverso em `supabase/rollback/`. Reverter **da mais nova para a mais antiga**, uma por vez, conferindo o resultado de cada uma antes da próxima. Antes de qualquer reversão: exportar as tabelas citadas como "apaga" e registrar o horário.

| Ordem | Reverter | Arquivo de reversão | Efeito e cuidados |
|---|---|---|---|
| 0a | `20261223130000_invest_conta.sql` | `20261223_invest_conta_reverter.sql` | Remove `invest_conta_aceites`; a Conta deixa de mostrar termos aceitos (só se já aplicada). |
| 0b | `20261223120000_invest_serie_detalhe.sql` | `20261223_invest_serie_detalhe_reverter.sql` | Remove `invest_serie`; reverter o front do detalhe antes. |
| 0c | `20261223110000_invest_informe.sql` | `20261223_invest_informe_reverter.sql` | Remove `invest_informe`; reverter o front do informe antes. |
| 0d | `20261223100000_invest_movimentos.sql` | `20261223_invest_movimentos_reverter.sql` | Remove `invest_movimentos`; reverter o front do extrato antes. |
| 1 | `20261213110000_invest_evolucao.sql` | `20261213_invest_evolucao_reverter.sql` | Remove `invest_evolucao` e seus índices. O front de Evolução passa a mostrar erro/vazio: reverter o front antes (seção 1). |
| 2 | `20261213100000_invest_painel_gate.sql` | `20261213_invest_painel_gate_reverter.sql` | Remove `invest_painel` e **devolve** execute às 4 RPCs legadas (reabre I-037: posição com document/email, sem aal2/termos). Só se o front antigo depender de `invest_portfolio`; caso contrário, preferir desligar o domínio. |
| 3 | `20261212100000_invest_aal2_termos_parciais.sql` | `20261212_invest_aal2_termos_parciais_reverter.sql` | Volta as guardas aal2/termos ao estado anterior. |
| 4 | `20261211100000_invest_acesso_convite_termos.sql` | `20261211_invest_acesso_reverter.sql` | **Apaga** `invest_acceptances` (aceites de termos) e `invest_invite_hits`; exportar antes. Convites com `claimed_at` e vínculos em `invest_accounts` **não** são desfeitos. Restaura as funções ao corpo de produção lido em 09/12/2026 (reler a produção e comparar antes de aplicar). |

Execução dos arquivos de reversão: `psql -v ON_ERROR_STOP=1 -1 -f <arquivo>` (sem isso, o rollback da `20261212` não aborta no primeiro erro). As linhas 0a a 0d só valem depois de aplicadas.

Regras: nunca reverter uma migração mais antiga com a mais nova aplicada; reverter exige OK do Yuri; depois de cada reversão, rodar `select proname from pg_proc where proname like 'invest\_%'` e comparar com o esperado para aquele ponto.

## 3. Dados criados por usuários
Contas de Auth criadas por convite, aceites de termos e vínculos não são apagados por reverter o front. Apagar contas ou aceites é decisão do Yuri com o jurídico (LGPD): por padrão, preservar.

## 4. Comunicação
Se já houve convites enviados: avisar os debenturistas por canal oficial (texto do jurídico, `[preencher]`) e parar novos convites no Admin/Partners até a volta.

## 5. Verificação depois de reverter
- Domínio responde a versão esperada (ou fora do ar, se desligado).
- Partners, Sign, Admin continuam entrando (login e uma tela de dados).
- RPCs `invest_*` na lista esperada para o ponto de reversão.
- Registrar em `status.md` e `decisoes.md`: o que foi revertido, quando, por quê.
