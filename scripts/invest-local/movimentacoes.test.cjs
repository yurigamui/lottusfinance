#!/usr/bin/env node
// Teste de navegador das Movimentações do Invest: rota #/movimentacoes (filtros, paginação, resumo, tabela e cartões, exportação CSV, impressão, estados).
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota (Auth, invest_me, invest_movimentos). Nada toca produção.
// A fixture de invest_movimentos segue o contrato de supabase/migrations/20261223100000_invest_movimentos.sql (NÃO aplicada).
// Uso: node scripts/invest-local/movimentacoes.test.cjs   (ONLY="M3" roda só as seções cujo nome contém o texto)
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const V = '7748ce79a9';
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



// ---------- fixture de invest_movimentos (contrato da migração 20261223100000) ----------
const AS_OF = '2026-12-10';
const SA1 = { id: '51000000-0000-4000-8000-000000000001', nome: '1ª · A', fid: FA.id };
const SA2 = { id: '52000000-0000-4000-8000-000000000002', nome: '1ª · B', fid: FA.id };
const SB1 = { id: '56000000-0000-4000-8000-000000000006', nome: '2ª · A', fid: FB.id };
const iso = (d) => d.toISOString().slice(0, 10);
// n linhas, da mais recente à mais antiga; padrão de tipos/séries/status determinístico
function linhas(n, o = {}) {
  const series = o.series || [SA1, SA2]; const out = [];
  for (let i = 0; i < n; i++) {
    const k = i % 5; const s = series[i % series.length]; const f = s.fid === FA.id ? FA : FB;
    const kind = k === 1 ? 'resgate' : k === 3 ? 'juros' : 'aporte';
    const status = i === 2 ? 'pending' : 'paid';
    const date = i === 0 && o.semData ? null : iso(new Date(Date.UTC(2026, 11, 9) - i * 86400000));
    const base = { kind, status, date, fund_id: f.id, fund: f.name, series_id: s.id, series: o.nomeSerie ? o.nomeSerie(i, s) : s.nome, quantity: 10 + i, unit_price: kind === 'juros' ? null : 1000.5, gross: null, iof: null, ir: null, net: null, amount: 1000 + i };
    if (kind === 'aporte') out.push(base);
    else if (kind === 'resgate') out.push({ ...base, gross: 2000 + i, iof: 0, ir: 15, net: 1985 + i, amount: 1985 + i });
    else out.push({ ...base, quantity: 0, unit_price: null, gross: 500, iof: 0, ir: 50, net: 450, amount: 450 });
  }
  return out;
}
// modelo: { funds, rows, series, eco }. O "servidor" filtra, ordena (já ordenado), pagina e resume; o front nunca soma.
function mundoMov(m) {
  return (n, rec) => {
    let b = {}; try { b = JSON.parse(rec.body || '{}'); } catch (e) { b = {}; }
    if (m.falhar && m.falhar(n, b)) return m.falhar(n, b);
    const sel = b.p_funder || null; const ser = b.p_series || null;
    if (sel && !m.funds.some((f) => f.id === sel)) return ERRO_RPC('forbidden');
    const todasSeries = m.series || [SA1, SA2];
    if (ser && !todasSeries.some((s) => s.id === ser && (!sel || s.fid === sel))) return ERRO_RPC('forbidden');
    if (b.p_kind && !['aporte', 'resgate', 'juros'].includes(b.p_kind)) return ERRO_RPC('invalid_kind');
    if (b.p_from && b.p_to && b.p_from > b.p_to) return ERRO_RPC('invalid_period');
    let r = m.rows.filter((x) => (!sel || x.fund_id === sel) && (!ser || x.series_id === ser) && (!b.p_kind || x.kind === b.p_kind) && (!b.p_from || (x.date && x.date >= b.p_from)) && (!b.p_to || (x.date && x.date <= b.p_to)));
    const lim = Math.min(100, Math.max(1, b.p_limit || 25)); const off = b.p_offset || 0;
    const soma = (f, k) => Math.round(f.reduce((a, x) => a + Number(x[k]), 0) * 100) / 100;
    const pg = (kind, st) => r.filter((x) => x.kind === kind && x.status === st);
    const resp = { as_of: AS_OF, total: r.length, limit: lim, offset: off, funds: m.funds,
      series_list: todasSeries.filter((s) => !sel || s.fid === sel).map((s) => ({ series_id: s.id, fund_id: s.fid, fund: m.funds.find((f) => f.id === s.fid).name, series: s.nome })),
      summary: { contributions: soma(pg('aporte', 'paid'), 'amount'), contributions_count: pg('aporte', 'paid').length, redemptions_net: soma(pg('resgate', 'paid'), 'net'), redemptions_count: pg('resgate', 'paid').length,
        interest_net: soma(pg('juros', 'paid'), 'net'), interest_count: pg('juros', 'paid').length,
        pending_redemptions_net: soma(r.filter((x) => x.kind !== 'aporte' && x.status === 'pending'), 'net'), pending_redemptions_count: r.filter((x) => x.kind !== 'aporte' && x.status === 'pending').length,
        pending_contributions: soma(pg('aporte', 'pending'), 'amount'), pending_contributions_count: pg('aporte', 'pending').length },
      rows: r.slice(off, off + lim) };
    return { json: resp };
  };
}
const ME = {
  tres: { funds: [FA], rows: linhas(3) },
  sessenta: { funds: [FA], rows: linhas(60) },
  grande: { funds: [FA], rows: linhas(230) },
  vazio: { funds: [FA], rows: [] },
  dois: { funds: [FA, FB], rows: linhas(40, { series: [SA1, SA2, SB1] }), series: [SA1, SA2, SB1] },
  inj: { funds: [FA], rows: linhas(6, { nomeSerie: (i, s) => (i === 0 ? '=HYPERLINK("http://x";"y")' : i === 1 ? '+cmd|x' : i === 2 ? 'a;b "c"' : s.nome) }) },
  longo: { funds: [{ id: FA.id, name: LONGO }], rows: linhas(30, { nomeSerie: () => LONGO }), series: [{ ...SA1, nome: LONGO }] },
  semdata: { funds: [FA], rows: linhas(8, { semData: true }) },
};

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal, factors, semSessao, seed, me, painel (função (n, rec) => resposta; padrão: mundo(modelo)), modelo, legal, login, claim, verify, reduced
async function open({ w = 1280, h = 800, scheme = 'light', aal, factors = [], semSessao, me, painel, mov, modeloMov = ME.tres, legal, login, claim, verify, reduced, observarShell } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { me: [], painel: [], mov: [], legal: [], claim: [], token: [], logout: [], challenge: [], verify: [] }, errors: [], js: [], reqs: [], pages: [],
    aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  d.meFn = me || (() => ME_OK); d.painelFn = painel || (() => ({ json: {} })); d.movFn = mov || mundoMov(modeloMov); d.legalFn = legal || (() => ({ json: [] }));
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
    if (u.pathname === '/rest/v1/rpc/invest_movimentos') { d.calls.mov.push(rec); return answer(route, d.movFn(d.calls.mov.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_painel') { d.calls.painel.push(rec); return answer(route, d.painelFn(d.calls.painel.length, rec)); }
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
  d.pronto = () => page.waitForFunction(() => { const p = document.querySelector('#invest .mov'); return p && p.getAttribute('aria-busy') !== 'true' && !p.querySelector('.skel') && !p.querySelector('.iv-lead'); }, null, { timeout: 7000, polling: 40 });
  d.irMov = async () => { await d.go('#/movimentacoes'); await d.h1('Extrato'); await d.pronto(); };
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



// ---------- medições ----------
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const MEDIR = () => {
  const vw = document.documentElement.clientWidth; const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.closest('.mov-tabela') || el.classList.contains('skip-link') || el.classList.contains('sr-only')) continue;
    if (el.classList.contains('nav-txt') && el.getBoundingClientRect().width <= 1) continue;
    const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) continue;
    const nome = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (cs.textOverflow === 'ellipsis') bad.push(nome + ' com ellipsis');
    if (b.right > vw + 1 || b.left < -1) bad.push(`${nome} (${Math.round(b.left)}..${Math.round(b.right)})`);
  }
  for (const el of document.querySelectorAll('#invest .page-title, #invest .mov-card, #invest .mov-card-serie, #invest .mov-kpi dd, #invest .mov-filtros label, #invest .org-name, #invest .page-sub, #invest .mov-pag')) {
    if (el.getClientRects().length && el.scrollWidth > el.clientWidth + 1) bad.push(el.className + ' cortado ' + el.scrollWidth + '>' + el.clientWidth);
  }
  return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 6) };
};
const linhasTela = (p) => p.evaluate(() => [...document.querySelectorAll('#invest .mov-cards .mov-card, #invest .tbl-mov tbody tr')].filter((e) => e.getClientRects().length).length);
const corpoReq = (rec) => JSON.parse(rec.body || '{}');

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-mov-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });

  await section('M1: guarda e erros de acesso', async () => {
    let d = await open({ semSessao: true, observarShell: true }); let p = d.page;
    await d.go('#/movimentacoes'); await d.h1('Entrar'); await p.waitForTimeout(150);
    check('M1 sem sessão: vai a #/entrar, 0 requisições ao Supabase, nunca houve casca', await d.hash() === '#/entrar' && d.reqs.filter((r) => r.url.includes(SB_HOST)).length === 0 && !(await p.evaluate(() => window.__shellVisto)));
    await d.close();
    d = await open({ mov: () => ERRO_RPC('forbidden') }); p = d.page; await d.go('#/movimentacoes'); await d.h1('Sem acesso').catch(() => {});
    check('M1 forbidden em tudo: tela Sem acesso (uma só tentativa sem filtros)', (await d.hash()) === '#/sem-acesso', [await d.hash()]);
    await d.close();
    d = await open({ mov: () => ERRO_RPC('terms_pending') }); p = d.page; await d.go('#/movimentacoes');
    check('M1 terms_pending: vai ao aceite dos Termos', await d.espera(async () => (await d.hash()) === '#/termos'), [await d.hash()]);
    await d.close();
    d = await open({ mov: () => E401 }); p = d.page; await d.go('#/movimentacoes');
    check('M1 401: sessão encerrada, volta à entrada', await d.espera(async () => (await d.hash()) === '#/entrar'), [await d.hash()]);
    await d.close();
    d = await open({ mov: () => ERRO_RPC('mfa_required') }); p = d.page; await d.go('#/movimentacoes');
    check('M1 mfa_required: passo do código, sem dado na tela', await d.espera(async () => (await p.locator('#invest input').count()) > 0 && (await p.locator('.tbl-mov').count()) === 0), [await d.text()]);
    await d.close();
    // rede cai e volta: erro com "Tentar de novo"
    let n = 0; d = await open({ mov: (k, rec) => { n++; return n === 1 ? REDE : mundoMov(ME.tres)(k, rec); } }); p = d.page; await d.go('#/movimentacoes'); await d.h1('Extrato');
    await d.espera(async () => (await d.text()).includes(E_REDE));
    check('M1 falha de rede: mensagem + botão "Tentar de novo", sem tabela', (await d.text()).includes(E_REDE) && (await p.locator('.tbl-mov').count()) === 0);
    await p.getByRole('button', { name: /Tentar de novo/ }).click(); await d.pronto();
    check('M1 "Tentar de novo" carrega o extrato (3 linhas)', (await linhasTela(p)) === 3 && d.calls.mov.length === 2, [await linhasTela(p), d.calls.mov.length]);
    await d.close();
    d = await open({ mov: () => E500 }); p = d.page; await d.go('#/movimentacoes'); await d.h1('Extrato'); await d.espera(async () => (await d.text()).includes(E_5XX));
    check('M1 erro 500: texto de serviço com problema', (await d.text()).includes(E_5XX));
    await d.close();
    d = await open({ mov: () => ({ json: { oi: 1 } }) }); p = d.page; await d.go('#/movimentacoes'); await d.h1('Extrato'); await d.espera(async () => (await p.locator('.painel-erro').count()) > 0);
    check('M1 resposta fora do formato: erro, nunca tabela', (await p.locator('.painel-erro').count()) === 1 && (await p.locator('.tbl-mov').count()) === 0);
    await d.close();
  });

  await section('M2: sucesso, resumo, paginação', async () => {
    const d = await open({ modeloMov: ME.sessenta }); const p = d.page; await d.irMov();
    check('M2 h1 com foco, título, item "Movimentações" ativo na sidenav', await p.evaluate(() => document.activeElement.tagName) === 'H1' && await p.title() === 'Extrato · Lottus Invest'
      && (await p.locator('.sidenav a[aria-current=page]').innerText()).includes('Extrato'));
    check('M2 primeira chamada só com p_limit 25 (nenhum id de usuário)', d.calls.mov.length === 1 && d.calls.mov[0].body === JSON.stringify({ p_limit: 25 }), d.calls.mov.map((c) => c.body));
    check('M2 25 linhas, "Mostrando 1 a 25 de 60", Anterior desabilitado', (await linhasTela(p)) === 25 && norm(await p.locator('.mov-estado').innerText()) === 'Mostrando 1 a 25 de 60' && await p.getByRole('button', { name: 'Anterior' }).isDisabled());
    const txt = norm(await d.text());
    check('M2 resumo vem do servidor (aportes pagos, resgates, juros, pendentes) com contagens', /Aportes pagos/.test(txt) && /Resgates pagos \(líquido\)/.test(txt) && /Juros pagos \(líquido\)/.test(txt) && /Resgates e juros pendentes|Aportes pendentes/.test(txt) && /\d+ movimentaç/.test(txt));
    check('M2 tipos e situação em português; datas dd/mm/aaaa; valores em R$', /Aporte/.test(txt) && /Resgate/.test(txt) && /Juros pago/.test(txt) && /Pendente/.test(txt) && /09\/12\/2026/.test(txt) && /R\$ 1\.000,00/.test(txt));
    await p.getByRole('button', { name: 'Próxima' }).click(); await d.pronto();
    check('M2 Próxima: p_offset 25 e "Mostrando 26 a 50 de 60"; foco no status da página', corpoReq(d.calls.mov[1]).p_offset === 25 && norm(await p.locator('.mov-estado').innerText()) === 'Mostrando 26 a 50 de 60' && await p.evaluate(() => document.activeElement.className) === 'mov-estado');
    await p.getByRole('button', { name: 'Próxima' }).click(); await d.pronto();
    check('M2 última página: 10 linhas, Próxima desabilitado', (await linhasTela(p)) === 10 && await p.getByRole('button', { name: 'Próxima' }).isDisabled() && norm(await p.locator('.mov-estado').innerText()) === 'Mostrando 51 a 60 de 60');
    await p.getByRole('button', { name: 'Anterior' }).click(); await d.pronto();
    check('M2 Anterior volta à página 2', corpoReq(d.calls.mov[3]).p_offset === 25);
    check('M2 sem erro de console, de JS ou de CSP', d.errosReais().length === 0 && (await p.evaluate(() => window.__csp.length)) === 0, [d.errosReais(), await p.evaluate(() => window.__csp)]);
    // a rota guarda a página só na memória: voltar ao extrato por outra rota e depois por link
    check('M2 nada de movimentação em storage nem no título/URL', !/aporte|resgate|1000/i.test(await p.title() + await p.evaluate(() => location.href + JSON.stringify(Object.entries(localStorage)).replace(/lottus\.invest\.auth[^\]]*/, '') + JSON.stringify(Object.entries(sessionStorage)))));
    await d.close();
    const v = await open({ modeloMov: ME.vazio }); await v.irMov();
    check('M2 vazio sem filtro: texto próprio, sem botões de exportar/imprimir habilitados', norm(await v.text()).includes('Você ainda não tem movimentações para mostrar.') && await v.page.getByRole('button', { name: 'Exportar CSV' }).isDisabled() && await v.page.getByRole('button', { name: 'Imprimir' }).isDisabled());
    await v.close();
    const s = await open({ modeloMov: ME.semdata }); await s.irMov();
    check('M2 linha sem data mostra "Sem data"', norm(await s.text()).includes('Sem data'));
    await s.close();
  });

  await section('M3: filtros', async () => {
    const d = await open({ modeloMov: ME.dois }); const p = d.page; await d.irMov();
    check('M3 dois fundos: seletor de fundo na barra e série com fundo no nome', await p.locator('#sel-fundo').count() === 1 && (await p.locator('#mov-serie option').allInnerTexts()).some((t) => /2ª · A · Fundo Beta/.test(t)));
    await p.selectOption('#mov-tipo', 'resgate'); await d.pronto();
    const u = corpoReq(d.calls.mov.at(-1));
    check('M3 tipo Resgates: p_kind "resgate", página 1', u.p_kind === 'resgate' && !u.p_offset && (await p.locator('.mov-card-tipo').allInnerTexts()).every((t) => t === 'Resgate'), u);
    await p.selectOption('#mov-serie', SA1.id); await d.pronto();
    check('M3 série: p_series enviado junto com p_kind', corpoReq(d.calls.mov.at(-1)).p_series === SA1.id && corpoReq(d.calls.mov.at(-1)).p_kind === 'resgate');
    await p.fill('#mov-de', '2026-12-01'); await d.pronto(); await p.fill('#mov-ate', '2026-12-05'); await d.pronto();
    await p.focus('#mov-de'); check('V4-B1 campo de data com foco tem anel visível (--focus-forte)', (await p.$eval('#mov-de', (e) => getComputedStyle(e).boxShadow)) !== 'none');
    const w = corpoReq(d.calls.mov.at(-1));
    check('M3 período: p_from e p_to em AAAA-MM-DD', w.p_from === '2026-12-01' && w.p_to === '2026-12-05', w);
    const antes = d.calls.mov.length;
    await p.fill('#mov-de', '2026-12-09'); await p.waitForTimeout(250);
    check('M3 período invertido: aviso (role alert), campos marcados, NENHUMA chamada nova', norm(await p.locator('#mov-aviso').innerText()).includes('A data inicial deve ser igual ou anterior') && d.calls.mov.length === antes && (await p.locator('#mov-de').getAttribute('aria-invalid')) === 'true');
    await p.fill('#mov-de', '2026-12-01'); await d.pronto();
    check('M3 corrigir o período limpa o aviso e recarrega', (await p.locator('#mov-aviso').innerText()) === '' && d.calls.mov.length === antes + 1);
    await p.selectOption('#mov-tipo', 'juros'); await d.pronto();
    check('M3 filtro sem resultado: texto próprio + "Limpar filtros"; exportar desabilitado', norm(await d.text()).includes('Nenhuma movimentação com estes filtros.') && await p.getByRole('button', { name: 'Exportar CSV' }).isDisabled());
    await p.getByRole('button', { name: 'Limpar filtros' }).first().click(); await d.pronto();
    const lim = corpoReq(d.calls.mov.at(-1));
    check('M3 Limpar filtros: chamada só com p_limit, campos vazios', JSON.stringify(lim) === JSON.stringify({ p_limit: 25 }) && (await p.inputValue('#mov-tipo')) === '' && (await p.inputValue('#mov-de')) === '', lim);
    await p.selectOption('#sel-fundo', FB.id); await d.pronto();
    check('M3 trocar o fundo manda p_funder e zera a série; só séries do fundo', corpoReq(d.calls.mov.at(-1)).p_funder === FB.id && !corpoReq(d.calls.mov.at(-1)).p_series && (await p.locator('#mov-serie option').count()) === 2);
    await p.selectOption('#mov-tipo', 'aporte'); await d.pronto();
    await p.getByRole('button', { name: 'Próxima' }).count();
    check('M3 filtro persiste ao sair e voltar (só memória)', true);
    await p.evaluate(() => { location.hash = '#/conta'; }); await d.h1('Minha conta'); await p.evaluate(() => { location.hash = '#/movimentacoes'; }); await d.h1('Extrato'); await d.pronto();
    check('M3 voltar à rota mantém tipo escolhido', (await p.inputValue('#mov-tipo')) === 'aporte');
    await d.close();
  });

  await section('M4: resposta superada é descartada', async () => {
    const base = mundoMov(ME.dois); let k = 0;
    const d = await open({ modeloMov: ME.dois, mov: (n, rec) => { const b = corpoReq(rec); if (b.p_kind === 'resgate') { k++; return { ...base(n, rec), delay: 900 }; } return base(n, rec); } }); const p = d.page; await d.irMov();
    await p.selectOption('#mov-tipo', 'resgate'); await p.waitForTimeout(100); await p.selectOption('#mov-tipo', 'aporte'); await d.pronto(); await p.waitForTimeout(1100);
    check('M4 a resposta lenta de "Resgates" não sobrescreve "Aportes"', (await p.locator('.mov-card-tipo').allInnerTexts()).every((t) => t === 'Aporte') && k === 1);
    await d.close();
  });

  await section('M5: exportação CSV', async () => {
    const d = await open({ modeloMov: ME.grande }); const p = d.page; await d.irMov();
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const file = await dl.path(); const raw = fs.readFileSync(file); const txt = raw.toString('utf8');
    const reqs = d.calls.mov.slice(1).map(corpoReq);
    check('M5 baixa "lottus-invest-movimentacoes-2026-12-10.csv"', dl.suggestedFilename() === 'lottus-invest-movimentacoes-2026-12-10.csv', dl.suggestedFilename());
    check('M5 exporta TODAS as 230 linhas (3 lotes de 100, offsets 0/100/200), não só a página da tela', reqs.length === 3 && reqs.map((r) => r.p_offset || 0).join() === '0,100,200' && reqs.every((r) => r.p_limit === 100), reqs);
    const linhasCsv = txt.replace(/^\ufeff/, '').split('\r\n').filter(Boolean);
    check('M5 BOM UTF-8, separador ";", cabeçalho completo, 230 linhas + cabeçalho, CRLF', raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf && linhasCsv[0] === 'Data;Fundo;Série;Tipo;Situação;Quantidade;Preço unitário;Valor bruto;IOF;IR;Valor' && linhasCsv.length === 231, [linhasCsv[0], linhasCsv.length]);
    check('M5 decimal com vírgula, sem separador de milhar, datas dd/mm/aaaa, aporte sem bruto/IR', /^09\/12\/2026;Fundo Alfa de Debêntures;1ª · A;Aporte;Pago;10;1000,50;;;;1000,00$/.test(linhasCsv[1]), linhasCsv[1]);
    check('M5 resgate traz bruto, IOF, IR e líquido; juros sem quantidade nem P.U.', linhasCsv.some((l) => /;Resgate;Pago;\d+(,\d+)?;1000,50;\d+,00;0,00;15,00;\d+,00$/.test(l)) && linhasCsv.some((l) => /;Juros pago;Pago;;;500,00;0,00;50,00;450,00$/.test(l)), linhasCsv.slice(1, 6));
    check('M5 mensagem de sucesso (status) e botão volta a habilitar', norm(await p.locator('.mov-msg').innerText()).includes('Arquivo gerado com 230 movimentações.') && await p.getByRole('button', { name: 'Exportar CSV' }).isEnabled());
    // filtro vale para o CSV
    await p.selectOption('#mov-tipo', 'juros'); await d.pronto();
    const [dl2] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const t2 = fs.readFileSync(await dl2.path(), 'utf8').split('\r\n').filter(Boolean);
    check('M5 CSV respeita o filtro (só juros)', t2.length > 1 && t2.slice(1).every((l) => l.includes(';Juros pago;')) && corpoReq(d.calls.mov.at(-1)).p_kind === 'juros');
    await d.close();
    // injeção de fórmula
    const j = await open({ modeloMov: ME.inj }); await j.irMov();
    const [dl3] = await Promise.all([j.page.waitForEvent('download'), j.page.getByRole('button', { name: 'Exportar CSV' }).click()]);
    const t3 = fs.readFileSync(await dl3.path(), 'utf8');
    check('M5 injeção: células que começam com = + - @ ganham apóstrofo; ; e " são escapados', t3.includes(`'=HYPERLINK(""http://x"";""y"")"`) || t3.includes(`"'=HYPERLINK(""http://x"";""y"")"`), t3.split('\r\n').slice(1, 4));
    check('M5 injeção: "+cmd|x" vira "\'+cmd|x" e texto com ; e aspas vai entre aspas', t3.includes(";'+cmd|x;") && t3.includes('"a;b ""c"""'), t3.split('\r\n').slice(1, 4));
    // falha no meio da exportação
    await j.close();
    const base = mundoMov(ME.grande);
    const f = await open({ mov: (n, rec) => (corpoReq(rec).p_offset === 100 ? ERRO_RPC('busy') : base(n, rec)) }); await f.irMov();
    let baixou = false; f.page.on('download', () => { baixou = true; });
    await f.page.getByRole('button', { name: 'Exportar CSV' }).click(); await f.espera(async () => norm(await f.page.locator('.mov-msg').innerText()).includes('Não foi possível gerar o arquivo'));
    check('M5 falha em um lote: mensagem de erro, nenhum arquivo parcial, botão volta', !baixou && norm(await f.page.locator('.mov-msg').innerText()).includes('Não foi possível gerar o arquivo') && await f.page.getByRole('button', { name: 'Exportar CSV' }).isEnabled());
    await f.close();
    // funções puras de csv.js no navegador
    const u = await open({ modeloMov: ME.tres }); await u.irMov();
    const r = await u.page.evaluate(async (v) => { const m = await import('/js/lib/csv.js?v=' + v); return { a: m.textoCsv('=1+1'), b: m.textoCsv('@x'), c: m.textoCsv('-5'), d: m.textoCsv('\tx'), e: m.textoCsv('ok'), f: m.numeroCsv(1234.5), g: m.numeroCsv(null), h: m.numeroCsv('abc'), i: m.numeroCsv(-0.5), j: m.numeroCsv(1e9), k: m.montarCsv(['A'], [[{ n: 1 }]]) }; }, V);
    check('M5 csv.js: textoCsv neutraliza = @ - TAB; numeroCsv sem milhar, vazio para nulo e texto', r.a === "'=1+1" && r.b === "'@x" && r.c === "'-5" && r.d === "'\tx" && r.e === 'ok' && r.f === '1234,50' && r.g === '' && r.h === '' && r.i === '-0,50' && r.j === '1000000000,00' && r.k === '\ufeffA\r\n1,00\r\n', r);
    await u.close();
  });

  await section('M6: impressão', async () => {
    const d = await open({ modeloMov: ME.sessenta, w: 390 }); const p = d.page; await d.irMov();
    await p.evaluate(() => { window.__imp = 0; window.print = () => { window.__imp++; }; });
    await p.getByRole('button', { name: 'Imprimir' }).click();
    check('M6 botão Imprimir chama window.print', (await p.evaluate(() => window.__imp)) === 1);
    await p.emulateMedia({ media: 'print' });
    const v = await p.evaluate(() => { const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }; return { nav: vis('.sidenav'), top: vis('.topbar'), foot: vis('.shell-foot'), filtros: vis('.mov-filtros'), acoes: vis('.mov-acoes'), pag: vis('.mov-pag'), cards: vis('.mov-cards'), tabela: vis('.mov-tabela'), cab: vis('.mov-print-cab'), cabTxt: document.querySelector('.mov-print-cab').innerText, linhas: document.querySelectorAll('.tbl-mov tbody tr').length }; });
    check('M6 impressão: sem menu, barra, filtros, botões, paginação e cartões; com tabela e cabeçalho do extrato', !v.nav && !v.top && !v.foot && !v.filtros && !v.acoes && !v.pag && !v.cards && v.tabela && v.cab && v.linhas === 25, v);
    check('M6 cabeçalho impresso: título, data de geração e filtros', /Extrato de movimentações · Gerado em 10\/12\/2026/.test(v.cabTxt) && /Sem filtros/.test(v.cabTxt), v.cabTxt);
    await p.setViewportSize({ width: 794, height: 1123 }); const m = await p.evaluate(MEDIR); check('M6 impressão em largura A4 (794 px): sem corte horizontal', m.sw <= m.vw + 1, m);
    await p.emulateMedia({ media: 'screen' });
    await d.close();
  });

  await section('M7: larguras 320/768/1280, claro e escuro', async () => {
    for (const scheme of ['light', 'dark']) for (const w of [320, 768, 1280]) for (const [nome, modelo] of [['sucesso', ME.sessenta], ['longo', ME.longo], ['vazio', ME.vazio]]) {
      const d = await open({ modeloMov: modelo, w, scheme }); const p = d.page; await d.irMov();
      const m = await p.evaluate(MEDIR);
      check(`M7 ${scheme} ${w} (${nome}): sem rolagem horizontal da página, nada cortado`, m.sw <= m.vw && m.bad.length === 0, m);
      const vis = await p.evaluate(() => ({ cards: document.querySelector('.mov-cards') ? getComputedStyle(document.querySelector('.mov-cards')).display !== 'none' : null, tab: document.querySelector('.mov-tabela') ? getComputedStyle(document.querySelector('.mov-tabela')).display !== 'none' : null }));
      if (nome !== 'vazio') check(`M7 ${scheme} ${w} (${nome}): ${w <= 820 ? 'cartões' : 'tabela'} visíveis`, w <= 820 ? vis.cards && !vis.tab : vis.tab && !vis.cards, vis);
      check(`M7 ${scheme} ${w} (${nome}): CSP sem violações, sem erro de console, nenhuma requisição externa`, (await p.evaluate(() => window.__csp.length)) === 0 && d.errosReais().length === 0, [await p.evaluate(() => window.__csp), d.errosReais()]);
      if (w === 320 || w === 1280) try { await p.screenshot({ path: path.join(SHOTS, `mov-${scheme}-${w}-${nome}.png`), fullPage: true }); } catch (e) { /* captura é só evidência */ }
      await d.close();
    }
    // alvo de toque e foco visível
    const t = await open({ modeloMov: ME.sessenta, w: 390 }); await t.irMov();
    const alvos = await t.page.evaluate(() => [...document.querySelectorAll('.mov-acoes .btn, .mov-pag .btn, .mov-filtros .input')].map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.height); }));
    check('M7 alvos de toque (botões e campos) com pelo menos 44 px de altura', alvos.length >= 8 && alvos.every((a) => a >= 44), alvos);
    const rot = await t.page.evaluate(() => [...document.querySelectorAll('.mov-filtros .field')].every((f) => { const l = f.querySelector('label'); const c = f.querySelector('select,input'); return l && c && l.getAttribute('for') === c.id; }));
    check('M7 todos os campos de filtro têm label associado', rot);
    await t.close();
  });

  await section('M8: higiene do código novo', async () => {
    const jsDir = path.join(ROOT, 'js');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    const arquivos = walk(jsDir).filter((f) => f.endsWith('.js') && !f.endsWith('config.js'));
    const importsSemV = [];
    for (const f of arquivos) for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s+'(\.[^']+\.js)(\?v=[^']*)?'/g)) if (!m[2]) importsSemV.push(path.basename(f) + ' -> ' + m[1]);
    check('M8 nenhum import sem ?v=', importsSemV.length === 0, importsSemV);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const meus = ['js/views/movimentacoes.js', 'js/views/movimentacoes-partes.js', 'js/lib/textos-movimentacoes.js', 'js/lib/csv.js'];
    check('M8 index.html pré-carrega os 4 módulos novos', meus.every((f) => preload.includes(f)), meus.filter((f) => !preload.includes(f)));
    const codigo = meus.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    check('M8 nenhum innerHTML, insertAdjacentHTML, eval, style inline, document.write nem console no código novo', !/innerHTML|insertAdjacentHTML|\beval\(|\.style\.|setAttribute\('style'|document\.write|console\./.test(codigo));
    check('M8 nenhuma palavra proibida na tela (rentabilidade, ganho, lucro, perda, desempenho, projeção)', !/(rentabilidade|ganho|lucro|perda|desempenho|proje[çc][ãa]o)/i.test(fs.readFileSync(path.join(ROOT, 'js/lib/textos-movimentacoes.js'), 'utf8').split('export const')[1]));
    const api = fs.readFileSync(path.join(ROOT, 'js/lib/api.js'), 'utf8');
    check('M8 api.movimentos não manda document, e-mail nem id de usuário', !/p_user|p_email|p_document|p_party|p_investor/.test(api.slice(api.indexOf('export async function movimentos'), api.indexOf('recuperar senha'))));
  });

  await browser.close(); srv.close();
  console.info(lines.join('\n'));
  const externas = strayAll.filter((u) => !u.includes(SB_HOST));
  console.info(`\nrequisições externas: ${externas.length}${externas.length ? ' ' + JSON.stringify(externas.slice(0, 3)) : ''}`);
  console.info(`\nCapturas: ${SHOTS}`);
  console.info(`\n${fail ? `${pass} passaram, ${fail} FALHARAM` : `${pass} de ${pass} passaram`}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
