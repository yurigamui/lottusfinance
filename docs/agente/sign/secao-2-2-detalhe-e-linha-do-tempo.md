# Seção: Sign / Parte 2 / 2.2 Detalhe do documento e linha do tempo, e pacote C2b (ciclo 2 da 2.3 a 2.5)

> **Atualização (ciclo 2 da 2.6, 03/12/2026):** esta spec foi editada no lugar. As linhas sobre as ações (D2.2-f, RN12, textos de Ações, AC13, R2.2-8, P2.2-01) e sobre o conteúdo de `sign_env_get` (achado 2, leitura) foram SUBSTITUÍDAS pela 2.6 e pelo C2 e estão marcadas assim no corpo. Onde houver conflito, vale `secao-2-6-acoes-do-envelope.md`.

Status: especificação (Fase 3.0). Nada foi construído, executado nem gravado em arquivo por este papel. Rota `#/documentos/<id>`, hoje a tela provisória `documentoDetalhe` de `construcao.js`. Custo zero. Preço, plano e jurídico não entram. **Esta seção não tem texto jurídico nem `[preencher]`; qualquer `[preencher]` na tela é defeito.** Itens marcados **hipótese** precisam de conferência do Designer, do Arquiteto ou do Yuri. **DEP-MIG** marca o que depende das migrações M1 a M6 da Parte 2 (escritas no repositório, não aplicadas em produção).

Arquivo de destino: `/home/user/lottusfinance/docs/agente/sign/secao-2-2-detalhe-e-linha-do-tempo.md`.

Leituras feitas: manual (seções 6, 7.3.0, 8, 11 a 14), `parte-2-envio-e-acompanhamento.md`, `secao-2-1-lista-de-documentos.md`, `secao-2-3-a-2-5-novo-envio.md`, `parte-2-arquitetura-migracao.md`, `decisoes.md`, `pendencias.md` (linhas P2-R1, P2.1-03, P2.1-06, P2-21 a P2-25), `ux-alinhamento.md`, `verificacao-2-3-a-2-5-ciclo-1.md`, `auditoria-2-3-a-2-5-ciclo-1.md`. No código li, só leitura: `lib/router.js` (WHITELIST, DOC_RE, `sessionEnded`, `afterLogin`, gate), `views/shell.js` (NAV), `lib/ui.js` (STATUS, ICON), `views/envio.js` (função `banner`), `views/construcao.js`, `migrations/20261201122000_sign_p2_env_leitura.sql` (forma de `sign_env_get`) e `20261201124000_sign_p2_env_create.sql` (impressão digital da idempotência). **Não li** `documentos.js`, `status.js`, `app.js`, `lib/envio.js` por inteiro, o fake, `mapa-de-vinculos.md` nem `/root/sign-schema.sql` para os tipos de evento; a lista de tipos de evento vem da ficha da Parte 2 e deve ser conferida no esquema.

**Achados no código e na documentação que mudam o desenho (o desenvolvedor confere):**
1. `sign_env_get` **em produção hoje devolve o CPF completo** do signatário (PD-14). A M3 passa a mascarar. A tela **não pode** depender disso: só renderiza CPF que case com o formato mascarado (RN8).
2. `sign_env_get` (M3, editada no lugar no ciclo 1 da 2.6: A-1) devolve: no envelope `id, name, message, filename, sha256 (completo), sequential, status (legado), state, created_at, updated_at, completed_at, cancelled_at, declined_at, expires_at` (**sem** `owner_name` e `owner_email`); por signatário `id, name, email, cpf (mascarado), role, status, notified_at, viewed_at, signed_at, last_remind_at, declined_at, hash, decline_reason, ip, user_agent, is_me` (`is_me`: só `true` no signatário com o e-mail do usuário, 2.6); e `events[{kind, at, signer (nome)}]` ordenado por `id` (**sem** `ip` e `hash`: ficam só no banco). **Não devolve o PDF** (colunas explícitas) e **não limita** a quantidade de eventos. *[Texto original, com `owner_*` e `events[].ip/hash`, SUBSTITUÍDO pela 2.6 e pelo C2.]*
3. `DOC_RE` já existe em `router.js` e é **sem distinção de caixa**. `WHITELIST` é de casamento exato, então `#/documentos/<id>` não entra no `de=` e não sobrevive ao login (P2.1-03).
4. No ramo do gate que manda para a etapa do código (MFA, aal1), o roteador faz `reset(); flash='mfa'; go('#/entrar')` **sem guardar o destino**. Um link de e-mail para o Detalhe com MFA pendente perderia o destino.
5. Para uma pessoa sem nenhuma sessão, o gate usa o flash `sessao` ("Sua sessão terminou…"). Para quem chega pelo link do e-mail num navegador novo isso é falso (RN14).
6. `NAV.documentos.on` é `r === '#/documentos'`: o item de menu não fica ativo no Detalhe (P2.1-06).
7. A função `banner` de `envio.js` usa **sempre** `ICON.alerta` (triângulo), inclusive nos banners informativos (B-01 da verificação). Não existe `ICON.info`.
8. O destino do sucesso do envio é hoje `#/documentos` (D2.3-i); a 2.3 já previu a troca em uma linha (P2.5-06).
9. `STATUS`/`statusTag` (ui.js) e `statusDe` (lib/status.js) são a única fonte do selo de envelope. Não há mapa de situação **por signatário** nem de **evento**: nascem aqui.

---

## Objetivo e papéis com acesso
O dono do envelope abre um documento enviado e entende, sem sair da tela, em que pé ele está: qual o status, quem já assinou, quem abriu, quem falta, quem recusou e por quê, e o que aconteceu e quando (linha do tempo). É o passo 6 da jornada de ouro e o destino dos links "assinou" e "recusou" dos e-mails (jornada 8, R1).
- **Papel:** só o dono (a RPC usa `auth.uid()` e recusa com `not_found` o envelope de outro usuário, igual a "não existe").
- **Sem identidade verificada:** pode abrir (a identidade só é exigida no envio).
- **Sem sessão:** vai a `#/entrar` e, depois do login, volta ao Detalhe (RN13).
- **Sessão aal1 com MFA ativo:** etapa do código e depois o Detalhe (RN13.3).
- **Signatário que não é dono:** não vê esta tela (fica na Inbox, 2.8).
- **Esta seção só lê.** Lembrar, cancelar, copiar meu link e baixar PDFs são 2.6 e 2.7; aqui há apenas os pontos de encaixe e botões desativados com rótulo claro (D2.2-f).

