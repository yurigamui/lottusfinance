/* Seção 1.3: Entrar. E-mail e senha (signInWithPassword), com o passo opcional do código MFA e o estado "Confirme seu e-mail".
   Estados: verificando sessão (no roteador), formulário, enviando, erros (credenciais, limite, rede, genérico), e-mail não confirmado, código, avisos do topo,
   armazenamento bloqueado. E-mail inexistente e senha errada têm a mesma tela. A senha só existe no campo e no corpo da chamada: apagada depois de erro e de sucesso.
   Tudo o que vem do servidor ou do Auth entra por nó de texto (textContent). */
import { h, mount, setTitle, focusEl, focusH1, pagina, cartao, cartaoI, btnSeta, link } from '../lib/ui.js?v=b11646b22e';
import { getToken } from '../lib/token.js?v=b11646b22e';
import { peekConvite } from '../lib/convite-dados.js?v=b11646b22e';
import { normEmail, isEmail, LIMITS } from '../lib/fmt.js?v=b11646b22e';
import { setErr, pwField, textField, busy, rotulo, makeMsgs, alertBox, showOk, showErr, clearMsgs, keepVisible } from '../lib/campos.js?v=b11646b22e';
import { takeAviso, takeNaoConfirmado } from '../lib/aviso.js?v=b11646b22e';
import { criarReenvio, restanteMs, TXT as RT } from '../lib/reenvio.js?v=b11646b22e';
import { cartaoCodigo } from './codigo.js?v=b11646b22e';

const T = {
  login: 'E-mail ou senha incorretos.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo, ou use Esqueci minha senha.',
  rede: RT.rede,
  geral: RT.geral,
  emailVazio: 'Informe seu e-mail.',
  emailRuim: 'Confira o e-mail digitado.',
  senhaVazia: 'Informe a senha.',
  liberado: 'Você já pode tentar de novo.',
  storage: 'Seu navegador está bloqueando o armazenamento. Ative cookies e dados do site para entrar.',
};
const ESPERA_FALHAS_S = 3; /* só UX: a defesa contra força bruta é do Auth (por IP) */
const FALHAS_ATE_TRAVAR = 3;
let falhas = 0; /* falhas seguidas neste navegador (zera ao entrar) */

