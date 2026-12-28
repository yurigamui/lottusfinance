/* Lottus Invest, Evolução: blocos da tela (gráficos, quadro de leitura, tabela equivalente, notas) e esqueleto.
   Só monta DOM a partir do que o servidor devolveu (invest_evolucao): NÃO soma, não calcula variação e não compara. Todo texto do servidor entra por nó de texto.
   Texto do grupo B nulo (TXE.*) não gera bloco. Nada de HTML em texto e nenhum atributo de estilo (a CSP não admite). */
import { h, setKids, tabelaCartoes } from '../lib/ui.js?v=7748ce79a9';
import { TXE } from '../lib/textos-evolucao.js?v=7748ce79a9';
import { TX } from '../lib/textos-painel.js?v=7748ce79a9';
import { moeda, quantidade, dataBr, num } from '../lib/painel-fmt.js?v=7748ce79a9';
import { mesAno, chaveMes } from '../lib/evolucao-fmt.js?v=7748ce79a9';
import { criarGrafico, amostra, sv } from '../lib/grafico-svg.js?v=7748ce79a9';

const POR_VEZ = 36;

/* valor em reais sem cor de perda (a Evolução não usa .neg): "-R$" com sinal quando negativo */
function valorEvo(v, fmt) {
  const s = (fmt || moeda)(v); const i = s.indexOf('\u00a0');
  return h('span', { class: 'vlr' }, i > 0 ? [h('span', { class: 'vlr-pre' }, s.slice(0, i + 1)), s.slice(i + 1)] : s);
}
const nulo = (sr) => [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, sr)];
const celula = (v, sr, fmt) => (num(v) === null ? nulo(sr) : valorEvo(v, fmt));

/* ---------- esqueleto (decorativo; alturas pelas mesmas variáveis CSS do gráfico) ---------- */
export function esqueleto() {
  return [h('div', { class: 'evo-bloco' },
    h('div', { class: 'skel evo-skel-graf', 'aria-hidden': 'true' }),
    h('div', { class: 'skel evo-skel-tab', 'aria-hidden': 'true' }))];
}

/* ---------- quadro de leitura do ponto ---------- */
function quadro({ temAplic, temQtd }) {
  const item = (rot) => { const dd = h('dd'); return { el: h('div', null, h('dt', null, rot), dd), dd }; };
  const iV = item(TXE.valor); const iA = temAplic ? item(TXE.aplicado) : null; const iQ = temQtd ? item(TXE.quantidade) : null;
  const iC = item(TXE.aportes); const iR = item(TXE.resgates); const iJ = item(TXE.juros);
  const tPos = h('p', { class: 'evo-q-t' }); const tMov = h('p', { class: 'evo-q-t' });
  const el = h('div', { class: 'evo-quadro' },
    h('div', null, tPos, h('dl', { class: 'evo-q-dl' }, iV.el, iA && iA.el, iQ && iQ.el)),
    h('div', null, tMov, h('dl', { class: 'evo-q-dl' }, iC.el, iR.el, iJ.el)));
  return {
    el,
    atualizar(p, f) {
      tPos.textContent = `${TXE.posicaoEm} ${dataBr(p.date)}`;
      tMov.textContent = `${TXE.movimentosEm} ${mesAno(p.date)}`;
      setKids(iV.dd, celula(p.value, TXE.semPosicao));
      if (iA) setKids(iA.dd, celula(p.invested, TXE.semPosicao));
      if (iQ) setKids(iQ.dd, celula(p.quantity, TXE.semPosicao, (v) => quantidade(v)));
      setKids(iC.dd, celula(f && f.contributions, TXE.semInformacao));
      setKids(iR.dd, celula(f && f.redemptions, TXE.semInformacao));
      setKids(iJ.dd, celula(f && f.interest, TXE.semInformacao));
    },
  };
}

