# Ficha da Parte: Lottus Sign / 2. Envio e acompanhamento
01/12/2026 · v0.1 (rascunho para G2) · Idealizador. Texto entregue na resposta; nada foi gravado em arquivo e nada foi executado.

Fontes lidas: o manual (Ficha da Parte), a ficha da plataforma, o plano de construção, a ficha da Parte 1, decisoes.md, pendencias.md, mapa-de-vinculos.md, ux-alinhamento.md e o esquema exportado (`/root/sign-schema.sql`, só leitura). Não consegui ler o `README.md` de `apps/sign` nem o código dos módulos (`js/views/*`) além da lista de arquivos. Os fatos abaixo sobre o banco vêm do esquema exportado; nada foi testado em produção. Preço, plano e jurídico são do Yuri e estão marcados como hipótese ou `[preencher]`.

## Objetivo
Permitir que o Remetente (conta Sign com identidade verificada na Parte 1) crie um envelope a partir de um PDF, informe signatários, ordem e validade, envie, acompanhe cada signatário, lembre ou cancele e baixe os PDFs. Também mostra ao próprio usuário os documentos que ele deve assinar. É o passo 3 e o passo 6 da jornada de ouro, mais o início do passo 7. O back-end já existe e tem RLS (`sign_env_create/list/get/cancel/remind/my_link/pdf/inbox`). Esta parte constrói o front logado e fecha as lacunas do banco que o front não resolve (T-01, ON-1, PD-10, PD-14), sempre em migração nova e não aplicada. Custo zero: o código e o link do signatário saem por e-mail, sem SMS e sem WhatsApp.

## Papéis e permissões
| Papel | Pode | Não pode |
| --- | --- | --- |
| Remetente (logado, e-mail confirmado, identidade verificada) | Listar e abrir os próprios envelopes; criar envelope; lembrar signatário pendente; cancelar envelope aberto; baixar o PDF original e o final; copiar o próprio link de assinatura quando for um dos signatários; ver os documentos que deve assinar | Ver ou alterar envelope de outro usuário; enviar sem identidade verificada; editar envelope depois de enviado; assinar pelo signatário; apagar envelope (v1) |
| Remetente sem identidade verificada | Ver a lista (vazia ou antiga) e os passos 1 e 2 do novo envio | Concluir o envio. O servidor recusa com `identity_required` e a tela leva a `#/conta/verificacao` |
| Signatário (sem conta) | Nada nesta parte. Recebe o e-mail e vai à Parte 3 | Acessar a área logada |
| Signatário que também tem conta, com o mesmo e-mail confirmado | Ver na Inbox o que deve assinar; abrir o próprio link | Ver envelopes de terceiros |
| Equipe Lottus (Admin) | Fora do Sign. Conferir cota e entrega de e-mail pelo Admin | Ler PDF de cliente por esta parte |

## Jornadas
1. **Primeiro envio (jornada de ouro, passos 3 e 6).** Documentos (vazio) > Novo envio > escolhe o PDF (passo 1) > adiciona signatários e define ordem e validade (passo 2) > revisa e envia (passo 3) > cai no Detalhe com "Enviado" e a linha do tempo.
2. **Acompanhar.** Documentos > filtra por status > abre o Detalhe > vê quem abriu, quem assinou, quem falta > lembra quem está pendente (só depois de 6 h do último lembrete).
3. **Cancelar.** Detalhe > Cancelar > confirmação destrutiva > status "Cancelado"; links pendentes deixam de funcionar e os signatários notificados recebem aviso.
4. **Concluído.** Todos assinaram > Detalhe "Assinado" > baixa o PDF original e o PDF final com o relatório (o final depende de 3.5).
5. **Recusa.** Um signatário recusa na Parte 3. O banco cancela o envelope inteiro. O Detalhe mostra "Recusado", o motivo e quem recusou, não apenas "Cancelado".
6. **Remetente que também assina.** O remetente se inclui como signatário. Em ordem sequencial, quando chega a vez dele, o Detalhe oferece "Copiar meu link" e "Assinar agora" (`sign_env_my_link`) em vez de depender do e-mail.
7. **Inbox.** A pessoa abre "Documentos para assinar" e vê o que deve assinar, a vez dela (`waiting`) e o que já assinou. Abre `assinar.html?t=` por `sign_env_my_link` (envelopes Sign) ou `sign_my_link` (coleções de fundos do Partners).
8. **Vindo do e-mail do remetente.** O e-mail "X assinou" ou "X recusou" leva ao Detalhe do envelope. Se a sessão expirou, entra e volta ao Detalhe.

