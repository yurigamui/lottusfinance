# Relatório de Verificação: Lottus Invest, seções 2.3 (casca interna) e 2.4 a 2.7 (Resumo, Posições, Próximos pagamentos, Avisos)

Data: 11/12/2026 · Verificador (contexto limpo, nenhum arquivo do repositório editado) · Commit verificado: 65e3ee5 (HEAD)

## Veredito: REPROVADA

Motivo: 1 achado de severidade Alta (V-01). Não há achado bloqueante. Todas as suítes e o check passam. O defeito aparece quando se mede a tela de verdade, e as suítes não o detectam.

## 1. Suítes e verificações automáticas (rodei eu mesmo)
| Item | Resultado |
| --- | --- |
| `node scripts/check.mjs` | 0 erro, 0 aviso (710 arquivos) |
| `node scripts/smoke.mjs invest` (e os outros 6 apps) | "nenhum problema" |
| Suítes da Parte 1 | convite 174/174, criar 346/346, entrar 319/319, vincular 176/176, recuperar 427/427, conta 362/362, semacesso 244/244, termos 389/389 |
| `painel.test.cjs` | 160/160 rodando sozinha, 2 vezes |
| `painel.test.cjs` em paralelo com as outras 8 | 158/160. Falharam só os testes de tempo do P11 (cartões em 2.895 ms; 1 tarefa longa de 145 ms). Foi carga da máquina, e rodando sozinha passou. |

Observações:
- O P11 sozinho mede 1.847 a 1.854 ms contra o limite de 2.000 ms. A margem é de cerca de 8%, então o teste é sensível à máquina.
- JS carregado até o painel: 98,1 KB gzip, de 200 KB.
- CLS do painel é 0, e o total da página é 0,0187 (vem do spinner inicial).

## 2. Medição própria (harness independente com Playwright)
Matriz: larguras 160, 240, 320, 360, 390, 430, 768, 1024, 1100, 1280, 1440, 1920 e 2560 px. Temas claro e escuro. Fixtures: vazio, 1 fundo, 3 posições, 2 fundos, 50 posições e extremo (nome com 60+ caracteres, R$ 999.999.999,99, R$ -1.234,56). Rotas `#/painel` e `#/conta`. Os resultados abaixo valem para as combinações medidas.

- **Rolagem e fora da tela:** `scrollWidth <= innerWidth` em todas. Nenhum elemento passou da borda e nenhum `text-overflow:ellipsis` está ativo. O único "cortado" é `.nav-txt` até 240 px, que é sr-only por desenho.
- **Alvos de 44 px:** zero violações em `.nav-btn`, `.avatar`, `.menu-item`, `#sel-fundo`, `.btn` e `.iv-link`.
- **Estrutura:**
- `[aria-live]` = 0 e `h1` = 1 em todas as telas. Estilo inline = 0.
- Sidenav 84 px vertical a partir de 768 px e horizontal abaixo disso. Marca oculta até 390 px e visível em 430 px.
- Tabela visível de 768 px em diante e cartões em 430 px ou menos.
- **Contraste (calculado no navegador sobre o fundo efetivo):**
- Claro: menor valor 5,45 (`.nav-txt` inativo). Os demais ficam entre 5,75 e 15,4, e o avatar mede 12,38. O item "Sair" do menu mede 6,54.
- Escuro: menor valor 6,33 (item "Sair"). `.nav-txt` ativo 13,76 e avatar 11,27.
- Todos passam em AA 4,5:1.
- **Anel de foco:** dentro da casca é `--focus-forte` (tinta sobre superfície, ≥15:1 nos dois temas). Está visível em Painel, Conta, seletor, avatar e rodapé.
- **Teclado:**
- A ordem é: conteúdo, rodapé, pular para o conteúdo, Painel, Conta, seletor, avatar. Sem armadilha.
- A marca fica fora do Tab (`tabindex=-1`).
- O menu abre com foco em "Conta". Esc fecha e devolve o foco ao avatar.
- Com o modal de saída aberto, a `.shell` fica `inert`, o foco fica preso no modal e Esc devolve o foco ao avatar.
- **Sair e Voltar:** depois de Sair a rota é `#/entrar`, sem `.shell` e sem chaves `lottus.invest.*`. Voltar do navegador não reabre o painel, e houve 0 chamadas a `invest_painel` depois da saída.
- **Troca de fundo:**
- Logo após o `change`, o DOM só tem esqueleto (8 `.skel`), com o texto "Carregando seus investimentos…" e `aria-busy=true`. Não há nenhum valor do fundo anterior, e o subtítulo mostra o nome novo com a data em esqueleto.
- Resposta atrasada (Alfa em 1,5 s, depois Beta em 0,1 s): vence a última, e o Alfa nunca aparece.
- O foco permanece em `#sel-fundo` ao trocar por teclado.
- **Guardas do roteador** (observadas):

