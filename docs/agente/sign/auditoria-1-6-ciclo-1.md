# Auditoria de segurança e dados: Sign 1.6 (ciclo 1)

Auditor: [AUDITOR] · Commit auditado: bbd6577 · Data: 2026-11-30 · Modo: somente leitura (código) e escrita só em Postgres local isolado (`SIGN_DB=sign_aud9`, `SIGN_DB_ANTES=sign_aud9_antes`, porta 54350, montado por `scripts/sign-local/reset.sh`). Produção: **não consultada** (ver "Não testado"). Nada foi corrigido. Nenhum segredo, CPF ou CNPJ aparece abaixo (CPF de teste não é citado).

Veredito do auditor: **REPROVAR para fechar a 1.6 como "MFA protege a conta"** (achado A1). A allow-list de nome (C2-12) funciona para os casos da spec, mas tem furos de invisíveis (M2).

## Resumo por severidade
| ID | Sev. | Assunto |
| --- | --- | --- |
| A1 | Alta | `_sign_aal_ok` cobre só 6 RPCs; token aal1 de quem tem MFA ainda lê e escreve em ~20 outras RPCs autenticadas |
| M1 | Média | Fixação de sessão (login CSRF) por link com `#access_token`: só há aviso no caso "recovery com sessão anterior" |
| M2 | Média | Allow-list de nome aceita 141 caracteres Cf (inclui tags U+E0020-E007F), Cn, Co e marcas Mn fora de 0300-036F |
| M3 | Média | Troca de senha e ativação de MFA não são exigidas pelo servidor com a senha atual (reauth só no cliente) |
| B1 | Baixa | Limite de 5 erros do código é só visual e zera com F5; o limite real depende do Auth (não medido) |
| B2 | Baixa | Quem tem token aal1 de conta sem MFA pode ativar o MFA dele e travar o dono |
| B3 | Baixa | `ª º` (indicadores ordinais) passa como nome; `_sign_mask_phone` e `_signature_statement` ficam sem revoke no esquema local |
| I1 | Info | Segredo TOTP vai para a área de transferência no "Copiar"; QR em data URI no `<img>` |

## A1 (Alta): bypass de aal2 nas RPCs não cobertas
Evidência (banco local `sign_aud9`, usuário com fator `verified`, JWT com `aal=aal1`, papel `authenticated`):
- Bloqueadas com `aal2_required` (correto): `sign_me`, `sign_profile_save`, `sign_phone_send`, `sign_phone_verify`, `sign_cert_challenge`, `sign_onboarding_done`. Com `aal2` passam. Usuário sem fator e usuário com fator `unverified` passam em aal1 (correto). `aal` ausente, vazio ou `AAL2` (maiúsculo) com fator verificado: bloqueia (correto, fail-closed).
- **Passam em aal1** (retornaram dado ou chegaram à validação de negócio): `sign_account_save`, `sign_plan_state`, `sign_env_list` (devolveu os envelopes da conta), `sign_env_inbox`, `sign_my_documents`, `sign_contacts_list`, `sign_company_requests`, `sign_otp_delivery`, `sign_env_create` (parou só em `invalid_name` por payload vazio, depois do portão).
- Lista das funções `sign_*` com `auth.uid()` e sem `_sign_aal_ok` (consulta em `pg_proc.prosrc`): sign_account_save, sign_company_decide, sign_company_doc_open, sign_company_docs, sign_company_link, sign_company_requests, sign_company_unlink, sign_contact_delete, sign_contact_save, sign_contacts_list, sign_env_cancel, sign_env_create, sign_env_get, sign_env_list, sign_env_pdf, sign_env_remind, sign_otp_delivery, sign_plan_request, sign_plan_state, sign_root_add. Também sem portão (usam `_sign_me`): `sign_my_documents`, `sign_my_link`, `sign_env_inbox`, `sign_env_my_link`, `sign_messaging_*`.
- Impacto: quem tem só a senha (token aal1) lê documentos, cria e cancela envelopes, vincula empresas, edita contatos e plano, sem o segundo fator. A spec (D5) cita `sign_account_save`, `sign_plan_*`, `sign_env_*` como pendência P1.6-05, mas a lista real é maior (contatos, empresas, documentos, mensagens, raízes). A aba "Segurança" não pode dizer que o MFA protege a conta. A função de borda do certificado (P1.6-02) também segue sem checar `aal`.
- Não provado: `sign_env_create` com payload válido (envio de e-mail a terceiros) em aal1; a evidência é só o portão não existir e `sign_env_list` ter respondido.
- Recomendação (para o desenvolvedor, não aplicada): chamar `_sign_aal_ok()` no início de TODA RPC `authenticated` do Sign (incluindo as de `_sign_me` e `sign_my_*`); acrescentar teste que lista as funções com grant a `authenticated` cujo corpo não contém `_sign_aal_ok` e falha se houver alguma fora de uma lista explícita de exceções. As RPCs por token público (`sign_public_*`, `sign_env_public_*`, `sign_collection_*`) ficam de fora de propósito.

