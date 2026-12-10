#!/usr/bin/env node
// Teste de navegador da seção Invest 1.1 (Convite), AC1 a AC12.
// Serve apps/invest estaticamente com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota
// (só a RPC invest_invite_get). Nenhuma requisição sai da máquina; nada toca produção.
// Uso: node scripts/invest-local/convite.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const KEY = 'lottus.invest.convite';
const TOKEN = 'iv_' + 'a1b2c3d4e5f6'.repeat(4); // iv_ + 48 hex (dado fictício)
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const VALID = { name: 'Maria Exemplo', email: 'maria@exemplo.com.br', fund: 'Fundo Exemplo I', internal_note: 'NAO-MOSTRAR', id: '00000000-0000-0000-0000-000000000000' };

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

// ---------- abertura de página com Supabase simulado ----------
const everyUrl = []; const everyConsole = []; const everyReferer = []; const strayAll = [];
let browser; let ORIGIN; let SHOTS;

async function open({ w = 390, h = 800, scheme = 'light', respond, noStorage } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const d = { ctx, rpc: [], errors: [], titles: [], js: [], respond: respond || (() => ({ json: VALID })) };
  if (noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('bloqueado'); } }); });
  await ctx.addInitScript(() => {
    window.__cls = 0; window.__lcp = 0;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch (e) { /* sem suporte */ }
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) { /* sem suporte */ }
  });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.continue();
    d.errors.push('requisição externa: ' + u); strayAll.push(u);
    return route.abort();
  });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.pathname === '/rest/v1/rpc/invest_invite_get') {
      d.rpc.push({ url: req.url(), method: req.method(), body: req.postData(), headers: req.headers() });
      const r = d.respond(d.rpc.length);
      if (r.abort) return route.abort('failed');
      return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) });
    }
    d.errors.push('chamada Supabase inesperada: ' + req.method() + ' ' + u.pathname); strayAll.push(req.url());
    return route.fulfill({ status: 404, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  const page = await ctx.newPage();
  d.page = page;
  page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
  page.on('console', (m) => { everyConsole.push(m.text()); if (m.type() === 'error') d.errors.push('console: ' + m.text()); });
  page.on('request', (r) => { everyUrl.push(r.url()); everyReferer.push(r.headers().referer || ''); });
  page.on('response', (r) => { if (r.url().startsWith(ORIGIN) && /\.js(\?|$)/.test(r.url())) d.js.push(r.body().then((b) => [r.url(), b]).catch(() => null)); });
  d.close = () => ctx.close();
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.setHash = (hash) => page.evaluate((x) => { location.hash = x; }, hash);
  d.h1 = (t) => page.waitForFunction((x) => { const e = document.querySelector('#invest h1'); return e && e.textContent === x; }, t, { timeout: 6000 });
  d.text = () => page.innerText('#invest');
  d.title = async () => { const t = await page.title(); d.titles.push(t); return t; };
  return d;
}
const H1_OK = 'Você foi convidado(a)';
const H1_NO = 'Convite indisponível';
const H1_ERR = 'Não foi possível abrir o convite';
const H1_SOON = 'Esta etapa ainda não está disponível';
const H1_ENTRAR = 'Entrar';
const H1_CRIAR = 'Criar conta'; // seção 1.2
const H1_PRECISA = 'Para criar a conta é preciso um convite do fundo';
const focusedTag = (p) => p.evaluate(() => (document.activeElement ? document.activeElement.tagName : ''));

async function section(name, fn) {
  lines.push('# ' + name);
  try { await fn(); } catch (e) { fail++; lines.push('  FALHA ' + name + ' (exceção): ' + String(e.message).split('\n')[0]); }
}

// medida de rolagem horizontal e de elementos fora da borda / cortados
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
  const full = document.querySelector('.iv-emailfull:not([hidden])'); /* campo de texto rola por dentro; o e-mail longo aparece inteiro abaixo (1.2 e 1.3) */
  if (full && full.scrollWidth > full.clientWidth + 1) bad.push('iv-emailfull cortado');
  return { sw: document.documentElement.scrollWidth, vw: window.innerWidth, bad: bad.slice(0, 6) };
};

