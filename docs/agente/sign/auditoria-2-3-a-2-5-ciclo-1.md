# Auditoria de dados e segurança, Sign Parte 2 (2.0, 2.1, 2.3 a 2.5), ciclo 1

Auditor: [AUDITOR]. Commit auditado: 48263e0. Somente leitura; nada corrigido, nada commitado. Banco local isolado `aud_p2c1` (e `aud_p2c1_antes`), criado por `scripts/sign-local/reset.sh` com `/root/sign-schema.sql` e as migrações M1 a M6 (`20261201120000..125000`); os dois foram apagados no fim. Nada escrito em produção. Supabase MCP (advisors de segurança e desempenho do projeto real): não consultado nesta rodada; grants, `pg_cron` e índices de produção ficam NÃO VERIFICADOS. `docs/agente/sign/evidencias-*` não foram regeneradas (`git status` limpo).

## Veredito
Sem achado Crítico de segurança no banco nem no front. 1 achado Alto de release (link do e-mail de convite não funciona na página pública atual), 1 Médio de desempenho já conhecido e decidido, e Baixos. RLS, grants, search_path, portão AAL, IDOR, cursor, idempotência, CPF mascarado e escape no front passaram. Os achados B-1 a B-6 e M-2 da auditoria da 2.0 estão corrigidos nas migrações (provado abaixo).

## Achados

### Alto
**A-1. O e-mail de convite gerado por `sign_env_create` leva a uma página que não sabe assinar envelope do Sign.**
- Evidência: `_senv_notify` monta `https://sign.lottusfinance.com.br/assinar.html?t=env_<token>` (corpo da função no banco local). `apps/sign/js/assinar.js` só chama `sign_public_get`/`sign_public_submit` (tokens de contrato) ou `sign_collection_*` (prefixo `col_`); nenhuma rota do repositório chama `sign_env_public_get/submit/decline` (grep em `apps/`). No banco, `sign_public_get` e `sign_collection_get` não tratam `env_` (`prosrc ~ 'sign_env'` = falso). O token `env_` cai em "Link indisponível".
- Impacto: com 2.3-2.5 publicada, cada envio dispara e-mail real a terceiros com link morto; o remetente vê "enviado" e o signatário não consegue assinar. Não vaza dado, mas é beco sem saída (regra 5) e envia CPF-confirmação a ninguém.
- Recomendação: só publicar a tela de envio junto da página pública de assinatura (Parte 3) ou com o envio atrás de chave desligada; registrar em `pendencias.md` (não achei pendência para isso; P2-18 cobre só o corpo da M6).

### Médio
**M-1. Desempenho com 10 mil envelopes do dono (já medido e decidido; confirmado de forma independente).**
- Evidência (local, cache quente, papel `authenticated`, 10.001 envelopes do dono + 10.000 de outro dono, 2 signatários, `analyze` feito): `sign_env_page` 1ª página 220 a 245 ms (contagens `counts`/`total`); filtro de estado 236 a 247 ms; busca por nome 865 ms; por e-mail 615 ms; busca sem resultado 1,26 s; página funda (cursor) 7 ms; `sign_env_list` 860 ms e 7,87 MB de JSON. `EXPLAIN`: `Index Only Scan` em `sign_envelopes_owner_created_id_idx`, 3 buffers lidos, 0,07 ms, sem Sort nem Seq Scan. Tabela com 10 mil linhas do dono: 9,9 MB, índice novo 1,6 MB.
- Meta do manual (150 ms com 200 envelopes) não foi medida por mim; o gatilho do `pg_trgm` (busca > 150 ms com 10 mil) está acionado, como `decisoes.md` já registra. Sem teto de varredura nem limite de taxa por usuário: uma conta com muitos envelopes consome CPU do banco compartilhado.
- Recomendação: manter a decisão do Maestro (reavaliar com dado real), com o gatilho "dono > 2.000 envelopes". `sign_env_list` continua sem limite (P2-17): migrar o front (já migrado para `page`) e retirar o grant quando não houver chamador.

### Baixo
**B-1. Replay de idempotência ignora `filename`.** Evidência: mesma `idem`, mesmo corpo, `filename` diferente devolve `replayed: true` com o envelope antigo (o hash canônico do servidor não inclui `filename`). O front inclui `nomeArquivo` na impressão, então um front correto nunca reusa a chave nesse caso. Recomendação: incluir `filename` no `v_fp` ou documentar a exclusão.

