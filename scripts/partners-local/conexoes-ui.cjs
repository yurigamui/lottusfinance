#!/usr/bin/env node
// Configurações › Conexões (API do fundo, etapa 1) no navegador, com o Supabase SIMULADO (a migração 20261216100000 NÃO está aplicada; nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/conexoes-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/partners');
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const si = process.argv.indexOf('--shots'); const SHOTS = si > 0 ? path.resolve(process.argv[si + 1]) : null; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const FID = '11111111-1111-4111-8111-111111111111';
const HEX = (n) => Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');

class Err extends Error { constructor(m) { super(m); this.hint = ''; } }
function newWorld(o = {}) {
  const w = { calls: [], isAdmin: o.isAdmin !== false, failList: 0, failCreate: null, offline: false, delayCreate: 0, keys: [], lastKey: null, uid: 0 };
  const mk = (name, status, extra = {}) => { const k = { id: `00000000-0000-4000-8000-${String(++w.uid).padStart(12, '0')}`, name, prefix: 'lp_live_' + HEX(4), last4: HEX(4), scopes: ['read'], created_at: '2026-12-10T12:00:00Z', last_used_at: null, expires_at: null, revoked_at: status === 'revoked' ? '2026-12-11T12:00:00Z' : null, status, ...extra }; w.keys.push(k); return k; };
  w.mk = mk;
  (o.keys || []).forEach(([n, s, x]) => mk(n, s, x));
  return w;
}
const activeCount = (w) => w.keys.filter((k) => k.status === 'active').length;
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa', email: 'e@example.com', role: w.isAdmin ? 'admin' : 'viewer', is_admin: w.isAdmin, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: w.isAdmin, can_sign: true }, funder: {}, team: [] };
    case 'partner_api_keys_list':
      if (!w.isAdmin) throw new Err('forbidden'); if (w.failList > 0) { w.failList--; throw new Err('boom'); }
      return { max_active: 10, active: activeCount(w), keys: [...w.keys].reverse() };
    case 'partner_api_key_create': {
      if (!w.isAdmin) throw new Err('forbidden'); if (w.failCreate) throw new Err(w.failCreate);
      const n = String(a.p_name || '').trim(); if (!n) throw new Err('name_required');
      if (a.p_days != null && ![30, 90, 365].includes(a.p_days)) throw new Err('invalid_days');
      if (activeCount(w) >= 10) throw new Err('too_many_keys');
      const key = 'lp_live_' + HEX(48); w.lastKey = key;
      const exp = a.p_days ? new Date(Date.now() + a.p_days * 864e5).toISOString() : null;
      const k = w.mk(n, 'active', { prefix: key.slice(0, 12), last4: key.slice(-4), expires_at: exp, created_at: new Date().toISOString() });
      return { ok: true, id: k.id, name: n, key, prefix: k.prefix, last4: k.last4, expires_at: exp, created_at: k.created_at, scopes: ['read'] };
    }
    case 'partner_api_key_revoke': {
      if (!w.isAdmin) throw new Err('forbidden'); const k = w.keys.find((x) => x.id === a.p_id); if (!k) throw new Err('not_found');
      if (k.status !== 'revoked') { k.status = 'revoked'; k.revoked_at = new Date().toISOString(); } return { ok: true, id: k.id, revoked_at: k.revoked_at, already: false };
    }
    case 'partner_email_pause_get': return { paused: false };
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR', permissions: opts.noclip ? [] : ['clipboard-read', 'clipboard-write'] });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'e@example.com' } })]);
  if (opts.noclip) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('negado')) }, configurable: true }); });
  const pg = await ctx.newPage(); const errs = [], external = [], logs = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { logs.push(m.text()); if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      if (w.offline && /partner_api_key/.test(m[1])) return r.abort('internetdisconnected');
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partner_api_key_create' && w.delayCreate) await new Promise((x) => setTimeout(x, w.delayCreate));
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'e@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external, logs };
}
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
async function open(pg, origin) { await pg.goto(origin + '/#/config/conexoes'); await pg.waitForSelector('.cx', { timeout: 10000 }); await pg.waitForSelector('#cx-keys-t', { timeout: 10000 }); await pg.waitForFunction(() => !document.querySelector('#cx-keys .rt-skel'), null, { timeout: 10000 }); }
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg) => pg.evaluate(() => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll('.cx *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || el.closest('.sr')) return; const b = el.getBoundingClientRect(); if (b.width && (b.right > vw + 1 || b.left < -1)) out.push((el.id || el.tagName + '.' + el.className) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); });
const text = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();

const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();
  const SEED = [['Relatório mensal', 'active', { last_used_at: '2026-12-12T15:30:00Z', expires_at: '2027-03-10T12:00:00Z' }], ['<img src=x onerror=alert(1)> BI', 'active'], ['Antiga', 'revoked'], ['Teste vencida', 'expired', { expires_at: '2026-11-01T12:00:00Z' }]];

  /* ===== larguras, posição da aba, conteúdo ===== */
  for (const [width, origin] of [[320, originN], [768, originA], [1280, originA], [2560, originA]]) {
    console.log(`\n== largura ${width}px`);
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs, external } = await setup(browser, width, w);
    await open(pg, origin);
    if (width === 320) {
      const tabs = await pg.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].map((b) => b.textContent.trim()));
      const i = tabs.indexOf('Conexões'); ok(i > 0 && tabs[i - 1] === 'Faturamento' && tabs[i + 1] === 'Política de crédito', 'aba entre Faturamento e Política de crédito: ' + tabs.join(' | '));
      ok(await pg.evaluate(() => document.querySelector('.tabs [data-tab=conexoes]').classList.contains('active')), 'aba Conexões ativa pela rota #/config/conexoes');
    }
    const base = await text(pg, '#cx-base'); ok(/^https:\/\/rowhslnnlzfbhmzbylbz\.supabase\.co\/functions\/v1\/partners-api$/.test(base), 'endereço base vem de config.js: ' + base);
    const ex = await text(pg, '#cx-ex'); ok(/\/v1\/operacoes/.test(ex) && /\/v1\/series/.test(ex) && /\/v1\/perfil/.test(ex) && /SUA_CHAVE/.test(ex), 'exemplo curl com 3 recursos e SUA_CHAVE');
    ok(await pg.locator('.cx-key').count() === 4, '4 chaves listadas');
    ok((await text(pg, '.cx')).includes('Em breve') && (await text(pg, '.cx')).includes('Webhooks de saída') && await pg.locator('#cx-soon-t').evaluate((e) => !e.closest('section').querySelector('button')), 'cartão Em breve sem botões');
    const t = await text(pg, '.cx-keys');
    ok(/Ativa/.test(t) && /Revogada/.test(t) && /Expirada/.test(t) && /Nunca usada/.test(t) && /Sem prazo/.test(t) && /12\/12\/2026/.test(t), 'situações, nunca usada, sem prazo e datas');
    ok(await pg.locator('.cx-keys img').count() === 0 && (await text(pg, '.cx-keys')).includes('<img src=x'), 'nome da chave escapado (sem HTML injetado)');
    ok(await pg.locator('[data-rv]').count() === 2, 'Revogar só nas ativas');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal'); const ov = await overflow(pg); ok(ov.length === 0, 'nada fora da tela ' + ov.join(','));
    const small = await pg.evaluate(() => [...document.querySelectorAll('.cx button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim() + ':' + Math.round(b.getBoundingClientRect().height)));
    ok(small.length === 0, 'botões com 44px ou mais ' + small.join(','));
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `conexoes-${width}.png`), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); ok(external.length === 0, 'sem chamada externa ' + external.join(','));
    await ctx.close();
  }

  /* ===== tema escuro ===== */
  console.log('\n== tema escuro (768)');
  { const w = newWorld({ keys: SEED }); const { ctx, pg, errs } = await setup(browser, 768, w, { dark: true }); await open(pg, originA);
    const bgs = await pg.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.cx-pre')).backgroundColor, getComputedStyle(document.querySelector('.cx-pre')).color]);
    ok(!(await hscroll(pg)) && bgs[1] !== bgs[2], 'escuro: sem rolagem horizontal e bloco legível ' + bgs.join(' | ')); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'conexoes-escuro.png'), fullPage: true }); ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close(); }

  /* ===== criar: chave aparece uma vez ===== */
  console.log('\n== criar chave (admin)');
  {
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs, logs } = await setup(browser, 375, w, {}); await open(pg, originN);
    await pg.click('#cx-new'); await pg.waitForSelector('#cx-f'); await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'cx-name');
    ok(await pg.evaluate(() => document.activeElement.id) === 'cx-name', 'foco no nome ao abrir');
    await pg.click('[data-act=ok]'); ok((await text(pg, '#cx-name-e')).includes('Dê um nome') && callsOf(w, 'partner_api_key_create').length === 0, 'nome vazio: erro e sem chamada');
    await pg.fill('#cx-name', 'Sistema <b>BI</b>'); await pg.click('[data-act=ok]');
    ok((await text(pg, '#cx-name-e')).includes('Nome inválido') && callsOf(w, 'partner_api_key_create').length === 0, 'nome com < ou >: recusado no cliente');
    await pg.fill('#cx-name', 'Sistema BI'); await pg.selectOption('#cx-days', '90'); await pg.click('[data-act=ok]');
    await pg.waitForSelector('#cx-key'); const c = callsOf(w, 'partner_api_key_create')[0];
    ok(c && c.args.p_name === 'Sistema BI' && c.args.p_days === 90, 'RPC com nome e 90 dias ' + JSON.stringify(c && c.args));
    const shown = await pg.inputValue('#cx-key'); ok(/^lp_live_[0-9a-f]{48}$/.test(shown) && shown === w.lastKey, 'chave completa mostrada');
    ok((await text(pg, '.modal')).includes('não será mostrada de novo'), 'aviso "não será mostrada de novo"');
    ok(await pg.locator('#cx-close').isDisabled(), 'Fechar desabilitado até confirmar');
    await pg.keyboard.press('Escape'); ok(await pg.locator('#cx-key').count() === 1 && (await text(pg, '#cx-cp-msg')).includes('Confirme'), 'Esc não fecha antes de confirmar');
    await pg.mouse.click(5, 5); ok(await pg.locator('#cx-key').count() === 1, 'clique no fundo não fecha antes de confirmar');
    await pg.click('.modal-head [data-close]'); ok(await pg.locator('#cx-key').count() === 1, 'X do topo não fecha antes de confirmar');
    await pg.click('#cx-copy-key'); const clip = await pg.evaluate(() => navigator.clipboard.readText()); ok(clip === shown, 'Copiar põe a chave na área de transferência');
    await pg.check('#cx-saved'); ok(await pg.locator('#cx-close').isEnabled(), 'confirmar libera Fechar');
    ok(!(await hscroll(pg)), 'modal da chave sem rolagem horizontal em 375');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'conexoes-chave.png') });
    await pg.click('#cx-close'); await pg.waitForFunction(() => !document.querySelector('.modal'));
    ok(await pg.evaluate(() => document.activeElement.id) === 'cx-new', 'foco volta para Nova chave');
    const body = await pg.evaluate(() => document.body.innerHTML); ok(!body.includes(shown), 'chave não está mais no DOM depois de fechar');
    const store = await pg.evaluate(() => JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)])); ok(!store.includes(shown), 'chave não está em sessionStorage/localStorage');
    ok(!logs.join('\n').includes(shown), 'chave não foi escrita no console');
    ok(await pg.locator('.cx-key').count() === 5 && (await text(pg, '.cx-keys')).includes('Sistema BI'), 'lista atualizada com a nova chave');
    // recarregar a lista: a RPC de lista não devolve a chave, e a tela não a mostra
    await pg.reload(); await pg.waitForSelector('.cx-key'); const html2 = await pg.evaluate(() => document.body.innerHTML);
    ok(!html2.includes(shown) && !html2.includes(w.lastKey.slice(8, 40)), 'depois de recarregar, a chave completa não aparece');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  /* ===== cancelar, erros de criação, rede, limite ===== */
  console.log('\n== criar: cancelar e erros');
  {
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs } = await setup(browser, 1280, w); await open(pg, originA);
    await pg.click('#cx-new'); await pg.waitForSelector('#cx-f'); await pg.click('[data-act=cancel]'); ok(await pg.locator('.modal').count() === 0 && callsOf(w, 'partner_api_key_create').length === 0, 'cancelar fecha sem criar');
    ok(await pg.evaluate(() => document.activeElement.id) === 'cx-new', 'foco volta ao botão');
    await pg.click('#cx-new'); await pg.keyboard.press('Escape'); ok(await pg.locator('.modal').count() === 0, 'Esc fecha o formulário (sem chave ainda)');
    await pg.click('#cx-new'); await pg.fill('#cx-name', 'X'); w.failCreate = 'too_many_keys'; await pg.click('[data-act=ok]'); await pg.waitForSelector('#cx-f-err:not([hidden])');
    ok((await text(pg, '#cx-f-err')).includes('10 chaves ativas') && await pg.locator('[data-act=ok]').isEnabled(), 'too_many_keys: texto em PT-BR e botão volta');
    w.failCreate = 'invalid_days'; await pg.click('[data-act=ok]'); await pg.waitForFunction(() => /Validade inválida/.test(document.querySelector('#cx-f-err').textContent)); ok(true, 'invalid_days: texto em PT-BR');
    w.failCreate = null; w.offline = true; await pg.click('[data-act=ok]'); await pg.waitForFunction(() => /conexão/.test(document.querySelector('#cx-f-err').textContent)); ok(await pg.locator('[data-act=ok]').isEnabled(), 'rede caiu: mensagem e pode tentar de novo');
    w.offline = false; await pg.click('[data-act=ok]'); await pg.waitForSelector('#cx-key'); ok(callsOf(w, 'partner_api_key_create').length >= 1 && w.keys.length === 5, 'tentar de novo cria 1 chave só (' + w.keys.length + ')');
    await pg.check('#cx-saved'); await pg.click('#cx-close'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  console.log('\n== criar: sem clipboard (plano B)');
  {
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs } = await setup(browser, 1280, w, { noclip: true }); await open(pg, originA);
    await pg.click('#cx-copy-ex'); await pg.waitForSelector('.toast'); ok(/Ctrl\+C|copiado/i.test(await text(pg, '.toast-msg')), 'copiar exemplo sem clipboard: aviso claro, sem quebrar: ' + await text(pg, '.toast-msg'));
    await pg.click('#cx-new'); await pg.fill('#cx-name', 'Y'); await pg.click('[data-act=ok]'); await pg.waitForSelector('#cx-key'); await pg.click('#cx-copy-key');
    ok(/Ctrl\+C|copiada/.test(await text(pg, '#cx-cp-msg')), 'copiar chave sem clipboard: aviso e texto selecionado: ' + await text(pg, '#cx-cp-msg'));
    ok(await pg.evaluate(() => { const i = document.getElementById('cx-key'); return i.selectionStart === 0 && i.selectionEnd === i.value.length; }), 'chave fica selecionada');
    await pg.check('#cx-saved'); await pg.click('#cx-close'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  /* ===== limite ===== */
  console.log('\n== limite de 10 ativas');
  {
    const ks = Array.from({ length: 10 }, (_, i) => ['Chave ' + (i + 1), 'active']); const w = newWorld({ keys: ks }); const { ctx, pg, errs } = await setup(browser, 375, w); await open(pg, originN);
    ok(await pg.locator('#cx-new').isDisabled() && (await text(pg, '#cx-lim')).includes('Limite de 10'), 'botão desabilitado com explicação');
    ok(await pg.getAttribute('#cx-new', 'aria-describedby') === 'cx-lim', 'explicação ligada ao botão (aria-describedby)');
    await pg.locator('[data-rv]').first().click(); await pg.waitForSelector('.modal'); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => document.querySelector('#cx-new') && !document.querySelector('#cx-new').disabled);
    ok(await pg.locator('#cx-lim').count() === 0, 'revogar uma libera o botão'); ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close();
  }

  /* ===== revogar ===== */
  console.log('\n== revogar');
  {
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs } = await setup(browser, 1280, w); await open(pg, originA);
    const btn = pg.locator('[data-rv]').first(); const id = await btn.getAttribute('data-rv');
    await btn.click(); await pg.waitForSelector('.modal'); ok((await text(pg, '.modal')).includes('deixa de funcionar na hora'), 'confirmação explica o efeito');
    await pg.click('[data-act=cancel]'); ok(callsOf(w, 'partner_api_key_revoke').length === 0, 'cancelar não revoga (confirmAction devolve null)');
    await btn.click(); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => document.querySelectorAll('[data-rv]').length === 1);
    ok(callsOf(w, 'partner_api_key_revoke')[0].args.p_id === id, 'RPC de revogar com o id'); ok(await pg.locator('[data-rv]').count() === 1 && (await text(pg, '#cx-count')).startsWith('1 de 10'), 'lista e contador atualizados');
    // chave sumiu no servidor (not_found): avisa e atualiza
    const rest = pg.locator('[data-rv]').first(); const rid = await rest.getAttribute('data-rv'); w.keys = w.keys.filter((k) => k.id !== rid);
    await rest.click(); await pg.click('[data-act=ok]'); await pg.waitForSelector('.toast.error'); ok((await text(pg, '.toast.error .toast-msg')).includes('não encontrada') && await pg.locator('[data-rv]').count() === 0, 'not_found: aviso em PT-BR e lista atualizada');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  /* ===== estados: vazio, carregando/erro, sem permissão ===== */
  console.log('\n== estados');
  {
    const w = newWorld({ keys: [] }); const { ctx, pg, errs } = await setup(browser, 375, w); await open(pg, originN);
    ok(await pg.locator('#cx-empty').count() === 1 && (await text(pg, '#cx-empty')).includes('Nenhuma chave'), 'vazio: mensagem e Nova chave disponível ' + (await pg.locator('#cx-new').count())); ok(errs.length === 0, 'sem erro'); await ctx.close();
  }
  {
    const w = newWorld({ keys: SEED }); w.failList = 1; const { ctx, pg, errs } = await setup(browser, 375, w); await pg.goto(originN + '/#/config/conexoes'); await pg.waitForSelector('#cx-retry', { timeout: 10000 });
    ok(await pg.locator('#cx-err').count() === 1 && await pg.locator('.cx').count() === 1 && await pg.locator('#cx-base').count() === 1, 'erro: aviso + Tentar de novo, e o restante da tela segue visível');
    await pg.click('#cx-retry'); await pg.waitForSelector('.cx-key'); ok(await pg.locator('.cx-key').count() === 4, 'Tentar de novo carrega a lista'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  {
    const w = newWorld({ isAdmin: false, keys: SEED }); const { ctx, pg, errs } = await setup(browser, 375, w); await pg.goto(originN + '/#/config/conexoes'); await pg.waitForSelector('#cx-noperm', { timeout: 10000 });
    ok((await text(pg, '#cx-noperm')).includes('Somente o administrador do fundo gerencia as chaves') && await pg.locator('#cx-new').count() === 0 && await pg.locator('[data-rv]').count() === 0, 'não-admin (forbidden): estado sem permissão, sem botões');
    ok(await pg.locator('#cx-base').count() === 1, 'não-admin ainda vê a explicação e o exemplo da API'); ok(!(await hscroll(pg)), 'sem rolagem horizontal'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  {
    // se a RPC permitir leitura a não-admin: lista em leitura, sem Nova chave nem Revogar
    const w = newWorld({ keys: SEED }); const { ctx, pg, errs } = await setup(browser, 375, w);
    await pg.route('**/rest/v1/rpc/partner_settings', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ me: { is_admin: false }, funder: {}, team: [] }) }));
    await open(pg, originN);
    ok(await pg.locator('.cx-key').count() === 4 && await pg.locator('#cx-new').count() === 0 && await pg.locator('[data-rv]').count() === 0 && (await text(pg, '#cx-count')).includes('Somente o administrador'), 'membro não-admin com leitura permitida: lista sem ações'); ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close();
  }

  /* ===== teclado ===== */
  console.log('\n== teclado e rótulos');
  {
    const w = newWorld({ keys: SEED }); const { ctx, pg } = await setup(browser, 1280, w); await open(pg, originA);
    await pg.focus('#cx-new'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#cx-f'); await pg.waitForFunction(() => document.activeElement && document.activeElement.id === 'cx-name'); await pg.keyboard.type('Via teclado'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#cx-key');
    ok(await pg.evaluate(() => document.activeElement.id) === 'cx-copy-key', 'Enter envia o formulário e o foco vai ao Copiar');
    await pg.keyboard.press('Tab'); ok(await pg.evaluate(() => document.activeElement.id) === 'cx-saved', 'Tab segue: Copiar > confirmação'); await pg.keyboard.press('Space'); await pg.keyboard.press('Tab'); ok(await pg.evaluate(() => document.activeElement.id) === 'cx-close', 'Tab chega ao Fechar habilitado'); await pg.keyboard.press('Enter');
    ok(await pg.locator('.modal').count() === 0, 'Enter no Fechar fecha');
    const unl = await pg.evaluate(() => [...document.querySelectorAll('.cx button, .cx input, .cx select')].filter((i) => i.offsetParent && !(i.labels && i.labels.length) && !i.getAttribute('aria-label') && !i.textContent.trim()).map((i) => i.id)); ok(unl.length === 0, 'todo controle tem nome acessível ' + unl.join(','));
    const rv = await pg.getAttribute('[data-rv]', 'aria-label'); ok(/^Revogar a chave .* terminada em [0-9a-f]{4}$/.test(rv || ''), 'Revogar tem rótulo com nome e final da chave: ' + rv);
    await ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
