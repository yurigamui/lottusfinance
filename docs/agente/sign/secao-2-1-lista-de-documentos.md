# Seção: Sign / Parte 2 / 2.1 Lista de documentos

Status: especificação (Fase 3.0). Nada foi construído, executado nem gravado em arquivo. Rota `#/documentos`, que hoje é a tela "em construção" de `construcao.js`. Custo zero. Preço, plano e jurídico não entram. Itens marcados como **hipótese** precisam de conferência do Designer, do Arquiteto ou do Yuri.

Arquivo de destino sugerido: `/home/user/lottusfinance/docs/agente/sign/secao-2-1-lista-de-documentos.md`.

Leituras feitas: `parte-2-envio-e-acompanhamento.md`, `ux-alinhamento.md`, `pendencias.md`, `mapa-de-vinculos.md`, `secao-1-6` e o trecho inicial da `secao-1-4`. No código li `construcao.js`, `views/shell.js`, `lib/{router,ui,api,fmt}.js`, trechos de `styles.css` e de `entrar.js`, e `sign_env_list` e as constraints de status em `/root/sign-schema.sql` (só leitura, nada copiado). Não li `app.js` por inteiro, `decisoes.md` (a busca por títulos não achou nada), o fake nem `_headers` além da busca.

**Achados no código que mudam o desenho (o desenvolvedor deve conferir):**
1. `ui.js` já tem `STATUS` com 7 entradas (inclui `rascunho`) e `statusTag(chave)`. Falta a função pura que deriva a chave a partir do envelope (RN7), e falta tirar o Rascunho (P2-01).
2. `.tag.muted`, `.hide-sm`/`.show-sm`, `.banner`, `.tabs`, `.list-row.dup` e `.table-wrap` já existem em `styles.css`. `.hide-sm`/`.show-sm` trocam em 640 px.
3. `sign_env_list` **não devolve** `updated_at`, `cancelled_at` nem motivo de recusa. Devolve: `id, name, status` (já com `expired` derivado), `created_at, completed_at, expires_at, sequential, code` e `signers[id, name, email, status, signed_at]`. Não devolve CPF.
4. `fmtData` já existe em `verificacao-contato.js` (dd/mm/aaaa, America/Sao_Paulo). `fmt.js` não tem formatador de data.
5. O roteador casa só hashes exatos (`ROUTES[hash]`). Não existe rota para `#/documentos/<id>`.
6. A10-B3 (confirmado no código): no `catch` do gate em `router.js` só `email_not_confirmed` é tratado. Com `sign_me` em 401 o shell monta, e `shell.loadMe` mostra o aviso "Não foi possível carregar seus dados. Verifique sua conexão.", que é falso para sessão morta.
7. `classify` não reconhece `not_authenticated`, que é o que `sign_env_list` levanta sem `auth.uid()`. Hoje isso cai em `geral`.
8. `sessionEnded()` do roteador fixa `flash='sessaoDados'`, cujo texto é "Sua sessão terminou. Entre de novo; seus dados continuam aqui.". Numa lista não há rascunho a guardar, então esse texto promete algo falso.
9. Os testes `t-senha.cjs`, `t-perfil.cjs` e `t-comp.cjs` citam `STATUS`, `statusTag` ou `rascunho`. Remover o Rascunho pode quebrá-los.

---

## Objetivo e papéis com acesso
O usuário logado, com e-mail confirmado, vê os envelopes que ele criou, acha um pelo status ou pelo nome e abre o Detalhe. É a tela inicial depois do login (passos 6 e 7 da jornada de ouro) e a que cria o mapa único de selos de status.
- **Papel:** só o dono. A RPC usa `auth.uid()` e nenhum parâmetro de dono (RN2 da Parte 2). Não há papel de leitura de terceiros.
- **Sem identidade verificada:** pode ver a lista (vazia ou antiga). A identidade só é exigida no envio.
- **Sem sessão:** vai para `#/entrar` com `de=#/documentos` (já está na lista branca).
- **Sessão aal1 com MFA ativo:** o roteador já devolve à etapa do código (1.6). A 2.1 não trata isso.

