/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209d';
import * as api from './lib/api.js?v=20261209d';
import { focusH1 } from './lib/ui.js?v=20261209d';
import { convite } from './views/convite.js?v=20261209d';
import { criar } from './views/criar.js?v=20261209d';
import { entrar } from './views/entrar.js?v=20261209d';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209d';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, entrar, emBreve, naoEncontrada }, cfg }).start();