## Decisões desta ficha (registrar em decisoes.md; modo autônomo, o Yuri revê)
- **D2.2-a. View real e lazy.** `documentoDetalhe` deixa de ser provisória: `views/detalhe.js` carregada por `import()`, com a lógica pura em `lib/detalhe.js`. `construcao.js` perde a entrada `documentoDetalhe`. A rota continua `#/documentos/<uuid>` (`DOC_RE` do roteador). Falha ao baixar o módulo = estado de erro com "Tentar de novo" (nunca tela em branco).
- **D2.2-b. Estado do envelope = `statusDe(env)`** (mesma função pura da lista, mesma precedência, relógio local). O campo `state` do servidor **não** é renderizado; entra só em teste de paridade. Assim lista e Detalhe nunca divergem.
- **D2.2-c. Situação por signatário e texto de evento por mapas únicos** (`SIT` e `EVENTO` em `lib/detalhe.js`), nunca texto montado a partir do código cru do servidor. Selo de situação com ícone e texto, usando só ícones já existentes (sem mexer em `STATUS`).
- **D2.2-d. Destino do sucesso do envio passa a ser o Detalhe** (fecha P2.5-06): `go('#/documentos/<id>', true)`. `marcarNovo(id)` continua sendo chamado antes, para a lista destacar o item quando a pessoa voltar a ela.
- **D2.2-e. Frescor honesto.** O Detalhe mostra "Informações lidas às HH:mm", tem botão "Atualizar" e relê sozinho ao voltar o foco para a aba, no máximo uma vez a cada 30 s (**hipótese**). A releitura é silenciosa: não troca o conteúdo por "carregando" e, se falhar, mantém o que está na tela com aviso discreto.
- **D2.2-f. Ações. [SUBSTITUÍDA pela 2.6 (D2.6-a a D2.6-m, `secao-2-6-acoes-do-envelope.md`, AC28).]** Um cartão "Ações" com os botões `data-acao="lembrar|cancelar|copiar-link|baixar-original|baixar-final"`. Na 2.2 original todos eram desativados com "Em breve"; **hoje** `lembrar`, `cancelar` e `copiar-link` são ativos conforme a matriz da 2.6 (`acoesDoEnvelope(env, estado, agora)` devolve `[{id, rotulo, visivel, disponivel, motivo, alvos?}]`) e só `baixar-original` e `baixar-final` seguem com `aria-disabled="true"` e "Disponível em breve." (2.7). Não há mais selo "Em breve". Os 5 ids `data-acao` continuam o contrato.
- **D2.2-g. CPF de signatário só mascarado.** O botão "Mostrar CPF" (RN13 da Parte 2, `sign_env_signer_cpf`) **fica fora da 2.2**: ele entrega CPF completo de terceiro sem trilha de acesso (P2-14, decisão do Yuri/DPO; auditoria B-4). Recomendação do Idealizador: construir só depois dessa decisão. **Pergunta ao Yuri/DPO, não bloqueia a 2.2.**
- **D2.2-h. IP e navegador só em "Detalhes técnicos", por signatário.** O `ip` de cada evento da linha do tempo **não** é renderizado (minimização). A linha do tempo mostra só texto, hora e ícone.
- **D2.2-i. Linha do tempo em ordem cronológica crescente**, a do servidor (cadeia de evidência); o cliente não reordena. Com mais de 50 eventos mostra os 50 **mais recentes** e um botão "Mostrar eventos anteriores (N)" no topo da lista.
- **D2.2-j. Título da aba genérico:** `setTitle('Detalhe do documento')`. O nome do documento nunca vai a `title` nem a atributo `data-*`.
- **D2.2-k. Menu ativo (fecha P2.1-06):** `NAV.documentos.on` passa a casar também o UUID. A regra de casamento é por UUID, nunca por prefixo `#/documentos/`, para a futura rota `#/documentos/para-assinar` (2.8) não acender o item errado.

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Linha da lista (2.1), "Abrir" | `#/documentos/<id>` | `id` UUID válido |
| Sucesso do envio (2.5) | `#/documentos/<id>` por replace, com toast "Documento enviado" | sempre que o envio conclui |
| Link do e-mail (assinou, recusou, progresso), `https://sign.lottusfinance.com.br/#/documentos/<id>` | `#/documentos/<id>` (se sem sessão: `#/entrar` e volta, RN13) | M6 aplicada para o e-mail real; testado com link digitado |
| "Voltar para Documentos" (`.back`) | `#/documentos` (a lista reabre as páginas e o filtro do mesmo usuário, AC10 da 2.1) | sempre |
| "Atualizar" | nova leitura de `sign_env_get` | sempre, menos durante uma leitura |
| "Tentar de novo" | nova leitura | estado de erro |
| "Mostrar eventos anteriores (N)" | mostra mais 50 eventos acima | há eventos ocultos |
| "Ir para Documentos" | `#/documentos` | não encontrado, sem permissão |
| "Ir para Conta" | `#/conta/perfil` | e-mail não confirmado |
| Menu lateral "Documentos" | `#/documentos`, com `aria-current="page"` também no Detalhe | sempre |
| 5 botões do cartão "Ações" | nada (desativados, com explicação, D2.2-f) | sempre na 2.2 |
| Sessão morta (401, `not_authenticated`) | `#/entrar` por replace, aviso `sessao`, volta ao Detalhe depois do login | sempre |
| `aal2_required` | etapa do código (roteador), depois o Detalhe | MFA ativo |

Sem beco: toda variação da tela tem "Voltar para Documentos" e o menu; todo erro tem ação. Nenhum botão sem efeito explicado.

## Elementos e comportamento
| Elemento | Tipo | Comportamento | Validação |
| --- | --- | --- | --- |
| `.back` "Voltar para Documentos" | link | acima do `h1`, todos os estados | n/a |
| `h1` nome do documento | texto | `textContent`, `overflow-wrap:anywhere`, recebe o foco ao entrar; vazio: "Documento sem nome" | nunca `innerHTML` |
| Selo de status | `statusTag(statusDe(env))` | ícone e texto; desconhecido: "Status desconhecido" | RN2 |
| `.page-sub` | texto | "k de n assinaram" (n = 1: "k de 1 assinou") e "Criado em dd/mm/aaaa" | n/a |
| "Atualizar" | botão secundário | `aria-busy` durante a leitura; anuncia "Atualizado às HH:mm" em `role="status"` | sem duplo disparo |
| "Informações lidas às HH:mm" | texto + `<time>` | atualizado a cada leitura bem-sucedida | n/a |
| Banner de situação | `.banner` com ícone certo | por estado (ver Textos); informativo usa ícone de informação, nunca o triângulo | RN3 |
| Cartão "Resumo" | `.card` + `.kv` | Arquivo, Mensagem, Ordem, Datas (Criado em, Vence em/Venceu em, Concluído em, Cancelado em, Recusado em, Última atividade), Código do documento (SHA-256, 64 caracteres, quebra em qualquer ponto) | campo ausente: linha omitida, nunca "Invalid Date" |
| Cartão "Signatários" | lista | um item por signatário (RN6) | 0 signatários: "Sem signatários" |
| Item de signatário | `li` | nome (`strong`), e-mail, papel, posição "{k}º" só se sequencial, CPF mascarado, selo de situação, datas, motivo da recusa, "Detalhes técnicos" | RN7, RN8 |
| "Detalhes técnicos" | `<details>` por signatário | IP, navegador, código da assinatura; só renderiza se houver ao menos um dos três; texto literal | RN9 |
| Cartão "Linha do tempo" | `ol` | um `li` por evento: ícone, texto do mapa `EVENTO`, `<time>` | RN10 |
| "Mostrar eventos anteriores (N)" | botão | topo da lista; foco vai ao primeiro evento novo | RN10 |
| Cartão "Ações" | 5 botões desativados | D2.2-f | RN12 |
| Aviso de releitura falha | `.banner.warn role="status"` | "Não foi possível atualizar agora. Mostrando as informações das HH:mm." com "Tentar de novo" | RN11 |

## Regras de negócio
- **RN1. Fonte única e leitura.** O Detalhe lê só `sign_env_get(p_id)` (nova função `api.envGet`, no padrão de `callRpc`, erro por `rpcError`, sem cache entre rotas). Nenhuma escrita, nenhuma tabela nova, nenhuma migração nesta seção. Nada de dado de pessoa fora do envelope; nome do remetente não é mostrado (é o próprio usuário).
- **RN2. Status.** `statusDe(env, Date.now())` (mesma precedência da 2.1, RN4): recusado, assinado, cancelado, expirado, aguardando, enviado, senão `null`. Paridade: para a grade completa da 2.1, `statusDe(get)` = `statusDe(list)` = `state` do servidor, exceto expiração por relógio local.
- **RN3. Banners por estado** (texto em "Textos"): `recusado` (aviso `danger`), `cancelado` e `expirado` (aviso `info`), `assinado` (aviso `success`), `null` (aviso `info`), `enviado` e `aguardando` sem banner. Todo banner informativo usa `ICON.info` (C2b-3). Nenhum banner afirma o que o dado não prova: "Ninguém mais pode assinar" só nos estados terminais; "links deixaram de funcionar" **não** é dito (é efeito da 2.6, ainda não testado nesta tela).
- **RN4. Datas.** dd/mm/aaaa por `fmtDataBR`; data e hora por novo `fmtDataHoraBR` em `fmt.js` ("dd/mm/aaaa HH:mm", America/Sao_Paulo), com `<time datetime>`. Ausente ou inválida: a linha some (resumo) ou vira "—" (evento). Nunca `Invalid Date` nem `NaN`. Campo que a migração ainda não devolve (`updated_at`, `declined_at`, `last_remind_at`) simplesmente não aparece (**DEP-MIG**).
- **RN5. Linhas do resumo por estado.** "Vence em" se enviado ou aguardando; "Venceu em" se expirado; "Concluído em" só se assinado e `completed_at`; "Cancelado em" só se cancelado e `cancelled_at`; "Recusado em" só se recusado e `declined_at`; "Última atividade" se `updated_at`. "Ordem": "Todos ao mesmo tempo" ou "Em sequência". "Mensagem": o texto, ou "Sem mensagem". Nome do arquivo (`filename`) é texto de usuário (RN15), sempre literal.
- **RN6. Situação do signatário (`situacaoDe(s, env, estado)`, pura, nunca lança)**, com precedência:
  1. `s.status === 'declined'` → "Recusou" (`.tag.danger`, ícone `x`);
  2. `s.status === 'signed'` → "Assinou" (`.tag.success`, `check`);
  3. senão pendente, por estado do envelope: `cancelado` → "Não assinou" (`.tag.muted`, `circuloCortado`) com a frase "Envio cancelado."; `expirado` → "Não assinou" + "Prazo vencido."; `recusado` → "Não assinou" + "Envio encerrado por uma recusa."; `assinado` não ocorre (se ocorrer, "Assinou" só vale com `status==='signed'`; senão tratar como desconhecido);
  4. envelope aberto: `viewed_at` presente → "Abriu o documento" (`.tag.warning`, `relogio`); `notified_at` presente → "Convite enviado" (`.tag.brand`, `enviar`); `notified_at` ausente e sequencial → "Aguardando a vez" (`.tag.muted`, `relogio`); `notified_at` ausente e não sequencial → "Convite ainda não enviado" (`.tag.muted`, `relogio`);
  5. qualquer outra coisa → "Situação desconhecida" (`.tag.muted`, `interrogacao`).
  - Datas do item, só as que existem: "Convite enviado em", "Abriu em", "Assinou em", "Recusou em", "Último lembrete em" (de `last_remind_at`, rótulo factual; o cálculo de "poderá lembrar às HH:mm" é da 2.6).
