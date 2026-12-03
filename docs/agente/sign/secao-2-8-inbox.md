
# Seção: Sign / Parte 2 / 2.8 Inbox (documentos que chegaram para eu assinar)

Status: especificação (Fase 3.0), 03/12/2026, papel Idealizador. Nada foi construído, executado nem testado por este papel. Rota nova `#/documentos/para-assinar`. Custo zero. Preço, plano e jurídico não entram. **Esta seção não tem texto jurídico; qualquer `[preencher]` visível na tela é defeito.** Itens marcados **hipótese** precisam de conferência do Designer, do Arquiteto ou de medição. **DEP-MIG** marca o que depende de migração escrita e não aplicada. **DEP-3.1** marca o que só se prova quando a página pública `assinar.html` aceitar token `env_` (Parte 3).

Leituras feitas: manual (seções 6, 7.3.0, 8, 11 a 14), ficha da Parte 2 (jornada 7, seção 2.8, RN, R8, P2-08), `status.md`, `decisoes.md` (G2 da Parte 2: Inbox em rota própria, dois grupos), `pendencias.md` (T-06, P2-R8, P2.2-05, P2.3-A1, P2.6-03), `mapa-de-vinculos.md` (cabeçalho), specs 2.2 e 2.6 (modelo de formato e regras reaproveitadas). No código, só leitura: `views/documentos.js`, `lib/router.js`, `lib/api.js` (`callRpc`, `envMyLink`, `classify`), `lib/ui.js` (`ICON`, `STATUS`), `views/shell.js` (`NAV`), `assinar.js` (início), `_headers` (Referrer-Policy). No esquema real (`/root/sign-schema.sql`, só leitura, nada copiado para o repositório): corpo e `grant` de `sign_env_inbox`, `sign_my_documents`, `sign_my_link` e `sign_env_my_link`. **Não li** `fake-sign.cjs`, `styles.css`, `status.js`, `nota-construcao-*` nem as demais migrações da Parte 2 por inteiro.

## Achados que mudam o desenho (o desenvolvedor e o arquiteto conferem)
1. **Os dois contratos existem no esquema real e as duas RPCs têm `grant execute` só para `authenticated`** (migração `20261130140000` da Parte 1, não aplicada em produção; a M7 `20261203120000` as passa a VOLATILE, também não aplicada). Nenhuma recebe e-mail nem id de usuário: usam `_sign_me()`, o e-mail **confirmado** da conta. Conferir `pg_get_functiondef` do ambiente antes de testar.
2. **O `id` devolvido é o do SIGNATÁRIO, não o do envelope** (nas duas RPCs). Por isso a Inbox **não pode** linkar para o Detalhe `#/documentos/<id>` (que é só do dono) e usa esse `id` direto em `sign_env_my_link(p_signer)` ou `sign_my_link(p_signer)`.
3. **`sign_env_inbox()` devolve** (esquema real): array de `{id, name, from, status, waiting, sent_at, signed_at, code}`, em que `from = coalesce(owner_name, owner_email)`, `waiting` = envelope sequencial com algum signatário anterior ainda não assinado, `sent_at = coalesce(notified_at, created_at do envelope)` e `code = left(sha256, 24)`. **Não devolve** `expires_at`, CPF, PDF, nem id do envelope. Filtro do servidor: envelope `open` e não vencido, **ou** signatário com `status = 'signed'`.
4. **`sign_my_documents()` devolve** (esquema real): array de `{id, name, fund, status, sent_at, signed_at, code}`, com `fund = coalesce(trade_name, legal_name)` do fundo, `code = left(pdf_sha256, 16)`. Filtro: signatário com o e-mail da conta, **não automático** (`not auto`), e coleção `open` **ou** signatário `signed`. O `check` de `fund_collection_signers.status` aceita `draft`, `sent`, `signed`, e a consulta **não exclui `draft`**: um item `draft` em coleção aberta pode aparecer, e `sign_my_link` exige `status = 'sent'` (devolveria `not_found`). Tratar `draft` como "ainda não liberado" (RN6).
5. **Quem já assinou continua na lista mesmo que o envelope tenha sido cancelado depois** (a condição `s.status = 'signed'` não olha o envelope). A tela diz só "Você assinou", **nunca** "documento concluído". Quem **recusou** não aparece, e envelope cancelado, recusado ou vencido some da lista sem aviso (a pessoa pode ter o e-mail antigo e não ver o item). O estado vazio e um texto fixo explicam isso (RN12).
6. **Sem datas de validade na lista.** O payload não traz `expires_at`, então a tela não mostra "Vence em". Pergunta ao Arquiteto (P2.8-02): acrescentar `expires_at` ao `sign_env_inbox` em migração nova. Sem ele a tela funciona e omite a linha.
7. **Erros reais.** As duas leituras só levantam `email_not_confirmed` (sem e-mail confirmado ou sem `auth.uid()`). Não existe `not_authenticated` nelas, então **sessão morta** chega como 401 do gateway ou como `email_not_confirmed`; a tela confia no roteador (que só monta a rota com sessão) e trata `email_not_confirmed` como "sem permissão" com saída para a Conta (igual à 2.1 e 2.2). `sign_env_my_link` levanta `aal2_required`, `email_not_confirmed`, `not_found`, `not_open`, `not_your_turn`. `sign_my_link` levanta `email_not_confirmed` e `not_found` (todas as demais falhas viram `not_found`).
8. **Abrir gira o token e invalida o link do e-mail.** `sign_env_my_link` e `sign_my_link` geram token novo (`env_` ou `col_` mais 64 hex) e zeram `attempts`; o link recebido por e-mail para de funcionar. É o mesmo efeito da 2.6 (RN12) e precisa ser dito na tela.
9. **`assinar.js` hoje só distingue `col_` de "o resto"** (`startsWith('col_')`): `col_` vai a `sign_collection_get`, tudo mais a `sign_public_get`. **Token `env_` não tem página pública** (P2.3-A1, Parte 3). Logo, "Abrir" para fundos funciona hoje com a página atual; "Abrir" para envelopes do Sign emite o token e navega, mas a página mostra "Link indisponível" até a 3.1. **A 2.8 não vai a produção antes da Parte 3** (mesma trava do envio e do "Copiar meu link").
10. **O ambiente local não cobre `sign_my_documents` e `sign_my_link`** (tabelas do Partners ausentes, T-06). A fonte "fundos" é verificada só no front, com fixtures no fake; o lado do banco fica "não verificado" (R8 da Parte 2). `sign_env_inbox` e `sign_env_my_link` são testáveis no Postgres local (precisam só de `sign_envelopes` e `sign_env_signers`).
11. **O roteador casa o Detalhe por UUID** (`DOC_RE`), então `#/documentos/para-assinar` não colide com ele; `WHITELIST` é de casamento exato (a nova rota entra nela para sobreviver ao login). `NAV.documentos.on` já casa só `#/documentos` e UUID: o item "Documentos" **não** acende na nova rota (fecha P2.2-05).
12. **Sem sessão, primeira carga, rota nova:** hoje o flash seria `sessao` ("Sua sessão terminou…"), falso para quem chega por link. Ver RN14.

