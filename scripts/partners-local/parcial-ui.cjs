#!/usr/bin/env node
// Baixa parcial (Cobrança) no navegador, com o Supabase SIMULADO (a migração 20261221100000 NÃO está aplicada; nada toca a produção).
// O servidor simulado reproduz o CONTRATO das RPCs de baixa parcial; o banco real é testado em parcial-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/parcial-ui.cjs [--shots <pasta>]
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


const OP = 'op000000-0000-4000-8000-000000000001', I1 = 'ins00000-0000-4000-8000-000000000001', I2 = 'ins00000-0000-4000-8000-000000000002';
function newWorld(o = {}) { return { calls: [], partials: o.partials || [], saldo: o.saldo ?? 1030, fail: null, closed: false }; }
class Err extends Error {}
const item = (id, n) => ({ installment_id: id, operation_id: OP, op_code: 'OP-001', status: 'overdue', amount: 1000, due_date: '2026-12-01', parcela: n, parcelas_total: 2, sacado: 'Sacado <i>Ltda</i>', cedente: 'Cedente SA', instrument: 'cessao', document: '', sacado_cnpj: '', cedente_cnpj: '' });
function reply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: 'f1', legal_name: 'Fundo Alfa', trade_name: null, routing: false }, funders: [], name: 'Pessoa', email: 'e@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true };
    case 'partner_my_funders': return { active: 'f1', max: 5, can_add: true, funders: [] };
    case 'partner_signup_state': return { staff: false, email_confirmed: true, has_funder: true, email: 'e@example.com', name: 'Pessoa', terms_version: '2026-12' };
    case 'partner_receivables': return { totals: { open: 2000, open_count: 2, overdue: 2000, overdue_count: 2, next7: 0, received30: 0 }, items: [item(I1, 1), item(I2, 2)] };
    case 'partner_receivables_ff': return a.p_view === 'open' ? [{ installment_id: 'ffi1', operation_id: 'ffop1', op_code: 'FF000001', parcelas_total: 1, instrument: 'fluxo_futuro', due_date: '2026-12-21', amount: 167130.76, balance: 167130.76, parcela: '', document: '', sacado: 'Credit Ltda', sacado_cnpj: '11111111000191', cedente: 'Credit Ltda', cedente_cnpj: '11111111000191', series: null, status: 'open', ff: true }] : [];
    case 'partner_installments_payoff': case 'partner_installments_payoff_at': return { items: a.p_installments.map((id) => ({ installment_id: id, value: 1030, days: -30, fine: 20, mora: 10, discount: 0 })) };
    case 'partner_installments_balance': return { items: a.p_installments.map((id) => id === I1 && w.partials.length ? { installment_id: id, value: w.saldo, paid_total: w.partials.reduce((t, x) => t + x.amount, 0), n_partials: w.partials.length } : { installment_id: id, value: 1030, paid_total: 0, n_partials: 0 }) };
    case 'partner_installment_partials': return w.partials.map((x, i) => ({ id: 'p' + i, paid_on: x.paid_on, amount: x.amount, applied_charges: 30, applied_principal: x.amount - 30 }));
    case 'partner_baixa_lines': return [];
    case 'partner_baixa_parcial_preview': if (w.fail) throw new Err(w.fail); return { before: { value: 1030 }, after: { value: Math.max(0, 1030 - a.p_amount), principal_open: 930, charges_open: 0 } };
    case 'partner_baixa_parcial': if (w.fail) throw new Err(w.fail); w.partials.push({ amount: a.p_amount, paid_on: a.p_paid_on }); w.saldo = 1030 - a.p_amount; return { ok: true, closed: false, saldo: w.saldo };
    case 'partner_baixa_parcial_undo': w.partials.pop(); w.saldo = 1030; return { ok: true };
    case 'partner_mark_received': return { ok: true };
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  if (!opts.ctx) await ctx.addInitScript(([key, tok]) => { sessionStorage.getItem(key) || sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = []; const external = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }
    if (w.offline && /\/rest\/v1\/rpc\//.test(u)) return r.abort('internetdisconnected');
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partner_my_funders' && w.listDelay) await new Promise((x) => setTimeout(x, w.listDelay));
      try { const out = reply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();

  console.log('== baixa de UMA parcela: seção de recebimento parcial');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/cobranca'); await pg.waitForSelector('[data-one]', { timeout: 10000 });
    ok(await pg.locator('td:has-text("Parcial")').count() === 0, 'sem parciais: nenhuma linha marcada como parcial');
    await pg.locator('[data-one]').first().click(); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; });
    ok(await pg.locator('#pt-on').isVisible() && await pg.locator('#pt-box').isHidden(), 'caixa "Recebi só uma parte" visível, campos escondidos');
    await pg.check('#pt-on');
    ok(await pg.locator('#pt-box').isVisible() && await pg.locator('#bx-extrato').isHidden() && await pg.locator('#bx-manual').isHidden(), 'ao marcar: campos de valor/data aparecem; extrato e baixa manual saem');
    ok(/Registrar recebimento parcial/.test(await txt(pg, '[data-act=ok]')), 'botão vira "Registrar recebimento parcial"');
    await pg.fill('[name=pt_amount]', '100'); await pg.waitForTimeout(500);
    ok(/Saldo depois deste recebimento: R\$\s*930,00/.test(await txt(pg, '#pt-prev')), 'prévia mostra o saldo depois: R$ 930,00 (' + await txt(pg, '#pt-prev') + ')');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(600);
    const c = callsOf(w, 'partner_baixa_parcial');
    ok(c.length === 1 && c[0].args.p_amount === 100 && c[0].args.p_installment === I1 && c[0].args.p_op === OP && /^\d{4}-\d{2}-\d{2}$/.test(c[0].args.p_paid_on), 'chamou partner_baixa_parcial com valor 100, parcela, operação e data ISO');
    ok(callsOf(w, 'partner_mark_received').length === 0, 'não chamou a baixa total');
    ok(await pg.locator('#bf').count() === 0, 'gaveta fechou após o sucesso');
    await pg.waitForTimeout(500);
    ok(/Parcial · recebido R\$\s*100,00 · saldo R\$\s*930,00/.test(await txt(pg, 'tbody tr:first-child td:nth-child(8)')), 'a lista marca a parcela: "Parcial · recebido R$ 100,00 · saldo R$ 930,00"');
    await pg.locator('[data-one]').first().click(); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; }); await pg.waitForTimeout(400);
    ok(/Saldo atualizado hoje: R\$\s*930,00.*já recebido R\$\s*100,00 em 1 parcial/.test(await txt(pg, '#pay-total')), 'reabrir: "Já recebido … saldo hoje"');
    ok(await pg.locator('[data-undo]').count() === 1, 'histórico mostra "Desfazer" no último recebimento');
    ok(await pg.locator('#pt-hist .small.muted').count() === 1, 'histórico com o detalhe de encargos/principal');
    await pg.click('[data-undo]'); await pg.waitForSelector('.modal [data-act=ok], [data-confirm], .confirm', { timeout: 3000 }).catch(() => {});
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== erro do servidor e validação de campos');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/cobranca'); await pg.waitForSelector('[data-one]');
    await pg.locator('[data-one]').first().click(); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; }); await pg.check('#pt-on');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(300);
    ok(callsOf(w, 'partner_baixa_parcial').length === 0 && await pg.locator('#bf .ferr').count() > 0, 'valor vazio: não envia e mostra erro no campo');
    await pg.fill('[name=pt_amount]', '5000'); w.fail = 'exceeds_balance'; await pg.waitForTimeout(500);
    ok(/maior que o saldo/.test(await txt(pg, '#pt-prev')), 'prévia traduz exceeds_balance');
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    ok(/maior que o saldo/.test(await txt(pg, '#bf-err')) && await pg.locator('#bf').count() === 1, 'envio recusado: mensagem em português e a gaveta continua aberta');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== várias parcelas: sem opção parcial');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/cobranca'); await pg.waitForSelector('[data-pick]');
    await pg.locator('[data-pick]').nth(0).check(); await pg.locator('[data-pick]').nth(1).check(); await pg.click('#bulk'); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; });
    ok(await pg.locator('#bx-part').count() === 0, 'com 2 parcelas não há "Recebimento parcial"');
    ok(callsOf(w, 'partner_installment_partials').length === 0, 'não consulta histórico de parciais');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== baixa total bloqueada em parcela com recebimento parcial');
  { const w = newWorld({ partials: [{ amount: 100, paid_on: '2026-12-10' }], saldo: 930 }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/cobranca'); await pg.waitForSelector('[data-one]');
    await pg.locator('[data-one]').first().click(); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; }); await pg.waitForTimeout(400);
    await pg.click('[data-act=ok]'); await pg.waitForTimeout(500);
    ok(/Há parcela com recebimento parcial/.test(await txt(pg, '#bf-err')) && callsOf(w, 'partner_mark_received').length === 0, 'baixa total recusada com mensagem e sem chamar partner_mark_received');
    ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close(); }

  console.log('\n== fluxo futuro aparece em Cobrança');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/cobranca'); await pg.waitForSelector('[data-ffr]', { timeout: 10000 });
    { const cs = await pg.locator('tr:has([data-ffr]) td').allTextContents(); ok(cs[1].trim() === '—' && cs[3].trim() === '—' && !/Saldo de hoje/.test(cs.join('|')), 'fluxo futuro: vencimento e parcela aparecem como "—", sem "Saldo de hoje"'); }
    ok(/167\.130,76/.test(await txt(pg, 'tr:has([data-ffr])')), 'mostra o saldo atualizado R$ 167.130,76');
    ok(await pg.locator('tr:has([data-ffr]) [data-pick]').count() === 0, 'fluxo futuro não entra na seleção em lote');
    ok(await pg.locator('tr:has([data-ffr])').count() === 1, 'fluxo futuro: linha com Registrar recebimento');
    await pg.fill('#q', 'credit'); await pg.waitForTimeout(250);
    ok(await pg.locator('[data-ffr]').count() === 1, 'busca por nome do cedente acha a linha do fluxo futuro');
    await pg.fill('#q', '11.111.111/0001-91'); await pg.waitForTimeout(250);
    ok(await pg.locator('[data-ffr]').count() === 1, 'busca por CNPJ (com máscara) acha o fluxo futuro');
    await pg.fill('#q', 'FF000001'); await pg.waitForTimeout(250);
    ok(await pg.locator('[data-ffr]').count() === 1, 'busca pelo código da operação acha o fluxo futuro');
    await pg.fill('#q', 'zzzz'); await pg.waitForTimeout(250);
    ok(await pg.locator('[data-ffr]').count() === 0, 'busca sem resultado esconde o fluxo futuro');
    await pg.fill('#q', ''); await pg.waitForTimeout(250);
    ok(/3\.130|R\$\s*169\.130,76/.test(await txt(pg, '.kpis')), 'KPI "A receber" soma o saldo do fluxo futuro (' + (await txt(pg, '.kpis')).slice(0, 80) + ')');
    await pg.locator('[data-ffr]').click(); await pg.waitForSelector('#fr', { timeout: 5000 });
    ok(/Saldo atualizado hoje: R\$\s*167\.130,76/.test(await txt(pg, '.drawer, [role=dialog], body')), 'Receber abre a gaveta de recebimento com o saldo');
    ok(callsOf(w, 'partner_installments_balance').every((c) => !(c.args.p_installments || []).includes('ffi1')), 'o saldo parcial não é consultado para o fluxo futuro');
    ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close();
  }

  console.log('\n== larguras 320 / 375 / 768 / 1280 (gaveta aberta, parcial marcado)');
  for (const wd of [320, 375, 768, 1280]) {
    const w = newWorld({ partials: [{ amount: 100, paid_on: '2026-12-10' }], saldo: 930 }); const { ctx, pg } = await setup(browser, wd, w); const origin = wd < 768 ? originN : originA;
    await pg.goto(origin + '/#/cobranca'); await pg.waitForSelector('[data-one]');
    await pg.locator('[data-one]').first().click(); await pg.waitForSelector('#bf'); await pg.evaluate(() => { const a = document.querySelector('#bx-more'); if (a) a.open = true; }); await pg.check('#pt-on'); await pg.fill('[name=pt_amount]', '100'); await pg.waitForTimeout(600);
    const bad = await pg.evaluate(() => { const dw = document.querySelector('#bf').closest('[class]'); console.log('   caixa', dw.className, Math.round(dw.getBoundingClientRect().width), 'viewport', document.documentElement.clientWidth); const d = document.querySelector('#bf').closest('.drawer, .modal, aside') || document.body; const r = d.getBoundingClientRect(), vw = document.documentElement.clientWidth, out = []; document.querySelectorAll('#bf *').forEach((el) => { if (el.closest('[hidden]')) return; const b = el.getBoundingClientRect(); if (b.width && b.right > vw + 1) out.push((el.closest('.fsec') || {}).id + '/' + (el.closest('.fsec') || {textContent:''}).textContent.slice(0,12) + ' ' + el.tagName + '.' + el.className + ' ' + Math.round(b.right) + ' w' + Math.round(b.width)); }); return out.slice(0, 4); });
    ok(bad.length === 0 && !(await hscroll(pg)), wd + ' px: nada cortado nem rolagem horizontal ' + bad.join(' | '));
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'parcial-' + wd + '.png') });
    await ctx.close();
  }
  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTudo certo'); process.exit(fails ? 1 : 0);
})();
