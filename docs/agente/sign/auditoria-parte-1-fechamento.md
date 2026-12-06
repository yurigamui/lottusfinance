# Auditoria de dados e segurança: fechamento da Parte 1 do Lottus Sign

Auditor: [AUDITOR] · Commit: 0be2e12 · Data: 2026-12-01 · Modo: leitura do código e escrita só em Postgres local isolado (porta 54350). Bancos: `sign_aud11` (tudo aplicado do zero), `sign_aud11_antes` (até 20261129 + as 3 últimas), `sign_aud11_zero` (esquema puro, sem migração, + as 7), `sign_aud11_rev` (cadeia de reversão), `sign_aud11_vol` (volume). **Produção: não consultada** (o Supabase MCP não está disponível nesta sessão; não rodei nenhuma consulta no projeto rowhslnnlzfbhmzbylbz). Nada foi corrigido. Sem CPF, CNPJ ou segredo neste relatório. Não li `nota-construcao-*.md`.

## Veredito
**A Parte 1 NÃO está pronta para aplicar a 20261130140000 em produção**: o achado A1 (PD-11) continua aberto e a mitigação do ciclo 3 no Admin vira um beco sem saída (A1 abaixo). O restante do servidor local está sólido: RLS, grants, search_path, idempotência, reversão em cadeia e volume passaram sem achado grave. Os 3 itens do ciclo 3 (ordem de reversão, revoke de `_email_funder`, teste do portão) estão **corrigidos no local**, com ressalvas menores (A3, B1).

## Resumo
| ID | Sev. | Assunto |
| --- | --- | --- |
| A1 | Alta (bloqueia aplicar a 140000) | PD-11 aberto; o "Entrar de novo" do Admin não leva a lugar nenhum quando `require_mfa` é falso (laço) |
| M1 | Média | `sign_root_add` no Admin engole `aal2_required` e mostra "Certificado inválido" |
| M2 | Média | 140000 aplicada sem a 130000 passa sem erro e derruba todas as RPCs (sem pré-condição) |
| B1 | Baixa | Proteção de ordem da reversão só existe no arquivo gerado; um `drop function _sign_aal_ok()` manual ainda derruba tudo |
| B2 | Baixa | LGPD: `sign_outbox` e `sign_otps` guardam telefone/e-mail para sempre; `sign_outbox.user_id` sem FK; `sign_envelopes.owner` sem política de apagamento |
| B3 | Baixa | LGPD: `sign_env_get` e `sign_contacts_list` devolvem CPF completo de terceiros; `cpf_in_use`/`phone_in_use` são oráculo de existência |
| B4 | Baixa | Duplicidade residual: `sign_accounts.name/doc` (E-02, A14-B4), `sign_identity.phone` x `profiles.phone`, `cert_subject` + `cert_cpf` |
| B5 | Baixa | Reversão em cadeia não é "idêntica": sobram CHECK `NOT VALID`, um índice, 2 colunas e o `revoke` de `_email_funder` (documentado) |
| I1 | Info | Itens que só produção responde (lista em "Não testado") |
| I2 | Info | Alterações em `docs/agente/sign/evidencias-1-3/1-4/1-5` no working tree não são minhas |

