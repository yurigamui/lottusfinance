/* Seção 1.2: Criar conta. Quem abriu um convite válido cria o acesso com o e-mail do convite e uma senha.
   Estados: carregando, erro de rede, "Precisa de convite", formulário e "Verifique seu e-mail".
   A senha só existe no campo e no corpo do signUp: nunca em log, storage, URL ou DOM depois do envio.
   Tudo o que vem do servidor ou do Auth entra por nó de texto (textContent). */
import { h, mount, setTitle, focusEl, focusH1, pagina, cartao, cartaoI, btnSeta, linkSeta, link } from '../lib/ui.js?v=b11646b22e';
import { getToken, clearToken, storageBlocked } from '../lib/token.js?v=b11646b22e';
import { obterConvite, peekConvite } from '../lib/convite-dados.js?v=b11646b22e';
import { normEmail, isEmail, passwordMissing, passwordTooLong, passwordBlank, LIMITS } from '../lib/fmt.js?v=b11646b22e';
import { setErr, pwField, textField, busy, makeMsgs, showErr, clearMsgs, keepVisible } from '../lib/campos.js?v=b11646b22e';
import { registrarAceite } from '../lib/aceite.js?v=b11646b22e';
import { criarReenvio, TXT as RT } from '../lib/reenvio.js?v=b11646b22e';

const T = {
  rede: RT.rede,
  geral: RT.geral,
  limite: RT.limite,
  senhaVazia: 'Informe a senha.',
  senhaEspacos: 'A senha não pode ter só espaços. Use letras, números ou símbolos.',
  senhaLonga: 'A senha é longa demais. Use no máximo 72 caracteres (letras com acento e emojis ocupam mais espaço).',
  senhaFraca: 'Escolha uma senha mais forte.',
  aceite: 'Aceite os Termos e a Política para criar a conta.',
  storage: 'Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo.',
};
const senhaCurta = (n) => `A senha precisa ter pelo menos ${LIMITS.passwordMin} caracteres. Faltam ${n}.`;

export const criar = {
  ownFocus: true,
  render(ctx) {
    let dead = false;
    let reenvio = null;
    const stopTimers = () => { if (reenvio) reenvio.stop(); reenvio = null; };

    const show = (doc, card) => {
      if (dead) return;
      stopTimers();
      setTitle(doc);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };

    const carregando = () => show('Abrindo seu convite…', cartaoI('mail', 'Abrindo seu convite…', h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' })));

    /* variante da futura seção 1.7: sem convite na aba ou convite indisponível */
    const precisa = () => show('Precisa de convite', cartaoI('lock', 'Para criar a conta é preciso um convite do fundo',
      h('p', { class: 'iv-lead' }, 'Abra o link que você recebeu por e-mail. Se você já tem uma conta, entre.'),
      h('div', { class: 'iv-actions' }, link('btn lg block', '#/entrar', 'Entrar'))));

    const erroRede = () => show('Não foi possível abrir o convite', cartaoI('lock', 'Não foi possível abrir o convite',
      h('p', { class: 'iv-alert', role: 'alert' }, T.rede),
      h('div', { class: 'iv-actions' }, h('button', { class: 'btn lg block', type: 'button', onclick: () => carregar(true) }, 'Tentar de novo'))));

    /* ---------- estado "Verifique seu e-mail": o mesmo para e-mail novo e já cadastrado ---------- */
    function verifique(email) {
      const m = makeMsgs();
      /* 60 s entre envios e 3 por hora por navegador; falha de rede/500 não consome tentativa (lib/reenvio.js) */
      const r = criarReenvio({ api: ctx.api, m, getEmail: () => email });
      show('Verifique seu e-mail', cartaoI('mail', 'Verifique seu e-mail',
        h('p', { class: 'iv-lead' }, 'Se este e-mail puder ser usado, enviamos um link de confirmação para ', h('strong', null, email),
          '. Abra o e-mail e depois volte para entrar. Se abrir em outro aparelho, tudo bem: entre com o mesmo e-mail e senha.'),
        h('div', { class: 'iv-actions' }, r.btn, link('btn lg block', '#/entrar', 'Entrar'), link('iv-link iv-center', '#/convite', 'Voltar ao convite')),
        m.flash, m.err)); /* mensagens abaixo dos botões: aparecer não empurra o botão sob o dedo (clique duplo) */
      reenvio = r;
      r.esperar(); /* o cadastro acabou de enviar o e-mail: 60 s de espera */
    }

    /* ---------- formulário ---------- */
    function formulario(inv) {
      const email = normEmail(inv.email);
      if (!isEmail(email)) { precisa(); return; }
      const cfg = ctx.cfg || {};
      const m = makeMsgs();
      /* e-mail longo não cabe no campo: o texto completo aparece abaixo, quebrando linha */
      const completo = inv.email.length > 28 ? h('p', { class: 'iv-emailfull', 'aria-hidden': 'true' }, inv.email) : null;
      const fEmail = textField({ id: 'email', label: 'E-mail do convite', type: 'email', autocomplete: 'username', help: 'Não pode ser alterado', icone: 'mail', value: inv.email, maxlength: LIMITS.email, readonly: true, extra: completo });
      const falta = h('span', { class: 'iv-count' });
      const senha = pwField('senha', 'Senha', 'new-password', 'Mínimo de 10 caracteres.', falta, LIMITS.passwordMaxBytes);

      const cb = h('input', { type: 'checkbox', id: 'aceite', name: 'aceite' });
      const aceite = { id: 'aceite', input: cb, err: h('div', { class: 'ferr', id: 'aceite-err', role: 'alert', hidden: true }), base: '' };
      const aceiteNode = h('div', { class: 'field' }, h('div', { class: 'iv-check' }, cb, h('label', { for: 'aceite' },
        'Li e aceito os ', h('a', { href: '#/termos' }, 'Termos de uso'), ' e a ', h('a', { href: '#/privacidade' }, 'Política de Privacidade'), '.')), aceite.err);

      senha.input.addEventListener('input', () => {
        const n = passwordMissing(senha.input.value);
        falta.textContent = senha.input.value && n > 0 && !passwordBlank(senha.input.value) ? `Faltam ${n}` : '';
        if (senha.err.textContent) setErr(senha, '');
      });
      cb.addEventListener('change', () => { if (cb.checked) setErr(aceite, ''); });

      const submit = btnSeta('Criar conta', { type: 'submit' });
      [senha.input, senha.toggle, cb, submit].forEach(keepVisible);
      let enviando = false;

      const run = async () => {
        if (enviando) return; /* clique duplo e Enter repetido não enviam duas vezes */
        clearMsgs(m);
        const pw = senha.input.value;
        const n = passwordMissing(pw);
        const msgSenha = !pw ? T.senhaVazia : passwordBlank(pw) ? T.senhaEspacos : n > 0 ? senhaCurta(n) : passwordTooLong(pw) ? T.senhaLonga : '';
        if (msgSenha) falta.textContent = ''; /* L1: a mensagem já diz quantos faltam; o contador não repete */
        const ruins = [
          setErr(senha, msgSenha) ? senha : null,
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
