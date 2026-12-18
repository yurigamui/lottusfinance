#!/usr/bin/env node
// Configurações › Conexões › Webhooks de saída, com o Supabase SIMULADO (migração 20261217200000 NÃO aplicada; nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/webhooks-ui.cjs [--shots <pasta>]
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
const EVS = ['operation.paid', 'operation.settled', 'debenture_series.subscription_paid'];
function urlCheck(u) {
  if (!/^https:\/\//i.test(u)) return 'url_not_https'; if (/@/.test(u.split('/')[2] || '')) return 'url_credentials';
  const h = (u.split('/')[2] || '').toLowerCase(); if (/^[0-9.]+$/.test(h)) return 'url_ip_literal'; if (/:\d+$/.test(h) && !/:443$/.test(h)) return 'url_bad_port';
  if (!h.includes('.') || /\.(internal|local)$/.test(h)) return 'url_private_host'; if (/ /.test(u)) return 'invalid_url'; return null;
}
function newWorld(o = {}) {
  const w = { calls: [], isAdmin: o.isAdmin !== false, wh: o.wh || null, events: o.events || [], failGet: 0, failSave: null, failTest: null, failEvs: 0, offline: false, lastSecret: null, uid: 0 };
  return w;
}
const pub = (x) => ({ id: 'w1', url: x.url, events: x.events, active: x.active, secret_last4: x.last4, secret_rotated_at: x.rotated || null, consecutive_failures: x.fails || 0, disabled_reason: x.reason || null, disabled_at: x.dat || null, last_success_at: x.ok || null, last_failure_at: x.ko || null, last_status: x.st || null, last_error: x.err || null });
const sec = () => 'whsec_' + HEX(48);
function rpcReply(w, fn, a) {
  const adminOnly = () => { if (!w.isAdmin) throw new Err('forbidden'); };
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa', email: 'e@example.com', role: w.isAdmin ? 'admin' : 'viewer', is_admin: w.isAdmin, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: w.isAdmin, can_sign: true }, funder: {}, team: [] };
    case 'partner_api_keys_list': adminOnly(); return { max_active: 10, active: 0, keys: [] };
    case 'partner_webhook_get': adminOnly(); if (w.failGet > 0) { w.failGet--; throw new Err('boom'); }
      return { max_failures: 10, available_events: EVS, configured: !!w.wh, webhook: w.wh ? pub(w.wh) : null };
    case 'partner_webhook_save': {
      adminOnly(); if (w.failSave) throw new Err(w.failSave);
      const e = urlCheck(String(a.p_url || '')); if (e) throw new Err(e);
      if (!a.p_events || !a.p_events.length) throw new Err('no_events'); if (a.p_events.some((x) => !EVS.includes(x))) throw new Err('invalid_events');
      const created = !w.wh; let secret = null;
      if (created) { secret = sec(); w.lastSecret = secret; w.wh = { last4: secret.slice(-4) }; }
      Object.assign(w.wh, { url: a.p_url, events: a.p_events, active: a.p_active !== false }); if (w.wh.active) { w.wh.reason = null; w.wh.fails = 0; }
      return { ok: true, created, secret, webhook: pub(w.wh) };
    }
    case 'partner_webhook_rotate_secret': { adminOnly(); if (!w.wh) throw new Err('not_found'); const s = sec(); w.lastSecret = s; w.wh.last4 = s.slice(-4); w.wh.rotated = new Date().toISOString(); return { ok: true, secret: s, secret_last4: s.slice(-4) }; }
    case 'partner_webhook_test_send': {
      adminOnly(); if (w.failTest) throw new Err(w.failTest); if (!w.wh) throw new Err('not_found');
      const id = '00000000-0000-4000-8000-' + String(++w.uid).padStart(12, '0'); w.events.unshift({ id, type: 'webhook.test', is_test: true, status: 'pending', attempts: 0, created_at: new Date().toISOString(), next_attempt_at: new Date().toISOString(), last_http: null, last_error: null, delivered_at: null }); w.lastTest = id; return { ok: true, event_id: id };
    }
    case 'partner_webhook_events_list': adminOnly(); if (w.failEvs > 0) { w.failEvs--; throw new Err('boom'); } return w.events.slice(0, a.p_limit || 50);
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
      if (w.offline && /partner_(api_key|webhook)/.test(m[1])) return r.abort('internetdisconnected');
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
            try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'e@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external, logs };
}
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
async function open(pg, origin) { await pg.goto(origin + '/#/config/conexoes'); await pg.waitForSelector('.cx', { timeout: 10000 }); await pg.waitForFunction(() => !document.querySelector('#cx-wh-body .rt-skel') && document.querySelector('#cx-wh-body').children.length, null, { timeout: 10000 }); await pg.waitForFunction(() => !document.querySelector('#cx-wh-evs .rt-skel'), null, { timeout: 10000 }); }
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg) => pg.evaluate(() => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll('.cx *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || el.closest('.sr')) return; const b = el.getBoundingClientRect(); if (b.width && (b.right > vw + 1 || b.left < -1)) out.push((el.id || el.tagName + '.' + el.className) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); });
const text = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();

const srv = serve(false), srvN = serve(true);
const FUT = '2026-12-12T15:30:00Z';
const EVSEED = [
  { id: 'e1', type: 'operation.paid', status: 'delivered', attempts: 1, created_at: FUT, last_http: 200, last_error: null },
  { id: 'e2', type: 'operation.settled', status: 'failed', attempts: 6, created_at: FUT, last_http: 500, last_error: 'http_error' },
  { id: 'e3', type: 'debenture_series.subscription_paid', status: 'pending', attempts: 2, created_at: FUT, next_attempt_at: '2026-12-12T16:00:00Z', last_http: null, last_error: 'timeout' },
  { id: 'e4', type: 'operation.paid', status: 'skipped', attempts: 0, created_at: FUT, last_http: null, last_error: 'webhook_disabled' },
  { id: 'e5', type: 'webhook.test', status: 'failed', attempts: 1, created_at: FUT, last_http: null, last_error: '<img src=x onerror=alert(1)>' },
];
const WHSEED = () => ({ url: 'https://sistema.exemplo.com.br/hook', events: ['operation.paid'], active: true, last4: 'ab12', ok: FUT, ko: FUT, st: 500, fails: 2 });
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();

  for (const [width, origin] of [[320, originN], [768, originA], [1280, originA], [2560, originA]]) {
    console.log(`\n== largura ${width}px (configurado, com eventos)`);
    const w = newWorld({ wh: WHSEED(), events: EVSEED.map((x) => ({ ...x })) }); const { ctx, pg, errs, external } = await setup(browser, width, w); await open(pg, origin);
    ok(await pg.inputValue('#cx-wh-url') === 'https://sistema.exemplo.com.br/hook', 'URL preenchida');
    ok(await pg.locator('input[name=cx-ev]:checked').count() === 1 && await pg.locator('input[name=cx-ev]').count() === 3, 'eventos: 3 opções, 1 marcada');
    const t = await text(pg, '#cx-wh-body'); ok(/whsec_••••ab12/.test(t) && /Falhas seguidas\s*2 de 10/.test(t), 'segredo só com final e falhas seguidas');
    ok(await pg.locator('.cx-evrow').count() === 5, '5 eventos listados');
    ok(/Entregue/.test(t) && /Falhou/.test(t) && /Na fila/.test(t) && /Ignorado/.test(t) && /HTTP 500/.test(t) && /Operação paga/.test(t) && /Integralização paga/.test(t), 'tipos, situações e HTTP em PT-BR');
    ok(/sem resposta em 8 s/.test(t) && /webhook desativado/.test(t), 'códigos de erro traduzidos');
    ok(await pg.locator('.cx-evrow img').count() === 0 && (await text(pg, '#cx-wh-evs')).includes('<img src=x'), 'código de erro desconhecido escapado');
    ok(/Webhooks de saída/.test(await text(pg, '#cx-wh-t')) && /Importação/.test(await text(pg, '#cx-soon-t + ul')) && !/Webhooks de saída/.test(await text(pg, '#cx-soon-t + ul')), 'Em breve só tem Importação');
    await pg.click('.cx-how > summary'); ok(/createHmac\('sha256'/.test(await text(pg, '#cx-vf')) && /Lottus-Event-Id/.test(await text(pg, '.cx-how')), 'exemplo de verificação e cabeçalhos visíveis');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal'); const ov = await overflow(pg); ok(ov.length === 0, 'nada fora da tela ' + ov.join(','));
    const small = await pg.evaluate(() => [...document.querySelectorAll('#cx-wh button, #cx-wh summary')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim() + ':' + Math.round(b.getBoundingClientRect().height)));
    ok(small.length === 0, 'botões com 44px ou mais ' + small.join(','));
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `webhooks-${width}.png`), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); ok(external.length === 0, 'sem chamada externa ' + external.join(',')); await ctx.close();
  }

  console.log('\n== tema escuro (768)');
  { const w = newWorld({ wh: WHSEED(), events: EVSEED.map((x) => ({ ...x })) }); const { ctx, pg, errs } = await setup(browser, 768, w, { dark: true }); await open(pg, originA);
    const c = await pg.evaluate(() => [getComputedStyle(document.querySelector('#cx-wh-url')).backgroundColor, getComputedStyle(document.querySelector('#cx-wh-url')).color, getComputedStyle(document.querySelector('.cx-evrow')).borderTopColor]);
    ok(!(await hscroll(pg)) && c[0] !== c[1], 'escuro: legível e sem rolagem horizontal ' + c.join(' | ')); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'webhooks-escuro.png'), fullPage: true }); ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close(); }

  console.log('\n== primeiro salvamento, segredo uma vez, erros');
  {
    const w = newWorld({}); const { ctx, pg, errs, logs } = await setup(browser, 375, w, {}); await open(pg, originN);
    ok(await pg.locator('#cx-wh-unc').count() === 1 && await pg.locator('#cx-wh-test').count() === 0 && await pg.locator('input[name=cx-ev]:checked').count() === 3 && await pg.locator('#cx-wh-active').isChecked(), 'não configurado: formulário com tudo marcado, sem teste nem lista');
    await pg.click('#cx-wh-save'); ok((await text(pg, '#cx-wh-url-e')).includes('Informe a URL') && callsOf(w, 'partner_webhook_save').length === 0, 'URL vazia: erro no campo e sem chamada');
    await pg.fill('#cx-wh-url', 'https://sistema.exemplo.com.br/hook');
    for (const c of ['input[name=cx-ev] >> nth=0', 'input[name=cx-ev] >> nth=1', 'input[name=cx-ev] >> nth=2']) await pg.uncheck(c);
    await pg.click('#cx-wh-save'); ok((await text(pg, '#cx-wh-ev-e')).includes('Marque ao menos um evento') && callsOf(w, 'partner_webhook_save').length === 0, 'sem evento: erro e sem chamada');
    await pg.check('input[name=cx-ev] >> nth=0'); await pg.check('input[name=cx-ev] >> nth=2');
    const cases = [['http://x.com.br/h', 'começar com https'], ['https://user:pw@x.com.br/h', 'usuário e senha'], ['https://10.0.0.1/h', 'número de IP'], ['https://x.com.br:8443/h', 'porta padrão'], ['https://intranet.internal/h', 'não é público'], ['https://x.com.br/a b', 'URL inválida']];
    for (const [u, frag] of cases) { await pg.fill('#cx-wh-url', u); await pg.click('#cx-wh-save'); await pg.waitForFunction((f) => document.querySelector('#cx-wh-url-e').textContent.includes(f), frag); ok(await pg.getAttribute('#cx-wh-url', 'aria-invalid') === 'true' && await pg.locator('#cx-wh-save').isEnabled(), `erro de URL "${frag}" no campo, botão volta`); }
    ok(await pg.locator('.modal').count() === 0, 'nenhum modal de segredo após erro');
    w.failSave = 'invalid_events'; await pg.click('#cx-wh-save'); await pg.waitForFunction(() => document.querySelector('#cx-wh-ev-e').textContent.includes('Evento inválido')); w.failSave = null; ok(true, 'invalid_events em PT-BR');
    w.offline = true; await pg.fill('#cx-wh-url', 'https://sistema.exemplo.com.br/hook'); await pg.click('#cx-wh-save'); await pg.waitForFunction(() => /conexão/.test(document.querySelector('#cx-wh-f-err').textContent)); ok(await pg.locator('#cx-wh-save').isEnabled(), 'rede caiu: mensagem e pode tentar de novo');
    w.offline = false; await pg.click('#cx-wh-save'); await pg.waitForSelector('#cx-wsec');
    const c = callsOf(w, 'partner_webhook_save').pop(); ok(c.args.p_url === 'https://sistema.exemplo.com.br/hook' && c.args.p_events.length === 2 && c.args.p_active === true, 'RPC com url, eventos marcados e ativo ' + JSON.stringify(c.args));
    const shown = await pg.inputValue('#cx-wsec'); ok(/^whsec_[0-9a-f]{48}$/.test(shown) && shown === w.lastSecret, 'segredo mostrado');
    ok(await pg.locator('#cx-wclose').isDisabled() && (await text(pg, '.modal')).includes('não será mostrado de novo'), 'Fechar desabilitado e aviso de uma vez');
    await pg.keyboard.press('Escape'); ok(await pg.locator('#cx-wsec').count() === 1 && (await text(pg, '#cx-wmsg')).includes('Confirme'), 'Esc não fecha');
    await pg.mouse.click(5, 5); ok(await pg.locator('#cx-wsec').count() === 1, 'fundo não fecha'); await pg.click('.modal-head [data-close]'); ok(await pg.locator('#cx-wsec').count() === 1, 'X não fecha');
    await pg.click('#cx-wcopy'); ok(await pg.evaluate(() => navigator.clipboard.readText()) === shown, 'Copiar põe o segredo na área de transferência');
    ok(!(await hscroll(pg)), 'modal sem rolagem horizontal em 375'); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'webhooks-segredo.png') });
    await pg.check('#cx-wsaved'); await pg.click('#cx-wclose'); await pg.waitForFunction(() => !document.querySelector('.modal'));
    ok(!(await pg.evaluate(() => document.body.innerHTML)).includes(shown), 'segredo fora do DOM depois de fechar');
    ok(!(await pg.evaluate(() => JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)]))).includes(shown) && !logs.join('\n').includes(shown), 'segredo fora de storage e console');
    ok(await pg.locator('#cx-wh-test').count() === 1 && (await text(pg, '#cx-wh-body')).includes('whsec_••••' + shown.slice(-4)) && await pg.locator('#cx-wh-empty').count() === 1, 'tela passa a configurada: final do segredo e lista vazia com orientação');
    await pg.reload(); await open(pg, originN); ok(!(await pg.evaluate(() => document.body.innerHTML)).includes(shown.slice(6, 40)), 'depois de recarregar o segredo não aparece');
    // salvar de novo: sem segredo novo
    await pg.uncheck('#cx-wh-active'); await pg.click('#cx-wh-save'); await pg.waitForFunction(() => /Inativo/.test(document.querySelector('#cx-wh-body').textContent)); ok(await pg.locator('.modal').count() === 0 && callsOf(w, 'partner_webhook_save').pop().args.p_active === false, 'edição não mostra segredo; inativo refletido');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== rotação');
  {
    const w = newWorld({ wh: WHSEED() }); const { ctx, pg, errs } = await setup(browser, 1280, w); await open(pg, originA);
    await pg.click('#cx-wh-rot'); await pg.waitForSelector('.modal'); ok((await text(pg, '.modal')).includes('na hora'), 'confirmação avisa que vale na hora');
    await pg.click('[data-act=cancel]'); ok(callsOf(w, 'partner_webhook_rotate_secret').length === 0 && await pg.evaluate(() => document.activeElement.id) === 'cx-wh-rot', 'cancelar não gira e devolve o foco');
    await pg.click('#cx-wh-rot'); await pg.click('[data-act=ok]'); await pg.waitForSelector('#cx-wsec'); const s = await pg.inputValue('#cx-wsec'); ok(s === w.lastSecret && /^whsec_/.test(s), 'novo segredo mostrado uma vez');
    ok((await text(pg, '#cx-wh-body')).includes('whsec_••••' + s.slice(-4)), 'final atualizado atrás do modal'); await pg.check('#cx-wsaved'); await pg.click('#cx-wclose'); await pg.waitForFunction(() => !document.querySelector('.modal'));
    ok(!(await pg.evaluate(() => document.body.innerHTML)).includes(s), 'segredo apagado do DOM'); ok(await pg.evaluate(() => document.activeElement.id) === 'cx-wh-rot', 'foco volta a Girar segredo');
    w.wh = null; await pg.click('#cx-wh-rot'); await pg.click('[data-act=ok]'); await pg.waitForSelector('.toast.error'); ok((await text(pg, '.toast.error .toast-msg')).includes('ainda não configurado') && await pg.locator('#cx-wh-unc').count() === 1, 'not_found: aviso e tela volta a não configurada');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== teste e lista');
  {
    const w = newWorld({ wh: WHSEED(), events: [] }); const { ctx, pg, errs } = await setup(browser, 375, w); await open(pg, originN);
    ok(await pg.locator('#cx-wh-empty').count() === 1, 'lista vazia: mensagem');
    await pg.click('#cx-wh-test'); await pg.waitForFunction(() => /na fila/.test(document.querySelector('#cx-wh-test-msg').textContent)); await pg.waitForSelector('.cx-evrow');
    ok(callsOf(w, 'partner_webhook_test_send').length === 1 && /Seu teste/.test(await text(pg, '.cx-evrow')) && /Na fila/.test(await text(pg, '.cx-evrow')), 'teste enfileirado, aparece na lista marcado');
    w.events[0].status = 'delivered'; w.events[0].last_http = 204; await pg.click('#cx-wh-ref'); await pg.waitForFunction(() => /Teste entregue \(HTTP 204\)/.test(document.querySelector('#cx-wh-test-msg').textContent)); ok(true, 'Atualizar: retorno claro de entrega');
    await pg.click('#cx-wh-test'); await pg.waitForSelector('.cx-evrow >> nth=1'); w.events[0].status = 'failed'; w.events[0].last_http = 503; await pg.click('#cx-wh-ref'); await pg.waitForFunction(() => /Teste falhou: o receptor respondeu HTTP 503/.test(document.querySelector('#cx-wh-test-msg').textContent)); ok(true, 'Atualizar: retorno claro de falha');
    w.failTest = 'too_many_tests'; await pg.click('#cx-wh-test'); await pg.waitForSelector('.toast.error'); ok((await text(pg, '#cx-wh-test-msg')).includes('Muitos testes') && await pg.locator('#cx-wh-test').isEnabled(), 'too_many_tests em PT-BR e botão volta'); w.failTest = null;
    w.failEvs = 1; await pg.click('#cx-wh-ref'); await pg.waitForSelector('#cx-wh-evs-err'); ok(await pg.locator('#cx-wh-url').count() === 1 && await pg.locator('#cx-wh-ref').isEnabled(), 'erro na lista: aviso, resto da tela intacto, Atualizar volta'); await pg.click('#cx-wh-ref'); await pg.waitForSelector('.cx-evrow'); ok(true, 'Atualizar recupera');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== auto-desativado e reativar');
  {
    const wh = WHSEED(); Object.assign(wh, { active: false, reason: 'auto_failures', dat: FUT, fails: 10, err: 'timeout', st: null });
    const w = newWorld({ wh, events: EVSEED.map((x) => ({ ...x })) }); const { ctx, pg, errs } = await setup(browser, 320, w); await open(pg, originN);
    ok(/desativado automaticamente/.test(await text(pg, '#cx-wh-auto')) && /10 falhas seguidas/.test(await text(pg, '#cx-wh-auto')) && /sem resposta em 8 s/.test(await text(pg, '#cx-wh-auto')), 'aviso com motivo e último erro');
    ok(!(await pg.locator('#cx-wh-active').isChecked()) && /Inativo/.test(await text(pg, '#cx-wh-body')), 'situação inativo');
    ok(!(await hscroll(pg)) && (await overflow(pg)).length === 0, 'sem rolagem horizontal em 320'); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'webhooks-auto-320.png'), fullPage: true });
    await pg.click('#cx-wh-react'); await pg.waitForFunction(() => !document.querySelector('#cx-wh-auto')); const c = callsOf(w, 'partner_webhook_save').pop();
    ok(c.args.p_active === true && c.args.p_url === 'https://sistema.exemplo.com.br/hook' && c.args.p_events.join() === 'operation.paid', 'Reativar salva a mesma URL/eventos com ativo=true'); ok(/Ativo/.test(await text(pg, '#cx-wh-body')) && await pg.locator('.modal').count() === 0, 'ativo de novo, sem segredo novo');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== estados: carregando/erro e sem permissão');
  {
    const w = newWorld({ wh: WHSEED() }); w.failGet = 1; const { ctx, pg, errs } = await setup(browser, 375, w); await pg.goto(originN + '/#/config/conexoes'); await pg.waitForSelector('#cx-wh-retry', { timeout: 10000 });
    ok(await pg.locator('#cx-wh-err').count() === 1 && await pg.locator('#cx-base').count() === 1, 'erro: aviso + Tentar de novo, resto da tela visível'); await pg.click('#cx-wh-retry'); await pg.waitForSelector('#cx-wh-url'); ok(true, 'Tentar de novo carrega'); ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  {
    const w = newWorld({ isAdmin: false, wh: WHSEED() }); const { ctx, pg, errs } = await setup(browser, 375, w); await pg.goto(originN + '/#/config/conexoes'); await pg.waitForSelector('#cx-wh-noperm', { timeout: 10000 });
    ok((await text(pg, '#cx-wh-noperm')).includes('Somente o administrador') && await pg.locator('#cx-wh-url').count() === 0 && await pg.locator('#cx-wh-save').count() === 0, 'não-admin: sem permissão, sem formulário');
    ok(await pg.locator('#cx-wh-t').count() === 1 && await pg.locator('#cx-vf').count() === 1, 'não-admin ainda vê a explicação e o exemplo'); ok(errs.length === 0, 'sem erro de JS/CSP'); await ctx.close();
  }
  {
    // RPC liberada a não-admin: leitura, sem ações
    const w = newWorld({ wh: WHSEED(), events: EVSEED.map((x) => ({ ...x })) }); const { ctx, pg, errs } = await setup(browser, 375, w);
    await pg.route('**/rest/v1/rpc/partner_settings', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ me: { is_admin: false }, funder: {}, team: [] }) }));
    await open(pg, originN);
    ok(await pg.locator('#cx-wh-url').isDisabled() && await pg.locator('#cx-wh-save').count() === 0 && await pg.locator('#cx-wh-test').count() === 0 && await pg.locator('#cx-wh-rot').count() === 0 && await pg.locator('.cx-evrow').count() === 5, 'leitura: campos desabilitados, sem salvar/teste/girar, lista visível'); ok(errs.length === 0, 'sem erro'); await ctx.close();
  }

  console.log('\n== teclado e rótulos');
  {
    const w = newWorld({}); const { ctx, pg } = await setup(browser, 1280, w); await open(pg, originA);
    await pg.focus('#cx-wh-url'); await pg.keyboard.type('https://sistema.exemplo.com.br/hook'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#cx-wsec');
    ok(await pg.evaluate(() => document.activeElement.id) === 'cx-wcopy', 'Enter envia; foco vai ao Copiar'); await pg.keyboard.press('Tab'); ok(await pg.evaluate(() => document.activeElement.id) === 'cx-wsaved', 'Tab: confirmação'); await pg.keyboard.press('Space'); await pg.keyboard.press('Tab'); await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => !document.querySelector('.modal')); ok(true, 'Enter no Fechar fecha');
    const unl = await pg.evaluate(() => [...document.querySelectorAll('#cx-wh button, #cx-wh input, #cx-wh select')].filter((i) => i.offsetParent && !(i.labels && i.labels.length) && !i.getAttribute('aria-label') && !i.textContent.trim()).map((i) => i.id)); ok(unl.length === 0, 'todo controle tem nome acessível ' + unl.join(','));
    await ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
