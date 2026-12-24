#!/usr/bin/env node
// Filtros da lista de Operações. Original: Tranches e tipo de parcelas (Price/SAC/Bullet) na criação manual e na edição da operação, no navegador, com o Supabase SIMULADO (nada toca a produção).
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
const DET = (w) => ({ operation: { id: 'op9', stage: 'ativo', gross: 10000, net: 9000, monthly_rate: 0.02, instrument: 'cessao', created_at: '2026-12-01T10:00:00Z', start_date: '2026-12-01', end_date: '2027-06-01', ...(w.amortOp ? { amortization: w.amortOp } : {}) }, company: { legal_name: 'Cedente Um SA', cnpj: '45723174000110' }, can_sign: true,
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
    case 'partner_bank_accounts': return [{ id: 'acc1', label: 'Banco Exemplo · 1234' }];
    case 'partner_payment_schedule': if (w.failTac) throw new Err('invalid_account'); return { id: 'pay1' };
    case 'partner_party_save': w.saved = a.p; return { id: 'pp1' };
    case 'partner_manual_create': if (w.failCreate) throw new Err(w.failCreate); return { id: 'op9' };
    case 'partner_operations': return [{ id: 'o1', stage: 'ativo', legal_name: 'Cedente Um SA', cnpj: '45723174000110', instrument: 'nota_comercial', start_date: '2026-01-10', end_date: '2026-12-10', gross: 1000, net: 900, mine: true }, { id: 'o2', stage: 'ativo', legal_name: 'Outro Cedente Ltda', cnpj: '11222333000181', instrument: 'cessao', start_date: '2026-03-10', end_date: '2026-09-10', gross: 2000, net: 1900, mine: true }, ...(w.app ? [{ id: 'o3', stage: 'analise', legal_name: 'Cedente do App Ltda', cnpj: '45723174000110', instrument: null, start_date: null, end_date: '2027-03-09', gross: 5500, net: 5218.93, mine: true }] : [])];
    case 'partner_receivables': return w.app ? { totals: {}, items: [{ installment_id: 'p1', operation_id: 'o3', op_code: 'APP1', parcela: 1, parcelas_total: 2, instrument: null, due_date: '2027-02-07', amount: 2750, cedente: 'Cedente do App Ltda', cedente_cnpj: '45723174000110', sacado: 'Sacado Alfa Ltda', sacado_cnpj: '11222333000181', status: 'open' }] } : [];
    case 'partner_operation': { const x = DET(w); if (w.app) Object.assign(x.operation, { id: 'o3', stage: 'analise', instrument: null }); return x; }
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
  await pg.goto(OR + '/#/assinar/todas'); await pg.waitForSelector('#stage-list tbody tr', { timeout: 10000 });
  const n = () => pg.locator('#stage-list tbody tr').count();
  ok((await n()) === 2, 'lista com 2 operações');
  await pg.click('[data-fl-btn=ops]'); await pg.waitForSelector('[data-fl-panel=ops]:not([hidden])');
  await pg.evaluate(() => { const e = document.querySelector('[data-fl-panel=ops] [name=instrument]'); e.value = 'cessao'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  await pg.waitForTimeout(400);
  ok((await n()) === 1 && /Outro Cedente/.test(await txt(pg, '#stage-list tbody tr')), 'filtro por Tipo = Cessão deixa só 1');
  await pg.click('[data-fl-clear=ops]'); await pg.waitForTimeout(400);
  ok((await n()) === 2, 'Limpar filtros volta às 2');
  ok(c.errs.length === 0, 'sem erro de JS/CSP ' + c.errs.join(';'));
  await c.ctx.close();

  // Operação que veio do app: instrument nulo aparece como Cessão na lista, no filtro, no detalhe e na Cobrança
  const w2 = newWorld(); w2.app = true; const a = await setup(browser, 1280, w2); const p2 = a.pg;
  const pick = async (panel) => { await p2.click(`[data-fl-btn=${panel}]`); await p2.waitForSelector(`[data-fl-panel=${panel}]:not([hidden])`); const op = await p2.locator(`[data-fl-panel=${panel}] [name=instrument] option`).allTextContents(); await p2.evaluate((k) => { const e = document.querySelector(`[data-fl-panel=${k}] [name=instrument]`); e.value = 'cessao'; e.dispatchEvent(new Event('change', { bubbles: true })); }, panel); await p2.waitForTimeout(400); return op; };
  await p2.goto(OR + '/#/assinar/todas'); await p2.waitForSelector('#stage-list tbody tr', { timeout: 10000 });
  const appRow = p2.locator('#stage-list tbody tr', { hasText: 'Cedente do App' });
  ok((await appRow.locator('td').nth(1).textContent()) === 'Cessão', 'operação do app: coluna Tipo mostra Cessão');
  if (SHOTS) await p2.screenshot({ path: path.join(SHOTS, 'operacoes-tipo.png') });
  const op = await pick('ops');
  ok(op.filter((x) => x === 'Cessão').length === 1, 'filtro por Tipo traz Cessão uma vez só');
  ok((await p2.locator('#stage-list tbody tr').count()) === 2 && (await appRow.count()) === 1, 'filtro Cessão inclui a operação do app');
  await p2.goto(OR + '/#/assinar/o3'); await p2.waitForFunction(() => (document.querySelector('#op-docs') || { dataset: {} }).dataset.summary, null, { timeout: 10000 });
  ok(/^Cessão · /.test(await p2.evaluate(() => document.querySelector('#op-docs').dataset.summary)), 'detalhe: resumo da operação do app mostra Cessão');
  await p2.waitForTimeout(600); // o detalhe termina de carregar antes de trocar de tela
  await p2.goto(OR + '/#/cobranca/open'); await p2.waitForSelector('#list tbody tr', { timeout: 10000 });
  ok((await pick('cobr')).includes('Cessão') && (await p2.locator('#list tbody tr').count()) === 1, 'Cobrança: filtro Cessão inclui a parcela do app');
  ok(a.errs.length === 0, 'app: sem erro de JS/CSP ' + a.errs.join(';'));
  await a.ctx.close(); await browser.close(); srv.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTudo certo'); process.exit(fails ? 1 : 0);
})();