**B-2. A chave de idempotência fica no `sessionStorage` depois da saída voluntária.** Evidência: `apps/sign/js/lib/envio.js` (`IDEM_KEY = 'lottus.sign.idem'`, valor `{fp, idem, t}`); `envio.js` (view) só zera o estado em memória em `onForget`, e nada chama `soltarIdem` em `signOut`/`dropSession`. O conteúdo é um UUID aleatório e o SHA-256 de uma impressão digital (sem PDF, CPF, e-mail ou nome em claro; sem sal, então é testável por quem já conhece todos os campos). Persiste até fechar a aba (máx. 20 h pela regra do cliente). Em computador compartilhado, outro usuário na mesma aba reaproveita a mesma `idem` só se enviar conteúdo idêntico, e o servidor é por dono, então não há colisão entre contas. Recomendação: chamar `soltarIdem()` no `onForget('saida')`.

**B-3. Retenção de `sign_env_idem` depende de `pg_cron` ou de nova criação do mesmo dono.** Evidência: M4 agenda a purga de 48 h só se a extensão existir (bloco `do $c$`, silencioso); a de 24 h roda dentro de `sign_env_create` do mesmo dono. Sem cron, linhas de donos inativos ficam indefinidamente (dados: dono, chave, id do envelope, hash, data; sem PDF nem pessoa legível). Teste local: chaves com 25 h são apagadas na próxima criação do dono; `_sign_env_idem_purge()` apagou a de 49 h. Verificar `pg_extension` e `cron.job` em produção depois de aplicar (NÃO VERIFICADO).

**B-4. `sign_env_signer_cpf` entrega CPF completo de terceiro sem trilha de acesso (P2-14, aguarda Yuri/DPO).** Evidência: dono lê o CPF de qualquer signatário dos próprios envelopes sem registro. IDOR descartado (ver "provado"). Agora é `VOLATILE` (corrige o B-4 da 2.0), mas a trilha segue pendente.

**B-5. Bloqueio de exclusão de usuário por 2 FKs sem `ON DELETE`.** `sign_env_idem.owner -> auth.users` e `envelope_id -> sign_envelopes` (`confdeltype = a`). Sem exploração; `sign_envelopes.owner` já impede apagar usuário com envelope, e nenhuma função apaga envelope (grep). Considerar no desenho do direito de eliminação (LGPD).

**B-6. Índice novo sem `CONCURRENTLY` (P2-23, já aberta).** Trava escritas em `sign_envelopes` durante a construção na migração; contar linhas antes de aplicar.

### Informativo
- `_senv_mask` mostra 6 de 11 dígitos (`***.444.777-**`), como definido no desenho; `sign_env_list`, `sign_env_page` e `sign_env_get` não devolvem CPF em claro (testado; `list`/`page` não têm chave de CPF).
- `_sign_aal_ok()` aprova quem não tem fator MFA verificado (`or not exists(... mfa_factors ... verified)`): é a regra da 1.6, não do Sign Parte 2; com fator verificado e JWT aal1, todas as RPCs novas recusam `aal2_required`.
- `service_role` não tem execute em `sign_env_page` e `sign_env_signer_cpf` no banco local (nas demais tem). No Supabase real os default privileges concedem; conferir em produção após aplicar.
- Chave `sb_publishable_...` em `apps/sign/js/config.js` é publicável por desenho (não é segredo); nenhum segredo em `apps/sign` (`node scripts/check.mjs`: 465 arquivos, 0 erros, 0 avisos).
- `sign_env_public_get` é GET com escrita (`viewed_at`) e `for update` (pré-existente, fora do escopo da Parte 2).

