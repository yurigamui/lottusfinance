#!/usr/bin/env node
// Correções de UI do Partners (Cobrança, Dar baixa, Operações, Cadastros, Configurações) no navegador, com o Supabase SIMULADO (nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/correcoes-ui.cjs [--shots <pasta>]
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

const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);

/* ---------- servidor simulado ---------- */
class Err extends Error {}
const mkItem = (id, op, code, parcela, total, sacado, cedente, due, amount, extra = {}) => ({ installment_id: id, operation_id: op, op_code: code, parcela, parcelas_total: total, sacado, sacado_cnpj: '11222333000181', cedente, cedente_cnpj: '45723174000110', due_date: due, amount, status: 'open', instrument: 'cessao', series: null, document: 'NF 123', ...extra });
const RECV = [
  mkItem('i1', 'op1', 'IDEAL-01', 2, 12, 'Sacado Alfa Ltda', 'Cedente Um SA', '2027-01-10', 1000),
  mkItem('i2', 'op1', 'IDEAL-01', 3, 12, 'Sacado Alfa Ltda', 'Cedente Um SA', '2026-12-01', 1000, { status: 'overdue' }),
  mkItem('i3', 'op2', 'A0000000', 1, 1, 'Sacado Beta SA', 'Cedente Dois ME', '2026-12-14', 500),
  mkItem('i4', 'op3', null, 1, null, 'Sacado Gama', 'Cedente Dois ME', '2027-02-01', 300),
];
const PAYOFF = { as_of: '2026-12-14', items: [
  { installment_id: 'i1', face: 1000, days: 27, discount: 12.34, fine: 0, mora: 0, value: 987.66, due_date: '2027-01-10' },
  { installment_id: 'i2', face: 1000, days: -13, discount: 0, fine: 20, mora: 8.5, value: 1028.5, due_date: '2026-12-01' },
  { installment_id: 'i3', face: 500, days: 0, discount: 0, fine: 0, mora: 0, value: 500, due_date: '2026-12-14' }] };
const OPS = (mode) => [
  { id: 'o1', legal_name: 'Cedente Um SA', cnpj: '45723174000110', stage: 'ativo', gross: 5000, net: 4800, instrument: 'cessao', mine: true, start_date: '2026-10-01', end_date: '2027-03-01', ...(mode === 'payoff' ? { payoff: { value: 4321.09, open_count: 3, overdue_count: 2 }, updated: { value: 1 } } : mode === 'null' ? { payoff: null, updated: { value: 9999 } } : { updated: { value: 4100.5, overdue_count: 0 } }) },
  { id: 'o2', legal_name: 'Cedente Dois ME', cnpj: '12345678000195', stage: 'ativo', gross: 800, net: 780, instrument: 'cessao', mine: true, start_date: '2026-10-01', end_date: '2027-03-01', ...(mode === 'payoff' ? { payoff: { value: 700, open_count: 1, overdue_count: 0 } } : mode === 'null' ? { payoff: null } : {}) }];
