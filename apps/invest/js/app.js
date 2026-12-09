/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209g';
import * as api from './lib/api.js?v=20261209g';
import { focusH1 } from './lib/ui.js?v=20261209g';
import { convite } from './views/convite.js?v=20261209g';
import { criar } from './views/criar.js?v=20261209g';
import { entrar } from './views/entrar.js?v=20261209g';
import { vincular } from './views/vincular.js?v=20261209g';
import { recuperar } from './views/recuperar.js?v=20261209g';
import { novaSenha } from './views/nova-senha.js?v=20261209g';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209g';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, entrar, vincular, recuperar, novaSenha, emBreve, naoEncontrada }, cfg }).start();
