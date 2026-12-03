# Seção: Sign / Parte 2 / 2.6 Lembrar, cancelar e copiar link, e pacote C2 da 2.2

Status: especificação (Fase 3.0). Rota: a mesma do Detalhe, `#/documentos/<uuid>` (2.2); nenhuma rota nova. Custo zero. Preço, plano e jurídico não entram. **Não há texto jurídico nem `[preencher]` na tela; qualquer `[preencher]` visível é defeito.** Itens marcados **hipótese** precisam de conferência do Designer, do Arquiteto ou de medição. **DEP-MIG** marca o que depende das migrações M3 e M5 da Parte 2, escritas no repositório e não aplicadas.

## Achados que mudam o desenho (o desenvolvedor e o arquiteto conferem)

1. **As três RPCs existem, com `_sign_aal_ok`, `revoke` de public e anon e `grant` a authenticated.**
   - `sign_env_remind(p_signer) returns void`.
   - `sign_env_cancel(p_id) returns void`.
   - `sign_env_my_link(p_signer) returns jsonb {token}`.
2. **Códigos de erro reais.**
   - remind: `aal2_required`, `not_found`, `not_open`, `not_your_turn`, `too_soon`.
   - cancel: `aal2_required`, `not_found`, `not_open`.
   - my_link: `aal2_required`, `email_not_confirmed`, `not_found`, `not_open`, `not_your_turn`.
   - remind e cancel não têm `email_not_confirmed` nem `not_authenticated`; sem `auth.uid()` respondem `not_found` (P2-21 aberta).
3. **Lembrar e copiar link giram o token do signatário** (`token_hash` novo, `attempts = 0`). O link anterior, inclusive o do e-mail, deixa de funcionar. Copiar o meu link invalida o link do meu próprio e-mail. A tela avisa antes de agir.
4. **[Resolvido na M7, 03/12: ver "Correções após o banco local"] `_senv_notify` sobrescrevia `notified_at = now()` a cada lembrete.** Depois de lembrar, "Convite enviado em" mostra a hora do lembrete. Decisão do Arquiteto (F2.6-1): migração de uma linha com `coalesce` (recomendada), ou o front rotula a data como "Último envio do convite em".
5. **Cancelar não confere validade** (o servidor aceita cancelar `open` vencido; P2-09: manter, a tela não oferece). Não grava motivo e não tem parâmetro para ele.
6. **Cancelar avisa por e-mail só quem está pendente e já foi notificado.** Quem assinou e quem ainda não foi notificado (sequencial) não recebe aviso. O diálogo diz só isso.
7. **`sign_env_my_link` não grava evento e não tem limite de frequência.** Fica como pendência de auditoria (P2.6-05).
8. **`assinar.js` ainda não aceita token `env_`** (Parte 3, P2.3-A1). O ponto "o link abre e assina" fica não verificado até a 3.1. Publicar "Lembrar" e "Copiar link" segue a P2.3-A1.
9. **Estado atual da tela (2.2).** `acoesDoEnvelope()` ignora os argumentos e devolve 5 itens `disponivel:false`. Os botões têm `aria-disabled` e o clique só faz `preventDefault`. O cartão tem a tag "Em breve" e uma frase única de ajuda. `pinta()` reconstrói o corpo e preserva o foco por `data-k`. Os ids `data-acao` são o contrato.
10. **`confirm()` e `modal()` de `ui.js` não têm estado "ocupado", erro interno nem trava de fechamento.** A 2.6 usa `modal()` com rodapé próprio e não altera `ui.js`. Esc durante a chamada não a aborta; o resultado aparece na página.
11. **O `toast` some em 4,5 s (ok) e 8 s (erro).** Resultado que exige leitura fica numa região fixa do cartão "Ações".
12. **O pacote C2** mexe em M3 e M5. Editar no lugar só vale se nenhuma foi aplicada fora do banco local (P2.2-I6); senão vão em M3b e M5b.

---

## Objetivo e papéis com acesso

O dono do envelope age sobre ele sem sair do Detalhe: lembra quem não assinou, cancela o envio inteiro ou copia o próprio link de assinatura quando ele mesmo é signatário. Cobre as jornadas 2, 3 e 6 da Parte 2.

- **Papel:** só o dono. Envelope de outro usuário responde `not_found`, igual a "não existe".
- **Copiar meu link:** só quando o e-mail confirmado do dono é o de um signatário. O servidor confere `lower(email) = _sign_me()`.
- **Sem sessão ou sessão morta:** `#/entrar` e volta ao Detalhe. A ação não é reexecutada sozinha.
- **aal1 com MFA:** etapa do código e volta ao Detalhe, sem reexecutar.
- **E-mail não confirmado:** copiar link recebe `email_not_confirmed`; a tela leva a `#/conta/perfil`.
- **Fora desta seção:**
  - baixar PDFs (2.7);
  - "Assinar agora" (Parte 3);
  - menu de ação na linha da lista (P2.6-06);
  - "Mostrar CPF" (P2-14).

## Decisões desta ficha (registrar em decisoes.md; modo autônomo, o Yuri revê)

- **D2.6-a. Módulo lazy separado para as ações.** `lib/detalhe-acoes.js` (puro) e `views/detalhe-acoes.js` (DOM e escrita), carregado por `import()` no primeiro clique ou ocioso depois do primeiro `ok`. Falha de download vira erro com "Tentar de novo". Pode ficar tudo em `detalhe.js` se medido e dentro do orçamento.
- **D2.6-b. Cancelar sem motivo na v1.** A RPC não recebe motivo e o e-mail é fixo. Texto livre do dono iria a e-mail de terceiro. Vira P2.6-04 (v2).
- **D2.6-c. Lembrar tem dois pontos de entrada com o mesmo motor.**
  - Botão "Lembrar" dentro de cada signatário elegível.
  - Botão "Lembrar signatários" no cartão, que lembra todos os elegíveis depois de confirmar listando os nomes.
  - Sempre com confirmação: envia e-mail a terceiro, troca o link dele e trava novo lembrete por 6 h.
- **D2.6-d. `signers[].is_me` vem do servidor em `sign_env_get` (DEP-MIG).** É um booleano `lower(s.email) = public._sign_me()`, entra na mesma edição de M3 do pacote C2.
  - Não há chamada extra a `sign_me`.
  - Sem o campo (servidor antigo), `is_me` é falso, o botão "Copiar meu link" não aparece e "(você)" também não.
  - O Arquiteto pode trocar por comparação com `sign_me().email` sem mudar a interface (função `ehMeu`).
- **D2.6-e. Nunca reexecutar escrita automaticamente.**
  - Depois de 401, aal2, rede ou timeout, a pessoa clica de novo se quiser.
  - Toda ação termina com releitura de `sign_env_get`.
  - Rede, timeout e 5xx são resultado indeterminado: a tela não afirma nem nega o efeito e relê.
- **D2.6-f. Uma ação por vez.** Com escrita em voo, os 3 botões e os "Lembrar" por signatário ficam `aria-disabled` e `aria-busy`. "Atualizar" e a releitura automática esperam.
- **D2.6-g. O prazo de 6 h é constante do servidor espelhada no front** (`INTERVALO_LEMBRETE_H = 6`, um único lugar). Teste de banco prova 5h59 = `too_soon` e 6h00 = ok, para a divergência reprovar. **Hipótese:** o Yuri pode mudar o prazo.
- **D2.6-h. O próprio dono não entra em "Lembrar".** Mostra "Este é você. Use “Copiar meu link”." (hipótese do Designer; o servidor permitiria).
- **D2.6-i. "Copiar meu link" só aparece se o dono é signatário** (critério 11 da Parte 2). Isso altera o AC13 da 2.2: os dois botões de baixar continuam sempre presentes e desativados.
- **D2.6-j. Cópia em 3 níveis:**
  1. `ClipboardItem` com promessa, quando existir.
  2. `writeText` depois do `await`.
  3. Diálogo de cópia manual com o link selecionado.
- **D2.6-k. Textos por mapa único** (`MSG_ACAO`, `MOTIVO`). Nenhum código cru na tela.
- **D2.6-l. Link construído no cliente:** `location.origin + '/assinar.html?t=' + token`, com o token validado por `^env_[0-9a-f]{64}$`. Fora do formato é erro genérico e nada é copiado.
- **D2.6-m. Sem limite novo.** Só os 6 h por signatário que o servidor já impõe.

## Entradas e saídas

| Elemento | Destino ou efeito | Condição |
| --- | --- | --- |
| Cartão "Ações" do Detalhe | botões de ação | estado `ok` |
| "Lembrar signatários" (cartão) | diálogo "Enviar lembrete a N signatários?" | ≥ 1 elegível |
| "Lembrar" (no signatário) | diálogo "Enviar lembrete a {nome}?" | signatário elegível |
| Diálogo de lembrete, "Enviar lembrete" | `sign_env_remind` por signatário, em sequência, depois releitura | 1 chamada por signatário e por intenção |
| Diálogo de lembrete, "Voltar" ou Esc | fecha, foco no botão de origem | sempre |
| "Cancelar envio" | diálogo "Cancelar este envio?" | estado `enviado` ou `aguardando` |
| Diálogo de cancelamento, "Cancelar envio" | `sign_env_cancel`, depois releitura | 1 chamada |
| Diálogo de cancelamento, "Manter envio" ou Esc | fecha, foco em "Cancelar envio" | sempre |
| "Copiar meu link" | `sign_env_my_link`, copia, toast ou diálogo manual | `is_me`, pendente, é a vez |
| Diálogo de cópia manual, "Selecionar link" | seleciona o texto | clipboard recusado |
| Diálogo de cópia manual, "Fechar" ou Esc | apaga o valor do campo e fecha | sempre |
| `not_open` em qualquer ação | releitura e mensagem pelo estado novo | conflito |
| `not_found` em qualquer ação | releitura e "Documento não encontrado" (2.2) | envelope sumiu |
| `aal2_required` | fecha diálogo, roteador leva ao código e volta ao Detalhe | MFA |
| 401 ou `not_authenticated` | fecha diálogo, `#/entrar` por replace, volta ao Detalhe | sessão morta |
| `email_not_confirmed` | mensagem e "Ir para Conta" (`#/conta/perfil`) | só copiar link |
| "Atualizar", "Tentar de novo" | releitura (2.2) | ver RN-G5 |
| "Baixar original", "Baixar PDF assinado" | nada (2.7) | sempre desativados |

Sem beco: todo diálogo fecha por botão, Esc ou fundo; todo erro tem ação; `.back` e menu seguem ativos. Nenhuma rota nova.

