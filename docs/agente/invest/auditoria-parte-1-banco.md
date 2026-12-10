# Auditoria de dados · Parte 1 (Acesso e conta) · 10/12/2026

Auditor (só leitura; local: `PG_ONLY='invest_acesso' bash scripts/test-db.sh` = 54/54, migração reaplicada 2x e rollback exercitado; EXPLAIN em Postgres local descartável com 100 mil convites). **Veredito: aprovado com ressalvas, sem bloqueante.**

Controles confirmados: 6 funções `security definer` com `search_path ''`; anon executa só `invest_invite_get`; `_invest_pending_legal` sem execução externa; `_invest_hits_purge` só `service_role`; RLS ligada sem política nas 3 tabelas e escrita só por RPC; nenhuma RPC pública recebe id de usuário; erro único `invite_unavailable`; token inventado não grava linha; limite 10/h e purga; uma versão ativa por kind; `unique` de aceite; concorrência de `invest_claim`/`invest_accept_terms` sólida pela análise do SQL (não executada com 2 sessões reais).

## Achados
| Id | Sev. | Achado | Destino |
| --- | --- | --- | --- |
| A-01 | Alto | I-024: nenhuma `invest_*` exige aal2; front falha aberto (`mfaNivel` null em erro). Vira alto quando a Parte 2 expuser posições | Migração futura (A), antes da Parte 2 expor dado |
| A-02 | Alto | RN14: sem versão ativa publicada, `pending_legal = []` e o aceite não é exigido (fail-open) | Publicar versões antes do release; gate no release (Fase 7) |
| M-01 | Médio | I-032: `invest_accept_terms` exige as duas versões; front completa com `config.js` | Migração futura (B) |
| M-02 | Médio | Rollback devolve `invest_me` sem `pending_legal`; o front atual trata como erro de rede | Rollback exige reverter o front junto, ou tolerar ausência no front |
| M-03 | Médio | Ramo `invest_claim` sem token: seq scan em `invest_invites` (25 ms com 100 mil; 0,06 ms com índice parcial) | Migração futura (C) |
| M-04 | Médio | I-014: aceite imutável + FK `restrict` conflita com apagamento LGPD; `_guard_delete` só instalado se a função existir | Decisão do Yuri/jurídico |
| B-01 | Baixo | `invest_claim` conta `linked` sem conferir `row_count` | Migração futura (C) |
| B-02 | Baixo | Limite em janela fixa; contador sobe após exceder; DoS leve por token vazado | Documentado |
| B-03 | Baixo | Purga sem índice em `window_start` | Tabela pequena |
| B-04 | Baixo | `invest_acceptances_user_idx` redundante | Migração futura (C) |
| B-05 | Baixo | Guardas cobrem só delete/truncate, não update; sem hash do texto aceito | Migração futura (opcional) |
| B-06 | Baixo | Ramo com token compara só `i.email`; ramo sem token também `p.email` | Documentar |
| I-1..I-4 | Info | `invest_invite_get` também a authenticated (necessário); RN4 da ficha com texto antigo; `invest_me.email` bruto; erros novos precisam entrar em `MSGS` de `api.js` | Registrar |

## Migração futura proposta (não aplicada)
- (A) `public._invest_require_aal2()` (falha fechada: `aal` ausente = aal1; exige aal2 se existir fator TOTP `verified`), chamada em `invest_me`, `invest_legal_pending`, `invest_accept_terms` e em toda RPC das Partes 2 a 5; `invest_claim` fica de fora (vinculação acontece antes do código); front trata `mfa_required` levando à tela do código.
- (B) `invest_accept_terms(p_terms_version text default null, p_privacy_version text default null)` aceita parcial (pelo menos um, versão ativa do kind certo, grava só o que veio); `pending_legal` passa a devolver `{kind, version, content_hash}`; `config.js` deixa de ser fonte de versão.
- (C) Índice parcial `invest_invites (lower(btrim(email))) where claimed_at is null`; remover `invest_acceptances_user_idx`; `row_count` no claim.
- Testes novos (stub com `auth.jwt()` e `auth.mfa_factors`), rollback compatível, e conferência em produção de I-015 (grants default), `_guard_delete`, pg_cron, restrição real de `invest_accounts`.

Não verificado (sem banco real): privilégios padrão do Supabase (I-015), existência de `_guard_delete`/triggers/job de purga em produção, restrição real de `invest_accounts`, corpos de produção vs. rollback, concorrência com 2 sessões, planos com volume real, config do Auth (I-010), formato do claim `aal`, conteúdo de `invest_legal_versions`.