## Decisões desta ficha (registrar em decisoes.md; modo autônomo, o Yuri revê)
- **D2.1-a. Estado derivado fora do DOM.** A derivação do status fica em `js/lib/status.js`, puro, sem DOM e sem `Date.now()` escondido: `statusDe(env, agora = Date.now())` devolve uma chave de `STATUS` ou `null`. `STATUS` e `statusTag(chave)` continuam em `ui.js`, que é a única fonte dos selos (Partes 2 a 4). `rascunho` sai do mapa (fecha P2-01). Desconhecido continua como "Status desconhecido" (já existe em `statusTag`).
- **D2.1-b. Rota provisória do Detalhe.** Cada linha leva a `#/documentos/<id>`. Como a 2.2 ainda não existe, o roteador ganha a rota dinâmica `#/documentos/<uuid>` (regex de UUID), que abre uma tela provisória "em construção" com saída "Voltar para Documentos". Sem isso a linha cairia em "Página não encontrada", o que é saída, mas engana. Fica fora da lista branca do `de=` (a 2.2 decide o retorno do e-mail "assinou/recusou", jornada 8). **Hipótese:** o Arquiteto confirma.
- **D2.1-c. Coluna de data = "Criado em"** (diverge de "Atualizado em" do ux-alinhamento, item 5, e da ficha).
  - Motivo 1: o RPC não traz `updated_at`, `cancelled_at` nem data de recusa. Qualquer "atualizado" derivado seria impreciso para Cancelado e Recusado, e isso seria dado inventado.
  - Motivo 2: o servidor ordena por `created_at desc`, e uma coluna "Atualizado" em lista ordenada por criação pareceria desordenada.
  - Abaixo da data entra uma segunda linha só com dado real: "Vence em dd/mm/aaaa" (Enviado ou Aguardando), "Venceu em dd/mm/aaaa" (Expirado), "Concluído em dd/mm/aaaa" (Assinado). Cancelado e Recusado ficam sem segunda linha.
  - Passar a "Atualizado em" exige migração (pendência P2.1-01). **Hipótese:** o Designer e o Yuri confirmam.
- **D2.1-d. Busca** por nome do documento **e** por nome ou e-mail dos signatários. O e-mail serve só para casar a busca e nunca aparece na linha, salvo como nome de reserva quando o signatário não tem nome. **Hipótese:** o Designer confirma o escopo.
- **D2.1-e. Filtro de status** em `select.input` com rótulo visível, e não em chips. É a opção que não estoura em 320 px e é acessível por teclado.
- **D2.1-f. Paginação** por "Mostrar mais", 50 por vez, no cliente (P2-05 e RN15). Fica no cliente na v1 e vai para o servidor se a medição reprovar (ver Desempenho).
- **D2.1-g. Um `role="status"`** só no contador de resultados, para anunciar filtro e busca. É uma exceção medida à regra "aria-live só no toast" do ux-alinhamento; o Designer confirma.
- **D2.1-h. A10-B3 resolvido no que é central:** shell e roteador passam a tratar sessão morta (RN12), e a 2.1 usa o mesmo caminho. Isso mexe em `shell.js` e `router.js` (regra 14).

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Menu lateral "Documentos", logo, `.org` | `#/documentos` | sessão válida |
| Login concluído, link `de=` | `#/documentos` (replace) | onboarding feito |
| Botão "Novo envio" (`.page-head`) | `#/envio/novo` (tela "em construção", saída "Ir para Documentos") | sempre, menos no vazio total (o CTA do vazio faz o mesmo papel) |
| Linha (nome, "Abrir", ou clique na linha) | `#/documentos/<id>` (provisória, D2.1-b) | `id` UUID válido |
| "Tentar de novo" | nova leitura de `sign_env_list` | estado de erro |
| "Limpar filtros" | zera busca, status e paginação | filtro sem resultado |
| "Mostrar mais N" | mostra mais 50 linhas | existem linhas ocultas |
| Sessão morta (401, `not_authenticated`) | `#/entrar` com replace e aviso (RN12) | sempre |
| `aal2_required` | etapa do código (já feita pelo `onMfa` do roteador) | MFA ativo |
Sem beco: toda tela do fluxo tem menu, "Novo envio", "Abrir" ou "Tentar de novo". A tela de detalhe provisória tem "Voltar para Documentos".

