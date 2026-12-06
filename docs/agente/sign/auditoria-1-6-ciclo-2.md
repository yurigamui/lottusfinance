# Auditoria de segurança e dados: Sign 1.6 (ciclo 2)

Auditor: [AUDITOR] · Commit: 72721f6 · Data: 2026-11-30 · Modo: leitura do código e escrita só em Postgres local isolado (`SIGN_DB=sign_aud10`, `SIGN_DB_ANTES=sign_aud10_antes` = até 20261129; `sign_aud10_b` = até 20261130130000; porta 54350, `scripts/sign-local/reset.sh`). Produção: **não consultada** (Supabase MCP indisponível nesta sessão). Nada foi corrigido. Sem CPF, CNPJ ou segredo neste relatório. Não li `nota-construcao-1-6.md` (uma linha dela apareceu num resultado de grep por "PD-11"; não a usei como fonte).

Veredito: **APROVAR com ressalva** o servidor local (A1, M2 e B3 corrigidos com evidência). **Não aplicar a 20261130140000 em produção** antes de fechar N1 (Admin quebra para quem tem MFA e `require_mfa=false`). N2 (ordem de reversão) precisa de uma linha de aviso nos cabeçalhos.

## Resumo
| ID | Sev. | Assunto |
| --- | --- | --- |
| N1 | Média | PD-11 confirmado no código: `sign_messaging_*`/`sign_root_*` chamados pelo Admin passam a falhar com `aal2_required` cru para staff com fator verificado e Admin sem `require_mfa` |
| N2 | Média | Reverter só a 20261130130000 (drop de `_sign_aal_ok`) deixa as 28 RPCs quebradas; sem aviso de ordem nos cabeçalhos |
| N3 | Baixa | Texto "limpamos a área de transferência" promete mais que o código garante (falha engolida, nada ao sair da rota) |
| N4 | Baixa | "A conta pede um código a cada entrada" vale só para RPCs do Sign; o resto da conta (Wealth/Partners/Admin, `signature_receipt`, borda do certificado) aceita aal1 |
| N5 | Info | JS (Unicode 17 no Node) aceita ~9,9 mil pontos de código que o servidor (Unicode 15.1) rejeita; só mensagem genérica |
| N6 | Info | Cobertura do teste de portão é do esquema local exportado; produção não enumerada. Um t-seg falhou 1 vez em 2 execuções (flaky, causa não identificada) |

## Achados do ciclo 1
| Ciclo 1 | Situação | Evidência |
| --- | --- | --- |
| A1 | **Corrigido (local)** | Das RPCs com `execute` para `authenticated` no esquema local, 34 contêm `_sign_aal_ok` (6 da 130000 + 28 da 140000), e o gate é o 1º comando em todas (os `declare` só chamam `auth.uid()`, `_sign_me()` e funções puras; nenhum efeito colateral antes do portão). Teste automático de todas as funções públicas com `authenticated`, JWT aal1 e fator `verified`: toda `sign_*` privada devolve `aal2_required`; `sign_company_decide`, `sign_root_toggle`, `sign_root_add`, `sign_messaging_save`, `sign_env_inbox`, `sign_my_documents` conferidas à mão. Sem portão restam só: `is_staff`, `signature_receipt`, `_email_funder`, helpers puros (PD-9) e as 11 RPCs por token (`sign_public_*`, `sign_env_public_*`, `sign_collection_*`, `verify_*`); estas não usam `auth.uid()` nem `_sign_me()` (conferido em `prosrc`). `t-seg-db.cjs`: 102/102. |
| M1 | **Corrigido no código; mitigação, não bloqueio** | `app.js` agora define `trocou = !!quem` e avisa "Você entrou como x. Não é você?" (com "Sair") em qualquer link que abra sessão; recuperação usa o marcador `troca`. O destino (onboarding) é `shell:true`, então o banner aparece. O banner é dispensável e a fixação continua possível (D4). Não testado em navegador real. |
| M2 | **Corrigido** | Varredura de todos os pontos de código (excluídos surrogates) com `'Ana '||chr(cp)||'Souza'`: 147.095 aceitos; classificados com `unicodedata` 15.1: nenhum Cc, Cf, Cn, Co, Mn, Mc, Me; Zs só U+0020. U+E0020-E007F, U+E0100, 20E3, 0483 agora recusados. Casos da spec: aceitos `Ana Souza`, `José Maria`, `Maria da Conceição D'Ávila`, `Ana-Maria Souza`; recusados NBSP, U+3164, tab, tag U+E0041, `Ana` (1 palavra), `Ana ª`, 141 caracteres. NFC ok (`Sou`+U+0300+`za` aceito). Custo: ~18 µs por chamada (2000 chamadas em 37 ms). |
| M3 | Registrado | P1.6-08 (Yuri, painel do Auth). Não testável sem Auth real. |
| B1 | Registrado | P1.6-06. |
| B2 | Registrado | P1.6-07 (antes de ligar o MFA em produção). |
| B3 | **Parte corrigida, parte registrada** | `ª º` rejeitado. `_sign_mask_phone`, `_signature_statement`, `_cnpj_ok`, `_email_html`, `_html_escape`, `_sha256` seguem com `execute` a PUBLIC (puras) e `_email_funder` a `authenticated`: PD-9. Confirmado por ACL; `_email_funder` devolve o `funder_id` de uma operação a partir do uuid (uuid não adivinhável; baixo). |
| I1 | **Parcial** | Ver N3. |

