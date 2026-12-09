/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209c';
import * as api from './lib/api.js?v=20261209c';
import { focusH1 } from './lib/ui.js?v=20261209c';
import { convite } from './views/convite.js?v=20261209c';
import { criar } from './views/criar.js?v=20261209c';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209c';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, emBreve, naoEncontrada }, cfg }).start();