## Regras de negócio
- **RN1. Fonte única.** A lista lê só `sign_env_list` (sem argumentos). Nenhum dado de pessoa é copiado. Nomes e e-mails de signatários são dado do envelope (prova), e nada vai para storage, URL ou console. Os filtros ficam só em memória do módulo, por usuário (RN9).
- **RN2. Campos lidos (lista branca).** `id, name, status, created_at, completed_at, expires_at, sequential` e, de cada signatário, `id, name, email, status, signed_at`. Qualquer outro campo do payload (inclusive um `cpf` que viesse por engano) é ignorado e nunca renderizado. O `code` não aparece na lista (é da 2.2).
- **RN3. Mapa de status (P2-01).** `STATUS = { enviado, aguardando, assinado, recusado, expirado, cancelado }`, com rótulo, classe, ícone e texto sempre juntos. Ícone sem texto não vale. Não existe `rascunho`.
- **RN4. `statusDe(env, agora)` é pura, nunca lança e tem precedência fixa:**
  1. algum signatário `declined` → `recusado`;
  2. `status === 'completed'` → `assinado` (vale mesmo que `expires_at` já tenha passado);
  3. `status === 'cancelled'` → `cancelado`;
  4. `status === 'expired'`, ou `status === 'open'` com `expires_at` válido e `< agora` → `expirado`;
  5. `status === 'open'` e algum signatário `signed` → `aguardando`;
  6. `status === 'open'` → `enviado`;
  7. qualquer outra coisa (status ausente, desconhecido, objeto vazio, `signers` ausente) → `null`, e `statusTag(null)` mostra "Status desconhecido".
  - `expires_at` inválido ou ausente nunca expira. Igualdade com `agora` não expira (o servidor usa `<`).
  - O cliente recalcula a expiração com o relógio local porque a lista pode ter sido lida minutos antes.
- **RN5. Resumo dos signatários.** Linha 1: "k de n assinaram" (com n = 1: "k de 1 assinou"). Linha 2: até 2 nomes separados por vírgula, seguidos de "e mais N" quando passam de 2. Sem nome, usa o e-mail. Sem signatários: "Sem signatários". Nome longo quebra (`overflow-wrap:anywhere`) e nunca estoura a coluna.
- **RN6. Filtro e busca locais.**
  - A busca normaliza (minúsculas, sem acento via NFD, espaços colapsados, `trim`) e casa por `includes`. Texto do usuário nunca vira `RegExp`.
  - A string normalizada de cada item é calculada uma vez, no carregamento.
  - Limite de 100 caracteres no campo. Atraso de 150 ms ao digitar.
  - Filtro de status e busca se combinam (E). O filtro usa a chave de `statusDe`.
  - As opções do select mostram a contagem: "Assinado (3)".
- **RN7. Ordem.** A do servidor (`created_at` decrescente). O cliente não reordena.
- **RN8. Paginação.** 50 linhas por passo. Cada passo mostra "Mostrando x de y". O botão mostra "Mostrar mais N", com N = o menor entre 50 e o que resta. Depois do clique o foco vai para a primeira linha nova. Mudar busca ou filtro volta ao passo 1.
- **RN9. Memória do filtro.** Busca, status e passo ficam em variável do módulo, **por usuário** (compara `session.user.id`; usuário diferente reinicia). Ao voltar do Detalhe o filtro continua. Nunca em `localStorage`, `sessionStorage` ou URL.
- **RN10. Marcação dupla.** A tabela (`.card.flush > .table-wrap > table`, classe `hide-sm`) e a lista de `a.list-row.dup` (`show-sm`) têm as mesmas colunas, ordem e rótulos. Só uma é visível por vez (`display:none` as tira da árvore de acessibilidade). Cada linha tem **um único** link para o Detalhe:
  - tabela: o link "Abrir", com `aria-label="Abrir {nome}"`; o clique no resto da linha também abre, mas ignora cliques em link e seleção de texto;
  - celular: a linha inteira é o link.
- **RN11. Segurança de DOM.** Todo texto (nome do documento, signatário) entra por `h()`, `setKids` ou `textContent`. Nunca `innerHTML`. `<script>`, aspas, emoji e RTL aparecem literais. O `href` é montado só se `id` casar com UUID, e passa por `safeHashHref`. Id inválido: a linha aparece sem link e sem "Abrir".
- **RN12. Sessão morta (A10-B3).**
  1. `classify` passa a tratar `not_authenticated` como `sessao`.
  2. No gate do roteador, se `api.me()` falhar com `classify === 'sessao'`, o roteador encerra a sessão (`flash='sessao'`, `dropSession`, `#/entrar` com replace, destino `#/documentos` guardado) **antes** de montar o shell.
  3. Em `shell.loadMe`, `classify === 'sessao'` chama `ctx.sessionEnded()` e **não** mostra o aviso de conexão.
  4. Na view, o 401 de `sign_env_list` faz o mesmo.
  5. `sessionEnded` precisa ser **idempotente**. Shell e view podem disparar juntos; só a primeira chamada vale, com um `dropSession` e uma navegação.
  6. Aviso exibido: "Sua sessão terminou. Entre de novo para continuar." (flash `sessao`, sem prometer dados guardados). `sessionEnded` ganha um parâmetro para escolher o flash; `sessaoDados` fica só para telas com rascunho.
  7. A lista não deve piscar dados antes de sair.