## Elementos e comportamento

| Elemento | Tipo | Comportamento | Validação |
| --- | --- | --- | --- |
| Cartão "Ações" | `.card` | 3 ações + 2 downloads, cada uma numa linha `.det-ac-item` com botão e frase `.help` ligada por `aria-describedby` | RN-A |
| "Lembrar signatários" `data-acao="lembrar"` | `.btn secondary` | habilitado com ≥ 1 elegível; senão `aria-disabled` com o motivo visível | RN-A1 |
| "Lembrar" por signatário `data-acao="lembrar-signatario"`, `data-k="s{i}-lembrar"` | `.btn secondary sm` | só em `pending` com envelope aberto e convite enviado; habilitado se fora do intervalo e não `is_me` | RN-A1 |
| "Cancelar envio" `data-acao="cancelar"` | `.btn danger` (hipótese) | habilitado só em `enviado` e `aguardando` | RN-A2 |
| "Copiar meu link" `data-acao="copiar-link"` | `.btn secondary` | existe só se há `is_me`; habilitado se pendente e é a vez | RN-A3 |
| "Baixar original", "Baixar PDF assinado" | `.btn secondary` | `aria-disabled`, "Disponível em breve." (2.7) | igual à 2.2 |
| "(você)" ao lado do nome | texto `.help` | só em `is_me`; nunca só cor | RN-A3 |
| Região `det-res-acao` | `div` `role=status` (ok) ou `role=alert` (erro) | persiste até a próxima ação ou "Dispensar" | RN-G4, RN-A5 |
| Diálogo de lembrete | `modal()` | título, texto, lista de quem recebe (se > 1), "Voltar" (foco inicial), "Enviar lembrete" | RN-L |
| Diálogo de cancelamento | `modal()` | título, 4 frases, "Manter envio" (foco inicial), "Cancelar envio" (`btn danger`) | RN-X |
| Diálogo de cópia manual | `modal()` | `input readonly` com o link, "Selecionar link", "Fechar" | RN-C6 |
| Estado ocupado | botão do diálogo | "Enviando…" ou "Cancelando…", `aria-busy`, `aria-disabled` | RN-G1 |

## Regras de negócio

**Gerais (G)**

- **RN-G1. Uma intenção, uma chamada.**
  - No máximo 1 chamada por signatário (lembrar), 1 (cancelar) e 1 (copiar).
  - Clique duplo, Enter e Espaço repetidos são ignorados enquanto houver escrita em voo (trava de módulo, em memória).
  - O botão fica `aria-disabled` e `aria-busy`, nunca `disabled`.
- **RN-G2. O servidor é a autoridade.** A tela antecipa por `acoesDoEnvelope` (pura). Todo erro do servidor tem texto próprio. Depois de erro, a releitura corrige o que o botão mostra.
- **RN-G3. Fechar o diálogo não aborta a chamada.** O resultado aparece na página (toast e região). `ui.js` não muda.
- **RN-G4. Resultado indeterminado** (rede, timeout de 15 s, 5xx, resposta inesperada em lembrar ou cancelar).
  - A tela não diz "enviado", "cancelado" nem "nada foi feito".
  - Mostra o texto de indeterminado e relê.
  - A pessoa confere "Último lembrete em" ou o estado antes de tentar de novo.
- **RN-G5. Toda ação termina com releitura** de `sign_env_get`, com troca de conteúdo que mantém rolagem e foco (RN11 da 2.2).
  - Se a releitura falhar, fica o conteúdo anterior com o aviso de releitura da 2.2.
  - Exceção: `not_found` na releitura vira "Documento não encontrado".
- **RN-G6. Sessão e MFA.**
  - 401 ou `not_authenticated`: fecha diálogo e chama `ctx.sessionEnded()`.
  - `aal2_required`: fecha o diálogo e o roteador age.
  - Nunca reenvia nem guarda a intenção.
- **RN-G7. Conflito (`not_open`).** Relê e escolhe a mensagem pelo estado novo. Mensagem informativa (`.banner.info`), nunca "falhou".
- **RN-G8. Texto por mapa único.**
  - `tipoErroAcao(e)` classifica em: `sessao`, `mfa`, `naoconfirmado`, `naoencontrado`, `naoaberto`, `intervalo`, `vez`, `negado`, `limite`, `rede`, `indeterminado`, `resposta`, `geral`.
  - Ordem de teste: `not_found`, `not_open`, `too_soon`, `not_your_turn`, depois `classify` como reserva.
  - A mensagem crua nunca vai à tela.
- **RN-G9. Nada vai a storage, URL, `title`, `data-*` ou console:** nome, e-mail, token, link. O que sobra em memória some no `cleanup`.
- **RN-G10. DOM seguro.** Nome do documento, nome e e-mail do signatário entram por `h()`, `setKids` ou `textContent`. Nunca `innerHTML`. Aceitável em `aria-label`.
- **RN-G11. No `cleanup`:** fecha diálogo aberto (apagando o campo do link), limpa o `setTimeout` e ignora resultado tardio (`morto`).

**Ações do cartão (A)**

- **RN-A1. Lembrar, elegibilidade** (espelho; o servidor decide). É elegível quem:
  - está em envelope `enviado` ou `aguardando`;
  - tem `status === 'pending'`;
  - tem `notified_at` presente;
  - não é `is_me`;
  - tem `last_remind_at` ausente ou `last_remind_at + 6 h <= agora`.
  - `proximo = last_remind_at + 6 h`.
  - Em sequencial, quem não foi notificado não é elegível e não tem botão; o selo "Aguardando a vez" já explica.
  - Se todos os candidatos estão em intervalo, o motivo do cartão usa o menor `proximo`.
- **RN-A2. Cancelar.**
  - Só o dono.
  - Habilitado só em `enviado` e `aguardando`.
  - Estados terminais e `null` mostram o motivo do estado.
  - `expirado` pelo relógio local não oferece (P2-09).
  - O servidor aceita cancelar `open` vencido; teste de banco documenta.
- **RN-A3. Copiar meu link.**
  - Existe se algum signatário é `is_me`.
  - Habilitado se o estado é `enviado` ou `aguardando`, esse signatário está `pending` e, em sequencial, todos os anteriores na lista estão `signed`.
  - Senão `aria-disabled` com: "Ainda não é a sua vez." / "Você já assinou." / "Você recusou este envio." / motivo do estado.
- **RN-A4. Avisos permanentes** ao lado dos botões habilitados (frase `.help` visível). Textos na seção Textos.
- **RN-A5. Resultado persistente.** Falha parcial, indeterminado e erro sem diálogo ficam em `det-res-acao` com "Dispensar". Sucesso simples é toast. O toast ok já tem `role=status`.
- **RN-A6. Reabilitação por relógio.** Um `setTimeout` para o menor `proximo` futuro reavalia o cartão sem rede e libera o botão. É limpo no `cleanup` e reavaliado em `visibilitychange`.
- **RN-A7. Foco depois da ação.**
  - Lembrar: fica no botão de origem, agora `aria-disabled` com a frase ligada.
  - Cancelar com sucesso: vai ao `h1`.
  - Copiar: fica no botão.
  - Erro: volta ao botão de origem; a região `role=alert` anuncia.
- **RN-A8. Cartão sem "Em breve" global.**
  - A tag e a frase única `det-acoes-ajuda` saem.
  - Cada botão tem a sua frase; só os 2 downloads dizem "Disponível em breve.".
  - `acoesDoEnvelope(env, estado, agora)` devolve `[{id, rotulo, visivel, disponivel, motivo, alvos?, proximo?}]`. É pura, recebe o `agora` por parâmetro e nunca lança.

**Lembrar (L)**

- **RN-L1. Lote em sequência.** Uma chamada de cada vez, nunca paralelas. Para no primeiro `sessao` ou `mfa`; continua nos demais erros e junta o resultado.
- **RN-L2. Resultado do lote.** Todos ok: toast. Parcial: toast "k de n" mais região com quem falhou e o motivo. Nenhum ok: só a região. Sempre 1 releitura no fim.
- **RN-L3. Depois do sucesso, a releitura mostra o fato:** "Último lembrete em" novo, evento "Lembrete enviado a {nome}" e botão em intervalo com a hora de liberação.
- **RN-L4. Frase `{quando}`** em America/Sao_Paulo:
  - "hoje às HH:mm";
  - "amanhã às HH:mm";
  - "em dd/mm/aaaa às HH:mm".
- **RN-L5. Relógio local errado** só altera quando o botão habilita. A hora absoluta vem do servidor mais 6 h. Habilitar cedo demais gera `too_soon`, e a tela mostra a hora certa depois da releitura.

**Cancelar (X)**

- **RN-X1. Confirmação destrutiva.** Foco inicial em "Manter envio", texto que diz o que acontece, sem motivo e sem digitar nada.
- **RN-X2. Efeitos esperados** (conferidos no banco local):
  - `status = cancelled` e `cancelled_at` preenchido;
  - `token_hash` nulo só nos pendentes;
  - evento `cancelled`;
  - e-mail só para pendente notificado;
  - quem assinou continua `signed`.
- **RN-X3. Depois do sucesso**, o Detalhe mostra o banner da 2.2 "Este envio foi cancelado em dd/mm/aaaa. Ninguém mais pode assinar." e as 3 ações ficam indisponíveis com motivo.
- **RN-X4. Segundo cancelamento** (duplo clique ou outra aba): `not_open`, sem evento nem e-mail extra, mensagem "Este envio já estava cancelado." quando a releitura mostra `cancelado`.

**Copiar link (C)**

- **RN-C1. O token só vive em variável local.** Nasce na resposta, vai ao clipboard (ou ao campo do diálogo manual) e é descartado. Nunca vai a `localStorage`, `sessionStorage`, IndexedDB, URL do app, `title`, `data-*`, `aria-*`, console, log nem ao DOM fora do campo do diálogo manual.
- **RN-C2. Uma chamada por clique, sem cache.** Cada clique gira o token no servidor. A tela avisa antes (RN-A4), não depois.
- **RN-C3. Validação do retorno:** string que casa `^env_[0-9a-f]{64}$`. Qualquer outra coisa é erro "resposta"; nada é copiado e o valor inválido não aparece.
- **RN-C4. Aviso ao copiar** (toast): "Link copiado. Ele é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar."
- **RN-C5. Cópia em 3 níveis.**
  1. `ClipboardItem` com promessa.
  2. `writeText` depois do `await`.
  3. Diálogo de cópia manual.
  - Se a chamada ao servidor falhar, vale o tratamento de erro da RPC, não o de clipboard.