## Ciclo 3 da 1.6: o que foi verificado
| Item | Situação | Evidência |
| --- | --- | --- |
| N2 ordem de aplicação/reversão | **Corrigido (local)** | Cabeçalhos de 130000 e 140000 trazem "ORDEM DE APLICAÇÃO" e "ORDEM DE REVERSÃO". O arquivo de reversão da 130000 (gerado por `gerar-reversao-1-6.sh`) levanta `recusado: ainda há RPCs que chamam _sign_aal_ok` e não altera nada. Rodei `t-seg-db.cjs`: **110/110**, incluindo a recusa, "o Sign continua de pé" e a ordem certa (140000, depois 130000). Cadeia completa que montei à mão: reverter 1.6b, 1.6, c2-1.2, c2-1.3, 1.3, 1.5, 1.4 em ordem inversa não deu erro (ver B5 para o resíduo). Ressalvas: B1 e M2. |
| `_email_funder` revogada | **Corrigido (local)** | No esquema local o ACL era `{postgres, authenticated, service_role}`; depois da 140000 `anon`, `authenticated` e `public` não executam (`has_function_privilege` e `aclexplode` conferidos). Os únicos chamadores no banco são `_send_email` e `_call_function`, `SECURITY DEFINER` do dono `postgres` (seguem funcionando). Nenhum chamador em `apps/` nem `supabase/functions/`. Em produção o dono das duas funções e quem as chama com papel `authenticated` não foram conferidos (I1). |
| Teste que falha com `_*` + grant `authenticated` | **Provado por mutação** | Copiei o repositório para a pasta temporária, acrescentei `grant execute on function public._sign_name_norm(text) to authenticated;` ao fim da 140000 e rodei `t-seg-db.cjs` na cópia: `109 de 110, 1 FALHARAM`, a falha é "nenhuma função interna (_*) com grant a authenticated fora da lista fechada" apontando `_sign_name_norm(text)`. A cópia foi apagada; o repositório não foi tocado. O teste cobre o esquema local exportado, não o de produção. A lista aberta hoje: 6 funções puras (`_cnpj_ok`, `_email_html`, `_html_escape`, `_sha256`, `_sign_mask_phone`, `_signature_statement`), conferidas por ACL; o teste a trata como lista fechada. |
| Admin `aal2_required` (core.js, app.js) | **Parcial: ver A1 e M1** | `core.js:22` mapeia o código para texto em PT-BR (ok). `app.js:609` troca o "derrubar em silêncio" por aviso + botão. Não executado em navegador (só leitura do código e o `t-admin-aal.cjs`, que testa texto e regex, não o fluxo). |

## Achados abertos de `auditoria-1-6-ciclo-2.md`
| Ciclo 2 | Situação agora |
| --- | --- |
| N1 (PD-11) | **Aberto.** Ver A1: o ciclo 3 só mudou o texto; a condição (consultar `require_mfa` e decidir) segue pendente. |
| N2 | Corrigido (acima). |
| N3 (clipboard) | Fora do escopo de dados; não retestado (exige navegador). Texto passou a "tentamos limpar" segundo `decisoes.md`; não verifiquei em navegador. |
| N4 (alcance "a cada entrada") | Sem mudança no servidor. Continua válido: só RPCs do Sign exigem aal2. |
| N5 (Unicode) | Sem mudança no servidor (migração `_sign_name_ok` inalterada desde 20261130120000). Não retestei a varredura. |
| N6 (cobertura / flaky) | Continua: a lista é do esquema local. Hoje `t-seg-db` passou 110/110 (1 execução de verificação, mais 1 com a mutação), sem flaky. O "µs" medido pelo teste sai idêntico (150,0) nos três casos: o instrumento é grosseiro (ver "Desempenho"). |

## A1 (Alta): PD-11 aberto e o Admin cai em laço
- Fatos: `apps/admin/js/app.js:344` só abre a etapa do código quando `me.require_mfa && aal.currentLevel !== 'aal2'`. O ciclo 3 não mexeu nisso (de propósito: "A política require_mfa NÃO muda"). `app.js:609-614` mostra, para `aal2_required`, o texto de `core.js:22` ("Saia e entre de novo, digitando o código de 6 números do aplicativo autenticador") e o botão "Entrar de novo", que chama `signOut()`.
- Problema: para quem tem fator `verified` e o Admin com `require_mfa = false`, o novo login por senha volta a dar aal1, `afterPassword` não pede o código, a aba Mensageria falha de novo com o mesmo aviso. O texto promete um campo de código que a tela de entrada do Admin nunca mostra. É beco sem saída (regra 5). Afeta só quem é da equipe, tem fator verificado e abre `#/mensageria`; ao salvar, o erro sai em toast com o mesmo texto e sem botão.
- Prova: leitura do código (`app.js:340-346`, `609-614`) e consulta ao banco local mostrando que as 5 RPCs usadas por `mensageria.js` (`sign_messaging_get`, `sign_messaging_save`, `sign_roots_list`, `sign_root_add`, `sign_root_toggle`) estão entre as 28 com portão. Não testei em navegador nem com Auth real.
- `bo_sign_plan_save` (`apps/admin/js/planos.js:175`) não existe no esquema local exportado: não foi possível ver se ele toca `sign_*` nem se tem portão (I1).
- Recomendação (não aplicada): decidir uma das duas saídas já descritas em PD-11: (a) Admin pede o código quando existir fator verificado (não só quando `require_mfa`), ou (b) `sign_messaging_*` e `sign_root_*` ficam fora do portão com `is_staff()` como única política (exceção documentada). Antes disso, consultar `backoffice_settings.require_mfa` em produção.