- **RN13. Sem permissão.** Três causas, três textos (ver Textos). Sessão morta e `aal2_required` seguem o caminho do roteador. `email_not_confirmed` e acesso negado (HTTP 403 ou código `42501`) mostram o estado "sem permissão" com saída para Conta.
- **RN14. Corrida.** Se o usuário sair da rota ou a sessão mudar durante a leitura, o resultado é descartado (`morto=true` no `cleanup` retornado pela view). Duas leituras seguidas (Tentar de novo) nunca renderizam fora de ordem.
- **RN15. Datas** em dd/mm/aaaa, America/Sao_Paulo, com `<time datetime="…">`. Data inválida ou ausente vira "—", sem "Invalid Date" nem "NaN". Novo `fmtDataBR` em `fmt.js`; não mexer em `verificacao-contato.js` nesta seção (consolidar depois é dívida registrada).
- **RN16. Título e foco.** `setTitle('Documentos')`. O `h1` "Documentos" recebe o foco a cada entrada na rota (já feito pelo roteador, salvo no primeiro carregamento). Outros focos:
  - "Tentar de novo" com sucesso → `h1`;
  - "Tentar de novo" que falha de novo → a mensagem de erro (`role="alert"`);
  - "Limpar filtros" → campo de busca;
  - "Mostrar mais" → primeira linha nova.

## Estados
| Estado | O que a tela mostra | Saída |
| --- | --- | --- |
| **Carregando** | `.page-head` já visível; no lugar da lista, `loading('Carregando documentos')` (`.empty > .spinner role=status`). Filtros desativados. Timeout de 15 s do `timedFetch` | espera; vira erro de rede após o timeout |
| **Vazio total** (0 envelopes) | `emptyState` com título, frase e botão "Novo envio". O botão do `.page-head` some para não duplicar | "Novo envio" |
| **Vazio por filtro** | `emptyState` "Nenhum documento encontrado" e botão "Limpar filtros". O contador diz "Nenhum documento encontrado" | "Limpar filtros" |
| **Erro** (rede, 5xx, 429, resposta que não é lista) | `.banner.danger role="alert"` no lugar da lista, com o texto do tipo de erro e "Tentar de novo". O `.page-head` fica | "Tentar de novo", menu |
| **Sem permissão** | sessão: vai para `#/entrar` (RN12). E-mail não confirmado e acesso negado: `emptyState` com texto e "Ir para Conta" | `#/entrar` ou `#/conta/perfil` |
| **Sucesso** | contador, filtros e lista; sem toast (leitura não é ação) | "Abrir", "Novo envio" |
| **Muitos dados** | primeiros 50 + "Mostrando 50 de 1.000" + "Mostrar mais 50". Filtros continuam locais | "Mostrar mais" |
| **Linha com dado estranho** | nome vazio → "Documento sem nome"; data inválida → "—"; signatários ausentes → "Sem signatários"; status desconhecido → "Status desconhecido" | a linha continua clicável |

## Textos da interface (PT-BR exatos)
- Título: "Documentos". Subtítulo: carregando e erro, "Os documentos que você enviou para assinatura."; com dados, "1 documento" ou "N documentos" (milhar com ponto).
- Botão: "Novo envio". Rótulos: "Buscar" (placeholder "Nome do documento ou do signatário"), "Status". Opção inicial do select: "Todos os status". Opções: "Enviado", "Aguardando", "Assinado", "Recusado", "Expirado", "Cancelado", sempre com a contagem entre parênteses.
- Colunas: "Documento", "Signatários", "Status", "Criado em", "Ação". Link: "Abrir".
- Contador: "Mostrando 50 de 120" · "Nenhum documento encontrado". Botões: "Mostrar mais 50" · "Limpar filtros" · "Tentar de novo".
- Segunda linha da data: "Vence em 12/01/2027" · "Venceu em 12/01/2027" · "Concluído em 12/01/2027".
- Vazio total: título "Você ainda não enviou documentos." Texto: "Envie um PDF, escolha quem assina e acompanhe tudo por aqui." Botão: "Novo envio".
- Vazio por filtro: "Nenhum documento encontrado" · "Tente outra busca ou outro status."
- Erros:
  - Rede: "Sem conexão. Verifique a internet e tente de novo."
  - Geral e 5xx: "Não foi possível carregar seus documentos agora. Tente de novo."
  - 429: "Muitas tentativas. Aguarde um pouco e tente de novo."
