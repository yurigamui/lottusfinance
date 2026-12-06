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
check('aal2_required vira texto em PT-BR (verificação em duas etapas, sessão do Admin, equipe técnica)', /duas etapas/.test(m) && /sess[ãa]o do Admin/.test(m) && /equipe técnica/.test(m), m);
check('ciclo 4 (F1): o texto NÃO promete um caminho inexistente (nada de "digitando o código", "entre de novo", campo ou botão que o Admin não oferece)', !/digit|entre de novo|saia/i.test(m), m);
check('o texto não contém o código cru nem inglês', !/aal2_required|aal2|insufficient|required/i.test(m), m);
check('aal2_required dentro de uma mensagem maior também é traduzido', BO && /duas etapas/.test(BO.message(new Error('PGRST: aal2_required (400)'))));
check('mfa_required continua com o texto antigo (política require_mfa intocada)', BO && BO.message(new Error('mfa_required')) === 'Confirme o código do autenticador para continuar.');
const app = fs.readFileSync(path.join(ADM, 'js/app.js'), 'utf8');
check('app.js: sem ramo especial/botão "Entrar de novo" (era beco sem saída com require_mfa=false); aal2_required cai no errorCard padrão com "Tentar de novo", sem signOut', !/data-relogin|Entrar de novo/.test(app) && /el\.innerHTML = window\.BO\.ui\.errorCard\(message\(e\)\)/.test(app) && !/aal2_required[^\n]*signOut/.test(app));
check('app.js: o signOut(true) de mfa_required|forbidden|JWT|session|not_authenticated continua como na main', /mfa_required\|forbidden\|JWT\|session\|not_authenticated\/i\.test\(e\.message \|\| ''\)\) \{ signOut\(true\)/.test(app));
check('app.js: a condição da etapa do código (me.require_mfa) não foi alterada', /if \(me\.require_mfa && aal\.currentLevel !== 'aal2'\) return renderMfa\(\);/.test(app));
const idx = fs.readFileSync(path.join(ADM, 'index.html'), 'utf8');
check('index.html: core.js, mensageria.js e app.js com ?v=20261201b e UMA só vez cada (o merge com a main tinha duplicado as tags)', ['core', 'mensageria', 'app'].every((n) => (idx.match(new RegExp('js/' + n + '\\.js\\?v=', 'g')) || []).length === 1 && new RegExp('js/' + n + '\\.js\\?v=20261201b').test(idx)) && !/\bui\.js"/.test(idx));
const men = fs.readFileSync(path.join(ADM, 'js/mensageria.js'), 'utf8');
check('mensageria.js passa os erros por B.message (salvar e ligar/desligar)', (men.match(/B\.message\(/g) || []).length >= 2);
const linha = men.split('\n').find((l) => /rpc\('sign_root_add'/.test(l) || /Certificado inválido/.test(l) && /catch/.test(l)) || '';
const rx = (men.match(/catch \(x\) \{ err\.hidden = false; err\.textContent = \/([^\n]*?)\/i\.test/) || [])[1];
check('M1 (ciclo 4): sign_root_add NÃO engole aal2_required como "Certificado inválido": o catch separa erro de permissão/MFA/rede (B.message) do erro de PEM', !!rx && (() => { const r = new RegExp(rx, 'i'); return r.test('aal2_required') && r.test('insufficient_level') && r.test('Failed to fetch') && !r.test('invalid_pem') && !r.test('Error: certificate'); })(), rx);
const ex = (men.match(/err\.textContent = \/[^\n]*? \? B\.message\(x\) : 'Certificado inválido\. Cole o PEM completo\.'/) || [])[0];
check('M1: o ramo traduz com B.message(x) e o texto de PEM inválido só aparece para os demais erros', !!ex);
done();