export const entrar = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let timer = null; let reenvio = null; let codigo = null;
    let aviso = takeAviso(); /* exibido uma vez: só no primeiro desenho do formulário */
    const clean = () => {
      if (timer) clearInterval(timer); timer = null;
      if (reenvio) reenvio.stop(); reenvio = null;
      if (codigo) codigo.stop(); codigo = null;
    };
    const show = (doc, card, rodape) => {
      if (dead) return;
      clean();
      setTitle(doc);
      mount(ctx.root, pagina(card, { rodape }));
      focusH1(ctx.root);
    };

    /* e-mail do convite na aba (só do que 1.1/1.2 já guardaram em memória; esta seção não chama RPC) */
    const tok = getToken();
    const hit = tok ? peekConvite(tok) : null;
    const emailConvite = hit && hit.status === 'ok' && isEmail(normEmail(hit.invite.email)) ? normEmail(hit.invite.email) : '';

    /* ---------- "Confirme seu e-mail" ---------- */
    function confirmar(email) {
      const m = makeMsgs();
      const r = criarReenvio({ api: ctx.api, m, getEmail: () => email });
      show('Confirme seu e-mail', cartaoI('mail', 'Confirme seu e-mail',
        h('p', { class: 'iv-lead' }, 'Confirme seu e-mail para continuar. Enviamos um link para ', h('strong', null, email), '.'),
        h('div', { class: 'iv-actions' }, r.btn,
          h('button', { class: 'iv-link iv-center', type: 'button', onclick: () => formulario({ email: '', focarEmail: true }) }, 'Usar outro e-mail')),
        m.flash, m.err));
      reenvio = r;
      r.esperar(restanteMs()); /* respeita um envio recente (por exemplo, o da criação da conta) */
    }

    /* ---------- passo do código (MFA) ---------- */
    function passoCodigo() {
      const c = cartaoCodigo({
        api: ctx.api,
        onOk: () => { if (!dead) ctx.afterLogin(); },
        onOutro: async () => { await ctx.api.signOutLocal(); if (!dead) formulario({ email: '', focarEmail: true }); },
      });
      show('Código de verificação', c.card);
      codigo = c;
    }

    /* ---------- formulário ---------- */
    function formulario({ email: preenchido, focarEmail } = {}) {
      const m = makeMsgs();
      const inicial = preenchido != null ? preenchido : emailConvite;
      /* e-mail longo não cabe no campo: o texto completo aparece abaixo, quebrando linha (só para quem enxerga; o campo já é lido pelo leitor de tela) */
      const completo = h('p', { class: 'iv-emailfull', 'aria-hidden': 'true', hidden: true });
      const mostrarCompleto = (v) => { completo.textContent = v.length > 28 ? v : ''; completo.hidden = v.length <= 28; };
      const fEmail = textField({ id: 'email', label: 'E-mail', type: 'email', autocomplete: 'username', inputmode: 'email', icone: 'mail', value: inicial, maxlength: LIMITS.email, extra: completo });
      fEmail.input.addEventListener('input', () => mostrarCompleto(fEmail.input.value));
      mostrarCompleto(inicial || '');
      const senha = pwField('senha', 'Senha', 'current-password');
      [fEmail, senha].forEach((f) => f.input.addEventListener('input', () => { if (f.err.textContent) setErr(f, ''); }));
      const submit = btnSeta('Entrar', { type: 'submit' });
      [fEmail.input, senha.input, senha.toggle, submit].forEach(keepVisible);
      let enviando = false; let travado = false;

      /* depois de 3 falhas seguidas, o botão espera 3 s a cada nova falha; sem aria-live por segundo, anuncia só ao liberar */
      const travar = () => {
        travado = true; submit.setAttribute('aria-disabled', 'true');
        const fim = Date.now() + ESPERA_FALHAS_S * 1000; /* pelo relógio, não pela contagem de ticks (abas em segundo plano atrasam timers) */
        const tick = () => {
          const s = Math.ceil((fim - Date.now()) / 1000);
          if (s > 0) { rotulo(submit, `Tente em ${s} s`); return; }
          clearInterval(timer); timer = null; travado = false;
          submit.removeAttribute('aria-disabled'); rotulo(submit, 'Entrar');
          showOk(m, T.liberado);
        };
        tick();
        timer = setInterval(tick, 1000);
      };

      const run = async () => {
        if (enviando || travado) return; /* clique duplo e Enter repetido não enviam duas vezes */
        clearMsgs(m);
        const e = fEmail.input.value.replace(/\s+/g, '').toLowerCase();
        const pw = senha.input.value;
        const ruins = [
          setErr(fEmail, !e ? T.emailVazio : isEmail(e) ? '' : T.emailRuim) ? fEmail : null,
          setErr(senha, pw ? '' : T.senhaVazia) ? senha : null,
        ];
        const primeiro = ruins.find(Boolean);
        if (primeiro) { focusEl(primeiro.input); return; }
        enviando = true; busy(submit, true, 'Entrando…');
        const r = await ctx.api.signIn(e, pw);
        if (dead) return;
        if (r.kind === 'ok') {
          senha.input.value = ''; falhas = 0;
          const nivel = await ctx.api.mfaNivel();
          enviando = false; busy(submit, false, 'Entrar');
          if (dead) return;
          if (ctx.api.mfaPendente(nivel)) { passoCodigo(); return; }
          ctx.afterLogin();
          return;
        }
        enviando = false; busy(submit, false, 'Entrar');
        if (r.kind === 'naoconfirmado') { senha.input.value = ''; confirmar(e); return; }
        if (r.kind === 'rede') { showErr(m, T.rede, run); return; } /* mantém e-mail e senha digitados */
        senha.input.value = '';
        showErr(m, r.kind === 'credenciais' ? T.login : r.kind === 'limite' ? T.limite : T.geral);
        focusEl(senha.input);
        falhas += 1;
        if (falhas >= FALHAS_ATE_TRAVAR) travar();
      };

      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Entrar' }, m.flash, fEmail.node, senha.node, m.err, submit);
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });

      /* avisos do topo (uma vez) */
      const topo = [];
      if (aviso) {
        const sv = aviso; aviso = null;
        const box = alertBox(sv.tipo, h('span', null, sv.texto));
        if (sv.texto.startsWith('Este link venceu') && !inicial) box.append(link('iv-link', '#/recuperar', 'Esqueci minha senha'));
        topo.push(h('div', { class: 'iv-msg', role: sv.tipo === 'ok' ? 'status' : 'alert' }, box));
        if (sv.texto.startsWith('Este link venceu') && inicial) {
          const r = criarReenvio({
            api: ctx.api, m,
            getEmail: () => { const v = fEmail.input.value.replace(/\s+/g, '').toLowerCase(); if (!isEmail(v)) { setErr(fEmail, v ? T.emailRuim : T.emailVazio); focusEl(fEmail.input); return ''; } setErr(fEmail, ''); return v; },
          });
          reenvio = r; topo.push(r.btn);
        }
      }

      const links = h('div', { class: 'iv-links' }, link('iv-link', '#/recuperar', 'Esqueci minha senha'), tok ? link('iv-link', '#/criar', 'Criar conta') : null);
      const card = cartao('Entrar',
        h('p', { class: 'iv-lead' }, 'Acesse seus investimentos.'),
        ...topo,
        !ctx.api.armazenamentoOk() ? h('p', { class: 'iv-alert warn', role: 'status' }, T.storage) : null,
        emailConvite && inicial === emailConvite ? h('p', { class: 'iv-alert info', role: 'status' }, 'Entre com ', h('strong', null, emailConvite), ' para usar o convite.') : null,
        form, links);
      const manter = reenvio; reenvio = null; /* o botão de reenvio do aviso sobrevive ao clean() deste desenho */
      show('Entrar', card, tok ? null : h('p', { class: 'auth-foot-p' }, 'Para criar a conta é preciso um convite do fundo.'));
      reenvio = manter;
      if (focarEmail) focusEl(fEmail.input);
    }

    const naoConf = takeNaoConfirmado(); /* vindo do vínculo (1.4): e-mail ainda não confirmado */
    if (ctx.mfa) passoCodigo(); else if (naoConf) confirmar(naoConf); else formulario();
    return () => { dead = true; clean(); };
  },
};
