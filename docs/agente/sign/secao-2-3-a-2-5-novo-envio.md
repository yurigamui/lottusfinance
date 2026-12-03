# Seções: Sign / Parte 2 / 2.3 + 2.4 + 2.5 (Novo envio em 3 passos) e pacote "ciclo 2 da 2.1"

Status: especificação (Fase 3.0). Nada foi construído, executado nem gravado em arquivo. Rotas `#/envio/novo/1`, `#/envio/novo/2` e `#/envio/novo/3`, hoje a tela "em construção" `envio` de `construcao.js`. Custo zero. Preço, plano e jurídico não entram. Itens marcados como **hipótese** precisam de conferência do Designer, do Arquiteto ou do Yuri. O que depende da migração nova da Parte 2 (desenhada em paralelo pelo Arquiteto) está marcado **DEP-MIG**.

Arquivo de destino sugerido: `/home/user/lottusfinance/docs/agente/sign/secao-2-3-a-2-5-novo-envio.md`.

As seções 2.3, 2.4 e 2.5 são **verificadas em conjunto** (um fluxo único, um estado de assistente compartilhado). O pacote **C2** (ciclo 2 da 2.1) é uma entrega à parte, verificada junto, porque toca os mesmos arquivos compartilhados.

Leituras feitas: `secao-2-1-lista-de-documentos.md`, `verificacao-2-1-ciclo-1.md`, `parte-2-envio-e-acompanhamento.md`, `ux-alinhamento.md`, `mapa-de-vinculos.md`, `pendencias.md` (linhas de J-01, J-04, ON-1, PD-10, PD-14, P2-xx), `decisoes.md` (só as linhas de PD-5 e dos tetos). No código: `onboarding.js`, `construcao.js`, `lib/{api,router,fmt}.js`, trecho de `ui.js` (`confirm`, `pageHead`, `emptyState`, `loading`, `STATUS`), `entrar.js` (só os textos de aviso de sessão), buscas em `styles.css` e em `fake-sign.cjs`. No banco: `sign_env_create`, `sign_env_get`, `sign_env_list`, `sign_me`, `_sign_quota_check` em `/root/sign-schema.sql` (só leitura, nada copiado). Não li `shell.js` por inteiro, `app.js`, `t-docs.cjs` nem `documentos.js` além da linha do placeholder e da busca.

**Achados no código que mudam o desenho (o desenvolvedor deve conferir):**
1. `ROUTES` só tem `#/envio/novo` (casamento exato). Não existem `/1`, `/2`, `/3`. `WHITELIST` tem `#/envio/novo`, mas `sessionEnded` só guarda o destino se o hash estiver na lista; em `#/envio/novo/2` o destino se perderia.
2. `sessionEnded(kind)` só conhece `'sessao'`; sem argumento vale `'sessaoDados'` ("Sua sessão terminou. Entre de novo; seus dados continuam aqui." em `entrar.js:17`). Os chamadores de `storage` e `onSignedOut` (router, linhas 230 e 235) não passam `kind`. Resultado: na lista, que não guarda nada, o texto promete dados guardados (é o item do ciclo 2).
3. `timedFetch` aborta tudo em **15 s** (`cfg.timeoutMs`). Um PDF de 10 MB em base64 tem ~13,98 MB; em 3G ou Wi-Fi lento o envio seria abortado pelo próprio cliente, com resultado indeterminado.
4. `classify` não conhece `identity_required`, `plan_limit`, `daily_limit`, `account_suspended`, `invalid_pdf`, `invalid_signer(s)`, `duplicate_signer`, `profile_incomplete`; tudo isso cairia em `geral`. Como `classify` é compartilhado (regra 14), o envio ganha um classificador próprio que usa `classify` como reserva.
5. `fmt.js` já tem `cpfOk`, `fmtCpf`, `maskCpf` (`•••.456.789-••`), `normName`, `INVISIVEL`, `isEmail`, `normEmail`, `fmtDataBR`, `fmtMilhar`. **`nameOk` exige 2 palavras e não vale para signatário** (razão social; PD-10). Falta um formatador de tamanho de arquivo.
6. O guard do roteador (`dirty()`) dispara em **qualquer mudança de hash**, inclusive entre os passos do assistente. Se o assistente usar o guard sem cuidado, cada "Continuar" pergunta "Descartar alterações?". Solução proposta em D2.3-g, sem mudar o roteador.
7. Para shell views, o roteador roda `cleanup` e `render` a cada hash. Logo o estado do assistente **não pode viver na view**: vive em variável de módulo, por usuário.
8. `sign_env_create` atual: sem chave de idempotência, sem `sha256` vindo do cliente, sem checagem de perfil (ON-1), nome do signatário sem texto seguro (PD-10), erro de signatário sem índice, sem `replayed`. Devolve `{id, sha256}`. Aceita `filename` (200), `message` (1000, trim), `sequential`, `expires_days` (1 a 90, **ajusta em silêncio**), `signers[{name,email,cpf,role}]`.
9. `sign_me` (no esquema exportado) devolve `email, name, cpf, verified, onboarding_done, channels`. `onboarding.js` usa `me.profile_complete`, que **não aparece** no esquema exportado que li: o export pode estar mais velho que as migrações da 1.4. O desenvolvedor confere em `supabase/migrations`.
10. Existem `.ob-steps`, `.ob-actions`, `.ob-card`, `.filebox`, `.form-grid`, `.choices`, `.banner`, `.kv`, `.tabs`. `.filebox .fname` usa `nowrap` + reticências (corta nome longo): precisa classe nova. A tela "Detalhe" provisória `#/documentos/<id>` já existe (2.1).
11. `t-seg` mede o JS de entrada **sem** módulos lazy. O assistente deve ser carregado por `import()`.
12. `NAV` do shell só tem Documentos e Conta. Não há item "Novo envio" no menu; a entrada é o botão de `#/documentos`.

---

## Objetivo e papéis com acesso
O usuário logado escolhe um PDF (2.3), define quem assina, em que ordem e por quanto tempo (2.4), confere tudo e envia (2.5). É o passo 3 da jornada de ouro. A tela só **monta** o pedido e traduz as respostas; quem decide é o servidor (`sign_env_create`).
- **Papel:** só o dono (a RPC usa `auth.uid()`; nenhum parâmetro de dono).
- **Sem identidade verificada:** faz os passos 1 e 2 e vê a revisão; o envio é antecipado na tela (D2.5-b) e recusado pelo servidor (`identity_required`), com saída para `#/conta/verificacao`.
- **Sem sessão:** `#/entrar` com `de=` (rotas dos passos entram na lista branca, D2.3-d).
- **Aal1 com MFA ativo:** o roteador já devolve à etapa do código; a tela não trata.

## Decisões desta ficha (registrar em decisoes.md; modo autônomo, o Yuri revê)
- **D2.3-a. Três rotas, uma view lazy.** `#/envio/novo/1|2|3` apontam para a view `envio`, carregada por `import()`. `#/envio/novo` (sem passo) abre o passo do assistente em andamento, ou o 1. `#/envio/novo/4` (ou outro) cai em "Página não encontrada" com saída. Hipótese: o Arquiteto confirma.
- **D2.3-b. Estado em variável de módulo, por usuário** (`uid` de `session.user.id`): passo, PDF (bytes, nome do arquivo, tamanho, SHA-256, avisos), nome do documento, mensagem, signatários, ordem, validade, aceite, chave de idempotência, flag `enviando`. **Nunca** em `localStorage`, IndexedDB, URL ou console. O PDF nunca vai a storage. **Única exceção registrada:** `sessionStorage['lottus.sign.idem']` = `{fp, idem, t, u}` (hash da impressão digital, UUID, hora e id da conta), apagada no sucesso, na saída voluntária e na troca de usuário, com validade de 20 h. (Texto corrigido no pacote C2-06, 03/12/2026.)
- **D2.3-c. Interface única de envio** (para a 2.9 trocar `pdf_b64` por Storage sem mexer nas telas), em `lib/envio.js` (nome: hipótese):
  - `lerPdf(file)` devolve `{ ok, bytes, tamanho, nomeArquivo, sha256, avisos[] }` ou `{ ok:false, erro }` (chaves de erro, não texto).
  - `enviarPdf({ bytes, sha256, nome, nomeArquivo, mensagem, signatarios, sequencial, dias, idem })` devolve `{ id, sha256, replayed }`. **Só esta função conhece `pdf_b64`.** Hoje chama `api.envCreate`.
  - As telas nunca montam base64, nunca chamam RPC direto.
