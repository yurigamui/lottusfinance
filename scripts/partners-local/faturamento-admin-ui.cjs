#!/usr/bin/env node
// Admin › ficha do fundo › Faturamento (Etapa A), no navegador, com o Supabase SIMULADO (nada toca a produção; a migração 20261215100000 não está aplicada).
// O servidor simulado reescreve à mão o CONTRATO das RPCs (partner_billing_profile_get/save); o comportamento real do banco é testado em faturamento-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/faturamento-admin-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/admin');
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
function newWorld(o = {}) { return { calls: [], profile: o.profile === undefined ? null : o.profile, updated: '2026-12-15T14:30:00-03:00', level: o.level || 'approver', failGet: !!o.failGet, delayGet: o.delayGet || 0, failSave: null, delaySave: o.delaySave || 0, offline: false }; }
function rpcReply(w, fn, a) {
  const lvl = { analyst: 1, approver: 2, admin: 3 }[w.level] || 0;
  switch (fn) {
    case 'bo_me': return { name: 'Equipe Exemplo', email: 'staff@example.com', level: w.level };
    case 'bo_funder': if (a.p_id !== FID) throw new Err('funder_not_found'); return { id: FID, kind: 'fidc', cnpj: '11222333000181', legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo', address: 'Rua X', active: true, is_default: false, members: [], funding_monthly_rate: 0.018, require_signature: false, trio_ready: true, billing_mode: 'trio' };
    case 'bo_billing_profile_get': if (lvl < 1) throw new Err('insufficient_level'); if (a.p_funder !== FID) throw new Err('funder_not_found'); if (w.failGet) throw new Err('unavailable'); return view(w);
    case 'bo_billing_profile_save': if (lvl < 2) throw new Err('insufficient_level'); if (w.failSave) throw new Err(w.failSave, w.failHint); w.profile = clean(a.p); w.updated = new Date().toISOString(); return { ...view(w), ok: true };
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
      if (m[1] === 'bo_billing_profile_get' && w.delayGet) await new Promise((x) => setTimeout(x, w.delayGet));
      if (m[1] === 'bo_billing_profile_save' && w.delaySave) await new Promise((x) => setTimeout(x, w.delaySave));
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


const hash = '#/parceiros/' + FID + '/faturamento';
async function openAdmin(pg, origin, h = hash) { await pg.goto(origin + '/' + h); await pg.waitForSelector('#fp-edit, #fp-form, #fp-retry, .fp, #tab .note-box, #tab .card', { timeout: 10000 }); await pg.waitForTimeout(400); }
const srv = serve(false);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  for (const width of [320, 768, 1280]) {
    console.log(`\n== admin ${width}px`);
    const w = newWorld({ profile: null }); const { ctx, pg, errs, external } = await setup(browser, width, w);
    await openAdmin(pg, origin);
    const tabs = await pg.evaluate(() => [...document.querySelectorAll('.tabs [data-tab]')].map((b) => b.textContent.trim()));
    ok(tabs.join('|') === 'Cadastro|Condições|Faturamento|Acesso|Operações', 'AC24: aba entre Condições e Acesso: ' + tabs.join('|'));
    ok(await pg.locator('[data-tab=faturamento].active').count() === 1, 'AC24: rota direta abre a aba');
    ok(/O fundo ainda não preencheu os dados de faturamento\./.test(await txt(pg, '#tab')) && await pg.locator('#fp-edit').count() === 1 && /Incompleto/.test(await txt(pg, '#tab h2')), 'AC25: vazio: aviso, selo Incompleto e botão Editar (nível aprovador)');
    ok(!(await pg.evaluate(() => /Faturamento/.test(document.querySelector('.ready').textContent))), 'AC24: "Pronto para operar" não é afetado');
    await pg.click('#fp-edit'); ok(await pg.locator('#fp-form').count() === 1 && await pg.evaluate(() => document.activeElement.id) === 'fp-email-0', 'Editar abre o formulário com foco no 1º e-mail');
    ok(!(await hscroll(pg)) && (await overflow(pg, '.fp')).length === 0, 'sem rolagem horizontal nem corte' + JSON.stringify(await overflow(pg, '.fp')));
    if (width === 1280) {
      // validação e erros por código
      await pg.fill('#fp-email-0', 'a@b'); await pg.click('#fp-save'); await pg.waitForTimeout(150);
      ok(/E-mail inválido/.test(await txt(pg, '#fp-ee-0')) && callsOf(w, 'bo_billing_profile_save').length === 0, 'admin: e-mail inválido bloqueia no cliente');
      await pg.fill('#fp-email-0', 'Fin@Fundo.com.br'); await pg.click('#fp-add'); await pg.fill('#fp-email-1', 'fin@fundo.com.br');
      for (const [k, v] of Object.entries({ billing_name: 'Fundo Exemplo FIDC', billing_doc: '11111111111111', cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', bairro: 'Bela Vista', cidade: 'São Paulo' })) await pg.fill('#fp-' + k, v);
      await pg.selectOption('#fp-uf', 'SP'); await pg.click('#fp-save'); await pg.waitForTimeout(150);
      ok(/CNPJ inválido/.test(await txt(pg, '#fp-e-billing_doc')) && callsOf(w, 'bo_billing_profile_save').length === 0, 'admin: CNPJ 11111111111111 recusado');
      ok(await pg.inputValue('#fp-billing_doc') === '11.111.111/1111-11' && (await pg.fill('#fp-cep', '12345678'), await pg.inputValue('#fp-cep')) === '12345-678', 'máscaras de CNPJ e CEP');
      await pg.fill('#fp-billing_doc', '11222333000181'); await pg.fill('#fp-cep', '01310100');
      w.failSave = 'insufficient_level'; await pg.click('#fp-save'); await pg.waitForTimeout(500);
      ok(/Seu nível de acesso não permite alterar os dados de faturamento\./.test(await txt(pg, '#fp-err')) && await pg.inputValue('#fp-billing_name') === 'Fundo Exemplo FIDC' && await pg.locator('#fp-save').isEnabled(), 'AC26: insufficient_level na gravação: mensagem e valores mantidos');
      w.failSave = 'invalid_text'; w.failHint = 'bairro'; await pg.click('#fp-save'); await pg.waitForTimeout(500); ok(/máx\. 80 caracteres/.test(await txt(pg, '#fp-e-bairro')), 'invalid_text com hint -> campo');
      w.failSave = null; await pg.click('#fp-save'); await pg.waitForSelector('#fp-edit', { timeout: 5000 });
      const sv = callsOf(w, 'bo_billing_profile_save').pop().args;
      ok(sv.p_funder === FID && JSON.stringify(sv.p.emails) === '["fin@fundo.com.br"]' && sv.p.billing_doc === '11222333000181', 'AC26: grava com p_funder e e-mails normalizados/sem repetidos');
      ok(/Completo/.test(await txt(pg, '#tab h2')) && /11\.222\.333\/0001-81/.test(await txt(pg, '#tab')) && /Última alteração em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}\./.test(await txt(pg, '#tab')) && /Dados de faturamento salvos/.test(await txt(pg, '.toast-msg')), 'AC26: volta à leitura com os valores normalizados, selo Completo, data e toast');
      await pg.click('#fp-edit'); await pg.fill('#fp-billing_name', 'Outro'); await pg.click('#fp-cancel'); ok(w.profile.billing_name === 'Fundo Exemplo FIDC' && await pg.locator('#fp-edit').count() === 1, 'AC26: Cancelar volta sem gravar');
      // XSS
      w.profile.billing_name = '<img src=x onerror=window.__xss=1>'; await pg.reload(); await pg.waitForSelector('#fp-edit'); await pg.click('#fp-edit');
      ok(await pg.evaluate(() => window.__xss === undefined) && await pg.inputValue('#fp-billing_name') === '<img src=x onerror=window.__xss=1>', 'valor do banco escapado (leitura e edição)');
      if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'faturamento-admin-1280.png'), fullPage: true });
    }
    ok(external.length === 0, 'sem requisição fora do Supabase' + external.join(','));
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }
  console.log('\n== admin permissões e estados');
  {
    let w = newWorld({ level: 'analyst', profile: { ...FULL } }); let c = await setup(browser, 1280, w);
    await openAdmin(c.pg, origin);
    ok(await c.pg.locator('#fp-edit').count() === 0 && /peça a quem tenha nível de aprovação/.test(await txt(c.pg, '#tab')) && /Fundo Exemplo FIDC/.test(await txt(c.pg, '#tab')), 'AC25: analista só lê, sem Editar, com a orientação');
    await c.ctx.close();
    w = newWorld({ level: 'none', profile: { ...FULL } }); w.level = 'none'; c = await setup(browser, 1280, w);
    await openAdmin(c.pg, origin);
    ok(/Seu nível de acesso não permite ver os dados de faturamento\./.test(await txt(c.pg, '#tab')) && !/Fundo Exemplo FIDC/.test(await txt(c.pg, '#tab')), 'AC25: sem nível: mensagem e nenhum dado');
    await c.ctx.close();
    w = newWorld({ failGet: true }); c = await setup(browser, 1280, w);
    await openAdmin(c.pg, origin); await c.pg.waitForSelector('#fp-retry'); ok(/Não foi possível carregar os dados de faturamento\./.test(await txt(c.pg, '#tab .error-box')), 'erro de rede na leitura + Tentar de novo');
    w.failGet = false; await c.pg.click('#fp-retry'); await c.pg.waitForSelector('#fp-edit'); ok(true, 'Tentar de novo recupera'); await c.ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
