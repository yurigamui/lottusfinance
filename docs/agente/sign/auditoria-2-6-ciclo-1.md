# Auditoria de dados e segurança: Sign 2.6 (lembrar, cancelar, copiar link) + C2 da 2.2, ciclo 1

Auditor, 03/12/2026. Somente leitura sobre o repositório; migrações aplicadas apenas no Postgres local (127.0.0.1:54350, bancos aud26_x1 e aud26_x1_antes, já apagados). Nada em produção, nada comitado, código não editado. `git status` limpo ao final (as evidências 1-3/1-4/1-5 não foram regeneradas).
Escopo: `supabase/migrations/20261203120000_sign_2_6_acoes.sql` (M7), `sign_env_cancel` e `sign_env_my_link` (20261130140000), edições de M2/M3/M5, front de 2.6 (`apps/sign/js/lib/detalhe-acoes.js`, `views/detalhe-acoes.js`, `lib/api.js`, `_headers`).

## Veredito
Sem achado crítico ou alto. Isolamento entre donos, portão aal2, grants, search_path, SECURITY DEFINER, corrida do lembrete e reversão em cadeia passaram. Há 2 achados médios (inversão da ordem de travas com a assinatura; abuso/volume de e-mails a terceiros sem teto global) e 6 baixos. Nenhum bloqueia a seção; recomendo corrigir M-1 junto com a próxima migração.

## O que foi provado (local)
- IDOR: B (signatário do envelope de A) e A (dono, em signer de outro dono) recebem `not_found` em `sign_env_remind`, `sign_env_cancel`, `sign_env_my_link`, com a mesma exceção e mesma linha de código que um UUID inexistente. Nenhuma diferença de mensagem ou de caminho.
- aal2: com fator TOTP verificado e JWT aal1, as três RPCs devolvem `aal2_required` antes do `not_found` e antes de qualquer e-mail (mesmo com UUID aleatório). Sem fator verificado o portão passa (regra da Parte 1, por desenho).
- Grants: `anon` sem execute em remind/cancel/my_link (`permission denied`); `authenticated` com execute; `_senv_notify`, `_senv_event`, `_send_email`, `_sign_text_safe` sem execute para anon, authenticated e public (só dono; nem service_role chama, mais estrito que o pedido). Todas SECURITY DEFINER com `search_path=""`.
- Corrida do lembrete (M7): 8 chamadas em 8 conexões distintas: 1 e-mail, 1 evento `reminder_sent`, 7 `too_soon`. Fronteira: 5h59m59s recusa, 6h01s envia. `notified_at` preservado em lembrete (convite guardado); `not_your_turn` quando `notified_at` é nulo; `not_open` em expirado.
- Cancelar: tokens dos pendentes zerados; e-mail de cancelamento só a pendentes com `notified_at`; 2ª chamada `not_open`; lembrete e `my_link` após cancelar `not_open`. `my_link`: só o signatário (e-mail confirmado) obtém o token, formato `env_` + 64 hex, rotaciona o hash (o anterior morre), `not_open` se expirado, cancelado ou fora da vez.
- A-1: `sign_env_get` sem `owner_name`/`owner_email`; eventos só com `{kind, at, signer}`; `sign_env_list` e `sign_env_page` sem owner/ip/hash. A-3: get/list/page VOLATILE. A-2: TAB, LF, RLO, bidi isolate, ZWSP/ZWJ removidos; NFC aplicado (`café` decomposto vira composto); vazio vira `documento.pdf`; corte em 200.
- Vazamento: nenhum token em `sign_env_events`, `email_log` (assunto, meta, erro). Token só no corpo do e-mail (o stub `net.http_calls`). Zero órfãos em signers/events.
- Reversão em cadeia: gerada de um banco ANTES (até 20261130140000) e aplicada `reversao-p2-tudo.sql` (M7 a M1) no banco completo: as definições de TODAS as funções do schema public ficaram idênticas (md5 por função) ao banco ANTES.
- Front: nenhum `innerHTML`, storage, `console` em `detalhe-acoes.js`, `views/detalhe-acoes.js`, `detalhe.js`, `api.js` (nos trechos de 2.6). Token validado por `TOKEN_RE`, em variável local, campo da cópia manual limpo ao fechar. CSP (`script-src 'self'`, sem inline script) e `Referrer-Policy: no-referrer` presentes.

## Achados

### Médios
**M-1. Inversão da ordem de travas: deadlock com a assinatura/recusa e com o cancelamento (M7 não resolve).**
`sign_env_public_submit` e `sign_env_public_decline` travam signatário e depois envelope. `sign_env_remind` (M7), `sign_env_cancel` e `sign_env_my_link` travam o envelope e depois o signatário. Evidência: sessão 1 com `select ... from sign_env_signers where id=<S> for update` e depois `... sign_envelopes ... for update`; em paralelo `sign_env_cancel` (e, em outro teste, `sign_env_remind` da M7): `ERROR: deadlock detected` (processo da sessão que imita a assinatura foi a vítima). Na prática a janela é curta, mas a vítima pode ser a assinatura real (erro 40P01 genérico para o signatário). Corrigir: padronizar a ordem (envelope primeiro) em `sign_env_public_submit`/`decline` numa migração futura, ou travar o signatário primeiro nas três novas. Detecção do Postgres evita travamento eterno; o dano é um erro a retentar.

