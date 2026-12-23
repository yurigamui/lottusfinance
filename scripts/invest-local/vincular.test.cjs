#!/usr/bin/env node
// Teste de navegador da seção Invest 1.4 (Vincular), AC1 a AC14.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (Auth: token, user, logout; RPC: invest_invite_get, invest_claim, invest_me, invest_accept_terms).
// Nenhuma requisição sai da máquina; nada toca produção. O relógio do Playwright (page.clock) evita esperar os 3 s do avanço automático.
// Capturas fora do repositório (pasta temporária do sistema). Uso: node scripts/invest-local/vincular.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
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
const H1_CONTA = 'Minha conta';
// seção 1.6: a saída vive na Conta (painel -> Conta -> Sair -> confirmar)
const sairPeloPainel = async (p, d) => { await p.click('#invest .nav-btn:has-text("Conta")'); await d.h1(H1_CONTA); await p.click('#invest button:text-is("Sair"):visible'); await p.click('.iv-modal button:text-is("Sair"):visible'); };
const H1_VINC = 'Vinculando sua conta ao seu cadastro…';
const H1_OKV = 'Conta vinculada.';
const H1_SEM = 'Sem acesso por enquanto';
const KEY_ACEITE = 'lottus.invest.aceite';
const NOME_SEG = 'NOME-SECRETO-ZXQ';
const FUNDO_SEG = 'FUNDO-SECRETO-ZXQ';
const OUTRO = 'joao.silva@empresa.com.br';
const ERRO = (msg, status = 400) => ({ status, json: { code: 'P0001', details: null, hint: null, message: msg } });
const meCom = (pending) => ({ json: { email: EMAIL, name: NOME_SEG, funds: [FUNDO_SEG], pending_legal: pending } });
const ME_OK = { json: { email: EMAIL, name: NOME_SEG, funds: [FUNDO_SEG], pending_legal: [] } };
const T_ACEITE = 'Não foi possível registrar seu aceite agora. Você poderá aceitar de novo ao entrar.';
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
const SESSAO_AAL2 = { json: { access_token: ACC2, refresh_token: REFRESH, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(FATORES) } };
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

// O servidor real devolve { terms?, privacy?, pending_legal } (migração 2): só as chaves enviadas, mais o que ainda falta. O simulado completa a resposta de sucesso que o teste não detalhou.
const aceiteServidor = (r, b) => {
  if (!r || r.abort || r.hang || (r.status && r.status >= 300) || !r.json || typeof r.json !== 'object' || Array.isArray(r.json) || 'pending_legal' in r.json) return r;
  const j = { ...(b.p_terms_version ? { terms: b.p_terms_version } : {}), ...(b.p_privacy_version ? { privacy: b.p_privacy_version } : {}), pending_legal: [] };
  return { ...r, json: j };
};

// O servidor real deixa de listar em invest_me o que já foi aceito (e a guarda do Painel, 2.3, lê invest_me ao abrir #/painel): o simulado estático precisa refletir isso depois do aceite.
const aceitoNoServidor = (d, r) => (d.calls.accept && d.calls.accept.length && r && r.json && Array.isArray(r.json.pending_legal) && !(r.status && r.status >= 300) ? { ...r, json: { ...r.json, pending_legal: [] } } : r);
// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = []; const everyErrors = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

