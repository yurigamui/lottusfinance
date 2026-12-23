// Biblioteca comum da infraestrutura de QA do Invest (matriz, a11y, desempenho).
// Serve apps/invest com os cabeçalhos do _headers (CSP real, gzip como a hospedagem) e SIMULA o Supabase por interceptação de rota.
// Nenhuma requisição sai da máquina; nada toca produção. Rotas são lidas da tabela ROUTES de router.js (rotas novas entram sozinhas).
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const REPO = path.resolve(__dirname, '../..');
const ROOT = path.join(REPO, 'apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const KEY_AUTH = 'lottus.invest.auth';
const OUT = process.env.QA_OUT || path.join(os.tmpdir(), 'invest-qa');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const WIDTHS = (process.env.QA_WIDTHS ? process.env.QA_WIDTHS.split(',').map(Number) : [160, 240, 320, 360, 390, 768, 1024, 1280, 1920, 2560]);

/* ---------- rotas: lidas de router.js ---------- */
function readRoutes() {
  const src = fs.readFileSync(path.join(ROOT, 'js/lib/router.js'), 'utf8');
  const m = /const ROUTES = \{([\s\S]*?)\n\};/.exec(src);
  if (!m) throw new Error('tabela ROUTES não encontrada em router.js');
  const out = [];
  for (const line of m[1].split('\n')) {
    const r = /^\s*'(#\/[a-z0-9-]+)':\s*\{([^}]*)\}/.exec(line);
    if (!r) continue;
    out.push({ hash: r[1], view: (/view:\s*'([^']+)'/.exec(r[2]) || [])[1], pub: /pub:\s*true/.test(r[2]), casca: /casca:\s*true/.test(r[2]) });
  }
  if (!out.length) throw new Error('ROUTES vazia');
  return out;
}
/* rota inexistente (view naoEncontrada) entra como pseudo-rota pública */
function allRoutes() {
  const only = process.env.QA_ONLY ? process.env.QA_ONLY.split(',') : null;
  /* #/debenture só abre com id (UUID): usa a série de exemplo uuid(1), a mesma devolvida por invest_painel */
  const rs = [...readRoutes().map((r) => (r.hash === '#/debenture' ? { ...r, hash: '#/debenture/' + uuid(1) } : r)), { hash: '#/nao-existe-qa', view: 'naoEncontrada', pub: true, casca: false }];
  return only ? rs.filter((r) => only.some((o) => r.hash.includes(o))) : rs;
}

/* ---------- servidor estático ---------- */
function headerRules() {
  const rules = []; let cur = null;
  for (const raw of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { cur = { path: raw.trim(), set: {} }; rules.push(cur); continue; }
    const i = raw.indexOf(':'); cur.set[raw.slice(0, i).trim().toLowerCase()] = raw.slice(i + 1).trim();
  }
  return rules;
}
function headersFor(rules, url) {
  const out = {};
  for (const r of rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    if (re.test(url)) Object.assign(out, r.set);
  }
  delete out['strict-transport-security'];
  if (out['content-security-policy']) out['content-security-policy'] = out['content-security-policy'].replace(/;?\s*upgrade-insecure-requests/, '');
  return out;
}
function serve() {
  const rules = headerRules();
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      let p = path.join(ROOT, url);
      if (!p.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : 'index.html');
      if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
      const buf = fs.readFileSync(p);
      const gz = /gzip/.test(req.headers['accept-encoding'] || '') && ['.js', '.css', '.html', '.svg'].includes(path.extname(p));
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', ...(gz ? { 'content-encoding': 'gzip' } : {}), ...headersFor(rules, url) });
      res.end(gz ? zlib.gzipSync(buf) : buf);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

/* ---------- Auth e dados simulados ---------- */
const UID = '33333333-3333-3333-3333-333333333333';
const EMAIL = 'maria.exemplo@exemplo.com.br';
const NOME = 'Maria Exemplo';
const FA = { id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Alfa de Debêntures' };
const FB = { id: 'bbbbbbbb-0000-4000-8000-00000000000b', name: 'Fundo Beta Participações' };
const AS_OF = '2026-12-10';
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal, amr: [{ method: 'password', timestamp: 1 }], session_id: 'sess-qa', exp: 4102444800, iat: 1 })}.assinatura-falsa`;
const user = () => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const sessao = () => ({ access_token: jwt('aal1'), refresh_token: 'refresh-qa', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user() });
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const pad2 = (n) => String(n).padStart(2, '0');
function datas(n) {
  const out = [];
  for (let i = n - 1; i >= 1; i--) { let y = 2026; let m = 12 - i; while (m < 1) { m += 12; y -= 1; } out.push(`${y}-${pad2(m)}-${pad2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`); }
  if (n >= 1) out.push(AS_OF);
  return out;
}
const LONGO = 'Nome muito longo de fundo ou série que precisa quebrar linha sem cortar nada na tela ' + 'X'.repeat(70);
/* QA_DADOS=longo usa nomes extremos; padrão: dados comuns com 3 posições e 12 meses */
const rpcData = {
  me: () => ({ name: NOME, funds: [FA.name, FB.name], pending_legal: [] }),
  painel: (body) => {
    const funds = [FA, FB]; const sel = body.p_funder || null; const ids = sel ? [sel] : funds.map((f) => f.id);
    const pos = (f, i) => ({ fund_id: f.id, fund: f.name, series_id: uuid(i + 1), series: `${i + 1}ª Emissão · ${i + 1}ª Série`, kind: 'debenture', quantity: 10 + i, pu: 1000.123456 + i, value: 123456.78 - i * 1000, invested: 100000 - i * 500, gain: 23456.78, interest_paid: 0, maturity: '2030-06-15' });
    return { as_of: AS_OF, selected: sel, funds,
      totals: ids.map((id) => ({ fund_id: id, fund: funds.find((f) => f.id === id).name, positions: 3, value: 370370.34, invested: 298500, gain: 70370.34, interest_paid: 2222.22 })),
      positions: ids.flatMap((id) => [0, 1, 2].map((i) => pos(funds.find((f) => f.id === id), i))),
      upcoming: [{ date: '2026-12-15', type: 'redemption', fund_id: FA.id, fund: FA.name, series_id: uuid(1), series: '1ª Emissão · 1ª Série', net: 1500.5, overdue: false }, { date: '2027-01-02', type: 'maturity', fund_id: FA.id, fund: FA.name, series_id: uuid(2), series: '2ª Emissão · 2ª Série', net: null, overdue: false }].filter((u) => ids.includes(u.fund_id)),
      notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } };
  },
  serie: (body) => ({ as_of: AS_OF, series: { series_id: body.p_series, fund: FA.name, emission: '1ª Emissão', series: '1ª Série', issue_date: '2026-01-01', maturity: '2030-06-15', issue_pu: 1000 },
    position: { quantity: 10, value: 123456.78, pu_today: 1000.123456, closed: false },
    pu_history: datas(9).map((d, i) => ({ date: d, pu: 1000 + i * 12.345678 })),
    subscriptions: [{ date: '2026-04-20', amount: 42000, quantity: 40, unit_price: 1050 }, { date: '2026-01-10', amount: 100000, quantity: 100, unit_price: 1000 }],
    redemptions: [{ date: null, status: 'pending', quantity: 5, net: 5700 }, { date: '2026-06-15', status: 'paid', quantity: 10, net: 10950 }], interest: [{ date: '2026-07-01', net: 800 }],
    totals: { invested: 142000, redeemed_net: 10950, interest_net: 800, pending_redemptions: 1 }, truncated: { subscriptions: false, redemptions: false, interest: false } }),
  evolucao: (body) => {
    const funds = [FA, FB]; const per = body.p_period || '12m'; const np = { '6m': 6, '12m': 12, '24m': 24, all: 30 }[per] || 12;
    const sel = body.p_funder || null; const ds = datas(np); const escopo = sel ? funds.filter((f) => f.id === sel) : funds;
    const bloco = (f) => ({ fund_id: f.id, fund: f.name, first_date: ds[0], pending_redemptions: 0,
      points: ds.map((d, i) => ({ date: d, value: 1000 * (i + 1) + 0.37, invested: 900 * (i + 1) })),
      flows: ds.map((d, i) => ({ month: d.slice(0, 7) + '-01', contributions: i % 3 === 0 ? 1000 : 0, contributions_count: i % 3 === 0 ? 1 : 0, redemptions_net: i % 5 === 0 ? 100.5 : 0, redemptions_count: i % 5 === 0 ? 1 : 0, interest_net: 10, interest_count: 1 })),
      period_totals: { contributions: 4000, contributions_count: 4, redemptions_net: 300, redemptions_count: 3, interest_net: 120, interest_count: 12 }, undated_paid: { contributions: 0, redemptions: 0 } });
    return { as_of: AS_OF, selected: sel, selected_series: null, period: { key: per, from: ds[0].slice(0, 7) + '-01', to: AS_OF, step: 'month', points: np }, funds, totals_series: escopo.map(bloco), series_list: [], series_data: null, truncated: { points: false, series: false }, limits: { points: 61, series: 50, cost: 3000 } };
  },
  movimentos: (body) => {
    const funds = [FA, FB]; const kinds = ['aporte', 'resgate', 'juros'];
    const rows = Array.from({ length: 12 }, (_, i) => ({ kind: kinds[i % 3], status: i === 5 ? 'pending' : 'paid', date: '2026-12-' + pad2(1 + i), fund: FA.name, series: `${i % 3 + 1}ª Emissão · ${i % 3 + 1}ª Série`, quantity: 10 + i, unit_price: 1000.12, gross: 10001.2 + i, iof: 0, ir: 12.3, net: 9988.9 + i, amount: 10001.2 + i }));
    return { as_of: AS_OF, total: rows.length, limit: body.p_limit || 25, offset: body.p_offset || 0, funds, series_list: [{ series_id: uuid(1), fund_id: FA.id, fund: FA.name, series: '1ª Emissão · 1ª Série' }], rows,
      summary: { contributions: 40000, contributions_count: 4, redemptions_net: 30000, redemptions_count: 4, interest_net: 1200, interest_count: 4, pending_redemptions_net: 100, pending_redemptions_count: 1, pending_contributions: 0, pending_contributions_count: 0 } };
  },
  informe: (body) => {
    const funds = [FA, FB]; const year = body.p_year || 2026;
    const linha = (o) => ({ balance_prev: 90000, balance_end: 123456.78, contributions: 10000, redemptions_gross: 5000, redemptions_cost: 4500, redemptions_gain: 500, redemptions_iof: 0, redemptions_ir: 75, redemptions_net: 4925, interest_gross: 1200, interest_iof: 0, interest_ir: 180, interest_net: 1020, contributions_count: 2, redemptions_count: 1, interest_count: 12, undated_paid: 0, ...o });
    return { as_of: AS_OF, year, selected: body.p_funder || null, period: { to: year + '-12-31', prev_date: (year - 1) + '-12-31', partial: false }, funds,
      series: [{ ...linha({ fund_id: FA.id, fund: FA.name }), series_id: uuid(1), series: '1ª Emissão · 1ª Série' }], fund_totals: funds.map((f) => linha({ fund_id: f.id, fund: f.name })), totals: linha({}), truncated: { series: false }, limits: { series: 200 } };
  },
};

/* ---------- abertura de página ---------- */
let browser; let ORIGIN; let server;
async function boot() {
  server = await serve(); ORIGIN = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();
  return { browser, origin: ORIGIN };
}
async function shutdown() { if (browser) await browser.close(); if (server) server.close(); }

/* opts: scheme, w, h, logged (sessão semeada), reduced */
async function open({ w = 390, h = 800, scheme = 'light', logged = false, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, errors: [], consoleErrors: [], pageErrors: [], csp: [], external: [], unexpected: [], js: new Map(), css: new Map(), reqs: 0 };
  if (logged) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); } }, { k: KEY_AUTH, v: JSON.stringify(sessao()) });
  await ctx.addInitScript(() => {
    window.__csp = []; window.__cls = 0; window.__lcp = 0;
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '') + ':' + (e.lineNumber || '')));
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* sem suporte */ }
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) { /* sem suporte */ }
  });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    if (new URL(u).host === SB_HOST) return route.fallback();
    d.external.push(u); return route.abort();
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (route, body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body === undefined ? null : body) });
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) { body = {}; }
    const rpc = /^\/rest\/v1\/rpc\/(invest_[a-z_]+)$/.exec(u.pathname);
    if (rpc) {
      const n = rpc[1].replace('invest_', '');
      if (rpcData[n]) return json(route, rpcData[n](body));
      if (n === 'legal_pending') return json(route, []);
      if (n === 'conta_aceites') return json(route, [{ kind: 'terms', version: '1', accepted_at: '2026-12-09T10:00:00Z' }, { kind: 'privacy', version: '1', accepted_at: '2026-12-09T10:00:00Z' }]);
      if (n === 'claim') return json(route, { linked: 1, accounts: 1 });
      if (n === 'invite_get') return json(route, { name: NOME, email: EMAIL, fund: FA.name });
      d.unexpected.push('RPC sem simulação: ' + rpc[1]); return json(route, { code: 'P0001', message: 'forbidden' }, 400);
    }
    if (u.pathname === '/auth/v1/user') return json(route, user());
    if (u.pathname === '/auth/v1/token') return json(route, sessao());
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
    d.unexpected.push('chamada Supabase sem simulação: ' + req.method() + ' ' + u.pathname); return json(route, {}, 404);
  });
  const page = await ctx.newPage(); d.page = page;
  page.on('pageerror', (e) => d.pageErrors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') d.consoleErrors.push(m.text()); });
  page.on('request', () => { d.reqs++; });
  page.on('response', (r) => {
    const url = r.url(); if (!url.startsWith(ORIGIN)) return;
    const pth = new URL(url).pathname;
    const kind = /\.js$/.test(pth) ? d.js : /\.css$/.test(pth) ? d.css : null;
    if (kind) kind.set(pth, r.body().then((b) => ({ raw: b.length, gzip: zlib.gzipSync(b).length })).catch(() => null));
  });
  d.close = () => ctx.close();
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  /* espera a tela assentar: h1 presente e sem spinner/esqueleto/aria-busy */
  d.settle = async (ms = 15000) => {
    try {
      await page.waitForFunction(() => {
        const r = document.querySelector('#invest'); if (!r) return false;
        return !!r.querySelector('h1') && !r.querySelector('.spinner') && !r.querySelector('.skel') && !r.querySelector('[aria-busy="true"]');
      }, null, { timeout: ms, polling: 50 });
      await page.waitForTimeout(250); return true;
    } catch (e) { return false; }
  };
  return d;
}
const sevOrder = { critica: 0, alta: 1, media: 2, baixa: 3, info: 4 };
function saveJson(name, data) { fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 1)); }

module.exports = { REPO, ROOT, OUT, WIDTHS, ORIGIN: () => ORIGIN, allRoutes, boot, shutdown, open, sevOrder, saveJson, rpcData, LONGO, FA, FB };
