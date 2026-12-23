/* Lottus Invest, detalhe da debênture: gráfico de linha do P.U. em SVG, sem biblioteca. Só desenha o que recebe (pontos { date, pu } em ordem crescente).
   Elementos por createElementNS; cor, espessura e fonte vêm só de classes CSS (a CSP não admite style). Largura real do contêiner (1 unidade = 1 px), redesenhado quando a largura muda. */
import { sv } from './grafico-svg.js?v=b11646b22e';
import { moeda, num, dataBr } from './painel-fmt.js?v=b11646b22e';
import { moedaEixo, mesAbrev } from './evolucao-fmt.js?v=b11646b22e';
import { TXD } from './textos-debenture.js?v=b11646b22e';

const H = 220; const TOPO = 14; const BASE = 28; const R = 4.5;
const r1 = (n) => Math.round(n * 10) / 10;
const dia = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : 0; };

/* escala "bonita" sem obrigar o zero: o P.U. fica perto de 1.000 e a linha precisa de resolução */
function escala(lo, hi) {
  if (!(hi > lo)) { const b = Math.abs(lo) || 1; lo -= b * 0.01; hi += b * 0.01; }
  const alvo = 4; const bruto = (hi - lo) / alvo; const e = Math.floor(Math.log10(bruto)); const f = bruto / 10 ** e;
  const passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * 10 ** e;
  const min = Math.floor(lo / passo + 1e-9) * passo; const max = Math.ceil(hi / passo - 1e-9) * passo;
  const ticks = []; for (let v = min; v <= max + passo / 2 && ticks.length < 12; v += passo) ticks.push(Number(v.toFixed(8)));
  return { min, max: Math.max(max, min + passo), ticks, dec: passo >= 1 && Number.isInteger(passo) ? 0 : 2 };
}

/* pts: [{ date, pu }]; aoAtivar(ponto) recebe o ponto em destaque (o mais recente por padrão). Devolve { svg, desenhar(largura), destruir() }. */
export function graficoPu(pts) {
  const svg = sv('svg', { class: 'dbt-svg', role: 'img', focusable: 'false' });
  const validos = pts.filter((p) => num(p.pu) !== null);
  let ativo = validos.length - 1; let w = 0; let xs = []; let onAtivo = () => {};
  const primeiro = validos[0]; const ultimo = validos[validos.length - 1];
  if (primeiro) {
    svg.setAttribute('aria-label', TXD.graficoAria);
    svg.append(sv('desc', null, TXD.graficoDesc(validos.length, dataBr(primeiro.date), moeda(primeiro.pu), dataBr(ultimo.date), moeda(ultimo.pu))));
  }

  function desenhar(largura) {
    w = Math.floor(largura); if (!(w > 0) || !validos.length) return;
    svg.replaceChildren(sv('desc', null, TXD.graficoDesc(validos.length, dataBr(primeiro.date), moeda(primeiro.pu), dataBr(ultimo.date), moeda(ultimo.pu))));
    svg.setAttribute('width', w); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    const vs = validos.map((p) => num(p.pu)); const e = escala(Math.min(...vs), Math.max(...vs));
    const esq = w < 360 ? 56 : 70; const dir = 14; const plotW = Math.max(1, w - esq - dir); const plotH = H - TOPO - BASE;
    const d0 = dia(primeiro.date); const dn = dia(ultimo.date); const span = Math.max(1, dn - d0);
    const X = (p) => r1(esq + (validos.length === 1 ? plotW / 2 : ((dia(p.date) - d0) / span) * plotW));
    const Y = (v) => r1(TOPO + plotH - ((v - e.min) / (e.max - e.min)) * plotH);
    const g = sv('g', { class: 'dbt-grid' });
    for (const t of e.ticks) {
      const y = Y(t);
      g.append(sv('line', { class: 'dbt-gl', x1: esq, x2: w - dir, y1: y, y2: y }), sv('text', { class: 'dbt-tx', x: esq - 6, y: y + 4, 'text-anchor': 'end' }, moedaEixo(t, e.dec)));
    }
    /* rótulos de data: primeiro, meio (se couber) e último, pelo mês */
    const idx = validos.length === 1 ? [0] : w >= 480 && validos.length > 2 ? [0, Math.round((validos.length - 1) / 2), validos.length - 1] : [0, validos.length - 1];
    for (const i of [...new Set(idx)]) {
      const p = validos[i]; const x = X(p); const anchor = i === 0 && validos.length > 1 ? 'start' : i === validos.length - 1 && validos.length > 1 ? 'end' : 'middle';
      g.append(sv('text', { class: 'dbt-tx', x: anchor === 'start' ? Math.max(esq - 4, x - 4) : x, y: H - 8, 'text-anchor': anchor }, mesAbrev(p.date) || dataBr(p.date)));
    }
    svg.append(g);
    xs = validos.map(X);
    const d = validos.map((p, i) => (i ? 'L' : 'M') + xs[i] + ' ' + Y(num(p.pu))).join(' ');
    if (validos.length > 1) svg.append(sv('path', { class: 'dbt-ln', d }));
    const marcas = validos.map((p, i) => sv('circle', { class: 'dbt-mk' + (i === ativo ? ' dbt-ativo' : ''), cx: xs[i], cy: Y(num(p.pu)), r: i === ativo ? R + 1.5 : validos.length <= 40 ? 3 : 2 }));
    svg.append(sv('line', { class: 'dbt-cur', x1: xs[ativo], x2: xs[ativo], y1: TOPO, y2: TOPO + plotH }), ...marcas, sv('rect', { class: 'dbt-hit', x: 0, y: 0, width: w, height: H }));
    onAtivo(validos[ativo]);
  }

  function porX(ev) {
    const rc = svg.getBoundingClientRect(); if (!rc.width || !xs.length) return null;
    const x = (ev.clientX - rc.left) * (w / rc.width);
    let melhor = 0; for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[melhor] - x)) melhor = i;
    return melhor;
  }
  let pend = null; let morto = false;
  const mover = (ev) => { const i = porX(ev); if (i === null || i === ativo) return; if (pend) cancelAnimationFrame(pend); pend = requestAnimationFrame(() => { pend = null; if (!morto) { ativo = i; desenhar(w); } }); };
  svg.addEventListener('pointermove', mover); svg.addEventListener('pointerdown', mover);
  return { svg, desenhar, aoAtivar(fn) { onAtivo = fn; }, destruir() { morto = true; if (pend) cancelAnimationFrame(pend); } };
}
