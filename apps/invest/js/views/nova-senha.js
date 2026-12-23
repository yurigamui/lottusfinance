/* Seção 1.5: Nova senha. Chega aqui quem abriu o link do e-mail de recuperação (o roteador guardou os tokens SÓ em memória).
   Os tokens criam uma sessão temporária, só em memória (cliente próprio), usada para um único updateUser({ password }). Depois: a sessão temporária e a guardada
   são encerradas, os tokens somem e a pessoa entra com a nova senha (sem login automático).
   Estados: verificando o link, "Link inválido ou vencido", erro de rede, formulário, salvando, erros da senha, passo do código (MFA) e sucesso (vai a #/entrar).
   A senha só existe nos campos e no corpo do updateUser; nunca em log, storage ou URL. Tudo do Auth entra por nó de texto. */
import { h, mount, setTitle, focusEl, focusH1, pagina, cartaoI, btnSeta, link, spinner } from '../lib/ui.js?v=b11646b22e';
import { passwordMissing, passwordTooLong, passwordBlank, LIMITS } from '../lib/fmt.js?v=b11646b22e';
import { setErr, pwField, busy, makeMsgs, showErr, clearMsgs, keepVisible, alertBox } from '../lib/campos.js?v=b11646b22e';
import { getTokens, limparTokens } from '../lib/recuperacao.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { TXT as RT } from '../lib/reenvio.js?v=b11646b22e';
import { cartaoCodigo } from './codigo.js?v=b11646b22e';

const T = {
  rede: RT.rede,
  geral: RT.geral,
  limite: RT.limite,
  servidor: 'Não foi possível concluir agora. Tente de novo. Por segurança, digite a senha outra vez.',
  senhaVazia: 'Informe a nova senha.',
  senhaEspacos: 'A senha não pode ter só espaços. Use letras, números ou símbolos.',
  senhaLonga: 'A senha é longa demais. Use no máximo 72 caracteres (letras com acento e emojis ocupam mais espaço).',
  senhaFraca: 'Escolha uma senha mais forte.',
  igual: 'Escolha uma senha diferente da atual.',
  confVazia: 'Repita a nova senha.',
  confDiferente: 'As senhas não são iguais.',
};
const senhaCurta = (n) => `A senha precisa ter pelo menos ${LIMITS.passwordMin} caracteres. Faltam ${n}.`;

