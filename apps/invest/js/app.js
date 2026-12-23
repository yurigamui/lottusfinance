/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=b11646b22e';
import * as api from './lib/api.js?v=b11646b22e';
import { focusH1 } from './lib/ui.js?v=b11646b22e';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=b11646b22e'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=b11646b22e'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=b11646b22e'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=b11646b22e'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=b11646b22e'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=b11646b22e'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=b11646b22e'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=b11646b22e'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=b11646b22e'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=b11646b22e'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=b11646b22e'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=b11646b22e'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=b11646b22e'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=b11646b22e'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=b11646b22e'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=b11646b22e'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=b11646b22e'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
