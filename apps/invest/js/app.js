/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=7748ce79a9';
import * as api from './lib/api.js?v=7748ce79a9';
import { focusH1 } from './lib/ui.js?v=7748ce79a9';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=7748ce79a9'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=7748ce79a9'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=7748ce79a9'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=7748ce79a9'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=7748ce79a9'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=7748ce79a9'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=7748ce79a9'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=7748ce79a9'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=7748ce79a9'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=7748ce79a9'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=7748ce79a9'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=7748ce79a9'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=7748ce79a9'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=7748ce79a9'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=7748ce79a9'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=7748ce79a9'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=7748ce79a9'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
