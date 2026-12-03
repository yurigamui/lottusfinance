/* Seção 1.6: etapa "Código de verificação" (aal2). Usada no Entrar, na Nova senha (recuperação) e quando uma sessão aal1 com MFA ativo tenta abrir o app.
   Carregada por import() só quando a etapa aparece. O código nunca vai a storage, URL nem console e é apagado do campo depois do uso. */
import { h, setKids, setTitle, focusEl } from '../lib/ui.js?v=20261203b';
import { classify } from '../lib/api.js?v=20261203b';
import { textField, setErr } from './campo-senha.js?v=20261203b';
import { alertBox, busy } from './entrar.js?v=20261203b';
import { suporte } from './perfil-form.js?v=20261203b';

export const TXT = {
  curto: 'Digite os 6 números do aplicativo.',
  errado: 'Código incorreto ou vencido. Confira a hora do celular e tente de novo.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
};
const MAX_ERROS = 5;
const BLOQUEIO_S = 30;

/* Campo de código de 6 dígitos (só números). Compartilhado com o assistente de ativação e o modal de desativação. */
export function campoCodigo(id, label) {
  const f = textField({ id, label, autocomplete: 'one-time-code', maxlength: 14, inputmode: 'numeric', pattern: '[0-9]*' });
  /* B2 do ciclo 2: maxlength 14 (não 6) deixa "123 456" por insertText/autofill/IME chegar inteiro; o filtro abaixo reduz a 6 dígitos. M1 do verificador: o maxlength corta "123 456" colado em "123 45" ANTES do filtro; na colagem pegamos só os dígitos do texto inteiro */
  f.input.addEventListener('paste', (ev) => {
    const t = ev.clipboardData ? ev.clipboardData.getData('text') : '';
    if (!t) return;
    ev.preventDefault();
    f.input.value = t.replace(/\D/g, '').slice(0, 6);
    f.input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  f.input.addEventListener('input', () => { const v = f.input.value.replace(/\D/g, '').slice(0, 6); if (v !== f.input.value) f.input.value = v; if (f.err.textContent) setErr(f, ''); });
  return f;
}
export const codigoOk = (v) => /^\d{6}$/.test(v);

/* o: { title, lead, onOk(), alt: { label, run() } } */
export function etapaCodigo(card, ctx, o) {
  const st = { dead: false, factor: null, erros: 0, ocupado: false, t: null };
  const title = o.title || 'Código de verificação';
  const msg = h('div', { class: 'sg-msg', 'aria-live': 'polite', tabindex: '-1' });
  const dizer = (kind, txt, focar) => { setKids(msg, txt && alertBox(kind, txt)); if (txt && focar) focusEl(msg); };
  const titulo = h('h1', { tabindex: '-1' }, title);
  const ajuda = h('div', { class: 'sg-links' }, h('button', { class: 'sg-link', type: 'button', onclick: () => o.alt.run() }, o.alt.label), suporte(ctx.cfg, 'Perdi o aplicativo de verificação em duas etapas', 'Preciso de ajuda'));

  async function carregar() {
    setTitle(title);
    setKids(card, titulo, h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' }));
    focusEl(titulo);
    const r = await ctx.api.mfaFactors();
    if (st.dead) return;
    const f = !r.error && r.all.find((x) => x.factor_type === 'totp' && x.status === 'verified');
    if (!f) {
      const k = r.error ? classify(r.error) : 'geral';
      const retry = h('button', { class: 'btn secondary lg block', type: 'button', onclick: carregar }, 'Tentar de novo');
      setKids(card, titulo, alertBox('err', k === 'rede' ? TXT.rede : TXT.geral), retry, ajuda);
      return;
    }
    st.factor = f.id;
    desenhar();
  }

  function desenhar() {
    const cod = campoCodigo('codigo', 'Código de 6 dígitos');
    const btn = h('button', { class: 'btn lg block', type: 'submit' }, 'Verificar');
    const form = h('form', { class: 'sg-form', novalidate: true, 'aria-label': title }, cod.node, msg, btn);
    const bloquear = () => {
      let n = BLOQUEIO_S;
      btn.disabled = true; btn.textContent = `Tente de novo em ${n} s`;
      st.t = setInterval(() => { n -= 1; if (n <= 0) { clearInterval(st.t); btn.disabled = false; btn.textContent = 'Verificar'; st.erros = 0; } else btn.textContent = `Tente de novo em ${n} s`; }, 1000);
    };
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (st.ocupado || btn.disabled) return;
      const v = cod.input.value;
      if (!codigoOk(v)) { dizer('err', ''); setErr(cod, TXT.curto); focusEl(cod.input); return; }
      setErr(cod, ''); dizer('err', '');
      st.ocupado = true; busy(btn, true, 'Verificando…');
      const { error } = await ctx.api.mfaVerify(st.factor, v);
      st.ocupado = false;
      if (st.dead) return;
      busy(btn, false, 'Verificar');
      if (!error) { cod.input.value = ''; o.onOk(); return; }
      cod.input.value = '';
      const k = classify(error);
      if (k === 'codigo') {
        st.erros += 1; setErr(cod, TXT.errado); focusEl(cod.input);
        if (st.erros >= MAX_ERROS) bloquear();
        return;
      }
      if (k === 'sessao') { await ctx.api.dropSession(); ctx.go('#/entrar', true); return; }
      dizer('err', k === 'limite' ? TXT.limite : k === 'rede' ? TXT.rede : TXT.geral, true); /* AC-R8: o foco vai para a mensagem, não para o body */
    });
    setKids(card, titulo, h('p', { class: 'sg-lead' }, o.lead || 'Abra o aplicativo autenticador e digite o código de 6 números.'), form, ajuda);
    focusEl(titulo);
  }
  carregar();
  return () => { st.dead = true; clearInterval(st.t); };
}