- **D2.3-d. Roteador (regra 14):** `ROUTES` ganha as 3 rotas; `WHITELIST` ganha `#/envio/novo/1`, `/2`, `/3` (o `de=` com passo 2 ou 3 sem estado cai no passo 1 pelo guard de passo). Nada mais muda em `afterLogin`.
- **D2.3-e. Guard sensível ao hash.** A view registra `ctx.setGuard({ dirty, keep })` com `dirty = () => temEstado() && !/^#\/envio\/novo\/[123]$/.test((location.hash||'').split('?')[0]) && !preservar`. Como `handle()` roda com o hash novo já em `location.hash`, navegar entre passos não pergunta; sair do assistente (e fechar ou recarregar a aba, via `beforeunload`) pergunta com o texto genérico do roteador ("Descartar alterações?"). `preservar=true` só nos desvios que mantêm o estado (identidade, perfil). O `cleanup` da view só zera o estado se o hash novo estiver **fora** do assistente e `preservar` for falso. Hipótese: o Arquiteto confirma que não é preciso mexer no `canLeave` para texto próprio ("Sair do novo envio?"); se o Designer quiser texto próprio, vira mudança de roteador com reverificação.
- **D2.3-f. Retomada.** Ao entrar em `#/envio/novo` com estado do mesmo usuário, o roteador da view faz replace para o último passo válido e mostra `role="status"`: "Retomamos o seu envio de onde você parou." Com estado de outro usuário: zera e abre o passo 1.
- **D2.3-g. Guard de passo.** Passo n exige os anteriores válidos na memória. Senão, replace para o primeiro pendente, e (se o usuário **digitou** o hash) o aviso "Falta concluir esta etapa antes." (mesmo texto da 1.3). Depois de F5 a memória some: o passo 1 abre limpo e **sem** aviso.
- **D2.3-h. Classificador próprio** `classifyEnvio(e)` em `api.js`: casa a mensagem do servidor (`identity_required`, `plan_limit`, `daily_limit`, `account_suspended`, `invalid_pdf`, `invalid_name`, `invalid_signers`, `invalid_signer`, `duplicate_signer`, `profile_incomplete`, `sha256_mismatch`) e, se nada casar, devolve `classify(e)` (`sessao`, `mfa`, `naoconfirmado`, `limite`, `rede`, `geral`). `classify` **não muda**.
- **D2.3-i. Destino do sucesso.** **Substituída em 03/12 pela D2.2-d:** o destino do sucesso é `#/documentos/<id>` por replace. (Texto original, histórico:) Enquanto a 2.2 não existe: `#/documentos` por **replace**, com o novo envelope destacado (D2.5-d). Quando a 2.2 existir, troca-se por `#/documentos/<id>` em uma linha (P2.5-06).
- **D2.4-a. Nome do signatário:** `normName`, mínimo 3 caracteres, máximo 140, sem `INVISIVEL`. **Sem** exigir 2 palavras (PD-10: razão social vale).
- **D2.4-b. "Incluir a mim"** lê `api.me()` (`email`, `name`, `cpf`) e cria uma linha marcada "Você", com **nome, e-mail e CPF somente leitura**; só o papel é editável. Isso garante que o e-mail do signatário é o do usuário (necessário para o "Copiar meu link" da 2.6). Nada é copiado para outro lugar (CPF e nome do signatário são dado do envelope, RN4 da Parte 2).
- **D2.4-c. Reordenar por botões** "Subir" e "Descer", visíveis só quando a ordem é "Em sequência". Um `role="status"` sr-only anuncia a nova posição (exceção à regra "aria-live só no toast", igual à D2.1-g; o Designer confirma).
- **D2.4-d. Previsão de vencimento** calculada no cliente com o relógio local, rotulada "Previsão de vencimento" (o servidor usa `now() + dias`). Nunca como data garantida.
- **D2.5-a. Aceite do método (J-01) e aviso J-04** aparecem como texto `[preencher]`. O aceite é uma caixa de seleção obrigatória no passo 3 (hipótese do Designer). **Não há persistência do aceite na v1** (a RPC não tem campo); onde e como gravar é decisão do Yuri e do Arquiteto (P2.5-03). Travam o G7, não o G4.
- **D2.5-b. Identidade antecipada.** Ao entrar no passo 3, `api.me({fresh:true})`. Se `verified !== true`: banner com "Verificar agora" e o botão Enviar desativado (com `aria-describedby` do banner). O servidor continua sendo a autoridade (RN1).
- **D2.5-c. Idempotência (RN8, P2-02).** Chave `idem` (UUID v4, `crypto.randomUUID()`), gerada no primeiro clique de Enviar e **trocada sempre que qualquer campo do envio mudar**; reaproveitada em toda nova tentativa com o mesmo conteúdo. Dupla proteção: (1) a tela, que ignora o segundo clique e bloqueia o assistente enquanto `enviando`; (2) o servidor, via a chave (**DEP-MIG**). Sem a migração, vale só (1) mais a conferência da lista (D2.5-e), e o AC12 passa a ser "não verificado" no ponto do servidor.
- **D2.5-d. Destaque do novo envelope** na lista: `marcarNovo(id)` exportado por `documentos.js`; a lista zera busca e filtro, e a linha ganha a classe `.doc-novo` e o texto sr-only "(recém-enviado)". Sem temporizador.
- **D2.5-e. Resultado indeterminado** (rede, timeout, 5xx, resposta ilegível): a tela **não** diz "enviado" nem "falhou". Mostra "Conferindo se o envio foi concluído…", chama `envList` e procura um envelope criado há menos de 10 minutos com o mesmo `code` (24 primeiros caracteres do SHA-256) e o mesmo número de signatários. Achou: segue o caminho do sucesso. Não achou: "O envio não foi concluído. Você pode tentar de novo." com a mesma chave `idem`. Hipótese: o Arquiteto valida a heurística; com `replayed` do servidor ela vira reserva.
- **D2.5-f. Timeout do envio.** O envio usa um limite maior que os 15 s globais (hipótese: 120 s) sem alterar as outras chamadas. A técnica (cliente próprio, `timedFetch` com parâmetro) é do Arquiteto. **Sem barra de percentual**: o `fetch` não dá progresso de envio. A tela mostra "Enviando o documento…" indeterminado, mais "Isso pode levar alguns segundos." após 3 s. Diverge da ficha ("barra de progresso"); registrar (P2.5-04).
- **D2.3-j. Sem pré-visualização** do PDF (R9, P2-06): só nome, tamanho e código SHA-256.
- **D2.3-k. Heurísticas de PDF não bloqueiam** (D2.3 abaixo, RN3): só o cabeçalho `%PDF-` nos 5 primeiros bytes, o tamanho mínimo e o máximo bloqueiam. Ausência de `%%EOF` nos últimos 1.024 bytes e a presença de `/Encrypt` nos primeiros ou últimos 4.096 bytes geram **aviso**, não recusa. "Corrompido" na ficha (AC 8 da Parte) fica **parcial**: o cliente não tem parser (P2.3-02).

## Entradas e saídas
| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Botão "Novo envio" em `#/documentos` (2.1) e CTA do vazio | `#/envio/novo` (retoma ou passo 1) | sessão válida |
| Link "Voltar para Documentos" (`.back` do page-head, todos os passos) | `#/documentos` (com guard: pergunta se há estado) | sempre |
| Passo 1 "Continuar" | `#/envio/novo/2` | PDF lido e nome válido |
| Passo 2 "Voltar" / "Continuar" | `#/envio/novo/1` / `#/envio/novo/3` | Continuar: signatários, ordem e validade válidos |
| Passo 3 "Voltar" / "Editar" (em cada bloco) | passo 2 ou 1, com foco no primeiro campo do bloco | sempre |
| Passo 3 "Enviar para assinatura" | sucesso: `#/documentos` (replace) com destaque | validações e aceite OK |
| "Verificar agora" (banner de identidade) | `#/conta/verificacao` (`preservar=true`) | não verificado, ou `identity_required` |
| "Ir para Perfil" (perfil incompleto) | `#/conta/perfil` (`preservar=true`) | "Incluir a mim" sem nome/CPF, ou `profile_incomplete` |
| "Ir para Conta" (e-mail não confirmado) | `#/conta/perfil` | `naoconfirmado` |
| "Tentar de novo" | nova tentativa (mesma chave `idem`) ou nova leitura de `sign_me` | erro |
| Sessão morta (401, `not_authenticated`) | `#/entrar` com aviso `sessaoEnvio`; depois do login, `#/envio/novo` retoma | sempre |
Sem beco: todo passo tem "Voltar para Documentos" e todo erro tem ação. A volta de `#/conta/verificacao` e `#/conta/perfil` ao assistente é por **Documentos > Novo envio** (não há item de menu "Novo envio"; o estado fica retido).

## Regras de negócio
### Compartilhadas (2.3 a 2.5)
- **RN1. Fonte única e privacidade.** Nenhum dado de pessoa é copiado para outro lugar. Dados de signatários (nome, e-mail, CPF) são de terceiros e vivem só na memória do assistente e, depois do envio, em `sign_env_signers` (via RPC). Nunca em storage, URL, console, `title` nem atributo `data-*`.
- **RN2. Estrutura.** `.ob-steps` (3 etapas: "Documento", "Signatários", "Revisão e envio"; `aria-label="Etapas"`, `aria-current="step"`, concluídas com "✓" visível e " (concluído)" sr-only), `.ob-card`, `.ob-actions` (padrão de `onboarding.js`). `h1` = rótulo do passo, `page-sub` = frase do passo, e acima o `.back`. Título: `setTitle('Novo envio: passo N de 3')`. O foco vai ao `h1` a cada passo (o roteador já faz; no 1º carregamento a página mantém o "Ir para o conteúdo").
- **RN3. Segurança de DOM.** Todo texto (nome do documento, do arquivo, do signatário, mensagem, papel) entra por `h()`, `setKids` ou `textContent`. Nunca `innerHTML`. `<script>`, aspas, emoji e RTL aparecem literais.
- **RN4. Validação em duas camadas.** O cliente valida o que o servidor valida (conforto). O servidor decide. Erro de campo em `.ferr` com `aria-invalid` e `aria-describedby`; ao tentar "Continuar" com erro: banner `role="alert"` "Corrija os campos marcados para continuar." e foco no primeiro campo inválido. Validar ao sair do campo e ao continuar; **nunca** re-renderizar a lista de campos a cada tecla (o foco e o cursor não podem se perder).
- **RN5. Tudo sem acento de entrada fica livre**: nada de `autocomplete` do navegador em dados de terceiros. Campos de signatário levam `autocomplete="off"`.
- **RN6. Datas e tamanhos.** Datas dd/mm/aaaa (America/Sao_Paulo) por `fmtDataBR`. Novo `fmtTamanho(bytes)` em `fmt.js`: abaixo de 1.024 "N bytes"; abaixo de 1 MB "N,N KB"; acima "N,N MB" (1 MB = 1.048.576 bytes, como o servidor); em mensagem de arquivo grande demais o valor é arredondado **para cima** (nunca "10,0 MB. O limite é 10 MB.").
- **RN7. Sessão e usuário.** Trocar de usuário zera o estado. Saída voluntária (`signOut`) zera tudo. Sessão que termina (`sessionEnded`) **descarta só os bytes do PDF** e mantém os textos (D2.3-b e C2-1).
- **RN8. Concorrência.** Duas abas têm dois assistentes independentes (memória por aba); cada um tem a sua chave `idem`.
- **RN9. `[preencher]` só em dois lugares:** o aviso J-04 (passo 1) e o aceite J-01 (passo 3). Qualquer outro `[preencher]` é defeito.