- Sem permissão: "Confirme seu e-mail para ver seus documentos." · "Você não tem acesso a esta lista." Botão: "Ir para Conta".
- Sessão: "Sua sessão terminou. Entre de novo para continuar."
- Selos: Enviado, Aguardando, Assinado, Recusado, Expirado, Cancelado, "Status desconhecido".
- Provisória do Detalhe: "Detalhe do documento" · "Esta área está em construção." · "Voltar para Documentos".
- Zero `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`not_authenticated`, `open`, `completed`) em nenhum nó de texto.

## Layout por faixa
- **320–640 (celular):** só a lista de `a.list-row.dup`. Cada linha tem, à esquerda, nome (negrito, até 2 linhas), resumo dos signatários e a data ("Criado em …") e, à direita, o selo. Busca e status empilhados, 100% de largura. Botão "Novo envio" abaixo do título, se não couber. O menu fica como faixa de ícones (shell). Alvos ≥ 44 px (`.content .btn` já tem `min-height:44px`; conferir `select.input` e o link da linha).
- **641–1023:** tabela dentro de `.card.flush`, sem rolagem horizontal da página. Se as 5 colunas não couberem em 641 px, a coluna "Signatários" mostra só "k de n assinaram", sem nomes. Rolagem interna da tabela só como último recurso, e o verificador decide se é aceitável.
- **≥ 1024:** tabela completa. Busca e status na mesma linha, acima do cartão. **Em 2560** a área de conteúdo tem teto de largura (≈ 1100 a 1200 px, a definir pelo Designer), centrada, sem esticar colunas.
- Nome de 140 caracteres sem espaço, e-mail de 160 caracteres e 10 signatários não cortam nem estouram. Zoom 200% sem sobreposição.
- Tema claro e escuro. Os selos `.tag.muted` (Expirado e Cancelado) precisam de contraste AA nos dois (a verificar nas capturas). Ícones de selo ≤ 32 px.
- CSS novo só **no fim** de `styles.css`, em bloco comentado "2.1 lista de documentos", com seletores `.doc-*` e sem alterar regra existente.

## Dados lidos e escritos
- Leitura: RPC `sign_env_list()`, nova função `api.envList()` em `api.js` (mesmo padrão de `callRpc`, erro por `rpcError`, sem cache entre rotas, uma requisição por entrada na rota). Escrita: nenhuma. Tabelas novas: nenhuma. Migração: nenhuma nesta seção.
- Nenhum dado de pessoa fora do envelope. A lista não toca `profiles`, `companies` nem `w_*`.
- Nada de storage, URL ou console com nome, e-mail ou conteúdo de envelope.

## Orçamento de desempenho (medir, não estimar)
- **JS:** a 2.1 entra no caminho inicial, porque `#/documentos` é a tela de pouso. Meta provisória de **≤ +3,5 kB gzip** no total (`status.js` + `documentos.js` + `api.js` + `fmt.js` + ajustes). **Hipótese**: a conta (entrada contra total) segue a decisão do Maestro de PD-5. Medir antes e depois com `node scripts/check.mjs`.
- **Banco:** `sign_env_list` com 200 envelopes de 3 signatários, p95 ≤ 150 ms (meta da ficha). Medir também com 1.000 e 10.000, com `EXPLAIN` e com o portão `_sign_aal_ok`.
- **Tela:** utilizável em ≤ 1 s com gzip (200 envelopes). Primeiras 50 linhas desenhadas em ≤ 100 ms de script, medido com CPU 4× mais lenta (**hipótese**, a confirmar). Filtro e busca em ≤ 50 ms com 1.000 itens.
- **Payload:** medir tamanho bruto e gzip com 200 e com 1.000. Não há medição prévia.
- **Gatilho da paginação no servidor (P2-05):** abrir migração nova se, com 1.000 envelopes, o p95 do banco passar de 150 ms **ou** a tela passar de 1 s **ou** o payload gzip passar de 150 kB (**hipótese** de limites; o Arquiteto confirma). Sem medição, o status é "não verificado".

## Critérios de aceite
Playwright contra o fake local (`scripts/sign-local/testes/fake-sign.cjs`). A função pura roda em Node (`t-status.cjs`). O banco roda em `SIGN_DB` isolado, com `SIGN_DB_ANTES` exportados.

**O que adicionar ao fake:** `rpc/sign_env_list` com listas de 0, 1, 3, 50, 51, 200 e 1.000 envelopes; modos 401, 403, 400 `not_authenticated`, 429, 500, rede (`abort`) e lento (3 s); `sign_me` em 401; payloads com `<script>`, aspas, emoji, nome de 140 caracteres sem espaço, e-mail de 160 caracteres, 10 signatários e um campo `cpf` indevido; contadores de requisição por rota.

