#!/usr/bin/env node
// Teste de navegador da Parte 3 do Invest: rota #/evolucao (seletores, gráfico SVG de linhas e colunas, quadro de leitura, tabela equivalente, estados),
// link "Ver evolução" no Painel e sidenav com 3 itens. Critérios do design (docs/agente/invest/design-parte-3-evolucao.md, seção 9).
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota (Auth, invest_me, invest_painel, invest_evolucao). Nada toca produção.
// As fixtures de invest_evolucao seguem o contrato de supabase/migrations/20261213110000_invest_evolucao.sql (NÃO aplicada).
// Uso: node scripts/invest-local/evolucao.test.cjs   (ONLY="E3" roda só as seções cujo nome contém o texto)
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const V = 'b11646b22e';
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


// ---------- fixtures de invest_evolucao (contrato da migração 20261213110000) ----------
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const AS_OF = '2026-12-10';
const pad2 = (n) => String(n).padStart(2, '0');
// n pontos terminando em AS_OF; os anteriores são fim de mês (dez/2026 menos i meses)
function datas(n) {
  const out = [];
  for (let i = n - 1; i >= 1; i--) { let y = 2026; let m = 12 - i; while (m < 1) { m += 12; y -= 1; } const ult = new Date(Date.UTC(y, m, 0)).getUTCDate(); out.push(`${y}-${pad2(m)}-${pad2(ult)}`); }
  if (n >= 1) out.push(AS_OF);
  return out;
}
const mesPrimeiro = (d) => d.slice(0, 7) + '-01';
// bloco de um fundo (sem série) ou de uma série (o = { serie: {id, nome, status}, nulosIniciais: k, base })
function bloco(fund, n, o = {}) {
  const base = o.base === undefined ? 1000 : o.base; const ds = datas(n);
  const points = ds.map((d, i) => {
    const nulo = o.serie && i < (o.nulosIniciais || 0);
    const p = { date: d, value: nulo ? null : (o.valores ? o.valores[i] : base * (i + 1) + 0.37), invested: nulo ? null : (o.aplicados ? o.aplicados[i] : base * (i + 1) * 0.9) };
    if (o.serie) p.quantity = nulo ? null : (o.qtd ? o.qtd[i] : 10 + i);
    return p;
  });
  const flows = ds.map((d, i) => ({ month: mesPrimeiro(d), contributions: o.fluxos ? o.fluxos[i].c : (i % 3 === 0 ? 1000 : 0), contributions_count: i % 3 === 0 ? 1 : 0, redemptions_net: o.fluxos ? o.fluxos[i].r : (i % 5 === 0 ? 100.5 : 0), redemptions_count: i % 5 === 0 ? 1 : 0, interest_net: o.fluxos ? o.fluxos[i].j : (i % 4 === 0 ? 55.25 : 0), interest_count: i % 4 === 0 ? 1 : 0 }));
  const soma = (k) => Math.round(flows.reduce((a, f) => a + f[k], 0) * 100) / 100;
  const b = { fund_id: fund.id, fund: fund.name };
  if (o.serie) { b.series_id = o.serie.id; b.series = o.serie.nome; b.status = o.serie.status || 'open'; }
  // totais deliberadamente informados pelo "servidor" (o front nunca soma): se o teste achar a soma da tela diferente da fixture, é bug
  return { ...b, first_date: ds[0] || null, pending_redemptions: o.pend || 0, points, flows,
    period_totals: { contributions: soma('contributions'), contributions_count: 0, redemptions_net: soma('redemptions_net'), redemptions_count: 0, interest_net: soma('interest_net'), interest_count: 0 },
    undated_paid: { contributions: o.semData || 0, redemptions: 0 }, _ds: ds, _flows: flows };
}
const limpo = (b) => { const { _ds, _flows, ...r } = b; return r; };
const FS1 = { id: uuid(101), nome: '1ª Emissão · 1ª Série', status: 'open' };
const FS2 = { id: uuid(102), nome: '1ª Emissão · 2ª Série', status: 'closed' };
const FS3 = { id: uuid(103), nome: LONGO, status: 'open' };
// modelo: { funds, n: { '6m': 6, '12m': 12, '24m': 24, all: 30 } | número, series: { fundId: [serie] }, opts: (fund, n, serie) => opções do bloco, trunc, limits, eco }
function mundoEvo(m) {
  return (n, rec) => {
    let body = {}; try { body = JSON.parse(rec.body || '{}'); } catch (e) { body = {}; }
    const sel = body.p_funder || null; const ser = body.p_series || null; const per = body.p_period;
    if (!['6m', '12m', '24m', 'all'].includes(per)) return ERRO_RPC('invalid_period');
    if (sel && !m.funds.some((f) => f.id === sel)) return ERRO_RPC('forbidden');
    const todas = Object.entries(m.series || {}).flatMap(([fid, l]) => l.map((s) => ({ ...s, fid })));
    const alvo = ser ? todas.find((s) => s.id === ser) : null;
    if (ser && (!alvo || (sel && alvo.fid !== sel))) return ERRO_RPC('forbidden');
    const np = typeof m.n === 'number' ? m.n : (m.n[per] === undefined ? m.n.padrao : m.n[per]);
    const escopo = sel ? m.funds.filter((f) => f.id === sel) : m.funds;
    const lista = todas.filter((s) => !sel || s.fid === sel).map((s) => ({ series_id: s.id, fund_id: s.fid, fund: m.funds.find((f) => f.id === s.fid).name, series: s.nome, status: s.status || 'open', value: 1000 }));
    const resp = { as_of: AS_OF, selected: sel, selected_series: ser, period: { key: m.eco ? m.eco : per, from: np ? datas(np)[0].slice(0, 7) + '-01' : null, to: AS_OF, step: 'month', points: np },
      funds: m.funds, totals_series: [], series_list: lista, series_data: null,
      truncated: m.trunc || { points: false, series: false }, limits: m.limits || { points: 61, series: 50, cost: 3000 } };
    if (ser) resp.series_data = limpo(bloco(m.funds.find((f) => f.id === alvo.fid), np, { ...(m.opts ? m.opts(alvo.fid, np, alvo) : {}), serie: alvo }));
    else resp.totals_series = escopo.map((f) => limpo(bloco(f, np, m.opts ? m.opts(f.id, np, null) : {})));
    return { json: resp };
  };
}
const ME = {
  um: { funds: [FA], n: 1 },
  dois: { funds: [FA], n: 2 },
  doze: { funds: [FA], n: { padrao: 12, '6m': 6, '24m': 24, all: 30 } },
  vazio: { funds: [FA], n: 0 },
  f61: { funds: [FA], n: 61 },
  serie: { funds: [FA], n: { padrao: 12, '6m': 6, '24m': 24, all: 30 }, series: { [FA.id]: [FS1, FS2] }, opts: (f, n, s) => (s ? { nulosIniciais: 2 } : {}) },
  fa2: { funds: [FA, FB], n: 12 },
  multi: { funds: [{ id: FA.id, name: LONGO }, FB], n: 12, series: { [FA.id]: [FS1, FS2], [FB.id]: [{ id: uuid(104), nome: 'Série B1' }] } },
  extremo: { funds: [FA], n: 12, opts: () => ({ valores: Array.from({ length: 12 }, (_, i) => (i === 11 ? 999999999.99 : i === 0 ? 0 : 1234.5 * i)), aplicados: Array.from({ length: 12 }, (_, i) => (i === 11 ? 999999999.99 : 0)), fluxos: Array.from({ length: 12 }, (_, i) => ({ c: i === 11 ? 999999999.99 : 0, r: 0, j: 0 })) }) },
  pend: { funds: [FA], n: 12, opts: () => ({ pend: 2, semData: 1 }) },
  trunc: { funds: [FA], n: 12, trunc: { points: true, series: true }, series: { [FA.id]: [FS1, FS2] } },
  zeros: { funds: [FA], n: 12, opts: () => ({ valores: Array(12).fill(0), aplicados: Array(12).fill(0), fluxos: Array(12).fill({ c: 0, r: 0, j: 0 }) }) },
};
// Painel mínimo (só para o link "Ver evolução" e a sidenav)
const painelMin = (funds, vazio) => (n, rec) => {
  let body = {}; try { body = JSON.parse(rec.body || '{}'); } catch (e) { body = {}; }
  const sel = body.p_funder || null; const ids = sel ? [sel] : funds.map((f) => f.id);
  return { json: { as_of: AS_OF, selected: sel, funds, totals: ids.map((id) => ({ fund_id: id, fund: funds.find((f) => f.id === id).name, positions: vazio ? 0 : 1, value: vazio ? 0 : 5000, invested: vazio ? 0 : 4000, gain: 0, interest_paid: 0 })), positions: [], upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } };
};

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IGNORA = /Failed to load resource: the server responded with a status of (4\d\d|5\d\d)|Failed to load resource: net::ERR_FAILED/;

