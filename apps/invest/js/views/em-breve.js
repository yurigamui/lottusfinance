/* Telas provisórias (por exemplo #/criar sem convite) e página não encontrada. Sempre com saída (nenhum beco sem saída). O Painel já não é provisório (2.4 a 2.7). */
import { h, mount, setTitle, pagina, cartaoI, linkSeta, link } from '../lib/ui.js?v=b11646b22e';
import { getToken } from '../lib/token.js?v=b11646b22e';

const TITULOS = {
  '#/criar': 'Criar conta',
};

export const emBreve = {
  render(ctx) {
    setTitle(TITULOS[ctx.route] || 'Em breve');
    let titulo = 'Esta etapa ainda não está disponível';
    const corpo = h('p', { class: 'iv-lead' }, 'Ela será liberada em breve.');
    /* com convite na aba: volta ao convite; sem convite: vai à entrada */
    const [rotulo, href] = getToken() ? ['Voltar ao convite', '#/convite'] : ['Entrar', '#/entrar'];
    const acoes = [link('btn lg block', href, rotulo)];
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
