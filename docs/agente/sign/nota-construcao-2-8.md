# Nota de construção: 2.8 Inbox (Documentos para assinar)

Status: **construída, NÃO verificada** (quem constrói não aprova). Spec: `secao-2-8-inbox.md`; desenho: `design-2-8-inbox.md`; decisões: `decisoes.md`, bloco "2.8 Inbox". Data: 03/12/2026. Banco só local; nada em produção; M8 (`20261203130000`) NÃO aplicada; nada commitado.

## O que foi feito
- **Rota e menu:** `#/documentos/para-assinar` (`WHITELIST` e `ROUTES` em `lib/router.js`; flash `entrarDoc` também para ela), item "Para assinar" no `NAV` (ícone check, `aria-current` só nela), registro lazy `paraAssinar` em `app.js` (erro do módulo com "Tentar de novo").
- **Lógica pura:** `lib/inbox.js` (sem imports): lista branca (RN2), `faixaDe`, `situacaoDe`, `SIT_INBOX`, `MSG_INBOX`, `MSG_LEITURA`, `tokenOk`/`urlAssinar`, `tipoAbrir`/`tipoLeitura`, datas, `subTexto`. CPF nunca é lido.
- **Tela:** `views/inbox.js` (lazy): duas leituras em paralelo com falha independente (aviso por fonte), faixas "agora / vez / feito" com "Mostrar mais" local (50), "Assinar" com trava de uma ação por vez, `aria-busy`, validação do token e `location.assign` em mesma aba, erros por `MSG_INBOX` com releitura, `Dispensar`, foco e anúncios, estados carregando/vazio/parcial/erro/sem permissão. Tudo por `h()`/`setKids`; sem `innerHTML`, sem script/estilo inline.
- **API:** `inboxSign`, `inboxFundos`, `fundoMyLink` (`callRpc`/`classify` não mudaram); abrir o Sign usa `envMyLink` existente.
- **CSS:** bloco "2.8 inbox" no fim de `styles.css`, só `.ins-*`. `?v=20261203d` em todo `apps/sign`.
- **Ferramentas:** `reset.sh` (M8, `antes28`), `gerar-reversao-p2.sh` (`reversao-p2-m8.sql`, `tudo`), fake com o modo `inbox`.
- **Testes novos:** `t-inbox-puro` 78, `t-inbox` 420 (AC2 a AC16, capturas 8 larguras x claro/escuro x 10 estados), `t-inbox-db` 63 (T1 a T10, ANTES x DEPOIS da M8). A numeração T1..T10 foi **derivada do AC17 e das decisões** (a lista própria do arquiteto não estava nos arquivos).

## Desvios e escolhas (reversíveis; ver decisoes.md)
`expires_at` mostrado como "Vence em" (M8); fontes concatenadas sem intercalar por data; a quantidade mostrada por faixa persiste em "Atualizar"; `Atualizar` desativa via `aria-disabled` depois da primeira carga; tetos: `t-seg` entrada 15.150 -> 15.420 B (declarado).

## Medidas
JS entrada +270 B gzip -9; lazy `views/inbox.js` 4.933 + `lib/inbox.js` 2.873 = 7.806 B (hipótese 4 kB, estourada: declarado); CSS +419 B. Banco local (`sign_env_inbox`): 200 itens p95 3,9 ms, payload 51 kB bruto / 5,4 kB gzip; **1.000 itens p95 18,8 ms, payload 255,4 kB bruto / 26,1 kB gzip (no limite de 256 kB do gatilho P2.8-07)**. Front: 1.000 itens, "Atualizar" até a lista pronta ~170 ms, nenhuma tarefa longa > 200 ms (fake local, Chromium sem CPU 4x).

## Regra 14: reexecução em série (bancos únicos; evidências revertidas com `git checkout`)
Passaram sem alteração: t-ac 95, t-acoes-db 97, t-acoes-puro 104, t-acoes 1621, t-admin-aal 13, t-ciclo2-12-db 102, t-ciclo2-13-db 103, t-comp 62, t-corr 45, t-detalhe-db 13, t-detalhe-puro 120, t-detalhe 1235 (antes do ajuste de AC11f), t-docs-db 22, t-docs 530, t-envio-db 37, t-envio-no 16, t-envio 1002, t-layout 99, t-onb-db 108, t-onb 496, t-p2-db 277, t-perfil-db 141, t-regressao 1, t-seg-db 118, t-senha 278, t-status 35, t-texto 837, t-verif-db 205, t-regr-pv (5, captura). Ajustados por causa do 3º item de menu e reexecutados: t-shell, t-perfil AC7 (248), t-seg (teto, 280), t-detalhe AC11f. `t-verif` 325 (teto total 81,0 -> 89,1 kB, declarado) e `t-shell` 30 de 30 execuções seguidas passaram. `t-detalhe` reexecutado 1235 de 1235 após o ajuste de AC11f.

## NÃO testado
Leitor de tela real; Safari, Firefox e iOS; Supabase/PostgREST reais; CPU 4x e LCP em 4G; **banco de Fundos (`sign_my_documents`, `sign_my_link`): só contrato do front com o fake, comportamento do banco "não verificado" (T-06)**; **ponta a ponta com a 3.1 (DEP-3.1): o `env_` emitido não tem página que o aceite**; onboarding completo até a Inbox no retorno; bfcache real (só `goBack` do Chromium); duas abas reais; zoom 200% real (cobrido só pela largura de 320 px); contraste medido só no selo `muted` do estado "sucesso".
