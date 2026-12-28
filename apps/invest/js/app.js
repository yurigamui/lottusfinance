/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=24e1922c7f';
import * as api from './lib/api.js?v=24e1922c7f';
import { focusH1 } from './lib/ui.js?v=24e1922c7f';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=24e1922c7f'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=24e1922c7f'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=24e1922c7f'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=24e1922c7f'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=24e1922c7f'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=24e1922c7f'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=24e1922c7f'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=24e1922c7f'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=24e1922c7f'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=24e1922c7f'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=24e1922c7f'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=24e1922c7f'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=24e1922c7f'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=24e1922c7f'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=24e1922c7f'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=24e1922c7f'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=24e1922c7f'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