- **RN-C6. Diálogo de cópia manual.**
  - Título "Copie o seu link".
  - Campo `readonly`, valor por propriedade, `autocomplete="off"`, `spellcheck="false"`, texto selecionado ao abrir e ao receber foco.
  - Botões "Selecionar link" e "Fechar".
  - Ao fechar por qualquer caminho, o valor é apagado e o nó removido.
- **RN-C7. Não há "Assinar agora"** (Parte 3).

## Estados

| Estado | O que a tela mostra | Saída |
| --- | --- | --- |
| Cartão, leitura inicial carregando | cartão não existe (corpo é `loading`, como na 2.2) | espera |
| Ocioso, elegível | botões habilitados com o aviso de RN-A4 | clicar |
| Ocioso, indisponível | `aria-disabled` com motivo visível | o motivo diz o que fazer |
| Diálogo aberto | `modal()`, resto `inert`, foco em "Voltar" ou "Manter envio" | Esc, botões |
| Ocupado | botão do diálogo "Enviando…" ou "Cancelando…", `aria-busy`; botões da página `aria-disabled` | espera até 15 s |
| Sucesso, lembrar | toast, releitura, "Último lembrete em" e evento novos, botão em intervalo | foco no botão |
| Sucesso, lembrar em lote parcial | toast "k de n" mais região persistente | "Dispensar" |
| Sucesso, cancelar | toast, releitura, banner cancelado, ações indisponíveis | foco no `h1` |
| Sucesso, copiar | toast "Link copiado" (ou diálogo manual) | foco no botão |
| Erro conhecido (4xx) | dentro do diálogo, `.banner.danger role=alert`; o botão de confirmar volta a ativo | corrigir ou fechar |
| Indeterminado (rede, timeout, 5xx) | diálogo fecha; região `role=alert` com o texto de indeterminado; releitura | conferir e decidir |
| Já cancelado, concluído, recusado ou expirado (`not_open`) | releitura e mensagem informativa pelo estado novo | `.back` |
| Intervalo (`too_soon`) | releitura, "Poderá lembrar de novo {quando}." | esperar |
| Não é a vez (`not_your_turn`) | releitura e mensagem | esperar |
| 429 | "Muitas tentativas. Aguarde um pouco e tente de novo." no diálogo; botão volta a ativo | esperar |
| Sem permissão (403, `42501`) | "Você não tem permissão para esta ação." | "Ir para Documentos" |
| E-mail não confirmado (copiar) | texto mais "Ir para Conta" | `#/conta/perfil` |
| MFA | roteador leva ao código e volta, sem reexecutar | roteador |
| Sessão morta | `#/entrar`, aviso `sessao`, volta sem reexecutar | roteador |
| Documento sumiu (`not_found`) | "Documento não encontrado" (2.2) | `#/documentos` |
| Conflito com outra aba | mesma regra de `not_open` e `too_soon`; a aba velha atualiza ao focar | n/a |
| Módulo de ações não baixou | região `role=alert` com "Tentar de novo" | repetir |
| Muitos dados | 10 signatários, 10 botões "Lembrar", nome de 140, e-mail de 160 | sem corte |

## Dados lidos e escritos (RPCs, tabelas, fonte única)

- **Leitura:** `sign_env_get(p_id)` (2.2). Campo novo na lista branca: `signers[].is_me` (booleano, DEP-MIG). Campos já usados: `status`, `notified_at`, `last_remind_at`, `sequential`, `name`, `email`, ordem do array.
- **Escrita, por RPC existente, sem tabela nova:**
  - `api.envRemind(signerId)` → `sign_env_remind(p_signer)`.
  - `api.envCancel(id)` → `sign_env_cancel(p_id)`.
  - `api.envMyLink(signerId)` → `sign_env_my_link(p_signer)`, com o `token` validado.
  - As três no padrão de `callRpc`, erro por `rpcError`. `classify` e `rpcError` não mudam.
  - O dono vem do token; nenhuma recebe id de usuário nem e-mail.
- **Fonte única:** o e-mail do signatário mostrado no diálogo vem de `sign_env_get`; nada é copiado para outro lugar.
- **Migrações:**
  - **Obrigatória na 2.6: nenhuma.**
  - **DEP-MIG já em andamento:** `is_me` na M3 (D2.6-d).
  - **Decisões para o Arquiteto (recomendação em cada):**
    1. F2.6-1: `_senv_notify` mantém `notified_at` em lembrete. **Feito na M7 (`20261203120000`, não aplicada).** Sem isso, rótulo alternativo no front.
    2. `_sign_me()` em `remind` e `cancel` (P2-21). Fazer por consistência, baixa urgência.
    3. Evento `link_issued` em `sign_env_my_link`. **Não agora**: a tabela de eventos é a cadeia de evidência e aparece no relatório público. Vira P2.6-05.
    4. Limite de frequência de `my_link`. Nenhum na v1: só o próprio signatário chama e só gira o próprio token.
    5. `remind` devolver `next_at`. **Não**: muda o tipo de retorno (`drop` e recriação, `t-seg-db`). A releitura resolve.
    6. `cancel` recusar envelope vencido. **Não** (P2-09, manter).
  - **Conferir também:** `attempts = 0` em `my_link` e `remind` versus o bloqueio por tentativas da Parte 3 (T-05), na 3.1 (P2.6-07).
- Os textos dos e-mails de lembrete e cancelamento são do servidor e não mudam aqui.

## Textos da interface (PT-BR exatos)

**Cartão "Ações".** Título "Ações". Rótulos: "Lembrar signatários", "Cancelar envio", "Copiar meu link", "Baixar original", "Baixar PDF assinado". Botão por signatário: "Lembrar" (com `aria-label` "Lembrar {nome}"). Marcador "(você)".

**Avisos permanentes (RN-A4):**
- Lembrar: "Cada lembrete envia um e-mail com um link novo. O link anterior da pessoa deixa de funcionar."
- Copiar: "Gera um link novo e desativa o anterior, inclusive o que chegou no seu e-mail."
- Cancelar: "Cancela para todos. Não pode ser desfeito."

**Motivos de indisponível (`MOTIVO`):**

| Chave | Texto |
| --- | --- |
| cancelado | "Envio cancelado." |
| assinado | "Todos já assinaram." |
| recusado | "Envio encerrado por uma recusa." |
| expirado | "Prazo vencido." |
| desconhecido | "Não foi possível identificar a situação deste envio." |
| semPendentes | "Não há signatários aguardando assinatura que já tenham recebido o convite." |
| intervalo | "Poderá lembrar de novo {quando}." |
| eVoce | "Este é você. Use “Copiar meu link”." |
| naoEVez | "Ainda não é a sua vez." |
| jaAssinou | "Você já assinou." |
| jaRecusou | "Você recusou este envio." |
| ocupado | "Aguarde a ação em andamento." |
| download | "Disponível em breve." |

`{quando}` é "hoje às HH:mm", "amanhã às HH:mm" ou "em dd/mm/aaaa às HH:mm".

**Diálogo de lembrete (1 signatário):**
- Título: "Enviar lembrete a {nome}?"
- Corpo:
  - "Enviaremos um e-mail de lembrete para {e-mail}."
  - "O link do convite anterior deixa de funcionar; o lembrete leva um link novo."
  - "Você só poderá enviar outro lembrete a esta pessoa depois de 6 horas."
- Botões: "Voltar" · "Enviar lembrete" (ocupado: "Enviando…").

**Diálogo de lembrete (lote):**
- Título: "Enviar lembrete a {n} signatários?"
- Corpo:
  - "Enviaremos um e-mail de lembrete para:" e a lista `nome · e-mail`.
  - "O link do convite anterior de cada pessoa deixa de funcionar; o lembrete leva um link novo."
  - "Você só poderá enviar outro lembrete a cada uma depois de 6 horas."
- Botões iguais.

**Diálogo de cancelamento:**
- Título: "Cancelar este envio?"
- Corpo, uma frase por parágrafo:
  - "“{nome do documento}” será cancelado para todos os signatários."
  - "Ninguém mais poderá assinar. Esta ação não pode ser desfeita."
  - "Quem ainda não assinou e já recebeu o convite será avisado por e-mail."
  - "O histórico do envio continua disponível nesta tela."
- Botões: "Manter envio" · "Cancelar envio" (ocupado: "Cancelando…").

**Diálogo de cópia manual:**
- Título: "Copie o seu link"
- Corpo:
  - "Não conseguimos copiar automaticamente. Selecione o link abaixo e copie."
  - "Este link é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar."
- Campo rotulado "Seu link de assinatura". Botões: "Selecionar link" · "Fechar".

**Sucesso (toast).** Nunca "entregue" nem "recebido".
- Lembrar, 1: título "Lembrete enviado", msg "Enviamos um e-mail para {nome}."
- Lembrar, lote: título "Lembretes enviados", msg "Enviamos e-mail a {k} de {n} signatários."
- Cancelar: título "Envio cancelado", msg "Quem ainda não assinou e já tinha recebido o convite será avisado por e-mail."
- Copiar: título "Link copiado", msg "Ele é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar."

**Erros (`MSG_ACAO`):**

| Tipo | Texto |
| --- | --- |
| intervalo (lembrar) | "Esta pessoa já recebeu um lembrete há pouco. Você poderá enviar outro {quando}." (se a releitura falhar: "Esta pessoa já recebeu um lembrete há pouco. Tente de novo mais tarde.") |
| vez, lembrar | "Ainda não é a vez desta pessoa assinar. Ela receberá o convite quando chegar a vez." |
| vez, copiar | "Ainda não é a sua vez de assinar." |
| naoencontrado | "Não encontramos este item. Atualizamos a tela." (se a releitura confirma que o envelope sumiu, entra "Documento não encontrado" da 2.2) |
| naoconfirmado (copiar) | "Confirme seu e-mail para copiar o seu link." + "Ir para Conta" |
| negado | "Você não tem permissão para esta ação." |
| limite (429) | "Muitas tentativas. Aguarde um pouco e tente de novo." |
| resposta (copiar) | "Não foi possível gerar o link agora. Tente de novo." |
| geral, lembrar | "Não foi possível enviar o lembrete agora. Tente de novo." |
| geral, cancelar | "Não foi possível cancelar agora. Tente de novo." |
| geral, copiar | "Não foi possível gerar o link agora. Tente de novo." |
| indeterminado, lembrar | "Sem conexão. Não foi possível confirmar o envio do lembrete. Atualizamos as informações: confira “Último lembrete em” antes de tentar de novo." |
| indeterminado, cancelar | "Sem conexão. Não foi possível confirmar o cancelamento. Atualizamos as informações: confira a situação antes de tentar de novo." |
| indeterminado, copiar | "Sem conexão. Não foi possível gerar o link. Tente de novo." |
| módulo | "Não foi possível abrir esta ação agora. Tente de novo." |
| releitura falhou | "Não foi possível atualizar agora. Mostrando as informações das HH:mm." |