- **RN7. Recusa.** O motivo (`decline_reason`, texto livre de terceiro, até 500 caracteres) aparece no item de quem recusou, sob o rótulo "Motivo informado por quem recusou", em bloco com `overflow-wrap:anywhere`, texto literal. Sem motivo: "Não informou motivo.". O banner do estado `recusado` cita quem recusou (nome do signatário com `declined`; se não houver nome: "Um signatário"). Os demais signatários ficam como "Não assinou: Envio encerrado por uma recusa." (RN11 da Parte 2).
- **RN8. CPF.** O CPF só é renderizado se casar `^\*\*\*\.\d{3}\.\d{3}-\*\*$` (formato mascarado do servidor). Qualquer outro valor (inclusive 11 dígitos vindos de um servidor ainda sem a M3) vira "CPF não exibido" e **nunca** chega ao DOM, ao console, ao storage nem à URL. Não há "Mostrar CPF" (D2.2-g).
- **RN9. Detalhes técnicos.** `ip`, `user_agent` e `hash` do signatário ficam em `<details>` fechado por padrão, com rótulos "Endereço IP", "Navegador" e "Código da assinatura". Texto literal, quebra em qualquer ponto. Só o dono recebe esses campos (garantido pelo servidor, RN2 da Parte 2).
- **RN10. Linha do tempo.** Fonte: `events` de `sign_env_get`. O texto vem do mapa `EVENTO` (tabela em "Textos"); o código cru (`viewed`, `cpf_mismatch`) **nunca** aparece. Nome do signatário vem de `ev.signer`; ausente, usa o texto sem nome. `cpf_mismatch` mostra só "tentativa de confirmação falhou" (sem CPF digitado, sem IP). Tipo desconhecido: "Evento registrado". Ordem do servidor. Mais de 50 eventos: os 50 últimos, botão "Mostrar eventos anteriores (N)" no topo, de 50 em 50; ao clicar, o foco vai ao primeiro evento recém-mostrado e um `role="status"` anuncia "Mostrando X de Y eventos". Zero eventos: "Ainda não há eventos registrados." Cada evento tem ícone **e** texto (nunca só cor).
- **RN11. Atualização.** Releitura ao clicar "Atualizar", ao voltar o foco para a aba (`visibilitychange` para "visível", e só se a última leitura tem mais de 30 s) e nunca duas ao mesmo tempo. Resultado que chega fora de ordem ou depois de sair da rota é descartado (`morto=true` no `cleanup`). Releitura bem-sucedida troca o conteúdo mantendo a posição de rolagem e o foco; falha mantém o conteúdo anterior e mostra o aviso de releitura (nunca troca por tela de erro). 401 na releitura segue RN13 de sessão. `aria-live` só no `role="status"` de "Atualizado às" (exceção medida, igual à D2.1-g; o Designer confirma).
- **RN12. Ações. [SUBSTITUÍDA pela 2.6; ver `secao-2-6-acoes-do-envelope.md`, RN-A e AC28.]** Texto original: "Os 5 botões usam `aria-disabled="true"` ... clique que não faz nada". **Hoje:** Lembrar, Cancelar envio e Copiar meu link funcionam pela matriz da 2.6 (lembrar: enviado ou aguardando com signatário notificado e pendente e fora do intervalo de 6 h; cancelar: aberto; copiar: é a vez de um signatário cujo e-mail é o do usuário); os dois downloads seguem `aria-disabled="true"` (focáveis, sem chamada) até a 2.7. `acoesDoEnvelope` continua pura e testada em Node; os ids `data-acao` são contrato.
- **RN13. Retorno pós-login (jornada 8, fecha P2.1-03).**
  1. `safeDe(v)` aceita `WHITELIST` **ou** `DOC_RE`; o valor guardado é normalizado para minúsculas. Nada além disso é aceito (sem URL externa, sem outro prefixo).
  2. O gate (sem sessão) e `sessionEnded` guardam o destino quando o hash está na `WHITELIST` **ou** casa `DOC_RE`.
  3. O ramo do gate que manda para a etapa do código (aal1 com MFA) também guarda o destino (achado 4). Vale para a `WHITELIST` e para o Detalhe.
  4. Onboarding incompleto: o destino fica guardado, o onboarding termina e `afterLogin` leva ao Detalhe (testar; hoje `afterLogin` só consome o destino depois de conferir `onboarding_done`).
  5. Quem entra com **outra conta** abre o Detalhe e recebe "Documento não encontrado" com a dica de conferir a conta (RN16), idêntico a um id inexistente.
- **RN14. Aviso de entrada fria.** Sem sessão, na primeira carga, com hash `#/documentos/<uuid>`, o aviso na tela de entrar é `entrarDoc`: "Entre na sua conta para ver o documento." (novo texto em `entrar.js`, aceito na lista de flashes). Sessão que cai durante o uso continua com `sessao` ("Sua sessão terminou. Entre de novo para continuar."), declarado em `view.sessaoKind = 'sessao'`.
- **RN15. Segurança de DOM.** Todo texto de usuário ou de terceiro (nome do documento, nome do arquivo, mensagem, nome, e-mail e papel do signatário, motivo, navegador, IP) entra por `h()`, `setKids` ou `textContent`. Nunca `innerHTML`. `<script>`, `<img onerror>`, aspas, emoji e RTL aparecem literais. Nenhum PDF é lido nesta tela.
- **RN16. Corrida e ids.** Se a rota muda durante a leitura, o resultado é descartado. `id` fora do formato UUID nem chega à view (o roteador mostra "Página não encontrada" com saída). `not_found` e id inexistente têm o **mesmo** estado e o mesmo texto (não vaza se o envelope existe).
- **RN17. Lista branca de campos.** Só os campos listados em "Dados lidos" são lidos do payload; qualquer outro é ignorado e nunca renderizado (cobre `pdf_b64` ou `cpf` indevidos).
- **RN18. Menu ativo.** O item "Documentos" fica com `aria-current="page"` e estilo ativo em `#/documentos` e em `#/documentos/<uuid>` (D2.2-k).
- **RN19. Foco.** `h1` recebe o foco a cada entrada na rota. "Tentar de novo" com sucesso: `h1`; com nova falha: a mensagem de erro (`role="alert"`). "Atualizar": o foco fica no botão.

## Estados
| Estado | O que a tela mostra | Saída |
| --- | --- | --- |
| **Carregando** | `.page-head` com `.back` e título "Detalhe do documento"; no lugar do conteúdo `loading('Carregando o documento')` (`role="status"`); "Atualizar" desativado. Timeout de 15 s do `timedFetch` | espera; vira erro de rede |
| **Sucesso** | cabeçalho, banner (se houver), Resumo, Signatários, Linha do tempo, Ações | "Voltar para Documentos", menu |
| **Sucesso, sem signatários** | cartão Signatários com "Sem signatários" | idem |
| **Sucesso, sem eventos** | "Ainda não há eventos registrados." | idem |
| **Parcial** (campos da M3 ausentes, status desconhecido, evento desconhecido) | omite a linha, "Status desconhecido", "Evento registrado." | idem |
| **Erro** (rede, 5xx, 429, resposta que não é objeto, módulo não baixou) | `.banner.danger role="alert"` com o texto do tipo e "Tentar de novo"; `.back` e menu seguem | "Tentar de novo", `.back` |
| **Documento não encontrado** (`not_found`, id inexistente ou de outro usuário) | `emptyState` "Documento não encontrado" + dica de conta (ver Textos) + "Ir para Documentos" | `#/documentos` |
| **Sem permissão** | sessão: `#/entrar` (RN13/RN14). E-mail não confirmado: `emptyState` "Confirme seu e-mail para ver este documento." + "Ir para Conta". 403 ou `42501`: `emptyState` "Você não tem acesso a este documento." + "Ir para Documentos" | saída em cada um |
| **MFA pendente** (`aal2_required`) | etapa do código (roteador) e volta ao Detalhe | roteador |
| **Releitura em andamento** | conteúdo mantido, botão "Atualizar" com `aria-busy` | espera |
| **Releitura falhou** | conteúdo mantido + aviso `warn` (RN11) | "Tentar de novo" |
| **Muitos dados** | 10 signatários, nome de 140 caracteres sem espaço, e-mail de 160, motivo de 500, mensagem de 1.000, 500 eventos (50 visíveis + "Mostrar eventos anteriores (450)") | n/a |
| **Duas abas** | cancelar ou assinar em outra aba aparece ao focar esta (RN11), sem recarregar à mão | n/a |

