/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=b46852538b';
import * as api from './lib/api.js?v=b46852538b';
import { focusH1 } from './lib/ui.js?v=b46852538b';

/* cada tela só é baixada quando a rota pede; depois de carregada, devolve a tela direto (sem esperar) */
const lazy = (carregar, nome) => { let pronta = null; return () => pronta || carregar().then((m) => { pronta = m[nome]; return pronta; }); };
const views = {
  convite: lazy(() => import('./views/convite.js?v=b46852538b'), 'convite'),
  criar: lazy(() => import('./views/criar.js?v=b46852538b'), 'criar'),
  entrar: lazy(() => import('./views/entrar.js?v=b46852538b'), 'entrar'),
  vincular: lazy(() => import('./views/vincular.js?v=b46852538b'), 'vincular'),
  recuperar: lazy(() => import('./views/recuperar.js?v=b46852538b'), 'recuperar'),
  painel: lazy(() => import('./views/painel.js?v=b46852538b'), 'painel'),
  evolucao: lazy(() => import('./views/evolucao.js?v=b46852538b'), 'evolucao'),
  debenture: lazy(() => import('./views/debenture.js?v=b46852538b'), 'debenture'),
  informe: lazy(() => import('./views/informe.js?v=b46852538b'), 'informe'),
  movimentacoes: lazy(() => import('./views/movimentacoes.js?v=b46852538b'), 'movimentacoes'),
  codigoPasso: lazy(() => import('./views/codigo.js?v=b46852538b'), 'codigoPasso'),
  conta: lazy(() => import('./views/conta.js?v=b46852538b'), 'conta'),
  novaSenha: lazy(() => import('./views/nova-senha.js?v=b46852538b'), 'novaSenha'),
  semAcesso: lazy(() => import('./views/sem-acesso.js?v=b46852538b'), 'semAcesso'),
  termos: lazy(() => import('./views/termos.js?v=b46852538b'), 'termos'),
  emBreve: lazy(() => import('./views/em-breve.js?v=b46852538b'), 'emBreve'),
  naoEncontrada: lazy(() => import('./views/em-breve.js?v=b46852538b'), 'naoEncontrada'),
};
const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views, cfg }).start();