**Conflito (`not_open` depois da releitura), todas informativas:**
- Cancelar → cancelado: "Este envio já estava cancelado."
- Cancelar → assinado: "Este envio já foi concluído: todos assinaram. Não dá para cancelar."
- Cancelar → recusado: "Este envio já foi encerrado por uma recusa."
- Cancelar → expirado: "O prazo deste envio já terminou."
- Lembrar ou copiar, estado fechado: "Este envio já não está aberto, então esta ação não está mais disponível."
- Lembrar, signatário já respondeu: "{nome} já respondeu a este envio."
- Releitura falhou: "Este envio já não está aberto. Atualize a página para ver a situação."

**Falha parcial do lote:** "Não foi possível enviar para: {nome} ({motivo curto}), …". Motivo curto ∈ {"já recebeu um lembrete há pouco", "ainda não é a vez", "o envio não está mais aberto", "não encontrado"}. A região tem o botão "Dispensar".

Zero `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{quando}`, `{nome}`, inglês ou código cru (`too_soon`, `not_open`, `not_your_turn`, `aal2_required`, `not_found`) em nenhum nó de texto, `aria-*` ou toast.

## Layout por faixa

- **320 a 640:**
  - Cartão em uma coluna; cada ação é uma linha com botão (≥ 44 px) e a frase `.help` embaixo.
  - O botão "Lembrar" do signatário vem depois do selo e das datas, com largura total em ≤ 480 px.
  - A região de resultado quebra o texto.
  - Diálogos usam o `.modal` existente, com botões do rodapé empilhados e o campo do link com `overflow-wrap:anywhere`.
  - Nome de 140 caracteres sem espaço, entre aspas, quebra em qualquer ponto.
- **641 a 1023:** botão e frase lado a lado quando couber.
- **≥ 1024:** o cartão fica na coluna esquerda, como na 2.2. Teto ≈ 1.160 px, centrado, em 1920 e 2560.
- Com 10 signatários, nome de 140, e-mail de 160 e zoom 200%, em tema claro e escuro: sem corte, sem sobreposição, sem rolagem horizontal. Contraste AA nas frases `.help` e no botão `danger`.
- CSS só no fim de `styles.css`, bloco "2.6 ações", seletores `.det-ac-*`. A opacidade 0,65 de `aria-disabled` continua; o motivo precisa ter contraste medido no texto da frase.

## Orçamento de desempenho (medir, não estimar)

- **Entrada:**
  - `api.js` com 3 funções finas: ≤ +0,25 kB gzip (hipótese).
  - Menos 295 B pela saída de `fmtDataHoraBR` e `fmtHoraBR` (C2-07).
  - O teto do `t-seg` desce pelo valor medido.
- **Lazy do Detalhe** (hoje 8.279 B gzip): acréscimo ≤ +1,0 kB (hipótese).
- **Módulo de ações lazy:** ≤ 4,0 kB gzip (hipótese). CSS ≤ +0,6 kB gzip.
- **Banco** (local, `EXPLAIN` e p95 de 30 execuções, 10 signatários):
  - `remind` ≤ 150 ms.
  - `cancel` ≤ 150 ms com 10 pendentes notificados.
  - `my_link` ≤ 50 ms.
- **Tela, CPU 4x** (hipóteses):
  - Clique até o diálogo visível ≤ 100 ms com o módulo carregado e ≤ 300 ms com o `import()` frio.
  - Sucesso até o conteúdo repintado ≤ 100 ms de script.
  - Sem tarefa longa > 200 ms.
  - A primeira pintura do Detalhe não piora mais que 10 ms na mediana contra a medição da 2.2 (110 a 160 ms em 4x).
- **Rede:** 1 escrita por intenção e 1 releitura; corpo de `my_link` só com `p_signer`; nenhuma chamada extra a `sign_me`.
- Não medido = "não verificado".

## Critérios de aceite

Playwright contra o fake (`t-acoes.cjs`), funções puras em Node (`t-acoes-puro.cjs`), banco em `SIGN_DB` isolado (`t-acoes-db.cjs`). Dados fictícios (`@example.test`).

**Fake, acréscimos:**
- `sign_env_remind`, `sign_env_cancel` e `sign_env_my_link` com estado:
  - lembrar atualiza `last_remind_at` e põe o evento;
  - cancelar muda a próxima resposta de `sign_env_get`;
  - `my_link` devolve `env_` + 64 hex novo a cada chamada.
- Modos `ok`, `too_soon`, `not_open`, `not_your_turn`, `not_found`, `401`, `403`, `429`, `500`, `abort`, `lento` (3 s), `badBody` (`{}`, `{token:123}`, `{token:'x'}`), `aal2`, `emailNaoConfirmado`.
- Fixtures com `is_me` (1º, 2º, último; sequencial e não), `last_remind_at` há 1 h e há 7 h, 10 signatários, nome de 140 sem espaço, e-mail de 160, nome com `<script>`.
- Contador por rota e corpo redigido para o token.

**Puras**
- **AC1.** `acoesDoEnvelope(env, estado, agora)` em tabela:
  - estados: `enviado`, `aguardando`, `assinado`, `recusado`, `cancelado`, `expirado`, `null`;
  - signatários: nenhum, um ou vários elegíveis, em intervalo, sequencial com e sem `notified_at`;
  - `is_me`: na vez, fora da vez, já assinou, recusou, ausente;
  - confere `id`, `visivel`, `disponivel`, `motivo`, `alvos`, `proximo`;
  - nunca lança com `{}`, `signers` ausente, `last_remind_at` inválido ou futuro.
- **AC2.** Intervalo: `last_remind_at` há 5h59m59s não é elegível, com `proximo` certo; há 6h00m00s é elegível; ausente é elegível.
- **AC3.** `quandoBR`: hoje, amanhã, outro dia, virada de ano (31/12 23:00 + 6 h = "amanhã às 05:00"), 29/02, fuso America/Sao_Paulo. Nunca "Invalid Date".
- **AC4.** `tipoErroAcao` em tabela com cada código do servidor, 401, 403, `42501`, 429, 5xx, rede e `abort`; nenhum código cru em `MSG_ACAO`.
- **AC5.** Token: aceita `env_` + 64 hex minúsculo; recusa maiúsculas, tamanho 63 ou 65, sem prefixo, número, `null`, objeto.

**Lembrar**
- **AC6 (1 signatário).**
  - "Lembrar" no elegível abre o diálogo com nome e e-mail literais e foco inicial em "Voltar".
  - "Enviar lembrete" faz 1 `sign_env_remind` com o `p_signer` certo e 1 `sign_env_get`.
  - Toast "Lembrete enviado".
  - O signatário mostra "Último lembrete em" novo e a linha do tempo ganha "Lembrete enviado a {nome}".
  - O botão fica `aria-disabled` com "Poderá lembrar de novo hoje às HH:mm." (`last_remind_at` + 6 h) e o foco continua nele.
- **AC7 (lote).**
  - "Lembrar signatários" com 3 elegíveis lista os 3.
  - Confirmar faz 3 chamadas em sequência (o fake registra início e fim, sem sobreposição) e 1 releitura.
  - Com `too_soon` no 2º: toast "2 de 3", região "Não foi possível enviar para: {nome} (já recebeu um lembrete há pouco)", 1 releitura.
- **AC8 (elegibilidade).**
  - Sem botão em `signed`, `declined` e sequencial sem `notified_at`.
  - `is_me` mostra "(você)" e "Este é você…" sem botão.
  - Envelope cancelado, assinado, recusado, expirado ou `null`: `aria-disabled` com o motivo exato e nenhuma chamada.
- **AC9 (relógio).**
  - Com relógio controlado, `last_remind_at` há 5h30: botão desabilitado "Poderá lembrar de novo hoje às HH:mm.".
  - Avançar 31 min habilita o botão sem nenhuma chamada de rede.
  - `visibilitychange` reavalia.
- **AC10 (erros).**
  - Modos `too_soon`, `not_open`, `not_your_turn`, `not_found`, 403, 429, 500, `abort`: texto exato, sem código cru.
  - 429 deixa o diálogo aberto com o botão ativo.
  - `too_soon` mostra "Poderá enviar outro {quando}" depois da releitura.
  - `abort` e 500 mostram o texto de indeterminado e fazem releitura.
  - `not_open` com a releitura em `cancelado` mostra a mensagem informativa.
- **AC11.** `aal2_required` e 401: o diálogo fecha, o roteador leva ao código ou a `#/entrar`, o Detalhe volta e a rota de escrita foi chamada exatamente 1 vez (sem reenvio).

**Cancelar**
- **AC12 (feliz).**
  - O diálogo mostra as 4 frases exatas e o nome literal entre aspas.
  - Foco inicial em "Manter envio"; "Manter envio" e Esc fecham sem chamada e devolvem o foco.
  - "Cancelar envio" faz 1 `sign_env_cancel` e 1 `sign_env_get`.
  - Toast, banner "Este envio foi cancelado em dd/mm/aaaa. Ninguém mais pode assinar.", selo "Cancelado", "Cancelado em" no Resumo, pendentes "Não assinou · Envio cancelado.", evento "Envio cancelado".
  - As 3 ações ficam indisponíveis com motivo e o foco vai ao `h1`.
- **AC13 (terminais).** Em `assinado`, `recusado`, `cancelado` e `expirado`, `aria-disabled` com motivo exato; o clique não abre diálogo nem chama RPC.
- **AC14 (duas abas).**
  - A cancela; B (tela velha) clica "Cancelar envio": `not_open`, "Este envio já estava cancelado.", releitura e estado cancelado, sem erro vermelho.
  - B tentando lembrar: "Este envio já não está aberto…".
  - Concluído em outra aba: "Este envio já foi concluído: todos assinaram. Não dá para cancelar.".