function newWorld(o = {}) { return { calls: [], ops: o.ops || 'payoff', failPayoff: !!o.failPayoff, failOpen: !!o.failOpen, failInteg: !!o.failInteg, isAdmin: true }; }
const CED = [{ id: 'c1', legal_name: 'Cedente Um SA', cnpj: '45723174000110', operations: 2 }, { id: 'c2', legal_name: 'Cedente Dois ME', cnpj: '12345678000195', operations: 1 }, { id: 'c3', legal_name: 'Cedente Tres', cnpj: '98765432000110', operations: 0 }];
const INV = [{ id: 'v1', legal_name: 'Investidor Um', cnpj: '12345678909', operations: 2, email: 'a@b.co' }, { id: 'v2', legal_name: 'Investidor Dois', cnpj: '11222333000181', operations: 0, email: 'c@d.co' }];
function rpcReply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: FID, legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true, routing: true };
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, team: [] };
    case 'partner_receivables': return { totals: { open: 2800, open_count: 4, overdue: 1000, overdue_count: 1, next7: 500, received30: 0 }, items: RECV };
    case 'partner_mark_received_v2': return 'ativo';
    case 'partner_installments_payoff': case 'partner_installments_payoff_at': if (w.failPayoff) throw new Err('unavailable'); return PAYOFF;
    case 'partner_baixa_lines': return [];
    case 'partner_operations': return a.p_tab === 'pending' ? [] : OPS(w.ops);
    case 'partner_parties_list': return a.p_kind === 'cedente' ? CED : a.p_kind === 'investidor' ? INV : [];
    case 'partner_cedentes_scores': return [];
    case 'partner_cedentes_open': if (w.failOpen) throw new Err('unavailable'); return [{ cnpj: '45.723.174/0001-10', open_amount: 2500.5, open_count: 3, overdue_amount: 1000 }, { cnpj: '12345678000195', open_amount: 800, open_count: 1, overdue_amount: 0 }];
    case 'partner_investors_integralized': if (w.failInteg) throw new Err('unavailable'); return [{ investor_id: 'v1', integralized: 15000.75, count: 2 }];
    case 'partners_brand_get': return { is_default: true, display_name: null, logo_light_path: null, logo_dark_path: null, logo_mark_path: null, color_primary: '#c73053', color_accent: '#2b2321', color_primary_dark: '#d9778f', footer_text: null, contact_email: null, contact_phone: null, website: null, email_from_name: null, show_powered_by: true, updated_at: null, can_edit: true };
    case 'partner_billing_profile_get': return { funder_id: FID, exists: false, emails: [], billing_name: null, billing_doc: null, cep: null, logradouro: null, numero: null, complemento: null, bairro: null, cidade: null, uf: null, contact_name: null, contact_phone: null, billing_im: null, updated_at: null, complete: false, missing: ['emails'], can_edit: true };
    case 'partner_email_pause_get': return { paused: false };
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem(key, tok); } }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = []; const external = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message + (process.env.DBG ? ' ' + e.stack : ''))); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const rowsText = (pg) => pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
const headers = (pg, root = '#list') => pg.evaluate((r) => [...document.querySelectorAll(r + ' thead th')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()), root);
const tableInCard = (pg) => pg.evaluate(() => { const t = document.querySelector('#view table'); if (!t) return true; const c = t.closest('.card'); return !!c && c.scrollWidth >= 0; });
const nestedCards = (pg) => pg.evaluate(() => document.querySelectorAll('#view .card .card').length);
// o Partners fixa tema claro (theme.js); com prefers-color-scheme: dark o texto precisa continuar legível (sem texto claro sobre fundo claro)
const darkOk = (pg) => pg.evaluate(() => { const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number); const L = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; let bg = null, p = document.querySelector('#view h1, #view h2, #view'); const t = getComputedStyle(p).color; p = document.body; bg = getComputedStyle(p).backgroundColor; const a = L(rgb(t)), b = L(rgb(bg)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5; });
const WIDTHS = [[320, 'N'], [768, 'A'], [1280, 'A'], [2560, 'A']];
const nav = async (pg, origin, hash, sel) => { await pg.goto(origin + '/' + hash); await pg.waitForSelector(sel, { timeout: 10000 }); await pg.waitForTimeout(250); };
const common = async (pg, c, label, dark) => {
  ok(!(await hscroll(pg)), `${label}: sem rolagem horizontal da página`);
  ok(c.errs.length === 0, `${label}: sem erro de JS/CSP ${c.errs.join(';')}`);
  ok(c.external.length === 0, `${label}: nenhuma requisição externa ${c.external.join(',')}`);
  if (dark) ok(await darkOk(pg), `${label}: prefers-color-scheme escuro: texto legível (app fixa tema claro)`);
};

