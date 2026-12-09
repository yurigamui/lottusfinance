/* Telas provisórias: rotas das seções 1.3 a 1.8, ainda não construídas. Sempre com saída (nenhum beco sem saída). */
import { h, mount, setTitle, pagina, cartao, link } from '../lib/ui.js?v=20261209d';
import { getToken } from '../lib/token.js?v=20261209d';

const TITULOS = {
  '#/vincular': 'Vincular conta',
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
    let acoes;
    if (ctx.route === '#/vincular' || ctx.route === '#/conta') {
      /* rota privada (quem chegou aqui tem sessão): sempre há saída. "Continuar" leva à rota pedida antes do login, se houver (lista branca, só em memória). */
      const volta = ctx.getReturn && ctx.getReturn();
      acoes = [
        volta ? link('btn lg block', volta, 'Continuar para onde você estava') : null,
        h('button', { class: 'btn secondary lg block', type: 'button', onclick: () => ctx.sair() }, 'Sair'),
      ];
    } else {
      /* com convite na aba: volta ao convite; sem convite: vai à entrada */
      const [rotulo, href] = getToken() ? ['Voltar ao convite', '#/convite'] : ['Entrar', '#/entrar'];
      acoes = [link('btn lg block', href, rotulo)];
    }
    mount(ctx.root, pagina(cartao('Esta etapa ainda não está disponível',
      h('p', { class: 'iv-lead' }, 'Ela será liberada em breve.'),
      h('div', { class: 'iv-actions' }, ...acoes)), { single: true }));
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
