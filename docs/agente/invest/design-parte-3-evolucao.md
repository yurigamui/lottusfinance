# Especificação de design: Lottus Invest, seções 3.4 a 3.7 (Evolução)
13/12/2026 · Designer · só leitura. Nada foi escrito, renderizado ou capturado. Contrastes calculados a partir dos tokens já medidos no Painel (design-parte-2-painel.md, seção 10), não medidos no navegador. O gráfico e a tabela não foram desenhados.

Base lida: `ficha-parte-3-evolucao.md` (com Anexo), `arquitetura-parte-3.md`, `design-parte-2-painel.md`, `design-estilo-unificado.md`, `apps/invest/styles.css`, `js/lib/{casca,ui,estado,painel-fmt,textos-painel,icones}.js`, `js/views/{painel,painel-partes}.js`, `_headers`. Breakpoints reais do CSS atual: 240, 260, 420, 560, 760, 820/821 (tabela x cartões), 1180/1181 (grade do Painel).

## 0. Decisões de design que o Maestro precisa conhecer

1. **Sem ação principal.** A Evolução é leitura (v1), como o Painel. Só há filtros (3 `select`), "Tentar de novo" e "Mostrar mais/menos". Registrar como decisão.
2. **Uma só tabela real, sempre visível, em todas as larguras.** Ela fica dentro de `div[role=region][tabindex=0][aria-labelledby]` que rola por dentro, com a coluna do mês fixa (sticky) e a sombra de rolagem do Painel. Não há alternância tabela/cartões como nas Posições. Motivo: o critério "cada ponto do gráfico tem uma linha igual na tabela" e a regra "tabela sempre visível" ficam testáveis num único DOM. Contrapartida: em 320 px lê-se rolando. Se o Verificador achar a rolagem inutilizável, a alternativa é o par tabela/cartões do Painel (retrabalho pequeno).
3. **O SVG é desenhado na largura real do contêiner** (1 unidade do `viewBox` = 1 px de CSS), não escalado. Assim o texto fica em 12 px em qualquer largura. O componente mede a largura (`ResizeObserver`) e redesenha. As alturas vêm de variáveis CSS (`--evo-h-lin`, `--evo-h-col`), lidas por `getComputedStyle`, e o esqueleto usa as mesmas. Isso evita salto de layout (CLS).
4. **Janela do gráfico.** O gráfico mostra no máximo K = `floor(larguraÚtil / 16)` pontos (os mais recentes), para as colunas e os marcadores nunca ficarem mais finos que 4 px. A tabela sempre traz todos os pontos. Quando K < N, aparece uma frase de fato (E-A13). Isso diverge do critério 2 da 3.5 ("desenha exatamente os pontos recebidos"): passa a valer "exatamente os pontos da janela", e a janela é N inteira com plotW ≥ 16·N (cerca de 976 px de área do gráfico para 61 pontos, o que acontece a partir de ~1280 px de tela).
5. **Alvo de 44 px nos pontos (RN3.5.6): divergência.** Os pontos não são alvos individuais. A área inteira do gráfico (altura ≥ 200 px) é o alvo e o ponto mais próximo é escolhido pela faixa horizontal. Os 44 px valem para os controles (selects, botões, links). O acesso por teclado e leitor de tela é a tabela.
6. **Sem `<title>` dentro do SVG.** `<title>` filho do `<svg>` gera dica nativa ao passar o mouse. O nome acessível vai em `aria-label` e a descrição em `<desc>`, referenciada por `aria-describedby`.
7. **Conflito da ficha resolvido.** A 3.4 diz "no erro, não limpa o que estava na tela" e a RN3.4.5 diz "nenhum valor do fundo anterior durante o carregamento". Decisão: toda troca de seletor vai primeiro ao esqueleto, então o erro só substitui o esqueleto e nunca mostra dado de outra seleção (igual ao Painel). Os seletores mantêm o valor escolhido.
8. **Série só com um fundo em escopo.** O seletor de Série só existe quando há exatamente um fundo em escopo (um fundo no total, ou um fundo escolhido) e a lista tem 2 ou mais séries. Com "Todos os fundos" e mais de um fundo, não há seletor de série (evita "Todos" com uma série de um fundo só). Trocar de fundo zera a série.
9. **Texto bloqueante.** Sem o texto E-T01 ("Valor da posição") aprovado, a rota `#/evolucao` não é liberada: o item da sidenav e o link "Ver evolução" não aparecem, e a URL direta faz `replace('#/painel')`. Os demais textos pendentes degradam sem quebrar a tela (seção 7).
10. **Item novo na sidenav aperta o modo horizontal.** Com 3 itens, a barra horizontal estoura abaixo de ~340 px. A seção 2.3 traz o ajuste, que mexe no Painel (reverificação, regra 14).

## 1. Rota, casca e navegação (3.4)

**Rota.** `ROUTES['#/evolucao'] = { view: 'evolucao', pub: false, casca: true }`. Guardas idênticas às de `#/painel`:
- sem sessão: `#/entrar` e volta depois (`returnTo`);
- sem vínculo: `#/sem-acesso`;
- `terms_pending`: `setTermos([], '#/evolucao')` e `#/termos`;
- aal1 com fator: código;
- 401: `setAviso('sessao')` e `ctx.sair({keepReturn:true})`;
- `terms_unavailable`: erro com um único "Tentar de novo" (`textoErro`).

`document.title` = "Evolução · Lottus Invest". O `h1` recebe o foco ao entrar (`focusH1` do roteador).

**Sidenav.** Terceiro item, entre Painel e Conta: `a.nav-btn[href=#/evolucao][data-nav=evolucao]`, ícone novo `evolucao`, rótulo A01. O item só é criado quando `evolucaoDisponivel()` (E-T01 não nulo) é verdadeiro. Ícone novo em `icones.js` (24x24, traço 2): `evolucao: 'M3 3v18h18M7 14l4-4 4 3 5-6'`. `montarCasca(ctx,'evolucao')` marca `aria-current="page"`.

**Link no Painel (P3-14).** Dentro da seção Resumo, depois dos cartões: `<a class="btn secondary" href="#/evolucao">Ver evolução</a>`. A regra `.painel-sec > .btn{justify-self:start}` já o posiciona. Detalhes:
- Aparece uma vez por tela, mesmo com vários fundos, e só se algum fundo tem Resumo não vazio e a rota está liberada.
- O fundo escolhido segue pelo estado compartilhado.
- `esqueleto()` do Painel ganha um `.skel.skel-btn` (44 px de altura) no Resumo quando a rota está liberada, para o link não deslocar o que está abaixo (CLS).
- Mudança no Painel: reverificar o Painel e o Mapa de Vínculos.

**Estado compartilhado.**
- O fundo é o mesmo `estado.fundoSelecionado` do Painel, e `seletorFundos()` de `casca.js` é reutilizado na topbar, com o mesmo rótulo "Fundo" e a mesma primeira opção "Todos os fundos".
- `estado.js` ganha `evoFiltro = { periodo: '12m', serie: null }`, só em memória, apagado por `limparEstado()`. Nunca vai à URL, ao título ou a storage.
- Trocar o fundo faz `serie = null`.
- Se `forbidden` vier com um `p_series` guardado, tenta uma vez com `null`. Se vier com `p_funder` guardado, tenta uma vez com `null` (igual ao Painel). Depois disso vai a `#/sem-acesso`.

### 1.1 Estrutura da página

