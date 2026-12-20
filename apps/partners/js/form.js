/* Lottus Partners — peças dos formulários de cadastro: gaveta lateral, controle segmentado, campos com sufixo, validação ao sair do campo */
(function () {
  'use strict';
  const B = window.BO;
  const esc = B.esc;

  B.drawer = function (opts) {
    const el = B.modal(opts);
    el.classList.add('drawer');
    el.parentElement.classList.add('drawer-bd');
    if (B.mask) B.mask.attach(el);
    B.formInit(el);
    el.querySelectorAll('.modal-foot .btn').forEach((b) => { if (b.textContent.trim() === 'Fechar') b.style.display = 'none'; });   // o X do topo já fecha
    return el;
  };

  /* <div class="seg"> com input escondido: B.seg('kind', [[valor, rótulo], …], atual) */
  B.seg = (name, options, value) => `<div class="seg" role="radiogroup" data-seg="${esc(name)}">${options.map(([v, l]) => `<button type="button" role="radio" data-v="${esc(v)}" class="${v === value ? 'on' : ''}" aria-checked="${v === value}">${esc(l)}</button>`).join('')}</div><input type="hidden" name="${esc(name)}" value="${esc(value)}">`;
  B.affix = (inputHtml, { pre, suf } = {}) => `<div class="affix">${pre ? `<span class="pre">${esc(pre)}</span>` : ''}${inputHtml.replace('class="input', `class="input${suf ? ' has-suf' : ''}`)}${suf ? `<span class="suf">${esc(suf)}</span>` : ''}</div>`;

  /* Taxa com unidade clicável: "% a.m." → "% a.a." → "% a.p." (ao período das parcelas, quando há periodicidade) → volta.
     B.rateMonthly devolve sempre a taxa mensal (fração). periodMonths (opcional): função que devolve os meses de cada período, ou null quando não há período. */
  B.rateUnit = (input, periodMonths) => {
    const suf = input.closest('.affix') && input.closest('.affix').querySelector('.suf'); if (!suf) return;
    input.dataset.unit = 'am'; input._pm = periodMonths || null;
    suf.style.pointerEvents = 'auto'; suf.classList.add('suf-btn'); suf.setAttribute('role', 'button'); suf.tabIndex = 0;
    suf.title = periodMonths ? 'Clique para alternar entre ao mês (a.m.), ao ano (a.a.) e ao período (a.p.)' : 'Clique para alternar entre ao mês (a.m.) e ao ano (a.a.)';
    const can = () => !!(input._pm && input._pm());
    if (periodMonths) { const fld = input.closest('.field'); if (fld && !fld.querySelector('.rate-hint')) { const h = document.createElement('div'); h.className = 'help rate-hint'; h.textContent = 'Toque na unidade (% a.m.) para trocar: a.m., a.a. ou a.p. (ao período das parcelas).'; fld.appendChild(h); } }
    const show = () => { suf.textContent = input.dataset.unit === 'aa' ? '% a.a.' : input.dataset.unit === 'ap' ? '% a.p.' : '% a.m.'; };
    const flip = () => { const u = input.dataset.unit; input.dataset.unit = u === 'am' ? 'aa' : u === 'aa' ? (can() ? 'ap' : 'am') : 'am'; show(); input.dispatchEvent(new Event('change', { bubbles: true })); };
    input.syncUnit = () => { if (input.dataset.unit === 'ap' && !can()) { input.dataset.unit = 'am'; show(); } };
    suf.onclick = flip; suf.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } };
  };
  B.rateMonthly = (input) => {
    const r = (B.mask.parse(input.value) || 0) / 100, u = input.dataset.unit;
    if (u === 'aa') return Math.pow(1 + r, 1 / 12) - 1;
    if (u === 'ap') { const k = (input._pm && input._pm()) || 1; return Math.pow(1 + r, 1 / k) - 1; }
    return r;
  };

  B.fieldError = (input, msg) => {
    const host = input.closest('.affix') || input;
    let e = host.parentElement.querySelector(':scope > .ferr');
    input.classList.toggle('bad', !!msg);
    if (!msg) { if (e) e.remove(); return; }
    if (!e) { e = document.createElement('div'); e.className = 'ferr'; host.insertAdjacentElement('afterend', e); }
    e.textContent = msg;
  };

  B.formInit = (root) => {
    /* liga cada rótulo ao seu campo (leitor de tela) quando o HTML não fez isso */
    let uid = B.__uid || 0;
    root.querySelectorAll('.field > label:not([for])').forEach((l) => {
      const c = l.parentElement.querySelector('input:not([type=hidden]):not([type=file]), select, textarea');
      if (!c || l.querySelector('input,select,textarea')) return;
      if (!c.id) c.id = 'f' + (++uid);
      l.setAttribute('for', c.id);
    });
    B.__uid = uid;
    root.querySelectorAll('[data-seg]').forEach((g) => {
      const hidden = g.nextElementSibling;
      g.querySelectorAll('button').forEach((b) => (b.onclick = () => {
        g.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
        hidden.value = b.dataset.v;
        hidden.dispatchEvent(new Event('input', { bubbles: true })); hidden.dispatchEvent(new Event('change', { bubbles: true }));
      }));
    });
    /* obrigatório: valida ao sair do campo e limpa ao corrigir */
    root.querySelectorAll('[data-req]').forEach((i) => {
      i.addEventListener('blur', () => B.fieldError(i, i.value.trim() ? '' : i.dataset.req || 'Campo obrigatório'));
      i.addEventListener('input', () => { if (i.value.trim()) B.fieldError(i, ''); });
    });
  };
  B.setSeg = (root, name, value) => { const g = root.querySelector(`[data-seg="${name}"]`); if (g) { const b = g.querySelector(`[data-v="${value}"]`); if (b) b.click(); } };
})();