- **AC15 (erros).** `not_found` abre "Documento não encontrado". 403 mostra o texto e "Ir para Documentos". `abort` e 500 mostram indeterminado sem afirmar "cancelado". 429 devolve o botão ao ativo. aal2 e 401 como no AC11.
- **AC16 (fechar em voo).** Com `lento`, fechar o diálogo com Esc durante a chamada não a aborta; o toast e o banner aparecem na página.

**Copiar link**
- **AC17 (visibilidade).**
  - Não sequencial com o dono pendente: botão existe, habilitado, com o aviso e "(você)".
  - Sem `is_me`: o botão não existe no DOM.
  - Sequencial fora da vez: "Ainda não é a sua vez."; na vez, habilitado.
  - Já assinou: "Você já assinou."; recusou: "Você recusou este envio."; terminais: motivo do estado.
- **AC18 (copia).**
  - Com permissão de clipboard, 1 `sign_env_my_link` com corpo exatamente `{p_signer}`.
  - O clipboard tem `<origem>/assinar.html?t=env_<64 hex>`, e aparece o toast com o aviso.
  - Duplo clique ou Enter repetido gera 1 chamada.
- **AC19 (token não vaza).** Depois do clique e depois de fechar qualquer diálogo, nenhum `env_`+64 hex em:
  - `localStorage`, `sessionStorage`, IndexedDB;
  - `location.href`, `document.title`, `data-*`, `aria-*`, `title`;
  - `outerHTML` do documento;
  - mensagens de console;
  - corpo de requisição de saída.
- **AC20 (fallback).**
  - Com clipboard recusando em `write` e `writeText`: abre "Copie o seu link"; o campo é `readonly`, vem selecionado e traz o link certo.
  - "Selecionar link" seleciona de novo; Esc e "Fechar" apagam o valor e removem o nó (a varredura do AC19 passa depois).
  - Sem `navigator.clipboard`: mesmo caminho.
  - Sem `ClipboardItem`: usa `writeText`.
- **AC21 (erros).** `not_your_turn`, `not_open`, `not_found`, `email_not_confirmed` (texto e "Ir para Conta" para `#/conta/perfil`), 403, 429, 500, `abort` e `badBody`: texto exato, nada copiado, nenhum token na tela.
- **AC22.** Abrir o link copiado e assinar **não é testado** (depende da 3.1). O teste termina em "link com formato certo copiado, token novo no banco".

**Gerais**
- **AC23 (uma ação por vez).** Com `lento`, os 3 botões e os "Lembrar" ficam `aria-disabled` e `aria-busy`; cliques neles não geram chamada; "Atualizar" não gera releitura até terminar.
- **AC24 (teclado).**
  - Tab percorre os botões de ação na ordem visual, com foco visível.
  - Enter e Espaço em `aria-disabled` não fazem nada.
  - No diálogo o foco fica preso e Esc fecha devolvendo o foco ao botão de origem.
  - Foco inicial em "Voltar", em "Manter envio" e no campo selecionado (cópia manual).
  - Zoom 200% sem armadilha.
- **AC25 (XSS e privacidade).**
  - Nome do documento, nome e e-mail com `<script>`, `<img onerror>`, aspas, emoji e RTL aparecem literais em diálogos, regiões e toasts.
  - `window.__xss` é nulo e não há `innerHTML` no código novo (grep).
  - Nome, e-mail, token e link não aparecem em console, URL, storage, `title` nem `data-*`.
- **AC26 (texto).** `t-texto.cjs` ampliada em cada estado, diálogo, largura e tema: nada de `null`, `undefined`, `[object Object]`, `NaN`, `Invalid Date`, `{quando}`, `{nome}`, inglês ou código cru; zero `[preencher]`.
- **AC27.** Módulo de ações que não baixa: região com "Não foi possível abrir esta ação agora. Tente de novo.", botão que repete e nenhum botão morto.
- **AC28 (regressão 2.2).** AC13 da 2.2 atualizado: os 2 downloads continuam `aria-disabled` sem RPC; não há tag "Em breve"; "Copiar meu link" some sem `is_me`; os demais ACs da 2.2 continuam verdes.
- **AC29 (capturas).**
  - 320, 360, 375, 768, 1024, 1280, 1920 e 2560, em claro e escuro.
  - Estados: cartão com tudo habilitado; cada indisponível; diálogo de lembrete (1 e lote de 10); cancelamento com nome de 140 sem espaço; cópia manual; região de resultado; sucesso do cancelamento; 10 signatários com 10 botões.
  - Sem rolagem horizontal, alvos ≥ 44 px, ícones ≤ 32 px, contraste AA.
  - As capturas incluem o cartão e os diálogos abaixo da dobra (ver C2-04 do carona). **O verificador abre e olha todas.**
- **AC30.** Leitor de tela real: não testado (declarar).

**Banco** (`SIGN_DB` isolado, local)
- **AC31 (lembrar).**
  - Dono: ok, 1 e-mail na fila, evento `reminder_sent`, `last_remind_at` preenchido, token novo.
  - Segundo lembrete: `too_soon`, sem e-mail nem evento a mais.
  - Em −5h59: `too_soon`; em −6h01: ok.
  - Pendente sem `notified_at` em sequencial: `not_your_turn`.
  - `signed` ou `declined`: `not_open`; envelope cancelado, concluído ou vencido: `not_open`.
  - 8 chamadas paralelas ao mesmo signatário: 1 ok + 7 `too_soon` e 1 e-mail.
- **AC32 (cancelar).**
  - Dono: `status='cancelled'`, `cancelled_at`, `token_hash` nulo só nos pendentes, assinado continua `signed`, 1 evento.
  - E-mails só para pendente notificado, com contagem exata (assinado, não notificado e recusado = 0).
  - Segundo cancelamento: `not_open`, sem evento nem e-mail extra.
  - 8 paralelas: 1 ok + 7 `not_open`.
  - `completed` e cancelado por recusa: `not_open`.
  - Vencido: aceito (caracterização de P2-09).
  - `_sign_env_state` depois do cancelamento = `cancelado`, igual ao `statusDe` do JS.
- **AC33 (copiar link).**
  - Signatário com o e-mail do usuário: `{token}` que casa `^env_[0-9a-f]{64}$`; a cada chamada `token_hash` muda e `attempts = 0`.
  - Sequencial fora da vez: `not_your_turn`. `signed`, cancelado ou vencido: `not_open`.
  - E-mail diferente, ou dono que não é signatário: `not_found`.
  - E-mail não confirmado: `email_not_confirmed`.
  - Caracterização: não grava evento.
- **AC34 (IDOR, grants, aal).**
  - Usuário B com id de A: `not_found` idêntico ao de id inexistente (SQLSTATE, mensagem, detail e hint) nas 3 RPCs.
  - `anon`: `permission denied`.
  - Sem `sub`: `not_found` em remind e cancel; `email_not_confirmed` em my_link.
  - aal1 com fator MFA verificado: `aal2_required` nas 3.
  - `has_function_privilege`, `prosecdef` e `search_path=''` reconferidos.
- **AC35.**
  - Os testes de 5h59 e 6h01 provam a constante de 6 h.
  - Caracterização de `notified_at` depois de um lembrete: hora do lembrete se F2.6-1 não entrou; inalterado se entrou. O relatório diz qual caso foi testado.
- **AC36 (`is_me`, DEP-MIG).** Só `true` no signatário com o e-mail do usuário, para dono signatário e dono não signatário; e-mail em maiúsculas casa. Sem a migração no banco de teste: "não verificado".
- **AC37.** Números do "Orçamento" no relatório, com `EXPLAIN`.
- **AC38.** `node scripts/check.mjs` limpo; reverificação da tabela abaixo; `t-shell` 30 vezes seguidas.

## Regra 14: o que dispara reverificação (2.6)

| O que muda | Limite desta entrega | O que reverificar |
| --- | --- | --- |
| `views/detalhe.js`, `lib/detalhe.js` | `acoesDoEnvelope` (nova assinatura), cartão "Ações", "Lembrar" e "(você)" no signatário, `lerEnvelope` com `is_me`, constantes | `t-detalhe` (AC13 da 2.2 muda), `t-detalhe-puro`, `t-texto`, capturas da 2.2 |
| `views/detalhe-acoes.js`, `lib/detalhe-acoes.js` (novos, lazy) | tudo da 2.6 | `t-acoes*`, `t-seg` (orçamento) |
| `lib/api.js` | só `envRemind`, `envCancel`, `envMyLink`; `classify` e `rpcError` não mudam | testes de erro de 1.1, 1.2, 1.4, 1.5, 1.6, 2.1, 2.2 |
| `lib/ui.js` | nenhuma mudança | n/a |
| `lib/fmt.js` | sai `fmtDataHoraBR` e `fmtHoraBR` (C2-07) | 1.4, 2.1, 2.3 a 2.5 (grep de uso), `t-detalhe-puro` |
| `styles.css` | bloco novo no fim, `.det-ac-*`; no C2 só o ajuste de `.det-datas` | capturas de 1.0, 1.1, 1.3 a 1.6, 2.1, 2.2, 2.3 a 2.5 em 320, 768, 1280 |
| `fake-sign.cjs` | só o listado | `t-docs`, `t-shell`, `t-ac`, `t-envio`, `t-detalhe` |
| M3 | `is_me`; sem `ip`, `hash` de evento nem `owner_*` (C2-02); `VOLATILE` (C2-04) | `t-detalhe-db`, `t-docs-db`, `t-p2-db`, `t-seg-db` |
| M5 | normalização do `filename` (C2-03) | `t-p2-db`, `t-envio-db`, `t-envio` |
| `_senv_notify` (só se F2.6-1) | `notified_at` preservado em lembrete | `t-p2-db`, Parte 3 (3.1 usa o helper) |
| `views/documentos.js` | só o que C2-05 exigir | `t-docs` 30 vezes |
| `mapa-de-vinculos.md` | ver abaixo | atualizar na mesma entrega |

Se tocar além do limite, a reverificação cobre toda a Parte 1, a 2.1, a 2.2, a 2.3 a 2.5 e as telas públicas.

## Mapa de Vínculos (linhas novas ou trocadas)