### 2.3. Passo 1: documento
- **RN3.1. Seleção.** Botão/área `.filebox` com `<input type="file" accept="application/pdf,.pdf">` (o próprio input é focável e acionável por teclado) e arrastar e soltar sobre a área. Um arquivo por vez (vários: "Envie um PDF por vez."). Enquanto o passo está montado, `dragover` e `drop` na janela dão `preventDefault` (um arquivo solto fora da área não abre o PDF e não derruba o assistente). Soltar algo que não é arquivo é ignorado.
- **RN3.2. Validação do arquivo, nesta ordem:**
  1. `file.size > 10.485.760` → "O arquivo tem {x} MB. O limite é 10 MB." (checado **antes** de ler);
  2. `file.type` não vazio e diferente de `application/pdf` → "Este arquivo não é um PDF. Escolha um arquivo PDF.";
  3. `file.size < 100` → "O arquivo está vazio ou corrompido. Escolha outro PDF.";
  4. leitura (`arrayBuffer`) falha → "Não foi possível ler o arquivo. Escolha-o de novo.";
  5. 5 primeiros bytes ≠ `%PDF-` → "Este arquivo não é um PDF. Escolha um arquivo PDF." (vale para extensão `.pdf` com conteúdo de outro tipo e para tipo vazio);
  6. `crypto.subtle` indisponível → "Seu navegador não consegue calcular o código do documento. Use um navegador atualizado.".
  - Exatamente 10.485.760 bytes passa; 10.485.761 não. Extensão em maiúsculas (`.PDF`) e `type` vazio com cabeçalho válido passam.
  - **Avisos** (não bloqueiam; `.banner.warn`): sem `%%EOF` nos últimos 1.024 bytes → "Este PDF pode estar incompleto. Se quem assina não conseguir abrir, envie outro arquivo."; `/Encrypt` nos primeiros ou últimos 4.096 bytes → "Este PDF parece protegido por senha. Quem assina pode não conseguir abri-lo." (texto: hipótese do Designer).
- **RN3.3. SHA-256 no navegador** (`crypto.subtle.digest`) logo depois da leitura, antes de liberar "Continuar". Resultado em hexadecimal minúsculo, 64 caracteres. Nenhuma biblioteca de hash.
- **RN3.4. Nome do documento.** Obrigatório, 1 a 140 caracteres depois de `normName`. Pré-preenchido com o nome do arquivo sem a extensão `.pdf`, cortado em 140. Trocar de arquivo **só** repõe o nome se o usuário ainda não o editou.
- **RN3.5. Mensagem** opcional, até 1.000 caracteres (contados por pontos de código, como o servidor), contador visível "N/1000". Sem `maxlength` (colar texto maior mostra o erro "Use até 1.000 caracteres." em vez de cortar em silêncio).
- **RN3.6. Nome do arquivo** enviado ao servidor: o do arquivo, cortado em 200 caracteres (o servidor também corta em 200). É dado do envelope, nunca é mostrado como confiável (texto literal).
- **RN3.7. Aviso J-04** em `.banner.info`: `[preencher]` (ver Textos). Sempre visível no passo 1.
- **RN3.8. Trocar ou remover o arquivo.** "Trocar arquivo" reabre o seletor; "Remover" zera PDF e SHA (e a chave `idem`). Trocar o arquivo invalida os passos 2 e 3? **Não**: signatários e ordem ficam; só o passo 3 é recalculado.

### 2.4. Passo 2: signatários, ordem e validade
- **RN4.1. Lista de 1 a 10 signatários.** Sempre há pelo menos 1 linha (o passo abre com 1 linha vazia). "Adicionar signatário" desativado em 10, com a frase "Limite de 10 signatários." "Remover" desativado quando só resta 1 linha.
- **RN4.2. Campos por linha** (um `fieldset` com `legend` "Signatário {k}"):
  - Nome: `normName`, 3 a 140, sem `INVISIVEL`;
  - E-mail: `normEmail` + `isEmail` (até 254);
  - CPF: `cpfOk` (11 dígitos, sem sequência repetida, 2 dígitos verificadores); máscara visual `fmtCpf` ao digitar; `inputmode="numeric"`; o que vai ao servidor são só os dígitos;
  - Papel (opcional): até 60 caracteres.
- **RN4.3. E-mail único no envelope**, sem diferenciar maiúsculas (`MARIA@x` e `maria@x` são iguais). Os dois campos repetidos recebem o erro. CPF repetido entre signatários com e-mails diferentes **é permitido** (o servidor não impede); registrar P2.4-02 (o Arquiteto decide se vira aviso).
- **RN4.4. Ordem.** Grupo de opções (`.choices`): "Todos ao mesmo tempo" (padrão) e "Em sequência". A ordem da lista é a ordem de assinatura (o servidor grava `sort` pela posição). Em "Em sequência", cada linha mostra "Subir" e "Descer" (o primeiro não sobe, o último não desce); a posição aparece como "{k}º" ao lado do título. Em "Todos ao mesmo tempo" os botões ficam ocultos.
  - Foco: depois de mover, o foco fica no botão que foi usado, ou, se ele sumiu por estar na ponta, no outro botão da mesma linha. O `role="status"` sr-only diz "{nome ou Signatário k} agora é o {n}º de {total}".
- **RN4.5. Validade** em dias inteiros, 1 a 90, padrão 30, `inputmode="numeric"`. Vazio, 0, 91, decimal e negativo são recusados na tela (o servidor "conserta" em silêncio; a tela não pode depender disso). Abaixo do campo: "Previsão de vencimento: dd/mm/aaaa" (D2.4-d).
- **RN4.6. "Incluir a mim como signatário"** (D2.4-b):
  - lê `api.me()`; se `name` tem menos de 3 caracteres ou `cpf` não passa em `cpfOk`: não inclui e mostra "Complete seu perfil (nome e CPF) para se incluir." com "Ir para Perfil";
  - se o e-mail já está na lista (a linha "Você" já existe, ou outra linha com o mesmo e-mail), o botão fica desativado com "Você já está na lista.";
  - a linha "Você" entra na **primeira posição livre** (no fim da lista) e leva o foco no campo "Papel";
  - remover a linha "Você" reativa o botão;
  - se a lista tem 10 linhas, o botão fica desativado com "Limite de 10 signatários.".
  - Os dados vêm de `profiles` via `sign_me` e **não** são gravados em outro lugar. A linha "Você" usa o e-mail confirmado da conta.
- **RN4.7. "Continuar"** só avança com todos os campos válidos, ordem escolhida e validade válida.

### 2.5. Passo 3: revisão e envio
- **RN5.1. Resumo somente leitura**, em blocos (`.card`, `.kv`), cada um com "Editar":
  - **Documento:** nome, nome do arquivo, tamanho (`fmtTamanho`), "Código do documento (SHA-256)" com os 64 caracteres (quebra em qualquer ponto, nunca estoura);
  - **Signatários:** posição (só em sequência), nome, e-mail, **CPF mascarado** (`maskCpf`), papel; a linha "Você" leva a marca "Você";
  - **Ordem e validade:** "Todos ao mesmo tempo" ou "Em sequência"; "{N} dias" e "Previsão de vencimento: dd/mm/aaaa";
  - **Mensagem:** o texto, ou "Sem mensagem";
  - **Nível de assinatura:** "Avançada" (decisão de 24/11; sem "equivale a firma reconhecida", sem citar "Qualificada", que é da Parte 3);
  - **O que acontece depois:** lista (ver Textos). Só e-mail; nunca "SMS" nem "WhatsApp" (RN18 da Parte 2).
- **RN5.2. O CPF completo não aparece no DOM do passo 3.** Só no passo 2, dentro dos campos.
- **RN5.3. Aceite J-01:** caixa de seleção obrigatória com texto `[preencher]` (D2.5-a). Sem marcar: erro "Marque a confirmação para enviar." no clique, com foco na caixa.
- **RN5.4. Envio.** Um único botão "Enviar para assinatura". Ao clicar: valida tudo de novo (arquivo ainda na memória, passos 1 e 2, aceite, identidade); `enviando=true` no **módulo** (sobrevive a re-render); botão desativado com `aria-busy`; passos e botões de edição bloqueados; navegação por Voltar do navegador durante o envio redireciona para o passo 3 (que mostra o estado "enviando"). Um segundo clique, tecla Enter ou F5 não criam outro pedido (F5 pede confirmação do navegador pelo guard).
- **RN5.5. Pedido** montado por `enviarPdf` com exatamente: `name`, `filename`, `message` (omitida se vazia), `sequential`, `expires_days`, `signers[{name,email,cpf (11 dígitos),role}]`, `pdf_b64`, e **DEP-MIG**: `sha256`, `idem`. Nada além disso (em especial, nada do usuário logado: o dono vem do token).
- **RN5.6. Tradução de erros** (tabela em "Estados"; cada um com destino, foco e dados preservados). A mensagem crua nunca vai à tela.
- **RN5.7. Sucesso:** o estado é zerado (bytes, textos, chave), toast "Documento enviado" com a frase do modo de ordem, `ultimoEnvio` registrado (C2b-5), `marcarNovo(id)` e `go('#/documentos/<id>', true)` (replace, id em minúsculas). Voltar do navegador não reabre o passo 3 e mostra o aviso do C2b-5. (Texto corrigido no pacote C2-06.)
- **RN5.8. Conferência do código.** Se o servidor devolver `sha256` diferente do calculado no navegador (e o servidor **não** recusou antes), a tela mostra "O código do documento enviado não confere com o do seu arquivo. Não assine nem compartilhe este envio; avise o suporte." com link para a lista, e **não** diz "enviado com sucesso". (Reserva da DEP-MIG item 2.)
- **RN5.9. Conta que muda no meio.** Se, no passo 3, `api.me({fresh:true})` falhar com `sessao`: `sessionEnded('sessaoEnvio')`. Falha de rede: `.banner.danger` "Não foi possível conferir sua conta agora." com "Tentar de novo", e o botão Enviar fica desativado até conferir.

