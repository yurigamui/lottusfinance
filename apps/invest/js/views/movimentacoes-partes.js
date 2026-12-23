/* Lottus Invest, Movimentações: blocos da tela (resumo, tabela e cartões equivalentes, paginação, esqueleto) e linhas do CSV.
   Só monta DOM a partir do que o servidor devolveu (invest_movimentos): NÃO soma, não converte e não recalcula. Todo texto do servidor entra por nó de texto. */
import { h } from '../lib/ui.js?v=b11646b22e';
import { TXM } from '../lib/textos-movimentacoes.js?v=b11646b22e';
import { moeda, quantidade, dataBr } from '../lib/painel-fmt.js?v=b11646b22e';

const vlr = (v) => h('span', { class: 'vlr' }, moeda(v));

/* ---------- esqueleto (decorativo) ---------- */
export function esqueleto() {
  return [h('div', { class: 'skel mov-skel-resumo', 'aria-hidden': 'true' }), h('div', { class: 'skel mov-skel-tab', 'aria-hidden': 'true' })];
}

/* ---------- resumo do filtro inteiro (não só da página) ---------- */
export function resumo(s) {
  const item = (rot, v, n, extra) => h('div', { class: 'mov-kpi' + (extra ? ' ' + extra : '') }, h('dt', null, rot), h('dd', null, vlr(v), n === null ? null : h('span', { class: 'mov-kpi-n' }, TXM.qtdMov(n))));
  const itens = [item(TXM.resumoAportes, s.contributions, s.contributionsCount), item(TXM.resumoResgates, s.redemptions, s.redemptionsCount), item(TXM.resumoJuros, s.interest, s.interestCount)];
  if (s.pendingRedemptionsCount > 0) itens.push(item(TXM.resumoPendResg, s.pendingRedemptions, s.pendingRedemptionsCount, 'pend'));
  if (s.pendingContributionsCount > 0) itens.push(item(TXM.resumoPendAp, s.pendingContributions, s.pendingContributionsCount, 'pend'));
  return h('section', { class: 'mov-resumo', 'aria-labelledby': 'mov-resumo-t' }, h('h2', { class: 'sr-only', id: 'mov-resumo-t' }, TXM.resumoTitulo), h('dl', { class: 'mov-kpis' }, ...itens));
}

const situacao = (st) => h('span', { class: 'iv-tag' + (st === 'pending' ? ' mov-pend' : '') }, TXM.situacao[st] || st);

/* ---------- tabela (telas largas) e cartões (telas estreitas): mesmo conteúdo ---------- */
export function lista(rows, multiFundo) {
  const th = (t, cls) => h('th', { scope: 'col', class: cls || null }, t);
  const serieTxt = (r) => h('span', { class: 'mov-serie' }, r.series, multiFundo && r.fund ? h('span', { class: 'mov-fundo' }, r.fund) : null);
  const tabela = h('div', { class: 'mov-tabela table-wrap card flush', role: 'region', tabindex: '0', 'aria-labelledby': 'mov-cap' },
    h('table', { class: 'tbl-pos tbl-mov' }, h('caption', { class: 'sr-only', id: 'mov-cap' }, TXM.tabelaCap),
      h('thead', null, h('tr', null, th(TXM.colData), th(TXM.colTipo), th(TXM.colSerie), th(TXM.colSituacao), th(TXM.colQtd, 'num'), th(TXM.colValor, 'num'))),
      h('tbody', null, ...rows.map((r) => h('tr', null,
        h('th', { scope: 'row' }, r.date ? h('time', { datetime: r.date }, dataBr(r.date)) : TXM.semDataTxt),
        h('td', null, TXM.tipoUm[r.kind]), h('td', { class: 'mov-td-serie' }, serieTxt(r)), h('td', null, situacao(r.status)),
        h('td', { class: 'num' }, r.kind === 'juros' ? h('span', { 'aria-hidden': 'true' }, '—') : quantidade(r.quantity)),
        h('td', { class: 'num' }, vlr(r.amount)))))));
  const cartoes = h('ul', { class: 'mov-cards' }, ...rows.map((r) => h('li', { class: 'mov-card' },
    h('div', { class: 'mov-card-topo' }, h('span', { class: 'mov-card-tipo' }, TXM.tipoUm[r.kind]), situacao(r.status)),
    h('p', { class: 'mov-card-data' }, r.date ? h('time', { datetime: r.date }, dataBr(r.date)) : TXM.semDataTxt),
    h('p', { class: 'mov-card-serie' }, serieTxt(r)),
    h('dl', { class: 'mov-card-dl' },
      r.kind === 'juros' ? null : h('div', null, h('dt', null, TXM.colQtd), h('dd', null, quantidade(r.quantity))),
      h('div', null, h('dt', null, TXM.colValor), h('dd', { class: 'mov-card-valor' }, vlr(r.amount)))))));
  return [tabela, cartoes, h('p', { class: 'help mov-legenda' }, TXM.legendaValor)];
}

/* ---------- paginação ---------- */
export function paginacao({ total, limit, offset, onIr, estado }) {
  const paginas = Math.max(1, Math.ceil(total / limit)); const atual = Math.floor(offset / limit) + 1;
  const a = Math.min(total, offset + 1); const b = Math.min(total, offset + limit);
  const ant = h('button', { class: 'btn secondary', type: 'button', disabled: atual <= 1 }, TXM.anterior);
  const prox = h('button', { class: 'btn secondary', type: 'button', disabled: atual >= paginas }, TXM.proxima);
  ant.addEventListener('click', () => onIr(atual - 2));
  prox.addEventListener('click', () => onIr(atual));
  estado.textContent = TXM.mostrando(a, b, total);
  return h('nav', { class: 'mov-pag', 'aria-label': 'Paginação do extrato' }, ant, h('span', { class: 'mov-pag-n' }, TXM.pagina(atual, paginas)), prox);
}

/* ---------- linhas do CSV (a partir das linhas validadas em api.movimentos; nada é recalculado) ---------- */
export function linhasCsv(rows) {
  return rows.map((r) => [r.date ? dataBr(r.date) : '', r.fund, r.series, TXM.tipoUm[r.kind], TXM.situacao[r.status], { n: r.kind === 'juros' ? null : r.quantity, q: true },
    { n: r.unitPrice }, { n: r.gross }, { n: r.iof }, { n: r.ir }, { n: r.amount }]);
}