| Seção de origem | Elemento | Destino | Existe volta? | Verificado em |
| --- | --- | --- | --- | --- |
| Detalhe (2.2) | "Lembrar signatários" / "Lembrar" | diálogo; e-mail ao signatário (fila); releitura | sim: "Voltar", Esc | [a preencher na verificação] |
| Detalhe | "Cancelar envio" | diálogo; `sign_env_cancel`; Detalhe em estado cancelado | sim: "Manter envio", Esc; `.back` | idem |
| Detalhe | "Copiar meu link" | clipboard ou diálogo manual; o link abre `assinar.html?t=` (Parte 3, não verificado aqui) | sim: "Fechar" | idem |
| Detalhe | erro "e-mail não confirmado" | `#/conta/perfil` ("Ir para Conta") | sim: menu | idem |
| Detalhe | `not_found` pós-ação | "Documento não encontrado" → `#/documentos` | sim | idem |
| Detalhe | sessão morta ou MFA durante ação | `#/entrar` ou etapa do código, volta ao Detalhe, sem reexecutar | sim | idem |
| Detalhe | "Baixar original", "Baixar PDF assinado" | nenhum destino (2.7); mantém a linha da 2.2 | n/a | idem |
| E-mail de lembrete ou cancelamento (servidor) | link `assinar.html?t=` | Parte 3 | n/a | não verificado (3.1) |

## Fora do escopo

- Baixar PDFs (2.7).
- "Assinar agora" (Parte 3).
- Menu de ação na linha da lista (P2.6-06).
- Motivo do cancelamento (P2.6-04).
- Lembrete automático.
- Escolher quais signatários no lote (o lote é "todos os elegíveis"; o por signatário cobre o caso individual).
- Editar validade, reenviar como novo, apagar envelope.
- "Entrega do e-mail" (P2-11).
- Evento `link_issued` (P2.6-05).
- Limite de frequência de `my_link`.
- "Mostrar CPF" (P2-14).
- Qualquer texto jurídico.
- Mexer em `ui.js`.

## Riscos

- **R2.6-1 (alta).** O link do lembrete, do convite e o copiado apontam para `assinar.html?t=env_...`, que ainda não assina envelope do Sign (Parte 3, P2.3-A1). Publicar antes da 3.1 manda link que não funciona. Mitigação: segue a P2.3-A1; a 2.6 não prova o ponto "assinar".
- **R2.6-2 (média).** Lembrar e copiar desativam o link anterior, inclusive o do e-mail. Mitigação: aviso permanente e confirmação com texto.
- **R2.6-3 (média).** `notified_at` sobrescrito por lembrete (F2.6-1). Decisão do Arquiteto e teste de caracterização.
- **R2.6-4 (média).** Rede ruim deixa o resultado indeterminado. Mitigação: RN-G4. O servidor protege contra repetição (`too_soon`, `not_open`).
- **R2.6-5 (média).** Clipboard: Safari recusa `writeText` depois de `await`, e há navegadores que bloqueiam fora de HTTPS. Mitigação: `ClipboardItem` com promessa e diálogo manual. Não testado em Safari e Firefox.
- **R2.6-6 (média).** Fechar o diálogo com a chamada em voo não aborta a chamada. Travar o fechamento exigiria mudar `ui.js` (reverificação total).
- **R2.6-7 (baixa).** Relógio do aparelho errado adianta ou atrasa a habilitação do botão. O servidor decide e a hora absoluta vem do servidor.
- **R2.6-8 (baixa).** O prazo de 6 h está no servidor e no texto. O teste de banco reprova divergência.
- **R2.6-9 (baixa).** O token fica no clipboard até a pessoa copiar outra coisa; a tela não limpa o clipboard (apagaria conteúdo alheio).
- **R2.6-10 (baixa).** Duas abas copiando: a última invalida a primeira. O aviso do botão cobre.
- **R2.6-11 (baixa).** `is_me` ausente (servidor antigo) esconde "Copiar meu link" em silêncio. Aceito porque a M3 é necessária de qualquer forma.
- **R2.6-12 (baixa).** O texto do cancelamento diz "será avisado", não "foi avisado": a fila de e-mail pode falhar (T-07).

## O que NÃO inventar

- Nenhum texto jurídico, preço, limite novo ou prazo de entrega de e-mail. Nenhum "entregue", "recebido" ou "lido".
- Nenhuma afirmação sobre efeito legal de cancelar assinaturas parciais ou sobre retenção. O diálogo diz só "O histórico do envio continua disponível nesta tela.".
- Nenhum "o link abre e você assina" enquanto a 3.1 não existir.
- Nenhum motivo de cancelamento, evento `link_issued` ou limite de `my_link` sem decisão do Arquiteto.
- Nenhum nome, e-mail ou token em `title`, `data-*`, console, storage ou URL. O token só existe na resposta da rede, no clipboard e no campo do diálogo manual.
- Dado de teste só fictício e rotulado como exemplo.

## Pendências e decisões a registrar

- **Decisões** (decisoes.md): D2.6-a a D2.6-m.
- **P2.6-01 (Arquiteto):** F2.6-1, `notified_at` em lembrete (migração de uma linha, recomendada) ou rótulo alternativo no front.
- **P2.6-02 (Arquiteto):** `_sign_me()` em `remind` e `cancel` (P2-21); confirmar `is_me` em `sign_env_get` (D2.6-d).
- **P2.6-03 (Designer):** "Lembrar" por signatário mais o do cartão; "Copiar meu link" só se `is_me`; cartão sem "Em breve"; `danger` no cartão; textos e ícones dos diálogos.
- **P2.6-04 (Yuri/Arquiteto):** motivo opcional do cancelamento (v2, exige migração e texto do e-mail).
- **P2.6-05 (Arquiteto):** trilha de auditoria e limite de frequência de `sign_env_my_link`; recomendado não fazer agora.
- **P2.6-06 (Designer):** menu de ação na linha da lista.
- **P2.6-07 (Arquiteto):** `attempts = 0` em `my_link` e `remind` versus o bloqueio da Parte 3 (T-05), conferir na 3.1.
- **Avançar:** P2-09 (manter), P2-21 (parcial), R5 da Parte 2.
- **Do Yuri:** nada novo para construir. Aplicar migrações em produção segue com OK e backup. Publicar "Lembrar" e "Copiar link" segue a P2.3-A1.

## Não testado (por desenho, só em ambiente real)

- Link do lembrete e do convite abrindo e assinando (3.1).
- E-mail real de lembrete e cancelamento (T-07, M6, fila).
- Clipboard em Safari, Firefox e iOS.
- PostgREST real: mensagens de `too_soon`, `not_open` e 403; GET versus POST das RPCs `STABLE`.
- Leitor de tela.
- Duas abas com o servidor real.
- MFA real durante a ação.
- E-mail para dezenas de signatários em produção.
- Fila de e-mail com falha.
- Relógio do aparelho errado em dispositivo real.
- 29/02 e virada de ano em dispositivo real (cobertos só em função pura).
- Alertas do Supabase real.
- `Cache-Control` das respostas de `my_link` em produção.

## Próximo passo (2.6)

Arquiteto e Designer revisam D2.6-a a D2.6-m, F2.6-1 e P2.6-01 a P2.6-07. O desenvolvedor constrói nesta ordem:
1. Pacote C2 da 2.2 (toca M3, M5, fmt e CSS).
2. Funções puras (`acoesDoEnvelope`, `tipoErroAcao`, `quandoBR`) com `t-acoes-puro.cjs`.
3. `api.envRemind`, `envCancel`, `envMyLink`.
4. Fake com estado.
5. `lerEnvelope` com `is_me`.
6. Cartão e "(você)".
7. Módulo de ações.
8. CSS.
9. Testes de banco.
10. Mapa de vínculos.

Depois, o `verificador` (só com esta spec, o caminho do construído e o checklist da Fase 4) e o `auditor-dados`. A 2.6 e o pacote C2 são verificados em conjunto.

---

# Pacote C2 da 2.2 (ciclo 2; entregar antes da 2.6; verificado junto com ela)

Origem: `verificacao-2-2-ciclo-1.md` (B-01, B-02, B-05, B-06, B-07; B-03 e B-04 como carona) e `auditoria-2-2-ciclo-1.md` (A-1, A-2, A-3). Sem aplicação em produção.

M3 e M5 são editadas no lugar (precedente C2b-4), com nota no cabeçalho, se o Arquiteto confirmar que nenhuma foi aplicada fora do banco local (P2.2-I6). Senão vão em M3b e M5b com `create or replace` e o mesmo `grant`.

## C2-01. Data e hora quebram no meio em 320 px (B-01, Médio)

- **Problema:** em 320 px, na lista de datas do signatário ("Convite enviado em", "Abriu em", "Recusou em"), "02/12/2026 19:26" vira "02/12/20" + "26 19:26". Causa provável: `.det-sig { overflow-wrap: anywhere }` herdado por `.det-datas dd` com coluna `minmax(0,1fr)`.
- **Regra:**
  1. Todo `<time>` do Detalhe só pode quebrar no espaço entre data e hora, nunca dentro de um número: `overflow-wrap: normal; word-break: keep-all` no `time`, desfazendo a herança de `anywhere`.
  2. Abaixo de 360 px, `.det-datas` passa a uma coluna (rótulo acima do valor).
  3. Texto de usuário (nome, e-mail, motivo, navegador) continua com `overflow-wrap: anywhere`.
  4. CSS só no bloco "2.2 detalhe" (ajuste de duas regras) ou em bloco novo no fim.
- **AC C2-01a.** A 320, 360 e 375 px, em claro e escuro, em recusado, com 2 e com 10 signatários: nenhum `<time>` quebra no meio de um número. Medido por `Range.getClientRects()` do nó de texto, com regex sobre o texto de cada linha.
- **AC C2-01b.** Sem rolagem horizontal da página em 240 e 320 px; `time` não passa da borda do cartão.
- **AC C2-01c.** Capturas `det-recusado-motivo500-320-claro` e `det-nome140-email160-320-claro` refeitas; o verificador abre e olha. Zoom 200% sem sobreposição.
- **Regra 14:** `styles.css`, `t-detalhe` (AC17), `t-layout`, capturas da 2.2.

## C2-02. `sign_env_get` entrega dado que a tela não usa (A-1, Baixo)

- **Problema:** `events[].ip`, `events[].hash`, `owner_email` e `owner_name` vão ao navegador do dono sem uso. O `ip` de quem errou o CPF aparece na aba Rede.
- **Contrato para o Arquiteto:**
  1. Em M3, `events` passa a ter só `kind`, `at`, `signer`; o envelope sai sem `owner_name` e `owner_email`.
  2. Mantém no signatário `ip`, `user_agent`, `hash` ("Detalhes técnicos", D2.2-h) e `decline_reason`.
  3. Se a Parte 3 ou 4 precisar de `hash` ou `ip` de evento, é decisão nova, por RPC própria. Se o Arquiteto preferir manter, registra a decisão e o auditor fecha como aceito.
  4. Sem mudança de assinatura, `grant` nem `aal`.
