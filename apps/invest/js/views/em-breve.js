/* Telas provisórias: rotas da Parte 2, ainda não construídas. Sempre com saída (nenhum beco sem saída). */
import { h, mount, setTitle, pagina, cartaoI, linkSeta, link } from '../lib/ui.js?v=20261213a';
import { getToken } from '../lib/token.js?v=20261213a';

const TITULOS = {
  '#/painel': 'Painel',
  '#/criar': 'Criar conta',
};

export const emBreve = {
  render(ctx) {
    setTitle(TITULOS[ctx.route] || 'Em breve');
    let acoes;
    let titulo = 'Esta etapa ainda não está disponível';
    let corpo = h('p', { class: 'iv-lead' }, 'Ela será liberada em breve.');
    if (ctx.route === '#/painel') {
      /* rota privada (quem chegou aqui tem sessão): a saída vive na Conta (1.6), que também troca a senha e liga a verificação em duas etapas */
      acoes = [link('btn secondary lg block', '#/conta', 'Conta')];
    } else {
      /* com convite na aba: volta ao convite; sem convite: vai à entrada */
      const [rotulo, href] = getToken() ? ['Voltar ao convite', '#/convite'] : ['Entrar', '#/entrar'];
      acoes = [link('btn lg block', href, rotulo)];
    }
    mount(ctx.root, pagina(cartaoI('controle', titulo, corpo,
      h('div', { class: 'iv-actions' }, ...acoes))));
  },
};

export const naoEncontrada = {
  render(ctx) {
    setTitle('Página não encontrada');
    mount(ctx.root, pagina(cartaoI('lock', 'Página não encontrada',
      h('p', { class: 'iv-lead' }, 'Não encontramos esta página.'),
      h('div', { class: 'iv-actions' }, link('btn lg block', '#/entrar', 'Ir para o início')))));
  },
};
