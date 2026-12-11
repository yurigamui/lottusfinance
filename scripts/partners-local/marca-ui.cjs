#!/usr/bin/env node
// Configurações › Marca (Etapa A) no navegador, com Supabase e Storage SIMULADOS (nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/marca-ui.cjs [--shots <pasta>]
// O servidor simulado reescreve à mão as regras do banco (cores, contraste, caminhos, existência do arquivo). O comportamento REAL do banco é testado em marca-run.sh.
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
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
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };

/* ---------- imagens de teste (PNG sem dependências; JPEG e GIF à mão) ---------- */
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(w, h, noise) {
  const row = w * 3 + 1, raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * row + 1 + x * 3; if (noise) { raw[o] = Math.random() * 256; raw[o + 1] = Math.random() * 256; raw[o + 2] = Math.random() * 256; } else { raw[o] = 199; raw[o + 1] = 48; raw[o + 2] = 83; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40)]);
const pngW = (b) => b.readUInt32BE(16);
const UUID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FID = '11111111-1111-4111-8111-111111111111';
const EXIST = `${FID}/${UUID(7)}.png`, EXIST2 = `${FID}/${UUID(8)}.png`;
const RE_NEW = new RegExp(`^${FID}/[0-9a-f-]{36}\\.(png|jpg)$`);

/* ---------- servidor simulado ---------- */
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const DEFAULT = { is_default: true, display_name: null, logo_light_path: null, logo_dark_path: null, logo_mark_path: null, color_primary: '#c73053', color_accent: '#2b2321', color_primary_dark: '#d9778f', footer_text: null, contact_email: null, contact_phone: null, website: null, email_from_name: null, show_powered_by: true, updated_at: null };
function newWorld(o = {}) {
  const w = { calls: [], files: new Map(), uploads: [], deletes: [], brand: { ...DEFAULT, ...(o.brand || {}) }, canEdit: o.canEdit !== false, failGet: !!o.failGet, delayGet: o.delayGet || 0, failSave: null, failUploadNth: 0, nUp: 0 };
  if (!o.brand) w.brand = { ...DEFAULT }; else w.brand.is_default = false;
  [w.brand.logo_light_path, w.brand.logo_dark_path, w.brand.logo_mark_path].filter(Boolean).forEach((p) => w.files.set(p, 1));
  return w;
}
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: w.canEdit ? 'admin' : 'viewer', is_admin: w.canEdit, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: w.canEdit, can_sign: true }, funder: {}, team: [] };
    case 'partners_brand_get': if (w.failGet) throw new Error('unavailable'); return { ...w.brand, can_edit: w.canEdit };
    case 'partners_brand_save': {
      if (w.failSave) throw new Error(w.failSave);
      if (!w.canEdit) throw new Error('forbidden');
      const p = a.p, v = (k) => (p[k] == null || p[k] === '' ? null : p[k]);
      for (const k of ['logo_light_path', 'logo_dark_path', 'logo_mark_path']) { if (v(k)) { if (!RE_NEW.test(v(k)) && !w.files.has(v(k))) throw new Error('invalid_logo'); if (!w.files.has(v(k))) throw new Error('logo_not_found'); } }
      const cp = (v('color_primary') || '#c73053').toLowerCase(), ca = (v('color_accent') || '#2b2321').toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(cp) || !/^#[0-9a-f]{6}$/.test(ca)) throw new Error('invalid_color');
      if (cr(cp, '#ffffff') < 4.5) throw new Error('low_contrast_primary'); if (cr(ca, '#ffffff') < 3) throw new Error('low_contrast_accent');
      w.brand = { ...DEFAULT, is_default: false, display_name: v('display_name'), logo_light_path: v('logo_light_path'), logo_dark_path: v('logo_dark_path'), logo_mark_path: v('logo_mark_path'), color_primary: cp, color_accent: ca,
        color_primary_dark: v('color_primary_dark') || '#d9778f', footer_text: v('footer_text'), contact_email: v('contact_email'), contact_phone: v('contact_phone') ? String(v('contact_phone')).replace(/\D/g, '') : null, website: v('website'), email_from_name: v('email_from_name'), show_powered_by: p.show_powered_by !== false };
      return { ...w.brand, ok: true };
    }
    case 'partners_brand_reset': {
      if (!w.canEdit) throw new Error('forbidden');
      const removed = [w.brand.logo_light_path, w.brand.logo_dark_path, w.brand.logo_mark_path].filter(Boolean);
      w.brand = { ...DEFAULT }; return { ...w.brand, ok: true, removed_paths: removed };
    }
    default: return [];
  }
}
async function setup(browser, width, w) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  const PNG = png(640, 160);
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) return r.abort();
    let m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partners_brand_get' && w.delayGet) await new Promise((x) => setTimeout(x, w.delayGet));
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001' }) }); }
    }
    if (/\/storage\/v1\/object\/public\/partner-brand\//.test(u)) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    m = /\/storage\/v1\/object\/partner-brand\/(.+)$/.exec(u.split('?')[0]);
    if (m && req.method() === 'POST') {
      w.nUp++; const name = decodeURIComponent(m[1]);
      if (w.failUploadNth && w.nUp === w.failUploadNth) { w.calls.push({ fn: 'storage.upload.fail', args: name }); return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom', statusCode: '500', error: 'boom' }) }); }
      const buf = req.postDataBuffer(); w.files.set(name, 1); w.uploads.push({ name, buf, ct: req.headers()['content-type'] });
      w.calls.push({ fn: 'storage.upload', args: name }); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'partner-brand/' + name }) });
    }
    if (/\/storage\/v1\/object\/partner-brand$/.test(u.split('?')[0]) && req.method() === 'DELETE') {
      const prefixes = JSON.parse(req.postData() || '{}').prefixes || []; prefixes.forEach((p) => { w.files.delete(p); w.deletes.push(p); }); w.calls.push({ fn: 'storage.remove', args: prefixes });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prefixes.map((n) => ({ name: n }))) });
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; if (el.closest('.sr, [hidden]') || el.classList.contains('sr')) return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; if (b.right > vw + 1 || b.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); }, sel);
const smallTargets = (pg, root) => pg.evaluate((r) => [...document.querySelectorAll(r + ' button, ' + r + ' input:not([type=hidden]):not([type=file]), ' + r + ' textarea, ' + r + ' label.switch-row')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]') && e.getBoundingClientRect().height < 43.5 && !(e.type === 'checkbox')).map((e) => (e.id || e.name || e.textContent.trim().slice(0, 20)) + ':' + Math.round(e.getBoundingClientRect().height)), root);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
async function open(pg, origin, w, hash = '#/config/marca') { await pg.goto(origin + '/' + hash); await pg.waitForSelector('#mk-form, #mk-retry, [aria-busy=true] .rt-skel', { state: 'attached', timeout: 8000 }); }
async function settle(pg, w, fn = 'partners_brand_save') { for (let i = 0; i < 60 && !callsOf(w, fn).length; i++) await pg.waitForTimeout(100); await pg.waitForFunction(() => { const f = document.querySelector('#mk-form'); return !f || f.getAttribute('aria-busy') !== 'true'; }); await pg.waitForTimeout(250); }
async function ready(pg) { await pg.waitForSelector('#mk-form', { timeout: 8000 }); await pg.waitForTimeout(150); }
const upload = async (pg, slot, buf, name, mime) => { await pg.setInputFiles(`[data-file=${slot}]`, { name, mimeType: mime || 'image/png', buffer: buf }); await pg.waitForTimeout(250); };
// contraste de um texto: cor do texto contra o primeiro fundo opaco acima dele (convertido pelo navegador para RGB)
const textContrast = (pg, sel) => pg.evaluate((s) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]]; };
  const L = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const el = document.querySelector(s); if (!el) return null;
  let bg = null, p = el; while (p && !bg) { const c = getComputedStyle(p).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) bg = c; p = p.parentElement; }
  const fg = rgba(getComputedStyle(el).color), b = rgba(bg || '#fff'); const x = L(fg), y = L(b);
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
}, sel);

