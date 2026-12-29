# Migrações

Migrações **novas**, preparadas pelo time de agentes, no formato `AAAAMMDDHHMMSS_assunto.sql`.

- **Nenhuma foi aplicada em produção.** As já aplicadas no projeto vivem no histórico do Supabase (`supabase_migrations.schema_migrations`); este repositório ainda não as espelha (ver `docs/agente/depende-de-mim.md`).
- Ordem de execução = ordem do nome. Cada arquivo é idempotente quando possível e traz no topo o que faz, o motivo e como reverter.
- Testar sempre num branch do Supabase ou num Postgres local antes de pedir o OK para produção.

## Admin (25 a 27/11/2026)
- `20261125120000_admin_planos_precos_cobranca.sql`: preços personalizados, troca de plano, fila em atraso e geração automática de faturas (testes: `supabase/tests/admin_planos_precos.sql`).
- `20261126120000_admin_seguranca_sign_mensageria.sql`: escritas de mensageria e raízes de confiança do Sign só para administrador (teste: `supabase/tests/admin_seguranca_sign.sql`).
- Roteiro completo, reversão e verificações antes de aplicar: `docs/agente/admin/release.md`. Rodar os testes locais com `PG_ONLY='admin|seguranca|integridade' bash scripts/test-db.sh`.

## Partners (3/12/2026)
- `20261203150000_partners_contratos_formatacao.sql`: `_render` escapa os valores quando o modelo começa com `%%fmt1%%` (teste local: `bash scripts/partners-local/render-test.sh`).

## Partners (7/12/2026)
- `20261207120000_partners_rotinas_destinatarios.sql`: rotinas de vencimento para cedente e usuário do fundo, modelo de e-mail opcional, pessoas escolhidas (`fund_routine_recipients`) e controle de reenvio (`fund_routine_sends`). Aplicar depois de `20261204120000` e `20261204140000`. Teste local: `bash scripts/partners-rotinas-local/run.sh`. Reversão: `supabase/rollback/20261207_rotinas_destinatarios_reverter.sql`. Não aplicada.

## Partners (8/12/2026)
- `20261208120000_partners_serie_evento_periodicidade.sql`: evento contábil de integralização e de valorização e periodicidade da valorização por série de debêntures (`_acct_sync`, `_acct_post` de 7 argumentos, `_period_fits`, 5 RPCs `partner_series_acct_*`). Aplicar depois de `20261202120000`. Teste local: `bash scripts/partners-local/serie-run.sh` (com `perf`, mede o desempenho). Reversão: `supabase/rollback/20261208_serie_evento_periodicidade_reverter.sql`. Não aplicada; antes de aplicar, conferir os itens "ANTES DE APLICAR" do cabeçalho.

## Invest (9–11/12/2026)
- `20261211100000_invest_acesso_convite_termos.sql`: convite público endurecido (`invest_invite_get`, limite por token), vínculo seguro (`invest_claim`), aceite de termos (`invest_legal_versions`, `invest_acceptances`, `invest_legal_pending`, `invest_accept_terms`), `invest_me` com `pending_legal`, índice em `invest_invites(token_hash)` e purge agendado (`lottus-invest-hits-purge`). Teste local: `PG_ONLY='invest' bash scripts/test-db.sh` (54 de 54). Reversão: `supabase/rollback/20261211_invest_acesso_reverter.sql`. **Aplicada em produção em 09/12/2026 com OK do Yuri** (registrada no Supabase com o nome `invest_acesso_convite_termos`).
- `20261212100000_invest_aal2_termos_parciais.sql` (**APLICADA em 10/12/2026**; depois de `20261211100000`, que NÃO foi alterada): `_invest_require_aal2()` (quem tem qualquer fator `verified` só usa `invest_me`, `invest_legal_pending` e `invest_accept_terms` com JWT aal2; `invest_claim` fica de fora), aceite parcial `invest_accept_terms(p_terms_version default null, p_privacy_version default null)`, índice parcial do vínculo por e-mail, `row_count` real no `invest_claim`, remoção de `invest_acceptances_user_idx` e `_invest_require_terms()` (falha fechada: `forbidden`, `terms_unavailable` sem versão ativa de algum tipo, `terms_pending`), pronta para as RPCs de dado das Partes 2 a 5, que devem começar por `perform public._invest_require_aal2(); perform public._invest_require_terms();`. Rollback em `supabase/rollback/20261212_invest_aal2_termos_parciais_reverter.sql` (aborta se alguma função já depender dos helpers). Testes: `PG_ONLY='invest' bash scripts/test-db.sh`. Publicar o front que trata `mfa_required` e envia só os tipos pendentes junto com a migração.

