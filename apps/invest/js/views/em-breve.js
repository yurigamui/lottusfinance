/* Telas provisórias: rotas das seções 1.2 a 1.8, ainda não construídas. Sempre com saída (nenhum beco sem saída). */
import { h, mount, setTitle, pagina, cartao, link } from '../lib/ui.js?v=20261209a';
import { getToken } from '../lib/token.js?v=20261209a';

const TITULOS = {
  '#/entrar': 'Entrar',
  '#/criar': 'Criar conta',
  '#/recuperar': 'Recuperar senha',
  '#/nova-senha': 'Nova senha',
  '#/termos': 'Termos e Privacidade',
  '#/privacidade': 'Privacidade',
  '#/sem-acesso': 'Sem acesso',
  '#/conta': 'Conta',
};

export const emBreve = {
  render(ctx) {
    setTitle(TITULOS[ctx.route] || 'Em breve');
    /* com convite na aba: volta ao convite; sem convite: vai à entrada (e, estando nela, ao convite, que tem saída) */
    const comConvite = !!getToken();
    const [rotulo, href] = comConvite || ctx.route === '#/entrar' ? ['Voltar ao convite', '#/convite'] : ['Entrar', '#/entrar'];
    mount(ctx.root, pagina(cartao('Esta etapa ainda não está disponível',
      h('p', { class: 'iv-lead' }, 'Ela será liberada em breve.'),
      h('div', { class: 'iv-actions' }, link('btn lg block', href, rotulo))), { single: true }));
  },
};

export const naoEncontrada = {
  render(ctx) {
    setTitle('Página não encontrada');
    mount(ctx.root, pagina(cartao('Página não encontrada',
      h('p', { class: 'iv-lead' }, 'Não encontramos esta página.'),
      h('div', { class: 'iv-actions' }, link('btn lg block', '#/entrar', 'Ir para o início'))), { single: true }));
  },
};