// contraste: cor do texto contra o primeiro fundo opaco acima (WCAG)
const CONTRASTE = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.99) return c; } return parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255 }; };
  const out = [];
  for (const el of document.querySelectorAll('#invest h1, #invest p, #invest a, #invest button, #invest strong')) {
    if (!el.getClientRects().length || !(el.textContent || '').trim()) continue;
    const fg = parse(getComputedStyle(el).color); const bg = bgOf(el);
    if (!fg) continue;
    const l1 = lum(fg); const l2 = lum(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio < 4.5) out.push(el.tagName.toLowerCase() + ' ' + ratio.toFixed(2));
  }
  return out;
};

(async () => {
  const srv = await serve();
  ORIGIN = `http://127.0.0.1:${srv.address().port}`;
  SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'invest-convite-'));
  browser = await chromium.launch({ args: ['--no-sandbox'] });
  let jsGz = null;

  // ===== AC1, AC10, AC11, AC12: convite válido =====
  await section('AC1/AC10/AC11/AC12: convite válido, token fora da barra, do histórico e da rede', async () => {
    const d = await open();
    const p = d.page;
    const navUrls = []; p.on('framenavigated', (f) => { if (f === p.mainFrame()) navUrls.push(f.url()); });
    const resp = await p.goto(ORIGIN + '/#/convite/' + TOKEN);
    await d.h1(H1_OK);
    const txt = await d.text();
    check('AC1 mostra nome, e-mail e fundo', txt.includes(VALID.name) && txt.includes(VALID.email) && txt.includes(VALID.fund), txt);
    check('AC1 frase exata do corpo', await p.locator('#invest p').first().innerText() === `Convite para ${VALID.name}, e-mail ${VALID.email}, do fundo ${VALID.fund}.`);
    check('AC1/AC10 só nome, e-mail e fundo: campos extras da resposta não aparecem', !/NAO-MOSTRAR|0000-0000/.test(txt));
    check('AC1 nenhum valor, taxa, oferta ou rendimento', !/(R\$|taxa|oferta|rendimento|recomend|valor|%)/i.test(txt), txt);
    check('AC1 textos fixos', txt.includes('Crie sua conta com este e-mail para consultar seus investimentos.') && txt.includes('Criar conta') && txt.includes('Já tenho conta') && txt.includes('Termos e Privacidade'));
    check('AC1 a barra virou #/convite', await p.evaluate(() => location.hash) === '#/convite');
    check('AC1 a URL atual não tem o token', !p.url().includes(TOKEN), p.url());
    const entries = await p.evaluate(() => (window.navigation ? window.navigation.entries().map((e) => e.url) : null));
    check('AC1/AC10 nenhuma entrada do histórico guarda o token (Navigation API)', entries === null ? false : entries.every((u) => !u.includes(TOKEN)), entries);
    check('AC1 sem nova entrada de histórico (1 entrada)', entries && entries.length === 1, entries && entries.length);
    check('AC10 sessionStorage guarda o token e localStorage não', await p.evaluate((k) => sessionStorage.getItem(k), KEY) === TOKEN && await p.evaluate(() => { let s = ''; for (let i = 0; i < localStorage.length; i++) s += localStorage.key(i) + localStorage.getItem(localStorage.key(i)); return s; }).then((s) => !s.includes('iv_')));
    check('RPC chamada uma vez só (única chamada de rede ao Supabase)', d.rpc.length === 1, d.rpc.length);
    check('RPC: POST em invest_invite_get, token só no corpo', d.rpc[0].method === 'POST' && !d.rpc[0].url.includes(TOKEN) && JSON.parse(d.rpc[0].body).p_token === TOKEN && Object.keys(JSON.parse(d.rpc[0].body)).join() === 'p_token', d.rpc[0].url);
    check('AC10 sem Referer na RPC', !(d.rpc[0].headers.referer || '').includes('iv_'), d.rpc[0].headers.referer);
    check('AC10 a RPC não foi pedida pela URL com o token', d.rpc.every((r) => !r.url.includes('iv_')));
    // volta: Criar conta e Voltar
    await p.click('text=Criar conta');
    await d.h1(H1_CRIAR);
    await p.goBack();
    await d.h1(H1_OK);
    check('AC1 Voltar mostra #/convite, sem o token', await p.evaluate(() => location.hash) === '#/convite' && !p.url().includes('iv_'));
    check('voltar de #/criar não gasta nova consulta (cache da aba)', d.rpc.length === 1, d.rpc.length);
    // F5 (AC4)
    await p.reload();
    await d.h1(H1_OK);
    check('AC4 F5 em #/convite mantém o convite', (await d.text()).includes(VALID.name) && d.rpc.length === 2, d.rpc.length);
    check('AC4 a RPC do F5 usou o token da aba', JSON.parse(d.rpc[1].body).p_token === TOKEN);
    // AC11
    const csp = resp.headers()['content-security-policy'] || '';
    check('AC11 CSP estrita no documento', /script-src 'self';/.test(csp) && !/unsafe-inline|unsafe-eval/.test(csp) && /connect-src 'self' https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co;/.test(csp) && !/brasilapi|googleapis|cdn/.test(csp) && /frame-ancestors 'none'/.test(csp), csp);
    check('AC11 no-store, noindex e no-referrer nos cabeçalhos', resp.headers()['cache-control'] === 'no-store' && /noindex/.test(resp.headers()['x-robots-tag'] || '') && resp.headers()['referrer-policy'] === 'no-referrer');
    check('AC11 sem erro de console, de JS ou de CSP', d.errors.length === 0, d.errors);
    const meta = await p.evaluate(() => ({ lang: document.documentElement.lang, robots: document.querySelector('meta[name=robots]').content, ref: document.querySelector('meta[name=referrer]').content, inline: [...document.scripts].filter((s) => !s.src).length, ext: [...document.querySelectorAll('script[src],link[href]')].map((e) => e.src || e.href).filter((u) => !u.startsWith(location.origin)) }));
    check('index: lang pt-BR, noindex, referrer no-referrer, sem script inline nem recurso externo', meta.lang === 'pt-BR' && /noindex/.test(meta.robots) && meta.ref === 'no-referrer' && meta.inline === 0 && meta.ext.length === 0, meta);
    // AC12
    const files = [...new Map((await Promise.all(d.js)).filter(Boolean)).entries()]; // sem repetir o que o F5 recarregou
    const gz = files.map(([u, b]) => [u.replace(ORIGIN, '').split('?')[0], zlib.gzipSync(b).length]);
    const total = gz.reduce((s, x) => s + x[1], 0);
    jsGz = { gz, total };
    check('AC12 JS inicial comprimido (gzip) <= 200 KB', total <= 200 * 1024, total);
    const perf = await p.evaluate(() => ({ cls: window.__cls, lcp: window.__lcp }));
    check('CLS <= 0,1 (medido local, sem rede lenta)', perf.cls <= 0.1, perf);
    jsGz.perf = perf;
    // AC10: o título muda por tela
    await d.title();
    await d.close();
  });

  // ===== AC2/AC3: indisponível =====
  await section('AC2/AC3: convite indisponível (null, limite, malformado, sem token)', async () => {
    const casos = [['null (inexistente, vencido, usado ou limite excedido)', TOKEN, () => ({ json: null })], ['limite excedido (null)', TOKEN, () => ({ json: null })]];
    const textos = [];
    for (const [nome, tok, resp] of casos) {
      const d = await open({ respond: resp });
      await d.go('#/convite/' + tok); await d.h1(H1_NO);
      const t = await d.text(); textos.push(t);
      check(`AC2 ${nome}: tela indisponível, 1 chamada, sem dizer a causa`, d.rpc.length === 1 && !/vencid[oa]s?[,.]? (porque|pois)|inexistente|limite/i.test(t.replace('Ele pode ter vencido ou já ter sido usado.', '')), t);
      check(`AC2 ${nome}: token apagado da aba`, await d.page.evaluate((k) => sessionStorage.getItem(k), KEY) === null);
      check(`AC2 ${nome}: sem erro de console`, d.errors.length === 0, d.errors);
      await d.close();
    }
    const ruins = ['iv_xyz', 'iv_' + 'A1B2C3D4E5F6'.repeat(4), 'iv_' + 'a1b2c3d4e5f6'.repeat(4) + '0', 'iv_' + 'a1b2c3d4e5f6'.repeat(4).slice(1), 'xx_' + 'a1b2c3d4e5f6'.repeat(4), '', '%E0%A4%A', 'iv_' + 'g'.repeat(48)];
    for (const tok of ruins) {
      const d = await open();
      await d.go('#/convite/' + tok); await d.h1(H1_NO);
      const t = await d.text(); textos.push(t);
      check(`AC2 malformado "${tok.slice(0, 14)}": indisponível, 0 chamada, barra #/convite`, d.rpc.length === 0 && await d.page.evaluate(() => location.hash) === '#/convite' && d.errors.length === 0, { rpc: d.rpc.length, e: d.errors });
      await d.close();
    }
    check('AC2 a tela é idêntica em todos os casos', new Set(textos).size === 1, [...new Set(textos)].length);
    const d = await open();
    await d.go('#/convite'); await d.h1(H1_NO);
    check('AC3 #/convite sem token: indisponível, sem chamada de rede', d.rpc.length === 0);
    check('AC3 tem saída: Entrar e Pedir novo convite', await d.page.locator('a:has-text("Entrar")').getAttribute('href') === '#/entrar' && await d.page.locator('a:has-text("Pedir novo convite")').getAttribute('href') === '#/sem-acesso');
    await d.close();
    // token malformado não reaproveita token anterior da aba
    const d2 = await open();
    await d2.go('#/convite/' + TOKEN); await d2.h1(H1_OK);
    await d2.setHash('#/convite/iv_ruim'); await d2.h1(H1_NO);
    check('AC2 malformado depois de válido limpa o token da aba e não chama a RPC', d2.rpc.length === 1 && await d2.page.evaluate((k) => sessionStorage.getItem(k), KEY) === null);
    await d2.close();
  });

  // ===== AC5: dados longos e HTML =====
  const LONG = { name: 'N'.repeat(70) + ' <b>x</b>', email: 'e'.repeat(70) + '@' + 'd'.repeat(70) + '.com.br', fund: 'F'.repeat(70) + '<img src=x onerror=window.__pwn=1>' };
  await section('AC5: dados de 60+ caracteres sem espaço e HTML injetado', async () => {
    for (const w of [320, 1280]) {
      const d = await open({ w, respond: () => ({ json: LONG }) });
      await d.page.exposeFunction('__pwned', () => { d.pwned = true; });
      await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
      await d.page.waitForTimeout(300);
      const r = await d.page.evaluate(() => ({ pwn: window.__pwn === 1, img: !!document.querySelector('#invest img[src="x"]'), b: !!document.querySelector('#invest p b'), txt: document.querySelector('#invest p').textContent }));
      check(`AC5 @${w}: nada executado nem criado como elemento`, !r.pwn && !r.img && !r.b && !d.pwned, r);
      check(`AC5 @${w}: texto literal completo (nada cortado)`, r.txt.includes(LONG.name) && r.txt.includes(LONG.email) && r.txt.includes(LONG.fund), r.txt);
      const m = await d.page.evaluate(MEDIR);
      check(`AC5 @${w}: sem rolagem horizontal nem corte`, m.sw <= m.vw && m.bad.length === 0, m);
      check(`AC5 @${w}: sem erro`, d.errors.length === 0, d.errors);
      await d.close();
    }
  });

  // ===== AC6: erro de rede =====
  await section('AC6: erro 500 e falha de rede com "Tentar de novo"', async () => {
    for (const [nome, falha] of [['500', () => ({ status: 500, json: { message: 'boom' } })], ['rede', () => ({ abort: true })]]) {
      const d = await open({ respond: (n) => (n === 1 ? falha() : { json: VALID }) });
      await d.go('#/convite/' + TOKEN); await d.h1(H1_ERR);
      const alert = await d.page.locator('[role=alert]').innerText();
      check(`AC6 ${nome}: mensagem em role=alert`, alert === 'Não foi possível concluir agora. Verifique sua conexão.', alert);
      check(`AC6 ${nome}: h1 recebe o foco`, await focusedTag(d.page) === 'H1');
      check(`AC6 ${nome}: token continua na aba (permite repetir)`, await d.page.evaluate((k) => sessionStorage.getItem(k), KEY) === TOKEN);
      await d.page.click('button:has-text("Tentar de novo")');
      await d.h1(H1_OK);
      check(`AC6 ${nome}: "Tentar de novo" repete a chamada e mostra o convite`, d.rpc.length === 2 && (await d.text()).includes(VALID.name), d.rpc.length);
      check(`AC6 ${nome}: sem token no console`, !everyConsole.some((c) => c.includes('iv_')));
      await d.close();
    }
    // resposta mal formada (não objeto) = indisponível, não quebra
    const d = await open({ respond: () => ({ json: [1, 2] }) });
    await d.go('#/convite/' + TOKEN); await d.h1(H1_NO);
    check('resposta inesperada (lista) vira "Convite indisponível"', true);
    await d.close();
  });

  // ===== armazenamento bloqueado =====
  await section('Armazenamento bloqueado: só memória, com aviso', async () => {
    const d = await open({ noStorage: true });
    await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
    const t = await d.text();
    check('aviso de armazenamento bloqueado exibido (role=status)', t.includes('Seu navegador está bloqueando o armazenamento. Se você recarregar esta página, abra o link do e-mail de novo.') && await d.page.locator('[role=status]').count() === 1);
    check('convite mostrado mesmo assim, sem erro', t.includes(VALID.name) && d.errors.length === 0, d.errors);
    await d.page.reload(); await d.h1(H1_NO);
    check('ao recarregar sem armazenamento: indisponível com saída (não tela vazia)', true);
    await d.close();
  });

  // ===== AC7: vínculos =====
  await section('AC7: todo botão e link leva ao destino previsto', async () => {
    const d = await open();
    await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
    const hrefs = await d.page.$$eval('#invest a', (as) => as.map((a) => [a.textContent, a.getAttribute('href')]));
    check('convite válido: Criar conta, Já tenho conta e Termos com os destinos da especificação', JSON.stringify(hrefs) === JSON.stringify([['Criar conta', '#/criar'], ['Já tenho conta', '#/entrar'], ['Termos e Privacidade', '#/termos']]), hrefs);
    for (const [rot, dest] of [['Criar conta', '#/criar'], ['Já tenho conta', '#/entrar'], ['Termos e Privacidade', '#/termos']]) {
      await d.page.click(`#invest a:has-text("${rot}")`);
      await d.h1(dest === '#/criar' ? H1_CRIAR : dest === '#/entrar' ? H1_ENTRAR : 'Termos de uso');
      if (dest === '#/entrar') { /* a 1.3 é a tela real: com convite na aba traz o e-mail do convite; a volta é a do navegador */
        check(`"${rot}" leva a ${dest} (formulário de entrada com o e-mail do convite)`, await d.page.evaluate(() => location.hash) === dest && await d.page.locator('#email').inputValue() === 'maria@exemplo.com.br');
        await d.page.goBack(); await d.h1(H1_OK);
        check(`volta de ${dest} reabre o convite (token da aba)`, (await d.text()).includes(VALID.name));
        continue;
      }
      const back = dest === '#/criar' ? d.page.locator('#invest a.iv-link:has-text("Voltar ao convite")') : d.page.locator('#invest a.iv-link:text-is("Voltar")'); /* 1.8: #/termos é a tela real; "Voltar" leva à origem */
      check(`"${rot}" leva a ${dest} (${dest === '#/criar' ? 'formulário' : 'Termos, 1.8'}, com volta ao convite)`, await d.page.evaluate(() => location.hash) === dest && await back.innerText() === (dest === '#/criar' ? 'Voltar ao convite' : 'Voltar') && await back.getAttribute('href') === '#/convite');
      await back.click(); await d.h1(H1_OK);
      check(`volta de ${dest} reabre o convite (token da aba)`, (await d.text()).includes(VALID.name));
    }
    await d.close();

    const n = await open({ respond: () => ({ json: null }) });
    await n.go('#/convite/' + TOKEN); await n.h1(H1_NO);
    for (const [rot, dest] of [['Entrar', '#/entrar'], ['Pedir novo convite', '#/sem-acesso']]) {
      await n.page.click(`#invest a:has-text("${rot}")`);
      await n.h1(dest === '#/entrar' ? H1_ENTRAR : 'Sem acesso por enquanto'); /* 1.7: #/sem-acesso é a tela real (variante "precisa de convite") */
      check(`indisponível: "${rot}" leva a ${dest}`, await n.page.evaluate(() => location.hash) === dest);
      const b = n.page.locator(dest === '#/entrar' ? '#invest .iv-links a' : '#invest a.btn').first();
      check(`${dest} sem convite tem saída (${await b.innerText()})`, await b.getAttribute('href') !== null);
      await n.page.goBack(); await n.h1(H1_NO);
    }
    await n.close();

    // todas as rotas futuras, sem convite
    const titulos = new Set();
    for (const r of ['#/entrar', '#/criar', '#/recuperar', '#/nova-senha', '#/sem-acesso', '#/termos', '#/privacidade', '#/conta', '#/inexistente', '']) {
      const x = await open();
      await x.go(r);
      await x.page.waitForFunction(() => document.querySelector('#invest h1'));
      const h1 = await x.page.locator('#invest h1').innerText();
      const hash = await x.page.evaluate(() => location.hash);
      const eEntrar = r === '#/entrar' || r === '' || r === '#/conta'; /* a guarda leva #/conta ao formulário da 1.3 */
      const btn = x.page.locator(eEntrar || r === '#/recuperar' || r === '#/termos' || r === '#/privacidade' ? '#invest .iv-links a' : '#invest a.btn').first(); /* 1.8: nas telas legais a saída é o "Voltar" */
      const [rot, href] = [await btn.innerText(), await btn.getAttribute('href')];
      const esperado = r === '#/inexistente' ? 'Página não encontrada' : r === '#/criar' ? H1_PRECISA : r === '#/recuperar' ? 'Recuperar senha' : r === '#/nova-senha' ? 'Link inválido ou vencido' : r === '#/sem-acesso' ? 'Sem acesso por enquanto' /* 1.7 */ : r === '#/termos' ? 'Termos de uso' : r === '#/privacidade' ? 'Política de Privacidade' /* 1.8 */ : eEntrar ? H1_ENTRAR : H1_SOON;
      check(`rota "${r || '(raiz)'}" -> ${hash}: "${h1}" com saída "${rot}" -> ${href}`, h1 === esperado && !!href && (r !== '#/conta' || hash === '#/entrar') && (r !== '' || hash === '#/entrar'));
      await btn.click();
      await x.page.waitForFunction(() => document.querySelector('#invest h1'));
      check(`  a saída de "${r || '(raiz)'}" leva a ${href}`, await x.page.evaluate(() => location.hash) === href);
      titulos.add(await x.page.title());
      await x.close();
    }
    // hash do Auth nunca é rota nem fica na barra
    const a = await open();
    await a.go('#access_token=SEGREDO123&refresh_token=R&type=recovery');
    await a.page.waitForFunction(() => document.querySelector('#invest h1'));
    check('hash do Auth (recovery) removido da barra e levado a #/nova-senha (seção 1.5)', await a.page.evaluate(() => location.hash) === '#/nova-senha' && !a.page.url().includes('SEGREDO123'), a.page.url());
    const a2 = await open();
    await a2.go('#error_code=otp_expired&error=access_denied');
    await a2.page.waitForFunction(() => document.querySelector('#invest h1'));
    check('hash de erro do Auth também sai da barra', await a2.page.evaluate(() => location.hash) === '#/entrar');
    await a.close(); await a2.close();
  });

  // ===== AC8: larguras =====
  await section('AC8: 10 larguras sem rolagem horizontal e sem corte (capturas em ' + SHOTS + ')', async () => {
    const ruim = [];
    for (const w of [...WIDTHS, 160]) {
      const d = await open({ w, h: w >= 1024 ? 900 : 800, respond: () => ({ json: LONG }) });
      const estados = [['convite-longo', '#/convite/' + TOKEN, H1_OK], ['termos', '#/termos', 'Termos de uso'], ['entrar', '#/entrar', H1_ENTRAR]];
      for (const [nome, hash, h1] of estados) {
        await d.setHash(hash).catch(() => {});
        if (nome === 'convite-longo') await d.go(hash);
        await d.h1(h1);
        await d.page.waitForTimeout(80);
        const m = await d.page.evaluate(MEDIR);
        await d.page.screenshot({ path: path.join(SHOTS, `${nome}-${w}.png`), fullPage: true });
        const ok = m.sw <= m.vw && m.bad.length === 0;
        if (!ok) ruim.push([w, nome, m]);
        check(`AC8 ${w}px ${nome}: scrollWidth ${m.sw} <= innerWidth ${m.vw}, fora da borda: ${m.bad.length}`, ok, m.bad);
      }
      // indisponível e erro
      const dn = await open({ w, respond: () => ({ json: null }) });
      await dn.go('#/convite/' + TOKEN); await dn.h1(H1_NO);
      const mn = await dn.page.evaluate(MEDIR);
      await dn.page.screenshot({ path: path.join(SHOTS, `indisponivel-${w}.png`), fullPage: true });
      check(`AC8 ${w}px indisponível: ${mn.sw} <= ${mn.vw}`, mn.sw <= mn.vw && mn.bad.length === 0, mn.bad);
      const de = await open({ w, respond: () => ({ status: 500, json: {} }) });
      await de.go('#/convite/' + TOKEN); await de.h1(H1_ERR);
      const me = await de.page.evaluate(MEDIR);
      check(`AC8 ${w}px erro de rede: ${me.sw} <= ${me.vw}`, me.sw <= me.vw && me.bad.length === 0, me.bad);
      await d.close(); await dn.close(); await de.close();
    }
    // celular deitado
    const d = await open({ w: 667, h: 320 });
    await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
    const m = await d.page.evaluate(MEDIR);
    check('celular deitado 667x320: sem rolagem horizontal', m.sw <= m.vw && m.bad.length === 0, m);
    await d.close();
    lines.push('  (zoom 200% em 320 px simulado como viewport de 160 px)');
  });

  // ===== AC9: teclado, foco, alvos, título, contraste =====
  await section('AC9: teclado, foco visível, h1, títulos, alvos de 44 px e contraste', async () => {
    const d = await open();
    const p = d.page;
    await d.go('#/convite/' + TOKEN); await d.h1(H1_OK);
    check('h1 recebe o foco ao abrir a tela', await focusedTag(p) === 'H1');
    await p.keyboard.press('Shift+Tab');
    const skip = await p.evaluate(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { id: a.id, w: r.width, h: r.height, txt: a.textContent }; });
    check('Shift+Tab chega ao "Ir para o conteúdo" e ele fica visível com o foco', skip.id === 'skip' && skip.w > 40 && skip.h >= 44 && skip.txt === 'Ir para o conteúdo', skip);
    await p.keyboard.press('Enter');
    check('"Ir para o conteúdo" leva o foco ao h1', await focusedTag(p) === 'H1');
    const ordem = [];
    for (let i = 0; i < 3; i++) {
      await p.keyboard.press('Tab');
      ordem.push(await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return [a.textContent, cs.boxShadow !== 'none' || cs.outlineStyle !== 'none', a.matches(':focus-visible')]; }));
    }
    check('Tab percorre na ordem Criar conta, Já tenho conta, Termos e Privacidade', JSON.stringify(ordem.map((o) => o[0])) === JSON.stringify(['Criar conta', 'Já tenho conta', 'Termos e Privacidade']), ordem);
    check('foco visível em cada parada (sombra de foco aplicada)', ordem.every((o) => o[1] && o[2]), ordem);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Enter');
    await d.h1(H1_CRIAR);
    check('Enter em "Criar conta" navega; h1 da nova tela recebe o foco', await p.evaluate(() => location.hash) === '#/criar' && await focusedTag(p) === 'H1');
    await p.keyboard.press('Tab');
    check('no formulário o Tab vai ao primeiro campo (e-mail do convite)', await p.evaluate(() => document.activeElement.id) === 'email');
    await d.setHash('#/convite'); await d.h1(H1_OK);
    const alvos = await p.$$eval('#invest a, #invest button', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44));
    check('AC9 alvos >= 44 x 44 px no convite', alvos.length === 0, alvos);
    const tit = [];
    tit.push(await p.title());
    await d.setHash('#/termos'); await d.h1('Termos de uso'); tit.push(await p.title());
    await d.setHash('#/criar'); await d.h1(H1_CRIAR); tit.push(await p.title());
    await d.setHash('#/entrar'); await d.h1(H1_ENTRAR); tit.push(await p.title());
    await d.close();
    const dn = await open({ respond: () => ({ json: null }) }); await dn.go('#/convite/' + TOKEN); await dn.h1(H1_NO); tit.push(await dn.page.title());
    const alvosN = await dn.page.$$eval('#invest a, #invest button', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44));
    check('AC9 alvos >= 44 px no indisponível', alvosN.length === 0, alvosN);
    await dn.close();
    const de = await open({ respond: () => ({ status: 500, json: {} }) }); await de.go('#/convite/' + TOKEN); await de.h1(H1_ERR); tit.push(await de.page.title());
    const alvosE = await de.page.$$eval('#invest a, #invest button', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.width), Math.round(r.height)]; }).filter((x) => x[1] < 44 || x[2] < 44));
    check('AC9 alvos >= 44 px no erro', alvosE.length === 0, alvosE);
    await de.close();
    check('AC9 document.title é único por tela e sempre termina em "Lottus Invest"', new Set(tit).size === tit.length && tit.every((t) => /· Lottus Invest$/.test(t)), tit);
    for (const scheme of ['light', 'dark']) {
      for (const [nome, resp, h1] of [['convite', undefined, H1_OK], ['indisponível', () => ({ json: null }), H1_NO], ['erro', () => ({ status: 500, json: {} }), H1_ERR]]) {
        const c = await open({ scheme, respond: resp });
        await c.go('#/convite/' + TOKEN); await c.h1(h1);
        const baixos = await c.page.evaluate(CONTRASTE);
        check(`AC9 contraste AA (tema ${scheme}, ${nome}): ${baixos.length} abaixo de 4,5:1`, baixos.length === 0, baixos);
        await c.close();
      }
    }
    // erro com role=alert e h1 com foco já verificados em AC6; botão com foco por teclado
  });

  // ===== AC10: rede e console =====
  await section('AC10: o token não aparece em console, nem em URL de rede, nem em Referer', async () => {
    check('nenhuma mensagem de console contém o token', !everyConsole.some((c) => c.includes(TOKEN) || c.includes('iv_a1b2')), everyConsole.filter((c) => c.includes('iv_')));
    const comToken = everyUrl.filter((u) => u.includes(TOKEN) || u.includes('p_token'));
    // a primeira navegação do teste (o link do e-mail) leva o token no hash, que o navegador nunca envia na requisição
    check('nenhuma URL de requisição contém o token (o hash não vai à rede)', comToken.length === 0, comToken);
    check('nenhum Referer contém o token', everyReferer.every((r) => !r.includes('iv_')));
    check('nenhuma requisição saiu para fora de 127.0.0.1 e do Supabase simulado', strayAll.length === 0, strayAll);
  });

  await browser.close();
  srv.close();
  console.info(lines.join('\n'));
  if (jsGz) {
    console.info('\nJS carregado na tela inicial (gzip):');
    for (const [u, n] of jsGz.gz) console.info(`  ${u}  ${(n / 1024).toFixed(1)} KB`);
    console.info(`  total ${(jsGz.total / 1024).toFixed(1)} KB (orçamento 200 KB); CLS ${jsGz.perf.cls.toFixed(3)}; LCP ${Math.round(jsGz.perf.lcp)} ms (local, sem 4G simulado)`);
  }
  console.info(`\nCapturas por largura: ${SHOTS}`);
  console.info(`\n${pass} de ${pass + fail} passaram` + (fail ? `, ${fail} FALHARAM` : ''));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