```
div.shell.iv-page  (casca)
... topbar: [div.fundo-sel (só com >1 fundo)] [avatar]
div.content > div.page
  div.page-head > h1.page-title[tabindex=-1] "Evolução"  +  p.page-sub "Fundo: X · Posição em dd/mm/aaaa" | "Todos os fundos · Posição em …"
  div.evo-filtros                       (não é <form>; aplica ao mudar)
    div.field > label[for=sel-periodo] "Período"  + select#sel-periodo.input.input-sel
    div.field > label[for=sel-serie]   "Série"    + select#sel-serie.input.input-sel   (condição da decisão 8)
  div.evo[aria-busy]                    (um .evo-bloco por fundo, sem somar fundos)
    div.evo-bloco
      h2.iv-h2 nome do fundo            (só com mais de um bloco)
      div.evo-notas > p.help...         (E-T04, E-T07, E-T03, E-T06, E-T09, quando não nulos; ver seção 7)
      p.iv-alert.info                   (parcial: truncated.points e/ou janela do gráfico)
      div.card.evo-card
        figure.evo-fig
          figcaption.evo-cap
          div.evo-painel > ul.evo-leg + div.evo-plot > svg.evo-svg.evo-svg-lin
          div.evo-painel > ul.evo-leg + div.evo-plot > svg.evo-svg.evo-svg-col
          div.evo-quadro (quadro de leitura do ponto)
      p.help (E-T05, quando não nulo)
      h2|h3.iv-h2 "Valores por mês"
      div.evo-tabela.table-wrap.card.flush[role=region][tabindex=0][aria-labelledby=id da caption]
        table.tbl-evo > caption.sr-only + thead + tbody + tfoot
      button.btn.secondary "Mostrar mais (n)"   (só com mais de 36 linhas)
  footer (casca)
```

**Ordem de Tab.**
1. Link "Ir para o conteúdo".
2. Sidenav (Painel, Evolução, Conta).
3. Seletor Fundo (se houver).
4. Avatar.
5. Período.
6. Série (se houver).
7. Região da tabela (`tabindex=0`).
8. "Mostrar mais" (se houver).
9. "Termos e Privacidade".

O gráfico não cria nenhuma parada de Tab: não há `tabindex`, `a` nem `button` dentro de `svg`.

**Foco.**
- Os selects mantêm o foco ao mudar (igual ao Painel).
- Depois de "Tentar de novo", o foco vai ao `h1` (o botão sai do DOM).
- Sem `aria-live` no app. `role="status"` só no parágrafo de carregamento (precedente do Painel).

### 1.2 Seletores

| Seletor | Opções | Padrão | Observações |
| --- | --- | --- | --- |
| Fundo (topbar) | "Todos os fundos" e os fundos de `funds[]` | o do estado compartilhado | Só com `funds.length > 1`. "Todos" = um bloco por fundo, sem total consolidado (P3-10). |
| Período | "6 meses" (`6m`), "12 meses" (`12m`), "24 meses" (`24m`), "Desde o primeiro aporte" (`all`) | `12m` | Valor enviado como `p_period`. Fora da lista nunca é enviado. |
| Série | "Todas as séries" (valor vazio) e `series_list` filtrada pelo fundo, na ordem do servidor | "Todas as séries" | Texto = `series`, mais " (Encerrada)" se E-T08 não for nulo e `status==='closed'`. Valor = `series_id`. Só com 2 ou mais séries. |

- A lista de séries vem de `series_list` da resposta mais recente. Ao escolher uma série, o select não é reconstruído durante o carregamento (RN3.3.6). O front filtra por `fund_id` para o fundo em escopo; isso é filtro, não cálculo.
- Os `select` ocupam 100% do campo (`.evo-filtros .input-sel{width:100%}`).
- Em 160 px o nome da série na versão fechada do `select` nativo pode ser truncado pelo navegador (mesma ressalva do Painel). O nome completo aparece na `figcaption` e na caption, com quebra livre.
- `truncated.series` verdadeiro: `p.help` abaixo do select com E-A12.

### 1.3 Troca rápida de seletores (resposta antiga descartada)

1. `change` do select:
 - grava o estado;
 - `seq++`;
 - remove imediatamente `.evo` e põe o esqueleto (nenhum valor antigo sobrevive ao `await`);
 - atualiza o `page-sub` com a data em esqueleto (`.skel-data`);
 - `aria-busy=true` em `.evo`.
2. A resposta só vale se `meu === seq` **e** o eco bater com o pedido:
 - `selected === (p_funder||null)`;
 - `selected_series === (p_series||null)`;
 - `period.key === p_period`.
 Caso contrário é descartada. Se o eco não bater e `meu === seq`, é erro "inválido" (texto geral).
3. `dispose()` faz `seq++`, desconecta o `ResizeObserver` e remove o `keydown` do documento.

## 2. Estados

| Estado | Tela |
| --- | --- |
| Carregando (entrada e toda troca) | `h1`, `p.iv-lead[role=status]` com A06, filtros (Período real; Série e Fundo só após a primeira resposta, com `.skel` de 44 px de altura no lugar da Série), `.evo` com `.skel.evo-skel-graf` e `.skel.evo-skel-tab`. As alturas do esqueleto usam as mesmas variáveis CSS do gráfico. Sem valor antigo. |
| Vazio (bloco com `points.length===0`) | `p.iv-info` com o texto aprovado do Painel (`TX.vazioResumo`, reaproveitado). Sem gráfico, sem tabela, sem zero enganoso. Cada fundo decide o seu. |
| Vazio de série (todos os pontos da janela são `null`) | `p.iv-info` com A06b ("Sem posição neste período."). Tabela com "—" continua. |
| Erro | `.card.painel-erro` com `alertBox` (role=alert), texto de `textoErro(r)` (já aprovado e centralizado) e "Tentar de novo" (um clique, sem repetição automática). Os seletores e a casca continuam utilizáveis. |
| Sem permissão | Roteador (seção 1). |
| Sucesso | Blocos completos. |
| Parcial | `.iv-alert.info` acima do gráfico: E-A11 (`truncated.points`) e/ou E-A13 (janela do gráfico). Os dois podem aparecer juntos. |
| `pending_redemptions > 0` | E-T06 (se aprovado), nas notas. Número do último ponto pode diferir do Painel. |

Não há toast, `aria-live`, estilo ou script inline.

### 2.3 Ajuste da sidenav horizontal (acréscimos ao CSS, depois das regras existentes)

```
@media (max-width:760px){ .sidenav-items{flex:1 1 auto;min-width:0} .nav-btn{flex:0 1 auto;min-width:44px;padding:8px 12px} }
@media (max-width:420px){ .sidenav{gap:6px;padding:10px 8px} .sidenav-items{flex:1;justify-content:space-between;gap:4px}
.nav-btn{flex:1 1 0;padding:8px 4px;gap:6px;justify-content:center} }
@media (max-width:319px){ .nav-btn{flex:0 0 44px;width:44px;padding:0} .nav-txt{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap} }
.nav-txt{white-space:nowrap}
```
Contas de 320 px: (304 - 8) / 3 = 98 px por item, e o conteúdo mais largo ("Evolução") tem ~90 px. Em 319 px ou menos entram só os ícones (nome acessível pelo texto sr-only). A verificar com medição: `.sidenav` sem rolagem horizontal e `.nav-txt` com `scrollWidth<=clientWidth` em todas as larguras da matriz.

## 3. Gráfico SVG (3.5)

### 3.1 Estrutura, classes e seletores