## M1 (Média): `sign_root_add` esconde `aal2_required`
`apps/admin/js/mensageria.js:57` captura qualquer erro de `sign_root_add` e escreve "Certificado inválido. Cole o PEM completo." O teste `t-admin-aal.cjs` afirma que "a tradução vale para salvar, raízes e ligar/desligar", mas só conta ocorrências de `B.message(` (>= 2); `sign_root_add` não usa `B.message`. Quem está em aal1 com fator verificado vê "certificado inválido" mesmo com PEM correto. Recomendação: usar `B.message(x)` quando o erro não for de formato do PEM.

## M2 (Média): 140000 sem pré-condição da 130000
Reproduzido: banco "até 20261130120000" (sem `_sign_aal_ok`), `psql -f 20261130140000_sign_aal2_demais.sql` termina sem erro (plpgsql não valida o corpo) e a primeira chamada de `sign_env_list` falha com `function public._sign_aal_ok() does not exist` (queda total do Sign, também para quem não tem MFA). O cabeçalho só avisa por texto. O Supabase aplica em ordem de nome, mas uma aplicação manual/individual (por exemplo uma migração por vez no MCP) pode inverter. Recomendação: no topo da 140000, `do $$ begin if to_regprocedure('public._sign_aal_ok()') is null then raise exception 'aplique a 20261130130000 antes'; end if; end $$;`. (Aplicar a 140000 localmente sem `check_function_bodies=off` também falha em `sign_company_doc_open` por falta da tabela `fund_documents` no esquema local; em produção ela existe. É lacuna do ambiente, não da migração.)

## B1 (Baixa): proteção de reversão só no arquivo gerado
O guarda ("recusado: ainda há RPCs...") está no arquivo gerado por `gerar-reversao-1-6.sh`, não nas migrações. Quem rodar `drop function public._sign_aal_ok()` à mão, ou uma reversão gerada com versão antiga do script, derruba as 28 RPCs. Mitigação: o cabeçalho avisa; manter a regra "só reverter por arquivo gerado".

## B2 (Baixa): retenção e apagamento (LGPD)
- `sign_outbox` (destino = telefone/e-mail) e `sign_otps` (destino, hash do código) não têm purga de linha: `_sign_outbox_purge` só remove a chave `code` depois de 15 min; nada apaga as linhas. Prova: nenhuma função em `public` contém `delete from public.sign_otps` ou `...sign_outbox`. No volume local, 40 mil linhas de outbox permanecem.
- `sign_outbox.user_id` não tem FK: ao apagar um usuário, os telefones/e-mails ficam órfãos. As demais tabelas de dados pessoais do Sign têm `ON DELETE CASCADE` (`sign_identity`, `sign_accounts`, `sign_contacts`, `sign_otps`, `sign_cert_challenges`, `sign_cpf_attempts`, `sign_company_links`).
- `sign_envelopes.owner`, `sign_env_signers.envelope_id` e `sign_env_events.*` são `NO ACTION`: apagar o usuário dono de envelope falha. Pode ser intencional (evidência de assinatura), mas não há política de retenção/anonimização escrita. Decisão jurídica do Yuri (LGPD), não técnica.
- Boa notícia verificada: o código OTP some do outbox em até 15 min (gatilho `sign_outbox_scrub` no update e purga); `sign_otps` guarda só hash salgado com `user_id` e `otp_id`; não há `raise notice/log` nas 7 migrações; `sign_me` mascara o `cert_subject` com `_sign_mask_cpf_text`.
- O agendamento `cron` da purga (1.3) **não foi testado**: o Postgres local não tem pg_cron; o bloco é condicional.

## B3 (Baixa): minimização e oráculos
- `sign_env_get` (dono do envelope) devolve o CPF completo de cada signatário, mais IP e user-agent dos eventos. `sign_contacts_list` também devolve `cpf`. O dono digitou esses CPFs, então não é vazamento para terceiros, mas é CPF de terceiros em JSON a cada leitura. Recomendação: mascarar no servidor onde a tela não precisa do número inteiro. (`sign_env_list` não devolve CPF; `sign_env_inbox` também não. Não são mudanças da Parte 1; já existiam.)
- `sign_profile_save` devolve `cpf_in_use` e a verificação por WhatsApp devolve `phone_in_use`: confirmam que um CPF/telefone já existe no Sign. Limite de 5 tentativas por hora por usuário (`sign_cpf_attempts`, testado), mas dá para somar contas. Aceitável como trade-off de produto; registrar.