export const novaSenha = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let codigo = null;
    let tentativa = 0; /* descarta resposta de uma tentativa que já foi trocada */
    const clean = () => { if (codigo) codigo.stop(); codigo = null; };
    const show = (doc, card) => {
      if (dead) return;
      clean();
      setTitle(doc);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };
    const voltarEntrar = () => link('iv-link iv-center', '#/entrar', 'Voltar a entrar');

    function invalido() {
      limparTokens(); ctx.api.descartarRecuperacao();
      show('Link inválido ou vencido', cartaoI('lock', 'Link inválido ou vencido',
        h('p', { class: 'iv-lead' }, 'Este link venceu ou já foi usado. Peça um novo para criar sua senha.'),
        h('div', { class: 'iv-actions' }, link('btn lg block', '#/recuperar', 'Pedir novo link'), voltarEntrar())));
    }

    function carregando() {
      show('Verificando o link', cartaoI('lock', 'Verificando o link…', spinner(), h('div', { class: 'iv-links' }, voltarEntrar())));
    }

    function erroRede(msg, retry) {
      show('Não foi possível verificar o link', cartaoI('lock', 'Não foi possível verificar o link',
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, msg),
          h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo'))),
        h('div', { class: 'iv-links' }, voltarEntrar())));
    }

    /* sucesso: sessão temporária e guardada encerradas, tokens fora da memória, aviso uma vez em #/entrar (sem login automático) */
    async function concluir() {
      await ctx.api.encerrarRecuperacao();
      limparTokens();
      if (dead) return;
      setAviso('senha_alterada');
      ctx.replace('#/entrar');
    }

    /* ---------- passo do código (MFA): a sessão temporária precisa de aal2 para trocar a senha ---------- */
    function passoCodigo(pw, repetir) {
      let guardada = pw; /* só até o código ser confirmado ou cancelado */
      const c = cartaoCodigo({
        recuperacao: true,
        api: { mfaFatorId: ctx.api.recFatorId, mfaVerify: ctx.api.recMfaVerify },
        onOk: () => { const x = guardada; guardada = null; if (!dead) repetir(x); },
        onOutro: () => { guardada = null; if (!dead) { limparTokens(); ctx.go('#/entrar'); } },
      });
      show('Código de verificação', c.card);
      codigo = c;
    }

    /* ---------- formulário ---------- */
    function formulario(pwAuto) {
      const m = makeMsgs();
      const falta = h('span', { class: 'iv-count' });
      const senha = pwField('senha', 'Nova senha', 'new-password', `Use de ${LIMITS.passwordMin} a ${LIMITS.passwordMaxBytes} caracteres.`, falta, LIMITS.passwordMaxBytes);
      const conf = pwField('confirmacao', 'Repita a nova senha', 'new-password', null, null, LIMITS.passwordMaxBytes);
      senha.input.addEventListener('input', () => {
        const n = passwordMissing(senha.input.value);
        falta.textContent = senha.input.value && n > 0 && !passwordBlank(senha.input.value) ? `Faltam ${n}` : '';
        if (senha.err.textContent) setErr(senha, '');
      });
      conf.input.addEventListener('input', () => { if (conf.err.textContent) setErr(conf, ''); });
      const submit = btnSeta('Salvar nova senha', { type: 'submit' });
      [senha.input, senha.toggle, conf.input, conf.toggle, submit].forEach(keepVisible);
      let enviando = false;

      const limparCampos = () => { senha.input.value = ''; conf.input.value = ''; falta.textContent = ''; };

      async function enviar(pw) {
        const my = ++tentativa;
        enviando = true; busy(submit, true, 'Salvando…');
        const r = await ctx.api.trocarSenha(pw);
        enviando = false; busy(submit, false, 'Salvar nova senha');
        if (dead || my !== tentativa) return;
        if (r.kind === 'ok') { limparCampos(); await concluir(); return; }
        if (r.kind === 'aal2') { limparCampos(); passoCodigo(pw, (x) => formulario(x)); return; }
        if (r.kind === 'vencido') { limparCampos(); invalido(); return; }
        if (r.kind === 'igual') { senha.input.value = ''; conf.input.value = ''; setErr(senha, T.igual); focusEl(senha.input); return; }
        if (r.kind === 'senha') { senha.input.value = ''; conf.input.value = ''; setErr(senha, T.senhaFraca); focusEl(senha.input); return; }
        if (r.kind === 'rede') { showErr(m, T.rede, run); return; } /* sem resposta do servidor: o digitado fica e "Tentar de novo" repete */
        /* erro do servidor (500, limite, outro): a senha nunca é preservada; o formulário volta limpo */
        limparCampos();
        showErr(m, r.kind === 'limite' ? T.limite : r.kind === 'servidor' ? T.servidor : T.geral);
        focusEl(senha.input);
      }

      const run = async () => {
        if (enviando) return; /* clique duplo e Enter repetido não enviam duas vezes */
        clearMsgs(m);
        const pw = senha.input.value; const cf = conf.input.value;
        const n = passwordMissing(pw);
        const msgSenha = !pw ? T.senhaVazia : passwordBlank(pw) ? T.senhaEspacos : n > 0 ? senhaCurta(n) : passwordTooLong(pw) ? T.senhaLonga : '';
        if (msgSenha) falta.textContent = '';
        const msgConf = msgSenha ? '' : !cf ? T.confVazia : cf !== pw ? T.confDiferente : '';
        const ruins = [setErr(senha, msgSenha) ? senha : null, setErr(conf, msgConf) ? conf : null];
        const primeiro = ruins.find(Boolean);
        if (primeiro) { focusEl(primeiro.input); return; } /* inválida: nenhuma chamada ao Auth */
        await enviar(pw);
      };

      const form = h('form', { class: 'iv-form', novalidate: true, 'aria-label': 'Criar nova senha' }, m.flash, senha.node, conf.node, m.err, submit);
      form.addEventListener('submit', (ev) => { ev.preventDefault(); run(); });
      show('Criar nova senha', cartaoI('lock', 'Criar nova senha',
        h('p', { class: 'iv-lead' }, 'Escolha uma senha nova para a sua conta.'),
        form,
        h('div', { class: 'iv-links' }, link('iv-link', '#/entrar', 'Voltar a entrar'))));
      if (pwAuto) enviar(pwAuto); /* depois do código (MFA): repete o envio uma vez, com a senha guardada só até aqui */
    }

    async function verificar() {
      const t = getTokens();
      if (!t) { invalido(); return; } /* F5, abriu direto, erro no hash ou link já usado */
      const my = ++tentativa;
      carregando();
      const r = await ctx.api.iniciarRecuperacao(t.access, t.refresh);
      if (dead || my !== tentativa) return;
      if (r.kind === 'ok') { limparTokens(); formulario(); return; } /* a sessão temporária guarda o que importa; o token sai da memória */
      if (r.kind === 'vencido') { invalido(); return; }
      erroRede(r.kind === 'limite' ? T.limite : r.kind === 'servidor' ? T.geral : T.rede, verificar);
    }

    verificar();
    /* os tokens saem da memória no roteador, ao sair da rota; a sessão temporária sai aqui */
    return () => { dead = true; clean(); ctx.api.descartarRecuperacao(); };
  },
};
