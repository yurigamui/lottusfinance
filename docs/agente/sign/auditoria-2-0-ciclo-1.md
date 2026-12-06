# Auditoria de dados e segurança, Sign Parte 2, etapa 2.0 (banco), ciclo 1

Data: 02/12/2026. Auditor: `auditor-dados` (somente leitura). Commit auditado: `bfd79f8` (migrações M1 a M6, `20261201120000` a `20261201125000`, não aplicadas).
Ambiente: Postgres local isolado (`sign_aud13` = tudo; `sign_aud13_antes` = até `20261130140000`), esquema exportado de 24/11. Nada foi escrito em produção.
**Supabase MCP: não consultei** (ferramentas indisponíveis nesta sessão). Tudo sobre produção abaixo é inferência do export de 24/11 e fica "não verificado".
Não li `nota-construcao-2-0.md`. CPFs usados são fictícios; nenhum CPF completo foi copiado para este relatório.

## Veredito

Sem achado Crítico nem Alto de segurança no banco. IDOR, escalada, grants, RLS da tabela nova, idempotência, reversão e reaplicação passaram. Há 2 Médios (custo da busca; idempotência só compara o PDF), 7 Baixos e pendências que bloqueiam a aplicação em produção (P2-22, P2-14, conferir definições vivas). Pode seguir ao verificador; produção continua dependendo do OK do Yuri.

## Achados

### Médio

**M-1. Busca e totais de `sign_env_page` custam O(envelopes do dono), duas vezes, sem teto (DoS por trabalho).**
- Evidência: dono sintético com 20.000 envelopes x 3 signatários (PDF 20 KB, `analyze` feito). 1ª página sem busca: 415 ms. Com `p_q` que não acha nada: 3,76 s; `p_q` de signatário: 1,76 s; página 2 (sem total/counts): 10 ms. Cerca de 190 µs por envelope, linear. A busca roda `_sign_norm_q` (normalize, translate, regexp) no nome do documento e em cada "nome + e-mail" de signatário, uma vez no CTE `k` (que não para no limite quando poucos casam) e outra no cálculo de `total`.
- Alcance: só o dono atinge o próprio volume (30 criações/24 h; cota do plano; conta `exempt` sem cota chega a ~11 mil/ano). Perto de 40 mil envelopes passa de 8 s (timeout usual do Supabase para `authenticated`, não verificado) e vira erro; pedidos paralelos da mesma conta consomem CPU do banco compartilhado. Sem rate limit.
- Recomendação: texto de busca normalizado gravado na criação (coluna/índice, `pg_trgm` só se medido), ou teto de varredura; calcular `total` só quando pedido.
- `sign_env_list()` continua sem limite: 20.000 envelopes = 20 MB de JSON em 1,9 s (pré-existente; o item novo tem mais chaves). Migrar o front 2.1 para `sign_env_page` e limitar/descontinuar a `list`.

**M-2. `idem_mismatch` compara só o SHA-256 do PDF (integridade).**
- Evidência: mesmo dono, mesmo `idem`, mesmo PDF, mas `signers` diferente (inclusive `[]`) e `name` diferente: devolve o envelope antigo com `replayed: true` sem validar o resto do corpo. Reuso acidental de chave por bug de cliente faz o remetente achar que enviou aos novos signatários; ninguém é notificado.
- Recomendação: guardar na tabela um hash do corpo canônico (nome, signatários normalizados, `sequential`, `expires_days`) e comparar tudo, ou fixar por contrato que o front gera `idem` novo por envio e nunca o reaproveita.

### Baixo

**B-1. Validação sem teto antes do custo.** O nome do signatário passa por `_sign_text_safe` (regex de ~1.300 faixas) antes de qualquer limite de tamanho: nome de 5 MB custou 0,93 s com o lock do usuário seguro. O nome do documento está correto (`char_length` antes; 5 MB = `invalid_name` em 68 ms). Corrigir com `char_length(x->>'name') <= 140` antes de `_sign_signer_name_ok`.

**B-2. Replay decodifica base64 sem teto.** O limite de 14.500.000 vem depois do bloco de idempotência; no replay o `decode` roda sobre o que vier. Mover a checagem de tamanho para antes.

**B-3. Retenção de `sign_env_idem` depende do pg_cron ou de nova criação do mesmo dono.** A regra de 24 h só roda no `sign_env_create` do próprio dono; a rede de 48 h só existe se `pg_cron` existir (o `cron.schedule` é condicional e silencioso). Sem cron, linhas de donos inativos ficam indefinidamente (owner, idem, envelope_id, data: pseudonimizado, sem PDF nem pessoa). Verificar `pg_extension` em produção e `cron.job` depois de aplicar.

**B-4. `sign_env_signer_cpf` é `STABLE`.** STABLE fica acessível por GET no PostgREST e a resposta é CPF completo de terceiro. Preferir `VOLATILE` (só POST); a trilha de acesso (P2-14) exigirá escrita de qualquer forma. Hoje não há rate limit nem registro: o dono lê o CPF de todos os signatários dos seus envelopes sem rastro.

