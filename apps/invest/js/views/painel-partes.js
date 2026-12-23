/* Lottus Invest, Painel: as quatro partes (Resumo 2.4, Posições 2.5, Próximos pagamentos 2.6, Avisos 2.7) e os esqueletos.
   Só monta DOM a partir do que o servidor devolveu (invest_painel): NÃO soma, não reordena e não recalcula nada. Todo texto do servidor entra por nó de texto.
   Texto que depende de aprovação (TX.* = null) não gera bloco. */
import { h, focusEl } from '../lib/ui.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { TX } from '../lib/textos-painel.js?v=b11646b22e';
import { TXE, evolucaoDisponivel } from '../lib/textos-evolucao.js?v=b11646b22e';
import { moeda, pu, quantidade, negativo, zero, dataBr, dataIso } from '../lib/painel-fmt.js?v=b11646b22e';

const POR_VEZ_PROX = 10;
const MAX_AVISOS = 3;
const secao = (id, titulo, ...filhos) => h('section', { class: 'painel-sec', 'aria-labelledby': id }, h('h2', { id, class: 'iv-h2' }, titulo), ...filhos);
function valor(v, cls, fmt) {
  const s = (fmt || moeda)(v); const i = s.indexOf('\u00a0');
  /* sinal + "R$" + espaço fixo ficam juntos (.vlr-pre); o número não quebra, exceto em 160-240 px */
  return h('span', { class: ((cls || '') + ' vlr' + (negativo(v) ? ' neg' : '')).trim() },
    i > 0 ? [h('span', { class: 'vlr-pre' }, s.slice(0, i + 1)), s.slice(i + 1)] : s);
}
const tempo = (v) => { const d = dataBr(v); return d ? h('time', { datetime: dataIso(v) }, d) : h('span', null, '—'); };

/* erro só desta parte: não derruba o resto */
export function erroParte(onRetry) {
  return h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, TX.parteErro), h('button', { class: 'btn secondary', type: 'button', onclick: onRetry }, TX.tentar)));
}

/* ---------- esqueletos (decorativos, aria-hidden, mesma estrutura do conteúdo final) ---------- */
const sk = (cls) => h('div', { class: 'skel ' + cls, 'aria-hidden': 'true' });
export function esqueleto() {
  return [
    secao('h-resumo', TX.resumo, h('div', { class: 'kpis' }, sk('kpi main'), sk('kpi')), evolucaoDisponivel() ? sk('skel-btn') : null),
    h('div', { class: 'painel-grid' },
      secao('h-pos', TX.posicoes, sk('skel-linha'), sk('skel-linha'), sk('skel-linha')),
      secao('h-prox', TX.proximos, sk('skel-linha'), sk('skel-linha'), sk('skel-linha'))),
  ];
}

/* ---------- 2.4 Resumo ---------- */
/* grupos: [{ id, nome }] (um por fundo em tela); totais: linhas de totals; multi: mais de um grupo (h3 por fundo) */
export function resumo({ grupos, totais, multi }) {
  const corpo = grupos.map((g) => {
    const t = totais.find((x) => x.fundId === g.id) || null;
    const vazio = !t || (zero(t.positions) && zero(t.value) && zero(t.invested) && zero(t.interestPaid));
    const bloco = vazio
      ? h('p', { class: 'iv-info' }, TX.vazioResumo)
      : h('dl', { class: 'kpis' },
        h('div', { class: 'kpi main' }, h('dt', { class: 'kpi-label' }, TX.valorAtual), h('dd', { class: 'kpi-valor' }, valor(t.value))),
        h('div', { class: 'kpi' }, h('dt', { class: 'kpi-label' }, TX.investido), h('dd', { class: 'kpi-valor' }, valor(t.invested))),
        /* D1 (P2-03): os dois cartões entram juntos ou nenhum */
        TX.rotuloRendimento && TX.rotuloJurosPagos ? [
          h('div', { class: 'kpi' }, h('dt', { class: 'kpi-label' }, TX.rotuloRendimento), h('dd', { class: 'kpi-valor' }, valor(t.gain))),
          h('div', { class: 'kpi' }, h('dt', { class: 'kpi-label' }, TX.rotuloJurosPagos), h('dd', { class: 'kpi-valor' }, valor(t.interestPaid))),
        ] : null);
    return multi ? h('div', { class: 'painel-fundo' }, h('h3', { class: 'iv-h3' }, g.nome), bloco) : bloco;
  });
  /* Parte 3: um só link "Ver evolução" por tela, e só se algum fundo tem Resumo (o fundo escolhido segue pelo estado compartilhado) */
  const algum = grupos.some((g) => { const t = totais.find((x) => x.fundId === g.id); return t && !(zero(t.positions) && zero(t.value) && zero(t.invested) && zero(t.interestPaid)); });
  return secao('h-resumo', TX.resumo, ...corpo, TX.notaPainel ? h('p', { class: 'help' }, TX.notaPainel) : null,
    evolucaoDisponivel() && algum ? h('a', { class: 'btn secondary', href: '#/evolucao' }, TXE.verEvolucao) : null);
}