---

## Problema
Uma pessoa recebeu um ou mais documentos para assinar, quase sempre por e-mail. Se o e-mail se perdeu, o link foi substituído (por lembrete ou por "Copiar meu link") ou ela tem vários documentos pendentes, não existe lugar para ver tudo o que está esperando por ela. Quem é remetente e também signatário precisa separar "o que eu enviei" (Documentos) de "o que eu devo assinar".

## Objetivo e papéis com acesso
Mostrar à pessoa logada os documentos endereçados ao **e-mail confirmado da conta dela**: o que ela deve assinar agora, o que ainda não é a vez dela e o que ela já assinou, e levá-la, em um clique, à assinatura. Cobre a jornada 7 da Parte 2.
- **Papel:** qualquer conta Sign com e-mail confirmado e onboarding concluído (o roteador exige o onboarding). **Não exige identidade verificada** (ela só é exigida para enviar, RN1 da Parte 2). **Hipótese:** o onboarding obrigatório atrasa quem só quer assinar; fica como pergunta (P2.8-03).
- **Só vê o que é dela:** o servidor casa `lower(email)` com `_sign_me()`. Nenhum parâmetro de e-mail ou de usuário é enviado (IDOR impossível por parâmetro).
- **Sem sessão:** `#/entrar` e volta à Inbox (RN14). **aal1 com MFA ativo:** etapa do código e volta.
- **Quem não tem conta** assina pelo link do e-mail e não passa por aqui.
- **Esta seção só lê e pede o link.** Assinar (confirmar CPF, aceitar, gravar) é a Parte 3 (`assinar.html`).

## Jornada
1. A pessoa entra no Sign (ou chega por `#/documentos/para-assinar` depois do login) e abre "Para assinar" no menu.
2. Vê "Para assinar agora" (N), "Aguardando a sua vez" (N) e "Já assinados" (N), cada um com nome do documento, quem enviou, data e situação.
3. Clica "Assinar" em um item. A tela pede o link ao servidor, mostra "Abrindo…" e leva a `assinar.html?t=<token>`.
4. Na página pública ela confirma o CPF e assina (Parte 3). Ao voltar ao Sign (menu ou Voltar do navegador), a Inbox é lida de novo e o item aparece em "Já assinados".
5. Variações: item "Aguardando a sua vez" não tem botão e explica; envelope que mudou de estado entre a lista e o clique mostra a causa e atualiza; uma das duas fontes falha e a outra continua visível.

## Decisões desta ficha (registrar em decisoes.md; modo autônomo, o Yuri revê)
- **D2.8-a. Rota própria `#/documentos/para-assinar`** (adota P2-08 da ficha da Parte 2), view `paraAssinar` em `views/inbox.js`, carregada por `import()` (registro em `app.js`), lógica pura em `lib/inbox.js`. Falha ao baixar o módulo = estado de erro com "Tentar de novo".
- **D2.8-b. Entrada pelo menu.** Novo item de menu "Para assinar" logo abaixo de "Documentos" (`NAV`, `built: true`), com `on` por igualdade exata com `#/documentos/para-assinar`. **Não** se altera a tela da lista (2.1) nesta seção, para não reabrir `t-docs`. Um atalho dentro de Documentos (link no `page-head`) fica como pendência de Designer (P2.8-04). Ícone: só os que já existem em `ICON` (**hipótese**; o Designer escolhe, sem criar ícone novo).
- **D2.8-c. Dois grupos de origem, três faixas de situação.** Origem Sign (`sign_env_inbox`) e origem Fundos (`sign_my_documents`, do Partners) são **fontes separadas**, lidas **em paralelo**, e cada uma pode falhar sozinha (RN9). Dentro de cada origem os itens vão para as faixas "Para assinar agora", "Aguardando a sua vez" e "Já assinados". Hipótese de apresentação (Designer confirma): **uma lista por faixa**, com um rótulo de origem em cada item ("Sign" ou nome do fundo), em vez de duas páginas.
- **D2.8-d. Abrir = mesma aba.** `location.assign` para `location.origin + '/assinar.html?t=' + token`. Sem `window.open` (bloqueio de pop-up depois de `await`) e sem `target=_blank`. `_headers` já tem `Referrer-Policy: no-referrer`.
- **D2.8-e. Nada de escrita nem de rascunho.** A seção não grava dado do usuário. As duas únicas escritas implícitas são do servidor (gira o token, zera `attempts`) e são anunciadas na tela (RN7).
- **D2.8-f. Lista só em memória** (sem `localStorage`, `sessionStorage`, IndexedDB, URL, `title` nem `data-*` com nome de documento, de remetente ou de fundo). Zerada em `onForget` (sessão encerrada ou saída), como na 2.1.
- **D2.8-g. Sem selo de contagem no menu** nesta versão (custo de uma chamada por página). Pendência P2.8-05.
- **D2.8-h. Atualização manual.** Botão "Atualizar" e leitura ao montar. Sem releitura automática por foco ou temporizador (diferente da 2.2): o retorno de `assinar.html` recarrega a rota.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Menu lateral "Para assinar" | `#/documentos/para-assinar`, com `aria-current="page"` | sempre |
| Link direto ou favorito `#/documentos/para-assinar` | a tela; sem sessão: `#/entrar` e volta (RN14) | rota na `WHITELIST` |
| Depois do login com destino guardado | `#/documentos/para-assinar` | destino na `WHITELIST` |
| "Assinar" (item Sign) | `sign_env_my_link(p_signer = id)`, depois `assinar.html?t=env_…` | status pendente, não `waiting` |
| "Assinar" (item Fundos) | `sign_my_link(p_signer = id)`, depois `assinar.html?t=col_…` | status `sent` |
| "Ver documento assinado" (item já assinado) | **não existe na 2.8** (não há token nem RPC de leitura do assinado para o signatário nesta parte). Mostra só "Você assinou em dd/mm/aaaa" | n/a |
| "Atualizar" | nova leitura das duas fontes | sempre, menos durante uma leitura |
| "Tentar de novo" (erro geral) | nova leitura das duas fontes | erro total |
| "Tentar de novo" (aviso de uma fonte) | nova leitura **só dessa** fonte | erro parcial |
| "Mostrar mais N" (por faixa) | mostra mais 50 itens daquela faixa (local) | faixa com mais de 50 |
| "Ir para Documentos" | `#/documentos` | estado vazio |
| "Ir para Conta" | `#/conta/perfil` | e-mail não confirmado |
| Menu lateral "Documentos" | `#/documentos` | sempre |
| Sessão morta (401) | `#/entrar` por replace, aviso `sessao`, volta à Inbox | sempre |
| `aal2_required` | etapa do código (roteador) e volta à Inbox | MFA |

Sem beco: toda variação tem menu e, no estado vazio ou de erro, uma ação. **Nenhuma entrada vai ao Detalhe `#/documentos/<id>`** (RN10).

