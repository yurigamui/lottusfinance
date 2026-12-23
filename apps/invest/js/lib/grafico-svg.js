/* Lottus Invest: gráfico SVG de linhas e colunas, sem biblioteca. Só desenha o que recebe (não calcula valores financeiros).
   Todo elemento nasce por createElementNS com atributos de geometria; cor, espessura, traço e fonte vêm só de classes CSS (a CSP não admite style).
   Única exceção: fill="url(#...)" nas colunas hachurada e pontilhada (atributo de apresentação, não é style).
   O SVG é desenhado na largura real do contêiner (1 unidade = 1 px de CSS) e redesenhado quando a largura muda. Sem animação. */
import { moeda, num, dataBr } from './painel-fmt.js?v=b11646b22e';
import { moedaEixo, mesAbrev } from './evolucao-fmt.js?v=b11646b22e';

const NS = 'http://www.w3.org/2000/svg';
const TOPO = 18; const BASE = 30; const FAIXA_MIN = 16; const R_CIRC = 4.5; const R_LOS = 5.5;
const r1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function sv(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, String(v));
  for (const c of kids) if (c !== null && c !== undefined && c !== false) e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return e;
}

/* ---------- escala "bonita" que sempre contém o zero ---------- */
function passoBonito(raw) {
  if (!(raw > 0)) return 0.01;
  const e = Math.floor(Math.log10(raw)); const f = raw / 10 ** e;
  const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return Math.max(m * 10 ** e, 0.01);
}
export function escalaY(lo, hi, alvo) {
  lo = Math.min(0, lo); hi = Math.max(0, hi);
  if (hi === lo) return { min: 0, max: 1, passo: 1, ticks: [0], dec: 0 };
  const passo = passoBonito((hi - lo) / alvo);
  const min = Math.floor(lo / passo + 1e-9) * passo; const max = Math.ceil(hi / passo - 1e-9) * passo;
  const ticks = [];
  for (let v = min; v <= max + passo / 2 && ticks.length < 40; v += passo) ticks.push(Number(v.toFixed(6)));
  return { min, max: Math.max(max, min + passo), passo, ticks, dec: Number.isInteger(passo) ? 0 : 2 };
}
const alvoLin = (plotH) => clamp(Math.round(plotH / 48), 3, 5);
const alvoCol = (plotH) => clamp(Math.round(plotH / 40), 2, 3);

/* mede texto no próprio SVG (texto de prova fora da área visível); sem medida do navegador, 7,2 px por caractere */
function medidor(svg) {
  const t = sv('text', { class: 'evo-tick', x: 0, y: -100 }); svg.append(t);
  const f = (s, cls) => { t.setAttribute('class', cls || 'evo-tick'); t.textContent = s; let w = 0; try { w = t.getComputedTextLength(); } catch (e) { w = 0; } return w > 0 ? w : String(s).length * 7.2; };
  f.fim = () => t.remove();
  return f;
}

/* ---------- eixo X: rótulos por medida, ancorados no fim ---------- */
function rotulosX(medir, win, esq, bw, W) {
  const K = win.length;
  let Lm = 0; for (const p of win) Lm = Math.max(Lm, medir(mesAbrev(p.d)));
  const s = [1, 2, 3, 4, 6, 12].find((x) => x * bw >= Lm + 8) || 12;
  const out = []; let ultimaCaixa = null;
  for (let i = K - 1; i >= 0; i -= s) {
    const texto = i === K - 1 ? dataBr(win[i].d) : mesAbrev(win[i].d);
    if (!texto) continue;
    const w = medir(texto); const cx = esq + (i + 0.5) * bw;
    let x = cx; let anchor = 'middle'; let x0 = cx - w / 2;
    if (x0 < 2) { x = 2; anchor = 'start'; x0 = 2; } else if (cx + w / 2 > W - 2) { x = W - 2; anchor = 'end'; x0 = W - 2 - w; }
    const x1 = x0 + w;
    if (ultimaCaixa && x1 > ultimaCaixa.x0 - 6 && x0 < ultimaCaixa.x1 + 6) continue; /* poda: não encosta no rótulo já mantido */
    ultimaCaixa = { x0, x1 }; out.push({ x, anchor, texto, i });
  }
  return out.reverse(); /* da esquerda para a direita */
}