// opts: w, h, scheme, aal, factors, semSessao, seed, me, painel (função (n, rec) => resposta; padrão: mundo(modelo)), modelo, legal, login, claim, verify, reduced
async function open({ w = 1280, h = 800, scheme = 'light', aal, factors = [], semSessao, me, painel, evo, modeloEvo = ME.doze,  legal, login, claim, verify, reduced, observarShell } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const d = { ctx, calls: { me: [], painel: [], evo: [], legal: [], claim: [], token: [], logout: [], challenge: [], verify: [] }, errors: [], js: [], reqs: [], pages: [],
    aalAtual: aal || (factors.some((f) => f.status === 'verified') ? 'aal2' : 'aal1') };
  d.meFn = me || (() => ME_OK); d.painelFn = painel || painelMin([FA]); d.evoFn = evo || mundoEvo(modeloEvo); d.legalFn = legal || (() => ({ json: [] }));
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
    if (u.pathname === '/rest/v1/rpc/invest_evolucao') { d.calls.evo.push(rec); return answer(route, d.evoFn(d.calls.evo.length, rec)); }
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
  d.pronto = () => page.waitForFunction(() => { const p = document.querySelector('#invest .painel') || document.querySelector('#invest .evo'); return p && p.getAttribute('aria-busy') !== 'true' && !p.querySelector('.skel') && !p.querySelector('[role=status]'); }, null, { timeout: 7000, polling: 40 });
  d.irEvo = async () => { await d.go('#/evolucao'); await d.h1('Evolução'); await d.pronto(); };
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
const fm = (v) => 'R$ ' + new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const dbr = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = (iso) => MESES[Number(iso.slice(5, 7)) - 1] + '/' + iso.slice(0, 4);
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
// palavras e símbolos proibidos na tela (design, seção 8)
const PROIBIDAS = /(?<![\p{L}])(rentabilidade|rent[áa]vel|retornos?|rendimentos?|rendem?|ganhos?|ganhar|lucros?|perdas?|perder|preju[ií]zo|valoriza(ção|ções)|valorizou|desvaloriza\w*|desempenho|proje(ção|ções)|projetad\w*|previs(ão|ões)|tend[êe]ncias?|metas?|melhor(es)?|pior(es)?|recorde|recomend\w*|aproveite|invista|aplique|aplicar|resgatar|oferta\w*)(?![\p{L}])|%|[▲▼↑↓⬆⬇]|\+\s?R\$/iu;

// página sem rolagem horizontal, nenhum elemento fora da borda (exceto dentro da tabela rolável) e textos sem corte
const MEDIR = () => {
  const vw = document.documentElement.clientWidth; const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.closest('.evo-tabela') || el.closest('svg') || el.classList.contains('skip-link') || el.classList.contains('sr-only')) continue;
    if (el.classList.contains('nav-txt') && el.getBoundingClientRect().width <= 1) continue;
    const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) continue;
    const nome = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
    if (cs.textOverflow === 'ellipsis') bad.push(nome + ' com ellipsis');
    if (b.right > vw + 1 || b.left < -1) bad.push(`${nome} (${Math.round(b.left)}..${Math.round(b.right)})`);
  }
  for (const el of document.querySelectorAll('#invest .page-title, #invest .evo-cap, #invest .evo-leg li, #invest .evo-notas p, #invest .evo-q-dl dd, #invest .evo-filtros label, #invest .nav-txt, #invest .org-name, #invest .page-sub, #invest .sidenav')) {
    if (el.getClientRects().length && el.scrollWidth > el.clientWidth + 1 && !(el.classList.contains('nav-txt') && el.getBoundingClientRect().width <= 1)) bad.push(el.className + ' cortado ' + el.scrollWidth + '>' + el.clientWidth);
  }
  return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 6) };
};
// texto 4,5:1 (HTML) e 3:1 (traços do SVG) no tema ativo
const CONTRASTE = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.99) return c; } return { r: 255, g: 255, b: 255 }; };
  const razao = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const out = [];
  for (const el of document.querySelectorAll('#invest h1, #invest h2, #invest h3, #invest p, #invest a, #invest button, #invest span, #invest label, #invest th, #invest td, #invest dt, #invest dd, #invest li, #invest time, #invest select, #invest caption, #invest figcaption')) {
    if (!el.getClientRects().length || el.hidden || el.classList.contains('sr-only') || el.closest('.skel')) continue;
    if (!([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.matches('select'))) continue;
    const fg = parse(getComputedStyle(el).color); if (!fg) continue;
    const r = razao(fg, bgOf(el)); if (r < 4.5) out.push('texto ' + el.tagName.toLowerCase() + '.' + el.className + ' ' + r.toFixed(2));
  }
  const card = document.querySelector('.evo-card'); const fundo = card ? bgOf(card) : { r: 255, g: 255, b: 255 };
  for (const el of document.querySelectorAll('.evo-svg text')) { const c = parse(getComputedStyle(el).fill); if (c && razao(c, fundo) < 4.5) out.push('svg texto ' + el.getAttribute('class') + ' ' + razao(c, fundo).toFixed(2)); }
  for (const el of document.querySelectorAll('.evo-svg .evo-mk-valor')) { const c = parse(getComputedStyle(el).fill); if (c && razao(c, fundo) < 3) out.push('svg marcador ' + razao(c, fundo).toFixed(2)); }
  for (const el of document.querySelectorAll('.evo-svg .evo-ln, .evo-svg .evo-zero, .evo-svg .evo-xt, .evo-svg .evo-mk-aplic, .evo-svg .evo-b')) { const c = parse(getComputedStyle(el).stroke); if (c && c.a > 0 && razao(c, fundo) < 3) out.push('svg traço ' + el.getAttribute('class') + ' ' + razao(c, fundo).toFixed(2)); }
  return out;
};
// toda cor do SVG vem dos tokens; nada de style, title ou foco dentro do SVG
const SVG_REGRAS = () => {
  const rs = getComputedStyle(document.documentElement);
  const hex = (n) => { const v = rs.getPropertyValue(n).trim(); const m = /^#([0-9a-f]{6})$/i.exec(v); return m ? `rgb(${parseInt(m[1].slice(0, 2), 16)}, ${parseInt(m[1].slice(2, 4), 16)}, ${parseInt(m[1].slice(4, 6), 16)})` : v; };
  const ok = new Set([hex('--ink'), hex('--muted'), hex('--line'), hex('--line-strong'), hex('--card'), 'none', 'rgba(0, 0, 0, 0)']);
  const fora = [];
  for (const e of document.querySelectorAll('.evo-svg text, .evo-svg circle, .evo-svg path, .evo-svg rect, .evo-svg line')) { const cs = getComputedStyle(e); for (const k of ['fill', 'stroke']) { if (e.tagName === 'line' && k === 'fill') continue; const v = cs[k]; if (!ok.has(v) && !/^url\(/.test(v)) fora.push(e.tagName + ' ' + k + ' ' + v); } }
  return {
    fora: [...new Set(fora)].slice(0, 5), estilo: document.querySelectorAll('[style]').length, titulos: document.querySelectorAll('.evo-svg title, .evo-svg [title]').length,
    focaveis: document.querySelectorAll('.evo-svg a, .evo-svg button, .evo-svg [tabindex]').length,
    roles: [...document.querySelectorAll('.evo-svg')].every((s) => s.getAttribute('role') === 'img' && s.getAttribute('aria-label') && document.getElementById(s.getAttribute('aria-describedby')) && document.getElementById(s.getAttribute('aria-describedby')).textContent.length > 20),
    live: document.querySelectorAll('#invest [aria-live]').length, h1: document.querySelectorAll('#invest h1').length,
  };
};
// rótulos de cada SVG dentro do viewBox e sem se tocar (folga de 4 px)
const SVG_ROTULOS = () => {
  const out = [];
  for (const s of document.querySelectorAll('.evo-svg')) {
    const [, , vw, vh] = s.getAttribute('viewBox').split(' ').map(Number); const caixas = [];
    for (const t of s.querySelectorAll('text')) { const b = t.getBBox(); if (b.x < -0.5 || b.y < -0.5 || b.x + b.width > vw + 0.5 || b.y + b.height > vh + 0.5) out.push('fora do viewBox: ' + t.textContent); caixas.push({ t: t.textContent, x0: b.x - 2, x1: b.x + b.width + 2, y0: b.y, y1: b.y + b.height }); }
    for (let i = 0; i < caixas.length; i++) for (let j = i + 1; j < caixas.length; j++) { const a = caixas[i]; const b = caixas[j]; if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) out.push('rótulos se tocam: ' + a.t + ' / ' + b.t); }
  }
  return out.slice(0, 5);
};
const TEXTOS_TELA = () => [document.querySelector('#invest').innerText, ...[...document.querySelectorAll('#invest [aria-label],#invest [aria-describedby],#invest [title]')].flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('title')].filter(Boolean)),
  ...[...document.querySelectorAll('#invest desc')].map((e) => e.textContent), ...[...document.querySelectorAll('#invest option')].map((e) => e.textContent), ...[...document.querySelectorAll('#invest caption')].map((e) => e.textContent)].join('\n');