## Dados lidos e escritos
- **Leitura:** RPC `sign_env_get(p_id uuid)` por `api.envGet(id)`. Campos (lista branca, RN17): envelope `id, name, message, filename, sha256, sequential, status, created_at, updated_at, completed_at, cancelled_at, declined_at, expires_at`; signatário `id, name, email, cpf (só mascarado), role, status, notified_at, viewed_at, signed_at, last_remind_at, declined_at, hash, decline_reason, ip, user_agent`; evento `kind, at, signer`. **Não usados:** `state` (só em teste), `pdf_b64`. (`owner_name`, `owner_email`, `events[].ip` e `events[].hash` o servidor também deixou de devolver: A-1, 2.6.) `is_me` é usado pela 2.6.
- **Escrita:** nenhuma. Tabelas novas: nenhuma. Migração: nenhuma nesta seção.
- **Fonte única:** nenhum dado de pessoa fora do envelope; nada em `localStorage`, `sessionStorage` (exceto o marcador de destino `de` já existente), IndexedDB, URL, `title`, `data-*` ou console. `fmtDataHoraBR` é novo em `fmt.js`; `fmtDataBR` já existe.
- **Dependências DEP-MIG:** M3 (`updated_at`, `declined_at`, `last_remind_at`, CPF mascarado, `state`); M6 (link `#/documentos/<id>` nos e-mails reais). Sem M3 a tela funciona e degrada (RN4, RN8).

## Textos da interface (PT-BR exatos)
- **Título:** `h1` = nome do documento (carregando e erro: "Detalhe do documento"). Link: "Voltar para Documentos". Botão: "Atualizar". Texto de frescor: "Informações lidas às HH:mm". Anúncio: "Atualizado às HH:mm".
- **`.page-sub`:** "k de n assinaram" (n = 1: "k de 1 assinou") · "Criado em dd/mm/aaaa". Vazio de signatários: "Sem signatários".
- **Cartões:** "Resumo", "Signatários", "Linha do tempo", "Ações".
- **Resumo (rótulos):** "Arquivo", "Mensagem" ("Sem mensagem"), "Ordem" ("Todos ao mesmo tempo" · "Em sequência"), "Criado em", "Vence em", "Venceu em", "Concluído em", "Cancelado em", "Recusado em", "Última atividade", "Código do documento (SHA-256)".
- **Banners por estado:**
  - recusado: "{Nome} recusou assinar em dd/mm/aaaa. O envio foi encerrado e ninguém mais pode assinar." (sem data: "…recusou assinar. O envio foi encerrado…"; sem nome: "Um signatário recusou…")
  - cancelado: "Este envio foi cancelado em dd/mm/aaaa. Ninguém mais pode assinar." (sem data: "Este envio foi cancelado. Ninguém mais pode assinar.")
  - expirado: "O prazo terminou em dd/mm/aaaa. Ninguém mais pode assinar este envio."
  - assinado: "Todos assinaram. O envio foi concluído em dd/mm/aaaa." (sem data: "Todos assinaram. O envio foi concluído.")
  - desconhecido: "Não foi possível identificar a situação deste envio."
- **Situação do signatário (selo):** "Recusou", "Assinou", "Não assinou", "Abriu o documento", "Convite enviado", "Aguardando a vez", "Convite ainda não enviado", "Situação desconhecida". Frases do "Não assinou": "Envio cancelado." · "Prazo vencido." · "Envio encerrado por uma recusa."
- **Datas do signatário:** "Convite enviado em", "Abriu em", "Assinou em", "Recusou em", "Último lembrete em". Posição: "{k}º". CPF: o valor mascarado, ou "CPF não exibido". Papel: o texto, ou omitido.
- **Recusa:** "Motivo informado por quem recusou" · "Não informou motivo."
- **Detalhes técnicos:** "Detalhes técnicos" · "Endereço IP" · "Navegador" · "Código da assinatura".
- **Linha do tempo (mapa `EVENTO`):**

| `kind` | Texto | Ícone |
| --- | --- | --- |
| `created` | "Você criou o envio" | `documentos` |
| `sent` | "Convite enviado a {nome}" (sem nome: "Convites enviados") | `enviar` |
| `viewed` | "{nome} abriu o documento" (sem nome: "Um signatário abriu o documento") | `olho` |
| `reminder_sent` | "Lembrete enviado a {nome}" (sem nome: "Lembrete enviado") | `relogio` |
| `cpf_mismatch` | "A tentativa de confirmação de {nome} falhou" (sem nome: "Uma tentativa de confirmação falhou") | `alerta` |
| `signed` | "{nome} assinou" (sem nome: "Um signatário assinou") | `check` |
| `declined` | "{nome} recusou assinar" (sem nome: "Um signatário recusou assinar") | `x` |
| `cancelled` | "Envio cancelado" (se há recusa: "Envio encerrado por uma recusa") | `circuloCortado` |
| `completed` | "Todos assinaram. Documento concluído" | `check` |
| outro | "Evento registrado" | `interrogacao` |

  Vazio: "Ainda não há eventos registrados." Botão: "Mostrar eventos anteriores (N)". Anúncio: "Mostrando X de Y eventos".