**M-2. Abuso: lembretes e e-mails a terceiros sem teto por destinatário ou por dono.**
O limite é só 6 h por signatário em cada envelope. Um dono pode criar até 30 envelopes/24 h com o mesmo e-mail de destino (duplicata só é barrada dentro do mesmo envelope), e cada um aceita 4 lembretes/dia durante até 90 dias; a mensagem (até 1000 caracteres) e o nome do documento são livres. Estimativa por dono: até cerca de 120 lembretes + 30 convites por dia ao mesmo endereço, sem opt-out. Além disso, `sign_env_remind` e `sign_env_cancel` não revalidam `identity_required`, plano ou conta suspensa (só `sign_env_create` valida). Risco LGPD e de reputação do remetente Postmark. Sugestão: teto por destinatário/24 h (global, na `_senv_notify`), revalidar identidade/plano no lembrete, link de descadastro/denúncia. Decisão de produto: levar ao Yuri.

### Baixos
**B-1. `sign_env_my_link` lê o signatário antes de travar o envelope (TOCTOU).** Reproduzido: sessão trava o envelope, `my_link` espera, a outra marca o signatário como `signed` e confirma; `my_link` retorna token e grava `token_hash` num signatário já `signed` (resultado: `signed|has_token=t`). O `remind` da M7 já relê; `my_link` ficou de fora. Impacto baixo (o submit recusa com `already_signed`), mas deixa credencial viva em linha concluída. Corrigir: reler `s` com `for update` após a trava, como no remind.

**B-2. `sign_env_cancel` aceita envelope `open` já expirado e envia e-mails de cancelamento** ("Você não precisa mais assinar") sobre prazo já vencido; `remind` e `my_link` recusam o mesmo estado com `not_open`. Inconsistência; decida a regra (recomendo recusar ou não notificar).

**B-3. `sign_env_my_link` e `sign_env_remind` não deixam evento na cadeia de evidência e zeram `attempts`.** Cada emissão de token rotaciona o hash e invalida o link do e-mail sem rastro (`sign_env_events` só tem `reminder_sent` para lembrete). Também zeram o contador de 5 tentativas de CPF: quem controla a caixa de e-mail do signatário, ou o dono, reinicia o limite. Sugestão: evento `link_issued` (sem token) e não zerar `attempts` em `my_link`.

**B-4. Lacuna funcional documentada: `assinar.js` não aceita tokens `env_`.** Ele chama `sign_public_get`/`sign_collection_get` (fundos), então o link copiado e o link do e-mail de lembrete caem em "Link indisponível" até a 3.1. A cópia ainda invalida o link anterior. O front monta o link com `location.origin` e o e-mail usa o domínio fixo; em prévia/staging a origem diverge. Registrar como dependência da 3.1 antes de liberar a 2.6 ao público.

**B-5. A-3 incompleto: outras RPCs de leitura com dados pessoais continuam STABLE e acessíveis por GET no PostgREST:** `sign_env_pdf` (PDF inteiro), `sign_env_inbox`, `sign_my_documents`, `sign_contacts_list` (CPF completo), `sign_me`; anon STABLE com token na URL: `sign_public_get`, `sign_collection_get`, `verify_envelope`, `verify_envelope_pdf`, `verify_collection`, `verify_collection_pdf`. Fora do escopo da 2.6, mas é a mesma classe do A-3. Sugestão: VOLATILE nas autenticadas.

**B-6. A-2 remove marcas combinantes não componíveis e NBSP em vez de converter em espaço.** `हिन्दी.pdf` vira `हनद.pdf`; `a<NBSP>b.pdf` vira `ab.pdf` (palavras coladas). Corrompe nomes em escritas indicas e nomes com NBSP. Sugestão: converter Zs em espaço comum e preservar marcas (Mn/Mc) em filename, ou recusar com mensagem.

### Informativos (LGPD e hábito)
- I-1. O evento `sent`/`reminder_sent` grava o e-mail do signatário em `meta` dentro da cadeia com hash (não apagável sem quebrar a cadeia). Cada lembrete soma uma linha. Registrar na política de retenção/anonimização (pendência P2-14 já existente).
- I-2. Signatários que já assinaram não recebem aviso de cancelamento (só pendentes notificados). Decisão de produto/jurídico.
- I-3. O token fica na área de transferência do sistema após copiar (inerente; o texto do toast já avisa que é pessoal). `_sha256` (pura) tem execute para anon/public; inofensivo.
- I-4. Não testado: PostgREST/Auth e MFA reais, Postgres do Supabase (M7 e edições de M2/M3/M5 só rodaram no local com stubs), e-mail real, `net` real (corpo da requisição na fila do pg_net contém o token até o envio), Safari/Firefox clipboard.

## Evidência de execução
Scripts de apoio ficaram só no scratchpad (`/tmp/claude-0/s`), fora do repositório. Bancos locais criados com `scripts/sign-local/reset.sh` (modos `depois`, `antes2`) e removidos ao final.
