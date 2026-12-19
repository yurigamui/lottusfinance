#!/usr/bin/env node
// Configurações › PDD no navegador, com o Supabase SIMULADO (nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/pdd-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/partners');
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const si = process.argv.indexOf('--shots'); const SHOTS = si > 0 ? path.resolve(process.argv[si + 1]) : null; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const FID = '11111111-1111-4111-8111-111111111111';
const HEX = (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

class Err extends Error { constructor(m) { super(m); this.hint = ''; } }
function newWorld(o = {}) { return { calls: [], isAdmin: o.isAdmin !== false, custom: false, bands: [[1, 30, 0], [31, 60, 0], [61, null, 0]], failSave: null }; }
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa', email: 'e@example.com', role: w.isAdmin ? 'admin' : 'viewer', is_admin: w.isAdmin, can_sign: true, account: {} };
    case 'partner_settings': return { me: { is_admin: w.isAdmin, can_sign: true }, funder: {}, team: [] };
    case 'partner_pdd_get': return { custom: w.custom, today: '2026-12-22', bands: w.bands.map(([f, t, p]) => ({ from_days: f, to_days: t, pct: p })),
      exposure: w.bands.map(([f, t, p], i) => ({ from_days: f, to_days: t == null ? null : String(t), pct: p, count: i === 0 ? 2 : 0, amount: i === 0 ? 1000 : 0, provision: i === 0 ? 1000 * p / 100 : 0 })) };
    case 'partner_pdd_save': if (w.failSave) throw new Err(w.failSave); w.custom = true; w.bands = a.p.bands.map((b) => [b.from_days, b.to_days, b.pct]); return { ok: true };
    case 'partner_email_pause_get': return { paused: false };
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR', permissions: opts.noclip ? [] : ['clipboard-read', 'clipboard-write'] });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'e@example.com' } })]);
  if (opts.noclip) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('negado')) }, configurable: true }); });
  const pg = await ctx.newPage(); const errs = [], external = [], logs = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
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
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'e@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external, logs };
}
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();
  const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
  await pg.goto(origin + '/#/config/politica/pdd'); await pg.waitForSelector('#pdd', { timeout: 10000 });
  const subs = await pg.evaluate(() => [...document.querySelectorAll('[data-psub]')].map((b) => b.textContent.trim()));
  ok(subs.join() === 'Cedentes,PDD' && await pg.evaluate(() => document.querySelector('.tabs [data-tab=politica]').classList.contains('active')), 'PDD é uma aba dentro de Política de crédito: ' + subs.join());
  ok(!(await pg.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].map((b) => b.textContent.trim()))).includes('PDD'), 'sem aba PDD solta em Configurações');
  ok(await pg.locator('#pdd tbody tr').count() === 3 && !/ainda não foram definidos/.test(await pg.locator('#pdd').textContent()), 'faixas padrão, sem aviso de percentuais não definidos');
  const from = await pg.evaluate(() => [...document.querySelectorAll('#pdd tbody tr td:first-child')].map((t) => t.textContent.trim()));
  ok(from.join() === '1,31,61', 'coluna "De" calculada: ' + from.join());
  // % inválido
  await pg.fill('#pdd tbody tr:nth-child(1) [name=pct]', '150'); await pg.click('#pdd [type=submit]');
  ok(/entre 0 e 100/.test(await pg.locator('#pdd-err').textContent()) && callsOf(w, 'partner_pdd_save').length === 0, '% fora de 0-100 é recusado antes de salvar');
  await pg.fill('#pdd tbody tr:nth-child(1) [name=pct]', '5,5'); await pg.fill('#pdd tbody tr:nth-child(2) [name=pct]', '25'); await pg.fill('#pdd tbody tr:nth-child(3) [name=pct]', '100');
  // mudar o "Até" da primeira faixa recalcula o "De" da seguinte
  await pg.fill('#pdd tbody tr:nth-child(1) [name=to]', '15'); await pg.locator('#pdd tbody tr:nth-child(1) [name=to]').dispatchEvent('change');
  ok((await pg.locator('#pdd tbody tr:nth-child(2) td:first-child').textContent()).trim() === '16', 'mudar o Até recalcula o De da faixa seguinte');
  ok((await pg.locator('#pdd tbody tr:nth-child(1) [name=pct]').inputValue()) === '5,5', 'percentuais digitados se mantêm ao redesenhar');
  await pg.click('#add'); ok(await pg.locator('#pdd tbody tr').count() === 4, '"+ Adicionar faixa" cria uma faixa');
  await pg.click('[data-rm="3"]'); ok(await pg.locator('#pdd tbody tr').count() === 3, 'Remover tira a faixa');
  await pg.click('#pdd [type=submit]'); await pg.waitForFunction(() => /PDD salva/.test(document.body.textContent), null, { timeout: 5000 });
  const sv = callsOf(w, 'partner_pdd_save')[0];
  ok(sv && JSON.stringify(sv.args.p.bands) === JSON.stringify([{ from_days: 1, to_days: 15, pct: 5.5 }, { from_days: 16, to_days: 60, pct: 25 }, { from_days: 61, to_days: null, pct: 100 }]), 'salva as faixas contínuas com % numérico: ' + JSON.stringify(sv && sv.args.p.bands));
  await pg.waitForSelector('#pdd tfoot', { timeout: 5000 });
  ok(/R\$\s*1\.000,00/.test(await pg.locator('#pdd tfoot').textContent()) && /55,00/.test(await pg.locator('#pdd tfoot').textContent()), 'total em aberto e PDD de hoje (5,5% de 1.000 = 55,00)');
  ok(errs.length === 0, 'sem erro de JS/CSP: ' + errs.join(' | '));
  await ctx.close();
  // sem permissão
  const w2 = newWorld({ isAdmin: false }); const c2 = await setup(browser, 1280, w2);
  await c2.pg.goto(origin + '/#/config/politica/pdd'); await c2.pg.waitForSelector('#pdd', { timeout: 10000 });
  ok(await c2.pg.locator('#pdd [type=submit]').count() === 0 && await c2.pg.locator('#pdd [name=pct]').first().isDisabled(), 'sem permissão: campos travados e sem botão salvar');
  await c2.ctx.close();
  // erro do servidor ao salvar
  const w3 = newWorld(); w3.failSave = 'invalid_input'; const c3 = await setup(browser, 320, w3);
  await c3.pg.goto(originN + '/#/config/politica/pdd'); await c3.pg.waitForSelector('#pdd', { timeout: 10000 });
  await c3.pg.fill('#pdd tbody tr:nth-child(1) [name=pct]', '3'); await c3.pg.click('#pdd [type=submit]'); await c3.pg.waitForSelector('#pdd-err:not([hidden])', { timeout: 5000 });
  ok((await c3.pg.locator('#pdd-err').textContent()).length > 3, 'erro do servidor aparece no formulário');
  ok(await c3.pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), '320px: sem rolagem horizontal da página');
  await c3.ctx.close();
  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