## Seções em ordem de construção (escopo enxuto)
Ordem do plano de construção: 2.1 > 2.3/2.4/2.5 > (Parte 3) > 2.2/2.7 > 2.6/2.8 > 2.9. A numeração mantém 2.1 a 2.9, como no plano.

**2.1 Lista de documentos (`#/documentos`).** Substitui a tela "em construção". Lê `sign_env_list` e mostra uma linha por envelope: nome, signatários (nome e status de cada um, resumido), status, última atualização e ação. Usa a tabela no desktop e `.list-row.dup` no celular (decisão 5 do ux-alinhamento). Tem filtro por status e busca por nome, ambos locais. A ação principal "Novo envio" fica em `.page-head`. Cada linha abre o Detalhe. Estados: carregando, vazio com CTA, erro com "Tentar de novo", muitos dados (paginação ou "carregar mais" no cliente, ver RN15). O mapa único `STATUS` e a função `statusTag(s)` (ux-alinhamento, item 5) nascem aqui e passam a ser a única fonte dos selos nas Partes 2 e 4.

**2.3 Novo envio, 3 passos (`#/envio/novo/1..3`).** Assistente com `.ob-steps` (mesmo padrão do onboarding). O passo 1 escolhe o PDF por seletor ou arrastar. O navegador valida tipo, assinatura `%PDF-` e tamanho (até 10 MB, como no servidor) e pede o nome do documento (1 a 140 caracteres, pré-preenchido com o nome do arquivo) e a mensagem opcional (até 1000 caracteres). Aqui aparece o aviso de documentos que exigem forma legal específica (J-04, texto `[preencher]`). O passo 2 é a 2.4; o passo 3 é a 2.5. O estado do assistente fica na memória da sessão do navegador e o botão Voltar não perde o que foi digitado. Não há rascunho no servidor, porque `sign_env_create` é atômico e não existe status "rascunho" no banco. O PDF nunca vai para `sessionStorage` por causa do tamanho. A escolha do envio do PDF fica atrás de uma interface única (`enviarPdf`), para a 2.9 trocar `pdf_b64` por Storage sem mexer nas telas.

**2.4 Signatários e ordem (passo 2).** Lista de 1 a 10 signatários com nome (mínimo 3 caracteres), e-mail, CPF com dígito verificador e papel opcional (até 60 caracteres). Tem opção de ordem (todos juntos ou sequencial, com reordenação por botões acima e abaixo, acessível por teclado e sem depender de arrastar), validade (1 a 90 dias, padrão 30) e botão "Incluir a mim como signatário", que pré-preenche com o próprio e-mail e o `profiles` do remetente (sem copiar para outro lugar). E-mail repetido é recusado na tela e no servidor (`duplicate_signer`). A agenda de contatos (6.2) entra aqui depois, sem mudar o passo. Os dados dos signatários são de terceiros e vão só para `sign_env_signers`; nada é guardado em `localStorage`.

**2.5 Revisão e envio (passo 3).** Resumo somente leitura: documento (nome, tamanho, código SHA-256 calculado no navegador, que o servidor confere), signatários com CPF mascarado, ordem, validade, nível de assinatura que o signatário receberá (Avançada; Qualificada só se o signatário usar ICP, o que é Parte 3), mensagem e o que acontece depois do envio. Um único botão "Enviar para assinatura" chama `sign_env_create`, protegido contra duplo clique (RN8). Traduz cada erro do servidor em texto próprio com saída: `identity_required` leva a `#/conta/verificacao`; `plan_limit` e `daily_limit` mostram o limite e como voltar sem perder os dados; `invalid_pdf`, `invalid_signer`, `duplicate_signer` voltam ao passo certo com o campo marcado. Sucesso leva ao Detalhe com toast. Aceite do método (J-01) e aviso J-04 aparecem com texto `[preencher]` e travam o G7, não o G4.