const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();

  /* ===== AC1, AC10: padrão Lottus + vazio, em cada largura (320/375 só o componente) ===== */
  for (const [width, origin] of [[320, originN], [375, originN], [768, originA], [1024, originA], [1440, originA], [1920, originA]]) {
    console.log(`\n== largura ${width}px`);
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, width, w);
    await open(pg, origin, w); await ready(pg);
    ok(/Marca/.test(await txt(pg, '.mk-prev, .stack h2')) && await txt(pg, '.stack > div > h2') === 'Marca', 'AC1: título Marca');
    ok(/A logo e as cores do seu fundo nos relatórios, documentos e e-mails\./.test(await txt(pg, '.stack > div > p')), 'AC1: subtítulo da spec');
    ok(await pg.inputValue('#mk-color_primary') === '#c73053' && await pg.inputValue('#mk-color_accent') === '#2b2321', 'AC1: padrões Lottus nas cores');
    ok(/Ainda não há marca do fundo\. Os documentos usam a marca Lottus\./.test(await txt(pg, '#mk-note')), 'AC1: mensagem de vazio');
    ok((await pg.locator('.mk-logo').count()) === 3 && (await pg.locator('.mk-logo .small.muted', { hasText: 'Nenhuma logo enviada. Será usada a logo Lottus.' }).count()) === 3, 'AC1: três logos vazias com a frase da spec');
    ok(await pg.locator('#mk-reset').isDisabled() && await pg.locator('#mk-save').isDisabled() && await pg.locator('#mk-discard').isHidden(), 'vazio: Restaurar e Salvar desabilitados, Descartar oculto');
    ok(/Contraste \d+,\d:1 · adequado/.test(await txt(pg, '#mk-s-color_primary')) && /Contraste \d+,\d:1 · adequado/.test(await txt(pg, '#mk-s-color_accent')), 'selos de contraste com texto e vírgula decimal');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal da página');
    ok((await overflow(pg, '.mk')).length === 0, 'nada passa da borda' + JSON.stringify(await overflow(pg, '.mk')));
    const st = await smallTargets(pg, '.mk'); ok(st.length === 0, 'alvos de toque >= 44 px' + (st.length ? ' ' + st.join(', ') : ''));
    const cols = await pg.evaluate(() => { const a = document.querySelector('#mk-form').getBoundingClientRect(), b = document.querySelector('.mk-prev').getBoundingClientRect(), t = document.querySelector('.mk > :first-child').getBoundingClientRect(); return { side: b.left > a.right - 2 && Math.abs(b.top - t.top) < 4, wForm: a.width }; });
    ok(width >= 1024 ? cols.side : !cols.side, width >= 1024 ? 'duas colunas (formulário | prévia)' : 'uma coluna, prévia abaixo');
    if (width >= 1024) { await pg.evaluate(() => window.scrollTo(0, 400)); ok(await pg.evaluate(() => getComputedStyle(document.querySelector('.mk-prev')).position) === 'sticky', 'prévia sticky'); }
    if (width === 768) ok(await pg.evaluate(() => document.querySelector('#mk-form').getBoundingClientRect().width <= 720), '768: coluna única com no máximo 720 px');
    ok(await pg.locator('#mk-stage').getAttribute('aria-hidden') === 'true' && (await pg.locator('.mk-prev [role=tab]').count()) === 4, 'prévia: 4 abas, conteúdo aria-hidden');
    ok(/Prévia \(não salva\)/.test(await txt(pg, '.mk-prev')) && /Exemplo/.test(await txt(pg, '#mk-stage')), 'prévia: rótulo "não salva" e dados marcados Exemplo');
    for (const t of ['relatorio', 'email', 'portal', 'login']) { await pg.click(`[data-ptab=${t}]`); ok((await pg.locator('#mk-stage').innerHTML()).length > 50, `prévia: aba ${t} desenha`); }
    ok(callsOf(w, 'partners_brand_save').length === 0, 'R16: a prévia não grava nada');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `marca-vazio-${width}.png`), fullPage: true });
    ok(errs.length === 0, 'sem erro de JS nem violação de CSP' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }

  /* ===== AC4: arquivos recusados; a marca anterior permanece ===== */
  console.log('\n== AC4 uploads recusados (1280)');
  {
    const w = newWorld({ brand: { display_name: 'Fundo X', logo_light_path: EXIST, color_primary: '#c73053' } }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    const srcBefore = await pg.getAttribute('[data-thumb=light]', 'src');
    await upload(pg, 'light', GIF, 'logo.gif', 'image/gif'); ok(/A logo precisa ser PNG ou JPEG\./.test(await txt(pg, '#mk-e-light')), 'AC4: GIF recusado com a mensagem certa');
    await upload(pg, 'light', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'logo.png', 'image/png'); ok(/A logo precisa ser PNG ou JPEG\./.test(await txt(pg, '#mk-e-light')), 'AC4: SVG/texto renomeado .png recusado pelos bytes');
    await upload(pg, 'light', GIF, 'logo.png', 'image/png'); ok(/A logo precisa ser PNG ou JPEG\./.test(await txt(pg, '#mk-e-light')), 'AC4: GIF renomeado para .png recusado pelos bytes');
    await upload(pg, 'light', png(500, 400, true), 'grande.png'); ok(/A logo passa de 512 KB\./.test(await txt(pg, '#mk-e-light')), 'AC4: PNG de ~600 KB recusado');
    await upload(pg, 'light', png(100, 40), 'pequena.png'); ok(/A logo é pequena demais \(mínimo 200 px de largura\)\./.test(await txt(pg, '#mk-e-light')), 'AC4: largura < 200 px recusada');
    await upload(pg, 'light', png(2100, 20), 'larga.png'); ok(/2000 x 2000 px/.test(await txt(pg, '#mk-e-light')), 'AC4: acima de 2000 px recusada');
    await upload(pg, 'mark', png(260, 260, true), 'emblema.png'); ok(/O emblema passa de 128 KB\./.test(await txt(pg, '#mk-e-mark')), 'AC4: emblema > 128 KB recusado');
    await upload(pg, 'mark', png(30, 30), 'e.png'); ok(/O emblema é pequeno demais/.test(await txt(pg, '#mk-e-mark')), 'AC4: emblema < 64 px recusado');
    ok(await pg.getAttribute('[data-thumb=light]', 'src') === srcBefore && await pg.locator('#mk-save').isDisabled(), 'AC4: a logo anterior permanece e Salvar continua desabilitado');
    ok(w.uploads.length === 0 && callsOf(w, 'partners_brand_save').length === 0 && w.files.has(EXIST), 'AC4: nada foi enviado nem gravado');
    ok(await pg.locator('#mk-e-light').getAttribute('role') === 'alert', 'erro de arquivo em .ferr role=alert');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== AC5: cores ===== */
  console.log('\n== AC5 cores (1280)');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    await pg.fill('#mk-display_name', 'Fundo Teste');
    await pg.fill('#mk-color_primary', '#c73053'); ok(!(await txt(pg, '#mk-e-color_primary')) && await pg.locator('#mk-save').isEnabled(), 'AC5: #c73053 passa');
    await pg.fill('#mk-color_primary', '#f4c2cf'); const e1 = await txt(pg, '#mk-e-color_primary');
    ok(/^Contraste baixo \(\d,\d:1\)\. A cor principal precisa de pelo menos 4,5:1 com o branco\.$/.test(e1) && await pg.locator('#mk-save').isDisabled(), 'AC5: #f4c2cf bloqueia mostrando a razão: ' + e1);
    ok(/Contraste baixo \(\d,\d:1\)/.test(await txt(pg, '#mk-s-color_primary')) && (await pg.locator('#mk-s-color_primary.bad').count()) === 1 && await pg.getAttribute('#mk-color_primary', 'aria-invalid') === 'true', 'AC5: selo "Contraste baixo" com ícone, aria-invalid');
    ok((await pg.getAttribute('#mk-color_primary', 'aria-describedby')).includes('mk-e-color_primary'), 'erro ligado ao campo por aria-describedby');
    await pg.fill('#mk-color_primary', 'rojo'); ok(await txt(pg, '#mk-e-color_primary') === 'Cor inválida. Use o formato #RRGGBB.', 'AC5: "rojo" -> Cor inválida');
    await pg.fill('#mk-color_primary', '#12345'); ok(await txt(pg, '#mk-e-color_primary') === 'Cor inválida. Use o formato #RRGGBB.', 'AC5: "#12345" -> Cor inválida');
    await pg.fill('#mk-color_primary', '#c73053');
    await pg.fill('#mk-color_accent', '#f4c2cf'); ok(/pelo menos 3:1 com o branco\./.test(await txt(pg, '#mk-e-color_accent')), 'destaque abaixo de 3:1 bloqueia');
    await pg.fill('#mk-color_accent', '#2b2321');
    await pg.click('[data-seg=dark_mode] [data-v=custom]'); ok(await pg.locator('#mk-color_primary_dark').isVisible(), 'cor escura: Personalizar mostra o campo');
    await pg.fill('#mk-color_primary_dark', '#222222'); ok(/pelo menos 4,5:1 com o fundo escuro\./.test(await txt(pg, '#mk-e-color_primary_dark')), 'cor escura personalizada abaixo de 4,5:1 contra #171210 bloqueia');
    await pg.fill('#mk-color_primary_dark', '#e06783'); ok(!(await txt(pg, '#mk-e-color_primary_dark')) && await pg.locator('#mk-save').isEnabled(), 'cor escura adequada libera');
    await pg.fill('#mk-color_primary', '#1a5276'); ok(await pg.evaluate(() => document.querySelector('#mk-stage').style.getPropertyValue('--rosa')) === '#1a5276' && await pg.inputValue('#mk-color_primary-pick') === '#1a5276', 'seletor e prévia acompanham o HEX');
    // contato
    await pg.fill('#mk-website', 'http://x.com'); ok(await txt(pg, '#mk-e-website') === 'Site inválido. Use um endereço que comece com https://.', 'site http recusado');
    await pg.fill('#mk-website', 'https://exemplo.com.br'); await pg.fill('#mk-contact_email', 'x@'); ok(await txt(pg, '#mk-e-contact_email') === 'E-mail inválido.', 'e-mail inválido'); await pg.fill('#mk-contact_email', '');
    await pg.fill('#mk-contact_phone', '123'); ok(await txt(pg, '#mk-e-contact_phone') === 'Telefone inválido.', 'telefone inválido'); await pg.fill('#mk-contact_phone', '(11) 91234-5678'); ok(!(await txt(pg, '#mk-e-contact_phone')), 'telefone com máscara aceito');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== AC8: nada executa ===== */
  console.log('\n== AC8 <script> (1280)');
  {
    const bad = '<img src=x onerror=window.__xss=1><script>window.__xss=2</script>';
    const w = newWorld({ brand: { display_name: bad, footer_text: bad, email_from_name: bad, contact_email: 'a@b.co', logo_light_path: EXIST } }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    for (const t of ['login', 'relatorio', 'email', 'portal']) await pg.click(`[data-ptab=${t}]`);
    await pg.click('[data-ptab=email]'); await pg.waitForTimeout(300);
    ok(await pg.evaluate(() => window.__xss === undefined), 'AC8: valor vindo do banco com <script>/<img onerror> não executa (escapado)');
    ok((await pg.locator('#mk-stage img[src="x"]').count()) === 0 && /<img src=x/.test(await txt(pg, '#mk-stage')) , 'AC8: aparece como texto na prévia');
    ok(await pg.locator('#mk-display_name').inputValue() === bad, 'AC8: o campo mostra o texto, sem interpretar');
    await pg.fill('#mk-display_name', '<script>alert(1)</script>'); ok(/sem < ou >/.test(await txt(pg, '#mk-e-display_name')) && await pg.locator('#mk-save').isDisabled(), 'AC8: nome com <script> bloqueado no formulário');
    await pg.fill('#mk-display_name', 'Ok'); await pg.fill('#mk-footer_text', 'a <b>b</b>'); ok(/sem < ou >/.test(await txt(pg, '#mk-e-footer_text')), 'AC8: rodapé com tag bloqueado');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== AC6, R11: salvar com logo grande (reduz), recarregar persiste, trocar apaga o antigo só depois ===== */
  console.log('\n== AC6 / R11 salvar (1280)');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    await pg.fill('#mk-display_name', 'Fundo Exemplo Capital'); await pg.fill('#mk-color_primary', '#1a5276'); await pg.fill('#mk-footer_text', 'Rodapé do fundo\nSegunda linha'); await pg.fill('#mk-contact_email', 'contato@fundo.com.br'); await pg.fill('#mk-contact_phone', '(11) 91234-5678'); await pg.fill('#mk-website', 'https://fundo.com.br'); await pg.fill('#mk-email_from_name', 'Fundo Exemplo');
    await pg.click('.switch-row');
    await upload(pg, 'light', png(1000, 300), 'logo-grande.png');
    ok(/\d+ KB · 1000 x 300 px|\d+ KB · 800 x 240 px/.test(await txt(pg, '[data-slot=light] .small.muted')) && !(await txt(pg, '#mk-e-light')), 'logo de 1000 px aceita, com peso e dimensões');
    ok(await pg.locator('#mk-stage img.mk-logo-img').first().getAttribute('src').then((s) => s.startsWith('blob:')), 'R16: a prévia usa a logo local (blob:)');
    ok(callsOf(w, 'storage.upload').length === 0, 'nada enviado antes de Salvar');
    await pg.click('[data-ptab=relatorio]'); ok(/Fundo Exemplo Capital/.test(await txt(pg, '#mk-stage')) && /Rodapé do fundo/.test(await txt(pg, '#mk-stage')) && !/Operado por Lottus Partners/.test(await txt(pg, '#mk-stage')), 'prévia reflete nome, rodapé e a assinatura desligada');
    await pg.click('#mk-save'); await settle(pg, w);
    ok(/Marca atualizada\./.test(await txt(pg, '.toast-msg')), 'sucesso: toast "Marca atualizada."');
    const up = w.uploads[0];
    ok(w.uploads.length === 1 && RE_NEW.test(up.name) && up.buf.toString('latin1').includes('image/png'), 'upload em <funder_id>/<uuid>.png com contentType image/png: ' + (up && up.name));
    const body = up.buf, i = body.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47])); ok(i >= 0 && pngW(body.subarray(i)) === 800, 'a logo enviada foi reduzida para 800 px de largura');
    const order = w.calls.map((c) => c.fn).filter((f) => /storage|partners_brand_save/.test(f)); ok(order[0] === 'storage.upload' && order[1] === 'partners_brand_save', 'ordem: sobe o arquivo, depois grava');
    const sv = callsOf(w, 'partners_brand_save')[0].args.p;
    ok(sv.logo_light_path === up.name && sv.color_primary === '#1a5276' && sv.contact_phone === '11912345678' && sv.show_powered_by === false && !('logo_dark_path' in sv) && !('color_primary_dark' in sv), 'payload: caminhos, cor, telefone só dígitos, sem chaves vazias');
    ok(/Salvar/.test(await txt(pg, '#mk-save')) && await pg.locator('#mk-save').isDisabled() && await pg.locator('#mk-discard').isHidden(), 'após salvar: sem alterações pendentes');
    ok((await pg.locator('#mk-note').innerHTML()) === '', 'vazio some após salvar');
    await pg.reload(); await ready(pg);
    ok(await pg.inputValue('#mk-display_name') === 'Fundo Exemplo Capital' && await pg.inputValue('#mk-color_primary') === '#1a5276' && await pg.inputValue('#mk-contact_phone') === '(11) 91234-5678' && await pg.isChecked('#mk-show_powered_by') === false, 'AC6: recarregar persiste os valores');
    ok((await pg.getAttribute('[data-thumb=light]', 'src')).includes('/storage/v1/object/public/partner-brand/' + up.name), 'AC6: miniatura usa a URL pública do Storage');
    ok(await pg.evaluate(() => getComputedStyle(document.querySelector('#mk-stage')).getPropertyValue('--rosa').trim()) === '#1a5276', 'AC6: a prévia reflete a marca salva');
    // R11: trocar a logo
    const old = up.name; w.calls.length = 0;
    await upload(pg, 'light', png(400, 100), 'nova.png'); await pg.click('#mk-save'); await settle(pg, w, 'storage.remove');
    const o2 = w.calls.map((c) => c.fn).filter((f) => /storage|partners_brand_save/.test(f));
    ok(o2.join() === 'storage.upload,partners_brand_save,storage.remove' && callsOf(w, 'storage.remove')[0].args.join() === old, 'R11: sobe o novo, grava e só então apaga o antigo');
    ok(!w.files.has(old) && w.files.has(w.brand.logo_light_path), 'sem arquivo órfão: antigo removido, novo guardado');
    // Remover
    w.calls.length = 0; await pg.click('[data-rm=light]'); ok(await pg.locator('[data-slot=light] .small.muted', { hasText: 'Nenhuma logo enviada' }).count() === 1, 'Remover mostra o vazio'); await pg.click('#mk-save'); await settle(pg, w, 'storage.remove');
    ok(callsOf(w, 'partners_brand_save')[0].args.p.logo_light_path === undefined && callsOf(w, 'storage.remove').length === 1 && w.files.size === 0, 'remover grava sem a logo e apaga o arquivo');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== estados: carregando, erro de leitura, erro de gravação, erro de upload, parcial, sem permissão ===== */
  console.log('\n== estados (1280)');
  {
    let w = newWorld({ delayGet: 900 }); let c = await setup(browser, 1280, w);
    await c.pg.goto(originA + '/#/config/marca'); await c.pg.waitForSelector('.rt-skel', { timeout: 8000 });
    ok(await c.pg.locator('[aria-busy=true]').count() >= 1 && /Carregando a marca/.test(await txt(c.pg, '.rt-skel')), 'carregando: esqueleto com aria-busy');
    if (SHOTS) await c.pg.screenshot({ path: path.join(SHOTS, 'marca-carregando.png') });
    await ready(c.pg); await c.ctx.close();

    w = newWorld({ failGet: true }); c = await setup(browser, 1280, w);
    await open(c.pg, originA, w); await c.pg.waitForSelector('#mk-retry');
    ok(/Não foi possível carregar a marca\./.test(await txt(c.pg, '.error-box')) && /Tentar de novo/.test(await txt(c.pg, '#mk-retry')), 'erro de leitura: mensagem e Tentar de novo');
    if (SHOTS) await c.pg.screenshot({ path: path.join(SHOTS, 'marca-erro-leitura.png') });
    w.failGet = false; await c.pg.click('#mk-retry'); await ready(c.pg); ok(true, 'Tentar de novo recupera'); await c.ctx.close();

    // erro de gravação
    w = newWorld(); c = await setup(browser, 1280, w); const pg = c.pg;
    await open(pg, originA, w); await ready(pg);
    await pg.fill('#mk-display_name', 'Fundo Alterado'); await upload(pg, 'dark', png(300, 80), 'escura.png'); w.failSave = 'unavailable'; await pg.click('#mk-save'); await pg.waitForSelector('.toast.error');
    ok(!(await pg.locator('#mk-err').isHidden()) && /Não foi possível concluir agora/.test(await txt(pg, '#mk-err')), 'erro de gravação: error-box e toast');
    ok(await pg.inputValue('#mk-display_name') === 'Fundo Alterado' && await pg.locator('#mk-save').isEnabled(), 'erro de gravação: valores mantidos e Salvar disponível');
    ok(w.files.size === 0 && w.deletes.length === 1, 'erro de gravação: o arquivo recém-enviado é removido (sem órfão)');
    ok(await pg.locator('[data-slot=dark] [data-rm]').count() === 1, 'erro de gravação: a logo escolhida continua na tela para nova tentativa');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'marca-erro-gravacao.png'), fullPage: true });
    // código do banco vira texto + campo
    w.failSave = 'low_contrast_primary'; await pg.click('#mk-save'); await pg.waitForSelector('#mk-err:not([hidden])'); await pg.waitForTimeout(200);
    ok(/pelo menos 4,5:1 com o branco/.test(await txt(pg, '#mk-err')), 'erro do banco low_contrast_primary mapeado');
    w.failSave = 'forbidden'; await pg.click('#mk-save'); await pg.waitForTimeout(400); ok(/Só administradores do fundo alteram a marca\./.test(await txt(pg, '#mk-err')), 'forbidden mapeado com o texto da spec (não o texto genérico da Lottus)');
    w.failSave = null; await pg.click('#mk-save'); await pg.waitForSelector('.toast:not(.error)'); ok(w.brand.display_name === 'Fundo Alterado', 'nova tentativa grava');
    await c.ctx.close();

    // erro de upload (tudo falha): nada é gravado
    w = newWorld({ brand: { display_name: 'Fundo X', logo_light_path: EXIST } }); w.failUploadNth = 1; c = await setup(browser, 1280, w); const p2 = c.pg;
    await open(p2, originA, w); await ready(p2); await upload(p2, 'light', png(300, 80), 'a.png'); await p2.click('#mk-save'); await p2.waitForSelector('.toast.error');
    ok(callsOf(w, 'partners_brand_save').length === 0 && /Não foi possível enviar/.test(await txt(p2, '#mk-err')) && /Não foi possível enviar/.test(await txt(p2, '#mk-e-light')) && w.brand.logo_light_path === EXIST, 'erro de upload: não grava, a marca anterior fica, erro no campo e na caixa');
    await c.ctx.close();

    // parcial: 1º upload ok, 2º falha
    w = newWorld(); w.failUploadNth = 2; c = await setup(browser, 1280, w); const p3 = c.pg;
    await open(p3, originA, w); await ready(p3); await p3.fill('#mk-display_name', 'Fundo Parcial'); await upload(p3, 'light', png(300, 80), 'a.png'); await upload(p3, 'dark', png(300, 80), 'b.png'); await p3.click('#mk-save'); await p3.waitForSelector('.toast');
    await p3.waitForTimeout(300);
    ok(/Parte da marca foi salva\. Falhou: logo escura\./.test(await txt(p3, '#mk-note')) && w.brand.logo_light_path && !w.brand.logo_dark_path && w.brand.display_name === 'Fundo Parcial', 'parcial: note-box "Parte da marca foi salva. Falhou: logo escura."');
    if (SHOTS) await p3.screenshot({ path: path.join(SHOTS, 'marca-parcial.png'), fullPage: true });
    await c.ctx.close();

    // sem permissão
    w = newWorld({ canEdit: false, brand: { display_name: 'Fundo Z', logo_light_path: EXIST, color_primary: '#1a5276' } }); c = await setup(browser, 1280, w); const p4 = c.pg;
    await open(p4, originA, w); await ready(p4);
    ok(/Só administradores do fundo alteram a marca\./.test(await txt(p4, '.stack > div > p')), 'sem permissão: subtítulo da spec');
    const enabled = await p4.evaluate(() => [...document.querySelectorAll('#mk-form input:not([type=hidden]), #mk-form textarea, #mk-form button')].filter((e) => !e.disabled && !e.hidden && e.type !== 'file').map((e) => e.id || e.name));
    ok(enabled.length === 0, 'sem permissão: todos os campos e botões desabilitados' + enabled.join(','));
    ok((await p4.locator('#mk-save, #mk-reset').count()) === 0 && await p4.locator('#mk-stage').isVisible(), 'sem permissão: sem Salvar/Restaurar e prévia visível');
    ok(await p4.locator('#mk-stage').evaluate((e) => getComputedStyle(e).getPropertyValue('--rosa').trim()) === '#1a5276', 'sem permissão: a prévia mostra a marca atual');
    if (SHOTS) await p4.screenshot({ path: path.join(SHOTS, 'marca-sem-permissao.png'), fullPage: true });
    ok(c.errs.length === 0, 'sem erro de JS/CSP' + c.errs.join(';')); await c.ctx.close();
  }

  /* ===== AC9 restaurar ===== */
  console.log('\n== AC9 restaurar (1280)');
  {
    const w = newWorld({ brand: { display_name: 'Fundo X', logo_light_path: EXIST, logo_mark_path: EXIST2, color_primary: '#1a5276' } }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    ok(await pg.locator('#mk-reset').isEnabled() && (await pg.locator('#mk-note').innerHTML()) === '', 'com marca salva: Restaurar habilitado, sem aviso de vazio');
    await pg.click('#mk-reset'); await pg.waitForSelector('.modal'); ok(/Restaurar a marca Lottus\? A logo e as cores do fundo serão removidas\./.test(await txt(pg, '.modal')), 'confirmação com o texto da spec');
    await pg.click('.modal [data-act=cancel]'); ok(callsOf(w, 'partners_brand_reset').length === 0, 'cancelar não restaura');
    await pg.click('#mk-reset'); await pg.click('.modal [data-act=ok]'); await pg.waitForSelector('.toast'); await pg.waitForTimeout(300);
    ok(/Marca restaurada para o padrão Lottus\./.test(await txt(pg, '.toast-msg')) && w.files.size === 0 && w.deletes.sort().join() === [EXIST, EXIST2].sort().join(), 'AC9: restaurar apaga a linha e os arquivos (sem órfãos)');
    ok(await pg.inputValue('#mk-color_primary') === '#c73053' && /Ainda não há marca do fundo/.test(await txt(pg, '#mk-note')) && await pg.locator('#mk-reset').isDisabled(), 'após restaurar: padrões Lottus, aviso de vazio, Restaurar desabilitado');
    // descartar
    await pg.fill('#mk-display_name', 'Rascunho'); ok(await pg.locator('#mk-discard').isVisible(), 'Descartar aparece com alteração'); await pg.click('#mk-discard'); ok(await pg.inputValue('#mk-display_name') === '' && await pg.locator('#mk-discard').isHidden(), 'Descartar volta ao salvo');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== teclado e contraste ===== */
  console.log('\n== teclado e contraste (1280)');
  {
    const w = newWorld({ brand: { display_name: 'Fundo X', logo_dark_path: EXIST } }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    await pg.focus('[data-ptab=login]'); await pg.keyboard.press('ArrowRight');
    ok(await pg.getAttribute('[data-ptab=relatorio]', 'aria-selected') === 'true' && await pg.evaluate(() => document.activeElement.dataset.ptab) === 'relatorio', 'abas da prévia: seta direita move e ativa');
    await pg.keyboard.press('End'); ok(await pg.evaluate(() => document.activeElement.dataset.ptab) === 'portal', 'abas: End vai à última');
    await pg.keyboard.press('ArrowRight'); ok(await pg.evaluate(() => document.activeElement.dataset.ptab) === 'login', 'abas: seta direita na última volta à primeira');
    await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('Home'); ok(await pg.evaluate(() => document.activeElement.dataset.ptab) === 'login' && await pg.getAttribute('[data-ptab=login]', 'tabindex') === '0' && await pg.getAttribute('[data-ptab=email]', 'tabindex') === '-1', 'abas: ArrowLeft/Home e tabindex móvel (roving)');
    ok(await pg.getAttribute('#mk-panel', 'role') === 'tabpanel' && await pg.getAttribute('#mk-panel', 'aria-labelledby') === 'mk-t-login', 'tabpanel ligado à aba');
    // Enter no botão de upload abre o seletor de arquivo
    await pg.focus('[data-up=light]'); const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 4000 }), pg.keyboard.press('Enter')]);
    ok(!!fc, 'Enter no botão Enviar abre o seletor de arquivo'); await fc.setFiles({ name: 'k.png', mimeType: 'image/png', buffer: png(300, 80) }); await pg.waitForTimeout(300);
    ok(await pg.evaluate(() => document.activeElement.dataset.up) === 'light' && /Trocar/.test(await txt(pg, '[data-up=light]')), 'depois do envio o foco volta ao botão (agora Trocar)');
    // ordem de tab = ordem visual
    await pg.focus('#mk-display_name'); const seq = []; for (let i = 0; i < 8; i++) { await pg.keyboard.press('Tab'); seq.push(await pg.evaluate(() => document.activeElement.id || document.activeElement.dataset.up || document.activeElement.dataset.rm || document.activeElement.textContent.trim().slice(0, 12))); }
    console.log('  ordem de tab: ' + seq.join(' > '));
    ok(seq[0] === 'light' && seq[1] === 'light' && seq[2] === 'dark' && seq[3] === 'dark' && seq[4] === 'mark' && seq[5] === 'mk-color_primary-pick' && seq[6] === 'mk-color_primary', 'ordem de tab = ordem visual (nome, logos, cores)');
    await pg.focus('#mk-display_name'); await pg.keyboard.press('Tab'); const fv = await pg.evaluate(() => { const e = document.activeElement; return getComputedStyle(e).boxShadow + '|' + getComputedStyle(e).outlineStyle; }); ok(fv !== 'none|none' && !/^none\|none/.test(fv), 'foco visível no botão');
    // rótulos e rótulo de todo campo
    const unl = await pg.evaluate(() => [...document.querySelectorAll('#mk-form input:not([type=hidden]):not([type=file]), #mk-form textarea')].filter((i) => !(i.labels && i.labels.length) && !i.getAttribute('aria-label')).map((i) => i.id));
    ok(unl.length === 0, 'todo campo tem label ou aria-label' + unl.join(','));
    ok((await pg.locator('input[type=checkbox]#mk-show_powered_by').count()) === 1 && await pg.isChecked('#mk-show_powered_by'), 'switch nativo (checkbox) ligado por padrão');
    // contraste de texto
    await pg.fill('#mk-color_primary', '#f4c2cf'); await pg.fill('#mk-display_name', 'A');
    for (const [sel, nm] of [['#mk-s-color_accent', 'selo adequado'], ['#mk-s-color_primary', 'selo baixo'], ['#mk-e-color_primary', 'erro .ferr'], ['.mk .help', 'ajuda'], ['.mk .small.muted', 'legenda'], ['#mk-note .note-box, .mk-prev .row b', 'texto da prévia'], ['.tabs button.active', 'aba ativa'], ['.tabs button:not(.active)', 'aba inativa'], ['#mk-reset', 'Restaurar'], ['#mk-discard', 'Descartar']]) {
      const c = await textContrast(pg, sel); ok(c == null || c >= 4.5, `contraste de texto >= 4,5:1: ${nm} = ${c}`);
    }
    await pg.fill('#mk-color_primary', '#c73053'); await pg.fill('#mk-display_name', 'Fundo X');
    ok((await textContrast(pg, '#mk-save')) >= 4.5, 'contraste de texto >= 4,5:1: Salvar (.btn.brand) = ' + await textContrast(pg, '#mk-save'));
    const nonText = await pg.evaluate(() => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true }); const rgb = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }; const L = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; const r = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const t = getComputedStyle(document.querySelector('.mk-thumb')), p = getComputedStyle(document.querySelector('#mk-color_primary-pick')), card = getComputedStyle(document.querySelector('.card')).backgroundColor;
      return { thumb: r(rgb(t.borderTopColor), rgb(card)), pick: r(rgb(p.borderTopColor), rgb(card)) }; });
    ok(nonText.thumb >= 3 && nonText.pick >= 3, 'contraste não textual >= 3:1: borda da miniatura ' + nonText.thumb.toFixed(2) + ', seletor de cor ' + nonText.pick.toFixed(2));
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join(';')); await ctx.close();
  }

  /* ===== a aba aparece entre Notificações e Equipe ===== */
  {
    const w = newWorld(); const { ctx, pg } = await setup(browser, 1280, w);
    await open(pg, originA, w); await ready(pg);
    const tabs = await pg.evaluate(() => [...document.querySelectorAll('#view [data-tab], .tabs [data-tab]')].map((b) => b.textContent.trim()));
    const i = tabs.indexOf('Marca'); ok(i > 0 && tabs[i - 1] === 'Notificações' && tabs[i + 1] === 'Equipe', 'aba Marca entre Notificações e Equipe: ' + tabs.join(' | '));
    ok(await pg.evaluate(() => location.hash) === '#/config/marca' && await pg.locator('[data-tab=marca].active').count() === 1, 'rota #/config/marca ativa a aba');
    await pg.click('[data-tab=equipe]'); await pg.waitForTimeout(300); await pg.click('[data-tab=marca]'); await ready(pg); ok(true, 'ir e voltar de outra aba funciona');
    await ctx.close();
  }
  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
