# Design: tela de resgate com pagamento só dos juros (Partners, lote 6)

Base: `spec-resgate-juros.md` (regras do Maestro, decisão do Yuri de 09/12/2026) e o código atual em `apps/partners/js/series.js` (newRedemption, redemptionDrawer, redemptionsTab) e `apps/partners/styles.css`. Este documento não altera código nem regra de negócio. Valores de regra que a spec deixa em aberto estão na seção 12 (perguntas).

## 1. Princípios
- Uma ação principal por tela: o botão do rodapé muda de rótulo conforme o tipo ("Criar resgate" ou "Pagar juros"); Cancelar é secundário.
- Moeda `R$ 1.234,56`, data `dd/mm/aaaa`, quantidade com `qty()`, P.U. com `pu()` (funções já usadas no arquivo).
- Sem beco sem saída: todo estado bloqueado explica o motivo e oferece uma saída (trocar tipo, trocar posição, fechar).
- Resgate já vale ao criar; pagamento ao investidor fica na Tesouraria (texto atual mantido).

## 2. Contexto de largura (320 a 2560 px)
- Abaixo de 768 px o app mostra só "use o computador" (media query em `styles.css` ~linha 1750); o painel não precisa ser desenhado para 320 a 767 px. Mesmo assim a regra `@media (max-width: 560px)` do `.fgrid` e `.modal.drawer` (sem raio) continua valendo e não pode ser quebrada.
- O painel é o `B.drawer` existente: `width: min(580px, 100%)`, altura total, cabeçalho e rodapé fixos, só o corpo rola. Não cresce acima de 580 px: em 1024, 1440, 1920 e 2560 px ele fica colado à direita com o fundo escurecido, sem alterar a largura.
- Em 768 px (pior caso): 580 px de painel, 30 px de margem interna, 520 px úteis. A prévia usa 2 colunas (cada uma com 250 px) e o cartão de posição usa 3 + 2 minicards; nada é cortado, rótulos quebram em até 2 linhas, valores nunca quebram (usar `white-space: nowrap` nos valores; o maior, `R$ 99.999.999,99`, cabe em 18 px de fonte em 250 px).
- Altura mínima suportada: 600 px. O corpo rola; cabeçalho e rodapé permanecem visíveis.

## 3. Fluxo
1. Entradas: botão "Novo resgate" (aba Resgates), "Aceitar" em Solicitações (pré-preenche investidor, série e quantidade; tipo = Quantidade) e, se existir, atalho "Pagar juros" na posição (pré-seleciona tipo = Só rendimentos).
2. Painel abre e mostra "Carregando posições…" enquanto `partner_positions` responde.
3. Pessoa escolhe a posição (investidor + série). O cartão de posição carrega.
4. Pessoa escolhe o tipo no segmentado; os campos mudam. Data padrão = hoje.
5. Prévia recalculada 300 ms após a última alteração (como hoje, `partner_redemption_preview`; precisa aceitar o tipo e o valor, ver seção 12).
6. Botão principal habilita só com prévia válida. Clique cria, mostra toast, fecha o painel e atualiza a lista.
7. Falha ao criar: caixa de erro no corpo do painel, painel permanece aberto com os dados.

## 4. Wireframe em texto (largura útil 520 px)
```
+--------------------------------------------------------------+
| Novo resgate                                              [X]|
| Resgate ou pagamento de juros das debêntures de um           |
| investidor. IR e IOF incidem sobre o rendimento. O resgate   |
| vale ao criar; o pagamento ao investidor fica na Tesouraria. |
+--------------------------------------------------------------+
| POSIÇÃO                                                      |
| [ Maria Souza · Série 3 (120 debêntures)               v ]   |
|                                                              |
| (cartão de posição, .sumcard)                                |
|  Posição de Maria Souza na Série 3                           |
|  [Quantidade ][Aplicado    ][Valor atual ]    <- .mini-row   |
|  [120        ][R$ 120.000,00][R$ 131.450,20]                 |
|  [Rendimento acumulado][Rendimento já pago]                  |
|  [R$ 11.450,20        ][R$ 3.000,00       ]                  |
|  Valor atual calculado em 09/12/2026.                        |
|                                                              |
| TIPO DE RESGATE                                              |
| [ Quantidade | Valor | Só rendimentos | Tudo ]   <- .seg     |
|  (texto de ajuda do tipo escolhido, 1 linha)                 |
|                                                              |
| (campos por tipo; ver seção 6)                               |
| [ Data do resgate  09/12/2026 ]                              |
|                                                              |
| (aviso de regra da série, se houver, ver seção 8)            |
|                                                              |
| PRÉVIA                                          <- .sumcard  |
|  P.U.            Valor bruto       Rendimento                |
|  R$ 1.095,41     R$ 11.450,20      R$ 11.450,20              |
|  IOF             IR                Líquido ao investidor     |
|  R$ 0,00         R$ 1.717,53       R$ 9.732,67  (destaque)   |
|  Posição depois do resgate                                   |
|  Quantidade 120 (sem alteração)  ·  Valor R$ 120.000,00      |
+--------------------------------------------------------------+
| [Cancelar]                                  [Pagar juros]    |
+--------------------------------------------------------------+
```

