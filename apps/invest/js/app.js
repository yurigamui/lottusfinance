/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209k';
import * as api from './lib/api.js?v=20261209k';
import { focusH1 } from './lib/ui.js?v=20261209k';
import { convite } from './views/convite.js?v=20261209k';
import { criar } from './views/criar.js?v=20261209k';
import { entrar } from './views/entrar.js?v=20261209k';
import { vincular } from './views/vincular.js?v=20261209k';
import { recuperar } from './views/recuperar.js?v=20261209k';
import { conta } from './views/conta.js?v=20261209k';
import { novaSenha } from './views/nova-senha.js?v=20261209k';
import { semAcesso } from './views/sem-acesso.js?v=20261209k';
import { termos } from './views/termos.js?v=20261209k';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209k';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, entrar, vincular, recuperar, novaSenha, conta, semAcesso, termos, emBreve, naoEncontrada }, cfg }).start();
