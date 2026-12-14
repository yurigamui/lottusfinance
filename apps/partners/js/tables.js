/* Lottus Partners — Tabelas: uma linha por célula, colunas redimensionáveis pelo arrasto (ou pelas setas) da borda do título,
   sempre dentro da largura do contêiner (sem barra de rolagem horizontal). Vale para toda tabela com um só cabeçalho;
   table.pol (cabeçalho em vários níveis), table.mini e tabelas de gráfico ficam como estão.
   Colunas de ação (botões, campos, título vazio) mantêm a largura do conteúdo e podem quebrar linha; as demais dividem o resto. */
(function () {
  'use strict';
  const MIN = 56, TINY = 14, LONGMIN = 60, SHORT = 120, SKIP = 'table.pol, table.mini, .chart-table table, table[data-rz="off"]';
  const CTRL = 'button, a.btn, a.linkbtn, input, select';
  let store = {};
  try { store = JSON.parse(localStorage.getItem('lottus.rz2') || '{}') || {}; } catch (_) { store = {}; }
  const save = () => { try { localStorage.setItem('lottus.rz2', JSON.stringify(store)); } catch (_) { /* sem armazenamento */ } };
  const mem = new Map();
  const tables = new Set();

  const keyOf = (heads) => (location.hash.split('/')[1] || '') + '|' + heads.map((h) => h.textContent.trim()).join('¦');
  // coluna de ação: título vazio, ou controles em células de texto curto
  function isFixed(t, i, th) {
    if (!th.textContent.trim()) return true;
    let seen = 0;
    for (const b of t.tBodies) for (const r of b.rows) {
      if (++seen > 30) return false;
      const c = r.cells[i]; if (!c || !c.querySelector(CTRL)) continue;
      const txt = c.textContent.trim().length;
      const ctl = [...c.querySelectorAll(CTRL)].reduce((a, e) => a + e.textContent.trim().length, 0);
      if (txt - ctl <= 4) return true;
    }
    return false;
  }
  // coluna de datas, valores, quantidades ou percentuais (texto das primeiras linhas só com dígitos e separadores)
  function isNumeric(t, i) {
    let n = 0;
    for (const b of t.tBodies) for (const r of b.rows) {
      if (r.cells.length !== t.tHead.rows[0].cells.length) continue;
      const c = r.cells[i]; if (!c) continue;
      if (!/^[\s−+-]*(R\$\s*)?[\d.,/:%\s]+$/.test(c.textContent.trim())) return false;
      if (++n >= 5) return true;
    }
    return n > 0;
  }
  const inner = (el) => { const cs = getComputedStyle(el); return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };

  // calcula as larguras (px) de cada coluna para a largura disponível, respeitando os pesos escolhidos pelo usuário
  function widths(s, avail) {
    const n = s.nat.length, w = new Array(n).fill(0);
    let fx = 0;
    s.fixed.forEach((f, i) => { if (f) { w[i] = Math.min(s.nat[i] + 12, Math.max(avail * 0.45, 96)); fx += w[i]; } });
    const flexIdx = s.fixed.map((f, i) => (f ? -1 : i)).filter((i) => i >= 0);
    let room = avail - fx;
    if (!flexIdx.length) { const k = avail / (fx || 1); return w.map((x) => x * k); }
    if (room < TINY * flexIdx.length) { room = Math.max(TINY * flexIdx.length, avail * 0.3); const k = (avail - room) / (fx || 1); s.fixed.forEach((f, i) => { if (f) w[i] *= k; }); }
    if (s.weights) {
      const tot = flexIdx.reduce((a, i) => a + s.weights[i], 0) || 1;
      flexIdx.forEach((i) => { w[i] = Math.max(TINY, room * s.weights[i] / tot); });
    } else {
      const nat = flexIdx.map((i) => s.nat[i]), sum = nat.reduce((a, b) => a + b, 0);
      if (sum <= room) flexIdx.forEach((i) => { w[i] = s.nat[i] + (room - sum) * (s.nat[i] / sum); });
      else {
        // falta espaço: primeiro o texto longo cede (até o piso), depois, se ainda faltar, as colunas curtas (valores e datas) encolhem juntas
        const isShort = (i) => s.num[i] || s.nat[i] <= 80, longI = flexIdx.filter((i) => !isShort(i)), shortI = flexIdx.filter(isShort);
        flexIdx.forEach((i) => { w[i] = s.nat[i]; });
        let deficit = sum - room;
        const cap = longI.map((i) => Math.max(0, s.nat[i] - Math.min(s.nat[i], LONGMIN))), capSum = cap.reduce((x, y) => x + y, 0);
        if (capSum > 0) { const cut = Math.min(deficit, capSum); longI.forEach((i, k) => { w[i] -= cut * cap[k] / capSum; }); deficit -= cut; }
        if (deficit > 0.5) { const sh = shortI.reduce((x, i) => x + w[i], 0) || 1; shortI.forEach((i) => { w[i] = Math.max(TINY, w[i] - deficit * w[i] / sh); }); }
      }
    }
    // o ajuste final mexe só nas colunas flexíveis; as de ação mantêm a largura do conteúdo
    const fxs = s.fixed.reduce((acc, f, i) => acc + (f ? w[i] : 0), 0), fl = flexIdx.reduce((acc, i) => acc + w[i], 0);
    if (fl > 0 && avail > fxs) { const kf = (avail - fxs) / fl; flexIdx.forEach((i) => { w[i] *= kf; }); return w; }
    const total = w.reduce((acc, b) => acc + b, 0), k = avail / total;
    return w.map((x) => x * k);
  }
  function layout(t) {
    const s = t._rz; if (!s || !t.isConnected) return;
    const avail = inner(t.parentElement); if (!avail) return;
    s.avail = avail;
    s.px = widths(s, avail);
    s.px.forEach((x, i) => { s.cols[i].style.width = (x / avail * 100) + '%'; });
  }

  function enhance(t) {
    if (t.matches(SKIP) || !t.tHead || t.tHead.rows.length !== 1) { t.dataset.rz = 'off'; return true; }
    const heads = [...t.tHead.rows[0].cells];
    if (heads.length < 2 || heads.some((h) => h.colSpan > 1)) { t.dataset.rz = 'off'; return true; }
    const host = t.parentElement;
    if (!host || !inner(host)) return false; // escondida: tenta de novo quando aparecer
    const n = heads.length, key = keyOf(heads), fixed = heads.map((h, i) => isFixed(t, i, h));
    t.classList.add('rz-measure');
    const nat = heads.map((h) => h.getBoundingClientRect().width || 0);
    t.classList.remove('rz-measure');
    const sv = mem.get(key) || store[key];
    const weights = sv && sv.w && sv.w.length === n && sv.f === fixed.map(Number).join('') ? sv.w.slice() : null;
    const cg = document.createElement('colgroup');
    heads.forEach(() => cg.appendChild(document.createElement('col')));
    t.insertBefore(cg, t.firstChild);
    const s = t._rz = { nat, num: heads.map((h, i) => h.classList.contains('num') || isNumeric(t, i)), fixed, weights, cols: [...cg.children], key, px: [], avail: 0 };
    t.classList.add('rz'); t.dataset.rz = '1';
    // colunas de ação deixam os botões quebrarem linha em vez de ficarem cortados
    [...t.rows].forEach((r) => fixed.forEach((f, i) => { if (f && r.cells[i] && r.cells.length === n) r.cells[i].classList.add('rz-fix'); }));
    layout(t);
    tables.add(t);
    if (!host._rzObs && window.ResizeObserver) { host._rzObs = new ResizeObserver(() => { tables.forEach((x) => { if (x.parentElement === host) layout(x); }); }); host._rzObs.observe(host); }

    const adjust = (i, dpx) => { // move a borda entre a coluna i e a seguinte
      if (!s.weights) { const flex = s.px.reduce((a, x, k) => a + (s.fixed[k] ? 0 : x), 0) || 1; s.weights = s.px.map((x, k) => (s.fixed[k] ? 0 : x / flex * 100)); }
      const flexPx = s.px.reduce((a, x, k) => a + (s.fixed[k] ? 0 : x), 0) || 1, per = 100 / flexPx;
      const a0 = s.px[i], b0 = s.px[i + 1], d = Math.max(TINY - a0, Math.min(b0 - TINY, dpx));
      s.weights[i] = (a0 + d) * per; s.weights[i + 1] = (b0 - d) * per;
      layout(t);
    };
    const persist = () => { if (!s.weights) return; const v = { w: s.weights.slice(), f: s.fixed.map(Number).join('') }; mem.set(key, v); store[key] = v; save(); };
    heads.forEach((h, i) => {
      if (i === n - 1 || fixed[i] || fixed[i + 1]) return;
      const g = document.createElement('span'); g.className = 'rz-h'; g.tabIndex = 0; g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', 'vertical');
      g.setAttribute('aria-label', 'Ajustar a largura da coluna ' + (h.textContent.trim() || (i + 1)) + ' (setas esquerda e direita)'); g.title = 'Arraste para ajustar a largura';
      g.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
      g.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault(); e.stopPropagation(); adjust(i, (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 48 : 16)); persist();
      });
      g.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const x0 = e.clientX, a0 = s.px[i], b0 = s.px[i + 1];
        g.classList.add('on'); try { g.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
        const mv = (ev) => { s.px[i] = a0; s.px[i + 1] = b0; adjust(i, ev.clientX - x0); };
        const up = () => { g.classList.remove('on'); g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); persist(); };
        g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      });
      h.appendChild(g);
    });
    return true;
  }

  // números com mais de 2 casas decimais (ex.: 84863.22494300001 ou 1.163,8418153) passam a mostrar só 2; o valor completo fica no tooltip
  const NUMRE = /^([−+-]?\s*(?:R\$\s*)?[−+-]?\s*)(\d+(?:[.,]\d+)*)(\s*%)?$/;
  const f2 = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function trim2(txt) {
    const m = NUMRE.exec(txt); if (!m) return null;
    const n = m[2]; let v = null;
    if (n.includes(',')) { const i = n.lastIndexOf(','), dec = n.slice(i + 1); if (dec.length > 2 && /^\d+(\.\d{3})*$|^\d+$/.test(n.slice(0, i))) v = parseFloat(n.slice(0, i).replace(/\./g, '') + '.' + dec); }
    else if (!/^\d{1,3}(\.\d{3})+$/.test(n) && /^\d+\.\d{3,}$/.test(n)) v = parseFloat(n);
    return v == null || !isFinite(v) ? null : m[1] + f2(v) + (m[3] || '');
  }
  function limitDecimals(t) {
    t.dataset.fx = '1';
    t.querySelectorAll('td').forEach((c) => {
      const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let nd;
      while ((nd = w.nextNode())) { const raw = nd.nodeValue.trim(); if (raw.length < 5) continue; const r = trim2(raw); if (r) { if (!c.title) c.title = raw; nd.nodeValue = nd.nodeValue.replace(raw, r); } }
    });
  }

  let queued = false;
  function scan() {
    queued = false;
    tables.forEach((t) => { if (!t.isConnected) tables.delete(t); });
    document.querySelectorAll('table:not([data-fx])').forEach((t) => { try { limitDecimals(t); } catch (_) { t.dataset.fx = '1'; } });
    document.querySelectorAll('table:not([data-rz])').forEach((t) => { try { enhance(t); } catch (_) { t.dataset.rz = 'off'; } });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
  new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  window.addEventListener('hashchange', queue); window.addEventListener('resize', queue);
  // célula cortada mostra o texto inteiro ao passar o mouse
  document.addEventListener('mouseover', (e) => {
    const c = e.target.closest && e.target.closest('table.rz td, table.rz th');
    if (c && !c.title && c.scrollWidth > c.clientWidth + 1) c.title = c.textContent.trim().replace(/\s+/g, ' ');
  });
  window.BO = window.BO || {}; window.BO.tables = { refresh: queue };
  queue();
})();
