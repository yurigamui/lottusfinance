/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261223a';
import * as api from './lib/api.js?v=20261223a';
import { focusH1 } from './lib/ui.js?v=20261223a';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=20261223a'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=20261223a'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=20261223a'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=20261223a'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=20261223a'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=20261223a'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=20261223a'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=20261223a'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=20261223a'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=20261223a'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=20261223a'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=20261223a'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=20261223a'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=20261223a'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=20261223a'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=20261223a'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=20261223a'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
