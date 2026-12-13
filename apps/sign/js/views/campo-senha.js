/* Campos de formulário e de senha compartilhados (Entrar, Nova senha da 1.2 e Segurança da 1.6). Extraído de entrar.js e senha.js: nada duplicado.
   A senha nunca é guardada aqui: só vive no value do input e é apagada por quem chama (limpar). */
import { h, icon, ICON, setKids, mount } from '../lib/ui.js?v=20261211a';
import { passwordMissing, LIMITS } from '../lib/fmt.js?v=20261211a';

export function field({ id, label, type, autocomplete, help, value, maxlength, extra, inputmode, pattern }) {
  const err = h('div', { class: 'ferr', id: id + '-err', hidden: true });
  const helpEl = help ? h('div', { class: 'help', id: id + '-help' }, help) : null;
  const input = h('input', {
    class: 'input', id, name: id, type: type || 'text', autocomplete, value: value || '', maxlength, inputmode, pattern,
    autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': help ? id + '-help' : null,
  });
  return { id, input, err, helpEl, base: help ? id + '-help' : '', label, extra };
}
export function fieldNode(f, inner) {
  return h('div', { class: 'field' }, h('label', { for: f.id }, f.label), inner || f.input, f.helpEl, f.err, f.extra);
}

/* AL-01: página das telas sem sessão no modelo .auth do Wealth (painel escuro à esquerda, cartão à direita; no celular só o logo pequeno).
   Devolve { card, foot }: o chamador troca os filhos de card e de foot. O painel é decorativo (aria-hidden): o texto é operacional e não promete validade jurídica (AL-14). */
export function authPage(root, { wide = false } = {}) {
  const card = h('section', { class: 'auth-card' + (wide ? ' wide' : '') });
  const foot = h('div', { class: 'auth-foot' });
  mount(root, h('div', { class: 'auth' },
    h('div', { class: 'auth-side', 'aria-hidden': 'true' },
      h('div', { class: 'auth-logo' }), h('div', { class: 'auth-blob' }),
      h('div', { class: 'auth-side-copy' }, h('h2', null, 'Seus documentos, enviados e acompanhados.'), h('p', null, 'Envie documentos para assinatura e veja o andamento de cada um em um só lugar.'))),
    h('div', { class: 'auth-main' }, h('div', { class: 'auth-logo-sm', role: 'img', 'aria-label': 'Lottus' }), card, foot)));
  return { card, foot };
}
/* título da tela sem sessão (h1 recebe o foco ao trocar de tela) */
export const authTitle = (text) => h('h1', { class: 'auth-title', tabindex: '-1' }, text);
export function setErr(f, msg) {
  f.err.hidden = !msg;
  f.err.textContent = msg || '';
  if (msg) { f.input.setAttribute('aria-invalid', 'true'); f.input.setAttribute('aria-describedby', (f.base ? f.base + ' ' : '') + f.err.id); } else {
    f.input.removeAttribute('aria-invalid');
    if (f.base) f.input.setAttribute('aria-describedby', f.base); else f.input.removeAttribute('aria-describedby');
  }
  return !!msg;
}
/* AL-04: campo de senha no modelo .input-ico (cadeado à esquerda, olho .pw-toggle à direita, 44x44). rot: [mostrar, ocultar] (aria-label do olho; padrão "Mostrar senha"/"Ocultar senha"). */
export function pwField(id, label, autocomplete, help, extra, rot) {
  const f = field({ id, label, type: 'password', autocomplete, help, extra });
  const [mostrar, ocultar] = rot || ['Mostrar senha', 'Ocultar senha'];
  const btn = h('button', { class: 'pw-toggle', type: 'button', 'aria-controls': id, 'aria-pressed': 'false', 'aria-label': mostrar }, icon(ICON.olho, 'ico'));
  btn.addEventListener('click', () => {
    const show = f.input.type === 'password';
    f.input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-label', show ? ocultar : mostrar);
    setKids(btn, icon(show ? ICON.olhoRiscado : ICON.olho, 'ico'));
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  });
  f.node = fieldNode(f, h('div', { class: 'input-ico' }, icon(ICON.cadeado, 'ico'), f.input, btn));
  f.toggle = btn;
  return f;
}
/* o.ico: caminho de ICON; coloca o ícone dentro do campo (.input-ico) */
export function textField(o) { const f = field(o); f.node = fieldNode(f, o.ico ? h('div', { class: 'input-ico' }, icon(o.ico, 'ico'), f.input) : null); return f; }

/* 0 Fraca, 1 Média, 2 Forte (o mínimo de 10 caracteres é validado à parte; o servidor decide) */
export const nivel = (v) => {
  const c = [/[a-z]/, /[A-Z]/, /\d/, /\W|_/].filter((r) => r.test(v)).length;
  return v.length < LIMITS.passwordMin ? 0 : v.length >= 14 && c > 2 ? 2 : v.length >= 12 || c > 2 ? 1 : 0;
};
const FORCA = ['Fraca', 'Média', 'Forte'];
const ROT = ['Mostrar senha', 'Ocultar senha'];

/* Par "Nova senha" + "Confirmar nova senha" com contador, medidor e confirmação (1.2 e 1.6). */
export function novasSenhas({ idNova = 'nova', idConf = 'confirma', labelNova = 'Nova senha', labelConf = 'Confirmar nova senha', onInput } = {}) {
  const st = { tentou: false };
  const faltam = h('div', { class: 'sg-count', 'aria-live': 'polite' });
  const forca = h('div', { class: 'sg-meter', hidden: true }, h('span', { class: 'bars', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span'));
  const pw = pwField(idNova, labelNova, 'new-password', 'Mínimo de 10 caracteres.', h('div', null, faltam, forca), ROT);
  const cf = pwField(idConf, labelConf, 'new-password', null, null, ROT);
  const atualizar = () => {
    const v = pw.input.value; const c = cf.input.value; const n = passwordMissing(v); const f = nivel(v);
    faltam.textContent = (v || st.tentou) && n ? (n === 1 ? 'Falta 1 caractere' : `Faltam ${n} caracteres`) : '';
    forca.hidden = !v; forca.dataset.n = f + 1; forca.lastChild.textContent = 'Força da senha: ' + FORCA[f];
    return setErr(cf, (c || st.tentou) && v !== c && (st.tentou || c.length >= v.length) ? 'As senhas não são iguais.' : '');
  };
  pw.input.addEventListener('input', () => { setErr(pw, ''); atualizar(); if (onInput) onInput(); });
  cf.input.addEventListener('input', () => { atualizar(); if (onInput) onInput(); });
  return {
    pw, cf, nodes: [pw.node, cf.node],
    /* valida no envio; devolve o campo que deve receber o foco ou null */
    validar() { st.tentou = true; const dif = atualizar(); const falta = passwordMissing(pw.input.value); return falta ? pw.input : dif ? cf.input : null; },
    /* apaga as senhas do DOM (depois do uso) */
    limpar() { pw.input.value = ''; cf.input.value = ''; st.tentou = false; setErr(pw, ''); atualizar(); },
  };
}
