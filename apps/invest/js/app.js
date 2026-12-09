/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209h';
import * as api from './lib/api.js?v=20261209h';
import { focusH1 } from './lib/ui.js?v=20261209h';
import { convite } from './views/convite.js?v=20261209h';
import { criar } from './views/criar.js?v=20261209h';
import { entrar } from './views/entrar.js?v=20261209h';
import { vincular } from './views/vincular.js?v=20261209h';
import { recuperar } from './views/recuperar.js?v=20261209h';
import { conta } from './views/conta.js?v=20261209h';
import { novaSenha } from './views/nova-senha.js?v=20261209h';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209h';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, entrar, vincular, recuperar, novaSenha, conta, emBreve, naoEncontrada }, cfg }).start();
