/* Seção 1.2: Recuperar senha (#/recuperar) e Nova senha (#/nova-senha). Só o Supabase Auth. A senha nunca vai ao DOM como texto, a storage, URL nem console. */
import { h, mount, setKids, setTitle, focusEl, brandLogo, safeStore, toast } from '../lib/ui.js?v=20261201c';
import { normEmail, isEmail, LIMITS } from '../lib/fmt.js?v=20261201c';
import { classify } from '../lib/api.js?v=20261201c';
import { KEY_REC, alertBox, busy } from './entrar.js?v=20261201c';
import { setErr, textField, novasSenhas } from './campo-senha.js?v=20261201c';

const T = {
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  vencido: 'Este link venceu ou já foi usado. Peça um novo.',
  limite429: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  aviso: 'Senha alterada. Não conseguimos sair dos outros aparelhos. Em Segurança, use Sair de todos os outros aparelhos.',
};

/* marcadores (sessionStorage, sem segredo) e carimbos de pedido (memN cobre navegador sem sessionStorage) */
const ss = safeStore('sessionStorage');
const K = (n) => 'lottus.sign.rec_' + n;
let memN = [];
export const marcarRec = (n) => ss.set(K(n), '1');
const temRec = (n) => ss.get(K(n)) === '1';
const limpar = (n) => ss.del(K(n));
const pedidos = () => { let a; try { a = JSON.parse(ss.get(K('n'))); } catch (e) { a = null; } return (Array.isArray(a) ? a : memN).filter((t) => Date.now() - t < 36e5); };
/* até 3 pedidos por hora neste navegador (o limite real de e-mails é do Auth) */
const limite = () => { const a = pedidos(); return `Você já pediu 3 links. Tente de novo em ${a.length ? Math.max(1, Math.ceil((a[0] + 36e5 - Date.now()) / 6e4)) : 60} min.`; };
let avisoSessao = false;

function pagina(root) {
  const card = h('section', { class: 'card sg-card' });
  mount(root, h('div', { class: 'sg-page sg-single sg-narrow' }, h('div', { class: 'sg-brand' }, brandLogo()), h('div', { class: 'sg-main' }, card)));
  return card;
}
/* link de rota pública: href real, clique com replace; antes() roda antes de navegar */
const link = (ctx, href, cls, txt, antes) => h('a', { class: cls, href, onclick: async (e) => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  if (antes) await antes();
  ctx.go(href, true);
} }, txt);
const voltar = (ctx, antes) => link(ctx, '#/entrar', 'sg-link', 'Voltar ao Entrar', antes);
const live = () => h('div', { class: 'sg-msg', 'aria-live': 'polite', tabindex: '-1' });
/* focar = true: o foco vai para a mensagem aria-live (AC-R8), não para o body */
const dizer = (el, kind, txt, focar) => { setKids(el, txt && alertBox(kind, txt)); if (txt && focar) focusEl(el); };
const tela = (card, title, ...kids) => { setTitle(title); setKids(card, h('h1', { tabindex: '-1' }, title), ...kids); focusEl(card.firstChild); };

/* "Verificando o link…": mostrado pelo app.js enquanto a sessão do link abre */
export function verificando(root) {
  tela(pagina(root), 'Verificando o link…', h('div', { class: 'spinner', role: 'status', 'aria-label': 'Verificando o link' }));
}