```
figure.evo-fig
figcaption.evo-cap                       texto: "{E-T01}[ e {E-T02}] por mês · {fundo} · {série|Todas as séries} · de dd/mm/aaaa a dd/mm/aaaa"
div.evo-painel
  ul.evo-leg > li > svg.evo-sw (traço+marcador) + span texto     (um li por série desenhada)
  div.evo-plot
    svg.evo-svg.evo-svg-lin[role=img][aria-label][aria-describedby][viewBox][width][height][focusable=false]
      desc#evo-{k}-d1
      g.evo-g-grid   line.evo-gl (um por tick), line.evo-zero (linha do zero)
      g.evo-g-y      text.evo-tick (rótulos do eixo Y; .evo-halo no modo interno)
      g.evo-g-x      line.evo-xt (marcas), text.evo-tick (rótulos do eixo X)
      g.evo-s.evo-s-valor   path.evo-ln.evo-ln-valor  +  circle.evo-mk.evo-mk-valor[data-d]   (um por ponto)
      g.evo-s.evo-s-aplic   path.evo-ln.evo-ln-aplic  +  path.evo-mk.evo-mk-aplic[data-d]     (losango)
      g.evo-g-fim    text.evo-end (rótulo direto no fim de cada linha, só se couber)
      line.evo-cur   (guia vertical do ponto ativo)
      rect.evo-hit   (transparente, cobre a área do gráfico; recebe os eventos de ponteiro)
div.evo-painel
  ul.evo-leg > li > svg.evo-sw (retângulo com o mesmo padrão) + span
  div.evo-plot
    svg.evo-svg.evo-svg-col[...]
      defs > pattern#evo-{k}-pres, pattern#evo-{k}-pjur
      g.evo-g-grid / .evo-g-y / .evo-g-x   (mesmos nomes)
      g.evo-g-bars  rect.evo-b.evo-b-ap | rect.evo-b.evo-b-res[fill=url(#…)] | rect.evo-b.evo-b-jur[fill=url(#…)]   ([data-d], [data-t])
      line.evo-cur  ·  rect.evo-hit
div.evo-quadro   (seção 3.7)
```

- `k` é o índice do bloco (ids únicos com vários fundos).
- Todo elemento do SVG é criado por `createElementNS`, com atributos de geometria (`d`, `x`, `y`, `cx`, `cy`, `width`, `height`, `viewBox`, `points`). Cor, espessura, traço e fonte vêm só de classes CSS.
- **Única exceção:** `fill="url(#evo-k-pres)"` e `fill="url(#evo-k-pjur)"` como atributo de apresentação nas colunas de resgates e juros. Motivo: `url(#id)` dentro de CSS externo é frágil entre navegadores. A cor dentro do padrão vem de classes. Atributo de apresentação não é `style` e a CSP não bloqueia. A varredura é por `[style]`, não por `fill`.
- Nenhum `<title>` nem atributo `title` no SVG.

### 3.2 Tokens e contraste

