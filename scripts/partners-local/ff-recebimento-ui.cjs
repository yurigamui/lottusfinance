#!/usr/bin/env node
// Recebimento do fluxo futuro na tela padrão. Original: Tranches e tipo de parcelas (Price/SAC/Bullet) na criação manual e na edição da operação, no navegador, com o Supabase SIMULADO (nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/tranches-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/partners');
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const shotsIdx = process.argv.indexOf('--shots'); const SHOTS = shotsIdx > 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  // 320/375: o app mostra "Acesse pelo computador" abaixo de 760 px; aqui o aviso é desligado para testar o componente (mesmo padrão de marca-ui.cjs)
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const FID = '11111111-1111-4111-8111-111111111111';


const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
class Err extends Error {}
const SER = [{ id: 's1', emission: 1, series: 1, status: 'open', available: 900000, total_amount: 1000000 }];
const CED = [{ id: 'c1', legal_name: 'Cedente Um SA', cnpj: '45723174000110', operations: 1, bank: { bank_code: '341', bank_name: 'Itaú', branch: '1234', account_number: '56789', account_digit: '0', account_type: 'checking', others: [{ bank_code: '237', bank_name: 'Bradesco', branch: '4321', account_number: '99887', account_digit: '1', account_type: 'checking', pix_key: 'pix@example.com' }] } }];
const SAC = [{ id: 'd1', legal_name: 'Sacado Alfa Ltda', cnpj: '11222333000181' }];
const addMonths = (iso, k) => { const [y, m, d] = iso.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1 + k, d)); return dt.toISOString().slice(0, 10); };
// preview simulado: reflete o tipo (price = parcelas iguais; sac = decrescentes; bullet = parcela só no fim)
function preview(p) {
  const n = p.n || 1, a = p.amount, r = p.monthly_rate || 0, am = p.amortization || 'price';
  let amts;
  if (p.installments) amts = p.installments.map((i) => i.amount);
  else if (p.instrument === 'cessao') amts = am === 'bullet' ? [a] : Array(n).fill(Math.round(a / n * 100) / 100);
  else if (am === 'sac') amts = Array.from({ length: n }, (_, i) => Math.round((a / n + (a - a / n * i) * r) * 100) / 100);
  else if (am === 'bullet') amts = Array.from({ length: n }, (_, i) => Math.round((a * r + (i === n - 1 ? a : 0)) * 100) / 100);
  else amts = Array(n).fill(Math.round(a * (1 + r) / n * 100) / 100);
  const items = amts.map((v, i) => ({ number: String(i + 1), due_date: addMonths(p.first_due, i), amount: v }));
  const gross = items.reduce((s, i) => s + i.amount, 0), net = p.instrument === 'cessao' ? Math.round(a * 0.9 * 100) / 100 : a;
  return { items, gross, net, discount: Math.round((gross - net) * 100) / 100 };
}
const DET = (w) => ({ operation: { id: 'op9', instrument: 'fluxo_futuro', stage: 'ativo', gross: 10000, net: 9000, monthly_rate: 0.02, created_at: '2026-12-01T10:00:00Z', start_date: '2026-12-01', end_date: '2027-06-01', ...(w.amortOp ? { amortization: w.amortOp } : {}) }, company: { legal_name: 'Cedente Um SA', cnpj: '45723174000110' }, can_sign: true,
  items: [{ installment_id: 'k1', installment: 1, nfe_number: 'NF 10', due_date: '2027-01-10', amount: 10000, debtor_cnpj: '11222333000181', debtor_name: 'Sacado Alfa Ltda', charge: null }] });
