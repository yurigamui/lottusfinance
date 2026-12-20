#!/usr/bin/env node
// Configurações › Faturamento (Etapa A) + banner no portal, no navegador, com o Supabase SIMULADO (nada toca a produção; a migração 20261215100000 não está aplicada).
// O servidor simulado reescreve à mão o CONTRATO das RPCs (partner_billing_profile_get/save); o comportamento real do banco é testado em faturamento-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/faturamento-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/partners');
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const shotsIdx = process.argv.indexOf('--shots'); const SHOTS = shotsIdx > 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  // 320/375: o app mostra "Acesse pelo computador" abaixo de 760 px; aqui o aviso é desligado para testar o componente (mesmo padrão de marca-ui.cjs)
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const FID = '11111111-1111-4111-8111-111111111111';

/* ---------- servidor simulado (contrato da migração) ---------- */
const cnpjOk = (d) => { if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false; const dv = (n) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += +d[i] * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; }; return dv(12) === +d[12] && dv(13) === +d[13]; };
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const KNOWN = ['emails', 'billing_name', 'billing_doc', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'contact_name', 'contact_phone', 'billing_im'];
const BAD = /[<>\u0001-\u001f]/;
class Err extends Error { constructor(m, hint) { super(m); this.hint = hint || ''; } }
function clean(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Err('invalid_input');
  Object.keys(p).forEach((k) => { if (!KNOWN.includes(k)) throw new Err('unknown_field'); });
  const em = []; (Array.isArray(p.emails) ? p.emails : []).forEach((x) => { const t = String(x).trim().toLowerCase(); if (!t) return; if (t.length > 120 || !/^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/.test(t)) throw new Err('invalid_email'); if (!em.includes(t)) em.push(t); });
  if (!em.length) throw new Err('required', 'emails'); if (em.length > 5) throw new Err('too_many_emails');
  const nm = String(p.billing_name || '').trim(); if (!nm) throw new Err('required', 'billing_name'); if (nm.length < 2 || nm.length > 150 || BAD.test(nm)) throw new Err('invalid_name');
  const doc = String(p.billing_doc || '').replace(/\D/g, ''); if (!doc) throw new Err('required', 'billing_doc'); if (!cnpjOk(doc)) throw new Err('invalid_cnpj');
  const cep = String(p.cep || '').replace(/\D/g, ''); if (!cep) throw new Err('required', 'cep'); if (cep.length !== 8) throw new Err('invalid_cep');
  const uf = String(p.uf || '').trim().toUpperCase(); if (!uf) throw new Err('required', 'uf'); if (!UFS.includes(uf)) throw new Err('invalid_uf');
  const o = {}; const MAX = { logradouro: 120, numero: 20, complemento: 60, bairro: 80, cidade: 80, contact_name: 80, billing_im: 30 };
  for (const f of Object.keys(MAX)) { const v = String(p[f] || '').trim(); if (!v && ['logradouro', 'numero', 'bairro', 'cidade'].includes(f)) throw new Err('required', f); if (v && (v.length > MAX[f] || BAD.test(v) || (f === 'contact_name' && v.length < 2))) throw new Err('invalid_text', f); o[f] = v || null; }
  const tel = String(p.contact_phone || '').replace(/\D/g, ''); if (tel && !/^\d{10,13}$/.test(tel)) throw new Err('invalid_phone');
  return { ...o, emails: em, billing_name: nm, billing_doc: doc, cep, uf, contact_phone: tel || null };
}
const REQ = ['billing_name', 'billing_doc', 'cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf'];
function view(w) {
  const b = w.profile || {}; const miss = []; if (!(b.emails || []).length) miss.push('emails'); REQ.forEach((k) => { if (!b[k]) miss.push(k); });
  return { funder_id: FID, exists: !!w.profile, emails: b.emails || [], billing_name: b.billing_name || null, billing_doc: b.billing_doc || null, cep: b.cep || null, logradouro: b.logradouro || null, numero: b.numero || null, complemento: b.complemento || null, bairro: b.bairro || null, cidade: b.cidade || null, uf: b.uf || null,
    contact_name: b.contact_name || null, contact_phone: b.contact_phone || null, billing_im: b.billing_im || null, updated_at: w.profile ? w.updated : null, complete: miss.length === 0, missing: miss };
}
const FULL = { emails: ['financeiro@fundo.com.br'], billing_name: 'Fundo Exemplo FIDC', billing_doc: '11222333000181', cep: '01310100', logradouro: 'Avenida Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', contact_name: null, contact_phone: null, billing_im: null };
function newWorld(o = {}) { return { calls: [], profile: o.profile === undefined ? null : o.profile, updated: '2026-12-15T14:30:00-03:00', isAdmin: o.isAdmin !== false, failGet: !!o.failGet, delayGet: o.delayGet || 0, failSave: null, delaySave: o.delaySave || 0, offline: false }; }
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: w.isAdmin ? 'admin' : 'viewer', is_admin: w.isAdmin, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: w.isAdmin, can_sign: true }, funder: {}, team: [] };
    case 'partner_billing_profile_get': if (w.failGet) throw new Err('unavailable'); return { ...view(w), can_edit: w.isAdmin };
    case 'partner_billing_profile_save': {
      if (w.failSave) throw new Err(w.failSave, w.failHint); if (!w.isAdmin) throw new Err('forbidden');
      w.profile = clean(a.p); w.updated = new Date().toISOString(); return { ...view(w), ok: true };
    }
    case 'partner_email_pause_get': return { paused: false };
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem(key, tok); } }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = []; const external = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }   // fonte e lista de bancos já existem no app (não são desta tela)
    if (w.offline && /\/rest\/v1\/rpc\//.test(u)) return r.abort('internetdisconnected');
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partner_billing_profile_get' && w.delayGet) await new Promise((x) => setTimeout(x, w.delayGet));
      if (m[1] === 'partner_billing_profile_save' && w.delaySave) await new Promise((x) => setTimeout(x, w.delaySave));
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: e.hint || null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; if (el.closest('.sr, [hidden]') || el.classList.contains('sr')) return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; if (b.right > vw + 1 || b.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); }, sel);
const smallTargets = (pg, root) => pg.evaluate((r) => [...document.querySelectorAll(r + ' button, ' + r + ' input:not([type=hidden]), ' + r + ' select, ' + r + ' .fat-banner-link')].filter((e) => e.offsetParent && !e.closest('[hidden]') && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.name || e.textContent.trim().slice(0, 20)) + ':' + Math.round(e.getBoundingClientRect().height)), root);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
async function open(pg, origin, hash = '#/config/faturamento') { await pg.goto(origin + '/' + hash); await pg.waitForSelector('#fat-form, #fat-retry, .fat-skel', { state: 'attached', timeout: 10000 }); }
async function ready(pg) { await pg.waitForSelector('#fat-form', { timeout: 10000 }); await pg.waitForTimeout(150); }
async function fillValid(pg, extra = {}) {
  const v = { billing_name: 'Fundo Exemplo FIDC', billing_doc: '11222333000181', cep: '01310100', logradouro: 'Avenida Paulista', numero: '1000', bairro: 'Bela Vista', cidade: 'São Paulo', ...extra };
  await pg.fill('#fat-email-0', 'Financeiro@Fundo.com.br');
  for (const [k, val] of Object.entries(v)) await pg.fill('#fat-' + k, val);
  await pg.selectOption('#fat-uf', 'SP');
}
async function waitCall(pg, w, fn, n = 1) { for (let i = 0; i < 60 && callsOf(w, fn).length < n; i++) await pg.waitForTimeout(100); await pg.waitForTimeout(300); }
const textContrast = (pg, sel) => pg.evaluate((s) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const L = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const el = document.querySelector(s); if (!el) return null;
  let bg = null, p = el; while (p && !bg) { const c = getComputedStyle(p).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) bg = c; p = p.parentElement; }
  const x = L(rgba(getComputedStyle(el).color)), y = L(rgba(bg || '#fff')); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
}, sel);