## Invest, Parte 2 (10/12/2026)
- `20261213100000_invest_painel_gate.sql` (**APLICADA em 10/12/2026**; depois de `20261212100000`, que NÃO foi alterada): revoga o execute de `public`, `anon` e `authenticated` em `invest_interest`, `invest_offers`, `invest_redeem_request` e `invest_portfolio`; cria `invest_painel(p_funder default null)` (aal2 e termos em dia, escopo por `invest_accounts`/`auth.uid()`, projeção de chaves permitidas, totais, próximos e avisos) e 2 índices parciais de pendentes. Pré-condições verificadas no início. Teste local: `PG_ONLY='invest' bash scripts/test-db.sh`. Reversão: `supabase/rollback/20261213_invest_painel_gate_reverter.sql` (reverter antes da migração 2). Nota: `docs/agente/invest/arquitetura-parte-2.md`.

## Partners (11/12/2026)
- `20261211100000_partners_resgate_juros.sql`: pagamento só dos juros das debêntures (pagar o rendimento e manter as debêntures): `debenture_redemptions.kind`, tabela `debenture_redemption_lots`, base do rendimento por aporte (`_lot_pu_of`, `_lot_bases`), `partner_interest_preview/create/update`, `partner_position_card`, lançamento `jur:` na Contabilidade. Altera 20 funções por substituição exata de trecho. Teste local: `PRODFN=<corpos de produção> bash scripts/partners-local/juros-run.sh`; em branch/transação revertida: `scripts/partners-local/_juros_test.sql`. Reversão: `supabase/rollback/20261211_resgate_juros_reverter.sql`. APLICADA em produção em 09/12/2026 com OK do Yuri. Nota: `docs/agente/partners/nota-construcao-resgate-juros-banco.md`.

## Partners (16/12/2026)
- `20261216100000_partners_conexoes_api.sql` (**NÃO APLICADA**): Conexões, etapa 1, "API do fundo": tabela `funder_api_keys` (só hash), RPCs `partner_api_keys_list/create/revoke` (admin do fundo) e `fund_api_call` (só service_role, usada pela função `supabase/functions/partners-api`, não publicada). Teste local: `bash scripts/partners-local/conexoes-run.sh`. Reversão: `supabase/rollback/20261216_conexoes_api_reverter.sql`. Doc: `docs/agente/partners/conexoes-api.md`.
- `20261217100000_partners_contabil_manuais.sql` (**NÃO APLICADA**; depois de `20261211100000`): Contabilidade, lançamentos manuais editáveis e excluíveis (inclusive em lote, até 200) e automáticos travados: `partner_acct_entry_update`, `partner_acct_entries_delete`, `partner_acct_entry_delete` (substitui a de produção), `partner_acct_rule_catalog`, internas `_acct_*`; patches exatos em `_acct_post` (regras `juros` e `pg_juros`) e `partner_acct_entry_list` (`editable`, `origin`, `src`, `ref`). Nada muda sem regra nova. Teste local: `bash scripts/partners-local/contabil-run.sh` (76 de 76). Reversão: `supabase/rollback/20261217_contabil_manuais_reverter.sql`. Documento: `docs/agente/partners/contabil-regras-automaticas.md`. Antes de aplicar, rodar as consultas de leitura listadas no documento.

## App (25/12/2026)
- `20261225000000_app_exclusao_de_conta.sql` (APLICADA em produção em 29/12/2026 com OK do Yuri): exclusão de conta pelo app (exigência da App Store e do Google Play). Publicar nesta ordem: migração, função `supabase/functions/account-cleanup` (sem JWT no gateway; confere o token interno), página `apps/site/excluir-conta.html` e só então o app. Testar com conta descartável antes de abrir a clientes. Reversão: `supabase/rollback/20261225_app_exclusao_de_conta_reverter.sql`. Função `account-cleanup` publicada na mesma data.