**2.2 Detalhe e linha do tempo (`#/documentos/<id>`).** Lê `sign_env_get`. Cabeçalho com nome, status, datas (criado, expira, concluído) e código. Cartão de signatários com status, papel, enviado, visto, assinado, recusa com motivo e hash da assinatura. A linha do tempo vem de `events`: `created`, `sent`, `viewed`, `reminder_sent`, `cpf_mismatch`, `signed`, `declined`, `cancelled` e `completed`. O texto de cada evento é fixo e vem de um mapa único, e `cpf_mismatch` aparece como "tentativa de confirmação falhou", sem mostrar o CPF digitado. Mostra a ação por contexto: Lembrar, Cancelar, Copiar meu link, Baixar. IP e navegador do signatário ficam dentro de "Detalhes técnicos" e só para o dono. Este é o destino dos links de e-mail "assinou" e "recusou" (ver risco R1).

**2.7 Baixar PDFs.** No Detalhe: "Baixar original" (`sign_env_pdf`, só dono) sempre; "Baixar PDF assinado com relatório" só com status Assinado, gerado pelo gerador compartilhado com 3.5 e 4.4 (`pdfdoc.js`). O nome do arquivo é derivado do nome do documento, sanitizado e sem dado pessoal. Os estados são: gerando (barra e botão desativado), erro com nova tentativa, PDF indisponível e sem permissão. Depende de 3.5 para o PDF final e de 2.9 para o original quando for movido para Storage.

**2.6 Lembrar, cancelar, copiar meu link.** Três ações no Detalhe e na linha da lista (menu de ação). Lembrar usa `sign_env_remind` por signatário pendente e já notificado, com limite de 6 h por signatário no servidor. A tela mostra "Você poderá lembrar de novo em HH:MM", calculado a partir de `last_remind_at`, que precisa ser exposto em `sign_env_get` (hoje não é, ver R5). Cancelar usa `sign_env_cancel` com `confirm()` destrutivo, foco inicial em Cancelar e texto que diz o que acontece. Copiar meu link usa `sign_env_my_link`, só quando o e-mail do usuário é o de um signatário pendente e é a vez dele. Como cada chamada gera um token novo e invalida o anterior, a tela avisa isso. Copiar usa a área de transferência, com alternativa de selecionar o texto se o navegador recusar.

**2.8 Inbox (documentos que devo assinar).** Nova rota (`#/documentos/para-assinar`, aba na lista ou item da lista; decisão do Designer). Lê `sign_env_inbox` (envelopes do Sign, por e-mail confirmado) e `sign_my_documents` (coleções de fundos do Partners, outra fonte, mostrada em grupo separado com o nome do fundo). Marca "Aguardando a sua vez" quando `waiting`. Abrir leva a `assinar.html?t=` com o token de `sign_env_my_link` ou `sign_my_link`. Documentos já assinados ficam em "Concluídos". O `sign_my_documents` não foi testado localmente (T-06; faltam tabelas de outras plataformas): ficará não verificado até haver ambiente ou branch.

**2.9 PDF em Storage (T-01).** Migra o PDF de `sign_envelopes.pdf_b64` (texto com até 14,5 MB) para bucket privado do Supabase Storage. Cada arquivo tem caminho por envelope e política que só o dono lê. O signatário lê só por URL assinada de curta duração emitida por RPC com token válido (Partes 3 e 4). O banco guarda `storage_path` e o `sha256`. Migração em duas etapas e reversível: coluna nova e leitura dupla, depois cópia do que já existe e só então remoção de `pdf_b64`. Fica por último, antes do release, mas as telas 2.3, 2.7, 3.1 e 4.3 já nascem atrás da interface única para só essa camada mudar.

## Dependências
Entre as seções da Parte 2:
- 2.1 vem primeiro. Cria `STATUS`/`statusTag`, a rota `#/documentos` e o padrão de lista, usados por todas as demais.
- 2.3 > 2.4 > 2.5 formam um fluxo único e são verificados juntos. 2.5 depende de 2.1 (destino) e de 2.2 (para onde vai depois de enviar); até a 2.2 existir, o envio vai para a lista com o novo item em destaque.
- 2.2 depende de 2.1 e, para o teste da jornada completa, das Partes 3.1 a 3.5 (sem signatário assinando, os estados Assinado e Recusado só se testam com dado de teste no Postgres local).
- 2.7 depende de 2.2, de 3.5 (gerador do PDF final) e, depois, de 2.9.
- 2.6 depende de 2.2. O copiar link só faz sentido com 3.1 para verificar o resultado.
- 2.8 depende de 2.1 (lista) e de 3.1 (abrir `assinar.html`); usa `sign_my_documents`, que é do Partners.
- 2.9 fecha a parte e dispara reverificação de 2.3, 2.7, 3.1 e 4.3 (regra 14).