/* ---------- 2.5 Posições ---------- */
const celVenc = (v) => {
  const d = dataBr(v);
  return d ? tempo(v) : [h('span', { 'aria-hidden': 'true' }, '—'), h('span', { class: 'sr-only' }, TX.semVencimento)];
};

/* Detalhe da debênture (#/debenture/<series_id>): o nome da série vira link quando o id é um UUID (senão fica texto) */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const serieLink = (p) => (typeof p.seriesId === 'string' && UUID.test(p.seriesId) ? h('a', { class: 'pos-link', href: '#/debenture/' + p.seriesId }, p.series) : p.series);

function tabela(linhas, rotuloId) {
  const th = (t, cls) => h('th', { scope: 'col', class: cls || null }, t);
  /* região rolável por teclado (a tabela pode rolar por dentro com dados extremos) */
  return h('div', { class: 'pos-tabela table-wrap card flush', role: 'region', tabindex: '0', 'aria-labelledby': rotuloId },
    h('table', { class: 'tbl-pos', 'aria-labelledby': rotuloId },
      h('thead', null, h('tr', null, th(TX.serie), th(TX.quantidade, 'num'), th(TX.puAtual, 'num'), th(TX.valorAtual, 'num'), th(TX.vencimento))),
      h('tbody', null, ...linhas.map((p) => h('tr', null,
        h('th', { scope: 'row', class: 'pos-serie' }, serieLink(p)),
        h('td', { class: 'num' }, quantidade(p.quantity)),
        h('td', { class: 'num' }, pu(p.pu)),
        h('td', { class: 'num' }, valor(p.value)),
        h('td', null, celVenc(p.maturity)))))));
}
function cartoes(linhas) {
  return h('ul', { class: 'pos-cards' }, ...linhas.map((p) => h('li', { class: 'pos-card' },
    h('p', { class: 'pos-nome' }, serieLink(p)),
    h('dl', { class: 'pos-dl' },
      h('dt', null, TX.valorAtual), h('dd', { class: 'pos-valor' }, valor(p.value)),
      h('dt', null, TX.quantidade), h('dd', null, quantidade(p.quantity)),
      h('dt', null, TX.puAtual), h('dd', null, valor(p.pu, '', pu)),
      h('dt', null, TX.vencimento), h('dd', null, celVenc(p.maturity))))));
}

export function posicoes({ grupos, linhas, multi, truncado, limite }) {
  const corpo = grupos.map((g, i) => {
    const doFundo = linhas.filter((p) => p.fundId === g.id);
    const idRot = multi ? 'h-pos-' + i : 'h-pos';
    const lista = doFundo.length ? [tabela(doFundo, idRot), cartoes(doFundo)] : [h('p', { class: 'iv-info' }, TX.vazioPosicoes)];
    return multi ? h('div', { class: 'painel-fundo' }, h('h3', { class: 'iv-h3', id: idRot }, g.nome), ...lista) : h('div', { class: 'painel-fundo' }, ...lista);
  });
  return secao('h-pos', TX.posicoes, ...corpo, truncado && Number.isFinite(Number(limite)) ? h('p', { class: 'iv-alert info' }, TX.truncouPosicoes(Number(limite))) : null);
}