## B4 (Baixa): duplicidade de dados
Regra 6 (pessoa em `profiles`, empresa em `companies`):
- **Corrigido na Parte 1:** nome/CPF não são mais gravados em `sign_accounts` por `sign_account_save`/`sign_profile_save`; `sign_me` e `sign_plan_state` leem de `profiles`.
- **Resíduo:** `sign_accounts.name` e `doc` continuam como colunas e `_sign_account` ainda grava `name` ao criar a conta (nome do perfil, ou a parte local do e-mail se não houver): confirmado no banco (2 linhas locais com `name`). É a pendência E-02/A14-B4, já registrada para depois da v1. Em produção o volume de divergência não foi contado (a verificação (c) do cabeçalho da 20261126 é só leitura e precisa ser rodada lá).
- `sign_identity.phone` (contato verificado) e `profiles.phone` coexistem; `sign_me` usa `coalesce(i.phone, p.phone)`. Parece intencional (o telefone verificado é outro fato), mas dois campos com o mesmo nome valem uma linha no mapa de dados.
- `sign_identity.cert_subject` (texto bruto do certificado, que pode conter CPF) + `cert_cpf`: duas cópias do mesmo identificador; a saída é mascarada, a coluna não.
- Sem duplicidade nova: empresa (CNPJ) não é copiada pelo Sign; `sign_company_links.cnpj` guarda só o CNPJ solicitado antes do vínculo (`company_id` nulo até aprovar), `ON DELETE SET NULL`. Evidência e snapshots (`signature_evidence`, `sign_envelopes.owner_name/email`, `sign_env_signers`) são cópias por desenho legal.
- Órfãos no banco local (seed): 0 `sign_identity` sem `auth.users`; 0 `sign_accounts` sem `profiles`; 0 `sign_env_signers` sem envelope; 1 `sign_identity` sem `profiles` (usuário de teste "sem linha em profiles", de propósito).

## B5 (Baixa): a reversão não devolve exatamente o estado antigo
Cadeia testada: de `sign_aud11_zero` (esquema puro) apliquei as 7 migrações gerando cada arquivo de reversão antes da respectiva migração e reverti em ordem inversa, sem erro. Comparei funções (hash do corpo + ACL), tabelas, índices, constraints e gatilhos com o estado inicial: **todas as funções e ACLs voltaram idênticas e os gatilhos e a tabela `sign_cpf_attempts` sumiram**, exceto:
- `sign_outbox_channel_check` volta como `NOT VALID` (a reversão do CHECK reaplica sem validar; sem impacto).
- Sobra o índice `sign_cert_challenges_user_idx` (inofensivo).
- `_email_funder` fica sem `authenticated` (documentado: "não reverte o revoke").
- Colunas `sign_identity.otp_locked_until` e `sign_cert_challenges.bound_at` e dados já gravados não são desfeitos (documentado nos cabeçalhos).

