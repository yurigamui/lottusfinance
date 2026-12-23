/* Lottus Invest, Informe: blocos da tela (cartão por série e por fundo, totais). Só monta DOM a partir do que o servidor devolveu (invest_informe): NÃO soma nem recalcula.
   Todo texto do servidor entra por nó de texto; nenhum atributo de estilo. */
import { h } from '../lib/ui.js?v=b11646b22e';
import { TXI } from '../lib/textos-informe.js?v=b11646b22e';
import { moeda, num, dataBr } from '../lib/painel-fmt.js?v=b11646b22e';

const valor = (v) => {
  if (num(v) === null) return [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, 'Sem informação')];
  const s = moeda(v); const i = s.indexOf('\u00a0');
  return h('span', { class: 'vlr' }, i > 0 ? [h('span', { class: 'vlr-pre' }, s.slice(0, i + 1)), s.slice(i + 1)] : s);
};
const linha = (rot, v, extra) => h('div', { class: 'inf-linha' }, h('dt', null, rot, extra ? h('span', { class: 'inf-qtd' }, ' · ' + extra) : null), h('dd', null, valor(v)));
const grupo = (titulo, ...linhas) => h('div', { class: 'inf-grupo' }, h('h4', { class: 'inf-gt' }, titulo), h('dl', { class: 'inf-dl' }, ...linhas));

/* corpo de um cartão (série, fundo ou total): saldos, aportes, resgates e juros, na ordem do banco */
export function corpo(l, per) {
  const partes = [
    grupo(TXI.grupoSaldos, linha(TXI.posicaoEm(per.prev), l.balancePrev), linha(TXI.posicaoEm(per.to), l.balanceEnd)),
    grupo(TXI.grupoAportes, linha(TXI.aportes, l.contributions, TXI.quantidade(l.contributionsCount))),
    grupo(TXI.grupoResgates + ` (${TXI.quantidade(l.redemptionsCount)})`, linha(TXI.bruto, l.redemptionsGross), linha(TXI.custo, l.redemptionsCost), linha(TXI.excedente, l.redemptionsGain),
      linha(TXI.iof, l.redemptionsIof), linha(TXI.ir, l.redemptionsIr), linha(TXI.liquido, l.redemptionsNet)),
    grupo(TXI.grupoJuros + ` (${TXI.quantidade(l.interestCount)})`, linha(TXI.bruto, l.interestGross), linha(TXI.iof, l.interestIof), linha(TXI.ir, l.interestIr), linha(TXI.liquido, l.interestNet)),
  ];
  if (l.undated > 0) partes.push(h('p', { class: 'help' }, TXI.semData(l.undated)));
  return partes;
}

export function cartaoSerie(s, per) {
  return h('article', { class: 'card inf-serie' }, h('h3', { class: 'iv-h2' }, s.series), ...corpo(s, per));
}

/* seção de um fundo: título, cartões das séries do fundo e total do fundo (quando há mais de uma série) */
export function secaoFundo({ fundo, series, total, per, multi }) {
  const itens = series.map((s) => cartaoSerie(s, per));
  const tot = series.length > 1 ? h('article', { class: 'card inf-total' }, h('h3', { class: 'iv-h2' }, TXI.totalFundo), ...corpo(total, per)) : null;
  return h('section', { class: 'inf-fundo', 'aria-label': fundo }, multi || series.length ? h('h2', { class: 'inf-fh' }, fundo) : null, ...itens, tot);
}

export function cabecalhoImpressao({ nome, per, ano, asOf }) {
  return h('div', { class: 'inf-print-head' },
    h('p', { class: 'inf-print-t' }, TXI.titulo),
    h('p', null, TXI.periodo(ano, per.to, per.partial)),
    nome ? h('p', null, nome) : null,
    h('p', null, `Emitido em ${dataBr(asOf)}`));
}

export function esqueleto() {
  return [h('div', { class: 'card inf-serie' }, h('div', { class: 'skel inf-skel', 'aria-hidden': 'true' }))];
}