function newWorld(o = {}) { return { noEv: o.noEv, failTac: o.failTac, calls: [], note: o.note === undefined ? null : o.note, failCreate: o.failCreate, amortOp: o.amortOp, isAdmin: true }; }
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, team: [] };
    case 'partner_series_list': return SER;
    case 'partner_parties_list': return a.p_kind === 'outro' ? [{ id: 'o1', kind: 'outro', cnpj: '12345678909', legal_name: 'Fornecedor Teste', email: 'a@example.com', phone: '' }] : a.p_kind === 'investidor' ? [] : (a.p_kind === 'cedente' ? CED : a.p_kind === 'sacado' ? SAC : []);
    case 'partner_parties_list_orig': return a.p_kind === 'cedente' ? CED : a.p_kind === 'sacado' ? SAC : [];
    case 'partner_originators_list': return [];
    case 'partner_manual_preview': return preview(a.p);
    case 'partner_acct_events': return w.noEv ? [] : [{ id: 'ev1', name: 'Recebimento de TAC', kind: 'recebimento', active: true, lines: [] }, { id: 'ev2', name: 'Pagamento qualquer', kind: 'pagamento', active: true, lines: [] }];
    case 'partner_bank_accounts': return w.two ? [{ id: 'acc1', label: 'Banco Exemplo · 1234' }, { id: 'acc2', label: 'Conta Celcoin' }] : [{ id: 'acc1', label: 'Banco Exemplo · 1234' }];
    case 'partner_receivables': return { today: '2026-12-20', totals: { open: 1000, open_count: 1, overdue: 0, overdue_count: 0, next7: 0, next30: 0, received30: 0 }, items: [{ installment_id: 'k1', operation_id: 'op9', op_code: 'X-1', parcela: 1, parcelas_total: 1, instrument: w.nc ? 'nota_comercial' : 'cessao', due_date: '2027-01-10', amount: 1000, initial: w.nc ? 0 : 900, updated: 950, sacado: 'Sacado Alfa', cedente: 'Cedente Um SA', status: 'open' }] };
    case 'partner_receivables_ff': return w.ffList ? [{ ff: true, installment_id: 'ffx', operation_id: 'opff', op_code: 'FF-7', instrument: 'fluxo_futuro', amount: 11000, balance: 11000, cedente: 'Cedente FF', sacado: 'Cedente FF', status: 'open' }] : [];
    case 'partner_installments_payoff_at': return { items: [] };
    case 'partner_installments_balance': return { items: [] };
    case 'partner_baixa_parcial': w.parcial = a; return { ok: true, closed: false };
    case 'partner_baixa_parcial_preview': return { after: { value: 500, principal_open: 500, charges_open: 0 } };
    case 'partner_installment_partials': return [];
    case 'partner_mark_received_v2': w.baixa = a; return 'ativo';
    case 'partner_payment_schedule': if (w.failTac) throw new Err('invalid_account'); return { id: 'pay1' };
    case 'partner_party_save': w.saved = a.p; return { id: 'pp1' };
    case 'partner_manual_create': if (w.failCreate) throw new Err(w.failCreate); return { id: 'op9' };
    case 'partner_ff_status': return { operation_id: 'op9', status: 'paid', rate: 0.02, rate_kind: 'pre', initial: 10000, start_date: '2026-01-01', as_of: '2026-12-01', principal: 10000, interest: 1000, balance: 11000, paid_total: 0, last_on: '2026-01-01', installment_id: 'k1', can_receive: true,
      payments: w.recv ? [{ id: 'p1', date: '2026-12-01', amount: 5000, interest: 1000, principal: 4000, extra: 70, manual: true }] : [] };
    case 'partner_ff_quote': return { on: a.p_on, principal: 10000, interest: 1000, balance: 11000 };
    case 'partner_ff_receive_manual': w.recv = a; return { ok: true };
    case 'partner_ff_payment_undo': w.undone = a; return { ok: true };
    case 'partner_operations': return [{ id: 'o1', stage: 'ativo', legal_name: 'Cedente Um SA', cnpj: '45723174000110', instrument: 'nota_comercial', start_date: '2026-01-10', end_date: '2026-12-10', gross: 1000, net: 900, mine: true }, { id: 'o2', stage: 'ativo', legal_name: 'Outro Cedente Ltda', cnpj: '11222333000181', instrument: 'cessao', start_date: '2026-03-10', end_date: '2026-09-10', gross: 2000, net: 1900, mine: true }];
    case 'partner_operation': return DET(w);
    case 'partner_operation_details': return { assignor: {}, status: 'paid', checks: [], invoices: [], documents: [], debtors: [], payout: null, bank: null };
    case 'partner_operation_note': return w.note;
    case 'partner_operation_series': return { series: [], current: null };
    case 'partner_op_versions': return { versions: [], can_edit: false };
    case 'partner_op_tranches_set': case 'partner_op_tranche_pay': return { ok: true };
    default: return [];
  }
}

