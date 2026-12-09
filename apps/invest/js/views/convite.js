/* Seção 1.1: Convite. Mostra quem foi convidado e por qual fundo, sem oferta, taxa ou valor.
   Nome, e-mail e fundo vêm do servidor e entram só como nós de texto. */
import { h, mount, setTitle, focusH1, pagina, cartao, link } from '../lib/ui.js?v=20261209b';
import { getToken, clearToken, storageBlocked } from '../lib/token.js?v=20261209b';

/* resultado por token só em memória (voltar de outra tela não gasta o limite de consultas); erro nunca é guardado */
const cache = new Map();

export const convite = {
  ownFocus: true,
  render(ctx) {
    let dead = false;

    const show = (doc, card) => {
      if (dead) return;
      setTitle(doc);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };

    const carregando = () => show('Abrindo seu convite…', cartao('Abrindo seu convite…', h('div', { class: 'spinner', role: 'status', 'aria-label': 'Carregando' })));

    const indisponivel = () => {
      clearToken();
      show('Convite indisponível', cartao('Convite indisponível',
        h('p', { class: 'iv-lead' }, 'Não foi possível abrir este convite. Ele pode ter vencido ou já ter sido usado.'),
        h('div', { class: 'iv-actions' },
          link('btn lg block', '#/entrar', 'Entrar'),
          link('btn secondary lg block', '#/sem-acesso', 'Pedir novo convite'))));
    };

    const erro = () => show('Não foi possível abrir o convite', cartao('Não foi possível abrir o convite',
      h('p', { class: 'iv-alert', role: 'alert' }, 'Não foi possível concluir agora. Verifique sua conexão.'),
      h('div', { class: 'iv-actions' },
        h('button', { class: 'btn lg block', type: 'button', onclick: () => carregar(true) }, 'Tentar de novo'))));

    const sucesso = (inv) => show('Você foi convidado(a)', cartao('Você foi convidado(a)',
      h('p', { class: 'iv-lead iv-data' }, ...convitePartes(inv)),
      h('p', { class: 'iv-lead' }, 'Crie sua conta com este e-mail para consultar seus investimentos.'),
      storageBlocked() ? h('p', { class: 'iv-alert warn', role: 'status' }, 'Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo.') : null,
      h('div', { class: 'iv-actions' },
        link('btn lg block', '#/criar', 'Criar conta'),
        link('iv-link iv-center', '#/entrar', 'Já tenho conta'))));

    async function carregar(forcar) {
      const tok = getToken();
      if (!tok) { indisponivel(); return; }
      const hit = !forcar && cache.get(tok);
      if (hit) { hit.status === 'ok' ? sucesso(hit.invite) : indisponivel(); return; }
      carregando();
      const r = await ctx.api.inviteGet(tok);
      if (dead) return;
      if (r.status === 'error') { erro(); return; }
      cache.set(tok, r);
      if (r.status === 'ok') sucesso(r.invite); else indisponivel();
    }

    carregar(false);
    return () => { dead = true; };
  },
};

/* "Convite para {nome}, e-mail {e-mail}, do fundo {fundo}." omitindo o trecho cujo dado veio vazio (nunca "Convite para , e-mail ..."). */
function convitePartes(inv) {
  const out = [];
  if (inv.name) out.push('Convite para ', h('strong', null, inv.name));
  if (inv.email) out.push(out.length ? ', e-mail ' : 'E-mail ', h('strong', null, inv.email));
  if (inv.fund) out.push(out.length ? ', do fundo ' : 'Fundo ', h('strong', null, inv.fund));
  out.push('.');
  return out;
}