Com a Parte 1: o shell e a guarda de rota (1.0), a identidade verificada (1.5) e `identity_required` (envio recusado leva à 1.5), `profiles` (nome do remetente, R3 resolvido) e o CPF do remetente. Alteração em `ui.js`, `shell.js`, `router.js` ou `styles.css` dispara reverificação de todas as telas já aprovadas. Com as partes seguintes: 3 (link do signatário e o PDF final), 4 (relatório e código), 5 (quando existir `#/plano`, os erros `plan_limit` e `daily_limit` ganham link para ele; até lá a mensagem não tem link morto), 6 (agenda no passo 2.4).

## Regras de negócio transversais
RN1. Só envia quem tem e-mail confirmado e identidade verificada (contato verificado ou certificado válido). A regra é do servidor (`identity_required`). A tela só antecipa o motivo e leva à `#/conta/verificacao`.
RN2. Nenhuma RPC recebe o id do dono. Todas usam a sessão (`auth.uid()`). Envelope de outro usuário responde `not_found`, igual a "não existe".
RN3. PDF: só `application/pdf` com cabeçalho `%PDF-`, até 10 MB; nome do documento de 1 a 140 caracteres; mensagem até 1000. O SHA-256 é calculado no navegador e conferido com o do servidor; se divergirem, o envio é recusado e mostrado como "arquivo alterado no envio, tente de novo".
RN4. De 1 a 10 signatários por envelope. Nome com pelo menos 3 caracteres, e-mail válido e único no envelope, CPF com dígito verificador (só dígitos, validado no servidor). CPF e nome de terceiros são dado do envelope (prova); a duplicidade com `profiles` fica registrada como T-02/PD-15 e não é copiada para outro lugar.
RN5. Validade de 1 a 90 dias, padrão 30. Depois do vencimento o status derivado é "Expirado" e nenhuma ação de lembrar ou assinar está disponível. Validade não pode ser editada depois do envio (v1).
RN6. Ordem: "todos ao mesmo tempo" (todos notificados no envio) ou "sequencial" (só o primeiro; os demais são notificados quando o anterior assina). Em sequencial, "Lembrar" e "Copiar meu link" só valem para quem já foi notificado e é a vez dele (`not_your_turn`).
RN7. Status exibido, derivado só de `sign_env_get`/`sign_env_list` (uma função pura testada): Expirado se `status='open'` e `expires_at` passou; Cancelado se `cancelled` sem recusa; Recusado se algum signatário `declined`; Assinado se `completed`; Aguardando se `open` e ao menos um já assinou; Enviado se `open` e ninguém assinou. Rascunho não existe na v1 (hipótese: não há rascunho no servidor; o Designer decide se o selo sai do mapa). Selos sempre com ícone e texto.
RN8. Envio idempotente na tela: o botão fica desativado durante a chamada e a tela guarda uma chave de tentativa; duplo clique ou F5 no meio não cria dois envelopes. O `sign_env_create` atual não é idempotente e cada chamada consome cota, então se o teste provar duplicidade, a correção vira migração nova (chave de idempotência por usuário). Não há mudança em RPC sem prova em teste (decisão de 24/11).
RN9. Limites do servidor, mostrados antes de estourar e traduzidos depois: 30 envios por 24 h (`daily_limit`), cota do plano (`plan_limit`) e conta suspensa (`account_suspended`). Valores do plano são os de `sign_plans` (Grátis 3, Essencial 20, Profissional 80, Empresa 300): hipótese do Yuri, não editada aqui.
RN10. Lembrar: no máximo 1 a cada 6 h por signatário (`too_soon`), só para pendente, notificado e dentro da validade. Cancelar: só envelope aberto e não expirado na tela. O servidor hoje aceita cancelar um aberto vencido, e a tela não oferece isso (comportamento a confirmar em teste). Cancelar invalida os tokens pendentes e avisa por e-mail quem já tinha sido notificado.
RN11. Recusa de um signatário cancela o envelope para todos (comportamento do banco). A tela explica isso e nunca mostra só "Cancelado" para um envelope recusado (RN7).
RN12. Copiar meu link: o servidor gera um token novo (`env_...`) e invalida o anterior. O token só existe na resposta e na área de transferência; nunca é gravado em `localStorage`, URL de navegação, log ou console. Só o e-mail confirmado do usuário que coincide com o do signatário pode pedir.
RN13. Dados de terceiros na tela: CPF dos signatários mascarado por padrão (ex.: `***.456.789-**`), com "Mostrar" só no Detalhe e só para o dono. Hoje `sign_env_get` devolve o CPF completo (PD-14); a máscara no servidor é migração desta parte. Nome de signatário passa por regra de texto seguro sem caracteres invisíveis e sem exigir 2 palavras (PD-10). IP e navegador só no Detalhe técnico.
RN14. Todo texto vindo do usuário ou de terceiros (nome do documento, signatário, mensagem, motivo da recusa) é inserido por DOM com `textContent`, nunca por `innerHTML`. Nenhum PDF é lido como HTML nem aberto em `iframe` sem sandbox. Download por Blob com `Content-Type` fixo.
RN15. A lista não pode crescer sem limite: `sign_env_list` hoje devolve todos os envelopes do usuário com todos os signatários. A tela pagina no cliente (50 por vez). Se a medida passar de meta com volume realista, a paginação vai para o servidor em migração nova.
RN16. O PDF é dado pessoal e prova. Não há exclusão de envelope pelo usuário na v1. Retenção, base legal, eliminação e atendimento ao titular: `[preencher]` (jurídico, J-02). A tela mostra o texto-placeholder `[preencher]` apenas em homologação e o release (G7) fica bloqueado.
RN17. Toda escrita é por RPC `sign_*` com `grant execute` explícito e portão `_sign_aal_ok` (29 RPCs já cobertas). Qualquer RPC nova desta parte entra no teste `t-seg-db`.
RN18. Entrega por e-mail em custo zero: o convite, o lembrete e os avisos saem pela fila (`_send_email`/`sign_outbox`, `sign-messenger`, T-07). O canal WhatsApp fica pronto e desligado (`sign_messaging_config`). A tela diz "enviamos por e-mail", nunca "SMS" nem "WhatsApp". Se o e-mail falhar ou voltar, o Detalhe mostra "Entrega não confirmada" quando a fila trouxer esse estado; se não trouxer, isso fica `[preencher]`/pendência e não é prometido.
RN19. Nenhum texto jurídico inventado: aceite do método (J-01), aviso de forma legal (J-04), nível de assinatura e retenção aparecem como `[preencher]`. Promessas na tela: só "Avançada" (decisão de 24/11), sem "equivale a firma reconhecida".
RN20. Os links de e-mail para o Detalhe usam a rota real (`https://sign.lottusfinance.com.br/#/documentos/<id>`); `assinar.html?t=` e `verificar.html?c=` não mudam de endereço.
RN21. O PDF e os dados do envelope ficam no mesmo envelope (fonte única). O nome do remetente na evidência vem de `profiles` (R3, resolvido). A lista, o Detalhe e o PDF final leem os mesmos campos, sem cópia.