## 5. Componentes reaproveitados (nenhum novo token)
| Uso | Componente existente |
|---|---|
| Painel lateral, cabeçalho, rodapé | `B.drawer({title, subtitle, body, foot})`, `.modal.drawer` |
| Seção "Posição" | `.fsec` + `h3` + `select.input` (como hoje) |
| Cartão de posição | `.sumcard` contendo `.mini-row` com `B.mini(rótulo, valor, subtexto)` (mesmo usado em `redemptionDrawer`); `.mini-card` flex 1 1 150px |
| Tipo de resgate | `.seg` (botões `button`, `.on` no ativo), 4 opções |
| Campos | `.fgrid` (2 colunas) + `.field` + `label` + `input.input` com `data-mask="date"` para data, `inputmode="decimal"` para quantidade e valor |
| "Resgatar tudo" parcial vs total (juros) | `.switch-row` + `.switch` |
| Prévia | `.sumcard` (grade de pares rótulo/valor `span.small.muted` + `b`, como hoje) |
| Erros | `.error-box` (hidden por padrão) |
| Rótulo Tipo | `.tag` (`.brand` para Juros, sem modificador para Resgate) |
| Lista, filtros, paginação | `table.deb`, `.table-wrap`, `B.ui.pager`, `.btn.ghost.sm` |
| Confirmação destrutiva | `B.confirmAction({danger:true})` |
Mudança de CSS permitida (só se faltar): `.sumcard .mini-v { white-space: nowrap }`, e `.seg` com 4 botões em 520 px (cada um ~125 px; "Só rendimentos" cabe em 13,5 px, se não couber quebra em 2 linhas com `min-height` mantido). Nada além disso.

## 6. Campos por tipo
Todos mostram sempre: Posição (select) e Data do resgate. O segmentado troca só o bloco do meio. Valores já digitados são preservados ao alternar quando fizer sentido (Quantidade e Valor são independentes).

| Tipo | Campo | Regras de campo | Ajuda (texto) |
|---|---|---|---|
| Quantidade | "Quantidade de debêntures" | número decimal PT-BR, > 0, <= quantidade da posição; erro: "Informe a quantidade" (vazio), "A quantidade não pode passar de 120 debêntures" | "Resgata essa quantidade de debêntures pelo valor de hoje." |
| Valor | "Valor bruto desejado (R$)" | máscara de moeda, > 0, <= valor atual da posição; mostra, somente leitura, "Equivale a X debêntures" vindo da prévia | "Informe o valor bruto. O sistema calcula a quantidade de debêntures." |
| Só rendimentos | switch "Pagar todo o rendimento disponível" (ligado por padrão). Desligado, aparece "Valor bruto a pagar (R$)" | valor > 0 e <= rendimento disponível; erro: "O valor passa do rendimento disponível (R$ 11.450,20)" | "Paga só o rendimento e mantém as debêntures. O rendimento volta a contar do zero a partir da data do pagamento." |
| Tudo | sem campo; mostra "Quantidade: 120 debêntures" somente leitura | nenhuma | "Resgata toda a posição." |