/* ---------- tabela equivalente: todos os pontos, do mais recente ao mais antigo ---------- */
function tabela({ b, k, flowDe, rotuloCap, temQtd, titulo }) {
  const capId = `evo-${k}-cap`; const tbId = `evo-${k}-tb`;
  const th = (t, cls) => h('th', { scope: 'col', class: cls || null }, t);
  const temAplic = !!TXE.aplicado;
  const linhas = b.points.map((p, i) => ({ p, i, f: flowDe(p) })).reverse();
  const cab = h('tr', null, th(TXE.mes), temQtd ? th(TXE.quantidade, 'num') : null, th(TXE.valor, 'num'), temAplic ? th(TXE.aplicado, 'num') : null, th(TXE.aportes, 'num'), th(TXE.resgates, 'num'), th(TXE.juros, 'num'));
  const corpo = linhas.map(({ p, i, f }, pos) => h('tr', { 'data-d': p.date, hidden: pos >= POR_VEZ },
    h('th', { scope: 'row' }, mesAno(p.date), i === b.points.length - 1 ? h('span', { class: 'evo-pos' }, `${TXE.posicaoEm} ${dataBr(p.date)}`) : null),
    temQtd ? h('td', { class: 'num' }, celula(p.quantity, TXE.semPosicao, (v) => quantidade(v))) : null,
    h('td', { class: 'num' }, celula(p.value, TXE.semPosicao)),
    temAplic ? h('td', { class: 'num' }, celula(p.invested, TXE.semPosicao)) : null,
    h('td', { class: 'num' }, celula(f && f.contributions, TXE.semInformacao)),
    h('td', { class: 'num' }, celula(f && f.redemptions, TXE.semInformacao)),
    h('td', { class: 'num' }, celula(f && f.interest, TXE.semInformacao))));
  const t = b.totals;
  const na = () => h('td', { class: 'num evo-na' }, nulo(TXE.naoSeAplica));
  const rodape = t ? h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, TXE.totalPeriodo), temQtd ? na() : null, na(), temAplic ? na() : null,
    h('td', { class: 'num' }, celula(t.contributions, TXE.semInformacao)), h('td', { class: 'num' }, celula(t.redemptions, TXE.semInformacao)), h('td', { class: 'num' }, celula(t.interest, TXE.semInformacao)))) : null;
  const regiao = h('div', { class: 'evo-tabela table-wrap card flush', role: 'region', tabindex: '0', 'aria-labelledby': capId },
    tabelaCartoes(h('table', { class: 'tbl-evo' }, h('caption', { id: capId, class: 'sr-only' }, rotuloCap), h('thead', null, cab), h('tbody', { id: tbId }, ...corpo), rodape)));
  let botao = null;
  const extra = linhas.length - POR_VEZ;
  if (extra > 0) {
    let aberto = false;
    botao = h('button', { class: 'btn secondary', type: 'button', 'aria-expanded': 'false', 'aria-controls': tbId }, TXE.mostrarMais(extra));
    botao.addEventListener('click', () => {
      aberto = !aberto;
      [...regiao.querySelectorAll('tbody tr')].forEach((tr, i) => { if (i >= POR_VEZ) tr.hidden = !aberto; });
      botao.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      botao.textContent = aberto ? TXE.mostrarMenos : TXE.mostrarMais(extra);
    });
  }
  return [titulo, regiao, botao];
}

/* ---------- bloco de um fundo (ou de uma série) ----------
   devolve { node, graf } (graf: null sem gráfico; { desenhar(W), destruir(), plot }) */