/* grade, rótulos do eixo Y, marcas e rótulos do eixo X */
function eixos(svg, o) {
  const { W, H, esq, dir, esc, interno, win, bw, medir } = o;
  const plotH = H - TOPO - BASE; const yb = H - BASE;
  const y = (v) => r1(TOPO + (1 - (v - esc.min) / (esc.max - esc.min)) * plotH);
  const gGrade = sv('g', { class: 'evo-g-grid' }); const gY = sv('g', { class: 'evo-g-y' }); const gX = sv('g', { class: 'evo-g-x' });
  const x1 = Math.max(0, esq - 4); const x2 = Math.min(W, W - dir + 6);
  for (const t of esc.ticks) {
    const yy = y(t);
    gGrade.append(sv('line', { class: t === 0 ? 'evo-zero' : 'evo-gl', x1, x2, y1: yy, y2: yy }));
    const txt = moedaEixo(t, esc.dec);
    if (medir(txt) > W - 8) continue; /* só se couber (largura muito pequena) */
    gY.append(interno ? sv('text', { class: 'evo-tick evo-halo', x: 4, y: r1(yy - 5), 'text-anchor': 'start' }, txt) : sv('text', { class: 'evo-tick', x: esq - 6, y: r1(yy + 4), 'text-anchor': 'end' }, txt));
  }
  const rot = rotulosX(medir, win, esq, bw, W);
  win.forEach((p, i) => { const cx = r1(esq + (i + 0.5) * bw); if (bw >= 6 || rot.some((r) => r.i === i)) gX.append(sv('line', { class: 'evo-xt', x1: cx, x2: cx, y1: yb, y2: yb + 4 })); });
  for (const r of rot) gX.append(sv('text', { class: 'evo-tick', x: r1(r.x), y: H - 8, 'text-anchor': r.anchor }, r.texto));
  svg.append(gGrade, gY, gX);
  return y;
}

/* ---------- criação do gráfico (um por bloco) ----------
   o: { uid, pts: [{ d, v, a }], fluxos: [{ c, r, j } | null] (um por ponto), temAplic, rotValor, rotAplic, ariaLin, ariaCol, descLin(win, N), descCol(win, N),
        aoAtivar(indiceAbsoluto), svgLin, svgCol } */