const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const OR = { A: 'http://127.0.0.1:' + srv.address().port, N: 'http://127.0.0.1:' + srvN.address().port };
  const browser = await chromium.launch();
  const shot = (pg, n) => SHOTS ? pg.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }) : null;

  /* ===== 1. Cobrança: colunas, filtro, busca, ordenação ===== */
  for (const [width, k] of WIDTHS) for (const dark of [false, true]) {
    if (dark && width !== 320 && width !== 1280) continue;
    const lb = `cobrança ${width}px${dark ? ' escuro' : ''}`; console.log('\n== ' + lb);
    const w = newWorld(); const c = await setup(browser, width, w, { dark }); const pg = c.pg;
    await nav(pg, OR[k], '#/cobranca', '#list table');
    const h = await headers(pg);
    ok(h.includes('Operação') && h.includes('Parcela') && h.includes('Sacado') && h.indexOf('Operação') < h.indexOf('Parcela') && h.indexOf('Parcela') < h.indexOf('Sacado'), 'colunas Operação e Parcela antes de Sacado: ' + h.join('|'));
    if (process.env.DBG) console.log(JSON.stringify(await pg.evaluate(() => [...document.querySelectorAll('#list thead th')].map((t) => [t.textContent.trim(), Math.round(t.getBoundingClientRect().left), Math.round(t.getBoundingClientRect().width)]))));
    const rows = await rowsText(pg);
    ok(rows.length === 4, '4 linhas: ' + rows.length);
    const cells = await pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => { const t = [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()); return t; }));
    const iOp = h.indexOf('Operação'), iPa = h.indexOf('Parcela'), iSa = h.indexOf('Sacado');
    ok(cells.some((r) => r[iOp].startsWith('IDEAL-01')) && cells.some((r) => r[iOp].startsWith('A0000000')) && cells.some((r) => r[iOp].startsWith('—')), 'códigos IDEAL-01, A0000000 e "—" quando sem código');
    ok(cells.some((r) => r[iPa] === '2/12') && cells.some((r) => r[iPa] === '3/12') && cells.some((r) => r[iPa] === '1/1') && cells.some((r) => r[iPa] === '1'), 'parcela no formato 2/12 (e "1" sem total): ' + cells.map((r) => r[iPa]).join(','));
    ok(cells.every((r) => !/parcela/i.test(r[iSa])), 'sacado não mostra mais "parcela": ' + cells.map((r) => r[iSa]).join(' | '));
    // filtro por Operação
    await pg.click('[data-fl-btn=cobr]'); await pg.waitForTimeout(100);
    const opts = await pg.evaluate(() => [...document.querySelectorAll('[data-fl-panel=cobr] select[name=op_code] option')].map((o) => o.textContent));
    ok(opts[0] === 'Todas as operações' && opts.includes('IDEAL-01') && opts.includes('A0000000'), 'select de Operação: ' + opts.join(','));
    await pg.selectOption('[data-fl-panel=cobr] select[name=op_code]', 'IDEAL-01'); await pg.waitForTimeout(300);
    ok((await rowsText(pg)).length === 2 && (await rowsText(pg)).every((t) => /IDEAL-01/.test(t)), 'filtro Operação=IDEAL-01 -> 2 linhas');
    await pg.click('[data-fl-clear=cobr]'); await pg.waitForTimeout(300);
    ok((await rowsText(pg)).length === 4, 'limpar filtros volta a 4');
    // busca por código
    await pg.fill('#q', 'a0000000'); await pg.waitForTimeout(200);
    let r2 = await rowsText(pg); ok(r2.length === 1 && /A0000000/.test(r2[0]), 'busca "a0000000" -> 1 linha');
    await pg.fill('#q', 'ideal'); await pg.waitForTimeout(200); ok((await rowsText(pg)).length === 2, 'busca "ideal" -> 2 linhas');
    await pg.fill('#q', ''); await pg.waitForTimeout(200);
    // ordenação
    for (const col of ['Operação', 'Parcela']) {
      const th = pg.locator('#list thead th', { hasText: new RegExp('^' + col + '$') });
      await th.evaluate((e) => e.click()); await pg.waitForTimeout(200); const a = (await rowsText(pg)).length;
      const first = await pg.evaluate((i) => document.querySelector('#list tbody tr').cells[i].textContent.replace(/\s+/g, ' ').trim(), h.indexOf(col));
      await th.evaluate((e) => e.click()); await pg.waitForTimeout(200); const d = await pg.evaluate((i) => document.querySelector('#list tbody tr').cells[i].textContent.replace(/\s+/g, ' ').trim(), h.indexOf(col));
      await th.evaluate((e) => e.click()); await pg.waitForTimeout(200);
      ok(a === 4 && (await rowsText(pg)).length === 4 && first !== d, `ordenar por ${col} (asc "${first}" / desc "${d}") sem perder linhas`);
    }
    ok(await tableInCard(pg), 'tabela dentro de cartão');
    if (width >= 768) { const clip = await pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].flatMap((r) => [...r.cells].slice(2, 4)).filter((c) => c.scrollWidth > c.clientWidth + 1).length); if (process.env.DBG && clip) console.log(JSON.stringify(await pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].flatMap((r) => [...r.cells].slice(2, 4)).filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => [c.textContent.trim(), c.scrollWidth, c.clientWidth, getComputedStyle(c).overflow])))); if (width >= 1280) ok(clip === 0, 'células Operação/Parcela sem corte (' + clip + ' cortadas)'); else console.log('  info  ' + clip + ' célula(s) Operação/Parcela abreviadas com reticências pela tabela redimensionável (tables.js) em ' + width + 'px'); }
    await common(pg, c, lb, dark);
    await shot(pg, `cobranca-${width}${dark ? '-escuro' : ''}`);
    await c.ctx.close();
  }

  /* ===== 2. Dar baixa ===== */
  for (const [width, k] of WIDTHS) {
    const lb = `baixa ${width}px`; console.log('\n== ' + lb);
    // linha
    let w = newWorld(); let c = await setup(browser, width, w); let pg = c.pg;
    await nav(pg, OR[k], '#/cobranca', '#list table');
    await pg.click('[data-one=i1]'); await pg.waitForSelector('#bx-vals', { timeout: 5000 }); await pg.waitForTimeout(600);
    ok(/987,66/.test(await pg.inputValue('[name=pr0]')) && /987,66/.test(await txt(pg, '[data-tot="0"]')), 'linha: antecipação preenche principal e total 987,66: ' + await pg.inputValue('[name=pr0]'));
    ok(!/Valor atualizado|vence 2|parcela 1/.test(await txt(pg, '#bf')) && /Principal/.test(await txt(pg, '#bf')) && /Juros/.test(await txt(pg, '#bf')) && /Multa/.test(await txt(pg, '#bf')) && /Mora/.test(await txt(pg, '#bf')) && /Total/.test(await txt(pg, '#bf')), 'linha: só Principal, Juros, Multa, Mora e Total (sem textos de valor atualizado)');
    ok(callsOf(w, 'partner_installments_payoff_at').length === 1 && JSON.stringify(callsOf(w, 'partner_installments_payoff_at')[0].args.p_installments) === '["i1"]', 'RPC payoff chamada com a parcela');
    ok(!(await pg.locator('.drawer, .modal, [role=dialog]').first().evaluate((e) => e.scrollWidth > e.clientWidth + 1)), 'gaveta sem rolagem horizontal');
    await shot(pg, `baixa-linha-${width}`);
    await pg.click('[data-act=cancel]'); await pg.waitForTimeout(300);
    // lote
    await pg.check('[data-pick=i1]'); await pg.check('[data-pick=i2]'); await pg.check('[data-pick=i3]');
    await pg.click('#bulk'); await pg.waitForSelector('#pay-total', { timeout: 5000 }); await pg.waitForTimeout(600);
    ok(/987,66/.test(await pg.inputValue('[name=pr0]')), 'lote: i1 principal com desconto por antecipação');
    ok(/20,00/.test(await pg.inputValue('[name=mu1]')) && /8,50/.test(await pg.inputValue('[name=mo1]')) && /1\.028,50/.test(await txt(pg, '[data-tot="1"]')), 'lote: i2 multa 20,00 + mora 8,50 = 1.028,50');
    ok(/500,00/.test(await txt(pg, '[data-tot="2"]')), 'lote: i3 vence hoje 500,00');
    ok(/Total a receber: .*2\.516,16/.test(await txt(pg, '#pay-total')), 'lote: total 2.516,16: ' + await txt(pg, '#pay-total'));
    ok(await pg.locator('#bx-manual').isVisible() && await pg.locator('[data-act=ok]').isEnabled(), 'baixa manual disponível');
    await shot(pg, `baixa-lote-${width}`);
    await common(pg, c, lb); await c.ctx.close();
    // falha da RPC
    if (width === 320 || width === 1280) {
      w = newWorld({ failPayoff: true }); c = await setup(browser, width, w); pg = c.pg;
      await nav(pg, OR[k], '#/cobranca', '#list table');
      await pg.click('[data-one=i1]'); await pg.waitForSelector('#bf', { timeout: 5000 }); await pg.waitForTimeout(800);
      ok(callsOf(w, 'partner_installments_payoff_at').length === 1 && /1\.000,00/.test(await txt(pg, '[data-tot="0"]')), 'RPC payoff falha: principal da parcela, drawer segue');
      ok(/Registrar recebimento/.test(await txt(pg, '[data-act=ok]')), 'RPC falha: botão de registrar recebimento presente');
      await pg.click('[data-act=ok]'); await pg.waitForTimeout(800);
      ok(callsOf(w, 'partner_mark_received_v2').length === 1 && callsOf(w, 'partner_mark_received_v2')[0].args.p_items[0].installment_id === 'i1' && callsOf(w, 'partner_mark_received_v2')[0].args.p_items[0].amount === 1000, 'RPC falha: a baixa manual chama partner_mark_received_v2 com o valor');
      await common(pg, c, lb + ' (payoff com erro)'); await c.ctx.close();
    }
  }

  /* ===== 3. Operações ===== */
  for (const [width, k] of WIDTHS) {
    const lb = `operações ${width}px`; console.log('\n== ' + lb);
    for (const mode of ['payoff', 'fallback', 'null']) {
      const w = newWorld({ ops: mode }); const c = await setup(browser, width, w); const pg = c.pg;
      await nav(pg, OR[k], '#/assinar/ativo', '#stage-list table');
      const h = await headers(pg, '#stage-list'); const i = h.indexOf('Valor atualizado');
      const cells = await pg.evaluate(() => [...document.querySelectorAll('#stage-list tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
      ok(i > 0 && h.indexOf('Valor') < i && i < h.indexOf('Líquido'), `[${mode}] coluna "Valor atualizado" entre Valor e Líquido`);
      const byName = Object.fromEntries(cells.map((r) => [r[0].replace(/\s*(Tier.*|[A-E])?$/, ''), r]));
      const r1 = cells.find((r) => /Cedente Um/.test(r[0])), r2 = cells.find((r) => /Cedente Dois/.test(r[0]));
      if (mode === 'payoff') ok(/4\.321,09/.test(r1[i]) && !/em atraso/.test(r1[i]) && !/9999|R\$\s*1,00/.test(r1[i]) && /700,00/.test(r2[i]) && !/em atraso/.test(r2[i]), 'payoff: 4.321,09 + sem "em atraso"; 700,00: ' + r1[i] + ' / ' + r2[i]);
      if (mode === 'fallback') ok(/4\.100,50/.test(r1[i]) && /—/.test(r2[i]), 'sem payoff: cai para updated.value (4.100,50); sem updated "—": ' + r1[i] + ' / ' + r2[i]);
      if (mode === 'null') ok(r1[i] === '—' && r2[i] === '—', 'payoff:null: "—" (ignora updated): ' + r1[i] + ' / ' + r2[i]);
      await common(pg, c, `${lb} [${mode}]`);
      if (mode === 'payoff') await shot(pg, `operacoes-${width}`);
      await c.ctx.close();
    }
  }
  { const w = newWorld(); const c = await setup(browser, 1280, w, { dark: true }); await nav(c.pg, OR.A, '#/assinar/ativo', '#stage-list table'); await common(c.pg, c, 'operações 1280 escuro', true); await c.ctx.close(); }

  /* ===== 4. Cadastros ===== */
  for (const [width, k] of WIDTHS) for (const dark of [false, true]) {
    if (dark && width !== 320 && width !== 1280) continue;
    const lb = `cadastros ${width}px${dark ? ' escuro' : ''}`; console.log('\n== ' + lb);
    let w = newWorld(); let c = await setup(browser, width, w, { dark }); let pg = c.pg;
    await nav(pg, OR[k], '#/cadastros/cedente', '#list table');
    let h = await headers(pg), i = h.indexOf('Valor em aberto');
    let cells = await pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
    ok(i > 0, 'cedente: coluna "Valor em aberto": ' + h.join('|'));
    const a = cells.find((r) => /Cedente Um/.test(r[0])), b = cells.find((r) => /Cedente Dois/.test(r[0])), t3 = cells.find((r) => /Cedente Tres/.test(r[0]));
    ok(/2\.500,50/.test(a[i]) && !/vencido/.test(a[i]), 'cedente Um: total em aberto, sem texto "vencido" (CNPJ casa mesmo mascarado): ' + a[i]);
    ok(/800,00/.test(b[i]) && !/vencido/.test(b[i]) && t3[i] === '—', 'cedente Dois sem vencido; Três "—": ' + b[i] + ' / ' + t3[i]);
    await pg.locator('#list thead th', { hasText: 'Valor em aberto' }).click(); await pg.waitForTimeout(200);
    ok((await rowsText(pg)).length === 3, 'ordenar por Valor em aberto não quebra');
    await common(pg, c, lb + ' cedente'); await shot(pg, `cad-cedente-${width}${dark ? '-escuro' : ''}`);
    // investidor
    await nav(pg, OR[k], '#/cadastros/investidor', '#list table');
    h = await headers(pg); i = h.indexOf('Valor integralizado');
    cells = await pg.evaluate(() => [...document.querySelectorAll('#list tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim())));
    ok(i > 0 && /15\.000,75/.test(cells.find((r) => /Investidor Um/.test(r[0]))[i]) && cells.find((r) => /Investidor Dois/.test(r[0]))[i] === '—', 'investidor: 15.000,75 casando por id; outro "—": ' + h.join('|'));
    await pg.locator('#list thead th', { hasText: 'Valor integralizado' }).click(); await pg.waitForTimeout(200);
    ok((await rowsText(pg)).length === 2, 'ordenar por Valor integralizado não quebra');
    await common(pg, c, lb + ' investidor'); await shot(pg, `cad-investidor-${width}${dark ? '-escuro' : ''}`); await c.ctx.close();
    if (!dark && (width === 320 || width === 1280)) {
      w = newWorld({ failOpen: true, failInteg: true }); c = await setup(browser, width, w); pg = c.pg;
      await nav(pg, OR[k], '#/cadastros/cedente', '#list table');
      h = await headers(pg); ok(!h.includes('Valor em aberto') && h.includes('Score') && (await rowsText(pg)).length === 3, 'cedente com RPC em erro: coluna some, tabela normal: ' + h.join('|'));
      await nav(pg, OR[k], '#/cadastros/investidor', '#list table');
      h = await headers(pg); ok(!h.includes('Valor integralizado') && (await rowsText(pg)).length === 2, 'investidor com RPC em erro: coluna some, tabela normal: ' + h.join('|'));
      await common(pg, c, lb + ' RPC em erro'); await c.ctx.close();
    }
  }

  /* ===== 5. Configurações: um cartão ===== */
  for (const [width, k] of WIDTHS) for (const dark of [false, true]) {
    if (dark && width !== 320 && width !== 1280) continue;
    const lb = `config ${width}px${dark ? ' escuro' : ''}`; console.log('\n== ' + lb);
    const w = newWorld(); const c = await setup(browser, width, w, { dark }); const pg = c.pg;
    for (const [tab, sel, title] of [['faturamento', '#fat-form', 'Faturamento'], ['marca', '#mk-form, .fsec', 'Marca'], ['equipe', '.card h2', 'Equipe']]) {
      await nav(pg, OR[k], '#/config/' + tab, '#pane .card'); await pg.waitForTimeout(500);
      const info = await pg.evaluate(() => { const p = document.querySelector('#pane'); const cards = p.querySelectorAll('.card'); const h2 = p.querySelector('h2'); const fs = [...p.querySelectorAll('.fsec')]; return { cards: cards.length, nested: p.querySelectorAll('.card .card').length, h2in: !!(h2 && h2.closest('.card')), h2: h2 && h2.textContent.trim(), fsecIn: fs.length, fsecOut: fs.filter((f) => !f.closest('.card')).length, h3s: fs.filter((f) => f.querySelector('h3, legend')).length, topCards: [...cards].filter((x) => !x.parentElement.closest('.card') && !x.classList.contains('mk-prev')).length }; });
      if (tab === 'equipe') ok(info.h2in && info.nested === 0, `${tab}: referência (h2 dentro do cartão, sem aninhados) ${JSON.stringify(info)}`);
      else ok(info.topCards === 1 && info.nested === 0 && info.h2in && info.h2 === title && info.fsecIn >= 2 && info.fsecOut === 0 && info.h3s === info.fsecIn, `${tab}: um cartão, h2 "${title}" dentro, seções .fsec com h3 dentro, sem aninhados ${JSON.stringify(info)}`);
      ok(await pg.evaluate(() => document.querySelectorAll('#pane h2').length) === 1, `${tab}: um único h2`);
      await shot(pg, `config-${tab}-${width}${dark ? '-escuro' : ''}`);
    }
    await common(pg, c, lb, dark); await c.ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