**B-5. Portões inconsistentes.** `sign_env_get` não checa `auth.uid() is null` nem `_sign_me()`; as outras três checam. Sem exploração (anon sem grant; usuário não confirmado recebe `not_found`), mas o erro difere entre RPCs. Padronizar.

**B-6. Erros nativos ecoam a entrada.** `expires_days:"abc"` e `sequential:"zzz"` geram `22P02 invalid input syntax ... "abc"` ao cliente (pré-existente; só devolve o que o próprio chamador enviou, nunca CPF). Tratar e devolver `invalid_input`.

**B-7. Texto livre do signatário anônimo no e-mail de recusa (pré-existente, copiado na M6).** O motivo (até 500 caracteres) vai num e-mail com a marca Lottus ao dono. Está escapado por `_senv_esc` e não entra no corpo de texto puro, mas pode conter URL ou instrução enganosa. Rotular como "mensagem do signatário". Os links da M6 são constantes (`_senv_detail_url(uuid)`, uuid tipado) e o assunto vai em JSON do Postmark, não em cabeçalho SMTP bruto.

### Informativo

- `_senv_mask` mostra 6 de 11 dígitos (`***.456.789-**`), como definido no desenho.
- Lock `pg_advisory_xact_lock(hashtextextended('sign_env_create:'||uid,0))`: por usuário, mesmo padrão de `cpf_guard:` e `sign_cert_challenge:`; `signature_evidence` usa `hashtext` de 32 bits, outro espaço. Sem `lock_timeout`: quem espera fica até o `statement_timeout`.
- FKs de `sign_env_idem` (`owner`, `envelope_id`) sem `ON DELETE`: não criam bloqueio novo, pois `sign_envelopes.owner` já impede apagar usuário com envelope e nenhuma função apaga `sign_envelopes` (grep).

## Pendências abertas (não são achados novos)

- **P2-22 (Alta, bloqueia aplicação):** ON-1 recusa `profile_incomplete`; não contei em produção quantos donos/envelopes reprovam `_sign_profile_complete`. Aplicar sem isso pode barrar remetentes ativos.
- **P2-14:** trilha de acesso ao CPF completo (ver B-4).
- **P2-18 / definições vivas:** a M6 copia as duas RPCs públicas do export de 24/11. Antes de aplicar, comparar `pg_get_functiondef` vivo de `sign_env_public_decline`, `sign_env_public_submit`, `sign_env_create`, `sign_env_list`, `sign_env_get` com o repositório (não fiz; sem MCP).
- **`mapa-de-vinculos.md`:** cobre `sign_env_page`, `sign_env_signer_cpf` e `sign_env_create` com `idem` (linhas 48 a 50), mas não cita a tabela `sign_env_idem`, `_sign_env_idem_purge`, o agendamento `lottus-sign-env-idem-purge`, os 8 helpers `_` novos, a mudança de contrato de `sign_env_get` (CPF agora mascarado) nem o novo `email_not_confirmed` em `sign_env_list`. Atualizar (regras 6 e 14).
- Chamadores de `sign_env_get` fora do repositório: não verificado. No repositório só `apps/sign` (`documentos.js`, `status.js`, `api.js`, `construcao.js`), e nenhum lê `signers[].cpf` do `get`.

## O que foi provado (evidência)

Banco `sign_aud13`, papéis `authenticated`/`anon` por `set role` e `request.jwt.claims`.

