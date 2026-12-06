# Verificação: Sign 2.1 Lista de documentos · ciclo 1 · 02/12/2026
[VERIFICADOR] · Ambiente: local (Postgres 16 isolado `sign_verif13` / `sign_verif13_antes`, Supabase falso em memória, Chromium); nada em produção · Versão: bc07baa

## Veredito: Aprovada com ressalvas
Nenhum achado bloqueante ou alto. Os dois achados médios (M-01 JS acima da meta; M-02 payload sem teto, a 7% do gatilho P2-05) e os baixos vão para pendências. Todas as suítes verdes, regra 14 cumprida.

## Resultado por bloco
| # | Bloco | Resultado | Evidência |
| --- | --- | --- | --- |
| 1 | Funcional | OK | t-docs 523/523 (AC2 a AC13). Sondas próprias (probe em Playwright contra o fake): busca com `.*[(`, `\`, `(?` não quebra e dá 0 resultado; `locacao`/`JOAO`/`jose angelo`/`ÂNGELO` casam acentos e caixa; `MARIA.Z` e `F@EXEMPLO.COM.BR` casam e-mail de signatário (e o e-mail não aparece na linha); espaços colapsados; campo corta em 100; duplo clique em "Tentar de novo" = 1 chamada extra; foco no banner após falha e no h1 após sucesso; "Mostrar mais" no celular leva o foco ao 51º card (`#/documentos/…0051`); F5 zera filtro (memória só em módulo); trocar de usuário zera (t-docs AC10). |
| 2 | Vínculos e navegação | OK | Mapa de vínculos (linhas 35 a 41) conferido: Novo envio, Abrir/linha, Voltar para Documentos, Ir para Conta, sessão morta. `#/documentos/<uuid>` abre o Detalhe provisório com foco no h1 e título; UUID maiúsculo abre; `#/documentos/nao-e-uuid` cai em "Página não encontrada" com saída; `de=#/documentos/<id>` cai em `#/documentos` (fora da lista branca); Voltar do navegador e F5 sem quebra. |
| 3 | Estados e casos de borda | OK | Carregando, vazio, vazio por filtro, erro rede/500/429/resposta não-lista, 403, e-mail não confirmado, aal2, 401, `not_authenticated`, muitos dados (1.000 no medir), 50/51/120 linhas, nome de 140 caracteres, e-mail de 160, 10 signatários, RTL, emoji, data inválida: todos em t-docs e nas capturas. A10-B3 reproduzido por mim (ver abaixo). |
| 4 | Dados e integridade | OK | A 2.1 só lê. `t-docs-db` 22/22; `sign_env_list` não devolve CPF (conferido por `like '%cpf%'` = false) nem pdf/owner. Sem migração, sem escrita. Banco isolado, volume sintético apagado ao fim. |
| 5 | Segurança | OK | IDOR com 2 usuários (A vê 3, B vê só o dele; meu SELECT independente: Bruno 0 envelopes da Ana); `anon` = permission denied; `authenticated` EXECUTE; RLS ligada em `sign_envelopes` e `sign_env_signers`; sem `auth.uid()` = P0001 `not_authenticated`; MFA com token aal1 = `aal2_required`. XSS: `<script>`, `<img onerror>`, `<b>` ficam literais, `window.__xss` nulo, 0 nós injetados. CPF indevido do payload: ausente de DOM, URL, localStorage, sessionStorage e console. Busca sem RegExp (lido no código e sondado). |
| 6 | Design e UX | OK com ressalvas | Uma ação principal ("Novo envio"), selos com ícone + texto, textos PT-BR exatos da spec, datas dd/mm/aaaa. Ressalvas B-01 e B-02. |
| 7 | Responsivo, sem cortes | OK | 96 capturas `doc-*` (8 estados x 6 larguras x 2 temas) geradas; t-docs confirma sem rolagem horizontal, alvos >= 44 px e ícones <= 32 px em cada uma; t-layout 99/99; zoom 200% em 320 e 1280 sem sobreposição. Olhei: lista 320/768/1280 em tamanho real e todos os estados em montagens por tema. Em 320 só cards; 768 tabela com "k de n"; 1280+ tabela com nomes; 1920/2560 com teto de 1160 px centrado. |
| 8 | Acessibilidade | OK | Tab em 1280 (t-docs AC13): skip, menu, avatar, Novo envio, busca, status, 1 link por linha, Mostrar mais, sem armadilha. Tab em 320 (sonda): Novo envio, busca, status, cards em sequência, um por linha. Alvos em 320: busca 46, status 48, card 158 px. Contraste do selo muted: claro `#6b605a` sobre `#fff` = 6,09; escuro `#b5aba3` sobre `#2b2321` é maior que 7 (o teste AC12 confere >= 4,5 em ambos). Informação nunca só por cor. |
| 9 | Desempenho | OK com ressalvas | Ver "Medições". JS fora da meta provisória (M-01); payload perto do gatilho (M-02). |
| 10 | Conteúdo e conformidade | OK | Sem `[preencher]`, lorem, `null`, `undefined`, `NaN`, `Invalid Date` nem código cru (t-texto 837/837 e varredura própria do t-docs por estado). Sem texto jurídico, preço ou plano. |
| 11 | Regressão | OK | Ver seção abaixo. |

## Medições independentes
- **JS gzip -9, caminho de entrada (sem seguranca.js e codigo.js lazy)**, commit anterior (1439bc8) contra bc07baa: 51,77 kB para 58,00 kB = **+6,24 kB** (medir-2-1). Minha conta por arquivo com `gzip -9`: 53,2 kB para 59,6 kB = +6,4 kB. Meta provisória da spec: +3,5 kB. Detalhe: `documentos.js` +4,75, `status.js` +0,61, `router.js` +0,37, `fmt.js` +0,31, `api.js` +0,16. CSS gzip: 18,39 para 18,92 kB (+0,53). Total declarado e aceito pelo Maestro (decisoes.md 02/12), mas acima da meta da spec (ver M-01).
- **Banco** (`sign_verif13`, papel authenticated, com `_sign_aal_ok`, 30 execuções, 3 signatários por envelope): 200 envelopes p95 7,7 ms (26 kB gzip); 1.000 p95 37,2 ms (838 kB bruto, **140 kB gzip**); 10.000 p95 419 ms (8,0 MB bruto, 1,35 MB gzip). EXPLAIN: 200 e 1.000 por Bitmap Index Scan em `sign_envelopes_owner_idx`, signatários por índice em subplan; 10.000 cai em Seq Scan porque o dono tem 2/3 da tabela (aceitável). Meta da ficha (200 envelopes p95 <= 150 ms): cumprida com folga.
- **Tela** (Chromium, fake local, CPU 4x): 200 envelopes, primeiras linhas em 59 ms (1x: 21 ms); filtro/busca 23 ms; 1.000 envelopes, 100 ms (1x: 38 ms) e filtro 64 ms; carga a frio de `#/documentos` com 200 envelopes, com gzip, em 118 ms. Metas da spec (<= 100 ms com 200 em CPU 4x; filtro <= 50 ms com 1.000 em 1x) cumpridas; com 1.000 e CPU 4x o filtro (64 ms) passa de 50 ms, mas a spec fixou 50 ms sem CPU lenta, então não conta como falha.
- Medições de rede real (latência do Supabase) não feitas.

## Achados
| ID | Severidade | Onde | O que acontece | Como reproduzir | Esperado |
| --- | --- | --- | --- | --- | --- |
| M-01 | Médio | JS de entrada | +6,24 kB gzip contra meta de +3,5 kB (+78%). Para passar, os tetos de `t-seg` (6 para 12,5 kB) e `t-verif` (33 para 40 kB) foram afrouxados; o de `t-seg` dobrou e deixa de alarmar regressão pequena. Decisão registrada (PD-5/P2.1-07, Maestro) e sem corte de função. | `ANTES=<apps/sign de 1439bc8> SIGN_GZIP=1 node scripts/sign-local/testes/medir-2-1.cjs` | Dentro da meta ou meta revisada por escrito. A decisão existe; fica como ressalva. Sugestão: reapertar o teto de `t-seg` para ~7,5 kB (base + 2.1 medido) para voltar a funcionar como alarme. |
| M-02 | Médio | `sign_env_list` e tela | O RPC não tem limite nem paginação. Com 1.000 envelopes o payload real é 140 kB gzip, 7% abaixo do gatilho de 150 kB que abriria a paginação no servidor (P2-05); com 10.000, p95 419 ms e 1,35 MB gzip. Payloads reais têm nomes mais longos que o sintético, então o gatilho pode estar mais perto. | `t-docs-db.cjs` (blocos de 1.000 e 10.000) | Registrar P2-05 como "gatilho próximo" e reavaliar com dados reais antes do G2; não bloqueia a 2.1 (usuário típico < 200). |
| B-01 | Baixo | Campo Buscar em 320 px | O placeholder aparece cortado: "Nome do documento ou do sign". Em 375 px e acima cabe. | Abrir `#/documentos` em 320 px (capturas `doc-lista-320-*`) | Placeholder inteiro ou mais curto (o texto exato é da spec; é decisão do Designer). |
| B-02 | Baixo | `sem permissão` (403 / e-mail não confirmado) | O botão "Novo envio" do cabeçalho continua visível ao lado de "Ir para Conta", embora a pessoa não possa ver a lista. Não há beco, mas são dois CTAs. | Fake com `envFail: 403` | Opcional: esconder o botão do cabeçalho nesse estado, como no vazio total. Spec diz "sempre, menos no vazio total", então está conforme; só polimento. |
| B-03 | Baixo | AC8 / `email_not_confirmed` | No banco, `sign_env_list` com e-mail não confirmado responde 200 com os envelopes do dono (o RPC só exige `auth.uid()`); o ramo "Confirme seu e-mail" é defensivo e só aparece no fake. Já registrado pelo `t-docs-db` como achado. | `t-docs-db.cjs` ("ACHADO: com e-mail NÃO confirmado…") | Decisão do Arquiteto se o RPC deve exigir e-mail confirmado. Não é regressão da 2.1. |
| B-04 | Baixo | `lib/ui.js` (regra 14) | Além de remover `rascunho` de `STATUS`, o diff também removeu o ícone `lapis` de `ICON` (fora do limite escrito na tabela). Não há outro uso no repositório (grep), então sem efeito. | `git diff 1439bc8 bc07baa -- apps/sign/js/lib/ui.js` | Registrar em decisoes.md ou manter o ícone. |

Sem achado de severidade bloqueante ou alta.

## A10-B3 (sessão morta): reproduzido por mim
Com sessão aberta e recarga (F5) com `sign_me` 401 + `sign_env_list` 401, só `sign_me` 401, e só `sign_env_list` 401: em todos os casos o app termina em `#/entrar` com "Sua sessão terminou. Entre de novo para continuar.", 1 só logout local, `sign_env_list` pedida 0 vez quando o gate pega (1 vez quando só a lista falha), a lista não aparece, depois de entrar de novo volta a `#/documentos`. `not_authenticated` (400) idem. O aviso "Não foi possível carregar seus dados" nunca apareceu (observador de DOM, e t-docs AC7). Uma navegação para `#/entrar` (replace). Ressalva de método: no fluxo de login com `sign_me` em 401 a tela de Entrar mostra "Não foi possível concluir agora. Tente de novo." (texto próprio da 1.1, fora do escopo da 2.1).

## Regra 14: limites respeitados?
Sim, com uma nota (B-04).
- `lib/ui.js`: só `rascunho` de `STATUS` (e o ícone `lapis`, sem uso). Assinaturas de `h`, `setKids`, `modal`, `confirm`, `pageHead`, `emptyState`, `loading` intactas.
- `views/shell.js`: só 1 linha em `loadMe` (sessão morta chama `sessionEnded('sessao')`) mais o número de versão.
- `lib/router.js`: rota dinâmica por regex de UUID, `routeOf`, `sessionEnded(kind)` idempotente (`ending`, zerado quando há sessão), gate trata `sessao`. `WHITELIST` e `afterLogin` não mudaram.
- `lib/api.js`: `envList` e uma linha em `classify` (`not_authenticated` => `sessao`). Nada mais.
- `styles.css`: só bloco novo no fim (44 linhas, `.doc-*` e 2 regras `.list-row.dup.doc-card`); nenhuma regra existente editada; `.hide-sm`/`.show-sm` intactos.
- `fmt.js`, `app.js`, `construcao.js`: conforme tabela. Demais views (campo-senha, codigo, entrar, onboarding, perfil-form, perfil, seguranca, senha, verificacao*, assinar.html, verificar.html, index.html): só o sufixo `?v=20261201c` (0 linhas de lógica alteradas, conferido por diff).
- Testes ajustados: `t-comp` (rascunho agora desconhecido), `t-shell` (botão de Documentos), `t-seg` e `t-verif` (tetos de JS, ver M-01).

## Seções reverificadas (regressão)
Todas verdes contra bc07baa, banco `sign_verif13`: `node scripts/check.mjs` (440 arquivos, 0 erro, 0 aviso); `node scripts/smoke.mjs sign` (nenhum problema; 3 páginas x 7 larguras); t-status 35/35; t-docs 523/523; t-docs-db 22/22; t-ac 95; t-admin-aal 13; t-comp 62; t-corr 45; t-layout 99; t-onb 496; t-perfil 247; t-seg 280; t-senha 278; t-texto 837; t-verif 321; t-regressao 1; t-regr-pv 5; t-onb-db 108; t-perfil-db 141; t-seg-db 116; t-verif-db 205; t-ciclo2-12-db 102; t-ciclo2-13-db 103; **t-shell 30 execuções seguidas, 30 de 30 com 190/190** (sem flake). Cobre 1.0 a 1.6, entrar, recuperar senha, MFA, onboarding, perfil, verificação.
Os testes tinham reescrito `evidencias-1-3/4/5`; revertidos com `git checkout`. A árvore ficou limpa, exceto este relatório.

## O que não foi testado e por quê
- Mensagem real do PostgREST para `not_authenticated` (R2.1-8): testei o `P0001` no Postgres local, mas a conversão em HTTP 400 e o texto vêm do PostgREST, que não roda aqui; o fake o imita. Só em staging.
- Latência real do Supabase, p95 e payload no Postgres de produção, TTL real do token (gate com `sign_me` em 401).
- Safari, Firefox, dispositivos físicos, leitor de tela (NVDA/VoiceOver) e o anúncio do `role="status"` do contador: só Chromium e verificação por DOM.
- Duas abas abertas e bfcache (`pageshow`) especificamente na lista: o código do roteador foi reverificado pelas suítes anteriores, mas não escrevi caso novo.
- Capturas: abri em tamanho real a lista (320, 768, 1280) e, para os demais estados (carregando, vazio, vazio por filtro, erro, sem permissão, estranho, 51+) vi montagens com as 6 larguras por tema, com 1920 e 2560 reduzidas; não abri cada um dos 96 PNG individualmente em tamanho real. As verificações numéricas (rolagem, alvos, ícones, contraste) de todas as 96 vieram do t-docs.
- Volume de 10.000 envelopes na tela (só no banco); 1.000 na tela em CPU 4x medido no fake.
- Linha do tempo, detalhe, envio, e-mails ao remetente: fora do escopo da 2.1.
- Alertas de segurança e desempenho do Supabase (advisors) não consultados: é papel do `auditor-dados`, com acesso ao projeto; aqui só banco local.

## Pendências geradas (dono e prazo)
- M-01: Desenvolvedor, antes do fechamento da Parte 2: reapertar teto de `t-seg`; Maestro: decidir se a meta da spec (+3,5 kB) é atualizada.
- M-02: Arquiteto, antes do G2: reavaliar P2-05 com dados reais; considerar limite/paginação no RPC.
- B-01, B-02: Designer, polimento (próxima passagem de UI).
- B-03: Arquiteto, junto da migração da Parte 2 (P2.1-01).
- B-04: Desenvolvedor, registrar em decisoes.md.
