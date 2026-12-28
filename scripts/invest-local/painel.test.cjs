#!/usr/bin/env node
// Teste de navegador das seções Invest 2.3 (casca interna) e 2.4 a 2.7 (Resumo, Posições, Próximos pagamentos, Avisos), critérios 1 a 16 do design
// (docs/agente/invest/design-parte-2-painel.md, seção 12).
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota (Auth, invest_me, invest_painel, invest_legal_pending, invest_claim).
// Nenhuma requisição sai da máquina; nada toca produção. As fixtures de invest_painel seguem o contrato da migração 20261213100000 (já em produção).
// Capturas por largura vão para uma pasta temporária fora do repositório.
// Uso: node scripts/invest-local/painel.test.cjs   (ONLY="P3" roda só as seções cujo nome contém o texto)
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const V = 'b46852538b';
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

// ---------- fixtures de invest_painel (contrato da migração 20261213100000) ----------
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const pos = (fund, i, o = {}) => ({
  fund_id: fund.id, fund: fund.name, series_id: uuid(i + 1), series: `${i + 1}ª Emissão · ${i + 1}ª Série`, kind: 'debenture',
  quantity: 10 + i, pu: 1000.123456 + i, value: 1234567.89 - i * 1000, invested: 1000000 - i * 500, gain: 234567.89, interest_paid: 0, maturity: '2030-06-15', ...o,
});
// totais deliberadamente diferentes da soma das linhas: prova que o front mostra o que o servidor devolve e nunca soma
const tot = (fund, n, o = {}) => ({ fund_id: fund.id, fund: fund.name, positions: n, value: 9876543.21, invested: 8765432.1, gain: 1111111.11, interest_paid: 2222.22, ...o });
const ZERO = (fund) => tot(fund, 0, { value: 0, invested: 0, gain: 0, interest_paid: 0 });
const up = (fund, i, o = {}) => ({ date: '2026-12-' + String(11 + (i % 17)).padStart(2, '0'), type: 'redemption', fund_id: fund.id, fund: fund.name, series_id: uuid(i + 1), series: `${i + 1}ª Emissão · ${i + 1}ª Série`, net: 1500.5 + i, overdue: false, ...o });
// m: { funds, pos: {id: [...]}, tot: {id: {...}}, up, notices, trunc, limits, as_of }; o servidor simulado respeita p_funder
function mundo(m) {
  return (n, rec) => {
    let body = {}; try { body = JSON.parse(rec.body || '{}'); } catch (e) { body = {}; }
    const sel = body.p_funder || null;
    if (sel && !m.funds.some((f) => f.id === sel)) return ERRO_RPC('forbidden');
    const ids = sel ? [sel] : m.funds.map((f) => f.id);
    return { json: {
      as_of: m.as_of || '2026-12-10', selected: sel, funds: m.funds,
      totals: ids.map((id) => (m.tot && m.tot[id]) || ZERO(m.funds.find((f) => f.id === id))),
      positions: ids.flatMap((id) => (m.pos && m.pos[id]) || []),
      upcoming: (m.up || []).filter((u) => ids.includes(u.fund_id)),
      notices: (m.notices || []).filter((x) => ids.includes(x.fund_id)),
      truncated: m.trunc || { positions: false, upcoming: false }, limits: m.limits || { positions: 200, upcoming: 50, window_days: 90 },
    } };
  };
}
const M = {
  vazio: { funds: [FA] },
  um: { funds: [FA], pos: { [FA.id]: [pos(FA, 0)] }, tot: { [FA.id]: tot(FA, 1) }, up: [up(FA, 0), up(FA, 1, { type: 'maturity', net: null, date: '2027-01-02' })] },
  tres: { funds: [FA], pos: { [FA.id]: [pos(FA, 0), pos(FA, 1, { value: 5000.5, maturity: null }), pos(FA, 2, { value: 100 })] }, tot: { [FA.id]: tot(FA, 3) }, up: [up(FA, 0), up(FA, 1, { type: 'interest' }), up(FA, 2, { type: 'maturity', net: null })] },
  dois: { funds: [FA, FB], pos: { [FA.id]: [pos(FA, 0), pos(FA, 1)], [FB.id]: [pos(FB, 5, { value: 777.7 }), pos(FB, 6, { value: 12.34 })] }, tot: { [FA.id]: tot(FA, 2), [FB.id]: tot(FB, 2, { value: 790.04, invested: 700, gain: 90.04, interest_paid: 0 }) }, up: [up(FA, 0), up(FB, 3)] },
  cinquenta: { funds: [FA], pos: { [FA.id]: Array.from({ length: 50 }, (_, i) => pos(FA, i)) }, tot: { [FA.id]: tot(FA, 50) }, up: Array.from({ length: 12 }, (_, i) => up(FA, i)) },
  extremo: { funds: [{ id: FA.id, name: LONGO }, FB], pos: { [FA.id]: [pos({ id: FA.id, name: LONGO }, 0, { series: LONGO, value: 999999999.99, pu: 1234567.12345678, quantity: 123456.78 }), pos({ id: FA.id, name: LONGO }, 1, { value: -1234.56 })] }, tot: { [FA.id]: tot({ id: FA.id, name: LONGO }, 2, { value: 999999999.99, invested: -1234.56 }) }, up: [up({ id: FA.id, name: LONGO }, 0, { series: LONGO, net: 999999999.99, type: 'interest' })] },
};
M.extremoUm = { ...M.extremo, funds: [M.extremo.funds[0]] };

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal, factors, semSessao, seed, me, painel (função (n, rec) => resposta; padrão: mundo(modelo)), modelo, legal, login, claim, verify, reduced
async function open({ w = 1280, h = 800, scheme = 'light', aal, factors = [], semSessao, me, painel, modelo = M.um, legal, login, claim, verify, reduced, observarShell } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { me: [], painel: [], legal: [], claim: [], token: [], logout: [], challenge: [], verify: [] }, errors: [], js: [], reqs: [], pages: [],
    aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  d.meFn = me || (() => ME_OK); d.painelFn = painel || mundo(modelo); d.legalFn = legal || (() => ({ json: [] }));
  d.loginFn = login || (() => ({ json: sessao('aal1', undefined) })); d.claimFn = claim || (() => ({ json: { linked: 1, accounts: 1 } })); d.verifyFn = verify || null;
  const sess = sessao(d.aalAtual, factors);
  if (!semSessao) await ctx.addInitScript((x) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem(x.k, x.v); } }, { k: KEY_AUTH, v: JSON.stringify(sess) });
  await ctx.addInitScript(() => { window.__pwn = 0; });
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
    if (u.pathname === '/rest/v1/rpc/invest_painel') { d.calls.painel.push(rec); return answer(route, d.painelFn(d.calls.painel.length, rec)); }
    if (u.pathname === '/rest/v1/rpc/invest_conta_aceites') return answer(route, { json: [] }); /* tela Conta: termos aceitos (só leitura) */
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
  d.pronto = () => page.waitForFunction(() => { const p = document.querySelector('#invest .painel'); return p && p.getAttribute('aria-busy') !== 'true' && !p.querySelector('.skel') && !p.querySelector('[role=status]'); }, null, { timeout: 7000, polling: 40 });
  d.irPainel = async () => { await d.go('#/painel'); await d.h1('Painel'); await d.pronto(); };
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