## Verificado sem achado
- **RLS**: as 19 tabelas do Sign (`sign_*`, `signature_evidence`, `signature_notifications`, `api_signers`, `fund_collections`, `fund_collection_signers`) têm RLS ligado, **zero policies** e nenhum grant de tabela para `anon` nem `authenticated` (acesso só por RPC). `FORCE RLS` não está ligado (o dono ignora; aceitável com `SECURITY DEFINER`).
- **SECURITY DEFINER**: as 47 RPCs que `authenticated` executa são todas `SECURITY DEFINER`; **nenhuma** função `SECURITY DEFINER` em `public` sem `search_path` vazio. Única função sem `search_path` fixo: `_one_first_billing` (stub do ambiente local, não é do Sign).
- **Grants explícitos**: das 13 funções novas criadas pelas migrações da Parte 1, todas têm `revoke all ... from public, anon, authenticated` explícito (importante: o Supabase concede execute por padrão a anon/authenticated em funções novas; o prelúdio local não reproduz isso, então o `revoke` explícito é o que vale em produção). `service_role` mantém execute nas internas por padrão do Supabase; aceitável.
- **anon**: executa só as 11 RPCs por token (`sign_collection_*`, `sign_env_public_*`, `sign_public_*`, `verify_*`) e as 6 funções puras. Nenhuma `sign_*` privada com `anon`. Nas 47 RPCs `authenticated`, o portão `_sign_aal_ok` está em 34; 11 são as RPCs por token (anon) e as 2 exceções (`is_staff`, `signature_receipt`) estão justificadas no cabeçalho e no teste.
- **Idempotência**: reaplicar as 7 migrações em sequência sobre o banco já migrado: instantâneo (314 linhas de funções, tabelas, ACLs, índices, constraints e gatilhos) **idêntico**. Do zero, "até 20261129 + as 3 últimas" e "esquema puro + as 7" resultam em estados **idênticos** entre si. Gatilhos usam `drop trigger if exists`; índices `if not exists`.
- **Volume (~1.000 perfis)**: no banco local `sign_aud11_vol`: 1.008 perfis, 6.002 envelopes (PDF pequeno), 12.003 signatários, 40.000 linhas de outbox, 10.000 tentativas de CPF, 5.000 contatos, 500 fatores de MFA. Como `authenticated` com aal2, uma chamada cada: `sign_me` 10,3 ms (1ª), `sign_plan_state` 5,0 ms, `sign_env_list` 1,5 ms, `sign_env_inbox` 1,9 ms, `sign_contacts_list` 1,2 ms, `sign_my_documents` 1,5 ms (meta do manual: 150 ms). Portão `_sign_aal_ok`: 20.000 chamadas em ~160 ms (cerca de 8 µs por chamada), com fator e sem fator. Planos: busca de signatário por `lower(email)` usa `sign_env_signers_email_idx` (0,14 ms), prefixo de `sha256` usa `sign_envelopes_sha_idx`. A purga do outbox (39 mil linhas de uma vez, incluindo o gatilho) leva ~430 ms com varredura sequencial: aceitável para uma rotina a cada 15 min, que na prática atualiza poucas linhas.
- **Fonte única de CPF**: `profiles` tem `unique(cpf)` no esquema local; o `unique_violation` vira `cpf_in_use`. A confirmação em produção continua sendo a verificação 0 (a) do cabeçalho da 20261126.
- **Mapa de vínculos**: as linhas de 30/11 batem com o código da 1.6 (`#/conta/seguranca`, etapa do código, `#/nova-senha`, `aal2_required` leva a `#/entrar` na etapa do código). **Falta** no `mapa-de-vinculos.md` a linha do Admin: `#/mensageria` com `aal2_required` mostra aviso + "Entrar de novo" que sai para o login do Admin (e hoje não resolve, A1). Sem outras divergências vistas entre o mapa e os rótulos de `apps/sign`; não percorri os links no navegador.

## Não testado
- **Produção inteira** (Supabase MCP indisponível): ACLs reais, funções `sign_*`, `bo_*` e outras só de produção, `backoffice_settings.require_mfa`, existência de `unique(cpf)`, índices por `user_id` em `company_members`, `funder_members` e `auth.mfa_factors` (`_sign_cpf_locked` e `_sign_aal_ok` dependem deles; aqui `company_members` e `funder_members` são stubs sem índice), permissão de leitura do dono das funções em `auth.mfa_factors`, tipo enum de `status`, dono de `_send_email`/`_call_function`, advisors de segurança e desempenho (nenhum rodado), versões das migrações já aplicadas, contagem real de divergência `sign_accounts` x `profiles`.
- Auth real (rate limit de `mfa/verify`, `insufficient_aal`, fixação de sessão), navegador (Admin, clipboard, banners, links do mapa), Edge Functions (`sign-messenger`, borda do certificado P1.6-02), pg_cron, PDF de 10 MB, concorrência, RPCs gated com payload válido além do portão, `sign_company_*` e `sign_collection_*` (faltam tabelas no esquema local), chamadores fora do repositório.
- Medição do portão pelo `t-seg-db` sai como 150,0 µs nos três casos (instrumento grosseiro); a medida de ~8 µs é minha, em SQL puro.

## Ambiente e efeitos colaterais
- Bancos criados só no Postgres local 54350: `sign_aud11`, `sign_aud11_antes`, `sign_aud11_zero`, `sign_aud11_rev`, `sign_aud11_vol` (os temporários `sign_aud11x*`, `sign_aud11m*`, `sign_aud11_g*` foram apagados). Arquivos de reversão e seed de volume ficaram na pasta temporária da sessão, fora do repositório.
- O único arquivo que criei no repositório é este relatório. O `git status` mostra 7 arquivos de evidência modificados (`docs/agente/sign/evidencias-1-3`, `1-4`, `1-5`: `explain-*.txt`, `p95-*.txt`, `concorrencia-1-3.txt`), regravados às 19:20 por outra execução (havia um `node t-texto.cjs` de outro processo rodando; eu não rodei `t-perfil-db`, `t-onb-db` nem `t-verif-db`). Não os alterei nem os revertei.