| Situação | Resultado |
| --- | --- |
| Sem sessão em `#/painel` | `#/entrar` (suíte cobre o retorno ao painel) |
| Termos pendentes em `#/painel` e em `#/conta` por URL direta | `#/termos`, sem `.shell` |
| `forbidden` em `invest_me` e em `invest_painel` | `#/sem-acesso` |
| `mfa_required` em `invest_me` e em `invest_painel` | passo do código, sem casca |
| `terms_pending` vindo do painel | `#/termos` |
| `terms_unavailable` | casca com mensagem e exatamente 1 "Tentar de novo" |
| 401 em `invest_painel` e em `invest_me` | `#/entrar` com "Sua sessão terminou…" |
| 500, rede e resposta lixo | erro global na casca com "Tentar de novo" |
| `invest_me` 500 | painel abre normalmente, com a topbar sem nome (recupera sozinho) |
| Chaves inválidas (`totals`, `positions` e `upcoming`) | 3 erros locais, sem derrubar a página |

- **O front não soma nem recalcula:** os totais da fixture de teste são diferentes da soma das linhas, e a tela mostra os totais do servidor. Confirmado na leitura do código: `painel-partes.js` e `painel-fmt.js` só formatam.
- **Conteúdo:**
- Nenhum `innerHTML`, `outerHTML`, `insertAdjacentHTML` ou `eval` em `apps/invest/js` fora de `vendor`.
- Nenhum `[preencher]` em código de tela. Os que sobraram são de `config.js`/`aceite.js` (Parte 1), e não chegam à tela.
- Nenhum texto proibido no painel. Rendimento, juros pagos e avisos estão `null` em `textos-painel.js`. Com notices na resposta, o aviso não renderiza (confirmado).
- CSP sem inline. O `index.html` só tem `<script src>`.
- Contrato conferido contra a migração: as chaves que o front exige (`kind` e outras) existem na projeção do servidor.
- **Estados e limites:**
- Posição encerrada (valor 0, investido 5.000) mostra R$ 0,00 e R$ 5.000,00, sem texto explicativo, como no design.
- Com 200 posições truncadas, aparece o texto "Mostrando 200 posições…" e a tabela tem 200 linhas.
- Próximos pagamentos mostra 10 e "Mostrar mais (40)" expande até 50, com `aria-expanded` correto.
- **Capturas olhadas:** Painel de 2 fundos em 1280, 768 e 320 px (claro), 1 fundo em 1280 (escuro) e o caso extremo em 160 e 768 px. Em 1280, 320 e escuro a aparência está boa. Os defeitos estão em V-01 e V-02.

## 3. Achados

### ALTO
**V-01. Tabela de Posições quebra números e palavras no meio, em larguras comuns (tablet e notebook pequeno)**
- Como reproduzir: abrir `#/painel` com 1 ou 2 fundos e dados comuns (fixture "um" ou "dois", sem nome longo), em 768 px. A tabela fica com 573 px.
- O que se vê (captura em 768 px):
- Cabeçalhos "Quantidad/e" e "Venciment/o".
- Datas "15/06/203/0".
- P.U. "R$ 1.000,1234/56" e valor "R$ 1.234.567,/89", divididos em duas linhas.
- Em 160 a 240 px, no cartão, o número também quebra com nomes longos ou valores grandes.
- Varredura de 761 a 1300 px, passo 20: células quebradas de 761 a 801 px (10 células com 1 fundo, 15 a 30 com 2 fundos) e de 1101 a 1141 px (10 a 15). De 821 a 1081 e de 1161 em diante: 0.
- Causa provável: a regra `overflow-wrap:anywhere` herdada de `.iv-page *` quebra número e cabeçalho no meio da palavra. Ela atua quando a tabela tem menos de 633 px.
- Em 768 a 800 px, a tabela cabe em ~573 a 613 px na coluna única com a sidenav de 84 px.
- Em 1101 a 1160 px, a coluna "Próximos" de 1fr (mínimo 280 px) espreme a tabela para ~593 a 619 px.
- Por que é Alto: é corte de layout em tela comum. Número financeiro dividido em duas linhas ("1.234.567," e "89") pode ser lido como dois valores. A afirmação do design de que "as 5 colunas cabem em 761 px" é falsa na medição. As suítes e o critério 1 não pegam isso, porque não há rolagem horizontal nem elemento fora da tela. Eles testam só overflow e corte, não quebra no meio da palavra ou do número.
- Sugestão (decisão do desenvolvedor): `white-space:nowrap` (e `overflow-wrap:normal`) nas colunas numéricas, datas e cabeçalhos, deixando só o nome da série quebrar. Para as larguras que ainda não cabem, usar a rolagem interna de `.table-wrap` (já prevista). Alternativas: trocar para cartões até ~820 px, ou elevar o ponto da grade de duas colunas de 1100 para ~1180 px. Depois da correção, acrescentar um teste que falhe se algum `td` ou `th` numérico tiver mais de uma linha.