## Elementos e comportamento
| Elemento | Tipo | Comportamento | Validação |
| --- | --- | --- | --- |
| `h1` "Documentos para assinar" | texto | recebe o foco ao entrar na rota; `setTitle('Documentos para assinar')` | sem dado de usuário no título |
| `.page-sub` | texto | "N documento(s) aguardando a sua assinatura" (N = itens "Para assinar agora"); N = 0: "Nenhum documento aguardando a sua assinatura agora." | n/a |
| "Atualizar" | botão secundário | `aria-busy` durante a leitura; anuncia "Atualizado às HH:mm" em `role="status"` | sem duplo disparo |
| Aviso de fonte com falha | `.banner.warn role="status"` | um por fonte que falhou, com "Tentar de novo" daquela fonte | RN9 |
| Faixa "Para assinar agora (N)" | seção com `h2` | itens ordenados como o servidor (mais recente primeiro) | RN3 |
| Faixa "Aguardando a sua vez (N)" | seção com `h2` | idem | RN3 |
| Faixa "Já assinados (N)" | seção com `h2` | idem | RN3 |
| Item | `li` | nome do documento (`strong`), "Enviado por {from}" (Sign) ou "Fundo {fund}" (Fundos), selo de situação, datas, "Código do documento (início)", ação | RN4, RN5 |
| Selo de situação | `.tag` com ícone e texto | mapa único `SIT_INBOX` (Textos) | nunca só cor |
| "Assinar" | `.btn` (ação principal da linha) | chama a RPC de link; `aria-busy`, "Abrindo…"; uma chamada por intenção | RN7 |
| Frase de ajuda sob "Assinar" | `.help` ligada por `aria-describedby` | "Ao abrir, o link enviado por e-mail deixa de valer. Use sempre este botão." | RN7 |
| Região de resultado `ins-res` | `div` `role=alert` (erro) ou `role=status` | mensagem do último "Assinar" que falhou; "Dispensar" | RN7 |
| "Mostrar mais N" | botão por faixa | mostra mais 50 daquela faixa, foco no primeiro item novo, anúncio "Mostrando X de Y" | RN11 |
| Estado vazio | `emptyState` | ver Estados | n/a |

## Regras de negócio (numeradas e testáveis)
- **RN1. Fonte única e leitura.** A tela lê só `sign_env_inbox()` (`api.inboxSign`) e `sign_my_documents()` (`api.inboxFundos`), no padrão de `callRpc`, sem argumentos, sem cache entre rotas. Nenhuma tabela nova, nenhuma escrita direta. Nada de dado de pessoa duplicado: a identidade do usuário continua em `profiles`; o nome de quem enviou e o do fundo são texto do envelope/coleção (fonte única do envelope e de `funders`), lido, nunca guardado em outro lugar. **Nenhuma migração obrigatória**; a única migração opcional é `expires_at` (P2.8-02).
- **RN2. Lista branca de campos.** Só `id`, `name`, `from`, `status`, `waiting`, `sent_at`, `signed_at`, `code` (Sign) e `id`, `name`, `fund`, `status`, `sent_at`, `signed_at`, `code` (Fundos) são lidos; qualquer outro campo é descartado e nunca renderizado (cobre `cpf`, `pdf_b64`, `email`, `token`). Resposta que não é array é erro (`resposta_invalida`). Item sem `id` UUID válido é descartado (sem ação possível) e não quebra a lista.
- **RN3. Faixas (função pura `faixaDe(item, origem)`, nunca lança), com precedência:**
  1. Sign: `status === 'signed'` -> "Já assinados". `status === 'pending'` e `waiting === true` -> "Aguardando a sua vez". `status === 'pending'` e não `waiting` -> "Para assinar agora".
  2. Fundos: `status === 'signed'` -> "Já assinados". `status === 'sent'` -> "Para assinar agora". `status === 'draft'` -> "Aguardando a sua vez" com selo "Ainda não liberado" (RN6).
  3. Qualquer outro `status`, ou `status` ausente -> faixa "Aguardando a sua vez" com selo "Situação desconhecida" e **sem** botão "Assinar" (hipótese; o Designer pode preferir uma faixa "Outros").
  - A faixa vazia não é desenhada; se todas estiverem vazias, vale o estado vazio.
- **RN4. Dados do item.** Datas por `fmtDataBR`/`fmtDataHoraBR` com `<time datetime>`; ausente ou inválida: a linha some, nunca "Invalid Date". Linhas por faixa: "Para assinar agora" e "Aguardando": "Enviado em dd/mm/aaaa" (`sent_at`); "Já assinados": "Você assinou em dd/mm/aaaa HH:mm" (`signed_at`; se ausente, só "Você assinou"). `from` ausente ou em branco: omite a linha "Enviado por"; `fund` ausente: omite "Fundo". Documento sem nome: "Documento sem nome". Código: "Código do documento (início): {code}", quebra em qualquer ponto; ausente: omite. **Não há** "Vence em" (achado 6; só entra se P2.8-02 for aprovada e a migração existir).
- **RN5. CPF e dado pessoal na tela.** **Nenhum CPF aparece nesta tela, em nenhuma forma** (o CPF é pedido ao usuário em `assinar.html`, Parte 3). O payload não traz CPF; se trouxer por engano, a lista branca (RN2) o descarta antes do DOM, e ele nunca chega a console, URL, storage, `title` ou `data-*`. Se uma versão futura quiser mostrar "seu CPF" aqui, só o formato mascarado `***.ddd.ddd-**` seria aceito (regra RN8 da 2.2) e isso é uma nova decisão. O e-mail da conta e o do remetente não são mostrados (o `from` pode ser um e-mail quando o remetente não tem nome: é exibido literal, como texto, e vem do próprio envelope endereçado a esta pessoa).
- **RN6. Situação por item (`situacaoDe(item, origem)`, pura).** Mapa único `SIT_INBOX`, com ícone e texto (sem código cru):
  - "Para assinar agora" -> selo "Aguardando a sua assinatura" (`.tag.brand`, ícone `enviar`);
  - "Aguardando a sua vez" (Sign) -> "Ainda não é a sua vez" (`.tag.muted`, `relogio`), com a frase "Você receberá o convite quando os signatários anteriores assinarem." (**hipótese factual** baseada na RN6 da Parte 2; se o e-mail falhar o texto não promete entrega: ver P2.8-06);
  - Fundos `draft` -> "Ainda não liberado para assinatura" (`.tag.muted`, `relogio`) (**hipótese**: o significado de `draft` vem do `check` do banco, não de documentação; confirmar com o Partners);
  - "Já assinados" -> "Você assinou" (`.tag.success`, `check`);
  - desconhecido -> "Situação desconhecida" (`.tag.muted`, `interrogacao`).
  Nunca se afirma "Documento concluído", "Todos assinaram" nem "Válido" (achado 5).
