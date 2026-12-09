/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261209j';
import * as api from './lib/api.js?v=20261209j';
import { focusH1 } from './lib/ui.js?v=20261209j';
import { convite } from './views/convite.js?v=20261209j';
import { criar } from './views/criar.js?v=20261209j';
import { entrar } from './views/entrar.js?v=20261209j';
import { vincular } from './views/vincular.js?v=20261209j';
import { recuperar } from './views/recuperar.js?v=20261209j';
import { conta } from './views/conta.js?v=20261209j';
import { novaSenha } from './views/nova-senha.js?v=20261209j';
import { semAcesso } from './views/sem-acesso.js?v=20261209j';
import { termos } from './views/termos.js?v=20261209j';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261209j';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { convite, criar, entrar, vincular, recuperar, novaSenha, conta, semAcesso, termos, emBreve, naoEncontrada }, cfg }).start();
