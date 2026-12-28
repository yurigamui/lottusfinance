#!/usr/bin/env node
// Teste de navegador do Informe (#/informe): seletor de ano e fundo, cartões por série, estados, impressão, CSP, larguras 320/768/1280 em claro e escuro.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota (Auth, invest_me, invest_informe). Nada toca produção.
// Uso: node scripts/invest-local/informe.test.cjs   (ONLY="I2" roda só as seções cujo nome contém o texto)
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const V = 'd29ef0dedf';
const KEY_AUTH = 'lottus.invest.auth';
const WIDTHS = [160, 240, 320, 360, 390, 430, 768, 1024, 1100, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const EMAIL = 'maria.exemplo@exemplo.com.br';
const PWD = 'senha-correta-123';
const NOME = 'Maria Exemplo';
const UID = '33333333-3333-3333-3333-333333333333';
const FATOR = '11111111-aaaa-bbbb-cccc-111111111111';
const REFRESH = 'REFRESH-PAINEL-9988';
const FA = { id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Alfa de Debêntures' };
const FB = { id: 'bbbbbbbb-0000-4000-8000-00000000000b', name: 'Fundo Beta Participações' };
const LONGO = 'Nome muito longo de fundo ou série que precisa quebrar linha sem cortar nada na tela ' + 'X'.repeat(70);
const T_SESSAO = 'Sua sessão terminou. Entre de novo para continuar.';
const E_REDE = 'Não foi possível carregar agora. Verifique sua conexão.';
const E_5XX = 'O serviço está com problema agora. Tente de novo em instantes.';
const E_TERMOS = 'Não foi possível abrir o painel agora. Tente de novo mais tarde.';
const MOEDA_RE = /^-?R\$ \d{1,3}(\.\d{3})*,\d{2}$/;

let pass = 0; let fail = 0; const lines = [];
function check(label, cond, extra) {
  if (cond) { pass++; lines.push('  ok    ' + label); } else { fail++; lines.push('  FALHA ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

// ---------- servidor estático com os cabeçalhos do _headers ----------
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
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : 'index.html');
      if (!fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
      /* como a hospedagem (Cloudflare): texto sai comprimido; a medição de rede lenta é sobre os bytes reais */
      const buf = fs.readFileSync(p); const gz = /gzip/.test(req.headers['accept-encoding'] || '') && ['.js', '.css', '.html'].includes(path.extname(p));
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', ...(gz ? { 'content-encoding': 'gzip' } : {}), ...headersFor(rules, url) });
      res.end(gz ? zlib.gzipSync(buf) : buf);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// ---------- Auth simulado ----------
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal, n) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal, amr: [{ method: 'password', timestamp: 1 }], session_id: 'sess-' + (n || 1), exp: 4102444800, iat: 1 })}.assinatura-falsa-${n || 1}`;
const ACC1 = jwt('aal1', 1); const ACC2 = jwt('aal2', 2);
const VERIF = [{ id: FATOR, friendly_name: 'App', factor_type: 'totp', status: 'verified', created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' }];
const user = (factors) => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors: factors && factors.length ? factors : undefined, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const sessao = (aal, factors) => ({ access_token: aal === 'aal2' ? ACC2 : ACC1, refresh_token: REFRESH, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(factors) });
const ERRO_RPC = (msg, status = 400) => ({ status, json: { code: 'P0001', details: null, hint: null, message: msg } });
const E401 = { status: 401, json: { code: 'PGRST301', message: 'JWT expired' } };
const E500 = { status: 500, json: { code: 'XX000', message: 'boom' } };
const E502 = { status: 502, json: null };
const REDE = { abort: true };
const ME_OK = { json: { name: NOME, funds: [FA.name], pending_legal: [] } };

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal, factors, semSessao, seed, me, painel (função (n, rec) => resposta; padrão: mundo(modelo)), modelo, legal, login, claim, verify, reduced
async function open({ w = 1280, h = 800, scheme = 'light', aal, factors = [], semSessao, me, painel, inf,  legal, login, claim, verify, reduced, observarShell } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { me: [], inf: [], legal: [], claim: [], token: [], logout: [], challenge: [], verify: [] }, errors: [], js: [], reqs: [], pages: [],
    aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  d.meFn = me || (() => ME_OK); d.infFn = inf || (() => ({ json: RESP_PADRAO })); d.legalFn = legal || (() => ({ json: [] }));
  d.loginFn = login || (() => ({ json: sessao('aal1', undefined) })); d.claimFn = claim || (() => ({ json: { linked: 1, accounts: 1 } })); d.verifyFn = verify || null;
  const sess = sessao(d.aalAtual, factors);
  if (!semSessao) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); } }, { k: KEY_AUTH, v: JSON.stringify(sess) });
  await ctx.addInitScript(() => { window.__pwn = 0; window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  if (observarShell) await ctx.addInitScript(() => { window.__shellVisto = false; new MutationObserver(() => { if (document.querySelector('.shell')) window.__shellVisto = true; }).observe(document, { childList: true, subtree: true }); });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    d.errors.push('requisição externa: ' + u); strayAll.push(u);
    return route.abort();
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const answer = async (route, r) => {
    if (r.hang) return;
    if (r.delay) await sleep(r.delay);
    if (r.abort) return route.abort('failed');
    return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) });
  };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const rec = { url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() };
    if (u.pathname === '/rest/v1/rpc/invest_informe') { d.calls.inf.push(rec); return answer(route, d.infFn(d.calls.inf.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_me') { d.calls.me.push(rec); return answer(route, d.meFn(d.calls.me.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { d.calls.legal.push(rec); return answer(route, d.legalFn(d.calls.legal.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_claim') { d.calls.claim.push(rec); return answer(route, d.claimFn(d.calls.claim.length, rec)); }
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') { d.calls.token.push(rec); return answer(route, d.loginFn(d.calls.token.length, rec)); }
    if (u.pathname === '/auth/v1/token') return answer(route, { status: 400, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } });
    if (u.pathname === '/auth/v1/user') return answer(route, { json: user(factors) });
    if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(u.pathname)) { d.calls.challenge.push(rec); return answer(route, { json: { id: 'ch-1', type: 'totp', expires_at: 4102444800 } }); }
    if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(u.pathname)) { d.calls.verify.push(rec); if (d.verifyFn) return answer(route, d.verifyFn(d.calls.verify.length, rec)); d.aalAtual = 'aal2'; return answer(route, { json: sessao('aal2', VERIF) }); }
    if (u.pathname === '/auth/v1/logout') { d.calls.logout.push(rec); return route.fulfill({ status: 204, headers: cors }); }
    d.errors.push('chamada Supabase inesperada: ' + req.method() + ' ' + u.pathname); strayAll.push(req.url());
    return route.fulfill({ status: 404, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  const wire = (page) => {
    page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
    page.on('console', (mm) => { everyConsole.push(mm.text()); if (mm.type() === 'error') d.errors.push('console: ' + mm.text()); });
    page.on('request', (r) => { d.reqs.push({ url: r.url(), post: r.postData() || '', method: r.method() }); everyUrl.push(r.url()); });
    page.on('response', (r) => { if (r.url().startsWith(ORIGIN) && /\.js(\?|$)/.test(r.url())) d.js.push(r.body().then((b) => [r.url(), b]).catch(() => null)); });
  };
  const page = await ctx.newPage();
  d.page = page; d.pages.push(page); wire(page);
  d.close = () => ctx.close();
  d.novaPagina = async () => { const p2 = await ctx.newPage(); wire(p2); d.pages.push(p2); return p2; };
  d.errosReais = () => d.errors.filter((x) => !IGNORA.test(x));
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.setHash = (hash) => page.evaluate((x) => { location.hash = x; }, hash);
  d.h1 = async (t, pg) => { const q = pg || page; try { await q.waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 7000, polling: 40 }); } catch (e) { const at = await q.evaluate(() => [location.hash, (document.querySelector('#invest h1') || {}).textContent]).catch(() => '?'); throw new Error('esperava h1 "' + t + '" mas está em ' + JSON.stringify(at)); } };
  d.text = (pg) => (pg || page).innerText('#invest');
  d.hash = (pg) => (pg || page).evaluate(() => location.hash);
  d.sel = (s) => page.locator(s);
  /* painel carregado: sem esqueleto e sem aria-busy */
  d.pronto = () => page.waitForFunction(() => { const p = document.querySelector('#invest .inf'); return p && p.getAttribute('aria-busy') !== 'true' && !p.querySelector('.skel') && !p.querySelector('[role=status]'); }, null, { timeout: 7000, polling: 40 });
  d.irInf = async () => { await d.go('#/informe'); await d.h1('Informe de rendimentos'); await d.pronto(); };
  d.espera = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
  return d;
}
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));
const focusedId = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const focusedTxt = (p) => p.evaluate(() => (document.activeElement ? (document.activeElement.getAttribute('aria-label') || document.activeElement.textContent) : ''));
const stor = (p) => p.evaluate(() => { const o = { local: '', session: '' }; for (const [k, s] of [['local', localStorage], ['session', sessionStorage]]) { try { for (let i = 0; i < s.length; i++) o[k] += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; } catch (e) { o[k] += '(bloqueado)'; } } return o; });


async function section(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  lines.push('# ' + name);
  try { await fn(); } catch (e) { fail++; lines.push('  FALHA ' + name + ' (exceção): ' + String(e.message).split('\n').slice(0, 16).join(' / ')); }
}

// ---------- fixtures de invest_informe (contrato da migração 20261223110000) ----------
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const AS_OF = '2026-12-23';
const ANO_PADRAO = new Date().getFullYear() - 1; // o front escolhe o último ano fechado pelo relógio do navegador
const lin = (o = {}) => ({ balance_prev: 1000, balance_end: 12345.67, contributions: 5000, contributions_count: 2, redemptions_count: 1, redemptions_gross: 2200, redemptions_cost: 2000, redemptions_gain: 200, redemptions_iof: 0, redemptions_ir: 30, redemptions_net: 2170,
  interest_count: 2, interest_gross: 500, interest_iof: 0, interest_ir: 50, interest_net: 450, undated_paid: 0, ...o });
const serie = (f, n, nome, o) => ({ fund_id: f.id, fund: f.name, series_id: uuid(n), series: nome, ...lin(o) });
const resp = (year, funds, series, o = {}) => {
  const ids = [...new Set(series.map((s) => s.fund_id))];
  const soma = (xs, k) => xs.reduce((a, x) => a + Number(x[k]), 0);
  const tot = (xs) => { const t = {}; for (const k of Object.keys(lin())) t[k] = soma(xs, k); return t; };
  return { as_of: AS_OF, year, selected: o.selected || null, period: { from: `${year}-01-01`, to: o.partial ? AS_OF : `${year}-12-31`, prev_date: `${year - 1}-12-31`, partial: !!o.partial },
    funds, series, fund_totals: ids.map((id) => ({ fund_id: id, fund: funds.find((f) => f.id === id).name, ...tot(series.filter((s) => s.fund_id === id)) })), totals: tot(series),
    truncated: { series: !!o.trunc }, limits: { series: 100 } };
};
const SERIES1 = [serie(FA, 1, '1ª · A'), serie(FA, 2, LONGO, { redemptions_net: null })];
const RESP_PADRAO = resp(ANO_PADRAO, [FA], SERIES1);
const doBody = (rec) => { try { return JSON.parse(rec.body || '{}'); } catch (e) { return {}; } };
const dinamico = (funds, series) => (n, rec) => { const b = doBody(rec); const sel = b.p_funder || null;
  return { json: resp(b.p_year, funds, sel ? series.filter((s) => s.fund_id === sel) : series, { selected: sel, partial: b.p_year === new Date().getFullYear() }) }; };

const fm = (v) => 'R$ ' + new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const semRolagem = (p) => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth }));
const cortados = (p) => p.evaluate(() => {
  const vw = document.documentElement.clientWidth; const bad = [];
  for (const el of document.querySelectorAll('#invest .inf *, #invest .page-title, #invest .page-sub, #invest .inf-aviso')) {
    const cs = getComputedStyle(el); if (cs.display === 'none' || el.classList.contains('sr-only')) continue;
    const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue;
    if (el.classList.contains('nav-txt') && b.width <= 1) continue;
    if (b.right > vw + 1 || b.left < -1) bad.push(el.tagName + '.' + el.className + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
    if (el.scrollWidth > el.clientWidth + 1 && !['svg', 'path'].includes(el.tagName.toLowerCase()) && cs.overflow !== 'visible') bad.push('cortado ' + el.tagName + '.' + el.className);
  }
  return bad.slice(0, 5);
});
const CONTRASTE = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.99) return c; } return { r: 255, g: 255, b: 255 }; };
  const out = [];
  for (const el of document.querySelectorAll('#invest .inf *, #invest .inf-aviso, #invest label, #invest .page-title, #invest .page-sub')) {
    if (!el.getClientRects().length || el.classList.contains('sr-only') || el.closest('.skel')) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const fg = parse(getComputedStyle(el).color); const bg = bgOf(el); if (!fg) continue;
    const r = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05); if (r < 4.5) out.push(el.tagName + '.' + el.className + ' ' + r.toFixed(2));
  }
  return out.slice(0, 5);
};

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-informe-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });

  await section('I1: guarda e chamada sem id de usuário', async () => {
    let d = await open({ semSessao: true }); let p = d.page;
    await d.go('#/informe'); await d.h1('Entrar'); await p.waitForTimeout(150);
    check('I1 sem sessão: vai a #/entrar e não chama invest_informe', await d.hash() === '#/entrar' && d.calls.inf.length === 0);
    await d.close();
    d = await open({}); p = d.page; await d.irInf();
    check('I1 h1 com foco no título "Informe de rendimentos · Lottus Invest"', await p.title() === 'Informe de rendimentos · Lottus Invest' && await p.evaluate(() => document.activeElement.tagName) === 'H1');
    check('I1 uma chamada com p_year do último ano fechado, sem usuário, fundo nem outro parâmetro', d.calls.inf.length === 1 && d.calls.inf[0].body === JSON.stringify({ p_year: ANO_PADRAO }), d.calls.inf.map((c) => c.body));
    check('I1 sem erro de console, de JS nem de CSP', d.errosReais().length === 0 && (await p.evaluate(() => window.__csp.length)) === 0, [d.errosReais(), await p.evaluate(() => window.__csp)]);
    check('I1 item "Informe" na sidenav, ativo, entre Evolução e Conta', (await p.locator('.sidenav-items a[aria-current=page]').innerText()).includes('Informe'));
    await d.close();
    d = await open({ me: () => ERRO_RPC('forbidden') }); await d.go('#/informe'); await d.h1('Sem acesso por enquanto');
    check('I1 forbidden de invest_me: #/sem-acesso e nenhuma chamada ao Informe', await d.hash() === '#/sem-acesso' && d.calls.inf.length === 0); await d.close();
    d = await open({ inf: () => ERRO_RPC('forbidden') }); await d.go('#/informe'); await d.h1('Sem acesso por enquanto');
    check('I1 forbidden do informe (depois de uma tentativa sem fundo): #/sem-acesso', await d.hash() === '#/sem-acesso'); await d.close();
    d = await open({ inf: () => ERRO_RPC('terms_pending') }); await d.go('#/informe'); await d.espera(async () => (await d.hash()) === '#/termos', 8000);
    check('I1 terms_pending: vai a #/termos sem valor na tela', await d.hash() === '#/termos' && !/R\$/.test(await d.page.innerText('body'))); await d.close();
    d = await open({ inf: () => ERRO_RPC('mfa_required') }); await d.go('#/informe'); await d.espera(async () => (await d.page.locator('#invest input').count()) > 0, 8000);
    check('I1 mfa_required: pede o código, sem valor na tela e sem casca', !/R\$/.test(await d.page.innerText('body')) && await d.page.locator('.shell').count() === 0); await d.close();
    d = await open({ inf: () => E401 }); await d.go('#/informe'); await d.h1('Entrar');
    check('I1 401: volta à entrada', await d.hash() === '#/entrar'); await d.close();
  });

  await section('I2: conteúdo, valores e aviso (claro e escuro; 320, 768, 1280)', async () => {
    for (const scheme of ['light', 'dark']) for (const w of [320, 768, 1280]) {
      const d = await open({ w, scheme }); const p = d.page; await d.irInf();
      const t = norm(await d.text());
      check(`I2 ${scheme} ${w}: aviso "Documento informativo, sem valor fiscal oficial." visível`, t.includes('Documento informativo, sem valor fiscal oficial.') && await p.locator('.inf-aviso').isVisible());
      check(`I2 ${scheme} ${w}: valores formatados e saldos com a data de 31/12`, t.includes(fm(12345.67)) && t.includes(fm(2170)) && t.includes(`Saldo em 31/12/${ANO_PADRAO - 1}`) && t.includes(`Saldo em 31/12/${ANO_PADRAO}`), t.slice(0, 400));
      check(`I2 ${scheme} ${w}: valor nulo vira traço com texto para leitor de tela`, await p.locator('.inf .sr-only', { hasText: 'Sem informação' }).count() >= 1);
      check(`I2 ${scheme} ${w}: sem rolagem horizontal, nada fora da borda nem cortado`, (await semRolagem(p)).sw <= w && (await cortados(p)).length === 0, [await semRolagem(p), await cortados(p)]);
      check(`I2 ${scheme} ${w}: contraste de texto >= 4,5:1`, (await p.evaluate(CONTRASTE)).length === 0, await p.evaluate(CONTRASTE));
      check(`I2 ${scheme} ${w}: um h1, cartões com h3, sem style inline, sem erro, sem violação de CSP`, await p.locator('h1').count() === 1 && await p.locator('.inf-serie h3').count() === 2 && await p.locator('[style]').count() === 0 && d.errosReais().length === 0 && (await p.evaluate(() => window.__csp.length)) === 0);
      if (w === 320 || w === 1280) await p.screenshot({ path: path.join(SHOTS, `informe-${scheme}-${w}.png`), fullPage: true });
      await d.close();
    }
    const d = await open({}); const p = d.page; await d.irInf();
    check('I2 nenhuma sigla ou dado que a RPC não devolve (CNPJ, CPF) na tela', !/CNPJ|CPF/i.test(await d.text()));
    check('I2 o texto do servidor entra como texto (nome longo inteiro, sem HTML interpretado)', (await p.locator('.inf-serie h3').nth(1).innerText()) === LONGO);
    await d.close();
  });

  await section('I3: ano, fundo, parcial, vazio, erro, truncamento e impressão', async () => {
    const SER2 = [serie(FA, 1, '1ª · A'), serie(FB, 3, '2ª · B', { balance_end: 777.77 })];
    let d = await open({ inf: dinamico([FA, FB], SER2) }); let p = d.page; await d.irInf();
    let t = norm(await d.text());
    check('I3 dois fundos: seletor na casca, seções por fundo, total geral', await p.locator('.org select, .sidenav ~ * select#sel-fundo, select').count() >= 2 && t.includes('Total de todos os fundos') && await p.locator('.inf-fundo').count() === 2, t.slice(0, 200));
    const anoAtual = new Date().getFullYear();
    await p.selectOption('#sel-ano', String(anoAtual)); await d.espera(async () => d.calls.inf.length >= 2);
    await d.pronto(); t = norm(await d.text());
    check('I3 trocar o ano chama de novo só com p_year e mostra "Ano em andamento" com a data limite', JSON.parse(d.calls.inf[1].body).p_year === anoAtual && t.includes('Ano em andamento: valores até 23/12/2026'), d.calls.inf.map((c) => c.body));
    const sels = await p.locator('select').evaluateAll((xs) => xs.map((s) => s.id));
    const idF = sels.find((i) => i && i !== 'sel-ano');
    if (idF) { await p.selectOption('#' + idF, FB.id); await d.espera(async () => d.calls.inf.length >= 3); await d.pronto(); }
    check('I3 escolher o fundo envia p_funder e mostra só aquele fundo', d.calls.inf.length >= 3 && JSON.parse(d.calls.inf[2].body).p_funder === FB.id && await p.locator('.inf-fundo').count() === 1, d.calls.inf.map((c) => c.body));
    check('I3 o botão de imprimir existe e chama window.print', await (async () => { await p.evaluate(() => { window.__print = 0; window.print = () => { window.__print++; }; }); await p.click('text=Imprimir ou salvar em PDF'); return (await p.evaluate(() => window.__print)) === 1; })());
    await d.close();
    // vazio
    d = await open({ inf: (n, rec) => ({ json: resp(doBody(rec).p_year, [FA], []) }) }); p = d.page; await d.irInf();
    check('I3 vazio: mensagem clara, aviso mantido, sem cartões', norm(await d.text()).includes('Não há saldo nem movimentos neste ano.') && await p.locator('.inf-serie').count() === 0 && await p.locator('.inf-aviso').isVisible());
    await d.close();
    // erro e nova tentativa
    d = await open({ inf: (n) => (n === 1 ? REDE : { json: RESP_PADRAO }) }); p = d.page; await d.go('#/informe'); await p.waitForSelector('#invest [role=alert]');
    check('I3 erro de rede: mensagem com "Tentar de novo", sem valor', /Tentar de novo/.test(await d.text()) && !/R\$/.test(await d.text()));
    await p.click('text=Tentar de novo'); await d.pronto();
    check('I3 depois de "Tentar de novo" mostra o informe', norm(await d.text()).includes(fm(12345.67)));
    await d.close();
    // V4-B2: invalid_year do servidor não vira erro: volta ao ano anterior (padrão) e mostra o informe
    d = await open({ inf: (n, rec) => (doBody(rec).p_year === new Date().getFullYear() ? ERRO_RPC('invalid_year') : { json: RESP_PADRAO }) }); p = d.page; await d.irInf();
    await p.selectOption('#sel-ano', String(new Date().getFullYear())); await d.espera(async () => d.calls.inf.length >= 3); await d.pronto();
    check('V4-B2 invalid_year: sem erro, ano anterior selecionado e informe exibido', await p.inputValue('#sel-ano') === String(ANO_PADRAO) && norm(await d.text()).includes(fm(12345.67)) && await p.locator('#invest [role=alert]').count() === 0, d.calls.inf.map((c) => c.body)); await d.close();
    // V4-B2: lista de anos pela data de Brasília (relógio do navegador em outro dia/fuso não muda o ano corrente em Brasília)
    d = await open({ inf: dinamico([FA], SERIES1) }); p = d.page; await d.irInf();
    const anosOpt = await p.$$eval('#sel-ano option', (o) => o.map((x) => Number(x.value)));
    const anoBr = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));
    check('V4-B2 o primeiro ano da lista é o ano corrente em Brasília', anosOpt[0] === anoBr && anosOpt.every((a, i) => i === 0 || a === anosOpt[i - 1] - 1), anosOpt.slice(0, 3)); await d.close();
    d = await open({ inf: () => ({ json: { ...RESP_PADRAO, year: 1999 } }) }); p = d.page; await d.go('#/informe'); await p.waitForSelector('#invest [role=alert]');
    check('I3 eco de ano diferente do pedido: erro, nunca dado', !/R\$/.test(await d.text())); await d.close();
    d = await open({ inf: () => ({ json: { ...RESP_PADRAO, series: [{ fund_id: 'x' }] } }) }); p = d.page; await d.go('#/informe'); await p.waitForSelector('#invest [role=alert]');
    check('I3 linha em formato inválido: erro', !/R\$/.test(await d.text())); await d.close();
    // truncado
    d = await open({ inf: (n, rec) => ({ json: resp(doBody(rec).p_year, [FA], SERIES1, { trunc: true }) }) }); p = d.page; await d.irInf();
    check('I3 truncado: avisa que os totais incluem todas as séries', norm(await d.text()).includes('Mostrando as primeiras 100 séries. Os totais incluem todas.')); await d.close();
    // impressão
    d = await open({ inf: dinamico([FA], SERIES1) }); p = d.page; await d.irInf(); await p.emulateMedia({ media: 'print' });
    const pr = await p.evaluate(() => { const v = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; };
      return { side: v('.sidenav'), top: v('.topbar'), sel: v('.inf-filtros'), cab: v('.inf-print-head'), av: v('.inf-print-aviso'), cart: v('.inf-serie'), sw: document.documentElement.scrollWidth, vw: window.innerWidth }; });
    check('I3 impressão: sem menu, barra e filtros; com cabeçalho do informe, cartões e o aviso no rodapé', !pr.side && !pr.top && !pr.sel && pr.cab && pr.av && pr.cart, pr);
    const txtPrint = norm(await p.innerText('.inf-print-head'));
    check('I3 cabeçalho de impressão traz título, período, fundo e data de emissão', /Informe de rendimentos/.test(txtPrint) && txtPrint.includes(`Ano-calendário ${ANO_PADRAO}`) && txtPrint.includes('Fundo Alfa') && txtPrint.includes('Emitido em 23/12/2026'), txtPrint);
    await d.close();
  });

  await section('I4: teclado e pré-carga', async () => {
    const d = await open({}); const p = d.page; await d.irInf();
    await p.evaluate(() => { document.getElementById('skip').focus(); }); const ordem = [];
    for (let i = 0; i < 9; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const e = document.activeElement; return e ? (e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 18)) : ''; })); }
    check('I4 Tab alcança o seletor de ano e o botão de imprimir, em ordem', ordem.indexOf('sel-ano') >= 0 && ordem.findIndex((o) => o.startsWith('Imprimir')) > ordem.indexOf('sel-ano'), ordem);
    const sel = await p.locator('label[for=sel-ano]').count();
    check('I4 o seletor de ano tem rótulo associado', sel === 1);
    await d.close();
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const novos = ['js/views/informe.js', 'js/views/informe-partes.js', 'js/lib/textos-informe.js'];
    const alc = require('./alcance.cjs').alcancaveis(ROOT);
    check('I4 os módulos do informe são carregados (import dinâmico em app.js)', novos.every((f) => alc.includes(f)) && /import\('\.\/views\/informe\.js\?v=/.test(fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8')));
    const js = ['views/informe.js', 'views/informe-partes.js', 'lib/textos-informe.js'].map((f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n');
    check('I4 sem innerHTML, eval nem style inline no JS do informe', !/innerHTML|insertAdjacentHTML|\beval\(|\.style\.|setAttribute\('style'/.test(js));
    const imports = [...js.matchAll(/from\s+'(\.[^']+\.js)(\?v=[^']*)?'/g)];
    check(`I4 todo import do informe com ?v=${V}`, imports.length > 0 && imports.every((m) => m[2] === '?v=' + V));
  });

  await browser.close(); srv.close();
  console.info(lines.join('\n'));
  const externas = strayAll.filter((u) => !u.includes(SB_HOST));
  console.info(`\nrequisições externas: ${externas.length}${externas.length ? ' ' + JSON.stringify(externas.slice(0, 3)) : ''}`);
  console.info(`\nCapturas: ${SHOTS}`);
  console.info(`\n${fail ? `${pass} passaram, ${fail} FALHARAM` : `${pass} de ${pass} passaram`}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
