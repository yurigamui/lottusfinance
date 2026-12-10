/* Seção 1.4: Vincular ao cadastro. Tela de passagem, sem formulário. Exige sessão.
   Sequência: invest_claim (com o convite da aba, ou sem token pelo e-mail confirmado) -> invest_me -> invest_accept_terms (só se houver aceite pendente e compatível).
   O servidor é idempotente: F5, Voltar e reabrir não duplicam vínculo; o aceite sai da aba depois de gravado, então não se repete.
   Resultado do servidor só entra na tela por nó de texto. Nada é registrado em console; nome, e-mail, fundos e tokens ficam só em memória. */
import { h, mount, setTitle, focusH1, pagina, cartao, spinner, link } from '../lib/ui.js?v=20261209k';
import { getToken, clearToken } from '../lib/token.js?v=20261209k';
import { peekConvite } from '../lib/convite-dados.js?v=20261209k';
import { getAceite, limparAceite } from '../lib/aceite.js?v=20261209k';
import { setAviso, setNaoConfirmado } from '../lib/aviso.js?v=20261209k';
import { setPerfil, setSemAcesso, setTermos, limparSemAcesso } from '../lib/estado.js?v=20261209k';
import { normEmail, isEmail, maskEmail } from '../lib/fmt.js?v=20261209k';
import { alertBox } from '../lib/campos.js?v=20261209k';
import { safeReturn } from '../lib/router.js?v=20261209k';

const T = {
  carregando: 'Vinculando sua conta ao seu cadastro…',
  ok: 'Conta vinculada.',
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  aceite: 'Não foi possível registrar seu aceite agora. Você poderá aceitar de novo ao entrar.',
};
const PAINEL = '#/painel';
const AUTO_MS = 3000;

/* o aceite da aba serve se, para cada versão pendente, a versão aceita é a mesma (termos e privacidade) */
function aceiteCompativel(aceite, pendentes) {
  if (!aceite || typeof aceite.terms !== 'string' || typeof aceite.privacy !== 'string') return false;
  return pendentes.every((p) => (p.kind === 'terms' && p.version === aceite.terms) || (p.kind === 'privacy' && p.version === aceite.privacy));
}

/* Uma execução por vez no módulo: se a tela for refeita no meio (Voltar, F5 rápido, evento do navegador), a nova tela espera a mesma chamada. */
let voo = null;

/* Executa a partir da etapa 'claim' ou 'me'. Devolve um resultado; quem navega é a tela. mem guarda a etapa e o que foi lido ANTES de qualquer limpeza. */
async function executar(api, mem) {
  if (mem.etapa === 'claim') {
    const r = await api.claim(getToken());
    if (r.kind === 'forbidden' || r.kind === 'sessao') return { t: 'sessao' };
    if (r.kind === 'email_not_confirmed') return { t: 'naoconfirmado' };
    if (r.kind === 'rede') return { t: 'rede' };
    if (r.kind === 'invite_unavailable') clearToken(); /* o convite já não serve; o fluxo segue em invest_me */
    mem.etapa = 'me';
  }
  const m = await api.me();
  if (m.kind === 'sessao') return { t: 'sessao' };
  if (m.kind === 'forbidden') return { t: 'semacesso' };
  if (m.kind !== 'ok') return { t: 'rede' };
  setPerfil(m.me);
  limparSemAcesso(); /* vínculo feito: a variante antiga de "Sem acesso" não pode voltar depois (I-031 M1) */
  const pend = m.me.pending;
  let aceiteErro = false;
  if (pend.length) {
    const a = getAceite();
    if (!aceiteCompativel(a, pend)) return { t: 'termos', pend };
    const r = await api.acceptTerms(a.terms, a.privacy);
    if (r.kind === 'ok') limparAceite(); else aceiteErro = true; /* o aceite fica na aba para a próxima tentativa */
  }
  clearToken();
  return { t: 'ok', aceiteErro };
}

export const vincular = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let timer = null;
    const clean = () => { if (timer) clearTimeout(timer); timer = null; };
    const sairBtn = h('button', { class: 'iv-link', type: 'button', onclick: () => ctx.sair() }, 'Sair');
    const rodape = () => h('div', { class: 'iv-links' }, sairBtn);
    const show = (titulo, card) => {
      if (dead) return;
      setTitle(titulo);
      mount(ctx.root, pagina(card, { single: true }));
      focusH1(ctx.root);
    };

    function carregando() {
      show('Vinculando conta', cartao(T.carregando, spinner(), rodape()));
    }
    function erroRede(retry) {
      show('Vincular conta', cartao('Vincular conta',
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, T.rede),
          h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo'))),
        rodape()));
    }
    function sucesso(aceiteErro) {
      const raw = ctx.takeReturn();
      const destino = safeReturn(raw) || PAINEL; /* lista branca de novo: nada fora dela passa */
      const aviso = aceiteErro ? h('div', { class: 'iv-msg', role: 'alert' }, alertBox('warn', h('span', null, T.aceite))) : null;
      show('Conta vinculada', cartao(T.ok, aviso,
        h('div', { class: 'iv-actions' }, link('btn lg block', destino, destino === PAINEL ? 'Ir para o painel' : 'Continuar')),
        rodape()));
      /* avança sozinho em 3 s; com aviso do aceite fica na tela até o clique, para dar tempo de ler */
      if (!aceiteErro) timer = setTimeout(() => { if (!dead) ctx.replace(destino); }, AUTO_MS);
    }

    async function rodar(mem) {
      carregando();
      if (!voo) voo = executar(ctx.api, mem).finally(() => { voo = null; });
      const r = await voo;
      if (dead) return;
      if (r.t === 'rede') { erroRede(() => rodar(mem)); return; } /* mem.etapa fica onde parou: o claim só se repete se foi ele que falhou */
      if (r.t === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.t === 'naoconfirmado') { setNaoConfirmado(mem.sessEmail); await ctx.sair({ keepReturn: true }); return; }
      if (r.t === 'semacesso') {
        const dif = mem.convEmail && mem.sessEmail && mem.convEmail !== mem.sessEmail;
        setSemAcesso(dif ? 'outro-email' : 'padrao', dif ? maskEmail(mem.convEmail) : '');
        ctx.replace('#/sem-acesso');
        return;
      }
      if (r.t === 'termos') { setTermos(r.pend, safeReturn(ctx.takeReturn()) || PAINEL); clearToken(); ctx.replace('#/termos'); return; }
      sucesso(r.aceiteErro);
    }

    (async () => {
      carregando();
      const s = await ctx.api.getSession();
      if (dead) return;
      if (!s) { setAviso('sessao'); ctx.replace('#/entrar'); return; }
      /* e-mails lidos ANTES de qualquer limpeza do token: a comparação da variante "e-mail diferente" usa o convite que o usuário viu na 1.1 */
      const tok = getToken();
      const hit = tok ? peekConvite(tok) : null;
      const conv = hit && hit.status === 'ok' ? normEmail(hit.invite.email) : '';
      const sess = s.user && typeof s.user.email === 'string' ? normEmail(s.user.email) : '';
      rodar({ etapa: 'claim', convEmail: isEmail(conv) ? conv : '', sessEmail: isEmail(sess) ? sess : '' });
    })();
    return () => { dead = true; clean(); };
  },
};
