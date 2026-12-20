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
function newWorld(o = {}) { return { calls: [], note: o.note === undefined ? null : o.note, failCreate: o.failCreate, amortOp: o.amortOp, isAdmin: true }; }
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, team: [] };
    case 'partner_series_list': return SER;
    case 'partner_parties_list': return a.p_kind === 'cedente' ? CED : a.p_kind === 'sacado' ? SAC : [];
    case 'partner_originators_list': return [];
    case 'partner_manual_preview': return preview(a.p);
    case 'partner_manual_create': if (w.failCreate) throw new Err(w.failCreate); return { id: 'op9' };
    case 'partner_operations': return [];
    case 'partner_operation': return DET(w);
    case 'partner_operation_details': return { assignor: {}, status: 'paid', checks: [], invoices: [], documents: [], debtors: [], payout: null, bank: null };
    case 'partner_operation_note': return w.note;
    case 'partner_operation_series': return { series: [], current: null };
    case 'partner_op_versions': return { versions: [], can_edit: false };
    case 'partner_payment_reopen': return { ok: true };
    case 'partner_op_tranches_set': case 'partner_op_tranche_pay': case 'partner_treasury_pay': case 'partner_payment_fee_set': return { ok: true };
    case 'partner_treasury_list': return [{ kind: 'tranche', ref_id: 't2', op_id: 'op9', label: 'Pagamento da operação · tranche 2', who: 'Cedente X', document: '11222333000144', pix_key: '11222333000144', bank: {}, amount: 5000, date: '2027-02-05', direction: 'out', status: w.paidTr ? 'paid' : 'pending', paid_at: w.paidTr ? new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) : null }];
    case 'partner_bank_accounts': return [{ id: 'ac1', label: 'Conta Celcoin', provider: 'manual', fees: {} }];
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
const openNew = async (pg, origin, inst) => {
  await nav(pg, origin, '#/assinar/analise', '#newop'); await pg.click('#newop'); await pg.waitForSelector('#nf'); await pg.evaluate(() => { const a = document.querySelector('#adv'); if (a) a.open = true; });
  if (inst) await pg.click(`[data-seg=instrument] [data-v=${inst}]`);
};
const fillBase = async (pg, { amount = '10.000,00', rate = '2', n = '3', due = '10/01/2027' } = {}) => {
  await pg.selectOption('[name=ced]', '0');
  if (await pg.locator('#sac-row').isVisible()) await pg.selectOption('[name=sac]', '0');
  await pg.fill('[name=amount]', amount); await pg.fill('[name=rate]', rate); await pg.fill('[name=n]', n); await pg.fill('[name=first_due]', due);
  await pg.waitForTimeout(700);
};
const instAmts = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sched .inst-row')].map((r) => { const g = (f) => parseFloat(r.querySelector('[data-f=' + f + ']').value.replace(/\./g, '').replace(',', '.')) || 0; return (g('principal') + g('interest')).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }));
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const OR = { A: 'http://127.0.0.1:' + srv.address().port, N: 'http://127.0.0.1:' + srvN.address().port };
  const browser = await chromium.launch();

  /* ===== 1. Tipo de parcelas: Price / SAC / Bullet em nota, CCB e cessão ===== */
  for (const inst of ['nota_comercial', 'ccb', 'cessao']) {
    console.log('\n== tipo de parcelas · ' + inst);
    const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, inst); await fillBase(pg);
    ok(await pg.locator('#am-sel').isVisible() && !(await pg.locator('#am-sel').isDisabled()), 'select "Tipo de parcelas" visível e habilitado');
    ok((await pg.locator('#am-sel option').allTextContents()).join('|').match(/Price.*SAC.*Bullet/), 'opções Price, SAC, Bullet');
    const res = {};
    for (const t of ['price', 'sac', 'bullet']) {
      await pg.selectOption('#am-sel', t); await pg.waitForTimeout(700);
      const pv = callsOf(w, 'partner_manual_preview').pop();
      ok(pv.args.p.amortization === t, `preview envia amortization=${t}`);
      await pg.locator('#sched summary').click(); res[t] = await instAmts(pg);
    }
    if (inst === 'cessao') ok(res.bullet.length === 1 && res.price.length === 3, 'cessão: bullet = parcela única; price = 3 parcelas');
    else ok(res.sac[0] !== res.sac[2] && res.bullet[0] !== res.bullet[2] && res.price[0] === res.price[2], `preview reflete o tipo (price fixa, sac/bullet diferentes): ${JSON.stringify(res)}`);
    await pg.selectOption('#am-sel', 'sac'); await pg.waitForTimeout(600);
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    const cr = callsOf(w, 'partner_manual_create').pop();
    ok(cr && cr.args.p.amortization === 'sac' && !('tranches' in cr.args.p), 'create envia amortization=sac e NÃO envia tranches (comportamento atual)');
    await common(pg, c, inst); await c.ctx.close();
  }

  /* ===== 2. Tipo desabilitado com parcelas manuais; oculto em fluxo futuro ===== */
  {
    console.log('\n== parcelas manuais / fluxo futuro');
    const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'nota_comercial'); await fillBase(pg);
    await pg.locator('#sched summary').click();
    const inp = pg.locator('#sched [data-f=principal]').first(); await inp.fill('1.000,00'); await inp.blur(); await pg.waitForTimeout(700);
    ok(await pg.locator('#am-sel').isDisabled(), 'select desabilitado com parcelas manuais');
    ok(await pg.locator('#sched .inst-row .il').allTextContents().then((t) => ['Data', 'Principal', 'Juros'].every((x) => t.includes(x))), 'parcelas têm colunas Data, Principal e Juros');
    const jin = pg.locator('#sched [data-f=interest]').first(); await jin.fill('50,00'); await jin.blur(); await pg.waitForTimeout(700);
    const pv0 = callsOf(w, 'partner_manual_preview').pop();
    ok(pv0.args.p.installments.every((x) => x.interest != null) && Number(pv0.args.p.installments[0].interest) === 50, 'editar juros envia o juros de cada parcela');
    {
      const w2 = newWorld(); const c2 = await setup(browser, 1280, w2); const p2 = c2.pg;
      await openNew(p2, OR.A, 'nota_comercial'); await fillBase(p2);
      await p2.selectOption('[name=period]', '3');
      const suf = p2.locator('.affix:has([name=rate]) .suf');
      await suf.click(); await suf.click();
      ok((await suf.textContent()).trim() === '% a.p.', 'terceira unidade da taxa: % a.p. (' + (await suf.textContent()) + ')');
      await p2.fill('[name=rate]', '3,00'); await p2.locator('[name=rate]').blur(); await p2.waitForTimeout(700);
      const pp = callsOf(w2, 'partner_manual_preview').pop();
      ok(pp && Math.abs(pp.args.p.monthly_rate - (Math.pow(1.03, 1 / 3) - 1)) < 1e-6, 'a.p. trimestral convertida para mensal: ' + (pp && pp.args.p.monthly_rate));
      await suf.click(); ok((await suf.textContent()).trim() === '% a.m.', 'volta para a.m.');
      await c2.ctx.close();
    }
    ok(/não se aplica/.test(await txt(pg, '#am-help')), 'explicação visível: ' + await txt(pg, '#am-help'));
    const pv = callsOf(w, 'partner_manual_preview').pop();
    ok(pv.args.p.installments && !('amortization' in pv.args.p), 'com parcelas manuais não envia amortization');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(400);
    ok(!('amortization' in callsOf(w, 'partner_manual_create').pop().args.p), 'create manual sem amortization');
    {
      const w3 = newWorld(); const c3 = await setup(browser, 1280, w3); const pg3 = c3.pg;
      await openNew(pg3, OR.A, 'nota_comercial'); await fillBase(pg3);
      await pg3.locator('#sched summary').click();
      const n0 = await pg3.locator('#sched .inst-row').count();
      ok(n0 >= 2, 'há ' + n0 + ' parcelas na prévia');
      await pg3.locator('#sched [data-xk]').nth(1).click(); await pg3.waitForTimeout(700);
      const n1 = await pg3.locator('#sched .inst-row').count();
      ok(n1 === n0 - 1, 'excluir parcela: ' + n0 + ' -> ' + n1);
      const pv3 = callsOf(w3, 'partner_manual_preview').pop();
      ok(pv3.args.p.installments && pv3.args.p.installments.length === n0 - 1, 'a prévia refeita envia só as parcelas restantes');
      await c3.ctx.close();
    }
    await c.ctx.close();
    const w2 = newWorld(); const c2 = await setup(browser, 1280, w2); const pg2 = c2.pg;
    await openNew(pg2, OR.A, 'fluxo_futuro');
    ok(!(await pg2.locator('#am-row').isVisible()), 'fluxo futuro: tipo de parcelas escondido');
    ok(await pg2.locator('#tr-sec').isVisible(), 'fluxo futuro: seção de tranches visível');
    await pg2.selectOption('[name=ced]', '0'); await pg2.fill('[name=amount]', '5.000,00'); await pg2.fill('[name=rate]', '2');
    {
      const suf = pg2.locator('.affix:has([name=rate]) .suf');
      await suf.click(); await suf.click();
      ok((await suf.textContent()).trim() === '% a.p.', 'fluxo futuro: a.p. disponível na taxa pré-fixada');
      await pg2.fill('[name=rate]', '25'); await pg2.locator('[name=rate]').blur(); await pg2.waitForTimeout(500);
      ok(/Juros fixos de/.test(await txt(pg2, '#sched')), 'fluxo futuro a.p.: resumo explica juros fixos');
      await suf.click(); await pg2.fill('[name=rate]', '2'); await pg2.locator('[name=rate]').blur();
    }
    await pg2.click('#tl-add'); await pg2.locator('#tl [data-d]').first().fill('15/01/2027'); await pg2.locator('#tl [data-v]').first().fill('5.000,00');
    await pg2.click('[data-act=ok]'); await pg2.waitForTimeout(400);
    const cr = callsOf(w2, 'partner_manual_create').pop();
    ok(cr && !('amortization' in cr.args.p) && cr.args.p.tranches && cr.args.p.tranches.length === 1 && cr.args.p.tranches[0].amount === 5000, 'fluxo futuro: tranche única envia tranches e não amortization');
    await c2.ctx.close();
  }

  /* ===== 3. Tranches: soma, erro, dividir igualmente, erro do servidor ===== */
  for (const inst of ['nota_comercial', 'cessao']) {
    console.log('\n== tranches · ' + inst);
    const w = newWorld(); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, inst); await fillBase(pg);
    const net = inst === 'cessao' ? 9000 : 10000, netTxt = inst === 'cessao' ? '9.000,00' : '10.000,00';
    ok(await pg.locator('#tr-sec').isVisible(), 'seção de tranches visível');
    await pg.click('#tl-add'); await pg.locator('#tl [data-d]').nth(0).fill('05/01/2027'); await pg.locator('#tl [data-v]').nth(0).fill('4.000,00');
    await pg.waitForTimeout(150);
    ok(new RegExp('Falta distribuir R\\$\\s*' + (net - 4000).toLocaleString('pt-BR', { minimumFractionDigits: 2 }).replace('.', '\\.')).test(await txt(pg, '#tl-sum')), 'mostra "Falta distribuir": ' + await txt(pg, '#tl-sum'));
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(400);
    ok(callsOf(w, 'partner_manual_create').length === 0, 'soma errada: create NÃO é enviado');
    ok(/precisam somar/.test(await txt(pg, '#nf-err')) && !(await pg.locator('#nf-err').isHidden()), 'mensagem clara: ' + await txt(pg, '#nf-err'));
    await pg.click('#tl-add'); await pg.locator('#tl [data-d]').nth(1).fill('05/02/2027'); await pg.locator('#tl [data-v]').nth(1).fill(((net - 4000)).toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
    await pg.waitForTimeout(150);
    ok(/Soma confere/.test(await txt(pg, '#tl-sum')), 'soma confere: ' + await txt(pg, '#tl-sum'));
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    let cr = callsOf(w, 'partner_manual_create').pop();
    ok(cr && cr.args.p.tranches.length === 2 && cr.args.p.tranches[0].release_date === '2027-01-05' && cr.args.p.tranches[1].amount === net - 4000, 'create enviado com tranches ISO somando o líquido');
    await common(pg, c, 'tranches ' + inst); await c.ctx.close();
  }
  {
    console.log('\n== dividir igualmente / erro do servidor');
    const w = newWorld({ failCreate: 'tranches_sum' }); const c = await setup(browser, 1280, w); const pg = c.pg;
    await openNew(pg, OR.A, 'ccb'); await fillBase(pg, { amount: '10.000,00' });
    await pg.fill('#tl-n', '3'); await pg.click('#tl-eq'); await pg.waitForTimeout(200);
    const v = await pg.evaluate(() => [...document.querySelectorAll('#tl .tr-line')].map((l) => [l.querySelector('[data-d]').value, l.querySelector('[data-v]').value]));
    ok(v.length === 3 && v[0][1] === '3.333,33' && v[2][1] === '3.333,34' && /^\d{2}\/\d{2}\/\d{4}$/.test(v[1][0]), 'dividir em 3: 3.333,33 / 3.333,33 / 3.333,34 com datas mensais: ' + JSON.stringify(v));
    ok(/Soma confere/.test(await txt(pg, '#tl-sum')), 'após dividir, soma confere');
    await pg.locator('#tl [data-rm]').first().click(); await pg.waitForTimeout(150);
    ok((await pg.locator('#tl .tr-line').count()) === 2 && /Falta distribuir/.test(await txt(pg, '#tl-sum')), 'remover linha atualiza a soma');
    await pg.fill('#tl-n', '3'); await pg.click('#tl-eq'); await pg.waitForTimeout(150);
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    ok(/soma das tranches/.test(await txt(pg, '#nf-err')), 'erro tranches_sum do servidor em português: ' + await txt(pg, '#nf-err'));
    await c.ctx.close();
    const w2 = newWorld(); const c2 = await setup(browser, 1280, w2); const pg2 = c2.pg;
    await openNew(pg2, OR.A, 'ccb'); await pg2.click('#tl-eq'); await pg2.waitForTimeout(150);
    ok(/Informe valor/.test(await txt(pg2, '#nf-err')), 'dividir sem valor: mensagem de orientação');
    await c2.ctx.close();
  }

  /* ===== 4. Detalhe: edição de tranches numa cessão SEM nota; lista com tranches sem termos ===== */
  {
    console.log('\n== edição de tranches em cessão sem nota');
    const w = newWorld({ note: null, amortOp: 'sac' }); const c = await setup(browser, 1280, w); const pg = c.pg;
    await nav(pg, OR.A, '#/assinar/op9', '#op-edit');
    ok(/SAC/.test(await txt(pg, '#sel-amort')), 'mostra o tipo de parcelas (SAC) quando o servidor devolve');
    await pg.click('#op-edit'); await pg.waitForSelector('#tr-host .fsec');
    ok(/Liberação em tranches/.test(await txt(pg, '#tr-host h3')) && /Falta distribuir/.test(await txt(pg, '#tr-host')), 'seção de tranches aparece (sem nota): ' + (await txt(pg, '#tr-host')).slice(0, 120));
    await pg.locator('#tl [data-d]').first().fill('01/02/2027'); await pg.locator('#tl [data-v]').first().fill('4.000,00');
    await pg.click('[data-act=ok]'); await pg.waitForSelector('#tf-err:not([hidden])', { timeout: 5000 });
    ok(/precisam somar/.test(await txt(pg, '#tf-err')) && callsOf(w, 'partner_op_tranches_set').length === 0, 'soma errada: não salva');
    await pg.click('#tl-add'); await pg.locator('#tl [data-d]').nth(1).fill('01/03/2027'); await pg.locator('#tl [data-v]').nth(1).fill('5.000,00');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    const tc = callsOf(w, 'partner_op_tranches_set').pop();
    ok(tc && tc.args.p_op === 'op9' && tc.args.p_tranches.length === 2 && callsOf(w, 'partner_op_note_update').length === 0, 'usa partner_op_tranches_set direto (sem partner_op_note_update): ' + JSON.stringify(tc && tc.args));
    await common(pg, c, 'detalhe sem nota'); await c.ctx.close();
    // sem alterar nada: não chama o servidor
    console.log('\n== tranche paga na Tesouraria pode ser estornada');
    const wp = newWorld(); wp.paidTr = true; const cp = await setup(browser, 1280, wp); const pgp = cp.pg;
    await nav(pgp, OR.A, '#/tesouraria/pagamentos', '[data-st=all]'); await pgp.click('[data-st=all]'); await pgp.waitForSelector('table.agenda');
    ok(await pgp.locator('[data-cancel^="tranche|"]').count() === 1, 'tranche paga tem o botão "Desfazer"');
    await pgp.click('[data-cancel^="tranche|"]'); await pgp.waitForSelector('[data-act=ok]'); await pgp.click('[data-act=ok]'); await pgp.waitForTimeout(400);
    const rc = callsOf(wp, 'partner_payment_reopen');
    ok(rc.length === 1 && rc[0].args.p_kind === 'tranche' && rc[0].args.p_ref === 't2', 'estorno chama partner_payment_reopen(tranche, t2)');
    await cp.ctx.close();

    const w0 = newWorld(); const c0 = await setup(browser, 1280, w0); const pg0 = c0.pg;
    await nav(pg0, OR.A, '#/assinar/op9', '#op-edit'); await pg0.click('#op-edit'); await pg0.waitForSelector('#tr-host .fsec');
    await pg0.click('[data-act=ok]'); await pg0.waitForTimeout(300);
    ok(callsOf(w0, 'partner_op_tranches_set').length === 0, 'sem alterar nada: nenhuma chamada de tranches');
    await c0.ctx.close();

    console.log('\n== lista de tranches no detalhe (operação com tranches, sem termos de nota)');
    const note = { can_edit: false, net: 9000, terms: {}, schedule: [], redemptions: [], tranches: [{ id: 't1', seq: 1, release_date: '2027-01-05', amount: 4000, status: 'paid', paid_at: '2027-01-05' }, { id: 't2', seq: 2, release_date: '2027-02-05', amount: 5000, status: 'pending' }] };
    const w3 = newWorld({ note }); const c3 = await setup(browser, 1280, w3); const pg3 = c3.pg;
    await nav(pg3, OR.A, '#/assinar/op9', '#tr-card');
    ok((await pg3.locator('#tr-card tbody tr').count()) === 2 && (await pg3.locator('[data-tpay]').count()) === 0, 'card de tranches com 2 linhas e sem botão "Registrar pagamento" (o pagamento é na Tesouraria)');
    await c3.ctx.close();
  }

  /* ===== 5. Larguras ===== */
  for (const [width, k] of WIDTHS) {
    console.log('\n== larguras ' + width + 'px');
    const w = newWorld(); const c = await setup(browser, width, w); const pg = c.pg;
    await openNew(pg, OR[k], 'nota_comercial'); await fillBase(pg);
    await pg.click('#tl-eq'); await pg.waitForTimeout(200);
    await pg.locator('#tr-sec').scrollIntoViewIfNeeded();
    const ov = await pg.evaluate(() => { const d = document.querySelector('.drawer, [role=dialog]') || document.body; return d.scrollWidth > d.clientWidth + 1; });
    ok(!ov, 'formulário sem rolagem horizontal interna');
    const clipped = await pg.evaluate(() => [...document.querySelectorAll('#tr-sec input, #tr-sec button, #am-sel')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1); }).length);
    ok(clipped === 0, 'campos de tranche/tipo dentro da tela');
    await common(pg, c, 'formulário ' + width);
    await pg.click('[data-act=cancel]').catch(() => null); await c.ctx.close();
    const w2 = newWorld({ note: null }); const c2 = await setup(browser, width, w2); const pg2 = c2.pg;
    await nav(pg2, OR[k], '#/assinar/op9', '#op-edit'); await pg2.click('#op-edit'); await pg2.waitForSelector('#tr-host .fsec'); await pg2.click('#tl-add');
    await common(pg2, c2, 'edição ' + width); await c2.ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