- **RN7. Abrir para assinar (`sign_env_my_link` / `sign_my_link`).**
  1. Uma intenção, uma chamada: clique duplo, Enter ou Espaço repetidos são ignorados enquanto houver chamada em voo (trava em memória, **uma ação por vez em toda a tela**); o botão vai a `aria-busy`/`aria-disabled` com "Abrindo…" e os demais "Assinar" ficam `aria-disabled`.
  2. O token devolvido é validado: origem Sign `^env_[0-9a-f]{64}$`, origem Fundos `^col_[0-9a-f]{64}$`. Fora do formato: erro genérico, **nada** é aberto.
  3. A URL é montada no cliente: `location.origin + '/assinar.html?t=' + token` e aberta por `location.assign`. O token existe só nessa URL: nunca em log, console, storage, `title`, `data-*`, toast nem na URL do Sign.
  4. Antes de agir, a tela já avisa (frase de ajuda): abrir invalida o link do e-mail. Hipótese: sem diálogo de confirmação (a ação é a esperada pelo clique e é reversível pedindo de novo); o Designer pode exigir um.
  5. **Nunca reexecutar sozinha** depois de 401, aal2, rede ou timeout: a pessoa clica de novo. Em rede, timeout ou 5xx o resultado é indeterminado (o token pode ter sido girado): "Não foi possível abrir agora. Tente de novo." e o botão volta; o link do e-mail pode ter deixado de funcionar, e o texto não afirma nem nega isso.
  6. Se a navegação não ocorrer (extensão, bloqueio), o botão volta ao normal em até 10 s (**hipótese**, a medir) e a região de resultado oferece "Tentar de novo".
  7. Após o retorno por Voltar do navegador (bfcache), o roteador relê a rota (`pageshow`); o botão não fica preso em "Abrindo…".
- **RN8. Erros de "Assinar" (mapa único `MSG_INBOX`).** Para qualquer um dos erros do servidor abaixo, a lista é relida em seguida (o estado pode ter mudado):
  - `not_open` ou `not_found`: "Este documento não está mais disponível para assinatura. Ele pode ter sido cancelado, ter vencido ou já ter sido assinado." (o servidor não diferencia as causas em `sign_my_link`; a tela não afirma uma delas);
  - `not_your_turn`: "Ainda não é a sua vez de assinar este documento.";
  - `email_not_confirmed`: "Confirme seu e-mail para assinar." com "Ir para Conta";
  - `aal2_required`: fecha tudo, o roteador leva ao código e volta (sem reexecutar);
  - 401 ou `not_authenticated`: `#/entrar` por replace e volta à Inbox;
  - 429: "Muitas tentativas. Aguarde um pouco e tente de novo."; rede, timeout, 5xx e o resto: "Não foi possível abrir agora. Tente de novo."
- **RN9. Duas fontes, falha independente.** As duas leituras partem juntas. Se uma falha e a outra funciona: a tela mostra os itens da fonte que veio e, no lugar da outra, um `.banner.warn` com "Tentar de novo" só dela (texto próprio por origem). Se as duas falham: estado de erro total. A falha de Fundos **nunca** esconde os documentos do Sign (e vice-versa). Resposta fora de ordem, ou que chega depois de sair da rota, é descartada (`morto`/`seq`). "Tentar de novo" de uma fonte lê só aquela.
- **RN10. Sem vínculo com o Detalhe.** O `id` é de signatário: nenhum link da Inbox usa `#/documentos/<id>` e nenhum teste deve esperar o Detalhe. Quem é dono e signatário do mesmo envelope vê o mesmo documento em "Documentos" (dono) e em "Para assinar" (signatário), em telas separadas e sem duplicar dado.
- **RN11. Muitos dados e ordem.** A ordem é a do servidor (`coalesce(signed_at, notified_at, created_at) desc`); o cliente não reordena. Cada faixa mostra até 50 itens por vez e "Mostrar mais N" (local, sem nova chamada). As RPCs não paginam e não limitam o total (achado 3): a meta é medir com 200 e 1.000 itens (Orçamento); se passar do limite, paginação no servidor em migração nova (P2.8-07).
- **RN12. Estado vazio honesto.** Vazio (nenhum item nas duas fontes): "Nenhum documento para assinar" + "Aqui aparecem os documentos enviados para o e-mail da sua conta. Documentos cancelados ou com o prazo vencido não aparecem." + botão "Ir para Documentos". Não se promete que "nada foi enviado": o e-mail do convite pode ser diferente do da conta, e o texto não afirma o contrário.
- **RN13. Segurança de DOM.** Todo texto de terceiro (nome do documento, `from`, `fund`, `code`) entra por `h()`, `setKids` ou `textContent`; nunca `innerHTML`. `<script>`, `<img onerror>`, aspas, emoji e RTL aparecem literais (`dir="auto"` nos nomes). Nenhum PDF é lido nesta tela. O `href` de links internos passa por `safeHashHref`; a URL de `assinar.html` é montada só pelo caminho da RN7.
- **RN14. Retorno pós-login e aviso de entrada fria.**
  1. `#/documentos/para-assinar` entra na `WHITELIST` (exata) e, portanto, em `safeDe` e no destino guardado pelo gate, por `sessionEnded` e no ramo do MFA.
  2. Sem sessão, na primeira carga, com esse hash, o aviso da tela de entrar é `entrarDoc` ("Entre na sua conta para ver o documento."), sem "Sua sessão terminou" (hipótese: reaproveita o texto existente com condição estendida; sem texto novo).
  3. Onboarding incompleto: o destino fica guardado e `afterLogin` leva à Inbox depois do onboarding.
- **RN15. Menu ativo.** "Para assinar" fica com `aria-current="page"` só na nova rota; "Documentos" não acende nela e continua aceso em `#/documentos` e no Detalhe por UUID (AC de não regressão da 2.2, D2.2-k).
- **RN16. Foco e leitor de tela.** `h1` recebe o foco a cada entrada na rota. "Tentar de novo" com sucesso leva ao `h1`; com nova falha, à mensagem de erro (`role="alert"`). "Atualizar": o foco fica no botão e o resultado é anunciado em `role="status"`. "Mostrar mais": foco no primeiro item novo. Todo ícone tem texto; a informação nunca depende só de cor.
- **RN17. Escopo de papel.** Nenhuma ação de dono (lembrar, cancelar, baixar) existe aqui. Nenhum botão "Recusar" (é Parte 3).
- **RN18. Conferência do servidor é a autoridade.** O que a tela mostra pode estar velho (outra aba, outro aparelho): por isso toda falha de "Assinar" relê a lista (RN8) e a leitura é manual (D2.8-h). A tela não deduz "pode assinar" além do que o servidor devolveu.

