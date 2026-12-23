/* Lottus Invest: entrada. Cria o cliente e inicia as rotas. */
import { createRouter } from './lib/router.js?v=20261223a';
import * as api from './lib/api.js?v=20261223a';
import { focusH1 } from './lib/ui.js?v=20261223a';
import { convite } from './views/convite.js?v=20261223a';
import { criar } from './views/criar.js?v=20261223a';
import { entrar } from './views/entrar.js?v=20261223a';
import { vincular } from './views/vincular.js?v=20261223a';
import { recuperar } from './views/recuperar.js?v=20261223a';
import { painel } from './views/painel.js?v=20261223a';
import { evolucao } from './views/evolucao.js?v=20261223a';
import { debenture } from './views/debenture.js?v=20261223a';
import { informe } from './views/informe.js?v=20261223a';
import { movimentacoes } from './views/movimentacoes.js?v=20261223a';
import { codigoPasso } from './views/codigo.js?v=20261223a';
import { conta } from './views/conta.js?v=20261223a';
import { novaSenha } from './views/nova-senha.js?v=20261223a';
import { semAcesso } from './views/sem-acesso.js?v=20261223a';
import { termos } from './views/termos.js?v=20261223a';
import { emBreve, naoEncontrada } from './views/em-breve.js?v=20261223a';

const root = document.getElementById('invest');
const cfg = window.LOTTUS_CONFIG || {};
api.initApi(cfg);
document.getElementById('skip').addEventListener('click', () => focusH1(root));
createRouter({ root, api, views: { painel, debenture, evolucao, informe, movimentacoes, codigoPasso, convite, criar, entrar, vincular, recuperar, novaSenha, conta, semAcesso, termos, emBreve, naoEncontrada }, cfg }).start();