Observações:
- Hoje existe o switch "Resgatar tudo" ao lado da quantidade; ele é substituído pelo tipo "Tudo" (comportamento equivalente: quantidade = posição inteira).
- Rótulo do botão principal: "Criar resgate" (Quantidade, Valor, Tudo) e "Pagar juros" (Só rendimentos).
- A lista da posição desabilita a opção "Só rendimentos" quando a regra da série bloqueia (seção 8), com `aria-disabled` e o motivo logo abaixo do segmentado.

## 7. Cartão de posição
Título: "Posição de {investidor} · {série}". Cinco minicards, nesta ordem, em `.mini-row` (3 + 2 em 768 px):
1. Quantidade: `120` com subtexto "debêntures".
2. Aplicado: `R$ 120.000,00` (principal dos aportes), subtexto "Principal".
3. Valor atual: `R$ 131.450,20`, subtexto "em dd/mm/aaaa" (data escolhida para o resgate).
4. Rendimento acumulado: valor atual menos principal, já descontado o rendimento pago: `R$ 11.450,20`, subtexto "Disponível para pagar".
5. Rendimento já pago: `R$ 3.000,00`, subtexto "Pago até hoje" (ou "Nenhum pagamento ainda" quando zero).
O cartão acompanha a data do resgate (recalcula ao mudar a data). Valor atual e Rendimento acumulado mostram "—" enquanto recalculam.

## 8. Estados
Cada estado tem texto exato, onde aparece e a saída.

| Estado | Onde e como | Texto | Saída |
|---|---|---|---|
| Carregando posição | corpo do painel: esqueleto de 5 minicards e "Carregando posições…"; botão principal desabilitado; Cancelar ativo | "Carregando posições…" | automática |
| Falha ao carregar posições | `.error-box` no corpo | "Não foi possível carregar as posições. Tente de novo." | botão "Tentar de novo" e Cancelar |
| Sem posição (nenhuma na plataforma) | hoje é só toast e o painel não abre; passa a abrir com estado vazio | "Ainda não há posição para resgatar." + "Quando houver uma integralização efetivada, ela aparece aqui." | botão "Fechar" (único) |
| Posição sem debêntures (quantidade 0 na posição escolhida) | cartão zerado, campos desabilitados | "Esta posição não tem debêntures para resgatar." | trocar a posição |
| Sem rendimento disponível | só quando tipo = Só rendimentos; bloco de aviso no lugar do campo; botão principal desabilitado | "Esta posição ainda não tem rendimento para pagar. O rendimento acumulado é R$ 0,00 em dd/mm/aaaa." + próxima data, se conhecida: "O primeiro rendimento aparece a partir de dd/mm/aaaa." (se a regra de apuração não permitir saber a data, omitir a segunda frase; ver pergunta 5) | trocar para Quantidade, Valor ou Tudo |
| Valor acima do rendimento (parcial) | erro no campo (`.input.bad` + texto abaixo) | "O valor passa do rendimento disponível (R$ 11.450,20)." | corrigir o valor ou ligar "Pagar todo o rendimento" |
| Regra da série bloqueia: série não permite resgate antecipado | aviso `.error-box` (ou bloco de aviso neutro) acima da prévia; botão principal desabilitado para todos os tipos antes do vencimento (juros seguem a regra, recomendação da spec) | "A série {nome} não permite resgate antecipado. O resgate fica liberado a partir de dd/mm/aaaa." | trocar a data (se for depois da liberação, o bloqueio some) ou Cancelar |
| Regra da série bloqueia: pagamento de juros indisponível (P.U. único da série, sem `individual_accrual`, ou indexador sem recálculo) | a opção "Só rendimentos" aparece desabilitada, com o motivo escrito logo abaixo do segmentado | "Pagamento só de juros indisponível nesta série: o P.U. é único para todos os aportes." (ou "…o indexador não permite recálculo.") | escolher outro tipo |
| Carência (aviso, não bloqueio) | aviso informativo quando a data cair em carência que só encarece (se existir na regra da série) | "Resgate dentro da carência da série. Confirme as condições antes de criar." | nenhuma (só informa) |
| Calculando prévia | prévia com opacidade reduzida e "Calculando…"; botão principal desabilitado | "Calculando…" | automática |
| Erro de cálculo | `.error-box` no lugar da prévia, mensagem do servidor traduzida por `B.message(e)`; se não houver mensagem: "Não foi possível calcular o resgate. Confira os dados e tente de novo." | idem | corrigir campos; botão "Calcular de novo" |
| Sucesso | toast "Resgate criado" ou "Pagamento de juros criado"; painel fecha; lista atualiza e destaca a nova linha | idem | lista; a Tesouraria cuida do pagamento ao investidor |
| Erro ao criar | `.error-box` no topo do corpo; painel permanece aberto, dados preservados, botão volta ao normal | `B.message(e)` ou "Não foi possível criar o resgate. Nada foi gravado." | tentar de novo |