export function criarGrafico(o) {
  const svgLin = o.svgLin; const svgCol = o.svgCol;
  const N = o.pts.length;
  let st = { W: 0, K: N, off: 0, esq: 0, bw: 1 }; let atual = N - 1; let marcasV = []; let marcasA = []; let barras = []; let cur = [];
  let pend = null; let morto = false;

  const rotulo = (a) => (a === null || a === undefined ? '—' : moeda(a));
  const padrao = () => N - 1;
  function ativar(abs) {
    if (abs < 0 || abs >= N) return;
    atual = abs;
    const i = abs - st.off;
    for (const lst of [marcasV, marcasA]) for (const m of lst) if (m) m.classList.remove('evo-ativo');
    for (const grupo of barras) for (const b of grupo) b.classList.remove('evo-ativo');
    for (const lst of [marcasV, marcasA]) if (lst[i]) lst[i].classList.add('evo-ativo');
    if (barras[i]) for (const b of barras[i]) b.classList.add('evo-ativo');
    const cx = r1(st.esq + (i + 0.5) * st.bw);
    for (const c of cur) { c.setAttribute('x1', cx); c.setAttribute('x2', cx); }
    o.aoAtivar(abs);
  }
  function porX(ev, svg) {
    const rc = svg.getBoundingClientRect(); if (!rc.width) return null;
    const x = (ev.clientX - rc.left) * (st.W / rc.width);
    return st.off + clamp(Math.floor((x - st.esq) / st.bw), 0, st.K - 1);
  }
  function mover(ev, svg) {
    const abs = porX(ev, svg); if (abs === null) return;
    if (pend) cancelAnimationFrame(pend);
    pend = requestAnimationFrame(() => { pend = null; if (!morto && abs !== atual) ativar(abs); });
  }
  for (const svg of [svgLin, svgCol]) {
    svg.addEventListener('pointermove', (ev) => mover(ev, svg));
    svg.addEventListener('pointerdown', (ev) => mover(ev, svg));
    svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse' && !morto && atual !== padrao()) ativar(padrao()); });
  }
  const onKey = (ev) => { if (ev.key === 'Escape' && !morto && atual !== padrao()) ativar(padrao()); };
  document.addEventListener('keydown', onKey);

  /* desenha os dois SVGs na largura W; devolve { K, N } (janela mostrada) */
  function desenhar(W) {
    W = Math.floor(W); if (!(W > 0)) return null;
    const hLin = Number.parseFloat(getComputedStyle(svgLin.parentNode).getPropertyValue('--evo-h-lin')) || 240;
    const hCol = Number.parseFloat(getComputedStyle(svgCol.parentNode).getPropertyValue('--evo-h-col')) || 150;
    for (const [s, hh] of [[svgLin, hLin], [svgCol, hCol]]) { s.replaceChildren(); s.setAttribute('width', W); s.setAttribute('height', hh); s.setAttribute('viewBox', `0 0 ${W} ${hh}`); }
    const medir = medidor(svgLin);
    /* margens uma vez, com a escala dos dados completos */
    const vL = []; for (const p of o.pts) { if (num(p.v) !== null) vL.push(num(p.v)); if (o.temAplic && num(p.a) !== null) vL.push(num(p.a)); }
    const vC = []; for (const f of o.fluxos) if (f) for (const k of ['c', 'r', 'j']) if (num(f[k]) !== null) vC.push(num(f[k]));
    const eLfull = escalaY(Math.min(0, ...vL), Math.max(0, ...vL), alvoLin(hLin - TOPO - BASE));
    const eCfull = escalaY(Math.min(0, ...vC), Math.max(0, ...vC), alvoCol(hCol - TOPO - BASE));
    let wTick = 0;
    for (const [e] of [[eLfull], [eCfull]]) for (const t of e.ticks) wTick = Math.max(wTick, medir(moedaEixo(t, e.dec)));
    const interno = wTick + 14 > 0.28 * W;
    const esq = interno ? 6 : Math.ceil(wTick) + 10;
    const nomes = [o.rotValor, o.temAplic ? o.rotAplic : null].filter(Boolean);
    const direto = W >= 640 && vL.length > 0;
    let dir = 8; if (direto) dir = Math.ceil(Math.max(...nomes.map((n) => medir(n, 'evo-end')))) + 12;
    const plotW = W - esq - dir;
    const K = Math.min(N, Math.max(1, Math.floor(plotW / FAIXA_MIN)));
    const bw = plotW / K; const off = N - K;
    const win = o.pts.slice(off); const fw = o.fluxos.slice(off);
    st = { W, K, off, esq, bw };
    const xs = (i) => r1(esq + (i + 0.5) * bw);
    const wv = []; for (const p of win) { if (num(p.v) !== null) wv.push(num(p.v)); if (o.temAplic && num(p.a) !== null) wv.push(num(p.a)); }
    const eL = escalaY(Math.min(0, ...wv), Math.max(0, ...wv), alvoLin(hLin - TOPO - BASE));
    const wc = []; for (const f of fw) if (f) for (const k of ['c', 'r', 'j']) if (num(f[k]) !== null) wc.push(num(f[k]));
    const eC = escalaY(Math.min(0, ...wc), Math.max(0, ...wc), alvoCol(hCol - TOPO - BASE));

    /* ---- linhas ---- */
    const idD = `evo-${o.uid}-d1`; const idD2 = `evo-${o.uid}-d2`;
    svgLin.setAttribute('role', 'img'); svgLin.setAttribute('aria-label', o.ariaLin); svgLin.setAttribute('aria-describedby', idD); svgLin.setAttribute('focusable', 'false');
    svgLin.append(sv('desc', { id: idD }, o.descLin(win, N)));
    const yL = eixos(svgLin, { W, H: hLin, esq, dir, esc: eL, interno, win, bw, medir });
    const gV = sv('g', { class: 'evo-s evo-s-valor' }); const gA = sv('g', { class: 'evo-s evo-s-aplic' }); const gF = sv('g', { class: 'evo-g-fim' });
    marcasV = []; marcasA = []; const fim = [];
    const traco = (campo) => {
      let d = ''; let pen = false;
      win.forEach((p, i) => { const v = num(p[campo]); if (v === null) { pen = false; return; } d += (pen ? 'L' : 'M') + xs(i) + ' ' + yL(v) + ' '; pen = true; });
      return d.trim();
    };
    const dV = traco('v'); if (K > 1 && dV) gV.append(sv('path', { class: 'evo-ln evo-ln-valor', d: dV }));
    if (o.temAplic) { const dA = traco('a'); if (K > 1 && dA) gA.append(sv('path', { class: 'evo-ln evo-ln-aplic', d: dA })); }
    win.forEach((p, i) => {
      const v = num(p.v); const a = o.temAplic ? num(p.a) : null;
      if (v !== null) { const c = sv('circle', { class: 'evo-mk evo-mk-valor', cx: xs(i), cy: yL(v), r: R_CIRC, 'data-d': p.d }); gV.append(c); marcasV[i] = c; }
      if (a !== null) { const x = xs(i); const y = yL(a); const m = sv('path', { class: 'evo-mk evo-mk-aplic', d: `M${x} ${r1(y - R_LOS)}L${r1(x + R_LOS)} ${y}L${x} ${r1(y + R_LOS)}L${r1(x - R_LOS)} ${y}Z`, 'data-d': p.d }); gA.append(m); marcasA[i] = m; }
    });
    /* rótulos diretos: nome no fim das linhas (W >= 640) ou o valor ao lado do marcador único */
    const ult = win[K - 1];
    const lst = [];
    if (num(ult.v) !== null) lst.push({ y: yL(num(ult.v)), t: K === 1 ? moeda(ult.v) : o.rotValor });
    if (o.temAplic && num(ult.a) !== null) lst.push({ y: yL(num(ult.a)), t: K === 1 ? moeda(ult.a) : o.rotAplic });
    if (lst.length === 2 && Math.abs(lst[0].y - lst[1].y) < 18) { const [s1, s2] = lst[0].y <= lst[1].y ? [lst[0], lst[1]] : [lst[1], lst[0]]; const m = (18 - Math.abs(s1.y - s2.y)) / 2; s1.y -= m; s2.y += m; } /* rótulos de fim afastados até 18 px */
    if (K === 1 || direto) {
      for (const l of lst) {
        const w = medir(l.t, 'evo-end'); const cx = xs(K - 1);
        if (w > W - 4) continue;
        let x = K === 1 ? cx + 10 : cx + 8; let anchor = 'start';
        if (x + w > W - 2) { x = cx - 10; anchor = 'end'; if (x - w < 2) continue; }
        fim.push(sv('text', { class: 'evo-end', x, y: r1(l.y + 4), 'text-anchor': anchor }, l.t));
      }
    }
    gF.append(...fim);
    const curL = sv('line', { class: 'evo-cur', x1: 0, x2: 0, y1: TOPO, y2: hLin - BASE });
    svgLin.append(gV, gA, gF, curL, sv('rect', { class: 'evo-hit', x: 0, y: 0, width: W, height: hLin }));

    /* ---- colunas ---- */
    svgCol.setAttribute('role', 'img'); svgCol.setAttribute('aria-label', o.ariaCol); svgCol.setAttribute('aria-describedby', idD2); svgCol.setAttribute('focusable', 'false');
    svgCol.append(sv('desc', { id: idD2 }, o.descCol(win, N, wc.every((v) => v === 0))));
    const idR = `evo-${o.uid}-pres`; const idJ = `evo-${o.uid}-pjur`;
    svgCol.append(sv('defs', null,
      sv('pattern', { id: idR, patternUnits: 'userSpaceOnUse', width: 6, height: 6, patternTransform: 'rotate(45)' }, sv('rect', { class: 'evo-pt-bg', width: 6, height: 6 }), sv('line', { class: 'evo-pt-ln', x1: 0, y1: 0, x2: 0, y2: 6 })),
      sv('pattern', { id: idJ, patternUnits: 'userSpaceOnUse', width: 6, height: 6 }, sv('rect', { class: 'evo-pt-bg', width: 6, height: 6 }), sv('circle', { class: 'evo-pt-dot', cx: 3, cy: 3, r: 1.3 }))));
    const yC = eixos(svgCol, { W, H: hCol, esq, dir, esc: eC, interno, win, bw, medir });
    const gB = sv('g', { class: 'evo-g-bars' }); barras = [];
    const y0 = yC(0); const gw = Math.min(bw * 0.84, 84); const bwid = gw / 3;
    fw.forEach((f, i) => {
      barras[i] = [];
      if (!f) return;
      const x0 = xs(i) - gw / 2;
      [['c', 'evo-b evo-b-ap', null, 'ap'], ['r', 'evo-b evo-b-res', idR, 'res'], ['j', 'evo-b evo-b-jur', idJ, 'jur']].forEach(([k, cls, pat, tipo], j) => {
        const v = num(f[k]); if (v === null || v === 0) return;
        const yy = yC(v); const top = Math.min(y0, yy); const alt = Math.max(1, Math.abs(y0 - yy));
        const rc = sv('rect', { class: cls, x: r1(x0 + j * bwid + 0.5), y: r1(v > 0 ? y0 - alt : top), width: r1(Math.max(1, bwid - 1)), height: r1(alt), fill: pat ? `url(#${pat})` : null, 'data-d': win[i].d, 'data-t': tipo });
        gB.append(rc); barras[i].push(rc);
      });
    });
    const curC = sv('line', { class: 'evo-cur', x1: 0, x2: 0, y1: TOPO, y2: hCol - BASE });
    svgCol.append(gB, curC, sv('rect', { class: 'evo-hit', x: 0, y: 0, width: W, height: hCol }));
    cur = [curL, curC];
    medir.fim();
    ativar(clamp(atual, off, N - 1) === atual ? atual : padrao());
    return { K, N };
  }
  return { desenhar, ativar, padrao, destruir() { morto = true; if (pend) cancelAnimationFrame(pend); document.removeEventListener('keydown', onKey); } };
}