## Estados
| Estado | O que a tela mostra | Saída |
| --- | --- | --- |
| **Carregando** | `.page-head` com título e `loading('Carregando documentos para assinar')` (`role="status"`); "Atualizar" desativado. Timeout de 15 s do `timedFetch` | espera; vira erro de rede |
| **Sucesso (com itens)** | `.page-sub`, faixas com itens, ações | "Assinar", menu |
| **Vazio** | RN12 | "Ir para Documentos", menu |
| **Parcial** (uma fonte falhou) | itens da outra fonte + `.banner.warn` da que falhou, com "Tentar de novo" (RN9) | "Tentar de novo" daquela fonte |
| **Erro total** (rede, 5xx, 429, resposta que não é array, módulo não baixou) | `.banner.danger role="alert"` com o texto do tipo e "Tentar de novo"; menu segue | "Tentar de novo" |
| **Sem permissão** | e-mail não confirmado (`email_not_confirmed`): `emptyState` "Confirme seu e-mail para ver seus documentos para assinar." + "Ir para Conta". 403 ou `42501`: "Você não tem acesso a esta lista." + "Ir para Documentos". Sessão morta: `#/entrar` (RN14) | saída em cada um |
| **MFA pendente** (`aal2_required`) | etapa do código (roteador) e volta | roteador |
| **Abrindo** (depois de "Assinar") | botão "Abrindo…" com `aria-busy`; demais "Assinar" `aria-disabled` | navega a `assinar.html` ou volta com erro (RN8) |
| **Erro ao abrir** | `ins-res` `role=alert` com o texto do mapa `MSG_INBOX` + "Dispensar"; lista relida | "Assinar" de novo, menu |
| **Faixa grande** | até 50 itens + "Mostrar mais N" | "Mostrar mais" |
| **Muitos dados** | 200 e 1.000 itens, nome de documento de 140 caracteres sem espaço, `from` de 160, nome de fundo de 120 | n/a |
| **Duas abas** | assinar em outra aba aparece ao "Atualizar" ou ao reabrir a rota; `not_open`/`not_found` ao clicar vira mensagem e releitura | n/a |

## Dados lidos e escritos (RPCs, tabelas, fonte única)
- **Leitura (contrato esperado):**
  - `sign_env_inbox() returns jsonb`: array de `{id uuid (signatário), name text, from text|null, status 'pending'|'signed' (outros: RN3), waiting boolean, sent_at timestamptz, signed_at timestamptz|null, code text}`. `from` é o nome ou o e-mail do remetente (texto livre de terceiro).
  - `sign_my_documents() returns jsonb`: array de `{id uuid (signatário), name text, fund text, status 'draft'|'sent'|'signed', sent_at, signed_at|null, code text}`.
  - **DEP-MIG opcional (P2.8-02):** `expires_at` em `sign_env_inbox`. Sem ele a tela omite o prazo.
  - Fontes: envelopes em `sign_envelopes`/`sign_env_signers` (Sign); coleções em `fund_collections`/`fund_collection_signers`/`funders` (Partners). A pessoa continua em `profiles`; nada dela é copiado.
- **Escrita (indireta, só pedida):** `sign_env_my_link(p_signer uuid) returns jsonb {token}` e `sign_my_link(p_signer uuid) returns jsonb {token}`. Efeito no servidor: novo `token_hash` e `attempts = 0`; `sign_env_my_link` não grava evento nem envia e-mail (spec 2.6, achado 7, e migração M7). **Não grava nada no Sign pela tela.**
- **Novas funções em `lib/api.js`:** `inboxSign()`, `inboxFundos()`, `fundoMyLink(signerId)`. `envMyLink` já existe (2.6) e valida o token; `fundoMyLink` segue o mesmo molde com o prefixo `col_`. Tabelas novas: nenhuma.
- **Dependência de banco que a tela não esconde:** as duas leituras e os dois `my_link` precisam de `grant execute` a `authenticated` e do portão de MFA (`_sign_aal_ok` nas versões da migração `20261130140000`). Em produção hoje a Parte 1 e a Parte 2 não estão aplicadas: conferir o que existe.