- **AC C2-02a (banco).**
  - Chaves de evento exatamente `{kind, at, signer}`, sem `ip` (provar com `cpf_mismatch`).
  - Envelope sem `owner_*`.
  - Signatário ainda com `ip`, `user_agent`, `hash`.
  - Payload com 10 signatários e 505 eventos menor que os 99.458 bytes medidos (registrar o novo tamanho).
- **AC C2-02b.** A tela não muda; `t-detalhe` e `t-detalhe-db` verdes.
- **Regra 14:** M3, `t-detalhe-db`, `t-p2-db`, nota em `parte-2-arquitetura-migracao.md`.

## C2-03. `filename` sem texto seguro e normalização cliente versus servidor (A-2 e B-07, Baixo)

- **Problema A-2:** `filename` não passa por `_sign_text_safe`. A auditoria gravou `p<U+202E>txt.fdp<LF>x` literal e `sign_env_get` o devolveu. Hoje a tela remove invisíveis, mas o risco é futuro (nome de download da 2.7, e-mail, logs).
- **Problema B-07:** o cliente normaliza com `String.trim()` (remove TAB, NBSP e quebra de linha) e o servidor com `trim()` do Postgres (só espaço). Nomes que diferem só nesses caracteres geram a mesma chave no cliente e impressões diferentes no servidor, e o replay dá `idem_mismatch` (sem dano).
- **Contrato para o Arquiteto (uma regra resolve as duas):**
  1. O nome **gravado** passa a ser: NFC; remoção dos caracteres da classe proibida de `_sign_text_safe` (inclui `Cc`, como TAB e LF, `Cf`, como U+202E, `Zs` exceto espaço comum); `btrim` de espaços; vazio vira `documento.pdf`; corte em 200 caracteres.
  2. Remover, não recusar: nome legítimo com caractere invisível não pode impedir o envio. Sem erro novo.
  3. O `payload_hash` usa esse valor já normalizado (`v_fn`).
  4. Sem espelho no cliente: o `fp` do cliente só decide se reaproveita a chave; o servidor compara os seus `payload_hash`. Evita replicar a classe de 777 faixas em JavaScript.
  5. Sem mudança de assinatura (`sign_env_create(jsonb)`), `grant` mantido, `t-seg-db` sem alteração.
- **AC C2-03a (banco).**
  - `p<U+202E>txt.fdp<LF>x` é gravado como `ptxt.fdpx`, e `sign_env_get` o devolve assim.
  - Mesmo `payload_hash` entre `a.pdf`, ` a.pdf `, `a.pdf` com NBSP final e `a.pdf` com TAB: replay (mesmo id, 1 cota).
  - `filename` realmente diferente continua `idem_mismatch` (C2b-4a preservado).
  - Só invisíveis vira `documento.pdf`.
  - 250 caracteres cortados em 200 faz replay com o mesmo cortado (C2b-4b preservado).
- **AC C2-03b (front).** `t-envio-db` e `t-envio` verdes; nome de arquivo com NBSP no meio é aceito e o envelope sai com o nome limpo.
- **AC C2-03c.** Ponta a ponta: o assistente envia `a.pdf` e depois `a.pdf<NBSP>` com a mesma chave: 1 envelope, 1 cota.
- **Regra 14:** M5, `t-p2-db` (251 casos mais os novos), `t-envio-db`, `t-envio`, nota em `parte-2-arquitetura-migracao.md`.

## C2-04. `get`, `list` e `page` expostas por GET (A-3, Baixo)

- **Problema:** as funções são `STABLE`, então o PostgREST as expõe por GET com o id na URL e a resposta carrega e-mail, CPF mascarado, IP e navegador. A própria M3 tornou `sign_env_signer_cpf` `VOLATILE` pelo mesmo motivo. O front usa POST e há `Referrer-Policy: no-referrer`; sem exploração demonstrada.
- **Contrato:** `sign_env_get` e `sign_env_list` (M3) e `sign_env_page` (M2) passam a `VOLATILE` (tirar `stable`). `_sign_env_item` (interna) continua `STABLE`. Sem mudança de assinatura, `grant` nem corpo. Se o Arquiteto preferir manter, registra a decisão.
- **AC C2-04a (banco).** `provolatile = 'v'` nas três; `t-seg-db` e `t-docs-db` verdes; `EXPLAIN` e p95 de `get` e `page` com os mesmos volumes da 2.0 e da 2.2 (≤ +10% de mediana; registrar os números).
- **AC C2-04b.** Nenhuma chamada do app a essas RPCs usa GET (log do fake).
- **Não testável localmente:** GET no PostgREST real.
- **Regra 14:** M2, M3, `t-seg-db`, `t-docs-db`, `t-detalhe-db`.

## C2-05. `t-docs` AC10 intermitente (B-05, Baixo)

- **Problema:** 1 falha em 4 execuções em "AC10 voltar mantém busca e filtro do mesmo usuário". O verificador não descartou corrida no produto. O teste espera `waitForTimeout(300)` contra um debounce de 200 ms em `documentos.js`, margem frágil.
- **Regra, em dois passos:**
  1. **Teste.** Depois de `fill`, aguardar a resposta da busca (ou o valor estável do campo); depois `selectOption`; aguardar a lista refiltrada antes de clicar na linha. Na volta, aguardar `#doc-busca` e `#doc-status` com os valores esperados antes de contar linhas.
  2. **Produto.** Reproduzir com pressão (CPU 4x, clique na linha antes do debounce) e verificar:
     - (a) ao sair da rota com o debounce pendente, o valor digitado é gravado em `memo.q` (flush no `cleanup`) e o temporizador é cancelado;
     - (b) resposta de lista que chega depois de sair da rota não altera `memo` nem `memo.passo`.
     - Se (a) ou (b) falhar, corrige em `documentos.js` (só isso).
- **AC C2-05a.** O trecho do AC10 (ou o `t-docs` inteiro) roda 30 vezes seguidas com 0 falhas.
- **AC C2-05b (produto).** Digitar "x" e clicar na primeira linha em menos de 200 ms, depois "Voltar para Documentos": o comportamento é determinístico e igual em 30 execuções, seja "campo mostra x e lista filtrada" (flush) ou "campo vazio" (se o Designer preferir não gravar digitação não aplicada). O teste afirma a escolha.
- **Regra 14:** `views/documentos.js` (só se o defeito for do produto), `t-docs`.

## C2-06. Corpo antigo da spec 2.3 a 2.5 ao lado do texto novo (B-06, Baixo)

- **Problema:** as linhas 36 (D2.3-b) e 139 (RN5.7, `go('#/documentos', true)`) seguem com o texto antigo; a correção entrou como anexo nas linhas 412 a 414.
- **Regra (edição de documento, sem código):**
  - **D2.3-b** (linha 36), texto novo: "Estado em variável de módulo, por usuário (`uid`). **Nunca** em `localStorage`, IndexedDB, URL ou console. O PDF nunca vai a storage. **Única exceção registrada:** `sessionStorage['lottus.sign.idem']` = `{fp, idem, t, u}` (hash da impressão digital, UUID, hora e id da conta), apagada no sucesso, na saída voluntária e na troca de usuário, com validade de 20 h."
  - **D2.3-i** (linha 46): marcar "**Substituída em 03/12 pela D2.2-d:** o destino do sucesso é `#/documentos/<id>` por replace."
  - **RN5.7** (linha 139), texto novo: "Sucesso: o estado é zerado (bytes, textos, chave), toast 'Documento enviado' com a frase do modo de ordem, `ultimoEnvio` registrado (C2b-5), `marcarNovo(id)` e `go('#/documentos/<id>', true)` (replace, id em minúsculas). Voltar do navegador não reabre o passo 3 e mostra o aviso do C2b-5."
  - **AC9, AC11 e AC21** no corpo: aplicar a redação que o C2b já define.
  - **Linha 84 (RN7):** conferir se cita "nunca em storage" sem a exceção.
  - O anexo das linhas 411 a 414 vira "Histórico do ciclo 2 (já incorporado acima)".
- **AC C2-06a (grep).** No corpo da 2.3 a 2.5: nenhuma ocorrência de `go('#/documentos', true)`; nenhuma frase "Nunca em `localStorage`, `sessionStorage`" sem a exceção da chave `lottus.sign.idem`; D2.3-i com a marca "Substituída".
- **Regra 14:** só documento; o verificador da 2.3 a 2.5 lê o corpo corrigido.

## C2-07. Orçamento acima das hipóteses (B-02, Baixo)

- **Problema:** a entrada ficou +1,25 kB contra a hipótese de ≤ 0,35 kB (+0,10 do C2b-3), e o Detalhe lazy ficou com 8,28 kB contra ≤ 7 kB. `fmtDataHoraBR` e `fmtHoraBR` (+295 B gzip em `fmt.js`) só são usadas pelo Detalhe e pesam na entrada.
- **Regra:**
  1. O desenvolvedor confirma por grep que as duas não têm uso fora do Detalhe e dos testes. Se tiverem, não move e registra.
  2. Se não tiverem, move para `lib/detalhe.js` (lazy), exportadas de lá, e ajusta os imports de `views/detalhe.js` e `t-detalhe-puro.cjs`.
  3. Remedição de entrada e lazy por arquivo (gzip -9). O teto do `t-seg` desce pelo valor medido, sem folga nova; o `t-verif` acompanha.
  4. Registrar em `decisoes.md` a nova linha de base: o lazy do Detalhe vira 8,3 kB (medido) e a hipótese de 7 kB cai. A 2.6 declara o seu acréscimo por cima (≤ +1,0 kB no Detalhe e ≤ 4,0 kB no módulo de ações).
- **AC C2-07a.** Entrada com ≈ −295 B (±20 B) contra o commit d526c26; grep mostra 0 uso das duas funções em módulos de entrada; `t-detalhe-puro` e `t-detalhe` verdes; tetos novos registrados com o número medido.
- **Regra 14:** `lib/fmt.js`, `lib/detalhe.js`, `views/detalhe.js`, `t-seg`, `t-verif`, `t-detalhe-puro`, usos de `fmt.js` (1.4, 2.1, 2.3 a 2.5).

## Carona opcional (baixo custo, mesma entrega)

- **B-03 (desempenho de tela da 2.2).**
  - Medir o tempo só de script (Performance trace, CPU 4x), sem contar o `import()` nem a ida e volta ao fake, ou ajustar as hipóteses de "primeira pintura ≤ 100 ms" e "Mostrar eventos anteriores ≤ 50 ms".
  - A parede passou de 100 ms em 4x na carga fria, e o clique de "mostrar mais" ficou em 67 ms em 4x.
  - O relatório da 2.6 traz o número novo.