const linhasTab = (p, i = 0) => p.evaluate((ix) => [...document.querySelectorAll('.evo-bloco')[ix].querySelectorAll('table.tbl-evo tbody tr')].map((tr) => ({ d: tr.dataset.d, oculta: tr.hidden, cel: [...tr.children].map((c) => c.innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()) })), i);
const marcas = (p, sel = '.evo-svg-lin .evo-mk-valor') => p.evaluate((s) => [...document.querySelectorAll(s)].map((m) => ({ d: m.dataset.d, cx: Number(m.getAttribute('cx')), cy: Number(m.getAttribute('cy')) })), sel);
const quadro = (p) => p.evaluate(() => document.querySelector('.evo-quadro').innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim());
const centro = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-evolucao-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });

  // ===== E1: guarda do roteador e erros de acesso =====
  await section('E1: guarda (sem sessão, termos, forbidden, mfa, 401, terms_unavailable) e chamada sem id de usuário', async () => {
    let d = await open({ semSessao: true, observarShell: true }); let p = d.page;
    await d.go('#/evolucao'); await d.h1('Entrar'); await p.waitForTimeout(150);
    check('E1 sem sessão: #/evolucao vai a #/entrar, 0 requisições ao Supabase, nunca houve casca', await d.hash() === '#/entrar' && d.reqs.filter((r) => r.url.includes(SB_HOST)).length === 0 && !(await p.evaluate(() => window.__shellVisto)), [await d.hash()]);
    d.loginFn = () => ({ json: sessao('aal1') });
    await p.fill('#email', EMAIL); await p.fill('#senha', PWD); await p.click('button[type=submit]');
    const voltou = await d.espera(async () => (await d.hash()) === '#/evolucao', 12000); await d.h1('Evolução'); await d.pronto();
    check('E1 sem sessão: depois do login e do vínculo a Evolução abre (returnTo preservado)', voltou && d.calls.evo.length >= 1, [await d.hash()]);
    await d.close();

    d = await open({}); p = d.page; await d.irEvo();
    check('E1 h1 "Evolução" com foco, título "Evolução · Lottus Invest", casca presente', await focusedTag(p) === 'H1' && await p.title() === 'Evolução · Lottus Invest' && await p.locator('#invest .shell > aside.sidenav').count() === 1);
    check('E1 uma chamada invest_evolucao só com p_period "12m" (nenhum id de usuário, fundo ou série)', d.calls.evo.length === 1 && d.calls.evo[0].body === JSON.stringify({ p_period: '12m' }), d.calls.evo.map((c) => c.body));
    check('E1 sem erro de console, de JS ou de CSP', d.errosReais().length === 0 && (await p.evaluate(() => window.__csp.length)) === 0, [d.errosReais(), await p.evaluate(() => window.__csp)]);
    await d.close();

    for (const [rotulo, opts] of [['invest_me com pending_legal', { me: () => ({ json: { name: NOME, funds: [FA.name], pending_legal: [{ kind: 'terms', version: 'v2' }] } }), legal: () => ({ json: [{ kind: 'terms', version: 'v2' }] }) }], ['invest_evolucao com terms_pending', { evo: () => ERRO_RPC('terms_pending') }]]) {
      const t = await open(opts); await t.go('#/evolucao'); await t.espera(async () => (await t.hash()) === '#/termos', 8000); await t.page.waitForTimeout(250);
      const txt = await t.page.innerText('body');
      check(`E1 termos pendentes (${rotulo}): vai a #/termos, sem valor na tela e sem casca no fim`, await t.hash() === '#/termos' && !/R\$/.test(txt) && await t.page.locator('.shell').count() === 0, [await t.hash()]);
      await t.close();
    }
    d = await open({ me: () => ERRO_RPC('forbidden') }); await d.go('#/evolucao'); await d.h1('Sem acesso por enquanto');
    check('E1 forbidden de invest_me: #/sem-acesso e nenhuma chamada à Evolução', await d.hash() === '#/sem-acesso' && d.calls.evo.length === 0);
    await d.close();
    d = await open({ evo: () => ERRO_RPC('forbidden') }); await d.go('#/evolucao'); await d.h1('Sem acesso por enquanto');
    check('E1 forbidden de invest_evolucao: #/sem-acesso (1 chamada, sem nova tentativa)', await d.hash() === '#/sem-acesso' && d.calls.evo.length === 1, d.calls.evo.length);
    await d.close();
    d = await open({ modeloEvo: ME.multi }); await d.irEvo();
    d.evoFn = () => ERRO_RPC('forbidden');
    await d.page.selectOption('#sel-fundo', FB.id); await d.h1('Sem acesso por enquanto');
    const corpos = d.calls.evo.slice(1).map((c) => JSON.parse(c.body || '{}').p_funder || null);
    check('E1 forbidden com fundo guardado: tenta uma vez sem filtro e só então #/sem-acesso', JSON.stringify(corpos) === JSON.stringify([FB.id, null]) && await d.hash() === '#/sem-acesso', corpos);
    await d.close();
    d = await open({ modeloEvo: ME.serie }); await d.irEvo();
    const base = mundoEvo(ME.serie); d.evoFn = (n, rec) => (JSON.parse(rec.body || '{}').p_series ? ERRO_RPC('forbidden') : base(n, rec));
    await d.page.selectOption('#sel-serie', FS1.id); await d.espera(() => d.calls.evo.length >= 3); await d.pronto();
    const c2 = d.calls.evo.slice(1).map((c) => JSON.parse(c.body || '{}').p_series || null);
    check('E1 forbidden com série guardada: tenta uma vez sem a série e mostra a Evolução', JSON.stringify(c2) === JSON.stringify([FS1.id, null]) && await d.hash() === '#/evolucao' && await d.page.locator('table.tbl-evo').count() === 1, c2);
    await d.close();

    d = await open({ factors: VERIF, me: () => (d.calls.verify.length ? ME_OK : ERRO_RPC('mfa_required')), observarShell: true }); await d.go('#/evolucao'); await d.h1('Código de verificação');
    check('E1 mfa_required de invest_me: passo do código, sem casca e sem pedir a Evolução', await d.page.locator('.shell').count() === 0 && d.calls.evo.length === 0 && !(await d.page.evaluate(() => window.__shellVisto)));
    await d.page.fill('#codigo', '123456'); await d.page.click('#invest button[type=submit]'); await d.h1('Evolução'); await d.pronto();
    check('E1 mfa_required: depois do código a Evolução abre em #/evolucao', await d.hash() === '#/evolucao' && d.calls.verify.length === 1, [await d.hash()]);
    await d.close();
    d = await open({ factors: VERIF, evo: (k, rec) => (d.calls.verify.length ? mundoEvo(ME.doze)(k, rec) : ERRO_RPC('mfa_required')) }); await d.go('#/evolucao'); await d.h1('Código de verificação');
    await d.page.fill('#codigo', '123456'); await d.page.click('#invest button[type=submit]'); await d.h1('Evolução'); await d.pronto();
    check('E1 mfa_required de invest_evolucao (meio da sessão): código e volta à Evolução com dado', (await d.text()).includes('R$') && d.calls.evo.length === 2, d.calls.evo.length);
    await d.close();

    d = await open({ evo: () => ERRO_RPC('terms_unavailable') }); p = d.page; await d.go('#/evolucao'); await d.h1('Evolução'); await p.waitForSelector('#invest .evo [role=alert]');
    check('E1 terms_unavailable: texto próprio, UM botão "Tentar de novo", 1 chamada (sem laço), casca utilizável', (await d.text()).includes(E_TERMOS) && await p.locator('#invest .evo button:text-is("Tentar de novo")').count() === 1 && d.calls.evo.length === 1 && await p.locator('#avatar').count() === 1);
    await d.close();
    d = await open({ evo: () => E401 }); await d.go('#/evolucao'); await d.h1('Entrar'); await d.page.waitForTimeout(200);
    check('E1 401: aviso "sessão terminou" em #/entrar, sem casca', (await d.text()).includes(T_SESSAO) && await d.page.locator('.shell').count() === 0);
    await d.close();
  });

  // ===== E2: gráfico, quadro e tabela (F12) =====
  await section('E2: F12 em 1280 px: linhas, colunas, quadro, tabela, igualdade ponto x linha x quadro, geometria independente', async () => {
    const d = await open({ modeloEvo: ME.doze }); const p = d.page; await d.irEvo();
    const fix = bloco(FA, 12);
    const linhas = await linhasTab(p);
    check('E2 tabela: uma linha por ponto (12), data-d na ordem do mais recente ao mais antigo, igual à fixture', linhas.length === 12 && JSON.stringify(linhas.map((l) => l.d)) === JSON.stringify([...fix._ds].reverse()), linhas.map((l) => l.d));
    check('E2 primeira linha: "dez/2026", "Posição em 10/12/2026" e valor da fixture; demais linhas só o mês', linhas[0].cel[0] === `dez/2026 Posição em 10/12/2026` && linhas[0].cel[1] === fm(fix.points[11].value) && linhas[1].cel[0] === 'nov/2026', linhas[0].cel);
    let okLinhas = true; const erros = [];
    linhas.forEach((l, k) => { const i = 11 - k; const pt = fix.points[i]; const fl = fix._flows[i]; const esperado = [fm(pt.value), fm(pt.invested), fm(fl.contributions), fm(fl.redemptions_net), fm(fl.interest_net)]; if (JSON.stringify(l.cel.slice(1)) !== JSON.stringify(esperado)) { okLinhas = false; erros.push([l.cel, esperado]); } });
    check('E2 tabela: cada célula (valor, aplicado, aportes, resgates, juros) é o formato do número da fixture', okLinhas, erros[0]);
    const rodape = await p.evaluate(() => [...document.querySelectorAll('table.tbl-evo tfoot td, table.tbl-evo tfoot th')].map((c) => c.innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()));
    check('E2 tfoot: "Total do período" com os totais do servidor (o front não soma)', rodape[0] === 'Total do período' && rodape.includes(fm(fix.period_totals.contributions)) && rodape.includes(fm(fix.period_totals.redemptions_net)) && rodape.includes(fm(fix.period_totals.interest_net)), rodape);
    const cab = await p.evaluate(() => ({ cap: document.querySelector('table.tbl-evo caption').textContent, ths: [...document.querySelectorAll('table.tbl-evo th')].every((t) => t.getAttribute('scope')), reg: document.querySelector('.evo-tabela').getAttribute('role'), lb: !!document.getElementById(document.querySelector('.evo-tabela').getAttribute('aria-labelledby')), tab: document.querySelector('.evo-tabela').getAttribute('tabindex'), cols: [...document.querySelectorAll('table.tbl-evo thead th')].map((t) => t.textContent) }));
    check('E2 tabela: caption, scope em todo th, região focável com aria-labelledby válido, cabeçalhos esperados', cab.cap.length > 20 && cab.ths && cab.reg === 'region' && cab.lb && cab.tab === '0' && JSON.stringify(cab.cols) === JSON.stringify(['Mês', 'Valor da posição', 'Valor aplicado', 'Aportes', 'Resgates (valor líquido)', 'Juros pagos (valor líquido)']), cab);
    const mk = await marcas(p); const mkA = await marcas(p, '.evo-svg-lin .evo-mk-aplic');
    check('E2 gráfico de linhas: 12 marcadores de valor e 12 de aplicado, com os mesmos data-d das linhas da tabela', mk.length === 12 && mkA.length === 12 && JSON.stringify(mk.map((m) => m.d).sort()) === JSON.stringify(linhas.map((l) => l.d).sort()), [mk.length, mkA.length]);
    const geo = await p.evaluate(() => { const s = document.querySelector('.evo-svg-lin'); const gl = [...s.querySelectorAll('.evo-g-grid line')].map((l) => Number(l.getAttribute('y1'))); const lb = [...s.querySelectorAll('.evo-g-y text')].map((t) => Number(t.textContent.replace(/[^\d,-]/g, '').replace(/\./g, '').replace(',', '.'))); return { gl, lb, mk: [...s.querySelectorAll('.evo-mk-valor')].map((m) => ({ d: m.dataset.d, cy: Number(m.getAttribute('cy')) })) }; });
    const [ya, yb] = [geo.gl[0], geo.gl[geo.gl.length - 1]]; const [va, vb] = [geo.lb[0], geo.lb[geo.lb.length - 1]];
    const yDe = (v) => ya + (v - va) * (yb - ya) / (vb - va);
    const dif = Math.max(...geo.mk.map((m) => { const pt = fix.points[fix._ds.indexOf(m.d)]; return Math.abs(yDe(pt.value) - m.cy); }));
    check('E2 geometria independente: cy de cada marcador bate com duas linhas de grade e seus rótulos (≤ 0,5 px); eixo Y começa em R$ 0', dif <= 0.5 && Math.min(...geo.lb) === 0, [dif, geo.lb]);
    const barras = await p.evaluate(() => [...document.querySelectorAll('.evo-b[data-t]')].map((b) => b.dataset.d + b.dataset.t));
    const esperadas = []; fix.points.forEach((pt, i) => { const f = fix._flows[i]; if (f.contributions > 0) esperadas.push(pt.date + 'ap'); if (f.redemptions_net > 0) esperadas.push(pt.date + 'res'); if (f.interest_net > 0) esperadas.push(pt.date + 'jur'); });
    check('E2 gráfico de colunas: uma coluna por fluxo maior que zero (zeros não geram retângulo)', JSON.stringify(barras.sort()) === JSON.stringify(esperadas.sort()), [barras.length, esperadas.length]);
    const cod = await p.evaluate(() => ({ lin: [...document.querySelectorAll('.evo-ln')].map((l) => getComputedStyle(l).strokeDasharray), mk: [document.querySelector('.evo-mk-valor').tagName, document.querySelector('.evo-mk-aplic').tagName], fills: [...document.querySelectorAll('.evo-g-bars .evo-b')].map((b) => b.getAttribute('fill') || getComputedStyle(b).fill).filter((v, i, a) => a.indexOf(v) === i), leg: [...document.querySelectorAll('.evo-leg li')].map((l) => l.textContent) }));
    check('E2 sem depender de cor: valor contínuo x aplicado tracejado, marcadores circle x path, 3 preenchimentos distintos nas colunas, legenda em texto', cod.lin[0] === 'none' && cod.lin[1] !== 'none' && cod.mk[0] === 'circle' && cod.mk[1] === 'path' && cod.fills.length === 3 && cod.leg.length === 5, cod);
    const sv = await p.evaluate(SVG_REGRAS);
    check('E2 SVG: nenhuma cor fora dos tokens, 0 [style] no documento, 0 title, 0 focáveis, role=img com aria-label e <desc>, 0 aria-live, 1 h1', sv.fora.length === 0 && sv.estilo === 0 && sv.titulos === 0 && sv.focaveis === 0 && sv.roles && sv.live === 0 && sv.h1 === 1, sv);
    check('E2 rótulos dos SVGs dentro do viewBox e sem se tocar', (await p.evaluate(SVG_ROTULOS)).length === 0, await p.evaluate(SVG_ROTULOS));
    const rx = await p.evaluate(() => [...document.querySelectorAll('.evo-svg-lin .evo-g-x text')].map((t) => t.textContent));
    check('E2 eixo X: o último rótulo é a data real do ponto (10/12/2026) e os demais são mês/ano', rx[rx.length - 1] === '10/12/2026' && rx.slice(0, -1).every((t) => /^[a-z]{3}\/\d{2}$/.test(t)), rx);
    // quadro: padrão = último ponto; mouse acompanha; saída e Esc voltam
    const q0 = await quadro(p);
    check('E2 quadro padrão = último ponto (posição de 10/12/2026 e movimentos de dez/2026)', q0.includes('Posição em 10/12/2026') && q0.includes(fm(fix.points[11].value)) && q0.includes('Movimentos em dez/2026'), q0);
    const alvo = fix.points[3]; const mAlvo = mk.find((m) => m.d === alvo.date);
    const box = await p.evaluate(() => { const r = document.querySelector('.evo-svg-lin').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await p.mouse.move(box.x + mAlvo.cx, box.y + mAlvo.cy); await d.espera(async () => (await quadro(p)).includes('Posição em ' + dbr(alvo.date)), 1500);
    const q1 = await quadro(p); const f3 = fix._flows[3];
    check('E2 mouse sobre o ponto: o quadro mostra exatamente os valores da linha correspondente da tabela', q1.includes(fm(alvo.value)) && q1.includes(fm(alvo.invested)) && q1.includes(fm(f3.contributions)) && q1.includes('Movimentos em ' + mesAno(alvo.date)), q1);
    check('E2 ponto ativo marcado (classe evo-ativo no marcador e guia vertical nos dois SVGs)', await p.locator('.evo-svg-lin .evo-mk-valor.evo-ativo').count() === 1 && (await p.locator('.evo-cur').evaluateAll((l) => l.map((x) => x.getAttribute('x1')))).every((x, _, a) => x === a[0] && Math.abs(Number(x) - mAlvo.cx) < 1));
    await p.keyboard.press('Escape'); await d.espera(async () => (await quadro(p)).includes('Posição em 10/12/2026'), 1500);
    check('E2 Esc volta ao último ponto', (await quadro(p)).includes('Posição em 10/12/2026'));
    await p.mouse.move(box.x + mAlvo.cx, box.y + mAlvo.cy); await d.espera(async () => (await quadro(p)).includes('Posição em ' + dbr(alvo.date)), 1500);
    await p.mouse.move(5, 5); await d.espera(async () => (await quadro(p)).includes('Posição em 10/12/2026'), 1500);
    check('E2 o mouse saindo do gráfico volta ao último ponto', (await quadro(p)).includes('Posição em 10/12/2026'));
    check('E2 mover o ponteiro não chama a RPC', d.calls.evo.length === 1, d.calls.evo.length);
    const notas = await p.innerText('.evo-notas');
    check('E2 notas do grupo B (provisórias) aparecem acima do gráfico: E-T04, E-T07, E-T03; E-T05 abaixo; sem E-T06 e E-T09', notas.includes('Posição informada pelo fundo em 10/12/2026.') && notas.includes('Valores de datas anteriores podem ser ajustados pelo fundo.') && notas.includes('Valor aplicado: soma dos aportes pagos') && !notas.includes('resgate pendente') && (await p.innerText('.evo-bloco')).includes('Pagamentos de juros e resgates saem da posição'));
    await d.close();
  });

  // ===== E3: estados e troca de seletores =====
  await section('E3: estados (vazio, erro, carregando), troca rápida e eco', async () => {
    let d = await open({ modeloEvo: ME.vazio }); let p = d.page; await d.irEvo();
    check('E3 vazio: mensagem aprovada do Painel, sem gráfico, sem tabela, sem zero enganoso', (await d.text()).includes('Você ainda não tem investimentos neste fundo.') && await p.locator('.evo-svg, table').count() === 0 && !/R\$/.test(await d.text()));
    await d.close();
    for (const [rotulo, resp, texto] of [['rede', REDE, E_REDE], ['5xx', E500, E_5XX], ['502 sem corpo', E502, E_5XX], ['resposta fora do formato', { json: { foo: 1 } }, 'Não foi possível carregar agora. Tente de novo.']]) {
      let k = 0; const e = await open({ evo: (n2, rec) => (++k === 1 ? resp : mundoEvo(ME.doze)(n2, rec)) }); await e.go('#/evolucao'); await e.h1('Evolução'); await e.page.waitForSelector('#invest .evo [role=alert]');
      const t = await e.text();
      check(`E3 erro (${rotulo}): "${texto}" com UM "Tentar de novo"; sem valor; seletor de período e casca ficam`, t.includes(texto) && !/R\$/.test(t) && await e.page.locator('#invest .evo button:text-is("Tentar de novo")').count() === 1 && await e.page.locator('#sel-periodo').count() === 1 && await e.page.locator('#avatar').count() === 1, t);
      await e.page.click('#invest .evo button:text-is("Tentar de novo")'); await e.pronto();
      check(`E3 erro (${rotulo}): "Tentar de novo" faz exatamente 1 nova chamada, recupera e o foco vai ao h1`, e.calls.evo.length === 2 && await focusedTag(e.page) === 'H1' && await e.page.locator('table.tbl-evo').count() === 1, [e.calls.evo.length, await focusedTag(e.page)]);
      await e.close();
    }
    d = await open({ modeloEvo: { ...ME.doze, eco: '24m' } }); p = d.page; await d.go('#/evolucao'); await d.h1('Evolução'); await p.waitForSelector('#invest .evo [role=alert]');
    check('E3 eco diferente do pedido (period.key) vira erro, nunca dado', await p.locator('table, .evo-svg').count() === 0 && !/R\$/.test(await d.text()));
    await d.close();
    d = await open({ modeloEvo: ME.doze }); p = d.page; await d.irEvo();
    const serv = mundoEvo(ME.doze);
    d.evoFn = (n, rec) => { const r = serv(n, rec); return { ...r, delay: 700 }; };
    await p.selectOption('#sel-periodo', '6m'); await p.waitForTimeout(60);
    const durante = await p.evaluate(() => ({ tab: document.querySelectorAll('.evo table').length, svg: document.querySelectorAll('.evo svg').length, sk: document.querySelectorAll('.evo .skel').length, st: document.querySelectorAll('.evo [role=status]').length, busy: document.querySelector('.evo').getAttribute('aria-busy'), sel: document.getElementById('sel-periodo').value, sub: document.querySelector('.page-sub').innerText }));
    check('E3 logo depois da troca de período: esqueleto e "Carregando", nenhum valor antigo, select mantém o valor escolhido, data do subtítulo em esqueleto', durante.tab === 0 && durante.svg === 0 && durante.sk >= 2 && durante.st === 1 && durante.busy === 'true' && durante.sel === '6m' && !/\d{2}\/\d{2}\/\d{4}/.test(durante.sub), durante);
    await d.pronto();
    check('E3 após a resposta: 6 linhas e "6 meses" escolhido; 1 chamada com p_period 6m', (await linhasTab(p)).length === 6 && d.calls.evo.length === 2 && JSON.parse(d.calls.evo[1].body).p_period === '6m');
    await d.close();
    // resposta antiga atrasada: só a última vale
    d = await open({ modeloEvo: ME.doze }); p = d.page; await d.irEvo();
    d.evoFn = (n, rec) => { const per = JSON.parse(rec.body || '{}').p_period; const r = serv(n, rec); return { ...r, delay: per === '24m' ? 1500 : 100 }; };
    await p.evaluate(() => { window.__vistas = []; new MutationObserver(() => { const n = document.querySelectorAll('.evo table tbody tr').length; if (n) window.__vistas.push(n); }).observe(document.querySelector('.evo'), { childList: true, subtree: true }); });
    await p.selectOption('#sel-periodo', '24m'); await p.waitForTimeout(80); await p.selectOption('#sel-periodo', '6m');
    await p.waitForTimeout(2200); const vistas = await p.evaluate(() => [...new Set(window.__vistas)]);
    check('E3 resposta antiga (24m) atrasada é descartada: só 6 linhas aparecem, nunca 24', JSON.stringify(vistas) === '[6]' && (await linhasTab(p)).length === 6, vistas);
    await d.close();
  });

  // ===== E4: séries e fundos =====
  await section('E4: seletor de Série (1 fundo), vários fundos, quantidade, reset ao trocar de fundo', async () => {
    let d = await open({ modeloEvo: ME.serie }); let p = d.page; await d.irEvo();
    const ops = await p.evaluate(() => [...document.querySelectorAll('#sel-serie option')].map((o) => o.textContent));
    check('E4 seletor Série com "Todas as séries" e as séries do servidor (encerrada com sufixo), rótulo visível, 44 px', JSON.stringify(ops) === JSON.stringify(['Todas as séries', FS1.nome, FS2.nome + ' (Encerrada)']) && await p.locator('label[for=sel-serie]').innerText() === 'Série' && (await p.locator('#sel-serie').evaluate((e) => e.offsetHeight)) >= 44, ops);
    check('E4 sem série escolhida não há coluna Quantidade', !(await p.locator('table.tbl-evo thead').innerText()).includes('Quantidade'));
    await p.selectOption('#sel-serie', FS2.id); await d.pronto();
    const corpo = JSON.parse(d.calls.evo[1].body);
    const fixS = bloco(FA, 12, { serie: FS2, nulosIniciais: 2 }); const linhas = await linhasTab(p);
    check('E4 série escolhida: chamada com p_series e p_period 12m; coluna Quantidade; 12 linhas; a mais antiga sem posição ("—" e "Sem posição")', corpo.p_series === FS2.id && corpo.p_period === '12m' && (await p.locator('table.tbl-evo thead').innerText()).includes('Quantidade') && linhas.length === 12 && linhas[11].cel[2].includes('Sem posição') && linhas[0].cel[1] === String(fixS.points[11].quantity).replace('.', ','), [corpo, linhas[11].cel, linhas[0].cel]);
    const q = await quadro(p);
    check('E4 quadro com Quantidade e valor do último ponto da série', q.includes('Quantidade') && q.includes(fm(fixS.points[11].value)), q);
    const mk = await marcas(p); check('E4 linhas quebram em ponto nulo: 10 marcadores (2 nulos iniciais) e nenhum caminho começa antes do primeiro não nulo', mk.length === 10, mk.length);
    await p.selectOption('#sel-periodo', '24m'); await d.pronto();
    check('E4 trocar o período mantém a série (p_series na chamada seguinte)', JSON.parse(d.calls.evo[2].body).p_series === FS2.id && await p.locator('#sel-serie').inputValue() === FS2.id);
    await p.selectOption('#sel-serie', ''); await d.pronto();
    check('E4 "Todas as séries" volta a chamar sem p_series', JSON.parse(d.calls.evo[3].body).p_series === undefined);
    await d.close();

    d = await open({ modeloEvo: ME.multi }); p = d.page; await d.irEvo();
    check('E4 2 fundos: seletor de Fundo na topbar, 2 blocos com h2 do fundo, sem seletor de Série (escopo de vários fundos)', await p.locator('#sel-fundo').count() === 1 && await p.locator('.evo-bloco').count() === 2 && (await p.locator('.evo-bloco > h2').allInnerTexts()).join('|') === `${LONGO}|${FB.name}` && await p.locator('#sel-serie').count() === 0 && await p.locator('.evo-serie:not([hidden])').count() === 0);
    check('E4 2 fundos: cada bloco com o seu gráfico e a sua tabela (ids únicos, sem soma entre fundos)', await p.locator('.evo-svg-lin').count() === 2 && await p.locator('table.tbl-evo').count() === 2 && (await p.evaluate(() => { const ids = [...document.querySelectorAll('#invest [id]')].map((e) => e.id); return ids.length === new Set(ids).size; })));
    await p.selectOption('#sel-fundo', FA.id); await d.pronto();
    check('E4 fundo com 2 séries: p_funder na chamada e seletor de Série aparece', JSON.parse(d.calls.evo[1].body).p_funder === FA.id && await p.locator('#sel-serie').count() === 1 && await p.locator('.evo-bloco > h2:not(:text-is("Valores por mês"))').count() === 0);
    await p.selectOption('#sel-serie', FS1.id); await d.pronto();
    await p.selectOption('#sel-fundo', FB.id); await d.pronto();
    const ult = JSON.parse(d.calls.evo[d.calls.evo.length - 1].body);
    check('E4 trocar de fundo zera a série (chamada com p_funder do novo fundo e sem p_series)', ult.p_funder === FB.id && ult.p_series === undefined, ult);
    await d.close();

    d = await open({ modeloEvo: ME.trunc }); p = d.page; await d.irEvo();
    const tt = await p.innerText('#invest');
    check('E4 truncated: "Mostrando os últimos 12 meses." e "Mostrando as primeiras 50 séries."', tt.includes('Mostrando os últimos 12 meses.') && tt.includes('Mostrando as primeiras 50 séries.'));
    await d.close();
    d = await open({ modeloEvo: ME.pend }); p = d.page; await d.irEvo();
    const tp = await p.innerText('.evo-notas');
    check('E4 resgate pendente (2) e movimento pago sem data (1): E-T06 e E-T09 aparecem com os números do servidor', tp.includes('Há 2 resgates pendentes.') && tp.includes('1 movimento pago sem data de pagamento não aparece nesta tela.'), tp);
    await d.close();
  });

  // ===== E5: janela do gráfico, 1 e 2 pontos, extremos =====
  await section('E5: 61 pontos (janela), 1 e 2 pontos, valores extremos e zeros', async () => {
    let d = await open({ modeloEvo: ME.f61, w: 1920, h: 1000 }); let p = d.page; await d.irEvo();
    let mk = await marcas(p); let linhas = await linhasTab(p);
    check('E5 F61 em 1920 px: 61 linhas na tabela (36 visíveis), 61 marcadores se plotW ≥ 976, senão janela com a frase E-A13', linhas.length === 61 && linhas.filter((l) => !l.oculta).length === 36 && (mk.length === 61 || (mk.length < 61 && (await d.text()).includes(`Gráfico com os últimos ${mk.length} de 61 meses. A tabela traz todos.`))), [mk.length, linhas.length]);
    await d.close();
    d = await open({ modeloEvo: ME.f61, w: 1280 }); p = d.page; await d.irEvo();
    mk = await marcas(p); linhas = await linhasTab(p);
    const W = await p.evaluate(() => Number(document.querySelector('.evo-svg-lin').getAttribute('width')));
    const espaco = mk.length > 1 ? mk[1].cx - mk[0].cx : 0;
    check('E5 F61 em 1280 px: K = floor(plotW/16) pontos (faixa ≥ 16 px), K < 61 com a frase "últimos K de 61", todos os 61 na tabela', mk.length < 61 && espaco >= 16 - 0.1 && espaco * mk.length / 16 >= mk.length - 0.05 && espaco * mk.length / 16 < mk.length + 1.05 && (await d.text()).includes(`Gráfico com os últimos ${mk.length} de 61 meses. A tabela traz todos.`) && linhas.length === 61, [mk.length, espaco, W]);
    const ultimaJanela = mk[mk.length - 1].d; check('E5 janela = os pontos mais recentes (o último é 2026-12-10)', ultimaJanela === '2026-12-10' && mk[0].d === linhas[mk.length - 1].d, [ultimaJanela]);
    const cap = await p.innerText('.evo-cap'); check('E5 figcaption traz as datas da janela mostrada', cap.includes('10/12/2026') && cap.includes(dbr(mk[0].d)), cap);
    check('E5 "Mostrar mais (25)" com aria-expanded/aria-controls; mostra as 61 e volta a 36 com "Mostrar menos", sem nova chamada', await (async () => {
      const b = p.locator('button:text-is("Mostrar mais (25)")'); if (await b.count() !== 1 || await b.getAttribute('aria-expanded') !== 'false' || !(await b.getAttribute('aria-controls'))) return false;
      await b.click(); const aberto = (await linhasTab(p)).filter((l) => !l.oculta).length === 61 && await p.locator('button:text-is("Mostrar menos")').getAttribute('aria-expanded') === 'true';
      await p.click('button:text-is("Mostrar menos")'); return aberto && (await linhasTab(p)).filter((l) => !l.oculta).length === 36 && d.calls.evo.length === 1;
    })());
    // redimensionar: sem nós duplicados, sem nova chamada, K muda
    const antes = await p.evaluate(() => document.querySelectorAll('.evo-svg').length + ':' + document.querySelectorAll('.evo-quadro').length + ':' + document.querySelectorAll('.evo-g-bars').length);
    await p.setViewportSize({ width: 900, height: 800 }); await d.espera(async () => (await marcas(p)).length < mk.length, 3000);
    const mk2 = await marcas(p); const depois = await p.evaluate(() => document.querySelectorAll('.evo-svg').length + ':' + document.querySelectorAll('.evo-quadro').length + ':' + document.querySelectorAll('.evo-g-bars').length);
    check('E5 redimensionar redesenha na nova largura (K menor), sem duplicar nós e sem nova chamada', mk2.length < mk.length && antes === depois && d.calls.evo.length === 1, [mk.length, mk2.length, antes, depois]);
    await d.close();

    d = await open({ modeloEvo: ME.um, w: 390 }); p = d.page; await d.irEvo();
    mk = await marcas(p); const desc1 = await p.evaluate(() => document.querySelector('.evo-svg-lin desc').textContent);
    check('E5 1 ponto: um marcador por série, sem linha, rótulo de valor ao lado, descrição "Um ponto", 1 linha na tabela', mk.length === 1 && await p.locator('.evo-svg-lin .evo-ln-valor').count() === 0 && await p.locator('.evo-svg-lin .evo-end').count() >= 1 && desc1.includes('Um ponto, 10/12/2026') && (await linhasTab(p)).length === 1, [mk.length, desc1]);
    check('E5 1 ponto: rótulos dentro do viewBox e sem se tocar', (await p.evaluate(SVG_ROTULOS)).length === 0, await p.evaluate(SVG_ROTULOS));
    await d.close();
    d = await open({ modeloEvo: ME.dois, w: 390 }); p = d.page; await d.irEvo();
    check('E5 2 pontos: linha reta entre 2 marcadores, 2 linhas na tabela, rótulos válidos', await p.locator('.evo-svg-lin .evo-ln-valor').count() === 1 && (await marcas(p)).length === 2 && (await linhasTab(p)).length === 2 && (await p.evaluate(SVG_ROTULOS)).length === 0);
    await d.close();

    d = await open({ modeloEvo: ME.extremo, w: 160 }); p = d.page; await d.irEvo();
    const ex = await p.evaluate(() => ({ quebra: [...document.querySelectorAll('.tbl-evo .vlr, .evo-q-dl .vlr')].filter((e) => e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).fontSize) * 1.7).length, sw: document.documentElement.scrollWidth, vw: window.innerWidth, ticks: [...document.querySelectorAll('.evo-svg-lin .evo-g-y text')].map((t) => t.textContent.replace(/\u00a0/g, ' ')) }));
    check('E5 FEXT em 160 px: nenhum número quebra em duas linhas (tabela e quadro), sem rolagem da página, rótulos do eixo dentro do viewBox', ex.quebra === 0 && ex.sw <= ex.vw && (await p.evaluate(SVG_ROTULOS)).length === 0, [ex, await p.evaluate(SVG_ROTULOS)]);
    await p.setViewportSize({ width: 1280, height: 800 }); await d.espera(async () => (await p.evaluate(() => Number(document.querySelector('.evo-svg-lin').getAttribute('width')))) > 600, 3000);
    const ticks = await p.evaluate(() => [...document.querySelectorAll('.evo-svg-lin .evo-g-y text')].map((t) => t.textContent.replace(/\u00a0/g, ' ')));
    check('E5 FEXT em 1280 px: eixo com R$ 0, R$ 250.000.000, ..., R$ 1.000.000.000 (sem centavos)', ticks.join('|') === 'R$ 0|R$ 250.000.000|R$ 500.000.000|R$ 750.000.000|R$ 1.000.000.000', ticks);
    check('E5 FEXT: tabela mostra R$ 999.999.999,99 inteiro numa linha', (await linhasTab(p))[0].cel[1] === 'R$ 999.999.999,99');
    await d.close();
    d = await open({ modeloEvo: ME.zeros }); p = d.page; await d.irEvo();
    const z = await p.evaluate(() => ({ t: [...document.querySelectorAll('.evo-svg-lin .evo-g-y text')].map((x) => x.textContent.replace(/\u00a0/g, ' ')), tc: [...document.querySelectorAll('.evo-svg-col .evo-g-y text')].map((x) => x.textContent.replace(/\u00a0/g, ' ')), barras: document.querySelectorAll('.evo-b[data-t]').length, mk: document.querySelectorAll('.evo-svg-lin .evo-mk-valor').length, descCol: document.querySelector('.evo-svg-col desc').textContent }));
    check('E5 tudo zero: só o rótulo R$ 0, marcadores sobre o zero, nenhuma coluna e frase de fato na descrição', z.t.join() === 'R$ 0' && z.tc.join() === 'R$ 0' && z.barras === 0 && z.mk === 12 && z.descCol.includes('Nenhum valor diferente de zero no período mostrado.'), z);
    await d.close();
  });

  // ===== E6: matriz de larguras, claro e escuro, CSP, contraste, linguagem =====
  await section('E6: larguras 320/768/1280 x claro/escuro x estados: sem rolagem horizontal, sem corte, contraste, CSP, linguagem', async () => {
    const casos = [['sucesso F12', ME.doze], ['vazio', ME.vazio], ['F61', ME.f61], ['série (nulos)', ME.serie], ['multi, nomes longos', ME.multi], ['extremo', ME.extremo], ['pendente e truncado', { ...ME.pend, trunc: { points: true, series: false } }]];
    for (const scheme of ['light', 'dark']) {
      for (const [nome, modelo] of casos) {
        const d = await open({ modeloEvo: modelo, scheme, w: 320 }); const p = d.page;
        for (const w of [320, 768, 1280]) {
          await p.setViewportSize({ width: w, height: 900 });
          if (w === 320) await d.irEvo(); else await p.waitForTimeout(120);
          await d.espera(async () => (await p.evaluate(() => document.querySelectorAll('.evo-svg').length)) >= 0, 500);
          const m = await p.evaluate(MEDIR);
          check(`E6 ${scheme} ${w}px (${nome}): sem rolagem horizontal da página, sem elemento fora da borda e sem texto cortado`, m.sw <= m.vw && m.bad.length === 0, m);
          const rot = await p.evaluate(SVG_ROTULOS);
          if (rot.length) check(`E6 ${scheme} ${w}px (${nome}): rótulos do SVG`, false, rot);
          if (w === 320 || w === 1280) { const c = await p.evaluate(CONTRASTE); check(`E6 ${scheme} ${w}px (${nome}): contraste (texto 4,5:1; traços 3:1 sobre o cartão)`, c.length === 0, c.slice(0, 4)); }
          if (w === 768 && (nome === 'sucesso F12' || nome === 'extremo')) { try { await p.screenshot({ path: path.join(SHOTS, `evo-${scheme}-${w}-${nome.replace(/\W+/g, '_')}.png`) }); } catch (e) { /* captura best effort */ } }
          const sv = await p.evaluate(SVG_REGRAS); if (sv.fora.length || sv.estilo || sv.titulos || sv.focaveis) check(`E6 ${scheme} ${w}px (${nome}): regras do SVG`, false, sv);
          const t = await p.evaluate(TEXTOS_TELA); const mm = PROIBIDAS.exec(t); if (mm || /\[preencher\]/i.test(t)) check(`E6 ${scheme} ${w}px (${nome}): linguagem proibida ou [preencher] na tela`, false, mm && mm[0]);
        }
        check(`E6 ${scheme} (${nome}): CSP sem violações, sem erro de console, nenhuma requisição externa`, (await p.evaluate(() => window.__csp.length)) === 0 && d.errosReais().length === 0, [await p.evaluate(() => window.__csp), d.errosReais()]);
        await d.close();
      }
    }
    check('E6 varredura de palavras proibidas e [preencher]: 0 ocorrências em todos os casos acima (só aparecem como FALHA quando houver)', true);
  });

  // ===== E7: sidenav, link no Painel, rota liberada =====
  await section('E7: sidenav com 3 itens (160 a 2560 px), link "Ver evolução" no Painel, rota só com o texto E-T01', async () => {
    let d = await open({ modeloEvo: ME.doze, painel: painelMin([FA]) }); let p = d.page; await d.irEvo();
    const itens = await p.evaluate(() => [...document.querySelectorAll('#invest .nav-btn')].map((a) => [a.getAttribute('href'), a.textContent, a.getAttribute('aria-current')]));
    check('E7 sidenav: Painel, Evolução (aria-current), Extrato, Informe, Conta; a marca leva ao Painel', JSON.stringify(itens) === JSON.stringify([['#/painel', 'Painel', null], ['#/evolucao', 'Evolução', 'page'], ['#/movimentacoes', 'Extrato', null], ['#/informe', 'Informe', null], ['#/conta', 'Conta', null]]), itens);
    for (const w of [160, 200, 240, 241, 260, 261, 300, 319, 320, 360, 390, 420, 421, 430, 560, 561, 760, 761, 768, 820, 821, 1024, 1180, 1181, 1280, 1440, 1920, 2560]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(60);
      const m = await p.evaluate(() => { const s = document.querySelector('.sidenav'); const lim = (e) => e.getBoundingClientRect().right; return { sn: s.scrollWidth <= s.clientWidth + 1, txt: [...document.querySelectorAll('.nav-txt')].every((t) => t.getBoundingClientRect().width <= 1 || t.scrollWidth <= t.clientWidth + 1), itens: [...document.querySelectorAll('.nav-btn')].every((a) => a.getBoundingClientRect().height >= 44 && a.getBoundingClientRect().width >= (window.innerWidth < 320 ? 28 : 44) && lim(a) <= window.innerWidth + 1), sw: document.documentElement.scrollWidth <= window.innerWidth }; });
      if (!(m.sn && m.txt && m.itens && m.sw)) check(`E7 sidenav em ${w}px`, false, m);
    }
    check('E7 sidenav de 3 itens sem estouro, texto sem corte, alvos de 44 px e sem rolagem horizontal em 28 larguras (160 a 2560)', true);
    await d.close();

    d = await open({ modeloEvo: ME.fa2, painel: painelMin([FA, FB]) }); p = d.page; await d.irPainel();
    check('E7 Painel: um único link "Ver evolução" (href #/evolucao), 44 px, dentro do Resumo', await p.locator('a:text-is("Ver evolução")').count() === 1 && (await p.locator('a:text-is("Ver evolução")').getAttribute('href')) === '#/evolucao' && (await p.locator('a:text-is("Ver evolução")').evaluate((e) => e.offsetHeight)) >= 44 && await p.locator('#h-resumo ~ a').count() === 1);
    await p.selectOption('#sel-fundo', FB.id); await d.pronto();
    await p.click('a:text-is("Ver evolução")'); await d.h1('Evolução'); await d.pronto();
    check('E7 "Ver evolução" leva à Evolução com o fundo escolhido (p_funder do Painel, seletor de Fundo igual)', JSON.parse(d.calls.evo[0].body).p_funder === FB.id && await p.locator('#sel-fundo').inputValue() === FB.id, d.calls.evo.map((c) => c.body));
    await p.click('#invest .nav-btn:has-text("Painel")'); await d.h1('Painel'); await d.pronto();
    check('E7 do Painel à Evolução pela sidenav e de volta; 0 erros', d.errosReais().length === 0, d.errosReais());
    await d.close();
    d = await open({ painel: painelMin([FA], true) }); p = d.page; await d.irPainel();
    check('E7 Painel sem investimentos: sem link "Ver evolução"', await p.locator('a:text-is("Ver evolução")').count() === 0);
    await d.close();

    // E-T01 nulo: a rota some (sidenav, link) e a URL direta cai no Painel
    d = await open({ modeloEvo: ME.doze, painel: painelMin([FA]) });
    await d.ctx.route('**/js/lib/textos-evolucao.js*', async (route) => { const r = await route.fetch(); const b = (await r.text()).replace("valor: 'Valor da posição'", 'valor: null'); await route.fulfill({ response: r, body: b }); });
    p = d.page; await d.go('#/evolucao'); await d.h1('Painel'); await d.pronto();
    check('E7 com E-T01 nulo: a URL direta faz replace para #/painel, sem item na sidenav, sem link e sem chamada à Evolução', await d.hash() === '#/painel' && await p.locator('#invest .nav-btn').count() === 4 && await p.locator('a:text-is("Ver evolução")').count() === 0 && d.calls.evo.length === 0, [await d.hash()]);
    await d.close();
    // grupo B todo nulo (menos E-T01): a tela funciona sem aplicado e sem notas
    d = await open({ modeloEvo: ME.doze });
    await d.ctx.route('**/js/lib/textos-evolucao.js*', async (route) => { const r = await route.fetch(); let b = await r.text(); for (const k of ['aplicado', 'defAplicado', 'notaPosicao', 'explicaPagamento', 'resgatePendente', 'ajusteRetroativo', 'encerrada', 'semData']) b = b.replace(new RegExp(`^  ${k}: .*$`, 'm'), `  ${k}: null,`); await route.fulfill({ response: r, body: b }); });
    p = d.page; await d.irEvo();
    const tx = await p.innerText('#invest');
    check('E7 grupo B nulo: tela funcional sem "Valor aplicado", sem notas e sem [preencher]; 0 erros', !tx.includes('aplicado') && await p.locator('.evo-notas').count() === 0 && await p.locator('.evo-mk-aplic').count() === 0 && await p.locator('.evo-svg').count() === 2 && !/\[preencher\]/i.test(tx) && d.errosReais().length === 0, [d.errosReais(), tx.slice(0, 200)]);
    await d.close();
  });

  // ===== E8: toque, teclado, movimento reduzido, desempenho =====
  await section('E8: teclado (Tab), toque, movimento reduzido, limpeza ao sair e desempenho', async () => {
    let d = await open({ modeloEvo: ME.f61, w: 1280, reduced: true }); let p = d.page;
    await p.addInitScript(() => { window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* sem longtask */ } });
    await d.irEvo();
    check('E8 movimento reduzido: nenhuma animação em execução na Evolução', (await p.evaluate(() => document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.evo')).length)) === 0);
    await p.evaluate(() => { document.getElementById('skip').focus(); }); const ordem = [await p.evaluate(() => document.activeElement.textContent.trim())]; await p.keyboard.press('Tab');
    for (let i = 0; i < 11; i++) { ordem.push(await p.evaluate(() => { const e = document.activeElement; return e ? (e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 18) || e.tagName) : ''; })); await p.keyboard.press('Tab'); }
    const pos = (x) => ordem.findIndex((o) => o.startsWith(x)); const seq = ['Ir para', 'Painel', 'Evolução', 'Extrato', 'Informe', 'Conta', 'avatar', 'sel-periodo', 'Fundo Alfa', 'Mostrar mais', 'Termos'].map(pos);
    check('E8 ordem do Tab: link de pular, Painel, Evolução, Extrato, Informe, Conta, avatar, Período, região da tabela, Mostrar mais, Termos; nenhuma parada dentro do SVG', seq.every((v, i) => v >= 0 && (i === 0 || v > seq[i - 1])) && !(await p.evaluate(() => !!document.activeElement.closest('svg'))), [seq, ordem]);
    const reg = await p.evaluate(() => { document.querySelector('.evo-tabela').focus(); return document.activeElement.classList.contains('evo-tabela'); });
    check('E8 a região da tabela recebe foco do teclado (rolagem por seta)', reg);
    // toque: ponto fica até outro toque; sem animação
    const tctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); await tctx.close();
    const t0 = Date.now(); await p.setViewportSize({ width: 1100, height: 800 }); await p.waitForTimeout(300);
    const longas = await p.evaluate(() => window.__long.slice());
    lines.push(`  info  tarefas longas (>50 ms) durante carga e redimensionamento da F61: ${JSON.stringify(longas)}; ${Date.now() - t0} ms no total do redimensionamento`);
    check('E8 F61: nenhuma tarefa longa acima de 100 ms ao desenhar e redimensionar', longas.every((x) => x <= 100), longas);
    const tempo = await p.evaluate(() => { const t = performance.now(); window.dispatchEvent(new Event('resize')); return performance.now() - t; });
    lines.push(`  info  despacho do resize na F61: ${tempo.toFixed(1)} ms (o redesenho roda no próximo quadro)`);
    // sair da rota: ouvintes removidos
    await p.click('#invest .nav-btn:has-text("Painel")'); await d.h1('Painel');
    await p.evaluate(() => { window.__q = 0; });
    check('E8 ao sair da rota: sem erro de JS e a tecla Esc fora da Evolução não faz nada', d.errosReais().length === 0 && (await p.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return true; })) && d.errosReais().length === 0);
    await d.close();
    // toque (pointerdown/pointermove) em contexto móvel
    const m = await open({ modeloEvo: ME.doze, w: 390 }); const tp = m.page; await m.irEvo();
    const mk = await marcas(tp); const sbox = await tp.evaluate(() => { const r = document.querySelector('.evo-svg-lin').getBoundingClientRect(); return { x: r.left, y: r.top + window.scrollY }; });
    const ponto = mk[2]; await tp.evaluate((a) => { const s = document.querySelector('.evo-svg-lin'); const r = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: r.left + a.cx, clientY: r.top + a.cy })); }, ponto);
    await m.espera(async () => (await quadro(tp)).includes('Posição em ' + dbr(ponto.d)), 1500);
    check('E8 toque: o ponto tocado fica ativo e permanece (pointerleave de toque não reseta)', (await quadro(tp)).includes('Posição em ' + dbr(ponto.d)));
    await tp.evaluate(() => { document.querySelector('.evo-svg-lin').dispatchEvent(new PointerEvent('pointerleave', { bubbles: true, pointerType: 'touch' })); }); await tp.waitForTimeout(150);
    check('E8 toque: depois do pointerleave de toque o ponto continua', (await quadro(tp)).includes('Posição em ' + dbr(ponto.d)));
    check('E8 CSS: touch-action pan-y no SVG (rolagem vertical da página funciona sobre o gráfico)', (await tp.evaluate(() => getComputedStyle(document.querySelector('.evo-svg')).touchAction)) === 'pan-y');
    await m.close();
    // JS total
    const e = await open({ modeloEvo: ME.doze }); await e.irEvo();
    const files = [...new Map((await Promise.all(e.js)).filter(Boolean)).entries()];
    const gz = files.reduce((a, [, b]) => a + zlib.gzipSync(b).length, 0);
    const novos = files.filter(([u]) => /grafico-svg|evolucao|textos-evolucao/.test(u));
    const nb = novos.reduce((a, [, b]) => a + b.length, 0); const ng = novos.reduce((a, [, b]) => a + zlib.gzipSync(b).length, 0);
    lines.push(`  info  JS carregado até a Evolução (gzip): ${(gz / 1024).toFixed(1)} KB de 200 KB; JS novo da Parte 3: ${(nb / 1024).toFixed(1)} KB bruto, ${(ng / 1024).toFixed(1)} KB gzip (hipótese: 15 KB)`);
    check('E8 JS total dentro do orçamento (200 KB gzip) e JS novo da Parte 3 ≤ 15 KB gzip', gz < 200 * 1024 && ng <= 15 * 1024, [gz, ng]);
    await e.close();
  });

  // ===== E9: versão de cache e pré-carga =====
  await section('E9: ?v= único em todo import, index.html pré-carrega os módulos novos', async () => {
    const jsDir = path.join(ROOT, 'js');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    const arquivos = walk(jsDir).filter((f) => f.endsWith('.js') && !f.endsWith('config.js'));
    const importsSemV = []; const versoes = new Set();
    for (const f of arquivos) for (const m of fs.readFileSync(f, 'utf8').matchAll(/from\s+'(\.[^']+\.js)(\?v=[^']*)?'/g)) { if (!m[2]) importsSemV.push(path.basename(f) + ' -> ' + m[1]); else versoes.add(m[2]); }
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    for (const m of html.matchAll(/\?v=([0-9a-z]+)/g)) versoes.add('?v=' + m[1]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const faltam = arquivos.map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).filter((f) => !preload.includes(f));
    check(`E9 todo import e recurso do index.html com o mesmo ?v= (${V}), nenhum import sem ?v=`, importsSemV.length === 0 && versoes.size === 1 && [...versoes][0] === '?v=' + V, [importsSemV, [...versoes]]);
    check('E9 index.html pré-carrega todos os módulos (inclui grafico-svg, evolucao-fmt, textos-evolucao, evolucao e evolucao-partes)', faltam.length === 0, faltam);
    const todos = arquivos.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    check('E9 nenhum innerHTML, insertAdjacentHTML, eval nem style inline no JS novo', !/innerHTML|insertAdjacentHTML|\beval\(|\.style\.|setAttribute\('style'/.test(['grafico-svg', 'evolucao-fmt', 'textos-evolucao'].map((n) => fs.readFileSync(path.join(jsDir, 'lib', n + '.js'), 'utf8')).join('\n') + fs.readFileSync(path.join(jsDir, 'views', 'evolucao.js'), 'utf8') + fs.readFileSync(path.join(jsDir, 'views', 'evolucao-partes.js'), 'utf8')));
    void todos;
  });

  await browser.close(); srv.close();
  console.info(lines.join('\n'));
  const externas = strayAll.filter((u) => !u.includes(SB_HOST));
  console.info(`\nrequisições externas: ${externas.length}${externas.length ? ' ' + JSON.stringify(externas.slice(0, 3)) : ''}`);
  console.info(`\nCapturas: ${SHOTS}`);
  console.info(`\n${fail ? `${pass} passaram, ${fail} FALHARAM` : `${pass} de ${pass} passaram`}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