## Estados obrigatórios (em toda seção)
- Carregando (`.empty > .spinner` com `role=status`), vazio (com CTA), erro de rede com "Tentar de novo", sem permissão (sessão expirada leva a `#/entrar` com retorno à rota de origem, que precisa estar na lista branca do roteador, e `identity_required` leva à Verificação), sucesso (toast discreto) e muitos dados.
- Específicos: envelope inexistente ou de outro usuário (mesma tela "Documento não encontrado", com "Ir para Documentos"); envelope expirado, cancelado, recusado, concluído (ações indisponíveis explicadas, nunca botão sem efeito); signatário sem vez (sequencial); lembrete antes de 6 h (com a hora); upload com arquivo inválido, grande demais, protegido por senha ou corrompido; PDF que o navegador não consegue ler (permite enviar mesmo assim? decisão do Arquiteto); envio com falha no meio da rede (a tela não mostra "enviado" por dedução, consulta a lista antes de deixar tentar de novo, RN8); `plan_limit`, `daily_limit`, `account_suspended`; e-mail do signatário com bounce (RN18); sessão expirada no meio do assistente (preserva o digitado, exceto o PDF, que o usuário escolhe de novo); duas abas (cancelar em uma atualiza a outra ao focar).
- Todo estado sem beco sem saída; 320 px a monitor grande sem cortes (nome de documento de 140 caracteres, 10 signatários, e-mail de 160 caracteres, zoom 200%); foco no h1 a cada rota.