O gráfico fica dentro de `.card` (`--card`: #fff no claro, #2b2321 no escuro). Só tokens existentes, sem verde nem vermelho, sem área entre linhas:

| Elemento | Token | Contraste (calculado, não medido) |
| --- | --- | --- |
| Linha de valor, marcador cheio, coluna de aportes, contorno de colunas | `--ink` | 15,4:1 claro · ~13,8:1 escuro |
| Linha de aplicado (tracejada) e marcador | `--muted` | ≥ 6,1:1 claro · ≥ 6,8:1 escuro (mínimo exigido 3:1) |
| Linha do zero, marcas do eixo X, guia do ponto ativo | `--line-strong` | 3,9:1 claro · 4,35:1 escuro (≥ 3:1) |
| Rótulos dos eixos e do fim das linhas (texto) | `--muted` e `--ink` | ≥ 4,5:1 nos dois temas |
| Grade horizontal | `--line` | decorativa (os rótulos do eixo carregam a informação); ver ressalva abaixo |

Ressalva da grade: `--line` (#ece8e1) sobre branco tem ~1,2:1 e reprova se for tratada como elemento informativo. Ela é decorativa porque cada tick tem rótulo numérico e a linha do zero é `--line-strong`. O Verificador mede e confirma o enquadramento.

CSS (acréscimo; nada existente é alterado):

```
.evo-gl{stroke:var(--line);stroke-width:1}
.evo-zero{stroke:var(--line-strong);stroke-width:1.5}
.evo-xt{stroke:var(--line-strong);stroke-width:1}
.evo-tick{fill:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
.evo-halo{paint-order:stroke;stroke:var(--card);stroke-width:3px;stroke-linejoin:round}
.evo-end{fill:var(--ink);font-size:12px;font-weight:700}
.evo-ln{fill:none;stroke-linejoin:round;stroke-linecap:round}
.evo-ln-valor{stroke:var(--ink);stroke-width:2.5}
.evo-ln-aplic{stroke:var(--muted);stroke-width:2;stroke-dasharray:7 5}
.evo-mk-valor{fill:var(--ink);stroke:var(--card);stroke-width:2}
.evo-mk-aplic{fill:var(--card);stroke:var(--muted);stroke-width:2}
.evo-mk.evo-ativo{stroke-width:3.5}
.evo-cur{stroke:var(--line-strong);stroke-width:1;stroke-dasharray:2 3}
.evo-b{stroke:var(--ink);stroke-width:1}
.evo-b-ap{fill:var(--ink)}
.evo-pt-bg{fill:var(--card)}  .evo-pt-ln{stroke:var(--ink);stroke-width:2}  .evo-pt-dot{fill:var(--ink)}
.evo-hit{fill:transparent;cursor:crosshair}
.evo-svg{display:block;max-width:100%;height:auto;touch-action:pan-y;-webkit-user-select:none;user-select:none}
.evo-plot{--evo-h-lin:240px;--evo-h-col:150px;min-width:0}
@media (max-width:820px){ .evo-plot{--evo-h-lin:200px;--evo-h-col:130px} }
```

Sem `transition` nem `animation` em nenhum `.evo-*`: o gráfico é redesenhado sem animação, o que cobre `prefers-reduced-motion`. O esqueleto é estático. A regra global existente de reduced-motion continua valendo. Nenhum uso de `.neg` na Evolução (valor negativo, se vier, mostra "-R$" com sinal e sem cor de perigo).

### 3.3 Codificação sem depender de cor

| Dado | Codificação |
| --- | --- |
| Valor da posição | Linha contínua grossa (2,5 px), marcador circular cheio |
| Valor aplicado | Linha tracejada (7 4), marcador losango vazado |
| Aportes | Coluna cheia (sólida) |
| Resgates | Coluna hachurada (45 graus) com contorno |
| Juros pagos | Coluna pontilhada com contorno |

Mais: ordem fixa dentro do grupo (Aportes, Resgates, Juros), legenda em texto com o mesmo desenho (os `svg.evo-sw` usam as mesmas classes e os mesmos `pattern`), e rótulo direto no fim de cada linha. Colunas com valor 0 não geram `rect` (o quadro e a tabela mostram R$ 0,00). Valor positivo muito pequeno recebe altura mínima de 1 px.

### 3.4 Algoritmos (desenho, não cálculo financeiro)

**Dados de entrada.**
- Todo valor passa por `num()` (aceita número ou texto numérico). `null` continua `null` e `0` continua `0`.
- Os pontos vêm na ordem do servidor (crescente por data). O parser rejeita data inválida ou não crescente (vira erro "inválido").
- Os fluxos entram pela chave `YYYY-MM` (`flows[].month` com `points[].date`).

**Janela.**
```
W = floor(largura do .evo-plot)                 // px de CSS
H_lin, H_col = variáveis CSS lidas por getComputedStyle
topo = 18; base = 26 (rótulos do eixo X)
```
As margens são calculadas **uma vez**, com a escala dos dados completos (N pontos). A janela só pode reduzir o máximo, então as margens nunca ficam pequenas demais.

```
wTick = maior largura medida entre os rótulos do eixo Y (das duas escalas)    // medida com text de prova + getComputedTextLength; fallback = 7,2 px por caractere
modoMargem = (wTick + 14) <= 0.28*W
esq = modoMargem ? ceil(wTick)+10 : 6            // modo interno: rótulos sobre a linha de grade, com halo
rotuloDireto = (W >= 640) e há linhas
dir = rotuloDireto ? ceil(maior largura dos nomes E-T01/E-T02 medidos)+12 : 8
plotW = W - esq - dir
K = min(N, max(1, floor(plotW/16)))              // janela: os K pontos mais recentes
bw = plotW / K                                   // largura da faixa de cada ponto
x(i) = esq + (i + 0.5)*bw                        // centro da faixa; linhas e colunas compartilham o eixo
```

**Escala Y (bonita, com zero).**
```
lo = min(0, menor valor da janela); hi = max(0, maior valor da janela)     // valor e aplicado juntos
se hi == lo (tudo zero):  domínio [0,1], ticks = [0], só o rótulo do zero
alvo = lin: clamp(round(plotH/48), 3, 5) · col: clamp(round(plotH/40), 2, 3)
raw = (hi - lo)/alvo
passo = niceStep(raw)    // m = r<=1?1 : r<=2?2 : r<=2.5?2.5 : r<=5?5 : 10 ; passo = m*10^floor(log10 raw) ; mínimo 0,01
min = floor(lo/passo)*passo ; max = ceil(hi/passo)*passo ; ticks = min..max de passo em passo (arredondar a 6 casas)
decimais do rótulo = Number.isInteger(passo) ? 0 : 2        // "R$ 250.000.000" ou "R$ 2,50"
y(v) = topo + (1 - (v - min)/(max - min)) * plotH          // 1 casa decimal nos atributos
```
O eixo Y começa em zero para dados não negativos (P3-04). A linha do zero é a base do desenho. Se algum valor vier negativo, o eixo se estende para baixo até o tick negativo mais próximo e o zero continua com a linha forte. Sem animação, sem curva suavizada, sem extrapolação. As linhas são retas entre pontos e quebram em `null` (um subcaminho `M` novo depois do `null`). Um único ponto não nulo vira só marcador.

**Rótulos do eixo X (rarefação por medida).**
```
Lm = largura medida de "mmm/aa" (maior entre os rótulos)    Ld = largura medida de "dd/mm/aaaa"
s  = menor valor de {1,2,3,4,6,12} tal que s*bw >= Lm + 8
rótulos nos índices i = K-1, K-1-s, K-1-2s, ... >= 0         // ancorado no fim: o último ponto sempre tenta ter rótulo
último rótulo = dd/mm/aaaa (data do as_of); os outros = mmm/aa (jan/26), por fatiamento de texto, sem new Date
ancoragem: se centro-L/2 < 2 → start em x=2 ; se centro+L/2 > W-2 → end em x=W-2
poda gananciosa do fim para o começo: descartar o rótulo cuja caixa [x0,x1] esteja a menos de 6 px do rótulo já mantido
marcas (line.evo-xt) em todos os pontos se bw >= 6; senão só nos rótulos
```

**Rótulos diretos no fim das linhas** (`.evo-end`, só com `W >= 640`):
- Posição: à direita do último ponto, centrados na vertical de y.
- Se `|y1 - y2| < 14`, afastar um para cima e o outro para baixo (±8 px) para não se sobreporem.
- Rótulo que não cabe (largura > espaço) não é desenhado. O valor continua no quadro, na legenda e na tabela.
- Com **1 ponto**, cada série ganha um rótulo de valor ao lado do marcador (`moeda`), ancorado por clamp (start ou end se estourar a borda). Se a largura medida do texto for maior que `W-4`, não é desenhado.

**Redesenho.** `ResizeObserver` no `.evo-plot`, com `requestAnimationFrame`. Só redesenha se `|W - Wanterior| >= 1`. Troca de tema (claro/escuro) não redesenha: as cores vêm de variáveis CSS.

**Ponteiro e toque** (um conjunto de ouvintes em cada `.evo-plot`, mapeando para a faixa pelo `x`):
```
i = clamp(floor((clientX - rect.left)*(W/rect.width) - esq)/bw), 0, K-1)
```
- `pointermove` e `pointerdown` ativam o ponto `i`, com atualização no máximo uma vez por `requestAnimationFrame`.
- Mouse: `pointerleave` volta ao ponto padrão (o último).
- Toque (`touch-action: pan-y`, o deslize horizontal move o ponto, o vertical rola a página): o ponto fica até outro toque.
- Esc: um único `keydown` no documento, ativo só enquanto o ponto atual não é o padrão, volta ao último. Não há foco no gráfico, então o Esc funciona de onde o usuário estiver.
- O ponto ativo recebe `.evo-ativo` nos marcadores e a guia `.evo-cur` nos dois SVGs. A atualização é O(1): troca a classe do anterior e do novo e reescreve nós de texto pré-criados.

### 3.5 Descrição acessível (só fatos; sem adjetivo, tendência ou comparação)

`aria-label` (nome): "Gráfico de linhas: {E-T01}[ e {E-T02}]" e "Gráfico de colunas: aportes, resgates e juros pagos".

`<desc>` do gráfico de linhas (primeiro e último ponto não nulos da janela; tudo formatado por `moeda` e `dataBr`):
- Quando K < N, começa com "Gráfico com os últimos {K} de {N} pontos."
- "{fundo}[ · {série}]. {K} pontos mensais, de {dd/mm/aaaa} a {dd/mm/aaaa}. Primeiro ponto, {dd/mm/aaaa}: {E-T01} {R$}[, {E-T02} {R$}]. Último ponto, {dd/mm/aaaa}: {E-T01} {R$}[, {E-T02} {R$}]. Os valores de cada mês estão na tabela abaixo."
- Com 1 ponto: "{fundo}[ · {série}]. Um ponto, {dd/mm/aaaa}: {E-T01} {R$}[, {E-T02} {R$}]. Os valores estão na tabela abaixo."

`<desc>` do gráfico de colunas:
- "Colunas por mês de aportes, resgates e juros pagos, com resgates e juros em valor líquido. {K} meses, de {mmm/aaaa} a {mmm/aaaa}. Os valores de cada mês estão na tabela abaixo."
- Se todos os fluxos da janela forem 0, acrescentar: "Nenhum valor diferente de zero no período mostrado."

Nunca usar "subiu", "caiu", "cresceu", "maior", "menor", "melhor" ou "pior". A descrição passa pela varredura da seção 8.

### 3.6 Comportamento por quantidade de pontos e valores extremos

| Caso | Comportamento |
| --- | --- |
| N = 0 | Sem gráfico nem tabela: estado vazio. |
| N = 1 | Faixa única centrada. Só marcador (sem linha) com rótulo de valor; rótulo de data `dd/mm/aaaa`. Colunas com 1 grupo. Quadro padrão = esse ponto. Tabela com 1 linha. A descrição diz "Um ponto". |
| N = 2 | Linha reta entre os dois marcadores. Rótulo do último = data; o primeiro só se couber (poda). Em 160 px normalmente fica só o último; o primeiro está na descrição e na tabela. |
| N = 61 | Janela K = min(61, floor(plotW/16)). A partir de plotW ≥ 976 mostra os 61 (stride de rótulos 4 em bw ≈ 16, última data e rótulo anterior podados se se tocarem). Abaixo disso, K menor, com a frase E-A13. Tabela com as 61 linhas (36 visíveis e as outras sob "Mostrar mais"). |
| Valor R$ 999.999.999,99 | Passo 2,5e8, ticks 0, 250.000.000, 500.000.000, 750.000.000, 1.000.000.000 (sem centavos). Em W estreito o modo interno usa a largura da tela inteira. Rótulos de fim e de ponto único só se couberem. No quadro e na tabela o número nunca quebra (seção 3.7 e 4). |
| Valor 0 em todos os pontos | Ticks `[0]`, linha na base, marcadores sobre o zero. |
| Fluxos todos 0 | O SVG de colunas é desenhado só com o eixo e o rótulo do zero, mais a frase de fato na `<desc>`. |
| Série com `null` iniciais | Sem marcador nem caminho nesses pontos; linha começa no primeiro não nulo. Tabela: "—" com texto "Sem posição". |
| Valor negativo (inesperado) | Domínio estende abaixo de zero; zero marcado; sem cor de alerta. |
| Valor 0 real depois de resgate total | Marcador e linha no zero. Distinto de `null`. |

Medidas SVG de referência (ver seção 3.4): topo 18, base 26, alturas 240/150 (≥ 821 px) e 200/130 (≤ 820 px). Marcadores: círculo de raio 4,5 e losango de semidiagonal 5,5.

### 3.7 Quadro de leitura do ponto (sem `title` nativo)

`div.evo-quadro`, **sempre no DOM e sempre com conteúdo**, abaixo dos dois SVGs, em qualquer largura. O padrão é o último ponto (`as_of`), então não há salto de altura nem estado vazio. Os nós de texto são criados uma vez e só têm o `textContent` trocado.

Duas listas de definição:
- **Posição:** `p.evo-q-t` = "Posição em {dd/mm/aaaa}", seguido de `dl` com {E-T01}, {E-T02 (se houver)} e Quantidade (só com série).
- **Movimentos:** `p.evo-q-t` = "Movimentos em {mmm/aaaa}", seguido de `dl` com "Aportes", "Resgates (valor líquido)" e "Juros pagos (valor líquido)".

Valores `null` mostram "—" com texto sr-only.

```
.evo-quadro{display:grid;gap:10px;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--soft);min-height:...}
.evo-q-dl{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px 16px}
.evo-q-dl > div{min-width:0;container-type:inline-size}
.evo-q-dl dt{font-size:12.5px;color:var(--muted);font-weight:600}
.evo-q-dl dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums;font-size:clamp(11px,9cqi,15px)}
.iv-page .evo-q-dl .vlr,.iv-page .evo-q-dl .vlr-pre{white-space:nowrap}
```
`clamp(11px, 9cqi, 15px)` com `nowrap` garante que "R$ 999.999.999,99" (17 caracteres ≈ 9,2 em) caiba numa linha em contêiner de 124 px (fonte 11 px ≈ 101 px). Esta é a regra de "sem quebra de números" no quadro, em vez da quebra em ≤260 px do Painel. Validar por medição em 160 px.

## 4. Tabela equivalente (3.6)

### 4.1 Estrutura

```
div.evo-tabela.table-wrap.card.flush[role=region][tabindex=0][aria-labelledby="evo-{k}-cap"]
table.tbl-evo
  caption#evo-{k}-cap.sr-only   "{fundo} · {série|Todas as séries} · de dd/mm/aaaa a dd/mm/aaaa · do mais recente ao mais antigo"
  thead > tr > th[scope=col]   Mês | [Quantidade] | {E-T01} | [{E-T02}] | Aportes | Resgates (valor líquido) | Juros pagos (valor líquido)
  tbody#evo-{k}-tb > tr[data-d] > th[scope=row] (time: mmm/aaaa; na primeira linha, span.evo-pos "Posição em dd/mm/aaaa")  + td.num ...
  tfoot > tr > th[scope=row] "Total do período" + td "—"(valor, aplicado, quantidade, aria-hidden, com sr-only "Não se aplica") + td.num totais de aportes/resgates/juros
```

- A caption é sr-only e o título visível é um `h2`/`h3` curto acima da região ("Valores por mês", A07). Motivo: uma `caption` visível rola junto com a tabela e some em telas estreitas.
- A coluna Quantidade só existe com série escolhida e fica logo depois de Mês (mesma ordem das Posições).
- A coluna {E-T02} só existe se E-T02 não for nulo.
- **Ordem:** do mais recente ao mais antigo (P3-04). A primeira linha identifica "Posição em dd/mm/aaaa" (data de `as_of`); as demais mostram só o mês.
- **Sem coluna** de variação, diferença, percentual ou "rendimento".
- Células nulas: "—" `aria-hidden` mais `span.sr-only` "Sem posição" (valor, aplicado, quantidade) ou "Sem informação" (fluxo ausente, caso inesperado). Zero real mostra "R$ 0,00". Mês sem movimento mostra "R$ 0,00" nos fluxos.
- O `tfoot` usa `period_totals` do servidor (o front não soma). Se a chave faltar, sem `tfoot`. Sem total de rendimento.
- Todas as linhas ficam no DOM. Com mais de 36, as linhas mais antigas além da 36ª recebem `hidden` e o botão `.btn.secondary` "Mostrar mais ({n})" (`aria-expanded`, `aria-controls=evo-{k}-tb`) alterna, só no cliente, sem nova chamada; depois "Mostrar menos".
- Cada `tr` e cada marcador/coluna têm `data-d="AAAA-MM-DD"` para o teste de igualdade.

### 4.2 CSS da tabela (valores; lição de nowrap do Painel)

```
.evo-tabela{background:(as 4 camadas de .pos-tabela: sombras de rolagem)}
.tbl-evo{width:100%;border-collapse:collapse}
.tbl-evo th,.tbl-evo td{padding:12px 10px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
.tbl-evo thead th{font-size:13px;font-weight:700;color:var(--muted);background:var(--soft)}
.tbl-evo tbody th{font-weight:700}
.tbl-evo .num{text-align:right;font-variant-numeric:tabular-nums}
.tbl-evo tfoot th,.tbl-evo tfoot td{font-weight:700;border-top:1px solid var(--line-strong)}
.iv-page .tbl-evo th,.iv-page .tbl-evo td{white-space:nowrap;overflow-wrap:normal;word-break:normal}
.iv-page .tbl-evo thead th{white-space:normal;min-width:8ch}              /* cabeçalho pode quebrar entre palavras, nunca no meio */
.iv-page .tbl-evo .vlr,.iv-page .tbl-evo .vlr-pre{white-space:nowrap}      /* vence a regra de ≤260 px: número nunca quebra na tabela */
.tbl-evo thead th:first-child,.tbl-evo tbody th,.tbl-evo tfoot th{position:sticky;left:0;z-index:1;background:var(--card)}
.tbl-evo thead th:first-child{background:var(--soft)}
.tbl-evo tbody th{border-right:1px solid var(--line)}
.evo-pos{display:block;font-size:12.5px;font-weight:600;color:var(--muted)}
@media (max-width:240px){ .tbl-evo thead th:first-child,.tbl-evo tbody th,.tbl-evo tfoot th{position:static} }
```
A especificidade de `.iv-page .tbl-evo .vlr` (0,3,0) vence `.iv-page .vlr` dentro do `@media (max-width:260px)` (0,2,0), então o número não quebra mesmo a 160 px: a tabela rola por dentro. A região rolável tem `tabindex=0` (regra de região rolável focável; precedente do Painel). Nenhuma rolagem horizontal da página.

Formato: `moeda()` de `painel-fmt.js` para valor, aplicado e fluxos; `quantidade()` para quantidade; `dataBr()` para datas; mês por `mesAno()` (novo, por fatiamento de texto, ex.: "ago/2026"). A função `valor()` do `painel-partes.js` não é reutilizada porque aplica `.neg`; criar `valorEvo()` sem `.neg`.

## 5. Responsivo e matriz de larguras

- Gráfico: largura = contêiner, alturas pelas variáveis CSS. Corte de janela (K) e modo de margem (interno/lateral) decidem o layout nas larguras pequenas.
- `.evo-filtros`: `grid-template-columns: repeat(auto-fit,minmax(min(220px,100%),1fr))`, gap 12/16.
- `.evo-card{padding:16px 16px 12px}`; em ≤240 px: `padding:8px`.
- `.evo-leg`: `display:flex;flex-wrap:wrap;gap:4px 16px`; o texto da legenda quebra entre palavras.
- `.evo-notas p` e `.evo-cap` usam `overflow-wrap:anywhere` herdado de `.iv-page *` (nomes longos de fundo e série quebram, nada é cortado).
- Em ≥ 1181 px e em 2560 px: `.page` já limita a 1320 px; o gráfico não passa disso (W ≤ ~1230).
- Matriz do Verificador (claro e escuro): 160, 200, 240, 241, 260, 261, 300, 319, 320, 360, 390, 420, 421, 430, 560, 561, 600, 760, 761, 768, 820, 821, 1024, 1180, 1181, 1280, 1440, 1920, 2560 px.

## 6. Arquivos a criar e alterar (para o Desenvolvedor)

**Novos**
- `js/lib/grafico-svg.js`: escalas, ticks, rarefação, janela K e desenho de linhas e colunas. Sem dependência do negócio; reutilizável pelas Partes 4 e 5.
- `js/lib/evolucao-fmt.js`: `mesAbrev`, `mesAno`, `moedaInteira` (por fatiamento, sem `new Date`).
- `js/lib/textos-evolucao.js`: grupo A com valor, grupo B `null` (seção 7), `evolucaoDisponivel()`.
- `js/views/evolucao.js`: roteamento de estados, seletores, `seq`, eco, `dispose`.
- `js/views/evolucao-partes.js`: filtros, bloco, notas, quadro, tabela, esqueleto.

**Alterados**
- `styles.css`: bloco "Evolução (Parte 3)" só com acréscimos e o ajuste da sidenav (2.3).
- `icones.js`: ícone `evolucao`.
- `casca.js`: item `evolucao` na sidenav.
- `router.js`: rota `#/evolucao`, guarda igual à do Painel.
- `api.js`: `evolucao({funder, period, series})` e parser (ver seção 10).
- `estado.js`: `evoFiltro`.
- `painel.js` e `painel-partes.js`: link "Ver evolução" e esqueleto do botão.
- `index.html`: `modulepreload` e `?v=` novos.
- `README.md`.

Todo `import` leva `?v=`; sem `innerHTML`; todo texto do banco por nó de texto. A CSP não muda: sem script ou estilo inline e sem fonte externa.

Orçamento de JS: hipótese de até 15 KB (ficha), a medir (gzip e bruto).

## 7. Textos

### 7.1 Grupo A: entram na tela (interface, navegação e estado, no mesmo critério dos textos "aprovados" do Painel; o Maestro pode reclassificar)

| ID | Texto |
| --- | --- |
| E-A01 | "Evolução" (sidenav, `h1`, título do documento). Rótulo-hipótese da ficha (P2-13); confirmar. |
| E-A02 | "Período", "Série", "Fundo" (já existe), "Todos os fundos" (já existe), "Todas as séries" |
| E-A03 | "6 meses", "12 meses", "24 meses", "Desde o primeiro aporte" |
| E-A04 | Colunas e rótulos: "Mês", "Quantidade" (já existe), "Aportes", "Resgates (valor líquido)", "Juros pagos (valor líquido)", "Total do período" |
| E-A05 | "Posição em {dd/mm/aaaa}" (padrão do Painel), "Movimentos em {mmm/aaaa}", sr-only "Sem posição", "Sem informação", "Não se aplica" |
| E-A06 | "Carregando a evolução…". E-A06b: "Sem posição neste período." O vazio de fundo reaproveita `TX.vazioResumo` e os erros reaproveitam `textoErro` e `TX.tentar`. |
| E-A07 | "Valores por mês" (título da tabela) |
| E-A10 | "Ver evolução" (link no Painel) |
| E-A11 | "Mostrando os últimos {n} meses." (`truncated.points`) |
| E-A12 | "Mostrando as primeiras {n} séries." (`truncated.series`) |
| E-A13 | "Gráfico com os últimos {k} de {n} meses. A tabela traz todos." |
| E-A14 | Frases de `figcaption`, `caption`, `aria-label` e `<desc>` (seção 3.5 e 4.1) |

Reaproveitam-se `TX.mostrarMais`, `TX.mostrarMenos`, `TX.todosFundos` e `TX.fundo`.

### 7.2 Grupo B: dependem do Yuri ou do jurídico. Ficam `null` e fora da tela, com versão neutra provisória para aprovar

| ID | Onde entra | Proposta neutra provisória (a aprovar) | Se `null` |
| --- | --- | --- | --- |
| E-T01 | Rótulo da série de valor (gráfico, legenda, quadro, tabela, descrição). **Bloqueante.** | "Valor da posição" | Rota não liberada (decisão 9). |
| E-T02 | Rótulo da série de aplicado (P3-01) | "Valor aplicado" (distinto de "Investido" do Painel, que tem outra definição quando há resgate pendente; o Yuri decide) | Linha, marcador, coluna, item do quadro e legenda de aplicado somem. |
| E-T03 | Definição de "aplicado" | "Valor aplicado: soma dos aportes pagos, menos o valor aplicado correspondente aos resgates pagos, até a data de cada ponto." | Sem nota. |
| E-T04 | Nota informativa, acima do gráfico | "Posição informada pelo fundo em {dd/mm/aaaa}." | Sem nota (a data continua no subtítulo). |
| E-T05 | Explicação da mudança do valor depois de juros ou resgate, abaixo do gráfico | "Pagamentos de juros e resgates saem da posição: o valor da posição pode mudar na data do pagamento." | Sem explicação. |
| E-T06 | Resgate pendente (`pending_redemptions > 0`) | "Há {n} resgate pendente. Esta tela considera só os pagamentos já realizados; o Painel considera também a quantidade pendente, por isso os valores podem diferir." (plural: "Há {n} resgates pendentes.") | Sem aviso. |
| E-T07 | Ajuste retroativo (P3-08) | "Valores de datas anteriores podem ser ajustados pelo fundo." | Sem aviso. |
| E-T08 | Série encerrada (P3-12) | "Encerrada" (sufixo no select e na caption) | Sem sufixo. |
| E-T09 | `undated_paid` > 0 (defesa; produção tem 0) | "{n} movimento pago sem data de pagamento não aparece nesta tela." (plural análogo) | Omissão silenciosa. **Risco que o Maestro precisa aceitar.** |

Posição fixa das notas: E-T04, E-T07, E-T03, E-T06 e E-T09 em `.evo-notas` (`p.help`), acima do gráfico e do parcial; E-T05 logo abaixo do gráfico.

Regras:
- Nenhum texto do grupo B pode conter `[preencher]`; se não está aprovado, é `null`.
- O componente que recebe `null` não renderiza o bloco.
- A explicação E-T05 e a definição E-T03 citam o fato; nenhuma delas usa as palavras da seção 8.

## 8. Limites de linguagem e varredura (3.7)

**Lista de partida** (a lista final é do jurídico, P3-11), com bordas de palavra Unicode (`(?<![\p{L}])…(?![\p{L}])`, flags `iu`), para não confundir "aplicado" com "aplique":
`rentabilidade|rent[áa]vel|retornos?|rendimentos?|rendem?|ganhos?|ganhar|lucros?|perdas?|perder|preju[ií]zo|valoriza(ção|ções)|valorizou|desvaloriza\w*|desempenho|proje(ção|ções)|projetad\w*|previs(ão|ões)|tend[êe]ncias?|metas?|melhor(es)?|pior(es)?|recorde|recomend\w*|aproveite|invista|aplique|aplicar|resgatar|oferta\w*`, mais o caractere `%`, as setas e triângulos (`▲▼↑↓⬆⬇`) e um `+` colado a `R$`.

**Onde varrer.** `innerText` da página, valores de `aria-label`, `aria-describedby` e `title`, `textContent` de todo `<desc>`, `alt`, `placeholder`, todos os `option`, e as strings estáticas não nulas de `textos-evolucao.js`. Resultado esperado: zero ocorrências, em todos os estados e fixtures.

Na tela: nenhum percentual, nenhuma projeção, nenhuma comparação, nenhuma cor de ganho ou perda, nenhuma área entre linhas, sem "aplicar/resgatar/manifestar interesse" (RN3.7.4). `[preencher]` visível = 0.

**Conferência cruzada** (RN3.7.5): a Evolução e o Painel concordam (no último ponto, `value` igual a `totals.value`, sem resgate pendente). Com resgate pendente, `value` e `invested` do último ponto diferem do Painel (Arquitetura: diferença exata, E4). E-T06 explica a diferença sem a calcular. O front nunca subtrai nem compara os dois números.

## 9. Critérios de aceite mensuráveis (para o Verificador)

Fixtures de rede (interceptação no Playwright, com sessão injetada; `scripts/smoke.mjs` hoje bloqueia rede externa, usa larguras 320 a 1920 e não chega às telas privadas):
- F0 sem aporte pago;
- F1 com 1 ponto;
- F2 com 2 pontos;
- F12 e F24 típicas;
- F61 (61 pontos);
- FEXT (R$ 999.999.999,99 e zeros);
- FSER (série com `null` iniciais e quantidade);
- FMULTI (2 fundos, nomes de 60+ caracteres);
- FPEND (`pending_redemptions` = 2);
- FTRUNC (`truncated.points` e `truncated.series`);
- FNEG (valor negativo, só para robustez).

Cada uma com `TXE` com todo o grupo B `null` e com todas as propostas da seção 7.2.

1. **Larguras e cortes.** Em cada largura da matriz, claro e escuro, nos 5 estados: `documentElement.scrollWidth <= innerWidth`; nenhum elemento com `right > innerWidth`, exceto filhos de `.evo-tabela`; `scrollWidth <= clientWidth` em `.page-title`, `.evo-cap`, `.evo-leg li`, `.evo-notas p`, `.evo-q-dl dd`, `.evo-filtros label`, `.nav-txt`, `.org-name`, `.page-sub`.
2. **Rótulos do SVG.** Para todo `text` de cada SVG, `getBBox()` está dentro do `viewBox` e as caixas de rótulos do mesmo SVG não se intersectam (folga ≥ 4 px). O último rótulo do eixo X casa com `dd/mm/aaaa`. Nenhum número com mais de uma linha: `getClientRects().length === 1` nos `.vlr` da tabela e do quadro em 160 px com FEXT.
3. **Tabela.** `caption` não vazio, todo `th` com `scope`, região com `role=region`, `aria-labelledby` válido e `tabindex=0`. Sem coluna ou célula com `%`, diferença ou sinal de ganho. Mês sem movimento mostra R$ 0,00; `null` mostra "—" e o sr-only.
4. **Igualdade ponto x linha x quadro.**
 - O conjunto de `data-d` dos marcadores de valor é igual ao conjunto de `tr[data-d]`, restrito à janela.
 - Cada célula de valor, aplicado, quantidade e fluxos do texto da `tr` é igual ao formato (`moeda`/`quantidade`) do número da fixture.
 - Com o mouse no centro da faixa de cada ponto, o quadro mostra exatamente os valores da linha correspondente.
5. **Geometria independente.** A posição `cy` de cada marcador é recalculada só a partir de duas linhas de grade e seus rótulos (linear), com diferença ≤ 0,5 px. Número de marcadores de valor = K (e de aplicado = K, descontando `null`). Número de `rect.evo-b` = quantidade de fluxos maiores que zero na janela.
6. **Janela.** K = `min(N, floor(plotW/16))` conferido por largura. Em F61 a 1280 px (plotW ≥ 976), K = 61; em larguras menores, K < 61 com a frase E-A13 visível.
7. **Eixo.** O menor rótulo do eixo Y é zero (R$ 0 ou R$ 0,00), a linha `.evo-zero` coincide com a base, nenhum tick negativo para fixtures não negativas. FEXT: ticks 0, 250.000.000, …, 1.000.000.000, nenhum rótulo cortado.
8. **Codificação sem cor.**
 - Valor e aplicado têm `stroke-dasharray` diferentes e marcadores de tags diferentes (`circle` e `path`).
 - As três colunas têm `fill` diferentes (`ink`, `url(#…pres)`, `url(#…pjur)`).
 - Captura convertida para cinza pelo script: as 2 linhas e as 3 colunas continuam distinguíveis (revisão visual registrada).
 - Todo `stroke`/`fill` computado de elementos do SVG pertence ao conjunto {`--ink`, `--muted`, `--line`, `--line-strong`, `--card`, `none`, `transparent`, `url(#evo-…)`}.
9. **Contraste.** Medido no navegador nos dois temas: texto ≥ 4,5:1 (rótulos de eixo, legenda, quadro, tabela, notas); linha de valor, linha de aplicado, contorno e preenchimento das colunas, marcadores, linha do zero e marcas do eixo ≥ 3:1 sobre `--card`. A grade é registrada à parte como decorativa.
10. **CSP.** Carregar a rota, desenhar, trocar seletores, redimensionar e interagir com o ponteiro: 0 eventos `securitypolicyviolation` e 0 erros de console. `document.querySelectorAll('[style]').length === 0` (incluindo SVG). Sem `<title>` e sem atributo `title` no SVG. Nenhum `style`, `link` ou `script` novo fora de `'self'`.
11. **Acessibilidade e teclado.**
  - `#invest [aria-live]` = 0 e `#invest h1` = 1 com foco ao entrar.
  - Dentro dos `svg`, 0 elementos focáveis.
  - Tab percorre a ordem da seção 1.1 sem armadilha e chega à região da tabela.
  - `role=img` com `aria-label` e `aria-describedby` apontando para um `<desc>` existente.
  - Esc (com ponto ativo diferente do padrão) volta ao último ponto.
  - Os 3 selects têm `label` visível associado e 44 px de altura. Link e botões 44 px.
12. **Ponteiro e toque.** Mouse move: quadro acompanha, `pointerleave` volta ao padrão. Toque: o ponto permanece até outro toque; arrastar na horizontal move o ponto; rolagem vertical da página funciona sobre o gráfico (`touch-action: pan-y`). Sem animação e sem `getAnimations()` em execução na Evolução, com e sem `prefers-reduced-motion`.
13. **Estados.** Capturas dos 5 estados mais parcial em 320, 768 e 1280 px (e 160 e 2560 para medição), claro e escuro. Nenhuma tela em branco. Erro: um único "Tentar de novo", foco volta ao `h1`.
14. **Troca rápida.** Com a resposta antiga atrasada (fundo A, depois fundo B, depois período), só a última aparece, e nenhum nó com valor da resposta descartada é inserido depois da troca (`MutationObserver`). Logo após o `change` e antes da resposta, o DOM não contém valor do fundo ou período anteriores. Eco divergente vira erro, não dado.
15. **Textos.**
  - Com todo o grupo B `null`: tela funcional (sem aplicado, sem notas); com E-T01 `null`: item da sidenav e link ausentes e a URL direta faz `replace('#/painel')`.
  - Com as propostas preenchidas: cada texto aparece exatamente no lugar da seção 7.2.
  - Varredura de palavras da seção 8: 0 ocorrências, em todos os estados e fixtures, claro e escuro.
  - `[preencher]` visível = 0.
16. **Navegação e guardas.** Links percorridos (sidenav Painel, Evolução, Conta, avatar, Sair, rodapé Termos e Privacidade): todos chegam a rota conhecida; voltar depois de Sair não reabre a área privada. Termos pendentes na URL direta levam a `#/termos` sem dado e sem `.shell`; sem sessão leva a `#/entrar` e volta; aal1 com fator vai ao código; `terms_unavailable` mostra um único "Tentar de novo". Conta com 2 fundos vê o seletor de Fundo; com 1, não. "Ver evolução" no Painel leva a `#/evolucao` com o fundo preservado. A sidenav com 3 itens não estoura em 160 a 2560 px.
17. **Desempenho (medido, não estimado).** Tempo de desenho com 61 pontos nas duas séries mais 3 tipos de fluxo em até 50 ms (hipótese); sem tarefa longa acima de 100 ms (Long Tasks) ao desenhar e ao mover o ponteiro; mover o ponteiro não chama a RPC; CLS entre esqueleto e conteúdo ≤ 0,01 em 390 e 1280 px; primeira visualização do gráfico em até 2,5 s em 4G com CPU 4x (hipótese); JS acrescentado ≤ 15 KB (hipótese, medir bruto e gzip) e total ≤ 200 KB gzip. Sem recarregar a RPC ao ordenar, ao "Mostrar mais" ou ao redimensionar.
18. **Limpeza.** `ResizeObserver` e ouvintes do documento removidos ao sair da rota; redimensionar não duplica nós (`svg` por bloco estável).
19. **Regressão.** Suítes da Parte 1 e do Painel verdes (a sidenav passa a ter 3 itens e o Painel ganha o link: ajustar os seletores dos testes por design, registrando). `node scripts/check.mjs` sem erro. Mapa de Vínculos da Parte 3 percorrido.

## 10. Dúvidas para o Arquiteto e o Maestro (contrato)

1. **Fluxos 1:1.** `flows[]` tem uma entrada para cada ponto (mês do eixo do fundo)? A junção do front é por `YYYY-MM` de `flows[].month` com `points[].date`. Fluxo ausente vira "—" com "Sem informação" (caso inesperado).
2. **Chaves de `period_totals`.** Assumi as mesmas de `flows` (`contributions`, `redemptions_net`, `interest_net`). Confirmar, e também que `series_data` traz `flows` e `period_totals` da série.
3. **`series_list` com `p_series`.** A resposta com série também traz `series_list` e `funds`? O seletor de série depende disso.
4. **Eco.** `period.key` devolve o `p_period` pedido, mesmo quando o custo encurta a janela? `selected_series` ecoa `p_series`?
5. **Tipos.** Valores numéricos como número ou texto (o front aceita os dois, via `num()`); `date`, `month` e `as_of` em ISO `AAAA-MM-DD`.
6. **Último ponto fora do fim de mês.** O ponto em `as_of` ocupa uma faixa igual às dos meses fechados (eixo equidistante por índice). Rótulo `dd/mm/aaaa` e quadro indicam a data real. Aceitável?
7. **Aplicado e Painel.** Com resgate pendente, `invested` do último ponto difere do "Investido" do Painel (diferença exata do teste E4 do Arquiteto). O nome E-T02 deve ser outro que "Investido"; o Yuri decide o rótulo (P3-01).
8. **`undated_paid` > 0** (E-T09 nulo) fica sem aviso; é omissão silenciosa. Aceitar o risco ou aprovar o texto.

## 11. Ordem de construção sugerida e pendências a registrar

Ordem: `textos-evolucao.js` e `evolucao-fmt.js` → CSS e esqueletos → tabela (3.6) → seletores e roteador (3.4) → gráfico (3.5) → ajuste da sidenav → link no Painel → varreduras (3.7).

Pendências para registrar (IDs novos): E-T01 a E-T09 (Yuri/jurídico, com as propostas acima); decisão 4 (janela do gráfico) e decisão 5 (alvo de 44 px) como divergências aceitas; decisão 8 (série só com um fundo); decisão 2 (tabela única rolável); reverificação do Painel e do Mapa (link, esqueleto, sidenav de 3 itens, rotas); `--focus-forte` e o ajuste de ≤319 px da sidenav como candidatos a token compartilhado; o `scripts/smoke.mjs` precisa de roteiro com sessão injetada para capturar telas privadas e de larguras 160 e 2560 (hoje não cobre).

## 12. Não verificado

- Nada foi renderizado, medido ou testado. Contrastes derivados dos tokens já calculados no Painel. Larguras de texto (rótulos de eixo, nomes na sidenav de 320 px), o `clamp(11px, 9cqi, 15px)` do quadro em 160 px, o comportamento de `ResizeObserver`, o `paint-order` com halo no Safari, `touch-action: pan-y` em aparelho real e a leitura por leitor de tela não foram vistos.
- Suporte a `container-type` e `cqi` já é usado pelo Painel (`.kpi`); `paint-order` em SVG não foi testado em Firefox e Safari.
- As alturas 240/150 e 200/130, o mínimo de 16 px por faixa, a margem de 28% para o modo lateral e a altura mínima de 1 px nas colunas são escolhas de desenho a validar com capturas.
- Nenhum texto do grupo B foi aprovado; as propostas são provisórias.
- Os critérios de desempenho são hipóteses a medir.

Arquivos lidos (todos sob `/home/user/lottusfinance`): `docs/agente/invest/ficha-parte-3-evolucao.md`, `docs/agente/invest/arquitetura-parte-3.md`, `docs/agente/invest/design-parte-2-painel.md`, `docs/agente/invest/design-estilo-unificado.md`, `apps/invest/styles.css`, `apps/invest/_headers`, `apps/invest/js/lib/{casca,ui,estado,painel-fmt,textos-painel,icones}.js`, `apps/invest/js/views/{painel,painel-partes}.js`, e as referências ao roteador (`apps/invest/js/lib/router.js`).