- **Ações:** [SUBSTITUÍDO pela 2.6] botões "Lembrar signatários", "Cancelar envio", "Copiar meu link", "Baixar original", "Baixar PDF assinado". Os três primeiros são ativos (textos, diálogos e mensagens na spec 2.6); os dois downloads mostram "Disponível em breve.". A frase "Estas ações ainda não estão disponíveis..." e o selo "Em breve" **não existem mais**.
- **Erros:** rede "Sem conexão. Verifique a internet e tente de novo."; geral e 5xx "Não foi possível carregar este documento agora. Tente de novo."; 429 "Muitas tentativas. Aguarde um pouco e tente de novo."; módulo "Não foi possível abrir esta tela agora. Tente de novo."; releitura "Não foi possível atualizar agora. Mostrando as informações das HH:mm."
- **Não encontrado:** "Documento não encontrado" · "Ele pode ter sido removido ou pertencer a outra conta. Se você abriu um link de e-mail, confira se entrou com a conta certa." · botão "Ir para Documentos".
- **Sem permissão:** "Confirme seu e-mail para ver este documento." · "Você não tem acesso a este documento." · botões "Ir para Conta" e "Ir para Documentos".
- **Entrar:** `entrarDoc` "Entre na sua conta para ver o documento." · `sessao` "Sua sessão terminou. Entre de novo para continuar."
- Zero `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`viewed`, `declined`, `not_found`, `open`, `completed`) em nenhum nó de texto.

## Layout por faixa
- **320 a 640:** uma coluna. Ordem: `.back`, `h1`, selo e sub, "Atualizar", banner, Resumo, Signatários, Linha do tempo, Ações. `.kv` em uma coluna, rótulo acima do valor. Cada signatário é um cartão (nome, selo, e-mail, CPF, datas empilhados). Botões e `summary` com ≥ 44 px. Linha do tempo com marcador vertical e ícone ≤ 32 px. Hash e e-mail quebram (`overflow-wrap:anywhere`), nunca estouram.
- **641 a 1023:** uma coluna; `.kv` em duas colunas; cartões de signatário em grade de 2 quando couberem sem rolagem horizontal.
- **≥ 1024:** duas colunas: esquerda (Resumo, Signatários, Ações), direita (Linha do tempo), sem rolagem interna da página. Em 1920 e 2560 o conteúdo tem o mesmo teto da lista e do assistente (≈ 1.160 px, centrado; o Designer fixa).
- Nome de 140 caracteres sem espaço, e-mail de 160, motivo de 500, 10 signatários, 500 eventos e zoom 200%: sem corte, sem sobreposição, sem rolagem horizontal da página. Claro e escuro; contraste AA nos selos `muted`.
- CSS novo só **no fim** de `styles.css`, bloco comentado "2.2 detalhe", seletores `.det-*`, sem editar regra existente. Reaproveita `.page-head`, `.card`, `.kv`, `.tag`, `.banner`, `.empty`.

## Orçamento de desempenho (medir, não estimar)
- **JS de entrada:** delta do roteador (`safeDe`, destino no gate, `sessionEnded` e ramo MFA), `NAV.on`, `entrarDoc`, `api.envGet` (hipótese: ≤ +0,35 kB gzip). O `t-seg` tem folga real de 307 B: o delta é **declarado** e o teto sobe por decisão registrada; sem aumento silencioso.
- **JS lazy:** `views/detalhe.js` + `lib/detalhe.js` ≤ 7 kB gzip (hipótese). Passou de +6 kB no total da seção: declarar e justificar (decisão do Maestro de 02/12). CSS ≤ +1,0 kB gzip. `t-verif` sobe por declaração do delta.
- **Banco:** `sign_env_get` p95 ≤ 150 ms com 10 signatários e 500 eventos (hipótese); payload bruto e gzip medidos com 10 e 500 eventos; confirmar que **não há** `pdf_b64` no payload.
- **Tela:** primeira pintura do conteúdo ≤ 100 ms de script com 10 signatários e 50 eventos em CPU 4x mais lenta (hipótese); "Mostrar eventos anteriores" ≤ 50 ms; sem tarefa longa > 200 ms. LCP ≤ 2,5 s em 4G intermediário (meta do manual).
- **Releitura:** no máximo 1 chamada por foco e no mínimo 30 s entre leituras automáticas (contador de requisições no fake).
- Não medido = "não verificado".

## Critérios de aceite
Playwright contra o fake local (`scripts/sign-local/testes/fake-sign.cjs`), arquivo novo `t-detalhe.cjs`; funções puras em Node (`t-detalhe-puro.cjs`); banco em `SIGN_DB` isolado.

**O que adicionar ao fake (fixtures):** `rpc/sign_env_get` com fixtures por estado (enviado, aguardando, assinado, recusado com e sem motivo, cancelado, expirado, sequencial com "aguardando a vez"), 0 e 1 signatário, 10 signatários, 0, 5 e 500 eventos, eventos de todos os `kind` mais um desconhecido, evento sem `signer`, nome de 140 caracteres sem espaço, e-mail de 160, motivo de 500, mensagem de 1.000, campos da M3 ausentes (modo "sem M3"), CPF **completo** de 11 dígitos (modo "servidor antigo"), `pdf_b64` e `cpf` indevidos no payload; modos 401, 403, 400 `not_authenticated`, `not_found`, `email_not_confirmed`, `aal2_required`, 429, 500, rede (`abort`), lento (3 s) e `badBody`; contador de requisições por rota; troca de resposta entre leituras (para "Atualizar").

- **AC1 (funções puras, Node).** Tabelas: `situacaoDe` em todos os ramos da RN6 (inclui pendente em cada estado terminal, sequencial sem `notified_at`, status desconhecido, `{}`, `signers` ausente, sem lançar); `EVENTO` para os 9 tipos, desconhecido, com e sem nome; `statusDe(get)` = `statusDe(list)` na grade da 2.1 e = `state` do servidor, salvo expiração por relógio; `acoesDoEnvelope` devolve os 5 ids com `disponivel:false`; filtro de CPF mascarado (RN8): aceita `***.444.777-**`, recusa 11 dígitos, vazio e `null`.
- **AC2 (rota e menu).** Dada sessão válida e um UUID, `#/documentos/<id>` abre o Detalhe (não a tela "em construção"); `h1` com o nome e foco; item "Documentos" com `aria-current="page"`; `#/documentos/abc` cai em "Página não encontrada" com saída; `#/documentos/<UUID em maiúsculas>` abre; a lista abre o mesmo Detalhe pela linha; o título da aba é "Detalhe do documento" e **não** contém o nome do documento.
- **AC3 (resumo e status).** Para cada fixture de estado: selo e banner exatos (texto, ícone, classe), linhas do resumo corretas por estado (RN5), "k de n assinaram", `<time datetime>`, nenhuma data inválida. Campos da M3 ausentes: linhas omitidas, nada de `Invalid Date`.
- **AC4 (signatários).** Cada situação da RN6 exibe selo, frase e datas certos; em sequencial aparece "{k}º" e "Aguardando a vez"; recusado mostra "Motivo informado por quem recusou" com o texto literal, ou "Não informou motivo."; os demais pendentes do recusado mostram "Envio encerrado por uma recusa."; 10 signatários sem corte.
- **AC5 (CPF).** Com CPF mascarado: aparece como veio. Com o fake em modo "servidor antigo" (11 dígitos): a tela mostra "CPF não exibido" e o valor não aparece no DOM (nem com pontuação), em `localStorage`, `sessionStorage`, URL nem console. Não existe botão "Mostrar CPF".
- **AC6 (detalhes técnicos).** `<details>` fechado por padrão, com IP, navegador e código da assinatura por signatário; só existe se há dado; IP de evento **não** aparece na linha do tempo; navegador com 400 caracteres quebra sem estourar.
- **AC7 (linha do tempo).** Cada `kind` mostra o texto e o ícone do mapa; `cpf_mismatch` não mostra CPF nem IP; evento desconhecido "Evento registrado"; sem `signer` usa o texto sem nome; 0 eventos "Ainda não há eventos registrados."; ordem igual à do servidor.
- **AC8 (muitos eventos).** Com 500 eventos: 50 visíveis (os últimos), "Mostrar eventos anteriores (450)" no topo; cada clique mostra mais 50, o foco vai ao primeiro novo, o anúncio diz "Mostrando X de 500 eventos"; ao esgotar o botão some.
- **AC9 (estados).** Carregando (spinner, `role="status"`, "Atualizar" desativado); erro de rede, 5xx, 429, `badBody` e módulo que não baixa, com o texto exato, `role="alert"` e "Tentar de novo" (duplo clique = 1 requisição; sucesso leva o foco ao `h1`; nova falha leva à mensagem); `not_found` e id inexistente **idênticos** (mesmo texto, mesmo DOM) com "Ir para Documentos"; e-mail não confirmado e 403 com o texto certo e a saída certa.
- **AC10 (sessão).** 401 e `not_authenticated` na leitura: `#/entrar` por replace com "Sua sessão terminou. Entre de novo para continuar.", 1 `dropSession`, 1 navegação; o aviso de conexão não aparece; sem piscar conteúdo. `aal2_required`: etapa do código.
- **AC11 (retorno do e-mail, RN13 e RN14).** (a) Sem sessão, link `#/documentos/<id>` aberto no navegador novo: `#/entrar` com "Entre na sua conta para ver o documento."; depois do login cai no Detalhe, não em `#/documentos`. (b) Idem com sessão expirada durante o uso: aviso `sessao` e volta ao Detalhe. (c) Conta com MFA ativo (aal1): etapa do código e depois o Detalhe. (d) Conta sem onboarding: onboarding e depois o Detalhe. (e) Entrar com outra conta: "Documento não encontrado" com a dica. (f) `de=` com valor fora da lista ou fora do formato (`#/documentos/../x`, URL externa, UUID com sufixo) cai no destino padrão. (g) UUID em maiúsculas é guardado em minúsculas. Em todos, o destino fica só como marcador de rota, sem dado de envelope.
- **AC12 (frescor).** "Informações lidas às HH:mm" muda a cada leitura; "Atualizar" faz 1 chamada e anuncia; ao trocar a resposta do fake de "enviado" para "assinado", a tela passa a mostrar o novo estado, o banner e o evento novo, mantendo a rolagem; voltar o foco à aba com menos de 30 s não chama; com mais de 30 s chama 1 vez; releitura que falha mantém o conteúdo e mostra o aviso; resposta que chega depois de sair da rota é descartada (0 render).
- **AC13 (ações). [SUBSTITUÍDO pela 2.6: AC6 a AC28.]** Texto original (2.2): os 5 botões desativados, clique sem efeito e nenhuma chamada a `sign_env_remind`, `sign_env_cancel` ou `sign_env_my_link`. **Hoje:** a 2.2 só vale para os downloads (`baixar-*`: `aria-disabled`, focáveis, sem chamada, "Disponível em breve.", AC28 da 2.6); Lembrar, Cancelar e Copiar chamam as RPCs conforme a 2.6. `sign_env_pdf` e `sign_env_signer_cpf` seguem sem chamada.
- **AC14 (vínculos).** "Voltar para Documentos" volta à lista com o filtro e as páginas do mesmo usuário (AC10 da 2.1 continua passando); Voltar do navegador e F5 funcionam; do envio concluído se chega ao Detalhe por replace e Voltar não reabre o passo 3 (C2b-5). Nenhuma tela sem saída.
- **AC15 (XSS e privacidade).** Nome do documento, arquivo, mensagem, nome, e-mail, papel, motivo, navegador e IP com `<script>`, `<img onerror>`, aspas, emoji e RTL aparecem literais; `window.__xss` nulo; nenhum `innerHTML` no código novo (grep). Nome, e-mail, CPF, hash e motivo não aparecem em console, URL, `localStorage`, `sessionStorage`, IndexedDB, `title` nem `data-*`. O payload com `pdf_b64` ou `cpf` indevidos não deixa rastro no DOM.
- **AC16 (texto).** `t-texto.cjs` ampliada: em cada estado, largura e tema, nada de `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`viewed`, `cpf_mismatch`, `not_found`, `open`); **zero** `[preencher]` nesta tela.
- **AC17 (capturas).** 320, 360, 375, 768, 1024, 1280, 1920 e 2560, claro e escuro, nos estados: enviado, aguardando, assinado, recusado (com motivo de 500 caracteres), cancelado, expirado, 10 signatários, nome de 140 caracteres sem espaço, e-mail de 160, 500 eventos, carregando, erro, não encontrado, sem permissão. Sem rolagem horizontal da página (compara largura do documento com a da janela e lista os elementos que passam da borda), alvos ≥ 44 px, ícones ≤ 32 px, contraste AA nos selos `muted`. **O verificador abre e olha todas as capturas.**
- **AC18 (teclado e leitor).** Tab percorre: pular para o conteúdo, menu, avatar, `.back`, "Atualizar", `summary` de cada signatário, "Mostrar eventos anteriores", os 5 botões de ação. Foco visível, zoom 200% sem sobreposição, sem armadilha. Leitor de tela real: não testado (declarar).
- **AC19 (banco, SIGN_DB, DEP-MIG).** Dois usuários: A abre o seu; B pedindo o id de A recebe `not_found`; `anon` sem execução; sem `auth.uid()` = `not_authenticated`; com MFA e token aal1 = `aal2_required`; usuário com e-mail não confirmado = `email_not_confirmed`; nenhum valor de 11 dígitos de CPF no JSON; sem `pdf_b64`; os 6 estados com `updated_at` e `declined_at` corretos; `EXPLAIN` com 10 signatários e 500 eventos. Se a M3 não estiver no banco do teste: "não verificado".
- **AC20 (desempenho).** Números do "Orçamento" no relatório; o que não for medido é "não verificado".
- **AC21 (regra 14).** `node scripts/check.mjs` limpo e a reverificação da tabela abaixo concluída; `t-shell` 30 execuções seguidas.

## Regra 14: o que dispara reverificação (2.2)
| O que muda | Limite desta entrega | O que reverificar |
| --- | --- | --- |
| `lib/router.js` | `safeDe` aceita `DOC_RE`; destino guardado (em minúsculas) no gate, em `sessionEnded` e no ramo do MFA; flash `entrarDoc` na primeira carga sem sessão. **Sem mudar** `afterLogin`, `canLeave`, o guard nem a lista de `WHITELIST` | login e retorno (`de=`), onboarding, recuperar senha, 1.6 (MFA, `onMfa`), `pageshow`, guard de formulário sujo (1.4), 2.1 (`t-docs`) e o assistente (`t-envio`) |
| `views/shell.js` | só `NAV.documentos.on` casa o UUID | 1.0 (menu), 2.1, 2.3 a 2.5; `t-shell` 30 vezes |
| `views/entrar.js` | só o texto `entrarDoc` e sua entrada na lista de flashes | `t-ac`, `t-senha`, `t-onb` (avisos de sessão) |
| `views/construcao.js`, `app.js` | `documentoDetalhe` sai de `construcao.js`; registro lazy de `detalhe.js`; `plano` e `naoencontradaApp` não mudam | `#/plano`, "Página não encontrada", `#/envio/novo/*` |
| `lib/api.js` | `envGet` e nada mais; **`classify` não muda** (o classificador do Detalhe fica em `lib/detalhe.js` e usa `classify` como reserva) | testes de erro de 1.1, 1.2, 1.4, 1.5, 1.6, 2.1 |
| `lib/ui.js` | só a chave `ICON.info` e o helper `bannerIcon(kind)`; nada nas assinaturas de `h`, `setKids`, `modal`, `confirm`, `pageHead`, `emptyState`, `loading`, `STATUS`, `statusTag` | `t-comp`, `t-perfil`, `t-senha` (citam `ICON`/`STATUS`); e todas as telas, por ser módulo base |
| `lib/fmt.js` | só `fmtDataHoraBR` | usos de `fmt.js` (1.4, 2.1, 2.3 a 2.5) |
| `views/envio.js`, `views/envio-sig.js`, `lib/envio.js` | pacote C2b (abaixo) e o destino do sucesso (D2.2-d) | `t-envio`, `t-envio-no`, `t-envio-db`, capturas do assistente |
| `views/documentos.js` | nada além de `marcarNovo` já existente | `t-docs`, `t-layout` da lista |
| `styles.css` | bloco novo no fim, `.det-*`; nenhuma regra existente editada | capturas de 1.0, 1.1, 1.3 a 1.6, 2.1 e 2.3 a 2.5 em 320, 768 e 1280 |
| `scripts/sign-local/testes/fake-sign.cjs` | só o que está listado acima | `t-docs`, `t-shell`, `t-ac`, `t-envio` |
| `mapa-de-vinculos.md` | ver abaixo | atualizar na mesma entrega (AC20 da Parte 2) |