## 9. Prévia
Grade de 3 colunas em 768 px (2 colunas se o painel ficar abaixo de 480 px), cada item rótulo pequeno (`span.small.muted`) e valor (`b`). Ordem e rótulos:
1. P.U. (`R$ 1.095,41`; em "Só rendimentos" mostra "—" porque quantidade = 0, ver pergunta 3)
2. Valor bruto
3. Rendimento
4. IOF
5. IR
6. Líquido ao investidor (maior destaque, `.big` do `.sumcard`)
7. Bloco "Posição depois do resgate": linha "Quantidade" com `{antes} → {depois} debêntures` e linha "Valor da posição" com `{antes} → {depois}`.
   - Quantidade e Valor: depois = antes menos o resgatado.
   - Tudo: depois = `0 debêntures` e `R$ 0,00`; texto "A posição será encerrada."
   - Só rendimentos total: quantidade igual ("120 → 120 debêntures, sem alteração") e valor volta ao principal ("R$ 131.450,20 → R$ 120.000,00"); nota "O rendimento volta a contar a partir de dd/mm/aaaa, sobre o principal."
   - Só rendimentos parcial: quantidade igual; valor = antes menos o pago.
Em "Só rendimentos" a linha "Custo das debêntures" é R$ 0,00 e Bruto = Rendimento; mostra-se uma nota: "Todo o valor pago é rendimento: IR e IOF incidem sobre ele."
Todos os valores usam o formato brasileiro; negativos nunca aparecem (se vier negativo, é erro de cálculo).

## 10. Lista de resgates e drawer de detalhe/edição
### Coluna Tipo
- Nova coluna "Tipo" entre "Investidor" e "Série" (ordem: Data, Investidor, Tipo, Série, Qtd., P.U., Bruto, IOF, IR, Líquido, Situação).
- Célula: `<span class="tag">Resgate</span>` ou `<span class="tag brand">Juros</span>`. Texto completo em `title` e `aria-label`: "Resgate" e "Pagamento de juros" (a spec manda o rótulo "Pagamento de juros" nas demais listas; na lista da aba, por largura, usa-se "Juros").
- Linhas de juros: Qtd. mostra "—" (quantidade 0), P.U. "—", Bruto = Rendimento.
- Filtro novo no painel de Filtros: "Tipo" (`select`: Todos, Resgate, Pagamento de juros); entra no contador do badge.
- Rodapé de total: o total de Qtd. soma só resgates (juros têm quantidade 0). A exportação CSV ganha a coluna "Tipo" (valores "Resgate" e "Juros"), depois de "Investidor".
- Estado vazio com filtro: "Nenhum resgate com esses filtros." (mantido); sem filtro: "Nenhum resgate ainda. Crie o primeiro em \"Novo resgate\"." (mantido).