export function bloco({ b, k, multi, asOf, truncPontos, nPontos }) {
  const nomeFundo = b.fund;
  const rotSerie = b.seriesId ? b.series : TXE.todasSeries;
  const cab = multi ? h('h2', { class: 'iv-h2' }, nomeFundo) : null;
  if (!b.points.length) return { node: h('div', { class: 'evo-bloco' }, cab, h('p', { class: 'iv-info' }, TX.vazioResumo)), graf: null };

  const temQtd = !!b.seriesId;
  const temAplic = !!TXE.aplicado;
  const porMes = new Map(b.flows.map((f) => [f.month, f]));
  const flowDe = (p) => porMes.get(chaveMes(p.date)) || null;
  const pts = b.points.map((p) => ({ d: p.date, v: p.value, a: p.invested }));
  const fluxos = b.points.map((p) => { const f = flowDe(p); return f ? { c: f.contributions, r: f.redemptions, j: f.interest } : null; });
  const semValor = b.points.every((p) => num(p.value) === null);
  const primeiro = b.points[0].date; const ultimo = b.points[b.points.length - 1].date;
  const serieTxt = TXE.valor + (temAplic ? ' e ' + TXE.aplicado.toLocaleLowerCase('pt-BR') : '');
  const rotuloGeral = (d1, d2) => `${serieTxt} por mês · ${nomeFundo} · ${rotSerie} · de ${dataBr(d1)} a ${dataBr(d2)}`;
  const tituloTab = h(multi ? 'h3' : 'h2', { class: 'iv-h2' }, TXE.valoresPorMes);

  /* notas (acima do gráfico), cada uma só se o texto existe */
  const notas = [
    TXE.notaPosicao ? TXE.notaPosicao(dataBr(asOf)) : null,
    TXE.ajusteRetroativo,
    temAplic ? TXE.defAplicado : null,
    TXE.resgatePendente && b.pending > 0 ? TXE.resgatePendente(b.pending) : null,
    TXE.semData && b.undated > 0 ? TXE.semData(b.undated) : null,
  ].filter(Boolean);
  const notasEl = notas.length ? h('div', { class: 'evo-notas' }, ...notas.map((t) => h('p', { class: 'help' }, t))) : null;
  const parcial = truncPontos ? h('p', { class: 'iv-alert info' }, TXE.truncouPontos(nPontos)) : null;
  const tabelaEl = tabela({ b, k, flowDe, rotuloCap: `${nomeFundo} · ${rotSerie} · de ${dataBr(primeiro)} a ${dataBr(ultimo)} · do mais recente ao mais antigo`, temQtd, titulo: tituloTab });

  if (semValor) {
    return { node: h('div', { class: 'evo-bloco' }, cab, notasEl, parcial, h('p', { class: 'iv-info' }, TXE.semPosicaoPeriodo), ...tabelaEl), graf: null };
  }

  const cap = h('figcaption', { class: 'evo-cap' }, rotuloGeral(primeiro, ultimo));
  const janela = h('p', { class: 'iv-alert info', hidden: true });
  const svgLin = sv('svg', { class: 'evo-svg evo-svg-lin' }); const svgCol = sv('svg', { class: 'evo-svg evo-svg-col' });
  const plotLin = h('div', { class: 'evo-plot' }, svgLin); const plotCol = h('div', { class: 'evo-plot' }, svgCol);
  const leg = (...li) => h('ul', { class: 'evo-leg' }, ...li.map(([tipo, t]) => h('li', null, amostra(tipo, k), h('span', null, t))));
  const q = quadro({ temAplic, temQtd });
  const fundoSerie = nomeFundo + (b.seriesId ? ' · ' + b.series : '');
  const g = criarGrafico({
    uid: k, pts, fluxos, temAplic, rotValor: TXE.valor, rotAplic: TXE.aplicado, svgLin, svgCol,
    ariaLin: `Gráfico de linhas: ${serieTxt}`, ariaCol: 'Gráfico de colunas: aportes, resgates e juros pagos',
    descLin: (win, N) => {
      const K = win.length; const f = win[0]; const u = win[K - 1];
      const par = (p) => `${TXE.valor} ${moeda(p.v)}${temAplic && num(p.a) !== null ? `, ${TXE.aplicado.toLocaleLowerCase('pt-BR')} ${moeda(p.a)}` : ''}`;
      const pre = K < N ? `Gráfico com os últimos ${K} de ${N} pontos. ` : '';
      if (K === 1) return `${pre}${fundoSerie}. Um ponto, ${dataBr(u.d)}: ${par(u)}. Os valores estão na tabela abaixo.`;
      return `${pre}${fundoSerie}. ${K} pontos mensais, de ${dataBr(f.d)} a ${dataBr(u.d)}. Primeiro ponto, ${dataBr(f.d)}: ${par(f)}. Último ponto, ${dataBr(u.d)}: ${par(u)}. Os valores de cada mês estão na tabela abaixo.`;
    },
    descCol: (win, N, zeros) => `Colunas por mês de aportes, resgates e juros pagos, com resgates e juros em valor líquido. ${win.length} meses, de ${mesAno(win[0].d)} a ${mesAno(win[win.length - 1].d)}. Os valores de cada mês estão na tabela abaixo.${zeros ? ' Nenhum valor diferente de zero no período mostrado.' : ''}`,
    aoAtivar: (abs) => q.atualizar(b.points[abs], flowDe(b.points[abs])),
  });
  const aplicLeg = temAplic ? [['aplic', TXE.aplicado]] : [];
  const fig = h('figure', { class: 'evo-fig' }, cap,
    h('div', { class: 'evo-painel' }, leg(['valor', TXE.valor], ...aplicLeg), plotLin),
    h('div', { class: 'evo-painel' }, leg(['ap', TXE.aportes], ['res', TXE.resgates], ['jur', TXE.juros]), plotCol),
    q.el);
  const node = h('div', { class: 'evo-bloco' }, cab, notasEl, parcial, janela, h('div', { class: 'card evo-card' }, fig),
    TXE.explicaPagamento ? h('p', { class: 'help' }, TXE.explicaPagamento) : null, ...tabelaEl);
  let wAnt = 0;
  const desenhar = (forcar) => {
    const W = Math.floor(plotLin.getBoundingClientRect().width);
    if (!(W > 0) || (!forcar && Math.abs(W - wAnt) < 1)) return;
    wAnt = W;
    const r = g.desenhar(W); if (!r) return;
    cap.textContent = rotuloGeral(b.points[r.N - r.K].date, ultimo);
    janela.hidden = r.K >= r.N;
    if (r.K < r.N) janela.textContent = TXE.janelaGrafico(r.K, r.N);
  };
  return { node, graf: { desenhar, destruir: g.destruir, plot: plotLin } };
}