/* amostra da legenda: mesmo desenho do gráfico (traço, marcador, hachura, pontilhado). tipo: valor | aplic | ap | res | jur */
export function amostra(tipo, uid) {
  const s = sv('svg', { class: 'evo-sw', width: 28, height: 14, viewBox: '0 0 28 14', 'aria-hidden': 'true', focusable: 'false' });
  if (tipo === 'valor') s.append(sv('line', { class: 'evo-ln evo-ln-valor', x1: 1, x2: 27, y1: 7, y2: 7 }), sv('circle', { class: 'evo-mk evo-mk-valor', cx: 14, cy: 7, r: R_CIRC }));
  else if (tipo === 'aplic') s.append(sv('line', { class: 'evo-ln evo-ln-aplic', x1: 1, x2: 27, y1: 7, y2: 7 }), sv('path', { class: 'evo-mk evo-mk-aplic', d: 'M14 1.5L19.5 7L14 12.5L8.5 7Z' }));
  else s.append(sv('rect', { class: 'evo-b ' + (tipo === 'ap' ? 'evo-b-ap' : tipo === 'res' ? 'evo-b-res' : 'evo-b-jur'), x: 6, y: 1, width: 16, height: 12, fill: tipo === 'res' ? `url(#evo-${uid}-pres)` : tipo === 'jur' ? `url(#evo-${uid}-pjur)` : null }));
  return s;
}