### Drawer de detalhe (redemptionDrawer)
- Título: investidor. Subtítulo: `{série} · resgate de dd/mm/aaaa` ou `{série} · pagamento de juros de dd/mm/aaaa`.
- Minicards: Resgate = "Líquido ao investidor" (subtexto "N debêntures") e "Valor bruto" (subtexto "P.U. R$ x"). Juros = "Líquido ao investidor" (subtexto "Pagamento de juros") e "Valor bruto" (subtexto "Debêntures mantidas: N").
- Linhas (`B.dline`): Situação (tag), Tipo (tag), Data, Custo das debêntures (R$ 0,00 em juros), Rendimento, IOF, Imposto de renda, Líquido. Para juros, acrescenta "Rendimento volta a contar de" com a data do pagamento.
- Rodapé: Fechar, Excluir (perigo), Editar, Boletim (principal, como hoje). Em juros, "Boletim" abre o modelo de resgate com texto adaptado (texto jurídico `[preencher]` se faltar).
### Edição
- Resgate: igual a hoje (Quantidade e Data).
- Juros: campos "Valor bruto a pagar (R$)" e "Data do pagamento"; ajuda: "IR e IOF são recalculados pela data e pelo valor. O rendimento volta a contar da nova data." Quantidade não é editável. Mesma validação da seção 6 (valor <= rendimento disponível na data); erro: "Informe o valor e a data." / mensagem do servidor.
- Se um pagamento posterior depende deste (outro pagamento de juros ou resgate depois dele), a edição mostra o aviso: "Há movimentos depois deste. Alterar a data pode mudar o rendimento deles." (ver pergunta 7).
- Salvar mostra toast "Pagamento de juros salvo"; Cancelar volta à visão de detalhe sem gravar.
### Exclusão (destrutiva, confirmação obrigatória)
- Título "Excluir pagamento de juros". Texto (pendente, já pago): "Este pagamento já foi feito. Ao excluir, o rendimento volta a contar da data do pagamento anterior e o valor pago é estornado. Não dá para desfazer." Texto (ainda não pago): "O rendimento volta a contar da data do pagamento anterior. Não dá para desfazer." Botão "Excluir" (perigo), outro "Cancelar".
- Resgate comum: textos atuais mantidos.
- Toast: "Pagamento de juros excluído".

## 11. Acessibilidade
- Painel: `role="dialog"`, `aria-modal="true"`, `aria-labelledby` no título, foco inicial no primeiro campo editável (select de Posição), foco preso dentro do painel, Esc fecha (com confirmação se houver alteração não salva? não: fecha sem gravar, nada foi gravado), ao fechar o foco volta ao botão que abriu.
- Rótulos: todo campo tem `<label for>` visível; "Posição" tem `label` associado ao select; ajuda e erros ligados por `aria-describedby`; campos inválidos com `aria-invalid="true"`; erro de campo com `role="alert"`.
- Segmentado: `role="radiogroup"` com `aria-label="Tipo de resgate"`; cada botão `role="radio"` e `aria-checked`; setas esquerda/direita movem e selecionam; Tab sai do grupo; opção bloqueada usa `aria-disabled="true"` e referencia o motivo via `aria-describedby`.
- Prévia: região `aria-live="polite"` com `aria-busy` durante o cálculo; anuncia "Prévia atualizada. Líquido ao investidor R$ x".
- Cartão de posição: lista de termos (`dl`) para leitores de tela; os valores não dependem de cor.
- Switch: `input type="checkbox"` real, com `role="switch"` e foco visível (`outline: 3px solid var(--rosa-tint)` já existe).
- Tags: texto sempre presente (cor não é o único sinal).
- Teclado: Enter dentro do formulário não envia se o botão estiver desabilitado; Enter no campo com prévia válida aciona o botão principal. Ordem de Tab: Posição, Tipo, campo do tipo, Data, Cancelar, botão principal.
- Alvos de toque: botões do rodapé 44 px (já existe); botões do segmentado min 38 px (já existe).
- Contraste: usar apenas tokens existentes (`--ink`, `--muted`, `--rosa`, `--danger`), já com contraste AA nos temas claro e escuro. `prefers-reduced-motion` respeitado pela animação do drawer.

