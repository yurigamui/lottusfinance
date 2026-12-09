/* Lottus Invest: campos de formulário (adaptado de apps/sign/js/views/campo-senha.js, com classes iv-).
   A senha só vive no value do input: quem chama apaga depois do uso. Texto de erro só por textContent. */
import { h } from './ui.js?v=20261209c';

export function field({ id, label, type, autocomplete, help, value, maxlength, extra, readonly }) {
  const err = h('div', { class: 'ferr', id: id + '-err', role: 'alert', hidden: true });
  const helpEl = help ? h('div', { class: 'help', id: id + '-help' }, help) : null;
  const input = h('input', {
    class: 'input', id, name: id, type: type || 'text', autocomplete, value: value || '', maxlength, readonly: !!readonly,
    autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': help ? id + '-help' : null,
  });
  return { id, input, err, helpEl, base: help ? id + '-help' : '', label, extra };
}

export function fieldNode(f, inner) {
  return h('div', { class: 'field' }, h('label', { for: f.id }, f.label), inner || f.input, f.helpEl, f.err, f.extra);
}

/* mostra ou limpa o erro do campo: aria-invalid e aria-describedby só enquanto há erro */
export function setErr(f, msg) {
  f.err.hidden = !msg;
  f.err.textContent = msg || '';
  if (msg) { f.input.setAttribute('aria-invalid', 'true'); f.input.setAttribute('aria-describedby', (f.base ? f.base + ' ' : '') + f.err.id); } else {
    f.input.removeAttribute('aria-invalid');
    if (f.base) f.input.setAttribute('aria-describedby', f.base); else f.input.removeAttribute('aria-describedby');
  }
  return !!msg;
}

export function textField(o) { const f = field(o); f.node = fieldNode(f); return f; }

/* senha com botão Mostrar/Ocultar (aria-pressed, alvo de 44 px) */
export function pwField(id, label, autocomplete, help, extra) {
  const f = field({ id, label, type: 'password', autocomplete, help, extra });
  const btn = h('button', { class: 'iv-toggle', type: 'button', 'aria-controls': id, 'aria-pressed': 'false' }, 'Mostrar');
  btn.addEventListener('click', () => {
    const show = f.input.type === 'password';
    f.input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Ocultar' : 'Mostrar';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
  f.node = fieldNode(f, h('div', { class: 'iv-pw' }, f.input, btn));
  f.toggle = btn;
  return f;
}

/* botão ocupado: aria-busy sem desabilitar (o foco do teclado fica; o clique repetido é barrado por quem chama) */
export function busy(btn, on, label) {
  if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  if (label) btn.textContent = label;
}

/* região de mensagens: a única com anúncio automático (alerta e status criados vazios, antes do conteúdo) */
export function makeMsgs() {
  return { flash: h('div', { class: 'iv-msg', role: 'status' }), err: h('div', { class: 'iv-msg', role: 'alert' }) };
}
export const alertBox = (kind, ...kids) => h('div', { class: 'iv-alert row ' + kind }, ...kids);