## Textos da interface (PT-BR exatos)
- **Título:** `h1` "Documentos para assinar". Aba: "Documentos para assinar". Menu: "Para assinar". Botão: "Atualizar". Anúncio: "Atualizado às HH:mm".
- **`.page-sub`:** "1 documento aguardando a sua assinatura" · "N documentos aguardando a sua assinatura" · "Nenhum documento aguardando a sua assinatura agora."
- **Faixas:** "Para assinar agora (N)" · "Aguardando a sua vez (N)" · "Já assinados (N)".
- **Item:** "Enviado por {from}" · "Fundo {fund}" · "Enviado em dd/mm/aaaa" · "Você assinou em dd/mm/aaaa HH:mm" · "Você assinou" · "Código do documento (início): {code}" · "Documento sem nome".
- **Selos (`SIT_INBOX`):** "Aguardando a sua assinatura" · "Ainda não é a sua vez" · "Ainda não liberado para assinatura" · "Você assinou" · "Situação desconhecida".
- **Frases:** "Você receberá o convite quando os signatários anteriores assinarem." · "Ao abrir, o link enviado por e-mail deixa de valer. Use sempre este botão."
- **Botões:** "Assinar" (`aria-label` "Assinar {nome do documento}") · "Abrindo…" · "Mostrar mais N" · "Tentar de novo" · "Dispensar" · "Ir para Documentos" · "Ir para Conta".
- **Vazio:** "Nenhum documento para assinar" · "Aqui aparecem os documentos enviados para o e-mail da sua conta. Documentos cancelados ou com o prazo vencido não aparecem."
- **Aviso de fonte parcial (hipótese de texto):** Sign: "Não foi possível carregar seus documentos do Lottus Sign agora." Fundos: "Não foi possível carregar seus documentos de fundos agora."
- **Erros de leitura:** rede "Sem conexão. Verifique a internet e tente de novo." · geral "Não foi possível carregar seus documentos agora. Tente de novo." · 429 "Muitas tentativas. Aguarde um pouco e tente de novo." · módulo "Não foi possível abrir esta tela agora. Tente de novo."
- **Erros de "Assinar" (`MSG_INBOX`):** conforme RN8.
- **Sem permissão:** "Confirme seu e-mail para ver seus documentos para assinar." · "Você não tem acesso a esta lista."
- **Aviso na entrada:** `entrarDoc` "Entre na sua conta para ver o documento." (texto existente) · `sessao` "Sua sessão terminou. Entre de novo para continuar."
- Zero `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`pending`, `signed`, `waiting`, `draft`, `sent`, `not_open`, `not_your_turn`, `email_not_confirmed`) em nenhum nó de texto. **Zero `[preencher]` nesta tela**: ela não tem texto jurídico.

## Layout por faixa
- **320 a 640 (celular):** uma coluna. Ordem: `h1`, `.page-sub`, "Atualizar", avisos, faixas. Cada item é um cartão (`.list-row.dup` como a lista da 2.1): nome, origem, selo, datas e código empilhados; "Assinar" em largura total, >= 44 px, abaixo do texto. Nome de 140 caracteres sem espaço e `from` de 160 quebram (`overflow-wrap:anywhere`), nunca estouram.
- **641 a 1023 (tablet):** uma coluna; item em duas colunas (texto e selo à esquerda, ação à direita), sem rolagem horizontal.
- **>= 1024 (desktop):** itens em linha com colunas Documento, Origem, Situação, Data, Ação (tabela como a da 2.1 ou grade equivalente; o Designer decide). Em 1920 e 2560 o conteúdo tem o mesmo teto de largura da lista e do Detalhe (~1.160 px, centrado; o Designer fixa).
- 320 a 2560 px, claro e escuro: sem corte, sem sobreposição, sem rolagem horizontal da página, zoom 200% sem perda, alvos de toque >= 44 px, contraste AA nos selos `muted`.
- CSS novo **só no fim** de `styles.css`, bloco comentado "2.8 inbox", seletores `.ins-*`, sem editar regra existente; reaproveita `.page-head`, `.card`, `.tag`, `.banner`, `.empty`, `.list-row`.

## Orçamento de desempenho (medir, não estimar)
- **JS de entrada:** delta do roteador (`WHITELIST`, `ROUTES`, condição do flash), `NAV` e as três funções de `api.js` (hipótese: <= +0,3 kB gzip). O teto do `t-seg` é apertado: o delta é **declarado** e o teto sobe por decisão registrada, sem aumento silencioso.
- **JS lazy:** `views/inbox.js` + `lib/inbox.js` <= 4 kB gzip (hipótese; a 2.2 e a 2.6 estouraram o orçamento de módulo lazy: declarar o real). CSS <= +0,8 kB gzip (hipótese).
- **Banco:** `sign_env_inbox` p95 <= 150 ms com 200 envelopes do e-mail e com 1.000 (hipótese, a medir com `EXPLAIN`; a consulta faz `lower(s.email) = v_email` e uma subconsulta `exists` por linha, e o índice por `lower(email)` **não foi verificado**). `sign_my_documents`: **não medido** (T-06), meta igual, status "não verificado". Payload sem PDF (conferir).
- **Rede:** 2 leituras em paralelo ao montar (nenhuma em série), 1 por "Atualizar", 1 por "Tentar de novo" de fonte; "Assinar": exatamente 1 chamada por intenção (contador no fake).
- **Tela:** primeira pintura <= 100 ms de script com 50 itens em CPU 4x mais lenta (hipótese); "Mostrar mais" <= 50 ms; sem tarefa longa > 200 ms; LCP <= 2,5 s em 4G intermediário (meta do manual).
- Não medido = "não verificado".

## Critérios de aceite (testáveis)
Playwright contra o fake local (`scripts/sign-local/testes/fake-sign.cjs`), arquivo novo `t-inbox.cjs`; funções puras em Node (`t-inbox-puro.cjs`); banco em `SIGN_DB` isolado.

**O que adicionar ao fake (fixtures):** `rpc/sign_env_inbox` e `rpc/sign_my_documents` com: 0 itens, 1 por faixa, itens de todos os `status` (`pending`, `signed`, `draft`, `sent`, `declined`, desconhecido), `waiting` verdadeiro e falso, 5, 200 e 1.000 itens, nome de 140 caracteres sem espaço, `from` de 160, `fund` de 120, `from` nulo, `fund` nulo, `code` ausente, `id` inválido, `cpf`/`pdf_b64`/`token`/`email` indevidos no payload, `<script>` e `<img onerror>`; `rpc/sign_env_my_link` e `rpc/sign_my_link` (token válido, token fora do formato, `not_open`, `not_found`, `not_your_turn`, `email_not_confirmed`, `aal2_required`, 429, 500, rede, lento 3 s, 401); modos de uma fonte falhando e a outra não; contador de requisições por rota; navegação a `/assinar.html?t=` interceptada (o teste confere a URL sem carregar a página).

- **AC1 (funções puras, Node).** Tabela de `faixaDe` e `situacaoDe` em todos os ramos da RN3 e RN6 (Sign: `pending`/`waiting` true e false, `signed`; Fundos: `sent`, `draft`, `signed`; `status` desconhecido, ausente, `{}`, array vazio, item `null`; sem lançar); lista branca da RN2 (descarta `cpf`, `token`, `pdf_b64`, `email`); mapa `MSG_INBOX` cobre `not_open`, `not_found`, `not_your_turn`, `email_not_confirmed`, rede, 429; validação de token (`env_`+64 hex e `col_`+64 hex aceitos; prefixo trocado, 63 e 65 hex, maiúsculas e vazio recusados).
- **AC2 (rota, menu e vínculos).** Com sessão válida, `#/documentos/para-assinar` abre a Inbox (não a tela "em construção" nem "Página não encontrada"); `h1` com foco; aba "Documentos para assinar"; item "Para assinar" com `aria-current="page"` e "Documentos" **sem** ele; em `#/documentos` e `#/documentos/<uuid>` o item "Documentos" continua aceso e "Para assinar" não; `#/documentos/para-assinar/x` cai em "Página não encontrada" com saída.
- **AC3 (faixas e itens).** Para cada fixture, o item cai na faixa e mostra o selo, as linhas e as datas exatos da RN3, RN4 e RN6; contadores "(N)" corretos; faixa vazia não é desenhada; `.page-sub` certo com 0, 1 e N; data ausente: linha omitida, nunca "Invalid Date"; `from`/`fund` ausente: linha omitida sem "null".
- **AC4 (CPF e dado pessoal).** Payload com `cpf` de 11 dígitos, com e sem pontuação, e `email`: nenhum aparece no DOM, em `localStorage`, `sessionStorage`, URL, console, `title` nem `data-*`. Não existe campo, botão ou texto de CPF na tela.
- **AC5 (abrir, Sign).** "Assinar" em item pendente: 1 `sign_env_my_link` com corpo exatamente `{p_signer: id}`; com token válido a navegação vai a `<origem>/assinar.html?t=env_...`; durante a chamada o botão tem `aria-busy` e os demais "Assinar" `aria-disabled`; clique duplo, Enter e Espaço repetidos = 1 chamada. Item `waiting` **não tem** botão "Assinar" e mostra "Ainda não é a sua vez". O token não aparece em console, storage, `title`, `data-*`, toast nem na URL do Sign.
- **AC6 (abrir, Fundos).** Idem com `sign_my_link` e prefixo `col_`; corpo exatamente `{p_signer: id}`; fixture `draft` sem botão com "Ainda não liberado para assinatura".
- **AC7 (token inválido).** Token com formato errado: nada é aberto, mensagem genérica "Não foi possível abrir agora. Tente de novo.", botão volta; nenhum token no DOM.
- **AC8 (erros de "Assinar").** Para `not_open`, `not_found`, `not_your_turn`, `email_not_confirmed`, `aal2_required`, 401, 429, 500 e rede: texto exato da RN8, `role="alert"`, "Dispensar", lista relida (1 releitura), foco na mensagem; `email_not_confirmed` oferece "Ir para Conta"; `aal2_required` leva ao código e volta; 401 leva a `#/entrar` com aviso `sessao` e volta à Inbox; nenhuma chamada é reexecutada sozinha.
- **AC9 (duas fontes).** Sign falha e Fundos funciona: itens de Fundos visíveis + aviso do Sign com "Tentar de novo" que relê **só** o Sign; o inverso idem; as duas falham: erro total; as duas chamadas saem **em paralelo** (a segunda parte antes de a primeira responder, medido no fake); resposta atrasada de uma leitura antiga é descartada (0 render).
- **AC10 (estados).** Carregando (`role="status"`, "Atualizar" desativado); vazio com o texto exato e "Ir para Documentos"; erro total com texto por tipo, `role="alert"` e "Tentar de novo" (duplo clique = 1 requisição por fonte; sucesso leva o foco ao `h1`; nova falha leva à mensagem); `email_not_confirmed` e 403 com o texto e a saída certos; módulo que não baixa = erro com "Tentar de novo".
- **AC11 (retorno pós-login).** (a) Sem sessão, `#/documentos/para-assinar` em navegador novo: `#/entrar` com "Entre na sua conta para ver o documento."; depois do login, cai na Inbox, não em `#/documentos`. (b) Sessão expirada durante o uso: aviso `sessao` e volta. (c) MFA (aal1): etapa do código e depois a Inbox. (d) Onboarding pendente: onboarding e depois a Inbox. (e) `de=` com valor fora da lista continua indo ao destino padrão (regressão).
- **AC12 (muitos dados).** 200 itens: 50 por faixa + "Mostrar mais N" (foco no primeiro item novo, anúncio "Mostrando X de Y", botão some ao esgotar); 1.000 itens sem tarefa longa > 200 ms; ordem igual à do servidor.
- **AC13 (XSS e privacidade).** `<script>`, `<img onerror>`, aspas, emoji e RTL em `name`, `from`, `fund` e `code` aparecem literais; `window.__xss` nulo; nenhum `innerHTML` no código novo (grep). Nome de documento, remetente e fundo não aparecem em console, URL, storage, `title` nem `data-*`.
- **AC14 (texto).** `t-texto.cjs` ampliada: em cada estado, largura e tema, nada de `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`pending`, `signed`, `waiting`, `draft`, `not_open`); **zero** `[preencher]` nesta tela.
- **AC15 (capturas).** 320, 360, 375, 768, 1024, 1280, 1920 e 2560, claro e escuro, nos estados: sucesso com as 3 faixas, só uma faixa, vazio, carregando, erro total, parcial, sem permissão, "Abrindo…", erro ao abrir, 200 itens, nome de 140 caracteres sem espaço, `from` de 160. Sem rolagem horizontal da página (largura do documento = largura da janela; lista os elementos que passam da borda), alvos >= 44 px, contraste AA nos selos `muted`. **O verificador abre e olha todas as capturas.**
- **AC16 (teclado e leitor).** Tab percorre: pular para o conteúdo, menu, "Atualizar", cada "Assinar", "Mostrar mais". Foco visível, sem armadilha, zoom 200% sem sobreposição. Leitor de tela real: não testado (declarar).
- **AC17 (banco `sign_env_inbox`, `SIGN_DB`).** Dois usuários com e-mails distintos: A vê só os seus; B não vê o de A; trocar `p_signer` de A na chamada de B a `sign_env_my_link` dá `not_found`; `anon` sem execução; sem e-mail confirmado = `email_not_confirmed`; com MFA e token aal1 = `aal2_required`; envelope cancelado, recusado ou vencido **não** aparece para quem não assinou; quem assinou continua aparecendo mesmo com o envelope cancelado depois; sequencial: `waiting` verdadeiro para o 2º e falso para o 1º, e `not_your_turn` ao pedir o link do 2º; nenhum CPF nem PDF no JSON; `EXPLAIN` com 200 e 1.000 itens; e-mail com caixa mista casa (lower).
- **AC18 (banco Fundos).** **Não verificado** por falta de ambiente (T-06). Para o relatório: o contrato do front (AC6, AC9) é testado com fake; as perguntas abertas (`draft` em coleção aberta, `not auto`, `sign_my_link` só com `sent`) ficam para o primeiro ambiente com as tabelas do Partners (branch Supabase ou cópia sanitizada). Se esse ambiente não existir na verificação, o veredito da 2.8 é "Aprovada com ressalvas" **só para a origem Sign** e a origem Fundos fica "não verificada" (R8 da Parte 2).
- **AC19 (ponta a ponta com a Parte 3).** **DEP-3.1: não verificado nesta seção.** O token `env_` emitido pela Inbox abre `assinar.html` e assina; o item passa a "Já assinados". Hoje `assinar.js` não trata `env_` (achado 9): o teste só confere a URL e o formato do token.
- **AC20 (regra 14).** `node scripts/check.mjs` limpo; reverificação da tabela abaixo concluída; `t-shell` 30 execuções seguidas; `mapa-de-vinculos.md` atualizado na mesma entrega.

## Regra 14: o que dispara reverificação (2.8)
| O que muda | Limite desta entrega | O que reverificar |
| --- | --- | --- |
| `lib/router.js` | `WHITELIST` ganha `#/documentos/para-assinar`; `ROUTES` ganha a entrada da nova view; a condição do flash `entrarDoc` passa a cobrir a nova rota. **Sem mudar** `afterLogin`, `canLeave`, o guard nem `DOC_RE` | login e retorno (`de=`), onboarding, recuperar senha, 1.6 (MFA), `pageshow`, guard de formulário sujo, 2.1 (`t-docs`), 2.2 (`t-detalhe`, retorno do e-mail), assistente (`t-envio`) |
| `views/shell.js` | só um item novo em `NAV` | 1.0 (menu), 2.1, 2.2, 2.3 a 2.6; `t-shell` 30 vezes |
| `views/entrar.js` | nada (reusa `entrarDoc`) | `t-ac` (se a condição do flash mudar o texto) |
| `app.js` | registro lazy de `inbox.js` | `#/plano`, "Página não encontrada", `#/envio/novo/*`, `#/documentos/<uuid>` |
| `lib/api.js` | `inboxSign`, `inboxFundos`, `fundoMyLink`; **`classify` e `callRpc` não mudam** | testes de erro de 1.1, 1.2, 1.4, 1.5, 1.6, 2.1, 2.6 |
| `lib/ui.js`, `lib/fmt.js`, `lib/status.js`, `documentos.js`, `detalhe*.js` | **nenhuma alteração** (se mudar, abre reverificação ampla) | n/a |
| `styles.css` | bloco novo no fim, `.ins-*` | capturas de 1.0, 1.1, 1.3 a 1.6, 2.1 e 2.3 a 2.6 em 320, 768 e 1280 |
| `scripts/sign-local/testes/fake-sign.cjs` | só o que está listado acima | `t-docs`, `t-shell`, `t-ac`, `t-envio`, `t-detalhe` |
| `mapa-de-vinculos.md` | ver abaixo | atualizar na mesma entrega |
| Banco | **nenhuma migração obrigatória**; opcional P2.8-02 (`expires_at`) | se existir: `sign_env_inbox` (consumidores: só a 2.8), testes `t-seg-db` e `t-p2-db` |

