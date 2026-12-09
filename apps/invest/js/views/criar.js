/* Seção 1.2: Criar conta. Quem abriu um convite válido cria o acesso com o e-mail do convite e uma senha.
   Estados: carregando, erro de rede, "Precisa de convite", formulário e "Verifique seu e-mail".
   A senha só existe no campo e no corpo do signUp: nunca em log, storage, URL ou DOM depois do envio.
   Tudo o que vem do servidor ou do Auth entra por nó de texto (textContent). */
import { h, mount, setKids, setTitle, focusEl, focusH1, pagina, cartao, link } from '../lib/ui.js?v=20261209c';
import { getToken, clearToken, storageBlocked } from '../lib/token.js?v=20261209c';
import { obterConvite, peekConvite } from '../lib/convite-dados.js?v=20261209c';
import { normEmail, isEmail, passwordMissing, LIMITS } from '../lib/fmt.js?v=20261209c';
import { setErr, pwField, textField, busy, makeMsgs, alertBox } from '../lib/campos.js?v=20261209c';
import { registrarAceite } from '../lib/aceite.js?v=20261209c';
import { atingiuLimite, registrarEnvio, ESPERA_MS } from '../lib/reenvio.js?v=20261209c';

const T = {
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  senhaVazia: 'Informe a senha.',
  senhaFraca: 'Escolha uma senha mais forte.',
  aceite: 'Aceite os Termos e a Política para criar a conta.',
  reenviado: 'Enviamos de novo. Verifique também a caixa de spam.',
  limiteReenvio: 'Você atingiu o limite de reenvios. Tente em 1 hora.',
  liberado: 'Você já pode reenviar o e-mail.',
  storage: 'Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo.',
};
const senhaCurta = (n) => `A senha precisa ter pelo menos ${LIMITS.passwordMin} caracteres. Faltam ${n}.`;

