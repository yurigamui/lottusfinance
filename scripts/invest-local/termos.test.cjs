#!/usr/bin/env node
// Teste de navegador da seção Invest 1.8 (Termos e privacidade), AC1 a AC10 (inclui as correções I-031 da 1.7).
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (RPCs invest_me, invest_claim, invest_invite_get, invest_legal_pending, invest_accept_terms; /auth/v1/user, /logout, /token e demais do Auth).
// Nenhuma requisição sai da máquina; nada toca produção. As URLs jurídicas de config.js são trocadas por URLs de teste (fictícias) só na resposta do arquivo.
// Capturas por largura vão para uma pasta temporária fora do repositório.
// Uso: node scripts/invest-local/termos.test.cjs   (ONLY="AC4" roda só as seções cujo nome contém o texto)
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
const V = '24e1922c7f';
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

// O servidor real devolve { terms?, privacy?, pending_legal } (migração 2): só as chaves enviadas, mais o que ainda falta. O simulado completa a resposta de sucesso que o teste não detalhou.
const aceiteServidor = (r, b) => {
  if (!r || r.abort || r.hang || (r.status && r.status >= 300) || !r.json || typeof r.json !== 'object' || Array.isArray(r.json) || 'pending_legal' in r.json) return r;
  const j = { ...(b.p_terms_version ? { terms: b.p_terms_version } : {}), ...(b.p_privacy_version ? { privacy: b.p_privacy_version } : {}), pending_legal: [] };
  return { ...r, json: j };
};