## Critérios de aceite da Parte (testáveis)
1. Remetente com identidade verificada cria envelope com PDF de 1 MB e 2 signatários, vê o Detalhe com "Enviado" e os e-mails entram na fila (`sign_outbox`) com o link; sem identidade, o servidor recusa com `identity_required` e a tela leva à Verificação.
2. Dois usuários diferentes: nenhum lista, abre, baixa, cancela ou lembra envelope do outro (teste de RLS e RPC com duas contas, incluindo `sign_env_pdf` e `sign_env_my_link`).
3. Ordem sequencial: só o primeiro signatário é notificado no envio; o segundo só depois da assinatura do primeiro; "Lembrar" do segundo antes disso é recusado com mensagem clara.
4. Lembrar duas vezes em menos de 6 h: o segundo é recusado e a tela mostra o horário de liberação; depois do prazo funciona e cria o evento `reminder_sent`.
5. Cancelar muda para "Cancelado", invalida os tokens pendentes (abrir `assinar.html?t=` antigo mostra link inválido) e a ação some do Detalhe.
6. Recusa de um signatário (Parte 3) aparece como "Recusado", com o motivo, e os demais ficam sem ação.
7. Status derivado: uma tabela de casos (aberto sem assinaturas, aberto com 1 assinatura, expirado, cancelado, recusado, concluído) passa na função `statusTag` e na lista, com ícone e texto.
8. Upload: PDF com mais de 10 MB, arquivo que não é PDF (renomeado) e PDF corrompido são recusados na tela, e o servidor recusa o mesmo arquivo se enviado direto por RPC.
9. Duplo clique em "Enviar" e F5 durante o envio criam no máximo um envelope e consomem no máximo uma unidade da cota.
10. `plan_limit` e `daily_limit` mostram mensagem própria, sem perder os dados digitados e sem link morto.
11. "Copiar meu link" só aparece para o signatário que é o próprio usuário e é a vez dele; o token anterior deixa de funcionar; o token não aparece em URL, console nem `localStorage`.
12. Download do original confere byte a byte (SHA-256) com o enviado; o PDF final só existe com status Assinado (depende de 3.5).
13. Inbox: o usuário vê o que deve assinar (Sign e fundos), a vez de cada um, e abre o link; não vê documento de outro e-mail.
14. Texto de usuário com `<script>`, aspas e emoji aparece literal em todas as telas; busca por "null", "undefined", "[object Object]" nos nós de texto em cada estado não acha nada (M-CHK).
15. CPF de terceiro aparece mascarado por padrão e nunca em log, URL ou toast.
16. Nenhuma RPC nova sem `grant execute` explícito e sem entrada em `t-seg-db`; nenhuma coluna de pessoa duplicada fora do aprovado (auditoria do `auditor-dados`).
17. Duas abas: cancelar em uma é refletido na outra sem recarregar manualmente.
18. 2.9: depois da migração, abrir, baixar e verificar documentos antigos e novos funciona; o signatário não consegue ler o PDF de outro envelope trocando o id; os testes de 2.3, 2.7, 3.1 e 4.3 passam de novo.
19. Todas as seções funcionam em 320, 360, 390, 768, 1280 e 1920 px, sem corte e sem beco sem saída; capturas abertas e olhadas pelo verificador, e não só medidas.
20. `node scripts/check.mjs` sem erros; links de volta de cada tela atualizados no `mapa-de-vinculos.md`.

## Metas de desempenho (medir, não estimar)
- Lista (`sign_env_list`) com 200 envelopes de 3 signatários: p95 do banco ≤ 150 ms (meta do manual) e tela utilizável em ≤ 1 s com gzip. Medir também com 1.000 envelopes.
- Detalhe (`sign_env_get`): p95 ≤ 150 ms; não deve trazer o PDF.
- Envio de PDF de 10 MB: tempo medido em 3G rápido simulado e em Wi-Fi, com barra de progresso. Meta provisória (hipótese): confirmar em até 10 s em Wi-Fi. O corpo da requisição passa de 13 MB em base64; medir memória no celular e conferir o limite de requisição do projeto antes de prometer 10 MB (não medido).
- JS de entrada da área logada: respeitar a meta do manual (200 KB comprimidos na tela inicial; hoje ~48 KB). Cada seção declara o aumento de gzip; passos do assistente e geração de PDF por `import()`.
- Download do PDF final: geração em ≤ 3 s para 20 páginas (hipótese, a medir).
- `sign_env_list` e `sign_env_get`: acrescentar o custo do portão `_sign_aal_ok` já medido (~0,4 ms no p95); qualquer RPC nova passa por EXPLAIN com 10 mil linhas.

