#!/usr/bin/env node
// Teste de navegador da seção Invest 1.6 (Conta e sair), AC1 a AC12.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (GET /auth/v1/user, POST /auth/v1/factors, /factors/*/challenge e verify, DELETE /factors/*, POST /auth/v1/logout?scope=, /auth/v1/recover,
//  /auth/v1/token e a RPC invest_me). Nenhuma requisição sai da máquina; nada toca produção. O relógio do Playwright (page.clock) evita esperar 60 s e 1 hora.
// Capturas por largura vão para uma pasta temporária fora do repositório.
// Uso: node scripts/invest-local/conta.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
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
const KEY_TOKEN = 'lottus.invest.convite';
const KEY_ACEITE = 'lottus.invest.aceite';
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const EMAIL = 'maria.exemplo@exemplo.com.br';
const NOME = 'Maria Exemplo';
const FUNDO = 'Fundo Exemplo I';
const UID = '33333333-3333-3333-3333-333333333333';
const FATOR = '11111111-aaaa-bbbb-cccc-111111111111';
const SEG_CHAVE = 'JBSWY3DPEHPK3PXPSEGREDO7788';
const SEG_REFRESH = 'REFRESH-SEGREDO-CONTA-5544';
const COD_OK = '123456';
const TOKEN_CONVITE = 'iv_' + 'ab12'.repeat(12);
const QR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><path d="M10 10h30v30H10zM60 10h30v30H60zM10 60h30v30H10z" fill="#000"/></svg>';

