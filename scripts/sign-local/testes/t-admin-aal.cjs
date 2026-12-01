// Ciclo 3 da 1.6 (N1 do verificador/auditor): o Admin traduz aal2_required (portão do MFA nas RPCs sign_messaging_* e sign_root_*) para PT-BR, sem código cru e sem derrubar a sessão em silêncio.
// Teste do core.js em vm (sem navegador) e do ramo de app.js; a política require_mfa do Admin NÃO é tocada. Uso: node t-admin-aal.cjs
const { check, done } = require('./lib.cjs');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ADM = path.resolve(__dirname, '../../../apps/admin');
const win = { LOTTUS_CONFIG: { supabaseUrl: 'http://x', supabaseKey: 'k' }, supabase: { createClient: () => ({ auth: {}, rpc: async () => ({}) }) }, sessionStorage: {}, addEventListener() {}, location: { hash: '' } };
win.window = win;
const ctx = vm.createContext({ ...win, document: { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: () => ({ style: {} }) }, console, setTimeout, Intl, Date, URL });
ctx.window = ctx;
try { vm.runInContext(fs.readFileSync(path.join(ADM, 'js/core.js'), 'utf8'), ctx); } catch (e) { console.error('core.js não carregou no vm:', e.message); }
const BO = ctx.BO;
check('core.js expõe BO.message', !!(BO && typeof BO.message === 'function'));
const m = BO ? BO.message(new Error('aal2_required')) : '';
check('aal2_required vira texto em PT-BR (verificação em duas etapas, sair e entrar de novo, código do aplicativo)', /duas etapas/.test(m) && /entre de novo/.test(m) && /aplicativo autenticador/.test(m), m);
check('o texto não contém o código cru nem inglês', !/aal2_required|aal2|insufficient|required/i.test(m), m);
check('aal2_required dentro de uma mensagem maior também é traduzido', BO && /duas etapas/.test(BO.message(new Error('PGRST: aal2_required (400)'))));
check('mfa_required continua com o texto antigo (política require_mfa intocada)', BO && BO.message(new Error('mfa_required')) === 'Confirme o código do autenticador para continuar.');
const app = fs.readFileSync(path.join(ADM, 'js/app.js'), 'utf8');
const ramo = app.slice(app.indexOf("/aal2_required/.test(e.message"), app.indexOf("/aal2_required/.test(e.message") + 700);
check('app.js: o ramo aal2_required mostra o aviso e o botão "Entrar de novo" e NÃO chama signOut automaticamente', /data-relogin/.test(ramo) && /Entrar de novo/.test(ramo) && ramo.indexOf('signOut()') > ramo.indexOf('onclick'));
check('app.js: o signOut genérico de mfa_required|forbidden|JWT|session continua como estava', /mfa_required\|forbidden\|JWT\|session/.test(app));
check('app.js: a condição da etapa do código (me.require_mfa) não foi alterada', /if \(me\.require_mfa && aal\.currentLevel !== 'aal2'\) return renderMfa\(\);/.test(app));
const idx = fs.readFileSync(path.join(ADM, 'index.html'), 'utf8');
check('index.html: core.js e app.js com ?v= novo', /core\.js\?v=20261201a/.test(idx) && /app\.js\?v=20261201a/.test(idx));
const men = fs.readFileSync(path.join(ADM, 'js/mensageria.js'), 'utf8');
check('mensageria.js passa o erro por B.message (a tradução vale para salvar, raízes e ligar/desligar)', (men.match(/B\.message\(/g) || []).length >= 2);
done();