## Riscos
- R1 (confirmado no esquema exportado, alta). `sign_env_public_decline` e `sign_env_public_submit` mandam "Ver detalhes" e "Acompanhar" para `https://sign.lottusfinance.com.br/app.html#/doc/<id>`, e `app.html` não existe em `apps/sign`. O e-mail de recusa e o de progresso hoje levam a um link morto. A correção é rota nova (`#/documentos/<id>`, RN20) e migração do texto desses e-mails (é Parte 3, mas o destino é da 2.2: registrar e combinar a ordem).
- R2 (alta). Duplicidade no envio (RN8) e consumo de cota por clique duplo.
- R3 (alta). T-01: PDF base64 no mesmo registro cresce sem limite. `sign_env_list` e `sign_env_get` não trazem o PDF, mas qualquer `select *` sim. Mover para Storage é a única forma de escalar. Limite do Storage gratuito do Supabase a conferir (não medido) antes de prometer custo zero.
- R4 (média). Entrega de e-mail depende do Auth/SMTP e da função `sign-messenger`, ausentes do repositório (T-07, A12-M3): a cota baixa do SMTP padrão pode bloquear convites de todos. Em custo zero, o Detalhe precisa mostrar com honestidade que "o e-mail saiu da fila", não "chegou".
- R5 (média). `sign_env_get` não devolve `last_remind_at`, e o texto "pode lembrar de novo às HH:MM" exige esse campo. Sem ele, a tela mostra o erro `too_soon` depois de clicar. Corrigir em migração nova, sem alterar a assinatura.
- R6 (média). ON-1: `sign_env_create` não checa `profile_complete`/`onboarding_done`; quem chamar a RPC direto com contato verificado e perfil vazio consegue enviar. Decisão do Arquiteto antes da 2.5.
- R7 (média). PD-14 (CPF completo de terceiros no `sign_env_get` e na lista de contatos, oráculo `cpf_in_use`) e PD-10 (nome de signatário sem texto seguro) tocam a LGPD; entram nesta parte como migração nova, não aplicada.
- R8 (média). `sign_my_documents`/`sign_my_link` dependem de tabelas do Partners e não foram executados localmente (T-06): a 2.8 não pode ser aprovada para essa fonte sem ambiente que as tenha. A parte de envelopes do Sign pode ser aprovada separada e a outra fica "não verificado".
- R9 (média). Pré-visualização do PDF: não há leitor (apenas `pdf-lib`, que não renderiza) e a CSP atual não foi revisada para `blob:`/`object-src`. Decisão do Arquiteto e do Designer: a v1 pode não ter pré-visualização, só nome, tamanho, páginas e código SHA-256 (hipótese enxuta).
- R10 (baixa). Mudança em `ui.js`, `shell.js`, `router.js` e `styles.css` reabre todas as telas aprovadas (regra 14); `STATUS`/`statusTag` é compartilhado com as Partes 3 e 4.
- R11 (baixa). A10-B3: a guarda de rota confia na sessão local e, se `sign_me` voltar 401, o shell monta e o aviso vem depois; ela deve ser tratada na 2.1, que é a primeira tela de dados.
- R12 (baixa). Cancelar por duas abas ou por e-mail de recusa ao mesmo tempo: o servidor responde `not_open`; a tela precisa mostrar "já estava cancelado" e atualizar o estado, não erro genérico.
- R13 (baixa). Texto da fila `sign_outbox` guarda e-mail de terceiros para sempre (PD-16, H-4): retenção é do Yuri.

## Fora do escopo
Editar envelope enviado, rascunho no servidor, duplicar ou reenviar como novo, excluir envelope, assinatura em lote, modelos, campos posicionados no PDF, anexos extras, vários documentos por envelope, API, e-mail personalizado por signatário, lembrete automático, SMS e WhatsApp ativos, carimbo do tempo ICP (J-03), agenda de contatos (Parte 6, só entra no passo 2.4 depois), vínculo de empresas (Parte 7), tela de plano e histórico (Parte 5), troca de CPF.