Se tocar além do limite, a reverificação cobre toda a Parte 1, a 2.1, a 2.3 a 2.5 e as telas públicas (`assinar.html`, `verificar.html`).

**Mapa de Vínculos (linhas novas ou trocadas):**
| Seção de origem | Elemento | Destino | Existe volta? | Verificado em |
| --- | --- | --- | --- | --- |
| Documentos (2.1) | linha / "Abrir" | Detalhe (real, substitui a provisória) | sim: `.back`, menu | [a preencher na verificação] |
| Detalhe | `.back` "Voltar para Documentos", menu | `#/documentos` | sim | idem |
| Novo envio (2.5) | sucesso (replace) | `#/documentos/<id>` | sim: `.back` | idem |
| E-mail do remetente (assinou, recusou, progresso) | link | `#/documentos/<id>` (com sessão; sem sessão, `#/entrar` e volta; MFA; onboarding) | sim: `.back` | idem |
| Detalhe | sessão morta | `#/entrar` (volta ao Detalhe depois do login) | sim | idem |
| Detalhe | "Ir para Conta" (e-mail não confirmado) | `#/conta/perfil` | sim: menu | idem |
| Detalhe | "Ir para Documentos" (não encontrado, sem permissão) | `#/documentos` | sim | idem |
| Detalhe | 5 botões "Ações" | nenhum destino (desativados; encaixe das 2.6 e 2.7) | n/a | idem |

## Fora do escopo
Lembrar, cancelar e copiar meu link (2.6); baixar PDFs (2.7); Inbox (2.8); PDF em Storage (2.9); "Mostrar CPF" completo e a trilha de acesso (P2-14); pré-visualização do PDF; link do código para `verificar.html` (Parte 4); "Entrega do e-mail" (P2-11, só se a fila der o estado); exportar a linha do tempo; filtrar eventos; atualização automática por temporizador; edição ou exclusão de envelope; "Você" no signatário (depende de `sign_me`, é da 2.6); texto próprio de "poderá lembrar às HH:mm" (2.6); paginação de eventos no servidor (P2.2-03); qualquer migração.

## Riscos
- **R2.2-1 (alta).** CPF completo de terceiro exibido se o servidor for antigo (PD-14). Mitigado por RN8 (a tela só renderiza o formato mascarado) e AC5.
- **R2.2-2 (média).** Link do e-mail leva ao Detalhe só depois da M6 aplicada, e a M6 só vale em produção com o OK do Yuri (P2-R1; auditoria A-1: a página pública `assinar.html` ainda não assina envelope do Sign, é da Parte 3). Esta seção funciona com o link digitado; **não** prova o e-mail real.
- **R2.2-3 (média).** `sign_env_get` não limita eventos: com lembretes a cada 6 h por signatário, um envelope de 90 dias pode passar de milhares de eventos. Payload e render medidos (AC20); se reprovar, paginar no servidor (P2.2-03).
- **R2.2-4 (média).** Mudar `router.js` (destino guardado) reabre login, onboarding, MFA e o assistente. Limites da tabela acima.
- **R2.2-5 (média).** Tipos de evento (`kind`) e o texto de `cancelled` quando há recusa dependem do esquema real; um `kind` novo cai em "Evento registrado" sem quebrar. Conferir no esquema (não li).
- **R2.2-6 (baixa).** Relógio errado do aparelho muda `expirado` e os "Vence em". O servidor é a autoridade ao agir (2.6).
- **R2.2-7 (baixa).** O `role="status"` de "Atualizado às" é exceção à regra de `aria-live` só no toast (Designer confirma).
- **R2.2-8 (baixa). [Resolvido pela 2.6.]** Os 5 botões desativados em todo estado confundiam: agora só os dois downloads ficam desativados (com "Disponível em breve.") e os três ativos têm frase de ajuda e motivo por estado.
- **R2.2-9 (baixa).** O texto "Envio encerrado por uma recusa." para `cancelled` com recusa supõe que a recusa cancela o envelope (comportamento do banco registrado na Parte 2, RN11); conferir em teste de banco.

## O que NÃO inventar
- Nenhum texto jurídico, preço, limite, cota ou prazo de entrega de e-mail. Nenhum "entregue" ou "recebido".
- Nenhum CPF completo, em lugar nenhum. Nenhum IP na linha do tempo.
- Nenhuma data que o payload não traz (não derivar "cancelado em" nem "recusou em" de outro campo).
- Nenhuma afirmação de efeito de ação que ainda não existe ("links deixaram de funcionar", "lembrete enviado").
- Nenhum rótulo "Nível Qualificada", ICP, SMS ou WhatsApp.
- Se um dado não vier, omitir a linha ou mostrar "—"; nunca preencher.

