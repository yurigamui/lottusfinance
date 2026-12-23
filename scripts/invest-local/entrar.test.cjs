#!/usr/bin/env node
// Teste de navegador da seção Invest 1.3 (Entrar), AC1 a AC16.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (POST /auth/v1/token, GET /auth/v1/user, /auth/v1/factors/*/challenge e verify, /auth/v1/resend, /auth/v1/signup, /auth/v1/logout, invest_invite_get).
// Nenhuma requisição sai da máquina; nada toca produção. O relógio do Playwright (page.clock) evita esperar 3 s, 60 s e 1 hora.
// Uso: node scripts/invest-local/entrar.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execSync } = require('node:child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const REPO = path.resolve(__dirname, '../..');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const V = 'b11646b22e';
const KEY_AUTH = 'lottus.invest.auth';
const KEY_TOKEN = 'lottus.invest.convite';
const KEY_REENVIO = 'lottus.invest.reenvio';
const TOKEN = 'iv_' + 'a1b2c3d4e5f6'.repeat(4);
const PWD = 'Zq9!distintaSENHA-7731';
const SEG_ACCESS = 'TOKSEGREDO-ACCESS-9911';
const SEG_REFRESH = 'TOKSEGREDO-REFRESH-9922';
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const EMAIL = 'maria.exemplo@exemplo.com.br';
const VALID = { name: 'Maria Exemplo', email: ' Maria.Exemplo@Exemplo.com.br ', fund: 'Fundo Exemplo I' };
const LONGMAIL = 'e'.repeat(120) + '@' + 'd'.repeat(72) + '.com.br'; // 200 caracteres
const UID = '33333333-3333-3333-3333-333333333333';
const FATOR = '11111111-aaaa-bbbb-cccc-111111111111';

