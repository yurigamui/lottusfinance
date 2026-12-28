/* Lottus Invest, detalhe da debênture: as partes da tela (Resumo, Histórico do P.U., Aportes, Resgates, Juros) e os esqueletos.
   Só monta DOM a partir do que invest_serie devolveu: NÃO soma nem recalcula valores. Todo texto do servidor entra por nó de texto. */
import { h, tabelaCartoes } from '../lib/ui.js?v=d29ef0dedf';
import { alertBox } from '../lib/campos.js?v=d29ef0dedf';
import { TXD } from '../lib/textos-debenture.js?v=d29ef0dedf';
import { moeda, pu, quantidade, negativo, dataBr, dataIso } from '../lib/painel-fmt.js?v=d29ef0dedf';
import { graficoPu } from '../lib/debenture-grafico.js?v=d29ef0dedf';

const secao = (id, titulo, ...filhos) => h('section', { class: 'painel-sec', 'aria-labelledby': id }, h('h2', { id, class: 'iv-h2' }, titulo), ...filhos);
function valor(v, fmt) {
  const s = (fmt || moeda)(v); const i = s.indexOf('\u00a0');
  return h('span', { class: 'vlr' + (negativo(v) ? ' neg' : '') }, i > 0 ? [h('span', { class: 'vlr-pre' }, s.slice(0, i + 1)), s.slice(i + 1)] : s);
}
const tempo = (v) => { const d = dataBr(v); return d ? h('time', { datetime: dataIso(v) }, d) : h('span', null, [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, TXD.semData)]); };
const sk = (cls) => h('div', { class: 'skel ' + cls, 'aria-hidden': 'true' });

export function erroParte(onRetry) {
  return h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, TXD.parteErro), h('button', { class: 'btn secondary', type: 'button', onclick: onRetry }, TXD.tentar)));
}

export function esqueleto() {
  return [secao('h-dbt-res', TXD.resumo, sk('skel-linha'), sk('skel-linha')), secao('h-dbt-graf', TXD.grafico, sk('skel-bloco'))];
}

/* ---------- Resumo ---------- */
export function resumo(d) {
  const { serie: s, position: p, totals: t } = d;
  const item = (rotulo, conteudo, cls) => [h('div', { class: 'dbt-it' }, h('dt', null, rotulo), h('dd', { class: cls || null }, conteudo))];
  const venc = s.maturity && dataBr(s.maturity) ? tempo(s.maturity) : [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, TXD.semData)];
  return secao('h-dbt-res', TXD.resumo,
    h('div', { class: 'card dbt-resumo' },
      h('dl', { class: 'dbt-dl' },
        ...item(TXD.valorAtual, valor(p.value), 'dbt-destaque'),
        ...item(TXD.quantidade, quantidade(p.quantity)),
        ...item(TXD.puDia, valor(p.puToday, pu)),
        ...item(TXD.emissao, s.emission),
        ...item(TXD.serie, s.series),
        ...item(TXD.dataEmissao, s.issueDate && dataBr(s.issueDate) ? tempo(s.issueDate) : '—'),
        ...item(TXD.puEmissao, valor(s.issuePu, pu)),
        ...item(TXD.vencimento, venc),
        ...(t ? [...item(TXD.aplicado, valor(t.invested)), ...item(TXD.resgatado, valor(t.redeemedNet)), ...item(TXD.jurosRecebidos, valor(t.interestNet))] : [])),
      p.closed ? h('p', { class: 'iv-alert info' }, TXD.encerrada) : null,
      t && t.pending > 0 ? h('p', { class: 'iv-alert info' }, TXD.pendente(t.pending)) : null));
}