## Pendências e decisões a registrar
- **Decisões** (decisoes.md): D2.2-a a D2.2-k e as do pacote C2b.
- **Fechar:** P2.1-03 (retorno do e-mail), P2.1-06 (menu ativo), P2.5-06 (destino do sucesso). **Avançar:** P2-R1 (a 2.2 é o destino; a aplicação da M6 é do Yuri).
- **P2.2-01** (Designer): [parte substituída pela 2.6: os botões já não são todos desativados nem há "Em breve"] confirmar teto de largura em 2560, `role="status"` de "Atualizado às", textos dos banners e os ícones dos eventos.
- **P2.2-02** (Arquiteto): conferir no esquema os tipos de `kind` e se a recusa também grava `cancelled`; confirmar `sign_env_get` sem `pdf_b64` no payload real.
- **P2.2-03** (Arquiteto): limitar ou paginar `events` em `sign_env_get` se o payload com 500 eventos reprovar.
- **P2.2-04** (Yuri/DPO): P2-14 decide se e como o "Mostrar CPF" entra (D2.2-g); sem isso a 2.2 segue só com o mascarado.
- **P2.2-05** (Maestro): `NAV.documentos.on` casa UUID, não prefixo; a 2.8 define o item para `#/documentos/para-assinar`.
- **Do Yuri:** nada novo além de P2-14 e da aplicação das migrações (M3 e M6) com OK e backup.

## Não testado (por desenho, só em ambiente real)
Entrega e clique do e-mail real (depende da M6 aplicada e de T-07), `sign_env_get` no Postgres real com volume de eventos, PostgREST real (mensagens de `not_found` e de 403), leitor de tela (NVDA, VoiceOver), Safari e Firefox, contraste dos selos `muted` nos dois temas, duas abas com o servidor real, MFA real no fluxo do e-mail.

## Próximo passo
Arquiteto e Designer revisam D2.2-a a D2.2-k e P2.2-01 a P2.2-05. O desenvolvedor constrói na ordem: pacote C2b (primeiro, porque toca `ui.js` e `envio.js`), funções puras de `lib/detalhe.js` com `t-detalhe-puro.cjs`, `api.envGet`, fake, roteador (`safeDe`, destino, `entrarDoc`), `shell.js`, `detalhe.js`, CSS, `construcao.js`/`app.js`, destino do sucesso, mapa de vínculos. Depois `verificador` (só com esta spec, o caminho do construído e o checklist da Fase 4) e `auditor-dados`. A 2.2 e o pacote C2b são verificados em conjunto.

---

# Pacote C2b: ciclo 2 da 2.3 a 2.5 (verificado junto com a 2.2; entregar **antes** dela)
Origem: `verificacao-2-3-a-2-5-ciclo-1.md` (M-02, B-01, B-03, B-05) e `auditoria-2-3-a-2-5-ciclo-1.md` (B-1, B-2). Sem migração aplicada. **Atualiza a spec `secao-2-3-a-2-5-novo-envio.md`** nos pontos abaixo (D2.3-b, AC9, AC21, destino do sucesso, texto do 403). Não inclui B-02 (polimento do passo 3), B-04 (sessão no meio do envio, só leitura de código) nem A-1 da auditoria (link do convite, Parte 3).

## C2b-1. Apagar a chave `lottus.sign.idem` do `sessionStorage` (M-02 e auditoria B-2)
- **Problema:** a chave `{fp, idem, t}` não é apagada em saída voluntária nem na troca de usuário e fica até 20 h na aba. A spec dizia "nunca em sessionStorage".
- **Regras:**
  1. O valor passa a ser `{fp, idem, t, u}`, em que `u` é o `session.user.id` de quem gerou. `lerIdem(uid)` ignora **e apaga** o registro se `u` for diferente do usuário atual.
  2. `forgetAll('saida')` (saída voluntária) chama `soltarIdem()`. `forgetAll('sessao')` **mantém** a chave (a sessão que cai no meio de um envio pode ter criado o envelope; reaproveitar a chave é o que impede duplicar), sempre limitada a 20 h e ao mesmo `u`.
  3. Sucesso e `soltarIdem()` explícito continuam apagando.
  4. Nenhum outro dado no `sessionStorage`: nada de PDF, SHA do PDF, CPF, e-mail, nome ou mensagem. `u` é só o id da conta.
- **Atualizar na spec 2.3 a 2.5 (texto novo):**
  - **D2.3-b:** "Estado em variável de módulo, por usuário. **Nunca** em `localStorage`, IndexedDB, URL ou console. O PDF nunca vai a storage. **Única exceção registrada:** `sessionStorage['lottus.sign.idem']` = `{fp, idem, t, u}` (hash da impressão digital, UUID, hora e id da conta), apagada no sucesso, na saída voluntária e na troca de usuário, com validade de 20 h."
  - **AC9:** onde diz "O PDF não aparece em `localStorage`, `sessionStorage`, IndexedDB nem Cache Storage", passa a dizer: "O PDF, o SHA do PDF, CPF, e-mail e nome não aparecem em nenhum storage; o único item permitido no `sessionStorage` do assistente é `lottus.sign.idem` com as chaves `fp`, `idem`, `t` e `u`, e ele não existe depois do sucesso, da saída voluntária e da troca de usuário."
  - **AC21:** acrescentar a mesma exceção (a varredura por valor e por tamanho continua; a chave de idempotência é a única permitida e é conferida por formato).
- **AC C2b-1a.** Com um envio em andamento (chave gravada), "Sair" (saída voluntária) deixa o `sessionStorage` **sem** `lottus.sign.idem`.
- **AC C2b-1b.** Chave gravada pelo usuário A; sessão termina (401) e **B** entra na mesma aba: ao abrir o assistente ou a lista, a chave de A é ignorada e apagada (`u` diferente); B nunca reaproveita a `idem` de A.
- **AC C2b-1c.** Sessão termina e o **mesmo** usuário entra de novo e refaz o mesmo conteúdo: a chave é reaproveitada e o fake cria no máximo 1 envelope (comportamento atual preservado).
- **AC C2b-1d.** O valor tem exatamente as chaves `fp`, `idem`, `t`, `u`; `idem` casa UUID; `fp` casa 64 hexadecimais; nenhum e-mail, CPF, nome, SHA do PDF ou byte do PDF aparece em nenhum storage.
- **Regra 14:** `lib/envio.js` (formato da chave), `api.js` (só a chamada existente de `forgetAll`), `t-envio`, `t-envio-no`, `t-seg`.

## C2b-2. Texto próprio para 403 no envio (B-05)
- **Problema:** 403 no envio cai em "O envio não foi concluído. Você pode tentar de novo." (resultado indeterminado), o que é falso e induz a tentar de novo sem efeito.
- **Regra:** `classifyEnvio` reconhece HTTP 403 e código `42501` como `semPermissao`. Esse erro **não** é indeterminado: não chama a conferência da lista, não diz "enviado" nem "tentar de novo". Banner `danger role="alert"` com o texto abaixo e a ação "Ir para Documentos" (passa pelo guard: pergunta antes de descartar). Todos os dados do assistente ficam; o botão Enviar volta a ficar ativo; a chave `idem` é mantida (nada foi criado). 401 continua sendo `sessao`.
- **Texto:** "Sua conta não tem permissão para enviar documentos. Nada foi enviado." (Hipótese do Designer; sem jurídico.)
- **AC C2b-2a.** Com `createFail=403`: o texto exato, foco no banner, "Ir para Documentos", **nenhuma** chamada a `sign_env_page` de conferência, nenhum "Conferindo se o envio foi concluído…", dados mantidos, 1 só chamada a `sign_env_create`.
- **AC C2b-2b.** Idem com `42501` no corpo do erro. `401`, `429`, `500` e `abort` continuam com o comportamento anterior.
- **AC C2b-2c.** `t-texto`: o texto novo entra na varredura; nenhum código cru.
- **Regra 14:** `lib/envio.js` (`classifyEnvio`), `views/envio.js`, `t-envio`.

## C2b-3. Ícone próprio em banners informativos (B-01)
- **Problema:** "Retomamos o seu envio…", J-04 e "Escolha o PDF de novo" usam o triângulo de alerta.
- **Regra:**
  1. `ui.js` ganha `ICON.info` (círculo com "i") e o helper `bannerIcon(kind)`: `info` → `ICON.info`; `success` → `ICON.check`; `warn` e `danger` → `ICON.alerta`.
  2. A função `banner` de `envio.js` (e a do Detalhe) passa a usar `bannerIcon(kind)`. Nada mais em `ui.js` muda.
  3. Classes, cores, `role` e textos dos banners não mudam. Banner `warn` e `danger` mantêm o triângulo (o alerta é para atenção).
