/* Lottus Invest: auxiliares de interface. Tudo é montado por DOM (textContent), nunca por HTML em texto: dado do servidor não vira HTML. */
import { icone as iconeSvg } from './icones.js?v=7748ce79a9';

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
/* Tabela que vira lista de cartões em telas estreitas (CSS .tbl-cartoes, até 640 px). Cada célula recebe o rótulo da coluna em data-label (mostrado pelo CSS)
   e os papéis ARIA explícitos de tabela, porque display:block nas células faz alguns leitores de tela perderem a semântica de tabela. Devolve a própria tabela. */
export function tabelaCartoes(t) {
  t.classList.add('tbl-cartoes'); t.setAttribute('role', 'table');
  const rotulos = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  for (const g of t.querySelectorAll('thead, tbody, tfoot')) g.setAttribute('role', 'rowgroup');
  for (const tr of t.querySelectorAll('tr')) {
    tr.setAttribute('role', 'row');
    [...tr.children].forEach((c, i) => {
      if (c.tagName === 'TH') c.setAttribute('role', c.getAttribute('scope') === 'row' ? 'rowheader' : 'columnheader');
      else { c.setAttribute('role', 'cell'); if (rotulos[i]) c.setAttribute('data-label', rotulos[i]); }
    });
  }
  return t;
}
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

/* Casco de autenticação (mesmo desenho de Partners, Wealth e Admin): painel da marca + coluna do cartão + rodapé.
   O rodapé fica DENTRO de .iv-page para ficar inerte quando o modal abre. O painel é decorativo (aria-hidden); abaixo de 900 px some e entra o logo pequeno.
   rodape: nó(s) extra(s) acima da linha fixa do rodapé (por exemplo, a frase do convite na tela Entrar). */
export const SUBTITULO = 'Consulte os seus investimentos.';
export function pagina(card, { rodape } = {}) {
  return h('div', { class: 'auth iv-page' },
    h('aside', { class: 'auth-side', 'aria-hidden': 'true' },
      h('img', { class: 'auth-logo', src: 'img/logo-creme.png', alt: '', width: '640', height: '168' }),
      h('div', { class: 'auth-side-copy' }, h('h2', null, BRAND), h('div', { class: 'auth-side-sub' }, SUBTITULO))),
    h('div', { class: 'auth-main' },
      h('div', { class: 'auth-logo-sm' }, brandLogo()),
      card,
      h('footer', { class: 'auth-foot' },
        rodape || null,
        h('span', { class: 'auth-foot-l' }, 'Lottus Invest'),
        link('iv-link', '#/termos', 'Termos e Privacidade'))));
}

/* cartão do casco: sem classe .card (sem fundo, borda ou sombra). Ordem: selo, h1 com foco programático, corpo (lead, .iv-msg, form, .iv-links).
   opcoes: { icone: nome do ícone do selo, largo: true para a Conta } */
export function cartaoX({ icone, largo } = {}, titulo, ...corpo) {
  return h('section', { class: 'auth-card iv-card' + (largo ? ' wide' : '') },
    icone ? h('div', { class: 'auth-badge' }, iconeSvg(icone)) : null,
    h('h1', { class: 'auth-title', tabindex: '-1' }, titulo), ...corpo);
}
export const cartao = (titulo, ...corpo) => cartaoX({}, titulo, ...corpo);
/* cartão com selo: cartaoI('mail', 'Título', ...corpo) */
export const cartaoI = (icone, titulo, ...corpo) => cartaoX({ icone }, titulo, ...corpo);

/* botão ou link de ação principal, com seta: o texto fica em .btn-t (é onde busy() e as contagens escrevem) */
export function conteudoSeta(rotulo) { return [h('span', { class: 'btn-t' }, rotulo), iconeSvg('arrow')]; }
export const btnSeta = (rotulo, attrs) => h('button', { class: 'btn lg block', ...(attrs || {}) }, ...conteudoSeta(rotulo));
export const linkSeta = (href, rotulo) => h('a', { class: 'btn lg block', href }, ...conteudoSeta(rotulo));
