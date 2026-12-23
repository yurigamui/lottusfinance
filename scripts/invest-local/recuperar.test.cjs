#!/usr/bin/env node
// Teste de navegador da seção Invest 1.5 (Recuperar senha e Nova senha), AC1 a AC13.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (POST /auth/v1/recover, GET e PUT /auth/v1/user, /auth/v1/factors/*/challenge e verify, /auth/v1/logout, /auth/v1/token).
// Nenhuma requisição sai da máquina; nada toca produção. O relógio do Playwright (page.clock) evita esperar 3 s, 60 s e 1 hora.
// Capturas por largura vão para uma pasta temporária fora do repositório.
// Uso: node scripts/invest-local/recuperar.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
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
const KEY_REC = 'lottus.invest.recuperar';
const KEY_REENVIO = 'lottus.invest.reenvio';
const PWD = 'Nova-senha-Zq9!distinta';
const SEG_REFRESH = 'REFRESH-SEGREDO-RECUP-9922';
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const EMAIL = 'maria.exemplo@exemplo.com.br';
const UID = '33333333-3333-3333-3333-333333333333';
const FATOR = '11111111-aaaa-bbbb-cccc-111111111111';

const H1_REC = 'Recuperar senha';
const H1_VERIFIQUE = 'Verifique seu e-mail';
const H1_NOVA = 'Criar nova senha';
const H1_INVALIDO = 'Link inválido ou vencido';
const H1_ENTRAR = 'Entrar';
const H1_CODIGO = 'Código de verificação';
const T_REDE = 'Não foi possível concluir agora. Verifique sua conexão.';
const T_GERAL = 'Não foi possível concluir agora. Tente de novo.';
const T_LIMITE = 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
const T_LIM_HORA = 'Você atingiu o limite de reenvios. Tente em 1 hora.';
const T_CORPO = 'Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale por tempo limitado.';
const T_ALTERADA = 'Senha alterada. Você saiu dos outros dispositivos. Entre com a nova senha.';
const T_SERVIDOR = 'O serviço está com problema agora. Tente de novo em instantes.';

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
const jwt = (aal, n) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal, amr: [{ method: 'otp', timestamp: 1 }], session_id: 'sess-' + (n || 1), exp: 4102444800, iat: 1 })}.assinatura-falsa-${n || 1}`;
const ACC1 = jwt('aal1', 1); const ACC2 = jwt('aal2', 2);
const FATORES = [{ id: FATOR, friendly_name: 'App', factor_type: 'totp', status: 'verified', created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' }];
const user = (factors) => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const USER_OK = { json: user(undefined) };
const USER_MFA = { json: user(FATORES) };
const SEM_SESSAO = { status: 401, json: { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT: token is expired' } };
const VERIFY_OK = { json: { access_token: ACC2, refresh_token: SEG_REFRESH + '-2', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(FATORES) } };
const COD_ERRADO = { status: 400, json: { code: 400, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' } };
const LIMITE429 = { status: 429, json: { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' } };
const ERRO500 = { status: 500, json: { code: 500, error_code: 'unexpected_failure', msg: 'boom' } };
const NAO_ENCONTRADO = { status: 400, json: { code: 400, error_code: 'user_not_found', msg: 'User not found' } };
const NAO_CONF = { status: 400, json: { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' } };
const IGUAL = { status: 422, json: { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' } };
const FRACA = { status: 422, json: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 10 characters.', weak_password: { reasons: ['length'] } } };
const AAL2 = { status: 401, json: { code: 401, error_code: 'insufficient_aal', msg: 'AAL2 session is required to update email or password when MFA is enabled.' } };
const REDE = { abort: true };
const OK_VAZIO = { json: {} };

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;
const frag = (tipo, acc = ACC1, ref = SEG_REFRESH) => `access_token=${acc}&expires_in=3600&refresh_token=${ref}&token_type=bearer&type=${tipo}`;

async function open({ w = 390, h = 800, scheme = 'light', recover, getUser, putUser, verify, noLocal, noSession, clock, reduced, seed, logout } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { recover: [], getUser: [], putUser: [], challenge: [], verify: [], logout: [], token: [] }, errors: [], js: [], reqs: [], pages: [],
    recoverFn: recover || (() => OK_VAZIO), getUserFn: getUser || (() => USER_OK), putUserFn: putUser || (() => ({ json: user(undefined) })), verifyFn: verify || (() => VERIFY_OK), logoutFn: logout || (() => null) };
  if (noLocal) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('bloqueado'); } }); });
  if (noSession) await ctx.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('bloqueado'); } }); });
  if (seed) await ctx.addInitScript((x) => { if (!sessionStorage.getItem('__seed')) { sessionStorage.setItem('__seed', '1'); localStorage.setItem(x.k, x.v); } }, seed);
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
    if (u.pathname === '/auth/v1/recover') { d.calls.recover.push(rec); return answer(route, d.recoverFn(d.calls.recover.length, JSON.parse(rec.body || '{}'))); }
    if (u.pathname === '/auth/v1/user' && req.method() === 'GET') { d.calls.getUser.push(rec); return answer(route, d.getUserFn(d.calls.getUser.length, rec)); }
    if (u.pathname === '/auth/v1/user' && req.method() === 'PUT') { d.calls.putUser.push(rec); return answer(route, d.putUserFn(d.calls.putUser.length, JSON.parse(rec.body || '{}'), rec)); }
    if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(u.pathname)) { d.calls.challenge.push(rec); return answer(route, { json: { id: 'ch-1', type: 'totp', expires_at: 4102444800 } }); }
    if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(u.pathname)) { d.calls.verify.push(rec); return answer(route, d.verifyFn(d.calls.verify.length, JSON.parse(rec.body || '{}'))); }
    if (u.pathname === '/auth/v1/logout') { d.calls.logout.push(rec); const lr = d.logoutFn(d.calls.logout.length, rec); if (lr) return answer(route, lr); return route.fulfill({ status: 204, headers: cors }); }
    if (u.pathname === '/auth/v1/token') { d.calls.token.push(rec); return answer(route, { status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'x' } }); }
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
  d.hash = () => page.evaluate(() => location.hash);
  d.irRec = async () => { await d.go('#/recuperar'); await d.h1(H1_REC); };
  d.pedir = async (email = EMAIL) => { await page.fill('#email', email); await page.click('button[type=submit]'); };
  d.irVerifique = async (email) => { await d.irRec(); await d.pedir(email); await d.h1(H1_VERIFIQUE); };
  d.irNova = async (opts) => { await d.go('#' + (opts && opts.dupla ? '/nova-senha#' : '') + frag('recovery')); await d.h1(H1_NOVA); };
  d.senhas = async (a = PWD, b = a) => { await page.fill('#senha', a); await page.fill('#confirmacao', b); };
  d.salvar = async (a, b) => { await d.senhas(a, b); await page.click('button[type=submit]'); };
  d.alertText = () => page.locator('#invest [role=alert]:not([hidden])').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.statusText = () => page.locator('#invest [role=status]').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.sb = () => d.reqs.filter((r) => r.url.includes(SB_HOST));
  d.espera = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(40); } return false; };
  return d;
}
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));
const focusedId = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const stor = (p) => p.evaluate(() => { const o = { local: '', session: '' }; for (const [k, s] of [['local', localStorage], ['session', sessionStorage]]) { try { for (let i = 0; i < s.length; i++) o[k] += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; } catch (e) { o[k] += '(bloqueado)'; } } return o; });
const allText = (p) => p.evaluate(() => document.documentElement.outerHTML + '|' + document.title + '|' + [...document.querySelectorAll('input,textarea')].map((i) => i.value).join('|') + '|' + document.body.innerText + '|' + location.href + '|' + document.cookie);
const temTokens = (p) => p.evaluate((v) => import('/js/lib/recuperacao.js?v=' + v).then((m) => m.temTokens()), V);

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
const ALVOS = () => [...document.querySelectorAll('#invest a:not(.iv-check a), #invest button, #invest input:not([type=checkbox]), #invest .iv-check label')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 30) || e.id, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44);(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-recuperar-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;

  // ===== AC1 =====
  await section('AC1: e-mail inválido: erro no campo e nenhuma chamada ao Auth', async () => {
    const d = await open(); const p = d.page;
    await d.irRec();
    check('AC1 h1 "Recuperar senha" com foco e título "Recuperar senha · Lottus Invest"', await focusedTag(p) === 'H1' && await p.title() === 'Recuperar senha · Lottus Invest');
    check('AC1 abrir #/recuperar não chama o Supabase', d.sb().length === 0, d.sb().length);
    const f = await p.evaluate(() => { const e = document.getElementById('email'); return { t: e.type, a: e.autocomplete, m: e.inputMode, ml: e.maxLength, l: document.querySelector('label[for=email]').textContent }; });
    check('AC1 campo e-mail (type=email, inputmode=email, maxlength 254, rótulo "E-mail")', f.t === 'email' && f.m === 'email' && f.ml === 254 && f.l === 'E-mail', f);
    for (const [nome, v, msg] of [['vazio', '', 'Informe seu e-mail.'], ['sem arroba', 'maria', 'Confira o e-mail digitado.'], ['sem domínio', 'maria@x', 'Confira o e-mail digitado.'], ['com espaço no meio', 'ma ria@x.com', 'Confira o e-mail digitado.']]) {
      await p.fill('#email', v); await p.click('button[type=submit]');
      const er = await p.locator('#email-err').innerText(); const role = await p.locator('#email-err').getAttribute('role');
      check(`AC1 ${nome}: "${msg}" no campo (role=alert), aria-invalid, foco no campo`, er === msg && role === 'alert' && await p.locator('#email').getAttribute('aria-invalid') === 'true' && await focusedId(p) === 'email', [er, role]);
    }
    check('AC1 nenhuma chamada ao Auth com e-mail inválido', d.sb().length === 0 && d.calls.recover.length === 0, d.sb().length);
    await p.fill('#email', 'a'.repeat(250) + '@b.co'); await p.dispatchEvent('#email', 'input');
    check('AC1 o campo limita o e-mail a 254 caracteres (maxlength)', (await p.locator('#email').inputValue()).length <= 254);
    await p.fill('#email', '@'.repeat(2) + 'b'.repeat(260)); await p.click('button[type=submit]');
    check('AC1 texto longo sem formato de e-mail: erro e nenhuma chamada', await p.locator('#email-err').innerText() === 'Confira o e-mail digitado.' && d.calls.recover.length === 0);
    await p.fill('#email', 'x'); await p.dispatchEvent('#email', 'input');
    check('AC1 digitar limpa o erro do campo', await p.locator('#email-err').isHidden());
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((x, y) => x + y[1], 0) };
    await d.close();
  });

  // ===== AC2 =====
  await section('AC2: e-mail válido: 1 chamada com redirectTo e a tela "Verifique seu e-mail"', async () => {
    const d = await open({ recover: () => ({ ...OK_VAZIO, delay: 300 }) }); const p = d.page;
    await d.irRec();
    await p.fill('#email', ' Maria.Exemplo@Exemplo.com.br ');
    const bb = await p.locator('button[type=submit]').boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.waitForTimeout(80);
    const busy = await p.evaluate(() => { const b = document.querySelector('button[type=submit]'); return b ? [b.textContent, b.getAttribute('aria-busy')] : null; });
    check('AC2 enquanto envia: aria-busy="true" e "Enviando…"', busy && busy[1] === 'true' && busy[0] === 'Enviando…', busy);
    await p.locator('#email').focus(); for (let i = 0; i < 4; i++) await p.keyboard.press('Enter');
    await d.h1(H1_VERIFIQUE); await p.waitForTimeout(400);
    const c = d.calls.recover[0];
    check('AC2 clique duplo e Enter repetido: exatamente 1 chamada resetPasswordForEmail', d.calls.recover.length === 1, d.calls.recover.length);
    const body = JSON.parse(c.body);
    check('AC2 POST /auth/v1/recover com e-mail minúsculo e sem espaços', c.method === 'POST' && body.email === EMAIL, body);
    check('AC2 redirectTo = origem + /#/nova-senha', new URL(c.url).searchParams.get('redirect_to') === ORIGIN + '/#/nova-senha', c.url.replace(ORIGIN, ''));
    const t = await d.text();
    check('AC2 tela "Verifique seu e-mail" com o corpo definido, h1 com foco e título', t.includes(T_CORPO) && await focusedTag(p) === 'H1' && await p.title() === 'Verifique seu e-mail · Lottus Invest', t);
    check('AC2 a tela não repete o e-mail digitado e não há campo', !(await d.html()).toLowerCase().includes('maria') && await p.locator('#invest input').count() === 0);
    check('AC2 sem oferta, taxa, valor ou rendimento nos textos', !/rendiment|taxa|%|R\$|oferta/i.test(t), t);
    const s = await stor(p);
    check('AC2 só o contador de pedidos em storage (1 horário), nada de e-mail', s.local.includes(KEY_REC + '=') && !s.local.toLowerCase().includes('maria') && JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY_REC)).length === 1, s);
    check('AC2 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC3 =====
  await section('AC3: existente, inexistente e "não encontrado": DOM, texto e foco idênticos', async () => {
    const htmls = []; const extras = [];
    for (const [nome, email, resp] of [['existente', EMAIL, OK_VAZIO], ['inexistente (200 do Auth)', 'ninguem@exemplo.com', OK_VAZIO], ['erro user_not_found', 'zzz@outro.org', NAO_ENCONTRADO], ['não confirmado', 'nc@outro.org', NAO_CONF]]) {
      const d = await open({ recover: () => resp, clock: 'frozen' }); const p = d.page;
      await d.irVerifique(email);
      htmls.push(await d.html());
      const e = await p.evaluate(() => ({ foco: document.activeElement.tagName, t: document.title, h1: document.querySelector('h1').textContent, hash: location.hash, btn: document.querySelector('.iv-actions button').textContent }));
      extras.push(JSON.stringify(e));
      check(`AC3 ${nome}: "Verifique seu e-mail", 1 chamada e nada mais`, d.calls.recover.length === 1 && d.sb().length === 1 && (await d.text()).includes(T_CORPO), d.sb().length);
      await d.close();
    }
    check('AC3 o DOM é idêntico byte a byte nos quatro casos', new Set(htmls).size === 1, htmls.map((x) => x.length));
    check('AC3 foco, título, h1, hash e botão idênticos', new Set(extras).size === 1, extras);
  });

  // ===== AC4 =====
  await section('AC4: reenvio 60 s e 3 por hora; falha de rede não consome; 429/500/rede mostram erro', async () => {
    const d = await open({ clock: 'run' }); const p = d.page;
    await d.irVerifique();
    const btn = p.locator('#invest .iv-actions button').first();
    check('AC4 logo após o pedido: "Reenviar em 60 s" (aria-disabled) e sem aria-live por segundo', await btn.innerText() === 'Reenviar em 60 s' && await btn.getAttribute('aria-disabled') === 'true' && await p.locator('#invest [aria-live]').count() === 0, await btn.innerText());
    await btn.click({ force: true }); await p.waitForTimeout(150);
    check('AC4 clique na espera não chama o Auth', d.calls.recover.length === 1);
    await p.clock.fastForward(30000);
    check('AC4 a contagem anda (30 s)', await btn.innerText() === 'Reenviar em 30 s', await btn.innerText());
    await p.clock.fastForward(30500);
    check('AC4 aos 60 s libera com anúncio único "Você já pode reenviar o e-mail."', await btn.innerText() === 'Reenviar e-mail' && await d.statusText() === 'Você já pode reenviar o e-mail.', [await btn.innerText(), await d.statusText()]);
    const bb = await btn.boundingBox(); await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(300);
    check('AC4 clique duplo no reenvio = 1 chamada (total 2), com a mesma tela e o mesmo redirectTo', d.calls.recover.length === 2 && new URL(d.calls.recover[1].url).searchParams.get('redirect_to') === ORIGIN + '/#/nova-senha', d.calls.recover.length);
    check('AC4 mensagem "Enviamos de novo…" e nova espera de 60 s', await d.statusText() === 'Enviamos de novo. Verifique também a caixa de spam.' && await btn.innerText() === 'Reenviar em 60 s', [await d.statusText(), await btn.innerText()]);
    await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check('AC4 3º pedido da hora chama o Auth', d.calls.recover.length === 3);
    await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check(`AC4 4º na hora: "${T_LIM_HORA}" e nenhuma chamada nova`, d.calls.recover.length === 3 && await d.alertText() === T_LIM_HORA, [d.calls.recover.length, await d.alertText()]);
    check('AC4 o contador de recuperação é separado do de confirmação (chave própria)', JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY_REC)).length === 3 && await p.evaluate((k) => localStorage.getItem(k), KEY_REENVIO) === null);
    await p.clock.fastForward(3600000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check('AC4 passada 1 hora, volta a funcionar (4ª chamada)', d.calls.recover.length === 4, d.calls.recover.length);
    await d.close();

    // formulário: 60 s entre pedidos mesmo voltando a "Usar outro e-mail"
    const f = await open({ clock: 'run' }); await f.irVerifique();
    await f.page.click('#invest button:has-text("Usar outro e-mail")'); await f.page.waitForSelector('#email');
    await f.page.fill('#email', 'outro@exemplo.com'); await f.page.click('button[type=submit]'); await f.page.waitForTimeout(200);
    check('AC4 pedir de novo no formulário antes de 60 s: aviso para aguardar, sem chamada', f.calls.recover.length === 1 && /^Você já pediu um link agora há pouco\. Aguarde \d+ s para pedir de novo\.$/.test(await f.alertText()), await f.alertText());
    await f.page.clock.fastForward(61000); await f.page.click('button[type=submit]'); await f.h1(H1_VERIFIQUE);
    check('AC4 depois de 60 s o formulário envia (2ª chamada)', f.calls.recover.length === 2);
    await f.close();

    // falha de rede/500 no formulário: erro, "Tentar de novo", nada consumido, e-mail mantido, trava de 3 s
    for (const [nome, resp] of [['500', ERRO500], ['queda de rede', REDE]]) {
      const TX = nome === '500' ? T_SERVIDOR : T_REDE;
      const x = await open({ clock: 'run', recover: () => resp }); await x.irRec(); await x.pedir();
      await x.page.waitForSelector('#invest .iv-msg[role=alert] > *');
      const al = x.page.locator('#invest .iv-msg[role=alert] .btn');
      check(`AC4 formulário com ${nome}: "${TX}" e botão "Tentar de novo", e-mail mantido, nada consumido`, (await x.alertText()).startsWith(TX) && !(nome === '500' && (await x.alertText()).includes('conexão')) && (await x.alertText()).includes('Tentar de novo') && await al.count() === 1 && await x.page.locator('#email').inputValue() === EMAIL && await x.page.evaluate((k) => localStorage.getItem(k), KEY_REC) === null, await x.alertText());
      check(`AC4 ${nome} (A1 da 1.5): sem trava de 3 s após falha de rede/500: botão "Enviar link" ativo e "Tentar de novo" age na hora`, await x.page.locator('button[type=submit]').innerText() === 'Enviar link' && await x.page.locator('button[type=submit]').getAttribute('aria-disabled') === null, await x.page.locator('button[type=submit]').innerText());
      x.recoverFn = () => OK_VAZIO; await al.click(); await x.h1(H1_VERIFIQUE);
      check(`AC4 ${nome}: "Tentar de novo" repete o pedido e conclui (2 chamadas, 1 consumida)`, x.calls.recover.length === 2 && JSON.parse(await x.page.evaluate((k) => localStorage.getItem(k), KEY_REC)).length === 1);
      await x.close();
    }
    // 429 no formulário
    const z = await open({ recover: () => LIMITE429 }); await z.irRec(); await z.pedir(); await z.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC4 429 no formulário: "${T_LIMITE}" (role=alert), e-mail mantido`, await z.alertText() === T_LIMITE && await z.page.locator('#email').inputValue() === EMAIL, await z.alertText());
    check('AC4 429 no formulário: a trava de 3 s continua valendo (aria-disabled, "Tente em N s")', /^Tente em \d s$/.test(await z.page.locator('button[type=submit]').innerText()) && await z.page.locator('button[type=submit]').getAttribute('aria-disabled') === 'true', await z.page.locator('button[type=submit]').innerText());
    await z.close();
    // erro 400 genérico
    const g = await open({ recover: () => ({ status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'x' } }) }); await g.irRec(); await g.pedir(); await g.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC4 erro genérico do Auth: "${T_GERAL}"`, await g.alertText() === T_GERAL, await g.alertText());
    await g.close();
    // reenvio na tela "Verifique": rede/500/429
    for (const [nome, resp, texto, retry, consome] of [['rede', REDE, T_REDE, true, 1], ['500', ERRO500, T_SERVIDOR, true, 1], ['429', LIMITE429, T_LIMITE, false, 2]]) {
      const x = await open({ clock: 'run' }); await x.irVerifique(); x.recoverFn = () => resp;
      await x.page.clock.fastForward(61000);
      const b = x.page.locator('#invest .iv-actions button').first(); await b.click(); await x.page.waitForTimeout(300);
      const lista = JSON.parse(await x.page.evaluate((k) => localStorage.getItem(k), KEY_REC)).length;
      check(`AC4 reenvio com ${nome}: "${texto}"${retry ? ' + "Tentar de novo"' : ''}, ${consome === 1 ? 'tentativa não consumida e botão livre' : 'consumida e nova espera de 60 s'}`, (await x.alertText()).startsWith(texto) && (await x.page.locator('#invest .iv-msg[role=alert] .btn').count() === (retry ? 1 : 0)) && lista === consome && (retry ? await b.getAttribute('aria-disabled') === null : await b.getAttribute('aria-disabled') === 'true'), [await x.alertText(), lista]);
      if (retry) { x.recoverFn = () => OK_VAZIO; await x.page.locator('#invest .iv-msg[role=alert] .btn').click(); await x.page.waitForTimeout(300); check(`AC4 reenvio ${nome}: "Tentar de novo" envia e confirma`, await x.statusText() === 'Enviamos de novo. Verifique também a caixa de spam.', await x.statusText()); }
      await x.close();
    }
    // armazenamento bloqueado: contador só em memória, com aviso
    const nb = await open({ noLocal: true, noSession: true }); await nb.irRec();
    check('AC4 armazenamento bloqueado: aviso visível (role=status) e o pedido funciona', (await nb.text()).includes('bloqueando o armazenamento') && (await nb.page.locator('#invest .iv-alert.warn').getAttribute('role')) === 'status');
    await nb.pedir(); await nb.h1(H1_VERIFIQUE);
    check('AC4 armazenamento bloqueado: segue para "Verifique seu e-mail" e a espera vale em memória', nb.calls.recover.length === 1 && await nb.page.locator('#invest .iv-actions button').first().getAttribute('aria-disabled') === 'true' && nb.errors.length === 0, nb.errors);
    await nb.close();
  });

  // ===== AC5 =====
  await section('AC5: hash type=recovery (simples e duplo) vai a #/nova-senha; tokens só em memória; outros hashes não criam sessão', async () => {
    for (const [nome, hash] of [['simples', '#' + frag('recovery')], ['DUPLO #/nova-senha#', '#/nova-senha#' + frag('recovery')], ['DUPLO #/entrar#', '#/entrar#' + frag('recovery')], ['DUPLO #/recuperar#', '#/recuperar#' + frag('recovery')]]) {
      const d = await open({ getUser: () => ({ ...USER_OK, delay: 600 }) }); const p = d.page;
      await d.go(hash);
      await d.h1('Verificando o link…');
      check(`AC5 ${nome}: barra em #/nova-senha, sem fragmento nem token`, await d.hash() === '#/nova-senha' && !p.url().includes('access_token') && !p.url().includes(ACC1) && !p.url().includes('type='), p.url());
      check(`AC5 ${nome}: durante a verificação os tokens estão só em memória (temTokens=true) e o estado é "carregando" (role=status)`, await temTokens(p) === true && await p.locator('#invest .spinner[role=status]').count() === 1);
      await d.h1(H1_NOVA);
      check(`AC5 ${nome}: link válido abre o formulário "Criar nova senha" (1 consulta de usuário com o token do link, nenhum login)`, d.calls.getUser.length === 1 && d.calls.token.length === 0 && d.calls.getUser[0].headers.authorization === 'Bearer ' + ACC1, d.calls.getUser.map((c) => c.headers.authorization));
      check(`AC5 ${nome}: depois de validado, o token sai da memória`, await temTokens(p) === false);
      const entries = await p.evaluate(() => (window.navigation ? window.navigation.entries().map((e) => e.url) : []));
      check(`AC5 ${nome}: nenhuma entrada do histórico guarda o fragmento`, entries.length > 0 && entries.every((u) => !/access_token|refresh_token|type=recovery/.test(u)), entries);
      const s = await stor(p); const dom = await allText(p);
      check(`AC5 ${nome}: nenhum token em storage, DOM, título, URL ou cookie; nenhuma sessão guardada`, [ACC1, SEG_REFRESH].every((x) => !(s.local + s.session + dom).includes(x)) && !s.local.includes(KEY_AUTH), s);
      check(`AC5 ${nome}: token fora de URL, corpo e Referer de qualquer requisição; só o Auth recebe o token (cabeçalho)`, d.reqs.every((r) => [ACC1, SEG_REFRESH].every((x) => !r.url.includes(x) && !r.post.includes(x) && !r.referer.includes(x))) && d.sb().every((r) => r.url.includes('/auth/v1/')), d.sb().map((r) => r.url));
      check(`AC5 ${nome}: sem console e sem erro`, !everyConsole.some((c) => c.includes(ACC1) || c.includes(SEG_REFRESH)) && d.errors.length === 0, d.errors);
      await d.close();
    }
    for (const [nome, hash, destino, h1] of [
      ['signup com tokens', '#' + frag('signup'), '#/entrar', H1_ENTRAR],
      ['magiclink com tokens', '#' + frag('magiclink'), '#/entrar', H1_ENTRAR],
      ['sem type, com tokens', `#/entrar#access_token=${ACC1}&refresh_token=${SEG_REFRESH}`, '#/entrar', H1_ENTRAR],
      ['recovery sem refresh_token', `#access_token=${ACC1}&type=recovery`, '#/nova-senha', H1_INVALIDO],
      ['recovery com erro (erro vale mais: aviso de link vencido)', '#error=access_denied&error_code=otp_expired&type=recovery', '#/entrar', H1_ENTRAR],
    ]) {
      const d = await open(); const p = d.page;
      await d.go(hash); await p.waitForFunction(() => document.querySelector('#invest h1'));
      if (h1) await d.h1(h1);
      const s = await stor(p);
      check(`AC5 ${nome}: vai a ${destino}; nenhuma sessão, nenhuma chamada ao Supabase e nenhum token`, await d.hash() === destino && d.sb().length === 0 && !s.local.includes(KEY_AUTH) && ![ACC1, SEG_REFRESH].some((x) => (s.local + s.session + p.url()).includes(x)) && await temTokens(p) === false, [await d.hash(), d.sb().length]);
      await d.close();
    }
    const d = await open(); await d.go('#error_code=otp_expired&error=access_denied'); await d.h1(H1_ENTRAR);
    check('AC5 hash de erro simples continua levando a #/entrar com o aviso "Este link venceu ou já foi usado" (regra da 1.2/1.3)', (await d.alertText()).startsWith('Este link venceu ou já foi usado. Peça um novo.') && await d.hash() === '#/entrar');
    await d.close();
  });

  // ===== AC6 + AC10 =====
  await section('AC6/AC10: hash de erro, sem tokens (F5, direto) e link reutilizado: "Link inválido ou vencido" com saída', async () => {
    const casos = [
      ['hash de erro otp_expired em #/nova-senha', '#/nova-senha#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'],
      ['hash de erro access_denied', '#/nova-senha#error=access_denied&error_code=access_denied'],
      ['#/nova-senha direto', '#/nova-senha'],
    ];
    for (const [nome, hash] of casos) {
      const d = await open(); const p = d.page;
      await d.go(hash); await d.h1(H1_INVALIDO);
      const t = await d.text();
      check(`AC6 ${nome}: "Link inválido ou vencido", foco no h1, título, barra em #/nova-senha sem o erro, 0 chamadas`, await focusedTag(p) === 'H1' && await p.title() === 'Link inválido ou vencido · Lottus Invest' && await d.hash() === '#/nova-senha' && d.sb().length === 0 && !p.url().includes('error'), [p.url(), d.sb().length]);
      check(`AC6 ${nome}: saídas "Pedir novo link" (#/recuperar) e "Voltar a entrar" (#/entrar)`, await p.locator('#invest a.btn').getAttribute('href') === '#/recuperar' && /Pedir novo link/.test(t) && await p.locator('#invest a:has-text("Voltar a entrar")').getAttribute('href') === '#/entrar', t);
      await p.click('#invest a.btn'); await d.h1(H1_REC);
      check(`AC6 ${nome}: "Pedir novo link" leva a #/recuperar`, await d.hash() === '#/recuperar');
      await d.close();
    }
    // F5 no formulário: os tokens só existiam em memória
    const f = await open(); await f.irNova();
    await f.page.reload(); await f.h1(H1_INVALIDO);
    check('AC6 F5 no formulário: "Link inválido ou vencido" (tokens não sobreviveram) e nenhum token em storage', await f.hash() === '#/nova-senha' && !(await stor(f.page)).local.includes(ACC1) && f.calls.getUser.length === 1, f.calls.getUser.length);
    await f.page.click('#invest a:has-text("Voltar a entrar")'); await f.h1(H1_ENTRAR);
    check('AC6 "Voltar a entrar" no estado inválido leva a #/entrar', await f.hash() === '#/entrar');
    await f.close();
    // AC10: link reutilizado (o Auth recusa o token) e hash de erro na reabertura
    const u = await open({ getUser: () => SEM_SESSAO }); await u.go('#' + frag('recovery')); await u.h1(H1_INVALIDO);
    check('AC10 link de uso único já usado (Auth recusa o token): "Link inválido ou vencido", token descartado, nenhuma tentativa de trocar a senha', u.calls.getUser.length === 1 && u.calls.putUser.length === 0 && await temTokens(u.page) === false, u.calls.getUser.length);
    await u.close();
    const r = await open({ getUser: (n) => (n === 1 ? USER_OK : SEM_SESSAO) });
    await r.irNova(); await r.salvar(); await r.h1(H1_ENTRAR);
    const r2 = await r.ctx.newPage(); r2.on('pageerror', (e) => r.errors.push(e.message));
    await r2.goto(ORIGIN + '/#' + frag('recovery')); await r2.waitForFunction(() => document.querySelector('#invest h1') && document.querySelector('#invest h1').textContent === 'Link inválido ou vencido', null, { timeout: 6000 });
    check('AC10 depois de usar o link com sucesso, abrir o mesmo link de novo cai em "Link inválido ou vencido"', true);
    await r.close();
    // token vencido/revogado já no formulário: o PUT é recusado
    const v = await open({ putUser: () => SEM_SESSAO }); await v.irNova(); await v.salvar(); await v.h1(H1_INVALIDO);
    check('AC10 token vencido no momento de salvar: "Link inválido ou vencido" e a senha digitada some', !(await allText(v.page)).includes(PWD) && v.calls.putUser.length === 1);
    await v.close();
    // erro de rede/500 ao verificar o link: "Tentar de novo" mantém os tokens
    for (const [nome, resp] of [['queda de rede', REDE], ['500', ERRO500]]) {
      const x = await open({ getUser: () => resp }); await x.go('#' + frag('recovery')); await x.h1('Não foi possível verificar o link');
      const al = await x.alertText();
      check(`AC6 verificação com ${nome}: erro (role=alert), "Tentar de novo" e "Voltar a entrar", tokens mantidos em memória`, al.startsWith(nome === '500' ? T_GERAL : T_REDE) && /Tentar de novo/.test(al) && await temTokens(x.page) === true && await x.page.locator('#invest a:has-text("Voltar a entrar")').count() === 1, al);
      x.getUserFn = () => USER_OK; await x.page.click('#invest .iv-alert .btn'); await x.h1(H1_NOVA);
      check(`AC6 ${nome}: "Tentar de novo" revalida o mesmo link e abre o formulário`, x.calls.getUser.length === 2);
      await x.close();
    }
  });

  // ===== AC7 =====
  await section('AC7: validação da nova senha igual à da 1.2, sem chamada ao Auth quando inválida', async () => {
    const d = await open(); const p = d.page;
    await d.irNova();
    const f = await p.evaluate(() => ({ a: document.getElementById('senha').autocomplete, c: document.getElementById('confirmacao').autocomplete, t: document.getElementById('senha').type, ml: document.getElementById('senha').maxLength, help: document.getElementById('senha-help') ? document.getElementById('senha-help').textContent : '', l1: document.querySelector('label[for=senha]').textContent, l2: document.querySelector('label[for=confirmacao]').textContent, tg: [...document.querySelectorAll('.iv-toggle')].map((b) => b.getAttribute('aria-pressed')) }));
    check('AC7 campos: nova senha e confirmação (new-password), regras visíveis antes de enviar, Mostrar/Ocultar (aria-pressed=false)', f.a === 'new-password' && f.c === 'new-password' && f.t === 'password' && f.ml === 72 && /10 a 72/.test(f.help) && f.l1 === 'Nova senha' && f.l2 === 'Repita a nova senha' && f.tg.join() === 'false,false', f);
    await p.fill('#senha', 'curta'); await p.dispatchEvent('#senha', 'input');
    check('AC7 contador "Faltam 5" enquanto digita', (await p.locator('.iv-count').innerText()) === 'Faltam 5');
    await p.click('.iv-toggle >> nth=0');
    check('AC7 Mostrar revela a senha e vira "Ocultar" (aria-pressed=true)', await p.locator('#senha').getAttribute('type') === 'text' && await p.locator('.iv-toggle').first().innerText() === 'Ocultar' && await p.locator('.iv-toggle').first().getAttribute('aria-pressed') === 'true');
    await p.click('.iv-toggle >> nth=0');
    const casos = [
      ['vazia', '', '', '#senha-err', 'Informe a nova senha.'],
      ['curta (5)', 'curta', 'curta', '#senha-err', 'A senha precisa ter pelo menos 10 caracteres. Faltam 5.'],
      ['só espaços', ' '.repeat(12), ' '.repeat(12), '#senha-err', 'A senha não pode ter só espaços. Use letras, números ou símbolos.'],
      ['74 bytes (acentos)', 'ç'.repeat(37), 'ç'.repeat(37), '#senha-err', 'A senha é longa demais. Use no máximo 72 caracteres (letras com acento e emojis ocupam mais espaço).'],
      ['confirmação vazia', PWD, '', '#confirmacao-err', 'Repita a nova senha.'],
      ['confirmação diferente', PWD, PWD + 'x', '#confirmacao-err', 'As senhas não são iguais.'],
    ];
    for (const [nome, a, b, sel, msg] of casos) {
      await p.fill('#senha', a); await p.fill('#confirmacao', b); await p.click('button[type=submit]');
      const er = await p.locator(sel).innerText();
      check(`AC7 ${nome}: "${msg}" no campo (role=alert), aria-invalid e foco no campo`, er === msg && await p.locator(sel).getAttribute('role') === 'alert' && await focusedId(p) === sel.slice(1, -4), er);
    }
    check('AC7 nenhuma das tentativas inválidas chamou o Auth além da validação do link (0 atualizações de senha)', d.calls.putUser.length === 0 && d.calls.getUser.length === 1 && d.calls.token.length === 0, d.calls.putUser.length);
    await p.fill('#senha', 'abc'); await p.dispatchEvent('#senha', 'input');
    check('AC7 digitar limpa o erro do campo', await p.locator('#senha-err').isHidden());
    await d.close();
    const lim = await open(); await lim.irNova(); await lim.salvar('a'.repeat(72)); await lim.h1(H1_ENTRAR);
    check('AC7 limites aceitos: 72 bytes passa (1 atualização)', lim.calls.putUser.length === 1);
    await lim.close();
    const min = await open(); await min.irNova(); await min.salvar('abcdefghij'); await min.h1(H1_ENTRAR);
    check('AC7 limites aceitos: 10 caracteres passa (1 atualização)', min.calls.putUser.length === 1);
    await min.close();
  });

  // ===== AC8 =====
  await section('AC8: sucesso: 1 updateUser, sessões encerradas, tokens descartados, #/entrar com aviso uma vez, sem login automático', async () => {
    const seed = { k: KEY_AUTH, v: JSON.stringify({ access_token: ACC2, refresh_token: 'ANTIGO', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(undefined) }) };
    const d = await open({ putUser: () => ({ json: user(undefined), delay: 300 }), seed }); const p = d.page;
    await d.irNova();
    check('AC8 formulário "Criar nova senha" com foco no h1 e título', await focusedTag(p) === 'H1' && await p.title() === 'Criar nova senha · Lottus Invest');
    check('AC8 a sessão guardada de antes existe só para provar que ela sai', (await stor(p)).local.includes(KEY_AUTH + '='));
    await d.senhas(PWD);
    const bb = await p.locator('button[type=submit]').boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(80);
    const busy = await p.evaluate(() => { const b = document.querySelector('button[type=submit]'); return b ? [b.textContent, b.getAttribute('aria-busy')] : null; });
    check('AC8 enquanto salva: aria-busy="true" e "Salvando…"', busy && busy[1] === 'true' && busy[0] === 'Salvando…', busy);
    await p.locator('#senha').focus(); for (let i = 0; i < 4; i++) await p.keyboard.press('Enter');
    await d.h1(H1_ENTRAR); await p.waitForTimeout(500);
    check('AC8 clique duplo + Enter repetido: exatamente 1 updateUser (PUT /auth/v1/user)', d.calls.putUser.length === 1, d.calls.putUser.length);
    const c = d.calls.putUser[0];
    check('AC8 o PUT leva a senha só no corpo e o token da sessão temporária só no cabeçalho', JSON.parse(c.body).password === PWD && !c.url.includes(PWD) && c.headers.authorization === 'Bearer ' + ACC1, Object.keys(JSON.parse(c.body)));
    check('AC8 sessão temporária encerrada em todos os dispositivos: logout com scope=global na sessão temporária (token do link, 1 vez); o outro logout é scope=local da sessão guardada de antes', d.calls.logout.filter((c) => c.headers.authorization === 'Bearer ' + ACC1).length === 1 && d.calls.logout.filter((c) => new URL(c.url).searchParams.get('scope') === 'global').length === 1 && new URL(d.calls.logout.find((c) => c.headers.authorization === 'Bearer ' + ACC1).url).searchParams.get('scope') === 'global', d.calls.logout.map((c) => c.url));
    check('AC8 sessão temporária e sessão local encerradas (logout chamado; chave lottus.invest.auth apagada; nada em storage)', d.calls.logout.length >= 1 && !(await stor(p)).local.includes(KEY_AUTH) && !(await stor(p)).local.includes(ACC1) && !(await stor(p)).session.includes(ACC1), [d.calls.logout.length, await stor(p)]);
    check('AC8 sem login automático: nenhuma chamada de senha ao Auth e nenhuma sessão criada', d.calls.token.length === 0 && await d.hash() === '#/entrar');
    check(`AC8 #/entrar com o aviso "${T_ALTERADA}" uma vez (role=status), antes do formulário`, await d.statusText().then((t) => t.includes(T_ALTERADA)) && await p.locator('#invest .iv-msg > .iv-alert.ok').count() === 1 && await p.locator('#email').count() === 1);
    check('AC8 a senha não está no DOM, nem em campo, nem na URL; tokens fora da memória', !(await allText(p)).includes(PWD) && await temTokens(p) === false);
    check('AC8 h1 "Entrar" com foco', await focusedTag(p) === 'H1');
    await p.reload(); await d.h1(H1_ENTRAR);
    check('AC8 ao recarregar, o aviso não reaparece', await p.locator('#invest .iv-alert.ok').count() === 0);
    check('AC8 sem erro de console, de JS ou de CSP', d.errosReais().length === 0, d.errors);
    await d.close();
  });

  // ===== M1 / logout global =====
  await section('AC9/M1: session_not_found vira "Link inválido ou vencido"; AC8: logout global tolerante a falha', async () => {
    for (const [nome, st] of [['403', 403], ['400', 400], ['401', 401], ['404', 404]]) {
      const d = await open({ putUser: () => ({ status: st, json: { code: st, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' } }) });
      await d.irNova(); await d.salvar(); await d.h1(H1_INVALIDO);
      check(`M1 updateUser com ${nome} session_not_found (após setSession ok): "Link inválido ou vencido", senha fora do DOM, 1 PUT, token descartado`, d.calls.putUser.length === 1 && !(await allText(d.page)).includes(PWD) && await temTokens(d.page) === false && await d.page.locator('#invest a.btn').getAttribute('href') === '#/recuperar');
      await d.close();
    }
    for (const [nome, resp] of [['500', ERRO500], ['queda de rede', REDE]]) {
      const d = await open({ logout: () => resp }); await d.irNova(); await d.salvar(); await d.h1(H1_ENTRAR);
      check(`AC8 logout global com ${nome}: o sucesso segue ("${T_ALTERADA}"), sessão local apagada, sem login automático`, (await d.statusText()).includes(T_ALTERADA) && !(await stor(d.page)).local.includes(KEY_AUTH) && d.calls.token.length === 0 && d.calls.putUser.length === 1, await d.statusText());
      check(`AC8 logout global com ${nome}: a 1ª chamada foi scope=global`, new URL(d.calls.logout[0].url).searchParams.get('scope') === 'global');
      await d.close();
    }
  });

  // ===== AC9 =====
  await section('AC9: erros do updateUser têm mensagem própria e saída; passo do código para AAL2', async () => {
    for (const [nome, resp, sel, msg] of [['senha igual à atual', IGUAL, '#senha-err', 'Escolha uma senha diferente da atual.'], ['senha fraca', FRACA, '#senha-err', 'Escolha uma senha mais forte.']]) {
      const d = await open({ putUser: () => resp }); const p = d.page;
      await d.irNova(); await d.salvar();
      await p.waitForSelector(sel + ':not([hidden])');
      check(`AC9 ${nome}: "${msg}" no campo (role=alert), foco na senha, campos limpos, botão livre`, await p.locator(sel).innerText() === msg && await focusedId(p) === 'senha' && await p.locator('#senha').inputValue() === '' && await p.locator('#confirmacao').inputValue() === '' && await p.locator('button[type=submit]').getAttribute('aria-busy') === null, await p.locator(sel).innerText());
      d.putUserFn = () => ({ json: user(undefined) }); await d.salvar('Outra-senha-Qw8!xyz'); await d.h1(H1_ENTRAR);
      check(`AC9 ${nome}: corrigindo, a nova tentativa conclui`, d.calls.putUser.length === 2);
      await d.close();
    }
    // rede: mantém o digitado; Tentar de novo repete
    const r = await open({ putUser: () => REDE }); await r.irNova(); await r.salvar();
    await r.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    const al = await r.alertText();
    check(`AC9 rede: "${T_REDE}" com "Tentar de novo", e a senha digitada é mantida no campo`, al.startsWith(T_REDE) && /Tentar de novo/.test(al) && await r.page.locator('#senha').inputValue() === PWD, al);
    r.putUserFn = () => ({ json: user(undefined) }); await r.page.click('#invest .iv-msg .btn'); await r.h1(H1_ENTRAR);
    check('AC9 rede: "Tentar de novo" repete com a mesma senha e conclui', r.calls.putUser.length === 2 && JSON.parse(r.calls.putUser[1].body).password === PWD);
    await r.close();
    // 500: senha nunca preservada, formulário limpo
    const s = await open({ putUser: () => ERRO500 }); await s.irNova(); await s.salvar(); await s.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC9 500: mensagem em role=alert, campos limpos (senha nunca preservada após erro de servidor), foco na senha, formulário pronto', (await s.alertText()).startsWith(T_GERAL) && await s.page.locator('#senha').inputValue() === '' && await s.page.locator('#confirmacao').inputValue() === '' && await focusedId(s.page) === 'senha' && !(await allText(s.page)).includes(PWD), await s.alertText());
    s.putUserFn = () => ({ json: user(undefined) }); await s.salvar(); await s.h1(H1_ENTRAR);
    check('AC9 500: depois, digitando de novo, conclui', s.calls.putUser.length === 2);
    await s.close();
    // 429
    const l = await open({ putUser: () => LIMITE429 }); await l.irNova(); await l.salvar(); await l.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC9 429: "${T_LIMITE}", campos limpos`, (await l.alertText()).startsWith(T_LIMITE) && await l.page.locator('#senha').inputValue() === '', await l.alertText());
    await l.close();
    // outro erro 4xx
    const g = await open({ putUser: () => ({ status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'x' } }) }); await g.irNova(); await g.salvar(); await g.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC9 erro genérico: "${T_GERAL}"`, (await g.alertText()).startsWith(T_GERAL), await g.alertText());
    await g.close();
    // AAL2
    const a = await open({ getUser: () => USER_MFA, putUser: (n) => (n === 1 ? AAL2 : { json: user(FATORES) }) }); const p = a.page;
    await a.irNova(); await a.salvar(); await a.h1(H1_CODIGO);
    check('AC9 AAL2: passo "Código de verificação" (reuso de codigo.js) com "Cancelar", sem expor o motivo cru e sem a senha no DOM', (await a.text()).includes('Cancelar') && !(await a.text()).includes('Usar outro e-mail') && !(await allText(p)).includes(PWD) && !(await a.text()).includes('AAL2') && await focusedTag(p) === 'H1', await a.text());
    await p.fill('#codigo', '12'); await p.click('button[type=submit]');
    check('AC9 AAL2: código curto: erro no campo, sem chamada', await p.locator('#codigo-err').innerText() === 'Digite o código de 6 dígitos.' && a.calls.challenge.length === 0);
    a.verifyFn = () => COD_ERRADO; await p.fill('#codigo', '123456'); await p.click('button[type=submit]'); await p.waitForSelector('#codigo-err:not([hidden])');
    check('AC9 AAL2: código errado: "Código incorreto. Confira e tente de novo.", sem repetir a troca de senha', await p.locator('#codigo-err').innerText() === 'Código incorreto. Confira e tente de novo.' && a.calls.putUser.length === 1, a.calls.putUser.length);
    a.verifyFn = () => VERIFY_OK; await p.fill('#codigo', '123 456'); await p.click('button[type=submit]'); await a.h1(H1_ENTRAR);
    const ch = a.calls.challenge[a.calls.challenge.length - 1]; const ve = a.calls.verify[a.calls.verify.length - 1];
    check('AC9 AAL2: código certo: desafio e verificação na sessão temporária e a troca é repetida 1 vez com a mesma senha (2 PUT no total)', a.calls.putUser.length === 2 && JSON.parse(a.calls.putUser[1].body).password === PWD && JSON.parse(ve.body).code === '123456' && /factors\/11111111-aaaa-bbbb-cccc-111111111111\/challenge/.test(ch.url), a.calls.putUser.length);
    check('AC9 AAL2: depois do sucesso vai a #/entrar com o aviso e sem sessão guardada', (await a.statusText()).includes(T_ALTERADA) && !(await stor(p)).local.includes(KEY_AUTH) && a.calls.token.length === 0);
    await a.close();
    const c = await open({ getUser: () => USER_MFA, putUser: () => AAL2 }); await c.irNova(); await c.salvar(); await c.h1(H1_CODIGO);
    await c.page.click('#invest button:has-text("Cancelar")'); await c.h1(H1_ENTRAR);
    check('AC9 AAL2: "Cancelar" leva a #/entrar, descarta tokens e senha, sem nova troca e sem aviso de sucesso', await c.hash() === '#/entrar' && c.calls.putUser.length === 1 && await temTokens(c.page) === false && await c.page.locator('#invest .iv-alert.ok').count() === 0);
    await c.close();
  });

  // ===== AC11 =====
  await section('AC11: todos os botões e links levam ao previsto, sem beco sem saída', async () => {
    const e = await open(); await e.go('#/entrar'); await e.h1(H1_ENTRAR);
    await e.page.click('#invest a:has-text("Esqueci minha senha")'); await e.h1(H1_REC);
    check('AC11 Entrar > "Esqueci minha senha" leva a #/recuperar', await e.hash() === '#/recuperar');
    await e.page.click('#invest .iv-links a:has-text("Voltar a entrar")'); await e.h1(H1_ENTRAR);
    check('AC11 Recuperar > "Voltar a entrar" leva a #/entrar', await e.hash() === '#/entrar');
    await e.page.goBack(); await e.h1(H1_REC);
    await e.page.click('#invest a:has-text("Termos e Privacidade")'); await e.page.waitForFunction(() => document.querySelector('#invest h1').textContent !== 'Recuperar senha');
    check('AC11 rodapé "Termos e Privacidade" leva a #/termos (1.8) com saída "Voltar" para #/recuperar (origem)', await e.hash() === '#/termos' && await e.page.locator('#invest .iv-links a').count() === 1 && await e.page.locator('#invest .iv-links a').innerText() === 'Voltar' && await e.page.locator('#invest .iv-links a').getAttribute('href') === '#/recuperar');
    await e.close();
    const v = await open(); await v.irVerifique();
    check('AC11 "Verifique seu e-mail": Reenviar, "Voltar a entrar" (#/entrar) e "Usar outro e-mail" presentes', await v.page.locator('#invest .iv-actions a:has-text("Voltar a entrar")').getAttribute('href') === '#/entrar' && await v.page.locator('#invest button:has-text("Usar outro e-mail")').count() === 1);
    await v.page.click('#invest button:has-text("Usar outro e-mail")'); await v.h1(H1_REC);
    check('AC11 "Usar outro e-mail" volta ao formulário vazio, com foco no h1', await v.page.locator('#email').inputValue() === '' && await focusedTag(v.page) === 'H1');
    await v.close();
    const w = await open(); await w.irVerifique(); await w.page.click('#invest .iv-actions a:has-text("Voltar a entrar")'); await w.h1(H1_ENTRAR);
    check('AC11 "Verifique seu e-mail" > "Voltar a entrar" leva a #/entrar', await w.hash() === '#/entrar');
    await w.close();
    const n = await open(); await n.irNova();
    await n.page.click('#invest .iv-links a:has-text("Voltar a entrar")'); await n.h1(H1_ENTRAR);
    check('AC11 Nova senha > "Voltar a entrar": descarta o token, vai a #/entrar, sem troca de senha e sem aviso', await n.hash() === '#/entrar' && await temTokens(n.page) === false && n.calls.putUser.length === 0 && await n.page.locator('#invest .iv-alert.ok').count() === 0);
    await n.page.goBack().catch(() => {}); await n.page.waitForTimeout(300);
    check('AC11 Voltar do navegador depois disso não reabre o formulário (o token não existe mais)', await n.page.locator('#senha').count() === 0, await n.hash());
    await n.close();
    const x = await open(); await x.irNova(); await x.setHash('#/recuperar'); await x.h1(H1_REC);
    check('AC11 sair da rota pelo endereço também descarta o token', await temTokens(x.page) === false);
    await x.close();
    const sb = await open({ getUser: () => ({ hang: true }) }); await sb.go('#' + frag('recovery')); await sb.h1('Verificando o link…');
    check('AC11 durante a verificação há saída "Voltar a entrar"', await sb.page.locator('#invest a:has-text("Voltar a entrar")').getAttribute('href') === '#/entrar');
    await sb.close();
  });

  // ===== AC12 =====
  await section('AC12: 320 a 2560 px sem corte, teclado, h1 com foco, contraste AA nos dois temas, alvos de 44 px, movimento reduzido (capturas em ' + SHOTS + ')', async () => {
    const estados = [
      ['recuperar', {}, async (x) => { await x.irRec(); }],
      ['recuperar-erro', {}, async (x) => { await x.irRec(); await x.page.click('button[type=submit]'); }],
      ['recuperar-email-longo', {}, async (x) => { await x.irRec(); await x.page.fill('#email', 'e'.repeat(120) + '@' + 'd'.repeat(72) + '.com.br'); await x.page.dispatchEvent('#email', 'input'); }],
      ['recuperar-erro-rede', { recover: () => ERRO500 }, async (x) => { await x.irRec(); await x.pedir(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['verifique', {}, async (x) => { await x.irVerifique(); }],
      ['verifique-liberado', { clock: 'run' }, async (x) => { await x.irVerifique(); await x.page.clock.fastForward(61000); await x.page.waitForSelector('.iv-alert.ok'); }],
      ['verifique-limite', { clock: 'run' }, async (x) => { await x.irVerifique(); for (let i = 0; i < 3; i++) { await x.page.clock.fastForward(61000); await x.page.locator('#invest .iv-actions button').first().click(); await x.page.waitForTimeout(150); } await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['nova-verificando', { getUser: () => ({ hang: true }) }, async (x) => { await x.go('#' + frag('recovery')); await x.h1('Verificando o link…'); }],
      ['nova-formulario', {}, async (x) => { await x.irNova(); }],
      ['nova-erros', {}, async (x) => { await x.irNova(); await x.page.click('button[type=submit]'); }],
      ['nova-mostrar', {}, async (x) => { await x.irNova(); await x.page.fill('#senha', 'abc'); await x.page.dispatchEvent('#senha', 'input'); await x.page.click('.iv-toggle >> nth=0'); }],
      ['nova-senha-igual', { putUser: () => IGUAL }, async (x) => { await x.irNova(); await x.salvar(); await x.page.waitForSelector('#senha-err:not([hidden])'); }],
      ['nova-erro-rede', { putUser: () => REDE }, async (x) => { await x.irNova(); await x.salvar(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['nova-erro-verificar', { getUser: () => REDE }, async (x) => { await x.go('#' + frag('recovery')); await x.h1('Não foi possível verificar o link'); }],
      ['nova-codigo', { getUser: () => USER_MFA, putUser: () => AAL2 }, async (x) => { await x.irNova(); await x.salvar(); await x.h1(H1_CODIGO); }],
      ['nova-codigo-errado', { getUser: () => USER_MFA, putUser: () => AAL2, verify: () => COD_ERRADO }, async (x) => { await x.irNova(); await x.salvar(); await x.h1(H1_CODIGO); await x.page.fill('#codigo', '123456'); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#codigo-err:not([hidden])'); }],
      ['nova-invalido', {}, async (x) => { await x.go('#/nova-senha'); await x.h1(H1_INVALIDO); }],
      ['entrar-aviso-ok', {}, async (x) => { await x.irNova(); await x.salvar(); await x.h1(H1_ENTRAR); }],
    ];
    const tit = new Set(); const titulosVistos = [];
    for (const w of WIDTHS) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ w, ...opts }); await fn(x);
        const m = await x.page.evaluate(MEDIR);
        const alvos = await x.page.evaluate(ALVOS);
        if (m.sw > m.vw || m.bad.length || alvos.length) check(`AC12 ${nome} @${w}: sem corte nem rolagem horizontal; alvos >= 44 px`, false, { sw: m.sw, vw: m.vw, bad: m.bad, alvos });
        else pass++;
        if (w === 320 || w === 1280 || w === 2560) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        if (w === 390) titulosVistos.push(await x.page.title());
        await x.close();
      }
      lines.push(`  ok    AC12 @${w}: ${estados.length} estados medidos (rolagem horizontal, elementos fora da borda, textos cortados, alvos de 44 px)`);
    }
    // alvos de 44 px e h1 com foco em cada tela
    for (const [nome, opts, fn] of estados) {
      const x = await open(opts); await fn(x);
      const ok = await x.page.evaluate(() => { const h = document.querySelector('#invest h1'); return !!h && document.querySelectorAll('#invest h1').length === 1; });
      check(`AC12 ${nome}: exatamente um h1, com título de documento terminado em "Lottus Invest"`, ok && /· Lottus Invest$/.test(await x.page.title()));
      await x.close();
    }
    // contraste AA nos dois temas
    for (const scheme of ['light', 'dark']) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC12 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        await x.close();
      }
    }
    // só teclado: recuperar
    const k = await open(); const p = k.page; await k.irRec();
    await p.keyboard.press('Tab'); const t1 = await focusedId(p); await p.keyboard.type(EMAIL);
    await p.keyboard.press('Tab'); const t2 = await p.evaluate(() => document.activeElement.textContent);
    check('AC12 só teclado em #/recuperar: Tab chega ao e-mail e depois ao botão "Enviar link", com foco visível', t1 === 'email' && t2 === 'Enviar link' && await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' || s.boxShadow !== 'none'; }));
    await p.keyboard.press('Enter'); await k.h1(H1_VERIFIQUE);
    check('AC12 só teclado: Enter no botão envia (1 chamada) e o h1 do novo estado recebe o foco', k.calls.recover.length === 1 && await focusedTag(p) === 'H1');
    const ordem = []; for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => document.activeElement.textContent)); }
    check('AC12 só teclado em "Verifique seu e-mail": Tab percorre Reenviar, Voltar a entrar, Usar outro e-mail e o rodapé', JSON.stringify(ordem.slice(0, 4)) === JSON.stringify(['Reenviar em 60 s', 'Voltar a entrar', 'Usar outro e-mail', 'Termos e Privacidade']), ordem);
    await k.close();
    // só teclado: nova senha
    const n = await open(); const q = n.page; await n.irNova();
    await q.keyboard.press('Tab'); await q.keyboard.type(PWD);
    await q.keyboard.press('Tab'); const g1 = await q.evaluate(() => document.activeElement.textContent); await q.keyboard.press('Enter'); // Mostrar
    const mostrou = await q.locator('#senha').getAttribute('type');
    await q.keyboard.press('Tab'); await q.keyboard.type(PWD);
    await q.keyboard.press('Tab'); await q.keyboard.press('Tab');
    const g2 = await q.evaluate(() => document.activeElement.textContent);
    await q.keyboard.press('Enter'); await n.h1(H1_ENTRAR);
    check('AC12 só teclado em #/nova-senha: senha, Mostrar (Enter revela), confirmação, Mostrar, "Salvar nova senha" (Enter envia, 1 chamada)', g1 === 'Ocultar' || g1 === 'Mostrar' ? mostrou === 'text' && g2 === 'Salvar nova senha' && n.calls.putUser.length === 1 : false, [g1, mostrou, g2, n.calls.putUser.length]);
    await n.close();
    // movimento reduzido
    const mo = await open({ reduced: true }); await mo.irRec();
    check('AC12 movimento reduzido: a preferência é respeitada e a página abre', await mo.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches) && await mo.page.locator('#email').count() === 1);
    const anim = await mo.page.evaluate(() => { const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } }); return css.some((r) => r.media && /prefers-reduced-motion/.test(r.media.mediaText)); });
    check('AC12 o CSS tem regra para prefers-reduced-motion', anim);
    await mo.close();
    // erros anunciados
    const e = await open(); await e.irRec(); await e.page.click('button[type=submit]');
    check('AC12 erro de campo em role=alert e foco no campo', await e.page.locator('#email-err[role=alert]:not([hidden])').count() === 1 && await focusedId(e.page) === 'email');
    await e.close();
    check('AC12 títulos únicos por tela no estado de 390 px', new Set(titulosVistos).size >= 8, [...new Set(titulosVistos)]);
  });

  // ===== AC13 =====
  await section('AC13: CSP, orçamento de JS, versão de cache, pré-carga, regressão e nada fora de apps/invest e scripts/invest-local', async () => {
    const d = await open(); const resp = await d.page.goto(ORIGIN + '/#/recuperar'); await d.page.waitForSelector('#invest h1');
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC13 CSP estrita (sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC13 sem violação de CSP, erro de console ou de JS', d.errors.length === 0, d.errors);
    await d.close();
    check('AC13 JS inicial comprimido (gzip) <= 200 KB', jsGz && jsGz.total <= 200 * 1024, jsGz && jsGz.total);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check(`AC13 versão de cache única (?v=${V}) em index.html, CSS e todos os imports`, versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('AC13 index.html pré-carrega todos os módulos (inclui views/recuperar.js, views/nova-senha.js e lib/recuperacao.js)', real.every((f) => preload.includes(f)) && ['js/views/recuperar.js', 'js/views/nova-senha.js', 'js/lib/recuperacao.js'].every((f) => preload.includes(f)), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC13 detectSessionInUrl: false em todos os clientes; nenhum innerHTML, eval, console.* nem script inline', (fonte.match(/detectSessionInUrl: false/g) || []).length >= 3 && !/detectSessionInUrl: true/.test(fonte) && !/innerHTML|\beval\(|new Function|console\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)/.test(html));
    check('AC13 os tokens do link nunca são gravados em storage no código (recuperacao.js sem localStorage/sessionStorage) e a sessão temporária é persistSession:false', !/localStorage|sessionStorage|document\.cookie/.test(fs.readFileSync(path.join(ROOT, 'js/lib/recuperacao.js'), 'utf8')) && /storageKey: 'lottus\.invest\.recup'/.test(fonte) && /persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lottus\.invest\.recup'/.test(fonte));
    check('AC13 rotas #/recuperar e #/nova-senha deixam de ser "em breve"', !/'#\/recuperar': 'Recuperar|'#\/nova-senha': 'Nova senha/.test(fs.readFileSync(path.join(ROOT, 'js/views/em-breve.js'), 'utf8')) && /'#\/recuperar': \{ view: 'recuperar'/.test(fs.readFileSync(path.join(ROOT, 'js/lib/router.js'), 'utf8')));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/)/.test(f));
      check('AC13 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
      check('AC13 nenhuma migração alterada', !status.split('\n').some((l) => /supabase\/migrations/.test(l)));
    }
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; senha só no corpo do updateUser; nada saiu da máquina', async () => {
    const segredos = [PWD, ACC1, ACC2, SEG_REFRESH];
    check('nenhuma mensagem de console contém senha, tokens ou e-mail', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL)), everyConsole.filter((c) => segredos.some((s) => c.includes(s))));
    check('nenhuma URL de requisição contém senha ou tokens (o Auth os recebe só em cabeçalho/corpo)', !everyUrl.some((u) => segredos.some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer contém segredo', !everyReferer.some((r) => segredos.some((s) => r.includes(s))));
    check('a senha só vai no corpo do PUT /auth/v1/user', everyPost.filter((r) => r.post.includes(PWD)).every((r) => r.method === 'PUT' && r.url.includes('/auth/v1/user')));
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