/* ---------- Histórico do P.U. (gráfico + tabela equivalente) ---------- */
export function historico(pontos, onRetry) {
  const so = (el) => ({ el, desenhar() {}, destruir() {}, caixa: null });
  if (!pontos) return so(secao('h-dbt-graf', TXD.grafico, erroParte(onRetry)));
  if (!pontos.some((x) => x.pu !== null)) return so(secao('h-dbt-graf', TXD.grafico, h('p', { class: 'iv-info' }, TXD.graficoVazio)));
  const g = graficoPu(pontos);
  const leitura = h('p', { class: 'dbt-leitura' });
  g.aoAtivar((pt) => { leitura.replaceChildren(TXD.graficoPuEm(dataBr(pt.date), moeda(pt.pu))); });
  const caixa = h('div', { class: 'dbt-grafico' }, g.svg);
  const linhas = [...pontos].reverse();
  const tab = h('details', { class: 'dbt-det' },
    h('summary', null, TXD.graficoTabela),
    h('div', { class: 'table-wrap card flush', role: 'region', tabindex: '0', 'aria-label': TXD.grafico },
      tabelaCartoes(h('table', { class: 'tbl-pos', 'aria-label': TXD.grafico },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, TXD.data), h('th', { scope: 'col', class: 'num' }, TXD.puCol))),
        h('tbody', null, ...linhas.map((x) => h('tr', null, h('th', { scope: 'row' }, tempo(x.date)), h('td', { class: 'num' }, valor(x.pu, pu)))))))));
  const sec = secao('h-dbt-graf', TXD.grafico, h('div', { class: 'card dbt-card' }, caixa, leitura), tab);
  return { el: sec, desenhar: () => g.desenhar(caixa.clientWidth), destruir: () => g.destruir(), caixa };
}

/* ---------- listas ---------- */
function tabela(id, rotulo, colunas, linhas, linha) {
  return h('div', { class: 'table-wrap card flush', role: 'region', tabindex: '0', 'aria-labelledby': id },
    tabelaCartoes(h('table', { class: 'tbl-pos', 'aria-labelledby': id },
      h('thead', null, h('tr', null, ...colunas.map(([t, num]) => h('th', { scope: 'col', class: num ? 'num' : null }, t)))),
      h('tbody', null, ...linhas.map(linha)))));
}
const corte = (trunc, n) => (trunc ? h('p', { class: 'help' }, TXD.recentes(n)) : null);

export function aportes(lista, trunc, onRetry) {
  if (!lista) return secao('h-dbt-ap', TXD.aportes, erroParte(onRetry));
  if (!lista.length) return secao('h-dbt-ap', TXD.aportes, h('p', { class: 'iv-info' }, TXD.aportesVazio));
  return secao('h-dbt-ap', TXD.aportes,
    tabela('h-dbt-ap', TXD.aportes, [[TXD.data], [TXD.quantidade, 1], [TXD.puAporte, 1], [TXD.valor, 1]], lista, (x) => h('tr', null,
      h('th', { scope: 'row' }, tempo(x.date)), h('td', { class: 'num' }, quantidade(x.quantity)), h('td', { class: 'num' }, valor(x.unitPrice, pu)), h('td', { class: 'num' }, valor(x.amount)))),
    corte(trunc, lista.length));
}

export function resgates(lista, trunc, onRetry) {
  if (!lista) return secao('h-dbt-rg', TXD.resgates, erroParte(onRetry));
  if (!lista.length) return secao('h-dbt-rg', TXD.resgates, h('p', { class: 'iv-info' }, TXD.resgatesVazio));
  return secao('h-dbt-rg', TXD.resgates,
    tabela('h-dbt-rg', TXD.resgates, [[TXD.data], [TXD.situacao], [TXD.quantidade, 1], [TXD.liquido, 1]], lista, (x) => h('tr', null,
      h('th', { scope: 'row' }, tempo(x.date)), h('td', null, h('span', { class: 'iv-tag' }, x.status === 'paid' ? TXD.pago : TXD.emAnalise)),
      h('td', { class: 'num' }, quantidade(x.quantity)), h('td', { class: 'num' }, valor(x.net)))),
    corte(trunc, lista.length));
}

export function juros(lista, trunc, onRetry) {
  if (!lista) return secao('h-dbt-jr', TXD.juros, erroParte(onRetry));
  if (!lista.length) return secao('h-dbt-jr', TXD.juros, h('p', { class: 'iv-info' }, TXD.jurosVazio));
  return secao('h-dbt-jr', TXD.juros,
    tabela('h-dbt-jr', TXD.juros, [[TXD.data], [TXD.liquido, 1]], lista, (x) => h('tr', null, h('th', { scope: 'row' }, tempo(x.date)), h('td', { class: 'num' }, valor(x.net)))),
    corte(trunc, lista.length));
}