async function open({ w = 390, h = 800, scheme = 'light', login, refresh, verify, resend, rpc, claim, me, accept, legal, pending, signup, noLocal, noSession, clock, reduced } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { legal: [], claim: [], me: [], accept: [], token: [], refresh: [], user: [], challenge: [], verify: [], resend: [], signup: [], logout: [], rpc: [] }, errors: [], js: [], reqs: [], pages: [],
    loginFn: login || (() => SESSAO_OK), refreshFn: refresh || (() => ({ status: 400, json: { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } })),
    verifyFn: verify || (() => VERIFY_OK), resendFn: resend || (() => RESEND_OK), rpcFn: rpc || (() => ({ json: VALID })), claimFn: claim || (() => ({ json: { linked: 1, accounts: 1 } })), meFn: me || (() => (pending ? meCom(d.aceitou ? [] : pending) : ME_OK)), acceptFn: accept || (() => { d.aceitou = true; return { json: { terms: 'v1', privacy: 'v1' } }; }), signupFn: signup || (() => NOVO), legalFn: legal || (() => ({ json: [] })) };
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
    if (r.hang) return;
    if (r.delay) await sleep(r.delay);
    if (r.abort) return route.abort('failed');
    return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) });
  };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const rec = { url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() };
    if (u.pathname === '/rest/v1/rpc/invest_claim') { d.calls.claim.push(rec); return answer(route, d.claimFn(d.calls.claim.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { d.calls.legal.push(rec); return answer(route, d.legalFn(d.calls.legal.length, rec)); } /* 1.8: quem está logado e abre #/termos consulta os pendentes; por padrão, nenhum */
    if (u.pathname === '/rest/v1/rpc/invest_painel') return answer(route, { json: { as_of: '2026-12-10', selected: null, funds: [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Exemplo' }], totals: [], positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } }); /* 2.4 a 2.7: #/painel deixou de ser "em breve"; as suítes da Parte 1 só precisam de um painel vazio válido */
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') return answer(route, { json: [] }); /* tela Conta: termos aceitos (só leitura) */
    if (u.pathname === '/rest/v1/rpc/invest_me') { d.calls.me.push(rec); return answer(route, aceitoNoServidor(d, d.meFn(d.calls.me.length, rec))); }
    if (u.pathname === '/rest/v1/rpc/invest_accept_terms') { d.calls.accept.push(rec); return answer(route, aceiteServidor(d.acceptFn(d.calls.accept.length, rec), JSON.parse(rec.body || '{}'))); }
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
  d.h1 = async (t, pg) => { const q = pg || page; try { await q.waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 6000, polling: 50 }); } catch (e) { const at = await q.evaluate(() => [location.hash, (document.querySelector('#invest h1') || {}).textContent]).catch(() => '?'); throw new Error('esperava h1 "' + t + '" mas está em ' + JSON.stringify(at)); } };
  d.text = () => page.innerText('#invest');
  d.html = () => page.evaluate(() => document.getElementById('invest').innerHTML);
  d.hash = (pg) => (pg || page).evaluate(() => location.hash);
  d.irEntrar = async () => { await d.go('#/entrar'); await d.h1(H1_ENTRAR); };
  d.fill = async (email = EMAIL, pw = PWD, pg) => { const p = pg || page; await p.fill('#email', email); await p.fill('#senha', pw); };
  d.enviar = async (email, pw, pg) => { const p = pg || page; await d.fill(email, pw, p); await p.click('button[type=submit]'); };
  d.espera = async (fn) => { for (let i = 0; i < 160; i++) { if (fn()) return; await sleep(50); } throw new Error('condição não ocorreu'); };
  d.logar = async () => { await d.irEntrar(); await d.enviar(); };
  d.semearAceite = (v) => page.evaluate(([k, x]) => sessionStorage.setItem(k, JSON.stringify(x)), [KEY_ACEITE, v]);
  d.convite = async () => { await d.go('#/convite/' + TOKEN); await d.h1(H1_OK); await d.setHash('#/entrar'); await d.h1(H1_ENTRAR); };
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
const ALVOS = () => [...document.querySelectorAll('#invest a:not(.iv-check a), #invest button, #invest input:not([type=checkbox]), #invest .iv-check label')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 30) || e.id, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44);

const sessaoExpirada = () => JSON.stringify({ access_token: ACC1, refresh_token: REFRESH, expires_in: 3600, expires_at: 1000, token_type: 'bearer', user: user(undefined) });
const pend = (t, p) => [...(t ? [{ kind: 'terms', version: t }] : []), ...(p ? [{ kind: 'privacy', version: p }] : [])];
const body = (rec) => JSON.parse(rec.body || '{}');
const sessKeys = (p) => p.evaluate(() => { const o = []; for (let i = 0; i < sessionStorage.length; i++) o.push(sessionStorage.key(i)); return o; });
const locKeys = (p) => p.evaluate(() => { const o = []; for (let i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); return o; });

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-vincular-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;

  // ===== AC1 =====
  await section('AC1: sem sessão, #/vincular vai a #/entrar', async () => {
    const d = await open(); const p = d.page;
    await d.go('#/vincular'); await d.h1(H1_ENTRAR);
    check('AC1 sem sessão: #/vincular vai a #/entrar, 0 requisições ao Supabase e nenhuma RPC', await d.hash() === '#/entrar' && d.sb().length === 0 && d.calls.claim.length === 0 && d.calls.me.length === 0, d.sb().length);
    await d.close();
    // sessão guardada que já não vale (expirada e sem renovação): vai a #/entrar com o aviso de sessão terminada, sem claim
    const e = await open();
    await e.irEntrar(); await e.enviar(); await e.h1(H1_OKV);
    await e.page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY_AUTH, sessaoExpirada()]);
    await e.go('#/vincular'); await e.h1(H1_ENTRAR); await e.page.reload(); await e.h1(H1_ENTRAR);
    const n1 = e.calls.claim.length;
    check('AC1 sessão expirada sem renovação: vai a #/entrar, sem novo claim', await e.hash() === '#/entrar' && e.calls.claim.length === n1 && e.calls.claim.length === 1, [e.calls.claim.length]);
    await e.close();
    // a sessão some depois que a tela abriu (logout em outra aba, chave apagada): a guarda a bloqueia ao reabrir
    const f = await open({ claim: () => ({ hang: true }) }); await f.logar(); await f.h1(H1_VINC);
    await f.page.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await f.page.reload(); await f.h1(H1_ENTRAR);
    check('AC1 sessão apagada: reabrir #/vincular vai a #/entrar', await f.hash() === '#/entrar');
    await f.close();
    const files = [...new Map((await Promise.all((await (async () => { const x = await open(); await x.logar(); await x.h1(H1_OKV); const js = x.js; x._js = js; return x; })()).js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((x, y) => x + y[1], 0) };
  });

  // ===== AC2 =====
  await section('AC2: com sessão e convite na aba: claim(token) + me, "Conta vinculada.", Painel, convite sai da aba', async () => {
    const d = await open({ clock: 'run' }); const p = d.page;
    await d.convite();
    check('AC2 o convite está na aba antes do login', (await sessKeys(p)).includes(KEY_TOKEN));
    await d.enviar(); await d.h1(H1_OKV);
    check('AC2 exatamente 1 invest_claim com p_token e 1 invest_me; 0 aceite (sem pendência)', d.calls.claim.length === 1 && body(d.calls.claim[0]).p_token === TOKEN && d.calls.me.length === 1 && d.calls.accept.length === 0, [d.calls.claim.length, d.calls.me.length, d.calls.accept.length]);
    check('AC2 claim antes de me (ordem das chamadas)', d.sb().map((r) => r.url).filter((u) => /invest_(claim|me)/.test(u)).map((u) => u.split('/').pop()).join() === 'invest_claim,invest_me');
    check('AC2 as RPCs vão com o token de sessão do usuário (Authorization) e nenhum id de usuário no corpo', /^Bearer /.test(d.calls.claim[0].headers.authorization || '') && !d.calls.claim[0].body.includes(UID) && !d.calls.me[0].body.includes(UID));
    check('AC2 o token do convite saiu da aba', !(await sessKeys(p)).includes(KEY_TOKEN));
    const t = await d.text();
    check('AC2 h1 "Conta vinculada." com foco, botão principal "Ir para o painel" (link para #/painel) e "Sair"', await focusedTag(p) === 'H1' && await p.locator('#invest a.btn:has-text("Ir para o painel")').getAttribute('href') === '#/painel' && /Sair/.test(t));
    check('AC2 título da página "Conta vinculada · Lottus Invest"', await p.title() === 'Conta vinculada · Lottus Invest', await p.title());
    check('AC2 nome e fundos do servidor não aparecem na tela', !t.includes(NOME_SEG) && !t.includes(FUNDO_SEG));
    const perfil = await p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getPerfil()), V);
    check('AC2 nome e fundos ficam só em memória (menu da conta, Parte 2)', perfil && perfil.name === NOME_SEG && perfil.funds[0] === FUNDO_SEG, perfil);
    await p.clock.fastForward(2000);
    check('AC2 antes de 3 s continua em "Conta vinculada."', await p.locator('#invest h1').innerText() === H1_OKV);
    await p.clock.fastForward(1500); await d.h1(H1_SOON);
    check('AC2 avança sozinho em 3 s ao Painel (#/painel, em breve) trocando a entrada do histórico', await d.hash() === '#/painel' && await p.locator('#invest a.nav-btn:has-text("Conta")').getAttribute('href') === '#/conta' && await p.locator('#invest a:has-text("Continuar para")').count() === 0);
    check('AC2 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    // botão principal
    const e = await open(); await e.logar(); await e.h1(H1_OKV);
    await e.page.click('#invest a:has-text("Ir para o painel")'); await e.h1(H1_SOON);
    check('AC2 "Ir para o painel" leva ao Painel', await e.hash() === '#/painel');
    await e.close();
  });

  // ===== AC3 =====
  await section('AC3: sem convite: invest_claim() sem token e depois invest_me', async () => {
    const d = await open(); await d.logar(); await d.h1(H1_OKV);
    check('AC3 1 claim sem p_token (corpo sem token) e 1 me', d.calls.claim.length === 1 && !('p_token' in body(d.calls.claim[0])) && !d.calls.claim[0].body.includes('iv_') && d.calls.me.length === 1, [d.calls.claim[0].body]);
    await d.close();
    const e = await open({ claim: () => ({ json: { linked: 0, accounts: 1 } }) }); await e.logar(); await e.h1(H1_OKV);
    check('AC3 linked = 0 também é sucesso quando invest_me confirma o vínculo', e.calls.me.length === 1);
    await e.close();
  });

  // ===== AC4 =====
  await section('AC4: invite_unavailable e forbidden de invest_me (variantes de "Sem acesso")', async () => {
    const um = await open({ claim: () => ERRO('invite_unavailable') }); await um.convite(); await um.enviar(); await um.h1(H1_OKV);
    check('AC4 invite_unavailable: o token sai da aba e o fluxo segue em invest_me (1 chamada) até "Conta vinculada."', !(await sessKeys(um.page)).includes(KEY_TOKEN) && um.calls.claim.length === 1 && um.calls.me.length === 1);
    await um.close();
    const mask = 'j***@e***.com.br';
    const outro = await open({ claim: () => ERRO('invite_unavailable'), me: () => ERRO('forbidden'), rpc: () => ({ json: { ...VALID, email: OUTRO } }) });
    await outro.convite(); await outro.enviar(); await outro.h1(H1_SEM);
    let t = await outro.text(); let html = await outro.html();
    check('AC4 forbidden de me com convite de OUTRO e-mail: #/sem-acesso, variante "e-mail diferente" com e-mail mascarado j***@e***.com.br', await outro.hash() === '#/sem-acesso' && t.includes('Este convite é para outro e-mail (' + mask + ')') && /Sair e entrar com outro e-mail/.test(t), t);
    check('AC4 o e-mail do convite aparece só mascarado (nem o usuário nem o domínio inteiros)', !t.includes('joao') && !html.includes('joao.silva') && !html.includes('empresa'));
    check('AC4 nunca mostra "Conta vinculada." e o token do convite continua descartado', !t.includes(H1_OKV) && !(await sessKeys(outro.page)).includes(KEY_TOKEN));
    check('AC4 mascarar não revela mais nada: sem convite (cache) o e-mail da sessão não é mostrado', !t.includes('maria'));
    check('AC4 a tela tem saída ("Sair e entrar com outro e-mail") e o título certo', await outro.page.title() === 'Sem acesso · Lottus Invest' && await outro.page.locator('#invest button').count() >= 1, await outro.page.title());
    await outro.page.click('#invest button:has-text("Sair e entrar com outro e-mail")'); await outro.h1(H1_ENTRAR);
    check('AC4 "Sair e entrar com outro e-mail": signOut local, chave do Auth apagada, #/entrar', outro.calls.logout.length === 1 && !(await locKeys(outro.page)).includes(KEY_AUTH) && await outro.hash() === '#/entrar');
    await outro.close();
    // mesmo e-mail (convite do próprio usuário) ou sem convite: variante padrão
    for (const [nome, setup] of [
      ['convite do mesmo e-mail', async (x) => { await x.convite(); await x.enviar(); }],
      ['sem convite na aba', async (x) => { await x.logar(); }],
    ]) {
      const x = await open({ claim: () => ERRO('invite_unavailable'), me: () => ERRO('forbidden') });
      await setup(x); await x.h1(H1_SEM);
      t = await x.text();
      check(`AC4 ${nome}: variante padrão ("ainda não está ligada a um cadastro de investidor"), sem e-mail na tela`, await x.hash() === '#/sem-acesso' && /Esta conta ainda não está ligada a um cadastro de investidor/.test(t) && !t.includes('***') && !t.includes('maria'), t);
      check(`AC4 ${nome}: nenhuma tela "Conta vinculada." e 1 claim + 1 me`, !t.includes(H1_OKV) && x.calls.claim.length === 1 && x.calls.me.length === 1);
      await x.close();
    }
    // F5 em #/sem-acesso: a variante some com a memória; a 1.7 revalida com 1 invest_me e mostra a variante padrão (o cache do convite também se perdeu)
    const y = await open({ claim: () => ERRO('invite_unavailable'), me: () => ERRO('forbidden'), rpc: () => ({ json: { ...VALID, email: OUTRO } }) });
    await y.convite(); await y.enviar(); await y.h1(H1_SEM); await y.page.reload(); await y.h1(H1_SEM);
    check('AC4 F5 em #/sem-acesso: sem e-mail na tela (estado só em memória), revalida com 1 invest_me (total 2) e tem saída "Sair"', !(await y.text()).includes('***') && /Esta conta ainda não está ligada/.test(await y.text()) && y.calls.me.length === 2 && await y.page.locator('#invest button:text-is("Sair"):visible').count() === 1 && await y.hash() === '#/sem-acesso');
    await y.close();
    // nada vinculado e me sem acesso (claim ok com linked 0)
    const z = await open({ claim: () => ({ json: { linked: 0, accounts: 0 } }), me: () => ERRO('forbidden') }); await z.logar(); await z.h1(H1_SEM);
    check('AC4 claim ok com linked 0 e me forbidden: #/sem-acesso padrão', await z.hash() === '#/sem-acesso');
    await z.close();
  });

  // ===== AC5 =====
  await section('AC5: email_not_confirmed e forbidden do claim: signOut local e #/entrar', async () => {
    const a = await open({ claim: () => ERRO('email_not_confirmed') }); await a.logar(); await a.h1(H1_CONFIRME);
    const loc = await locKeys(a.page);
    check('AC5 email_not_confirmed: #/entrar em "Confirme seu e-mail" com o e-mail da conta, signOut local (1 logout, chave apagada), 0 chamadas de me', await a.hash() === '#/entrar' && (await a.text()).includes(EMAIL) && a.calls.logout.length === 1 && !loc.includes(KEY_AUTH) && a.calls.me.length === 0, [await a.hash(), loc, a.calls.me.length]);
    check('AC5 a tela "Confirme seu e-mail" tem "Reenviar e-mail" e "Usar outro e-mail"', await a.page.locator('#invest button:has-text("Reenviar e-mail")').count() === 1 && await a.page.locator('#invest button:has-text("Usar outro e-mail")').count() === 1);
    await a.page.click('#invest button:has-text("Usar outro e-mail")'); await a.page.waitForSelector('#email');
    await a.page.reload(); await a.h1(H1_ENTRAR);
    check('AC5 depois de recarregar volta ao formulário (o estado era só de memória)', await a.page.locator('#email').count() === 1);
    await a.close();
    const f = await open({ claim: () => ERRO('forbidden') }); await f.logar(); await f.espera(() => f.calls.logout.length >= 1); await f.h1(H1_ENTRAR);
    await f.page.waitForSelector('#invest .iv-alert');
    check('AC5 forbidden do claim: #/entrar com o aviso "Sua sessão terminou…", signOut local, 0 chamadas de me', await f.hash() === '#/entrar' && (await f.text()).includes(T_SESSAO) && f.calls.logout.length === 1 && !(await locKeys(f.page)).includes(KEY_AUTH) && f.calls.me.length === 0, await f.text());
    await f.close();
    const j = await open({ claim: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await j.logar(); await j.espera(() => j.calls.logout.length >= 1); await j.h1(H1_ENTRAR);
    check('AC5 sessão recusada pelo servidor (JWT expirado, 401): também encerra e vai a #/entrar, sem "Conta vinculada."', await j.hash() === '#/entrar' && j.calls.me.length === 0 && !(await j.text()).includes(H1_OKV));
    await j.close();
    const k = await open({ me: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await k.logar(); await k.espera(() => k.calls.logout.length >= 1); await k.h1(H1_ENTRAR);
    check('AC5 JWT recusado em invest_me não vira "Sem acesso": vai a #/entrar', await k.hash() === '#/entrar', [await k.hash(), await k.text(), k.calls.me.length, k.calls.claim.length]);
    await k.close();
    // a rota pedida sobrevive à sessão inválida
    const r = await open({ claim: (n) => (n === 1 ? ERRO('forbidden') : { json: { linked: 1, accounts: 1 } }) });
    await r.go('#/conta'); await r.h1(H1_ENTRAR); await r.enviar(); await r.espera(() => r.calls.logout.length >= 1); await r.h1(H1_ENTRAR); await r.page.waitForTimeout(150);
    await r.enviar(); await r.h1(H1_OKV);
    check('AC5 depois de forbidden e novo login, a rota pedida (#/conta) continua valendo; rótulo "Continuar" (1.5, correção B1 da 1.4)', await r.page.locator('#invest a.btn:has-text("Continuar")').getAttribute('href') === '#/conta' && await r.page.locator('#invest a.btn:has-text("Ir para o painel")').count() === 0);
    await r.close();
  });

  // ===== AC6 =====
  await section('AC6: erro de rede/500: tela de erro e "Tentar de novo" repete só o claim, sem pedir a senha', async () => {
    for (const [nome, fail] of [['500', () => ERRO('boom', 500)], ['queda de rede', () => ({ abort: true })], ['resposta 502 sem corpo', () => ({ status: 502, json: null })]]) {
      const d = await open({ claim: (n) => (n <= 2 ? fail() : { json: { linked: 1, accounts: 1 } }) }); const p = d.page;
      await d.logar(); await p.waitForSelector('#invest .iv-msg[role=alert] > *');
      const al = await d.alertText();
      check(`AC6 ${nome}: alerta "${T_REDE}" com "Tentar de novo", foco no h1, sem "Conta vinculada."`, al.includes(T_REDE) && al.includes('Tentar de novo') && await focusedTag(p) === 'H1' && !(await d.text()).includes(H1_OKV), al);
      check(`AC6 ${nome}: 1 claim, 0 me, e a entrada com senha não é pedida`, d.calls.claim.length === 1 && d.calls.me.length === 0 && await p.locator('input[type=password]').count() === 0);
      await p.click('#invest button:has-text("Tentar de novo")'); await p.waitForFunction((n) => true, 0); await p.waitForSelector('#invest .iv-msg[role=alert] > *'); await p.waitForTimeout(200);
      check(`AC6 ${nome}: um clique = exatamente 1 novo claim (total 2), me ainda 0, sem pedir senha (1 login)`, d.calls.claim.length === 2 && d.calls.me.length === 0 && d.calls.token.length === 1, [d.calls.claim.length, d.calls.me.length]);
      await p.click('#invest button:has-text("Tentar de novo")'); await d.h1(H1_OKV);
      check(`AC6 ${nome}: no 3º claim dá certo e segue a me (1 chamada)`, d.calls.claim.length === 3 && d.calls.me.length === 1);
      check(`AC6 ${nome}: sem erro de JS`, d.errosReais().length === 0, d.errosReais());
      await d.close();
    }
    // erro em invest_me: retenta só me
    const m = await open({ me: (n) => (n === 1 ? ERRO('x', 500) : ME_OK) }); await m.logar(); await m.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    await m.page.click('#invest button:has-text("Tentar de novo")'); await m.h1(H1_OKV);
    check('AC6 erro de rede em invest_me: "Tentar de novo" repete só invest_me (1 claim no total, 2 me)', m.calls.claim.length === 1 && m.calls.me.length === 2, [m.calls.claim.length, m.calls.me.length]);
    await m.close();
    // resposta malformada de me
    const bad = await open({ me: () => ({ json: { email: 'x', pending_legal: 'nao-e-lista' } }) }); await bad.logar(); await bad.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC6 resposta de invest_me fora do formato: tela de erro (não vincula, não quebra)', (await bad.alertText()).includes(T_REDE) && bad.errosReais().length === 0);
    await bad.close();
    // timeout: 15 s pelo relógio
    const to = await open({ claim: () => ({ hang: true }), clock: 'run' }); await to.logar(); await to.h1(H1_VINC);
    await to.page.clock.fastForward(16000); await to.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    check('AC6 timeout (sem resposta em 15 s): tela de erro com "Tentar de novo"', (await to.alertText()).includes('Tentar de novo'));
    await to.close();
  });

  // ===== AC7 =====
  await section('AC7: pending_legal: aceite compatível (1 chamada e sai da aba), sem aceite (#/termos), vazio (nenhuma), erro do aceite', async () => {
    const a = await open({ pending: pend('v1', 'v1'), clock: 'run' }); await a.irEntrar();
    await a.semearAceite({ terms: 'v1', privacy: 'v1', at: '2026-12-09T10:00:00Z' });
    await a.enviar(); await a.h1(H1_OKV);
    check('AC7 aceite compatível: exatamente 1 invest_accept_terms com as duas versões', a.calls.accept.length === 1 && body(a.calls.accept[0]).p_terms_version === 'v1' && body(a.calls.accept[0]).p_privacy_version === 'v1', a.calls.accept.map(body));
    check('AC7 o aceite saiu da aba e a tela é "Conta vinculada." sem aviso', !(await sessKeys(a.page)).includes(KEY_ACEITE) && !(await a.text()).includes(T_ACEITE));
    check('AC7 a ordem é claim, me, accept', a.sb().map((r) => r.url).filter((u) => /invest_(claim|me|accept)/.test(u)).map((u) => u.split('/').pop()).join() === 'invest_claim,invest_me,invest_accept_terms');
    await a.page.clock.fastForward(3500); await a.h1(H1_SOON);
    // F5 / reabrir não repete o aceite
    await a.setHash('#/vincular'); await a.h1(H1_OKV); await a.page.reload(); await a.h1(H1_OKV); await a.setHash('#/painel'); await a.h1(H1_SOON); await a.setHash('#/vincular'); await a.h1(H1_OKV);
    check('AC7/AC8 reabrir, F5 e voltar a #/vincular: o aceite NÃO é repetido (continua 1 chamada), o claim é idempotente (4 no total)', a.calls.accept.length === 1 && a.calls.claim.length === 4, [a.calls.accept.length, a.calls.claim.length]);
    await a.close();
    // só os termos pendentes (privacidade já aceita)
    const s = await open({ pending: pend('v2', null) }); await s.irEntrar(); await s.semearAceite({ terms: 'v2', privacy: 'v1' }); await s.enviar(); await s.h1(H1_OKV);
    check('AC7 só termos pendentes e aceite da aba com a mesma versão: aceita (1 chamada)', s.calls.accept.length === 1);
    await s.close();
    // sem aceite: #/termos em modo aceite
    const n = await open({ pending: pend('v1', 'v1') }); await n.logar(); await n.h1('Termos e Privacidade');
    check('AC7 pendência sem aceite na aba: vai a #/termos (modo aceite da 1.8), 0 aceite, e o token do convite sai', await n.hash() === '#/termos' && n.calls.accept.length === 0);
    const est = await n.page.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getTermos()), V);
    check('AC7 o modo aceite recebe as versões pendentes e o destino em memória', est && est.pendentes.length === 2 && est.destino === '#/painel', est);
    check('AC7 #/termos (modo aceite, 1.8) tem "Sair" e nenhum link para #/vincular (fecha o M1: sem laço)', await n.page.locator('#invest button:text-is("Sair"):visible').count() === 1 && await n.page.locator('#invest a[href="#/vincular"]').count() === 0);
    await n.close();
    // versões diferentes
    const v = await open({ pending: pend('v2', 'v2') }); await v.irEntrar(); await v.semearAceite({ terms: 'v1', privacy: 'v1' }); await v.enviar(); await v.h1('Termos e Privacidade');
    check('AC7 versões pendentes diferentes das do aceite: #/termos, sem chamada de aceite e o aceite continua na aba', await v.hash() === '#/termos' && v.calls.accept.length === 0 && (await sessKeys(v.page)).includes(KEY_ACEITE));
    await v.close();
    const ph = await open({ pending: pend('[preencher]', '[preencher]') }); await ph.irEntrar(); await ph.semearAceite({ terms: '[preencher]', privacy: '[preencher]' }); await ph.enviar(); await ph.h1(H1_OKV);
    await ph.close();
    // vazio
    const e = await open(); await e.irEntrar(); await e.semearAceite({ terms: 'v1', privacy: 'v1' }); await e.enviar(); await e.h1(H1_OKV);
    check('AC7 pending_legal vazio: nenhuma chamada de aceite (e o aceite da aba fica)', e.calls.accept.length === 0 && (await sessKeys(e.page)).includes(KEY_ACEITE));
    await e.close();
    // erro do aceite
    for (const [nome, fn] of [['version_unavailable', () => ERRO('version_unavailable')], ['rede', () => ({ abort: true })], ['500', () => ERRO('x', 500)]]) {
      const x = await open({ pending: pend('v1', 'v1'), accept: fn, clock: 'run' }); await x.irEntrar(); await x.semearAceite({ terms: 'v1', privacy: 'v1' }); await x.enviar(); await x.h1(H1_OKV);
      const al = await x.alertText();
      check(`AC7 erro do aceite (${nome}): não impede o acesso e mostra o aviso (role=alert)`, al.includes(T_ACEITE) && await x.page.locator('#invest a.btn:has-text("Ir para o painel")').count() === 1, al);
      await x.page.clock.fastForward(6000);
      check(`AC7 erro do aceite (${nome}): o aviso fica na tela até o clique (não avança sozinho) e o aceite continua na aba`, await x.page.locator('#invest h1').innerText() === H1_OKV && (await sessKeys(x.page)).includes(KEY_ACEITE));
      await x.page.click('#invest a:has-text("Ir para o painel")'); await x.h1(H1_SOON);
      check(`AC7 erro do aceite (${nome}): o clique leva ao Painel`, await x.hash() === '#/painel' && x.calls.accept.length === 1);
      await x.close();
    }
  });

  // ===== AC8 =====
  await section('AC8: F5, Voltar e reabrir #/vincular não duplicam nem quebram a tela', async () => {
    const d = await open({ pending: pend('v1', 'v1'), claim: () => ({ delay: 400, json: { linked: 1, accounts: 1 } }) }); const p = d.page;
    await d.irEntrar(); await d.semearAceite({ terms: 'v1', privacy: 'v1' }); await d.enviar(); await d.h1(H1_VINC);
    // a tela é refeita no meio da chamada (ida e volta de rota): a mesma chamada é aproveitada
    await p.evaluate(() => { location.hash = '#/recuperar'; }); /* (2.3) #/painel agora tem guarda (invest_me) e, com aceite pendente, leva a #/termos: a ida e volta usa uma rota pública sem chamadas */
    await p.waitForTimeout(30);
    await p.evaluate(() => { location.hash = '#/vincular'; });
    await d.h1(H1_OKV); await p.waitForTimeout(300);
    check('AC8 tela refeita durante a chamada: 1 claim, 1 me e 1 aceite (sem duplicar)', d.calls.claim.length === 1 && d.calls.me.length === 1 && d.calls.accept.length === 1, [d.calls.claim.length, d.calls.me.length, d.calls.accept.length]);
    await p.reload(); await d.h1(H1_OKV);
    check('AC8 F5: a tela volta ao sucesso, o aceite não se repete (sai da aba), o claim é idempotente', d.calls.accept.length === 1 && d.calls.claim.length === 2);
    await p.goBack().catch(() => null); await p.waitForTimeout(200);
    await p.evaluate(() => { location.hash = '#/vincular'; });
    await d.h1(H1_OKV);
    check('AC8 Voltar e reabrir #/vincular: sem novo aceite e sem erro', d.calls.accept.length === 1 && d.errosReais().length === 0, d.errosReais());
    await d.close();
    // Voltar depois do avanço automático não prende em #/vincular
    const e = await open({ clock: 'run' }); await e.logar(); await e.h1(H1_OKV); await e.page.clock.fastForward(3500); await e.h1(H1_SOON);
    await e.page.goBack().catch(() => null); await e.page.waitForTimeout(300);
    check('AC8 depois do avanço, Voltar não reabre a tela de passagem (a entrada foi trocada)', (await e.hash()) !== '#/vincular', await e.hash());
    await e.close();
  });

  // ===== AC9 =====
  await section('AC9: rota pedida só pela lista branca; fora dela vale #/painel', async () => {
    const d = await open();
    await d.go('#/entrar'); await d.h1(H1_ENTRAR);
    const lista = await d.page.evaluate((v) => import('/js/lib/router.js?v=' + v).then((m) => ['#/conta', '#/painel', '#/painel?x=1', 'https://evil.com/#/conta', 'javascript:alert(1)', 'data:text/html,x', '//evil.com', '#/vincular', '#/entrar', '#/termos', '#/sem-acesso', '#/x', null, 7].map((x) => m.safeReturn(x))), V);
    check('AC9 safeReturn: só #/conta e #/painel (sem a query) passam; URL externa, javascript:, data:, //, públicas, o próprio #/vincular e lixo viram nulo', JSON.stringify(lista) === JSON.stringify(['#/conta', '#/painel', '#/painel', null, null, null, null, null, null, null, null, null, null, null]), lista);
    await d.close();
    const h = await open({ clock: 'run' });
    await h.go('#/conta#javascript:alert(1)'); await h.h1(H1_ENTRAR);
    await h.enviar(); await h.h1(H1_OKV);
    check('AC9 fragmento hostil junto de #/conta: nada executa e o destino é #/conta', await h.page.evaluate(() => window.__pwn === 0) && await h.page.locator('#invest a.btn').getAttribute('href') === '#/conta' && !(await h.hash()).includes('javascript'));
    await h.page.clock.fastForward(3500); await h.h1(H1_CONTA);
    check('AC9 o avanço automático vai à rota pedida (#/conta)', await h.hash() === '#/conta');
    await h.close();
    const x = await open();
    await x.go('#/https://evil.com'); await x.h1('Página não encontrada');
    await x.go('#/entrar'); await x.h1(H1_ENTRAR); await x.enviar(); await x.h1(H1_OKV);
    check('AC9 rota desconhecida/externa pedida antes do login é ignorada: o botão leva a #/painel', await x.page.locator('#invest a.btn').getAttribute('href') === '#/painel');
    await x.close();
    const y = await open(); await y.go('#/painel'); await y.h1(H1_ENTRAR); await y.enviar(); await y.h1(H1_OKV);
    check('AC9 #/painel pedido antes do login volta a #/painel', await y.page.locator('#invest a.btn').getAttribute('href') === '#/painel');
    await y.close();
    // a rota pedida é consumida: sair e entrar de novo não a reaproveita
    const z = await open(); await z.go('#/conta'); await z.h1(H1_ENTRAR); await z.enviar(); await z.h1(H1_OKV);
    await z.page.click('#invest button:has-text("Sair")'); await z.h1(H1_ENTRAR); await z.enviar(); await z.h1(H1_OKV);
    check('AC9 depois de "Sair" a rota pedida antes não volta (vale #/painel)', await z.page.locator('#invest a.btn').getAttribute('href') === '#/painel');
    await z.close();
  });

  // ===== AC10 =====
  await section('AC10: nome, e-mail, fundos e tokens nunca em console, URL, título, storage nem Referer', async () => {
    const d = await open({ pending: pend('v1', 'v1'), clock: 'run' }); const p = d.page;
    await d.convite(); await d.semearAceite({ terms: 'v1', privacy: 'v1' }); await d.enviar(); await d.h1(H1_OKV);
    const t = await allText(p);
    check('AC10 nome e fundos do servidor não estão no DOM, no título nem na URL', !t.includes(NOME_SEG) && !t.includes(FUNDO_SEG) && !(await p.title()).includes(NOME_SEG) && !p.url().includes(NOME_SEG));
    const s = await stor(p);
    check('AC10 localStorage só com a chave do Auth; sessionStorage sem token do convite, aceite, nome ou fundos', (await locKeys(p)).join() === KEY_AUTH && !s.session.includes(TOKEN) && !s.session.includes(NOME_SEG) && !s.local.includes(NOME_SEG) && !s.local.includes(FUNDO_SEG), s);
    check('AC10 a URL e o título não têm e-mail, token do convite nem tokens de sessão', ![TOKEN, EMAIL, ACC1, REFRESH].some((x) => p.url().includes(x) || p.url().includes(encodeURIComponent(x))) && !(await p.title()).includes('@'));
    check('AC10 nenhuma URL de requisição tem nome, fundos, e-mail ou token do convite', !d.reqs.some((r) => [NOME_SEG, FUNDO_SEG, TOKEN, EMAIL, encodeURIComponent(EMAIL)].some((x) => r.url.includes(x))));
    check('AC10 nenhum Referer (no-referrer)', d.reqs.every((r) => r.referer === ''), d.reqs.filter((r) => r.referer).map((r) => r.referer));
    check('AC10 o token do convite só vai no corpo de invest_invite_get e invest_claim (nunca na URL)', d.sb().filter((r) => (r.post || '').includes(TOKEN)).every((r) => /\/rpc\/invest_(claim|invite_get)$/.test(r.url)) && d.sb().filter((r) => (r.post || '').includes(TOKEN)).length >= 1);
    await p.clock.fastForward(3500); await d.h1(H1_SOON);
    const perfil = await p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getPerfil()), V);
    check('AC10 o perfil existe só na memória da aba (nome e fundos)', !!perfil && perfil.name === NOME_SEG);
    await sairPeloPainel(p, d); await d.h1(H1_ENTRAR);
    const perfil2 = await p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getPerfil()), V);
    check('AC10 "Sair" apaga o perfil da memória', perfil2 === null);
    check('AC10 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    const fonte = ['js/lib/api.js', 'js/views/vincular.js', 'js/lib/estado.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC10 o código novo não usa console.*, innerHTML, eval nem escreve em localStorage', !/console\./.test(fonte) && !/innerHTML|eval\(|insertAdjacentHTML|document\.write/.test(fonte) && !/localStorage\.setItem/.test(fonte.replace(/pickStorage[\s\S]*?\n}\n/, '')));
  });

  // ===== AC11 =====
  await section('AC11: todo botão e link leva ao destino previsto; "Sair" encerra a sessão', async () => {
    const estados = [
      ['carregando', { claim: () => ({ hang: true }) }, async (x) => { await x.logar(); await x.h1(H1_VINC); }],
      ['erro de rede', { claim: () => ERRO('x', 500) }, async (x) => { await x.logar(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['sucesso', {}, async (x) => { await x.logar(); await x.h1(H1_OKV); }],
      ['sem acesso', { me: () => ERRO('forbidden') }, async (x) => { await x.logar(); await x.h1(H1_SEM); }],
      ['painel', {}, async (x) => { await x.logar(); await x.h1(H1_OKV); await x.page.click('#invest a:has-text("Ir para o painel")'); await x.h1(H1_SOON); }],
    ];
    for (const [nome, opts, fn] of estados) {
      const x = await open(opts); await fn(x);
      const n = await x.page.locator('#invest a, #invest button').count();
      check(`AC11 estado "${nome}": tem saída (links e botões: ${n})`, n >= 2, n);
      if (nome === 'painel') await sairPeloPainel(x.page, x); else { await x.page.click('#invest button:has-text("Sair")'); if (nome === 'sem acesso') await x.page.click('.iv-modal button:text-is("Sair"):visible'); } /* 1.7: "Sair" da tela Sem acesso (padrão) confirma no modal da 1.6 */
      await x.h1(H1_ENTRAR);
      check(`AC11 estado "${nome}": "Sair" = 1 logout, chave do Auth apagada, #/entrar com o formulário`, x.calls.logout.length === 1 && !(await locKeys(x.page)).includes(KEY_AUTH) && await x.hash() === '#/entrar' && await x.page.locator('#email').count() === 1, [x.calls.logout.length, await locKeys(x.page), await x.hash()]);
      await x.go('#/vincular'); await x.h1(H1_ENTRAR);
      check(`AC11 estado "${nome}": depois de sair, #/vincular não abre sem sessão`, await x.hash() === '#/entrar');
      await x.close();
    }
    const r = await open(); await r.logar(); await r.h1(H1_OKV);
    await r.page.click('#invest footer a:has-text("Termos e Privacidade")'); await r.h1('Termos de uso');
    check('AC11 rodapé "Termos e Privacidade" leva a #/termos (1.8, informativa, com saída "Voltar")', await r.hash() === '#/termos' && await r.page.locator('#invest a:text-is("Voltar")').count() === 1);
    await r.close();
    // Sair com o Auth fora do ar: a chave local é apagada à mão
    const o = await open({ claim: () => ({ hang: true }) }); await o.logar(); await o.h1(H1_VINC);
    await o.page.context().route((u) => u.host === SB_HOST && u.pathname === '/auth/v1/logout', (rt) => rt.abort('failed'));
    await o.page.click('#invest button:has-text("Sair")'); await o.h1(H1_ENTRAR);
    check('AC11 "Sair" com o Auth fora do ar: a chave local é apagada e a tela volta a #/entrar', !(await locKeys(o.page)).includes(KEY_AUTH) && await o.hash() === '#/entrar');
    await o.close();
    // outra aba sai durante a tela de passagem
    const t = await open({ claim: () => ({ hang: true }) }); await t.logar(); await t.h1(H1_VINC);
    await t.page.evaluate((k) => { localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: null })); }, KEY_AUTH);
    await t.h1(H1_ENTRAR);
    check('AC11 logout em outra aba durante o vínculo: vai a #/entrar com o aviso de sessão terminada', (await t.text()).includes(T_SESSAO));
    await t.close();
  });

  // ===== AC12 =====
  await section('AC12: larguras 320 a 2560 (+160), só teclado, h1 com foco, contraste AA, role=alert, alvos de 44 px', async () => {
    const AV = { pending: pend('v1', 'v1'), accept: () => ERRO('version_unavailable') };
    const ESTADOS = [
      ['carregando', { claim: () => ({ hang: true }) }, async (x) => { await x.logar(); await x.h1(H1_VINC); }],
      ['erro-rede', { claim: () => ERRO('x', 500) }, async (x) => { await x.logar(); await x.page.waitForSelector('#invest .iv-msg[role=alert] > *'); }],
      ['sucesso', { clock: 'frozen' }, async (x) => { await x.logar(); await x.page.clock.runFor(100); await x.h1(H1_OKV); }],
      ['sucesso-aviso-aceite', { ...AV }, async (x) => { await x.irEntrar(); await x.semearAceite({ terms: 'v1', privacy: 'v1' }); await x.enviar(); await x.h1(H1_OKV); }],
      ['sem-acesso-padrao', { me: () => ERRO('forbidden') }, async (x) => { await x.logar(); await x.h1(H1_SEM); }],
      ['sem-acesso-outro-email', { claim: () => ERRO('invite_unavailable'), me: () => ERRO('forbidden'), rpc: () => ({ json: { ...VALID, email: 'a'.repeat(60) + '.' + 'b'.repeat(60) + '@' + 'c'.repeat(80) + '.com.br' } }) }, async (x) => { await x.convite(); await x.enviar(); await x.h1(H1_SEM); }],
      ['painel-em-breve', {}, async (x) => { await x.logar(); await x.h1(H1_OKV); await x.page.click('#invest a:has-text("Ir para o painel")'); await x.h1(H1_SOON); }],
    ];
    // o estado "sucesso" usa relógio congelado para a captura não avançar ao painel
    for (const w of [...WIDTHS, 160]) {
      const falhas = [];
      for (const [nome, opts, fn] of ESTADOS) {
        const x = await open({ w, h: w >= 1024 ? 900 : 800, ...opts });
        await fn(x); await x.page.waitForTimeout(60);
        const m = await x.page.evaluate(MEDIR);
        if (w === 320 || w === 1280 || w === 160 || w === 2560) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        if (!(m.sw <= m.vw && m.bad.length === 0)) falhas.push([nome, m.sw, m.vw, m.bad]);
        if (x.errosReais().length) falhas.push([nome, 'erros', x.errosReais()]);
        await x.close();
      }
      check(`AC12 ${w}px: ${ESTADOS.length} estados sem rolagem horizontal, sem corte e sem erro de console`, falhas.length === 0, falhas);
    }
    // h1 com foco, alvos, role=alert e contraste por estado e tema
    for (const scheme of ['light', 'dark']) {
      for (const [nome, opts, fn] of ESTADOS) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC12 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        if (scheme === 'light') {
          check(`AC12 ${nome}: h1 com foco, alvos >= 44 px, título único`, await focusedTag(x.page) === 'H1' && (await x.page.evaluate(ALVOS)).length === 0 && /· Lottus Invest$/.test(await x.page.title()), [await focusedTag(x.page), await x.page.evaluate(ALVOS), await x.page.title()]);
          if (nome.startsWith('erro') || nome.includes('aviso')) check(`AC12 ${nome}: mensagem de erro em role=alert`, await x.page.locator('#invest [role=alert] .iv-alert').count() === 1);
        }
        await x.close();
      }
    }
    // só teclado: sucesso -> Tab: "Ir para o painel", "Sair", rodapé; Enter no link; foco visível
    const k = await open({ pending: pend('v1', 'v1'), accept: () => ERRO('version_unavailable') }); const p = k.page;
    await k.irEntrar(); await k.semearAceite({ terms: 'v1', privacy: 'v1' }); await k.enviar(); await k.h1(H1_OKV);
    const ordem = [];
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; })); }
    check('AC12 só teclado: Tab percorre "Ir para o painel", "Sair" e o rodapé, com foco visível', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['Ir para o painel', 'Sair', 'Termos e Privacidade']) && ordem.every((o) => o[1] && o[2]), ordem);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); await k.h1(H1_SOON);
    check('AC12 só teclado: Enter em "Ir para o painel" leva ao Painel e o h1 recebe o foco', await k.hash() === '#/painel' && await focusedTag(p) === 'H1');
    /* ordem real de Tab (sem focus()): do h1 do Painel, Shift+Tab passa pelo avatar e chega ao item "Conta" da sidenav; Enter abre #/conta */
    const volta = []; for (let i = 0; i < 4 && !volta.includes('Conta'); i++) { await p.keyboard.press('Shift+Tab'); volta.push(await p.evaluate(() => { const a = document.activeElement; return a.matches('.nav-btn') ? a.textContent.trim() : (a.getAttribute('aria-label') || a.className || a.tagName); })); }
    check('AC12 só teclado: Shift+Tab a partir do h1 do Painel passa pelo avatar e chega em "Conta" (ordem real de Tab, sem focus())', volta.length === 2 && volta[1] === 'Conta', volta);
    await p.keyboard.press('Enter'); await k.h1(H1_CONTA);
    check('AC12 só teclado: Tab + Enter em "Conta" (painel) abre #/conta (1.6)', await k.hash() === '#/conta');
    await p.click('#invest button:text-is("Sair"):visible'); await p.click('.iv-modal button:text-is("Sair"):visible'); await k.h1(H1_ENTRAR);
    check('AC12 "Sair" da Conta encerra a sessão', k.calls.logout.length === 1 && await k.hash() === '#/entrar');
    await k.close();
    // erro: Tentar de novo por teclado; zoom 200% e celular deitado
    const e = await open({ claim: (n) => (n === 1 ? ERRO('x', 500) : { json: { linked: 1, accounts: 1 } }) }); await e.logar(); await e.page.waitForSelector('#invest .iv-msg[role=alert] > *');
    await e.page.keyboard.press('Tab'); check('AC12 no erro, o primeiro Tab cai em "Tentar de novo"', (await e.page.evaluate(() => document.activeElement.textContent)) === 'Tentar de novo');
    await e.page.keyboard.press('Enter'); await e.h1(H1_OKV);
    await e.close();
    const ls = await open({ w: 667, h: 320, claim: () => ERRO('x', 500) }); await ls.logar(); await ls.page.waitForSelector('#invest .iv-msg[role=alert] > *'); const ml = await ls.page.evaluate(MEDIR);
    check('AC12 celular deitado 667x320: sem rolagem horizontal e sem corte', ml.sw <= ml.vw && ml.bad.length === 0, ml);
    await ls.close();
    const mo = await open({ reduced: true }); await mo.logar(); await mo.h1(H1_OKV);
    check('AC12 movimento reduzido: a tela abre normalmente', await mo.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
    await mo.close();
    lines.push('  (zoom 200% em 320 px simulado como viewport de 160 px; capturas em ' + SHOTS + ')');
  });

  // ===== AC13 =====
  await section('AC13: CSP, orçamento de JS, versão de cache, pré-carga e nada fora de apps/invest e scripts/invest-local', async () => {
    const d = await open(); const resp = await d.page.goto(ORIGIN + '/#/entrar'); await d.page.waitForSelector('#invest h1');
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC13 CSP estrita presente (sem unsafe-inline/eval, connect-src só o projeto)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp), csp);
    check('AC13 sem violação de CSP, erro de console ou de JS', d.errors.length === 0, d.errors);
    await d.close();
    check('AC13 JS carregado (gzip) <= 200 KB', jsGz && jsGz.total <= 200 * 1024, jsGz && jsGz.total);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check(`AC13 versão de cache única (?v=${V}) em index.html, CSS e todos os imports`, versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('AC13 index.html pré-carrega todos os módulos (inclui views/vincular.js e lib/estado.js)', real.every((f) => preload.includes(f)) && preload.includes('js/views/vincular.js') && preload.includes('js/lib/estado.js'), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC13 nenhum innerHTML, eval, console.* nem script inline no front', !/innerHTML|\beval\(|\bconsole\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)[^>]*>[^<]/.test(html));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/)/.test(f));
      check('AC13 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
    }
  });

  // ===== AC14 =====
  await section('AC14: migração 2: mfa_required (código e repetição), aceite parcial e terms_pending', async () => {
    const COD = '123456';
    const codigo = async (d) => { await d.h1(H1_CODIGO); await d.page.fill('#codigo', COD); await d.page.click('button[type=submit]'); };
    const chaves = (r) => JSON.stringify(Object.keys(body(r)).sort());
    // O login já entrega aal2 (o front não barra); o servidor simulado responde mfa_required até o código ser verificado, como a migração 2 faz com uma sessão aal1.
    // mfa_required em invest_me: passo do código e depois repete invest_me (o claim não se repete)
    let a; const am = await open({ login: () => SESSAO_AAL2, me: (n) => (a.calls.verify.length ? ME_OK : ERRO('mfa_required')) }); a = am;
    await am.logar(); await codigo(am); await am.h1(H1_OKV);
    check('AC14 mfa_required em invest_me: passo do código, 1 verificação, invest_me repetido (2) e claim só 1', am.calls.verify.length === 1 && am.calls.me.length === 2 && am.calls.claim.length === 1, [am.calls.verify.length, am.calls.me.length, am.calls.claim.length]);
    check('AC14 mfa_required: o código não vai a URL, storage nem console; sem erro de JS', !(await allText(am.page)).includes(COD) && !(await stor(am.page)).local.includes(COD) && !(await stor(am.page)).session.includes(COD) && am.errosReais().length === 0, am.errosReais());
    await am.close();
    // "Usar outro e-mail" no passo do código: encerra a sessão e volta à entrada
    const ao = await open({ login: () => SESSAO_AAL2, me: () => ERRO('mfa_required') }); await ao.logar(); await ao.h1(H1_CODIGO);
    await ao.page.click('#invest button:text-is("Usar outro e-mail")'); await ao.h1(H1_ENTRAR);
    check('AC14 "Usar outro e-mail" no passo do código: volta a #/entrar sem verificar nada', await ao.hash() === '#/entrar' && ao.calls.verify.length === 0);
    await ao.close();
    // mfa_required no aceite: repete só o aceite (claim 1, me 1) com o mesmo corpo
    let c; const ac = await open({ login: () => SESSAO_AAL2, pending: pend('v1', 'v1'), accept: () => (c.calls.verify.length ? { json: {} } : ERRO('mfa_required')) }); c = ac;
    await ac.irEntrar(); await ac.semearAceite({ terms: 'v1', privacy: 'v1' }); await ac.enviar(); await codigo(ac); await ac.h1(H1_OKV);
    check('AC14 mfa_required no aceite: código, aceite repetido (2) com o mesmo corpo, sem repetir claim nem me', ac.calls.accept.length === 2 && ac.calls.accept[0].body === ac.calls.accept[1].body && ac.calls.claim.length === 1 && ac.calls.me.length === 1, [ac.calls.accept.length, ac.calls.claim.length, ac.calls.me.length]);
    check('AC14 mfa_required no aceite: o aceite da aba sai depois de gravado', !(await sessKeys(ac.page)).includes(KEY_ACEITE));
    await ac.close();
    // aceite parcial: só Termos / só Política pendentes -> só o kind pendente, com a versão do servidor
    for (const [nome, pe, esperado] of [['só Termos', pend('v2', null), '["p_terms_version"]'], ['só Política', pend(null, 'v3'), '["p_privacy_version"]'], ['os dois', pend('v2', 'v3'), '["p_privacy_version","p_terms_version"]']]) {
      const x = await open({ pending: pe }); await x.irEntrar();
      await x.semearAceite({ terms: pe.some((k) => k.kind === 'terms') ? 'v2' : 'v1', privacy: pe.some((k) => k.kind === 'privacy') ? 'v3' : 'v1' }); await x.enviar(); await x.h1(H1_OKV);
      const b = x.calls.accept.length ? body(x.calls.accept[0]) : {};
      check(`AC14 aceite parcial (${nome}): 1 chamada, só o(s) kind(s) pendente(s) e a versão do servidor`, x.calls.accept.length === 1 && chaves(x.calls.accept[0]) === esperado && (!b.p_terms_version || b.p_terms_version === 'v2') && (!b.p_privacy_version || b.p_privacy_version === 'v3'), x.calls.accept.map((r) => r.body));
      await x.close();
    }
    // retorno do aceite com pendência restante: vai a #/termos sem nova chamada ao aceite
    const rp = await open({ pending: pend('v1', 'v1'), accept: () => ({ json: { terms: 'v1', pending_legal: [{ kind: 'privacy', version: 'v9' }] } }) });
    await rp.irEntrar(); await rp.semearAceite({ terms: 'v1', privacy: 'v1' }); await rp.enviar(); await rp.h1('Termos e Privacidade');
    check('AC14 retorno do aceite com pendência: vai a #/termos (modo aceite), 1 aceite, sem painel', await rp.hash() === '#/termos' && rp.calls.accept.length === 1);
    await rp.close();
    // pending vazio: 0 chamadas de aceite (já coberto no AC7; aqui, com aceite semeado e sessão aal2)
    const pv = await open({ login: () => SESSAO_AAL2 }); await pv.irEntrar(); await pv.semearAceite({ terms: 'v1', privacy: 'v1' }); await pv.enviar(); await pv.h1(H1_OKV);
    check('AC14 pending vazio: 0 chamadas de aceite', pv.calls.accept.length === 0);
    await pv.close();
    // terms_pending em invest_me: #/termos em modo aceite (invest_legal_pending devolve o que falta)
    const tp = await open({ me: () => ERRO('terms_pending'), legal: () => ({ json: pend('v2', 'v2') }) }); await tp.logar(); await tp.page.waitForSelector('#aceite');
    check('AC14 terms_pending em invest_me: #/termos em modo aceite, 1 invest_legal_pending, 0 aceite', await tp.hash() === '#/termos' && tp.calls.legal.length === 1 && tp.calls.accept.length === 0, [await tp.hash(), tp.calls.legal.length]);
    await tp.close();
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [PWD, SEG_ACCESS, SEG_REFRESH, ACC1, ACC2, REFRESH, TOKEN];
    check('nenhuma mensagem de console contém senha, tokens, e-mail, nome, fundos ou token do convite', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL) || c.includes(NOME_SEG) || c.includes(FUNDO_SEG)), everyConsole.slice(0, 5));
    check('nenhuma URL de requisição contém senha, tokens, nome, fundos ou token do convite', !everyUrl.some((u) => [...segredos, NOME_SEG, FUNDO_SEG].some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer contém segredo', !everyReferer.some((r) => segredos.some((s) => r.includes(s)) || r.includes('iv_')));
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