## Contrato que a tela precisa de `sign_env_create` (DEP-MIG, hipótese; o Arquiteto desenha)
Tudo abaixo é o que **a tela assume**. Se o Arquiteto decidir diferente, só `api.envCreate` e `classifyEnvio` mudam. Nada disto está aplicado.
| # | Necessidade | Contrato assumido | Se não existir (reserva) |
| --- | --- | --- | --- |
| 1 | Idempotência (RN8, P2-02) | Chave `idem` UUID por dono (em `p->>'idem'` ou `p_idem`). Repetir a mesma chave devolve o mesmo `{id, sha256}` com `replayed:true`, **sem** consumir cota nem criar linha, nem reenviar e-mail. Chave nova com mesmo conteúdo cria outro envelope | Só a proteção da tela mais a conferência da lista; duplicidade possível em F5 no meio do envio |
| 2 | SHA-256 conferido no servidor (RN3 da Parte 2) | `p->>'sha256'`; se diferir do calculado sobre os bytes, erro `sha256_mismatch` **antes** de inserir | Comparar o retorno (RN5.8); envelope já criado |
| 3 | ON-1 / P2-03 | Sem perfil completo: erro `profile_incomplete` | Antecipar pela tela com `me.profile_complete`; servidor aceita |
| 4 | PD-10 (nome de signatário) | Nome do signatário passa por texto seguro, sem exigir 2 palavras; mínimo 3 caracteres; erro `invalid_signer` | A tela já recusa invisíveis; servidor aceita |
| 5 | Índice do signatário inválido | `invalid_signer` e `duplicate_signer` com o índice (0 a 9) no `hint` ou `detail` | Mensagem geral no topo do passo 2 e foco no primeiro campo com erro local; sem marcar a linha do servidor |
| 6 | Contagem | `invalid_signers` (fora de 1 a 10) | já existe |
| 7 | Assinatura da função | Uma única assinatura (por exemplo `(p jsonb, p_idem uuid default null)`) com `drop` da antiga, para o PostgREST não ficar ambíguo. `grant execute ... to authenticated` explícito; portão `_sign_aal_ok` mantido; entrada em `t-seg-db` | n/a |
| 8 | Tamanho do corpo | O gateway aceita ~14 MB de corpo (limite do projeto **não medido**) | Medir em staging antes de prometer 10 MB |
| 9 | Códigos de erro já existentes | `identity_required`, `plan_limit`, `daily_limit`, `account_suspended`, `invalid_name`, `invalid_pdf`, `invalid_signers`, `invalid_signer`, `duplicate_signer`, `email_not_confirmed`, `not_authenticated`, `aal2_required` | já existem |
| 10 | `expires_days` | Valor fora de 1 a 90: erro em vez de ajuste silencioso (opcional) | A tela impede |

## Estados
| Estado | Passo | O que a tela mostra | Saída |
| --- | --- | --- | --- |
| **Vazio inicial** | 1 | Área de arquivo sem arquivo; nome e mensagem vazios; "Continuar" ativo (valida no clique) | escolher PDF; "Voltar para Documentos" |
| **Lendo arquivo** | 1 | Cartão do arquivo com "Lendo o arquivo…" (`role="status"`); "Continuar" desativado | espera (≤ 1 s medido); erro de leitura |
| **Arquivo pronto** | 1 | Nome do arquivo (quebra linha), tamanho, avisos se houver; "Trocar arquivo", "Remover" | Continuar |
| **Arquivo recusado** | 1 | `.ferr`/`.banner.danger role="alert"` com o texto do motivo; área volta a vazia | escolher outro |
| **Lista de signatários** | 2 | 1 a 10 linhas, ordem, validade, "Incluir a mim" | Continuar, Voltar |
| **Carregando `sign_me`** | 2 ("Incluir a mim") e 3 | Botão com `aria-busy` (passo 2); `loading('Conferindo sua conta')` no lugar do botão Enviar (passo 3) | espera ≤ 15 s |
| **Erro ao ler `sign_me`** | 2 e 3 | `.banner.danger role="alert"` "Não foi possível conferir sua conta agora." + "Tentar de novo" | Tentar de novo; Voltar |
| **Revisão pronta** | 3 | Blocos de resumo, aceite, botão Enviar | Enviar, Editar, Voltar |
| **Não verificado** | 3 | Banner `warn` "Antes de enviar, verifique seu contato." + "Verificar agora"; Enviar desativado | `#/conta/verificacao` |
| **Enviando** | 3 | Botão "Enviando…" `aria-busy`; `role="status"` "Enviando o documento. Não feche esta página."; "Isso pode levar alguns segundos." depois de 3 s; edição bloqueada | espera (limite D2.5-f) |
| **Conferindo** | 3 | `role="status"` "Conferindo se o envio foi concluído…" | resolve em sucesso ou "tentar de novo" |
| **Sucesso** | lista | Toast + lista com o item destacado | Documentos |
| **Retomando** | 1 a 3 | `role="status"` "Retomamos o seu envio de onde você parou." | seguir |
| **PDF perdido (sessão)** | 1 | Banner `info`: "Escolha o PDF de novo. Os outros dados foram mantidos." | escolher o PDF |
| **Muitos dados** | todos | 10 signatários, nome de 140 caracteres sem espaço, e-mail de 160, mensagem de 1.000 caracteres, PDF de 10 MB: sem corte, sem rolagem horizontal | n/a |
| **Sem permissão** | todos | Sessão: `#/entrar`. E-mail não confirmado: `emptyState` "Confirme seu e-mail para enviar documentos." + "Ir para Conta". Conta suspensa: texto próprio + "Ir para Documentos" | saída em cada um |

### Erros do servidor no envio (RN5.6). Em todos: o botão Enviar volta a ficar ativo, o estado é mantido, o foco vai ao banner `role="alert"` (ou ao campo, quando indicado)
| Erro (classifyEnvio) | Texto | Destino e ação | PDF e dados |
| --- | --- | --- | --- |
| `identity_required` | "Para enviar documentos, verifique seu contato antes." | banner + "Verificar agora" (`#/conta/verificacao`, `preservar`) | mantidos |
| `plan_limit` | "Você atingiu o limite de envios do seu plano neste período. Nada foi enviado e seus dados continuam aqui." | banner; "Voltar para Documentos" (pergunta antes de descartar). **Sem número e sem link** (a cota não vem da RPC; Parte 5) | mantidos |
| `daily_limit` | "Você atingiu o limite diário de envios. Nada foi enviado. Tente de novo mais tarde." | idem. **Sem número** (30 está no servidor, a confirmar com o Yuri) | mantidos |
| `account_suspended` | "Sua conta está suspensa para envios. Nada foi enviado." | banner + "Ir para Documentos" | mantidos |
| `invalid_pdf` | "O servidor recusou o arquivo. Escolha o PDF de novo." | passo 1, foco na área de arquivo | bytes descartados, textos mantidos |
| `invalid_name` | "O nome do documento deve ter de 1 a 140 caracteres." | passo 1, foco no campo nome | mantidos |
| `invalid_signers` | "Informe de 1 a 10 signatários." | passo 2, foco em "Adicionar signatário" | mantidos |
| `invalid_signer` | "Um dos signatários tem dados que não foram aceitos. Revise nome, e-mail e CPF." | passo 2, foco na linha indicada (índice, DEP-MIG item 5) ou no primeiro campo com erro | mantidos |
| `duplicate_signer` | "Há e-mails repetidos entre os signatários." | passo 2, marca as linhas repetidas | mantidos |
| `profile_incomplete` | "Complete seu perfil para enviar documentos." | banner + "Ir para Perfil" (`#/conta/perfil`, `preservar`) | mantidos |
| `sha256_mismatch` | "O arquivo foi alterado durante o envio. Tente de novo." | banner + "Tentar de novo" (**nova** chave `idem`) | mantidos |
| `naoconfirmado` | "Confirme seu e-mail para enviar documentos." | `emptyState` + "Ir para Conta" | mantidos |
| `sessao` | aviso `sessaoEnvio` na tela de entrar | `sessionEnded('sessaoEnvio')` | só o PDF é descartado |
| `mfa` | etapa do código (roteador) | roteador | mantidos |
| `limite` (429) | "Muitas tentativas. Aguarde um pouco e tente de novo." | "Tentar de novo" (mesma chave) | mantidos |
| `rede`, `geral`, resposta ilegível (indeterminado) | "Sem conexão ou resposta do servidor. Vamos conferir se o envio foi concluído." | D2.5-e | mantidos |

## Textos da interface (PT-BR exatos)
- **Etapas:** "Documento", "Signatários", "Revisão e envio". `h1` e `page-sub`:
  - 1: "Documento" · "Escolha o PDF que será assinado."
  - 2: "Signatários" · "Informe quem assina, em que ordem e por quanto tempo."
  - 3: "Revisão e envio" · "Confira tudo antes de enviar. Depois do envio não é possível editar."
- **Voltar:** "Voltar para Documentos" (link `.back`). Botões: "Continuar", "Voltar", "Enviar para assinatura", "Enviando…", "Tentar de novo", "Verificar agora", "Ir para Perfil", "Ir para Conta", "Ir para Documentos", "Editar".
- **Passo 1:**
  - Área: "Escolher PDF" · "ou arraste o arquivo para cá" · ajuda "Só PDF, até 10 MB."
  - Estados do arquivo: "Lendo o arquivo…" · "Trocar arquivo" · "Remover"
  - Rótulos: "Nome do documento" (ajuda "Aparece para você e para quem assina.") · "Mensagem para os signatários (opcional)" · contador "N/1000"
  - Erros: "Informe o nome do documento." · "Use até 140 caracteres." · "Use até 1.000 caracteres." · "Este arquivo não é um PDF. Escolha um arquivo PDF." · "O arquivo tem {x} MB. O limite é 10 MB." · "O arquivo está vazio ou corrompido. Escolha outro PDF." · "Não foi possível ler o arquivo. Escolha-o de novo." · "Envie um PDF por vez." · "Seu navegador não consegue calcular o código do documento. Use um navegador atualizado."
  - Avisos: "Este PDF pode estar incompleto. Se quem assina não conseguir abrir, envie outro arquivo." · "Este PDF parece protegido por senha. Quem assina pode não conseguir abri-lo."
  - J-04: "`[preencher]` Aviso sobre documentos que exigem forma legal específica (J-04)."
  - PDF perdido: "Escolha o PDF de novo. Os outros dados foram mantidos."