### MÉDIO
**V-02. Rótulo "Fundo" do seletor quebra letra por letra com nome de fundo muito longo**
- Como reproduzir: 2 fundos, um deles com nome de 60+ caracteres, em 768 px. O `select` se expande e o `label` "Fundo" vira "F/u/n/d/o" na vertical. O avatar cai para uma linha própria.
- Em 160 px o `select` mostra só "Tod…" (truncamento do `select` nativo fechado, já previsto no design como risco).
- Sugestão: `flex-shrink:0` no `label`, e `min-width:0` com `max-width:100%` no `select`.

**V-03. Sinal de negativo se separa do valor em coluna estreita**
- Em 160 a 240 px, "-" fica numa linha e "R$ 1.234,5/6" na seguinte. O sinal é parte do texto, mas fica solto.
- Sugestão: unir o sinal ao número com `white-space:nowrap` no sinal e no "R$", o que também ajuda V-01.

### BAIXO
**V-04. Seletor mostra fundo diferente do conteúdo após `forbidden` com id guardado**
- A tentativa extra com `p_funder=null` funciona, e o subtítulo passa a "Todos os fundos". Mas `#sel-fundo` continua com o fundo antigo selecionado (observado: valor = Beta, conteúdo de todos).
- Não há vazamento de dados, só inconsistência de interface. Sugestão: reaplicar o valor do `select` depois da tentativa extra.

**V-05. "Pular para o conteúdo" usa o anel de foco rosa `--focus` (50%), fora da casca**
- Mede cerca de 2,3:1 no claro (cálculo do design), abaixo de 3:1. É código da Parte 1, fora do `.shell`. Entra com I-039.

**V-06. Margem pequena na meta de desempenho (V-06 informativo)**
- Cartões do resumo em 1,85 s para a meta de 2 s, em simulação (CPU 4x, 4G, servidor local). Testes sensíveis à carga da máquina. A medição em produção real fica pendente.

**V-07. Item de pagamento vencido não se distingue na lista**
- Decorre de D4 `null`. Aceito pelo design, e fica apenas registrado.

## 4. Avaliação dos ajustes nos testes da Parte 1 (git diff 7fadddc..HEAD)
Nenhum teste foi enfraquecido de forma que esconda defeito. Contagens de checagens: as 8 suítes passam integralmente. Convite não foi alterado. Em criar e recuperar, só mudou a versão do cache `?v=`. Nada foi removido sem substituto.

| Ajuste | Avaliação |
| --- | --- |
| `?v=20261213a` para `20261214a` | Legítimo |
| `H1_SOON` "Esta etapa…" para "Painel", e mock de `invest_painel` vazio em entrar, semacesso, termos, vincular e conta | Legítimo: `#/painel` agora é tela real |
| `d.btn` e seletores `:visible` para "Sair" | Legítimo: o "Sair" do menu do avatar existe oculto até abrir |
| Conta AC2: `me.length === meAntes` no lugar de `=== 0` | Legítimo: o teste abre `#/painel` antes, e a guarda lê `invest_me` uma vez. A intenção (a Conta não relê) está preservada |
| Conta AC8: troca de "Voltar" por `.nav-btn Painel` | Legítimo por desenho (design seção 9, decisão registrada) |
| Conta AC10: lista de links agora sidenav, marca e rodapé, e "NENHUM Voltar" | Legítimo e mais estrito; a ordem dos links é conferida |
| Conta AC11: 5 Tabs no lugar de 6, sem "Voltar" | Legítimo por desenho |
| Conta: exceção ao corte para `.nav-txt` com largura ≤ 1 px (também em vincular) | Legítimo: é sr-only por desenho até 240 px. Medi e confirmei que só ele é afetado |
| Vincular e Conta AC12: `Tab+Enter` trocado por `focus()+Enter` | Fraco (Baixo): perde a verificação da ordem de Tab neste ponto. A ordem de Tab é coberta por P7 do painel e pela minha própria medição |
| Vincular AC8: `#/painel` trocado por `#/recuperar` na ida e volta durante a chamada | Intenção mantida (refazer a tela no meio da chamada), mas deixa de cobrir a ida ao painel com guarda. Baixo |
| Conta: estado carregando "carregando-perfil" trocado por "carregando-mfa" | Perde a captura do spinner de leitura do perfil na Conta, já que a guarda agora está no roteador. Baixo |
| Termos e vincular: `aceitoNoServidor` zera `pending_legal` depois do aceite | Legítimo: fiel ao servidor real |