const H1_CONTA = 'Minha conta';
const H1_ENTRAR = 'Entrar';
const H1_SOON = 'Painel'; /* #/painel é o Painel real desde a 2.4 (antes: "em breve") */
const T_REDE = 'Não foi possível concluir agora. Verifique sua conexão.';
const T_GERAL = 'Não foi possível concluir agora. Tente de novo.';
const T_SERVIDOR = 'O serviço está com problema agora. Tente de novo em instantes.';
const T_LIMITE = 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
const T_LIM_HORA = 'Você atingiu o limite de reenvios. Tente em 1 hora.';
const T_LEITURA = 'Não foi possível carregar agora.';
const T_SESSAO = 'Sua sessão terminou. Entre de novo para continuar.';
const T_GLOBAL = 'Você saiu de todos os dispositivos.';
const T_LINK = `Enviamos um link para ${EMAIL}. Ele vale por tempo limitado.`;
const T_ATIVADA = 'Verificação em duas etapas ativada.';
const T_DESATIVADA = 'Verificação em duas etapas desativada.';
const T_ERRADO = 'Código incorreto. Confira e tente de novo.';
const BTN_ATIVAR = 'Ativar verificação em duas etapas';
const BTN_DESATIVAR = 'Desativar verificação em duas etapas';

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
// ---------- respostas simuladas do Auth e da RPC ----------
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (aal, n) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal, amr: [{ method: 'password', timestamp: 1 }], session_id: 'sess-' + (n || 1), exp: 4102444800, iat: 1 })}.assinatura-falsa-${n || 1}`;
const ACC1 = jwt('aal1', 1); const ACC2 = jwt('aal2', 2);
const fator = (id, status) => ({ id, friendly_name: 'App', factor_type: 'totp', status, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const user = (factors) => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], factors: factors && factors.length ? factors : undefined, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const sessao = (aal, factors, exp) => ({ access_token: aal === 'aal2' ? ACC2 : ACC1, refresh_token: SEG_REFRESH, expires_in: 3600, expires_at: exp || 4102444800, token_type: 'bearer', user: user(factors) });
const COD_ERRADO = { status: 400, json: { code: 400, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' } };
const LIMITE429 = { status: 429, json: { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' } };
const ERRO500 = { status: 500, json: { code: 500, error_code: 'unexpected_failure', msg: 'boom' } };
const AAL2 = { status: 401, json: { code: 401, error_code: 'insufficient_aal', msg: 'AAL2 session is required' } };
const REDE = { abort: true };
const OK_VAZIO = { json: {} };
const ME_OK = { json: { name: NOME, funds: [FUNDO], pending_legal: [] } };
const ACEITES_OK = [{ kind: 'privacy', version: 'p2', accepted_at: '2026-12-02T13:00:00Z' }, { kind: 'terms', version: 't1', accepted_at: '2026-12-01T13:30:00Z' }];
const ERRO_RPC = (msg, status = 400) => ({ status, json: { code: 'P0001', details: null, hint: null, message: msg } });

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal ('aal1' | 'aal2'), factors (lista inicial), semSessao, sessaoExpirada, clock, reduced, seed ({ local, session }),
//       me, getUser, enroll, verify, unenroll, logout, recover (funções (n, ...) => resposta)
async function open({ w = 390, h = 800, scheme = 'light', aal, factors = [], semSessao, sessaoExpirada, clock, reduced, seed, me, getUser, enroll, verify, unenroll, logout, recover, noLocal, legal, aceites } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, factors: factors.slice(), calls: { aceites: [], legal: [], me: [], getUser: [], enroll: [], challenge: [], verify: [], unenroll: [], logout: [], recover: [], token: [] }, errors: [], js: [], reqs: [], pages: [],
    meFn: me || (() => ME_OK), aceitesFn: aceites || (() => ({ json: ACEITES_OK })), legalFn: legal || (() => ({ json: [] })), getUserFn: getUser || null, enrollFn: enroll || null, verifyFn: verify || null, unenrollFn: unenroll || null, logoutFn: logout || (() => null), recoverFn: recover || (() => OK_VAZIO), aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  const sess = sessao(d.aalAtual, d.factors, sessaoExpirada ? 1 : undefined);
  if (!semSessao) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); for (const [k, v] of Object.entries(x.seed.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.seed.session || {})) sessionStorage.setItem(k, v); } }, { k: KEY_AUTH, v: JSON.stringify(sess), seed: seed || {} });
  else if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); for (const [k, v] of Object.entries(x.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.session || {})) sessionStorage.setItem(k, v); } }, seed);
  if (noLocal) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('bloqueado'); } }); });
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
  let seqFator = 0;
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const rec = { url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() };
    const body = () => { try { return JSON.parse(rec.body || '{}'); } catch (e) { return {}; } };
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') { d.calls.aceites.push(rec); return answer(route, d.aceitesFn(d.calls.aceites.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { d.calls.legal.push(rec); return answer(route, d.legalFn(d.calls.legal.length, rec)); } /* 1.8: quem está logado e abre #/termos consulta os pendentes; por padrão, nenhum */
    if (u.pathname === '/rest/v1/rpc/invest_painel') return answer(route, { json: { as_of: '2026-12-10', selected: null, funds: [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Exemplo' }], totals: [], positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } }); /* 2.4 a 2.7: #/painel deixou de ser "em breve"; as suítes da Parte 1 só precisam de um painel vazio válido */
    if (u.pathname === '/rest/v1/rpc/invest_me') { d.calls.me.push(rec); return answer(route, d.meFn(d.calls.me.length, rec)); }
    if (u.pathname === '/auth/v1/user' && req.method() === 'GET') { d.calls.getUser.push(rec); return answer(route, d.getUserFn ? d.getUserFn(d.calls.getUser.length) : { json: user(d.factors) }); }
    if (u.pathname === '/auth/v1/factors' && req.method() === 'POST') {
      d.calls.enroll.push(rec);
      if (d.enrollFn) { const r = d.enrollFn(d.calls.enroll.length, body()); if (r) return answer(route, r); }
      const id = 'f-novo-' + (++seqFator);
      d.factors.push(fator(id, 'unverified'));
      return answer(route, { json: { id, type: 'totp', friendly_name: body().friendly_name, totp: { qr_code: QR_SVG, secret: SEG_CHAVE, uri: 'otpauth://totp/Lottus?secret=' + SEG_CHAVE } } });
    }
    let m = /^\/auth\/v1\/factors\/([^/]+)\/challenge$/.exec(u.pathname);
    if (m) { d.calls.challenge.push(rec); return answer(route, { json: { id: 'ch-1', type: 'totp', expires_at: 4102444800 } }); }
    m = /^\/auth\/v1\/factors\/([^/]+)\/verify$/.exec(u.pathname);
    if (m) {
      d.calls.verify.push(rec);
      if (d.verifyFn) { const r = d.verifyFn(d.calls.verify.length, body(), m[1]); if (r) return answer(route, r); }
      if (body().code !== COD_OK) return answer(route, COD_ERRADO);
      d.factors = d.factors.map((f) => (f.id === m[1] ? { ...f, status: 'verified' } : f)); d.aalAtual = 'aal2';
      return answer(route, { json: sessao('aal2', d.factors) });
    }
    m = /^\/auth\/v1\/factors\/([^/]+)$/.exec(u.pathname);
    if (m && req.method() === 'DELETE') {
      d.calls.unenroll.push(rec);
      if (d.unenrollFn) { const r = d.unenrollFn(d.calls.unenroll.length, m[1]); if (r) return answer(route, r); }
      d.factors = d.factors.filter((f) => f.id !== m[1]);
      return answer(route, { json: { id: m[1] } });
    }
    if (u.pathname === '/auth/v1/logout') { rec.scope = u.searchParams.get('scope'); d.calls.logout.push(rec); const lr = d.logoutFn(d.calls.logout.length, rec); if (lr) return answer(route, lr); return route.fulfill({ status: 204, headers: cors }); }
    if (u.pathname === '/auth/v1/recover') { d.calls.recover.push(rec); return answer(route, d.recoverFn(d.calls.recover.length, body())); }
    if (u.pathname === '/auth/v1/token') { d.calls.token.push(rec); return answer(route, { status: 400, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' } }); }
    d.errors.push('chamada Supabase inesperada: ' + req.method() + ' ' + u.pathname); strayAll.push(req.url());
    return route.fulfill({ status: 404, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  await ctx.addInitScript(() => { window.__pwn = 0; });
  const wire = (page) => {
    page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
    page.on('console', (mm) => { everyConsole.push(mm.text()); if (mm.type() === 'error') d.errors.push('console: ' + mm.text()); });
    page.on('request', (r) => { const rq = { url: r.url(), post: r.postData() || '', referer: r.headers().referer || '', method: r.method() }; d.reqs.push(rq); everyUrl.push(rq.url); everyReferer.push(rq.referer); everyPost.push(rq); });
    page.on('response', (r) => { if (r.url().startsWith(ORIGIN) && /\.js(\?|$)/.test(r.url())) d.js.push(r.body().then((b) => [r.url(), b]).catch(() => null)); });
  };
  const page = await ctx.newPage();
  d.page = page; d.pages.push(page); wire(page);
  if (clock) await page.clock.install({ time: new Date('2026-12-09T10:00:00Z') });
  d.close = () => ctx.close();
  d.novaPagina = async () => { const p2 = await ctx.newPage(); wire(p2); d.pages.push(p2); return p2; };
  d.errosReais = () => d.errors.filter((x) => !IGNORA.test(x));
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.setHash = (hash, pg) => (pg || page).evaluate((x) => { location.hash = x; }, hash);
  d.h1 = (t, pg) => (pg || page).waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 6000, polling: 50 });
  d.text = (pg) => (pg || page).innerText('#invest');
  d.html = () => page.evaluate(() => document.getElementById('invest').innerHTML);
  d.hash = (pg) => (pg || page).evaluate(() => location.hash);
  d.alertText = () => page.locator('#invest [role=alert]:not([hidden])').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.statusText = () => page.locator('#invest [role=status]').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.sb = () => d.reqs.filter((r) => r.url.includes(SB_HOST));
  d.espera = async (fn, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(40); } return false; };
  /* abre a Conta já carregada: h1, e-mail e os dois blocos assíncronos prontos */
  d.irConta = async () => { await d.go('#/conta'); await d.h1(H1_CONTA); await d.pronto(); };
  d.pronto = () => page.waitForFunction(() => { const t = document.getElementById('invest').innerText; return !!document.querySelector('#invest .iv-sec') && (t.includes('Ativar verificação') || t.includes('Desativar verificação') || t.includes('Não foi possível carregar')) && !document.querySelector('#invest .spinner'); }, null, { timeout: 6000, polling: 50 });
  d.btn = (t) => page.locator(`#invest button:text-is("${t}"):visible`); /* o item "Sair" do menu do avatar fica oculto até abrir */
  d.modalBtn = (t) => page.locator(`.iv-modal button:text-is("${t}")`);
  return d;
}
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));
const focusedId = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const focusedTxt = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.textContent : ''));
const stor = (p) => p.evaluate(() => { const o = { local: '', session: '' }; for (const [k, s] of [['local', localStorage], ['session', sessionStorage]]) { try { for (let i = 0; i < s.length; i++) o[k] += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; } catch (e) { o[k] += '(bloqueado)'; } } return o; });
const allText = (p) => p.evaluate(() => document.documentElement.outerHTML + '|' + document.title + '|' + [...document.querySelectorAll('input,textarea')].map((i) => i.value).join('|') + '|' + document.body.innerText + '|' + location.href + '|' + document.cookie);
const estadoPerfil = (p) => p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getPerfil()), V);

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
    if (el.classList.contains('skip-link') || el.classList.contains('sr-only') || (el.classList.contains('nav-txt') && el.getBoundingClientRect().width <= 1)) continue; /* até 240 px o rótulo da sidenav é só para leitor de tela (recortado de propósito) */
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
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-conta-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;
  const AVISO = '#invest .iv-msg > .iv-alert';

  // ===== AC1 =====
  await section('AC1: sem sessão, #/conta vai a #/entrar', async () => {
    const d = await open({ semSessao: true }); const p = d.page;
    await d.go('#/conta'); await d.h1(H1_ENTRAR); await p.waitForTimeout(150);
    check('AC1 sem sessão guardada: vai a #/entrar, 0 requisições ao Supabase e sem aviso (nunca houve sessão)', await d.hash() === '#/entrar' && d.sb().length === 0 && await p.locator(AVISO).count() === 0, [await d.hash(), d.sb().length]);
    check('AC1 nenhuma parte da Conta chegou a aparecer', !(await d.html()).includes('Minha conta') && d.calls.me.length === 0);
    check('AC1 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    const e = await open({ sessaoExpirada: true }); await e.go('#/conta'); await e.h1(H1_ENTRAR); await e.page.waitForSelector(AVISO);
    check(`AC1 havia sessão (expirada, renovação recusada): #/entrar com o aviso "${T_SESSAO}" e a Conta nunca abre`, await e.hash() === '#/entrar' && await e.page.locator(AVISO).innerText() === T_SESSAO && e.calls.me.length === 0, [await e.hash()]);
    await e.close();
  });

  // ===== AC2 =====
  await section('AC2: identificação (e-mail da sessão, nome e fundos) e invest_me só quando falta o perfil', async () => {
    const d = await open(); const p = d.page;
    await d.go('#/conta'); await d.h1(H1_CONTA);
    check('AC2 h1 "Minha conta" com foco e título "Minha conta · Lottus Invest"', await focusedTag(p) === 'H1' && await p.title() === 'Minha conta · Lottus Invest', [await focusedTag(p), await p.title()]);
    await d.pronto();
    const t = await d.text();
    check(`AC2 "Você entrou como ${EMAIL}", nome e fundo vinculado`, t.includes(`Você entrou como ${EMAIL}`) && t.includes(`Nome: ${NOME}`) && t.includes(`Fundo vinculado: ${FUNDO}`), t);
    check('AC2 sem perfil em memória: exatamente 1 chamada invest_me, sem argumentos (nenhum id de usuário)', d.calls.me.length === 1 && (d.calls.me[0].body === '{}' || !d.calls.me[0].body), d.calls.me.map((c) => c.body));
    await p.reload(); await d.h1(H1_CONTA); await d.pronto();
    check('AC2 F5 (perfil some da memória): mais 1 chamada, total 2 (1 por carga)', d.calls.me.length === 2, d.calls.me.length);
    check('AC2 o perfil volta à memória depois da leitura', (await estadoPerfil(p) || {}).name === NOME);
    const s = await p.evaluate((k) => { const o = { local: '', session: '' }; for (const [n, st] of [['local', localStorage], ['session', sessionStorage]]) for (let i = 0; i < st.length; i++) if (st.key(i) !== k) o[n] += st.key(i) + '=' + st.getItem(st.key(i)) + ';'; return o; }, KEY_AUTH); /* a chave do Auth guarda a sessão do próprio Supabase (com o e-mail): fica de fora */
    check('AC2 nome, fundo e e-mail nunca em storage, URL ou título', !(s.local + s.session).includes(NOME) && !(s.local + s.session).includes(EMAIL) && !(s.local + s.session).includes(FUNDO) && !p.url().includes('maria') && !(await p.title()).includes(NOME), s);
    await d.close();

    // texto hostil vira texto
    const x = await open({ me: () => ({ json: { name: '<img src=x onerror="window.__pwn=1">', funds: ['<b>negrito</b>', '<script>window.__pwn=2</script>'], pending_legal: [] } }) });
    await x.irConta();
    check('AC2 nome e fundos hostis entram só por textContent (nada executa, nenhuma tag nova)', await x.page.evaluate(() => window.__pwn === 0) && await x.page.locator('#invest .iv-dados img, #invest .iv-dados b, #invest .iv-dados script').count() === 0 && (await x.text()).includes('<img src=x onerror="window.__pwn=1">'));
    await x.close();

    // perfil já em memória: nenhuma chamada
    const m = await open(); await m.go('#/painel'); await m.h1(H1_SOON);
    const meAntes = m.calls.me.length; /* (2.3) a guarda lê invest_me ao abrir #/painel; o que importa é que a Conta não leia de novo */
    await m.page.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((mod) => mod.setPerfil({ name: 'Maria Memória', funds: ['Fundo A', 'Fundo B'] })), V);
    await m.page.click('#invest .nav-btn:has-text("Conta")'); await m.h1(H1_CONTA); await m.pronto();
    const tm = await m.text();
    check('AC2 com perfil em memória (vindo do vínculo): mostra nome e "Fundos vinculados: Fundo A, Fundo B" e NÃO chama invest_me', tm.includes('Nome: Maria Memória') && tm.includes('Fundos vinculados: Fundo A, Fundo B') && m.calls.me.length === meAntes, [m.calls.me.length, meAntes, tm]);
    await m.close();

    // forbidden
    const f = await open({ me: () => ERRO_RPC('forbidden') }); await f.go('#/conta');
    await f.page.waitForFunction(() => location.hash === '#/sem-acesso', null, { timeout: 5000 });
    await f.page.waitForSelector('#invest button:text-is("Sair")', { timeout: 5000 }).catch(() => {}); /* a tela sem-acesso carrega por import dinâmico */
    check('AC2 forbidden de invest_me: vai a #/sem-acesso (1 chamada) e a tela tem saída "Sair"', await f.hash() === '#/sem-acesso' && f.calls.me.length === 1 && await f.page.locator('#invest button:text-is("Sair"):visible').count() === 1, [await f.hash(), f.calls.me.length]);
    await f.close();

    // 401
    const u = await open({ me: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await u.go('#/conta'); await u.h1(H1_ENTRAR); await u.page.waitForSelector(AVISO);
    check(`AC2 401 de invest_me: #/entrar com o aviso "${T_SESSAO}", signOut local (1 logout) e chave do Auth apagada`, await u.hash() === '#/entrar' && await u.page.locator(AVISO).innerText() === T_SESSAO && u.calls.logout.length === 1 && !(await stor(u.page)).local.includes(KEY_AUTH), [await u.hash(), u.calls.logout.length]);
    await u.close();

    // rede/500: o bloco mostra erro, o resto funciona, "Tentar de novo" refaz
    const r = await open({ me: (n) => (n === 1 ? ERRO500 : ME_OK) }); await r.go('#/conta'); await r.h1(H1_CONTA); await r.pronto();
    await r.page.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
    const al = await r.alertText();
    check(`AC2 falha do perfil: "${T_LEITURA}" com "Tentar de novo", o e-mail continua visível e os outros blocos seguem usáveis`, al.includes(T_LEITURA) && (await r.text()).includes(`Você entrou como ${EMAIL}`) && await r.btn('Trocar senha').count() === 1 && await r.btn('Sair').count() === 1, al);
    await r.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await r.page.waitForFunction(() => document.getElementById('invest').innerText.includes('Nome:'), null, { timeout: 4000 });
    check('AC2 "Tentar de novo" refaz a leitura (2 chamadas) e mostra o nome', r.calls.me.length === 2 && (await r.text()).includes(NOME), r.calls.me.length);
    await r.close();
  });

  // ===== AC3 =====
  await section('AC3: Trocar senha pede o link por e-mail (1 chamada), 60 s e 3 por hora, erros como na 1.5', async () => {
    const d = await open({ clock: true }); const p = d.page;
    await d.irConta();
    check('AC3 nenhum campo de senha (nem de outro tipo) na tela', await p.locator('#invest input').count() === 0);
    check('AC3 abrir a Conta não chama o recover', d.calls.recover.length === 0);
    const bb = await d.btn('Trocar senha').boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(400);
    const c = d.calls.recover[0];
    check('AC3 clique duplo = exatamente 1 resetPasswordForEmail, para o e-mail da sessão', d.calls.recover.length === 1 && JSON.parse(c.body).email === EMAIL, d.calls.recover.length);
    check('AC3 redirectTo = origem + /#/nova-senha', new URL(c.url).searchParams.get('redirect_to') === ORIGIN + '/#/nova-senha', c.url.replace(ORIGIN, ''));
    check(`AC3 confirmação "${T_LINK}" (role=status)`, await d.statusText() === T_LINK, await d.statusText());
    const btn = p.locator('#invest .iv-actions button').first();
    check('AC3 depois do envio: "Reenviar em 60 s", aria-disabled, sem aria-live por segundo', await btn.innerText() === 'Reenviar em 60 s' && await btn.getAttribute('aria-disabled') === 'true' && await p.locator('#invest [aria-live]').count() === 0, await btn.innerText());
    await btn.click({ force: true }); await p.waitForTimeout(150);
    check('AC3 clique durante a espera não chama o Auth', d.calls.recover.length === 1);
    await p.clock.fastForward(61000);
    check('AC3 aos 60 s libera ("Reenviar e-mail") com anúncio único', await btn.innerText() === 'Reenviar e-mail' && await d.statusText() === 'Você já pode reenviar o e-mail.', [await btn.innerText(), await d.statusText()]);
    await btn.click(); await p.waitForTimeout(300);
    check('AC3 2º pedido depois de 60 s: chama o Auth (total 2)', d.calls.recover.length === 2, d.calls.recover.length);
    await p.clock.fastForward(61000); await btn.click(); await p.waitForTimeout(300);
    check('AC3 3º pedido da hora: chama o Auth (total 3)', d.calls.recover.length === 3);
    await p.clock.fastForward(61000); await btn.click(); await p.waitForTimeout(300);
    check(`AC3 4º na hora: "${T_LIM_HORA}" (role=alert) e nenhuma chamada nova`, d.calls.recover.length === 3 && await d.alertText() === T_LIM_HORA, [d.calls.recover.length, await d.alertText()]);
    check('AC3 contador na chave de recuperação (3 horários, sem e-mail); o contador de confirmação não é tocado', JSON.parse(await p.evaluate((k) => localStorage.getItem(k), KEY_REC)).length === 3 && await p.evaluate((k) => localStorage.getItem(k), KEY_REENVIO) === null && !(await p.evaluate((k) => localStorage.getItem(k), KEY_REC)).includes('maria'));
    await p.clock.fastForward(3600000); await btn.click(); await p.waitForTimeout(300);
    check('AC3 passada 1 hora, volta a funcionar', d.calls.recover.length === 4, d.calls.recover.length);
    check('AC3 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();

    // pedido recente (outra tela, 10 s atrás) já vale a espera
    const rec = await open({ clock: true, seed: { local: { [KEY_REC]: JSON.stringify([new Date('2026-12-09T09:59:50Z').getTime()]) } } }); await rec.irConta();
    const tx = await rec.page.locator('#invest .iv-actions button').first().innerText();
    check('AC3 um pedido de 10 s atrás (feito em #/recuperar) já conta: "Reenviar em N s"', /^Reenviar em (4\d|50) s$/.test(tx) && await rec.page.locator('#invest .iv-actions button').first().getAttribute('aria-disabled') === 'true', tx);
    await rec.close();

    for (const [nome, resp, texto, retry] of [['429', LIMITE429, T_LIMITE, false], ['queda de rede', REDE, T_REDE, true], ['500', ERRO500, T_SERVIDOR, true], ['erro genérico', { status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'x' } }, T_GERAL, false]]) {
      const x = await open({ clock: true, recover: () => resp }); await x.irConta();
      await x.btn('Trocar senha').click(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *');
      const a = await x.alertText();
      check(`AC3 ${nome}: "${texto}" em role=alert${retry ? ' com "Tentar de novo"' : ' sem "Tentar de novo"'}`, a.startsWith(texto) && a.includes('Tentar de novo') === retry, a);
      const guardado = await x.page.evaluate((k) => localStorage.getItem(k), KEY_REC);
      check(`AC3 ${nome}: ${retry ? 'não consome tentativa' : 'consome tentativa'}`, retry ? guardado === null : JSON.parse(guardado).length === 1, guardado);
      if (retry) {
        x.recoverFn = () => OK_VAZIO; await x.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await x.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_LINK, { timeout: 4000 });
        check(`AC3 ${nome}: "Tentar de novo" conclui (2 chamadas, 1 consumida)`, x.calls.recover.length === 2 && JSON.parse(await x.page.evaluate((k) => localStorage.getItem(k), KEY_REC)).length === 1);
      }
      await x.close();
    }
  });

  // ===== AC4 =====
  await section('AC4: Sair com confirmação (modal acessível), cancelar mantém a sessão, confirmar limpa tudo', async () => {
    const seed = { local: { [KEY_REENVIO]: JSON.stringify([Date.now()]), [KEY_REC]: JSON.stringify([Date.now()]), 'lottus.invest.sobra': 'x', 'outra.chave': 'ficar' }, session: { [KEY_TOKEN]: TOKEN_CONVITE, [KEY_ACEITE]: JSON.stringify({ terms: 'v1', privacy: 'v1', at: '2026-12-09T10:00:00Z' }), 'lottus.invest.outra': 'y' } };
    const d = await open({ seed }); const p = d.page;
    await d.go('#/painel'); await d.h1(H1_SOON); await p.click('#invest .nav-btn:has-text("Conta")'); await d.h1(H1_CONTA); await d.pronto();
    await d.btn('Sair').click();
    const dlg = p.locator('.iv-modal');
    const info = await p.evaluate(() => { const m = document.querySelector('.iv-modal'); const t = document.getElementById(m.getAttribute('aria-labelledby')); const ds = document.getElementById(m.getAttribute('aria-describedby')); return { role: m.getAttribute('role'), am: m.getAttribute('aria-modal'), t: t && t.textContent, d: ds && ds.textContent, inert: document.querySelector('#invest .iv-page').hasAttribute('inert'), foco: document.activeElement.textContent }; });
    check('AC4 modal: role=dialog, aria-modal=true, aria-labelledby "Sair da conta?", aria-describedby com o aviso', info.role === 'dialog' && info.am === 'true' && info.t === 'Sair da conta?' && info.d === 'Você precisará entrar de novo para ver seus investimentos.', info);
    check('AC4 modal: foco inicial em "Cancelar" e a página de trás fica inerte', info.foco === 'Cancelar' && info.inert, info);
    const dentro = []; for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); dentro.push(await p.evaluate(() => !!document.activeElement.closest('.iv-modal') && document.activeElement.textContent)); }
    check('AC4 foco preso: 5 Tab seguidos ficam em "Sair"/"Cancelar" dentro do modal', JSON.stringify(dentro) === JSON.stringify(['Sair', 'Cancelar', 'Sair', 'Cancelar', 'Sair']), dentro);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab');
    check('AC4 Shift+Tab também fica preso (volta por dentro)', await p.evaluate(() => !!document.activeElement.closest('.iv-modal')));
    await p.keyboard.press('Escape');
    check('AC4 Esc fecha o modal, a sessão continua e o foco volta ao botão "Sair"', await dlg.count() === 0 && await focusedTxt(p) === 'Sair' && (await stor(p)).local.includes(KEY_AUTH) && d.calls.logout.length === 0 && await d.hash() === '#/conta' && !(await p.evaluate(() => document.querySelector('#invest .iv-page').hasAttribute('inert'))), [await focusedTxt(p), d.calls.logout.length]);
    await d.btn('Sair').click(); await d.modalBtn('Cancelar').click();
    check('AC4 Cancelar fecha, mantém a sessão (0 logout, chave no storage) e devolve o foco', await dlg.count() === 0 && await focusedTxt(p) === 'Sair' && d.calls.logout.length === 0 && (await stor(p)).local.includes(KEY_AUTH));
    await d.btn('Sair').click(); await p.mouse.click(4, 4);
    check('AC4 clique fora do modal também cancela', await dlg.count() === 0 && d.calls.logout.length === 0);
    await d.btn('Sair').click(); await d.modalBtn('Sair').click(); await d.h1(H1_ENTRAR);
    const s = await stor(p);
    check('AC4 confirmar: 1 logout com scope=local, #/entrar', d.calls.logout.length === 1 && d.calls.logout[0].scope === 'local' && await d.hash() === '#/entrar', [d.calls.logout.length, d.calls.logout[0] && d.calls.logout[0].scope]);
    check('AC4 limpa a chave do Auth, o token do convite, o aceite e os storages do Invest', !s.local.includes(KEY_AUTH) && !s.session.includes(KEY_TOKEN) && !s.session.includes(KEY_ACEITE) && !s.local.includes('lottus.invest.sobra') && !s.session.includes('lottus.invest.outra'), s);
    check('AC4 mantém os contadores de reenvio e o que não é do Invest', s.local.includes(KEY_REENVIO + '=') && s.local.includes(KEY_REC + '=') && s.local.includes('outra.chave=ficar'), s);
    const mem = await p.evaluate((v) => Promise.all([import('/js/lib/estado.js?v=' + v), import('/js/lib/token.js?v=' + v), import('/js/lib/aceite.js?v=' + v)]).then(([e, t, a]) => [e.getPerfil(), t.getToken(), a.getAceite()]), V);
    check('AC4 limpa também a memória: perfil, token do convite e aceite', JSON.stringify(mem) === '[null,null,null]', mem);
    await p.goBack(); await p.waitForTimeout(300);
    check('AC4 Voltar não reabre área privada: continua em #/entrar, sem Conta nem Painel', await d.hash() === '#/entrar' && !(await d.html()).includes('Minha conta') && !(await d.html()).includes('ainda não está disponível'), await d.hash());
    check('AC4 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();

    for (const [nome, lg] of [['Auth fora do ar (rede)', () => REDE], ['Auth com erro 500', () => ERRO500]]) {
      const x = await open({ logout: lg, seed }); await x.irConta();
      await x.btn('Sair').click(); await x.modalBtn('Sair').click(); await x.h1(H1_ENTRAR);
      const sx = await stor(x.page);
      check(`AC4 signOut falha (${nome}): sai mesmo assim, limpa tudo e vai a #/entrar`, await x.hash() === '#/entrar' && !sx.local.includes(KEY_AUTH) && !sx.session.includes(KEY_TOKEN) && !sx.session.includes(KEY_ACEITE) && sx.local.includes(KEY_REENVIO + '='), sx);
      await x.close();
    }
  });

  // ===== AC5 =====
  await section('AC5: Sair de todos os dispositivos (scope global); falha mantém a sessão', async () => {
    const d = await open(); const p = d.page; await d.irConta();
    await d.btn('Sair de todos os dispositivos').click();
    check('AC5 modal "Sair de todos os dispositivos?" com foco em "Cancelar"', await p.locator('.iv-modal h2').innerText() === 'Sair de todos os dispositivos?' && await focusedTxt(p) === 'Cancelar');
    await p.keyboard.press('Escape');
    check('AC5 Esc cancela: 0 logout, foco volta ao gatilho', d.calls.logout.length === 0 && await focusedTxt(p) === 'Sair de todos os dispositivos');
    await d.btn('Sair de todos os dispositivos').click(); await d.modalBtn('Sair de todos').click(); await d.h1(H1_ENTRAR); await p.waitForSelector(AVISO);
    check('AC5 confirmar: 1 logout com scope=global, chave do Auth apagada e #/entrar', d.calls.logout.length === 1 && d.calls.logout[0].scope === 'global' && !(await stor(p)).local.includes(KEY_AUTH) && await d.hash() === '#/entrar', [d.calls.logout.map((x) => x.scope)]);
    check(`AC5 aviso final "${T_GLOBAL}" em #/entrar`, await p.locator(AVISO).innerText() === T_GLOBAL, await p.locator(AVISO).innerText());
    check('AC5 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();

    for (const [nome, lg, texto] of [['queda de rede', () => REDE, T_REDE], ['erro 500', () => ERRO500, T_SERVIDOR]]) { /* 1.7 (B1): 5xx do logout global mostra o texto de servidor, não o de conexão */
      const x = await open({ logout: (n) => (n === 1 ? lg() : null) }); const q = x.page; await x.irConta();
      await x.btn('Sair de todos os dispositivos').click(); await x.modalBtn('Sair de todos').click();
      await q.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
      check(`AC5 falha (${nome}): mostra erro com "Tentar de novo", mantém a sessão (chave no storage, #/conta) e fecha o modal`, (await x.alertText()).startsWith(texto) && (await stor(q)).local.includes(KEY_AUTH) && await x.hash() === '#/conta' && await q.locator('.iv-modal').count() === 0 && x.calls.logout.length === 1 && x.calls.logout[0].scope === 'global', [await x.alertText(), await x.hash()]);
      check(`AC5 falha (${nome}): a Conta continua usável (Sair abre o modal)`, await (async () => { await x.btn('Sair').click(); const ok = await q.locator('.iv-modal').count() === 1; await q.keyboard.press('Escape'); return ok; })());
      await q.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await x.h1(H1_ENTRAR); await q.waitForSelector(AVISO);
      check(`AC5 falha (${nome}): "Tentar de novo" repete a saída global (2 chamadas, scope=global) e vai a #/entrar com o aviso`, x.calls.logout.length === 2 && x.calls.logout[1].scope === 'global' && await q.locator(AVISO).innerText() === T_GLOBAL && !(await stor(q)).local.includes(KEY_AUTH), x.calls.logout.length);
      await x.close();
    }
    // 401 do Auth no logout global = sessão já inválida: sai
    const u = await open({ logout: () => ({ status: 401, json: { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' } }) }); await u.irConta();
    await u.btn('Sair de todos os dispositivos').click(); await u.modalBtn('Sair de todos').click(); await u.h1(H1_ENTRAR);
    check('AC5 401 no logout global (sessão já inválida): conclui a saída em #/entrar', await u.hash() === '#/entrar' && !(await stor(u.page)).local.includes(KEY_AUTH));
    await u.close();
  });

  // ===== AC6 =====
  await section('AC6: ativar a verificação em duas etapas (TOTP): chave visível, 6 dígitos, cancelar remove o fator', async () => {
    const d = await open(); const p = d.page; await d.irConta();
    check('AC6 sem fator: texto "Opcional…" e botão "Ativar verificação em duas etapas"', await d.btn(BTN_ATIVAR).count() === 1 && (await d.text()).includes('Opcional.'));
    check('AC6 abrir a Conta lê os fatores (GET /user) e não inscreve nada', d.calls.enroll.length === 0 && d.calls.getUser.length >= 1);
    await d.btn(BTN_ATIVAR).click(); await p.waitForSelector('#mfa-chave');
    check('AC6 1 enroll (factor_type totp); a chave aparece na tela (textContent) com rótulo', d.calls.enroll.length === 1 && JSON.parse(d.calls.enroll[0].body).factor_type === 'totp' && await p.locator('#mfa-chave').innerText() === SEG_CHAVE && (await d.text()).includes('Chave para digitar no aplicativo'), d.calls.enroll.length);
    const qr = await p.evaluate(() => { const i = document.querySelector('#invest img.iv-qr'); return i ? { src: i.getAttribute('src').slice(0, 40), ok: i.complete && i.naturalWidth > 0, alt: i.alt } : null; });
    check('AC6 QR em <img> data:image/svg+xml carregado pela CSP atual (img-src já tinha data:; sem afrouxar script-src)', !!qr && qr.src.startsWith('data:image/svg+xml') && qr.ok && qr.alt.length > 5, qr);
    check('AC6 foco no campo do código; h1 e títulos únicos; sem erro de CSP/console', await focusedId(p) === 'mfa-cod' && d.errors.length === 0, [await focusedId(p), d.errors]);
    // validação
    await p.fill('#mfa-cod', '12'); await p.click('button[type=submit]');
    check('AC6 código curto: "Digite o código de 6 dígitos." no campo (role=alert), nenhuma chamada de verificação', await p.locator('#mfa-cod-err').innerText() === 'Digite o código de 6 dígitos.' && await p.locator('#mfa-cod-err').getAttribute('role') === 'alert' && d.calls.verify.length === 0);
    await p.fill('#mfa-cod', '12a 3456'); await p.dispatchEvent('#mfa-cod', 'input');
    check('AC6 o campo aceita só dígitos (limpa letras e espaços, máximo 6)', await p.locator('#mfa-cod').inputValue() === '123456');
    // errado
    await p.fill('#mfa-cod', '000000'); await p.click('button[type=submit]'); await p.waitForSelector('#mfa-cod-err:not([hidden])');
    check(`AC6 código errado: "${T_ERRADO}" no campo, campo limpo, foco nele, fator não removido`, (await p.locator('#mfa-cod-err').innerText()).startsWith(T_ERRADO) && await p.locator('#mfa-cod').inputValue() === '' && await focusedId(p) === 'mfa-cod' && d.calls.unenroll.length === 0 && d.calls.challenge.length === 1 && d.calls.verify.length === 1);
    for (let i = 0; i < 2; i++) { await p.fill('#mfa-cod', '000000'); await p.click('button[type=submit]'); await p.waitForTimeout(250); }
    check('AC6 a partir da 3ª tentativa a mensagem sugere conferir o horário do celular (só UX, sem bloquear)', (await p.locator('#mfa-cod-err').innerText()).includes('horário do celular') && d.calls.verify.length === 3, await p.locator('#mfa-cod-err').innerText());
    // queda de rede no verify: mantém o código
    d.verifyFn = (n) => (n === 4 ? REDE : null);
    await p.fill('#mfa-cod', COD_OK); await p.click('button[type=submit]'); await p.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
    check('AC6 queda de rede ao verificar: erro com "Tentar de novo" e o código digitado é mantido', (await d.alertText()).includes(T_REDE) && await p.locator('#mfa-cod').inputValue() === COD_OK, await d.alertText());
    await p.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await p.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ATIVADA, { timeout: 4000 });
    check(`AC6 sucesso: "${T_ATIVADA}" (role=status), challenge + verify com o fator e o código, botão "Desativar…" com foco`, await d.statusText() === T_ATIVADA && d.calls.verify.at(-1).body.includes(COD_OK) && /\/factors\/f-novo-1\/verify$/.test(d.calls.verify.at(-1).url) && await d.btn(BTN_DESATIVAR).count() === 1 && await focusedTxt(p) === BTN_DESATIVAR, [await d.statusText(), await focusedTxt(p)]);
    check('AC6 depois de ativar a chave some da tela (DOM) e o campo do código também', !(await allText(p)).includes(SEG_CHAVE) && await p.locator('#mfa-chave, #mfa-cod, img.iv-qr').count() === 0);
    check('AC6 nenhum unenroll no caminho de sucesso', d.calls.unenroll.length === 0);
    const s = await stor(p);
    check('AC6 a chave nunca vai a storage, URL, título nem corpo de requisição', !(s.local + s.session).includes(SEG_CHAVE) && !p.url().includes(SEG_CHAVE) && !d.reqs.some((r) => r.post.includes(SEG_CHAVE) || r.url.includes(SEG_CHAVE)), s);
    // F5: o estado vem do Auth
    await p.reload(); await d.h1(H1_CONTA); await d.pronto();
    check('AC6 depois de F5 o estado "ativa" vem de mfa.listFactors (só o TOTP verificado conta)', await d.btn(BTN_DESATIVAR).count() === 1 && await d.btn(BTN_ATIVAR).count() === 0);
    await d.close();

    // cancelar no meio
    const c = await open(); const q = c.page; await c.irConta();
    await c.btn(BTN_ATIVAR).click(); await q.waitForSelector('#mfa-chave'); await q.fill('#mfa-cod', '12');
    await q.click('#invest button:text-is("Cancelar")'); await q.waitForSelector('#invest button:text-is("' + BTN_ATIVAR + '")');
    check('AC6 cancelar no meio: 1 unenroll do fator NÃO verificado, volta ao botão "Ativar…" com foco, chave some do DOM', c.calls.unenroll.length === 1 && /\/factors\/f-novo-1$/.test(c.calls.unenroll[0].url) && c.calls.unenroll[0].method === 'DELETE' && await focusedTxt(q) === BTN_ATIVAR && !(await allText(q)).includes(SEG_CHAVE), [c.calls.unenroll.length, await focusedTxt(q)]);
    // sair da tela no meio
    await c.btn(BTN_ATIVAR).click(); await q.waitForSelector('#mfa-chave');
    await c.setHash('#/painel'); await c.h1(H1_SOON); await c.espera(() => c.calls.unenroll.length >= 2);
    check('AC6 sair da tela com a chave à mostra: remove o fator não verificado (2º unenroll) e a chave não fica na página', c.calls.unenroll.length === 2 && /\/factors\/f-novo-2$/.test(c.calls.unenroll[1].url) && !(await allText(q)).includes(SEG_CHAVE), c.calls.unenroll.length);
    // Sair (da conta) com a chave à mostra
    await q.click('#invest .nav-btn:has-text("Conta")'); await c.h1(H1_CONTA); await c.pronto();
    await c.btn(BTN_ATIVAR).click(); await q.waitForSelector('#mfa-chave');
    await c.btn('Sair').click(); await c.modalBtn('Sair').click(); await c.h1(H1_ENTRAR);
    check('AC6 "Sair" com a inscrição aberta: o fator pendente é removido antes de sair (3º unenroll, depois 1 logout)', c.calls.unenroll.length === 3 && c.calls.logout.length === 1, [c.calls.unenroll.length, c.calls.logout.length]);
    await c.close();

    // sobras de inscrições antigas
    const o = await open({ factors: [fator('f-velho', 'unverified')], aal: 'aal1' }); await o.irConta();
    await o.btn(BTN_ATIVAR).click(); await o.page.waitForSelector('#mfa-chave');
    check('AC6 sobra não verificada de antes é removida (DELETE f-velho) ANTES do novo enroll', o.calls.unenroll.length === 1 && /f-velho$/.test(o.calls.unenroll[0].url) && o.calls.enroll.length === 1 && o.reqs.findIndex((r) => r.url.endsWith('/factors/f-velho')) < o.reqs.findIndex((r) => r.method === 'POST' && r.url.endsWith('/auth/v1/factors')));
    await o.close();

    // erros do enroll
    for (const [nome, resp, texto, retry] of [['429', LIMITE429, T_LIMITE, false], ['queda de rede', REDE, T_REDE, true], ['500', ERRO500, T_REDE, true], ['erro 400', { status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'x' } }, T_GERAL, false]]) {
      const x = await open({ enroll: (n) => (n === 1 ? resp : null) }); await x.irConta(); await x.btn(BTN_ATIVAR).click(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *');
      const a = await x.alertText();
      check(`AC6 enroll com ${nome}: "${texto}" (role=alert)${retry ? ' e "Tentar de novo"' : ''}, nenhuma chave na tela`, a.startsWith(texto) && a.includes('Tentar de novo') === retry && await x.page.locator('#mfa-chave').count() === 0, a);
      if (retry) { await x.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await x.page.waitForSelector('#mfa-chave'); check(`AC6 enroll com ${nome}: "Tentar de novo" inscreve`, x.calls.enroll.length === 2); }
      await x.close();
    }
    // QR hostil ou ausente: só a chave
    for (const [nome, qrc] of [['HTML em vez de SVG', '<img src=x onerror="window.__pwn=1">'], ['sem QR', '']]) {
      const x = await open({ enroll: (n) => { const id = 'f-q-' + n; x.factors.push(fator(id, 'unverified')); return { json: { id, type: 'totp', totp: { qr_code: qrc, secret: SEG_CHAVE, uri: '' } } }; } });
      await x.irConta(); await x.btn(BTN_ATIVAR).click(); await x.page.waitForSelector('#mfa-chave');
      check(`AC6 QR ${nome}: nenhuma imagem, só a chave (e o texto pede para digitá-la), nada executa`, await x.page.locator('#invest img.iv-qr').count() === 0 && await x.page.evaluate(() => window.__pwn === 0) && (await x.text()).includes('digitando a chave'), await x.text());
      await x.close();
    }
  });

  // ===== AC7 =====
  await section('AC7: desativar exige o código atual (aal2) e confirmação; código errado não remove', async () => {
    const d = await open({ factors: [fator(FATOR, 'verified')] }); const p = d.page; await d.irConta();
    check('AC7 com fator verificado: "Ativada…" e botão "Desativar verificação em duas etapas"; nenhum enroll', (await d.text()).includes('Ativada.') && await d.btn(BTN_DESATIVAR).count() === 1 && d.calls.enroll.length === 0);
    await d.btn(BTN_DESATIVAR).click(); await p.waitForSelector('#mfa-cod-off');
    check('AC7 abre o campo do código atual (foco nele) e nenhuma chamada ainda; nada é removido ao abrir', await focusedId(p) === 'mfa-cod-off' && d.calls.unenroll.length === 0 && d.calls.verify.length === 0);
    await p.click('button[type=submit]');
    check('AC7 vazio: "Digite o código de 6 dígitos." e nenhuma chamada', await p.locator('#mfa-cod-off-err').innerText() === 'Digite o código de 6 dígitos.' && d.calls.verify.length === 0 && d.calls.unenroll.length === 0);
    await p.fill('#mfa-cod-off', '000000'); await p.click('button[type=submit]'); await p.waitForSelector('#mfa-cod-off-err:not([hidden])');
    check(`AC7 código errado: "${T_ERRADO}" no campo e NADA removido (0 unenroll), fator continua`, (await p.locator('#mfa-cod-off-err').innerText()).startsWith(T_ERRADO) && d.calls.unenroll.length === 0 && d.factors.length === 1 && d.calls.verify.length === 1);
    // aal2 insuficiente no DELETE
    d.unenrollFn = (n) => (n === 1 ? AAL2 : null);
    await p.fill('#mfa-cod-off', COD_OK); await p.click('button[type=submit]'); await p.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC7 o Auth recusa a remoção por aal2: erro "${T_GERAL}", nada removido, o formulário continua`, (await d.alertText()).includes(T_GERAL) && d.factors.length === 1 && await p.locator('#mfa-cod-off').count() === 1, await d.alertText());
    await p.fill('#mfa-cod-off', COD_OK); await p.click('button[type=submit]'); await p.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_DESATIVADA, { timeout: 4000 });
    const ordem = d.sb().filter((r) => /\/verify$|\/factors\/[^/]+$/.test(new URL(r.url).pathname) && !r.url.endsWith('/auth/v1/factors')).map((r) => r.method + ' ' + new URL(r.url).pathname.split('/').pop());
    check(`AC7 código certo: verifica ANTES (challenge + verify) e só então remove (DELETE do fator); "${T_DESATIVADA}"`, d.calls.unenroll.length === 2 && /\/factors\/[^/]+$/.test(d.calls.unenroll[1].url) && d.calls.unenroll[1].url.endsWith(FATOR) && d.factors.length === 0 && await d.statusText() === T_DESATIVADA && ordem.indexOf('POST verify') >= 0 && ordem.indexOf('POST verify') < ordem.lastIndexOf('DELETE ' + FATOR), ordem);
    check('AC7 volta ao estado sem fator: botão "Ativar…" com foco', await d.btn(BTN_ATIVAR).count() === 1 && await focusedTxt(p) === BTN_ATIVAR, await focusedTxt(p));
    await p.reload(); await d.h1(H1_CONTA); await d.pronto();
    check('AC7 depois de F5 continua sem fator (estado vem do Auth)', await d.btn(BTN_ATIVAR).count() === 1);
    check('AC7 sem erro de console, de JS ou de CSP (fora o 401 simulado)', d.errosReais().length === 0, d.errosReais());
    await d.close();
    // cancelar e queda de rede
    const x = await open({ factors: [fator(FATOR, 'verified')] }); await x.irConta(); await x.btn(BTN_DESATIVAR).click(); await x.page.waitForSelector('#mfa-cod-off');
    await x.page.click('#invest button:text-is("Cancelar")'); await x.page.waitForSelector('#invest button:text-is("' + BTN_DESATIVAR + '")');
    check('AC7 Cancelar volta ao estado "ativa" sem chamar nada (0 verify, 0 unenroll) e devolve o foco', x.calls.verify.length === 0 && x.calls.unenroll.length === 0 && await focusedTxt(x.page) === BTN_DESATIVAR);
    await x.btn(BTN_DESATIVAR).click(); x.verifyFn = (n) => (n === 1 ? REDE : null);
    await x.page.fill('#mfa-cod-off', COD_OK); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
    check('AC7 queda de rede: erro com "Tentar de novo", código mantido, nada removido', (await x.alertText()).includes(T_REDE) && await x.page.locator('#mfa-cod-off').inputValue() === COD_OK && x.calls.unenroll.length === 0);
    await x.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await x.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_DESATIVADA, { timeout: 4000 });
    check('AC7 "Tentar de novo" conclui a desativação', x.factors.length === 0);
    await x.close();
    // 429 no verify
    const l = await open({ factors: [fator(FATOR, 'verified')], verify: () => LIMITE429 }); await l.irConta(); await l.btn(BTN_DESATIVAR).click();
    await l.page.fill('#mfa-cod-off', COD_OK); await l.page.click('button[type=submit]'); await l.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check(`AC7 429: "${T_LIMITE}" e nada removido`, (await l.alertText()).startsWith(T_LIMITE) && l.calls.unenroll.length === 0, await l.alertText());
    await l.close();
  });

  // ===== AC8 =====
  await section('AC8: falha ao listar fatores não bloqueia o resto; "Tentar de novo" funciona', async () => {
    for (const [nome, resp] of [['erro 500', ERRO500], ['queda de rede', REDE]]) {
      const d = await open(); const p = d.page;
      d.getUserFn = (n) => (n === 1 ? resp : { json: user(d.factors) });
      await d.go('#/conta'); await d.h1(H1_CONTA); await d.pronto(); await p.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
      const t = await d.text();
      check(`AC8 ${nome}: bloco da verificação mostra "${T_LEITURA}" com "Tentar de novo" (role=alert)`, (await d.alertText()).includes(T_LEITURA) && await d.btn(BTN_ATIVAR).count() === 0, await d.alertText());
      check(`AC8 ${nome}: o resto da tela funciona (identificação, Trocar senha, Sair; sem Voltar: a sidenav leva ao Painel)`, t.includes(`Você entrou como ${EMAIL}`) && t.includes('Nome: ' + NOME) && await d.btn('Trocar senha').count() === 1 && await d.btn('Sair').count() === 1 && await p.locator('#invest .nav-btn:has-text("Painel")').count() === 1, t);
      await d.btn('Trocar senha').click(); await p.waitForFunction((x) => document.getElementById('invest').innerText.includes(x), T_LINK, { timeout: 4000 });
      check(`AC8 ${nome}: Trocar senha segue funcionando com o bloco de MFA em erro (1 recover)`, d.calls.recover.length === 1);
      await p.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await p.waitForSelector('#invest button:text-is("' + BTN_ATIVAR + '")');
      check(`AC8 ${nome}: "Tentar de novo" lê de novo e mostra "Ativar…" (2ª leitura)`, d.calls.getUser.length >= 2 && !(await d.text()).includes(T_LEITURA), d.calls.getUser.length);
      await d.close();
    }
    // só TOTP verificado conta; fator não verificado não vira "ativa"
    const f = await open({ factors: [fator('f-nv', 'unverified')], aal: 'aal1' }); await f.irConta();
    check('AC8 fator não verificado NÃO conta: continua em "Ativar…"', await f.btn(BTN_ATIVAR).count() === 1 && await f.btn(BTN_DESATIVAR).count() === 0);
    await f.close();
  });

  // ===== AC9 =====
  await section('AC9: logout em outra aba (evento storage) leva esta aba a #/entrar com aviso', async () => {
    const d = await open(); const A = d.page; await d.irConta();
    await A.evaluate(() => { window.__marca = 'mesma-pagina'; });
    const B = await d.novaPagina(); await B.goto(ORIGIN + '/#/termos'); await B.waitForSelector('#invest h1');
    await d.btn('Sair').click(); // modal aberto na aba A quando a outra aba sai
    check('AC9 pré-condição: modal aberto na aba A', await A.locator('.iv-modal').count() === 1);
    await B.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await A.waitForFunction(() => location.hash === '#/entrar', null, { timeout: 5000 }); await d.h1(H1_ENTRAR, A); await A.waitForSelector(AVISO);
    check(`AC9 a aba A (sem recarregar) vai a #/entrar com o aviso "${T_SESSAO}"`, await A.evaluate(() => window.__marca) === 'mesma-pagina' && await A.locator(AVISO).innerText() === T_SESSAO, await A.locator(AVISO).innerText());
    check('AC9 o modal e a Conta somem (sem janela órfã, página não fica inerte)', await A.locator('.iv-modal').count() === 0 && !(await A.evaluate(() => !!document.querySelector('[inert]'))) && !(await d.html()).includes('Minha conta'));
    check('AC9 o perfil some da memória da aba A', await estadoPerfil(A) === null);
    check('AC9 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    // outra aba em rota pública não é arrancada; a Conta aberta numa aba só reage à remoção
    const e = await open(); const A2 = e.page; await e.irConta();
    const B2 = await e.novaPagina(); await B2.goto(ORIGIN + '/#/termos');
    await B2.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await A2.waitForFunction(() => location.hash === '#/entrar', null, { timeout: 5000 });
    check('AC9 a aba em rota pública (#/termos) continua onde está', await e.hash(B2) === '#/termos');
    await e.close();
  });

  // ===== AC10 =====
  /* AJUSTE DELIBERADO (2.3, design seção 9): a Conta vive dentro da casca. O "Voltar" e o link "Conta" do Painel "em breve" deixam de existir; a navegação é a sidenav
     (Painel, Conta), o menu do avatar e o rodapé. Os botões da Conta e o que cada um faz não mudam. */
  await section('AC10: todo botão e link leva ao destino previsto (Conta dentro da casca: sidenav, menu do avatar e rodapé no lugar do "Voltar")', async () => {
    const d = await open(); const p = d.page;
    await d.go('#/painel'); await d.h1(H1_SOON);
    check('AC10 Painel: a sidenav tem "Conta" apontando para #/conta e "Painel" como item atual', await p.locator('#invest .nav-btn:has-text("Conta")').getAttribute('href') === '#/conta' && await p.locator('#invest .nav-btn[aria-current=page]').innerText() === 'Painel');
    await p.click('#invest .nav-btn:has-text("Conta")'); await d.h1(H1_CONTA); await d.pronto();
    const hrefs = await p.locator('#invest a:visible').evaluateAll((a) => a.map((x) => [x.textContent.trim(), x.getAttribute('href')]));
    check('AC10 links visíveis da Conta: sidenav com Painel e Conta, marca (-> #/painel) e rodapé (-> #/termos); NENHUM "Voltar"', (() => { const t = hrefs.filter((x) => x[0] !== ''); const has = (n, u) => t.some((x) => x[0] === n && x[1] === u); return has('Painel', '#/painel') && has('Conta', '#/conta') && has('Termos e Privacidade', '#/termos') && t.every((x) => /^#\//.test(x[1])) && !t.some((x) => x[0] === 'Voltar'); })(), hrefs);
    const btns = await p.locator('#invest .conta-card button').allInnerTexts();
    check('AC10 botões da Conta (sem beco: Trocar senha, Ativar, Sair, Sair de todos)', JSON.stringify(btns) === JSON.stringify(['Trocar senha', BTN_ATIVAR, 'Sair', 'Sair de todos os dispositivos']), btns);
    await p.click('#invest .nav-btn:has-text("Painel")'); await d.h1(H1_SOON);
    check('AC10 a sidenav leva ao Painel (no lugar do "Voltar")', await d.hash() === '#/painel');
    await d.go('#/conta'); await d.h1(H1_CONTA); await d.pronto();
    await p.click('#invest footer a:text-is("Termos e Privacidade")'); await d.h1('Termos de uso');
    check('AC10 rodapé leva a #/termos (1.8, informativa), fora da casca, com saída "Voltar" que volta à Conta', await d.hash() === '#/termos' && await p.locator('#invest a:text-is("Voltar")').getAttribute('href') === '#/conta' && await p.locator('.shell').count() === 0);
    await p.goBack(); await d.h1(H1_CONTA);
    check('AC10 Voltar do navegador reabre a Conta (sessão ainda válida), sem tela em branco', (await d.text()).includes(EMAIL));
    // cada botão faz o que diz
    await d.pronto();
    await d.btn('Trocar senha').click(); await p.waitForFunction((x) => document.getElementById('invest').innerText.includes(x), T_LINK, { timeout: 4000 });
    await d.btn(BTN_ATIVAR).click(); await p.waitForSelector('#mfa-chave'); await p.click('#invest button:text-is("Cancelar")'); await p.waitForSelector('#invest button:text-is("' + BTN_ATIVAR + '")');
    await d.btn('Sair').click(); const m1 = await p.locator('.iv-modal h2').innerText(); await p.keyboard.press('Escape');
    await d.btn('Sair de todos os dispositivos').click(); const m2 = await p.locator('.iv-modal h2').innerText(); await p.keyboard.press('Escape');
    check('AC10 Trocar senha -> link por e-mail; Ativar -> chave (e Cancelar volta); Sair -> "Sair da conta?"; Sair de todos -> modal próprio', d.calls.recover.length === 1 && m1 === 'Sair da conta?' && m2 === 'Sair de todos os dispositivos?' && d.calls.enroll.length === 1 && d.calls.unenroll.length === 1, [m1, m2]);
    // sem beco sem saída nos erros: me 500 e MFA 500 ainda deixam Sair (na tela e no menu) e a navegação
    const e = await open({ me: () => ERRO500, getUser: () => ERRO500 }); await e.go('#/conta'); await e.h1(H1_CONTA); await e.pronto(); await e.page.waitForSelector('#invest [role=alert] .btn');
    check('AC10 com os dois blocos em erro ainda há "Sair" (tela e menu do avatar) e a sidenav (sem beco sem saída)', await e.btn('Sair').count() === 1 && await e.page.locator('#avatar').count() === 1 && await e.page.locator('#invest .nav-btn').count() >= 2);
    await e.close();
    check('AC10 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC11 =====
  await section('AC11: 320 a 2560 px sem corte, só teclado, modal com foco preso, h1 com foco, contraste AA, alvos de 44 px, movimento reduzido (capturas em ' + SHOTS + ')', async () => {
    const LONGO = 'Nome' + 'MuitoLongoSemEspaco'.repeat(10);
    const estados = [
      ['pronto', {}, async (x) => { await x.irConta(); }],
      ['pronto-longo', { me: () => ({ json: { name: LONGO, funds: [LONGO + 'Fundo', 'Fundo Dois ' + 'X'.repeat(120)], pending_legal: [] } }) }, async (x) => { await x.irConta(); }],
      ['carregando-mfa', { getUser: () => ({ hang: true }) }, async (x) => { await x.go('#/conta'); await x.h1(H1_CONTA); await x.page.waitForSelector('#invest .spinner'); }], /* (2.3) a leitura do perfil agora é da guarda do roteador (spinner "Verificando sua sessão…", sem h1); o estado carregando da Conta é o do bloco da verificação */
      ['erro-perfil', { me: () => ERRO500 }, async (x) => { await x.irConta(); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
      ['erro-mfa', { getUser: () => ERRO500 }, async (x) => { await x.irConta(); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
      ['senha-enviada', {}, async (x) => { await x.irConta(); await x.btn('Trocar senha').click(); await x.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_LINK, { timeout: 4000 }); }],
      ['senha-erro-rede', { recover: () => REDE }, async (x) => { await x.irConta(); await x.btn('Trocar senha').click(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['mfa-inscrevendo', {}, async (x) => { await x.irConta(); await x.btn(BTN_ATIVAR).click(); await x.page.waitForSelector('img.iv-qr'); }],
      ['mfa-codigo-errado', {}, async (x) => { await x.irConta(); await x.btn(BTN_ATIVAR).click(); await x.page.waitForSelector('#mfa-chave'); await x.page.fill('#mfa-cod', '000000'); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#mfa-cod-err:not([hidden])'); }],
      ['mfa-ativa', { factors: [fator(FATOR, 'verified')] }, async (x) => { await x.irConta(); }],
      ['mfa-desativando', { factors: [fator(FATOR, 'verified')] }, async (x) => { await x.irConta(); await x.btn(BTN_DESATIVAR).click(); await x.page.waitForSelector('#mfa-cod-off'); await x.page.fill('#mfa-cod-off', '000000'); await x.page.click('button[type=submit]'); await x.page.waitForSelector('#mfa-cod-off-err:not([hidden])'); }],
      ['mfa-ativada', {}, async (x) => { await x.irConta(); await x.btn(BTN_ATIVAR).click(); await x.page.waitForSelector('#mfa-chave'); await x.page.fill('#mfa-cod', COD_OK); await x.page.click('button[type=submit]'); await x.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ATIVADA, { timeout: 4000 }); }],
      ['modal-sair', {}, async (x) => { await x.irConta(); await x.btn('Sair').click(); }],
      ['modal-global', {}, async (x) => { await x.irConta(); await x.btn('Sair de todos os dispositivos').click(); }],
      ['erro-global', { logout: () => REDE }, async (x) => { await x.irConta(); await x.btn('Sair de todos os dispositivos').click(); await x.modalBtn('Sair de todos').click(); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
    ];
    const titulosVistos = [];
    for (const w of WIDTHS) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ w, ...opts }); await fn(x);
        const m = await x.page.evaluate(MEDIR);
        const alvos = await x.page.evaluate(ALVOS);
        if (m.sw > m.vw || m.bad.length || alvos.length) check(`AC11 ${nome} @${w}: sem corte nem rolagem horizontal; alvos >= 44 px`, false, { sw: m.sw, vw: m.vw, bad: m.bad, alvos });
        else pass++;
        if (nome.startsWith('modal')) {
          const r = await x.page.evaluate(() => { const b = document.querySelector('.iv-modal').getBoundingClientRect(); return [b.left >= 0, b.right <= window.innerWidth, b.top >= 0 || document.querySelector('.iv-modal-back').scrollHeight > window.innerHeight]; });
          if (!r.every(Boolean)) check(`AC11 ${nome} @${w}: o modal cabe na janela`, false, r);
        }
        if (w === 320 || w === 1280 || w === 2560) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        if (w === 390) titulosVistos.push(await x.page.title());
        await x.close();
      }
      lines.push(`  ok    AC11 @${w}: ${estados.length} estados medidos (rolagem horizontal, elementos fora da borda, textos cortados, alvos de 44 px)`);
    }
    // zoom de 200% em 320 px (largura útil de 160 px)
    for (const nome of ['pronto-longo', 'mfa-inscrevendo', 'modal-sair']) {
      const [, opts, fn] = estados.find((e) => e[0] === nome);
      const x = await open({ w: 160, h: 700, ...opts }); await fn(x);
      const m = await x.page.evaluate(MEDIR);
      check(`AC11 ${nome} @160 px (zoom de 200% em 320): sem rolagem horizontal nem corte`, m.sw <= m.vw && m.bad.length === 0, m);
      await x.close();
    }
    for (const [nome, opts, fn] of estados) {
      const x = await open(opts); await fn(x);
      const ok = await x.page.evaluate(() => document.querySelectorAll('#invest h1').length === 1);
      check(`AC11 ${nome}: exatamente um h1 e título terminado em "Lottus Invest"`, ok && /· Lottus Invest$/.test(await x.page.title()));
      await x.close();
    }
    check('AC11 título único da Conta', new Set(titulosVistos).size === 1 && titulosVistos[0] === 'Minha conta · Lottus Invest', [...new Set(titulosVistos)]);
    // contraste AA nos dois temas
    for (const scheme of ['light', 'dark']) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC11 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        if (scheme === 'dark' && (nome === 'modal-sair' || nome === 'pronto')) await x.page.screenshot({ path: path.join(SHOTS, `escuro-${nome}.png`), fullPage: true });
        await x.close();
      }
    }
    // erros anunciados
    const e = await open({ me: () => ERRO500, getUser: () => ERRO500, recover: () => REDE }); await e.irConta(); await e.btn('Trocar senha').click(); await e.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC11 erros em role=alert (perfil, MFA, senha) e confirmações em role=status', await e.page.locator('#invest [role=alert] .iv-alert.err').count() === 3 || await e.page.locator('#invest [role=alert]').count() >= 3, await e.page.locator('#invest [role=alert]').count());
    await e.close();
    // movimento reduzido
    const mo = await open({ reduced: true }); await mo.irConta();
    check('AC11 movimento reduzido: transições do botão em 0 s e animações limitadas', await mo.page.evaluate(() => getComputedStyle(document.querySelector('#invest .btn')).transitionDuration === '0s'));
    await mo.close();
    // só teclado
    const k = await open(); const p = k.page; await k.irConta();
    check('AC11 h1 com foco ao abrir', await focusedTag(p) === 'H1');
    const ordem = []; for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; })); }
    check('AC11 só teclado: depois do h1, Tab percorre Trocar senha, Ativar, Sair, Sair de todos e o rodapé (sem Voltar), com foco visível', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['Trocar senha', BTN_ATIVAR, 'Sair', 'Sair de todos os dispositivos', 'Termos e Privacidade']) && ordem.every((o) => o[1] && o[2]), ordem);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); // "Sair"
    await p.keyboard.press('Enter');
    check('AC11 só teclado: Enter em "Sair" abre o modal e o foco vai a "Cancelar"', await p.locator('.iv-modal').count() === 1 && await focusedTxt(p) === 'Cancelar');
    await p.keyboard.press('Enter');
    check('AC11 só teclado: Enter em "Cancelar" fecha e devolve o foco a "Sair"', await p.locator('.iv-modal').count() === 0 && await focusedTxt(p) === 'Sair' && k.calls.logout.length === 0);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); // Ativar
    await p.waitForSelector('#mfa-chave');
    check('AC11 só teclado: Enter em "Ativar" leva o foco ao campo do código', await focusedId(p) === 'mfa-cod');
    await p.keyboard.type(COD_OK); await p.keyboard.press('Enter'); await p.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ATIVADA, { timeout: 4000 });
    check('AC11 só teclado: digitar o código e Enter ativa (o botão "Desativar" fica com o foco)', await focusedTxt(p) === BTN_DESATIVAR);
    await k.close();
  });

  // ===== AC12 =====
  await section('AC12: check.mjs, CSP sem afrouxar, cache, pré-carga, sem console/innerHTML/eval, nada fora de apps/invest e scripts/invest-local', async () => {
    const d = await open(); const resp = await d.page.goto(ORIGIN + '/#/conta'); await d.page.waitForSelector('#invest h1'); await d.pronto();
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC12 CSP estrita (script-src \'self\' sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC12 sem violação de CSP, erro de console ou de JS', d.errors.length === 0, d.errors);
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((x, y) => x + y[1], 0) };
    await d.close();
    check('AC12 JS inicial comprimido (gzip) <= 200 KB', jsGz.total <= 200 * 1024, jsGz.total);
    let chk = ''; let chkOk = false;
    try { chk = execSync('node scripts/check.mjs', { cwd: REPO }).toString(); chkOk = /0 erro\(s\)/.test(chk); } catch (e) { chk = String(e.stdout || e.message).slice(-300); }
    check('AC12 node scripts/check.mjs: 0 erro(s)', chkOk, chk.trim().split('\n').slice(-3));
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check(`AC12 versão de cache única (?v=${V}) em index.html, CSS e todos os imports`, versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('AC12 index.html pré-carrega todos os módulos (inclui views/conta.js, lib/modal.js e lib/saida.js)', real.every((f) => preload.includes(f)) && ['js/views/conta.js', 'js/lib/modal.js', 'js/lib/saida.js'].every((f) => preload.includes(f)), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC12 nenhum innerHTML, eval, new Function, console.* nem script inline; detectSessionInUrl continua false', !/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function|console\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)/.test(html) && !/detectSessionInUrl: true/.test(fonte));
    const conta = fs.readFileSync(path.join(ROOT, 'js/views/conta.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'js/lib/modal.js'), 'utf8');
    check('AC12 a Conta não usa storage nem cookie (a chave do TOTP vive só na memória e no DOM)', !/localStorage|sessionStorage|document\.cookie|safeStore/.test(conta));
    check('AC12 nenhuma RPC da Conta recebe id de usuário (invest_me sem argumentos)', /api\.me\(\)/.test(conta) && !/user_id|p_user|userId/.test(conta));
    check('AC12 a rota #/conta deixa de ser "em breve" e o Painel troca "Sair" por "Conta"', /'#\/conta': \{ view: 'conta'/.test(fs.readFileSync(path.join(ROOT, 'js/lib/router.js'), 'utf8')) && !/'#\/conta': 'Conta'/.test(fs.readFileSync(path.join(ROOT, 'js/views/em-breve.js'), 'utf8')));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/|supabase\/(migrations|rollback|tests)\/|docs\/agente\/invest\/)/.test(f));
      check('AC12 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
      check('AC12 nenhuma migração já existente foi alterada (só novas, não aplicadas)', !status.split('\n').some((l) => /^ ?M .*supabase\/migrations/.test(l)));
      check('AC12 _headers (CSP) intacto: não foi alterado', !status.split('\n').some((l) => /apps\/invest\/_headers/.test(l)));
    }
  });

  // ===== AC13 =====
  await section('AC13: migração 2: mfa_required e terms_pending em invest_me', async () => {
    const VERIF = [fator(FATOR, 'verified')];
    const PEND2 = [{ kind: 'terms', version: '2027-01' }, { kind: 'privacy', version: '2027-01' }];
    // O front não barra (sessão com aal2 no JWT); o servidor simulado responde mfa_required até o código ser verificado, como a migração 2 faz com uma sessão aal1.
    let d; d = await open({ factors: VERIF, me: () => (d.calls.verify.length ? ME_OK : ERRO_RPC('mfa_required')) });
    await d.go('#/conta'); await d.h1('Código de verificação');
    check('AC13 mfa_required em invest_me na Conta: passo do código (sem dados da conta na tela)', !(await d.text()).includes(NOME) && d.calls.me.length === 1, d.calls.me.length);
    await d.page.fill('#codigo', COD_OK); await d.page.click('button[type=submit]'); await d.h1(H1_CONTA); await d.pronto();
    check('AC13 depois do código: invest_me repetido (2), 1 verificação, nome e fundo na tela', d.calls.verify.length === 1 && d.calls.me.length === 2 && (await d.text()).includes(NOME) && (await d.text()).includes(FUNDO), [d.calls.verify.length, d.calls.me.length]);
    check('AC13 o código não fica em URL, storage nem DOM; sem erro de JS', !(await d.page.evaluate(() => location.href + document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(COD_OK) && d.errosReais().length === 0, d.errosReais());
    await d.close();
    // código errado: continua no passo e não chama invest_me de novo
    const w = await open({ factors: VERIF, me: () => ERRO_RPC('mfa_required') }); await w.go('#/conta'); await w.h1('Código de verificação');
    await w.page.fill('#codigo', '000000'); await w.page.click('button[type=submit]');
    await w.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ERRADO, { timeout: 6000 });
    check('AC13 código errado: mensagem exata, continua no passo, invest_me não repetido', w.calls.me.length === 1 && await w.hash() === '#/conta', w.calls.me.length);
    await w.close();
    // terms_pending: #/termos em modo aceite (o aceite em si é testado em termos.test.cjs)
    const t = await open({ me: () => ERRO_RPC('terms_pending'), legal: () => ({ json: PEND2 }) });
    await t.go('#/conta'); await t.page.waitForSelector('#aceite');
    check('AC13 terms_pending em invest_me: vai a #/termos em modo aceite (1 invest_legal_pending, 1 invest_me)', await t.hash() === '#/termos' && t.calls.legal.length === 1 && t.calls.me.length === 1, [await t.hash(), t.calls.legal.length]);
    await t.close();
  });

  // ===== AC14 =====
  await section('AC14: termos aceitos (data e versão), LGPD por contato, estados e RPC sem argumentos', async () => {
    const d = await open(); const p = d.page; await d.irConta();
    await p.waitForFunction(() => document.querySelector('#invest .iv-aceites'), null, { timeout: 4000 });
    const t = await d.text();
    check('AC14 lista os aceites com tipo, versão e data/hora de Brasília', t.includes('Política de privacidade · versão p2 · aceito em 02/12/2026') && t.includes('Termos de uso · versão t1 · aceito em 01/12/2026') && t.includes('10:30'), t);
    check('AC14 invest_conta_aceites sem argumentos (nenhum id de usuário), 1 chamada', d.calls.aceites.length === 1 && (d.calls.aceites[0].body === '{}' || !d.calls.aceites[0].body), d.calls.aceites.map((c) => c.body));
    check('AC14 LGPD: texto do pedido e, sem contato configurado, só texto neutro (nenhum link, nenhum [preencher])', t.includes('exportação ou a exclusão') && t.includes('será informado aqui em breve') && !t.includes('[preencher]') && await p.locator('#invest a[href^="mailto:"]').count() === 0);
    check('AC14 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    const v = await open({ aceites: () => ({ json: [] }) }); await v.irConta(); await v.page.waitForFunction(() => document.getElementById('invest').innerText.includes('Nenhum aceite'), null, { timeout: 4000 });
    check('AC14 vazio: "Nenhum aceite registrado ainda." sem lista', (await v.text()).includes('Nenhum aceite registrado ainda.') && await v.page.locator('#invest .iv-aceites').count() === 0); await v.close();
    const x = await open({ aceites: (n) => (n === 1 ? ERRO500 : { json: ACEITES_OK }) }); await x.irConta();
    await x.page.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
    check('AC14 erro: mensagem com "Tentar de novo" e o resto da tela funciona', (await x.alertText()).includes(T_LEITURA) && await x.btn('Sair').count() === 1);
    await x.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await x.page.waitForSelector('#invest .iv-aceites');
    check('AC14 "Tentar de novo" refaz a leitura (2 chamadas)', x.calls.aceites.length === 2); await x.close();
    const h = await open({ aceites: () => ({ json: [{ kind: 'terms', version: '<img src=x onerror="window.__pwn=1">', accepted_at: '2026-12-01T13:30:00Z' }] }) }); await h.irConta(); await h.page.waitForSelector('#invest .iv-aceites');
    check('AC14 versão hostil entra só como texto', await h.page.evaluate(() => window.__pwn === 0) && await h.page.locator('#invest .iv-aceites img').count() === 0); await h.close();
    const f = await open({ aceites: () => ({ json: [{ kind: 'x', version: 1 }] }) }); await f.irConta();
    await f.page.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
    check('AC14 resposta fora do formato = erro de leitura (nunca lista vazia enganosa)', !(await f.text()).includes('Nenhum aceite') && (await f.alertText()).includes(T_LEITURA)); await f.close();
    const w = await open({ w: 320 }); await w.irConta(); await w.page.waitForSelector('#invest .iv-aceites');
    const m = await w.page.evaluate(MEDIR);
    check('AC14 @320 sem rolagem horizontal nem corte', m.sw <= m.vw && m.bad.length === 0, m); await w.close();
    const g = await open({ aceites: () => ERRO_RPC('forbidden') }); await g.go('#/conta'); await g.page.waitForFunction(() => location.hash === '#/sem-acesso', null, { timeout: 5000 });
    check('AC14 forbidden na lista leva a #/sem-acesso', await g.hash() === '#/sem-acesso'); await g.close();
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [SEG_CHAVE, SEG_REFRESH, ACC1, ACC2];
    check('nenhuma mensagem de console contém a chave do TOTP, tokens ou e-mail', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL)), everyConsole.filter((c) => segredos.some((s) => c.includes(s))));
    check('nenhuma URL de requisição contém a chave do TOTP ou tokens', !everyUrl.some((u) => segredos.some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer contém segredo (e nenhum Referer é enviado)', !everyReferer.some((r) => segredos.some((s) => r.includes(s))) && everyReferer.every((r) => r === ''));
    check('a chave do TOTP nunca é enviada em corpo de requisição (só chega do Auth)', !everyPost.some((r) => r.post.includes(SEG_CHAVE)));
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