const H1_ENTRAR = 'Entrar';
const H1_CONFIRME = 'Confirme seu e-mail';
const H1_CODIGO = 'Código de verificação';
const H1_SOON = 'Painel'; /* #/painel é o Painel real desde a 2.4 (antes: "em breve") */
const H1_VINC = 'Vinculando sua conta ao seu cadastro…'; // 1.4: depois do login o claim fica pendente (hang) e a tela de passagem continua em "carregando"
const H1_OK = 'Você foi convidado(a)';
const H1_CRIAR = 'Criar conta';
const T_LOGIN = 'E-mail ou senha incorretos.';
const T_LIMITE = 'Muitas tentativas. Aguarde alguns minutos e tente de novo, ou use Esqueci minha senha.';
const T_REDE = 'Não foi possível concluir agora. Verifique sua conexão.';
const T_GERAL = 'Não foi possível concluir agora. Tente de novo.';
const T_LIM_REENVIO = 'Você atingiu o limite de reenvios. Tente em 1 hora.';
const T_SESSAO = 'Sua sessão terminou. Entre de novo para continuar.';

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
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', ...headersFor(rules, url) });
      res.end(fs.readFileSync(p));
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// ---------- respostas simuladas do Auth ----------
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal, n) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal, amr: [{ method: 'password', timestamp: 1 }], session_id: 'sess-' + (n || 1), exp: 4102444800, iat: 1 })}.assinatura-falsa-${n || 1}`;
const ACC1 = jwt('aal1'); const ACC2 = jwt('aal2', 2);
const REFRESH = 'REFRESH-TOKEN-SESSAO-5566';
const FATORES = [{ id: FATOR, friendly_name: 'App', factor_type: 'totp', status: 'verified', created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' }];
const user = (factors) => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const SESSAO_OK = { json: { access_token: ACC1, refresh_token: REFRESH, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(undefined) } };
const SESSAO_MFA = { json: { access_token: ACC1, refresh_token: REFRESH, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(FATORES) } };
const VERIFY_OK = { json: { access_token: ACC2, refresh_token: REFRESH + '-2', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(FATORES) } };
const INVALIDAS = { status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
const NAO_CONF = { status: 400, json: { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' } };
const LIMITE429 = { status: 429, json: { code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' } };
const ERRO500 = { status: 500, json: { code: 500, error_code: 'unexpected_failure', msg: 'boom' } };
const BANIDO = { status: 400, json: { code: 400, error_code: 'user_banned', msg: 'User is banned' } };
const COD_ERRADO = { status: 400, json: { code: 400, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' } };
const REDE = { abort: true };
const RESEND_OK = { json: {} };
const NOVO = { json: { id: UID, aud: 'authenticated', role: '', email: EMAIL, identities: [{ id: 'a' }], app_metadata: {}, user_metadata: {}, created_at: '2026-12-09T10:00:00Z' } };

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = []; const everyErrors = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

async function open({ w = 390, h = 800, scheme = 'light', login, refresh, verify, resend, rpc, signup, noLocal, noSession, clock, reduced } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { token: [], refresh: [], user: [], challenge: [], verify: [], resend: [], signup: [], logout: [], rpc: [] }, errors: [], js: [], reqs: [], pages: [],
    loginFn: login || (() => SESSAO_OK), refreshFn: refresh || (() => ({ status: 400, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } })),
    verifyFn: verify || (() => VERIFY_OK), resendFn: resend || (() => RESEND_OK), rpcFn: rpc || (() => ({ json: VALID })), signupFn: signup || (() => NOVO) };
  d.rpc = d.calls.rpc;
  if (noLocal) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('bloqueado'); } }); });
  if (noSession) await ctx.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('bloqueado'); } }); });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    d.errors.push('requisição externa: ' + u); strayAll.push(u);
    return route.abort();
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const answer = async (route, r) => {
    if (r.hang) return; // nunca responde (a tela fica em "carregando")
    if (r.delay) await sleep(r.delay);
    if (r.abort) return route.abort('failed');
    return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) });
  };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const rec = { url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() };
    if (u.pathname === '/rest/v1/rpc/invest_claim') { d.calls.claim = (d.calls.claim || []); d.calls.claim.push(rec); return answer(route, { hang: true }); }
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { return answer(route, { json: [] }); } /* 1.8: quem está logado e abre #/termos consulta os pendentes; aqui, nenhum */
    if (u.pathname === '/rest/v1/rpc/invest_painel') return answer(route, { json: { as_of: '2026-12-10', selected: null, funds: [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Exemplo' }], totals: [], positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } }); /* 2.4 a 2.7: #/painel deixou de ser "em breve"; as suítes da Parte 1 só precisam de um painel vazio válido */
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') return answer(route, { json: [] }); /* tela Conta: termos aceitos (só leitura) */
    if (u.pathname === '/rest/v1/rpc/invest_me') { d.calls.me = (d.calls.me || []); d.calls.me.push(rec); return answer(route, { json: { name: 'Maria Exemplo', funds: ['Fundo Exemplo'], pending_legal: [] } }); } /* seção 1.6: a Conta lê o perfil */
    if (u.pathname === '/rest/v1/rpc/invest_invite_get') { d.calls.rpc.push(rec); return answer(route, d.rpcFn(d.calls.rpc.length)); }
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') { d.calls.token.push(rec); return answer(route, d.loginFn(d.calls.token.length, JSON.parse(rec.body || '{}'))); }
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') { d.calls.refresh.push(rec); return answer(route, d.refreshFn(d.calls.refresh.length, rec)); }
    if (u.pathname === '/auth/v1/user') { d.calls.user.push(rec); return answer(route, { json: user(undefined) }); }
    if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(u.pathname)) { d.calls.challenge.push(rec); return answer(route, { json: { id: 'ch-1', type: 'totp', expires_at: 4102444800 } }); }
    if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(u.pathname)) { d.calls.verify.push(rec); return answer(route, d.verifyFn(d.calls.verify.length, JSON.parse(rec.body || '{}'))); }
    if (u.pathname === '/auth/v1/resend') { d.calls.resend.push(rec); return answer(route, d.resendFn(d.calls.resend.length, rec)); }
    if (u.pathname === '/auth/v1/signup') { d.calls.signup.push(rec); return answer(route, d.signupFn(d.calls.signup.length, rec)); }
    if (u.pathname === '/auth/v1/logout') { d.calls.logout.push(rec); return route.fulfill({ status: 204, headers: cors }); }
    d.errors.push('chamada Supabase inesperada: ' + req.method() + ' ' + u.pathname); strayAll.push(req.url());
    return route.fulfill({ status: 404, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  await ctx.addInitScript(() => { window.__pwn = 0; });
  const wire = (page) => {
    page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
    page.on('console', (m) => { everyConsole.push(m.text()); if (m.type() === 'error') d.errors.push('console: ' + m.text()); });
    page.on('request', (r) => { const rq = { url: r.url(), post: r.postData() || '', referer: r.headers().referer || '', method: r.method() }; d.reqs.push(rq); everyUrl.push(rq.url); everyReferer.push(rq.referer); everyPost.push(rq); });
    page.on('response', (r) => { if (r.url().startsWith(ORIGIN) && /\.js(\?|$)/.test(r.url())) d.js.push(r.body().then((b) => [r.url(), b]).catch(() => null)); });
  };
  const page = await ctx.newPage();
  d.page = page; d.pages.push(page); wire(page);
  if (clock === 'frozen') { await page.clock.install({ time: new Date('2026-12-09T10:00:00Z') }); await page.clock.pauseAt(new Date('2026-12-09T10:00:05Z')); }
  else if (clock) await page.clock.install({ time: new Date('2026-12-09T10:00:00Z') });
  d.close = () => ctx.close();
  d.errosReais = () => d.errors.filter((x) => !IGNORA.test(x));
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.setHash = (hash) => page.evaluate((x) => { location.hash = x; }, hash);
  d.h1 = (t, pg) => (pg || page).waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 6000, polling: 50 });
  d.text = () => page.innerText('#invest');
  d.html = () => page.evaluate(() => document.getElementById('invest').innerHTML);
  d.hash = (pg) => (pg || page).evaluate(() => location.hash);
  d.irEntrar = async () => { await d.go('#/entrar'); await d.h1(H1_ENTRAR); };
  d.fill = async (email = EMAIL, pw = PWD, pg) => { const p = pg || page; await p.fill('#email', email); await p.fill('#senha', pw); };
  d.enviar = async (email, pw, pg) => { const p = pg || page; await d.fill(email, pw, p); await p.click('button[type=submit]'); };
  d.entrarOk = async () => { await d.irEntrar(); await d.enviar(); await d.h1(H1_VINC); };
  d.novaPagina = async () => { const p = await ctx.newPage(); wire(p); d.pages.push(p); return p; };
  d.alertText = (pg) => (pg || page).locator('#invest [role=alert]:not([hidden])').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.statusText = (pg) => (pg || page).locator('#invest [role=status]').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.sb = () => d.reqs.filter((r) => r.url.includes(SB_HOST));
  return d;
}
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));
const focusedId = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const stor = (p) => p.evaluate(() => { const o = { local: '', session: '' }; for (const [k, s] of [['local', localStorage], ['session', sessionStorage]]) { try { for (let i = 0; i < s.length; i++) o[k] += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; } catch (e) { o[k] += '(bloqueado)'; } } return o; });
const allText = (p) => p.evaluate(() => document.documentElement.outerHTML + '|' + document.title + '|' + [...document.querySelectorAll('input,textarea')].map((i) => i.value).join('|') + '|' + document.body.innerText + '|' + location.href + '|' + document.cookie);

async function section(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  lines.push('# ' + name);
  try { await fn(); } catch (e) { fail++; lines.push('  FALHA ' + name + ' (exceção): ' + String(e.message).split('\n').slice(0, 16).join(' / ')); }
}

// medida de rolagem horizontal e de elementos fora da borda / cortados.
// Campos de texto (input) rolam o texto por dentro por natureza e ficam fora da medida de corte; o e-mail do convite de 200 caracteres aparece completo e quebrado abaixo do campo (.iv-emailfull, medido e comparado no teste).
const MEDIR = () => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.classList.contains('skip-link') || el.classList.contains('sr-only')) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    const nome = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (b.right > vw + 1 || b.left < -1) bad.push(`${nome} (${Math.round(b.left)}..${Math.round(b.right)})`);
    else if ((cs.overflowX !== 'visible') && el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'HTML' && el.tagName !== 'BODY' && el.tagName !== 'INPUT') bad.push(`${nome} cortado (${el.scrollWidth}>${el.clientWidth})`);
  }
  const full = document.querySelector('.iv-emailfull');
  if (full && full.scrollWidth > full.clientWidth + 1) bad.push('iv-emailfull cortado');
  return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 6) };
};

// contraste (WCAG) levando em conta a opacidade acumulada do elemento
const CONTRASTE = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.99) return c; } return parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255 }; };
  const opac = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const out = [];
  for (const el of document.querySelectorAll('#invest h1, #invest p, #invest a, #invest button, #invest strong, #invest span, #invest label, #invest .help, #invest .ferr, #invest input:not([type=checkbox])')) {
    if (!el.getClientRects().length || el.hidden) continue;
    const txt = el.matches('input') ? el.value : (el.textContent || '').trim();
    if (!txt) continue;
    const fg = parse(getComputedStyle(el).color); const bg = bgOf(el);
    if (!fg) continue;
    const o = opac(el);
    const mix = { r: fg.r * o + bg.r * (1 - o), g: fg.g * o + bg.g * (1 - o), b: fg.b * o + bg.b * (1 - o) };
    const l1 = lum(mix); const l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio < 4.5) out.push(el.tagName.toLowerCase() + '.' + el.className + ' ' + ratio.toFixed(2));
  }
  return out;
};
const ALVOS = () => [...document.querySelectorAll('#invest a:not(.iv-check a), #invest button, #invest input:not([type=checkbox]), #invest .iv-check label')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 30) || e.id, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44);
const d0 = (p) => p.evaluate(() => location.hash);
const sessaoExpirada = () => JSON.stringify({ access_token: ACC1, refresh_token: REFRESH, expires_in: 3600, expires_at: 1000, token_type: 'bearer', user: user(undefined) });

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-entrar-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;

  // ===== AC1 =====
  await section('AC1: credenciais certas: 1 chamada, sessão em lottus.invest.auth, vai a #/vincular; clique duplo e Enter repetido', async () => {
    const d = await open({ login: () => ({ ...SESSAO_OK, delay: 300 }) }); const p = d.page;
    await d.irEntrar();
    check('AC1 sem sessão guardada, abrir #/entrar não faz nenhuma requisição ao Supabase', d.sb().length === 0, d.sb().length);
    check('AC1 h1 "Entrar" com foco, título "Entrar · Lottus Invest", lead "Acesse seus investimentos."', await focusedTag(p) === 'H1' && await p.title() === 'Entrar · Lottus Invest' && (await d.text()).includes('Acesse seus investimentos.'));
    const f = await p.evaluate(() => { const e = document.getElementById('email'); const s = document.getElementById('senha'); return { ea: e.autocomplete, em: e.inputMode, et: e.type, sa: s.autocomplete, st: s.type, tg: document.querySelector('.iv-toggle').getAttribute('aria-pressed'), ml: s.maxLength, labelE: document.querySelector('label[for=email]').textContent, labelS: document.querySelector('label[for=senha]').textContent }; });
    check('AC1 campos: e-mail (username, inputmode=email) e senha (current-password, Mostrar com aria-pressed=false)', f.ea === 'username' && f.em === 'email' && f.et === 'email' && f.sa === 'current-password' && f.st === 'password' && f.tg === 'false' && f.labelE === 'E-mail' && f.labelS === 'Senha', f);
    const hist0 = await p.evaluate(() => history.length);
    await p.fill('#email', ' Maria.Exemplo@Exemplo.com.br '); await p.fill('#senha', PWD);
    const bb = await p.locator('button[type=submit]').boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.waitForTimeout(80);
    const busy = await p.evaluate(() => { const b = document.querySelector('button[type=submit]'); return b ? [b.textContent, b.getAttribute('aria-busy')] : null; });
    check('AC1 enquanto envia: botão aria-busy="true" e "Entrando…"', busy && busy[1] === 'true' && busy[0] === 'Entrando…', busy);
    await p.locator('#senha').focus(); for (let i = 0; i < 5; i++) await p.keyboard.press('Enter');
    await d.h1(H1_VINC); await p.waitForTimeout(500);
    check('AC1 clique duplo + Enter repetido: exatamente 1 chamada signInWithPassword', d.calls.token.length === 1, d.calls.token.length);
    const c = d.calls.token[0]; const body = JSON.parse(c.body);
    check('AC1 POST /auth/v1/token?grant_type=password; e-mail minúsculo e sem espaços; senha só no corpo', c.method === 'POST' && body.email === EMAIL && body.password === PWD && !c.url.includes(PWD) && !c.url.includes('maria'), [c.url.replace(ORIGIN, ''), Object.keys(body)]);
    const s = await stor(p);
    check('AC1 sessão guardada em localStorage na chave lottus.invest.auth (com o access_token do Auth)', s.local.includes(KEY_AUTH + '=') && s.local.includes(ACC1) && s.local.includes(REFRESH), s.local.slice(0, 80));
    check('AC1 única chave no localStorage é a do Auth; sessionStorage sem token', s.local.split(';').filter(Boolean).every((x) => x.startsWith(KEY_AUTH)) && !s.session.includes(ACC1) && !s.session.includes(REFRESH), s.session);
    check('AC1 vai a #/vincular (em breve, seção 1.4) trocando a entrada do histórico (Voltar não volta ao login)', await d.hash() === '#/vincular' && await p.evaluate(() => history.length) === hist0, [await d.hash(), hist0, await p.evaluate(() => history.length)]);
    check('AC1 a senha não está mais no DOM nem em campo', !(await allText(p)).includes(PWD));
    check('AC1 tela de destino tem saída: botão Sair', await p.locator('#invest button:has-text("Sair")').count() === 1);
    await p.reload(); await d.h1(H1_VINC);
    check('AC1 F5 em #/vincular: continua com sessão sem nova chamada de senha, de renovação ou de usuário', d.calls.token.length === 1 && d.calls.refresh.length === 0 && d.calls.user.length === 0, [d.calls.token.length, d.calls.refresh.length, d.calls.user.length]);
    await d.go('#/entrar'); await d.h1(H1_VINC);
    check('AC8/AC1 abrir #/entrar com sessão válida vai direto a #/vincular, sem chamada de rede', await d.hash() === '#/vincular' && d.calls.token.length === 1 && d.calls.refresh.length === 0);
    await d.go(''); await d.h1(H1_VINC);
    check('AC1 a raiz com sessão também vai a #/vincular', await d.hash() === '#/vincular');
    check('AC1 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((x, y) => x + y[1], 0) };
    await d.close();
  });

  // ===== AC2 =====
  await section('AC2: e-mail inexistente e senha errada: DOM byte a byte idêntico, mensagem única, foco e senha limpa', async () => {
    const htmls = []; const extras = [];
    for (const [nome, email] of [['e-mail inexistente', 'ninguem@exemplo.com'], ['senha errada', EMAIL], ['outro e-mail inexistente', 'zzz@outro.org']]) {
      const d = await open({ login: () => INVALIDAS, clock: 'frozen' }); const p = d.page;
      await d.irEntrar(); await d.enviar(email, 'senha-errada-1');
      await p.waitForSelector('#invest .iv-msg[role=alert] > *');
      htmls.push(await d.html());
      const e = await p.evaluate(() => ({ foco: document.activeElement.id, senha: document.getElementById('senha').value, t: document.title, h1: document.querySelector('h1').textContent, busy: document.querySelector('button[type=submit]').getAttribute('aria-busy') }));
      extras.push(JSON.stringify(e));
      check(`AC2 ${nome}: mensagem "${T_LOGIN}" em role=alert, foco na senha, senha limpa, botão livre`, await d.alertText() === T_LOGIN && e.foco === 'senha' && e.senha === '' && e.busy === null, e);
      check(`AC2 ${nome}: 1 chamada e nenhuma outra (sem enumeração por chamada extra)`, d.calls.token.length === 1 && d.sb().length === 1, d.sb().length);
      await d.close();
    }
    check('AC2 o DOM é idêntico byte a byte entre e-mail inexistente, senha errada e outro inexistente', new Set(htmls).size === 1, htmls.map((x) => x.length));
    check('AC2 foco, título e estado do botão idênticos', new Set(extras).size === 1, extras);
    for (const [nome, resp, texto] of [['user_banned', BANIDO, T_GERAL], ['429', LIMITE429, T_LIMITE]]) {
      const d = await open({ login: () => resp }); await d.irEntrar(); await d.enviar(); await d.page.waitForSelector('#invest .iv-msg[role=alert] > *');
      check(`AC2 ${nome}: "${texto}" e senha limpa, foco na senha`, await d.alertText() === texto && await d.page.locator('#senha').inputValue() === '' && await focusedId(d.page) === 'senha', await d.alertText());
      await d.close();
    }
  });

  // ===== AC3 =====
  await section('AC3: e-mail não confirmado: "Confirme seu e-mail", Reenviar (60 s, 3 por hora, 1 chamada por clique) e Usar outro e-mail', async () => {
    const d = await open({ login: () => NAO_CONF, clock: 'run' }); const p = d.page;
    await d.irEntrar(); await d.enviar(); await d.h1(H1_CONFIRME);
    const t = await d.text();
    check(`AC3 texto "Confirme seu e-mail para continuar. Enviamos um link para ${EMAIL}." e botões`, t.includes(`Confirme seu e-mail para continuar. Enviamos um link para ${EMAIL}.`) && t.includes('Reenviar e-mail') && t.includes('Usar outro e-mail'), t);
    check('AC3 a senha saiu do DOM; título e foco no h1', !(await allText(p)).includes(PWD) && await p.title() === 'Confirme seu e-mail · Lottus Invest' && await focusedTag(p) === 'H1');
    const btn = p.locator('#invest .iv-actions button').first();
    check('AC3 o reenvio está liberado de início (nenhum envio recente) e nada foi enviado ainda', await btn.innerText() === 'Reenviar e-mail' && await btn.getAttribute('aria-disabled') === null && d.calls.resend.length === 0);
    await btn.click(); await p.waitForTimeout(200);
    const rb = JSON.parse(d.calls.resend[0].body);
    check('AC3 1 clique = 1 chamada resend (POST, type=signup, e-mail minúsculo, redirect /#/entrar)', d.calls.resend.length === 1 && rb.type === 'signup' && rb.email === EMAIL && new URL(d.calls.resend[0].url).searchParams.get('redirect_to') === ORIGIN + '/#/entrar', rb);
    check('AC3 mensagem "Enviamos de novo…" e espera "Reenviar em 60 s" (aria-disabled)', (await d.statusText()) === 'Enviamos de novo. Verifique também a caixa de spam.' && await btn.innerText() === 'Reenviar em 60 s' && await btn.getAttribute('aria-disabled') === 'true', [await d.statusText(), await btn.innerText()]);
    await btn.click({ force: true }); await p.waitForTimeout(150);
    check('AC3 clique na espera não chama o Auth', d.calls.resend.length === 1);
    await p.clock.fastForward(30000);
    check('AC3 a contagem anda e não há aria-live por segundo', await btn.innerText() === 'Reenviar em 30 s' && await p.locator('#invest [aria-live]').count() === 0);
    await p.clock.fastForward(30500);
    check('AC3 aos 60 s libera com anúncio único "Você já pode reenviar o e-mail."', await btn.innerText() === 'Reenviar e-mail' && await d.statusText() === 'Você já pode reenviar o e-mail.', [await btn.innerText(), await d.statusText()]);
    const bb = await btn.boundingBox(); await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(300);
    check('AC3 clique duplo = 1 chamada (total 2)', d.calls.resend.length === 2, d.calls.resend.length);
    await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check('AC3 3º reenvio da hora chama o Auth', d.calls.resend.length === 3);
    await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check(`AC3 4º na hora: "${T_LIM_REENVIO}" e nenhuma chamada nova`, d.calls.resend.length === 3 && await d.alertText() === T_LIM_REENVIO, [d.calls.resend.length, await d.alertText()]);
    const s = await stor(p);
    check('AC3 contador por hora no localStorage (por navegador), com 3 horários', JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY_REENVIO)).length === 3 && !s.session.includes('reenvio'), s);
    await p.clock.fastForward(3600000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check('AC3 passada 1 hora, volta a funcionar (4ª chamada)', d.calls.resend.length === 4, d.calls.resend.length);
    await p.click('#invest button:has-text("Usar outro e-mail")');
    check('AC3 "Usar outro e-mail" volta ao formulário com o e-mail vazio e foco nele', await p.locator('#invest h1').innerText() === H1_ENTRAR && await p.locator('#email').inputValue() === '' && await focusedId(p) === 'email');
    check('AC3 sem erro de console (além dos 4xx simulados)', d.errosReais().length === 0, d.errors);
    await d.close();
    // L3: falha por rede/500 não consome tentativa
    for (const [nome, resp] of [['500', ERRO500], ['queda de rede', REDE]]) {
      const x = await open({ login: () => NAO_CONF, clock: 'run', resend: () => resp });
      await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME);
      const b = x.page.locator('#invest .iv-actions button').first();
      for (let i = 1; i <= 4; i++) { await b.click(); await x.page.waitForTimeout(250); }
      check(`L3 reenvio com ${nome}: "${T_REDE}", sem espera, e 4 tentativas seguidas chegaram ao Auth (nenhuma consumida)`, await x.alertText() === T_REDE && await b.getAttribute('aria-disabled') === null && x.calls.resend.length === 4, [await x.alertText(), x.calls.resend.length]);
      check(`L3 ${nome}: contador de reenvios vazio`, (await x.page.evaluate((k) => localStorage.getItem(k), KEY_REENVIO)) === null);
      x.resendFn = () => RESEND_OK; await b.click(); await x.page.waitForTimeout(250);
      check(`L3 ${nome}: depois de falhas, o reenvio bem-sucedido ainda é permitido (1 consumida)`, (await x.statusText()).startsWith('Enviamos de novo') && JSON.parse(await x.page.evaluate((k) => localStorage.getItem(k), KEY_REENVIO)).length === 1);
      await x.close();
    }
    const x429 = await open({ login: () => NAO_CONF, clock: 'run', resend: () => LIMITE429 });
    await x429.irEntrar(); await x429.enviar(); await x429.h1(H1_CONFIRME);
    await x429.page.locator('#invest .iv-actions button').first().click(); await x429.page.waitForTimeout(250);
    check('L3 reenvio com 429: mensagem de limite e nova espera', await x429.alertText() === 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' && await x429.page.locator('#invest .iv-actions button').first().getAttribute('aria-disabled') === 'true');
    await x429.close();
    // contador por navegador: duas abas do mesmo contexto compartilham o contador
    const a = await open({ login: () => NAO_CONF });
    await a.irEntrar(); await a.enviar(); await a.h1(H1_CONFIRME);
    await a.page.locator('#invest .iv-actions button').first().click(); await a.page.waitForTimeout(250);
    const pb = await a.novaPagina(); await pb.goto(ORIGIN + '/#/entrar'); await a.h1(H1_ENTRAR, pb);
    check('L3 contador por navegador: o envio feito numa aba aparece no localStorage lido por outra aba', JSON.parse(await pb.evaluate((k) => localStorage.getItem(k), KEY_REENVIO)).length === 1);
    await pb.evaluate((k) => { const n = Date.now(); localStorage.setItem(k, JSON.stringify([n - 300000, n - 200000, n - 100000])); }, KEY_REENVIO);
    await pb.fill('#email', EMAIL); await pb.fill('#senha', PWD); await pb.click('button[type=submit]'); await a.h1(H1_CONFIRME, pb);
    await pb.locator('#invest .iv-actions button').first().click(); await pb.waitForTimeout(250);
    check('L3 com 3 envios na hora guardados pela outra aba, esta aba mostra o limite sem chamar o Auth', await a.alertText(pb) === T_LIM_REENVIO && a.calls.resend.length === 1, [await a.alertText(pb), a.calls.resend.length]);
    await a.close();
    // tolerância a bloqueio: localStorage bloqueado usa sessionStorage; os dois bloqueados usam memória
    for (const [nome, opts, onde] of [['localStorage bloqueado', { noLocal: true }, 'session'], ['os dois bloqueados', { noLocal: true, noSession: true }, 'mem']]) {
      const x = await open({ login: () => NAO_CONF, clock: 'run', ...opts });
      await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME);
      const b = x.page.locator('#invest .iv-actions button').first();
      for (let i = 1; i <= 3; i++) { await b.click(); await x.page.waitForTimeout(250); await x.page.clock.fastForward(61000); }
      await b.click(); await x.page.waitForTimeout(250);
      const guardado = onde === 'session' ? await x.page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)).length, KEY_REENVIO) : 'mem';
      check(`L3 ${nome}: sem exceção, 3 reenvios e o 4º barrado (${onde === 'session' ? 'contador em sessionStorage' : 'contador em memória'})`, x.calls.resend.length === 3 && await x.alertText() === T_LIM_REENVIO && (onde === 'mem' || guardado === 3), [x.calls.resend.length, guardado, x.errosReais()]);
      check(`L3 ${nome}: sem erro de JS`, x.errors.filter((e) => !IGNORA.test(e)).length === 0, x.errors);
      await x.close();
    }
  });

  // ===== AC4 =====
  await section('AC4: 429, 500 e queda de rede: mensagem certa e "Tentar de novo" com os dados; 3 falhas travam o botão por 3 s', async () => {
    for (const [nome, resp, texto, mantem] of [['429', LIMITE429, T_LIMITE, false], ['500', ERRO500, T_REDE, true], ['queda de rede', REDE, T_REDE, true], ['timeout/502', { status: 502, json: {} }, T_REDE, true]]) {
      const d = await open({ login: () => resp }); const p = d.page;
      await d.irEntrar(); await d.enviar(); await p.waitForSelector('#invest .iv-msg[role=alert] > *');
      check(`AC4 ${nome}: "${texto}"`, (await d.alertText()).startsWith(texto), await d.alertText());
      const v = await p.evaluate(() => [document.getElementById('email').value, document.getElementById('senha').value]);
      if (mantem) {
        check(`AC4 ${nome}: botão "Tentar de novo" e e-mail e senha mantidos`, await p.locator('#invest button:has-text("Tentar de novo")').count() === 1 && v[0] === EMAIL && v[1] === PWD, v);
        d.loginFn = () => SESSAO_OK;
        await p.click('#invest button:has-text("Tentar de novo")'); await d.h1(H1_VINC);
        check(`AC4 ${nome}: "Tentar de novo" refaz a chamada com os mesmos dados e entra`, d.calls.token.length === 2 && JSON.parse(d.calls.token[1].body).password === PWD && await d.hash() === '#/vincular', d.calls.token.length);
      } else check(`AC4 ${nome}: sem botão de nova tentativa; senha limpa e e-mail mantido (o usuário usa Esqueci minha senha)`, v[0] === EMAIL && v[1] === '' && await p.locator('a:has-text("Esqueci minha senha")').count() === 1, v);
      await d.close();
    }
    // trava de 3 s
    const d = await open({ login: () => INVALIDAS, clock: 'run' }); const p = d.page;
    await d.irEntrar();
    const sb = p.locator('button[type=submit]');
    for (let i = 1; i <= 2; i++) { await d.enviar(); await p.waitForSelector('#invest .iv-msg[role=alert] > *'); await p.waitForTimeout(80); }
    check('AC4 depois de 2 falhas o botão ainda está livre', await sb.getAttribute('aria-disabled') === null && await sb.innerText() === 'Entrar');
    await d.enviar(); await p.waitForTimeout(150);
    check('AC4 3ª falha seguida trava o botão (aria-disabled, "Tente em 3 s")', await sb.getAttribute('aria-disabled') === 'true' && await sb.innerText() === 'Tente em 3 s', [await sb.getAttribute('aria-disabled'), await sb.innerText()]);
    await d.fill(); await sb.click({ force: true }); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    check('AC4 durante a trava, clique e Enter não chamam o Auth (3 chamadas)', d.calls.token.length === 3, d.calls.token.length);
    await p.clock.fastForward(1000);
    check('AC4 a contagem anda no botão e não há aria-live por segundo', await sb.innerText() === 'Tente em 2 s' && await p.locator('#invest [aria-live]').count() === 0 && await d.statusText() === '', [await sb.innerText(), await d.statusText()]);
    await p.clock.fastForward(2200);
    check('AC4 aos 3 s libera e anuncia uma vez "Você já pode tentar de novo."', await sb.getAttribute('aria-disabled') === null && await sb.innerText() === 'Entrar' && await d.statusText() === 'Você já pode tentar de novo.', [await sb.innerText(), await d.statusText()]);
    await d.enviar(); await p.waitForTimeout(250);
    check('AC4 nova falha trava de novo por 3 s (a cada nova falha), 4 chamadas', d.calls.token.length === 4 && await sb.getAttribute('aria-disabled') === 'true', d.calls.token.length);
    await d.close();
  });

  // ===== AC5 =====
  await section('AC5: campos vazios ou e-mail malformado bloqueiam o envio, com erro ao lado do campo e foco no primeiro inválido', async () => {
    const d = await open(); const p = d.page; await d.irEntrar();
    await p.click('button[type=submit]');
    let e = await p.evaluate(() => ({ e: document.getElementById('email-err').textContent, s: document.getElementById('senha-err').textContent, ei: document.getElementById('email').getAttribute('aria-invalid'), si: document.getElementById('senha').getAttribute('aria-invalid'), ed: document.getElementById('email').getAttribute('aria-describedby'), sd: document.getElementById('senha').getAttribute('aria-describedby'), role: document.getElementById('email-err').getAttribute('role'), foco: document.activeElement.id }));
    check('AC5 vazios: "Informe seu e-mail." e "Informe a senha." ao lado, foco no e-mail, aria-invalid e aria-describedby, role=alert', e.e === 'Informe seu e-mail.' && e.s === 'Informe a senha.' && e.foco === 'email' && e.ei === 'true' && e.si === 'true' && e.ed === 'email-err' && e.sd === 'senha-err' && e.role === 'alert', e);
    await p.fill('#email', 'isto-nao-e-email'); await p.fill('#senha', 'x');
    check('AC5 digitar limpa o erro do campo', await p.locator('#email-err').isHidden() && await p.locator('#senha-err').isHidden());
    await p.fill('#senha', ''); await p.click('button[type=submit]');
    e = await p.evaluate(() => ({ e: document.getElementById('email-err').textContent, s: document.getElementById('senha-err').textContent, foco: document.activeElement.id }));
    check('AC5 e-mail malformado: "Confira o e-mail digitado.", foco no e-mail', e.e === 'Confira o e-mail digitado.' && e.s === 'Informe a senha.' && e.foco === 'email', e);
    await p.fill('#email', EMAIL); await p.click('button[type=submit]');
    check('AC5 só a senha vazia: foco na senha', await focusedId(p) === 'senha' && await p.locator('#email-err').isHidden());
    await p.fill('#email', 'a@b'); await p.fill('#senha', 'x'); await p.click('button[type=submit]');
    check('AC5 "a@b" (sem domínio) também é malformado', await p.locator('#email-err').innerText() === 'Confira o e-mail digitado.');
    check('AC5 nenhuma chamada ao Auth em todas as tentativas inválidas, sem erro', d.sb().length === 0 && d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC6 =====
  await section('AC6: convite na aba: e-mail preenchido (editável) com alerta; sem convite, texto sem link; o convite continua na aba depois do login', async () => {
    const d = await open(); const p = d.page;
    await d.go('#/convite/' + TOKEN); await d.h1(H1_OK); await d.setHash('#/entrar'); await d.h1(H1_ENTRAR);
    const f = await p.evaluate(() => { const e = document.getElementById('email'); return { v: e.value, ro: e.readOnly, dis: e.disabled }; });
    check('AC6 e-mail do convite preenchido (minúsculo, sem espaços) e editável (não readonly)', f.v === EMAIL && !f.ro && !f.dis, f);
    check(`AC6 alerta informativo "Entre com ${EMAIL} para usar o convite."`, await p.locator('#invest .iv-alert.info').innerText() === `Entre com ${EMAIL} para usar o convite.`);
    check('AC6 com convite: link "Criar conta" para #/criar e sem o texto de convite obrigatório', await p.locator('#invest a:has-text("Criar conta")').getAttribute('href') === '#/criar' && !(await d.text()).includes('Para criar a conta é preciso um convite do fundo.'));
    check('AC6 só 1 chamada de RPC (a da tela do convite): a seção 1.3 não chama RPC', d.rpc.length === 1, d.rpc.length);
    await p.fill('#email', 'outro@exemplo.com'); await p.fill('#senha', PWD); await p.click('button[type=submit]'); await d.h1(H1_VINC);
    check('AC6 o e-mail editado é o enviado', JSON.parse(d.calls.token[0].body).email === 'outro@exemplo.com');
    check('AC6 o convite continua na aba depois do login e nenhuma RPC nova foi chamada', await p.evaluate((k) => sessionStorage.getItem(k), KEY_TOKEN) === TOKEN && d.rpc.length === 1);
    await d.close();
    const n = await open(); await n.irEntrar();
    check('AC6 sem convite: texto "Para criar a conta é preciso um convite do fundo." e nenhum link para #/criar no cartão', (await n.text()).includes('Para criar a conta é preciso um convite do fundo.') && await n.page.locator('#invest .iv-card a[href="#/criar"]').count() === 0 && await n.page.locator('#email').inputValue() === '' && await n.page.locator('.iv-alert.info').count() === 0);
    await n.close();
    const r = await open(); await r.go('#/convite/' + TOKEN); await r.h1(H1_OK); await r.setHash('#/entrar'); await r.h1(H1_ENTRAR);
    await r.page.reload(); await r.h1(H1_ENTRAR);
    check('AC6 recarregar #/entrar com o token na aba: sem RPC, sem e-mail preenchido, mas o link "Criar conta" continua', r.rpc.length === 1 && await r.page.locator('#email').inputValue() === '' && await r.page.locator('#invest .iv-card a[href="#/criar"]').count() === 1, r.rpc.length);
    await r.close();
    const inv = await open({ rpc: () => ({ json: null }) }); await inv.go('#/convite/' + TOKEN); await inv.h1('Convite indisponível'); await inv.setHash('#/entrar'); await inv.h1(H1_ENTRAR);
    check('AC6 convite indisponível: sem e-mail preenchido e sem link Criar conta (o token foi descartado)', await inv.page.locator('#email').inputValue() === '' && await inv.page.locator('#invest .iv-card a[href="#/criar"]').count() === 0);
    await inv.close();
  });

  // ===== AC7 + M1 =====
  await section('AC7/M1: avisos do topo uma vez; hash do Auth simples e duplo sem token em lugar nenhum e sem sessão', async () => {
    const T_CONF = 'E-mail confirmado. Entre com seu e-mail e senha.'; const T_VENC = 'Este link venceu ou já foi usado. Peça um novo.';
    const frag = (tipo) => `access_token=${SEG_ACCESS}&expires_in=3600&refresh_token=${SEG_REFRESH}&token_type=bearer&type=${tipo}`;
    const casos = [
      ['simples type=signup', `#${frag('signup')}`, T_CONF, 'status', '#/entrar', false],
      ['DUPLO /#/entrar#...type=signup (M1)', `#/entrar#${frag('signup')}`, T_CONF, 'status', '#/entrar', false],
      ['simples otp_expired', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', T_VENC, 'alert', '#/entrar', false],
      ['DUPLO erro otp_expired (M1)', `#/entrar#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=${SEG_ACCESS}`, T_VENC, 'alert', '#/entrar', false],
      ['simples type=recovery', `#${frag('recovery')}`, null, null, '#/nova-senha', true],
      ['DUPLO type=recovery (M1)', `#/entrar#${frag('recovery')}`, null, null, '#/nova-senha', true],
      ['DUPLO em outra rota (#/criar#...)', `#/criar#${frag('signup')}`, T_CONF, 'status', '#/entrar', false],
      ['DUPLO sem type', `#/entrar#access_token=${SEG_ACCESS}&refresh_token=${SEG_REFRESH}`, null, null, '#/entrar', false],
      ['DUPLO com ? na rota', `#/entrar?x=1#${frag('signup')}`, T_CONF, 'status', '#/entrar', false],
    ];
    for (const [nome, hash, aviso, role, destino, recup] of casos) {
      const d = await open(); const p = d.page;
      await d.go(hash);
      if (destino === '#/entrar') await d.h1(H1_ENTRAR); else await d.h1('Link inválido ou vencido'); /* 1.5: o token de teste não é um JWT; a tela de nova senha o recusa sem chamar o Auth */
      check(`M1 ${nome}: a barra fica em ${destino}, sem fragmento nem token`, await d.hash() === destino && !p.url().includes('access_token') && !p.url().includes(SEG_ACCESS) && !p.url().includes('type='), p.url());
      const al = p.locator('#invest .iv-msg > .iv-alert');
      if (aviso) check(`AC7 ${nome}: aviso "${aviso}" (role=${role}) uma vez`, await al.count() === 1 && (await al.first().innerText()).startsWith(aviso) && await p.locator('#invest .iv-msg').first().getAttribute('role') === role, await al.count());
      else check(`AC7 ${nome}: nenhum aviso`, await al.count() === 0);
      const rec = await p.evaluate((v) => import('/js/lib/recuperacao.js?v=' + v).then((m) => m.temTokens()), V);
      check(`AC7 ${nome}: ${recup ? 'levado a #/nova-senha (1.5); nenhum token sobra em memória' : 'nenhum token de recuperação'}`, rec === false, rec);
      if (aviso) { await p.reload(); await d.h1(H1_ENTRAR); check(`AC7 ${nome}: ao recarregar o aviso não reaparece`, await p.locator('#invest .iv-msg > .iv-alert').count() === 0); }
      const entries = await p.evaluate(() => (window.navigation ? window.navigation.entries().map((e) => e.url) : []));
      check(`M1 ${nome}: nenhuma entrada do histórico guarda o fragmento`, entries.length > 0 && entries.every((u) => !/access_token|error_code|TOKSEGREDO|refresh_token/.test(u)), entries);
      const s = await stor(p); const dom = await allText(p);
      check(`M1 ${nome}: nenhum token em storage, DOM, título, URL ou cookie; nenhuma sessão criada`, [SEG_ACCESS, SEG_REFRESH].every((x) => !(s.local + s.session + dom).includes(x)) && !s.local.includes(KEY_AUTH), s);
      check(`M1 ${nome}: nenhum token em URL, corpo ou Referer de requisição e nenhuma chamada ao Supabase`, d.reqs.every((r) => [SEG_ACCESS, SEG_REFRESH].every((x) => !r.url.includes(x) && !r.post.includes(x) && !r.referer.includes(x))) && d.sb().length === 0, d.sb().length);
      check(`M1 ${nome}: nenhum token no console e sem erro`, !everyConsole.some((c) => c.includes(SEG_ACCESS) || c.includes(SEG_REFRESH)) && d.errors.length === 0, d.errors);
      await d.close();
    }
    // hash do Auth chegando com a página já aberta (hashchange), nas duas formas
    for (const [nome, h] of [['simples', `#${frag('signup')}`], ['duplo', `#/entrar#${frag('signup')}`]]) {
      const d = await open(); const p = d.page; await d.irEntrar();
      await p.evaluate((x) => { location.hash = x; }, h); await p.waitForFunction(() => !location.hash.includes('access_token'));
      await p.waitForSelector('#invest .iv-msg > .iv-alert');
      check(`M1 hashchange ${nome}: aviso "confirmado", barra limpa e nenhuma chamada ao Supabase`, await p.locator('#invest .iv-msg > .iv-alert').innerText() === T_CONF && await d.hash() === '#/entrar' && d.sb().length === 0 && !(await allText(p)).includes(SEG_ACCESS));
      await d.close();
    }
    // fragmento comum depois da rota só some da barra
    { const d = await open(); await d.go('#/termos#qualquer'); await d.h1('Termos de uso'); check('M1 fragmento comum (#/termos#qualquer): a rota abre e o fragmento some', await d.hash() === '#/termos'); await d.close(); }
    // link vencido: com e-mail conhecido, "Reenviar e-mail"; sem, "Esqueci minha senha"
    const a = await open(); await a.go(`#error_code=otp_expired`); await a.h1(H1_ENTRAR);
    check('AC7 link vencido sem e-mail conhecido: o alerta traz o link "Esqueci minha senha" (#/recuperar), sem botão de reenvio', await a.page.locator('#invest .iv-msg a:has-text("Esqueci minha senha")').getAttribute('href') === '#/recuperar' && await a.page.locator('#invest button:has-text("Reenviar e-mail")').count() === 0);
    await a.close();
    const b = await open({ clock: 'run' }); await b.go('#/convite/' + TOKEN); await b.h1(H1_OK); await b.setHash('#error_code=otp_expired'); await b.h1(H1_ENTRAR);
    const rb = b.page.locator('#invest button:has-text("Reenviar e-mail")');
    check('AC7 link vencido com e-mail conhecido (convite): botão "Reenviar e-mail" (e o e-mail já vem preenchido)', await rb.count() === 1 && await b.page.locator('#email').inputValue() === EMAIL);
    await rb.click(); await b.page.waitForTimeout(250);
    check('AC7 "Reenviar e-mail" do aviso: 1 chamada ao Auth com o e-mail e mensagem de envio', b.calls.resend.length === 1 && JSON.parse(b.calls.resend[0].body).email === EMAIL && (await b.statusText()).includes('Enviamos de novo'), [b.calls.resend.length, await b.statusText()]);
    check('AC7 o botão de reenvio do aviso continua na tela (espera de 60 s)', await b.page.locator('#invest button:has-text("Reenviar em 60 s")').count() === 1);
    await b.page.fill('#email', ''); await b.page.clock.fastForward(61000); await b.page.locator('#invest button:has-text("Reenviar e-mail")').click();
    check('AC7 reenvio do aviso com e-mail vazio: erro no campo e sem chamada', await b.page.locator('#email-err').innerText() === 'Informe seu e-mail.' && b.calls.resend.length === 1 && await focusedId(b.page) === 'email');
    await b.close();
    // sessão terminada por expiração: a guarda mostra o aviso uma vez; "Verificando sua sessão…" enquanto confere
    const e = await open({ refresh: () => ({ status: 400, delay: 700, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }) }); const p = e.page;
    await e.irEntrar();
    await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY_AUTH, sessaoExpirada()]);
    await e.setHash('#/conta');
    await p.waitForFunction(() => document.querySelector('#invest').innerText.includes('Verificando sua sessão…'), null, { timeout: 3000 }).then(() => check('AC7 enquanto a guarda confere: "Verificando sua sessão…"', true)).catch(() => check('AC7 enquanto a guarda confere: "Verificando sua sessão…"', false));
    await e.h1(H1_ENTRAR); await p.waitForSelector('#invest .iv-msg > .iv-alert');
    check(`AC7 sessão expirada em rota privada: vai a #/entrar com o aviso "${T_SESSAO}" (aviso, role=alert)`, await d0(p) === '#/entrar' && await p.locator('#invest .iv-msg > .iv-alert').innerText() === T_SESSAO && e.calls.refresh.length === 1 && !(await stor(p)).local.includes(KEY_AUTH), [await d0(p), e.calls.refresh.length]);
    await p.reload(); await e.h1(H1_ENTRAR);
    check('AC7 o aviso de sessão terminada não reaparece ao recarregar', await p.locator('#invest .iv-msg > .iv-alert').count() === 0);
    await e.close();
  });

  // ===== AC8 =====
  await section('AC8: guarda de rota real e retorno à origem só pela lista branca, só em memória', async () => {
    const d = await open(); const p = d.page;
    await d.go('#/conta'); await d.h1(H1_ENTRAR);
    check('AC8 rota privada sem sessão (#/conta) vai a #/entrar, sem requisição ao Supabase e sem aviso (nunca houve sessão)', await d.hash() === '#/entrar' && d.sb().length === 0 && await p.locator('#invest .iv-msg > .iv-alert').count() === 0);
    await d.go('#/vincular'); await p.waitForTimeout(100);
    check('AC8 #/vincular sem sessão também vai a #/entrar', await d.hash() === '#/entrar' && await p.locator('#invest h1').innerText() === H1_ENTRAR);
    await d.go('#/conta'); await d.h1(H1_ENTRAR);
    await d.enviar(); await d.h1(H1_VINC);
    check('AC8 depois do login vai a #/vincular (1.4: tela de passagem, claim pendente)', await d.hash() === '#/vincular');
    const s = await stor(p);
    check('AC8 o retorno não vai a storage nem à URL (o consumo da rota pedida é testado na 1.4)', !/conta/.test(s.local + s.session) && !p.url().includes('conta'), s);
    await d.setHash('#/conta'); await d.h1('Minha conta');
    check('AC8 com sessão, #/conta não pede login (a guarda deixa passar) e tem "Sair" (Conta real, 1.6)', await d.hash() === '#/conta' && await p.locator('#invest button:text-is("Sair"):visible').count() === 1 && d.calls.token.length === 1);
    await p.click('#invest button:text-is("Sair"):visible'); await p.click('.iv-modal button:text-is("Sair"):visible'); await d.h1(H1_ENTRAR);
    check('AC8 "Sair" encerra a sessão neste navegador (logout, chave apagada) e volta a #/entrar', d.calls.logout.length === 1 && !(await stor(p)).local.includes(KEY_AUTH) && await d.hash() === '#/entrar');
    await d.go('#/conta'); await d.h1(H1_ENTRAR); await p.waitForTimeout(100);
    check('AC8 depois de sair, #/conta volta a pedir login, sem aviso de sessão terminada (saída voluntária)', await p.locator('#invest .iv-msg > .iv-alert').count() === 0);
    // lista branca: a função que decide o retorno
    const lista = await p.evaluate((v) => import('/js/lib/router.js?v=' + v).then((m) => ['#/conta', '#/conta?x=1', 'https://evil.com/#/conta', 'javascript:alert(1)', 'data:text/html,x', '//evil.com', '/#/conta', '#/inexistente', '#/entrar', '#/criar', '#/vincular', '#/conta/../x', '#/conta#javascript:alert(1)', '#/CONTA', '', null, undefined, 7, '#/conta' + 'a'.repeat(200)].map((x) => m.safeReturn(x))), V);
    check('AC8 lista branca: só #/conta (e #/conta?x=1 sem a query) passam; URL externa, javascript:, data:, //, rota inexistente, pública ou o próprio destino viram nulo', JSON.stringify(lista) === JSON.stringify(['#/conta', '#/conta', ...Array(17).fill(null)]), lista);
    await d.close();
    // hash hostil na própria rota privada
    const h = await open(); await h.go('#/conta#javascript:alert(1)'); await h.h1(H1_ENTRAR);
    await h.enviar(); await h.h1(H1_VINC);
    check('AC8 fragmento hostil em #/conta: some da barra, nada executa e o retorno vale só #/conta', await h.page.evaluate(() => window.__pwn === 0));
    await h.close();
    // a guarda não cria sessão de fora: URL externa em hash não leva a lugar nenhum
    const x = await open(); await x.go('#https://evil.com/'); await x.h1(H1_ENTRAR);
    check('AC8 hash que não é rota (#https://evil.com/) vai a #/entrar, na própria página', await x.hash() === '#/entrar' && x.page.url().startsWith(ORIGIN));
    await x.close();
  });

  // ===== AC9 =====
  await section('AC9: sair ou entrar em outra aba (evento storage) é refletido sem recarregar', async () => {
    const d = await open(); const A = d.page;
    await d.entrarOk();
    await A.evaluate(() => { window.__marca = 'mesma-pagina'; });
    const B = await d.novaPagina(); await B.goto(ORIGIN + '/#/entrar'); await d.h1(H1_VINC, B);
    check('AC9 a 2ª aba abre #/entrar com sessão e vai direto a #/vincular', await d.hash(B) === '#/vincular');
    await B.click('#invest button:has-text("Sair")'); await d.h1(H1_ENTRAR, B);
    await A.waitForFunction(() => location.hash === '#/entrar', null, { timeout: 4000 });
    await d.h1(H1_ENTRAR, A); await A.waitForSelector('#invest .iv-msg > .iv-alert');
    check(`AC9 saída em outra aba: esta aba vai a #/entrar com "${T_SESSAO}" sem recarregar`, await A.locator('#invest .iv-msg > .iv-alert').innerText() === T_SESSAO && await A.evaluate(() => window.__marca) === 'mesma-pagina');
    // entrar na outra aba com esta aba parada em #/entrar
    await B.fill('#email', EMAIL); await B.fill('#senha', PWD); await B.click('button[type=submit]'); await d.h1(H1_VINC, B);
    await A.waitForFunction(() => location.hash === '#/vincular', null, { timeout: 4000 });
    await d.h1(H1_VINC, A);
    check('AC9 entrada em outra aba: esta aba (que estava no formulário) vai a #/vincular sem recarregar e sem digitar a senha', await A.evaluate(() => window.__marca) === 'mesma-pagina' && d.calls.token.length === 2, d.calls.token.length);
    // saída em outra aba com esta aba numa rota privada (#/conta)
    await A.evaluate(() => { location.hash = '#/painel'; }); await d.h1(H1_SOON, A);
    await B.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await A.waitForFunction(() => location.hash === '#/entrar', null, { timeout: 4000 });
    check('AC9 remoção da chave por outra aba com esta aba em #/painel: volta a #/entrar', await d.hash(A) === '#/entrar');
    // aba numa rota pública não é arrancada dali
    await d.setHash('#/termos'); await d.h1('Termos de uso');
    check('AC9 sem erro de console', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC10 =====
  await section('AC10: MFA opcional: aal1 -> código -> aal2; código errado; Usar outro e-mail; sem fator não aparece', async () => {
    const d = await open({ login: () => SESSAO_MFA, verify: () => COD_ERRADO }); const p = d.page;
    await d.irEntrar(); await d.enviar(); await d.h1(H1_CODIGO);
    const f = await p.evaluate(() => { const c = document.getElementById('codigo'); return { ac: c.autocomplete, im: c.inputMode, tipo: c.type, lab: document.querySelector('label[for=codigo]').textContent, btn: document.querySelector('button[type=submit]').textContent }; });
    check('AC10 passo do código: campo numérico com autocomplete=one-time-code, rótulo, botão "Confirmar", título e foco no h1', f.ac === 'one-time-code' && f.im === 'numeric' && f.lab === 'Código de 6 dígitos' && f.btn === 'Confirmar' && await p.title() === 'Código de verificação · Lottus Invest' && await focusedTag(p) === 'H1', f);
    check('AC10 lead "Digite o código de 6 dígitos do seu aplicativo autenticador."', (await d.text()).includes('Digite o código de 6 dígitos do seu aplicativo autenticador.'));
    check('AC10 depois da senha certa só 1 chamada de senha; nível lido do JWT sem rede (0 chamadas /user); senha fora do DOM', d.calls.token.length === 1 && d.calls.user.length === 0 && !(await allText(p)).includes(PWD) && await d.hash() === '#/entrar');
    await p.click('button[type=submit]');
    check('AC10 código vazio: "Digite o código de 6 dígitos." ao lado do campo, sem chamada de verificação', await p.locator('#codigo-err').innerText() === 'Digite o código de 6 dígitos.' && d.calls.challenge.length === 0 && await focusedId(p) === 'codigo');
    await p.fill('#codigo', '123 4ab56'); 
    check('AC10 o campo só aceita dígitos (6 no máximo)', await p.locator('#codigo').inputValue() === '123456');
    await p.click('button[type=submit]'); await p.waitForSelector('#codigo-err:not([hidden])');
    check('AC10 código errado: "Código incorreto. Confira e tente de novo.", campo limpo e com foco; 1 desafio + 1 verificação com o código no corpo', await p.locator('#codigo-err').innerText() === 'Código incorreto. Confira e tente de novo.' && await p.locator('#codigo').inputValue() === '' && await focusedId(p) === 'codigo' && d.calls.challenge.length === 1 && JSON.parse(d.calls.verify[0].body).code === '123456', [d.calls.challenge.length, d.calls.verify.length]);
    check('AC10 continua no passo do código (sem ir a #/vincular) e a sessão guardada ainda é aal1', await p.locator('h1').innerText() === H1_CODIGO && (await stor(p)).local.includes(ACC1) && !(await stor(p)).local.includes(ACC2));
    d.verifyFn = () => LIMITE429; await p.fill('#codigo', '654321'); await p.click('button[type=submit]'); await p.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC10 429 no código: mensagem de limite', (await d.alertText()).startsWith(T_LIMITE), await d.alertText());
    d.verifyFn = () => REDE; await p.fill('#codigo', '654321'); await p.click('button[type=submit]'); await p.waitForSelector('#invest button:has-text("Tentar de novo")');
    check('AC10 queda de rede no código: mensagem, "Tentar de novo" e o código digitado mantido', (await d.alertText()).startsWith(T_REDE) && await p.locator('#codigo').inputValue() === '654321');
    d.verifyFn = () => VERIFY_OK; await p.click('#invest button:has-text("Tentar de novo")'); await d.h1(H1_VINC);
    const s = await stor(p);
    check('AC10 código certo: vai a #/vincular; a sessão aal2 substitui a aal1 em lottus.invest.auth', await d.hash() === '#/vincular' && s.local.includes(ACC2) && !s.local.includes(ACC1), s.local.slice(0, 60));
    check('AC10 o código não fica em storage, URL nem DOM', !(await allText(p)).includes('654321') && !s.local.includes('654321') && !s.session.includes('654321'));
    await d.close();
    // recarregar com o código pendente e rota privada: nunca passa sem o código
    const r = await open({ login: () => SESSAO_MFA }); await r.irEntrar(); await r.enviar(); await r.h1(H1_CODIGO);
    await r.page.reload(); await r.h1(H1_CODIGO);
    check('AC10 F5 no passo do código (sessão aal1 guardada): continua pedindo o código, não vai a #/vincular', await r.hash() === '#/entrar');
    await r.setHash('#/conta'); await r.h1(H1_CODIGO);
    check('AC10 rota privada com MFA pendente: vai a #/entrar no passo do código', await r.hash() === '#/entrar');
    const B = await r.novaPagina(); await B.goto(ORIGIN + '/#/entrar'); await r.h1(H1_CODIGO, B);
    check('AC10 outra aba com a mesma sessão aal1 também pede o código (não vai a #/vincular)', await r.hash(B) === '#/entrar');
    await r.page.click('#invest button:has-text("Usar outro e-mail")'); await r.h1(H1_ENTRAR);
    check('AC10 "Usar outro e-mail": signOut local (logout chamado, chave apagada), volta ao formulário com o e-mail vazio e foco nele', r.calls.logout.length === 1 && !(await stor(r.page)).local.includes(KEY_AUTH) && await r.page.locator('#email').inputValue() === '' && await focusedId(r.page) === 'email', r.calls.logout.length);
    await r.close();
    // sem fator inscrito: o passo não aparece
    const s0 = await open({ login: () => SESSAO_OK }); await s0.irEntrar(); await s0.enviar(); await s0.h1(H1_VINC);
    check('AC10 sem fator TOTP: o passo do código não aparece (0 desafios) e vai a #/vincular', s0.calls.challenge.length === 0 && await s0.hash() === '#/vincular');
    await s0.close();
    // fator só "unverified": não exige
    const s1 = await open({ login: () => ({ json: { ...SESSAO_OK.json, user: user([{ ...FATORES[0], status: 'unverified' }]) } }) }); await s1.irEntrar(); await s1.enviar(); await s1.h1(H1_VINC);
    check('AC10 fator não verificado não exige código', await s1.hash() === '#/vincular');
    await s1.close();
  });

  // ===== AC11 =====
  await section('AC11: senha, e-mail e tokens de sessão só onde devem estar; detectSessionInUrl segue false', async () => {
    const d = await open(); const p = d.page;
    await d.irEntrar(); await p.click('.iv-toggle');
    check('AC11 Mostrar/Ocultar não deixa a senha em atributo (só no value) e alterna aria-pressed', await p.evaluate(() => document.getElementById('senha').type === 'text' && document.querySelector('.iv-toggle').getAttribute('aria-pressed') === 'true' && document.querySelector('.iv-toggle').textContent === 'Ocultar'));
    await p.click('.iv-toggle');
    await d.enviar(); await d.h1(H1_VINC);
    const s = await stor(p); const all = await allText(p);
    const payload = ACC1.split('.')[1];
    check('AC11 após o envio nada de senha, e-mail digitado, token de acesso ou refresh no DOM, título, URL ou cookie', ![PWD, ACC1, REFRESH, payload].some((x) => all.includes(x)), all.length);
    check('AC11 tokens só em localStorage, na chave do Auth; nada em sessionStorage', s.local.includes(ACC1) && s.local.includes(REFRESH) && !s.session.includes(ACC1) && !s.session.includes(REFRESH) && !s.session.includes(PWD) && !s.local.includes(PWD), s.session);
    const chaves = await p.evaluate(() => Object.keys(localStorage));
    check('AC11 o localStorage só tem a chave lottus.invest.auth (nenhum sb-*, nenhum e-mail ou senha em outra chave)', chaves.length === 1 && chaves[0] === KEY_AUTH, chaves);
    check('AC11 a senha só viaja no corpo da chamada de senha ao Auth (nenhuma outra requisição a contém)', d.reqs.filter((r) => r.post.includes(PWD)).every((r) => r.url.includes('/auth/v1/token?grant_type=password')) && d.reqs.every((r) => !r.url.includes(PWD) && !r.referer.includes(PWD)));
    check('AC11 nenhum token de sessão ou e-mail em URL ou Referer de requisição', d.reqs.every((r) => ![ACC1, REFRESH, payload, 'maria'].some((x) => r.url.includes(x) || r.referer.includes(x))));
    check('AC11 nenhum console com senha, e-mail, token ou sessão', !everyConsole.some((c) => [PWD, ACC1, REFRESH, payload, EMAIL].some((x) => c.includes(x))), everyConsole.filter((c) => c.includes(EMAIL)));
    check('AC11 todas as requisições ao Supabase vão para o projeto e as de origem própria carregam só o app', d.reqs.every((r) => r.url.startsWith(ORIGIN) || r.url.includes(SB_HOST)));
    // detectSessionInUrl false: hash com token válido não cria sessão
    const x = await open(); await x.go(`#access_token=${ACC1}&refresh_token=${REFRESH}&expires_in=3600&token_type=bearer&type=signup`); await x.h1(H1_ENTRAR);
    check('AC11 detectSessionInUrl=false: hash com tokens válidos não cria sessão (nenhuma chave, nenhuma chamada /user)', !(await stor(x.page)).local.includes(KEY_AUTH) && x.sb().length === 0 && x.calls.user.length === 0);
    await x.close();
    check('AC11 sem erro de console', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC12 =====
  await section('AC12: localStorage bloqueado: aviso e login só na aba, sem exceção', async () => {
    for (const [nome, opts] of [['localStorage bloqueado', { noLocal: true }], ['local e sessão bloqueados', { noLocal: true, noSession: true }]]) {
      const d = await open(opts); const p = d.page;
      await d.irEntrar();
      check(`AC12 ${nome}: aviso "Seu navegador está bloqueando o armazenamento. Ative cookies e dados do site para entrar."`, (await d.text()).includes('Seu navegador está bloqueando o armazenamento. Ative cookies e dados do site para entrar.') && await p.locator('#invest .iv-alert.warn').getAttribute('role') === 'status');
      await d.enviar(); await d.h1(H1_VINC);
      check(`AC12 ${nome}: o login funciona na aba (vai a #/vincular, "Sair" disponível)`, await d.hash() === '#/vincular' && d.calls.token.length === 1 && await p.locator('#invest button:has-text("Sair")').count() === 1);
      await d.setHash('#/painel'); await d.h1(H1_SOON);
      check(`AC12 ${nome}: a sessão em memória vale na aba (rota privada abre sem pedir login)`, await d.hash() === '#/painel');
      await p.reload(); await d.h1(H1_ENTRAR);
      check(`AC12 ${nome}: ao recarregar a sessão some (só na aba) e o aviso continua`, await d.hash() === '#/entrar' && (await d.text()).includes('bloqueando o armazenamento'));
      check(`AC12 ${nome}: sem exceção não tratada nem erro de console`, d.errors.length === 0, d.errors);
      await d.close();
    }
    const ok = await open(); await ok.irEntrar();
    check('AC12 com armazenamento normal o aviso não aparece', !(await ok.text()).includes('bloqueando o armazenamento'));
    await ok.close();
  });

  // ===== AC13 =====
  await section('AC13: todos os links e botões levam ao destino; nenhuma tela sem saída; Voltar e F5', async () => {
    const d = await open(); const p = d.page; await d.irEntrar();
    const hrefs = await p.$$eval('#invest a', (as) => as.map((a) => [a.textContent, a.getAttribute('href')]));
    check('AC13 sem convite: Esqueci minha senha (#/recuperar) e rodapé Termos e Privacidade (#/termos); nenhum link Criar conta', JSON.stringify(hrefs) === JSON.stringify([['Esqueci minha senha', '#/recuperar'], ['Termos e Privacidade', '#/termos']]), hrefs);
    for (const [rot, dest, h1d, selSaida] of [['Esqueci minha senha', '#/recuperar', 'Recuperar senha', '#invest .iv-links a'], ['Termos e Privacidade', '#/termos', 'Termos de uso', '#invest .iv-links a']]) { /* 1.8: a saída é o "Voltar" (origem #/entrar); 1.5: #/recuperar é a tela real */
      await p.click(`#invest a:has-text("${rot}")`); await d.h1(h1d);
      const saida = await p.locator(selSaida).first();
      check(`AC13 "${rot}" leva a ${dest} com saída "${await saida.innerText()}"`, await d.hash() === dest && await saida.getAttribute('href') === '#/entrar');
      await saida.click(); await d.h1(H1_ENTRAR);
      check(`AC13 a saída de ${dest} volta ao formulário de entrada`, await d.hash() === '#/entrar');
      await p.goBack(); await d.h1(h1d); check(`AC13 Voltar do navegador volta a ${dest}`, await d.hash() === dest);
      await p.goBack(); await d.h1(H1_ENTRAR);
    }
    await p.reload(); await d.h1(H1_ENTRAR);
    check('AC13 F5 em #/entrar mostra o formulário', await p.locator('#email').count() === 1);
    await d.close();
    const c = await open(); await c.go('#/convite/' + TOKEN); await c.h1(H1_OK); await c.setHash('#/entrar'); await c.h1(H1_ENTRAR);
    await c.page.click('#invest .iv-card a:has-text("Criar conta")'); await c.h1(H1_CRIAR);
    check('AC13 com convite: "Criar conta" leva a #/criar (formulário da 1.2)', await c.hash() === '#/criar');
    await c.page.click('#invest a:has-text("Já tenho conta")'); await c.h1(H1_ENTRAR);
    check('AC13 "Já tenho conta" (1.2) leva ao formulário de entrada com o e-mail do convite', await c.page.locator('#email').inputValue() === EMAIL);
    await c.setHash('#/convite'); await c.h1(H1_OK); await c.page.click('#invest a:has-text("Já tenho conta")'); await c.h1(H1_ENTRAR);
    check('AC13 "Já tenho conta" (1.1) leva a #/entrar', await c.hash() === '#/entrar');
    await c.close();
    // toda tela tem saída
    const estados = [
      ['formulário', async (x) => { await x.irEntrar(); }],
      ['erro de credenciais', async (x) => { x.loginFn = () => INVALIDAS; await x.irEntrar(); await x.enviar(); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }],
      ['confirme seu e-mail', async (x) => { x.loginFn = () => NAO_CONF; await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME); }],
      ['código', async (x) => { x.loginFn = () => SESSAO_MFA; await x.irEntrar(); await x.enviar(); await x.h1(H1_CODIGO); }],
      ['vincular (em breve)', async (x) => { await x.entrarOk(); }],
      ['aviso do e-mail', async (x) => { await x.go('#access_token=' + SEG_ACCESS + '&type=signup'); await x.h1(H1_ENTRAR); }],
    ];
    for (const [nome, fn] of estados) {
      const x = await open(); await fn(x);
      const n = await x.page.locator('#invest a[href], #invest button').count();
      check(`AC13 estado "${nome}": tem saída (links ou botões, contando o rodapé)`, n >= (nome.startsWith('vincular') ? 2 : 3), n);
      await x.close();
    }
  });

  // ===== AC14 =====
  const MEDIDAS_ESTADOS = [
    ['entrar', async (x) => { await x.go('#/convite/' + TOKEN); await x.h1(H1_OK); await x.setHash('#/entrar'); await x.h1(H1_ENTRAR); }, { rpc: () => ({ json: { name: 'N'.repeat(60), email: LONGMAIL, fund: 'F' } }) }],
    ['entrar-erro-campos', async (x) => { await x.irEntrar(); await x.page.click('button[type=submit]'); await x.page.waitForSelector('.ferr:not([hidden])'); }, {}],
    ['entrar-erro-credenciais', async (x) => { await x.irEntrar(); await x.enviar(LONGMAIL, 'x'.repeat(100)); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }, { login: () => INVALIDAS }],
    ['entrar-erro-rede', async (x) => { await x.irEntrar(); await x.enviar(LONGMAIL, 'x'.repeat(100)); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }, { login: () => ERRO500 }],
    ['confirme', async (x) => { await x.irEntrar(); await x.enviar(LONGMAIL, 'x'.repeat(100)); await x.h1(H1_CONFIRME); }, { login: () => NAO_CONF }],
    ['codigo', async (x) => { await x.irEntrar(); await x.enviar(LONGMAIL, 'x'.repeat(100)); await x.h1(H1_CODIGO); }, { login: () => SESSAO_MFA }],
    ['codigo-erro', async (x) => { await x.irEntrar(); await x.enviar(LONGMAIL, 'x'.repeat(100)); await x.h1(H1_CODIGO); await x.page.fill('#codigo', '123456'); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#codigo-err:not([hidden])'); }, { login: () => SESSAO_MFA, verify: () => COD_ERRADO }],
    ['aviso-confirmado', async (x) => { await x.go('#access_token=' + SEG_ACCESS + '&type=signup'); await x.h1(H1_ENTRAR); }, {}],
    ['aviso-vencido-reenviar', async (x) => { await x.go('#/convite/' + TOKEN); await x.h1(H1_OK); await x.setHash('#error_code=otp_expired'); await x.h1(H1_ENTRAR); }, { rpc: () => ({ json: { name: 'N', email: LONGMAIL, fund: 'F' } }) }],
    ['vincular', async (x) => { await x.entrarOk(); }, {}],
    ['armazenamento-bloqueado', async (x) => { await x.irEntrar(); }, { noLocal: true }],
  ];
  await section('AC14: 10 larguras + 160 px + celular deitado, e-mail de 200 caracteres (capturas em ' + SHOTS + ')', async () => {
    check('o e-mail de teste tem 200 caracteres', LONGMAIL.length === 200, LONGMAIL.length);
    for (const w of [...WIDTHS, 160]) {
      const falhas = [];
      for (const [nome, fn, opts] of MEDIDAS_ESTADOS) {
        const x = await open({ w, h: w >= 1024 ? 900 : 800, ...opts });
        await fn(x); await x.page.waitForTimeout(60);
        const m = await x.page.evaluate(MEDIR);
        if (w === 320 || w === 1280 || w === 160) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        if (!(m.sw <= m.vw && m.bad.length === 0)) falhas.push([nome, m.sw, m.vw, m.bad]);
        if (x.errosReais().length) falhas.push([nome, 'erros', x.errosReais()]);
        await x.close();
      }
      check(`AC14 ${w}px: ${MEDIDAS_ESTADOS.length} estados sem rolagem horizontal, sem corte e sem erro de console`, falhas.length === 0, falhas);
    }
    const ls = await open({ w: 667, h: 320 }); await ls.irEntrar(); await ls.enviar(LONGMAIL, 'x'); const ml = await ls.page.evaluate(MEDIR);
    check('AC14 celular deitado 667x320: sem rolagem horizontal e sem corte', ml.sw <= ml.vw && ml.bad.length === 0, ml);
    await ls.close();
    const em = await open({ w: 320, login: () => NAO_CONF }); await em.irEntrar(); await em.enviar(LONGMAIL, 'x'.repeat(50)); await em.h1(H1_CONFIRME);
    const full = await em.page.evaluate(() => { const s = document.querySelector('#invest .iv-lead strong'); return s ? [s.textContent.length, s.getBoundingClientRect().height > 40, s.scrollWidth <= s.clientWidth + 1 || getComputedStyle(s).display === 'inline'] : null; });
    check('AC14 e-mail de 200 caracteres em "Confirme seu e-mail" aparece inteiro e quebrado em várias linhas (320 px)', full && full[0] === 200 && full[1], full);
    await em.close();
    const mo = await open({ reduced: true }); await mo.irEntrar();
    check('AC14 movimento reduzido: a página abre e a preferência é respeitada', await mo.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) && await mo.page.locator('#email').count() === 1);
    await mo.close();
    const dk = await open({ scheme: 'dark' }); await dk.irEntrar(); const mdk = await dk.page.evaluate(MEDIR);
    check('AC14 tema escuro: sem rolagem horizontal e sem corte', mdk.sw <= mdk.vw && mdk.bad.length === 0, mdk);
    await dk.close();
    lines.push('  (zoom 200% em 320 px simulado como viewport de 160 px)');
  });

  await section('AC14: teclado virtual simulado (viewport reduzido) não cobre o campo ativo nem o botão', async () => {
    for (const [w, h] of [[390, 300], [320, 260], [667, 220]]) {
      const d = await open({ w, h }); const p = d.page; await d.irEntrar();
      const visivel = (sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, ok: r.top >= 0 && r.bottom <= window.innerHeight }; }, sel);
      for (const sel of ['#email', '#senha', '.iv-toggle', 'button[type=submit]']) {
        await p.locator(sel).focus(); await p.waitForTimeout(30);
        const v = await visivel(sel);
        check(`AC14 ${w}x${h}: ao focar ${sel} ele fica inteiro dentro da área visível`, v.ok, v);
      }
      await p.locator('button[type=submit]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(80);
      check(`AC14 ${w}x${h}: erro de validação deixa o campo com foco visível`, (await visivel('#email')).ok && await focusedId(p) === 'email', await focusedId(p));
      await d.close();
    }
  });

  // ===== AC15 =====
  await section('AC15: só teclado, foco visível, rótulos, descrições, alvos, títulos e contraste', async () => {
    const d = await open(); const p = d.page; await d.irEntrar();
    check('AC15 h1 "Entrar" recebe o foco ao abrir', await focusedTag(p) === 'H1');
    const ordem = [];
    for (let i = 0; i < 6; i++) {
      await p.keyboard.press('Tab');
      ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.id || a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; }));
    }
    check('AC15 Tab percorre: e-mail, senha, Mostrar, Entrar, Esqueci minha senha, rodapé', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['email', 'senha', 'Mostrar', 'Entrar', 'Esqueci minha senha', 'Termos e Privacidade']), ordem.map((o) => o[0]));
    check('AC15 foco visível (sombra de foco) em cada parada', ordem.every((o) => o[1] && o[2]), ordem.filter((o) => !(o[1] && o[2])));
    const rot = await p.evaluate(() => [...document.querySelectorAll('#invest input')].map((i) => [i.id, !!document.querySelector(`label[for="${i.id}"]`), (i.getAttribute('aria-describedby') || '').split(' ').filter(Boolean).every((x) => document.getElementById(x))]));
    check('AC15 todo campo tem label[for] e aria-describedby apontando para ids existentes', rot.every((r) => r[1] && r[2]), rot);
    check('AC15 alvos de 44 px (links, botões e campos)', (await p.evaluate(ALVOS)).length === 0, await p.evaluate(ALVOS));
    // fluxo todo pelo teclado
    await p.reload(); await d.h1(H1_ENTRAR);
    await p.keyboard.press('Tab'); await p.keyboard.type(EMAIL); await p.keyboard.press('Tab'); await p.keyboard.type(PWD);
    await p.keyboard.press('Tab'); await p.keyboard.press('Space');
    check('AC15 Espaço em Mostrar alterna a senha (aria-pressed=true)', await p.evaluate(() => document.getElementById('senha').type === 'text' && document.querySelector('.iv-toggle').getAttribute('aria-pressed') === 'true'));
    await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await d.h1(H1_VINC);
    check('AC15 e-mail, Tab, senha, Tab, Mostrar, Tab, Enter no botão: entra (1 chamada) e o h1 do novo estado recebe o foco', d.calls.token.length === 1 && await focusedTag(p) === 'H1');
    await d.close();
    // erro anunciado e foco
    const e = await open({ login: () => INVALIDAS }); await e.irEntrar(); await e.enviar();
    await e.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC15 erro de login em role=alert e foco no campo da senha', await e.page.locator('#invest .iv-msg[role=alert] > .iv-alert').count() === 1 && await focusedId(e.page) === 'senha');
    await e.close();
    // títulos únicos
    const tit = [];
    for (const fn of [
      async (x) => { await x.irEntrar(); }, async (x) => { x.loginFn = () => NAO_CONF; await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME); },
      async (x) => { x.loginFn = () => SESSAO_MFA; await x.irEntrar(); await x.enviar(); await x.h1(H1_CODIGO); }, async (x) => { await x.entrarOk(); },
    ]) { const x = await open(); await fn(x); tit.push(await x.page.title()); check('AC15 alvos de 44 px neste estado', (await x.page.evaluate(ALVOS)).length === 0, await x.page.evaluate(ALVOS)); await x.close(); }
    check('AC15 document.title único por tela e terminado em "Lottus Invest"', new Set(tit).size === tit.length && tit.every((t) => /· Lottus Invest$/.test(t)), tit);
    // contraste AA nos dois temas
    for (const scheme of ['light', 'dark']) {
      const estados = [
        ['formulário', async (x) => { await x.irEntrar(); }, {}],
        ['erros de campo', async (x) => { await x.irEntrar(); await x.page.click('button[type=submit]'); }, {}],
        ['erro de credenciais', async (x) => { await x.irEntrar(); await x.enviar(); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }, { login: () => INVALIDAS }],
        ['erro de rede com botão', async (x) => { await x.irEntrar(); await x.enviar(); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }, { login: () => ERRO500 }],
        ['trava de 3 s', async (x) => { await x.irEntrar(); for (let i = 0; i < 3; i++) { await x.enviar(); await x.page.waitForTimeout(250); } }, { login: () => INVALIDAS, clock: 'run' }],
        ['confirme seu e-mail', async (x) => { await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME); }, { login: () => NAO_CONF }],
        ['confirme (liberado)', async (x) => { await x.irEntrar(); await x.enviar(); await x.h1(H1_CONFIRME); await x.page.locator('#invest .iv-actions button').first().click(); await x.page.waitForTimeout(200); await x.page.clock.fastForward(61000); await x.page.waitForSelector('.iv-alert.ok'); }, { login: () => NAO_CONF, clock: 'run' }],
        ['código', async (x) => { await x.irEntrar(); await x.enviar(); await x.h1(H1_CODIGO); }, { login: () => SESSAO_MFA }],
        ['código errado', async (x) => { await x.irEntrar(); await x.enviar(); await x.h1(H1_CODIGO); await x.page.fill('#codigo', '123456'); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#codigo-err:not([hidden])'); }, { login: () => SESSAO_MFA, verify: () => COD_ERRADO }],
        ['aviso confirmado (ok)', async (x) => { await x.go('#access_token=' + SEG_ACCESS + '&type=signup'); await x.h1(H1_ENTRAR); }, {}],
        ['aviso vencido (erro, com convite)', async (x) => { await x.go('#/convite/' + TOKEN); await x.h1(H1_OK); await x.setHash('#error_code=otp_expired'); await x.h1(H1_ENTRAR); }, {}],
        ['alerta informativo do convite', async (x) => { await x.go('#/convite/' + TOKEN); await x.h1(H1_OK); await x.setHash('#/entrar'); await x.h1(H1_ENTRAR); }, {}],
        ['armazenamento bloqueado (aviso)', async (x) => { await x.irEntrar(); }, { noLocal: true }],
        ['vincular (em breve)', async (x) => { await x.entrarOk(); }, {}],
      ];
      for (const [nome, fn, opts] of estados) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC15 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        await x.close();
      }
    }
  });

  // ===== AC16 =====
  await section('AC16: CSP, orçamento de JS, versão de cache, pré-carga e nada fora de apps/invest e scripts/invest-local', async () => {
    const d = await open(); const resp = await d.page.goto(ORIGIN + '/#/entrar'); await d.page.waitForSelector('#invest h1');
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC16 CSP estrita presente (sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC16 sem violação de CSP, erro de console ou de JS', d.errors.length === 0, d.errors);
    await d.close();
    check('AC16 JS inicial comprimido (gzip) <= 200 KB', jsGz && jsGz.total <= 200 * 1024, jsGz && jsGz.total);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check(`AC16 versão de cache única (?v=${V}) em index.html, CSS e todos os imports`, versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('AC16 index.html pré-carrega todos os módulos (inclui views/entrar.js e views/codigo.js)', real.every((f) => preload.includes(f)) && preload.includes('js/views/entrar.js') && preload.includes('js/views/codigo.js'), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC16 detectSessionInUrl: false e storageKey lottus.invest.auth no cliente; nenhum innerHTML, eval, console.* nem script inline', /detectSessionInUrl: false/.test(fonte) && !/detectSessionInUrl: true/.test(fonte) && /AUTH_KEY = 'lottus\.invest\.auth'/.test(fonte) && !/innerHTML|\beval\(|new Function|console\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)/.test(html));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/)/.test(f));
      check('AC16 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
    }
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [PWD, SEG_ACCESS, SEG_REFRESH, ACC1, ACC2, REFRESH, TOKEN];
    check('nenhuma mensagem de console contém senha, tokens, e-mail de login ou token do convite', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL)), everyConsole.filter((c) => segredos.some((s) => c.includes(s))));
    check('nenhuma URL de requisição contém senha, tokens do hash/sessão ou token do convite', !everyUrl.some((u) => segredos.some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer contém segredo', !everyReferer.some((r) => segredos.some((s) => r.includes(s)) || r.includes('iv_')));
    check('a senha só vai no corpo da chamada de senha ao Auth', everyPost.filter((r) => r.post.includes(PWD)).every((r) => r.url.includes('/auth/v1/token?grant_type=password')));
    check('nenhuma requisição saiu para fora de 127.0.0.1 e do Supabase simulado', strayAll.length === 0, strayAll);
  });

  await browser.close();
  srv.close();
  console.info(lines.join('\n'));
  if (jsGz) {
    console.info('\nJS carregado (gzip):');
    for (const [u, n] of jsGz.gz) console.info(`  ${u}  ${(n / 1024).toFixed(1)} KB`);
    console.info(`  total ${(jsGz.total / 1024).toFixed(1)} KB (orçamento 200 KB)`);
  }
  console.info(`\nCapturas por largura: ${SHOTS}`);
  console.info(`\n${pass} de ${pass + fail} passaram` + (fail ? `, ${fail} FALHARAM` : ''));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
