#!/usr/bin/env node
// Tranches e tipo de parcelas (Price/SAC/Bullet) na criação manual e na edição da operação, no navegador, com o Supabase SIMULADO (nada toca a produção).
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
const CED = [{ id: 'c1', legal_name: 'Cedente Um SA', cnpj: '45723174000110', operations: 1 }];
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
    case 'partner_parties_list': return a.p_kind === 'cedente' ? CED : a.p_kind === 'sacado' ? SAC : [];
    case 'partner_originators_list': return [];
    case 'partner_manual_preview': return preview(a.p);
    case 'partner_acct_events': return w.noEv ? [] : [{ id: 'ev1', name: 'Recebimento de TAC', kind: 'recebimento', active: true, lines: [] }, { id: 'ev2', name: 'Pagamento qualquer', kind: 'pagamento', active: true, lines: [] }];
    case 'partner_bank_accounts': return [{ id: 'acc1', label: 'Banco Exemplo · 1234' }];
    case 'partner_payment_schedule': if (w.failTac) throw new Err('invalid_account'); return { id: 'pay1' };
    case 'partner_receivables': return { items: [{ operation_id: 'opx', document: 'OP-9', cedente: CED[0].legal_name, status: 'overdue', amount: 1000, due_date: '2026-11-01' }, { operation_id: 'opx', document: 'OP-9', cedente: CED[0].legal_name, status: 'open', amount: 1000, due_date: '2026-12-01' }], totals: {} };
    case 'partner_confissao_preview': return { saldo: 2000, principal: 2000, total: 2000, schedule: [] };
    case 'partner_confissao_create': w.cfCreated = a.p; return { operation_id: 'opcf', principal: 2000 };
    case 'partner_op_tranches_set': w.trSet = a; return { ok: true };
    case 'partner_manual_create': if (w.failCreate) throw new Err(w.failCreate); return { id: 'op9' };
    case 'partner_operations': return [];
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


