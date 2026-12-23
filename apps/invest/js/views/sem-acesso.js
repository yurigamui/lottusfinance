/* Seção 1.7: Sem acesso. Rota #/sem-acesso (pública na guarda; a própria tela olha a sessão). Sem formulário e sem dado de investimento.
   Variantes: padrão, e-mail diferente (convite em cache de outro e-mail, só e-mail mascarado) e precisa de convite (sem sessão).
   A tela vinda do vínculo (1.4) ou da Conta (1.6) já traz a variante em memória e não chama o servidor; F5 ou link direto revalida com invest_me (1 chamada).
   O servidor nunca diz a causa real: os textos são fixos. Tudo o que vem de fora entra por nó de texto (textContent). Nada é registrado em console. */
import { h, mount, setTitle, focusH1, pagina, cartaoI, spinner, link } from '../lib/ui.js?v=b11646b22e';
import { getToken } from '../lib/token.js?v=b11646b22e';
import { peekConvite } from '../lib/convite-dados.js?v=b11646b22e';
import { getSemAcesso, setSemAcesso, setPerfil, limparSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { normEmail, isEmail, maskEmail } from '../lib/fmt.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { abrirModal } from '../lib/modal.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';

const T = {
  carregando: 'Verificando seu acesso…',
  titulo: 'Sem acesso por enquanto',
  padrao: 'Esta conta ainda não está ligada a um cadastro de investidor. Peça um convite ao fundo para continuar.',
  convite: 'Para criar sua conta, você precisa do link de convite enviado pelo fundo. Se já tem conta, entre.',
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  servidor: 'O serviço está com problema agora. Tente de novo em instantes.',
  contato: 'Fale com o fundo pelo canal em que você recebeu o convite.',
  sairTitulo: 'Sair da conta?',
  sairTexto: 'Você precisará entrar de novo para ver seus investimentos.',
};

/* e-mail de contato do fundo: só formato simples, sem caractere que abra parâmetro do mailto (assunto/corpo) nem esquema ou caminho (: / \) nem o placeholder [preencher] */
const CONTATO_RE = /^[^\s@<>"',;?&#%:/\\[\]()]+@[^\s@<>"',;?&#%:/\\[\]()]+\.[^\s@<>"',;?&#%:/\\[\]()]+$/;
export const contatoValido = (v) => typeof v === 'string' && v.length <= 254 && CONTATO_RE.test(v.trim());

export const semAcesso = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let modal = null; let ocupado = false; let codigo = null;
    const contato = ctx.cfg && ctx.cfg.contatoFundo;

    const show = (card) => {
      if (dead) return;
      setTitle('Sem acesso');
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };
    const carregando = () => show(cartaoI('lock', T.carregando, spinner()));

    /* contato do fundo: link só se configurado e válido; senão texto neutro (o placeholder nunca aparece) */
    const blocoContato = () => (contatoValido(contato)
      ? h('a', { class: 'btn secondary lg block', href: 'mailto:' + contato.trim(), rel: 'noopener noreferrer' }, 'Falar com o fundo')
      : h('p', { class: 'iv-lead iv-contato' }, T.contato));

    function erroRede(servidor) {
      show(cartaoI('lock', T.titulo,
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, servidor ? T.servidor : T.rede),
          h('button', { class: 'btn secondary', type: 'button', onclick: revalidar }, 'Tentar de novo'))),
        h('div', { class: 'iv-actions' }, blocoContato())));
    }

    function mostrar(v) {
      const outro = v.variante === 'outro-email';
      const corpo = outro
        ? h('p', { class: 'iv-lead', role: 'status' }, 'Este convite é para outro e-mail (', h('strong', null, v.email), '). Saia e entre com o e-mail correto.')
        : h('p', { class: 'iv-lead', role: 'status' }, T.padrao);
      const bSair = h('button', { class: 'btn lg block', type: 'button' }, outro ? 'Sair e entrar com outro e-mail' : 'Sair');
      bSair.addEventListener('click', () => {
        if (ocupado || modal) return;
        if (outro) { ocupado = true; ctx.sair(); return; } /* encerra só a sessão; o token do convite fica na aba (decisão P1) */
        modal = abrirModal({
          host: ctx.root, gatilho: bSair, titulo: T.sairTitulo, texto: T.sairTexto, rotuloOk: 'Sair',
          onCancelar: () => { modal = null; },
          onOk: async () => { if (ocupado) return; ocupado = true; modal.ocupado(true, 'Saindo…'); await ctx.sair({ limpar: true }); },
        });
      });
      show(cartaoI('lock', T.titulo, corpo, h('div', { class: 'iv-actions' }, bSair, blocoContato())));
    }

    function precisaConvite() {
      const comConvite = !!getToken();
      show(cartaoI('lock', T.titulo, h('p', { class: 'iv-lead', role: 'status' }, T.convite),
        h('div', { class: 'iv-actions' },
          comConvite ? link('btn lg block', '#/convite', 'Voltar ao convite') : null,
          link(comConvite ? 'btn secondary lg block' : 'btn lg block', '#/entrar', 'Entrar'),
          blocoContato())));
    }

    /* uma chamada invest_me por revalidação; o resultado fica em memória (estado.js) */
    let voo = false;
    async function revalidar() {
      if (voo || dead) return;
      voo = true; carregando();
      const s = await ctx.api.getSession();
      if (dead) { voo = false; return; }
      if (!s) { voo = false; precisaConvite(); return; }
      const r = await ctx.api.me();
      voo = false;
      if (dead) return;
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      /* sessão aal1 de quem tem fator verificado: passo do código e, no sucesso, repete invest_me (I-024) */
      if (r.kind === 'mfa_required') { codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) revalidar(); } }); return; }
      if (r.kind === 'terms_pending') { setTermos([], '#/painel'); ctx.replace('#/termos'); return; } /* aceite pendente: tela de aceite */
      if (r.kind === 'ok') { setPerfil(r.me); limparSemAcesso(); ctx.replace('#/painel'); return; }
      if (r.kind !== 'forbidden') { erroRede(r.servidor); return; }
      /* e-mail diferente só se o convite em cache da aba ainda existir e o e-mail dele diferir do da sessão */
      const tok = getToken();
      const hit = tok ? peekConvite(tok) : null;
      const conv = hit && hit.status === 'ok' ? normEmail(hit.invite.email) : '';
      const sess = s.user && typeof s.user.email === 'string' ? normEmail(s.user.email) : '';
      const dif = isEmail(conv) && isEmail(sess) && conv !== sess;
      setSemAcesso(dif ? 'outro-email' : 'padrao', dif ? maskEmail(conv) : '');
      mostrar(getSemAcesso());
    }

    (async () => {
      carregando();
      const mem = getSemAcesso();
      if (mem) {
        /* veio do vínculo ou da Conta: variante já conhecida, sem nova chamada ao servidor (só confere que a sessão local existe) */
        const s = await ctx.api.getSession();
        if (dead) return;
        if (!s) { precisaConvite(); return; }
        mostrar(mem);
        return;
      }
      const s = await ctx.api.getSession();
      if (dead) return;
      if (!s) { precisaConvite(); return; }
      const nivel = await ctx.api.acesso();
      if (dead) return;
      if (nivel === 'mfa') { ctx.replace('#/entrar'); return; } /* falta o código de duas etapas: a entrada pede */
      revalidar();
    })();

    return () => { dead = true; if (codigo) { codigo.stop(); codigo = null; } if (modal) { modal.fechar(); modal = null; } };
  },
};