- **AC1 (função pura).** Tabela de casos, executada em Node e conferida também na lista:
  - aberto sem assinatura → `enviado`;
  - aberto com 1 de 3 → `aguardando`;
  - `status:'expired'` → `expirado`;
  - aberto com `expires_at` vencido → `expirado`;
  - `cancelled` sem recusa → `cancelado`;
  - `cancelled` com um `declined` → `recusado`;
  - `open` com um `declined` (inconsistente) → `recusado`;
  - `completed` → `assinado`;
  - `completed` com `expires_at` vencido → `assinado`;
  - `expires_at` igual a `agora` → não expira;
  - `expires_at` inválido ou nulo → não expira;
  - status desconhecido, `null`, `undefined`, `{}`, `signers` ausente → `null`, sem lançar.
  - `STATUS` não tem `rascunho`. Cada selo tem ícone e texto.
- **AC2.** Dado sessão válida e 3 envelopes, quando abro `#/documentos`, então vejo o `h1` "Documentos" com foco, "3 documentos", a lista com 3 linhas e uma única chamada a `sign_env_list`. O menu marca Documentos com `aria-current="page"`.
- **AC3.** Dado 0 envelopes, então aparece o vazio com "Novo envio" e o botão do `.page-head` não aparece. O clique leva à tela "em construção" de `#/envio/novo`, e dela se volta a Documentos.
- **AC4.** Dado 120 envelopes, então 50 linhas e "Mostrando 50 de 120". "Mostrar mais 50" leva a 100, o foco vai para a linha 51, e o último passo mostra "Mostrar mais 20". Filtro e busca voltam ao passo 1.
- **AC5.** Filtro por status e busca (acento, caixa, nome de signatário, e-mail de signatário) combinam. "Limpar filtros" restaura. O contador anuncia o resultado. Nenhum `RegExp` é montado a partir da digitação (a busca com `.*[(` não quebra).
- **AC6.** Dado erro de rede, 5xx e 429, então o texto exato de cada um, o banner com `role="alert"`, "Tentar de novo" que dispara 1 requisição (duplo clique não dispara 2) e, no sucesso, a lista aparece e o foco vai ao `h1`. No novo erro, o foco vai à mensagem.
- **AC7 (A10-B3).** Dado `sign_me` e `sign_env_list` em 401, então o app vai a `#/entrar` com replace e o aviso "Sua sessão terminou. Entre de novo para continuar.", a sessão local é limpa (1 chamada de `dropSession`, 1 navegação, mesmo com os dois 401), o aviso "Não foi possível carregar seus dados" não aparece em momento algum, a lista não pisca e, depois de entrar de novo, volta a `#/documentos`. Repetir com `not_authenticated` (400) em `sign_env_list`.
- **AC8.** Dado 403 e `email_not_confirmed`, então o estado sem permissão com o texto certo e "Ir para Conta". Dado `aal2_required` (banco com MFA, token aal1), então a etapa do código (comportamento do roteador, sem tela de erro da 2.1).
- **AC9.** Dado nome com `<script>`, aspas, emoji e RTL, então o texto aparece literal. Dado um `cpf` extra no payload, o valor não aparece no DOM, na URL, em `localStorage`, `sessionStorage` nem no console.
- **AC10.** Dado `id` fora do formato UUID, então a linha aparece sem link. O `href` das demais é `#/documentos/<uuid>`. A tela provisória do Detalhe abre, tem foco no `h1` e "Voltar para Documentos" funciona. Voltar mantém busca e filtro do mesmo usuário. Trocar de usuário os zera.
- **AC11.** Varredura `t-texto.cjs` ampliada, em cada estado × 4 larguras × 2 temas: nada de `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru. Datas com `<time>` e dd/mm/aaaa.
- **AC12 (capturas).** 320, 375, 768, 1280, 1920 e 2560, claro e escuro, em carregando, vazio, erro, lista, 51+ linhas, nome de 140 caracteres e 10 signatários. Sem corte horizontal da página, alvos ≥ 44 px, ícones ≤ 32 px, contraste AA nos selos muted. **O verificador abre e olha todas as capturas.**
- **AC13 (teclado e leitor).** Tab percorre: pular para o conteúdo → menu → avatar → "Novo envio" → busca → status → um único link por linha → "Mostrar mais". Zoom 200% sem sobreposição. Sem armadilha de foco.
- **AC14 (banco, SIGN_DB).** Dois usuários: A não vê envelope de B (IDOR). Ordem decrescente por `created_at`. `expired` derivado. Forma do JSON conferida. `anon` não executa. Com MFA e token aal1, `aal2_required`. `EXPLAIN` com 200, 1.000 e 10.000 envelopes registrado.
- **AC15 (desempenho).** Medidas de JS gzip, p95 do banco, payload e tempo de render, com os números no relatório. O que não for medido é declarado "não verificado".
- **AC16 (regra 14, ver abaixo).** `node scripts/check.mjs` limpo e reverificação concluída.

## Regra 14: o que dispara reverificação
A 2.1 toca arquivos compartilhados. A lista abaixo é mínima e o desenvolvedor não deve ampliá-la sem registrar.

| O que muda | Limite desta seção | O que reverificar |
| --- | --- | --- |
| `lib/ui.js` | só remover `rascunho` de `STATUS` (e, se preciso, um helper de select). Nada nas assinaturas de `h`, `setKids`, `modal`, `confirm`, `pageHead`, `emptyState`, `loading` | todas as telas com `statusTag` ou `STATUS` (`t-comp`, `t-perfil`, `t-senha`: corrigir o que citar `rascunho`) e, por ser o módulo base, 1.0 a 1.6 e `entrar` |
| `views/shell.js` | só `loadMe`: sessão morta chama `sessionEnded` em vez do aviso de conexão | 1.0 (shell e menu), 1.3, 1.4, 1.5, 1.6 e o aviso de `takeAviso`. Rodar `t-shell` (30 execuções, como no AC16 da 1.6) |
| `lib/router.js` | rota dinâmica `#/documentos/<uuid>`; gate trata `sessao`; `sessionEnded` idempotente e com escolha de flash; sem mudar `WHITELIST` nem `afterLogin` | login e retorno (`de=`), onboarding, recuperar senha, 1.6 (MFA e `onMfa`), `pageshow` e bfcache, guarda de formulário sujo (1.4) |
| `lib/api.js` | `envList`; `classify` aceita `not_authenticated`; nada mais | `classify` é usado por quase todas as telas: reexecutar os testes de erro de 1.1, 1.2, 1.4, 1.5 e 1.6 |
| `styles.css` | bloco novo no fim, `.doc-*`, sem editar regra existente | capturas de 1.0, 1.1 (`.sg-*`), 1.3 a 1.6 em 320, 768 e 1280. Conferir que `.hide-sm`/`.show-sm` não mudaram |
| `lib/fmt.js`, `app.js`, `views/construcao.js` | `fmtDataBR`; registro das views; `documentos` sai de `privadas` e entra o detalhe provisório; `envio`, `plano` e `naoencontradaApp` não mudam | `#/envio/novo`, `#/plano` e "Página não encontrada" ainda abrem com saída |
| `mapa-de-vinculos.md` | linha de `#/documentos` trocada; novas linhas: "Novo envio" → `#/envio/novo` (em construção), linha → `#/documentos/<id>` (em construção), sessão morta → `#/entrar` | atualizar na mesma entrega (AC20 da Parte 2) |
Se o desenvolvedor tocar mais do que o limite da tabela, a reverificação cobre toda a Parte 1 e as telas públicas (`assinar.html`, `verificar.html`).

