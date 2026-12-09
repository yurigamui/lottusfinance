/* Telas provisórias: rotas das seções 1.3 a 1.8, ainda não construídas. Sempre com saída (nenhum beco sem saída). */
import { h, mount, setTitle, pagina, cartao, link } from '../lib/ui.js?v=20261209e';
import { getToken } from '../lib/token.js?v=20261209e';
import { getSemAcesso } from '../lib/estado.js?v=20261209e';

const TITULOS = {
  '#/painel': 'Painel',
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
    let titulo = 'Esta etapa ainda não está disponível';
    let corpo = h('p', { class: 'iv-lead' }, 'Ela será liberada em breve.');
    if (ctx.route === '#/painel' || ctx.route === '#/conta') {
      /* rota privada (quem chegou aqui tem sessão): sempre há saída */
      acoes = [h('button', { class: 'btn secondary lg block', type: 'button', onclick: () => ctx.sair() }, 'Sair')];
    } else if (ctx.route === '#/sem-acesso' && getSemAcesso()) {
      /* variante vinda do vínculo (1.4), só da memória; o texto final e o contato do fundo são da seção 1.7 */
      const v = getSemAcesso();
      titulo = 'Sem acesso por enquanto';
      corpo = h('p', { class: 'iv-lead' }, v.variante === 'outro-email'
        ? ['Este convite é para outro e-mail (', h('strong', null, v.email), '). Saia e entre com o e-mail correto.']
        : 'Esta conta ainda não está ligada a um cadastro de investidor. Peça um convite ao fundo para continuar.');
      acoes = [h('button', { class: 'btn lg block', type: 'button', onclick: () => ctx.sair() }, v.variante === 'outro-email' ? 'Sair e entrar com outro e-mail' : 'Sair')];
    } else {
      /* com convite na aba: volta ao convite; sem convite: vai à entrada */
      const [rotulo, href] = getToken() ? ['Voltar ao convite', '#/convite'] : ['Entrar', '#/entrar'];
      acoes = [link('btn lg block', href, rotulo)];
    }
    mount(ctx.root, pagina(cartao(titulo, corpo,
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