// ---------- medições no navegador ----------
// rolagem horizontal, elementos fora da borda, textos cortados e text-overflow:ellipsis (critérios 1 e 2)
const MEDIR = () => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.classList.contains('skip-link') || el.classList.contains('sr-only') || el.classList.contains('nav-txt') && el.getBoundingClientRect().width <= 1) continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    const nome = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (cs.textOverflow === 'ellipsis') bad.push(nome + ' com ellipsis');
    if (b.right > vw + 1 || b.left < -1) bad.push(`${nome} (${Math.round(b.left)}..${Math.round(b.right)})`);
    else if ((cs.overflowX !== 'visible') && el.scrollWidth > el.clientWidth + 1 && !['HTML', 'BODY', 'INPUT', 'SELECT'].includes(el.tagName)) bad.push(`${nome} cortado (${el.scrollWidth}>${el.clientWidth})`);
  }
  for (const el of document.querySelectorAll('#invest .kpi-valor, #invest .org-name, #invest .pos-nome, #invest .prox-item')) if (el.getClientRects().length && el.scrollWidth > el.clientWidth + 1) bad.push(el.className + ' texto cortado');
  return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 6) };
};
// contraste WCAG (texto 4,5:1) de todo texto visível do #invest, no tema ativo
const CONTRASTE = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.99) return c; } return parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255 }; };
  const out = [];
  for (const el of document.querySelectorAll('#invest h1, #invest h2, #invest h3, #invest p, #invest a, #invest button, #invest strong, #invest span, #invest label, #invest th, #invest td, #invest dt, #invest dd, #invest li, #invest time, #invest select')) {
    if (!el.getClientRects().length || el.hidden) continue;
    if (el.classList.contains('sr-only') || el.closest('.skel')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own && !el.matches('select')) continue;
    const fg = parse(getComputedStyle(el).color); const bg = bgOf(el);
    if (!fg) continue;
    const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    if (ratio < 4.5) out.push(el.tagName.toLowerCase() + '.' + el.className + ' ' + ratio.toFixed(2));
  }
  return out;
};
// alvos de 44 px (critério 4): itens interativos visíveis do #invest
const ALVOS = () => [...document.querySelectorAll('#invest .nav-btn, #invest .avatar, #invest .menu-item, #invest #sel-fundo, #invest .btn, #invest .iv-link')].filter((e) => e.getClientRects().length).map((e) => ({ n: (e.getAttribute('aria-label') || e.textContent || e.id).slice(0, 24).trim(), w: e.offsetWidth, h: e.offsetHeight, nav: e.classList.contains('nav-btn') })).filter((x) => (x.w < 44 && !(x.nav && innerWidth < 320 && x.w >= 28)) || x.h < 44); /* abaixo de 320 px os 5 itens da barra dividem a largura: alvo >= 28 px de largura quando 44 não cabe */
// anel de foco forte (>= 3:1 contra o fundo): lê a sombra aplicada com :focus-visible
const FOCO = () => {
  const el = document.querySelector('#invest .nav-btn');
  el.focus(); const cs = getComputedStyle(el);
  return cs.boxShadow;
};
const TEXTO_PAINEL = () => (document.querySelector('#invest .painel') || document.querySelector('#invest')).innerText;

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-painel-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });

  // ===== P1: guarda e casca =====
  await section('P1: guarda do roteador (sem sessão, termos, forbidden, mfa, 401) e rota #/painel', async () => {
    // sem sessão: #/painel vai à entrada, sem casca, sem chamada
    let d = await open({ semSessao: true, observarShell: true }); let p = d.page;
    await d.go('#/painel'); await d.h1('Entrar'); await p.waitForTimeout(150);
    check('P1 sem sessão: #/painel vai a #/entrar, 0 requisições ao Supabase, nunca houve casca', await d.hash() === '#/entrar' && d.reqs.filter((r) => r.url.includes(SB_HOST)).length === 0 && !(await p.evaluate(() => window.__shellVisto)), [await d.hash()]);
    // depois do login volta ao painel (returnTo): login -> vincular -> painel
    d.loginFn = () => ({ json: sessao('aal1') });
    await p.fill('#email', EMAIL); await p.fill('#senha', PWD); await p.click('button[type=submit]');
    const voltou = await d.espera(async () => (await d.hash()) === '#/painel', 12000);
    await d.h1('Painel'); await d.pronto();
    check('P1 sem sessão: depois do login e do vínculo o painel abre (returnTo preservado)', voltou && d.calls.claim.length === 1 && d.calls.painel.length >= 1, [await d.hash(), d.calls.claim.length]);
    check('P1 sem erro de console, de JS ou de CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // sessão válida: casca, h1 com foco, título, chamadas sem id de usuário
    d = await open({ modelo: M.um }); p = d.page;
    await d.go('#/painel'); await d.h1('Painel'); await d.pronto();
    check('P1 h1 "Painel" com foco e título "Painel · Lottus Invest"', await focusedTag(p) === 'H1' && await p.title() === 'Painel · Lottus Invest', [await focusedTag(p), await p.title()]);
    check('P1 uma chamada invest_me e uma invest_painel, ambas sem argumentos (nenhum id de usuário nem de fundo)', d.calls.me.length === 1 && d.calls.painel.length === 1 && [d.calls.me[0].body, d.calls.painel[0].body].every((b) => !b || b === '{}'), [d.calls.me.map((c) => c.body), d.calls.painel.map((c) => c.body)]);
    check('P1 casca: sidenav, topbar, conteúdo e rodapé dentro de #invest', await p.locator('#invest .shell > aside.sidenav').count() === 1 && await p.locator('#invest .topbar').count() === 1 && await p.locator('#invest .shell-foot').count() === 1);
    check('P1 nome do investidor e fundo na topbar', (await p.innerText('.org-name')) === NOME && (await p.innerText('.org-sub')) === FA.name);
    await d.close();

    // termos pendentes: a casca nunca aparece e nenhum dado é pedido (me com pending_legal; me com terms_pending; painel com terms_pending)
    for (const [rotulo, opts, esperaPainel] of [
      ['invest_me com pending_legal', { me: () => ({ json: { name: NOME, funds: [FA.name], pending_legal: [{ kind: 'terms', version: 'v2' }] } }), legal: () => ({ json: [{ kind: 'terms', version: 'v2' }] }) }, 0],
      ['invest_me com terms_pending', { me: () => ERRO_RPC('terms_pending'), legal: () => ({ json: [{ kind: 'terms', version: 'v2' }] }) }, 0],
      ['invest_painel com terms_pending (versão nova com a sessão aberta)', { painel: () => ERRO_RPC('terms_pending'), legal: () => ({ json: [{ kind: 'terms', version: 'v2' }] }) }, 1],
    ]) {
      const t = await open({ ...opts, observarShell: true }); await t.go('#/painel'); await t.h1('Termos e Privacidade'); const hh = await t.hash();
      const vis = await t.page.evaluate(() => window.__shellVisto);
      const txt = await t.text();
      check(`P1 termos pendentes (${rotulo}): vai a #/termos em modo aceite; chamadas ao painel: ${esperaPainel}; DOM sem casca e sem valor`, hh === '#/termos' && t.calls.painel.length === esperaPainel && (esperaPainel === 1 || !vis) && !/R\$/.test(txt), [hh, t.calls.painel.length, vis]);
      await t.close();
    }

    // forbidden de invest_me; forbidden de invest_painel com id guardado (tenta uma vez sem filtro) e sem id
    d = await open({ me: () => ERRO_RPC('forbidden') }); await d.go('#/painel'); await d.h1('Sem acesso por enquanto');
    check('P1 forbidden de invest_me: #/sem-acesso, sem casca e sem chamar o painel', await d.hash() === '#/sem-acesso' && d.calls.painel.length === 0 && await d.page.locator('.shell').count() === 0, [await d.hash()]);
    await d.close();
    d = await open({ painel: () => ERRO_RPC('forbidden') }); await d.go('#/painel'); await d.h1('Sem acesso por enquanto');
    check('P1 forbidden de invest_painel: #/sem-acesso (1 chamada sem id, sem nova tentativa)', await d.hash() === '#/sem-acesso' && d.calls.painel.length === 1, d.calls.painel.length);
    await d.close();
    d = await open({ modelo: M.dois }); await d.irPainel();
    let n = 0; d.painelFn = (k, rec) => { n++; return JSON.parse(rec.body || '{}').p_funder ? ERRO_RPC('forbidden') : ERRO_RPC('forbidden'); };
    await d.page.selectOption('#sel-fundo', FA.id); await d.h1('Sem acesso por enquanto');
    const bodies = d.calls.painel.slice(1).map((c) => JSON.parse(c.body || '{}').p_funder || null);
    check('P1 forbidden com id de fundo guardado: tenta uma vez sem filtro e só então #/sem-acesso', JSON.stringify(bodies) === JSON.stringify([FA.id, null]) && await d.hash() === '#/sem-acesso', bodies);
    await d.close();

    // mfa_required: de invest_me (passo do código antes da casca) e de invest_painel (meio da sessão)
    d = await open({ factors: VERIF, me: (k) => (d.calls.verify.length ? ME_OK : ERRO_RPC('mfa_required')), modelo: M.um, observarShell: true }); await d.go('#/painel'); await d.h1('Código de verificação');
    check('P1 mfa_required de invest_me: passo do código, sem casca e sem pedir o painel', await d.page.locator('.shell').count() === 0 && d.calls.painel.length === 0 && !(await d.page.evaluate(() => window.__shellVisto)));
    await d.page.fill('#codigo', '123456'); await d.page.click('#invest button[type=submit]'); await d.h1('Painel'); await d.pronto();
    check('P1 mfa_required: depois do código o painel abre em #/painel', await d.hash() === '#/painel' && d.calls.verify.length === 1, [await d.hash()]);
    await d.close();
    d = await open({ factors: VERIF, painel: (k) => (d.calls.verify.length ? mundo(M.um)(k, { body: '{}' }) : ERRO_RPC('mfa_required')) }); await d.go('#/painel'); await d.h1('Código de verificação');
    await d.page.fill('#codigo', '123456'); await d.page.click('#invest button[type=submit]'); await d.h1('Painel'); await d.pronto();
    check('P1 mfa_required de invest_painel (meio da sessão): código e volta ao painel com dado', (await d.text()).includes('R$') && d.calls.painel.length === 2, d.calls.painel.length);
    await d.close();

    // terms_unavailable: erro próprio, um único "Tentar de novo", sem repetição automática
    d = await open({ painel: () => ERRO_RPC('terms_unavailable') }); p = d.page; await d.go('#/painel'); await d.h1('Painel'); await p.waitForSelector('#invest .painel [role=alert]');
    await p.waitForTimeout(1500);
    check('P1 terms_unavailable: texto próprio, UM botão "Tentar de novo", 1 chamada (sem laço), casca utilizável', (await d.text()).includes(E_TERMOS) && await p.locator('#invest .painel button:text-is("Tentar de novo")').count() === 1 && d.calls.painel.length === 1 && await p.locator('#avatar').count() === 1, d.calls.painel.length);
    await p.click('#invest .painel button:text-is("Tentar de novo")'); await d.espera(() => d.calls.painel.length === 2); await p.waitForTimeout(300);
    check('P1 terms_unavailable: "Tentar de novo" faz exatamente 1 nova chamada', d.calls.painel.length === 2, d.calls.painel.length);
    await d.close();

    // rede, 5xx e erro fora do formato: texto por tipo e "Tentar de novo" que recupera
    for (const [rotulo, resp, texto] of [['rede', REDE, E_REDE], ['5xx', E500, E_5XX], ['502 sem corpo', E502, E_5XX], ['resposta fora do formato', { json: { foo: 1 } }, 'Não foi possível carregar agora. Tente de novo.']]) {
      let k = 0; const e = await open({ painel: (n2, rec) => (++k === 1 ? resp : mundo(M.um)(n2, rec)) }); await e.go('#/painel'); await e.h1('Painel'); await e.page.waitForSelector('#invest .painel [role=alert]');
      const t = await e.text();
      check(`P1 erro (${rotulo}): "${texto}" com "Tentar de novo"; Resumo, Posições e valores não aparecem; a casca (menu com Sair, navegação) fica`, t.includes(texto) && !t.includes('Posições') && !/R\$/.test(t) && await e.page.locator('#invest .painel button:text-is("Tentar de novo")').count() === 1 && await e.page.locator('#invest .nav-btn').count() === 5 && await e.page.locator('#avatar').count() === 1, t);
      await e.page.click('#invest .painel button:text-is("Tentar de novo")'); await e.pronto();
      check(`P1 erro (${rotulo}): "Tentar de novo" recupera e mostra o painel`, (await e.text()).includes('Valor atual') && e.calls.painel.length === 2);
      await e.close();
    }

    // 401 em invest_painel: #/entrar com aviso, logout local, returnTo preservado (login volta ao painel)
    d = await open({ painel: () => E401 }); p = d.page; await d.go('#/painel'); await d.h1('Entrar');
    await p.waitForSelector('#invest .iv-msg > .iv-alert');
    check(`P1 401 durante a leitura: #/entrar com o aviso "${T_SESSAO}", logout local e chave do Auth apagada`, await d.hash() === '#/entrar' && await p.locator('#invest .iv-msg > .iv-alert').innerText() === T_SESSAO && d.calls.logout.length === 1 && !(await stor(p)).local.includes(KEY_AUTH) && await p.locator('.shell').count() === 0, [await d.hash(), d.calls.logout.length]);
    d.painelFn = mundo(M.um); d.meFn = () => ME_OK;
    await p.fill('#email', EMAIL); await p.fill('#senha', PWD); await p.click('button[type=submit]');
    check('P1 401: depois do login volta a #/painel (returnTo da rota em que estava)', await d.espera(async () => (await d.hash()) === '#/painel', 12000), await d.hash());
    await d.close();
    d = await open({ me: () => E401 }); await d.go('#/painel'); await d.h1('Entrar');
    check('P1 401 em invest_me (guarda): #/entrar com aviso e sem casca', await d.hash() === '#/entrar' && await d.page.locator('#invest .iv-msg > .iv-alert').innerText() === T_SESSAO && await d.page.locator('.shell').count() === 0);
    await d.close();
  });

  // ===== P2: navegação, menu do avatar, Conta dentro da casca, saída =====
  await section('P2: sidenav, menu do avatar, Conta na casca, Sair, rodapé, teclado, modal inerte', async () => {
    const d = await open({ modelo: M.um }); const p = d.page;
    await d.irPainel();
    await p.evaluate(() => { document.querySelector('.shell').__marca = 'mesma-casca'; });
    check('P2 sidenav com Painel, Evolução, Extrato, Informe e Conta; Painel é o item atual (aria-current)', JSON.stringify(await p.locator('.nav-btn').allInnerTexts()) === JSON.stringify(['Painel', 'Evolução', 'Extrato', 'Informe', 'Conta']) && await p.locator('.nav-btn[aria-current=page]').innerText() === 'Painel');
    await p.click('.nav-btn:has-text("Conta")'); await d.h1('Minha conta');
    check('P2 Conta dentro da casca: a MESMA casca (nó preservado), Conta é o item atual, foco no h1, título "Minha conta · Lottus Invest"', await p.evaluate(() => document.querySelector('.shell').__marca) === 'mesma-casca' && await p.locator('.nav-btn[aria-current=page]').innerText() === 'Conta' && await focusedTag(p) === 'H1' && await p.title() === 'Minha conta · Lottus Invest');
    check('P2 Conta: sem botão "Voltar", sem .iv-actions final, um h1 só; "Sair" continua na tela', await p.locator('#invest a:text-is("Voltar")').count() === 0 && await p.locator('#invest .conta-card .iv-actions a').count() === 0 && await p.locator('#invest h1').count() === 1 && await p.locator('#invest button:text-is("Sair")').count() >= 1);
    check('P2 Painel -> Conta não repetiu invest_me nem mostrou o spinner de tela cheia (1 chamada no total)', d.calls.me.length === 1, d.calls.me.length);
    await p.click('.nav-btn:has-text("Painel")'); await d.h1('Painel'); await d.pronto();
    check('P2 Conta -> Painel: mesma casca, painel recarregado (2 chamadas ao painel)', await p.evaluate(() => document.querySelector('.shell').__marca) === 'mesma-casca' && d.calls.painel.length === 2, d.calls.painel.length);
    // rodapé leva a #/termos, fora da casca; Voltar do navegador reabre o painel
    await p.click('.shell-foot a'); await d.h1('Termos e Privacidade').catch(() => {});
    check('P2 rodapé "Termos e Privacidade": #/termos (rota conhecida), fora da casca', await d.hash() === '#/termos' && await p.locator('.shell').count() === 0, await d.hash());
    await p.goBack(); await d.h1('Painel'); await d.pronto();
    check('P2 Voltar do navegador (sessão válida) reabre o painel com casca', await d.hash() === '#/painel' && await p.locator('.shell').count() === 1);

    // menu do avatar
    const av = p.locator('#avatar');
    check('P2 avatar: 44x44 exatos, "Menu da conta", iniciais "ME" aria-hidden, aria-expanded=false, menu oculto', JSON.stringify(await av.evaluate((e) => [e.offsetWidth, e.offsetHeight, e.getAttribute('aria-label'), e.getAttribute('aria-expanded'), e.querySelector('span').getAttribute('aria-hidden'), e.textContent])) === JSON.stringify([44, 44, 'Menu da conta', 'false', 'true', 'ME']) && !(await p.locator('#menu-perfil').isVisible()));
    await av.click();
    check('P2 menu abre por clique: aria-expanded=true, foco no primeiro item "Conta", nome do investidor no menu, itens "Conta" e "Sair" com 44 px', await av.getAttribute('aria-expanded') === 'true' && await focusedTxt(p) === 'Conta' && (await p.locator('.menu-name').innerText()) === NOME && (await p.locator('.menu-item').evaluateAll((a) => a.map((e) => e.offsetHeight >= 44 && e.offsetWidth >= 44))).every(Boolean));
    await p.keyboard.press('Escape');
    check('P2 Esc fecha o menu e devolve o foco ao avatar', await av.getAttribute('aria-expanded') === 'false' && await focusedId(p) === 'avatar' && !(await p.locator('#menu-perfil').isVisible()));
    await p.keyboard.press('Enter');
    check('P2 Enter no avatar abre o menu', await av.getAttribute('aria-expanded') === 'true');
    await p.mouse.click(400, 400);
    check('P2 clique fora fecha o menu', await av.getAttribute('aria-expanded') === 'false');
    await av.click(); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    check('P2 Tab para fora do menu fecha o menu', await av.getAttribute('aria-expanded') === 'false', await focusedTxt(p));
    await av.click(); await p.locator('.menu-item:has-text("Conta")').click(); await d.h1('Minha conta');
    check('P2 "Conta" do menu leva a #/conta e o menu fecha', await d.hash() === '#/conta' && await p.locator('#avatar').getAttribute('aria-expanded') === 'false');

    // Sair: modal, Cancelar devolve o foco ao avatar, casca inerte, foco preso
    await p.locator('#avatar').click(); await p.locator('.menu-item.danger').click(); await p.waitForSelector('.iv-modal');
    const inerte = await p.evaluate(() => ({ shell: document.querySelector('.shell').hasAttribute('inert'), rodape: !!document.querySelector('.shell-foot').closest('[inert]'), skip: document.getElementById('skip').hasAttribute('inert') }));
    check('P2 Sair: modal "Sair da conta?" com o texto da 1.6; casca, rodapé e link de pular ficam inertes; foco inicial em "Cancelar"', (await p.locator('.iv-modal-t').innerText()) === 'Sair da conta?' && (await p.locator('.iv-modal .iv-lead').innerText()) === 'Você precisará entrar de novo para ver seus investimentos.' && inerte.shell && inerte.rodape && inerte.skip && await focusedTxt(p) === 'Cancelar', inerte);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    check('P2 foco preso no modal (Tab não sai de Cancelar/Sair)', await p.evaluate(() => !!document.activeElement.closest('.iv-modal')));
    await p.keyboard.press('Escape'); await p.waitForSelector('.iv-modal', { state: 'detached' });
    check('P2 Esc cancela: modal fechado, foco volta ao avatar, nada saiu (0 logout), casca não inerte', await focusedId(p) === 'avatar' && d.calls.logout.length === 0 && !(await p.evaluate(() => document.querySelector('.shell').hasAttribute('inert'))));
    await p.locator('#avatar').click(); await p.locator('.menu-item.danger').click(); await p.waitForSelector('.iv-modal');
    await p.locator('.iv-modal button:text-is("Sair")').click(); await d.h1('Entrar');
    check('P2 Sair confirmado: logout local, #/entrar, sem casca, chave do Auth e dados do Invest fora do storage', d.calls.logout.length === 1 && await d.hash() === '#/entrar' && await p.locator('.shell').count() === 0 && !(await stor(p)).local.includes(KEY_AUTH) && !/lottus\.invest\.(?!reenvio|recuperar)/.test((await stor(p)).session + (await stor(p)).local.replace(/lottus\.invest\.(reenvio|recuperar)[^;]*;/g, '')), await stor(p));
    await p.goBack().catch(() => {}); await p.waitForTimeout(500);
    await p.goForward().catch(() => {}); await p.waitForTimeout(300);
    await p.evaluate(() => { location.hash = '#/painel'; }); await d.h1('Entrar');
    check('P2 depois de sair: Voltar/Avançar e #/painel digitado NÃO reabrem o painel (guarda sem sessão)', await d.hash() === '#/entrar' && await p.locator('.shell').count() === 0 && !/R\$/.test(await d.text()), await d.hash());
    check('P2 sem erro de console, de JS ou de CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // iniciais e texto hostil
    for (const [nome, esperado] of [['maria da silva souza', 'MS'], ['Ágata', 'Á'], ['  ', ''], ['<img src=x onerror="window.__pwn=1"> Fulano', '<F']]) {
      const x = await open({ me: () => ({ json: { name: nome, funds: ['<b>negrito</b>'], pending_legal: [] } }), modelo: M.vazio }); await x.irPainel();
      const ini = await x.page.locator('#avatar').evaluate((e) => [e.textContent, !!e.querySelector('svg')]);
      check(`P2 iniciais de "${nome.slice(0, 20)}": "${esperado}"${esperado === '' ? ' (ícone de usuário, nome vazio)' : ''}`, esperado === '' ? ini[0] === '' && ini[1] : ini[0] === esperado.toLocaleUpperCase('pt-BR'), ini);
      if (nome.startsWith('<img')) check('P2 nome e fundo hostis viram texto (nada executa, nenhum nó <img>/<b> criado)', await x.page.evaluate(() => window.__pwn) === 0 && await x.page.locator('#invest .org img, #invest .org b, #invest .menu img').count() === 0 && (await x.page.locator('.org-name').innerText()).includes('<img'));
      await x.close();
    }

    // logout em outra aba
    const o = await open({ modelo: M.um }); await o.irPainel();
    const p2 = await o.novaPagina(); await p2.goto(ORIGIN + '/#/painel'); await p2.waitForSelector('.shell');
    await p2.evaluate((k) => localStorage.removeItem(k), KEY_AUTH);
    await o.h1('Entrar');
    check('P2 logout em outra aba: esta aba vai a #/entrar com o aviso de sessão e sem casca', await o.hash() === '#/entrar' && await o.page.locator('#invest .iv-msg > .iv-alert').innerText() === T_SESSAO && await o.page.locator('.shell').count() === 0);
    await o.close();
  });

  // ===== P3: teclado e ordem de foco =====
  await section('P3: ordem de foco e teclado (critério 7)', async () => {
    const d = await open({ modelo: M.dois }); const p = d.page;
    await d.irPainel();
    await p.evaluate(() => document.getElementById('skip').focus());
    const ordem = [['Ir para o conteúdo', true, 'BUTTON']];
    for (let i = 0; i < 17; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; const v = a.matches(':focus-visible'); return [(a.getAttribute('aria-label') || a.textContent || a.id).trim().slice(0, 28), v, a.tagName]; })); }
    const fim = ordem.findIndex((o) => o[0] === 'Termos e Privacidade'); if (fim >= 0) ordem.splice(fim + 1); /* depois do último item o foco sai da página (sem armadilha) */
    const nomes = ordem.map((o) => o[0]);
    check('P3 Tab percorre: pular, Painel, Evolução, Extrato, Informe, Conta, seletor, avatar, (conteúdo, com o link Ver evolução), Termos e Privacidade', nomes[0] === 'Ir para o conteúdo' && nomes[1] === 'Painel' && nomes[2] === 'Evolução' && nomes[3] === 'Extrato' && nomes[4] === 'Informe' && nomes[5] === 'Conta' && ordem[6][2] === 'SELECT' && nomes[7] === 'Menu da conta' && nomes.includes('Termos e Privacidade'), nomes);
    check('P3 todo foco é visível (:focus-visible)', ordem.every((o) => o[1]), ordem.filter((o) => !o[1]));
    const sombra = await p.evaluate(FOCO);
    check('P3 anel de foco forte dentro da casca (duas camadas, sem o rosa a 50%)', /rgb/.test(sombra) && !/rgba\(199, 48, 83, 0\.5\)/.test(sombra), sombra);
    await p.evaluate(() => document.getElementById('skip').focus()); await p.keyboard.press('Enter');
    check('P3 "Ir para o conteúdo" leva o foco ao h1', await focusedTag(p) === 'H1');
    // sem armadilha: Shift+Tab sai de volta
    await p.keyboard.press('Shift+Tab');
    check('P3 Shift+Tab sai do h1 sem armadilha', await focusedTag(p) !== 'H1');
    check('P3 mark da sidenav fora da ordem do Tab, mas leva ao Painel (href)', await p.locator('.sidenav-mark').getAttribute('tabindex') === '-1' && await p.locator('.sidenav-mark').getAttribute('href') === '#/painel' && (await p.locator('.sidenav-mark').getAttribute('aria-label')) === 'Lottus Invest, ir ao Painel');
    await d.close();
  });

  // ===== P4: Resumo (2.4) =====
  await section('P4: Resumo (valor atual e investido) bate com totals, formatos e estados', async () => {
    let d = await open({ modelo: M.tres }); let p = d.page; await d.irPainel();
    const kp = await p.locator('#invest dl.kpis .kpi').evaluateAll((a) => a.map((k) => [k.querySelector('dt').textContent, k.querySelector('dd').textContent]));
    check('P4 três posições, totals R$ 9.876.543,21 / R$ 8.765.432,10: o front mostra o que o servidor devolveu (não a soma das linhas)', JSON.stringify(kp) === JSON.stringify([['Valor atual', 'R$ 9.876.543,21'], ['Investido', 'R$ 8.765.432,10']]), kp);
    check('P4 rendimento e juros pagos fora da tela (textos dependem do Yuri, D1)', !/Rendimento|Juros pagos|Diferença|Juros já/.test(await d.text()));
    check('P4 dl/dt/dd (rótulo e valor lidos juntos), h2 "Resumo" rotulando a seção, primeiro cartão em destaque', await p.locator('section[aria-labelledby=h-resumo] > h2#h-resumo').innerText() === 'Resumo' && await p.locator('dl.kpis > .kpi.main').count() === 1);
    check('P4 subtítulo "Fundo: {nome} · Posição em 10/12/2026" com <time datetime="2026-12-10">', (await p.innerText('.page-sub')) === `Fundo: ${FA.name} · Posição em 10/12/2026` && await p.locator('.page-sub time').getAttribute('datetime') === '2026-12-10');
    await d.close();

    // as_of com hora não desloca o dia (sem new Date) e nunca mostra hora
    d = await open({ modelo: { ...M.um, as_of: '2026-12-10T23:59:59-03:00' } }); await d.irPainel();
    check('P4 as_of com hora: dd/mm/aaaa pelo texto (sem deslocamento de fuso), nenhuma hora na tela', (await d.page.innerText('.page-sub')).endsWith('10/12/2026') && !/\d{1,2}:\d{2}/.test(await d.text()));
    await d.close();

    // vazio, encerrada, negativo, extremo, texto numérico, não finito
    d = await open({ modelo: M.vazio }); await d.irPainel();
    let t = await d.text();
    check('P4 vazio: "Você ainda não tem investimentos neste fundo." sem zeros enganosos e sem a explicação ([preencher])', t.includes('Você ainda não tem investimentos neste fundo.') && !/R\$/.test(t) && await d.page.locator('dl.kpis').count() === 0 && !t.includes('[preencher]'));
    check('P4 vazio: Posições e Próximos mostram seus textos de vazio; Avisos ausente', t.includes('Nenhuma debênture em posição no momento.') && t.includes('Nenhum pagamento previsto.') && await d.page.locator('#h-avisos').count() === 0);
    await d.close();
    d = await open({ modelo: { funds: [FA], pos: {}, tot: { [FA.id]: tot(FA, 0, { value: 0, invested: 5000, interest_paid: 321.5 }) } } }); await d.irPainel();
    t = await d.text();
    check('P4 posição encerrada (0 posições, valor 0, investido e juros diferentes de 0): cartões com R$ 0,00 reais e sem texto explicativo', t.includes('R$ 0,00') && t.includes('R$ 5.000,00') && !t.includes('Você ainda não tem'), t);
    await d.close();
    d = await open({ modelo: { ...M.um, tot: { [FA.id]: tot(FA, 1, { value: '1234.5', invested: -1234.56, gain: NaN }) } } }); await d.irPainel();
    const kv = await d.page.locator('dl.kpis dd').evaluateAll((a) => a.map((e) => [e.textContent, !!e.querySelector('.neg')]));
    check('P4 texto numérico do servidor ("1234.5") vira R$ 1.234,50; negativo -R$ 1.234,56 com o sinal no texto e classe .neg', JSON.stringify(kv) === JSON.stringify([['R$ 1.234,50', false], ['-R$ 1.234,56', true]]), kv);
    await d.close();
    d = await open({ modelo: { ...M.um, tot: { [FA.id]: tot(FA, 1, { value: 'abc', invested: null }) } } }); await d.irPainel();
    check('P4 valor não numérico ou nulo vira "—" (nunca "NaN", "null" ou "R$ NaN")', JSON.stringify(await d.page.locator('dl.kpis dd').allInnerTexts()) === JSON.stringify(['—', '—']) && !/NaN|null|undefined/.test(await d.text()));
    await d.close();
    d = await open({ modelo: M.extremo }); await d.irPainel();
    check('P4 R$ 999.999.999,99 inteiro na tela', (await d.page.locator('dl.kpis dd').first().innerText()) === 'R$ 999.999.999,99');
    await d.close();

    // erro só desta parte (totals inválido): alerta local, o resto segue
    d = await open({ painel: (n) => ({ json: { ...mundo(M.um)(n, { body: '{}' }).json, totals: 'quebrado' } }) }); await d.irPainel();
    t = await d.text();
    check('P4 totals inválido: erro só do Resumo ("Não foi possível mostrar esta parte agora." + "Tentar de novo"), Posições e Próximos seguem', t.includes('Não foi possível mostrar esta parte agora.') && await d.page.locator('section[aria-labelledby=h-resumo] button:text-is("Tentar de novo")').count() === 1 && t.includes('1ª Emissão') && t.includes('Resgate'), t);
    await d.page.click('section[aria-labelledby=h-resumo] button:text-is("Tentar de novo")'); await d.espera(() => d.calls.painel.length === 2);
    check('P4 "Tentar de novo" da parte recarrega a RPC', d.calls.painel.length === 2);
    await d.close();
  });

  // ===== P5: Posições (2.5) =====
  await section('P5: Posições (tabela e cartões), ordem do servidor, formatos, vazio, truncado, kind, links', async () => {
    let d = await open({ w: 1280, modelo: M.tres }); let p = d.page; await d.irPainel();
    const th = await p.locator('table.tbl-pos thead th').evaluateAll((a) => a.map((e) => [e.textContent, e.getAttribute('scope')]));
    check('P5 1280: tabela com cabeçalhos (Série, Quantidade, P.U. atual, Valor atual, Vencimento), todos com scope=col; rótulo por aria-labelledby; cartões ocultos', JSON.stringify(th) === JSON.stringify([['Série', 'col'], ['Quantidade', 'col'], ['P.U. atual', 'col'], ['Valor atual', 'col'], ['Vencimento', 'col']]) && await p.locator('table.tbl-pos').getAttribute('aria-labelledby') === 'h-pos' && await p.locator('ul.pos-cards').isVisible() === false && await p.locator('table.tbl-pos').isVisible());
    const rows = await p.locator('table.tbl-pos tbody tr').evaluateAll((a) => a.map((r) => [r.querySelector('th').textContent, r.querySelector('th').getAttribute('scope'), ...[...r.querySelectorAll('td')].map((c) => c.innerText)]));
    check('P5 3 linhas na ORDEM do servidor (valor decrescente da fixture, sem reordenar no front) e valores exatos', JSON.stringify(rows.map((r) => r[0])) === JSON.stringify(['1ª Emissão · 1ª Série', '2ª Emissão · 2ª Série', '3ª Emissão · 3ª Série']) && rows.every((r) => r[1] === 'row'), rows);
    check('P5 linha 1: quantidade 10, P.U. R$ 1.000,123456 (até 8 casas sem zeros à direita), valor R$ 1.234.567,89, vencimento 15/06/2030', rows[0][2] === '10' && rows[0][3] === 'R$ 1.000,123456' && rows[0][4] === 'R$ 1.234.567,89' && rows[0][5] === '15/06/2030', rows[0]);
    check('P5 sem vencimento: "—" visível e "Sem vencimento" para leitor de tela', rows[1][5].includes('—') && rows[1][5].includes('Sem vencimento') && await p.locator('table.tbl-pos tbody tr:nth-child(2) td:last-child .sr-only').innerText() === 'Sem vencimento', rows[1]);
    const txt = await p.evaluate(TEXTO_PAINEL);
    const semRepeticao = ['1ª Emissão · 1ª Série', '2ª Emissão · 2ª Série', '3ª Emissão · 3ª Série'].every((s) => txt.split(s).length - 1 === 2 /* uma em Posições, uma em Próximos pagamentos */);
    check('P5 cada série aparece uma vez em Posições (os dois DOMs alternados não se leem duas vezes) e uma em Próximos', semRepeticao, txt);
    // linhas não clicáveis
    const hash0 = await d.hash();
    await p.locator('table.tbl-pos tbody tr td').first().click(); await p.keyboard.press('Enter');
    check('P5 a linha não é clicável (só o nome da série é link para #/debenture/<id>, detalhe da debênture): clique fora do link não navega, linha sem tabindex', await d.hash() === hash0 && await p.locator('table.tbl-pos tbody tr[tabindex]').count() === 0 && await p.locator('table.tbl-pos tbody tr a.pos-link[href^="#/debenture/"]').count() === 3);
    await d.close();

    // 320: cartões visíveis, tabela oculta
    d = await open({ w: 320, modelo: M.tres }); p = d.page; await d.irPainel();
    const cards = await p.locator('ul.pos-cards li').evaluateAll((a) => a.map((li) => [li.querySelector('.pos-nome').textContent, ...[...li.querySelectorAll('dt')].map((e) => e.textContent)]));
    check('P5 320: cartões visíveis (Valor atual, Quantidade, P.U. atual, Vencimento por cartão) e tabela oculta', await p.locator('ul.pos-cards').isVisible() && !(await p.locator('table.tbl-pos').isVisible()) && cards.length === 3 && cards[0].slice(1).join('|') === 'Valor atual|Quantidade|P.U. atual|Vencimento', cards[0]);
    await p.setViewportSize({ width: 821, height: 800 });
    check('P5 821 px: tabela visível e cartões ocultos (limite em 820)', await p.locator('table.tbl-pos').isVisible() && !(await p.locator('ul.pos-cards').isVisible()));
    await p.setViewportSize({ width: 820, height: 800 });
    check('P5 820 px: cartões visíveis e tabela oculta', !(await p.locator('table.tbl-pos').isVisible()) && await p.locator('ul.pos-cards').isVisible());
    await d.close();

    // 50 posições: sem tarefa longa; sem rolagem horizontal; truncado informa
    d = await open({ w: 1280, modelo: { ...M.cinquenta, trunc: { positions: true, upcoming: false }, limits: { positions: 50, upcoming: 50, window_days: 90 } } }); p = d.page;
    await p.addInitScript(() => { window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* sem longtask */ } });
    await d.irPainel();
    check('P5 50 posições: 50 linhas na ordem do servidor', await p.locator('table.tbl-pos tbody tr').count() === 50 && (await p.locator('table.tbl-pos tbody tr th').last().innerText()) === '50ª Emissão · 50ª Série');
    check('P5 truncado: "Mostrando 50 posições. Os totais acima incluem todas as posições." (sem botão "Ver mais": o contrato não tem paginação)', (await d.text()).includes('Mostrando 50 posições. Os totais acima incluem todas as posições.') && await p.locator('#invest button:text-matches("Ver mais|Ver todos")').count() === 0);
    await d.close();

    // cotas na resposta são ignoradas (defesa)
    d = await open({ modelo: { ...M.um, pos: { [FA.id]: [pos(FA, 0), pos(FA, 7, { kind: 'fidc_quota', series: 'COTA PROIBIDA' })] } } }); await d.irPainel();
    check('P5 linha com kind=fidc_quota nunca é renderizada (defesa no parser)', !(await d.text()).includes('COTA PROIBIDA') && await d.page.locator('table.tbl-pos tbody tr').count() === 1);
    await d.close();

    // posição com dado ruim: só as Posições mostram erro local
    d = await open({ painel: (n) => ({ json: { ...mundo(M.um)(n, { body: '{}' }).json, positions: [{ series: 5 }] } }) }); await d.irPainel();
    check('P5 positions inválido: erro só desta parte, Resumo e Próximos seguem', await d.page.locator('section[aria-labelledby=h-pos] [role=alert]').count() === 1 && (await d.text()).includes('Valor atual') && (await d.text()).includes('Resgate'));
    await d.close();

    // dois fundos, modo "Todos os fundos": um h3 e uma tabela por fundo, sem somar entre fundos
    d = await open({ modelo: M.dois }); p = d.page; await d.irPainel();
    const grupos = await p.locator('section[aria-labelledby=h-pos] .painel-fundo').evaluateAll((a) => a.map((g) => [g.querySelector('h3').textContent, g.querySelectorAll('table tbody tr').length, g.querySelector('table').getAttribute('aria-labelledby') === g.querySelector('h3').id]));
    check('P5 dois fundos (Todos): um h3 com o nome do fundo e uma tabela por fundo (2 linhas cada), tabela rotulada pelo h3', JSON.stringify(grupos) === JSON.stringify([[FA.name, 2, true], [FB.name, 2, true]]), grupos);
    const kv = await p.locator('section[aria-labelledby=h-resumo] .painel-fundo').evaluateAll((a) => a.map((g) => [g.querySelector('h3').textContent, ...[...g.querySelectorAll('dd')].map((e) => e.textContent)]));
    check('P5 dois fundos: resumo por fundo com os totais de cada um e NENHUM total somado entre fundos', JSON.stringify(kv) === JSON.stringify([[FA.name, 'R$ 9.876.543,21', 'R$ 8.765.432,10'], [FB.name, 'R$ 790,04', 'R$ 700,00']]) && !(await d.text()).includes('R$ 10.667.'), kv);
    check('P5 "Todos os fundos · Posição em 10/12/2026" no subtítulo', (await p.innerText('.page-sub')) === 'Todos os fundos · Posição em 10/12/2026');
    await d.close();

    // extremos: nomes longos, valores e P.U. grandes
    d = await open({ w: 320, modelo: M.extremoUm }); p = d.page; await d.irPainel();
    const ct = await p.locator('ul.pos-cards li').first().evaluate((li) => [li.querySelector('.pos-nome').textContent.length, li.querySelector('.pos-valor').textContent, li.querySelectorAll('dd')[1].textContent, li.querySelectorAll('dd')[2].textContent]);
    check('P5 nome de série de 150+ caracteres inteiro (sem corte); R$ 999.999.999,99; quantidade 123.456,78; P.U. R$ 1.234.567,12345678', ct[0] > 150 && ct[1] === 'R$ 999.999.999,99' && ct[2] === '123.456,78' && ct[3] === 'R$ 1.234.567,12345678', ct);
    check('P5 valor negativo da linha: -R$ 1.234,56 com .neg', await p.locator('ul.pos-cards li').nth(1).locator('.pos-valor .neg').innerText() === '-R$ 1.234,56');
    await d.close();
  });

  // ===== P6: Próximos pagamentos (2.6) =====
  await section('P6: Próximos pagamentos (ordem, tipos, valor líquido, mostrar mais, truncado, vazio)', async () => {
    let d = await open({ modelo: M.tres }); let p = d.page; await d.irPainel();
    const it = await p.locator('ol.prox-lista li').evaluateAll((a) => a.map((li) => [li.querySelector('time').getAttribute('datetime'), li.querySelector('.iv-tag').textContent, li.querySelector('.prox-l2').textContent, li.querySelector('.prox-num') ? li.querySelector('.prox-num').textContent : null]));
    check('P6 itens na ordem do servidor, com data, tipo em texto (Resgate, Pagamento de juros, Vencimento da série), série e valor líquido', JSON.stringify(it) === JSON.stringify([['2026-12-11', 'Resgate', '1ª Emissão · 1ª Série', 'R$ 1.500,50'], ['2026-12-12', 'Pagamento de juros', '2ª Emissão · 2ª Série', 'R$ 1.501,50'], ['2026-12-13', 'Vencimento da série', '3ª Emissão · 3ª Série', null]]), it);
    check('P6 vencimento da série não promete valor (sem "Valor líquido" no item)', (await p.locator('ol.prox-lista li').nth(2).innerText()).indexOf('Valor líquido') === -1 && (await p.locator('ol.prox-lista li').first().innerText()).includes('Valor líquido'));
    check('P6 um fundo: o nome do fundo não se repete nos itens; ol e h2 "Próximos pagamentos"', !(await p.locator('ol.prox-lista').innerText()).includes(FA.name) && await p.locator('section[aria-labelledby=h-prox] > h2').innerText() === 'Próximos pagamentos');
    await d.close();

    d = await open({ modelo: M.cinquenta }); p = d.page; await d.irPainel();
    const n0 = d.calls.painel.length;
    check('P6 12 itens: 10 visíveis e botão "Mostrar mais (2)" com aria-expanded=false e aria-controls', await p.locator('ol.prox-lista li:visible').count() === 10 && await p.locator('#prox-lista ~ button').innerText() === 'Mostrar mais (2)' && await p.locator('#prox-lista ~ button').getAttribute('aria-controls') === 'prox-lista');
    await p.locator('#prox-lista ~ button').click();
    check('P6 "Mostrar mais": 12 visíveis, botão vira "Mostrar menos" (aria-expanded=true), sem nova chamada', await p.locator('ol.prox-lista li:visible').count() === 12 && await p.locator('#prox-lista ~ button').innerText() === 'Mostrar menos' && await p.locator('#prox-lista ~ button').getAttribute('aria-expanded') === 'true' && d.calls.painel.length === n0);
    await p.locator('#prox-lista ~ button').click();
    check('P6 "Mostrar menos" volta a 10', await p.locator('ol.prox-lista li:visible').count() === 10);
    await d.close();

    d = await open({ modelo: { ...M.cinquenta, up: M.cinquenta.up.slice(0, 3), trunc: { positions: false, upcoming: true }, limits: { positions: 200, upcoming: 3, window_days: 90 } } }); await d.irPainel();
    check('P6 truncado: "Mostrando os primeiros 3 itens." e nenhum "Ver todos"', (await d.text()).includes('Mostrando os primeiros 3 itens.') && !(await d.text()).includes('Ver todos'));
    await d.close();

    // item vencido: sem texto na v1 (D4); dois fundos: o fundo aparece no item
    d = await open({ modelo: { ...M.dois, up: [up(FA, 0, { overdue: true, date: '2026-12-01' }), up(FB, 1)] } }); await d.irPainel();
    const t = await d.page.locator('ol.prox-lista').innerText();
    check('P6 item overdue sem texto novo (D4 depende do Yuri), na ordem do servidor; com dois fundos o item traz o nome do fundo', !/atraso|vencid|inadimpl/i.test(t) && t.includes('01/12/2026') && t.includes(FA.name) && t.includes(FB.name), t);
    await d.close();

    d = await open({ modelo: M.vazio }); await d.irPainel();
    check('P6 vazio: "Nenhum pagamento previsto." (sem inventar data)', (await d.page.locator('section[aria-labelledby=h-prox]').innerText()).includes('Nenhum pagamento previsto.') && await d.page.locator('ol.prox-lista').count() === 0);
    await d.close();
    d = await open({ painel: (n) => ({ json: { ...mundo(M.um)(n, { body: '{}' }).json, upcoming: [{ date: '2026-12-11', type: 'desconhecido', series: 'x' }] } }) }); await d.irPainel();
    check('P6 upcoming inválido (tipo desconhecido): erro só desta parte com "Tentar de novo"; Resumo e Posições seguem', await d.page.locator('section[aria-labelledby=h-prox] [role=alert]').count() === 1 && (await d.text()).includes('Valor atual') && await d.page.locator('table.tbl-pos tbody tr').count() === 1);
    await d.close();
  });

  // ===== P7: Avisos (2.7) =====
  await section('P7: Avisos (texto null = fora da tela; lógica com textos injetados)', async () => {
    const notices = [{ code: 'subscription_pending', fund_id: FA.id, fund: FA.name, count: 2, since: '2026-12-01' }, { code: 'payment_overdue', fund_id: FA.id, fund: FA.name, count: 1, since: '2026-11-20' }];
    let d = await open({ modelo: { ...M.um, notices } }); let p = d.page; await d.irPainel();
    check('P7 avisos do servidor sem texto aprovado (D3 null): nenhuma seção "Avisos", nenhuma faixa vazia, nenhum texto', await p.locator('#h-avisos').count() === 0 && await p.locator('ul.avisos').count() === 0 && !/Avisos|aporte|aguardando/.test(await d.text()));
    check('P7 textos-painel.js: todas as chaves dependentes valem null (D1 a D9)', await p.evaluate((v) => import('/js/lib/textos-painel.js?v=' + v).then((m) => ['rotuloRendimento', 'rotuloJurosPagos', 'notaPainel', 'avisoAporte', 'avisoAtraso', 'marcaItemAtrasado', 'marcaSerieVencida', 'vazioExplicado', 'avisoSerieVencida'].every((k) => m.TX[k] === null)), V));
    // lógica da seção com textos de teste injetados (função pura chamada no navegador)
    const r = await p.evaluate(async (v) => {
      const m = await import('/js/views/painel-partes.js?v=' + v);
      const textos = { avisoAporte: (n, f, s) => `${n} aporte(s) em ${f} desde ${s}`, avisoAtraso: (n, f, s) => `${n} pagamento(s) em ${f} desde ${s}`, verAtraso: 'Ver próximos pagamentos', mostrarTodos: (n) => 'Mostrar todos (' + n + ')', mostrarMenos: 'Mostrar menos', avisos: 'Avisos' };
      const mk = (code, i) => ({ code, fundId: 'f', fund: 'Fundo ' + i, count: i + 1, since: '2026-12-0' + (i + 1) });
      const alvo = document.createElement('section'); document.body.append(alvo);
      const sec1 = m.avisos({ notices: [mk('subscription_pending', 0), mk('payment_overdue', 1), mk('outro', 2)], textos });
      alvo.append(sec1);
      const a = { itens: [...sec1.querySelectorAll('li')].map((li) => li.textContent), botoes: sec1.querySelectorAll('button').length, vivos: sec1.querySelectorAll('[aria-live],[role=status],[role=alert]').length, classes: [...sec1.querySelectorAll('li')].map((li) => li.className) };
      const nulo = m.avisos({ notices: [mk('subscription_pending', 0)], textos: { avisoAporte: null } });
      const sec2 = m.avisos({ notices: [0, 1, 2, 3, 4].map((i) => mk('subscription_pending', i)), textos });
      alvo.append(sec2);
      const vis = () => [...sec2.querySelectorAll('li')].filter((li) => !li.hidden).length;
      const antes = vis(); const btn = sec2.querySelector('button'); const rot0 = btn.textContent; btn.click(); const depois = vis(); const exp = btn.getAttribute('aria-expanded');
      return { a, nuloVazio: nulo === null, antes, depois, rot0, exp, rot1: btn.textContent, vazio: m.avisos({ notices: [], textos }) === null };
    }, V);
    check('P7 com texto: 2 avisos conhecidos (código desconhecido ignorado), só o de pagamento vencido tem ação "Ver próximos pagamentos"; sem role/aria-live; tipos info e warn', r.a.itens.length === 2 && r.a.botoes === 1 && r.a.vivos === 0 && r.a.classes[0].includes('info') && r.a.classes[1].includes('warn') && r.a.itens[0] === '1 aporte(s) em Fundo 0 desde 01/12/2026', r.a);
    check('P7 texto null: o aviso não aparece e a seção some (sem faixa vazia); sem avisos: nada', r.nuloVazio && r.vazio);
    check('P7 mais de 3 avisos: 3 visíveis e "Mostrar todos (5)"; ao abrir mostra 5 e vira "Mostrar menos" (aria-expanded)', r.antes === 3 && r.depois === 5 && r.rot0 === 'Mostrar todos (5)' && r.rot1 === 'Mostrar menos' && r.exp === 'true', r);
    // a ação move o foco ao h2 da seção de pagamentos
    await p.evaluate(async (v) => {
      const m = await import('/js/views/painel-partes.js?v=' + v);
      const s = m.avisos({ notices: [{ code: 'payment_overdue', fundId: 'f', fund: 'F', count: 1, since: '2026-12-01' }], textos: { avisoAtraso: () => 'atraso', verAtraso: 'x', avisos: 'Avisos' } });
      s.id = 'teste-avisos'; document.querySelector('#invest .painel').prepend(s);
    }, V);
    await p.locator('#teste-avisos button').click();
    check('P7 "Ver próximos pagamentos" leva o foco ao h2 "Próximos pagamentos" (sem âncora de hash: o hash não muda)', await focusedId(p) === 'h-prox' && await d.hash() === '#/painel', [await focusedId(p), await d.hash()]);
    await d.close();
  });

  // ===== P8: troca de fundo =====
  await section('P8: troca de fundo sem dado antigo, resposta atrasada descartada, erro e foco', async () => {
    let d = await open({ modelo: M.um }); await d.irPainel();
    check('P8 um fundo: o seletor não existe', await d.page.locator('#sel-fundo').count() === 0);
    await d.close();

    d = await open({ modelo: M.dois }); const p = d.page; await d.irPainel();
    const opts = await p.locator('#sel-fundo option').allInnerTexts();
    check(`P8 dois fundos: seletor com rótulo "Fundo" e opções "Todos os fundos" + cada fundo (${FA.name}, ${FB.name}); começa em "Todos os fundos"`, JSON.stringify(opts) === JSON.stringify(['Todos os fundos', FA.name, FB.name]) && await p.locator('label[for=sel-fundo]').innerText() === 'Fundo' && await p.locator('#sel-fundo').inputValue() === '', opts);
    check('P8 o seletor só existe em #/painel (some na Conta, volta no Painel)', await (async () => { await p.click('.nav-btn:has-text("Conta")'); await d.h1('Minha conta'); const a = await p.locator('#sel-fundo').count(); await p.click('.nav-btn:has-text("Painel")'); await d.h1('Painel'); await d.pronto(); return a === 0 && await p.locator('#sel-fundo').count() === 1; })());

    // troca com resposta atrasada
    const base = mundo(M.dois);
    d.painelFn = (n, rec) => ({ ...base(n, rec), delay: 900 });
    const antes = await d.text();
    const nBefore = d.calls.painel.length;
    await p.focus('#sel-fundo'); await p.selectOption('#sel-fundo', FB.id);
    const imediato = await p.evaluate(() => ({ txt: document.querySelector('#invest .painel').innerText, busy: document.querySelector('#invest .painel').getAttribute('aria-busy'), sub: document.querySelector('.page-sub').innerText, foco: document.activeElement.id, sk: document.querySelectorAll('#invest .painel .skel').length }));
    check('P8 logo após o change (resposta ainda não chegou): nenhum valor nem série do fundo anterior no DOM, esqueleto no lugar, aria-busy=true, "Carregando seus investimentos…"', !/R\$/.test(imediato.txt) && !imediato.txt.includes('1ª Emissão') && imediato.sk > 0 && imediato.busy === 'true' && imediato.txt.includes('Carregando seus investimentos…'), imediato);
    check('P8 subtítulo já com o nome do novo fundo e a data em esqueleto; o foco permanece no seletor (não vai ao h1)', imediato.sub.startsWith(`Fundo: ${FB.name}`) && imediato.foco === 'sel-fundo', [imediato.sub, imediato.foco]);
    await d.espera(() => d.calls.painel.length === nBefore + 1); await d.pronto();
    const corpo = await d.text();
    check('P8 chegou o fundo escolhido: só os dados dele (p_funder do fundo B na chamada), "Fundo: … · Posição em 10/12/2026", sem h3 de agrupamento; foco ainda no seletor', JSON.parse(d.calls.painel[nBefore].body).p_funder === FB.id && corpo.includes('R$ 790,04') && !corpo.includes('R$ 9.876.543,21') && await p.locator('.painel-fundo h3').count() === 0 && await focusedId(p) === 'sel-fundo' && (await p.innerText('.page-sub')) === `Fundo: ${FB.name} · Posição em 10/12/2026`, [corpo.slice(0, 200)]);
    check('P8 o id do fundo nunca vai à URL, ao título nem ao storage', !(await d.hash()).includes(FB.id) && !(await p.title()).includes(FB.id) && !(await stor(p)).local.includes(FB.id) && !(await stor(p)).session.includes(FB.id));

    // troca rápida: a última vence, a resposta antiga atrasada nunca aparece
    d.painelFn = (n, rec) => { const b = JSON.parse(rec.body || '{}').p_funder; return { ...base(n, rec), delay: b === FA.id ? 1500 : 100 }; };
    await p.focus('#sel-fundo'); await p.selectOption('#sel-fundo', FA.id); await p.selectOption('#sel-fundo', '');
    await d.pronto(); const rapida = await d.text();
    await p.waitForTimeout(1700);
    const depois = await d.text();
    check('P8 troca rápida (A lento, depois "Todos" rápido): vence a última; a resposta tardia de A é descartada (nada muda depois)', rapida === depois && rapida.includes(FA.name) && rapida.includes(FB.name) && await p.locator('#sel-fundo').inputValue() === '', [rapida.length, depois.length]);

    // erro na troca: sem dado anterior, seletor mantém a escolha, "Tentar de novo" repete o fundo escolhido
    let k = 0; d.painelFn = (n, rec) => (++k === 1 ? E500 : base(n, rec));
    await p.selectOption('#sel-fundo', FA.id); await p.waitForSelector('#invest .painel [role=alert]');
    const te = await d.text();
    check('P8 erro na troca: erro global com "Tentar de novo", sem dado do fundo anterior, seletor mantém o fundo escolhido', te.includes(E_5XX) && !/R\$/.test(te) && await p.locator('#sel-fundo').inputValue() === FA.id, te);
    await p.click('#invest .painel button:text-is("Tentar de novo")'); await d.pronto();
    check('P8 "Tentar de novo" repete o fundo escolhido (p_funder = A) e recupera', JSON.parse(d.calls.painel[d.calls.painel.length - 1].body).p_funder === FA.id && (await d.text()).includes('R$ 9.876.543,21'));
    check('P8 sem erro de console, de JS ou de CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // sair no meio de uma troca: nada do painel fica no DOM nem em memória
    d = await open({ modelo: M.dois }); await d.irPainel();
    check('P8 estado.fundoSelecionado só em memória: vazio depois de sair (limparEstado)', await (async () => { await d.page.selectOption('#sel-fundo', FA.id); await d.pronto(); const a = await d.page.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getFundoSelecionado()), V); await d.page.locator('#avatar').click(); await d.page.locator('.menu-item.danger').click(); await d.page.locator('.iv-modal button:text-is("Sair")').click(); await d.h1('Entrar'); const b = await d.page.evaluate((v) => import('/js/lib/estado.js?v=' + v).then((m) => m.getFundoSelecionado()), V); return a === FA.id && b === null; })());
    await d.close();
  });

  // ===== P9: texto, segurança e higiene =====
  await section('P9: texto e higiene (critério 14, CSP, sem aria-live, sem [preencher], hostil vira texto)', async () => {
    const d = await open({ modelo: M.dois }); const p = d.page; await d.irPainel();
    const t = await d.text();
    check('P9 nenhum "[preencher]" na tela', !t.includes('[preencher]') && !(await p.evaluate(() => document.documentElement.outerHTML)).includes('[preencher]'));
    check('P9 vocabulário vetado fora da tela na v1 (oferta, aplicar, resgatar, rentabilidade, taxa, rendimento, projeção)', !/oferta|aplicar|resgatar|rentabilidade|\btaxa\b|rendimento|proje[cç][aã]o/i.test(await p.evaluate(TEXTO_PAINEL)), (await p.evaluate(TEXTO_PAINEL)).match(/oferta|aplicar|resgatar|rentabilidade|taxa|rendimento|proje[cç][aã]o/i));
    check('P9 zero [aria-live] e exatamente um h1 no #invest; nenhum atributo style inline; nenhum script inline', await p.locator('#invest [aria-live]').count() === 0 && await p.locator('#invest h1').count() === 1 && await p.locator('#invest [style]').count() === 0 && await p.locator('script:not([src])').count() === 0);
    check('P9 role=status só no indicador de carregamento (ausente depois de carregado) e role=alert só em erros', await p.locator('#invest .painel [role=status]').count() === 0 && await p.locator('#invest .painel [role=alert]').count() === 0);
    check('P9 nenhum valor financeiro fora do formato: todo "R$ …" casa o padrão pt-BR (P.U. com 2 a 8 casas), toda data é dd/mm/aaaa', (() => { const m = t.match(/-?R\$ [\d.,]+/g) || []; return m.length > 0 && m.every((x) => /^-?R\$ \d{1,3}(\.\d{3})*,\d{2,8}$/.test(x)); })() && !/\b\d{4}-\d{2}-\d{2}\b/.test(t), t.match(/-?R\$ [\d.,]+/g));
    const fonte = ['views/painel.js', 'views/painel-partes.js', 'lib/casca.js', 'lib/saida-ui.js', 'lib/painel-fmt.js', 'lib/textos-painel.js', 'views/conta.js'].map((f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    check('P9 fonte: sem innerHTML, outerHTML, insertAdjacentHTML, document.write, eval, style inline nem console.* nos arquivos novos e na Conta', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|\.style\b|setAttribute\(\s*['"]style|console\./.test(fonte));
    check('P9 fonte: sem new Date no formato de data (data por fatiamento de texto)', !/new Date/.test(fs.readFileSync(path.join(ROOT, 'js/lib/painel-fmt.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
    check('P9 sem erro de console, de JS ou de CSP', d.errosReais().length === 0, d.errosReais());
    await d.close();

    // texto hostil do servidor vira texto
    const HOST = '<img src=x onerror="window.__pwn=1">';
    const f = { id: FA.id, name: HOST + ' fundo' };
    const x = await open({ modelo: { funds: [f], pos: { [f.id]: [pos(f, 0, { series: '<script>window.__pwn=2</script> série' })] }, tot: { [f.id]: tot(f, 1) }, up: [up(f, 0, { series: HOST })] } }); await x.irPainel();
    check('P9 nome de fundo e de série hostis viram texto (nada executa, nenhum <img> ou <script> criado)', await x.page.evaluate(() => window.__pwn) === 0 && await x.page.locator('#invest .painel img, #invest .painel script, #invest .org img').count() === 0 && (await x.text()).includes('<script>window.__pwn=2</script> série'));
    await x.close();
    // armazenamento: nada da resposta persiste
    const y = await open({ modelo: M.um }); await y.irPainel();
    const s = await stor(y.page);
    check('P9 nenhum valor, série ou fundo do painel em localStorage/sessionStorage', !/1ª Emissão|9\.876|9876543|Fundo Alfa/.test(s.local.replace(KEY_AUTH, '') + s.session), s);
    await y.close();
  });

  // ===== P10: matriz de larguras, claro e escuro =====
  await section('P10: matriz 160 a 2560 px, claro e escuro (rolagem, corte, alvos, contraste, h1) com capturas em ' + SHOTS, async () => {
    const ESTADOS = [
      ['1pos', { modelo: M.um }, async (x) => { await x.irPainel(); }],
      ['3pos-2fundos', { modelo: M.dois }, async (x) => { await x.irPainel(); }],
      ['50pos', { modelo: M.cinquenta }, async (x) => { await x.irPainel(); }],
      ['extremos', { modelo: M.extremo }, async (x) => { await x.irPainel(); }],
      ['vazio', { modelo: M.vazio }, async (x) => { await x.irPainel(); }],
      ['carregando', { painel: () => ({ hang: true }) }, async (x) => { await x.go('#/painel'); await x.h1('Painel'); await x.page.waitForSelector('#invest .painel .skel'); }],
      ['erro', { painel: () => E500 }, async (x) => { await x.go('#/painel'); await x.h1('Painel'); await x.page.waitForSelector('#invest .painel [role=alert]'); }],
      ['conta', { modelo: M.um }, async (x) => { await x.go('#/conta'); await x.h1('Minha conta'); await x.page.waitForFunction(() => document.getElementById('invest').innerText.includes('Ativar verificação') || document.getElementById('invest').innerText.includes('Não foi possível carregar')); }],
      ['menu-aberto', { modelo: M.um }, async (x) => { await x.irPainel(); await x.page.locator('#avatar').click(); }],
      ['modal-sair', { modelo: M.um }, async (x) => { await x.irPainel(); await x.page.locator('#avatar').click(); await x.page.locator('.menu-item.danger').click(); await x.page.waitForSelector('.iv-modal'); }],
    ];
    for (const [nome, opts, preparar] of ESTADOS) {
      const d = await open({ ...opts, w: 1280 }); const p = d.page;
      await preparar(d);
      let falhou = 0; const resumo = [];
      for (const scheme of ['light', 'dark']) {
        await p.emulateMedia({ colorScheme: scheme }); await p.waitForTimeout(300); /* transições de cor do botão terminam antes de medir o contraste */
        for (const w of WIDTHS) {
          await p.setViewportSize({ width: w, height: 800 });
          await p.waitForTimeout(60);
          const m = await p.evaluate(MEDIR);
          const alvos = await p.evaluate(ALVOS);
          const h1s = await p.locator('#invest h1').count();
          const vivos = await p.locator('#invest [aria-live]').count();
          let ok = m.sw <= m.vw && m.bad.length === 0 && alvos.length === 0 && h1s === 1 && vivos === 0;
          if (!ok) { falhou++; check(`P10 ${nome} ${scheme} @${w}: sem rolagem horizontal, sem corte, alvos >= 44 px, 1 h1, 0 aria-live`, false, { sw: m.sw, vw: m.vw, bad: m.bad, alvos: alvos.slice(0, 4), h1s, vivos }); }
          if (nome !== 'carregando' || true) {
            const baixos = await p.evaluate(CONTRASTE);
            if (baixos.length) { falhou++; check(`P10 ${nome} ${scheme} @${w}: contraste AA`, false, baixos.slice(0, 4)); }
          }
          if (scheme === 'light' && [160, 320, 768, 1280, 2560].includes(w) || (scheme === 'dark' && [160, 320, 1280].includes(w))) await p.screenshot({ path: path.join(SHOTS, `${nome}-${scheme}-${w}.png`), fullPage: true });
          resumo.push(w);
        }
      }
      if (!falhou) lines.push(`  ok    P10 ${nome}: ${WIDTHS.length} larguras x claro/escuro: sem rolagem horizontal, sem corte nem ellipsis, alvos >= 44 px, 1 h1, 0 aria-live, contraste AA >= 4,5:1`);
      fail += 0;
      pass += falhou ? 0 : 1;
      check(`P10 ${nome} sem erro de console, de JS ou de CSP`, d.errosReais().length === 0, d.errosReais());
      await d.close();
    }

    // critério 3: geometria da sidenav por largura
    const d = await open({ modelo: M.um, w: 1280 }); const p = d.page; await d.irPainel();
    const geo = {};
    for (const w of [2560, 1280, 761, 760, 641, 640, 421, 420, 320, 319, 280, 279, 241, 240, 160]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(50);
      geo[w] = await p.evaluate(() => { const s = document.querySelector('.sidenav').getBoundingClientRect(); const mk = getComputedStyle(document.querySelector('.sidenav-mark')).display; const txt = document.querySelector('.nav-txt'); const b = [...document.querySelectorAll('.nav-btn')].map((e) => [e.offsetWidth, e.offsetHeight]); const fixa = getComputedStyle(document.querySelector('.sidenav')).position === 'fixed' && Math.round(s.bottom) === innerHeight; return { fixa, vertical: s.height > s.width, w: Math.round(s.width), marca: mk !== 'none', txtVisivel: txt.getBoundingClientRect().width > 2, btn: b, sw: document.documentElement.scrollWidth <= innerWidth }; });
    }
    check('P10 sidenav vertical de 84 px a partir de 761 px; horizontal em 760 px ou menos', [2560, 1280, 761].every((w) => geo[w].vertical && geo[w].w === 84) && [760, 641, 640, 421, 420, 241, 240, 160].every((w) => !geo[w].vertical), geo);
    check('P10 marca visível a partir de 641 px e oculta em 640 px ou menos (barra inferior)', geo[641].marca && geo[761].marca && !geo[640].marca && !geo[421].marca && !geo[160].marca, [geo[641].marca, geo[640].marca]);
    check('V4-M2 barra de 5 itens: até 640 px fica FIXA NA PARTE INFERIOR; a partir de 641 px não é fixa; rótulo visível de 280 a 2560 px e só para leitor de tela abaixo de 280 px; sem rolagem horizontal de 160 a 640 px; altura >= 44 sempre e largura >= 44 de 320 a 640 px', [640, 421, 320, 280, 279, 160].every((w) => geo[w].fixa && geo[w].btn.length === 5) && [641, 760, 761, 1280].every((w) => !geo[w].fixa) && [640, 421, 320, 280, 641, 1280].every((w) => geo[w].txtVisivel) && [279, 241, 240, 160].every((w) => !geo[w].txtVisivel) && [640, 421, 320, 280, 279, 160].every((w) => geo[w].btn.every((b) => b[1] >= 44)) && [640, 421, 320].every((w) => geo[w].btn.every((b) => b[0] >= 44)) && [640, 421, 320, 319, 280, 279, 241, 240, 160].every((w) => geo[w].sw), [geo[160], geo[279], geo[320]]);
    await p.setViewportSize({ width: 1181, height: 800 }); await p.waitForTimeout(50);
    const g1100 = await p.evaluate(() => getComputedStyle(document.querySelector('.painel-grid')).gridTemplateColumns.split(' ').length);
    await p.setViewportSize({ width: 1180, height: 800 }); await p.waitForTimeout(50);
    const g1099 = await p.evaluate(() => getComputedStyle(document.querySelector('.painel-grid')).gridTemplateColumns.split(' ').length);
    check('P10 duas colunas (Posições e Próximos) a partir de 1181 px; uma coluna abaixo', g1100 === 2 && g1099 === 1, [g1100, g1099]);
    await d.close();
  });


  // ===== P13: nenhum número, data ou cabeçalho quebra no meio (V-01 a V-04 do ciclo 1) =====
  // linhas de texto de um elemento: tops distintos dos retângulos do conteúdo (1 = uma linha só)
  const LINHAS = (sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (!el.getClientRects().length) continue;
      const r = document.createRange(); r.selectNodeContents(el);
      const tops = []; for (const b of r.getClientRects()) { if (b.width < 0.5) continue; if (!tops.some((t) => Math.abs(t - b.top) < 3)) tops.push(b.top); }
      if (tops.length > 1) out.push(`${el.tagName.toLowerCase()}.${el.className || ''} "${el.textContent.trim().slice(0, 30)}" ${tops.length} linhas`);
    }
    return out;
  };
  const CEL = '.tbl-pos thead th, .tbl-pos td';
  const VALOR = '.kpi-valor, .pos-card dd, .prox-num';
  await section('P13: varredura 761 a 1300 px (passo 20): célula numérica, data ou cabeçalho com uma linha só; rótulo Fundo inteiro; sinal junto do valor; select volta a Todos', async () => {
    const modelos = { 'um fundo': M.um, '2 fundos': M.dois, 'valores grandes e nome longo (1 fundo)': M.extremoUm, 'valores grandes e nome longo (2 fundos)': M.extremo };
    for (const [nome, modelo] of Object.entries(modelos)) {
      const d = await open({ w: 1280, modelo }); const p = d.page; await d.irPainel();
      await p.evaluate(`window.__LINHAS = ${LINHAS.toString()}`);
      const ruins = []; let visiveis = 0; let rolou = 0; let verificadas = 0;
      for (let w = 761; w <= 1300; w += 20) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40);
        const r = await p.evaluate(([cel, val]) => {
          const f = window.__LINHAS;
          return { cel: f(cel), val: f(val), tabela: !!document.querySelector('.tbl-pos') && document.querySelector('.tbl-pos').getClientRects().length > 0, n: document.querySelectorAll('.tbl-pos thead th, .tbl-pos td').length, scroll: [...document.querySelectorAll('.table-wrap')].some((t) => t.scrollWidth > t.clientWidth + 1), sw: document.documentElement.scrollWidth > window.innerWidth, label: window.__LINHAS('.fundo-sel label'), cort: [...document.querySelectorAll('.kpi, .prox-item')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} ${e.scrollWidth}>${e.clientWidth}`) };
        }, [CEL, VALOR]);
        if (r.tabela) { visiveis++; verificadas += r.n; }
        if (r.scroll) rolou++;
        const lin = [...r.cel, ...r.val, ...r.label];
        if (lin.length || r.sw || r.cort.length) ruins.push(`${w}px: ${r.sw ? 'rolagem horizontal da página; ' : ''}${r.cort.length ? r.cort.join(',') + ' cortada; ' : ''}${lin.slice(0, 3).join(' | ')}`);
      }
      check(`P13 ${nome}: de 761 a 1300 px nenhuma célula numérica, data ou cabeçalho, valor em R$ ou rótulo do seletor quebra (${visiveis} larguras com tabela, ${verificadas} células lidas; rolagem interna do .table-wrap em ${rolou})`, ruins.length === 0 && visiveis > 20 && verificadas > 0, ruins.slice(0, 6));
      await d.close();
    }
    // o teste detecta o defeito: com a regra antiga (overflow-wrap:anywhere nas células) a varredura acha quebras
    {
      const d = await open({ w: 800, modelo: M.um }); const p = d.page; await d.irPainel();
      await p.setViewportSize({ width: 861, height: 900 });
      await p.evaluate(`window.__LINHAS = ${LINHAS.toString()}`);
      const antes = await p.evaluate((c) => window.__LINHAS(c).length, CEL);
      await p.evaluate(() => { const sh = new CSSStyleSheet(); sh.replaceSync('.iv-page .tbl-pos th, .iv-page .tbl-pos td { white-space: normal !important; overflow-wrap: anywhere !important; } .tbl-pos { width: 480px !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; });
      const depois = await p.evaluate((c) => window.__LINHAS(c).length, CEL);
      check('P13 o teste de quebra FALHA quando as células voltam a quebrar (prova de sensibilidade)', antes === 0 && depois > 0, [antes, depois]);
      await d.close();
    }
    // cartões de 160 a 820 px: valores, datas e quantidades inteiros (até 260 px só o número do valor pode quebrar, com sinal e R$ juntos)
    for (const [nome, modelo] of [['3 posições', M.tres], ['extremo', M.extremoUm]]) {
      const d = await open({ w: 800, modelo }); const p = d.page; await d.irPainel();
      await p.evaluate(`window.__LINHAS = ${LINHAS.toString()}`);
      const ruins = [];
      for (const w of [160, 200, 240, 260, 261, 280, 320, 360, 420, 421, 600, 760, 800, 820]) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40);
        const r = await p.evaluate(([w]) => {
          const f = window.__LINHAS;
          const seletor = w <= 260 ? '.vlr-pre, .pos-card dd:not(:has(.vlr)), .prox-l2 time, .pos-card time' : '.vlr, .pos-card dd, .pos-card time, .prox-l2 time';
          return { l: f(seletor), sw: document.documentElement.scrollWidth > window.innerWidth, cort: [...document.querySelectorAll('.pos-card, .kpi, .prox-item')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} ${e.scrollWidth}>${e.clientWidth}`) };
        }, [w]);
        if (r.l.length || r.sw || r.cort.length) ruins.push(`${w}px: ${r.sw ? 'rolagem; ' : ''}${r.cort.length ? r.cort.join(',') + ' cortada; ' : ''}${r.l.slice(0, 2).join(' | ')}`);
      }
      check(`P13 ${nome}: cartões, KPIs e próximos pagamentos de 160 a 820 px sem quebra de valor, data ou quantidade e sem corte`, ruins.length === 0, ruins.slice(0, 6));
      await d.close();
    }
    // V-02: rótulo "Fundo" com nome muito longo e fundo curto
    {
      const d = await open({ w: 768, modelo: M.extremo }); const p = d.page; await d.irPainel();
      await p.evaluate(`window.__LINHAS = ${LINHAS.toString()}`);
      const ruins = [];
      for (const w of [160, 240, 320, 560, 561, 768, 1024, 1280, 1920]) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40);
        const r = await p.evaluate(() => { const l = document.querySelector('.fundo-sel label').getBoundingClientRect(); const s = document.querySelector('#sel-fundo').getBoundingClientRect(); const c = document.querySelector('.fundo-sel').getBoundingClientRect(); return { lin: window.__LINHAS('.fundo-sel label').length, lw: Math.round(l.width), lh: Math.round(l.height), dentro: s.right <= c.right + 1 && s.left >= c.left - 1 && s.right <= window.innerWidth + 1, sw: document.documentElement.scrollWidth > window.innerWidth }; });
        if (r.lin || r.lh > 24 || r.lw < 28 || !r.dentro || r.sw) ruins.push(`${w}px ${JSON.stringify(r)}`);
      }
      check('P13 rótulo "Fundo" em uma linha (altura <= 24 px, largura >= 28 px) e select dentro da caixa com nome de fundo muito longo, de 160 a 1920 px', ruins.length === 0, ruins);
      await d.close();
    }
    // V-03: sinal "-" junto de "R$" e do número
    {
      const d = await open({ w: 800, modelo: M.extremoUm }); const p = d.page; await d.irPainel();
      const ruins = [];
      for (const w of [160, 200, 240, 320, 420, 600, 768, 1024, 1280]) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40);
        const r = await p.evaluate(() => [...document.querySelectorAll('.neg')].filter((e) => e.getClientRects().length).map((e) => { const pre = e.querySelector('.vlr-pre'); const rg = document.createRange(); rg.selectNodeContents(pre); const tops = new Set([...rg.getClientRects()].filter((b) => b.width > 0.5).map((b) => Math.round(b.top))); return { txt: pre.textContent, linhas: tops.size, sinalOk: pre.textContent.startsWith('-R$') }; }));
        if (!r.length) ruins.push(`${w}px sem valor negativo visível`);
        for (const x of r) if (x.linhas !== 1 || !x.sinalOk) ruins.push(`${w}px ${JSON.stringify(x)}`);
      }
      check('P13 valor negativo: "-R$" numa linha só em todas as larguras de 160 a 1280 px (sinal nunca fica sozinho)', ruins.length === 0, ruins.slice(0, 4));
      await d.close();
    }
    // R-02/R-03: tabela que rola por dentro é alcançável por Tab, tem nome e foco visível; pontos de quebra 820/821 e 1180/1181
    {
      const d = await open({ w: 1280, modelo: M.extremoUm }); const p = d.page; await d.irPainel();
      const ruins = []; let rolou = 0;
      for (let w = 821; w <= 1300; w += 10) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40);
        const r = await p.evaluate(() => { const t = document.querySelector('.table-wrap.pos-tabela'); return { rola: t.scrollWidth > t.clientWidth + 1, ti: t.getAttribute('tabindex'), role: t.getAttribute('role'), nome: (document.getElementById(t.getAttribute('aria-labelledby')) || {}).textContent || '' }; });
        if (r.rola) { rolou++; if (r.ti !== '0' || r.role !== 'region' || !r.nome.trim()) ruins.push(`${w}px ${JSON.stringify(r)}`); }
      }
      await p.setViewportSize({ width: 1280, height: 900 }); await p.waitForTimeout(40);
      await p.focus('#invest .avatar'); await p.keyboard.press('Tab');
      const chega = []; for (let i = 0; i < 6; i++) { chega.push(await p.evaluate(() => { const a = document.activeElement; return a.classList.contains('pos-tabela') ? 'wrap' : a.tagName; })); if (chega[chega.length - 1] === 'wrap') break; await p.keyboard.press('Tab'); }
      const foco = await p.evaluate(() => { const a = document.activeElement; return a.classList.contains('pos-tabela') && a.matches(':focus-visible') && getComputedStyle(a).boxShadow !== 'none'; });
      check(`P13 R-02: onde o .table-wrap rola (${rolou} larguras de 821 a 1300 px, fixture extremo) ele tem tabindex 0, role region e nome; Tab chega nele com foco visível`, ruins.length === 0 && chega.includes('wrap') && foco, [ruins.slice(0, 3), chega, foco]);
      const geo = {};
      for (const w of [820, 821, 1180, 1181]) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(40); geo[w] = await p.evaluate(() => ({ tabela: !!document.querySelector('.tbl-pos').getClientRects().length, cartoes: !!document.querySelector('.pos-cards').getClientRects().length, col: getComputedStyle(document.querySelector('.painel-grid')).gridTemplateColumns.split(' ').length })); }
      check('P13 pontos de quebra: cartões até 820 px, tabela a partir de 821 px; 1 coluna até 1180 px, 2 colunas a partir de 1181 px', geo[820].cartoes && !geo[820].tabela && geo[821].tabela && !geo[821].cartoes && geo[1180].col === 1 && geo[1181].col === 2, geo);
      await d.close();
    }
    // V-04: forbidden com id guardado, retry com null, select mostra "Todos os fundos"
    {
      const d = await open({ modelo: M.dois }); const p = d.page; await d.irPainel();
      const ok = mundo(M.dois);
      d.painelFn = (k, rec) => { let b = {}; try { b = JSON.parse(rec.body || '{}'); } catch (e) { b = {}; } return b.p_funder ? ERRO_RPC('forbidden') : ok(k, rec); };
      await p.focus('#sel-fundo'); await p.selectOption('#sel-fundo', FB.id);
      await p.waitForFunction(() => document.querySelector('.painel') && document.querySelector('.painel').getAttribute('aria-busy') !== 'true', null, { timeout: 8000 }); await d.pronto();
      const val = await p.locator('#sel-fundo').inputValue(); const sub = await p.locator('.page-sub').innerText();
      check('P13 V-04: forbidden com fundo guardado e retry sem filtro: o select volta a "Todos os fundos" e o subtítulo concorda', val === '' && /Todos os fundos/.test(sub) && await d.hash() === '#/painel', [val, sub, await d.hash()]);
      await d.close();
    }
  });

  // ===== P11: desempenho medido =====
  await section('P11: desempenho (JS gzip, CLS, tarefa longa com 50 linhas, tempo até os cartões com CPU 4x e rede 4G simulada)', async () => {
    const d = await open({ modelo: M.cinquenta, w: 1280 }); const p = d.page;
    await p.addInitScript(() => {
      window.__cls = 0; window.__clsTotal = 0; window.__long = []; window.__tShell = null;
      /* o CLS "do painel" conta só depois que a casca existe; o salto do spinner inicial do index.html (margem do spinner da Parte 1) fica no total */
      new MutationObserver(() => { if (window.__tShell === null && document.querySelector('.shell')) window.__tShell = performance.now(); }).observe(document, { childList: true, subtree: true });
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__clsTotal += e.value; if (window.__tShell !== null && e.startTime >= window.__tShell) window.__cls += e.value; } }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* sem CLS */ }
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* sem longtask */ }
    });
    const cdp = await d.ctx.newCDPSession(p);
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await d.go('#/painel'); await p.waitForSelector('#invest dl.kpis .kpi-valor', { timeout: 20000 });
    const ate = Date.now() - t0;
    await p.waitForTimeout(600);
    const m = await p.evaluate(() => ({ cls: window.__cls, total: window.__clsTotal, long: window.__long.slice(), linhas: document.querySelectorAll('table.tbl-pos tbody tr').length }));
    lines.push(`  info  tempo até os cartões do resumo visíveis (CPU 4x, latência 150 ms, 1,6 Mbit/s, servidor local): ${ate} ms; CLS do painel (depois da casca) ${m.cls.toFixed(4)}, total da página ${m.total.toFixed(4)} (o salto restante é do spinner inicial do index.html); tarefas longas: ${JSON.stringify(m.long)}`);
    check('P11 cartões do resumo visíveis em até 2 s (CPU 4x, rede 4G simulada; hipótese da ficha)', ate <= 2000, ate);
    check('P11 CLS entre o esqueleto e o conteúdo (hipótese: 0)', m.cls === 0, m.cls);
    check('P11 50 linhas renderizadas sem tarefa longa acima de 100 ms', m.linhas === 50 && m.long.every((x) => x <= 100), m);
    await d.close();
    // JS total gzip
    const e = await open({ modelo: M.um }); await e.irPainel();
    const files = [...new Map((await Promise.all(e.js)).filter(Boolean)).entries()];
    const gz = files.reduce((a, [, b]) => a + zlib.gzipSync(b).length, 0);
    const porArq = files.map(([u, b]) => [new URL(u).pathname, zlib.gzipSync(b).length]).sort((a, b) => b[1] - a[1]);
    lines.push(`  info  JS carregado até o painel (gzip): ${(gz / 1024).toFixed(1)} KB de 200 KB; maiores: ${porArq.slice(0, 3).map((x) => x[0] + ' ' + (x[1] / 1024).toFixed(1)).join(', ')}`);
    check('P11 JS total dentro do orçamento (200 KB gzip)', gz < 200 * 1024, gz);
    await e.close();
  });

  // ===== P12: versão de cache e pré-carga =====
  await section('P12: ?v= único em todo import, index.html pré-carrega todos os módulos novos', async () => {
    const jsDir = path.join(ROOT, 'js');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    const arquivos = walk(jsDir).filter((f) => f.endsWith('.js') && !f.endsWith('config.js'));
    const importsSemV = []; const versoes = new Set();
    for (const f of arquivos) for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s+'(\.[^']+\.js)(\?v=[^']*)?'/g)) { if (!m[2]) importsSemV.push(path.basename(f) + ' -> ' + m[1]); else versoes.add(m[2]); }
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    for (const m of html.matchAll(/\?v=([0-9a-z]+)/g)) versoes.add('?v=' + m[1]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const faltam = arquivos.map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).filter((f) => f !== 'js/config.js' && !preload.includes(f));
    check(`P12 todo import e todo recurso do index.html com o mesmo ?v= (${V}), nenhum import sem ?v=`, importsSemV.length === 0 && versoes.size === 1 && [...versoes][0] === '?v=' + V, [importsSemV, [...versoes]]);
    check('P12 index.html pré-carrega todos os módulos (inclui casca, painel, painel-partes, saida-ui, textos-painel e painel-fmt)', faltam.length === 0, faltam);
  });

  await browser.close(); srv.close();
  console.info(lines.join('\n'));
  const externas = strayAll.filter((u) => !u.includes(SB_HOST));
  console.info(`\nrequisições externas: ${externas.length}${externas.length ? ' ' + JSON.stringify(externas.slice(0, 3)) : ''}`);
  console.info(`\nCapturas por largura: ${SHOTS}`);
  console.info(`\n${fail ? `${pass} passaram, ${fail} FALHARAM` : `${pass} de ${pass} passaram`}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