export const recuperar = {
  title: 'Recuperar senha',
  ownFocus: true,
  render(ctx) {
    const st = { stage: 0, email: ss.get(KEY_REC) || '', busy: false, dead: false, t: null, aviso: avisoSessao };
    ss.del(KEY_REC); avisoSessao = false; /* o e-mail vem só de sessionStorage (lido e apagado), nunca da URL */
    const card = pagina(ctx.root);

    /* true = o Auth respondeu sem erro que revele a conta; 4xx (inclusive user_not_found) cai na mesma tela neutra */
    async function enviar(btn, msg, rotulo) {
      if (st.busy) return false;
      if (pedidos().length >= 3) { dizer(msg, 'err', limite(), true); return false; }
      st.busy = true; busy(btn, true, 'Enviando…'); dizer(msg, 'err');
      const { error } = await ctx.api.recover(st.email);
      st.busy = false;
      const k = classify(error);
      /* AC-R9: só uma RESPOSTA do Auth consome vaga das 3 por hora; falha de rede não consome */
      if (k !== 'rede') { memN = [...pedidos(), Date.now()]; ss.set(K('n'), JSON.stringify(memN)); }
      if (st.dead) return false;
      busy(btn, false, rotulo);
      if (!error || (error.status >= 400 && error.status < 500 && k !== 'limite')) return true;
      dizer(msg, 'err', k === 'limite' ? T.limite429 : k === 'rede' ? T.rede : 'Não foi possível enviar agora. Tente de novo.', true);
      return false;
    }

    function desenhar() {
      clearInterval(st.t);
      const msg = live();
      if (st.stage) {
        const re = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Reenviar');
        const espera = () => { /* 60 s: de 0:59 a 0:01 */
          clearInterval(st.t);
          const ate = Date.now() + 6e4;
          const tick = () => {
            const s = Math.ceil((ate - Date.now()) / 1000);
            re.disabled = s > 0; re.textContent = s > 0 ? 'Reenviar em 0:' + String(Math.min(59, s)).padStart(2, '0') : 'Reenviar';
            if (s <= 0) clearInterval(st.t);
          };
          st.t = setInterval(tick, 1000); tick();
        };
        re.addEventListener('click', async () => { if (await enviar(re, msg, 'Reenviar')) { dizer(msg, 'ok', 'Enviamos de novo. Verifique também a caixa de spam.'); espera(); } });
        tela(card, 'Verifique seu e-mail', h('p', { class: 'sg-lead' }, 'Se este e-mail puder ser usado, enviamos o link. Ele vale por tempo limitado. Veja também a caixa de spam.'), msg, re,
          h('div', { class: 'sg-links' }, h('button', { class: 'sg-link', type: 'button', onclick: () => { st.email = ''; st.stage = 0; desenhar(); } }, 'Usar outro e-mail'), voltar(ctx)));
        espera();
        return;
      }
      if (st.aviso) { dizer(msg, 'warn', 'Para trocar a senha, peça um link ao seu e-mail.'); st.aviso = false; }
      const email = textField({ id: 'email', label: 'E-mail', type: 'email', autocomplete: 'username', value: st.email, maxlength: LIMITS.email });
      const btn = h('button', { class: 'btn lg block', type: 'submit' }, 'Enviar link');
      const form = h('form', { class: 'sg-form', novalidate: true, 'aria-label': 'Recuperar senha' }, email.node, msg, btn);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const e = normEmail(email.input.value);
        if (setErr(email, !e ? 'Informe seu e-mail.' : isEmail(e) ? '' : 'Confira o e-mail digitado.')) { focusEl(email.input); return; }
        st.email = e;
        if (await enviar(btn, msg, 'Enviar link')) { st.stage = 1; desenhar(); }
      });
      tela(card, 'Recuperar senha', h('p', { class: 'sg-lead' }, 'Informe o e-mail da sua conta. Se ele puder ser usado, enviamos um link para criar uma nova senha.'), form, h('div', { class: 'sg-links' }, voltar(ctx)));
    }
    desenhar();
    return () => { st.dead = true; clearInterval(st.t); };
  },
};

