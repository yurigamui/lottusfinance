# Análise de UX do Lottus Partners (22/12/2026)

Somente leitura do código (`apps/partners`). Não verificado em navegador nem por largura. Linhas citadas são aproximadas.

## Alto
1. Modal e gaveta fecham ao clicar fora ou Esc, sem aviso (`core.js` ~302-323). Fechar só por X/Cancelar; confirmar se houve alteração.
2. Nova operação: "+ Cadastrar nova empresa" navega e perde o formulário (`manual.js` ~246). Abrir `B.partyForm` por cima e selecionar a nova parte.
3. Nova operação manual com ~40 campos (`manual.js` 45-88). Pedir só o essencial; TAC, escriturador, tranches, comissão e XML em "Opções avançadas"; sugerir série.
4. Registro de pagamento em três fluxos (`portal.js` 743-785, tranche, agenda). Um componente único.
5. Evento contábil exposto em telas operacionais (tesouraria, conciliar, TAC). Pré-preencher pela regra; mostrar só se não houver regra.
6. Regras de lançamento: tabela longa, tudo obrigatório. (Parcialmente tratado nesta rodada: seções recolhíveis, resumo e "Criar eventos padrão".)
7. Editor de evento contábil exige partida dobrada. Modelos prontos; editor completo em "Avançado".
8. Mobile bloqueado abaixo de 768 px, contra a regra 9 do manual. **Decisão de escopo do Yuri.**
9. Navegação lateral só com ícones. Mostrar rótulos.
10. Detalhe da operação: Aprovar/Recusar duplicados (card e barra fixa).
11. "Editar operação" mistura ações imediatas (TAC) com formulário e "Salvar"; pergunta de aditivo sempre.
12. Baixa de parcelas: quatro blocos, botão que muda de nome, jargão. Caminho padrão "Quanto e quando recebeu?".
13. Rótulos divergentes para a mesma ação (Dar baixa / Registrar recebimento / Receber; Estornar / Cancelar / Desfazer).
14. Confirmações destrutivas sem `danger:true` e três ações sem confirmação (encerrar série, ignorar/excluir linha do extrato).
15. Saída por inatividade (30 min) sem aviso.
16. Cadastros exigem representante e CPF cedo demais; só CNPJ e razão social deveriam ser obrigatórios.
17. Nomes de contraparte em maiúsculas: **feito** em razão social e originador/escriturador; faltam representantes e conversão no servidor.
18. Conta bancária da contraparte: só uma por cadastro. Feito: select "Conta de destino" com "+ Adicionar conta nova" no pagamento. Falta multi-contas.

## Médio
19. Três padrões de filtros. 20. Calendário: intervalo tem, data única só máscara; 26 campos sem placeholder. 21. Modal x gaveta sem regra; `popup` próprio em `portal.js`. 22. Nomes divergentes para "novo". 23. Configurações em 3 níveis (9 abas). 24. Caminhos de menu errados nas mensagens; toast repetido a cada 20 s. 25. Painel sem orientação para fundo novo. 26. Tabela de Operações com 8 colunas. 27. Três botões iguais no cabeçalho de Operações. 28. Cobrança: coluna Tipo e cinco abas. 29. Código morto (`portal.js` carregado duas vezes, `confissao()` em cobranca.js, `noteHtml`, `wireTr`). 30. Série com ~20 campos. 31. Debêntures abre em Posições. 32. Cadastros com 4 botões por linha; busca de CNPJ automática; toast "Empresa salva" para investidor. 33. Labels sem `for`/`id`. 34. Modal sem foco preso, aria; toasts `assertive`. 35. Unidade da taxa escondida (a.m./a.a.). 36. Login perde e-mail ao errar. 37. Movimentações: uma linha por conta contábil. 38. Abas e pílulas misturadas na Tesouraria. 39. Política de crédito com 7 colunas. 40. "Modo de ambientação" é jargão.

## Baixo
41. ~130 estilos inline. 42. Banner de faturamento. 43. Títulos redundantes nos toasts. 44. Textos de ajuda longos. 45. Glossário (Evento contábil → Modelo de lançamento; Tranche → Liberação em parcelas; Estornar → Desfazer pagamento). 46. Formatos de data/moeda soltos. 47. Seletor de contraparte com 6 grupos. 48. Cores de valores. 49. Tarifa/tipo de pagamento em todo pagamento. 50. Campo de período fixo de 230 px. 51. Exportações CSV com nomes diferentes. 52. Texto de 11 px em cabeçalhos.

## Plano em ondas
- **Onda 1 (baixo risco):** maiúsculas nos demais nomes, remover código morto e `portal.js` duplicado, placeholder `dd/mm/aaaa`, label/for automático, `danger:true` e confirmações faltantes, rótulos padronizados, textos de caminho, aviso de inatividade, e-mail mantido no login, toasts, gaveta fecha só por X/Cancelar.
- **Onda 2 (dias):** pagamento único, Nova operação enxuta, baixa em um passo, filtros e calendário padronizados, listas com menos colunas, cadastros mínimos e multi-contas, foco/aria, seletor a.m./a.a., checklist no Painel.
- **Onda 3 (planejar com o Yuri):** redesenho de Regras/Eventos com modelos, reorganização de Configurações e Tesouraria, decisão mobile, barra lateral com rótulos, edição de operação mais simples, estilos inline.

Antes de qualquer mudança: `node scripts/check.mjs` e `node scripts/smoke.mjs partners --shots <pasta>` em 320, 768 e 1280 px.