- **Passo 2:**
  - `legend`: "Signatário {k}" (linha do usuário: "Signatário {k}" + selo "Você"). Rótulos: "Nome", "E-mail", "CPF", "Papel (opcional)". Ajuda do CPF: "O signatário vai confirmar este CPF para assinar."
  - Botões: "Adicionar signatário", "Incluir a mim como signatário", "Subir", "Descer", "Remover". `aria-label`: "Subir {nome ou Signatário k}, posição {k} de {n}" (idem Descer e Remover).
  - Erros: "Informe o nome (mínimo de 3 caracteres)." · "O nome tem caracteres que não podemos aceitar." · "Informe um e-mail válido." · "Este e-mail já está na lista." · "Informe um CPF válido." · "Use até 60 caracteres."
  - Limites e inclusão: "Limite de 10 signatários." · "Você já está na lista." · "Complete seu perfil (nome e CPF) para se incluir."
  - Ordem: grupo "Como assinam" · "Todos ao mesmo tempo" (ajuda "Todos recebem o convite agora.") · "Em sequência" (ajuda "Só o primeiro recebe o convite agora. Cada próximo recebe quando o anterior assinar.")
  - Validade: "Validade em dias" · ajuda "De 1 a 90 dias. Padrão: 30." · erro "Informe um número inteiro de 1 a 90." · "Previsão de vencimento: dd/mm/aaaa"
  - Anúncio: "{nome} agora é o {n}º de {total}"
  - Resumo de erro: "Corrija os campos marcados para continuar."
- **Passo 3:**
  - Blocos: "Documento", "Signatários", "Ordem e validade", "Mensagem", "Nível de assinatura" ("Avançada"), "O que acontece depois". Rótulos: "Código do documento (SHA-256)" (ajuda "Calculado neste navegador a partir do seu arquivo."), "Sem mensagem".
  - Depois do envio: "Enviamos o convite por e-mail a todos os signatários." ou "Enviamos o convite por e-mail ao primeiro signatário. Os demais recebem quando o anterior assinar." · "Você acompanha o andamento em Documentos." · "O documento vence em dd/mm/aaaa se ninguém assinar até lá."
  - Aceite: "`[preencher]` Texto do aceite do método de assinatura (J-01)." · erro "Marque a confirmação para enviar."
  - Identidade: "Antes de enviar, verifique seu contato."
  - Enviando: "Enviando o documento. Não feche esta página." · "Isso pode levar alguns segundos." · "Conferindo se o envio foi concluído…" · "O envio não foi concluído. Você pode tentar de novo."
  - Falha ao conferir conta: "Não foi possível conferir sua conta agora." · "Conferindo sua conta" (`loading`)
  - Código divergente (RN5.8): "O código do documento enviado não confere com o do seu arquivo. Não assine nem compartilhe este envio; avise o suporte."
  - Sucesso (toast): título "Documento enviado" · mensagem "Enviamos o convite por e-mail aos signatários." (ou, em sequência, "…ao primeiro signatário.")
  - Lista: "(recém-enviado)" (sr-only).