## N1 (Média): chamadores de Admin/Partners/Wealth (PD-11)
- `apps/admin/js/mensageria.js` chama `sign_messaging_get`, `sign_roots_list`, `sign_messaging_save`, `sign_root_add`, `sign_root_toggle` (linhas 10, 48, 56, 59). Todas ganharam o portão (provado: `aal2_required` com aal1 + fator verificado).
- `apps/admin/js/app.js:343-344`: o Admin só pede o código quando `me.require_mfa` é true. No prelúdio local `backoffice_settings.require_mfa` é `false` por padrão; o valor de produção não foi consultado (T-08). Um membro da equipe com fator verificado (ativado no Sign, no Partners ou no próprio Admin) e `require_mfa=false` entra no Admin com token aal1, e a aba Mensageria passa a falhar.
- O erro aparece cru: `apps/admin/js/core.js` (`ERRORS`) só mapeia `mfa_required`, e o tratamento de `app.js:608` usa `/mfa_required|forbidden|JWT|session/`, que não casa com `aal2_required`. O usuário vê o texto `aal2_required`.
- Partners: o único uso de RPC `sign_*` é `sign_collection_get` (por token, sem portão). Wealth: nenhuma chamada a `sign_*` em `apps/wealth`. `signature_receipt` não foi alterada. Chamadores fora deste repositório (Edge Functions de `supabase/functions` não chamam `sign_*`; outros clientes: não verificado).
- Recomendação (não aplicada): ou o Admin passa a exigir aal2 quando o usuário tem fator verificado (e mapeia `aal2_required` para a tela do código), ou `sign_messaging_*`/`sign_root_*` ficam fora do portão com `is_staff()` como única política (exceção documentada, como `is_staff`). Consultar `require_mfa` em produção.

## N2 (Média): reversão fora de ordem
- A reversão gerada por `gerar-reversao-1-6.sh` termina com `drop function if exists public._sign_aal_ok()`. O cabeçalho da 130000 diz "execute esse arquivo (devolve as 6 funções e remove `_sign_aal_ok`)" e não avisa que a 140000 precisa ser revertida antes.
- Prova (banco clonado de `sign_aud10_b`, 140000 aplicada, depois `drop function _sign_aal_ok()`): toda chamada a uma das RPCs gated falha com `function public._sign_aal_ok() does not exist`, também para usuário sem MFA. Plpgsql não registra dependência, então o `drop` não é barrado. Resultado: queda total do Sign.
- Recomendação: avisar nos dois cabeçalhos "reverter a 140000 antes da 130000", ou não incluir o `drop` na reversão. O teste de reversão (t-seg-db) reverte na ordem certa e por isso não pega isto.

## N3 (Baixa): limpeza da área de transferência
`seguranca.js` `limparClip()` chama `navigator.clipboard.writeText('')` com erro engolido, só em "Ativar" bem-sucedido e em "Cancelar". Não roda ao sair da rota (`descartar()` só faz `unenroll`) nem ao fechar a aba. A escrita pode falhar sem gesto do usuário (Firefox/Safari exigem; Chrome exige foco), e o texto da tela diz "limpamos a área de transferência quando você ativar". Também apaga qualquer outro conteúdo que o usuário tenha copiado depois. Recomendação: texto sem promessa ("o código fica na área de transferência até você copiar outra coisa") ou limpeza no clique de "Ativar" (gesto). Não testado em navegador.

