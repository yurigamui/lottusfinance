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

## Invest, Parte 3 (13/12/2026)
- `20261213110000_invest_evolucao.sql` (**NÃO APLICADA**; depois de `20261213100000`, que NÃO foi alterada): `invest_evolucao(p_funder default null, p_period default '12m', p_series default null)`, leitura mensal de valor, aplicado e fluxos por fundo e por série (aal2 e termos em dia, escopo por `invest_accounts`/`auth.uid()`, lista branca de chaves, limites de pontos, série e custo) soma de mais de um cadastro do mesmo usuário no fundo, trava por usuário (`busy`) e `statement_timeout` de 5 s. Não cria índice (decisão do Maestro). Teste local: `PG_ONLY='invest' bash scripts/test-db.sh`. Reversão: `supabase/rollback/20261213_invest_evolucao_reverter.sql` (antes do rollback do gate e do rollback da migração 2). Nota e medições: `docs/agente/invest/arquitetura-parte-3.md`.

## Invest, Partes 3 a 5 (23/12/2026)
- `20261213110000_invest_evolucao.sql`: **APLICADA em 23/12/2026 com OK do Yuri** (ver `docs/agente/invest/decisoes.md`).
- Abaixo, **APLICADAS em 24/12/2026 com OK do Yuri** (nomes no Supabase: invest_movimentos, invest_informe, invest_serie_detalhe, invest_conta; grants conferidos: anon e public false, authenticated true; testes: `PG_ONLY='invest' bash scripts/test-db.sh`):
  - `20261223100000_invest_movimentos.sql`: `invest_movimentos` (extrato paginado, filtros). Reversão: `supabase/rollback/20261223_invest_movimentos_reverter.sql`.
  - `20261223110000_invest_informe.sql`: `invest_informe(p_year, p_funder)` (informe anual, informativo). Reversão: `supabase/rollback/20261223_invest_informe_reverter.sql`.
  - `20261223120000_invest_serie_detalhe.sql`: `invest_serie(p_series)` (detalhe da debênture). Reversão: `supabase/rollback/20261223_invest_serie_detalhe_reverter.sql`.
  - `20261223130000_invest_conta.sql`: `invest_conta_aceites()` (termos aceitos; sem `_invest_require_terms` de propósito, para o investidor ver e pedir dados mesmo com termo pendente).
- **NÃO APLICADA** (preparada em 28/12/2026): `20261228100000_invest_legal_versions_publicar.sql`: insere em `invest_legal_versions` as versões `2026-12-28` de `terms` e `privacy` (ativas, com `content_hash` SHA-256 do texto-fonte; conferir com `node scripts/invest-legal-build.mjs --hashes`). Só dados, idempotente (`on conflict do nothing`). Efeito: `_invest_require_terms()` deixa de dar `terms_unavailable` e cada investidor passa a `terms_pending` até aceitar. Aplicar só com OK do Yuri e junto com a publicação do front (`/termos`, `/privacidade`, `config.js`). Teste local: `PG_ONLY='invest' bash scripts/test-db.sh` (`supabase/tests/invest_legal_versions.sql`; os outros testes do Invest desativam essa versão no início para montar as suas). Reversão (desativa, não apaga): `supabase/rollback/20261228_invest_legal_versions_publicar_reverter.sql`.