- **Retomada e passo:** "Retomamos o seu envio de onde você parou." · "Falta concluir esta etapa antes."
- **Aviso de sessão (flash `sessaoEnvio`, texto novo em `entrar.js`):** "Sua sessão terminou. Entre de novo; os dados do envio continuam aqui, mas será preciso escolher o PDF de novo."
- Zero `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru (`identity_required`, `open`) em nenhum nó de texto.

## Layout por faixa
- **320 a 640:** tudo em coluna única. `.ob-steps` quebra linha (`flex-wrap`). Cada signatário é um cartão; campos empilhados (`.form-grid` vira 1 coluna). Botões de ordem e remoção ≥ 44 px. `.ob-actions` em coluna invertida (padrão da 1.3). O `.filebox` ocupa 100% e o nome do arquivo **quebra** (`overflow-wrap:anywhere`), sem reticências nem `nowrap`.
- **641 a 1023:** campos do signatário em 2 colunas (Nome e E-mail; CPF e Papel). Passo 3 em blocos empilhados.
- **≥ 1024:** o `.ob` com `wide` nos passos 2 e 3 (hipótese; o Designer fixa). Em 2560, mesmo teto de largura da lista (≈ 1.160 px, centrado).
- Nome de 140 caracteres sem espaço, e-mail de 160 caracteres, 10 signatários, mensagem de 1.000 caracteres, SHA de 64 caracteres, zoom 200%: sem corte nem sobreposição.
- Claro e escuro. Estado de arrastar (`.filebox.over`) com contraste AA e **não** só por cor (borda sólida e texto "Solte o PDF aqui" só visível ao arrastar: hipótese do Designer).
- CSS novo só **no fim** de `styles.css`, bloco comentado "2.3 a 2.5 novo envio", seletores `.env-*`, sem alterar regra existente (reaproveita `.ob-steps`, `.ob-actions`, `.ob-card`, `.filebox`, `.form-grid`, `.choices`, `.banner`, `.kv`, `.tag`).

## Dados lidos e escritos
- Leitura: `sign_me` (via `api.me`, nome, CPF e e-mail para "Incluir a mim"; `verified` e `profile_complete` para antecipar) e `sign_env_list` (só na conferência de D2.5-e). Escrita: **uma** RPC, `sign_env_create`, por `api.envCreate`. Tabelas novas: nenhuma. Migração: a do Arquiteto (DEP-MIG), não aplicada.
- Nenhum dado de pessoa fora do envelope. O assistente não toca `profiles`, `companies` nem `w_*`. Nada em storage, URL ou console.

## Orçamento de desempenho (medir, não estimar)
- **JS de entrada (caminho de `t-seg`):** o assistente é lazy; a entrada só ganha as 3 rotas, a lista branca, `classifyEnvio`/`envCreate` no `api.js` (se o desenvolvedor preferir, em `lib/envio.js` também lazy) e o registro de limpeza. Meta provisória: **≤ +0,6 kB gzip** na entrada (**hipótese**). Medir antes e depois com `medir-2-1.cjs` ou equivalente.
- **JS do assistente (lazy):** **≤ 14 kB gzip** (**hipótese**; se passar, declarar e justificar como na decisão do Maestro de 02/12: seção nova com mais de +6 kB declara e justifica). CSS: ≤ +1,2 kB gzip (hipótese).
- **Arquivo:** com PDF de 10 MB, leitura + SHA-256 em ≤ 1 s em Chromium desktop e **nenhuma tarefa longa maior que 200 ms** (PerformanceObserver). Base64 (por `FileReader.readAsDataURL` sobre um `Blob`, sugestão) em ≤ 1,5 s; **sem** laço de `String.fromCharCode` em bloco grande (trava a página). Pico de memória (bytes + base64 + corpo) **medido**, sem promessa.
- **Tela:** passo com 10 signatários, em CPU 4x mais lenta: troca de passo em ≤ 100 ms de script; digitar em qualquer campo sem tarefa maior que 50 ms e sem perder foco nem cursor.
- **Envio real:** tempo de 10 MB em Wi-Fi e em 3G rápido simulado e limite do gateway: **não medidos**; ficam "não verificado" até staging (P2-12).
- Medir e registrar os números no relatório. O que não for medido é "não verificado".

## Critérios de aceite
Playwright contra o fake local (`scripts/sign-local/testes/fake-sign.cjs`), arquivo novo `t-envio.cjs`. A parte do banco (AC24) só roda se a migração existir.

**O que o fake deve simular (adicionar, modo memória):**
- `POST /rest/v1/rpc/sign_env_create`, que **de fato** decodifica `pdf_b64`, calcula o SHA-256 e guarda `state.envCreated[]` com `{id, name, filename, message, sequential, expires_days, signers (nome, e-mail, cpf, role, ordem), idem, pdfSha, pdfBytes, created_at}`. O fake **nunca** escreve esses campos em console ou arquivo.
- Idempotência: mesma `idem` devolve o mesmo `{id, sha256, replayed:true}` sem criar outro item; chave nova cria outro. Contador `state.calls.n['…sign_env_create']` e `state.envCreated.length`.
- `sign_env_list` passa a **incluir** os envelopes criados (para a conferência da D2.5-e e o destaque).
- Modos `state.mode.createFail`: `identity_required`, `plan_limit`, `daily_limit`, `account_suspended`, `invalid_pdf`, `invalid_name`, `invalid_signers`, `invalid_signer`, `duplicate_signer`, `profile_incomplete`, `sha256_mismatch`, `email_not_confirmed`, `not_authenticated`, `aal2_required`, `401`, `403`, `429`, `500`, `abort` (derruba o socket **antes** de processar), `commitThenAbort` (processa e cria, depois derruba o socket: é o caso indeterminado), `shaWrong` (devolve `sha256` diferente), `badBody` (200 com corpo que não é objeto). Todos com o formato de erro do PostgREST (`P0001`, mensagem igual à do servidor) e, para `invalid_signer`/`duplicate_signer`, o índice no `hint`.
- `state.mode.createDelay` (ms) para o estado "enviando", a mensagem após 3 s e o teste do timeout maior (≥ 15 s, p.ex. 20 s) sem abortar.
- `sign_me` configurável: `verified` (padrão verdadeiro), `profile_complete`, `name`, `cpf`, `email`, `onboarding_done`; modo `meFail` já existente.
- Contador por rota e registro de cabeçalho `content-length` do envio.
- Fixtures de arquivo (Playwright `setInputFiles` com buffer, e drop com `DataTransfer`): PDF válido de 1 KB, 1 MB, **10.485.760 bytes exatos**, **10.485.761 bytes**; `.txt` renomeado `.pdf`; arquivo vazio; 99 bytes; `type` vazio com cabeçalho válido; `.PDF` em maiúsculas; PDF sem `%%EOF`; PDF com `/Encrypt`; nome de arquivo de 200+ caracteres; dois arquivos de uma vez.

- **AC1 (rotas e guardas).** Dado sessão válida, então `#/envio/novo` abre o passo 1 (ou retoma, AC9); `#/envio/novo/2` e `/3` sem estado vão por replace ao passo 1 com "Falta concluir esta etapa antes."; `#/envio/novo/4` cai em "Página não encontrada" com saída; sem sessão vai a `#/entrar` e, depois do login, volta ao passo 1. `h1` com foco a cada passo, título "Novo envio: passo N de 3", `.ob-steps` com `aria-current="step"`. Depois de F5 no passo 2, o passo 1 abre limpo e **sem** aviso.
- **AC2 (arquivo).** Dada a tabela de fixtures, então cada caso produz o texto exato de RN3.2, e só 10.485.760 bytes passa; PDF sem `%%EOF` e com `/Encrypt` passam **com aviso**; `.PDF` e tipo vazio com cabeçalho válido passam; dois arquivos dão "Envie um PDF por vez."; o tamanho é checado **antes** da leitura (fake registra que o arquivo grande não foi lido). O SHA-256 mostrado no passo 3 é igual ao calculado de forma independente pelo teste.
- **AC3 (arrastar e teclado).** Dado um drop sobre a área, então o arquivo entra; drop **fora** da área não abre o PDF nem muda a rota; drop de texto é ignorado; o input é alcançável por Tab e acionável por Enter ou Espaço.
- **AC4 (nome e mensagem).** O nome vem do arquivo sem `.pdf`, cortado em 140, e não é sobrescrito depois de editado; vazio e 141 caracteres dão o erro exato; mensagem de 1.000 passa e 1.001 dá o erro; contador por pontos de código (emoji conta 1).
- **AC5 (signatários).** Tabela de casos por campo: nome de 2 caracteres, nome com invisível, razão social de 1 palavra com 3+ caracteres (**passa**), e-mail inválido, e-mail repetido com caixa diferente (as duas linhas marcadas), CPF com dígito errado, `111.111.111-11`, CPF mascarado ao digitar, papel de 61 caracteres; 10 linhas desativam "Adicionar" com a frase; 1 linha desativa "Remover". Sem re-render por tecla: o foco e o cursor ficam no campo durante a digitação (conferido com 10 linhas).
- **AC6 (ordem).** Em "Em sequência" aparecem "Subir" e "Descer" (primeiro sem Subir, último sem Descer); por teclado a ordem muda, o foco fica no botão usado (ou no outro na ponta), o `role="status"` anuncia; em "Todos ao mesmo tempo" os botões somem; o `sort` do pedido recebido pelo fake respeita a ordem final e `sequential` bate com a escolha.
- **AC7 (validade).** Vazio, 0, 91, `1,5`, `-3` e texto são recusados com o erro exato; 1, 30 e 90 passam; padrão 30; "Previsão de vencimento" = hoje + N dias no fuso de São Paulo.
- **AC8 (Incluir a mim).** Com perfil completo: a linha "Você" entra com nome, e-mail e CPF somente leitura e foco em Papel; segundo clique não duplica ("Você já está na lista."); remover reativa. Com `cpf` vazio ou nome curto: mensagem + "Ir para Perfil" e nada incluído. O e-mail da linha é o da conta. Nenhum desses dados aparece em `localStorage`, `sessionStorage` nem URL.
- **AC9 (estado em memória e guard).** Voltar e avançar mantêm todos os campos; trocar entre passos **não** abre "Descartar alterações?"; sair para Documentos com estado abre a pergunta (Continuar editando mantém, Descartar zera e vai); F5 com estado dispara a confirmação do navegador (`beforeunload`); depois de F5 o estado some. Trocar de usuário zera tudo; saída voluntária zera. De `#/conta/verificacao`, ao voltar por Documentos > Novo envio, o assistente **retoma** com "Retomamos o seu envio de onde você parou." e o PDF ainda na memória. O PDF não aparece em `localStorage`, `sessionStorage`, IndexedDB nem Cache Storage (varredura por valor e por tamanho); a única chave de `sessionStorage` é `lottus.sign.idem` (D2.3-b, exceção registrada). Depois de um sucesso, o passo 1 abre limpo com o aviso do C2b-5 (redação do C2b aplicada no pacote C2-06).
- **AC10 (revisão).** Mostra nome, arquivo, tamanho, SHA de 64 caracteres, signatários com `•••.456.789-••`, ordem, validade com previsão, mensagem ou "Sem mensagem", "Avançada" e a lista "O que acontece depois" (texto correto para os dois modos de ordem). O **CPF completo não existe no DOM** do passo 3. Cada "Editar" leva ao passo certo com foco no primeiro campo. Não aparece "SMS" nem "WhatsApp" em lugar nenhum.
- **AC11 (envio feliz).** Dado envio válido (PDF de 1 MB, 2 signatários), então o fake recebe exatamente as chaves de RN5.5 (sem nenhuma a mais), `pdf_b64` decodifica para o mesmo SHA do arquivo, `signers` na ordem da tela, CPFs só com dígitos, `idem` em formato UUID. Depois: toast "Documento enviado", `#/documentos/<id>` por replace (o Detalhe do envelope novo; a lista traz o item destacado ao voltar), Voltar do navegador não reabre o passo 3 e mostra o aviso informativo do C2b-5, e `#/envio/novo` abre um assistente **vazio**. (Redação do C2b aplicada no pacote C2-06.)
- **AC12 (duplo clique e F5).** Dado duplo clique em "Enviar", então o fake recebe **1** chamada. Dado `createDelay` de 3 s, Enter repetido e clique repetido: 1 chamada. Voltar do navegador no meio do envio leva ao passo 3 em "enviando". Com idempotência no fake: a nova tentativa depois de falha indeterminada usa a **mesma** `idem` e o fake cria **no máximo 1** envelope; alterar qualquer campo antes de tentar de novo gera `idem` **nova**. Sem DEP-MIG no servidor real, esta AC é "não verificado" nesse ponto.
- **AC13 (erros).** Dada a tabela de erros: para cada modo de falha do fake, o texto exato, o destino, o foco, o botão Enviar reativado e **todos** os dados mantidos (e, em `invalid_pdf` e sessão, só os bytes descartados). `identity_required` e `profile_incomplete` levam às telas certas e a volta por Documentos > Novo envio retoma. `plan_limit` e `daily_limit` não mostram número nem link. Nenhum erro mostra `P0001`, nome de função ou código cru.
- **AC14 (indeterminado).** Dado `commitThenAbort`, então a tela mostra "Conferindo se o envio foi concluído…", acha o envelope na lista e segue o caminho do sucesso (**sem** segunda criação). Dado `abort` (nada criado), então mostra "O envio não foi concluído. Você pode tentar de novo.", e a nova tentativa cria 1 envelope. Dado `500` e `badBody`, idem. A tela **nunca** diz "enviado" por dedução.
- **AC15 (sessão).** Dado 401 no envio, então `#/entrar` por replace com o aviso `sessaoEnvio`, 1 só logout local, o PDF descartado e os textos mantidos; depois de entrar de novo com o **mesmo** usuário, `#/envio/novo` abre o passo 1 com "Escolha o PDF de novo. Os outros dados foram mantidos."; com **outro** usuário, abre vazio. Repetir com `not_authenticated`, com 401 em `sign_me` no passo 3 e com saída em outra aba (evento `storage`).
- **AC16 (identidade).** Com `verified:false`, o passo 3 mostra o banner e o Enviar fica desativado (com `aria-describedby`); depois de verificar no fake e voltar, o passo 3 libera o Enviar com `sign_me` **fresco**. Dado `identity_required` vindo do servidor com `verified:true` na tela, o mesmo banner aparece.
- **AC17 (acessibilidade).** Tab percorre, em cada passo, na ordem visual; todo campo tem rótulo visível; erros ligados por `aria-describedby` e `aria-invalid`; o primeiro campo inválido recebe o foco depois de "Continuar"; `autocomplete="off"` nos campos de signatário; botões de ordem e remoção com `aria-label` que dizem a quem se referem; sem armadilha de foco; zoom 200% sem sobreposição em 320 e 1280.
- **AC18 (capturas).** 320, 375, 768, 1280, 1920 e 2560, claro e escuro, nos estados: passo 1 vazio, arquivo pronto, arquivo com nome de 200 caracteres, arquivo recusado, passo 2 com 1 e com 10 signatários (e-mail de 160 e nome de 140 sem espaço), passo 2 com erros, passo 3, passo 3 não verificado, enviando, erro de servidor, retomada. Sem rolagem horizontal da página, alvos ≥ 44 px, ícones ≤ 32 px. **O verificador abre e olha todas as capturas.**
- **AC19 (texto).** `t-texto.cjs` ampliada: em cada estado e largura, nada de `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{n}`, inglês ou código cru. Só 2 ocorrências esperadas de `[preencher]` (J-04 no passo 1 e J-01 no passo 3), e nenhuma outra.
- **AC20 (XSS).** Nome de documento, nome de arquivo, nome e papel de signatário e mensagem com `<script>`, `<img onerror>`, aspas, emoji e RTL aparecem literais no passo 3 e nos erros; `window.__xss` nulo; nenhum `innerHTML` no código novo (grep).
- **AC21 (privacidade).** CPF, e-mail e nome de signatário, bytes e SHA do PDF não aparecem em console (nenhuma saída), URL, `localStorage`, IndexedDB nem `title`/`data-*`; em `sessionStorage` só existe a chave `lottus.sign.idem` com `{fp, idem, t, u}` (hash, UUID, hora, uid), nunca PDF, SHA do PDF, CPF, e-mail ou nome; o corpo do envio só vai à RPC `sign_env_create`. A tela de erro nunca repete o CPF.
- **AC22 (desempenho).** As medidas do "Orçamento" com os números no relatório; o que não for medido é "não verificado".
- **AC23 (regra 14).** `node scripts/check.mjs` limpo; reverificação da tabela abaixo concluída.
- **AC24 (banco, dependente de DEP-MIG; `SIGN_DB` isolado).** Dois usuários; `anon` sem execução; sem `auth.uid()` = `not_authenticated`; com MFA e token aal1 = `aal2_required`; idempotência (mesma chave = 1 linha, 1 unidade de cota, 1 conjunto de e-mails na fila); `sha256_mismatch` sem inserir; `profile_incomplete`; `invalid_signer` por nome com invisível; `identity_required` sem identidade; `plan_limit`, `daily_limit`, `account_suspended`; ordem sequencial notifica só o primeiro (`sign_outbox`); PDF de 10.485.760 bytes aceito e 10.485.761 recusado **no servidor também**; `grant execute` só para `authenticated`; entrada em `t-seg-db`. Se a migração ainda não existir: "não verificado".

