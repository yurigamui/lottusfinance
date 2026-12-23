/* Lottus Invest: campos de formulário (adaptado de apps/sign/js/views/campo-senha.js, com classes iv-).
   A senha só vive no value do input: quem chama apaga depois do uso. Texto de erro só por textContent. */
import { h, setKids } from './ui.js?v=b11646b22e';
import { icone as iconeSvg } from './icones.js?v=b11646b22e';

export function field({ id, label, type, autocomplete, help, value, maxlength, extra, readonly, inputmode, pattern, icone, cls }) {
  const err = h('div', { class: 'ferr', id: id + '-err', role: 'alert', hidden: true });
  const helpEl = help ? h('div', { class: 'help', id: id + '-help' }, help) : null;
  const input = h('input', {
    class: 'input' + (cls ? ' ' + cls : ''), id, name: id, type: type || 'text', autocomplete, value: value || '', maxlength, readonly: !!readonly,
    autocapitalize: 'off', spellcheck: 'false', inputmode, pattern, 'aria-describedby': help ? id + '-help' : null,
  });
  return { id, input, err, helpEl, base: help ? id + '-help' : '', label, extra, icone };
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

/* com ícone: o campo ganha o selo à esquerda (decorativo); sem ícone, o campo simples */
const comIcone = (f, ...mais) => (f.icone ? h('div', { class: 'input-ico' }, iconeSvg(f.icone), f.input, ...mais) : (mais.length ? h('div', { class: 'input-ico' }, f.input, ...mais) : null));
export function textField(o) { const f = field(o); f.node = fieldNode(f, comIcone(f)); return f; }

/* senha com botão Mostrar/Ocultar: ícone de olho + texto só para leitor de tela; aria-pressed; alvo de 44 px. Sem aria-label (o nome vem do texto) */
export function pwField(id, label, autocomplete, help, extra, maxlength) {
  const f = field({ id, label, type: 'password', autocomplete, help, extra, maxlength, icone: 'lock' });
  const txt = h('span', { class: 'sr-only' }, 'Mostrar');
  const btn = h('button', { class: 'iv-toggle pw-toggle', type: 'button', 'aria-controls': id, 'aria-pressed': 'false' }, iconeSvg('eye'), txt);
  btn.addEventListener('click', () => {
    const show = f.input.type === 'password';
    f.input.type = show ? 'text' : 'password';
    txt.textContent = show ? 'Ocultar' : 'Mostrar';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
  f.node = fieldNode(f, comIcone(f, btn));
  f.toggle = btn;
  return f;
}

/* troca só o texto do botão (o span .btn-t, quando existe), sem apagar o ícone */
export function rotulo(btn, texto) {
  const t = btn.querySelector('.btn-t');
  if (t) t.textContent = texto; else btn.textContent = texto;
}

/* botão ocupado: aria-busy sem desabilitar (o foco do teclado fica; o clique repetido é barrado por quem chama) */
export function busy(btn, on, label) {
  if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  if (label) rotulo(btn, label);
}

/* região de mensagens: a única com anúncio automático (alerta e status criados vazios, antes do conteúdo) */
export function makeMsgs() {
  return { flash: h('div', { class: 'iv-msg', role: 'status' }), err: h('div', { class: 'iv-msg', role: 'alert' }) };
}
export const alertBox = (kind, ...kids) => h('div', { class: 'iv-alert row ' + kind }, ...kids);

/* mensagens: só uma por vez (a mais recente); o erro vai à região role=alert e o resto à role=status */
export const showOk = (m, text) => { setKids(m.err); setKids(m.flash, alertBox('ok', h('span', null, text))); };
export function showErr(m, text, retry) {
  const kids = [h('span', null, text)];
  if (retry) kids.push(h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo'));
  setKids(m.flash);
  setKids(m.err, alertBox('err', ...kids));
}
export const clearMsgs = (m) => { setKids(m.err); setKids(m.flash); };

/* o teclado virtual não pode cobrir o campo nem o botão: o controle com foco rola para o meio da área visível.
   Só por teclado (:focus-visible) ou em campo de texto: rolar no mousedown de um botão move o alvo e o clique se perde. */
export const keepVisible = (el) => el.addEventListener('focus', () => {
  try { if (el.tagName === 'INPUT' && el.type !== 'checkbox' || el.matches(':focus-visible')) el.scrollIntoView({ block: 'center' }); } catch (e) { /* sem rolagem */ }
});