const showOk = (m, text) => { setKids(m.err); setKids(m.flash, alertBox('ok', h('span', null, text))); };
function showErr(m, text, retry) {
  const kids = [h('span', null, text)];
  if (retry) kids.push(h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo'));
  setKids(m.flash);
  setKids(m.err, alertBox('err', ...kids));
}
const clearMsgs = (m) => { setKids(m.err); setKids(m.flash); };

/* o teclado virtual não pode cobrir o campo nem o botão: o controle com foco rola para o meio da área visível */
/* Só por teclado (:focus-visible) ou em campo de texto: rolar no mousedown de um botão move o alvo e o clique se perde. */
const keepVisible = (el) => el.addEventListener('focus', () => {
  try { if (el.tagName === 'INPUT' && el.type !== 'checkbox' || el.matches(':focus-visible')) el.scrollIntoView({ block: 'center' }); } catch (e) { /* sem rolagem */ }
});

export const criar = {
  ownFocus: true,
  render(ctx) {
    let dead = false;
    let timers = [];
    const stopTimers = () => { timers.forEach((t) => clearInterval(t)); timers = []; };

    const show = (doc, card) => {
      if (dead) return;
      stopTimers();
      setTitle(doc);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };

    const carregando = () => show('Abrindo seu convite…', cartao('Abrindo seu convite…', h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' })));

    /* variante da futura seção 1.7: sem convite na aba ou convite indisponível */
    const precisa = () => show('Precisa de convite', cartao('Para criar a conta é preciso um convite do fundo',
      h('p', { class: 'iv-lead' }, 'Abra o link que você recebeu por e-mail. Se você já tem uma conta, entre.'),
      h('div', { class: 'iv-actions' }, link('btn lg block', '#/entrar', 'Entrar'))));

    const erroRede = () => show('Não foi possível abrir o convite', cartao('Não foi possível abrir o convite',
      h('p', { class: 'iv-alert', role: 'alert' }, T.rede),
      h('div', { class: 'iv-actions' }, h('button', { class: 'btn lg block', type: 'button', onclick: () => carregar(true) }, 'Tentar de novo'))));

    /* ---------- estado "Verifique seu e-mail": o mesmo para e-mail novo e já cadastrado ---------- */
    function verifique(email) {
      const m = makeMsgs();
      let reenviando = false;
      const btn = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Reenviar e-mail');

      /* contagem sem aria-live por segundo: só o texto do botão muda; o anúncio vem ao liberar */
      const esperar = () => {
        const fim = Date.now() + ESPERA_MS;
        btn.setAttribute('aria-disabled', 'true');
        const tick = () => {
          const s = Math.ceil((fim - Date.now()) / 1000);
          if (s > 0) { btn.textContent = `Reenviar em ${s} s`; return; }
          stopTimers();
          btn.removeAttribute('aria-disabled');
          btn.textContent = 'Reenviar e-mail';
          showOk(m, T.liberado);
        };
        stopTimers();
        tick();
        timers.push(setInterval(tick, 1000));
      };

      const reenviar = async () => {
        if (reenviando || btn.getAttribute('aria-disabled') === 'true') return;
        clearMsgs(m);
        if (atingiuLimite()) { showErr(m, T.limiteReenvio); return; }
        reenviando = true; registrarEnvio(); busy(btn, true);
        const r = await ctx.api.resend(email);
        reenviando = false; busy(btn, false);
        if (dead) return;
        if (r.kind === 'ok') showOk(m, T.reenviado);
        else showErr(m, r.kind === 'limite' ? T.limite : r.kind === 'rede' ? T.rede : T.geral);
        if (r.kind !== 'rede') esperar(); /* falha de rede: o próprio botão é o "tentar de novo" */
      };
      btn.addEventListener('click', reenviar);

      show('Verifique seu e-mail', cartao('Verifique seu e-mail',
        h('p', { class: 'iv-lead' }, 'Se este e-mail puder ser usado, enviamos um link de confirmação para ', h('strong', null, email),
          '. Abra o e-mail e depois volte para entrar. Se abrir em outro aparelho, tudo bem: entre com o mesmo e-mail e senha.'),
        h('div', { class: 'iv-actions' }, btn, link('btn lg block', '#/entrar', 'Entrar'), link('iv-link iv-center', '#/convite', 'Voltar ao convite')),
        m.flash, m.err)); /* mensagens abaixo dos botões: aparecer não empurra o botão sob o dedo (clique duplo) */
      esperar();
    }

    /* ---------- formulário ---------- */
    function formulario(inv) {
      const email = normEmail(inv.email);
      if (!isEmail(email)) { precisa(); return; }
      const cfg = ctx.cfg || {};
      const m = makeMsgs();
      /* e-mail longo não cabe no campo: o texto completo aparece abaixo, quebrando linha */
      const completo = inv.email.length > 28 ? h('p', { class: 'iv-emailfull', 'aria-hidden': 'true' }, inv.email) : null;
      const fEmail = textField({ id: 'email', label: 'E-mail do convite', type: 'email', autocomplete: 'username', help: 'Não pode ser alterado', value: inv.email, maxlength: LIMITS.email, readonly: true, extra: completo });
      const falta = h('span', { class: 'iv-count' });
      const senha = pwField('senha', 'Senha', 'new-password', 'Mínimo de 10 caracteres.', falta);

      const cb = h('input', { type: 'checkbox', id: 'aceite', name: 'aceite' });
      const aceite = { id: 'aceite', input: cb, err: h('div', { class: 'ferr', id: 'aceite-err', role: 'alert', hidden: true }), base: '' };
      const aceiteNode = h('div', { class: 'field' }, h('div', { class: 'iv-check' }, cb, h('label', { for: 'aceite' },
        'Li e aceito os ', h('a', { href: '#/termos' }, 'Termos de uso'), ' e a ', h('a', { href: '#/privacidade' }, 'Política de Privacidade'), '.')), aceite.err);

      senha.input.addEventListener('input', () => {
        const n = passwordMissing(senha.input.value);
        falta.textContent = senha.input.value && n > 0 ? `Faltam ${n}` : '';
        if (senha.err.textContent) setErr(senha, '');
      });
      cb.addEventListener('change', () => { if (cb.checked) setErr(aceite, ''); });

      const submit = h('button', { class: 'btn lg block', type: 'submit' }, 'Criar conta');
      [senha.input, senha.toggle, cb, submit].forEach(keepVisible);
      let enviando = false;

      const run = async () => {
        if (enviando) return; /* clique duplo e Enter repetido não enviam duas vezes */
        clearMsgs(m);
        const pw = senha.input.value;
        const n = passwordMissing(pw);
        const ruins = [
          setErr(senha, !pw ? T.senhaVazia : n > 0 ? senhaCurta(n) : '') ? senha : null,
          setErr(aceite, cb.checked ? '' : T.aceite) ? aceite : null,
        ];
        const primeiro = ruins.find(Boolean);
        if (primeiro) { focusEl(primeiro.input); return; }
        enviando = true; busy(submit, true, 'Criando…');
        registrarAceite(cfg); /* em memória e na aba; a gravação no banco é da seção 1.4 */
        const r = await ctx.api.signUp(email, pw);
        enviando = false; busy(submit, false, 'Criar conta');
        if (dead) return;
        if (r.kind === 'ok') { senha.input.value = ''; verifique(email); return; } /* a senha sai do DOM com a troca de tela */
        if (r.kind === 'senha') { setErr(senha, T.senhaFraca); focusEl(senha.input); return; }
        showErr(m, r.kind === 'rede' ? T.rede : r.kind === 'limite' ? T.limite : T.geral, r.kind === 'rede' ? run : null);
      };

      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Criar conta' }, m.flash, fEmail.node, senha.node, aceiteNode, m.err, submit);
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });

      show('Criar conta', cartao('Criar conta',
        h('p', { class: 'iv-lead' }, 'Use o e-mail do convite para consultar seus investimentos.'),
        storageBlocked() ? h('p', { class: 'iv-alert warn', role: 'status' }, T.storage) : null,
        form,
        h('div', { class: 'iv-links' }, link('iv-link', '#/entrar', 'Já tenho conta'), link('iv-link', '#/convite', 'Voltar ao convite'))));
    }

    async function carregar(forcar) {
      const tok = getToken();
      if (!tok) { precisa(); return; }
      const hit = !forcar && peekConvite(tok);
      if (hit) { hit.status === 'ok' ? formulario(hit.invite) : (clearToken(), precisa()); return; }
      carregando();
      const r = await obterConvite(ctx.api, tok, forcar);
      if (dead) return;
      if (r.status === 'error') { erroRede(); return; }
      if (r.status === 'ok') formulario(r.invite); else { clearToken(); precisa(); }
    }

    carregar(false);
    return () => { dead = true; stopTimers(); };
  },
};