## Fora do escopo
Detalhe e linha do tempo (2.2), novo envio (2.3 a 2.5), lembrar, cancelar e copiar link (2.6), baixar PDF (2.7), Inbox "para assinar" (2.8), PDF em Storage (2.9), menu de ação por linha, ordenação por coluna, exportar lista, exclusão e arquivamento, rascunho, atualização automática por tempo ou entre abas, coluna "Atualizado em" (depende de migração, P2.1-01), paginação no servidor (só se a medição reprovar), item de menu "Verificar" e "Plano e uso", agenda de contatos, qualquer migração de banco.

## Riscos
- **R2.1-1 (média).** Dar link para uma rota que ainda não existe. Mitigado por D2.1-b, mas a rota provisória precisa ser trocada pela 2.2 sem quebrar o retorno do e-mail "assinou/recusou" (R1 da Parte 2).
- **R2.1-2 (média).** Mexer em `router.js`, `shell.js` e `api.js` reabre as seções 1.0 a 1.6. Mitigação: limites da tabela da regra 14.
- **R2.1-3 (média).** Sem `cancelled_at`, `updated_at` nem data de recusa, a lista não consegue mostrar a atividade real. D2.1-c escolhe "Criado em" para não afirmar o que o dado não prova.
- **R2.1-4 (média).** O payload cresce sem limite (RN15). Sem medição com 1.000 envelopes não se pode declarar a meta cumprida.
- **R2.1-5 (baixa).** Marcação dupla gera 2× nós. Com muitos passos de "Mostrar mais" o DOM cresce. Medir com 1.000.
- **R2.1-6 (baixa).** Relógio errado do aparelho muda `expirado` na tela. O servidor continua sendo a autoridade ao agir (2.6).
- **R2.1-7 (baixa).** Contraste de `.tag.muted` não medido nos dois temas.
- **R2.1-8 (baixa).** Se o fake não reproduzir o 400 `not_authenticated` com a mensagem real do PostgREST, o AC7 passa no fake e falha na prática. Conferir no Postgres local.

