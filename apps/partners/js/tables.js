/* Lottus Partners — Tabelas: uma linha por célula, colunas redimensionáveis pelo arrasto da borda do título,
   sempre dentro da largura da página (sem barra de rolagem horizontal). Vale para toda tabela com um só cabeçalho;
   tabelas com cabeçalho em vários níveis (table.pol) e as pequenas (table.mini) ficam como estão. */
(function () {
  'use strict';
  const MIN = 56, MIN_TIGHT = 28, TINY = 14, SKIP = 'table.pol, table.mini, .chart-table table, table[data-rz="off"]';
  const mem = new Map();
  let store = {};
  try { store = JSON.parse(localStorage.getItem('lottus.rz') || '{}') || {}; } catch (_) { store = {}; }
  const save = () => { try { localStorage.setItem('lottus.rz', JSON.stringify(store)); } catch (_) { /* sem armazenamento */ } };

  function keyOf(t, heads) { return (location.hash.split('/')[1] || '') + '|' + heads.map((h) => h.textContent.trim()).join('¦'); }
  const isFixedCol = (t, i, th) => !th.textContent.trim() || [...t.tBodies].some((b) => [...b.rows].some((r) => r.cells[i] && r.cells[i].querySelector('button, a.btn, input, select')));

  function enhance(t) {
    if (t.matches(SKIP) || !t.tHead || t.tHead.rows.length !== 1) { t.dataset.rz = 'off'; return true; }
    const heads = [...t.tHead.rows[0].cells];
    if (heads.length < 2 || heads.some((h) => h.colSpan > 1)) { t.dataset.rz = 'off'; return true; }
    const host = t.parentElement, avail = host ? host.clientWidth : 0;
    if (!avail) return false; // escondida: tenta de novo quando aparecer
    const n = heads.length, key = keyOf(t, heads);
    t.classList.add('rz-measure'); t.style.width = '';
    const nat = heads.map((h) => h.getBoundingClientRect().width || 0);
    t.classList.remove('rz-measure');
    const fixed = heads.map((h, i) => isFixedCol(t, i, h));
    let pct = mem.get(key) || store[key];
    if (!(Array.isArray(pct) && pct.length === n)) {
      let w = nat.slice(), sum = w.reduce((a, b) => a + b, 0);
      if (sum <= avail) { const flex = fixed.reduce((a, f, i) => a + (f ? 0 : w[i]), 0) || 1; w = w.map((x, i) => (fixed[i] ? x : x + (avail - sum) * (x / flex))); }
      else {
        const fx = fixed.reduce((a, f, i) => a + (f ? w[i] : 0), 0), flex = sum - fx, room = avail - fx;
        if (room >= MIN * fixed.filter((f) => !f).length) w = w.map((x, i) => (fixed[i] ? x : Math.max(MIN, x * room / flex)));
        else if (room > 0) { const nf = fixed.filter((f) => !f).length, tot = flex || 1; w = w.map((x, i) => (fixed[i] ? x : Math.max(TINY, room * (x / tot)))); }  // celular: botões mantêm a largura, o resto encolhe
        else w = w.map((x) => Math.max(TINY, x * avail / sum));
        sum = w.reduce((a, b) => a + b, 0);
        w = w.map((x) => x * avail / sum); // soma exatamente a largura disponível
      }
      sum = w.reduce((a, b) => a + b, 0); pct = w.map((x) => x / sum * 100);
    }
    mem.set(key, pct);
    const cg = document.createElement('colgroup');
    pct.forEach((p) => { const c = document.createElement('col'); c.style.width = p + '%'; cg.appendChild(c); });
    t.insertBefore(cg, t.firstChild);
    t.classList.add('rz'); t.dataset.rz = '1';
    const cols = [...cg.children];
    heads.forEach((h, i) => {
      if (i === n - 1 || fixed[i] || fixed[i + 1]) return;
      const g = document.createElement('span'); g.className = 'rz-h'; g.setAttribute('aria-hidden', 'true'); g.title = 'Arraste para ajustar a largura';
      g.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
      g.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const W = t.getBoundingClientRect().width, x0 = e.clientX, a0 = pct[i], b0 = pct[i + 1], min = MIN_TIGHT / W * 100;
        g.classList.add('on'); try { g.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
        const mv = (ev) => {
          const d = Math.max(min - a0, Math.min(b0 - min, (ev.clientX - x0) / W * 100));
          pct[i] = a0 + d; pct[i + 1] = b0 - d; cols[i].style.width = pct[i] + '%'; cols[i + 1].style.width = pct[i + 1] + '%';
        };
        const up = () => { g.classList.remove('on'); g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); mem.set(key, pct.slice()); store[key] = pct.slice(); save(); };
        g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
      });
      h.appendChild(g);
    });
    return true;
  }

  let queued = false;
  function scan() {
    queued = false;
    document.querySelectorAll('table:not([data-rz])').forEach((t) => { try { enhance(t); } catch (_) { t.dataset.rz = 'off'; } });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(scan); } };
  new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('hashchange', queue); document.addEventListener('click', () => setTimeout(queue, 0), true);
  // célula cortada mostra o texto inteiro ao passar o mouse
  document.addEventListener('mouseover', (e) => {
    const c = e.target.closest && e.target.closest('table.rz td, table.rz th');
    if (c && !c.title && c.scrollWidth > c.clientWidth + 1) c.title = c.textContent.trim().replace(/\s+/g, ' ');
  });
  window.BO = window.BO || {}; window.BO.tables = { refresh: queue };
  queue();
})();