## Decisões em aberto
| ID | Decisão | Quem | Recomendação |
| --- | --- | --- | --- |
| P2-01 | Mapa de status da RN7 (Rascunho some? Enviado vs Aguardando) e rótulos | Designer | Adotar a RN7 e tirar Rascunho do mapa |
| P2-02 | Idempotência do envio (RN8): só na tela, ou chave no servidor | Arquiteto | Tela primeiro; servidor se o teste provar duplicidade |
| P2-03 | ON-1: exigir `profile_complete` no `sign_env_create` | Arquiteto | Exigir, em migração nova |
| P2-04 | `last_remind_at` em `sign_env_get`, máscara de CPF (PD-14), texto seguro de nome (PD-10) | Arquiteto | Uma migração única da Parte 2, não aplicada |
| P2-05 | Paginação da lista no cliente ou no servidor (RN15) | Arquiteto | Cliente na v1, medir |
| P2-06 | Pré-visualização do PDF (R9) | Arquiteto, Designer | Sem pré-visualização na v1 |
| P2-07 | Estrutura da Storage: bucket único com caminho `owner/envelope`, leitura do signatário por URL assinada e migração dos PDFs já existentes | Arquiteto | Migração em duas etapas e reversível (2.9) |
| P2-08 | Inbox: aba dentro da lista ou rota própria; juntar ou separar Sign e fundos | Designer | Rota própria, dois grupos |
| P2-09 | Cancelar envelope vencido (servidor aceita, tela não oferece) | Arquiteto | Manter assim e testar |
| P2-10 | Rota do Detalhe e correção do link dos e-mails (R1), combinada com a Parte 3 | Arquiteto, Maestro | `#/documentos/<id>` e migração nos e-mails de recusa e progresso |
| P2-11 | Exibir "Entrega do e-mail" (RN18) só se a fila der o estado | Arquiteto | Só se existir; sem prometer |
| P2-12 | Meta de tempo de envio de 10 MB e limite de requisição do projeto | Arquiteto | Medir antes de fixar |

## O que depende do Yuri
1. Jurídico (todos `[preencher]`): texto do aceite do método (J-01, art. 4º §1º da Lei 14.063), aviso de documentos com forma legal obrigatória (J-04), Termos, Privacidade, retenção, eliminação e canal do DPO (J-02, RN16, H-4, PD-16). Bloqueiam o G6/G7, não a construção.
2. Preço e plano: valores de `sign_plans` (Grátis 3, Essencial R$ 39 e 20, Profissional R$ 99 e 80, Empresa R$ 249 e 300) são hipótese. Esta parte só mostra o que o banco devolver e não altera nada. Limite diário de 30 envios por 24 h: confirmar se fica.
3. Produção: aplicar migrações da Parte 2 (e as da Parte 1, ainda não aplicadas) só com OK, backup e transação única (PD-20). Conferir em leitura as tabelas `sign_*` (T-08) e a ordem de aplicação.
4. Serviço pago e infraestrutura: SMTP próprio (A12-M3, R4); Edge Function `sign-messenger` fora do repositório (T-07); limite do Storage gratuito e do tamanho de requisição (R3, P2-12). Qualquer custo extra é decisão do Yuri.
5. Apagar dados: a migração da 2.9 remove `pdf_b64` depois da cópia. Só executa com OK e backup.
6. Escopo: confirmar que a v1 sai sem rascunho, sem editar envio, sem pré-visualização e sem excluir envelope (P2-01, P2-06).

## Próximo passo
G2 desta ficha com o Yuri (ou autônomo registrado em decisoes.md), depois a micro-especificação da 2.1 (`idealizador`, `arquiteto`, `designer`). Pendências novas a registrar no `pendencias.md`: R1 (links de e-mail para `app.html`), R5 (`last_remind_at`), P2-02 a P2-12, e reclassificar ON-1, PD-14, PD-10 e T-01 como "em andamento (Parte 2)".

Arquivos relevantes consultados (todos absolutos): `/home/user/lottusfinance/docs/agente/sign/plano-de-construcao.md`, `/home/user/lottusfinance/docs/agente/sign/ficha-da-plataforma.md`, `/home/user/lottusfinance/docs/agente/sign/parte-1-conta-e-identidade.md`, `/home/user/lottusfinance/docs/agente/sign/decisoes.md`, `/home/user/lottusfinance/docs/agente/sign/pendencias.md`, `/home/user/lottusfinance/docs/agente/sign/mapa-de-vinculos.md`, `/home/user/lottusfinance/docs/agente/sign/ux-alinhamento.md`, `/home/user/lottusfinance/docs/agente/sign/ambiente-local.md`, `/root/sign-schema.sql` (somente leitura).
