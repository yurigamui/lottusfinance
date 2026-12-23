/* Seção 1.3: passo do código de verificação (MFA opcional, aplicativo autenticador). Só aparece quando o usuário tem um fator TOTP verificado
   e a sessão ainda está em aal1. Usa mfa.challengeAndVerify. O código só existe no campo: nunca em storage, URL ou console, e é apagado depois do uso. */
import { h, focusEl, cartaoI, btnSeta, mount, setTitle, focusH1, pagina } from '../lib/ui.js?v=b11646b22e';
import { setErr, textField, busy, makeMsgs, showErr, clearMsgs, keepVisible } from '../lib/campos.js?v=b11646b22e';

const T = {
  curto: 'Digite o código de 6 dígitos.',
  errado: 'Código incorreto. Confira e tente de novo.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo, ou use Esqueci minha senha.',
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
};

const LIMITE_REC = 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';

/* o: { api, onOk(), onOutro(), recuperacao }. Devolve { card, stop() }.
   recuperacao (seção 1.5): o código confirma a sessão temporária da recuperação de senha; a saída é "Cancelar" e o texto do limite não manda "usar Esqueci minha senha". */
export function cartaoCodigo({ api, onOk, onOutro, recuperacao }) {
  let ocupado = false; let morto = false; let factor = null;
  const m = makeMsgs();
  /* maxlength 14 (não 6): "123 456" colado ou preenchido pelo teclado chega inteiro; o filtro reduz a 6 dígitos */
  const cod = textField({ id: 'codigo', label: 'Código de 6 dígitos', autocomplete: 'one-time-code', cls: 'input-code', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 14 });
  cod.input.addEventListener('paste', (ev) => {
    const t = ev.clipboardData ? ev.clipboardData.getData('text') : '';
    if (!t) return;
    ev.preventDefault();
    cod.input.value = t.replace(/\D/g, '').slice(0, 6);
    cod.input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  cod.input.addEventListener('input', () => {
    const v = cod.input.value.replace(/\D/g, '').slice(0, 6);
    if (v !== cod.input.value) cod.input.value = v;
    if (cod.err.textContent) setErr(cod, '');
  });
  const btn = btnSeta('Confirmar', { type: 'submit' });
  [cod.input, btn].forEach(keepVisible);

  const run = async () => {
    if (ocupado) return;
    clearMsgs(m);
    const v = cod.input.value;
    if (!/^\d{6}$/.test(v)) { setErr(cod, T.curto); focusEl(cod.input); return; }
    setErr(cod, '');
    ocupado = true; busy(btn, true, 'Confirmando…');
    if (!factor) factor = await api.mfaFatorId();
    const r = factor ? await api.mfaVerify(factor, v) : { kind: 'geral' };
    ocupado = false; busy(btn, false, 'Confirmar');
    if (morto) return;
    if (r.kind === 'ok') { cod.input.value = ''; onOk(); return; }
    if (r.kind === 'rede') { showErr(m, T.rede, run); return; } /* mantém o código digitado */
    cod.input.value = '';
    if (r.kind === 'codigo') { setErr(cod, T.errado); focusEl(cod.input); return; }
    showErr(m, r.kind === 'limite' ? (recuperacao ? LIMITE_REC : T.limite) : T.geral);
    focusEl(cod.input);
  };
  const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Código de verificação' }, cod.node, m.err, btn);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
  const card = cartaoI('controle', 'Código de verificação',
    h('p', { class: 'iv-lead' }, 'Digite o código de 6 dígitos do seu aplicativo autenticador.'),
    m.flash, form,
    h('div', { class: 'iv-links' }, h('button', { class: 'iv-link', type: 'button', onclick: () => onOutro() }, recuperacao ? 'Cancelar' : 'Usar outro e-mail')));
  return { card, stop: () => { morto = true; } };
}

/* Passo do código a pedido do servidor (I-024): uma RPC respondeu 'mfa_required' (sessão aal1 de quem tem fator verificado).
   Ocupa a tela, pede o código e, no sucesso (sessão aal2), chama onOk() para a tela repetir a chamada que falhou. "Usar outro e-mail" encerra a sessão local.
   Devolve { stop() } (a tela chama no cleanup). */
export function mostrarCodigo(ctx, { onOk }) {
  const c = cartaoCodigo({ api: ctx.api, onOk, onOutro: () => ctx.sair() });
  setTitle('Código de verificação');
  mount(ctx.root, pagina(c.card));
  focusH1(ctx.root);
  return c;
}

/* Guarda da casca (2.3): invest_me respondeu mfa_required ao abrir uma rota privada. Mostra o passo do código e, no sucesso, refaz a rota. */
export const codigoPasso = {
  render(ctx) {
    const c = mostrarCodigo(ctx, { onOk: () => ctx.replace(ctx.route) });
    return () => c.stop();
  },
};