const srv = serve(false), srvN = serve(true);
const openNew = async (pg, origin, inst) => { await nav(pg, origin, '#/assinar/analise', '#newop'); await pg.click('#newop'); await pg.waitForSelector('#nf'); await pg.evaluate(() => { const a = document.querySelector('#adv'); if (a) a.open = true; }); if (inst) await pg.click(`[data-seg=instrument] [data-v=${inst}]`); };
const fillBase = async (pg) => { await pg.selectOption('[name=ced]', '0'); if (await pg.locator('#sac-row').isVisible()) await pg.selectOption('[name=sac]', '0'); await pg.fill('[name=amount]', '10.000,00'); await pg.fill('[name=rate]', '2'); await pg.fill('[name=n]', '3'); await pg.fill('[name=first_due]', '10/01/2027'); await pg.waitForTimeout(700); };
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const OR = { A: 'http://127.0.0.1:' + srv.address().port, N: 'http://127.0.0.1:' + srvN.address().port };
  const browser = await chromium.launch();

  console.log('== TAC preenchida: cria a operação e agenda o recebimento em Pagamentos');
  { const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'cessao'); await fillBase(pg);
    ok(await pg.locator('#tac-row').isVisible() && await pg.locator('#tac-more').isHidden(), 'seção TAC visível; evento e conta só aparecem com valor');
    await pg.fill('[name=tac]', '350'); await pg.waitForTimeout(200);
    ok(await pg.locator('#tac-more').isVisible() && (await pg.locator('[name=tac_ev] option').allTextContents()).join('|') === 'Recebimento de TAC', 'com valor: evento (só de recebimento) e conta');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(700);
    const cr = callsOf(w, 'partner_manual_create').pop(), ps = callsOf(w, 'partner_payment_schedule').pop();
    ok(cr && !('tac' in cr.args.p), 'a operação não leva a TAC (líquido inalterado)');
    ok(ps && ps.args.p.direction === 'in' && ps.args.p.amount === 350 && ps.args.p.event_id === 'ev1' && ps.args.p.account_id === 'acc1' && ps.args.p.paid === false && ps.args.p.party_kind === 'cedente' && /^\d{4}-\d{2}-\d{2}$/.test(ps.args.p.date) && ps.args.p.label === 'TAC', 'recebimento agendado: direção in, R$ 350, evento e conta, não pago, cedente');
    ok(await pg.locator('#nf').count() === 0, 'gaveta fechou');
    await common(pg, c, 'tac-ok'); await c.ctx.close(); }

  console.log('\n== TAC em % da face');
  { const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'cessao'); await fillBase(pg);
    await pg.click('[data-seg=tac_k] [data-v=percent]'); await pg.waitForTimeout(200);
    ok(await pg.locator('#tac-w-pct').isVisible() && await pg.locator('#tac-w-fixed').isHidden(), 'modo %: campo de percentual visível, o de R$ escondido');
    await pg.fill('[name=tac_pct]', '3,5'); await pg.waitForTimeout(250);
    ok(/TAC de R\$\s*350,00 sobre a face de R\$\s*10\.000,00/.test(await pg.locator('#tac-calc').textContent()) && await pg.locator('#tac-more').isVisible(), '3,5% de R$ 10.000,00 = R$ 350,00 mostrado na tela');
    await pg.fill('[name=amount]', '20.000,00'); await pg.waitForTimeout(250);
    ok(/R\$\s*700,00/.test(await pg.locator('#tac-calc').textContent()), 'mudar a face recalcula (R$ 700,00)');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(700);
    const ps = callsOf(w, 'partner_payment_schedule').pop();
    ok(ps && ps.args.p.amount === 700 && ps.args.p.direction === 'in', 'agenda o valor calculado em reais (700), não o percentual');
    await c.ctx.close(); }

  console.log('\n== confissão de dívida: tranches e TAC');
  { const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'confissao_divida'); await pg.selectOption('[name=ced]', '0'); await pg.waitForSelector('[data-cop]'); await pg.fill('[name=n]', '2'); await pg.fill('[name=first_due]', '10/01/2027'); await pg.waitForTimeout(700);
    ok(await pg.locator('#tr-sec').isVisible() && await pg.locator('#tac-row').isVisible(), 'confissão mostra tranches e TAC');
    await pg.click('#tl-add'); await pg.waitForTimeout(200);
    await pg.fill('.tr-line [data-d]', '15/01/2027'); await pg.fill('.tr-line [data-v]', '1.500'); await pg.waitForTimeout(200);
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    ok(/precisam somar R\$\s*2\.000,00/.test(await pg.locator('#nf-err').textContent()) && callsOf(w, 'partner_confissao_create').length === 0, 'tranches que não somam o valor da confissão: erro, nada criado');
    await pg.fill('.tr-line [data-v]', '2.000'); await pg.click('[data-seg=tac_k] [data-v=percent]'); await pg.fill('[name=tac_pct]', '5'); await pg.waitForTimeout(300);
    ok(/R\$\s*100,00 sobre o valor da confissão de R\$\s*2\.000,00/.test(await pg.locator('#tac-calc').textContent()), 'TAC em % usa o valor da confissão (5% = R$ 100,00)');
    await pg.click('[data-act=ok]'); await pg.waitForSelector('#modal-root [data-act=ok]', { timeout: 3000 }).catch(() => {}); await pg.locator('#modal-root [data-act=ok]').last().click().catch(() => {}); await pg.waitForTimeout(900);
    ok(callsOf(w, 'partner_confissao_create').length === 1, 'confissão criada');
    ok(w.trSet && w.trSet.p_op === 'opcf' && w.trSet.p_tranches.length === 1 && w.trSet.p_tranches[0].amount === 2000, 'tranches gravadas na operação criada (R$ 2.000,00)');
    const ps = callsOf(w, 'partner_payment_schedule').pop();
    ok(ps && ps.args.p.amount === 100 && ps.args.p.direction === 'in' && ps.args.p.party_kind === 'cedente', 'TAC de R$ 100,00 agendada em Pagamentos');
    await c.ctx.close(); }

  console.log('\n== TAC vazia: nada é agendado');
  { const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'cessao'); await fillBase(pg); await pg.click('[data-act=ok]'); await pg.waitForTimeout(600);
    ok(callsOf(w, 'partner_manual_create').length === 1 && callsOf(w, 'partner_payment_schedule').length === 0, 'cria a operação sem chamar partner_payment_schedule');
    await c.ctx.close(); }

  console.log('\n== sem evento de recebimento: erro pedindo para parametrizar, nada é criado');
  { const w = newWorld({ noEv: true }); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'cessao'); await fillBase(pg); await pg.fill('[name=tac]', '350'); await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    ok(/Parametrize um em Configurações › Contabilidade/.test(await pg.locator('#nf-err').textContent()) && callsOf(w, 'partner_manual_create').length === 0, 'mensagem pede para parametrizar o evento e a operação NÃO é criada');
    await c.ctx.close(); }

  console.log('\n== falha ao agendar a TAC depois de criar a operação');
  { const w = newWorld({ failTac: true }); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'cessao'); await fillBase(pg); await pg.fill('[name=tac]', '350'); await pg.click('[data-act=ok]'); await pg.waitForTimeout(700);
    ok(callsOf(w, 'partner_manual_create').length === 1 && /não foi lançada em Pagamentos/.test(await pg.locator('#toast-root').textContent()), 'operação criada e aviso claro de que a TAC não foi lançada');
    await c.ctx.close(); }

  console.log('\n== larguras e outros tipos');
  for (const [wd, o, inst] of [[320, 'N', 'cessao'], [375, 'N', 'nota_comercial'], [768, 'A', 'ccb'], [1280, 'A', 'fluxo_futuro']]) {
    const w = newWorld(); const c = await setup(browser, wd, w); const pg = c.pg;
    await openNew(pg, OR[o], inst); await pg.fill('[name=tac]', '100'); await pg.waitForTimeout(200);
    ok(await pg.locator('#tac-row').isVisible(), `${inst} ${wd}px: TAC disponível`);
    const bad = await pg.evaluate(() => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll('#tac-row *').forEach((el) => { if (el.closest('[hidden]')) return; const b = el.getBoundingClientRect(); if (b.width && b.right > vw + 1) out.push(el.tagName + Math.round(b.right)); }); return out; });
    ok(bad.length === 0, `${wd}px: TAC sem corte ${bad.join(',')}`);
    await c.ctx.close();
  }
  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTudo certo'); process.exit(fails ? 1 : 0);
})();