- **B-04 (capturas ≥ 1024 px cortam o conteúdo).**
  - O shell tem rolagem interna e o `fullPage` mostra só a altura da janela.
  - Os testes passam a capturar o `.content` com altura ampliada, ou por elemento (cartões Signatários, Linha do tempo, Ações).
  - AC: em 1024, 1280, 1920 e 2560 as capturas mostram os 4 cartões inteiros; o verificador abre e olha.

## Ordem do pacote C2

1. C2-06 (documento).
2. C2-01 (CSS).
3. C2-05 (teste, depois produto se preciso).
4. C2-07 (orçamento).
5. M3: C2-02, C2-04 e `is_me` (D2.6-d), tudo numa única edição e um único reteste de banco.
6. M5: C2-03.

Depois, a 2.6.

## Orçamento do pacote C2

Entrada: C2-07 reduz ≈ 295 B gzip; o resto é CSS e banco, sem JS novo. Os tetos de `t-seg` e `t-verif` descem pelo medido.

## Riscos do pacote C2

- **RC2-1 (média).** Editar M3 e M5 no lugar assume que nenhuma foi aplicada fora do banco local (P2.2-I6; auditoria I-6 não verificou). O Arquiteto confirma com o Yuri antes; se alguma foi aplicada, vão em M3b e M5b.
- **RC2-2 (baixa).** Remover `ip` e `hash` de evento fecha a porta para um uso futuro nas Partes 3 e 4. Mitigação: RPC própria, decisão nova.
- **RC2-3 (baixa).** Remover (não recusar) caracteres do `filename` muda o nome visto em casos raros (marca de direção). É o efeito pretendido; o original não é retido.
- **RC2-4 (baixa).** `VOLATILE` não deve mudar o plano; medir. Sem prova em teste, mantém `STABLE` e registra a decisão.
- **RC2-5 (baixa).** Mover as funções de `fmt.js` reabre 1.4, 2.1 e 2.3 a 2.5 se houver uso não notado; o grep prova antes.

## Pendências a registrar (pacote C2)

- **Fechar:**
  - P2.2-C2-1: C2-01 e B-04.
  - P2.2-C2-2: C2-02, C2-03 e C2-04.
  - P2.2-C2-3: C2-05, C2-06 e B-07 (em C2-03).
- **P2.2-I6 (Yuri):** confirmar que M3 e M5 não foram aplicadas fora do local. Decide editar no lugar ou M3b e M5b.
- **P2.2-C2-4 (Arquiteto):** se `hash` ou `ip` de evento tiverem uso futuro, decidir RPC própria.
- **Não testado:**
  - PostgREST real (GET versus POST).
  - Locale de produção para a classe de caracteres de `_sign_text_safe` aplicada ao `filename`.
  - M3 e M5 em Postgres real com volume.

---

## Relatório ao Maestro

Nada foi executado nem gravado por este papel. Pontos de atenção:
1. As três RPCs já existem com aal e grants; ~~a 2.6 não exige migração~~ **corrigido em 03/12: a M7 (`20261203120000_sign_2_6_acoes.sql`, não aplicada) é necessária** (corrida do lembrete e `notified_at`).
2. ~~`notified_at` é sobrescrito a cada lembrete~~ (corrigido pela M7), antes disso "Convite enviado em" mostra a hora do lembrete (decisão do Arquiteto, F2.6-1).
3. Lembrar e copiar link **desativam o link anterior**; a tela avisa antes e na confirmação.
4. `assinar.js` ainda não aceita token `env_`, então "o link assina" fica não verificado até a 3.1 e a publicação segue a P2.3-A1.
5. `is_me` em `sign_env_get` entra na mesma edição de M3 do pacote C2 (A-1 e A-3); a spec supõe que M3 e M5 não foram aplicadas fora do banco local (P2.2-I6, o Arquiteto confirma).
6. A decisão de "Copiar meu link" aparecer só para quem é signatário altera o AC13 da 2.2.

## Arquivos consultados (absolutos)

- `/home/user/lottusfinance/docs/manual-agente-desenvolvedor.md`
- `/home/user/lottusfinance/docs/agente/sign/parte-2-envio-e-acompanhamento.md`
- `/home/user/lottusfinance/docs/agente/sign/secao-2-2-detalhe-e-linha-do-tempo.md`
- `/home/user/lottusfinance/docs/agente/sign/secao-2-3-a-2-5-novo-envio.md`
- `/home/user/lottusfinance/docs/agente/sign/parte-2-arquitetura-migracao.md`
- `/home/user/lottusfinance/docs/agente/sign/decisoes.md`
- `/home/user/lottusfinance/docs/agente/sign/pendencias.md`
- `/home/user/lottusfinance/docs/agente/sign/mapa-de-vinculos.md`
- `/home/user/lottusfinance/docs/agente/sign/verificacao-2-2-ciclo-1.md`
- `/home/user/lottusfinance/docs/agente/sign/auditoria-2-2-ciclo-1.md`
- `/home/user/lottusfinance/apps/sign/js/views/detalhe.js`
- `/home/user/lottusfinance/apps/sign/js/lib/detalhe.js`
- `/home/user/lottusfinance/apps/sign/js/lib/api.js`
- `/home/user/lottusfinance/apps/sign/js/lib/ui.js`
- `/home/user/lottusfinance/apps/sign/js/views/documentos.js`
- `/home/user/lottusfinance/apps/sign/styles.css`
- `/home/user/lottusfinance/supabase/migrations/20261130140000_sign_aal2_demais.sql`
- `/home/user/lottusfinance/supabase/migrations/20261201122000_sign_p2_env_leitura.sql`
- `/home/user/lottusfinance/supabase/migrations/20261201124000_sign_p2_env_create.sql`
- `/root/sign-schema.sql` (somente leitura, nada copiado ao repositório)

## Correções após o banco local (Desenvolvedor, 03/12/2026; NÃO verificado)

Conferido em Postgres local (`t-acoes-db`, 33 verificações), contra o que esta spec supunha:
1. **A spec errava: `sign_env_remind` tinha corrida.** O signatário era lido antes do `for update` do envelope. Com 8 chamadas em 8 conexões distintas, o banco SEM a M7 deixou passar as 8 (8 e-mails e 8 eventos); a spec previa "1 ok + 7 `too_soon`" e não tratava a corrida. A M7 trava o envelope, relê o signatário com `for update` e só então confere as 6 h: COM a M7, 1 ok, 7 `too_soon`, 1 e-mail. Pelo servidor HTTP do fake (uma conexão só) a corrida não aparece; o teste usa conexões próprias.
2. **F2.6-1 feita na M7:** em lembrete `notified_at` fica como estava (`coalesce`); só o convite grava `now()`.
3. **`sign_env_cancel`** e **`sign_env_my_link`** se comportam como descrito: 8 cancelamentos paralelos = 1 ok + 7 `not_open`; `my_link` devolve só `{token}` (`^env_[0-9a-f]{64}$`), grava o sha256 e não mexe em `last_remind_at` nem `notified_at`; não grava evento nem envia e-mail.
4. `sign_env_get` devolve o estado como `cancelado` (não `cancelled`).
5. Numeração dos casos de banco no teste: AC31 lembrar (inclui a corrida), AC32 cancelar (inclui 8 paralelas), AC33 copiar link, AC34 IDOR/grants.

## Ciclo 3 (Desenvolvedor, 03/12/2026; NÃO verificado): o que mudou na spec
Origem: verificação do ciclo 2 (N-01 a N-05) e auditoria (N-1 a N-8). Decisões em `decisoes.md` (03/12, "2.6, ciclo 3").
- **RN novas do lembrete (servidor):** (a) a "vez" do signatário é a ordem sequencial real, não `notified_at`; (b) na vez e com `notified_at` nulo, `sign_env_remind` REENVIA O CONVITE (respeita o teto, grava `notified_at` e o evento `sent`, e a regra das 6 h passa a valer dali); (c) fora da vez: `not_your_turn`; (d) conta suspensa ou sem identidade: `account_suspended` / `identity_required`; (e) `sign_env_cancel` continua possível nesses dois casos, sem e-mail a terceiros; (f) `sign_env_my_link` zera `attempts` (pedido do próprio signatário autenticado).
- **Estado novo no cartão do signatário (AC35 a AC38, `t-acoes` grupos C3):** signatário pendente, na vez, sem convite: o selo é "Convite ainda não enviado" (nunca "Aguardando a vez") e aparece o bloco "O convite para <nome> ainda não foi enviado.[ Já é a vez dessa pessoa assinar.][ <motivo>][ Você poderá tentar de novo <hoje/amanhã às HH:mm / em dd/mm/aaaa às HH:mm>.]" com o botão "Reenviar convite" (`aria-label` "Reenviar convite para <nome>"). Motivo do teto, traduzido e sem número: destinatário = "Esta pessoa já recebeu muitos e-mails seus hoje."; dono = "Você atingiu o limite de e-mails enviados por hoje."; já liberado = "Já é possível tentar de novo.". O botão fica `aria-disabled` até `invite_retry_at` (campo novo de `sign_env_get`) e se habilita sozinho pelo relógio, sem rede.
- **Diálogo do reenvio:** "Enviar o convite a <nome>?", "Enviaremos um e-mail de convite para <e-mail>.", "O convite leva um link de assinatura novo.", "Depois do convite, você só poderá enviar um lembrete a esta pessoa depois de 6 horas." (montado de `INTERVALO_LEMBRETE_H`); botões "Voltar" e "Enviar convite"; sucesso: toast "Convite enviado" e uma releitura. O convite pendente fica FORA do lote "Lembrar signatários".
- **Erros novos no lembrete:** `account_suspended` ("Sua conta está suspensa para envios. Nenhum e-mail foi enviado.", no diálogo) e `identity_required` ("Para enviar e-mails, verifique seu contato antes. Nenhum e-mail foi enviado." na região de resultado, com "Verificar agora" para `#/conta/verificacao?motivo=identity_required`); no lote, motivos curtos "conta suspensa" e "identidade não verificada".
- **Linha do tempo:** tipo `invite_deferred` = "O convite para <nome> não pôde ser enviado agora" (ícone de alerta).
- **Teto:** ver P2.6-C2-3 (valores e opt-out do Yuri/DPO) e `_senv_cap` na M3.