## Regra 14: o que dispara reverificação (2.3 a 2.5)
| O que muda | Limite desta entrega | O que reverificar |
| --- | --- | --- |
| `lib/router.js` | 3 rotas novas; `WHITELIST` ganha `#/envio/novo/1`, `/2`, `/3`; `sessionEnded(kind)` aceita `'sessaoEnvio'` e lê `view.sessaoKind` quando não recebe argumento (C2-1); `dropSession`/`signOut` chamam o registro de limpeza (C2-2). Sem mudar `afterLogin`, `canLeave` nem o gate | login e retorno (`de=`), onboarding, recuperar senha, 1.4 (guard e `keep`), 1.6 (MFA, `onMfa`), `pageshow`, 2.1 inteira (`t-docs`) |
| `lib/api.js` | `envCreate`, `classifyEnvio`, registro de limpeza (`onForget`), timeout maior só no envio. **`classify` não muda** | testes de erro de 1.1, 1.2, 1.4, 1.5, 1.6 e 2.1 |
| `views/entrar.js` | só o texto `sessaoEnvio` | `t-ac`, `t-senha`, `t-onb` (avisos de sessão) |
| `views/documentos.js` | `marcarNovo(id)`, destaque `.doc-novo`, zerar memória do filtro (C2-2), placeholder (C2-3) | `t-docs` completo, `t-layout` da lista |
| `views/construcao.js`, `app.js` | `envio` sai de `privadas`; registro lazy da view nova; `documentoDetalhe`, `plano` e `naoencontradaApp` não mudam | `#/plano`, "Página não encontrada", `#/documentos/<id>` |
| `lib/fmt.js` | `fmtTamanho` apenas | usos de `fmt.js` (1.4, 2.1) |
| `styles.css` | bloco novo no fim, `.env-*` e `.doc-novo`; nenhuma regra existente editada | capturas de 1.0, 1.1, 1.3 (`.ob-*`), 1.4, 1.5, 1.6 e 2.1 em 320, 768 e 1280 |
| `lib/ui.js`, `views/shell.js` | **sem mudança** (se o desenvolvedor precisar, registra e amplia a reverificação) | n/a |
| `scripts/sign-local/testes/fake-sign.cjs` | só o que está listado acima, sem mudar o que a 2.1 usa | `t-docs`, `t-shell`, `t-ac` |
| `mapa-de-vinculos.md` | novas linhas: Novo envio (3 passos), voltar, desvios `#/conta/verificacao` e `#/conta/perfil`, sucesso para `#/documentos`, sessão morta no assistente | atualizar na mesma entrega (AC20 da Parte 2) |
Se tocar além do limite, a reverificação cobre toda a Parte 1, a 2.1 e as telas públicas (`assinar.html`, `verificar.html`). Rodar `t-shell` 30 vezes seguidas.

## Fora do escopo
Rascunho no servidor, editar envelope depois de enviado, pré-visualização do PDF, vários documentos por envelope, campos posicionados no PDF, modelos, importação de signatários (CSV), agenda de contatos (Parte 6, entra no passo 2 depois sem mudar o passo), vínculo de empresas (Parte 7), reordenar por arrastar, e-mail personalizado por signatário, lembrete automático, SMS e WhatsApp, "Qualificada" e ICP (Parte 3), mostrar cota restante (Parte 5), item "Novo envio" no menu lateral, barra de percentual do envio (o `fetch` não dá), Detalhe do envelope (2.2), cancelar e lembrar (2.6), baixar PDF (2.7), Inbox (2.8), PDF em Storage (2.9, só a interface), persistência do aceite J-01, aviso de CPF repetido entre signatários, qualquer migração aplicada.

## Riscos
- **R2.3-1 (alta).** Timeout de 15 s do `timedFetch` abortando envios grandes, com resultado indeterminado. Mitigado por D2.5-f e D2.5-e; **o limite do gateway e o tempo real não foram medidos**.
- **R2.3-2 (alta).** Sem a idempotência no servidor (DEP-MIG item 1), F5 no meio do envio pode duplicar e consumir cota duas vezes. A tela reduz, não elimina.
- **R2.3-3 (média).** Memória no celular (bytes + base64 + corpo ≈ 38 MB com 10 MB). Medir; se necessário, reduzir o limite do cliente (decisão do Yuri, afeta o produto).
- **R2.3-4 (média).** Guard sensível ao hash (D2.3-e) é uma gambiarra controlada: depende de `location.hash` já ter o destino quando `dirty()` é chamado. Coberto por AC9; se quebrar, vira mudança de roteador.
- **R2.3-5 (média).** `sessionEnded` com `kind` por view altera o comportamento de avisos já aprovados (1.1, 1.3, 1.4). Mitigado: views sem `sessaoKind` mantêm o texto atual.
- **R2.3-6 (média).** Heurísticas de "corrompido" e "protegido por senha" geram falsos positivos e falsos negativos (sem parser). Só avisam.
- **R2.3-7 (média).** Aceite J-01 sem persistência: a tela coleta um aceite que ninguém guarda. Decisão do Yuri e do Arquiteto antes do G7.
- **R2.3-8 (média).** Dados de terceiros (CPF completo) ficam na memória e nos campos do passo 2; gerenciadores de senha e extensões podem ler. `autocomplete="off"` ajuda, não garante.
- **R2.3-9 (baixa).** Relógio errado do aparelho muda a "Previsão de vencimento". O servidor é a autoridade.
- **R2.3-10 (baixa).** `profile_complete` pode não estar no `sign_me` real (achado 9); sem ele a antecipação de ON-1 na tela não funciona.
- **R2.3-11 (baixa).** Sem item de menu, quem sai para verificar identidade volta por Documentos > Novo envio; um usuário pode não perceber que o envio ficou retido.

## O que NÃO inventar
- Texto jurídico (J-01, J-04, retenção, base legal): sempre `[preencher]`. Nenhuma frase do tipo "equivale a firma reconhecida".
- Valores de plano, cota, limite diário (30), preço: não aparecem na tela. Os erros `plan_limit` e `daily_limit` não trazem números.
- Nível "Qualificada" e ICP: não aparecem.
- Prazo de entrega do e-mail, "entregue", "recebido", SMS, WhatsApp, e-mail ou telefone de suporte (`supportEmail` está vazio).
- Barra de percentual de envio, tempo estimado de envio, limite do gateway.
- Nenhum dado de pessoa fora do envelope; nenhum CPF completo na revisão, em erro, em log ou em URL.
- Se a RPC não devolver o índice do signatário inválido, a tela **não** adivinha a linha.

## Pendências e decisões a registrar
- **Decisões** (decisoes.md): D2.3-a a D2.3-k, D2.4-a a D2.4-d, D2.5-a a D2.5-f (acima) e as do pacote C2.
- **P2.3-01** (Arquiteto): contrato DEP-MIG itens 1 a 10; assinatura única da função; escolha entre `idem` em `p` ou `p_idem`.
- **P2.3-02** (Arquiteto, Designer): heurísticas de PDF "corrompido" e "protegido"; a AC 8 da Parte fica **parcial** até haver parser (hoje só `pdf-lib`, que não renderiza).
- **P2.4-02** (Arquiteto): CPF repetido entre signatários distintos; permitir, avisar ou recusar.
- **P2.5-03** (Yuri, Arquiteto): onde e como gravar o aceite J-01; texto J-01 e J-04 (já em J-01 e J-04).
- **P2.5-04** (Arquiteto): envio com `fetch` sem percentual; trocar por XHR só se houver ganho real; timeout de 120 s; limite do corpo (P2-12).
- **P2.5-05** (Arquiteto): a heurística de conferência da lista (D2.5-e) fica como reserva quando `replayed` existir.
- **P2.5-06** (Maestro): a 2.2 troca o destino do sucesso para `#/documentos/<id>`.
- **P2.3-07** (Designer): confirmar `role="status"` dos anúncios de reordenação, texto "Solte o PDF aqui", largura em 2560, se o passo usa `wide`; textos dos avisos de PDF.
- **P2.3-08** (Maestro): se o menu ganha "Novo envio", sai da regra 14 desta entrega.
- **P2.3-09** (Desenvolvedor): conferir se `profile_complete` existe no `sign_me` das migrações (achado 9).
- **Do Yuri:** J-01 e J-04 (texto), se o limite diário de 30 fica, se a tela deve mostrar números de cota (Parte 5), e o limite de 10 MB se a medição de memória pedir menos. Nada mais.

## Não testado (por desenho, só em ambiente real)
Envio de PDF de 10 MB em rede real e no celular, limite do corpo do gateway e do PostgREST, timeout real, idempotência e demais erros no Postgres real (dependem da migração), entrega de e-mail ao signatário (T-07), leitor de tela (NVDA e VoiceOver) e anúncio dos `role="status"`, Safari e Firefox (`crypto.subtle`, `FileReader`, drop), arrastar e soltar em dispositivo físico, gerenciadores de senha, memória de pico no celular.

## Próximo passo
Arquiteto fecha o contrato DEP-MIG (P2.3-01) e responde D2.3-a, D2.3-e, D2.5-f e P2.3-02. Designer revisa textos, `.env-*` e `wide`. Depois o desenvolvedor constrói na ordem: `fmtTamanho` + `lerPdf` com teste de Node; `api.envCreate` e `classifyEnvio`; fake; pacote C2 (primeiro, para reapertar o orçamento); rotas e guard; passo 1; passo 2; passo 3; CSS; `construcao.js`; mapa de vínculos. Depois, `verificador` (só com esta spec, o caminho do que foi construído e o checklist da Fase 4) e `auditor-dados`. Tudo verificado em conjunto.

---

# Pacote C2: ciclo 2 da 2.1 (verificado junto com 2.3 a 2.5; entregar **antes** delas)
Origem: `verificacao-2-1-ciclo-1.md` (M-01, B-01, B-04) e a nota de privacidade do filtro. Não inclui B-02 (polimento opcional) nem B-03 (decisão do Arquiteto na migração). Sem migração.