## Mapa de Vínculos (linhas novas)
| Seção de origem | Elemento | Destino | Existe volta? | Verificado em |
| --- | --- | --- | --- | --- |
| Menu lateral (todas as telas logadas) | "Para assinar" | `#/documentos/para-assinar` | sim: menu | [a preencher na verificação] |
| Inbox | "Assinar" (Sign) | `sign_env_my_link` e `assinar.html?t=env_…` | sim: Voltar do navegador relê a Inbox; ponta a ponta DEP-3.1 | idem |
| Inbox | "Assinar" (Fundos) | `sign_my_link` e `assinar.html?t=col_…` | sim: idem | idem |
| `assinar.html` (depois de assinar) | volta ao Sign | `#/documentos/para-assinar` (Parte 3 define o botão; **hipótese**) | a definir na 3.1 | [Parte 3] |
| Inbox | "Ir para Documentos" (vazio) | `#/documentos` | sim | idem |
| Inbox | "Ir para Conta" (e-mail não confirmado) | `#/conta/perfil` | sim: menu | idem |
| Inbox | sessão morta | `#/entrar`, volta à Inbox | sim | idem |
| Link do e-mail do signatário | **não passa pela Inbox** (vai direto a `assinar.html`) | n/a | n/a | n/a |

## Fora do escopo
Assinar, confirmar CPF, aceitar termos e recusar (Parte 3: `assinar.html`); ver ou baixar o PDF ou o relatório do documento já assinado (Partes 2.7, 3.5 e 4); Detalhe do documento para o signatário; selo de contagem no menu; notificação push ou por e-mail de "novo documento"; lembrete automático; filtro, busca e ordenação do usuário na Inbox; "Recusar" e "Pedir novo link ao remetente"; arquivamento ou exclusão de item; mostrar CPF (mesmo mascarado), e-mail do remetente ou da conta; prazo "Vence em" sem migração (P2.8-02); paginação no servidor (P2.8-07); migração, aplicação em produção e alteração de RPC; texto jurídico, nível de assinatura, ICP, SMS e WhatsApp.

