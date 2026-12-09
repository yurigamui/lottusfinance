/* Lottus Invest: auxiliares de interface. Tudo é montado por DOM (textContent), nunca por HTML em texto: dado do servidor não vira HTML. */
export const BRAND = 'Lottus Invest';

/* h('div', { class: 'x', onclick: fn, hidden: true }, 'texto', outroNo) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function kids(children) {
  const out = [];
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    out.push(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return out;
}
function append(el, children) { el.append(...kids(children)); }

/* troca os filhos ignorando null, undefined e false (o replaceChildren nativo escreveria "null") */
export function setKids(el, ...children) { el.replaceChildren(...kids(children)); return el; }
export function mount(root, ...nodes) { setKids(root, ...nodes); }

export function spinner() { return h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' }); }

export function setTitle(t) { document.title = t ? t + ' · ' + BRAND : BRAND; }

export function focusEl(el) {
  if (!el) return;
  if (!el.matches('input,button,a,select,textarea,[tabindex]')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: false });
}
export function focusH1(root) { focusEl((root || document).querySelector('h1')); }

/* Link externo: só http(s). Qualquer outra coisa (javascript:, data:) vira ''. Vazio não vira a URL da própria página. */
export function safeUrl(u) {
  if (u == null || String(u).trim() === '') return '';
  try {
    const x = new URL(String(u), location.href);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch (e) { return ''; }
}

export function safeStore(kind) {
  const s = (() => { try { return window[kind]; } catch (e) { return null; } })();
  return {
    get(k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } },
    set(k, v) { try { if (s) s.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
    del(k) { try { if (s) s.removeItem(k); } catch (e) { /* sem armazenamento */ } },
  };
}

/* marca: PNG oficial, claro ou escuro pelo tema do sistema (nunca o nome em texto) */
export function brandLogo() {
  return h('picture', null,
    h('source', { media: '(prefers-color-scheme: dark)', srcset: 'img/logo-creme.png' }),
    h('img', { src: 'img/logo-rosa.png', alt: 'Lottus', width: '640', height: '168' }));
}

/* Link interno (#/...) que respeita Ctrl/Cmd/botão do meio: o href é a navegação; sem onclick */
export const link = (cls, href, texto) => h('a', { class: cls, href }, texto);

/* moldura de toda tela: marca + cartão + rodapé. single = sem painel lateral (480 px). */
export function pagina(card, { single } = {}) {
  return h('div', { class: 'iv-page' + (single ? ' iv-single' : '') },
    h('div', { class: 'iv-side' }, h('div', { class: 'iv-brand' }, brandLogo())),
    h('div', { class: 'iv-main' }, card, h('footer', { class: 'iv-foot' }, link('iv-link', '#/termos', 'Termos e Privacidade'))));
}

/* cartão: h1 com foco programático, corpo e ações */
export function cartao(titulo, ...corpo) {
  return h('section', { class: 'card iv-card' }, h('h1', { tabindex: '-1' }, titulo), ...corpo);
}
