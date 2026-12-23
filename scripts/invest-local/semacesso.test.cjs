#!/usr/bin/env node
// Teste de navegador da seção Invest 1.7 (Sem acesso), AC1 a AC10 (inclui as correções I-030 da 1.6).
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (RPCs invest_me, invest_claim, invest_invite_get; GET /auth/v1/user, POST /auth/v1/factors, /factors/*/challenge e verify, DELETE /factors/*, POST /auth/v1/logout?scope=, /auth/v1/recover,
//  /auth/v1/token e a RPC invest_me). Nenhuma requisição sai da máquina; nada toca produção. O relógio do Playwright (page.clock) evita esperar 60 s e 1 hora.
// Capturas por largura vão para uma pasta temporária fora do repositório.
// Uso: node scripts/invest-local/semacesso.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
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
const H1_SEM = 'Sem acesso por enquanto';
const H1_CONVITE = 'Você foi convidado(a)';
const T_PADRAO = 'Esta conta ainda não está ligada a um cadastro de investidor. Peça um convite ao fundo para continuar.';
const T_CONVITE = 'Para criar sua conta, você precisa do link de convite enviado pelo fundo. Se já tem conta, entre.';
const T_NEUTRO = 'Fale com o fundo pelo canal em que você recebeu o convite.';
const EMAIL_CONV = 'outra.pessoa@empresa.com.br';
const MASCARA = 'o***@e***.com.br';
const FORBIDDEN = { status: 400, json: { code: 'P0001', details: null, hint: null, message: 'forbidden' } };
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
const ERRO_RPC = (msg, status = 400) => ({ status, json: { code: 'P0001', details: null, hint: null, message: msg } });

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal ('aal1' | 'aal2'), factors (lista inicial), semSessao, sessaoExpirada, clock, reduced, seed ({ local, session }),
//       me, getUser, enroll, verify, unenroll, logout, recover (funções (n, ...) => resposta)
async function open({ w = 390, h = 800, scheme = 'light', aal, factors = [], semSessao, sessaoExpirada, clock, reduced, seed, me, getUser, enroll, verify, unenroll, logout, recover, noLocal, contato, claim, invite, legal } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, factors: factors.slice(), calls: { legal: [], me: [], getUser: [], enroll: [], challenge: [], verify: [], unenroll: [], logout: [], recover: [], token: [], claim: [], invite: [] }, errors: [], js: [], reqs: [], pages: [],
    meFn: me || (() => ME_OK), legalFn: legal || (() => ({ json: [] })), getUserFn: getUser || null, enrollFn: enroll || null, verifyFn: verify || null, unenrollFn: unenroll || null, logoutFn: logout || (() => null), recoverFn: recover || (() => OK_VAZIO), claimFn: claim || (() => OK_VAZIO), inviteFn: invite || (() => ({ json: null })), aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  const sess = sessao(d.aalAtual, d.factors, sessaoExpirada ? 1 : undefined);
  if (!semSessao) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); for (const [k, v] of Object.entries(x.seed.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.seed.session || {})) sessionStorage.setItem(k, v); } }, { k: KEY_AUTH, v: JSON.stringify(sess), seed: seed || {} });
  else if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); for (const [k, v] of Object.entries(x.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.session || {})) sessionStorage.setItem(k, v); } }, seed);
  if (noLocal) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('bloqueado'); } }); });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (contato !== undefined && /\/js\/config\.js/.test(u)) { return route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8').replace(/contatoFundo: '[^']*'/, 'contatoFundo: ' + JSON.stringify(contato)) }); }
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
    if (u.pathname === '/rest/v1/rpc/invest_claim') { d.calls.claim.push(rec); return answer(route, d.claimFn(d.calls.claim.length, body())); }
    if (u.pathname === '/rest/v1/rpc/invest_invite_get') { d.calls.invite.push(rec); return answer(route, d.inviteFn(d.calls.invite.length, body())); }
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { d.calls.legal.push(rec); return answer(route, d.legalFn(d.calls.legal.length, rec)); } /* 1.8: quem está logado e abre #/termos consulta os pendentes; por padrão, nenhum */
    if (u.pathname === '/rest/v1/rpc/invest_painel') return answer(route, { json: { as_of: '2026-12-10', selected: null, funds: [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Exemplo' }], totals: [], positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } }); /* 2.4 a 2.7: #/painel deixou de ser "em breve"; as suítes da Parte 1 só precisam de um painel vazio válido */
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') return answer(route, { json: [] }); /* tela Conta: termos aceitos (só leitura) */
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
  d.btn = (t) => page.locator(`#invest button:text-is("${t}"):visible`); /* o "Sair" do menu do avatar (casca) fica oculto até abrir */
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
(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-semacesso-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;
  const AVISO = '#invest .iv-msg > .iv-alert';
  const NOME_CONV = 'Pessoa Outra';
  const CONV = (email) => () => ({ json: { name: NOME_CONV, email: email || EMAIL_CONV, fund: FUNDO } });
  const SEEDTOK = { session: { [KEY_TOKEN]: TOKEN_CONVITE } };
  const nSb = (d) => d.sb().length;
  const meCalls = (d) => d.calls.me.length;
  const irSem = async (d) => { await d.go('#/sem-acesso'); await d.h1(H1_SEM); };
  const corpo = (d) => d.page.locator('#invest .iv-lead[role=status]').first().innerText();
  const paraConvite = async (d) => { await d.go('#/convite'); await d.h1(H1_CONVITE); };
  const clicarSair = async (d) => { await d.btn('Sair').click(); await d.page.waitForSelector('.iv-modal'); };

  // ===== AC1 =====
  await section('AC1: vindo do vínculo (1.4) e da Conta (1.6): variante certa sem nova chamada', async () => {
    // padrão, pelo vínculo: claim ok, me forbidden
    const d = await open({ me: () => FORBIDDEN }); const p = d.page;
    await d.go('#/vincular'); await d.h1(H1_SEM); await p.waitForTimeout(400);
    check('AC1 vínculo -> #/sem-acesso variante padrão com o texto exato', await d.hash() === '#/sem-acesso' && await corpo(d) === T_PADRAO, [await d.hash(), await corpo(d)]);
    check('AC1 sem nova chamada: invest_me só 1 vez (a do vínculo), invest_claim 1', meCalls(d) === 1 && d.calls.claim.length === 1, [meCalls(d), d.calls.claim.length]);
    const antes = nSb(d); await p.waitForTimeout(300);
    check('AC1 nenhuma requisição ao Supabase depois que a tela abriu', nSb(d) === antes);
    check('AC1 h1 "Sem acesso por enquanto" com foco, título "Sem acesso · Lottus Invest", conteúdo em role=status', await focusedTag(p) === 'H1' && await p.title() === 'Sem acesso · Lottus Invest' && await p.locator('#invest [role=status].iv-lead').count() === 1, [await focusedTag(p), await p.title()]);
    check('AC1 padrão não mostra e-mail algum', !(await d.text()).includes('@'));
    check('AC1 sem erro de console, JS ou CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // e-mail diferente, pelo vínculo (convite em cache da 1.1, de outro e-mail)
    const o = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV() }); const q = o.page;
    await paraConvite(o); await o.setHash('#/vincular'); await o.h1(H1_SEM); await q.waitForTimeout(300);
    const t = await o.text(); const html = await o.html();
    check(`AC1 e-mail diferente: texto "Este convite é para outro e-mail (${MASCARA}). Saia e entre com o e-mail correto."`, await corpo(o) === `Este convite é para outro e-mail (${MASCARA}). Saia e entre com o e-mail correto.`, await corpo(o));
    check('AC1 e-mail diferente: só o e-mail mascarado; o e-mail completo e a parte local nunca aparecem (DOM, título, URL)', !t.includes(EMAIL_CONV) && !html.includes('outra.pessoa') && !(await q.title()).includes('outra') && !q.url().includes('outra') && !html.includes(NOME_CONV), t);
    check('AC1 e-mail diferente: sem nova chamada (me 1, invite 1, claim 1)', meCalls(o) === 1 && o.calls.invite.length === 1 && o.calls.claim.length === 1, [meCalls(o), o.calls.invite.length, o.calls.claim.length]);
    check('AC1 e-mail diferente: botão "Sair e entrar com outro e-mail" (e não "Sair")', await o.btn('Sair e entrar com outro e-mail').count() === 1 && await o.btn('Sair').count() === 0);
    await o.close();

    // convite do MESMO e-mail da sessão: variante padrão
    const s = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV(EMAIL) });
    await paraConvite(s); await s.setHash('#/vincular'); await s.h1(H1_SEM);
    check('AC1 convite do mesmo e-mail da sessão: variante padrão', await corpo(s) === T_PADRAO);
    await s.close();

    // pela Conta (1.6)
    const c = await open({ me: () => FORBIDDEN }); await c.go('#/conta'); await c.h1(H1_SEM); await c.page.waitForTimeout(300);
    check('AC1 Conta (forbidden) -> #/sem-acesso padrão, 1 invest_me no total', await c.hash() === '#/sem-acesso' && await corpo(c) === T_PADRAO && meCalls(c) === 1, [await c.hash(), meCalls(c)]);
    await c.close();
  });

  // ===== AC2 =====
  await section('AC2: F5 ou link direto com sessão: 1 invest_me', async () => {
    const f = await open({ me: () => FORBIDDEN }); const p = f.page;
    await f.go('#/sem-acesso'); await p.waitForSelector('#invest h1');
    await f.h1(H1_SEM); await p.waitForTimeout(300);
    check('AC2 forbidden -> variante padrão, exatamente 1 invest_me (sem argumentos) e nenhum claim', await corpo(f) === T_PADRAO && meCalls(f) === 1 && (f.calls.me[0].body === '{}' || !f.calls.me[0].body) && f.calls.claim.length === 0, [meCalls(f), f.calls.me.map((c) => c.body)]);
    await p.reload(); await f.h1(H1_SEM); await p.waitForTimeout(200);
    check('AC2 F5 na tela (memória some): mais 1 invest_me, total 2', meCalls(f) === 2 && await corpo(f) === T_PADRAO, meCalls(f));
    await f.close();

    const carr = await open({ me: () => ({ hang: true }) }); await carr.go('#/sem-acesso'); await carr.h1('Verificando seu acesso…');
    check('AC2 enquanto espera: h1 "Verificando seu acesso…" com spinner role=status e foco no h1', await carr.page.locator('#invest .spinner[role=status]').count() === 1 && await focusedTag(carr.page) === 'H1');
    await carr.close();

    const ok = await open({ me: () => ME_OK }); await ok.go('#/sem-acesso'); await ok.h1(H1_SOON);
    check('AC2 sucesso (cadastro existe) -> #/painel, 1 invest_me', await ok.hash() === '#/painel' && meCalls(ok) === 1, [await ok.hash(), meCalls(ok)]);
    check('AC2 sucesso: o perfil vai para a memória (estado.js), nenhum dado de investimento na tela', (await estadoPerfil(ok.page) || {}).name === NOME && !/R\$/.test(await ok.text()) /* (2.3) o Painel real mostra o nome do fundo na topbar; "nenhum dado de investimento" vale como nenhum valor em R$ */);
    await ok.close();

    const u = await open({ me: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await u.go('#/sem-acesso'); await u.h1(H1_ENTRAR); await u.page.waitForSelector(AVISO);
    check(`AC2 401 -> #/entrar com o aviso "${T_SESSAO}", 1 invest_me, signOut local, chave do Auth apagada`, await u.hash() === '#/entrar' && await u.page.locator(AVISO).innerText() === T_SESSAO && meCalls(u) === 1 && u.calls.logout.length === 1 && !(await stor(u.page)).local.includes(KEY_AUTH), [await u.hash(), u.calls.logout.length]);
    await u.close();

    for (const [nome, falha, texto] of [['500', ERRO500, T_SERVIDOR], ['rede', REDE, T_REDE]]) {
      const r = await open({ me: (n) => (n === 1 ? falha : FORBIDDEN) }); await r.go('#/sem-acesso'); await r.h1(H1_SEM);
      await r.page.waitForSelector('#invest [role=alert] .btn:text-is("Tentar de novo")');
      check(`AC2 ${nome}: erro "${texto}" com "Tentar de novo" (role=alert), 1 invest_me`, (await r.alertText()).includes(texto) && meCalls(r) === 1 && await focusedTag(r.page) === 'H1', await r.alertText());
      check(`AC2 ${nome}: com erro a tela não afirma "sem acesso" nem mostra Sair`, !(await r.text()).includes(T_PADRAO) && await r.btn('Sair').count() === 0);
      await r.page.click('#invest [role=alert] .btn:text-is("Tentar de novo")'); await r.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_PADRAO, { timeout: 4000 });
      check(`AC2 ${nome}: "Tentar de novo" = 1 chamada (total 2) e mostra a variante padrão`, meCalls(r) === 2, meCalls(r));
      await r.close();
    }
    // clique repetido no mesmo instante: 1 chamada
    const dup = await open({ me: (n) => (n === 1 ? ERRO500 : { ...FORBIDDEN, delay: 500 }) }); await dup.go('#/sem-acesso'); await dup.h1(H1_SEM);
    await dup.page.waitForSelector('#invest [role=alert] .btn');
    await dup.page.evaluate(() => { const b = document.querySelector('#invest [role=alert] .btn'); b.click(); b.click(); b.click(); });
    await dup.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_PADRAO, { timeout: 4000 });
    check('AC2 três cliques no mesmo instante em "Tentar de novo": só 1 chamada (total 2)', meCalls(dup) === 2, meCalls(dup));
    await dup.close();

    // e-mail diferente por link direto, com o convite ainda no cache da aba
    const o = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV() });
    await paraConvite(o); await o.setHash('#/sem-acesso'); await o.h1(H1_SEM); await o.page.waitForTimeout(300);
    check(`AC2 link direto com convite em cache de outro e-mail: variante e-mail diferente (${MASCARA}), 1 invest_me, convite não consultado de novo`, (await corpo(o)).includes(`(${MASCARA})`) && meCalls(o) === 1 && o.calls.invite.length === 1, [await corpo(o), meCalls(o), o.calls.invite.length]);
    await o.page.reload(); await o.h1(H1_SEM);
    check('AC2 F5 perde o cache do convite: volta à variante padrão (sem e-mail), token continua na aba', await corpo(o) === T_PADRAO && (await stor(o.page)).session.includes(KEY_TOKEN), await corpo(o));
    await o.close();

    // MFA pendente: a entrada pede o código; nenhuma chamada de dados
    const m = await open({ aal: 'aal1', factors: [fator(FATOR, 'verified')] }); await m.go('#/sem-acesso'); await m.page.waitForFunction(() => location.hash === '#/entrar', null, { timeout: 5000 });
    await m.page.waitForTimeout(200);
    check('AC2 sessão com código de duas etapas pendente: vai a #/entrar sem chamar invest_me', await m.hash() === '#/entrar' && meCalls(m) === 0, [await m.hash(), meCalls(m)]);
    await m.close();
  });

  // ===== AC3 =====
  await section('AC3: sem sessão: variante "precisa de convite"', async () => {
    const d = await open({ semSessao: true }); const p = d.page;
    await d.go('#/sem-acesso'); await d.h1(H1_SEM);
    check('AC3 texto exato e 0 requisições ao Supabase', await corpo(d) === T_CONVITE && nSb(d) === 0, [await corpo(d), nSb(d)]);
    check('AC3 sem convite na aba: só "Entrar" (#/entrar), sem "Voltar ao convite", sem aviso de sessão', await p.locator('#invest a.btn').count() === 1 && await p.locator('#invest a.btn').getAttribute('href') === '#/entrar' && await d.btn('Sair').count() === 0 && await p.locator(AVISO).count() === 0);
    await p.click('#invest a.btn:text-is("Entrar")'); await d.h1(H1_ENTRAR);
    check('AC3 "Entrar" leva à entrada', await d.hash() === '#/entrar');
    await d.close();

    const c = await open({ semSessao: true, seed: SEEDTOK, invite: CONV() }); await irSem(c);
    const links = await c.page.locator('#invest a.btn').evaluateAll((a) => a.map((x) => [x.textContent, x.getAttribute('href')]));
    check('AC3 com convite na aba: "Voltar ao convite" (#/convite) e "Entrar" (#/entrar), nessa ordem', JSON.stringify(links) === JSON.stringify([['Voltar ao convite', '#/convite'], ['Entrar', '#/entrar']]), links);
    await c.page.click('#invest a.btn:text-is("Voltar ao convite")'); await c.h1(H1_CONVITE);
    check('AC3 "Voltar ao convite" abre o convite (token da aba)', await c.hash() === '#/convite' && c.calls.invite.length === 1);
    await c.close();

    // sessão guardada mas já expirada e sem renovação: também cai em "precisa de convite" ou entrada, sem beco
    const e = await open({ sessaoExpirada: true }); await e.go('#/sem-acesso');
    await e.page.waitForFunction(() => document.querySelector('#invest h1') && document.querySelector('#invest h1').textContent !== 'Verificando seu acesso…', null, { timeout: 5000 });
    check('AC3 sessão expirada sem renovação: "precisa de convite" com "Entrar" e 0 invest_me', await corpo(e) === T_CONVITE && await e.page.locator('#invest a.btn:text-is("Entrar")').count() === 1 && meCalls(e) === 0, [await corpo(e), meCalls(e)]);
    await e.close();
  });

  // ===== AC4 =====
  await section('AC4: Sair (padrão) com modal da 1.6 e limpeza total; "Sair e entrar com outro e-mail" mantém o convite', async () => {
    const seed = { session: { [KEY_TOKEN]: TOKEN_CONVITE, [KEY_ACEITE]: '{"terms":"v1","privacy":"v1"}' }, local: { [KEY_REENVIO]: '{"t":[1]}', [KEY_REC]: '{"t":[2]}', 'lottus.invest.outra': 'x' } };
    const d = await open({ me: () => FORBIDDEN, seed }); const p = d.page;
    await irSem(d);
    await clicarSair(d);
    check('AC4 "Sair" abre o modal da 1.6 ("Sair da conta?", role=dialog, aria-modal, foco em Cancelar) e a página fica inerte', await p.locator('.iv-modal[role=dialog][aria-modal=true] h2').innerText() === 'Sair da conta?' && await focusedTxt(p) === 'Cancelar' && d.calls.logout.length === 0);
    await p.keyboard.press('Escape');
    check('AC4 Esc cancela, o modal some, o foco volta a "Sair", nada saiu', await p.locator('.iv-modal').count() === 0 && await focusedTxt(p) === 'Sair' && d.calls.logout.length === 0);
    await clicarSair(d); await d.modalBtn('Sair').click(); await d.h1(H1_ENTRAR);
    const s = await stor(p);
    check('AC4 confirmar: signOut local (1, scope=local), #/entrar, chave do Auth apagada', await d.hash() === '#/entrar' && d.calls.logout.length === 1 && d.calls.logout[0].scope === 'local' && !s.local.includes(KEY_AUTH), [await d.hash(), d.calls.logout.map((l) => l.scope)]);
    check('AC4 limpeza total: token do convite, aceite e demais chaves lottus.invest.* somem; só os contadores de reenvio e recuperação ficam', !s.session.includes(KEY_TOKEN) && !s.session.includes(KEY_ACEITE) && !s.local.includes('lottus.invest.outra') && s.local.includes(KEY_REENVIO) && s.local.includes(KEY_REC), s);
    await p.goBack(); await p.waitForTimeout(400);
    check('AC4 depois de sair, Voltar mostra no máximo a variante "precisa de convite" (nenhuma chamada nova a invest_me)', (await d.hash() !== '#/sem-acesso' || await corpo(d) === T_CONVITE) && meCalls(d) === 1, [await d.hash(), meCalls(d)]);
    await d.close();

    const o = await open({ me: () => FORBIDDEN, seed: { ...seed, session: { [KEY_TOKEN]: TOKEN_CONVITE } }, invite: CONV() });
    await paraConvite(o); await o.setHash('#/vincular'); await o.h1(H1_SEM);
    await o.btn('Sair e entrar com outro e-mail').click(); await o.h1(H1_ENTRAR);
    const t = await stor(o.page);
    check('AC4 e-mail diferente: sem modal, signOut local (1), #/entrar, token do convite mantido na aba, chave do Auth apagada', await o.hash() === '#/entrar' && o.calls.logout.length === 1 && o.calls.logout[0].scope === 'local' && t.session.includes(KEY_TOKEN + '=' + TOKEN_CONVITE) && !t.local.includes(KEY_AUTH), [await o.hash(), t]);
    check('AC4 e-mail diferente: a variante não ficou na memória (voltar a #/sem-acesso agora mostra "precisa de convite" com "Voltar ao convite")', await (async () => { await o.go('#/sem-acesso'); await o.h1(H1_SEM); return (await corpo(o)) === T_CONVITE && await o.page.locator('#invest a.btn:text-is("Voltar ao convite")').count() === 1; })());
    await o.page.click('#invest a.btn:text-is("Voltar ao convite")'); await o.h1(H1_CONVITE);
    check('AC4 e-mail diferente: o convite continua válido (abre sem nova consulta: cache e token da aba)', await o.hash() === '#/convite' && o.calls.invite.length === 1, o.calls.invite.length);
    await o.close();
  });

  // ===== AC5 =====
  await section('AC5: contato do fundo', async () => {
    const base = async (contato, estado) => { const x = await open({ me: () => FORBIDDEN, ...(contato !== undefined ? { contato } : {}), ...(estado || {}) }); await irSem(x); return x; };
    const sem = async (x, rot) => {
      const t = await x.text(); const html = await x.html();
      check(`AC5 ${rot}: texto neutro "${T_NEUTRO}", sem link mailto e sem "[preencher]" em lugar algum`, t.includes(T_NEUTRO) && await x.page.locator('#invest a[href^="mailto:"]').count() === 0 && !html.includes('preencher') && !(await x.page.title()).includes('preencher') && await x.page.locator('text=Falar com o fundo').count() === 0, t);
    };
    const a = await base(); await sem(a, 'config padrão ([preencher])');
    const cfgReal = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
    check('AC5 config.js entregue com contatoFundo: \'[preencher]\' (pendência registrada, nunca exibido)', /contatoFundo: '\[preencher\]'/.test(cfgReal));
    await a.close();
    for (const [v, rot] of [['', 'vazio'], ['   ', 'só espaços'], ['sem-arroba', 'sem @'], ['a@b', 'sem domínio com ponto'], ['fundo@lottus.com.br?subject=Oi&body=Maria', 'com parâmetros de mailto'], ['javascript:alert(1)@x.com', 'esquema perigoso'], ['"x"<y@z.com>', 'com aspas e ângulos'], ['[preencher]@x.com', 'com colchetes']]) {
      const x = await base(v); await sem(x, rot); await x.close();
    }
    const ok = await base('fundo@lottus.com.br'); const link = ok.page.locator('#invest a:text-is("Falar com o fundo")');
    const href = await link.getAttribute('href'); const rel = await link.getAttribute('rel');
    check('AC5 e-mail válido: botão "Falar com o fundo" com href mailto: só com o e-mail (sem assunto, corpo ou dado pessoal) e rel="noopener noreferrer"', href === 'mailto:fundo@lottus.com.br' && rel === 'noopener noreferrer' && !(await ok.text()).includes(T_NEUTRO), [href, rel]);
    check('AC5 e-mail válido: o link não carrega e-mail da sessão, nome nem token', !/maria|exemplo|iv_|\?|body|subject/i.test(href));
    check('AC5 o botão é um link de 44 px de altura no mínimo e fica depois de "Sair" na ordem do teclado', await link.evaluate((e) => e.getBoundingClientRect().height >= 44) && await ok.page.evaluate(() => { const b = [...document.querySelectorAll('#invest button.btn, #invest a.btn')].map((e) => e.textContent); return b.join('|'); }) === 'Sair|Falar com o fundo');
    await ok.close();
    const c = await open({ semSessao: true, contato: 'fundo@lottus.com.br' }); await irSem(c);
    check('AC5 o contato também aparece na variante "precisa de convite"', await c.page.locator('#invest a[href="mailto:fundo@lottus.com.br"]').count() === 1);
    await c.close();
    const e = await open({ me: (n) => (n === 1 ? ERRO500 : FORBIDDEN), contato: 'fundo@lottus.com.br' }); await e.go('#/sem-acesso'); await e.page.waitForSelector('#invest [role=alert] .btn');
    check('AC5 o contato também aparece na tela de erro (saída além de "Tentar de novo")', await e.page.locator('#invest a[href="mailto:fundo@lottus.com.br"]').count() === 1);
    await e.close();
  });

  // ===== AC6 =====
  await section('AC6: Termos e Privacidade sem beco sem saída', async () => {
    const d = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV() }); const p = d.page;
    await irSem(d);
    const f = p.locator('#invest footer a');
    check('AC6 rodapé "Termos e Privacidade" aponta a #/termos', await f.count() === 1 && await f.innerText() === 'Termos e Privacidade' && await f.getAttribute('href') === '#/termos');
    await f.click(); await d.h1('Termos de uso');
    check('AC6 #/termos (1.8) tem saída: "Voltar" leva de volta a #/sem-acesso', await d.hash() === '#/termos' && await p.locator('#invest a:text-is("Voltar")').getAttribute('href') === '#/sem-acesso');
    await p.goBack(); await d.h1(H1_SEM);
    check('AC6 Voltar do navegador devolve a #/sem-acesso', await d.hash() === '#/sem-acesso');
    await d.go('#/privacidade'); await d.h1('Política de Privacidade');
    check('AC6 #/privacidade também tem saída (Voltar e Ver Termos de uso)', await p.locator('#invest a:text-is("Voltar")').count() === 1 && await p.locator('#invest a.btn:text-is("Ver Termos de uso")').count() === 1);
    await d.close();
    const s = await open({ semSessao: true }); await irSem(s); await s.page.click('#invest footer a'); await s.h1('Termos de uso');
    check('AC6 sem sessão, #/termos (1.8) tem saída: "Voltar" leva a #/sem-acesso (a origem)', await s.page.locator('#invest a:text-is("Voltar")').getAttribute('href') === '#/sem-acesso');
    await s.close();
  });

  // ===== AC7 =====
  await section('AC7: nada sensível em console, URL, título, storage ou Referer', async () => {
    const d = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV() }); const p = d.page;
    await paraConvite(d); await d.setHash('#/vincular'); await d.h1(H1_SEM);
    const tudo = await allText(p); const s = await stor(p);
    const sensiveis = [EMAIL_CONV, 'outra.pessoa', NOME_CONV, NOME, FUNDO];
    check('AC7 DOM, título, URL e campos não contêm o e-mail completo do convite, nome nem fundo', !sensiveis.some((x) => tudo.includes(x)) || (tudo.includes(NOME_CONV) && false), sensiveis.filter((x) => tudo.includes(x)));
    const sSemChaves = (s.local + s.session).replace(new RegExp(KEY_AUTH + '=[^;]*;?'), '').replace(new RegExp(KEY_TOKEN + '=[^;]*;?'), '');
    check('AC7 storage (fora a sessão do Auth e o token do convite que a 1.1 já guarda): sem e-mail do convite, nome, fundo nem variante', !sensiveis.some((x) => sSemChaves.includes(x)) && !/sem-acesso|outro-email/.test(sSemChaves), sSemChaves);
    check('AC7 a tela não grava nada novo em storage (o mesmo conjunto de chaves antes e depois de abrir)', (await p.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)).sort().join())) === [KEY_AUTH, '__seeded', KEY_TOKEN].sort().join(), await p.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)).sort().join()));
    check('AC7 token do convite fora de URL e título', !p.url().includes('iv_') && !(await p.title()).includes('iv_'));
    check('AC7 nenhum "console" do app (sem erro, sem log)', d.errosReais().length === 0 && everyConsole.every((c) => !c.includes(EMAIL_CONV) && !c.includes(TOKEN_CONVITE) && !c.includes(NOME_CONV)), d.errors);
    await d.close();
    const x = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: () => ({ json: { name: '<img src=x onerror="window.__pwn=1">', email: 'a<b>@<img src=x onerror=window.__pwn=2>.com', fund: '<b>x</b>' } }) });
    await paraConvite(x); await x.setHash('#/vincular'); await x.h1(H1_SEM);
    check('AC7 convite hostil: nada executa nem cria tags (e-mail fora do formato cai na variante padrão)', await x.page.evaluate(() => window.__pwn === 0) && await x.page.locator('#invest img[src="x"], #invest b, #invest script').count() === 0 && await corpo(x) === T_PADRAO, [await x.page.evaluate(() => window.__pwn), await x.page.locator('#invest img[src="x"], #invest b, #invest script').count(), await corpo(x)]);
    await x.close();
    const y = await open({ me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV('o@e.<b>negrito</b>.com') });
    await paraConvite(y); await y.setHash('#/vincular'); await y.h1(H1_SEM);
    check('AC7 e-mail mascarado entra por textContent (sem tag nova)', await y.page.locator('#invest strong b, #invest b').count() === 0);
    await y.close();
  });

  // ===== AC8 =====
  const LONGO = 'o@e.' + 'x'.repeat(150) + '.com.br';
  const estados = [
    ['padrao', { me: () => FORBIDDEN }, async (x) => { await irSem(x); }],
    ['outro-email', { me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV() }, async (x) => { await paraConvite(x); await x.setHash('#/sem-acesso'); await x.h1(H1_SEM); }],
    ['outro-email-longo', { me: () => FORBIDDEN, seed: SEEDTOK, invite: CONV(LONGO) }, async (x) => { await paraConvite(x); await x.setHash('#/sem-acesso'); await x.h1(H1_SEM); }],
    ['precisa-convite', { semSessao: true }, async (x) => { await irSem(x); }],
    ['precisa-convite-com-token', { semSessao: true, seed: SEEDTOK, invite: CONV() }, async (x) => { await irSem(x); }],
    ['com-contato', { me: () => FORBIDDEN, contato: 'fundo@lottus.com.br' }, async (x) => { await irSem(x); }],
    ['carregando', { me: () => ({ hang: true }) }, async (x) => { await x.go('#/sem-acesso'); await x.h1('Verificando seu acesso…'); }],
    ['erro', { me: () => ERRO500 }, async (x) => { await x.go('#/sem-acesso'); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
    ['modal-sair', { me: () => FORBIDDEN }, async (x) => { await irSem(x); await clicarSair(x); }],
  ];
  await section('AC8: 320 a 2560 px e 160 px sem corte, teclado, h1 com foco, contraste AA, alvos de 44 px, movimento reduzido (capturas em ' + SHOTS + ')', async () => {
    const titulos = [];
    for (const w of WIDTHS) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ w, ...opts }); await fn(x);
        const m = await x.page.evaluate(MEDIR); const alvos = await x.page.evaluate(ALVOS);
        if (m.sw > m.vw || m.bad.length || alvos.length) check(`AC8 ${nome} @${w}: sem corte nem rolagem horizontal; alvos >= 44 px`, false, { sw: m.sw, vw: m.vw, bad: m.bad, alvos });
        else pass++;
        if (nome.startsWith('modal')) {
          const r = await x.page.evaluate(() => { const b = document.querySelector('.iv-modal').getBoundingClientRect(); return [b.left >= 0, b.right <= window.innerWidth, b.top >= 0 || document.querySelector('.iv-modal-back').scrollHeight > window.innerHeight]; });
          if (!r.every(Boolean)) check(`AC8 ${nome} @${w}: o modal cabe na janela`, false, r);
        }
        if (w === 320 || w === 1280 || w === 2560) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        if (w === 390) titulos.push(await x.page.title());
        await x.close();
      }
      lines.push(`  ok    AC8 @${w}: ${estados.length} estados medidos (rolagem horizontal, fora da borda, textos cortados, alvos de 44 px)`);
    }
    for (const [nome, opts, fn] of estados) {
      const x = await open({ w: 160, h: 700, ...opts }); await fn(x);
      const m = await x.page.evaluate(MEDIR);
      check(`AC8 ${nome} @160 px (zoom de 200% em 320): sem rolagem horizontal nem corte`, m.sw <= m.vw && m.bad.length === 0, m);
      await x.close();
    }
    for (const [nome, opts, fn] of estados) {
      const x = await open(opts); await fn(x);
      const h1s = await x.page.evaluate(() => document.querySelectorAll('#invest h1').length);
      check(`AC8 ${nome}: exatamente um h1 e título terminado em "Lottus Invest"`, h1s === 1 && /· Lottus Invest$/.test(await x.page.title()));
      await x.close();
    }
    for (const scheme of ['light', 'dark']) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC8 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        if (scheme === 'dark' && (nome === 'padrao' || nome === 'modal-sair')) await x.page.screenshot({ path: path.join(SHOTS, `escuro-${nome}.png`), fullPage: true });
        await x.close();
      }
    }
    // só teclado
    const k = await open({ me: () => FORBIDDEN, contato: 'fundo@lottus.com.br' }); const p = k.page; await irSem(k);
    check('AC8 h1 com foco ao abrir', await focusedTag(p) === 'H1');
    const ordem = []; for (let i = 0; i < 3; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; })); }
    check('AC8 só teclado: Tab percorre Sair, Falar com o fundo e Termos e Privacidade com foco visível', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['Sair', 'Falar com o fundo', 'Termos e Privacidade']) && ordem.every((o) => o[1] && o[2]), ordem);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter');
    check('AC8 só teclado: Enter em "Sair" abre o modal com o foco em "Cancelar"; Enter em Cancelar devolve o foco a "Sair"', await p.locator('.iv-modal').count() === 1 && await focusedTxt(p) === 'Cancelar');
    await p.keyboard.press('Enter');
    check('AC8 só teclado: o modal fechou e o foco voltou a "Sair"', await p.locator('.iv-modal').count() === 0 && await focusedTxt(p) === 'Sair');
    await k.close();
    // leitor de tela: link de pular leva ao h1
    const sk = await open({ me: () => FORBIDDEN }); await irSem(sk); await sk.page.focus('#skip'); await sk.page.keyboard.press('Enter');
    check('AC8 "Ir para o conteúdo" leva o foco ao h1', await focusedTag(sk.page) === 'H1');
    await sk.close();
    // movimento reduzido
    const mo = await open({ reduced: true, me: () => ({ hang: true }) }); await mo.go('#/sem-acesso'); await mo.h1('Verificando seu acesso…');
    const dur = await mo.page.evaluate(() => getComputedStyle(document.querySelector('#invest .spinner')).animationDuration);
    check('AC8 movimento reduzido: o spinner desacelera (animação de 2 s) e nada transiciona', dur === '2s', dur);
    await mo.close();
  });

  // ===== AC9 =====
  await section('AC9: correções da 1.6 (I-030)', async () => {
    // M1: modal em 160 px sem rolagem horizontal
    for (const w of [160, 200, 240, 320]) {
      for (const [rot, botao, ok] of [['Sair de todos os dispositivos', 'Sair de todos os dispositivos', 'Sair de todos'], ['Sair', 'Sair', 'Sair']]) {
        const x = await open({ w, h: 700 }); await x.irConta(); await x.btn(botao).click(); await x.page.waitForSelector('.iv-modal');
        const m = await x.page.evaluate(() => { const b = document.querySelector('.iv-modal-back'); const md = document.querySelector('.iv-modal'); const r = md.getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, backSw: b.scrollWidth, backCw: b.clientWidth, dentro: r.left >= 0 && r.right <= window.innerWidth, btn: [...md.querySelectorAll('button')].every((e) => { const q = e.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1; }) }; });
        check(`AC9 M1 modal "${rot}" @${w}: sem rolagem horizontal (documento e sobreposição), janela e botões dentro da tela`, m.sw <= m.vw && m.backSw <= m.backCw && m.dentro && m.btn, m);
        if (w === 160) await x.page.screenshot({ path: path.join(SHOTS, `m1-modal-${rot === 'Sair' ? 'sair' : 'global'}-160.png`) });
        await x.close();
      }
    }
    // B1: texto de servidor no logout global 5xx
    for (const [nome, logout, texto] of [['5xx', () => ERRO500, T_SERVIDOR], ['rede', () => REDE, T_REDE], ['400', () => ({ status: 400, json: { code: 400, error_code: 'bad_request', msg: 'x' } }), T_GERAL]]) {
      const x = await open({ logout }); await x.irConta(); await x.btn('Sair de todos os dispositivos').click(); await x.modalBtn('Sair de todos').click();
      await x.page.waitForSelector('#invest [role=alert] .btn');
      check(`AC9 B1 logout global ${nome}: "${texto}", sessão mantida, "Tentar de novo"`, (await x.alertText()).includes(texto) && await x.hash() === '#/conta' && (await stor(x.page)).local.includes(KEY_AUTH), await x.alertText());
      await x.close();
    }
    // B2: fator órfão
    const o = await open({ unenroll: (n) => (n === 1 ? ERRO500 : null) }); await o.irConta();
    await o.btn(BTN_ATIVAR).click(); await o.page.waitForSelector('#mfa-chave');
    await o.page.click('button:text-is("Cancelar")'); await o.page.waitForSelector(`#invest button:text-is("${BTN_ATIVAR}")`);
    check('AC9 B2 cancelar com DELETE falho: 1 tentativa, o fator f-novo-1 segue no servidor (órfão)', o.calls.unenroll.length === 1 && o.factors.some((f) => f.id === 'f-novo-1'), o.calls.unenroll.length);
    await o.btn(BTN_ATIVAR).click(); await o.page.waitForSelector('#mfa-chave');
    const ordemReq = o.sb().map((r) => r.method + ' ' + new URL(r.url).pathname).filter((x) => /factors/.test(x) && !/challenge|verify/.test(x));
    check('AC9 B2 a próxima inscrição remove o órfão ANTES de criar o novo (DELETE f-novo-1, depois POST)', o.calls.unenroll.length === 2 && o.calls.unenroll[1].url.endsWith('/f-novo-1') && o.calls.enroll.length === 2 && ordemReq.indexOf('DELETE /auth/v1/factors/f-novo-1') < ordemReq.lastIndexOf('POST /auth/v1/factors'), ordemReq);
    check('AC9 B2 no servidor sobra só o fator novo (f-novo-2), sem órfão', o.factors.length === 1 && o.factors[0].id === 'f-novo-2', o.factors.map((f) => f.id));
    await o.close();
    // B3: inert
    for (const [rot, fn] of [['Conta', async (x) => { await x.irConta(); await x.btn('Sair').click(); }], ['Sem acesso', async (x) => { await irSem(x); await clicarSair(x); }]]) {
      const x = await open({ me: rot === 'Sem acesso' ? () => FORBIDDEN : undefined }); await fn(x); await x.page.waitForSelector('.iv-modal');
      const r = await x.page.evaluate(() => ({ skip: document.getElementById('skip').inert, foot: !!document.querySelector('#invest footer').closest('[inert]'), page: document.querySelector('#invest .iv-page').inert, modal: !!document.querySelector('.iv-modal').closest('[inert]'), main: document.getElementById('invest').inert }));
      check(`AC9 B3 (${rot}) com o modal aberto: link de pular, rodapé e página estão inertes; o modal e o <main> não`, r.skip && r.foot && r.page && !r.modal && !r.main, r);
      for (let i = 0; i < 4; i++) await x.page.keyboard.press('Tab');
      check(`AC9 B3 (${rot}) Tab nunca sai do modal (4 Tabs)`, await x.page.evaluate(() => !!document.activeElement.closest('.iv-modal')));
      await x.page.keyboard.press('Escape');
      const depois = await x.page.evaluate(() => document.querySelectorAll('[inert]').length);
      check(`AC9 B3 (${rot}) ao fechar, nenhum elemento fica inerte`, depois === 0, depois);
      await x.close();
    }
  });

  // ===== AC10 =====
  await section('AC10: check.mjs, CSP, cache, pré-carga, sem console/innerHTML/eval, nada fora do escopo', async () => {
    const d = await open({ me: () => FORBIDDEN }); const resp = await d.page.goto(ORIGIN + '/#/sem-acesso'); await d.h1(H1_SEM);
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC10 CSP estrita (script-src \'self\' sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC10 sem violação de CSP, erro de console ou de JS', d.errosReais().length === 0, d.errosReais());
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((x, y) => x + y[1], 0) };
    await d.close();
    check('AC10 JS inicial comprimido (gzip) <= 200 KB', jsGz.total <= 200 * 1024, jsGz.total);
    let chk = ''; let chkOk = false;
    try { chk = execSync('node scripts/check.mjs', { cwd: REPO }).toString(); chkOk = /0 erro\(s\)/.test(chk); } catch (e) { chk = String(e.stdout || e.message).slice(-300); }
    check('AC10 node scripts/check.mjs: 0 erro(s)', chkOk, chk.trim().split('\n').slice(-3));
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check(`AC10 versão de cache única (?v=${V}) em index.html, CSS e todos os imports`, versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('AC10 index.html pré-carrega todos os módulos (inclui views/sem-acesso.js)', real.every((f) => preload.includes(f)) && preload.includes('js/views/sem-acesso.js'), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC10 nenhum innerHTML, eval, new Function, console.* nem script inline; detectSessionInUrl continua false', !/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function|console\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)/.test(html) && !/detectSessionInUrl: true/.test(fonte));
    const sem = fs.readFileSync(path.join(ROOT, 'js/views/sem-acesso.js'), 'utf8');
    check('AC10 a tela não usa storage, cookie nem lê dado de investimento (só invest_me via api.me, sem argumentos)', !/localStorage|sessionStorage|document\.cookie|safeStore/.test(sem) && (sem.match(/api\.me\(/g) || []).length === 1);
    check('AC10 a variante de #/sem-acesso saiu de em-breve.js e a rota aponta a semAcesso', !/sem-acesso|getSemAcesso/.test(fs.readFileSync(path.join(ROOT, 'js/views/em-breve.js'), 'utf8')) && /'#\/sem-acesso': \{ view: 'semAcesso'/.test(fs.readFileSync(path.join(ROOT, 'js/lib/router.js'), 'utf8')));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/)/.test(f));
      check('AC10 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
      check('AC10 nenhuma migração alterada', !status.split('\n').some((l) => /supabase\/migrations/.test(l)));
      check('AC10 _headers (CSP) intacto: não foi alterado', !status.split('\n').some((l) => /apps\/invest\/_headers/.test(l)));
    }
  });

  // ===== AC11 =====
  await section('AC11: migração 2: mfa_required e terms_pending na revalidação (invest_me)', async () => {
    const VERIF = [fator(FATOR, 'verified')];
    const PEND2 = [{ kind: 'terms', version: '2027-01' }, { kind: 'privacy', version: '2027-01' }];
    // F5/link direto em #/sem-acesso revalida com invest_me; o servidor simulado responde mfa_required até o código ser verificado
    let d; d = await open({ factors: VERIF, me: () => (d.calls.verify.length ? FORBIDDEN : ERRO_RPC('mfa_required')) });
    await d.go('#/sem-acesso'); await d.h1('Código de verificação');
    check('AC11 mfa_required: passo do código no lugar da tela (1 invest_me)', d.calls.me.length === 1 && !(await d.text()).includes(T_PADRAO), d.calls.me.length);
    await d.page.fill('#codigo', COD_OK); await d.page.click('button[type=submit]'); await d.h1(H1_SEM);
    check('AC11 depois do código: invest_me repetido (2) e a tela mostra "Sem acesso" (forbidden), 1 verificação', d.calls.verify.length === 1 && d.calls.me.length === 2 && (await d.text()).includes(T_PADRAO), [d.calls.verify.length, d.calls.me.length]);
    check('AC11 o código não fica em URL, storage nem DOM; sem erro de JS', !(await d.page.evaluate(() => location.href + document.documentElement.outerHTML + JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(COD_OK) && d.errosReais().length === 0, d.errosReais());
    await d.close();
    // depois do código o vínculo existe: vai ao painel
    let p; p = await open({ factors: VERIF, me: () => (p.calls.verify.length ? ME_OK : ERRO_RPC('mfa_required')) });
    await p.go('#/sem-acesso'); await p.h1('Código de verificação'); await p.page.fill('#codigo', COD_OK); await p.page.click('button[type=submit]'); await p.h1(H1_SOON);
    check('AC11 depois do código com invest_me ok: vai a #/painel', await p.hash() === '#/painel' && p.calls.me.length === 2, [await p.hash(), p.calls.me.length]);
    await p.close();
    // código errado: continua no passo, sem nova chamada
    const w = await open({ factors: VERIF, me: () => ERRO_RPC('mfa_required') }); await w.go('#/sem-acesso'); await w.h1('Código de verificação');
    await w.page.fill('#codigo', '000000'); await w.page.click('button[type=submit]');
    await w.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ERRADO, { timeout: 6000 });
    check('AC11 código errado: mensagem exata, continua no passo, invest_me não repetido', w.calls.me.length === 1, w.calls.me.length);
    await w.close();
    // terms_pending: #/termos em modo aceite
    const t = await open({ me: () => ERRO_RPC('terms_pending'), legal: () => ({ json: PEND2 }) });
    await t.go('#/sem-acesso'); await t.page.waitForSelector('#aceite');
    check('AC11 terms_pending: vai a #/termos em modo aceite (1 invest_legal_pending, 1 invest_me)', await t.hash() === '#/termos' && t.calls.legal.length === 1 && t.calls.me.length === 1, [await t.hash(), t.calls.legal.length]);
    await t.close();
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [SEG_REFRESH, ACC1, ACC2, TOKEN_CONVITE];
    check('nenhuma mensagem de console contém tokens, o e-mail do convite ou o da sessão', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL) || c.includes(EMAIL_CONV)), everyConsole.filter((c) => segredos.some((s) => c.includes(s))));
    check('nenhuma URL de requisição contém tokens da sessão nem e-mail', !everyUrl.some((u) => [SEG_REFRESH, ACC1, ACC2, EMAIL, EMAIL_CONV].some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('o token do convite só vai no corpo de invest_invite_get/invest_claim, nunca em URL', !everyUrl.some((u) => u.includes(TOKEN_CONVITE)));
    check('nenhum Referer é enviado', everyReferer.every((r) => r === ''));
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