## M1 (Média): fixação de sessão por link
`apps/sign/js/app.js` (`processAuthHash`): qualquer `#access_token=...&refresh_token=...` abre a sessão com `setSessionFrom`. O aviso "Você entrou como x. Não é você?" (`marcarRec('troca')`) só existe quando `type=recovery` **e** havia outra sessão antes. Sem sessão anterior, ou com `type=signup`/outro, a vítima passa a operar na conta do atacante sem aviso (o atacante gera os tokens da própria conta e envia o link). A vítima então preenche nome, CPF e telefone na conta do atacante (onboarding) e o atacante lê. D4 (sem PKCE) aceita o risco para recovery; o furo de `type` diferente de recovery e de "sem sessão anterior" não está coberto. Recomendação: aviso com e-mail da conta em todo link que abra sessão (também sem sessão anterior), ou PKCE. Não testado em navegador (leitura de código).

## M2 (Média): allow-list de nome com invisíveis fora das faixas
`_sign_name_ok` rejeita só as faixas listadas. Teste exaustivo local (`'Ana ' || chr(cp) || 'Souza'`, todos os pontos de código válidos) mostrou aceitos:
- **Cf (formato, invisíveis): 141**, entre eles U+E0001 e **U+E0020-E007F (tags, "ASCII smuggling")**, U+0600-0605, 06DD, 070F, 0890-0891, 08E2, FFF9-FFFB, 110BD, 110CD, 13430-1343F, 1BCA0-1BCA3, 1D173-1D17A.
- **Cn (não atribuídos)** e **Co (uso privado)**: centenas de milhares (ex.: U+0378, U+FFF0, U+E000-F8FF).
- **Mn/Mc/Me** fora de 0300-036F (ex.: U+0483, 0591, E0100-E01EF, 20E3). Parte é a "limitação aceita" para escritas não latinas, mas U+E0100 (seletores de variação) e 20E3 não são.
- Prova de gravação: `sign_profile_save` em aal1 gravou `Davi <U+E0041><U+E0042>Sem Acesso` (length 17, octet_length 23, diferente de `Davi Sem Acesso`). O nome aparece em e-mails e documentos para signatários.
- Dos itens da spec (AC14): rejeitados U+3164, U+2800, U+2061, U+034F, C0, NBSP+espaço+NBSP, `. .`, `1 2`; aceitos `Ana Souza`, `José Maria`, `Maria da Conceição D'Ávila`. OK. Também rejeitados: U+200B/200D/200E, U+FEFF, U+00AD, U+2028, U+3000, U+0085, U+180E, U+FFFC, U+202A, U+061C, U+115F, U+FFA0, U+2000, U+202F.
- Recomendação: acrescentar à lista rejeitada `[؀-؅۝܏࢐࢑࣢￰-￻\U000E0000-\U000E007F\U000E0100-\U000E01EF-]` e verificar categoria Cf/Cn/Co por faixas (o Postgres não expõe categoria; gerar a lista a partir do Unicode). Teste de regressão por varredura (como acima) com a lista de categorias esperada.
- Outros pontos: `_sign_name_ok` é usado em `_sign_profile_apply`, `sign_me.profile_complete` e `sign_onboarding_done` (conferido em `pg_proc`); nomes de signatários e contatos (`sign_env_create`, `sign_contact_save`) **não** passam por ela (fora do escopo, registrar). NFC aplicado (`Sou` + U+0300 + `za` vira `Souza` com ù, aceito). NFKC não é aplicado (`𝕀`, `ａｎａ` e `№` passam). Locale local C.UTF-8; locale de produção não testado.

## M3 (Média): reautenticação só no cliente
`confirmPassword` (api.js) e a tela confirmam a senha atual, mas o `PUT /auth/v1/user` aceita o token sem isso. Quem roubar um token aal2 chama o Auth direto e troca a senha. É conhecido (D1), mas não está registrado como risco. Mitigação no painel do Auth: "Secure password change" (exige login recente/nonce). Não testado em Auth real. Relacionado: a ativação do MFA (`mfa.enroll`) também não pede senha (B2).