## O que NÃO inventar
- Nenhum texto jurídico, preço, limite de plano ou cota. A 2.1 não mostra plano nem cota.
- Nenhum rótulo "Atualizado em" com data derivada. Nenhuma data de cancelamento ou de recusa.
- Nenhum motivo de recusa, "Entrega não confirmada" ou estado de e-mail (é do Detalhe, P2-11).
- Nenhum CPF, nem mascarado, na lista.
- Nenhum link do e-mail do remetente. O link de e-mail para o Detalhe é R1/P2-10 e não é desta seção.
- Se um dado não vier no payload, mostrar "—", e nunca preencher.

## Pendências e decisões a registrar
- **Fechar:** A10-B3 (RN12) e P2-01 (Rascunho sai do mapa). P2-05 fica "decidida (cliente, na v1); medir".
- **P2.1-01** (Arquiteto, migração da Parte 2, não aplicada): `sign_env_list` devolver `updated_at` ou `cancelled_at` e, se útil, `declined_at`, sem mudar a assinatura. Junto de `last_remind_at` (P2-R5) e PD-14.
- **P2.1-02** (Designer): confirmar "Criado em" (D2.1-c), escopo da busca (D2.1-d), o `role="status"` do contador (D2.1-g), a largura máxima em 2560 e o contraste dos selos muted.
- **P2.1-03** (Maestro): a 2.2 deve incluir o retorno de `#/documentos/<id>` pós-login (jornada 8) e substituir a rota provisória.
- **P2.1-04** (Arquiteto): se a paginação for ao servidor, o contrato do RPC (cursor ou página) muda a tela; hoje é cliente.
- **P2.1-05** (Desenvolvedor, dívida): consolidar `fmtData` de `verificacao-contato.js` com o `fmtDataBR` de `fmt.js`.
- **Do Yuri:** nada novo. Preço, plano e jurídico não entram nesta seção.

## Não testado (por desenho, só em ambiente real)
Medidas de p95 e de payload com 1.000 ou 10.000 envelopes no Postgres real, `not_authenticated` com a mensagem real do PostgREST, contraste dos selos nos dois temas, leitor de tela, Safari e Firefox, e a latência real do Supabase. O comportamento do gate com `sign_me` em 401 no projeto real depende do TTL do token.

## Próximo passo
Arquiteto e Designer revisam as decisões D2.1-a a D2.1-h e as pendências P2.1-01 a P2.1-05. Em seguida o desenvolvedor constrói na ordem: `status.js` + `t-status.cjs`, `api.envList` e `classify`, fake, `documentos.js`, ajustes de `shell.js` e `router.js`, CSS, `construcao.js`, mapa de vínculos. Depois, `verificador` (só com esta spec, o caminho do que foi construído e o checklist da Fase 4) e `auditor-dados`.

Arquivos consultados (absolutos): `/home/user/lottusfinance/docs/agente/sign/parte-2-envio-e-acompanhamento.md`, `/home/user/lottusfinance/docs/agente/sign/ux-alinhamento.md`, `/home/user/lottusfinance/docs/agente/sign/pendencias.md`, `/home/user/lottusfinance/docs/agente/sign/mapa-de-vinculos.md`, `/home/user/lottusfinance/docs/agente/sign/secao-1-6-seguranca-da-conta.md`, `/home/user/lottusfinance/apps/sign/js/views/construcao.js`, `/home/user/lottusfinance/apps/sign/js/views/shell.js`, `/home/user/lottusfinance/apps/sign/js/lib/router.js`, `/home/user/lottusfinance/apps/sign/js/lib/ui.js`, `/home/user/lottusfinance/apps/sign/js/lib/api.js`, `/home/user/lottusfinance/apps/sign/js/lib/fmt.js`, `/home/user/lottusfinance/apps/sign/styles.css` e `/root/sign-schema.sql` (somente leitura).