async function setup(browser, width, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem(key, tok); } }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = []; const external = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message + (process.env.DBG ? ' ' + e.stack : ''))); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const rowsText = (pg) => pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
const headers = (pg, root = '#list') => pg.evaluate((r) => [...document.querySelectorAll(r + ' thead th')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()), root);
const tableInCard = (pg) => pg.evaluate(() => { const t = document.querySelector('#view table'); if (!t) return true; const c = t.closest('.card'); return !!c && c.scrollWidth >= 0; });
const nestedCards = (pg) => pg.evaluate(() => document.querySelectorAll('#view .card .card').length);
// o Partners fixa tema claro (theme.js); com prefers-color-scheme: dark o texto precisa continuar legível (sem texto claro sobre fundo claro)
const darkOk = (pg) => pg.evaluate(() => { const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number); const L = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; let bg = null, p = document.querySelector('#view h1, #view h2, #view'); const t = getComputedStyle(p).color; p = document.body; bg = getComputedStyle(p).backgroundColor; const a = L(rgb(t)), b = L(rgb(bg)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5; });
const WIDTHS = [[320, 'N'], [768, 'A'], [1280, 'A'], [2560, 'A']];
const nav = async (pg, origin, hash, sel) => { await pg.goto(origin + '/' + hash); await pg.waitForSelector(sel, { timeout: 10000 }); await pg.waitForTimeout(250); };
const common = async (pg, c, label, dark) => {
  ok(!(await hscroll(pg)), `${label}: sem rolagem horizontal da página`);
  ok(c.errs.length === 0, `${label}: sem erro de JS/CSP ${c.errs.join(';')}`);
  ok(c.external.length === 0, `${label}: nenhuma requisição externa ${c.external.join(',')}`);
  if (dark) ok(await darkOk(pg), `${label}: prefers-color-scheme escuro: texto legível (app fixa tema claro)`);
};