## C2-1. Aviso de sessão em `storage` e `onSignedOut`, sem prometer dados que não existem
- **Problema:** nos caminhos `storage` (saída em outra aba) e `onSignedOut` não voluntário (refresh recusado), o roteador chama `sessionEnded()` sem argumento e a tela de entrar diz "…seus dados continuam aqui." mesmo na lista, que não guarda nada.
- **Regra:** `sessionEnded(kind)` passa a escolher o aviso assim: se `kind` foi passado, vale; senão, usa `current.view.sessaoKind` (propriedade nova da view); senão, mantém `'sessaoDados'` (comportamento atual, **sem regressão** nas telas com rascunho: perfil e onboarding).
- **Quem declara `sessaoKind`:** `documentos` e `documentoDetalhe` e `plano` e `naoencontradaApp` declaram `'sessao'` ("Sua sessão terminou. Entre de novo para continuar."); o assistente 2.3 a 2.5 declara `'sessaoEnvio'` quando há estado (senão `'sessao'`).
- **Texto:** `sessao` e `sessaoEnvio` como em Textos. O texto de `sessaoDados` não muda.
- **AC C2-1a.** Em `#/documentos`, saída em outra aba (evento `storage` com o token removido) leva a `#/entrar` por replace com "Sua sessão terminou. Entre de novo para continuar."; o texto **não contém** "continuam aqui".
- **AC C2-1b.** Em `#/documentos`, `SIGNED_OUT` não voluntário (refresh recusado) idem.
- **AC C2-1c.** Em `#/conta/perfil` com formulário sujo e em `#/onboarding/1`, o aviso continua "Sua sessão terminou. Entre de novo; seus dados continuam aqui." (sem regressão). Em `#/envio/novo/2` com estado: texto `sessaoEnvio`.
- **AC C2-1d.** `sessionEnded` continua idempotente (1 `dropSession`, 1 navegação) com `storage` e `onSignedOut` disparando juntos.
- **Regra 14:** `router.js` (função `sessionEnded`), `entrar.js` (texto novo), views `documentos`, `construcao` (as `privadas`), e `t-docs`, `t-ac`, `t-senha`, `t-perfil`, `t-onb`, `t-shell`.

## C2-2. Zerar a memória do filtro da lista ao terminar a sessão
- **Problema:** `documentos.js` guarda busca, status e passo por `uid`. Sessão encerrada e nova entrada do **mesmo** usuário mantém o filtro (e a busca pode ter nomes e e-mails de terceiros). Saída voluntária também.
- **Regra:** registro de limpeza em `api.js`: `onForget(fn)` registra, e `forgetAll(motivo)` roda os registrados. `dropSession()` chama `forgetAll('sessao')` e `signOut()` chama `forgetAll('saida')`. A lista registra `() => { memo = vazio }` quando monta. O assistente (2.3 a 2.5) registra: em `'sessao'` descarta só os bytes do PDF; em `'saida'` zera tudo.
- **AC C2-2a.** Dada uma busca por "joao" e status "Assinado", quando a sessão termina (401) e o mesmo usuário entra de novo, então a lista abre com busca vazia, "Todos os status" e passo 1.
- **AC C2-2b.** Idem depois de "Sair" (saída voluntária).
- **AC C2-2c.** Sem sessão terminada, voltar do Detalhe provisório ainda mantém busca e filtro (AC10 da 2.1 continua passando).
- **AC C2-2d.** Trocar de usuário continua zerando (AC10 da 2.1).
- **Regra 14:** `api.js` (só o registro e as duas chamadas), `documentos.js`, `t-docs`, 1.1 (`signOut`), 1.6 (sair de outras sessões não muda).

## C2-3. Placeholder da busca cortado em 320 px (B-01)
- **Problema:** em 320 px o placeholder "Nome do documento ou do signatário" aparece como "Nome do documento ou do sign".
- **Regra (hipótese, o Designer decide):** texto mais curto "Documento ou signatário" (o rótulo visível "Buscar" já dá o contexto), **ou** manter o texto e reduzir `padding`/`font-size` do campo só abaixo de 360 px. Recomendação: o texto curto (não depende de CSS frágil). A busca continua casando nome do documento e nome ou e-mail dos signatários (D2.1-d).
- **AC C2-3a.** Em 320, 360 e 375 px, o placeholder cabe inteiro: `measureText` do placeholder (com a fonte computada do campo) ≤ largura útil do campo (`clientWidth` menos o padding), e a captura confirma; em 1280 também.
- **AC C2-3b.** `t-docs` (AC5, AC12, AC13) e a captura `doc-lista-320-*` continuam verdes; o texto exato novo entra na varredura de `t-texto`.
- **Regra 14:** `documentos.js` (uma linha) e, se for CSS, só bloco `.doc-*` no fim de `styles.css`.

## C2-4. Reapertar o teto do `t-seg` para ~7,5 kB (M-01)
- **Problema:** o teto de JS de entrada de `t-seg` foi de 6 para 12,5 kB na 2.1 e deixou de alarmar regressão pequena.
- **Regra:** medir com `medir-2-1.cjs` (`ANTES=<apps/sign de 1439bc8> SIGN_GZIP=1`) o valor atual e fixar o teto em **~7,5 kB**, isto é, **medido da 2.1 + folga de no máximo 0,3 kB**, com o valor exato registrado em `decisoes.md`. Conferir que o número medido cabe (o relatório do ciclo 1 mediu +6,24 kB na entrada contra a base da 1.6; se o medido passar de 7,5 kB, **parar e levar ao Maestro**, sem afrouxar em silêncio). O teto de `t-verif` (40 kB) fica como está (alarme de regressão, decisão de 02/12). A 2.3 a 2.5 declara o próprio delta (≤ +0,6 kB na entrada) e só então sobe o teto, por decisão registrada.
- **AC C2-4a.** `t-seg` passa com o novo teto; um teste de sanidade (acrescentar 1,5 kB de código morto em um módulo de entrada) o **reprova**.
- **AC C2-4b.** O valor medido e o teto novo estão no relatório e em `decisoes.md`; `t-verif` continua verde.
- **Regra 14:** só testes (`t-seg.cjs`) e `decisoes.md`; nenhum código de produto.

## C2-5. Registrar a remoção do ícone `lapis` (B-04)
- **Regra:** a remoção de `lapis` de `ICON` em `ui.js` (fora do limite escrito da regra 14 da 2.1; sem outro uso no repositório) é **aceita e registrada**; o ícone não volta (o status Rascunho não existe, P2-01). Não há mudança de código.
- **AC C2-5a.** Existe linha em `decisoes.md` (data, quem, o que, motivo, "sem uso no repositório por `grep`").
- **AC C2-5b.** `grep -R "lapis" apps/` não acha uso; `node scripts/check.mjs` limpo.
- **Regra 14:** nenhuma.

## Riscos do pacote C2
- **RC2-1 (média).** `sessaoKind` muda texto em telas aprovadas; mitigado pelo padrão `sessaoDados` para views sem a propriedade (AC C2-1c).
- **RC2-2 (baixa).** O registro `onForget` é um acoplamento novo em `api.js`; manter pequeno (≤ 0,15 kB gzip, hipótese) e sem lógica de tela.
- **RC2-3 (baixa).** Se o medido do `t-seg` passar de 7,5 kB, o teto não pode ser reapertado sem cortar função: pergunta ao Maestro (não ao Yuri; é técnico).

## O que NÃO inventar (C2)
Nenhum texto jurídico. O texto exato do placeholder novo é hipótese do Designer. O número do teto vem da medição, não da conta.

---

Arquivos consultados (absolutos): `/home/user/lottusfinance/docs/agente/sign/secao-2-1-lista-de-documentos.md`, `/home/user/lottusfinance/docs/agente/sign/verificacao-2-1-ciclo-1.md`, `/home/user/lottusfinance/docs/agente/sign/parte-2-envio-e-acompanhamento.md`, `/home/user/lottusfinance/docs/agente/sign/ux-alinhamento.md`, `/home/user/lottusfinance/docs/agente/sign/mapa-de-vinculos.md`, `/home/user/lottusfinance/docs/agente/sign/pendencias.md`, `/home/user/lottusfinance/docs/agente/sign/decisoes.md` (busca pontual), `/home/user/lottusfinance/apps/sign/js/views/onboarding.js`, `/home/user/lottusfinance/apps/sign/js/views/construcao.js`, `/home/user/lottusfinance/apps/sign/js/views/shell.js` (busca pontual), `/home/user/lottusfinance/apps/sign/js/views/documentos.js` (busca pontual), `/home/user/lottusfinance/apps/sign/js/views/entrar.js` (busca pontual), `/home/user/lottusfinance/apps/sign/js/lib/api.js`, `/home/user/lottusfinance/apps/sign/js/lib/router.js`, `/home/user/lottusfinance/apps/sign/js/lib/fmt.js`, `/home/user/lottusfinance/apps/sign/js/lib/ui.js`, `/home/user/lottusfinance/apps/sign/styles.css` (busca pontual), `/home/user/lottusfinance/scripts/sign-local/testes/fake-sign.cjs` (busca pontual) e `/root/sign-schema.sql` (somente leitura).


## Histórico do ciclo 2 (pacote C2b, 03/12/2026; já incorporado acima no pacote C2-06)
- **D2.3-b / AC21 (chave idem):** `sessionStorage['lottus.sign.idem']` guarda `{fp,idem,t,u}`: impressão digital (hash), UUID, hora e `uid`. Só isso; nunca PDF, SHA do PDF, CPF, e-mail ou nome. É apagada no sucesso, na saída (`forgetAll('saida')`) e quando o `uid` muda (`api.idemAlheia(uid)` no roteador).
- **Impressão digital:** o nome do arquivo entra normalizado (trim, 200 pontos de código, vazio = `documento.pdf`), igual ao que a M5 grava (C2b-4: a M5 passou a ter `filename` no `payload_hash`; risco registrado em decisoes.md).
- **D2.3-i / RN5.7 / AC11 (destino do sucesso):** `#/documentos/<id>` (id em minúsculas) por replace, com o toast "Documento enviado". O destaque `.doc-novo` aparece na lista ao voltar.
- **AC9 (voltar após o sucesso):** o passo 1 abre limpo com o aviso informativo "Seu documento foi enviado. Este é um novo envio, em branco." e o link "Ver o documento enviado" (TTL de 10 min, apagado ao aceitar outro PDF, na saída ou na troca de usuário). Nunca "Falta concluir esta etapa antes." após o envio.
- **Erro 403 / 42501 no envio:** "Sua conta não tem permissão para enviar documentos. Nada foi enviado." com "Ir para Documentos"; sem conferência em `sign_env_page` e sem nova tentativa.
- **Banners informativos** (`.banner.info`) usam o ícone de informação (`ICON.info`, `bannerIcon`), não o triângulo.