## 12. Perguntas abertas (ambiguidades da spec)
1. Valor de "Por valor": o valor digitado é bruto (antes de IR e IOF), como diz a spec (regra 1), e a quantidade resultante pode ser fracionária? Se o resultado não for inteiro, arredonda para cima, baixo ou aceita fração? (Define a ajuda e a validação do campo.)
2. "Só rendimentos" parcial: o rótulo do valor é "bruto"; o investidor quer receber um líquido? Sugestão: só bruto, com o líquido na prévia.
3. P.U. em pagamento de juros: a quantidade é 0; mostrar "—" ou o P.U. do dia (informativo)? Recomendação: P.U. do dia na prévia, "—" na lista.
4. Regra 6 (juros seguem a regra de resgate antecipado): confirmar com o arquiteto antes de implementar o bloqueio da seção 8. Até lá o texto da seção 8 é provisório.
5. "Sem rendimento disponível": existe data futura em que há rendimento conhecido (por exemplo, próxima apuração)? A spec diz "explica quando haverá"; sem regra de apuração, a segunda frase é omitida.
6. O atalho "Pagar juros" na posição/solicitações existe? A spec só cita "Novo resgate" e Solicitações. Recomendação: sem novo atalho neste lote.
7. Edição/exclusão com movimentos posteriores: bloquear ou permitir com aviso? A spec (regra 7) diz que reverte de forma consistente, mas não cobre dependentes. Aviso da seção 10 é provisório.
8. Cancelamento: a spec cita "cancelar", mas o drawer atual tem só Excluir (o status "Cancelado" existe em RST e a lista os esconde). Cancelar vira ação nova no drawer ou continua só na Tesouraria?
9. Rótulo curto "Juros" na coluna Tipo versus "Pagamento de juros" nas demais listas: aprovar o encurtamento.
10. Texto jurídico do boletim de juros e qualquer menção a IR/IOF em nota: `[preencher]` (jurídico), registrado como pendência.

## 13. Critérios de aceite testáveis
Largura: verificar em 768, 1024, 1440, 1920 e 2560 px com `node scripts/smoke.mjs partners --shots <pasta>`; nenhum corte horizontal, rolagem só no corpo do painel.
1. Abrir "Novo resgate" mostra "Carregando posições…" e, após a resposta, o cartão de posição com os cinco itens na ordem Quantidade, Aplicado, Valor atual, Rendimento acumulado, Rendimento já pago, todos em formato `R$ 1.234,56` e data `dd/mm/aaaa`.
2. Sem nenhuma posição no sistema: o painel abre com "Ainda não há posição para resgatar." e só o botão "Fechar".
3. O segmentado tem exatamente 4 opções (Quantidade, Valor, Só rendimentos, Tudo); a escolha troca apenas o bloco de campos conforme a seção 6; o rótulo do botão principal é "Pagar juros" só em "Só rendimentos".
4. Quantidade maior que a posição, vazia ou zero: mensagem de erro específica no campo e botão principal desabilitado.
5. Valor maior que o rendimento disponível (Só rendimentos parcial): erro "O valor passa do rendimento disponível (R$ x)"; rendimento zero: aviso de "sem rendimento disponível" e botão desabilitado.
6. Série que não permite resgate antecipado antes do vencimento: aviso com data de liberação, botão desabilitado, painel não fica sem saída (Cancelar e troca de tipo/data funcionam).
7. Série sem `individual_accrual` ou sem indexador de recálculo: "Só rendimentos" desabilitado com o motivo escrito.
8. A prévia atualiza 300 ms depois da última tecla, mostra P.U., Valor bruto, Rendimento, IOF, IR, Líquido e "Posição depois do resgate" (quantidade e valor, antes e depois); em "Só rendimentos" a quantidade depois é igual à de antes e o valor depois volta ao principal (total).
9. Erro de cálculo: caixa de erro no lugar da prévia, botão desabilitado, dados preservados.
10. Sucesso: toast "Resgate criado" ou "Pagamento de juros criado", painel fecha, lista recarrega e a nova linha aparece com a tag Tipo correta.
11. Lista: coluna Tipo presente entre Investidor e Série; filtro Tipo funciona e entra no badge; CSV tem a coluna Tipo; linhas de juros mostram "—" em Qtd. e P.U.
12. Drawer de detalhe de juros mostra subtítulo, minicards e linhas da seção 10; editar altera valor e data e recalcula IR e IOF; excluir exige confirmação com o texto específico e só então grava.
13. Teclado: Tab percorre na ordem definida; setas movem o segmentado; Esc fecha o painel e o foco volta ao botão de origem; foco visível em todos os controles.
14. Leitor de tela: cada campo anuncia seu rótulo, os erros são anunciados (`role="alert"`) e a prévia anuncia a atualização (`aria-live`).
15. Nenhum texto fora do vocabulário da seção 8 a 10 e nenhuma cor, fonte ou componente novo além do citado na seção 5.
16. Não testado neste documento: nada foi executado (é especificação). A verificação com capturas e leitor de tela fica para o verificador após a construção.