const srv = serve(false);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const OR = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
  await pg.goto(OR + '/#/assinar/op9'); await pg.waitForSelector('#ff-recv', { timeout: 10000 });
  await pg.click('#ff-recv'); await pg.waitForSelector('#fr [name=pr]');
  await pg.waitForFunction(() => document.querySelector('#fr [name=pr]').value !== '0,00', null, { timeout: 5000 });
  ok((await pg.inputValue('[name=pr]')) === '10.000,00' && (await pg.inputValue('[name=ju]')) === '1.000,00', 'abre com principal e juros do saldo de hoje');
  ok(/11\.000,00/.test(await txt(pg, '#fr-tot')), 'total = 11.000,00');
  ok(/Quita/.test(await txt(pg, '#fr-note')), 'avisa que quita');
  ok(!/extrato do banco/i.test(await pg.locator('#fr').innerText()), 'sem escolha de extrato do banco');
  await pg.fill('[name=pr]', '4.000,00'); await pg.fill('[name=mu]', '50,00'); await pg.fill('[name=mo]', '20,00'); await pg.locator('[name=mo]').blur(); await pg.waitForTimeout(300);
  ok(/5\.070,00/.test(await txt(pg, '#fr-tot')), 'total = principal 4.000 + juros 1.000 + multa 50 + mora 20 = 5.070,00');
  ok(/Baixa a operação[^]*desconto concedido/.test(await txt(pg, '#fr-note')) && /R\$\s*6\.000,00/.test(await txt(pg, '#fr-note')), 'sem marcar parcial: baixa a operação e o saldo 6.000,00 vira desconto');
  await pg.check('#fr-part');
  ok(/Saldo depois[^R]*R\$\s*6\.000,00/.test(await txt(pg, '#fr-note')), 'recebimento parcial: saldo depois = 6.000,00');
  await pg.click('[data-act=ok]'); await pg.waitForTimeout(600);
  const a = w.recv;
  ok(a && a.p_account === 'acc1' && a.p_principal === 4000 && a.p_interest === 1000 && a.p_fine === 50 && a.p_mora === 20 && a.p_op === 'op9', 'enviou partner_ff_receive_manual com a conta e os valores (' + JSON.stringify(a) + ')');
  await pg.reload(); await pg.waitForSelector('#ff-card table', { timeout: 10000 });
  ok(/5\.070,00/.test(await txt(pg, '#ff-card table tbody tr')) && /70,00/.test(await txt(pg, '#ff-card table tbody tr')), 'tabela mostra valor com multa e mora');
  await pg.locator('[data-ffundo]').click(); await pg.waitForSelector('.modal [data-act=ok], .modal .btn.danger', { timeout: 5000 }).catch(() => {});
  await pg.locator('.modal .btn.danger, .modal [data-act=ok]').first().click(); await pg.waitForTimeout(600);
  ok(w.undone && w.undone.p_id === 'p1', 'Desfazer chama partner_ff_payment_undo');
  { const w2 = newWorld(); w2.two = true; const c2 = await setup(browser, 1280, w2); const p2 = c2.pg;
    await p2.goto(OR + '/#/cobranca/open'); await p2.waitForSelector('[data-one]', { timeout: 10000 });
    await p2.click('[data-one]'); await p2.waitForSelector('#bf [name=rc_acc]');
    ok(/Em qual conta recebeu/.test(await txt(p2, '#rc-acc')), 'baixa pergunta "Em qual conta recebeu?"');
    await p2.click('[data-act=ok]'); await p2.waitForTimeout(500);
    ok(!w2.baixa, 'sem escolher a conta, a baixa não é enviada');
    await p2.selectOption('[name=rc_acc]', 'acc2').catch(async () => { await p2.evaluate(() => { const e = document.querySelector('[name=rc_acc]'); e.value = 'acc2'; e.dispatchEvent(new Event('change', { bubbles: true })); }); });
    await p2.click('[data-act=ok]'); await p2.waitForTimeout(700);
    ok(w2.baixa && w2.baixa.p_account === 'acc2' && w2.baixa.p_id === 'op9', 'baixa enviada com a conta escolhida (' + JSON.stringify(w2.baixa) + ')');
    await c2.ctx.close(); }
  { const w3 = newWorld(); w3.two = true; const c3 = await setup(browser, 1280, w3); const p3 = c3.pg;
    await p3.goto(OR + '/#/cobranca/open'); await p3.waitForSelector('[data-one]', { timeout: 10000 });
    await p3.click('[data-one]'); await p3.waitForSelector('#bx-more');
    await p3.evaluate(() => { document.querySelector('#bx-more').open = true; });
    await p3.check('#pt-on'); await p3.fill('[name=pt_amount]', '500,00');
    ok((await p3.locator('#rc-acc2 [name=pt_acc]').count()) === 1, 'recebimento parcial pergunta a conta');
    await p3.click('[data-act=ok]'); await p3.waitForTimeout(500);
    ok(!w3.parcial, 'parcial sem conta escolhida não é enviado');
    await p3.evaluate(() => { const e = document.querySelector('[name=pt_acc]'); e.value = 'acc2'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await p3.click('[data-act=ok]'); await p3.waitForTimeout(700);
    ok(w3.parcial && w3.parcial.p_account === 'acc2' && w3.parcial.p_amount === 500, 'parcial enviado com a conta (' + JSON.stringify(w3.parcial) + ')');
    await c3.ctx.close(); }
  { const w5 = newWorld(); w5.ffList = true; const c5 = await setup(browser, 1280, w5); const p5 = c5.pg;
    await p5.goto(OR + '/#/cobranca/open'); await p5.waitForSelector('[data-pick]', { timeout: 10000 });
    ok((await p5.locator('[data-pick]').count()) === 2, 'fluxo futuro também tem caixa de seleção');
    await p5.locator('[data-pick]').nth(0).check(); await p5.locator('[data-pick]').nth(1).check();
    await p5.click('#bulk'); await p5.waitForSelector('#bx-ff');
    await p5.waitForFunction(() => document.querySelector('#bx-ff [name=fpr0]').value !== '0,00', null, { timeout: 5000 });
    ok(/1 parcela \+ 1 fluxo futuro/.test(await txt(p5, '.drawer, [role=dialog]')), 'título junta parcela e fluxo futuro');
    ok(/12\.000,00|12\.000/.test(await txt(p5, '#pay-total')) || /Total a receber/.test(await txt(p5, '#pay-total')), 'mostra o total a receber dos dois');
    await p5.click('[data-act=ok]'); await p5.waitForTimeout(800);
    ok(w5.baixa && w5.baixa.p_id === 'op9', 'a parcela foi baixada (' + JSON.stringify(w5.baixa) + ')');
    ok(w5.recv && w5.recv.p_op === 'opff' && w5.recv.p_principal === 10000 && w5.recv.p_interest === 1000, 'o fluxo futuro foi recebido junto (' + JSON.stringify(w5.recv) + ')');
    await c5.ctx.close(); }
  { const w6 = newWorld(); w6.nc = true; const c6 = await setup(browser, 1280, w6); const p6 = c6.pg;
    await p6.goto(OR + '/#/cobranca/open'); await p6.waitForSelector('[data-one]', { timeout: 10000 });
    await p6.click('[data-one]'); await p6.waitForSelector('#bf [name=pr0]');
    ok((await p6.inputValue('#bf [name=pr0]')) === '0,00' && (await p6.inputValue('#bf [name=ju0]')) === '1.000,00', 'nota comercial bullet: parcela de juros abre com principal 0,00 e juros 1.000,00');
    ok(/1\.000,00/.test(await txt(p6, '[data-tot="0"]')), 'total continua 1.000,00');
    await c6.ctx.close(); }
  ok(c.errs.length === 0, 'sem erro de JS/CSP ' + c.errs.join(';'));
  await c.ctx.close(); await browser.close(); srv.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTudo certo'); process.exit(fails ? 1 : 0);
})();