## Riscos
- **R2.8-1 (alta, bloqueia G7).** O token `env_` emitido por "Assinar" não tem página que o aceite (`assinar.js`, Parte 3, P2.3-A1). A seção não vai a produção antes da 3.1; em homologação o item Sign leva a "Link indisponível".
- **R2.8-2 (alta).** Abrir **invalida o link do e-mail** (e o token anterior em outra aba). Mitigação: frase de ajuda (RN7). Risco de confusão com duas abas abertas.
- **R2.8-3 (média).** A origem Fundos não é verificável localmente (T-06). Qualquer resposta diferente do contrato (por exemplo `draft` em coleção aberta, `auto`) só aparece no primeiro ambiente com as tabelas do Partners.
- **R2.8-4 (média).** Sem `expires_at` o usuário não vê prazo, e documento vencido some sem aviso (achados 5 e 6). Mitigação: texto do estado vazio e P2.8-02.
- **R2.8-5 (média).** `sign_env_inbox` e `sign_my_documents` não têm limite nem paginação e o filtro é por `lower(email)`. Pode haver varredura sem índice funcional (não verificado). Medir (AC17).
- **R2.8-6 (média, LGPD).** O `from` mostra nome ou e-mail do remetente a quem recebe; é o dado que o próprio e-mail do convite já traz. Mesmo assim fica como pergunta de DPO (P2.8-08). O CPF não é exibido (RN5).
- **R2.8-7 (média).** Quem tem a conta com um e-mail diferente do que recebeu o convite não vê o item. O texto do vazio não promete o contrário (RN12).
- **R2.8-8 (média).** O gate de onboarding exige perfil completo para quem só quer assinar (P2.8-03).
- **R2.8-9 (baixa).** `waiting` e a promessa "você receberá o convite" dependem do e-mail sair (T-07, R4 da Parte 2); a frase pode ser trocada por uma neutra sem mudar o contrato.
- **R2.8-10 (baixa).** Mudar `router.js` e `NAV` reabre telas aprovadas (regra 14).
- **R2.8-11 (baixa).** As leituras só passam a VOLATILE com a M7 (não aplicada); a tela não depende disso.

## O que NÃO inventar
- Nenhum texto jurídico, preço, limite, cota, prazo de validade ou de entrega de e-mail; nenhum "válido", "concluído" ou "entregue".
- Nenhum CPF, e-mail ou IP; nenhuma data que o payload não traz (não derivar "vence em" de outro campo).
- Nenhum botão "Assinar" para item sem `id` válido, `waiting`, `draft` ou status desconhecido.
- Nenhuma afirmação de efeito que o servidor não confirmou ("link enviado", "documento cancelado" sem prova).
- Se um dado não vier, omitir a linha; nunca preencher.

## Perguntas pendentes (registrar em pendencias.md)
Ao **Yuri** (jurídico, produto, produção; recomendação primeiro, uma por vez quando for o momento):
- **P2.8-01 (produto/jurídico).** Mostrar documentos de fundos (Partners) dentro do Sign. **Recomendação:** sim, em faixas com o nome do fundo, porque a ficha da Parte 2 já prevê (jornada 7) e o dado é do próprio signatário. Precisa de OK por tocar dado de outra plataforma; se ele preferir só Sign, a origem Fundos sai e nada mais muda. Texto de aviso sobre tratamento do dado do fundo: `[preencher]` (jurídico).
- **P2.8-08 (LGPD/DPO).** Exibir o nome ou e-mail do remetente (`from`) na Inbox. **Recomendação:** manter, igual ao e-mail do convite. Texto de base legal, se exigido: `[preencher]`.
- **P2.8-09 (produção).** Quando a 2.8 puder ir a produção: depende da 3.1 e das migrações da Parte 1 e 2 (aplicar só com OK, backup, transação única). Nenhuma ação nesta seção.

Ao **Arquiteto** e ao **Designer** (técnicas, reversíveis, não bloqueiam a construção):
- **P2.8-02 (Arquiteto).** Acrescentar `expires_at` ao `sign_env_inbox` (migração nova, não aplicada). Recomendação: sim, uma linha, para mostrar "Vence em".
- **P2.8-03 (Arquiteto/Maestro).** Dispensar o onboarding de quem só assina. Recomendação: manter o gate (sem mudar o roteador) e registrar.
- **P2.8-04 (Designer).** Link para a Inbox também no `page-head` de Documentos. Recomendação: depois, para não reabrir a 2.1.
- **P2.8-05 (Designer).** Selo de contagem no menu. Recomendação: fora da v1.
- **P2.8-06 (Designer).** Frase de "Aguardando a sua vez" neutra ou com promessa de convite. Recomendação: a neutra "Você receberá o convite quando for a sua vez." se o e-mail do remetente não puder ser garantido.
- **P2.8-07 (Arquiteto).** Paginação no servidor se a medição passar de 150 ms. Recomendação: cliente na v1, medir.
- **P2.8-10 (Designer).** Uma lista por faixa com rótulo de origem (hipótese desta spec) ou duas áreas (Sign e Fundos). Recomendação: a lista por faixa.
- **P2.8-11 (Maestro).** Fechar P2.2-05 ao aprovar a 2.8; avançar P2-R8 (a origem Fundos fica "não verificada" sem ambiente) e P2.3-A1/P2.6-03 (mesma trava: depende da 3.1).

## Próximo passo
`arquiteto` confere os achados 1 a 12 e responde P2.8-02, P2.8-03 e P2.8-07; `designer` fecha P2.8-04 a P2.8-06 e P2.8-10; Maestro libera o `desenvolvedor` (G3) e depois chama `verificador` (somente esta spec, o caminho do construído e o checklist da Fase 4) e `auditor-dados` (blocos 4 e 5 para `sign_env_inbox`/`sign_env_my_link`; Fundos marcado "não verificado").

