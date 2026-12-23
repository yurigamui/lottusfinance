/* Seção 1.5: Recuperar senha. Quem esqueceu a senha pede um link por e-mail (resetPasswordForEmail, cliente anônimo).
   Resposta única: e-mail existente, inexistente ou não confirmado levam à mesma tela "Verifique seu e-mail" (a tela nem repete o e-mail digitado).
   Só rede, limite e erro do servidor mostram erro. 60 s entre envios e 3 por hora por navegador (lib/reenvio.js, chave própria); trava de 3 s por carga.
   Tudo o que vem do Auth entra por nó de texto (textContent). Nada é registrado em console. */
import { h, mount, setTitle, focusEl, focusH1, pagina, cartao, cartaoI, btnSeta, link } from '../lib/ui.js?v=b11646b22e';
import { normEmail, isEmail, LIMITS } from '../lib/fmt.js?v=b11646b22e';
import { setErr, textField, busy, rotulo, makeMsgs, showErr, clearMsgs, keepVisible } from '../lib/campos.js?v=b11646b22e';
import { criarReenvio, restanteMs, atingiuLimite, registrarEnvio, KEY_RECUPERAR, TXT as RT } from '../lib/reenvio.js?v=b11646b22e';

const T = {
  rede: RT.rede,
  geral: RT.geral,
  servidor: RT.servidor,
  limite: RT.limite,
  limiteHora: RT.limiteReenvio,
  emailVazio: 'Informe seu e-mail.',
  emailRuim: 'Confira o e-mail digitado.',
  storage: 'Seu navegador está bloqueando o armazenamento. Os limites de reenvio valem só enquanto esta página estiver aberta.',
};
const TRAVA_MS = 3000; /* só UX: a defesa real é o limite do Auth */
let travaAte = 0; /* por carga da página */
const aguarde = (s) => `Você já pediu um link agora há pouco. Aguarde ${s} s para pedir de novo.`;

export const recuperar = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let timer = null; let reenvio = null;
    const clean = () => { if (timer) clearInterval(timer); timer = null; if (reenvio) reenvio.stop(); reenvio = null; };
    const show = (doc, card) => {
      if (dead) return;
      clean();
      setTitle(doc);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };

    /* ---------- "Verifique seu e-mail": idêntica para qualquer e-mail válido ---------- */
    function verifique(email) {
      const m = makeMsgs();
      const r = criarReenvio({ api: ctx.api, m, getEmail: () => email, chave: KEY_RECUPERAR, enviar: ctx.api.pedirRecuperacao, tentarDeNovo: true });
      show('Verifique seu e-mail', cartaoI('mail', 'Verifique seu e-mail',
        h('p', { class: 'iv-lead' }, 'Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por tempo limitado.'),
        h('div', { class: 'iv-actions' }, r.btn, link('btn lg block', '#/entrar', 'Voltar a entrar'),
          h('button', { class: 'iv-link iv-center', type: 'button', onclick: () => formulario() }, 'Usar outro e-mail')),
        m.flash, m.err));
      reenvio = r;
      r.esperar(); /* o pedido acabou de sair: 60 s de espera */
    }

    /* ---------- formulário ---------- */
    function formulario() {
      const m = makeMsgs();
      const completo = h('p', { class: 'iv-emailfull', 'aria-hidden': 'true', hidden: true });
      const fEmail = textField({ id: 'email', label: 'E-mail', type: 'email', autocomplete: 'username', inputmode: 'email', icone: 'mail', maxlength: LIMITS.email, extra: completo });
      fEmail.input.addEventListener('input', () => {
        const v = fEmail.input.value; completo.textContent = v.length > 28 ? v : ''; completo.hidden = v.length <= 28;
        if (fEmail.err.textContent) setErr(fEmail, '');
      });
      const submit = btnSeta('Enviar link', { type: 'submit' });
      [fEmail.input, submit].forEach(keepVisible);
      let enviando = false; let travado = false;

      /* trava de 3 s depois de cada tentativa que saiu daqui; sem aria-live por segundo, anuncia só ao liberar */
      const travar = () => {
        travado = true; submit.setAttribute('aria-disabled', 'true');
        const tick = () => {
          const s = Math.ceil((travaAte - Date.now()) / 1000);
          if (s > 0) { rotulo(submit, `Tente em ${s} s`); return; }
          clearInterval(timer); timer = null; travado = false;
          submit.removeAttribute('aria-disabled'); rotulo(submit, 'Enviar link');
        };
        tick();
        if (travado) timer = setInterval(tick, 1000);
      };

      const run = async () => {
        if (enviando || travado) return; /* clique duplo e Enter repetido não enviam duas vezes */
        clearMsgs(m);
        const e = normEmail(fEmail.input.value);
        if (setErr(fEmail, !e ? T.emailVazio : isEmail(e) ? '' : T.emailRuim)) { focusEl(fEmail.input); return; } /* inválido: sem chamada */
        if (atingiuLimite(KEY_RECUPERAR)) { showErr(m, T.limiteHora); return; }
        const rest = restanteMs(KEY_RECUPERAR);
        if (rest > 0) { showErr(m, aguarde(Math.ceil(rest / 1000))); return; }
        enviando = true; busy(submit, true, 'Enviando…');
        const r = await ctx.api.pedirRecuperacao(e);
        enviando = false; busy(submit, false, 'Enviar link');
        if (dead) return;
        if (r.kind !== 'rede' && r.kind !== 'servidor') registrarEnvio(KEY_RECUPERAR); /* falha de rede/500 não consome tentativa */
        if (r.kind === 'ok') { fEmail.input.value = ''; verifique(e); return; }
        const retry = r.kind === 'rede' || r.kind === 'servidor';
        showErr(m, r.kind === 'rede' ? T.rede : r.kind === 'servidor' ? T.servidor : r.kind === 'limite' ? T.limite : T.geral, retry ? run : null); /* mantém o e-mail digitado */
        if (!retry) { travaAte = Date.now() + TRAVA_MS; travar(); } /* A1 (1.5): após falha de rede/500 "Tentar de novo" age na hora (nada foi consumido); a trava de 3 s vale para os demais erros */
      };

      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Recuperar senha' }, m.flash, fEmail.node, m.err, submit);
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
      show('Recuperar senha', cartaoI('mail', 'Recuperar senha',
        h('p', { class: 'iv-lead' }, 'Informe o e-mail da sua conta. Se ele puder ser usado, enviamos um link para criar uma nova senha.'),
        !ctx.api.armazenamentoOk() ? h('p', { class: 'iv-alert warn', role: 'status' }, T.storage) : null,
        form,
        h('div', { class: 'iv-links' }, link('iv-link', '#/entrar', 'Voltar a entrar'))));
      if (travaAte > Date.now()) travar();
    }

    formulario();
    return () => { dead = true; clean(); };
  },
};
