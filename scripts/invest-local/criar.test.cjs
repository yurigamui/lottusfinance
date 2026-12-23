#!/usr/bin/env node
// Teste de navegador da seção Invest 1.2 (Criar conta), AC1 a AC14.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (invest_invite_get, /auth/v1/signup, /auth/v1/resend, /auth/v1/logout). Nenhuma requisição sai da máquina; nada toca produção.
// O relógio do Playwright (page.clock) evita esperar os 60 s e a 1 hora do reenvio.
// Uso: node scripts/invest-local/criar.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execSync } = require('node:child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const V = 'b11646b22e'; /* versão do ?v= (atualizada por scripts/invest-release.sh --aplicar) */
const REPO = path.resolve(__dirname, '../..');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const KEY_TOKEN = 'lottus.invest.convite';
const KEY_ACEITE = 'lottus.invest.aceite';
const KEY_REENVIO = 'lottus.invest.reenvio';
const TOKEN = 'iv_' + 'a1b2c3d4e5f6'.repeat(4);
const PWD = 'Zq9!distintaSENHA-7731';
const SEG_ACCESS = 'TOKSEGREDO-ACCESS-9911';
const SEG_REFRESH = 'TOKSEGREDO-REFRESH-9922';
const SESS_ACCESS = 'ACCESS-TOKEN-SESSAO-5544';
const SESS_REFRESH = 'REFRESH-TOKEN-SESSAO-5566';
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const VALID = { name: 'Maria Exemplo', email: 'Maria.Exemplo@Exemplo.com.br ', fund: 'Fundo Exemplo I' };
const EMAIL = 'maria.exemplo@exemplo.com.br'; // o que o front envia (minúsculo, sem espaços)
const LONGMAIL = 'e'.repeat(120) + '@' + 'd'.repeat(72) + '.com.br'; // 200 caracteres
const EVIL = { name: 'Nome <img src=x onerror=window.__pwn=1>', email: LONGMAIL, fund: 'Fundo' };