## 5. Divergências do `decisoes.md` (seção 11/12/2026)
1. **Seletor com "Todos os fundos":** aceitável, e se comporta como combinado (h3 por fundo, sem soma entre fundos). Ver V-04.
2. **`terms_unavailable` só no painel:** aceitável. Nas demais telas vale como erro de rede. Confirmado no código.
3. **Guarda com `me()`; erro de rede não bloqueia:** aceitável e testado (casca aparece e se recupera). Efeito visível: topbar sem nome enquanto o `me` falha.
4. **`perfilSemPendencia`:** aceitável. Sem laço de releitura nas suítes de vincular e termos.
5. **`sair({keepReturn})`:** aceitável e confirmado (401 volta à origem).
6. **Marca fora do Tab e rodapé oculto no carregamento:** aceitável. A marca só tem mouse e toque, e o item "Painel" duplica a função. CLS do painel = 0.
7. **Avisos sem texto aprovado ficam fora da tela:** aceitável. Efeito: o critério de aceite 2.7.1 (aporte pendente gera aviso) não é visível enquanto D3 for `null`. É pendência do Yuri, não defeito.

## 6. Mapa de vínculos conferido na tela
- Painel, Conta, Sair, Termos e Privacidade (rodapé), marca e menu do avatar: todos levam a rotas conhecidas e têm volta.
- Termos e privacidade abrem fora da casca, com "Voltar" que retorna à Conta.
- A Conta não tem mais botão "Voltar".

## 7. O que NÃO foi testado
- Navegador real do Yuri, Safari e iOS, e leitor de tela real (NVDA, VoiceOver). A ordem de leitura de `dt/dd`, `th/scope` e o `select` sem `aria-live` só foi inferida do DOM.
- Teste com teclado virtual aberto (modal com teclado de celular) e zoom real de 200% fora do equivalente em largura (160 e 240 px).
- Dados reais de produção: tudo rodou com o Supabase simulado por interceptação de rotas. Nenhuma RPC real foi chamada, e nenhuma consulta foi feita ao banco (blocos 4, 5 e 9 de banco ficam com o `auditor-dados`). A RPC `invest_painel` não foi reexecutada.
- Desempenho real de rede (LCP) em produção e Lighthouse. Só a simulação local de CPU 4x e 4G.
- Duas abas com sessão compartilhada: o `onStorage` só foi lido no código, e não percorri o caso de logout em outra aba.
- Datas de virada de ano e 29 de fevereiro na posição e no vencimento. O formato é por fatiamento de texto (código lido), mas não rodei esses casos.
- Textos jurídicos, D1 a D9: seguem `null` e fora da tela, pendentes do Yuri e do jurídico.
- Conta com `mfa_required` no meio da sessão e sucesso do código com volta ao painel: confirmei só que o passo do código aparece. O retorno após o código é coberto pelas suítes, que passaram.
- Arquivos de captura: `/tmp/claude-0/s/711336776652/scratchpad/shots/` (matriz) e `/tmp/claude-0/s/711336776652/scratchpad/shots3/`. Os scripts de medição estão em `/tmp/claude-0/s/711336776652/scratchpad/run1.cjs`, `run2.cjs` e `run3.cjs`.

## 8. Próximo passo
O desenvolvedor corrige V-01. Convém resolver V-02, V-03 e V-04 no mesmo ciclo, e acrescentar um teste que detecte quebra no meio de número ou palavra nas células da tabela. Depois, reverificar este bloco 7 (responsivo, matriz de larguras) e as suítes de painel e conta. Esta é a primeira reprovação desta seção.