/* ---------- 2.6 Próximos pagamentos ---------- */
export function proximos({ itens, multi, truncado, limite }) {
  if (!itens.length) return secao('h-prox', TX.proximos, h('p', { class: 'iv-info' }, TX.vazioProximos));
  const lista = h('ol', { class: 'prox-lista', id: 'prox-lista' }, ...itens.map((it, i) => {
    const comValor = it.type !== 'maturity' && it.net !== null && it.net !== undefined;
    return h('li', { class: 'prox-item', hidden: i >= POR_VEZ_PROX },
      h('div', { class: 'prox-info' },
        h('p', { class: 'prox-l1' }, h('strong', null, tempo(it.date)), h('span', { class: 'iv-tag' }, TX.tipo[it.type]), TX.marcaItemAtrasado && it.overdue ? h('span', { class: 'iv-tag' }, TX.marcaItemAtrasado) : null),
        h('p', { class: 'prox-l2' }, multi && it.fund ? it.series + ' · ' + it.fund : it.series)),
      comValor ? h('div', { class: 'prox-val' }, h('span', { class: 'prox-rot' }, TX.valorLiquido), h('span', { class: 'prox-num' }, valor(it.net))) : null);
  }));
  const extra = itens.length - POR_VEZ_PROX;
  let btn = null;
  if (extra > 0) {
    let aberto = false;
    btn = h('button', { class: 'btn secondary', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'prox-lista' }, TX.mostrarMais(extra));
    btn.addEventListener('click', () => {
      aberto = !aberto;
      [...lista.children].forEach((li, i) => { if (i >= POR_VEZ_PROX) li.hidden = !aberto; });
      btn.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      btn.textContent = aberto ? TX.mostrarMenos : TX.mostrarMais(extra);
    });
  }
  return secao('h-prox', TX.proximos, lista, btn, truncado && Number.isFinite(Number(limite)) ? h('p', { class: 'help' }, TX.truncouProximos(Number(limite))) : null);
}

/* ---------- 2.7 Avisos ---------- */
/* textos: { avisoAporte, avisoAtraso } (funções (n, fundo, desdeBr) => texto, ou null = aviso fora da tela). Sem texto aprovado e sem avisos: devolve null (sem faixa vazia). */
export function avisos({ notices, textos }) {
  const T = textos || TX;
  const itens = [];
  for (const n of notices) {
    const f = n.code === 'subscription_pending' ? T.avisoAporte : n.code === 'payment_overdue' ? T.avisoAtraso : null;
    if (typeof f !== 'function') continue;
    const texto = f(n.count, n.fund, dataBr(n.since));
    if (typeof texto !== 'string' || !texto) continue;
    itens.push({ n, texto });
  }
  if (!itens.length) return null;
  const lis = itens.map(({ n, texto }, i) => {
    const li = h('li', { class: 'iv-alert row ' + (n.code === 'payment_overdue' ? 'warn' : 'info'), hidden: i >= MAX_AVISOS }, h('span', null, texto));
    /* destino existente: a seção de próximos pagamentos. O aviso de aporte pendente não tem destino hoje (Aportes é a Parte 4) */
    if (n.code === 'payment_overdue') li.append(h('button', { class: 'btn secondary', type: 'button', onclick: () => focusEl(document.getElementById('h-prox')) }, TX.verAtraso));
    return li;
  });
  const ul = h('ul', { class: 'avisos', id: 'lista-avisos' }, ...lis);
  let btn = null;
  if (itens.length > MAX_AVISOS) {
    let aberto = false;
    btn = h('button', { class: 'btn secondary', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'lista-avisos' }, TX.mostrarTodos(itens.length));
    btn.addEventListener('click', () => {
      aberto = !aberto;
      [...ul.children].forEach((li, i) => { if (i >= MAX_AVISOS) li.hidden = !aberto; });
      btn.setAttribute('aria-expanded', aberto ? 'true' : 'false');
      btn.textContent = aberto ? TX.mostrarMenos : TX.mostrarTodos(itens.length);
    });
  }
  return secao('h-avisos', TX.avisos, ul, btn);
}