const H1_OK = 'Você foi convidado(a)';
const H1_NO = 'Convite indisponível';
const H1_ERR = 'Não foi possível abrir o convite';
const H1_CRIAR = 'Criar conta';
const H1_PRECISA = 'Para criar a conta é preciso um convite do fundo';
const H1_VERIF = 'Verifique seu e-mail';
const H1_SOON = 'Esta etapa ainda não está disponível';
const H1_ENTRAR = 'Entrar';
const T_REDE = 'Não foi possível concluir agora. Verifique sua conexão.';
const T_GERAL = 'Não foi possível concluir agora. Tente de novo.';
const T_LIMITE = 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
const T_LIM_REENVIO = 'Você atingiu o limite de reenvios. Tente em 1 hora.';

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
const userObj = (id, identities) => ({ id, aud: 'authenticated', role: '', email: EMAIL, phone: '', confirmation_sent_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities, created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' });
const NOVO = { json: userObj('11111111-1111-1111-1111-111111111111', [{ identity_id: 'a', id: 'a', user_id: '11111111-1111-1111-1111-111111111111', provider: 'email' }]) };
const OFUSCADO = { json: userObj('22222222-2222-2222-2222-222222222222', []) }; // e-mail já cadastrado: usuário falso, identities vazio
const EXISTE422 = { status: 422, json: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' } };
const LIMITE429 = { status: 429, json: { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' } };
const ERRO500 = { status: 500, json: { code: 500, error_code: 'unexpected_failure', msg: 'boom' } };
const REDE = { abort: true };
const FRACA = { status: 422, json: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.', weak_password: { reasons: ['length'] } } };
const COM_SESSAO = { json: { access_token: SESS_ACCESS, refresh_token: SESS_REFRESH, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: userObj('33333333-3333-3333-3333-333333333333', [{ identity_id: 'b', id: 'b', provider: 'email' }]) } };
const RESEND_OK = { json: {} };

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const everyPost = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open({ w = 390, h = 800, scheme = 'light', rpc, signup, resend, noStorage, clock } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const d = { ctx, calls: { rpc: [], signup: [], resend: [], logout: [] }, errors: [], js: [], reqs: [], rpcFn: rpc || (() => ({ json: VALID })), signupFn: signup || (() => NOVO), resendFn: resend || (() => RESEND_OK) };
  d.rpc = d.calls.rpc;
  if (noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('bloqueado'); } }); });
  await ctx.addInitScript(() => { window.__pwn = 0; });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    d.errors.push('requisição externa: ' + u); strayAll.push(u);
    return route.abort();
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const answer = async (route, r) => {
    if (r.delay) await sleep(r.delay);
    if (r.abort) return route.abort('failed');
    return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) });
  };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const rec = { url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() };
    if (u.pathname === '/rest/v1/rpc/invest_invite_get') { d.calls.rpc.push(rec); return answer(route, d.rpcFn(d.calls.rpc.length)); }
    if (u.pathname === '/auth/v1/signup') { d.calls.signup.push(rec); return answer(route, d.signupFn(d.calls.signup.length, rec)); }
    if (u.pathname === '/auth/v1/resend') { d.calls.resend.push(rec); return answer(route, d.resendFn(d.calls.resend.length, rec)); }
    if (u.pathname === '/auth/v1/logout') { d.calls.logout.push(rec); return route.fulfill({ status: 204, headers: cors }); }
    d.errors.push('chamada Supabase inesperada: ' + req.method() + ' ' + u.pathname); strayAll.push(req.url());
    return route.fulfill({ status: 404, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  const page = await ctx.newPage();
  d.page = page;
  if (clock === 'frozen') { await page.clock.install({ time: new Date('2026-12-09T10:00:00Z') }); await page.clock.pauseAt(new Date('2026-12-09T10:00:05Z')); }
  else if (clock) await page.clock.install({ time: new Date('2026-12-09T10:00:00Z') });
  page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
  page.on('console', (m) => { everyConsole.push(m.text()); if (m.type() === 'error') d.errors.push('console: ' + m.text()); });
  page.on('request', (r) => { const rq = { url: r.url(), post: r.postData() || '', referer: r.headers().referer || '', method: r.method() }; d.reqs.push(rq); everyUrl.push(rq.url); everyReferer.push(rq.referer); everyPost.push(rq); });
  page.on('response', (r) => { if (r.url().startsWith(ORIGIN) && /\.js(\?|$)/.test(r.url())) d.js.push(r.body().then((b) => [r.url(), b]).catch(() => null)); });
  d.close = () => ctx.close();
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.setHash = (hash) => page.evaluate((x) => { location.hash = x; }, hash);
  d.h1 = (t) => page.waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 6000, polling: 50 });
  d.text = () => page.innerText('#invest');
  d.html = () => page.evaluate(() => document.getElementById('invest').innerHTML);
  // abre o convite (token na aba) e vai a #/criar
  d.irCriar = async () => { await d.go('#/convite/' + TOKEN); await d.h1(H1_OK); await d.setHash('#/criar'); await d.h1(H1_CRIAR); };
  d.preencher = async (pw = PWD, aceite = true) => { await page.fill('#senha', pw); if (aceite) await page.check('#aceite'); };
  d.alertText = () => page.locator('#invest [role=alert]:not([hidden])').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  d.statusText = () => page.locator('#invest [role=status]').allInnerTexts().then((a) => a.filter(Boolean).join(' | '));
  return d;
}
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));
const focusedId = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.id : ''));
const stor = (p) => p.evaluate(() => { const o = { local: '', session: '' }; for (const [k, s] of [['local', localStorage], ['session', sessionStorage]]) for (let i = 0; i < s.length; i++) o[k] += s.key(i) + '=' + s.getItem(s.key(i)) + ';'; return o; });
const allFieldsText = (p) => p.evaluate(() => document.documentElement.outerHTML + '|' + document.title + '|' + [...document.querySelectorAll('input,textarea')].map((i) => i.value).join('|') + '|' + document.body.innerText);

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
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-criar-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;

  // ===== AC1 + AC11 (F5) + AC14 (JS) =====
  await section('AC1: convite válido mostra o e-mail travado e nenhum campo de e-mail editável', async () => {
    const d = await open();
    const p = d.page;
    await d.irCriar();
    const f = await p.evaluate(() => { const e = document.querySelector('#email'); return { ro: e.hasAttribute('readonly'), dis: e.disabled, v: e.value, type: e.type, ac: e.autocomplete, label: document.querySelector('label[for=email]').textContent, help: document.getElementById('email-help').textContent, editaveis: [...document.querySelectorAll('#invest input')].filter((i) => !i.readOnly && i.type !== 'password' && i.type !== 'checkbox' && i.type !== 'text').length, outroEmail: document.querySelectorAll('#invest input[type=email]').length }; });
    check('AC1 campo "E-mail do convite" readonly (não disabled) com o e-mail do convite', f.ro && !f.dis && f.v === VALID.email.trim() && f.label === 'E-mail do convite', f);
    check('AC1 ajuda "Não pode ser alterado", type=email, autocomplete=username', f.help === 'Não pode ser alterado' && f.type === 'email' && f.ac === 'username', f);
    check('AC1 nenhum campo de e-mail editável (só 1 input de e-mail, travado)', f.outroEmail === 1 && f.editaveis === 0, f);
    const t = await d.text();
    check('AC1 textos: título, lead, senha, ajuda, aceite, botão e links', t.includes('Criar conta') && t.includes('Use o e-mail do convite para consultar seus investimentos.') && t.includes('Senha') && t.includes('Mínimo de 10 caracteres.') && t.includes('Li e aceito os Termos de uso e a Política de Privacidade.') && t.includes('Já tenho conta') && t.includes('Voltar ao convite'), t);
    check('AC1 nenhuma oferta, taxa, valor ou rendimento', !/(R\$|taxa|oferta|rendimento|recomend|%)/i.test(t));
    const pw = await p.evaluate(() => { const s = document.querySelector('#senha'); return { type: s.type, ac: s.autocomplete }; });
    check('senha: type=password, autocomplete=new-password', pw.type === 'password' && pw.ac === 'new-password', pw);
    check('só 1 chamada ao servidor até aqui (cache do convite compartilhado com a 1.1)', d.rpc.length === 1 && d.calls.signup.length === 0, d.rpc.length);
    check('AC1 h1 "Criar conta" recebe o foco', await focusedTag(p) === 'H1' && (await p.title()) === 'Criar conta · Lottus Invest');
    // AC11: F5 em #/criar refaz a consulta
    await p.reload(); await d.h1(H1_CRIAR);
    check('AC11 F5 em #/criar refaz a consulta do convite e mostra o formulário', d.rpc.length === 2 && JSON.parse(d.rpc[1].body).p_token === TOKEN && await p.locator('#email').inputValue() === VALID.email.trim(), d.rpc.length);
    // JS
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()];
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    jsGz = { gz, total: gz.reduce((s, x) => s + x[1], 0) };
    check('AC14 JS inicial comprimido (gzip) <= 200 KB', jsGz.total <= 200 * 1024, jsGz.total);
    check('AC1/AC14 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC2 =====
  await section('AC2: sem convite ou convite indisponível: "Precisa de convite", sem campo de senha', async () => {
    const casos = [
      ['sem token na aba', async (d) => { await d.go('#/criar'); }, 0],
      ['convite indisponível (null)', async (d) => { await d.go('#/convite/' + TOKEN); await d.h1(H1_NO); await d.setHash('#/criar'); }, 1],
      ['token malformado', async (d) => { await d.go('#/convite/iv_ruim'); await d.h1(H1_NO); await d.setHash('#/criar'); }, 0],
      ['convite sem e-mail', async (d) => { await d.go('#/convite/' + TOKEN); await d.h1(H1_OK); await d.setHash('#/criar'); }, 1],
    ];
    const htmls = [];
    for (const [nome, fn, nrpc] of casos) {
      const d = await open({ rpc: () => ({ json: nome.startsWith('convite sem') ? { name: 'Maria Exemplo', fund: 'F' } : nome.includes('null') ? null : VALID }) });
      await fn(d); await d.h1(H1_PRECISA);
      const t = await d.text(); htmls.push(await d.html());
      check(`AC2 ${nome}: título, corpo e botão Entrar`, t.includes('Abra o link que você recebeu por e-mail. Se você já tem uma conta, entre.') && await d.page.locator('a.btn:has-text("Entrar")').getAttribute('href') === '#/entrar', t);
      check(`AC2 ${nome}: nenhum campo de senha nem formulário`, await d.page.locator('input, form').count() === 0);
      check(`AC2 ${nome}: ${nrpc} chamada(s) ao convite, 0 ao Auth, h1 com foco, sem erro`, d.rpc.length === nrpc && d.calls.signup.length === 0 && await focusedTag(d.page) === 'H1' && d.errors.length === 0, [d.rpc.length, d.errors]);
      if (nome.includes('null')) check('AC2 convite indisponível: token da aba apagado', await d.page.evaluate((k) => sessionStorage.getItem(k), KEY_TOKEN) === null);
      await d.page.click('a.btn:has-text("Entrar")'); await d.page.waitForFunction(() => location.hash === '#/entrar');
      check(`AC2 ${nome}: "Entrar" leva a #/entrar`, true);
      await d.close();
    }
    check('AC2 a tela "Precisa de convite" é a mesma em todos os casos', new Set(htmls).size === 1, htmls.length);
  });

  // ===== AC3 =====
  await section('AC3: senha vazia, de 9 caracteres ou sem aceite bloqueiam o envio', async () => {
    const d = await open(); const p = d.page;
    await d.irCriar();
    await p.click('button[type=submit]');
    let e = await p.evaluate(() => ({ s: document.getElementById('senha-err').textContent, sv: !document.getElementById('senha-err').hidden, a: document.getElementById('aceite-err').textContent, inv: document.getElementById('senha').getAttribute('aria-invalid'), desc: document.getElementById('senha').getAttribute('aria-describedby'), role: document.getElementById('senha-err').getAttribute('role'), foco: document.activeElement.id, ainv: document.getElementById('aceite').getAttribute('aria-invalid') }));
    check('AC3 vazia: "Informe a senha." ao lado do campo, foco na senha', e.s === 'Informe a senha.' && e.sv && e.foco === 'senha', e);
    check('AC3 sem aceite: mensagem ao lado da caixa, aria-invalid', e.a === 'Aceite os Termos e a Política para criar a conta.' && e.ainv === 'true', e);
    check('AC3 aria-invalid + aria-describedby (ajuda e erro) + role=alert no erro', e.inv === 'true' && e.desc === 'senha-help senha-err' && e.role === 'alert', e);
    check('AC3 nenhuma chamada ao Auth', d.calls.signup.length === 0);
    await p.fill('#senha', '123456789'); // 9
    check('contagem "Faltam 1" enquanto digita', await p.locator('.iv-count').innerText() === 'Faltam 1');
    check('digitar limpa o erro da senha', await p.locator('#senha-err').isHidden());
    await p.check('#aceite');
    await p.click('button[type=submit]');
    e = await p.evaluate(() => ({ s: document.getElementById('senha-err').textContent, foco: document.activeElement.id, a: document.getElementById('aceite-err').hidden }));
    check('AC3 9 caracteres: "A senha precisa ter pelo menos 10 caracteres. Faltam 1.", foco na senha, aceite sem erro', e.s === 'A senha precisa ter pelo menos 10 caracteres. Faltam 1.' && e.foco === 'senha' && e.a, e);
    await p.fill('#senha', '12345'); await p.click('button[type=submit]');
    check('AC3 5 caracteres: "Faltam 5."', (await p.locator('#senha-err').innerText()).endsWith('Faltam 5.'));
    await p.fill('#senha', '1234567890'); await p.uncheck('#aceite'); await p.click('button[type=submit]');
    e = await p.evaluate(() => ({ foco: document.activeElement.id, s: document.getElementById('senha-err').hidden, a: document.getElementById('aceite-err').textContent }));
    check('AC3 10 caracteres sem aceite: só o aceite acusa, foco na caixa', e.foco === 'aceite' && e.s && e.a.startsWith('Aceite os Termos'), e);
    check('AC3 nenhuma chamada ao Auth em todas as tentativas inválidas', d.calls.signup.length === 0);
    await p.check('#aceite');
    await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    check('AC3 limite: exatamente 10 caracteres + aceite é aceito (1 chamada)', d.calls.signup.length === 1);
    check('AC3 sem erro de console', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== L1 + L4 (achados da verificação da 1.2, corrigidos na 1.3) =====
  await section('L1/L4: contador "Faltam N" não duplica o erro; senha com no máximo 72 caracteres (bytes UTF-8) e sem só espaços', async () => {
    const d = await open(); const p = d.page;
    await d.irCriar(); await p.check('#aceite');
    await p.fill('#senha', '123'); await p.click('button[type=submit]');
    const txt = await p.evaluate(() => ({ erro: document.getElementById('senha-err').textContent, cont: document.querySelector('.iv-count').textContent, tudo: document.body.innerText }));
    check('L1 com o erro "Faltam 7." na tela, o contador "Faltam 7" some (a frase aparece uma vez só)', txt.erro === 'A senha precisa ter pelo menos 10 caracteres. Faltam 7.' && txt.cont === '' && (txt.tudo.match(/Faltam 7/g) || []).length === 1, txt);
    await p.fill('#senha', '1234');
    check('L1 voltando a digitar, o erro some e o contador volta ("Faltam 6")', await p.locator('#senha-err').isHidden() && await p.locator('.iv-count').innerText() === 'Faltam 6');
    check('L4 o campo tem maxlength de 72', await p.evaluate(() => document.getElementById('senha').maxLength) === 72);
    await p.fill('#senha', 'a'.repeat(80));
    check('L4 digitar/colar 80 caracteres é cortado em 72', (await p.locator('#senha').inputValue()).length === 72);
    // 72 caracteres de 2 bytes (á) = 144 bytes, passa do maxlength mas não dos 72 bytes
    await p.fill('#senha', 'á'.repeat(40)); await p.click('button[type=submit]');
    check('L4 40 letras acentuadas (80 bytes UTF-8) são recusadas com mensagem clara e foco na senha; nenhuma chamada', await p.locator('#senha-err').innerText() === 'A senha é longa demais. Use no máximo 72 caracteres (letras com acento e emojis ocupam mais espaço).' && await focusedId(p) === 'senha' && d.calls.signup.length === 0, await p.locator('#senha-err').innerText());
    await p.fill('#senha', 'á'.repeat(36)); await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    check('L4 36 letras acentuadas (72 bytes exatos) são aceitas', d.calls.signup.length === 1 && JSON.parse(d.calls.signup[0].body).password === 'á'.repeat(36));
    await d.close();
    const e = await open(); await e.irCriar(); await e.page.check('#aceite');
    await e.page.fill('#senha', 'a'.repeat(72)); await e.page.click('button[type=submit]'); await e.h1(H1_VERIF);
    check('L4 72 caracteres de 1 byte são aceitos', e.calls.signup.length === 1);
    await e.close();
    const f = await open(); await f.irCriar(); await f.page.check('#aceite');
    await f.page.fill('#senha', ' '.repeat(12)); await f.page.click('button[type=submit]');
    check('L4 senha de 12 espaços é recusada ("A senha não pode ter só espaços…"), sem chamada e sem "Faltam"', (await f.page.locator('#senha-err').innerText()).startsWith('A senha não pode ter só espaços.') && f.calls.signup.length === 0 && await f.page.locator('.iv-count').innerText() === '');
    await f.page.fill('#senha', '          x'); await f.page.click('button[type=submit]'); await f.h1(H1_VERIF);
    check('L4 espaços com um caractere real contam (11 caracteres, aceita)', f.calls.signup.length === 1);
    await f.close();
  });

  // ===== AC4 =====
  await section('AC4: envio válido, 1 chamada signUp, redirect para /#/entrar, clique duplo', async () => {
    const d = await open({ signup: () => ({ ...NOVO, delay: 400 }) }); const p = d.page;
    await d.irCriar(); await d.preencher();
    const bb = await p.locator('button[type=submit]').boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.waitForTimeout(100);
    const busy = await p.evaluate(() => { const b = document.querySelector('button[type=submit]'); return { t: b.textContent, b: b.getAttribute('aria-busy') }; });
    check('AC4 enquanto envia: botão aria-busy="true" com o texto "Criando…"', busy.b === 'true' && busy.t === 'Criando…', busy);
    await d.h1(H1_VERIF); await p.waitForTimeout(400);
    check('AC4 clique duplo: exatamente 1 chamada signUp', d.calls.signup.length === 1, d.calls.signup.length);
    const c = d.calls.signup[0]; const body = JSON.parse(c.body); const redirect = new URL(c.url).searchParams.get('redirect_to');
    check('AC4 emailRedirectTo termina em /#/entrar (origem do app)', redirect === ORIGIN + '/#/entrar' && redirect.endsWith('/#/entrar'), redirect);
    check('AC4 corpo: e-mail minúsculo e sem espaços, senha, e nada além do necessário', body.email === EMAIL && body.password === PWD && !('name' in body) && !JSON.stringify(body.data || {}).includes('Maria'), Object.keys(body));
    check('AC4 POST em /auth/v1/signup', c.method === 'POST' && new URL(c.url).pathname === '/auth/v1/signup');
    const t = await d.text();
    check('AC4 "Verifique seu e-mail": texto exato com o e-mail', t.includes(`Se este e-mail puder ser usado, enviamos um link de confirmação para ${EMAIL}. Abra o e-mail e depois volte para entrar. Se abrir em outro aparelho, tudo bem: entre com o mesmo e-mail e senha.`), t);
    check('AC4 ações: Reenviar, Entrar, Voltar ao convite com os destinos', JSON.stringify(await p.$$eval('#invest .iv-actions > *', (els) => els.map((e) => [e.textContent, e.getAttribute('href')]))) === JSON.stringify([['Reenviar em 60 s', null], ['Entrar', '#/entrar'], ['Voltar ao convite', '#/convite']]));
    check('AC4 título do documento e foco no h1', await p.title() === 'Verifique seu e-mail · Lottus Invest' && await focusedTag(p) === 'H1');
    const ac = await p.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), KEY_ACEITE);
    check('aceite registrado na aba (versões de config.js, [preencher]) sem chamar RPC', ac && ac.terms === '[preencher]' && ac.privacy === '[preencher]' && /^\d{4}-/.test(ac.at) && d.rpc.length === 1, ac);
    check('AC4 nenhuma chamada inesperada (nada de invest_claim/accept) e sem erro', d.errors.length === 0, d.errors);
    await d.close();
  });

  // ===== AC5 =====
  await section('AC5: e-mail já cadastrado: tela idêntica byte a byte à do sucesso', async () => {
    const htmls = []; const titles = [];
    for (const [nome, resp] of [['novo', NOVO], ['ofuscado (identities vazio)', OFUSCADO], ['422 user_already_exists', EXISTE422]]) {
      const d = await open({ signup: () => resp, clock: 'frozen' });
      await d.irCriar(); await d.preencher();
      await d.page.click('button[type=submit]'); await d.h1(H1_VERIF);
      htmls.push(await d.html()); titles.push(await d.page.title());
      check(`AC5 ${nome}: estado "Verifique seu e-mail", 1 chamada, sem erro de JS/CSP (o 4xx simulado aparece como recurso falho)`, d.calls.signup.length === 1 && d.errors.filter((x) => !/Failed to load resource: the server responded with a status of 4\d\d/.test(x)).length === 0, d.errors);
      await d.close();
    }
    check('AC5 HTML (texto e estrutura) idêntico byte a byte entre os 3 casos', htmls[0] === htmls[1] && htmls[1] === htmls[2] && htmls[0].length > 200, htmls.map((x) => x.length));
    check('AC5 título do documento idêntico', new Set(titles).size === 1, titles);
  });

  // ===== AC6 =====
  await section('AC6: 500, queda de rede, 429 e senha fraca: mensagem, nova tentativa e dados mantidos', async () => {
    for (const [nome, falha, texto, retry] of [['500', ERRO500, T_REDE, true], ['queda de rede', REDE, T_REDE, true], ['429 over_email_send_rate_limit', LIMITE429, T_LIMITE, false]]) {
      const d = await open({ signup: (n) => (n === 1 ? falha : NOVO) }); const p = d.page;
      await d.irCriar(); await d.preencher();
      await p.click('button[type=submit]');
      await p.waitForFunction(() => document.querySelector('[role=alert] .iv-alert, [role=alert].iv-alert, .iv-msg[role=alert] > *'), null, { timeout: 6000 });
      check(`AC6 ${nome}: mensagem em role=alert`, (await d.alertText()).includes(texto), await d.alertText());
      check(`AC6 ${nome}: ${retry ? 'tem' : 'não tem'} "Tentar de novo"`, (await p.locator('button:has-text("Tentar de novo")').count()) === (retry ? 1 : 0));
      const keep = await p.evaluate(() => ({ s: document.getElementById('senha').value, a: document.getElementById('aceite').checked, e: document.getElementById('email').value }));
      check(`AC6 ${nome}: dados e senha permanecem até o sucesso`, keep.s === PWD && keep.a && keep.e === VALID.email.trim(), keep.a);
      check(`AC6 ${nome}: botão volta ao normal ("Criar conta", sem aria-busy)`, await p.evaluate(() => { const b = document.querySelector('button[type=submit]'); return b.textContent === 'Criar conta' && !b.hasAttribute('aria-busy'); }));
      check(`AC6 ${nome}: segue no formulário (sem tela de sucesso) e sem mensagem do servidor`, (await p.locator('h1').innerText()) === H1_CRIAR && !(await d.text()).match(/boom|rate limit exceeded|unexpected_failure/));
      if (retry) await p.click('button:has-text("Tentar de novo")'); else await p.click('button[type=submit]');
      await d.h1(H1_VERIF);
      check(`AC6 ${nome}: nova tentativa envia de novo (2 chamadas) e chega ao sucesso`, d.calls.signup.length === 2, d.calls.signup.length);
      await d.close();
    }
    const d = await open({ signup: (n) => (n === 1 ? FRACA : NOVO) }); const p = d.page;
    await d.irCriar(); await d.preencher(); await p.click('button[type=submit]');
    await p.waitForFunction(() => !document.getElementById('senha-err').hidden);
    const e = await p.evaluate(() => ({ t: document.getElementById('senha-err').textContent, f: document.activeElement.id, inv: document.getElementById('senha').getAttribute('aria-invalid'), v: document.getElementById('senha').value }));
    check('AC6 senha fraca segundo o Auth: "Escolha uma senha mais forte." no campo, foco, aria-invalid, senha mantida', e.t === 'Escolha uma senha mais forte.' && e.f === 'senha' && e.inv === 'true' && e.v === PWD, e);
    await d.close();
    const g = await open({ signup: () => ({ status: 400, json: { code: 400, error_code: 'validation_failed', msg: 'x' } }) });
    await g.irCriar(); await g.preencher(); await g.page.click('button[type=submit]');
    await g.page.waitForFunction(() => document.querySelector('.iv-msg[role=alert] > *'));
    check('AC6 outro erro do Auth: mensagem geral, sem texto do servidor', (await g.alertText()) === T_GERAL, await g.alertText());
    await g.close();
  });

  // ===== AC7 =====
  await section('AC7: o Auth devolve sessão no signUp: descartada, nada vincula, erro genérico', async () => {
    const d = await open({ signup: (n) => (n === 1 ? COM_SESSAO : NOVO) }); const p = d.page;
    await d.irCriar(); await d.preencher(); await p.click('button[type=submit]');
    await p.waitForFunction(() => document.querySelector('.iv-msg[role=alert] > *'));
    check('AC7 erro genérico, sem tela de sucesso', (await d.alertText()) === T_GERAL && (await p.locator('h1').innerText()) === H1_CRIAR, await d.alertText());
    await p.waitForTimeout(200);
    check('AC7 a sessão foi encerrada localmente (1 chamada de logout com scope=local)', d.calls.logout.length === 1 && new URL(d.calls.logout[0].url).searchParams.get('scope') === 'local', d.calls.logout.length);
    const s = await stor(p); const dom = await allFieldsText(p);
    check('AC7 nenhum token da sessão em storage, DOM ou console', !(s.local + s.session + dom).includes(SESS_ACCESS) && !(s.local + s.session + dom).includes(SESS_REFRESH) && !everyConsole.some((c) => c.includes('SESSAO')) && !/sb-.*auth-token/.test(s.local + s.session), s);
    check('AC7 nada vincula: nenhuma RPC além da consulta do convite', d.rpc.length === 1 && d.errors.length === 0, d.errors);
    await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    const second = d.calls.signup[1];
    check('AC7 depois do descarte, o cliente não reaproveita a sessão (2º signUp sem o token)', !JSON.stringify(second.headers).includes(SESS_ACCESS), Object.keys(second.headers));
    await d.close();
  });

  // ===== AC8 =====
  await section('AC8: reenvio com 60 s de espera e 3 por hora (relógio falso)', async () => {
    const d = await open({ clock: 'run' }); const p = d.page;
    await d.irCriar(); await d.preencher(); await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    const btn = p.locator('#invest .iv-actions button');
    check('AC8 logo após o envio: botão "Reenviar em 60 s" com aria-disabled', (await btn.innerText()).startsWith('Reenviar em ') && await btn.getAttribute('aria-disabled') === 'true' && (await btn.innerText()) === 'Reenviar em 60 s', await btn.innerText());
    await btn.click({ force: true }); await p.waitForTimeout(150);
    check('AC8 clique antes dos 60 s não chama o Auth', d.calls.resend.length === 0);
    await p.clock.fastForward(30000);
    check('AC8 a contagem anda (30 s depois: "Reenviar em 30 s")', await btn.innerText() === 'Reenviar em 30 s', await btn.innerText());
    check('AC8 contagem sem aria-live por segundo (nenhum aria-live; só regiões status/alert)', await p.locator('#invest [aria-live]').count() === 0 && (await d.statusText()) === '');
    await p.clock.fastForward(30500);
    check('AC8 aos 60 s libera: botão normal e anúncio único "Você já pode reenviar o e-mail."', await btn.innerText() === 'Reenviar e-mail' && await btn.getAttribute('aria-disabled') === null && (await d.statusText()) === 'Você já pode reenviar o e-mail.', [await btn.innerText(), await d.statusText()]);
    const bb = await btn.boundingBox();
    await p.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(300);
    check('AC8 1 chamada por clique (clique duplo = 1 chamada de resend)', d.calls.resend.length === 1, d.calls.resend.length);
    const rb = JSON.parse(d.calls.resend[0].body);
    check('AC8 resend: POST, type=signup, e-mail minúsculo, redirect para /#/entrar', d.calls.resend[0].method === 'POST' && rb.type === 'signup' && rb.email === EMAIL && new URL(d.calls.resend[0].url).searchParams.get('redirect_to') === ORIGIN + '/#/entrar', rb);
    check('AC8 mensagem "Enviamos de novo. Verifique também a caixa de spam." e nova espera', (await d.statusText()) === 'Enviamos de novo. Verifique também a caixa de spam.' && (await btn.innerText()) === 'Reenviar em 60 s', [await d.statusText(), await btn.innerText()]);
    for (let i = 2; i <= 3; i++) {
      await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
      check(`AC8 ${i}º reenvio da hora chamou o Auth (total ${i})`, d.calls.resend.length === i, d.calls.resend.length);
    }
    await p.clock.fastForward(61000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check(`AC8 4º reenvio na hora: "${T_LIM_REENVIO}" e nenhuma chamada nova`, d.calls.resend.length === 3 && (await d.alertText()) === T_LIM_REENVIO, [d.calls.resend.length, await d.alertText()]);
    check('AC8 (L3) contador por hora por navegador: localStorage (3 horários) e nada em sessionStorage', (await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).length, KEY_REENVIO)) === 3 && !(await stor(p)).session.includes('reenvio'));
    check('AC8 Entrar e Voltar ao convite continuam disponíveis no limite', await p.locator('#invest a:has-text("Entrar")').count() === 1 && await p.locator('#invest a:has-text("Voltar ao convite")').count() === 1);
    await p.clock.fastForward(3600000); await btn.click({ force: true }); await p.waitForTimeout(250);
    check('AC8 passada 1 hora, o reenvio volta a funcionar (4ª chamada)', d.calls.resend.length === 4, d.calls.resend.length);
    check('AC8 sem erro de console', d.errors.length === 0, d.errors);
    await d.close();
    // erros do reenvio
    for (const [nome, resp, texto, cool] of [['429 do Auth', LIMITE429, T_LIMITE, true], ['500', ERRO500, T_REDE, false], ['queda de rede', REDE, T_REDE, false]]) {
      const x = await open({ clock: 'run', resend: () => resp });
      await x.irCriar(); await x.preencher(); await x.page.click('button[type=submit]'); await x.h1(H1_VERIF);
      await x.page.clock.fastForward(61000);
      const b = x.page.locator('#invest .iv-actions button'); await b.click({ force: true }); await x.page.waitForTimeout(250);
      check(`AC8 reenvio com ${nome}: "${texto}" e ${cool ? 'nova espera' : 'sem espera (o botão é o "tentar de novo")'}`, (await x.alertText()) === texto && ((await b.getAttribute('aria-disabled')) === 'true') === cool, [await x.alertText(), await b.getAttribute('aria-disabled')]);
      await x.close();
    }
  });

  // ===== AC9 =====
  await section('AC9: hash do Auth (signup, erro, recovery): aviso uma vez, hash apagado, sem token em lugar nenhum, sem sessão', async () => {
    const casos = [
      ['type=signup com tokens', `#access_token=${SEG_ACCESS}&expires_in=3600&refresh_token=${SEG_REFRESH}&token_type=bearer&type=signup`, 'E-mail confirmado. Entre com seu e-mail e senha.', 'status'],
      ['error_code=otp_expired', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', 'Este link venceu ou já foi usado. Peça um novo.', 'alert'],
      ['erro qualquer', '#error_code=server_error&error=server_error', 'Este link venceu ou já foi usado. Peça um novo.', 'alert'],
      ['type=recovery', `#access_token=${SEG_ACCESS}&refresh_token=${SEG_REFRESH}&type=recovery&expires_in=3600`, null, null],
      ['DUPLO /#/entrar#...type=signup (M1)', `#/entrar#access_token=${SEG_ACCESS}&refresh_token=${SEG_REFRESH}&type=signup&expires_in=3600`, 'E-mail confirmado. Entre com seu e-mail e senha.', 'status'],
      ['DUPLO /#/entrar#...erro (M1)', '#/entrar#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', 'Este link venceu ou já foi usado. Peça um novo.', 'alert'],
      ['outro type (magiclink)', `#access_token=${SEG_ACCESS}&refresh_token=${SEG_REFRESH}&type=magiclink`, null, null],
    ];
    for (const [nome, hash, aviso, role] of casos) {
      const d = await open(); const p = d.page;
      const navUrls = []; p.on('framenavigated', (f) => { if (f === p.mainFrame()) navUrls.push(f.url()); });
      const destino = nome.includes('recovery') ? '#/nova-senha' : '#/entrar';
      await d.go(hash); await d.h1(destino === '#/entrar' ? H1_ENTRAR : 'Link inválido ou vencido'); /* 1.5: o token de teste não é um JWT; a tela de nova senha o recusa sem chamar o Auth */
      check(`AC9 ${nome}: a barra vai a ${destino}, sem o hash`, await p.evaluate(() => location.hash) === destino && !p.url().includes('access_token') && !p.url().includes('error'), p.url());
      const alerta = p.locator('#invest .iv-msg > .iv-alert');
      if (aviso) {
        check(`AC9 ${nome}: aviso "${aviso}" no alerta do topo (role=${role})`, await alerta.count() === 1 && (await alerta.innerText()).startsWith(aviso) && await p.locator('#invest .iv-msg').first().getAttribute('role') === role, await alerta.count());
        check(`AC9 ${nome}: o aviso aparece no topo do cartão, antes do formulário`, await p.evaluate(() => { const c = [...document.querySelector('#invest .iv-card').children]; const i = c.findIndex((e) => e.classList.contains('iv-msg')); return i >= 0 && i < c.findIndex((e) => e.tagName === 'FORM'); }));
      } else check(`AC9 ${nome}: nenhum aviso`, await alerta.count() === 0, await alerta.count());
      const rec = await p.evaluate((v) => import('/js/lib/recuperacao.js?v=' + v).then((m) => m.temTokens()), V);
      check(`AC9 ${nome}: nenhum token de recuperação sobra em memória depois da tela`, rec === false, rec);
      // uma vez só
      await d.setHash('#/convite'); await d.h1(H1_NO); await d.setHash('#/entrar'); await d.h1(H1_ENTRAR);
      check(`AC9 ${nome}: o aviso não volta ao revisitar #/entrar`, await p.locator('#invest .iv-msg > .iv-alert').count() === 0);
      const entries = await p.evaluate(() => (window.navigation ? window.navigation.entries().map((e) => e.url) : []));
      check(`AC9 ${nome}: nenhuma entrada do histórico guarda o hash (Navigation API)`, entries.length > 0 && entries.every((u) => !/access_token|error_code|SEGREDO/.test(u)), entries);
      const s = await stor(p); const dom = await allFieldsText(p);
      const segredos = [SEG_ACCESS, SEG_REFRESH];
      check(`AC9 ${nome}: nenhum token em storage, DOM, título`, segredos.every((x) => !(s.local + s.session + dom).includes(x)), s);
      check(`AC9 ${nome}: nenhum token em console`, !everyConsole.some((c) => segredos.some((x) => c.includes(x)) || /access_token|refresh_token/.test(c)));
      check(`AC9 ${nome}: nenhum token em URL, corpo ou Referer de requisição`, d.reqs.every((r) => segredos.every((x) => !r.url.includes(x) && !r.post.includes(x) && !r.referer.includes(x))));
      check(`AC9 ${nome}: nenhuma sessão criada (storage sem sb-*, nenhuma chamada ao Supabase)`, !/sb-|auth-token|supabase/i.test(s.local + s.session) && d.calls.signup.length + d.calls.resend.length + d.calls.logout.length + d.calls.rpc.length === 0 && d.reqs.every((r) => !r.url.includes(SB_HOST)), d.reqs.filter((r) => r.url.includes(SB_HOST)).length);
      check(`AC9 ${nome}: sem erro de console/CSP`, d.errors.length === 0, d.errors);
      await d.close();
    }
    // o hash com o convite na aba não mexe no convite
    const d = await open(); await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
    await d.page.evaluate((h) => { location.hash = h; }, `#access_token=${SEG_ACCESS}&type=signup`);
    await d.h1(H1_ENTRAR);
    check('AC9 hash do Auth com o convite na aba: aviso "confirmado" e o token do convite segue na aba', await d.page.locator('#invest .iv-msg > .iv-alert').innerText() === 'E-mail confirmado. Entre com seu e-mail e senha.' && await d.page.evaluate((k) => sessionStorage.getItem(k), KEY_TOKEN) === TOKEN);
    await d.close();
  });

  // ===== AC10 =====
  await section('AC10: a senha nunca aparece fora do corpo do signUp', async () => {
    const d = await open(); const p = d.page;
    await d.irCriar(); await d.preencher(); 
    // mostrar/ocultar não deixa a senha em atributo
    await p.click('.iv-toggle');
    check('Mostrar senha: type=text e aria-pressed=true; Ocultar volta', await p.evaluate(() => { const b = document.querySelector('.iv-toggle'); return document.getElementById('senha').type === 'text' && b.getAttribute('aria-pressed') === 'true' && b.textContent === 'Ocultar'; }));
    await p.click('.iv-toggle');
    check('Ocultar: type=password, aria-pressed=false', await p.evaluate(() => document.getElementById('senha').type === 'password' && document.querySelector('.iv-toggle').getAttribute('aria-pressed') === 'false'));
    await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    await p.clock; 
    const s = await stor(p); const dom = await allFieldsText(p);
    check('AC10 senha ausente do DOM (HTML, valores de campos, texto) e do título depois do envio', !dom.includes(PWD) && await p.locator('input[type=password], #senha').count() === 0, dom.length);
    check('AC10 senha ausente de localStorage e sessionStorage', !(s.local + s.session).includes(PWD), s);
    check('AC10 senha ausente do console', !everyConsole.some((c) => c.includes(PWD)));
    check('AC10 senha só no corpo do signUp (nenhuma outra URL, corpo, Referer)', d.reqs.filter((r) => r.post.includes(PWD)).length === 1 && d.reqs.find((r) => r.post.includes(PWD)).url.includes('/auth/v1/signup') && d.reqs.every((r) => !r.url.includes(PWD) && !r.referer.includes(PWD) && !decodeURIComponent(r.url).includes(PWD)));
    check('AC10 a URL da página não tem senha nem e-mail', !p.url().includes(PWD) && !p.url().includes('@'), p.url());
    check('AC10 e-mail do convite fora do console', !everyConsole.some((c) => c.toLowerCase().includes('exemplo.com')));
    await d.close();
  });

  // ===== AC11 =====
  await section('AC11: todos os links e botões levam ao destino; nenhuma tela sem saída; Voltar e F5', async () => {
    const d = await open(); const p = d.page;
    await d.irCriar();
    const hrefs = await p.$$eval('#invest a', (as) => as.map((a) => [a.textContent, a.getAttribute('href')]));
    check('formulário: destinos de Termos, Política, Já tenho conta, Voltar ao convite e rodapé', JSON.stringify(hrefs) === JSON.stringify([['Termos de uso', '#/termos'], ['Política de Privacidade', '#/privacidade'], ['Já tenho conta', '#/entrar'], ['Voltar ao convite', '#/convite'], ['Termos e Privacidade', '#/termos']]), hrefs);
    check('links do aceite abrem na mesma aba (sem target)', await p.$$eval('.iv-check a', (as) => as.every((a) => !a.target)));
    for (const [rot, dest, h1] of [['Termos de uso', '#/termos', 'Termos de uso'], ['Política de Privacidade', '#/privacidade', 'Política de Privacidade'], ['Já tenho conta', '#/entrar', H1_ENTRAR], ['Termos e Privacidade', '#/termos', 'Termos de uso']]) {
      await p.click(`#invest a:has-text("${rot}")`); await d.h1(h1);
      const saida = p.locator('#invest .iv-links a').first(); /* 1.8: nas telas legais a saída é o "Voltar"; #/entrar agora é a tela real da 1.3 (saída: Esqueci minha senha) */
      check(`"${rot}" leva a ${dest}, tela com saída (${await saida.innerText()})`, await p.evaluate(() => location.hash) === dest && !!(await saida.getAttribute('href')));
      await p.goBack(); await d.h1(H1_CRIAR);
      check(`Voltar de ${dest} reabre o formulário, sem nova consulta do convite`, d.rpc.length === 1, d.rpc.length);
    }
    await p.click('#invest a:has-text("Voltar ao convite")'); await d.h1(H1_OK);
    check('"Voltar ao convite" leva a #/convite e mostra o convite', await p.evaluate(() => location.hash) === '#/convite' && (await d.text()).includes('Maria Exemplo'));
    await p.click('#invest a:has-text("Criar conta")'); await d.h1(H1_CRIAR);
    await d.preencher(); await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    await p.click('#invest a:has-text("Voltar ao convite")'); await d.h1(H1_OK);
    check('Verifique: "Voltar ao convite" leva a #/convite', await p.evaluate(() => location.hash) === '#/convite');
    await p.goBack(); await d.h1(H1_CRIAR);
    check('Voltar do convite reabre o formulário vazio (a senha não volta)', await p.locator('#senha').inputValue() === '');
    await d.preencher(); await p.click('button[type=submit]'); await d.h1(H1_VERIF);
    await p.click('#invest a:has-text("Entrar")'); await d.h1(H1_ENTRAR);
    check('Verifique: "Entrar" leva a #/entrar', await p.evaluate(() => location.hash) === '#/entrar');
    await d.close();
    // carregando, erro de rede do convite e nova tentativa
    const e = await open({ rpc: (n) => (n <= 2 ? { status: 500, json: {} } : { json: VALID }) });
    await e.go('#/convite/' + TOKEN); await e.h1(H1_ERR);
    await e.setHash('#/criar'); await e.h1(H1_ERR);
    check('erro de rede do convite em #/criar: mensagem em role=alert e "Tentar de novo"', (await e.alertText()) === T_REDE && await e.page.locator('button:has-text("Tentar de novo")').count() === 1 && await focusedTag(e.page) === 'H1');
    await e.page.click('button:has-text("Tentar de novo")'); await e.h1(H1_CRIAR);
    check('"Tentar de novo" refaz a consulta e abre o formulário (3 chamadas ao todo, 2 falhas antes)', e.rpc.length === 3, e.rpc.length);
    await e.close();
    const l = await open({ rpc: () => ({ json: VALID, delay: 700 }) });
    await l.go('#/convite/' + TOKEN); await l.page.waitForTimeout(1000); await l.h1(H1_OK); await l.setHash('#/criar');
    await l.h1(H1_CRIAR);
    const l2 = await open({ rpc: () => ({ json: VALID, delay: 900 }) });
    await l2.go('#/convite/' + TOKEN); await l2.page.waitForFunction(() => document.querySelector('#invest h1'));
    await l2.h1('Abrindo seu convite…');
    check('estado carregando: "Abrindo seu convite…" com spinner role=status', await l2.page.locator('#invest .spinner[role=status]').count() === 1);
    await l.close(); await l2.close();
    // armazenamento bloqueado
    const b = await open({ noStorage: true }); await b.go('#/convite/' + TOKEN); await b.h1(H1_OK);
    await b.page.click('#invest a:has-text("Criar conta")'); await b.h1(H1_CRIAR);
    check('armazenamento bloqueado: aviso (role=status) no formulário e convite funcionando em memória', (await b.statusText()).includes('Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo.') && b.rpc.length === 1);
    await b.preencher(); await b.page.click('button[type=submit]'); await b.h1(H1_VERIF);
    const bb = b.page.locator('#invest .iv-actions button');
    await b.page.waitForTimeout(100);
    check('armazenamento bloqueado: aceite e contador de reenvio seguem em memória, sem erro', b.errors.length === 0 && (await bb.getAttribute('aria-disabled')) === 'true', b.errors);
    await b.close();
  });

  // ===== AC12 =====
  const SOMENTE = { ...EVIL };
  await section('AC12: 10 larguras + 160 px + celular deitado, e-mail de 200 caracteres e HTML no nome (capturas em ' + SHOTS + ')', async () => {
    check('o e-mail de teste tem 200 caracteres', LONGMAIL.length === 200, LONGMAIL.length);
    for (const w of [...WIDTHS, 160]) {
      const d = await open({ w, h: w >= 1024 ? 900 : 800, rpc: () => ({ json: SOMENTE }) });
      await d.page.exposeFunction('__pwned', () => { d.pwned = true; });
      await d.irCriar();
      const medidas = [];
      const med = async (nome) => { await d.page.waitForTimeout(60); const m = await d.page.evaluate(MEDIR); await d.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true }); medidas.push([nome, m]); };
      await med('criar-form');
      const ef = await d.page.evaluate(() => { const f = document.querySelector('.iv-emailfull'); return f ? f.textContent : null; });
      if (w === 320) check('AC12 e-mail completo visível, quebrado em linhas, abaixo do campo (nada cortado)', ef === LONGMAIL, ef && ef.length);
      await d.page.click('button[type=submit]'); await d.page.waitForSelector('.ferr:not([hidden])');
      await med('criar-erros');
      await d.preencher('x'.repeat(200), true); // senha longa
      await d.page.click('button[type=submit]'); await d.h1(H1_VERIF);
      await med('verifique');
      // erros de rede com botão
      const dr = await open({ w, rpc: () => ({ json: SOMENTE }), signup: () => ERRO500 });
      await dr.irCriar(); await dr.preencher(); await dr.page.click('button[type=submit]'); await dr.page.waitForSelector('.iv-msg[role=alert] > *');
      const mr = await dr.page.evaluate(MEDIR); medidas.push(['criar-erro-rede', mr]);
      const dp = await open({ w }); await dp.go('#/criar'); await dp.h1(H1_PRECISA); medidas.push(['precisa', await dp.page.evaluate(MEDIR)]);
      await dp.page.screenshot({ path: path.join(SHOTS, `precisa-${w}.png`), fullPage: true });
      const dv = await open({ w }); await dv.go('#access_token=' + SEG_ACCESS + '&type=signup'); await dv.h1(H1_ENTRAR); medidas.push(['aviso-confirmado', await dv.page.evaluate(MEDIR)]);
      for (const [nome, m] of medidas) check(`AC12 ${w}px ${nome}: scrollWidth ${m.sw} <= innerWidth ${m.vw}, nada fora da borda nem cortado`, m.sw <= m.vw && m.bad.length === 0, m.bad);
      check(`AC12 ${w}px: nada executado (HTML do nome do convite) e sem erro`, !(await d.page.evaluate(() => window.__pwn === 1)) && !d.pwned && !(await d.page.locator('img[src="x"]').count()) && d.errors.length === 0 && dr.errors.every((x) => /Failed to load resource: the server responded with a status of 500/.test(x)), [d.errors, dr.errors]);
      await d.close(); await dr.close(); await dp.close(); await dv.close();
    }
    // celular deitado
    const d = await open({ w: 667, h: 320, rpc: () => ({ json: SOMENTE }) });
    await d.irCriar(); const m = await d.page.evaluate(MEDIR);
    check('AC12 celular deitado 667x320: sem rolagem horizontal e sem corte', m.sw <= m.vw && m.bad.length === 0, m);
    await d.close();
    lines.push('  (zoom 200% em 320 px simulado como viewport de 160 px)');
  });

  await section('AC12: teclado virtual simulado (viewport reduzido) não cobre o campo ativo nem o botão', async () => {
    for (const [w, h] of [[390, 300], [320, 260], [667, 220]]) {
      const d = await open({ w, h }); const p = d.page;
      await d.irCriar();
      const visivel = (sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, ok: r.top >= 0 && r.bottom <= window.innerHeight }; }, sel);
      for (const sel of ['#senha', '.iv-toggle', '#aceite', 'button[type=submit]']) {
        await p.locator(sel).focus(); await p.waitForTimeout(30);
        const v = await visivel(sel);
        check(`AC12 ${w}x${h}: ao focar ${sel} ele fica inteiro dentro da área visível`, v.ok, v);
      }
      await p.fill('#senha', '123'); await p.locator('button[type=submit]').focus(); await p.keyboard.press('Enter');
      await p.waitForTimeout(80);
      check(`AC12 ${w}x${h}: erro de validação deixa o campo com foco visível`, (await visivel('#senha')).ok && await focusedId(p) === 'senha', await focusedId(p));
      await d.close();
    }
  });

  // ===== AC13 =====
  await section('AC13: só teclado, foco visível, rótulos, descrições, alvos, títulos', async () => {
    const d = await open(); const p = d.page;
    await d.irCriar();
    check('h1 "Criar conta" recebe o foco ao abrir', await focusedTag(p) === 'H1');
    const ordem = [];
    for (let i = 0; i < 10; i++) {
      await p.keyboard.press('Tab');
      ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.id || a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; }));
    }
    const nomes = ordem.map((o) => o[0]);
    check('Tab percorre: e-mail, senha, Mostrar, aceite, Termos, Política, Criar conta, Já tenho conta, Voltar ao convite, rodapé', JSON.stringify(nomes) === JSON.stringify(['email', 'senha', 'Mostrar', 'aceite', 'Termos de uso', 'Política de Privacidade', 'Criar conta', 'Já tenho conta', 'Voltar ao convite', 'Termos e Privacidade']), nomes);
    check('foco visível (sombra de foco) em cada parada', ordem.every((o) => o[1] && o[2]), ordem.filter((o) => !(o[1] && o[2])));
    const rot = await p.evaluate(() => [...document.querySelectorAll('#invest input')].map((i) => [i.id, !!document.querySelector(`label[for="${i.id}"]`), (i.getAttribute('aria-describedby') || '').split(' ').filter(Boolean).every((x) => document.getElementById(x))]));
    check('todo campo tem label[for] e aria-describedby apontando para ids existentes', rot.every((r) => r[1] && r[2]), rot);
    check('alvos de 44 px (links, botões, campos e rótulo da caixa de aceite; links no meio da frase do aceite ficam fora, WCAG 2.5.8)', (await p.evaluate(ALVOS)).length === 0, await p.evaluate(ALVOS));
    // fluxo todo pelo teclado
    await p.reload(); await d.h1(H1_CRIAR);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); // e-mail, senha
    await p.keyboard.type(PWD);
    await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); // Mostrar
    check('Enter no botão Mostrar alterna a senha (aria-pressed=true)', await p.evaluate(() => document.getElementById('senha').type === 'text' && document.querySelector('.iv-toggle').getAttribute('aria-pressed') === 'true'));
    await p.keyboard.press('Tab'); await p.keyboard.press('Space');
    check('Espaço marca o aceite', await p.evaluate(() => document.getElementById('aceite').checked));
    await p.locator('#senha').focus(); await p.keyboard.press('Enter');
    await d.h1(H1_VERIF);
    check('Enter na senha envia o formulário (1 chamada) e o h1 do novo estado recebe o foco', d.calls.signup.length === 1 && await focusedTag(p) === 'H1');
    await p.keyboard.press('Tab');
    check('Tab no estado "Verifique": vai ao botão Reenviar (focável mesmo em espera, aria-disabled)', (await p.evaluate(() => document.activeElement.textContent)).startsWith('Reenviar'));
    check('alvos de 44 px no estado "Verifique"', (await p.evaluate(ALVOS)).length === 0, await p.evaluate(ALVOS));
    await d.close();
    // títulos únicos
    const tit = [];
    const a = await open(); await a.irCriar(); tit.push(await a.page.title());
    await a.preencher(); await a.page.click('button[type=submit]'); await a.h1(H1_VERIF); tit.push(await a.page.title()); await a.close();
    const b = await open(); await b.go('#/criar'); await b.h1(H1_PRECISA); tit.push(await b.page.title()); check('alvos de 44 px em "Precisa de convite"', (await b.page.evaluate(ALVOS)).length === 0); await b.close();
    const c = await open({ rpc: () => ({ status: 500, json: {} }) }); await c.go('#/convite/' + TOKEN); await c.h1(H1_ERR); await c.setHash('#/criar'); await c.h1(H1_ERR); tit.push(await c.page.title()); await c.close();
    check('document.title único por tela e terminado em "Lottus Invest"', new Set(tit).size === tit.length && tit.every((t) => /· Lottus Invest$/.test(t)), tit);
    // contraste
    for (const scheme of ['light', 'dark']) {
      const estados = [
        ['formulário', null, async (x) => { await x.irCriar(); }],
        ['formulário com erros', null, async (x) => { await x.irCriar(); await x.page.click('button[type=submit]'); }],
        ['erro 500 com botão', { signup: () => ERRO500 }, async (x) => { await x.irCriar(); await x.preencher(); await x.page.click('button[type=submit]'); await x.page.waitForSelector('.iv-msg[role=alert] > *'); }],
        ['Verifique (espera)', null, async (x) => { await x.irCriar(); await x.preencher(); await x.page.click('button[type=submit]'); await x.h1(H1_VERIF); }],
        ['Verifique (liberado, aviso ok)', null, async (x) => { await x.irCriar(); await x.preencher(); await x.page.click('button[type=submit]'); await x.h1(H1_VERIF); await x.page.clock.fastForward(61000); await x.page.waitForSelector('.iv-alert.ok'); }],
        ['Precisa de convite', null, async (x) => { await x.go('#/criar'); await x.h1(H1_PRECISA); }],
        ['aviso confirmado', null, async (x) => { await x.go('#access_token=' + SEG_ACCESS + '&type=signup'); await x.h1(H1_ENTRAR); }],
        ['aviso link vencido', null, async (x) => { await x.go('#error_code=otp_expired'); await x.h1(H1_ENTRAR); }],
        ['aviso armazenamento bloqueado', null, async (x) => { await x.go('#/convite/' + TOKEN); await x.h1(H1_OK); await x.setHash('#/criar'); await x.h1(H1_CRIAR); }],
      ];
      for (const [nome, opts, fn] of estados) {
        const x = await open({ scheme, clock: 'run', noStorage: nome.includes('armazenamento'), ...(opts || {}) });
        await fn(x);
        const baixos = await x.page.evaluate(CONTRASTE);
        check(`AC13 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        await x.close();
      }
    }
  });

  // ===== AC14 =====
  await section('AC14: CSP, cabeçalhos, nada fora de apps/invest e scripts/invest-local', async () => {
    const d = await open(); const resp = await d.page.goto(ORIGIN + '/#/criar'); await d.page.waitForSelector('#invest h1');
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC14 CSP estrita presente (sem unsafe-inline/eval, connect-src só o projeto, frame-ancestors none)', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC14 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    await d.close();
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const versoes = new Set();
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' || e.name === 'img' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
    for (const f of [...walk(ROOT)].filter((x) => /\.(js|css|html)$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=(\w+)/g)) versoes.add(m[1]);
    check('versão de cache única (?v=' + V + ') em index.html, CSS e todos os imports', versoes.size === 1 && versoes.has(V), [...versoes]);
    const preload = require("./alcance.cjs").alcancaveis(ROOT); /* pré-carregados + telas por import() dinâmico */
    const real = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => !f.startsWith('js/vendor') && f !== 'js/config.js');
    check('index.html pré-carrega todos os módulos novos (criar, aviso, campos, aceite, reenvio, convite-dados)', real.every((f) => preload.includes(f)), real.filter((f) => !preload.includes(f)));
    let status = '';
    try { status = execSync('git status --porcelain', { cwd: REPO }).toString(); } catch (e) { status = null; }
    if (status === null) lines.push('  (git indisponível: verificação de arquivos alterados pulada)');
    else {
      const fora = status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((f) => !/^(apps\/invest\/|scripts\/invest-local\/|docs\/agente\/invest\/)/.test(f));
      check('AC14 nada alterado fora de apps/invest, scripts/invest-local (e docs/agente/invest)', fora.length === 0, fora);
    }
  });

  // ===== global: console, rede e Referer =====
  await section('Global: nenhum segredo em console, URL ou Referer; nada saiu da máquina', async () => {
    const segredos = [PWD, SEG_ACCESS, SEG_REFRESH, SESS_ACCESS, SESS_REFRESH, TOKEN];
    check('nenhuma mensagem de console contém senha, token do hash, token de sessão ou token do convite', !everyConsole.some((c) => segredos.some((s) => c.includes(s))), everyConsole.filter((c) => segredos.some((s) => c.includes(s))));
    check('nenhuma URL de requisição contém senha, token do hash ou token do convite', !everyUrl.some((u) => segredos.some((s) => u.includes(s) || decodeURIComponent(u).includes(s))));
    check('nenhum Referer contém segredo', !everyReferer.some((r) => segredos.some((s) => r.includes(s)) || r.includes('iv_')));
    check('só a senha vai no corpo, e só do signUp (nenhum outro corpo a contém)', everyPost.filter((r) => r.post.includes(PWD)).every((r) => r.url.includes('/auth/v1/signup')));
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
