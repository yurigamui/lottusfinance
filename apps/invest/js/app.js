/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=d29ef0dedf';
import * as api from './lib/api.js?v=d29ef0dedf';
import { focusH1 } from './lib/ui.js?v=d29ef0dedf';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=d29ef0dedf'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=d29ef0dedf'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=d29ef0dedf'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=d29ef0dedf'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=d29ef0dedf'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=d29ef0dedf'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=d29ef0dedf'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=d29ef0dedf'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=d29ef0dedf'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=d29ef0dedf'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=d29ef0dedf'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=d29ef0dedf'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=d29ef0dedf'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=d29ef0dedf'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=d29ef0dedf'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=d29ef0dedf'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=d29ef0dedf'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