- **AC C2b-3a.** No DOM, todo `.banner.info` do assistente (retomada, J-04, "Escolha o PDF de novo", o banner do C2b-5) tem um `svg` cujo `path` é o de `ICON.info`, diferente do de `ICON.alerta`; todo `.banner.warn` e `.banner.danger` continua com o de `ICON.alerta`.
- **AC C2b-3b.** Capturas dos 3 banners em 320, 375 e 1280 (claro e escuro): o ícone é de informação, ≤ 32 px, o texto não é cortado. O verificador abre e olha.
- **Regra 14:** `lib/ui.js` (só a chave e o helper), `views/envio.js`, `t-comp`, `t-perfil`, `t-senha`, `t-envio`.

## C2b-4. Replay de idempotência passa a comparar `filename` (auditoria B-1)
- **Problema:** mesma `idem` e mesmo corpo com `filename` diferente devolve `replayed:true` com o envelope antigo, porque a impressão digital do servidor (`v_fp`) não inclui `filename`.
- **Contrato para o Arquiteto especificar (migração pequena):**
  1. `v_fp` na M5 (`sign_env_create`) passa a incluir o `filename` **como será gravado** (o mesmo valor normalizado e cortado em 200 caracteres), de modo que "mesmo arquivo" no cliente e no servidor signifique o mesmo texto.
  2. Preferência: **editar a M5 no lugar** (`20261201124000`), por não estar aplicada em produção, com nota no cabeçalho. Se alguma M5 já tiver sido aplicada em outro ambiente além do banco local, a mudança vai em migração nova (por exemplo M5b), com `create or replace` e o mesmo `grant`.
  3. Compatibilidade: linhas de `sign_env_idem` criadas com a versão anterior (≤ 24 h) teriam `payload_hash` diferente e dariam `idem_mismatch` no replay; o front trata `idem_mismatch` com "Não foi possível enviar agora. Tente de novo." e chave nova (decisão 6 da 2.3), o que poderia gerar 1 envelope a mais nessa janela. Só existe se a M5 antiga chegar a ser aplicada; o Arquiteto registra o risco ou limpa a tabela na migração.
  4. Sem mudança de assinatura (`sign_env_create(jsonb)`), sem novo erro, `grant execute` explícito mantido, `t-seg-db` sem alteração na lista.
  5. O front **já** inclui `nomeArquivo` na impressão digital; a conferência é que o corte e a normalização do front e do servidor coincidem.
- **AC C2b-4a (banco).** Mesma `idem`, mesmo corpo, mesmo `filename`: `replayed:true`, mesmo id, 1 unidade de cota. Mesma `idem`, mesmo corpo, **`filename` diferente**: `idem_mismatch`, nenhum envelope criado, nenhuma cota consumida.
- **AC C2b-4b (borda).** `filename` de 250 caracteres e o mesmo cortado em 200: replay (iguais depois do corte); `filename` ausente e `filename` vazio: tratados do mesmo jeito que o servidor grava.
- **AC C2b-4c.** `t-p2-db` (247 casos) continua verde; reversão em cadeia inalterada; `t-envio-db` cobre o caso do front (nome de arquivo trocado gera chave nova).
- **Regra 14:** M5, `t-p2-db`, `t-envio-db`, `parte-2-arquitetura-migracao.md` (nota). Nada no front além do teste.

## C2b-5. Voltar após o sucesso (B-03)
- **Problema:** depois do sucesso, Voltar do navegador abre o passo 1 vazio, sem aviso, o que parece perda de dado.
- **Regra:**
  1. Em memória do módulo do assistente fica `ultimoEnvio = {id, uid, t}` ao concluir o envio. Validade de 10 min (**hipótese**), apagado ao escolher um PDF, em `forgetAll` e na troca de usuário.
  2. Enquanto `ultimoEnvio` for válido e o passo 1 estiver vazio, o assistente mostra um banner `info` (`role="status"`, ícone de informação, C2b-3): "Seu documento foi enviado. Este é um novo envio, em branco." com o link "Ver o documento enviado" para `#/documentos/<id>`.
  3. Com `ultimoEnvio` válido, a guarda de passo (passos 2 e 3 sem estado, D2.3-g) vai por replace ao passo 1 **sem** o aviso "Falta concluir esta etapa antes." (ele só faz sentido para quem digitou o hash).
  4. O destino do sucesso passa a ser `#/documentos/<id>` por replace (D2.2-d), com o toast "Documento enviado" e a frase do modo de ordem; `marcarNovo(id)` continua chamado antes, e a lista destaca o item quando a pessoa clicar em "Voltar para Documentos".
  5. Entrada no assistente pelo menu ou por "Novo envio" abre vazio, sem estado, com o mesmo banner dentro da validade (inofensivo: a frase é verdadeira).
- **Atualizar na spec 2.3 a 2.5:** "Entradas e saídas" (sucesso: `#/documentos/<id>`), D2.3-i (substituída por D2.2-d), RN5.7 e **AC11** (o destino passa a ser o Detalhe por replace; o destaque `.doc-novo` é conferido ao voltar à lista).
- **AC C2b-5a.** Depois de um envio feliz, a rota é `#/documentos/<id>` (replace), toast "Documento enviado", e o Detalhe abre com o envelope novo.
- **AC C2b-5b.** Voltar do navegador (uma, duas e três vezes) nunca mostra formulário vazio sem aviso: o passo 1 abre limpo **com** o banner "Seu documento foi enviado. Este é um novo envio, em branco." e o link "Ver o documento enviado" leva ao Detalhe; sem "Falta concluir esta etapa antes.".
- **AC C2b-5c.** Passado o TTL (relógio simulado) ou depois de escolher um PDF, o banner não aparece; em F5 a memória some e o passo 1 abre limpo, sem banner e sem aviso (comportamento da D2.3-g).
- **AC C2b-5d.** "Voltar para Documentos" a partir do Detalhe do envelope recém-enviado abre a lista com a linha `.doc-novo` e "(recém-enviado)" e busca e filtro zerados.
- **AC C2b-5e.** Trocar de usuário apaga `ultimoEnvio` (usuário B não vê o banner do A).
- **Regra 14:** `views/envio.js`, `lib/envio.js`, `views/documentos.js` (só `marcarNovo`, já existente), `t-envio`, `t-docs`, mapa de vínculos.

## Orçamento do pacote C2b
Entrada: `ICON.info` + `bannerIcon` ≤ +0,10 kB gzip; `lib/envio.js` e `envio.js` são lazy (delta ≤ +0,5 kB gzip somados). Declarar no relatório; o teto do `t-verif` sobe por declaração.

## Riscos do pacote C2b
- **RC2b-1 (média).** Mexer em `ui.js` (mesmo só uma chave) reabre todas as telas por ser módulo base; o limite está na tabela da regra 14.
- **RC2b-2 (média).** C2b-4 muda a impressão digital do servidor: se alguma versão antiga da M5 for aplicada, há uma janela de 24 h com `idem_mismatch` no replay. Só existe se a M5 já estiver em algum ambiente além do local; o Arquiteto confirma que não está.
- **RC2b-3 (baixa).** O banner "enviado" pode aparecer a quem clica em "Novo envio" dentro de 10 min; a frase é verdadeira e inofensiva.
- **RC2b-4 (baixa).** Manter a chave de idempotência após a sessão cair (mesmo `u`) deixa um UUID na aba por até 20 h; o servidor isola por dono e a chave não revela dado.

## O que NÃO inventar (C2b)
Nenhum texto jurídico. Os textos "Sua conta não tem permissão para enviar documentos. Nada foi enviado." e "Seu documento foi enviado. Este é um novo envio, em branco." são hipóteses do Designer. A validade de 10 min do banner e a de 20 h da chave são hipóteses a validar por teste, não por conta.

---

Relatório ao Maestro (fora do arquivo): nada foi executado nem gravado por este papel. Não li `mapa-de-vinculos.md`, `documentos.js`, `status.js`, `app.js`, o fake nem os tipos de evento no esquema (`kind` vem da ficha da Parte 2). Pontos de atenção: (1) `sign_env_get` de produção devolve CPF completo, a tela só renderiza o mascarado; (2) "Mostrar CPF" fica fora até P2-14 (Yuri/DPO); (3) o ramo MFA do gate perde o destino, RN13.3 corrige (regra 14 em `router.js`); (4) `entrarDoc` substitui o aviso falso "Sua sessão terminou" na entrada fria; (5) a spec 2.3 a 2.5 precisa ser atualizada em D2.3-b, AC9, AC21, AC11, RN5.7; (6) o Arquiteto confirma que a M5 não foi aplicada fora do banco local (C2b-4); (7) o teto do `t-seg` tem 307 B de folga: o delta de entrada deve ser declarado.