## N4 (Baixa): alcance da promessa
O servidor só barra aal1 nas RPCs do Sign. Fora do portão por decisão: `signature_receipt` (usa `_require_company()`, Wealth), `is_staff` (política própria), RPCs por token, e a borda do certificado (P1.6-02). Todas as RPCs de Wealth/Partners/Admin (fora do esquema local) aceitam aal1 de quem ativou o MFA. O cartão diz "A conta pede um código do aplicativo autenticador a cada entrada". Para o Sign está certo; sugiro "a cada entrada no Lottus Sign". As duas exceções locais foram verificadas e são seguras: `is_staff` devolve só o boolean do próprio chamador e exige aal2 se `require_mfa`; `signature_receipt` filtra por `_require_company()` e devolve últimos 4 do CPF.

## N5 (Info): cliente x servidor no nome
Varredura `nameOk` (JS) x `_sign_name_ok` por ponto de código: 0 casos em que o JS recusa e o servidor aceita; 9.919 em que o JS aceita e o servidor recusa (tab/NBSP, que o `normName` já normaliza, mais letras atribuídas depois do Unicode 15.1). O usuário recebe o erro de nome do servidor. Já é a limitação documentada. Símbolos, emoji e `<>&"` passam como nome; a saída em e-mail/PDF deve escapar (não auditado aqui).

## N6 (Info): cobertura
- A lista de 47 RPCs `authenticated` vem do esquema local exportado; funções `sign_*` ou outras só de produção não foram enumeradas. Consulta de leitura a fazer em produção: funções de `public` com `has_function_privilege('authenticated', oid, 'execute')` cujo `prosrc` não contenha `_sign_aal_ok`.
- `t-seg.cjs`: uma execução deu 253/254 (a falha não foi capturada); a repetição deu 259/259. Possível flaky; causa não identificada.

## Verificado sem achado
- **Funções plpgsql (3 que eram sql)**: `sign_company_requests`, `sign_contacts_list`, `sign_otp_delivery`: mesmo SELECT em `return (...)`, mesmo retorno `jsonb`, STABLE, `search_path` vazio, mesmo ACL. Diff de `pg_get_functiondef` das `sign_*` entre antes e depois da 140000: só o gate e a troca sql/plpgsql. `sign_company_doc_open`: corpo idêntico ao do esquema exportado mais o gate (não executada localmente: falta `fund_documents`).
- **Grants**: diff de `proacl`, `prosecdef`, volatilidade, tipo de retorno e `proconfig` de todas as funções de `public` entre antes (até 20261129) e depois: só `_sign_aal_ok` a mais (ACL só do dono). `anon` sem execute nas 34 gated.
- **Idempotência e reversão**: 2ª aplicação sem diferença; reversão restaura hashes idênticos (inclusive as 3 que eram sql) e o aal1 volta a passar; `t-seg-db`: 102/102. Ver N2 para a ordem.
- **Segredo TOTP/QR/senha (código)**: sem `console.*`, `localStorage` ou `sessionStorage` em `seguranca.js`, `codigo.js`, `campo-senha.js`; segredo em `<code>` por `textContent`, QR só SVG recodificado em `<img>`, cartão redesenhado após verificar (`e.secret`/`e.qr` zerados), campos limpos. CSP (`_headers`): `script-src 'self'`, `img-src 'self' data: blob:` + domínio do Supabase, sem `unsafe-eval`. Colar código (`paste`) pega os 6 dígitos do texto inteiro.
- **Peso**: caminho de entrada +5483 B gzip; lazy 7647 B (dentro do teto informado).

## Não testado
- Produção inteira: migrações aplicadas, ACLs reais, `require_mfa`, locale (o regex usa `[[:alpha:]]` e `normalize`, UTF8 exigido), `auth.mfa_factors` real (enum, índice por `user_id`, permissão de leitura do dono da função), advisors de segurança e desempenho do Supabase (**pendentes**: sem MCP).
- Auth real: `insufficient_aal`, rate limit de `mfa/verify`, `logout?scope=others`, Secure password change, QR e `updated_at` do fator.
- Navegador: fixação de sessão e banner, clipboard, varredura de DOM e storage em tempo de execução.
- Desempenho do portão (uma consulta a `auth.mfa_factors` por RPC; no local a tabela é um stub sem índice).
- RPCs gated com payload válido em aal2 (só o portão foi provado); `sign_company_doc_open` em comportamento.
- Edge Function de borda do certificado (P1.6-02); chamadores fora do repositório.

## Ambiente
Bancos `sign_aud10`, `sign_aud10_antes`, `sign_aud10_b` criados só no Postgres local 54350 (os temporários `sign_aud10t*` e `sign_aud10_x/y` foram apagados). Único arquivo criado no repositório: este relatório.