export const novasenha = {
  title: 'Criar nova senha',
  ownFocus: true,
  render(ctx) {
    const falhou = temRec('fail');
    limpar('fail');
    if (!falhou && !(temRec('ok') && ctx.hasSession)) { limpar('ok'); avisoSessao = true; ctx.go('#/recuperar', true); return null; }
    const card = pagina(ctx.root);
    let parar = null; let morto = false;
    const sair = () => { morto = true; if (parar) { parar(); parar = null; } if (location.hash !== '#/nova-senha') { limpar('ok'); limpar('troca'); } }; /* ir a outra rota abandona (apaga os marcadores); F5 e re-render não */
    const invalido = () => {
      limpar('ok');
      /* AC-R5: o link vencido pode ser de recuperação ou de cadastro; as duas saídas */
      tela(card, 'Link inválido', h('p', { class: 'sg-lead' }, T.vencido), link(ctx, '#/recuperar', 'btn lg block', 'Pedir novo link de senha'),
        h('button', { class: 'btn secondary lg block wrap', type: 'button', onclick: () => { ctx.setFlash('invalido'); ctx.go('#/entrar', true); } }, 'Reenviar e-mail de confirmação'),
        h('div', { class: 'sg-links' }, voltar(ctx)));
    };
    if (falhou) { invalido(); return sair; }

    const email = ctx.session && ctx.session.user ? String(ctx.session.user.email || '') : '';
    const sairConta = async () => { limpar('ok'); limpar('troca'); await ctx.api.dropSession(); ctx.go('#/entrar', true); };

    /* 1.6: link de recuperação de quem tem MFA abre sessão aal1; antes da nova senha, o código ("Confirme que é você") */
    async function etapaCodigo() {
      tela(card, 'Confirme que é você', h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' }));
      let mod;
      try { mod = await import('./codigo.js?v=20261201c'); } catch (e) { tela(card, 'Confirme que é você', alertBox('err', 'Não foi possível concluir agora. Tente de novo.'), voltar(ctx)); return; }
      if (morto) return;
      parar = mod.etapaCodigo(card, ctx, { title: 'Confirme que é você', lead: 'Sua conta usa verificação em duas etapas. Digite o código de 6 números do aplicativo autenticador para criar a nova senha.', onOk: () => { parar = null; formulario(); }, alt: { label: 'Voltar ao Entrar', run: async () => { limpar('ok'); await ctx.api.dropSession(); ctx.go('#/entrar', true); } } });
    }

    function formulario() {
      let ocupado = false;
      const np = novasSenhas({});
      const msg = live();
      const btn = h('button', { class: 'btn lg block', type: 'submit' }, 'Salvar nova senha');
      const form = h('form', { class: 'sg-form', novalidate: true, 'aria-label': 'Criar nova senha' }, ...np.nodes, msg, btn);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (ocupado) return;
        const ruim = np.validar();
        if (ruim) { focusEl(ruim); return; }
        ocupado = true; busy(btn, true, 'Salvando…'); dizer(msg, 'err');
        const { error } = await ctx.api.updatePassword(np.pw.input.value);
        if (error) {
          ocupado = false; busy(btn, false, 'Salvar nova senha');
          const k = classify(error);
          if (k === 'mfa') { np.limpar(); etapaCodigo(); return; } /* o Auth exigiu aal2: mostra o código, não "Link inválido" */
          if (k === 'sessao' || error.status === 403) { await ctx.api.dropSession(); invalido(); return; }
          if (k === 'senha' || k === 'mesma') { setErr(np.pw, k === 'senha' ? 'Essa senha é fraca ou já apareceu em vazamentos. Escolha outra.' : 'A nova senha precisa ser diferente da atual.'); focusEl(np.pw.input); return; }
          dizer(msg, 'err', k === 'limite' ? T.limite429 : k === 'rede' ? T.rede : 'Não foi possível alterar a senha. Tente de novo.', true);
          return;
        }
        /* trocou: encerra as OUTRAS sessões (esta continua); se falhar, a troca vale e o aviso vira banner de atenção (V-05). Depois, o destino normal pós-login. */
        np.limpar(); limpar('ok'); limpar('troca');
        const o = await ctx.api.signOutOthers();
        if (o.error) ctx.api.setNotice({ text: T.aviso, href: '#/conta/seguranca', label: 'Abrir Segurança' }); else toast('Senha alterada.', null, 'ok');
        try { await ctx.afterLogin(); } catch (e) { ctx.go('#/documentos', true); }
      });
      /* F9 do ciclo 4: aviso discreto e neutro (não é alarme para quem pediu o link). A conta aparece sempre; o "Sair" só como saída para quem não reconhece a conta. */
      const topo = [h('p', { class: 'sg-lead sg-conta' }, 'Conta: ', h('strong', { class: 'sg-any' }, email))];
      if (temRec('troca')) topo.push(h('p', { class: 'help sg-troca' }, 'Este link abriu a conta acima neste navegador. Não reconhece? ', h('button', { class: 'sg-link', type: 'button', onclick: sairConta }, 'Sair')));
      tela(card, 'Criar nova senha', ...topo, form, h('div', { class: 'sg-links' }, voltar(ctx, async () => { limpar('ok'); limpar('troca'); await ctx.api.dropSession(); }))); /* AC-R3: abandonar encerra só a sessão local aberta pelo link */
    }

    (async () => {
      const lv = await ctx.api.mfaLevel();
      if (morto) return;
      if (!lv.error && lv.next === 'aal2' && lv.current !== 'aal2') etapaCodigo(); else formulario();
    })();
    return sair;
  },
};
