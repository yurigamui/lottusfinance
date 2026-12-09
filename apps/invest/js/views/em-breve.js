/* Telas provisórias: rotas das seções 1.3 a 1.8, ainda não construídas. Sempre com saída (nenhum beco sem saída). */
import { h, mount, setTitle, pagina, cartao, link } from '../lib/ui.js?v=20261209c';
import { getToken } from '../lib/token.js?v=20261209c';
import { takeAviso } from '../lib/aviso.js?v=20261209c';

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
    /* aviso do link do e-mail (confirmado / link vencido): uma vez só, no alerta do topo de #/entrar (a seção 1.3 herda este lugar) */
    const av = ctx.route === '#/entrar' ? takeAviso() : null;
    mount(ctx.root, pagina(cartao('Esta etapa ainda não está disponível',
      av ? h('p', { class: 'iv-alert ' + av.tipo, role: av.tipo === 'ok' ? 'status' : 'alert' }, av.texto) : null,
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