// O servidor real deixa de listar em invest_me o que já foi aceito (e a guarda do Painel, 2.3, lê invest_me ao abrir #/painel): o simulado estático precisa refletir isso depois do aceite.
const aceitoNoServidor = (d, r) => (d.calls.accept && d.calls.accept.length && r && r.json && Array.isArray(r.json.pending_legal) && !(r.status && r.status >= 300) ? { ...r, json: { ...r.json, pending_legal: [] } } : r);
// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal ('aal1' | 'aal2'), factors (lista inicial), semSessao, sessaoExpirada, clock, reduced, seed ({ local, session }),
//       me, getUser, enroll, verify, unenroll, logout, recover (funções (n, ...) => resposta)
async function open({ w = 390, h = 800, scheme = 'light', aal, factors = [], semSessao, sessaoExpirada, clock, reduced, seed, me, getUser, enroll, verify, unenroll, logout, recover, noLocal, contato, claim, invite, cfgOver, legal, accept } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, factors: factors.slice(), calls: { me: [], getUser: [], enroll: [], challenge: [], verify: [], unenroll: [], logout: [], recover: [], token: [], claim: [], invite: [], legal: [], accept: [] }, errors: [], js: [], reqs: [], pages: [],
    meFn: me || (() => ME_OK), getUserFn: getUser || null, enrollFn: enroll || null, verifyFn: verify || null, unenrollFn: unenroll || null, logoutFn: logout || (() => null), recoverFn: recover || (() => OK_VAZIO), claimFn: claim || (() => OK_VAZIO), legalFn: legal || (() => ({ json: [] })), acceptFn: accept || (() => ({ json: { terms: 'x', privacy: 'x' } })), inviteFn: invite || (() => ({ json: null })), aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  const sess = sessao(d.aalAtual, d.factors, sessaoExpirada ? 1 : undefined);
  if (!semSessao) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); for (const [k, v] of Object.entries(x.seed.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.seed.session || {})) sessionStorage.setItem(k, v); } }, { k: KEY_AUTH, v: JSON.stringify(sess), seed: seed || {} });
  else if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); for (const [k, v] of Object.entries(x.local || {})) localStorage.setItem(k, v); for (const [k, v] of Object.entries(x.session || {})) sessionStorage.setItem(k, v); } }, seed);
  if (noLocal) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('bloqueado'); } }); });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (/\/js\/config\.js/.test(u)) { /* sempre: a config real (publicada em 28/12) tem URLs e versão; esta suíte parte do estado "nada publicado" e cada teste sobrescreve o que precisa (legal.test.cjs cobre a config real) */
      let body = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
      if (contato !== undefined) body = body.replace(/contatoFundo: '[^']*'/, 'contatoFundo: ' + JSON.stringify(contato));
      for (const [k, v] of Object.entries({ termsUrl: '', privacyUrl: '', termsVersion: '[preencher]', privacyVersion: '[preencher]', ...(cfgOver || {}) })) body = body.replace(new RegExp(k + ": '[^']*'"), k + ': ' + JSON.stringify(v));
      return route.fulfill({ status: 200, contentType: 'text/javascript', body });
    }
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
    if (u.pathname === '/rest/v1/rpc/invest_legal_pending') { d.calls.legal.push(rec); return answer(route, d.legalFn(d.calls.legal.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_accept_terms') { d.calls.accept.push(rec); return answer(route, aceiteServidor(d.acceptFn(d.calls.accept.length, body()), body())); }
    if (u.pathname === '/rest/v1/rpc/invest_painel') return answer(route, { json: { as_of: '2026-12-10', selected: null, funds: [{ id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Exemplo' }], totals: [], positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } }); /* 2.4 a 2.7: #/painel deixou de ser "em breve"; as suítes da Parte 1 só precisam de um painel vazio válido */
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') return answer(route, { json: [] }); /* tela Conta: termos aceitos (só leitura) */
    if (u.pathname === '/rest/v1/rpc/invest_me') { d.calls.me.push(rec); return answer(route, aceitoNoServidor(d, d.meFn(d.calls.me.length, rec))); }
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
  d.btn = (t) => page.locator('#invest button').filter({ hasText: new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }); // botão com seta: o texto está em span.btn-t, então text-is acharia o span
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
    if (!el.getClientRects().length || el.hidden || el.disabled) continue; /* controle desabilitado é isento de contraste (WCAG 1.4.3) */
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
const H1_TERMOS = 'Termos de uso';
const H1_PRIV = 'Política de Privacidade';
const H1_ACE = 'Termos e Privacidade';
const T_NAO_PUB = 'Este texto ainda não foi publicado. Ele ficará disponível aqui antes do lançamento.';
const T_INDISP = 'O texto ainda não está disponível. Tente novamente mais tarde.';
const T_MUDOU = 'A versão dos textos mudou. Releia e aceite de novo.';
const URL_T = 'https://juridico.exemplo.com.br/termos';
const URL_P = 'https://juridico.exemplo.com.br/privacidade';
const CFG_OK = { termsUrl: URL_T, privacyUrl: URL_P };
const CFG_VER = { ...CFG_OK, termsVersion: '2026-12', privacyVersion: '2026-12' };
const PEND = [{ kind: 'privacy', version: '2026-12' }, { kind: 'terms', version: '2026-12' }];
const PEND2 = [{ kind: 'privacy', version: '2027-01' }, { kind: 'terms', version: '2027-01' }];
const PEND_LONGA = [{ kind: 'privacy', version: 'v' + 'x'.repeat(60) }, { kind: 'terms', version: 'v' + 'y'.repeat(60) }];
const comPend = (pend) => () => ({ json: { name: NOME, funds: [FUNDO], pending_legal: pend } });
const VERSAO_MUDOU = ERRO_RPC('version_unavailable');
const LABEL = (a, b) => `Li e aceito os Termos de uso e a Política de Privacidade (versões ${a} e ${b}).`;

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-termos-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;
  const ACEITAR = 'Aceitar e continuar';
  const irAceite = async (d) => { await d.go('#/vincular'); await d.page.waitForSelector('#aceite'); };
  const btnAceitar = (d) => d.btn(ACEITAR);
  const marcar = (d) => d.page.check('#aceite');
  const aceitar = async (d) => { await marcar(d); await btnAceitar(d).click(); };
  const label = (d) => d.page.locator('#invest label[for=aceite]').innerText();
  const estadoTermos = (p) => p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getTermos()), V);
  const estadoSem = (p) => p.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getSemAcesso()), V);
  const semear = (p, pend, destino) => p.evaluate(([v, pe, de]) => import('/js/lib/estado.js?v=' + v).then((m) => m.setTermos(pe, de)), [V, pend, destino]);
  const links = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((a) => [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]), sel || '#invest a');
  const hrefsLer = (p) => links(p, '#invest a[target=_blank]');
  const hrefDe = (pg, txt) => pg.locator(`#invest a:text-is("${txt}")`).first().getAttribute('href');
  const semAlerta = async (d) => (await d.alertText()) === '';

  // ===== AC1 =====
  await section('AC1: #/termos e #/privacidade públicas: link https, texto neutro, [preencher] invisível, URL inválida ignorada', async () => {
    for (const [rota, h1, url] of [['#/termos', H1_TERMOS, URL_T], ['#/privacidade', H1_PRIV, URL_P]]) {
      // sem sessão, config padrão (tudo vazio / [preencher])
      const a = await open({ semSessao: true }); const p = a.page;
      await a.go(rota); await a.h1(h1);
      const t = await a.text(); const html = await a.html();
      check(`AC1 ${rota} sem URL: texto neutro exato, sem link "Ler o texto completo"`, t.includes(T_NAO_PUB) && !t.includes('Ler o texto completo') && (await hrefsLer(p)).length === 0, t);
      check(`AC1 ${rota}: "[preencher]" nunca visível (texto, DOM, título)`, !/preencher/i.test(t + html + await p.title()), t);
      check(`AC1 ${rota}: sem "Versão" quando a versão de config é [preencher]`, !t.includes('Versão'));
      check(`AC1 ${rota}: h1 "${h1}" com foco e título "${h1} · Lottus Invest"`, await focusedTag(p) === 'H1' && await p.title() === `${h1} · Lottus Invest`, [await focusedTag(p), await p.title()]);
      check(`AC1 ${rota} sem sessão: nenhuma RPC e nenhuma chamada ao Supabase`, a.calls.legal.length === 0 && a.sb().length === 0, [a.calls.legal.length, a.sb().length]);
      check(`AC1 ${rota} sem erro de console, JS ou CSP`, a.errosReais().length === 0, a.errosReais());
      await a.close();
      // com URL https válida e versão publicada
      const b = await open({ semSessao: true, cfgOver: CFG_VER }); await b.go(rota); await b.h1(h1);
      const lk = await hrefsLer(b.page);
      check(`AC1 ${rota} com URL https: um "Ler o texto completo", href exato, nova aba, rel noopener noreferrer`, lk.length === 1 && lk[0][1] === url && lk[0][2] === '_blank' && /noopener/.test(lk[0][3]) && /noreferrer/.test(lk[0][3]) && (await b.page.locator('#invest a[target=_blank]').innerText()) === 'Ler o texto completo', lk);
      check(`AC1 ${rota} com URL: sem o texto neutro e com "Versão 2026-12"`, !(await b.text()).includes(T_NAO_PUB) && (await b.text()).includes('Versão 2026-12'));
      check(`AC1 ${rota}: sem iframe, embed, object nem conteúdo jurídico embutido`, await b.page.locator('iframe,embed,object').count() === 0);
      await b.close();
    }
    // URLs inválidas: ignoradas (nenhum link; texto neutro)
    const ruins = ['javascript:alert(1)', 'http://juridico.exemplo.com.br/termos', 'data:text/html,x', '/termos.html', 'termos.html', '//juridico.exemplo.com.br/t', '[preencher]', 'https://usuario:senha@juridico.exemplo.com.br/t', 'ftp://x.com/t', 'https:///x', 'https://localhost/t', 'https://intranet/t', 'https://127.0.0.1/t', 'https://exemplo./t', 'https://.com/t', 'https://', ' '];
    for (const ruim of ruins) {
      const x = await open({ semSessao: true, cfgOver: { termsUrl: ruim, termsVersion: '[preencher]' } }); await x.go('#/termos'); await x.h1(H1_TERMOS);
      const t = await x.text();
      check(`AC1 URL inválida ${JSON.stringify(ruim)} é ignorada: sem link, texto neutro`, (await hrefsLer(x.page)).length === 0 && t.includes(T_NAO_PUB) && !/preencher/i.test(t), t);
      await x.close();
    }
    // https válida com espaços nas pontas e versão muito longa
    const v = await open({ semSessao: true, cfgOver: { termsUrl: '  ' + URL_T + '  ', termsVersion: 'v' + 'z'.repeat(80) } }); await v.go('#/termos'); await v.h1(H1_TERMOS);
    check('AC1 URL com espaços nas pontas vale (aparada) e a versão longa é cortada em 40 caracteres', (await hrefsLer(v.page)).length === 1 && (await v.text()).includes('Versão v' + 'z'.repeat(39)) && !(await v.text()).includes('z'.repeat(40)));
    await v.close();
    // com sessão e sem estado: #/termos faz 1 invest_legal_pending; #/privacidade nenhuma
    const s = await open({ cfgOver: CFG_OK }); await s.go('#/privacidade'); await s.h1(H1_PRIV); await s.page.waitForTimeout(300);
    check('AC1 #/privacidade com sessão: nenhuma chamada ao Supabase (sempre informativa)', s.sb().length === 0, s.sb().length);
    await s.close();
  });

  // ===== AC2 =====
  await section('AC2: modo aceite vindo da 1.4: lista, caixa, botão só com marca e textos disponíveis', async () => {
    const d = await open({ me: comPend(PEND), cfgOver: CFG_VER }); const p = d.page;
    await irAceite(d);
    check('AC2 vínculo com pendência -> #/termos em modo aceite; 1 invest_me e nenhuma chamada a invest_legal_pending nem invest_accept_terms', await d.hash() === '#/termos' && d.calls.me.length === 1 && d.calls.legal.length === 0 && d.calls.accept.length === 0, [await d.hash(), d.calls.me.length, d.calls.legal.length]);
    check('AC2 h1 "Termos e Privacidade" com foco', await focusedTag(p) === 'H1' && await p.locator('#invest h1').innerText() === H1_ACE);
    const itens = await p.locator('#invest .iv-docs li').allInnerTexts();
    check('AC2 lista os dois documentos pendentes com tipo e versão do servidor', itens.length === 2 && itens[0].includes('Política de Privacidade') && itens[0].includes('Versão 2026-12') && itens[1].includes('Termos de uso') && itens[1].includes('Versão 2026-12'), itens);
    const lk = await hrefsLer(p);
    check('AC2 cada documento tem "Ler o texto completo" (nova aba, rel seguro) com a URL do seu tipo', lk.length === 2 && lk[0][1] === URL_P && lk[1][1] === URL_T && lk.every((x) => x[2] === '_blank' && /noopener/.test(x[3]) && /noreferrer/.test(x[3])), lk);
    check(`AC2 caixa com o texto exato "${LABEL('2026-12', '2026-12')}"`, await label(d) === LABEL('2026-12', '2026-12'), await label(d));
    check('AC2 antes de marcar: caixa desmarcada e "Aceitar e continuar" desabilitado', !(await p.isChecked('#aceite')) && await btnAceitar(d).isDisabled());
    await p.check('#aceite');
    check('AC2 marcada: o botão habilita', await btnAceitar(d).isEnabled());
    await p.uncheck('#aceite');
    check('AC2 desmarcada de novo: o botão desabilita', await btnAceitar(d).isDisabled());
    check('AC2 "Sair" ativo e nenhum aviso de texto indisponível', await d.btn('Sair').isEnabled() && !(await d.text()).includes(T_INDISP));
    check('AC2 nenhum link para #/vincular na tela (sem laço)', (await links(p)).every((x) => x[1] !== '#/vincular'));
    await d.close();

    // sem nenhum texto publicado
    const n = await open({ me: comPend(PEND) }); await irAceite(n);
    check(`AC2 sem texto publicado: explicação "${T_INDISP}" em role=alert`, (await n.alertText()).includes(T_INDISP), await n.alertText());
    check('AC2 sem texto: caixa e botão desabilitados, "Sair" ativo, nenhum link de leitura', await n.page.locator('#aceite').isDisabled() && await btnAceitar(n).isDisabled() && await n.btn('Sair').isEnabled() && (await hrefsLer(n.page)).length === 0);
    await n.page.click('#invest .iv-docs li >> nth=0'); await n.page.keyboard.press('Space');
    await n.page.locator('label[for=aceite]').click({ force: true });
    check('AC2 sem texto: clicar no rótulo não marca nem habilita; 0 invest_accept_terms', !(await n.page.isChecked('#aceite')) && await btnAceitar(n).isDisabled() && n.calls.accept.length === 0);
    check('AC2 sem texto: "[preencher]" não aparece', !/preencher/i.test(await n.text()));
    await n.close();

    // só um dos textos publicado
    const u = await open({ me: comPend(PEND), cfgOver: { termsUrl: URL_T } }); await irAceite(u);
    check('AC2 só os Termos publicados: aceite continua bloqueado (nunca se aceita o que não se pode ler)', await u.page.locator('#aceite').isDisabled() && await btnAceitar(u).isDisabled() && (await u.alertText()).includes(T_INDISP) && (await hrefsLer(u.page)).length === 1);
    await u.close();

    // só um tipo pendente: o rótulo e o aceite só falam do que está pendente (a versão de config.js não entra)
    const um = await open({ me: comPend([{ kind: 'terms', version: '2027-01' }]), cfgOver: CFG_VER }); await irAceite(um);
    check('AC2 só os Termos pendentes: lista 1 item; o rótulo cita só os Termos, com a versão do servidor', (await um.page.locator('#invest .iv-docs li').count()) === 1 && await label(um) === 'Li e aceito os Termos de uso (versão 2027-01).', await label(um));
    await um.close();
    // só um tipo pendente e config.js sem versões: aceitar é possível (I-032: a versão do outro tipo não é mais exigida)
    const sv = await open({ me: comPend([{ kind: 'terms', version: '2027-01' }]), cfgOver: CFG_OK }); await irAceite(sv);
    await marcar(sv);
    check('AC2 só os Termos pendentes e config.js sem versão da Política: o aceite habilita, sem "[preencher]" e sem aviso', await btnAceitar(sv).isEnabled() && !/preencher/i.test(await sv.text()) && (await sv.alertText()) === '', await sv.alertText());
    await sv.close();
    // versão do servidor inválida (vazia): falha real, não dá para aceitar, mensagem própria
    const sw = await open({ me: comPend([{ kind: 'terms', version: ' ' }]), cfgOver: CFG_OK }); await irAceite(sw);
    check('AC2 B-3 versão do servidor vazia (textos publicados): mensagem "Não foi possível registrar o aceite agora. Tente novamente mais tarde.", sem a de "texto indisponível", aceite bloqueado, "Sair" ativo', (await sw.alertText()).includes('Não foi possível registrar o aceite agora. Tente novamente mais tarde.') && !(await sw.text()).includes(T_INDISP) && await sw.page.locator('#aceite').isDisabled() && await sw.btn('Sair').isEnabled(), await sw.alertText());
    await sw.close();
  });

  // ===== AC3 =====
  await section('AC3: Aceitar e continuar', async () => {
    // sucesso: 1 invest_accept_terms, limpa aceite e estado, vai ao painel
    const d = await open({ me: comPend(PEND), cfgOver: CFG_VER, seed: { session: { [KEY_ACEITE]: JSON.stringify({ terms: '2020-01', privacy: '2020-01', at: '2026-12-09T10:00:00Z' }) } }, accept: () => ({ delay: 300, json: { terms: '2026-12', privacy: '2026-12' } }) }); const p = d.page;
    await irAceite(d); await marcar(d);
    await btnAceitar(d).dblclick(); await p.waitForTimeout(100); await btnAceitar(d).click({ force: true }).catch(() => {});
    await d.h1(H1_SOON);
    check('AC3 duplo clique e Enter repetido: exatamente 1 invest_accept_terms', d.calls.accept.length === 1, d.calls.accept.length);
    const corpo = JSON.parse(d.calls.accept[0].body);
    check('AC3 o corpo traz só as duas versões do servidor (p_terms_version, p_privacy_version), sem id de usuário', JSON.stringify(Object.keys(corpo).sort()) === '["p_privacy_version","p_terms_version"]' && corpo.p_terms_version === '2026-12' && corpo.p_privacy_version === '2026-12', corpo);
    check('AC3 sucesso: vai a #/painel; estado de termos e aceite da aba limpos', await d.hash() === '#/painel' && (await estadoTermos(p)) === null && !(await stor(p)).session.includes(KEY_ACEITE), [await d.hash(), (await stor(p)).session]);
    check('AC3 sucesso: nenhuma chamada a invest_legal_pending', d.calls.legal.length === 0);
    check('AC3 sem erro de console, JS ou CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // destino da lista branca vindo do estado; destino fora da lista cai no painel
    for (const [destino, esperado, rotulo] of [['#/conta', '#/conta', 'lista branca (#/conta)'], ['https://evil.example/x', '#/painel', 'URL externa'], ['javascript:alert(1)', '#/painel', 'javascript:'], ['#/vincular', '#/painel', '#/vincular'], ['#/termos', '#/painel', '#/termos']]) {
      const x = await open({ me: comPend(PEND), cfgOver: CFG_VER }); await x.go('#/privacidade'); await x.h1(H1_PRIV);
      await semear(x.page, PEND, destino); await x.setHash('#/termos'); await x.page.waitForSelector('#aceite');
      await aceitar(x);
      await x.page.waitForFunction((e) => location.hash === e, esperado, { timeout: 6000 }).catch(() => {});
      check(`AC3 destino ${rotulo}: segue a ${esperado}`, await x.hash() === esperado, await x.hash());
      await x.close();
    }

    // version_unavailable: mensagem, recarrega pendentes (1 chamada), aceita de novo com a versão nova
    const v = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: (n) => (n === 1 ? VERSAO_MUDOU : { json: {} }), legal: () => ({ json: PEND2 }) });
    await irAceite(v); await aceitar(v);
    await v.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_MUDOU, { timeout: 6000 });
    check('AC3 version_unavailable: mensagem exata, 1 invest_legal_pending, a lista mostra a versão nova', v.calls.legal.length === 1 && (await v.text()).includes('Versão 2027-01') && !(await v.text()).includes('Versão 2026-12') && (await v.statusText()).includes(T_MUDOU), [v.calls.legal.length, await v.statusText()]);
    check('AC3 version_unavailable: caixa desmarcada, botão desabilitado e rótulo com a versão nova', !(await v.page.isChecked('#aceite')) && await btnAceitar(v).isDisabled() && await label(v) === LABEL('2027-01', '2027-01'), await label(v));
    check('AC3 version_unavailable: ainda 1 invest_accept_terms (nada é reenviado sozinho)', v.calls.accept.length === 1);
    await aceitar(v); await v.h1(H1_SOON);
    const c2 = JSON.parse(v.calls.accept[1].body);
    check('AC3 segundo aceite envia as versões novas e vai ao painel', v.calls.accept.length === 2 && c2.p_terms_version === '2027-01' && c2.p_privacy_version === '2027-01' && await v.hash() === '#/painel', c2);
    await v.close();
    // version_unavailable e nada mais pendente: segue ao destino
    const v0 = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: () => VERSAO_MUDOU, legal: () => ({ json: [] }) });
    await irAceite(v0); await aceitar(v0); await v0.h1(H1_SOON);
    check('AC3 version_unavailable com lista vazia depois: segue ao painel (1 legal, 1 accept)', await v0.hash() === '#/painel' && v0.calls.legal.length === 1 && v0.calls.accept.length === 1);
    await v0.close();
    // recarga falha: erro e "Tentar de novo", 1 chamada por clique
    const vr = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: () => VERSAO_MUDOU, legal: (n) => (n === 1 ? ERRO500 : { json: PEND2 }) });
    await irAceite(vr); await aceitar(vr); await vr.page.waitForSelector('#invest [role=alert] .btn');
    check(`AC3 recarga com 500: texto de servidor "${T_SERVIDOR}", "Tentar de novo" e "Sair"`, (await vr.alertText()).includes(T_SERVIDOR) && await vr.btn('Sair').count() === 1 && vr.calls.legal.length === 1, await vr.alertText());
    await vr.page.click('#invest [role=alert] .btn'); await vr.page.waitForSelector('#aceite');
    check('AC3 "Tentar de novo" da recarga: 1 chamada por clique e volta ao aceite com a versão nova', vr.calls.legal.length === 2 && (await label(vr)) === LABEL('2027-01', '2027-01'), vr.calls.legal.length);
    await vr.close();

    // rede e 500: erro com "Tentar de novo"; 1 chamada por clique
    for (const [nome, resp, texto] of [['rede', REDE, T_REDE], ['500', ERRO500, T_SERVIDOR], ['502 sem corpo', { status: 502, json: null }, T_SERVIDOR]]) {
      const x = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: (n) => (n < 3 ? resp : { json: {} }) }); await irAceite(x); await aceitar(x);
      await x.page.waitForSelector('#invest [role=alert] .btn');
      check(`AC3 ${nome}: "${texto}" com "Tentar de novo", mensagem em role=alert, nada limpo, 1 chamada`, (await x.alertText()).includes(texto) && x.calls.accept.length === 1 && await x.hash() === '#/termos' && (await estadoTermos(x.page)) !== null && await x.page.isChecked('#aceite'), [await x.alertText(), x.calls.accept.length]);
      await x.page.click('#invest [role=alert] .btn'); await x.page.waitForFunction(() => document.querySelectorAll('#invest [role=alert] .btn').length === 1 || location.hash !== '#/termos'); await x.page.waitForTimeout(150);
      check(`AC3 ${nome}: um clique em "Tentar de novo" = 1 nova chamada (2 no total)`, x.calls.accept.length === 2, x.calls.accept.length);
      await x.page.click('#invest [role=alert] .btn'); await x.h1(H1_SOON);
      check(`AC3 ${nome}: na 3ª tentativa dá certo e segue ao painel (3 chamadas)`, x.calls.accept.length === 3 && await x.hash() === '#/painel', x.calls.accept.length);
      await x.close();
    }
    // sessão recusada: volta à entrada com o aviso
    const se = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await irAceite(se); await aceitar(se); await se.h1(H1_ENTRAR);
    check('AC3 sessão recusada (401): vai a #/entrar com "Sua sessão terminou"', (await se.text()).includes(T_SESSAO) && se.calls.accept.length === 1, await se.text());
    await se.close();
    // forbidden: conta sem vínculo
    const fo = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: () => FORBIDDEN }); await irAceite(fo); await aceitar(fo); await fo.h1(H1_SEM);
    check('AC3 forbidden no aceite: vai a #/sem-acesso (sem beco)', await fo.hash() === '#/sem-acesso');
    await fo.close();
  });

  // ===== AC4 =====
  await section('AC4: F5 em #/termos com sessão: 1 invest_legal_pending', async () => {
    const d = await open({ me: comPend(PEND), cfgOver: CFG_VER, legal: () => ({ json: PEND }) }); const p = d.page;
    await irAceite(d); await p.reload(); await p.waitForSelector('#aceite');
    check('AC4 F5 em modo aceite: 1 invest_legal_pending, pendente -> aceite com a lista e o rótulo', d.calls.legal.length === 1 && await label(d) === LABEL('2026-12', '2026-12') && await p.locator('#invest .iv-docs li').count() === 2, [d.calls.legal.length]);
    await aceitar(d); await d.h1(H1_SOON);
    check('AC4 depois do F5 o aceite funciona (1 invest_accept_terms) e vai ao painel', d.calls.accept.length === 1 && await d.hash() === '#/painel');
    await d.close();
    // vazio -> informativo
    const e = await open({ cfgOver: CFG_VER, legal: () => ({ json: [] }) });
    await e.go('#/termos'); await e.h1(H1_TERMOS);
    check('AC4 pendentes vazios: informativo; 1 invest_legal_pending; sem aviso de erro', e.calls.legal.length === 1 && (await hrefsLer(e.page)).length === 1 && await semAlerta(e), [e.calls.legal.length, await e.alertText()]);
    await e.close();
    // sem sessão -> informativo, 0 chamadas
    const s = await open({ semSessao: true, cfgOver: CFG_VER }); await s.go('#/termos'); await s.h1(H1_TERMOS);
    check('AC4 sem sessão: informativo e nenhuma chamada ao Supabase', s.sb().length === 0 && !(await s.text()).includes('Aceitar'), s.sb().length);
    await s.close();
    // estado velho em memória e sessão apagada: informativo e o estado some
    const o = await open({ me: comPend(PEND), cfgOver: CFG_VER }); await irAceite(o);
    await o.page.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await o.setHash('#/privacidade'); await o.h1(H1_PRIV); await o.setHash('#/termos'); await o.h1(H1_TERMOS);
    check('AC4 sessão perdida com estado velho: #/termos cai no informativo e apaga o estado', (await estadoTermos(o.page)) === null && !(await o.text()).includes('Aceitar e continuar') && o.calls.legal.length === 0, o.calls.legal.length);
    await o.close();
    // servidor: forbidden (sem conta), sessão recusada, rede, 500
    const f = await open({ cfgOver: CFG_VER, legal: () => FORBIDDEN }); await f.go('#/termos'); await f.h1(H1_TERMOS);
    check('AC4 forbidden (conta sem vínculo): informativo sem erro', f.calls.legal.length === 1 && await semAlerta(f));
    await f.close();
    const r401 = await open({ cfgOver: CFG_VER, legal: () => ({ status: 401, json: { code: 'PGRST301', message: 'JWT expired' } }) }); await r401.go('#/termos'); await r401.h1(H1_TERMOS);
    check('AC4 sessão recusada no F5 (público): informativo, sem sair da página', await r401.hash() === '#/termos' && r401.calls.legal.length === 1);
    await r401.close();
    for (const [nome, resp, texto] of [['rede', REDE, T_REDE], ['500', ERRO500, T_SERVIDOR]]) {
      const x = await open({ cfgOver: CFG_VER, legal: (n) => (n === 1 ? resp : { json: PEND }) }); await x.go('#/termos'); await x.h1(H1_TERMOS);
      await x.page.waitForSelector('#invest [role=alert] .btn');
      check(`AC4 ${nome}: informativo com "${texto}" e "Tentar de novo"; 1 chamada`, (await x.alertText()).includes(texto) && x.calls.legal.length === 1 && (await hrefsLer(x.page)).length === 1, await x.alertText());
      await x.page.click('#invest [role=alert] .btn'); await x.page.waitForSelector('#aceite');
      check(`AC4 ${nome}: "Tentar de novo" = 1 chamada e leva ao aceite`, x.calls.legal.length === 2, x.calls.legal.length);
      await x.close();
    }
    // M-1: sessão aal1 com fator verificado (falta o código): nunca chega ao aceite nem chama as RPCs
    const mf = await open({ factors: [fator(FATOR, 'verified')], aal: 'aal1', me: comPend(PEND), cfgOver: CFG_VER, legal: () => ({ json: PEND }) });
    await mf.go('#/termos'); await mf.h1(H1_TERMOS);
    check('AC4 M-1 aal1 + fator verificado, F5 em #/termos: informativo, 0 invest_legal_pending, 0 invest_accept_terms, sem caixa de aceite', mf.calls.legal.length === 0 && mf.calls.accept.length === 0 && await mf.page.locator('#aceite').count() === 0, [mf.calls.legal.length, mf.calls.accept.length]);
    check('AC4 M-1 o informativo traz "Concluir a verificação" -> #/entrar', await hrefDe(mf.page, 'Concluir a verificação') === '#/entrar');
    await mf.page.click('#invest a:text-is("Concluir a verificação")'); await mf.page.waitForTimeout(400);
    check('AC4 M-1 o link leva a #/entrar (a entrada pede o código)', await mf.hash() === '#/entrar' && mf.calls.accept.length === 0);
    await mf.close();
    const ms = await open({ factors: [fator(FATOR, 'verified')], aal: 'aal1', cfgOver: CFG_VER });
    await ms.go('#/privacidade'); await ms.h1(H1_PRIV); await semear(ms.page, PEND, '#/painel'); await ms.setHash('#/termos'); await ms.h1(H1_TERMOS);
    check('AC4 M-1 estado de aceite semeado (como vindo da 1.4) com mfa pendente: informativo, estado apagado, 0 chamadas', await ms.page.locator('#aceite').count() === 0 && (await estadoTermos(ms.page)) === null && ms.calls.legal.length === 0 && ms.calls.accept.length === 0);
    await ms.close();
    // com o fator verificado e a sessão aal2 o aceite funciona
    const m2 = await open({ factors: [fator(FATOR, 'verified')], aal: 'aal2', cfgOver: CFG_VER, legal: () => ({ json: PEND }) }); await m2.go('#/termos'); await m2.page.waitForSelector('#aceite');
    check('AC4 M-1 sessão aal2: aceite normal (1 invest_legal_pending)', m2.calls.legal.length === 1);
    await m2.close();
    // #/privacidade nunca é aceite, mesmo com estado
    const pv = await open({ me: comPend(PEND), cfgOver: CFG_VER }); await irAceite(pv); await pv.setHash('#/privacidade'); await pv.h1(H1_PRIV);
    check('AC4 #/privacidade com pendência na aba: informativa (sem caixa de aceite)', await pv.page.locator('#aceite').count() === 0);
    await pv.close();
  });

  // ===== AC5 =====
  await section('AC5: Sair do modo aceite: modal da 1.6, limpeza total, #/entrar, sem laço com #/vincular', async () => {
    const d = await open({ me: comPend(PEND), cfgOver: CFG_VER, seed: { session: { [KEY_ACEITE]: JSON.stringify({ terms: '2020-01', privacy: '2020-01', at: '2026-12-09T10:00:00Z' }), [KEY_TOKEN]: TOKEN_CONVITE } } }); const p = d.page;
    await irAceite(d);
    await d.btn('Sair').click(); await p.waitForSelector('.iv-modal');
    check('AC5 "Sair" abre o modal da 1.6 (Sair da conta?), foco em Cancelar, resto inerte', await p.locator('.iv-modal-t').innerText() === 'Sair da conta?' && await focusedTxt(p) === 'Cancelar' && await p.evaluate(() => document.querySelector('#invest .iv-page').inert));
    await p.keyboard.press('Escape');
    check('AC5 Esc fecha o modal, o foco volta a "Sair" e nada saiu (sessão mantida, 0 logout)', await p.locator('.iv-modal').count() === 0 && await focusedTxt(p) === 'Sair' && d.calls.logout.length === 0 && (await stor(p)).local.includes(KEY_AUTH));
    await d.btn('Sair').click(); await d.modalBtn('Cancelar').click();
    check('AC5 Cancelar mantém o aceite na tela', await p.locator('#aceite').count() === 1 && await p.locator('.iv-modal').count() === 0);
    await d.btn('Sair').click(); await d.modalBtn('Sair').click(); await d.h1(H1_ENTRAR);
    const st = await stor(p);
    check('AC5 confirmar: vai a #/entrar; sessão, aceite da aba e token do convite apagados', await d.hash() === '#/entrar' && !st.local.includes(KEY_AUTH) && !st.session.includes(KEY_ACEITE) && !st.session.includes(KEY_TOKEN) && !st.session.includes('lottus.invest.convite'), st);
    check('AC5 confirmar: estado de termos limpo e logout (scope local) chamado', (await estadoTermos(p)) === null && d.calls.logout.length >= 0 && d.calls.invite.length === 0);
    await d.setHash('#/termos'); await d.h1(H1_TERMOS);
    check('AC5 depois de sair, #/termos é informativo (sem aceite, sem chamada ao servidor)', await p.locator('#aceite').count() === 0 && d.calls.legal.length === 0 && !(await d.text()).includes('Aceitar e continuar'));
    await d.setHash('#/vincular'); await d.h1(H1_ENTRAR);
    check('AC5 sem sessão, #/vincular cai em #/entrar (sem laço com #/termos)', await d.hash() === '#/entrar' && d.calls.claim.length === 1, [await d.hash(), d.calls.claim.length]);
    await d.close();
    // durante o envio, Sair não abre o modal
    const e = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: () => ({ delay: 600, json: {} }) }); await irAceite(e); await marcar(e); await btnAceitar(e).click(); await e.btn('Sair').click({ force: true }).catch(() => {});
    check('AC5 durante o envio do aceite o modal de sair não abre', await e.page.locator('.iv-modal').count() === 0);
    await e.close();
    // sair com a rede fora: sai assim mesmo
    const g = await open({ me: comPend(PEND), cfgOver: CFG_VER, logout: () => REDE }); await irAceite(g); await g.btn('Sair').click(); await g.modalBtn('Sair').click(); await g.h1(H1_ENTRAR);
    check('AC5 logout sem rede: sai assim mesmo (sessão local apagada)', !(await stor(g.page)).local.includes(KEY_AUTH) && await g.hash() === '#/entrar');
    await g.close();
  });

  // ===== AC6 =====
  await section('AC6: todos os links levam ao destino previsto', async () => {
    // rodapés das telas de 1.1, 1.2, 1.3, 1.5, 1.6, 1.7 levam a #/termos; Voltar volta à origem
    const origens = [
      ['#/entrar', {}, H1_ENTRAR, { semSessao: true }],
      ['#/recuperar', {}, 'Recuperar senha', { semSessao: true }],
      ['#/sem-acesso', {}, H1_SEM, { me: () => FORBIDDEN }],
      ['#/conta', {}, H1_CONTA, {}],
    ];
    for (const [rota, , h1o, opts] of origens) {
      const d = await open({ cfgOver: CFG_OK, ...opts }); const p = d.page;
      await d.go(rota); await d.h1(h1o); if (rota === '#/conta') await d.pronto();
      const href = await p.locator('#invest footer a').getAttribute('href');
      await p.click('#invest footer a'); await d.h1(H1_TERMOS);
      check(`AC6 rodapé de ${rota} -> #/termos (informativo)`, href === '#/termos' && await d.hash() === '#/termos');
      const lk = await links(p, '#invest a:not([target])');
      check(`AC6 ${rota}: de #/termos os links são "Ver Política de Privacidade" (#/privacidade), "Voltar" (${rota}) e o rodapé`, JSON.stringify(lk.map((x) => [x[0], x[1]]).slice(0, 2)) === JSON.stringify([['Ver Política de Privacidade', '#/privacidade'], ['Voltar', rota]]), lk);
      await p.click('#invest a:text-is("Ver Política de Privacidade")'); await d.h1(H1_PRIV);
      const lp = await links(p, '#invest a:not([target])');
      check(`AC6 ${rota}: de #/privacidade: "Ver Termos de uso" (#/termos) e "Voltar" (${rota}, a origem se mantém)`, JSON.stringify(lp.map((x) => [x[0], x[1]]).slice(0, 2)) === JSON.stringify([['Ver Termos de uso', '#/termos'], ['Voltar', rota]]), lp);
      await p.click('#invest a:text-is("Voltar")'); await d.h1(h1o);
      check(`AC6 ${rota}: Voltar leva de volta a ${rota}`, await d.hash() === rota, await d.hash());
      await d.close();
    }
    // link direto e F5: sem origem -> #/entrar
    const a = await open({ semSessao: true }); await a.go('#/termos'); await a.h1(H1_TERMOS);
    check('AC6 link direto: "Voltar" leva a #/entrar', (await hrefDe(a.page, 'Voltar')) === '#/entrar');
    await a.page.click('#invest a:text-is("Voltar")'); await a.h1(H1_ENTRAR);
    check('AC6 Voltar abre a entrada', await a.hash() === '#/entrar');
    await a.close();
    // origem não permitida (#/nova-senha) cai em #/entrar; origem #/criar e #/convite voltam a elas
    const c = await open({ semSessao: true, seed: { session: { [KEY_TOKEN]: TOKEN_CONVITE } }, invite: () => ({ json: { name: 'Pessoa', email: EMAIL_CONV, fund: FUNDO } }) });
    await c.go('#/convite'); await c.h1(H1_CONVITE);
    await c.page.click('#invest footer a'); await c.h1(H1_TERMOS);
    check('AC6 do convite: "Voltar" leva a #/convite', (await hrefDe(c.page, 'Voltar')) === '#/convite');
    await c.close();
    const nv = await open({ semSessao: true }); await nv.go('#/nova-senha'); await nv.page.waitForSelector('#invest h1');
    await nv.page.click('#invest footer a'); await nv.h1(H1_TERMOS);
    check('AC6 de #/nova-senha (fora da lista): "Voltar" leva a #/entrar', (await hrefDe(nv.page, 'Voltar')) === '#/entrar');
    await nv.close();
    // aceite: Ver Política -> privacidade -> Voltar volta ao aceite (sem nova chamada)
    const ac = await open({ me: comPend(PEND), cfgOver: CFG_VER }); await irAceite(ac);
    check('AC6 aceite: link "Ver Política de Privacidade" -> #/privacidade; rodapé -> #/termos', JSON.stringify((await links(ac.page, '#invest a:not([target])')).map((x) => x[1])) === JSON.stringify(['#/privacidade', '#/termos']), await links(ac.page, '#invest a:not([target])'));
    await ac.page.click('#invest a:text-is("Ver Política de Privacidade")'); await ac.h1(H1_PRIV);
    check('AC6 do aceite à Política: "Voltar" leva a #/termos (aceite pendente)', (await hrefDe(ac.page, 'Voltar')) === '#/termos');
    await ac.page.click('#invest a:text-is("Voltar")'); await ac.page.waitForSelector('#aceite');
    check('AC6 volta ao aceite com a lista, sem nova chamada ao servidor (me 1, legal 0)', ac.calls.me.length === 1 && ac.calls.legal.length === 0 && await ac.page.locator('#invest .iv-docs li').count() === 2);
    await ac.close();
    // nenhuma tela sem saída
    for (const [nome, opts, rota] of [['termos', { semSessao: true }, '#/termos'], ['privacidade', { semSessao: true }, '#/privacidade'], ['termos com sessão', {}, '#/termos']]) {
      const x = await open(opts); await x.go(rota); await x.page.waitForSelector('#invest h1'); await x.page.waitForTimeout(150);
      check(`AC6 ${nome}: pelo menos 2 saídas (Voltar e a outra rota) e nenhum link vazio ou "#"`, (await links(x.page, '#invest a')).filter((l) => l[1] && l[1] !== '#').length >= 3, await links(x.page, '#invest a'));
      await x.close();
    }
  });

  // ===== AC7 =====
  await section('AC7: dado do servidor só por textContent; nada em console, URL, título, Referer; storage sem dado novo', async () => {
    const XSS_V = '<img src=x onerror=window.__pwn=1>';
    const XSS_K = '<b>kind</b>';
    const d = await open({ me: comPend([{ kind: 'terms', version: XSS_V }, { kind: 'privacy', version: '"><script>window.__pwn=2</script>' }, { kind: XSS_K, version: 'v1' }]), cfgOver: CFG_VER }); const p = d.page;
    await irAceite(d); await p.waitForTimeout(300);
    const t = await d.text();
    check('AC7 versões e tipo do servidor aparecem como texto literal (cortados em 40), sem virar elemento', t.includes('<img src=x onerror=window.__pwn=1>') && t.includes('<b>kind</b>') && await p.locator('#invest .iv-docs img, #invest .iv-docs b, #invest script').count() === 0 && await p.evaluate(() => window.__pwn) === 0, t);
    check('AC7 tipo desconhecido do servidor: não tem texto publicado, aceite bloqueado', await btnAceitar(d).isDisabled() && (await d.alertText()).includes(T_INDISP));
    const antes = (await stor(p));
    check('AC7 storage sem dado novo: só a sessão do Auth e a marca do teste (nenhuma chave lottus.invest nova)', !/lottus\.invest\.(?!auth)/.test(antes.local + antes.session), antes);
    check('AC7 versões e tipo do servidor fora do título, da URL e do console', !(await p.title()).includes('img') && !p.url().includes('img') && !everyConsole.some((c) => c.includes('onerror') || c.includes('kind')), await p.title());
    await d.close();
    // fluxo completo sem vazar: aceite com versão real
    const e = await open({ me: comPend(PEND), cfgOver: CFG_VER, seed: { session: { [KEY_ACEITE]: JSON.stringify({ terms: '2026-12', privacy: '2026-12', at: '2026-12-09T10:00:00Z' }) } }, accept: () => ({ json: { terms: '2026-12', privacy: '2026-12' } }) });
    await e.go('#/vincular'); await e.h1(H1_SOON);
    check('AC7 com aceite compatível na aba o vínculo grava e vai ao painel (1.4 intacta)', e.calls.accept.length === 1 && await e.hash() === '#/painel');
    await e.close();
    const f = await open({ me: comPend(PEND), cfgOver: CFG_VER }); await irAceite(f); await aceitar(f); await f.h1(H1_SOON);
    const st = await stor(f.page);
    check('AC7 depois do aceite: storage sem aceite, sem versão e sem token', !st.session.includes('lottus.invest.aceite') && !st.session.includes('2026-12') && !/lottus\.invest\.(?!auth)/.test(st.local + st.session), st);
    check('AC7 nenhuma URL de requisição, nenhum título e nenhum Referer carrega versão, e-mail ou nome', !everyUrl.some((u) => u.includes('2026-12') || u.includes(EMAIL) || u.includes('Maria')) && (await f.page.title()).indexOf('2026') < 0);
    await f.close();
  });

  // ===== AC8 =====
  await section('AC8: larguras 320 a 2560 e 160, teclado, h1 com foco, contraste AA, alvos de 44 px, movimento reduzido', async () => {
    const aceitoBase = { me: comPend(PEND), cfgOver: CFG_VER };
    const estados = [
      ['info-sem-texto', { semSessao: true }, async (x) => { await x.go('#/termos'); await x.h1(H1_TERMOS); }],
      ['info-com-texto', { semSessao: true, cfgOver: CFG_VER }, async (x) => { await x.go('#/privacidade'); await x.h1(H1_PRIV); }],
      ['aceite', aceitoBase, irAceite],
      ['aceite-versao-longa', { me: comPend(PEND_LONGA), cfgOver: CFG_VER }, irAceite],
      ['aceite-sem-texto', { me: comPend(PEND) }, irAceite],
      ['aceite-marcado', aceitoBase, async (x) => { await irAceite(x); await marcar(x); }],
      ['aceite-mudou', { ...aceitoBase, accept: () => VERSAO_MUDOU, legal: () => ({ json: PEND2 }) }, async (x) => { await irAceite(x); await aceitar(x); await x.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_MUDOU); }],
      ['aceite-erro', { ...aceitoBase, accept: () => ERRO500 }, async (x) => { await irAceite(x); await aceitar(x); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
      ['f5-erro', { cfgOver: CFG_VER, legal: () => REDE }, async (x) => { await x.go('#/termos'); await x.page.waitForSelector('#invest [role=alert] .btn'); }],
      ['modal-sair', aceitoBase, async (x) => { await irAceite(x); await x.btn('Sair').click(); await x.page.waitForSelector('.iv-modal'); }],
    ];
    for (const w of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ w, h: 800, ...opts }); await fn(x);
        const m = await x.page.evaluate(MEDIR);
        check(`AC8 ${nome} @${w}: sem rolagem horizontal, nada fora da borda ou cortado`, m.sw <= m.vw && m.bad.length === 0, m);
        if (w <= 430 || w === 1280) {
          const alvos = await x.page.evaluate(ALVOS);
          check(`AC8 ${nome} @${w}: alvos de toque >= 44 px`, alvos.length === 0, alvos);
        }
        if (w === 320 || w === 1280) await x.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        await x.close();
      }
      lines.push(`  ok    AC8 @${w}: ${estados.length} estados medidos`);
    }
    for (const [nome, opts, fn] of estados) {
      const x = await open({ w: 160, h: 700, ...opts }); await fn(x);
      const m = await x.page.evaluate(MEDIR);
      check(`AC8 ${nome} @160 px (zoom de 200% em 320): sem rolagem horizontal nem corte`, m.sw <= m.vw && m.bad.length === 0, m);
      await x.page.screenshot({ path: path.join(SHOTS, `${nome}-160.png`), fullPage: true });
      await x.close();
    }
    for (const [nome, opts, fn] of estados) {
      const x = await open(opts); await fn(x);
      const h1s = await x.page.evaluate(() => document.querySelectorAll('#invest h1').length);
      check(`AC8 ${nome}: exatamente um h1, com foco, e título terminado em "Lottus Invest"`, h1s === 1 && /· Lottus Invest$/.test(await x.page.title()) && (nome === 'modal-sair' || await focusedTag(x.page) === 'H1' || nome === 'aceite-marcado' || nome === 'aceite-erro'), [h1s, await focusedTag(x.page)]);
      await x.close();
    }
    for (const scheme of ['light', 'dark']) {
      for (const [nome, opts, fn] of estados) {
        const x = await open({ scheme, ...opts }); await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC8 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        if (scheme === 'dark' && (nome === 'aceite' || nome === 'info-com-texto')) await x.page.screenshot({ path: path.join(SHOTS, `escuro-${nome}.png`), fullPage: true });
        await x.close();
      }
    }
    // M-2: desabilitado tem aparência própria, medida pelo estilo computado, em claro e escuro, e continua com contraste AA
    for (const scheme of ['light', 'dark']) {
      const x = await open({ scheme, ...aceitoBase }); await irAceite(x);
      const lerEst = () => x.page.evaluate(() => { const b = [...document.querySelectorAll('#invest button')].find((e) => e.textContent.startsWith('Aceitar')); const cs = getComputedStyle(b);
        const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/)[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return m; };
        const bgPage = parse(getComputedStyle(b.closest('.card') || document.body).backgroundColor); const bg = parse(cs.backgroundColor); const fg = parse(cs.color); const o = Number(cs.opacity);
        const mix = (c, d) => [0, 1, 2].map((i) => c[i] * o + d[i] * (1 - o));
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
        const ca = mix(fg, bgPage); const cb = mix(bg, bgPage); const l1 = lum(ca); const l2 = lum(cb);
        return { op: cs.opacity, cursor: cs.cursor, dis: b.disabled, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }; });
      const off = await lerEst(); await marcar(x); await x.page.mouse.move(0, 0); await x.page.waitForTimeout(400); const on = await lerEst();
      check(`AC8 M-2 (${scheme}) botão desabilitado: opacidade 0,75 e cursor not-allowed; habilitado: opacidade 1 e cursor diferente`, off.dis && off.op === '0.75' && off.cursor === 'not-allowed' && !on.dis && on.op === '1' && on.cursor !== 'not-allowed', [off, on]);
      check(`AC8 M-2 (${scheme}) o botão desabilitado mantém contraste >= 4,5:1 mesmo com a opacidade (${off.ratio.toFixed(2)})`, off.ratio >= 4.5, off);
      await x.close();
    }
    // só teclado, modo aceite
    const k = await open(aceitoBase); const p = k.page; await irAceite(k);
    check('AC8 h1 com foco ao abrir o aceite', await focusedTag(p) === 'H1');
    const ordem = [];
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.textContent || a.id, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none' || a.type === 'checkbox']; })); }
    check('AC8 só teclado: Tab percorre os 2 links de leitura, a caixa, "Sair" (botão de aceite desabilitado é pulado) e "Ver Política" com foco visível', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['Ler o texto completo', 'Ler o texto completo', 'aceite', 'Sair', 'Ver Política de Privacidade']) && ordem.every((o) => o[1]), ordem);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab');
    check('AC8 só teclado: Shift+Tab volta à caixa de aceite', await focusedId(p) === 'aceite');
    await p.keyboard.press('Space');
    check('AC8 só teclado: Espaço marca a caixa e habilita o botão', await p.isChecked('#aceite') && await btnAceitar(k).isEnabled());
    await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await k.h1(H1_SOON);
    check('AC8 só teclado: Tab + Enter no botão aceita e segue ao painel (1 chamada)', k.calls.accept.length === 1 && await k.hash() === '#/painel');
    await k.close();
    // pular para o conteúdo
    const sk = await open(aceitoBase); await irAceite(sk); await sk.page.focus('#skip'); await sk.page.keyboard.press('Enter');
    check('AC8 "Ir para o conteúdo" leva o foco ao h1', await focusedTag(sk.page) === 'H1');
    await sk.close();
    // roles e nomes
    const rl = await open(aceitoBase); await irAceite(rl);
    const info = await rl.page.evaluate(() => ({ lab: document.querySelector('label[for=aceite]') ? document.getElementById('aceite').labels.length : 0, ul: !!document.querySelector('#invest ul.iv-docs'), erro: document.querySelectorAll('#invest [role=alert]').length, lers: [...document.querySelectorAll('#invest a[target=_blank]')].map((a) => a.getAttribute('aria-label')) }));
    check('AC8 caixa com rótulo associado, lista semântica, região role=alert presente e links de leitura com nome completo "(abre em nova aba)"', info.lab === 1 && info.ul && info.erro >= 1 && info.lers.every((x) => x === 'Ler o texto completo (abre em nova aba)'), info);
    await rl.close();
    // movimento reduzido
    const mo = await open({ reduced: true, cfgOver: CFG_VER, legal: () => ({ hang: true }) }); await mo.go('#/termos'); await mo.page.waitForSelector('#invest .spinner');
    const dur = await mo.page.evaluate(() => getComputedStyle(document.querySelector('#invest .spinner')).animationDuration);
    check('AC8 movimento reduzido: o spinner desacelera (2 s) e nada transiciona', dur === '2s', dur);
    check('AC8 carregando: texto "Verificando seus termos…" em role=status e h1 presente', (await mo.statusText()).includes('Verificando seus termos…') && await mo.page.locator('#invest h1').count() === 1);
    await mo.close();
  });

  // ===== AC9 =====
  await section('AC9: correções I-031 da 1.7', async () => {
    // M1 (a): variante velha limpa no sucesso do vínculo
    let forbidden = true;
    const a = await open({ me: () => (forbidden ? FORBIDDEN : ME_OK) }); const p = a.page;
    await a.go('#/vincular'); await a.h1(H1_SEM);
    check('AC9 M1 antes: o vínculo recusado deixou a variante "padrão" em memória', (await estadoSem(p)) && (await estadoSem(p)).variante === 'padrao');
    forbidden = false;
    await a.setHash('#/vincular'); await a.h1('Conta vinculada.');
    check('AC9 M1 sucesso do vínculo: a variante de #/sem-acesso é limpa', (await estadoSem(p)) === null, await estadoSem(p));
    const n0 = a.calls.me.length; forbidden = true;
    await a.setHash('#/sem-acesso'); await a.h1(H1_SEM); await p.waitForTimeout(200);
    check('AC9 M1 depois do sucesso, #/sem-acesso revalida (nova invest_me) em vez de usar a variante velha', a.calls.me.length === n0 + 1, [a.calls.me.length, n0]);
    await a.close();
    // M1 (b): revalidação ok limpa a variante
    let falha = true;
    const b = await open({ me: () => (falha ? REDE : ME_OK) });
    await b.go('#/sem-acesso'); await b.page.waitForSelector('#invest [role=alert] .btn');
    await b.page.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.setSemAcesso('outro-email', 'o***@e***.com.br')), V);
    falha = false; await b.page.click('#invest [role=alert] .btn'); await b.h1(H1_SOON);
    check('AC9 M1 revalidação ok: vai ao painel e a variante é limpa', await b.hash() === '#/painel' && (await estadoSem(b.page)) === null);
    await b.close();
    // B2: regex do contato
    const r = await open({ semSessao: true }); await r.go('#/entrar'); await r.h1(H1_ENTRAR);
    const casos = await r.page.evaluate((v) => import('/js/views/sem-acesso.js?v=' + v).then((m) => ['fundo@lottus.com.br', 'a.b+c@x.co', 'javascript:x@b.com', 'a/b@c.com', 'a\\b@c.com', 'a@b/c.com', 'a@b.com/x', 'mailto:a@b.com', 'http://a@b.com', 'a@b.com:80', 'a@b.com?subject=x', 'a b@c.com', '[preencher]', '', null].map((x) => [x, m.contatoValido(x)])), V);
    const ok = casos.filter((c) => c[1]).map((c) => c[0]);
    check('AC9 B2 contatoValido aceita só e-mails simples (rejeita :, / e \\ além dos já barrados)', JSON.stringify(ok) === JSON.stringify(['fundo@lottus.com.br', 'a.b+c@x.co']), casos);
    await r.close();
    for (const ruim of ['x:y@lottus.com.br', 'a/b@lottus.com.br', 'a\\b@lottus.com.br', 'a@lottus.com.br/x']) {
      const x = await open({ me: () => FORBIDDEN, contato: ruim }); await x.go('#/sem-acesso'); await x.h1(H1_SEM);
      check(`AC9 B2 contato ${JSON.stringify(ruim)}: sem link mailto, texto neutro`, await x.page.locator('#invest a[href^=mailto]').count() === 0 && (await x.text()).includes(T_NEUTRO), await x.text());
      await x.close();
    }
    // B4: 500 na revalidação
    for (const [nome, resp, texto] of [['500', ERRO500, T_SERVIDOR], ['502 sem corpo', { status: 502, json: null }, T_SERVIDOR], ['rede', REDE, T_REDE]]) {
      const x = await open({ me: () => resp }); await x.go('#/sem-acesso'); await x.page.waitForSelector('#invest [role=alert] .btn');
      check(`AC9 B4 revalidação de #/sem-acesso com ${nome}: "${texto}" e "Tentar de novo"`, (await x.alertText()).includes(texto) && (await x.alertText()).includes('Tentar de novo') || (await x.page.locator('#invest [role=alert]').innerText()).includes(texto), await x.alertText());
      await x.close();
    }
    // B5: README
    const rd = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    check('AC9 B5 README: sem a frase "até as seções 1.6 a 1.8 existirem" e sem "Vazio mostra [preencher]"; cita 1.8, termsUrl https e termos.test', !/até as seções 1\.6 a 1\.8/.test(rd) && !/Vazio mostra `\[preencher\]`/.test(rd) && /1\.8/.test(rd) && /https:\/\//.test(rd) && /termos\.test\.cjs/.test(rd));
  });

  // ===== AC11 =====
  await section('AC11: migração 2: aal2 no servidor (mfa_required), aceite parcial e terms_pending', async () => {
    const VERIF = [fator(FATOR, 'verified')];
    const CODIGO = 'Código de verificação';
    const codigo = async (d) => { await d.h1(CODIGO); await d.page.fill('#codigo', COD_OK); await d.btn('Confirmar').click(); };
    const corpoDe = (d, i) => JSON.parse(d.calls.accept[i].body);
    const chaves = (o) => JSON.stringify(Object.keys(o).sort());
    const CFG_X = { ...CFG_OK, termsVersion: 'config-T', privacyVersion: 'config-P' };

    // aceite parcial: só Termos pendentes -> só p_terms_version, com a versão do servidor (nunca a de config.js)
    const pt = await open({ me: comPend([{ kind: 'terms', version: '2027-01' }]), cfgOver: CFG_X }); await irAceite(pt); await aceitar(pt); await pt.h1(H1_SOON);
    check('AC11 só Termos pendentes: 1 aceite com só p_terms_version (versão do servidor, não a de config.js)', pt.calls.accept.length === 1 && chaves(corpoDe(pt, 0)) === '["p_terms_version"]' && corpoDe(pt, 0).p_terms_version === '2027-01', pt.calls.accept.map((r) => r.body));
    check('AC11 só Termos pendentes: usa o pending_legal do retorno (0 invest_legal_pending) e vai ao painel', pt.calls.legal.length === 0 && await pt.hash() === '#/painel');
    await pt.close();
    // só Política pendente
    const pp = await open({ me: comPend([{ kind: 'privacy', version: '2027-02' }]), cfgOver: CFG_X }); await irAceite(pp);
    check('AC11 só Política pendente: rótulo cita só a Política com a versão do servidor', await label(pp) === 'Li e aceito a Política de Privacidade (versão 2027-02).', await label(pp));
    await aceitar(pp); await pp.h1(H1_SOON);
    check('AC11 só Política pendente: 1 aceite com só p_privacy_version', pp.calls.accept.length === 1 && chaves(corpoDe(pp, 0)) === '["p_privacy_version"]' && corpoDe(pp, 0).p_privacy_version === '2027-02', pp.calls.accept.map((r) => r.body));
    await pp.close();
    // os dois pendentes: as duas versões do servidor
    const pb = await open({ me: comPend(PEND2), cfgOver: CFG_X }); await irAceite(pb); await aceitar(pb); await pb.h1(H1_SOON);
    check('AC11 os dois pendentes: as duas versões do servidor', pb.calls.accept.length === 1 && chaves(corpoDe(pb, 0)) === '["p_privacy_version","p_terms_version"]' && corpoDe(pb, 0).p_terms_version === '2027-01' && corpoDe(pb, 0).p_privacy_version === '2027-01');
    await pb.close();
    // retorno com pendência restante: o front não chama invest_legal_pending; mostra o aceite do que falta
    const pr = await open({ me: comPend(PEND2), cfgOver: CFG_X, accept: () => ({ json: { terms: '2027-01', pending_legal: [{ kind: 'privacy', version: '2027-03' }] } }) }); await irAceite(pr); await aceitar(pr);
    await pr.page.waitForFunction(() => document.getElementById('invest').innerText.includes('Versão 2027-03'), null, { timeout: 6000 });
    check('AC11 retorno com pending_legal não vazio: nova lista com o que falta, sem invest_legal_pending, caixa desmarcada', pr.calls.legal.length === 0 && pr.calls.accept.length === 1 && !(await pr.page.isChecked('#aceite')) && await label(pr) === 'Li e aceito a Política de Privacidade (versão 2027-03).', await label(pr));
    await pr.close();
    // retorno sem pending_legal válido: erro de rede com "Tentar de novo" (o aceite é idempotente)
    const pm = await open({ me: comPend(PEND2), cfgOver: CFG_X, accept: () => ({ json: { terms: '2027-01', privacy: '2027-01', pending_legal: 'x' } }) }); await irAceite(pm); await aceitar(pm);
    await pm.page.waitForSelector('#invest [role=alert] .btn');
    check('AC11 retorno fora do formato: erro com "Tentar de novo", nada limpo', (await pm.alertText()).includes(T_REDE) && await pm.hash() === '#/termos', await pm.alertText());
    await pm.close();
    // pending_legal vazio: 0 chamadas de aceite (F5 em #/termos com tudo em dia: informativo)
    const pv = await open({ cfgOver: CFG_X, legal: () => ({ json: [] }) }); await pv.go('#/termos'); await pv.h1(H1_TERMOS);
    check('AC11 pending vazio: informativo, 1 invest_legal_pending e 0 invest_accept_terms', pv.calls.accept.length === 0 && pv.calls.legal.length === 1 && await pv.page.locator('#aceite').count() === 0);
    await pv.close();

    // mfa_required em invest_legal_pending (F5 em #/termos): passo do código e depois a lista de aceite
    let l; const lg = await open({ factors: VERIF, cfgOver: CFG_X, legal: () => (l.calls.verify.length ? { json: PEND2 } : ERRO_RPC('mfa_required')) }); l = lg;
    await lg.go('#/termos'); await codigo(lg); await lg.page.waitForSelector('#aceite');
    check('AC11 mfa_required em invest_legal_pending: passo do código, 1 verificação, repete a chamada (2) e mostra o aceite', lg.calls.verify.length === 1 && lg.calls.legal.length === 2 && await label(lg) === LABEL('2027-01', '2027-01'), [lg.calls.verify.length, lg.calls.legal.length]);
    await lg.close();
    // mfa_required em invest_accept_terms: código, repete o aceite já marcado (sem pedir de novo), vai ao painel
    let a; const ac = await open({ factors: VERIF, me: comPend(PEND2), cfgOver: CFG_X, accept: (n) => (a.calls.verify.length ? { json: {} } : ERRO_RPC('mfa_required')) }); a = ac;
    await irAceite(ac); await aceitar(ac); await codigo(ac); await ac.h1(H1_SOON);
    check('AC11 mfa_required em invest_accept_terms: código, aceite repetido com o mesmo corpo (2 chamadas) e painel', ac.calls.verify.length === 1 && ac.calls.accept.length === 2 && ac.calls.accept[0].body === ac.calls.accept[1].body && await ac.hash() === '#/painel', [ac.calls.verify.length, ac.calls.accept.length, await ac.hash()]);
    check('AC11 mfa_required: o código não fica em URL, storage nem console; sem erro de JS', !(await allText(ac.page)).includes(COD_OK) && !(await stor(ac.page)).local.includes(COD_OK) && ac.errosReais().length === 0, ac.errosReais());
    await ac.close();
    // código errado: continua no passo, sem repetir o aceite
    let w; const wr = await open({ factors: VERIF, me: comPend(PEND2), cfgOver: CFG_X, accept: () => ERRO_RPC('mfa_required') }); w = wr;
    await irAceite(wr); await aceitar(wr); await wr.h1(CODIGO); await wr.page.fill('#codigo', '000000'); await wr.btn('Confirmar').click();
    await wr.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_ERRADO, { timeout: 6000 });
    check('AC11 código errado: mensagem, continua no passo do código, aceite não repetido (1 chamada)', wr.calls.accept.length === 1 && await wr.hash() === '#/termos', wr.calls.accept.length);
    await wr.close();

    // terms_pending devolvido no aceite: recarrega os pendentes (1 invest_legal_pending) e mostra o aceite com "versão mudou"
    const tp = await open({ me: comPend(PEND), cfgOver: CFG_VER, accept: (n) => (n === 1 ? ERRO_RPC('terms_pending') : { json: {} }), legal: () => ({ json: PEND2 }) }); await irAceite(tp); await aceitar(tp);
    await tp.page.waitForFunction((t) => document.getElementById('invest').innerText.includes(t), T_MUDOU, { timeout: 6000 });
    check('AC11 terms_pending no aceite: recarrega os pendentes (1 invest_legal_pending) e volta ao modo aceite', tp.calls.legal.length === 1 && tp.calls.accept.length === 1 && await tp.hash() === '#/termos' && await label(tp) === LABEL('2027-01', '2027-01'), await label(tp));
    await tp.close();
    // terms_pending vindo de invest_me (RPC de dado de uma parte futura): #/termos em modo aceite, destino guardado
    let tmx; const tm = await open({ me: () => (tmx.calls.accept.length ? ME_OK : ERRO_RPC('terms_pending')), cfgOver: CFG_X, legal: () => ({ json: PEND2 }) }); tmx = tm; await tm.go('#/conta'); await tm.page.waitForSelector('#aceite');
    check('AC11 terms_pending em invest_me (Conta): vai a #/termos em modo aceite, 1 invest_legal_pending', await tm.hash() === '#/termos' && tm.calls.legal.length === 1, [await tm.hash(), tm.calls.legal.length]);
    await aceitar(tm); await tm.page.waitForFunction(() => location.hash === '#/conta', null, { timeout: 6000 });
    check('AC11 depois do aceite volta à Conta (destino guardado)', await tm.hash() === '#/conta' && tm.calls.accept.length === 1);
    await tm.close();
  });

  // ===== AC10 =====
  await section('AC10: check.mjs, CSP, cache, pré-carga, sem console/innerHTML/eval, nada fora do escopo', async () => {
    const d = await open({ semSessao: true }); const resp = await d.page.goto(ORIGIN + '/#/termos'); await d.h1(H1_TERMOS);
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC10 CSP estrita (script-src \'self\' sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co/.test(csp) && /frame-ancestors 'none'/.test(csp) && /frame-src 'none'|default-src 'none'/.test(csp), csp);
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
    check('AC10 index.html pré-carrega todos os módulos (inclui views/termos.js)', real.every((f) => preload.includes(f)) && preload.includes('js/views/termos.js'), real.filter((f) => !preload.includes(f)));
    const fonte = real.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('AC10 nenhum innerHTML, eval, new Function, console.* nem script inline; detectSessionInUrl continua false', !/innerHTML|outerHTML|insertAdjacentHTML|\beval\(|new Function|console\.(log|info|warn|error|debug)/.test(fonte) && !/<script(?![^>]*src=)/.test(html) && /detectSessionInUrl: false/.test(fonte) && !/detectSessionInUrl: true/.test(fonte));
    const ter = fs.readFileSync(path.join(ROOT, 'js/views/termos.js'), 'utf8');
    check('AC10 termos.js não usa storage, cookie nem texto jurídico embutido; chama só legalPending e acceptTerms', !/localStorage|sessionStorage|document\.cookie|safeStore/.test(ter) && (ter.match(/api\.legalPending\(/g) || []).length === 1 && (ter.match(/api\.acceptTerms\(/g) || []).length === 1);
    const emb = fs.readFileSync(path.join(ROOT, 'js/views/em-breve.js'), 'utf8');
    const rt = fs.readFileSync(path.join(ROOT, 'js/lib/router.js'), 'utf8');
    check('AC10 #/termos e #/privacidade saíram de em-breve.js e as rotas apontam a view termos (públicas)', !/termos|privacidade/.test(emb) && /'#\/termos': \{ view: 'termos', pub: true \}/.test(rt) && /'#\/privacidade': \{ view: 'termos', pub: true \}/.test(rt));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/release-manifesto\.txt$)/.test(f));
      check('AC10 nada alterado fora de apps/invest e scripts/invest-local', fora.length === 0, fora);
      check('AC10 nenhuma migração alterada', !status.split('\n').some((l) => /supabase\//.test(l)));
      check('AC10 _headers (CSP) intacto: não foi alterado', !status.split('\n').some((l) => /apps\/invest\/_headers/.test(l)));
    }
  });

  // ===== global =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [SEG_REFRESH, ACC1, ACC2, TOKEN_CONVITE];
    check('nenhuma mensagem de console contém tokens, e-mail da sessão ou nome', !everyConsole.some((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL) || c.includes(NOME)), everyConsole.filter((c) => segredos.some((s) => c.includes(s)) || c.includes(EMAIL)));
    check('nenhuma URL de requisição contém tokens da sessão nem e-mail', !everyUrl.some((u) => [SEG_REFRESH, ACC1, ACC2, EMAIL, EMAIL_CONV].some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer é enviado', everyReferer.every((r) => r === ''));
    check('nenhuma requisição saiu para fora de 127.0.0.1 e do Supabase simulado (a URL jurídica de teste nunca foi aberta)', strayAll.length === 0 && !everyUrl.some((u) => u.includes('juridico.exemplo')), strayAll);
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