const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();

  /* ===== AC1, AC2, AC29 e responsivo: vazio em cada largura ===== */
  for (const [width, origin] of [[320, originN], [375, originN], [768, originA], [1024, originA], [1280, originA], [1440, originA], [1920, originA], [2560, originA]]) {
    console.log(`\n== largura ${width}px (vazio)`);
    const w = newWorld(); const { ctx, pg, errs, external } = await setup(browser, width, w);
    await open(pg, origin); await ready(pg);
    const tabs = await pg.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].map((b) => b.textContent.trim()));
    const i = tabs.indexOf('Faturamento'); ok(i > 0 && tabs[i - 1] === 'Contabilidade' && tabs[i + 1] === 'Conexões', 'AC1: aba entre Contabilidade e Conexões (Conexões vem depois de Faturamento): ' + tabs.join(' | '));
    ok(await pg.locator('[data-tab=faturamento].active').count() === 1 && await pg.evaluate(() => location.hash) === '#/config/faturamento', 'AC1: rota ativa a aba');
    ok(/Ainda não há dados de faturamento\. Preencha para a Lottus enviar notas fiscais e boletos\./.test(await txt(pg, '#fat-note')), 'AC2: aviso de vazio');
    ok(await pg.locator('[data-email]').count() === 1 && await pg.inputValue('#fat-email-0') === '' && await pg.inputValue('#fat-billing_name') === '' && await pg.inputValue('#fat-billing_doc') === '', 'AC2: 1 linha de e-mail e nada pré-preenchido');
    ok(await pg.evaluate(() => document.activeElement.id) === 'fat-email-0', 'vazio: foco no primeiro e-mail');
    ok(await pg.locator('#fat-save').isDisabled() && await pg.locator('#fat-discard').isHidden() && /Nada para salvar/.test(await txt(pg, '#fat-dirty')), 'Salvar desabilitado e "Nada para salvar." sem alteração');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal');
    ok((await overflow(pg, '.fat')).length === 0, 'nada passa da borda' + JSON.stringify(await overflow(pg, '.fat')));
    const st = await smallTargets(pg, '.fat'); ok(st.length === 0, 'alvos >= 44 px' + (st.length ? ' ' + st.join(', ') : ''));
    const cols = await pg.evaluate(() => { const a = [...document.querySelectorAll('.fat-addr > .field')].map((e) => Math.round(e.getBoundingClientRect().top)); return new Set(a).size < a.length; });
    console.log('  endereço em mais de uma coluna: ' + cols);
    if (width >= 1920) ok(await pg.evaluate(() => document.querySelector('.fat').getBoundingClientRect().width <= 961), 'contêiner limitado a 960 px');
    ok(external.length === 0, 'AC8: nenhuma requisição fora do Supabase' + external.join(','));
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `faturamento-vazio-${width}.png`), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== e-mails: AC3, AC4, AC5, AC6 ===== */
  console.log('\n== e-mails (1280)');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await ready(pg);
    ok(/1 de 5 e-mails/.test(await txt(pg, '#fat-count')) && await pg.locator('.fat-rm').isDisabled(), '1 linha: contador "1 de 5" e Remover desabilitado (vazia)');
    for (let n = 2; n <= 5; n++) { await pg.click('#fat-add'); ok(await pg.evaluate(() => document.activeElement.dataset.email) === String(n - 1), `AC5: foco no novo campo (${n})`); }
    ok(await pg.locator('[data-email]').count() === 5 && /5 de 5 e-mails/.test(await txt(pg, '#fat-count')) && /Limite de 5 e-mails/.test(await txt(pg, '#fat-count')) && await pg.locator('#fat-add').isDisabled(), 'AC3: 5 linhas, "5 de 5", botão desabilitado com "Limite de 5 e-mails"');
    await pg.fill('#fat-email-4', 'e@x.com'); await pg.press('#fat-email-4', 'Enter');
    ok(await pg.locator('[data-email]').count() === 5, 'AC3: Enter na última linha não cria o 6º');
    await pg.fill('#fat-email-0', 'a@x.com'); await pg.fill('#fat-email-1', 'b@x.com'); await pg.fill('#fat-email-2', 'c@x.com');
    await pg.click('[data-rm="2"]'); ok(await pg.locator('[data-email]').count() === 4 && await pg.evaluate(() => document.activeElement.id) === 'fat-email-1' && /4 de 5/.test(await txt(pg, '#fat-count')), 'AC4: remover leva o foco ao campo anterior e atualiza o contador');
    ok(await pg.inputValue('#fat-email-0') === 'a@x.com' && await pg.inputValue('#fat-email-1') === 'b@x.com', 'AC4: valores preservados ao remover');
    await pg.click('[data-rm="0"]'); ok(await pg.evaluate(() => document.activeElement.id) === 'fat-email-0' && await pg.inputValue('#fat-email-0') === 'b@x.com', 'AC4: remover o primeiro leva o foco ao novo primeiro');
    while (await pg.locator('[data-email]').count() > 1) await pg.click('[data-rm="0"]');
    ok(await pg.locator('[data-email]').count() === 1, 'AC4: remover tudo deixa 1 linha');
    await pg.fill('#fat-email-0', 'x@y.com'); await pg.click('[data-rm="0"]'); ok(await pg.locator('[data-email]').count() === 1 && await pg.inputValue('#fat-email-0') === '' && await pg.evaluate(() => document.activeElement.id) === 'fat-email-0', 'AC4: remover a última linha limpa o campo e devolve o foco');
    // AC6
    await fillValid(pg, {}); await pg.fill('#fat-email-0', 'a@b'); await pg.click('#fat-save'); await pg.waitForTimeout(200);
    ok(/E-mail inválido\. Confira o endereço\./.test(await txt(pg, '#fat-ee-0')) && await pg.getAttribute('#fat-email-0', 'aria-invalid') === 'true' && callsOf(w, 'partner_billing_profile_save').length === 0, 'AC6: "a@b" mostra erro na linha e não chama a rede');
    ok(await pg.evaluate(() => document.activeElement.id) === 'fat-email-0' && !(await pg.locator('#fat-err').isHidden()), 'AC6: foco no e-mail inválido e resumo no topo do formulário');
    await pg.fill('#fat-email-0', 'Financeiro@Fundo.com.br'); await pg.click('#fat-add'); await pg.fill('#fat-email-1', 'FINANCEIRO@fundo.com.br ');
    await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save');
    const sv = callsOf(w, 'partner_billing_profile_save')[0].args.p;
    ok(JSON.stringify(sv.emails) === '["financeiro@fundo.com.br"]', 'AC6: minúsculas e repetido gravado uma vez: ' + JSON.stringify(sv.emails));
    ok(/E-mails repetidos foram unidos\./.test(await txt(pg, '.toast-msg')) && /Dados de faturamento salvos\./.test(await txt(pg, '.toast-msg')), 'AC6: usuário avisado dos repetidos');
    ok(await pg.locator('[data-email]').count() === 1, 'AC6: a lista volta sem a repetida');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== validação no cliente: AC7..AC11 ===== */
  console.log('\n== validação (1280)');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await ready(pg);
    // AC10: tudo vazio
    await pg.fill('#fat-email-0', 'x@y.com'); await pg.click('#fat-save'); await pg.waitForTimeout(150);
    ok(/Obrigatório\./.test(await txt(pg, '#fat-e-billing_name')) && /Obrigatório\./.test(await txt(pg, '#fat-e-billing_doc')) && /Obrigatório\./.test(await txt(pg, '#fat-e-cep')) && /Obrigatório\./.test(await txt(pg, '#fat-e-uf')) && /Obrigatório\./.test(await txt(pg, '#fat-e-numero')), 'AC10: obrigatórios vazios mostram "Obrigatório."');
    ok(await pg.evaluate(() => document.activeElement.id) === 'fat-billing_name' && callsOf(w, 'partner_billing_profile_save').length === 0, 'AC10: foco no primeiro campo com erro e nada enviado');
    await pg.fill('#fat-email-0', ''); await pg.fill('#fat-billing_name', 'x'); await pg.click('#fat-save'); ok(/Informe pelo menos um e-mail\./.test(await txt(pg, '#fat-e-emails')) && await pg.evaluate(() => document.activeElement.id) === 'fat-email-0', 'AC10: sem e-mail: "Informe pelo menos um e-mail." e foco no primeiro');
    await pg.fill('#fat-billing_name', ''); await pg.fill('#fat-email-0', 'x@y.com');
    ok(await pg.locator('#fat-uf option').count() === 28 && /Corrija os campos destacados\./.test(await txt(pg, '#fat-err')), 'AC10: UF só com as 27 siglas (+ Selecione) e resumo');
    ok((await pg.locator('#fat-e-billing_name').getAttribute('role')) === 'alert' && (await pg.getAttribute('#fat-billing_name', 'aria-describedby')).includes('fat-e-billing_name'), 'erro com role=alert e aria-describedby');
    await fillValid(pg);
    // AC7 CNPJ
    await pg.fill('#fat-billing_doc', '11.111.111/1111-11'); await pg.click('#fat-save'); await pg.waitForTimeout(150);
    ok(/CNPJ inválido\. Confira os 14 números\./.test(await txt(pg, '#fat-e-billing_doc')) && await pg.evaluate(() => document.activeElement.id) === 'fat-billing_doc', 'AC7: 11.111.111/1111-11 recusado, foco no campo');
    await pg.fill('#fat-billing_doc', '11222333000180'); await pg.click('#fat-save'); ok(/CNPJ inválido/.test(await txt(pg, '#fat-e-billing_doc')), 'AC7: dígito verificador errado recusado');
    await pg.fill('#fat-billing_doc', '11.222.333/0001-8A'); await pg.click('#fat-save'); ok(/CNPJ inválido/.test(await txt(pg, '#fat-e-billing_doc')), 'AC7: letra no CNPJ recusada (a máscara aceita, o banco não)');
    ok(callsOf(w, 'partner_billing_profile_save').length === 0, 'AC7: nada enviado com CNPJ inválido');
    // AC8 CEP
    await pg.fill('#fat-billing_doc', '11222333000181'); ok(await pg.inputValue('#fat-billing_doc') === '11.222.333/0001-81', 'máscara do CNPJ');
    await pg.fill('#fat-cep', '12345678'); ok(await pg.inputValue('#fat-cep') === '12345-678', 'AC8: máscara do CEP 12345-678');
    await pg.fill('#fat-cep', '1234'); await pg.click('#fat-save'); ok(/CEP inválido\. Use 8 números\./.test(await txt(pg, '#fat-e-cep')) && await pg.evaluate(() => document.activeElement.id) === 'fat-cep', 'AC8: CEP curto mostra erro no campo');
    await pg.fill('#fat-cep', '01310100');
    ok(await pg.getAttribute('#fat-cep', 'autocomplete') === 'postal-code' && await pg.getAttribute('#fat-contact_phone', 'autocomplete') === 'tel-national', 'autocomplete: postal-code e tel-national mantidos pelas máscaras');
    // AC9 telefone
    await pg.fill('#fat-contact_phone', '1198'); await pg.click('#fat-save'); ok(/Telefone inválido\. Use DDD e número\./.test(await txt(pg, '#fat-e-contact_phone')), 'AC9: telefone curto recusado');
    await pg.fill('#fat-contact_phone', ''); await pg.fill('#fat-contact_name', 'a'); await pg.click('#fat-save'); ok(/Texto inválido ou longo demais \(máx\. 80 caracteres, mínimo 2, sem < ou >\)\./.test(await txt(pg, '#fat-e-contact_name')), 'nome do contato com 1 letra recusado');
    await pg.fill('#fat-contact_name', '');
    // AC11
    await pg.fill('#fat-logradouro', '<script>alert(1)</script>'); await pg.click('#fat-save'); ok(/Texto inválido ou longo demais \(máx\. 120 caracteres, sem < ou >\)\./.test(await txt(pg, '#fat-e-logradouro')), 'AC11: "<" recusado');
    await pg.fill('#fat-logradouro', 'x'.repeat(130)); ok(await pg.inputValue('#fat-logradouro') === 'x'.repeat(120), 'campo limita o tamanho (maxlength 120)');
    await pg.fill('#fat-logradouro', 'Avenida Paulista'); await pg.fill('#fat-numero', 's/n');
    await pg.fill('#fat-contact_phone', '(11) 91234-5678'); ok(!(await txt(pg, '#fat-e-contact_phone')), 'AC9: telefone com máscara aceito');
    await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save');
    const p = callsOf(w, 'partner_billing_profile_save')[0].args.p;
    ok(Object.keys(p).every((k) => KNOWN.includes(k)) && p.billing_doc === '11222333000181' && p.cep === '01310100' && p.contact_phone === '11912345678' && p.uf === 'SP' && p.numero === 's/n', 'payload: só chaves do contrato, CNPJ/CEP/telefone só dígitos: ' + JSON.stringify(p));
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== XSS vindo do banco, preenchido, sucesso (AC11, AC12, AC13, AC14) ===== */
  console.log('\n== preenchido / salvar (1280)');
  {
    const bad = '<img src=x onerror=window.__xss=1>';
    const w = newWorld({ profile: { ...FULL, billing_name: bad, complemento: bad, emails: ['a@b.co', 'c@d.co'] } }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await ready(pg);
    ok(await pg.evaluate(() => window.__xss === undefined) && await pg.inputValue('#fat-billing_name') === bad && await pg.locator('#fat-form img').count() === 0, 'AC11: valor do banco com <img onerror> não executa');
    ok(await pg.inputValue('#fat-billing_doc') === '11.222.333/0001-81' && await pg.inputValue('#fat-cep') === '01310-100' && await pg.inputValue('#fat-uf') === 'SP' && await pg.locator('[data-email]').count() === 2, 'carrega mascarado: CNPJ, CEP, UF e 2 e-mails');
    ok(/Atualizado em 15\/12\/2026 às 14:30/.test(await txt(pg, '#fat-upd')) && (await pg.locator('#fat-note').innerHTML()) === '', 'completo: "Atualizado em dd/mm/aaaa às HH:MM" e sem aviso');
    ok(await pg.evaluate(() => document.activeElement.id) === 'fat-title', 'preenchido: foco no título da aba');
    await pg.fill('#fat-billing_name', 'Fundo Novo'); await pg.fill('#fat-complemento', '');
    ok(await pg.locator('#fat-save').isEnabled() && await pg.locator('#fat-discard').isVisible() && /Você tem alterações não salvas\./.test(await txt(pg, '#fat-dirty')), 'alteração: Salvar habilita, Descartar e aviso aparecem');
    await pg.click('#fat-discard'); ok(await pg.inputValue('#fat-billing_name') === bad && await pg.locator('#fat-save').isDisabled(), 'Descartar volta ao salvo');
    w.profile.billing_name = 'Fundo Exemplo FIDC'; w.profile.complemento = null; await pg.reload(); await ready(pg);
    // AC13: duplo clique com atraso
    w.delaySave = 700; await pg.fill('#fat-billing_name', 'Fundo Renomeado');
    await pg.dblclick('#fat-save'); await pg.waitForTimeout(150);
    ok(/Salvando…/.test(await txt(pg, '#fat-save')) && await pg.locator('#fat-save').isDisabled() && await pg.locator('#fat-billing_name').isDisabled() && await pg.getAttribute('#fat-form', 'aria-busy') === 'true', 'AC14: "Salvando…", botão e campos desabilitados, aria-busy');
    await waitCall(pg, w, 'partner_billing_profile_save');
    ok(callsOf(w, 'partner_billing_profile_save').length === 1, 'AC13: duplo clique = uma só chamada');
    ok(/Dados de faturamento salvos\./.test(await txt(pg, '.toast-msg')) && await pg.locator('#fat-save').isDisabled() && /Salvar/.test(await txt(pg, '#fat-save')) && await pg.evaluate(() => document.activeElement.id) === 'fat-save', 'AC12: toast, Salvar desabilitado sem alteração, foco no botão');
    ok(/Atualizado em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/.test(await txt(pg, '#fat-upd')) && await pg.inputValue('#fat-billing_name') === 'Fundo Renomeado', 'AC12: atualizado em e valores');
    await pg.reload(); await ready(pg); ok(await pg.inputValue('#fat-billing_name') === 'Fundo Renomeado' && await pg.inputValue('#fat-billing_doc') === '11.222.333/0001-81', 'AC12: recarregar mantém tudo');
    w.delaySave = 0; await pg.fill('#fat-numero', '1001'); await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save', 2);
    ok(callsOf(w, 'partner_billing_profile_save').length === 2 && w.profile.numero === '1001', 'AC13: com alteração, salva normalmente de novo');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-preenchido-1280.png'), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== incompleto, erros do servidor por código, rede (AC14, AC15) ===== */
  console.log('\n== incompleto / erros do servidor / rede (1280)');
  {
    let w = newWorld({ profile: { ...FULL, cep: null, bairro: null, emails: [] } }); let c = await setup(browser, 1280, w); let pg = c.pg;
    await open(pg, originA); await ready(pg);
    ok(/Faltam dados para completar o faturamento: E-mails, CEP, Bairro\./.test(await txt(pg, '#fat-note')), 'incompleto: lista os campos que faltam em português');
    ok(!(await txt(pg, '#fat-e-cep')), 'incompleto: sem erro vermelho ao carregar');
    await pg.focus('#fat-cep'); await pg.focus('#fat-numero'); ok(/Obrigatório\./.test(await txt(pg, '#fat-e-cep')), 'incompleto: "Obrigatório." ao sair do campo');
    await c.ctx.close();

    w = newWorld(); c = await setup(browser, 1280, w); pg = c.pg;
    await open(pg, originA); await ready(pg); await fillValid(pg);
    // cada código do banco -> campo e texto (o cliente deixaria passar: simula divergência de regra)
    const cases = [['invalid_cnpj', null, 'billing_doc', /CNPJ inválido\. Confira os 14 números\./], ['invalid_cep', null, 'cep', /CEP inválido/], ['invalid_uf', null, 'uf', /Escolha a UF\./], ['invalid_name', null, 'billing_name', /Informe a razão social/], ['invalid_phone', null, 'contact_phone', /Telefone inválido\. Use DDD e número\./],
      ['invalid_text', 'bairro', 'bairro', /Texto inválido ou longo demais \(máx\. 80 caracteres, sem < ou >\)\./], ['required', 'numero', 'numero', /^! Obrigatório\.$/]];
    for (const [code, hint, field, re] of cases) {
      w.failSave = code; w.failHint = hint;
      await pg.evaluate(() => document.activeElement.blur()); await pg.waitForTimeout(100);   // sair do campo antes: limpar o erro dele mexe no layout e o clique erraria o botão
      w.calls.length = 0; await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save');
      ok(re.test(await txt(pg, '#fat-e-' + field)) && await pg.evaluate(() => document.activeElement.id) === 'fat-' + field, `erro ${code}${hint ? ' (hint ' + hint + ')' : ''} -> campo ${field}`);
      ok(await pg.inputValue('#fat-billing_name') === 'Fundo Exemplo FIDC' && await pg.locator('#fat-save').isEnabled(), `  ${code}: valores mantidos e Salvar disponível`);
    }
    w.failHint = null; w.failSave = 'invalid_email'; await pg.click('#fat-save'); await pg.waitForTimeout(500); ok(/E-mail inválido\. Confira o endereço\./.test(await txt(pg, '#fat-e-emails')), 'invalid_email -> lista de e-mails');
    w.failSave = 'too_many_emails'; await pg.click('#fat-save'); await pg.waitForTimeout(500); ok(/O máximo é 5 e-mails\./.test(await txt(pg, '#fat-e-emails')), 'too_many_emails -> lista de e-mails');
    for (const [code, re] of [['forbidden', /Só administradores do fundo alteram os dados de faturamento\./], ['not_partner', /Seu acesso a este fundo não está ativo\. Entre de novo\./], ['unknown_field', /Recarregue a página e tente de novo/], ['insufficient_level', /Seu nível de acesso não permite esta ação\./], ['mfa_required', /Não foi possível confirmar o seu acesso/]]) {
      w.failSave = code; await pg.click('#fat-save'); await pg.waitForTimeout(500);
      ok(re.test(await txt(pg, '#fat-err')) && !(await pg.locator('#fat-err').isHidden()), `erro geral ${code} no error-box`);
    }
    // AC14 rede
    w.failSave = null; w.offline = true; await pg.click('#fat-save'); await pg.waitForTimeout(800);
    ok(/Não foi possível salvar\. Verifique a conexão e tente de novo\./.test(await txt(pg, '#fat-err')) && await pg.locator('.toast.error').count() >= 1 && await pg.inputValue('#fat-billing_name') === 'Fundo Exemplo FIDC' && await pg.locator('#fat-save').isEnabled(), 'AC14: erro de rede: mensagem, toast, valores mantidos, Salvar disponível');
    w.offline = false; w.calls.length = 0; await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save'); ok(!!w.profile && /Dados de faturamento salvos/.test(await txt(pg, '.toast-msg')), 'AC14: tentar de novo funciona');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-erro-1280.png'), fullPage: true });
    await c.ctx.close();

    // AC15: leitura com erro
    w = newWorld({ failGet: true }); c = await setup(browser, 1280, w); pg = c.pg;
    await open(pg, originA); await pg.waitForSelector('#fat-retry');
    ok(/Não foi possível carregar os dados de faturamento\./.test(await txt(pg, '.error-box')) && await pg.locator('#fat-form').count() === 0, 'AC15: erro de leitura: mensagem e nenhum campo');
    w.failGet = false; await pg.click('#fat-retry'); await ready(pg); ok(true, 'AC15: Tentar de novo recupera');
    await c.ctx.close();

    // carregando
    w = newWorld({ delayGet: 900 }); c = await setup(browser, 1280, w); pg = c.pg;
    await pg.goto(originA + '/#/config/faturamento'); await pg.waitForSelector('.fat-skel', { timeout: 10000 });
    ok(await pg.locator('[aria-busy=true]').count() >= 1 && /Carregando os dados de faturamento/.test(await txt(pg, '.fat-skel')) && await pg.locator('#fat-form').count() === 0, 'carregando: esqueleto com aria-busy, sem formulário clicável');
    await ready(pg); await c.ctx.close();
  }

  /* ===== AC16: somente leitura ===== */
  console.log('\n== não admin (1280)');
  {
    for (const prof of [{ ...FULL }, null]) {
      const w = newWorld({ isAdmin: false, profile: prof }); const { ctx, pg, errs } = await setup(browser, 1280, w);
      await open(pg, originA); await ready(pg);
      ok(/Só administradores do fundo alteram os dados de faturamento\./.test(await txt(pg, '#fat-note')), 'AC16: aviso de só leitura' + (prof ? '' : ' (sem perfil)'));
      if (!prof) ok(/O faturamento ainda não foi preenchido\. Peça a um administrador do fundo\./.test(await txt(pg, '#fat-note')), 'AC16: sem perfil, pede a um administrador');
      const enabled = await pg.evaluate(() => [...document.querySelectorAll('#fat-form input, #fat-form select, #fat-form button')].filter((e) => !e.disabled).map((e) => e.id));
      ok(enabled.length === 0, 'AC16: todos os campos desabilitados' + enabled.join(','));
      ok(await pg.locator('#fat-save, #fat-add, [data-rm], #fat-discard').count() === 0, 'AC16: sem Salvar/Adicionar/Remover');
      if (prof) ok(await pg.inputValue('#fat-billing_doc') === '11.222.333/0001-81', 'AC16: dados visíveis');
      ok(await pg.evaluate(() => window.BO.faturamento.dirty()) === false, 'não admin nunca fica "sujo"');
      ok(await pg.locator('#billing-banner').count() === 0, 'AC19: não admin não vê o banner');
      if (SHOTS && prof) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-leitura-1280.png'), fullPage: true });
      ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
    }
  }

  /* ===== AC18: trocar de aba com alteração pendente ===== */
  console.log('\n== sair sem salvar (1280)');
  {
    const w = newWorld({ profile: { ...FULL } }); const { ctx, pg } = await setup(browser, 1280, w);
    await open(pg, originA); await ready(pg);
    await pg.click('[data-tab=marca]'); await pg.waitForTimeout(300); ok(await pg.evaluate(() => location.hash) === '#/config/marca' && await pg.locator('.modal').count() === 0, 'AC18: sem alteração, troca de aba direto');
    await pg.click('[data-tab=faturamento]'); await ready(pg); await pg.fill('#fat-billing_name', 'Mudei');
    await pg.click('[data-tab=equipe]'); await pg.waitForSelector('.modal');
    ok(/Sair sem salvar\?/.test(await txt(pg, '.modal h2')) && /As alterações da aba Faturamento serão perdidas\./.test(await txt(pg, '.modal')), 'AC18: confirmação "Sair sem salvar?"');
    await pg.click('.modal [data-act=cancel]'); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => location.hash) === '#/config/faturamento' && await pg.inputValue('#fat-billing_name') === 'Mudei', 'AC18: cancelar mantém tudo');
    await pg.click('[data-tab=equipe]'); await pg.waitForSelector('.modal'); await pg.click('.modal [data-act=ok]'); await pg.waitForTimeout(400);
    ok(await pg.evaluate(() => location.hash) === '#/config/equipe', 'AC18: confirmar sai');
    await ctx.close();
  }

  /* ===== banner AC19..AC23 ===== */
  console.log('\n== banner (1280)');
  {
    let w = newWorld({ profile: null }); let c = await setup(browser, 1280, w); let pg = c.pg;
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 });
    ok(/Complete os dados de faturamento do fundo para a Lottus enviar notas fiscais e boletos\./.test(await txt(pg, '#billing-banner')) && await pg.getAttribute('#billing-banner', 'role') === 'status', 'AC19: banner visível no painel, role=status');
    ok(await pg.evaluate(() => { const b = document.getElementById('billing-banner'), v = document.getElementById('view'); return b.nextElementSibling === v || b.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING; }), 'AC19: banner antes do conteúdo');
    const st = await smallTargets(pg, '#billing-banner'); ok(st.length === 0, 'AC23: alvos do banner >= 44 px' + st.join(','));
    ok(await pg.locator('#billing-banner a').innerText() === 'Completar dados' && await pg.getAttribute('#billing-banner a', 'href') === '#/config/faturamento', 'AC19: link "Completar dados" com nome próprio');
    ok(!(await hscroll(pg)), 'banner sem rolagem horizontal');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-banner-1280.png') });
    await pg.click('#billing-banner a'); await ready(pg);
    ok(await pg.evaluate(() => document.activeElement.id) === 'fat-email-0' && await pg.locator('#billing-banner').count() === 1, 'AC19: o link abre a aba (foco no 1º e-mail) e o banner segue visível até completar');
    await pg.click('#billing-banner button'); await pg.waitForTimeout(150);
    ok(await pg.locator('#billing-banner').count() === 0 && await pg.evaluate(() => document.activeElement.id) === 'view', 'AC20: Dispensar esconde e leva o foco ao conteúdo');
    ok(/Ainda não há dados de faturamento/.test(await txt(pg, '#fat-note')), 'AC20: a aba continua com o aviso');
    await pg.evaluate(() => { location.hash = '#/painel'; }); await pg.waitForTimeout(500); ok(await pg.locator('#billing-banner').count() === 0, 'AC20: dispensado sobrevive a trocar de tela');
    await pg.reload(); await pg.waitForTimeout(1200); ok(await pg.locator('#billing-banner').count() === 0, 'AC20: dispensado vale na sessão (recarregar a aba)');
    await c.ctx.close();
    // nova sessão: volta
    w = newWorld({ profile: null }); c = await setup(browser, 1280, w); pg = c.pg;
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 }); ok(true, 'AC20: em nova sessão o banner volta');
    // AC21: salvar completo remove o banner sem recarregar
    await pg.goto(originA + '/#/config/faturamento'); await pg.waitForTimeout(300);
    ok(await pg.locator('#billing-banner').count() === 1, 'banner presente antes de salvar');
    await ready(pg); await fillValid(pg); await pg.click('#fat-save'); await waitCall(pg, w, 'partner_billing_profile_save');
    ok(await pg.locator('#billing-banner').count() === 0, 'AC21: salvar completo remove o banner sem recarregar');
    await pg.goto(originA + '/#/painel'); await pg.reload(); await pg.waitForTimeout(1500); ok(await pg.locator('#billing-banner').count() === 0, 'AC21: novo carregamento não mostra o banner');
    await c.ctx.close();
    // completo: sem banner
    w = newWorld({ profile: { ...FULL } }); c = await setup(browser, 1280, w); pg = c.pg;
    await pg.goto(originA + '/#/painel'); await pg.waitForTimeout(1500); ok(await pg.locator('#billing-banner').count() === 0, 'AC19: fundo completo não mostra banner');
    await c.ctx.close();
    // AC22: falha na consulta
    w = newWorld({ failGet: true }); c = await setup(browser, 1280, w); pg = c.pg;
    await pg.goto(originA + '/#/painel'); await pg.waitForTimeout(1500);
    ok(await pg.locator('#billing-banner').count() === 0 && await pg.locator('#view').count() === 1 && c.errs.length === 0, 'AC22: falha na consulta: sem banner e o portal segue funcionando');
    await c.ctx.close();
    // AC23: convive com routing-banner (routing false) e pause-banner
    w = newWorld({ profile: null }); const orig = rpcReply; c = await setup(browser, 1280, w); pg = c.pg;
    await pg.route('**/rest/v1/rpc/partner_email_pause_get', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ paused: true }) }));
    await pg.route('**/rest/v1/rpc/partner_me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo', routing: false }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true }) }));
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 }); await pg.waitForTimeout(500);
    const boxes = await pg.evaluate(() => ['routing-banner', 'pause-banner', 'billing-banner'].map((id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
    ok(boxes[0] === null && boxes[1] && boxes[2] && boxes[2][0] >= boxes[1][1] - 1, 'AC23: sem banner de análise; pause e faturamento empilhados sem sobrepor ' + JSON.stringify(boxes));
    await c.ctx.close();
  }

  /* ===== banner e aba em 320 / 375 / 768 + tema escuro, teclado, contraste ===== */
  console.log('\n== banner e preenchido em larguras estreitas e tema escuro');
  for (const [width, origin, dark] of [[320, originN, false], [375, originN, false], [768, originA, false], [1024, originA, true], [320, originN, true]]) {
    const w = newWorld({ profile: { ...FULL, emails: ['a@b.co', 'c@d.co', 'e@f.co', 'g@h.co', 'i@j.co'], billing_name: 'N'.repeat(150), complemento: 'Sala 12 '.repeat(7).slice(0, 60), logradouro: 'Rua '.repeat(30).slice(0, 120) } });
    const { ctx, pg, errs } = await setup(browser, width, w, { dark });
    await pg.goto(origin + '/#/config/faturamento'); await ready(pg);
    ok(!(await hscroll(pg)) && (await overflow(pg, '.fat')).length === 0, `${width}px${dark ? ' escuro' : ''}: preenchido (5 e-mails, textos longos) sem rolagem horizontal nem corte ` + JSON.stringify(await overflow(pg, '.fat')));
    const st = await smallTargets(pg, '.fat'); ok(st.length === 0, `${width}px: alvos >= 44 px` + st.join(','));
    await pg.fill('#fat-cep', '12'); await pg.click('#fat-save'); await pg.waitForTimeout(150);
    ok(!(await hscroll(pg)) && (await overflow(pg, '.fat')).length === 0, `${width}px${dark ? ' escuro' : ''}: com erros de campo sem rolagem horizontal`);
    for (const [sel, nm] of [['#fat-e-cep', 'erro'], ['.fat .help', 'ajuda'], ['#fat-count', 'contador'], ['#fat-dirty', 'aviso'], ['#fat-save', 'Salvar'], ['#fat-err', 'resumo de erro']]) { const c = await textContrast(pg, sel); ok(c == null || c >= 4.5, `${width}px${dark ? ' escuro' : ''}: contraste >= 4,5:1 ${nm} = ${c}`); }
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `faturamento-erros-${width}${dark ? '-escuro' : ''}.png`), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }
  {
    const w = newWorld({ profile: null }); const { ctx, pg } = await setup(browser, 320, w, { dark: true });
    await pg.goto(originN + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 });
    ok(!(await hscroll(pg)) && (await overflow(pg, '#billing-banner')).length === 0, '320 escuro: banner sem corte'); const c = await textContrast(pg, '#billing-banner span'); ok(c >= 4.5, 'banner escuro: contraste do texto ' + c);
    const x = await textContrast(pg, '#billing-banner a'); ok(x >= 4.5, 'banner escuro: contraste do link ' + x);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-banner-320-escuro.png') });
    await ctx.close();
  }
  {
    const w = newWorld({ profile: null }); const { ctx, pg } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 });
    const b = await textContrast(pg, '#billing-banner span'); ok(b >= 4.5, 'banner claro: contraste do texto ' + b);
    await ctx.close();
  }

  /* ===== teclado (AC30) ===== */
  console.log('\n== teclado (1280)');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#billing-banner', { timeout: 10000 });
    await pg.focus('#billing-banner a'); await pg.keyboard.press('Enter'); await ready(pg);
    ok(await pg.evaluate(() => location.hash) === '#/config/faturamento', 'teclado: Enter no link do banner abre a aba');
    await pg.keyboard.type('fin@fundo.com.br'); await pg.keyboard.press('Tab'); ok(await pg.evaluate(() => document.activeElement.id) === 'fat-add', 'Tab: e-mail -> Adicionar (Remover está desabilitado)');
    await pg.keyboard.press('Space'); ok(await pg.locator('[data-email]').count() === 2 && await pg.evaluate(() => document.activeElement.id) === 'fat-email-1', 'Espaço no botão adiciona e leva o foco ao novo campo');
    await pg.keyboard.type('Segundo@Fundo.com.br'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Shift+Tab');
    const seq = []; await pg.focus('#fat-email-0'); for (let i = 0; i < 11; i++) { await pg.keyboard.press('Tab'); seq.push(await pg.evaluate(() => document.activeElement.id || document.activeElement.dataset.rm || document.activeElement.textContent.trim())); }
    console.log('  ordem de tab: ' + seq.join(' > '));
    ok(seq.indexOf('fat-email-1') < seq.indexOf('fat-add') && seq.indexOf('fat-add') < seq.indexOf('fat-billing_name') && seq.indexOf('fat-billing_name') < seq.indexOf('fat-billing_doc') && seq.indexOf('fat-billing_doc') < seq.indexOf('fat-billing_im') && seq.indexOf('fat-billing_im') < seq.indexOf('fat-cep'), 'ordem de tab = ordem visual (e-mails, razão social, CNPJ, IM, CEP)');
    await pg.focus('#fat-billing_name'); await pg.keyboard.press('Enter'); ok(callsOf(w, 'partner_billing_profile_save').length === 0, 'Enter em campo não envia o formulário');
    const fv = await pg.evaluate(() => { document.getElementById('fat-add').focus(); const e = document.activeElement; return getComputedStyle(e).boxShadow + '|' + getComputedStyle(e).outlineStyle; }); ok(!/^none\|none/.test(fv), 'foco visível');
    const unl = await pg.evaluate(() => [...document.querySelectorAll('#fat-form input, #fat-form select')].filter((i) => !(i.labels && i.labels.length) && !i.getAttribute('aria-label')).map((i) => i.id)); ok(unl.length === 0, 'todo campo tem label ou aria-label ' + unl.join(','));
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== regra 14: B.mask existente continua igual ===== */
  console.log('\n== mask.js: tipos existentes (1280)');
  {
    const w = newWorld(); const { ctx, pg } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#view', { timeout: 10000 });
    const r = await pg.evaluate(() => { const mk = (kind, v) => { const i = document.createElement('input'); i.dataset.mask = kind; document.body.appendChild(i); window.BO.mask.attach(document.body); i.value = v; i.dispatchEvent(new Event('input')); const o = i.value + '|' + i.inputMode + '|' + i.autocomplete; i.remove(); return o; };
      return { cnpj: mk('cnpj', '11222333000181'), cpf: mk('cpf', '12345678901'), phone: mk('phone', '11912345678'), money: mk('money', '1234567'), int: mk('int', 'a12b'), doc: mk('doc', '12345678901'), cep: mk('cep', '01310100'), cep2: mk('cep', '0131'), cep3: mk('cep', 'abc013101009999') }; });
    ok(r.cnpj === '11.222.333/0001-81||off' && r.cpf === '123.456.789-01|numeric|off' && r.phone === '(11) 91234-5678|tel|off' && r.money === '1.234.567|decimal|off' && r.int === '12|numeric|off' && r.doc === '123.456.789-01||off', 'mask.js: cnpj, cpf, phone, money, int e doc inalterados ' + JSON.stringify(r));
    ok(r.cep === '01310-100|numeric|off' && r.cep2 === '0131|numeric|off' && r.cep3 === '01310-100|numeric|off', 'mask.js: tipo cep (00000-000, só dígitos, máx. 8) ' + r.cep + ' ' + r.cep2 + ' ' + r.cep3);
    await ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