## Verificações sem achado (com evidência)
- **Grants e search_path**: `_sign_aal_ok`, `_sign_name_ok`, `_sign_profile_apply` sem privilégio a `anon`/`authenticated` (acl só do dono); chamar `_sign_aal_ok` como `authenticated` e como `anon` dá `permission denied`. As 6 RPCs públicas: `anon` sem execute, `authenticated` com execute, `SECURITY DEFINER`, `search_path=""`, corpo com referências qualificadas. Todas as funções `sign_*`/`_sign*`/`_senv*` do esquema local têm `search_path` vazio.
- **Idempotência**: as duas migrações rodaram uma segunda vez sem erro em `sign_aud9`. `gerar-reversao-1-6.sh` recusa gravar dentro do repositório e gera `create or replace` das 6 funções mais `drop function _sign_aal_ok`; a ordem está correta. Execução da reversão: não testada.
- **IDOR** (usuário sem vínculo contra o envelope e signatário de outro): `sign_env_get`, `sign_env_pdf`, `sign_env_cancel`, `sign_env_remind`, `sign_my_link` devolvem `not_found`. Isso não prova o resto das RPCs `sign_env_*` com 3 usuários e todos os papéis.
- **RLS/tabelas**: as 17 tabelas do Sign no local têm RLS ligado (exceto `profiles`, sem RLS no local) e nenhum privilégio de tabela para `authenticated`/`anon`; leitura só por RPC. O estado de produção dos grants de tabela e de `profiles` não foi verificado.
- **Segredo TOTP/QR e senha (leitura de código)**: `seguranca.js`, `codigo.js`, `campo-senha.js`, `api.js` sem `console.*`, `localStorage` ou `sessionStorage`; QR montado por `<img>` via DOM e `qrSrc` só aceita SVG recodificado; segredo em `<code>` por `textContent`; após verificar, o cartão é redesenhado (segredo e QR saem do DOM), `e.secret`/`e.qr` zerados; senhas limpas por `limpar()`. `sessionStorage` usado só por `senha.js` para marcadores sem segredo. CSP (`_headers`) tem `img-src 'self' data: blob:` e `script-src 'self'`, sem `unsafe-inline` em script. Não confirmado no navegador (varredura do DOM em tempo de execução).
- **Logout others** (`signOutOthers`): `fetch` direto, só 200/204 é sucesso; 401/403 vão a `dropSession`; 404/5xx/rede dão erro, nunca sucesso falso. Comportamento real do `logout?scope=others` não testado.
- **Fail-closed no cliente**: se `mfaLevel` falha, o `afterLogin` chama `sign_me`, que devolve `aal2_required`, e o `classify` leva ao código. `classify` coloca `mfa` antes de `sessao`.

## B1 a B3, I1
- **B1**: `MAX_ERROS`/`BLOQUEIO_S` em `codigo.js` valem só na página (F5 zera). Brute force de 6 dígitos depende do limite do Auth para `mfa/verify`; não medido.
- **B2**: com token aal1 de conta sem MFA, `enroll`+`verify` ativam um fator do atacante, e o dono passa a ser barrado no login (só a equipe remove, P1.6-01). Mitigação: reautenticar/avisar por e-mail; depende do Auth.
- **B3**: `ª º` virou nome válido (indicadores ordinais são alfabéticos). `_sign_mask_phone` e `_signature_statement` estão sem `revoke` no esquema local (acl nula = execute a todos, são funções puras, sem dado). Conferir produção.
- **I1**: o botão "Copiar" põe o segredo na área de transferência do sistema; o segredo some do DOM, mas não da área de transferência. Aviso ao usuário seria suficiente.

## Não testado
- **Produção**: o Supabase MCP não estava disponível nesta sessão; nenhuma consulta de leitura em `rowhslnnlzfbhmzbylbz` foi feita (migrações aplicadas ou não, grants reais, locale, `auth.mfa_factors` real com `status` enum, RLS de `profiles`, assessores de segurança e desempenho). Os alertas de segurança e desempenho do Supabase ficam **pendentes**.
- Auth real: `insufficient_aal`, rate limit de `mfa/verify`, `logout?scope=others`, Secure password change, `totp.qr_code`, `updated_at` do fator. No local, `auth.mfa_factors` é um stub com `status` texto; em produção é enum (o literal `'verified'` deve resolver, não testado).
- Navegador (Playwright, varredura de DOM e storage em tempo de execução, capturas), função de borda do certificado, desempenho dos portões (custo de `auth.mfa_factors` por chamada), execução da reversão, `sign_env_create` com payload válido em aal1.

## Ambiente
Os bancos `sign_aud9` e `sign_aud9_antes` (este sem o aal2) foram recriados e usados só no Postgres local 54350. O servidor local já estava no ar. Nenhum arquivo do repositório foi alterado além deste relatório.