## O que foi provado (evidência, banco local)
- RLS: ligado nas 15 tabelas `sign_*`, incluindo `sign_env_idem`; nenhuma policy; `authenticated`/`anon` não têm SELECT (`permission denied for table sign_envelopes` e `sign_env_idem`).
- Grants (consulta a `has_function_privilege`/`proacl`): helpers `_sign_*`, `_senv_detail_url`, `_sign_env_item`, `_sign_env_idem_purge` só `service_role`, sem `public`; `sign_env_page/list/get/signer_cpf/create` só `authenticated` (anon negado, executado como `anon`: `permission denied for function ...` nas 6 RPCs e nos helpers); `sign_env_public_*` com `public` (intencional, token). Nenhuma função `SECURITY DEFINER` do `public` sem `search_path` (0 linhas).
- IDOR (usuário B com AAL2 sobre dados da usuária A): `sign_env_get` e `sign_env_signer_cpf` = `not_found`; `sign_env_page` com cursor de A devolve vazio; busca `ana` em B devolve 0. Dono lê o CPF próprio (11144477735) pela RPC e a mascarada em `get`.
- Cursor e parâmetros: cursor pela metade `invalid_cursor`; `invalid_status`; limite negativo e 999999999 saturam (1 a 100); `%`, `_`, `\` e 100.000 caracteres em `p_q` tratados como literal/truncados sem erro; `infinity` e `-infinity` sem erro e sem dado de outro dono.
- Portão AAL: com fator verificado e JWT aal1, `page`, `list`, `get`, `signer_cpf`, `create` (inclusive com 16 MB) falham `aal2_required` antes de qualquer custo.
- Idempotência: mesma chave e mesmo corpo = `replayed: true` e mesmo id; corpo diferente (mensagem) = `idem_mismatch`; signatários reordenados em envio não sequencial = replay; outro dono com a mesma chave cria envelope próprio; `idem` inválida (`zzz`, número, array) = `invalid_idem`; sem chave, duas chamadas criam dois envelopes; 4 sessões concorrentes com a mesma chave = 1 envelope (1 `false`, 3 `true`; lock por usuário); 25 h = chave apagada e novo envelope; 49 h = purga a remove. Tabela guarda só `owner, idem, envelope_id, payload_hash, created_at`.
- Validações em `sign_env_create`: `sequential:"maybe"` e `expires_days:"1e9"` com erro tratado (`invalid_sequential`, `invalid_expires`), sem eco do valor; e-mail duplicado `duplicate_signer`; nome com U+202E `invalid_name`; PDF sem `%PDF-` e `pdf_b64` de 15.000.001 `invalid_pdf`; 11 signatários `invalid_signers`; `p` nulo ou array `invalid_name`. HTML no nome, arquivo, mensagem e papel é gravado como texto (a proteção é a saída): e-mails usam `_senv_esc`; assunto não aceita caracteres de controle.
- Órfãos: 0 `sign_env_signers` sem envelope, 0 `sign_env_events` sem envelope, 0 envelopes sem signatário, 0 `sign_env_idem` com dono diferente do envelope.
- Front (`apps/sign/js`): telas novas e a lista montam tudo por DOM (`h`/`setKids`, texto como nó de texto; nenhum `innerHTML` em `envio.js`, `envio-sig.js`, `documentos.js`, `api.js`, `ui.js`). Os 4 usos de `innerHTML`/`insertAdjacentHTML` estão em `assinar.js` e `verificar.js` (pré-existentes), todos com `esc()` que escapa `& < > " '`; `url` vem de `URL.createObjectURL`. `safeHashHref` aceita só `#/...`. Nenhum `console.*`, `eval`, `document.cookie` nas telas novas. `sessionStorage`/`localStorage`: só marcadores de rota, carimbos de reenvio e a chave de idempotência (B-2); o PDF, CPF, e-mail e nome ficam só em memória do módulo (`S`) e os bytes são descartados quando a sessão termina. `next.created_at` volta ao servidor como string, sem `Date`.
- CSP (`apps/sign/_headers`): `script-src 'self'` (sem `unsafe-inline`/`unsafe-eval`), `connect-src` só o projeto Supabase e brasilapi, `frame-ancestors 'none'`, `base-uri 'none'`, HSTS, `no-store` nos HTML; `index.html` sem script nem handler inline. Ressalva (pré-existente): `style-src 'unsafe-inline'` e `img-src data:`.
- Desempenho: ver M-1.

## O que NÃO foi testado
- Produção (advisors do Supabase, `pg_cron`, `pg_get_functiondef` vivo contra o repositório, contagem de remetentes que reprovam ON-1, P2-22).
- Cache frio, PostgREST real (limite de corpo, `statement_timeout`), CPU de pico com 15 MB de PDF em paralelo.
- Reversão em cadeia (`gerar-reversao-p2.sh`) e reaplicação; não reexecutei `t-p2-db.cjs`.
- Navegador real: nenhuma captura por largura nem leitura de `sessionStorage` em execução (leitura estática do código).
- Entrega do e-mail e o fluxo de assinatura do signatário (não existe no repositório, ver A-1).
