/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209a';
import * as api from './lib/api.js?v=20261209a';
import { focusH1 } from './lib/ui.js?v=20261209a';
import { convite } from './views/convite.js?v=20261209a';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209a';

const root = document.getElementById('invest');
api.initApi(window.LOTTUS_CONFIG || {});
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, emBreve, naoEncontrada } }).start();