1. **IDOR e escalada (4 usuários, signatário que também é dono).** Ana (dona de E1 com Bruno e Carla) e Bruno (dono de E2 com Ana de signatária): Bruno `sign_env_get(E1)` = `not_found`; Bruno `sign_env_signer_cpf` do signatário dele em E1 = `not_found`; Ana idem em E2 = `not_found`; `list` e `page` só mostram os do próprio dono. Cursor com data futura e uuid máximo, `infinity`, `-infinity` e uuid aleatório: nenhum item de outro dono (a consulta sempre filtra `owner = auth.uid()`).
2. **E-mail não confirmado:** `page`, `list`, `signer_cpf`, `create` = `email_not_confirmed`; `get` = `not_found`.
3. **anon:** `permission denied` em `sign_env_page/list/get/signer_cpf/create`, `_sign_env_item`, `_sign_env_idem_purge`, `_sign_profile_complete` e na tabela `sign_env_idem`; `sign_env_public_get` segue acessível (`link_invalid`).
4. **authenticated:** `permission denied` em `_sign_env_item`, `_sign_env_idem_purge`, `_sign_profile_complete`, `_sign_norm_q` e `select` em `sign_env_idem`.
5. **aal1 com fator verificado:** as 5 RPCs dão `aal2_required`; com aal2 o portão passa (o erro seguinte é outro).
6. **Diff de `pg_proc` (prosecdef, proconfig, proacl, volatilidade) antes x depois:** 10 funções novas, nenhuma função existente com ACL alterada. As 8 internas só com `postgres` e `service_role`; `sign_env_page` e `sign_env_signer_cpf` só `postgres` e `authenticated`. `sign_env_public_decline` e `sign_env_public_submit` mantêm `=X`, `anon` e `authenticated`, idênticos antes e depois. Todas as novas têm `search_path=""` (a `page` também `plan_cache_mode=force_custom_plan`). DEFINER: `_sign_env_item`, `_sign_env_idem_purge`, `_sign_profile_complete`, `sign_env_page`, `sign_env_signer_cpf`; as demais internas são INVOKER e puras. Tabelas: única mudança é `sign_env_idem` (RLS ligado, sem policy, sem grant a anon/authenticated). Funções com `app.html#/doc` restantes: 0. Obs.: o ambiente local não replica os default privileges do Supabase, então o `revoke` explícito foi lido no código e a ACL local confirma o resultado.
7. **Diff de corpos:** `sign_env_public_decline` e `sign_env_public_submit` mudam só o literal do link (uma linha cada); o e-mail de conclusão não mudou. `sign_env_create`, `sign_env_list` e `sign_env_get` diferem só no que os cabeçalhos da M3 e da M5 descrevem.
8. **Idempotência.** Mesmo `idem` e PDF: `replayed=false` e depois `true`, uma linha. Mesmo `idem` em outro dono: cada um cria o seu (PK `(owner, idem)`), sem vazamento. PDF diferente: `idem_mismatch`. `idem` inválido (`xx`, com espaço, número, objeto JSON): `invalid_idem`. TTL: linha de 25 h foi apagada e a mesma chave criou envelope novo. Concorrência: sessão A segurando a transação com um `idem`; sessão B (mesmo usuário e `idem`) esperou ~2 s e devolveu `replayed=true`; uma só linha.
9. **p_limit e p_q hostis.** `p_limit` 0, -5, null e 2147483647 viram 1, 1, 50 e máx. 100. `p_q` com `%`, `_`, `\`, `'; drop table x;--`, `(a+)+$`, espaços e 100 mil caracteres: sem erro e 0 resultados (curingas escapados; só `\s+` linear sobre a entrada, cortada em 100). `p_q` com CPF completo: 0 (a busca só olha nome e e-mail). `p_status` hostil: `invalid_status`. Cursor com só metade: `invalid_cursor`.
10. **CPF em erros.** `invalid_signer` e `duplicate_signer` devolvem só a posição em `DETAIL`; nenhum CPF em mensagem, detalhe ou contexto. `signers` não array, `[1]`, `[null]`: `invalid_signers` e `invalid_signer`.
11. **Reversão em cadeia.** Arquivos gerados por `gerar-reversao-p2.sh` a partir do "antes" (fora do repositório) e `reversao-p2-tudo.sql` aplicado sobre uma cópia do "depois": `pg_proc` (md5 do código, ACL, config, volatilidade) idêntico ao "antes", índice `sign_envelopes_owner_idx` de volta, `sign_env_idem` removida. As chaves de idempotência do momento se perdem (declarado).
12. **Reaplicação.** M1 a M6 três vezes em `--single-transaction` sobre a cópia revertida: sem erro, estado idêntico ao "depois".
13. **Índices e FKs.** `sign_env_idem` tem PK `(owner, idem)`, índice da FK `envelope_id` e índice de purga em `created_at`; o `owner` é coberto pelo prefixo da PK. `sign_envelopes_owner_created_id_idx` substitui `owner_idx`.

## O que NÃO foi testado

- Produção inteira (sem MCP): definições vivas, contagem P2-22, `pg_cron`/`pg_trgm`, `datcollate`, advisors de segurança e desempenho.
- GoTrue e PostgREST reais: timeout de `authenticated`, limite de corpo, GET x POST em STABLE, cache. Confirmação de e-mail e `aal` foram simulados por stub e por claim.
- Starvation e deadlock do lock sob carga (testei um par de sessões); várias contas em paralelo.
- E-mail real (Postmark) e renderização; avaliei só código, links e diff de corpo.
- Fluxo público completo após a M6 (assinar, recusar, concluir) neste ciclo: só diff de corpo e ACL.
- `EXPLAIN` e 10 mil exatos: medi 20 mil por tempo de relógio; o construtor declara 1.000 e 10.000 (`t-p2-db.cjs`, não reexecutei).
- Colisão real de `hashtextextended` entre usuários.
- Qualquer função de outras plataformas (Partners, Wealth, Admin).

## Estado deixado no ambiente local

`sign_aud13` e `sign_aud13_antes` ficaram no Postgres local (o primeiro com 20 mil envelopes sintéticos; recriar com `reset.sh` antes de reutilizar). `sign_aud13_rev` foi apagado. Nenhum arquivo do repositório foi alterado além deste relatório.
