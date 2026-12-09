#!/usr/bin/env node
// Resgate com pagamento só dos juros (Partners): tela "Novo resgate", lista, detalhe/edição, portal do investidor, no navegador,
// com o Supabase SIMULADO (nada toca a produção; a migração 20261211100000 ainda não está aplicada).
// Servidor simulado = o CONTRATO das RPCs reescrito à mão: os números e as regras reais do banco são testados em juros-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/juros-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = '/home/user/lottusfinance/apps/partners';
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const shotsIdx = process.argv.indexOf('--shots'); const SHOTS = shotsIdx > 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
// narrow = desliga só o aviso "use o computador" (abaixo de 768 px) para poder testar o painel em 320 e 390 px
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const D = (n) => new Date(Date.parse(TODAY + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const br = (iso) => iso.split('-').reverse().join('/');

function newWorld(o = {}) {
  const w = { calls: [], delayPos: o.delayPos || 0, failPos: !!o.failPos, positions: o.positions || null, fail: {}, previewCard: null,
    reds: [
      { id: 'r1', investor: 'Maria Souza', document: '11122233344', series: '1ª · Única', kind: 'resgate', status: 'paid', quantity: 10, unit_price: 1095.41, gross: 10954.1, cost: 10000, gain: 954.1, iof: 0, ir: 214.67, net: 10739.43, pay_date: D(120), created_at: D(120) + 'T10:00:00Z' },
      { id: 'j1', investor: 'Maria Souza', document: '11122233344', series: '1ª · Única', kind: 'juros', status: 'paid', quantity: 0, unit_price: null, gross: 3000, cost: 0, gain: 3000, iof: 0, ir: 450, net: 2550, pay_date: D(60), created_at: D(60) + 'T10:00:00Z', lots: [{ sub_id: 'a', qty: 60, accrued: 1500, paid: 1500, iof: 0, ir: 225, age_days: 400 }, { sub_id: 'b', qty: 60, accrued: 1500, paid: 1500, iof: 0, ir: 225, age_days: 200 }] },
      { id: 'j2', investor: 'Maria Souza', document: '11122233344', series: '1ª · Única', kind: 'juros', status: 'paid', quantity: 0, unit_price: null, gross: 1200.5, cost: 0, gain: 1200.5, iof: 0, ir: 180.08, net: 1020.42, pay_date: D(10), created_at: D(10) + 'T10:00:00Z', lots: [] },
      { id: 'r2', investor: 'Associação Beneficente e Cultural dos Amigos do Bairro Muito Distante Ltda', document: '12345678000190', series: '2ª · 3', kind: 'resgate', status: 'paid', quantity: 1234.5, unit_price: 1000, gross: 1234500, cost: 1200000, gain: 34500, iof: 0, ir: 5175, net: 1229325, pay_date: D(5), created_at: D(5) + 'T10:00:00Z' },
    ] };
  return w;
}
const POS = [
  { investor: 'Maria Souza', investor_id: 'i1', series: '1ª · Única', series_id: 's1', quantity: 120 },
  { investor: 'João Pereira', investor_id: 'i2', series: '2ª · 3', series_id: 's2', quantity: 50 },
  { investor: 'Ana Lima', investor_id: 'i3', series: '3ª · 1', series_id: 's3', quantity: 80 },
  { investor: 'Associação Beneficente e Cultural dos Amigos do Bairro Muito Distante Ltda', investor_id: 'i4', series: '1ª · Única', series_id: 's1', quantity: 999999.5 },
  { investor: 'Pedro Zero', investor_id: 'i5', series: '1ª · Única', series_id: 's4', quantity: 0 },
  { investor: 'Carla Nova', investor_id: 'i6', series: '1ª · Única', series_id: 's5', quantity: 30 },
];
const cardOf = (w, a) => {
  const future = a.p_date > TODAY, base = { date: a.p_date, quantity: 120, invested: 120000, value: 131450.2, accrued: 11450.2, interest_paid: 3000, last_interest_date: D(60), interest_supported: true, reason: null, early_redemption: true, maturity: '2028-12-31' };
  let c = base;
  if (a.p_series === 's2') c = { ...base, quantity: 50, invested: 50000, value: 52000, accrued: 2000, interest_paid: 0, last_interest_date: null, interest_supported: false, reason: 'series_not_supported' };
  if (a.p_series === 's3') c = { ...base, quantity: 80, early_redemption: false, maturity: '2027-06-30', interest_supported: false, reason: 'early_redemption_blocked' };
  if (a.p_series === 's4') c = { ...base, quantity: 0, invested: 0, value: 0, accrued: 0, interest_paid: 0, last_interest_date: null };
  if (a.p_series === 's5') c = { ...base, quantity: 30, invested: 30000, value: 30000, accrued: 0, interest_paid: 0, last_interest_date: null };
  if (a.p_investor === 'i4') c = { ...c, quantity: 999999.5, invested: 99999950, value: 99999999.99, accrued: 99999.99, interest_paid: 99999999.99 };
  if (future) c = { ...c, interest_supported: false, reason: 'date_in_future' };
  return { ...c, ...(w.previewCard || {}) };
};
function rpcReply(w, fn, a) {
  if (w.fail[fn]) { const code = w.fail[fn]; if (w.failOnce) delete w.fail[fn]; throw new Error(code); }
  switch (fn) {
    case 'partner_me': return { funder: { id: 'f1', legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, routing: true };
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, members: [] };
    case 'partner_positions': if (w.failPos) throw new Error('boom'); return w.positions || POS;
    case 'partner_position_card': return cardOf(w, a);
    case 'partner_redemption_preview': {
      if (a.p_series === 's3') throw new Error('not_redeemable');
      if (a.p_date > TODAY) throw new Error('date_in_future');
      const gross = Math.round(a.p_qty * 1095.41 * 100) / 100, gain = Math.round((gross - a.p_qty * 1000) * 100) / 100, ir = Math.round(gain * 0.225 * 100) / 100;
      return { pu: 1095.41, gross, gain, iof: 0, ir, net: gross - ir };
    }
    case 'partner_interest_preview': {
      const c = cardOf(w, a); if (!c.interest_supported) return { supported: false, reason: c.reason, date: a.p_date };
      if (a.p_amount != null && a.p_amount > c.accrued) throw new Error('amount_exceeds_available');
      const gross = a.p_amount != null ? a.p_amount : c.accrued, ir = Math.round(gross * 0.15 * 100) / 100;
      return { supported: true, date: a.p_date, available: c.accrued, amount: gross, gross, cost: 0, gain: gross, iof: 0, ir, net: gross - ir, exempt: !!w.exempt, lots: [], last_event_date: null, interest_paid_total: c.interest_paid,
        before: { quantity: c.quantity, value: c.value, accrued: c.accrued }, after: { quantity: c.quantity, value: Math.round((c.value - gross) * 100) / 100, accrued: Math.round((c.accrued - gross) * 100) / 100 } };
    }
    case 'partner_interest_create': return { id: 'jn', gross: 1, iof: 0, ir: 0, net: 1, date: a.p.date };
    case 'partner_redemption_create': return { id: 'rn' };
    case 'partner_interest_update': return { ok: true };
    case 'partner_redemption_update': return { ok: true };
    case 'partner_redemption_delete': return { ok: true };
    case 'partner_redemptions_list': return w.reds;
    case 'portal_investor_view': return { investor: { name: 'Maria Souza', document: '11122233344' }, fund: 'Fundo Exemplo', as_of: TODAY, positions: [], subscriptions: [], redemptions: [
      { pay_date: D(120), series: '1ª · Única', quantity: 10, gross: 10954.1, iof: 0, ir: 214.67, net: 10739.43, status: 'paid', kind: 'resgate' },
      { pay_date: D(60), series: '1ª · Única', quantity: 0, gross: 3000, iof: 0, ir: 450, net: 2550, status: 'paid', kind: 'juros' }] };
    default: return [];
  }
}
async function setup(browser, width, w, { height = 900, acceptDownloads = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  await ctx.addInitScript(([key, tok]) => { sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) return r.abort();
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partner_positions' && w.delayPos) await new Promise((rs) => setTimeout(rs, w.delayPos));
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001' }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
// nada do painel passa da borda do viewport nem do próprio corpo (cortes), exceto o que está dentro de uma área com rolagem própria (.table-wrap)
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; let p = el.parentElement, clip = false; while (p && !p.matches(s)) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') { clip = true; break; } p = p.parentElement; } if (!clip && (b.right > vw + 1 || b.left < -1)) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); const body = document.querySelector(s + ' .modal-body'); if (body && body.scrollWidth > body.clientWidth + 1) out.push('corpo com rolagem horizontal ' + body.scrollWidth + '>' + body.clientWidth); document.querySelectorAll(s + ' .mini-v, ' + s + ' .pv-grid b, ' + s + ' .seg button').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') out.push('texto cortado: ' + el.textContent.slice(0, 20)); }); return out.slice(0, 8); }, sel);
const settle = async (pg) => { await pg.waitForTimeout(450); await pg.waitForFunction(() => !document.querySelector('#rcalc[aria-busy="true"]') && !document.querySelector('#rf-card[aria-busy="true"]'), null, { timeout: 6000 }); };
const txt = (pg, sel) => pg.evaluate((s) => (document.querySelector(s) || {}).textContent || '', sel);
const shot = async (pg, name, width) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); };
const openNew = async (pg, origin) => { await pg.goto(origin + '/#/debentures/resgates'); await pg.waitForSelector('#new', { timeout: 8000 }); await pg.click('#new'); };
const pick = async (pg, i) => { await pg.selectOption('#rf-pos', String(i)); await settle(pg); };
const lastCall = (w, fn) => [...w.calls].reverse().find((c) => c.fn === fn);

(async () => {
  const srvA = serve(false), srvB = serve(true);
  await new Promise((r) => srvA.listen(0, '127.0.0.1', r)); await new Promise((r) => srvB.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srvA.address().port, originB = 'http://127.0.0.1:' + srvB.address().port;
  const browser = await chromium.launch();

  // ---- aviso "use o computador" abaixo de 768 px (o painel não existe lá)
  for (const width of [320, 390]) {
    const w = newWorld(); const { ctx, pg } = await setup(browser, width, w);
    await pg.goto(originA + '/#/debentures/resgates'); await pg.waitForTimeout(500);
    ok(await pg.locator('.desktop-only').isVisible() && !(await hscroll(pg)), `${width}px (app real): só o aviso de computador, sem rolagem horizontal`);
    await ctx.close();
  }

  // ---- mapeamento das mensagens de erro (B.message) no navegador
  {
    const w = newWorld(); const { ctx, pg } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/debentures/resgates'); await pg.waitForSelector('#new');
    const codes = ['interest_exists', 'date_before_last_event', 'not_last_event', 'lot_has_interest', 'redemption_before_interest', 'series_not_supported', 'early_redemption_blocked', 'pu_missing_on_date', 'series_matured', 'no_position', 'no_interest_available', 'amount_exceeds_available', 'invalid_amount', 'invalid_date', 'date_in_future', 'use_interest_update', 'sub_before_interest', 'pu_locked_by_interest', 'series_has_interest', 'interest_no_boletim'];
    const msgs = await pg.evaluate((cs) => cs.map((c) => [c, window.BO.message(new Error(c)), c === 'invalid_amount' || c === 'invalid_date' ? window.BO.message(new Error(c)) : window.BO.message(new Error('xx ' + c))]), codes);
    ok(msgs.every(([c, m, m2]) => m && m !== c && /[a-zçãé]/.test(m) && m === m2), '20 códigos de erro novos têm mensagem em português (exata; e também dentro de outro texto, exceto os dois que já colidem com a chave genérica "invalid")');
    ok(msgs.filter(([c]) => !['invalid_date', 'date_in_future', 'interest_no_boletim', 'series_has_interest'].includes(c)).every(([c, m]) => /(Escolha|Exclua|Informe|Use|Edite|faça|grave|use)/i.test(m)), 'mensagens dizem o que fazer');
    await ctx.close();
  }

  for (const [width, origin] of [[320, originB], [390, originB], [768, originA], [1280, originA], [1920, originA]].filter(([x]) => !process.env.ONLY || process.env.ONLY.split(',').includes(String(x)))) {
    console.log(`\n== largura ${width}px`);
    const w = newWorld({ delayPos: 700 }); const { ctx, pg, errs } = await setup(browser, width, w, { height: width >= 768 ? 900 : 700 });
    const wide = width >= 768;

    // ---------- carregando posições
    await openNew(pg, origin);
    await pg.waitForSelector('.drawer');
    ok(/Carregando posições…/.test(await txt(pg, '#rb')) && await pg.locator('[data-act=ok]').isDisabled(), 'carregando: texto "Carregando posições…" e botão principal desabilitado');
    ok(await pg.locator('[data-act=cancel]').isEnabled(), 'carregando: Cancelar ativo');
    await pg.waitForSelector('#rf'); await settle(pg);
    w.delayPos = 0;

    // ---------- cartão, tipos, rótulos
    const items = await pg.locator('#rf-card .mini-card dt').allTextContents();
    ok(items.join('|') === 'Quantidade|Aplicado|Valor atual|Rendimento acumulado|Rendimento já pago', 'cartão: cinco itens na ordem do desenho');
    const vals = (await pg.locator('#rf-card .mini-card dd.mini-v').allTextContents()).map((s) => s.replace(/ /g, ' '));
    ok(vals.join('|') === '120|R$ 120.000,00|R$ 131.450,20|R$ 11.450,20|R$ 3.000,00', 'cartão: valores em pt-BR (' + vals.join(' | ') + ')');
    ok(await pg.locator('#rf-card dl').count() === 1, 'cartão: lista de termos (dl) para leitor de tela');
    const segs = await pg.locator('#rf-seg button').allTextContents();
    ok(segs.join('|') === 'Quantidade|Valor|Só rendimentos|Tudo', 'tipo: 4 opções, na ordem');
    ok(await pg.locator('#rf-seg[role=radiogroup] button[role=radio]').count() === 4 && await pg.getAttribute('#rf-seg [data-m=qty]', 'aria-checked') === 'true', 'tipo: radiogroup, Quantidade marcada');
    ok(await pg.getAttribute('#rf-seg [data-m=value]', 'aria-disabled') === 'true' && /Resgate por valor ainda não está disponível/.test(await txt(pg, '#rf-why')), 'tipo: Valor desabilitado com explicação (sem o cálculo no servidor)');
    ok(await pg.textContent('[data-act=ok]') === 'Criar resgate', 'botão principal: "Criar resgate"');
    ok(/Informe a quantidade para ver a prévia/.test(await txt(pg, '#rcalc')) && await pg.locator('[data-act=ok]').isDisabled(), 'quantidade vazia: prévia pede a quantidade e botão desabilitado');
    ok(await pg.locator('label[for=rf-qty]').count() === 1 && await pg.locator('label[for=rf-date]').count() === 1 && await pg.getAttribute('#rf-pos', 'aria-labelledby') === 'rf-ph', 'rótulos ligados aos campos');
    if (SHOTS) await shot(pg, 'novo-quantidade-vazio', width);

    // ---------- quantidade
    await pg.fill('#rf-qty', '200'); await settle(pg);
    ok(/não pode passar de 120 debêntures/.test(await txt(pg, '#rf-qty-err')) && await pg.getAttribute('#rf-qty', 'aria-invalid') === 'true' && await pg.locator('[data-act=ok]').isDisabled(), 'quantidade acima da posição: erro no campo (aria-invalid) e botão desabilitado');
    await pg.fill('#rf-qty', '0'); await settle(pg);
    ok(/Informe a quantidade/.test(await txt(pg, '#rf-qty-err')), 'quantidade zero: "Informe a quantidade"');
    await pg.fill('#rf-qty', '20'); await settle(pg);
    const prev1 = (await txt(pg, '#rcalc')).replace(/ /g, ' ');
    ok(/P\.U\.\s*R\$ 1\.095,41/.test(prev1) && /Valor bruto\s*R\$ 21\.908,20/.test(prev1) && /Líquido ao investidor/.test(prev1) && /Posição depois do resgate/.test(prev1), 'quantidade: prévia com P.U., bruto, rendimento, IOF, IR, líquido e posição depois');
    ok(/120 → 100 debêntures/.test(prev1) && /R\$ 131\.450,20 → R\$ 109\.542,00/.test(prev1), 'quantidade: posição depois (120 → 100; valor antes → depois)');
    ok(await pg.locator('[data-act=ok]').isEnabled(), 'quantidade válida: botão habilitado');
    ok(!/Calculando/.test(prev1), 'prévia pronta');
    await pg.fill('#rf-qty', '21');
    ok(await pg.locator('[data-act=ok]').isDisabled(), 'ao digitar o botão desabilita até a prévia nova (debounce)');
    await settle(pg);
    const nPrev = w.calls.filter((c) => c.fn === 'partner_redemption_preview').length;
    await pg.fill('#rf-qty', '2'); await pg.type('#rf-qty', '5', { delay: 20 }); await settle(pg);
    ok(w.calls.filter((c) => c.fn === 'partner_redemption_preview').length - nPrev <= 2, 'prévia espera ~300 ms depois da última tecla');
    if (SHOTS) await shot(pg, 'novo-quantidade-previa', width);
    ok((await overflow(pg, '.drawer')).length === 0 && (!wide || !(await hscroll(pg))) && !(await hscroll(pg)), 'quantidade: sem corte nem rolagem horizontal' + ((await overflow(pg, '.drawer')).join(', ')));

    // ---------- tudo
    await pg.click('#rf-seg [data-m=all]'); await settle(pg);
    const pAll = (await txt(pg, '#rcalc')).replace(/ /g, ' ');
    ok(await pg.inputValue('#rf-allq') === '120 debêntures' && await pg.locator('#g-qty').isHidden(), 'tudo: quantidade somente leitura com a posição inteira');
    ok(/120 → 0 debêntures/.test(pAll) && /R\$ 0,00/.test(pAll) && /A posição será encerrada\./.test(pAll), 'tudo: posição depois zerada e aviso de encerramento');
    ok(lastCall(w, 'partner_redemption_preview').args.p_qty === 120, 'tudo: prévia pede a quantidade inteira');
    if (SHOTS) await shot(pg, 'novo-tudo', width);

    // ---------- só rendimentos (total)
    await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
    const pInt = (await txt(pg, '#rcalc')).replace(/ /g, ' ');
    ok(await pg.textContent('[data-act=ok]') === 'Pagar juros' && /Data do pagamento/.test(await txt(pg, '#rf-datel')), 'só rendimentos: botão "Pagar juros" e data do pagamento');
    ok(await pg.isChecked('#rf-allint') && await pg.locator('#g-amt').isHidden(), 'só rendimentos: "Pagar todo o rendimento" ligado, sem campo de valor');
    ok(/P\.U\.\s*—/.test(pInt) && /Valor bruto\s*R\$ 11\.450,20/.test(pInt) && /Rendimento\s*R\$ 11\.450,20/.test(pInt) && /IR\s*R\$ 1\.717,53/.test(pInt) && /Líquido ao investidor\s*R\$ 9\.732,67/.test(pInt), 'só rendimentos: bruto = rendimento, IR e líquido da RPC (' + pInt.slice(0, 120) + ')');
    ok(/120 → 120 debêntures/.test(pInt) && /sem alteração/.test(pInt) && /R\$ 131\.450,20 → R\$ 120\.000,00/.test(pInt), 'só rendimentos: quantidade igual e valor volta ao principal');
    ok(/IR e IOF incidem sobre ele/.test(pInt) && /O rendimento volta a contar a partir de/.test(pInt), 'só rendimentos: notas de tributação e recomeço');
    ok(lastCall(w, 'partner_interest_preview').args.p_amount === null, 'só rendimentos: p_amount nulo (todo o rendimento)');
    if (SHOTS) await shot(pg, 'novo-juros-total', width);
    ok((await overflow(pg, '.drawer')).length === 0 && !(await hscroll(pg)), 'só rendimentos: sem corte');

    // ---------- parcial
    await pg.click('#rf-allint', { force: true }).catch(() => {}); await pg.evaluate(() => { const c = document.getElementById('rf-allint'); if (c.checked) c.click(); });
    await pg.waitForSelector('#rf-amt', { state: 'visible' });
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.id === 'rf-amt'), 'parcial: foco vai para o campo de valor');
    await pg.fill('#rf-amt', '20.000,00'); await settle(pg);
    ok(/O valor passa do rendimento disponível \(R\$ 11\.450,20\)\./.test((await txt(pg, '#rf-amt-err')).replace(/ /g, ' ')) && await pg.locator('[data-act=ok]').isDisabled(), 'parcial acima: "O valor passa do rendimento disponível (R$ 11.450,20)." e botão desabilitado');
    await pg.fill('#rf-amt', '5.000,00'); await settle(pg);
    const pPar = (await txt(pg, '#rcalc')).replace(/ /g, ' ');
    ok(lastCall(w, 'partner_interest_preview').args.p_amount === 5000 && /Valor bruto\s*R\$ 5\.000,00/.test(pPar) && /Rendimento que sobra para pagar: R\$ 6\.450,20/.test(pPar) && /R\$ 131\.450,20 → R\$ 126\.450,20/.test(pPar), 'parcial: p_amount 5000, valor depois = antes menos o pago, rendimento que sobra');
    ok(await pg.locator('[data-act=ok]').isEnabled(), 'parcial válido: botão habilitado');
    if (SHOTS) await shot(pg, 'novo-juros-parcial', width);
    await pg.fill('#rf-amt', ''); await settle(pg);
    ok(/Informe o valor bruto a pagar/.test(await txt(pg, '#rf-amt-err')) && await pg.locator('[data-act=ok]').isDisabled(), 'parcial vazio: pede o valor');
    await pg.fill('#rf-amt', '5.000,00'); await settle(pg);
    // criar parcial
    await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'), null, { timeout: 5000 });
    const cj = lastCall(w, 'partner_interest_create');
    ok(cj && cj.args.p.series_id === 's1' && cj.args.p.investor_id === 'i1' && cj.args.p.amount === 5000 && /^\d{4}-\d{2}-\d{2}$/.test(cj.args.p.date), 'criar juros parcial: partner_interest_create com série, investidor, data e amount');
    ok(/Pagamento de juros criado/.test(await txt(pg, '#toast-root')), 'sucesso: toast "Pagamento de juros criado"');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.id === 'new'), 'fechar devolve o foco ao botão "Novo resgate"');

    // ---------- criar total: amount omitido; criar resgate comum
    await pg.click('#new'); await pg.waitForSelector('#rf'); await settle(pg);
    await pg.click('#rf-seg [data-m=interest]'); await settle(pg); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'));
    ok(lastCall(w, 'partner_interest_create').args.p.amount === undefined, 'criar juros total: amount omitido');
    await pg.click('#new'); await pg.waitForSelector('#rf'); await settle(pg);
    await pg.fill('#rf-qty', '5'); await settle(pg); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'));
    const cr = lastCall(w, 'partner_redemption_create');
    ok(cr.args.p.quantity === 5 && cr.args.p.series_id === 's1' && /Resgate criado/.test(await txt(pg, '#toast-root')), 'criar resgate: partner_redemption_create e toast "Resgate criado"');

    // ---------- erro ao criar: painel fica, dados preservados
    await pg.click('#new'); await pg.waitForSelector('#rf'); await settle(pg);
    await pg.fill('#rf-qty', '7'); await settle(pg);
    w.fail.partner_redemption_create = 'insufficient_position'; w.failOnce = true;
    await pg.click('[data-act=ok]'); await pg.waitForSelector('#rf-err:not([hidden])');
    ok(/não tem essa quantidade/.test(await txt(pg, '#rf-err')) && await pg.inputValue('#rf-qty') === '7' && await pg.locator('.drawer').count() === 1, 'erro ao criar: caixa de erro, painel aberto, dados preservados');
    await settle(pg);
    ok(await pg.locator('[data-act=ok]').isEnabled(), 'erro ao criar: botão volta ao normal');
    w.fail = {}; w.failOnce = false;

    // ---------- erro por código em juros (criar)
    for (const [code, re] of [['interest_exists', /Já existe um pagamento de juros/], ['date_before_last_event', /depois do último resgate ou pagamento/], ['amount_exceeds_available', /passa do rendimento disponível/], ['no_interest_available', /Ainda não há rendimento/], ['invalid_amount', /maior que zero/], ['series_matured', /já venceu/], ['pu_missing_on_date', /P\.U\. desta data/], ['no_position', /Não há debêntures/]]) {
      await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
      w.fail.partner_interest_create = code; w.failOnce = true;
      await pg.click('[data-act=ok]'); await pg.waitForSelector('#rf-err:not([hidden])');
      ok(re.test(await txt(pg, '#rf-err')), `criar juros com erro ${code}: mensagem em português na caixa de erro`);
      w.fail = {}; w.failOnce = false; await settle(pg);
    }
    if (SHOTS) await shot(pg, 'novo-erro-criar', width);

    // ---------- série sem suporte a juros
    await pick(pg, 1);
    ok(await pg.getAttribute('#rf-seg [data-m=interest]', 'aria-disabled') === 'true' && /Pagamento só de juros indisponível nesta série/.test(await txt(pg, '#rf-why')), 'série sem suporte: "Só rendimentos" desabilitado com o motivo escrito');
    await pg.click('#rf-seg [data-m=interest]', { force: true }); await settle(pg);
    ok(await pg.getAttribute('#rf-seg [data-m=qty]', 'aria-checked') === 'true', 'série sem suporte: clicar na opção desabilitada não muda o tipo (sem beco: Quantidade/Tudo seguem)');
    await pg.fill('#rf-qty', '10'); await settle(pg);
    ok(await pg.locator('[data-act=ok]').isEnabled(), 'série sem suporte: resgate por quantidade continua possível');
    await pg.focus('#rf-seg [data-m=qty]'); await pg.keyboard.press('ArrowRight');
    ok(await pg.getAttribute('#rf-seg [data-m=all]', 'aria-checked') === 'true', 'teclado: setas pulam as opções desabilitadas');
    await pg.keyboard.press('ArrowLeft');
    ok(await pg.getAttribute('#rf-seg [data-m=qty]', 'aria-checked') === 'true', 'teclado: seta para a esquerda volta e pula a desabilitada');
    if (SHOTS) await shot(pg, 'novo-serie-sem-juros', width);
    // trocar de uma posição com juros ligados para outra sem suporte volta para Quantidade
    await pick(pg, 0); await pg.click('#rf-seg [data-m=interest]'); await settle(pg); await pick(pg, 1);
    ok(await pg.getAttribute('#rf-seg [data-m=qty]', 'aria-checked') === 'true', 'trocar para série sem suporte estando em "Só rendimentos": volta para Quantidade');

    // ---------- série que não permite resgate antecipado
    await pick(pg, 2);
    await pg.fill('#rf-qty', '10'); await settle(pg);
    const blocked = (await txt(pg, '#rcalc')).replace(/ /g, ' ');
    ok(/não permite resgate antecipado/.test(blocked) && new RegExp('liberado a partir de ' + br('2027-06-30')).test(blocked) && await pg.locator('[data-act=ok]').isDisabled(), 'resgate antecipado bloqueado: aviso com data de liberação e botão desabilitado');
    ok(await pg.locator('[data-act=cancel]').isEnabled() && await pg.locator('#rf-seg [data-m=all]').isEnabled(), 'resgate antecipado bloqueado: Cancelar e troca de tipo seguem funcionando');
    ok(await pg.locator('#rf-recalc').count() === 1, 'erro de cálculo: botão "Calcular de novo"');
    await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
    ok(/não permite resgate antecipado/.test(await txt(pg, '#rcalc')) && await pg.locator('[data-act=ok]').isDisabled(), 'só rendimentos na série bloqueada: mesmo aviso (motivo da RPC), botão desabilitado');
    if (SHOTS) await shot(pg, 'novo-antecipado', width);

    // ---------- posição sem debêntures, sem rendimento, data futura, data inválida
    await pick(pg, 4);
    ok(/Esta posição não tem debêntures para resgatar/.test(await txt(pg, '#rcalc')) && await pg.locator('#rf-qty').isDisabled() && await pg.locator('[data-act=ok]').isDisabled(), 'posição sem debêntures: aviso, campos desabilitados, botão desabilitado');
    await pick(pg, 5); await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
    ok(/ainda não tem rendimento para pagar/.test(await txt(pg, '#rcalc')) && /Escolha outra data ou outro tipo/.test(await txt(pg, '#rcalc')) && await pg.locator('[data-act=ok]').isDisabled(), 'sem rendimento disponível: aviso com saída, botão desabilitado');
    ok(await pg.locator('#rf-qty').isDisabled() === false, 'sem rendimento: campos de outros tipos seguem habilitados');
    if (SHOTS) await shot(pg, 'novo-sem-rendimento', width);
    await pick(pg, 0); await pg.fill('#rf-date', '01/01/2099'); await settle(pg);
    ok(/Use uma data até hoje/.test(await txt(pg, '#rcalc')), 'data futura: "Use uma data até hoje."');
    await pg.fill('#rf-date', '01/0'); await settle(pg);
    ok(/Informe a data no formato dd\/mm\/aaaa/.test(await txt(pg, '#rcalc')) && await pg.locator('[data-act=ok]').isDisabled(), 'data incompleta: pede a data');
    await pg.fill('#rf-date', br(TODAY)); await settle(pg);

    // ---------- erro de cálculo
    await pg.click('#rf-seg [data-m=qty]'); await pg.fill('#rf-qty', '3'); await settle(pg);
    w.fail.partner_redemption_preview = 'pu_missing_on_date'; w.failOnce = true; await pg.fill('#rf-qty', '4'); await settle(pg);
    ok(/P\.U\. desta data/.test(await txt(pg, '#rcalc')) && await pg.locator('[data-act=ok]').isDisabled() && await pg.inputValue('#rf-qty') === '4', 'erro de cálculo: caixa de erro no lugar da prévia, botão desabilitado, dados preservados');
    await pg.click('#rf-recalc'); await settle(pg);
    ok(await pg.locator('[data-act=ok]').isEnabled(), '"Calcular de novo" recupera');
    w.fail = {}; w.failOnce = false;
    // isento
    w.exempt = true; await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
    ok(/Isento de IR e IOF/.test(await txt(pg, '#rcalc')), 'isenção: nota quando a RPC devolve exempt'); w.exempt = false;

    // ---------- números grandes (maior valor) sem cortar
    await pick(pg, 3); await pg.click('#rf-seg [data-m=interest]'); await settle(pg);
    ok((await overflow(pg, '.drawer')).length === 0 && !(await hscroll(pg)), 'valores grandes e nome longo: sem corte' + (await overflow(pg, '.drawer')).join(', '));
    if (SHOTS) await shot(pg, 'novo-numeros-grandes', width);

    // ---------- teclado: foco preso, Esc fecha, foco volta
    const trap = await pg.evaluate(async () => { const box = document.querySelector('.drawer'); const els = [...box.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((e) => e.offsetParent !== null); els[els.length - 1].focus(); return els.length; });
    await pg.keyboard.press('Tab'); ok(await pg.evaluate(() => !!document.activeElement.closest('.drawer')), 'teclado: Tab no último controle volta ao primeiro (foco preso, ' + trap + ' controles)');
    await pg.keyboard.press('Escape'); await pg.waitForFunction(() => !document.querySelector('.drawer'));
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.id === 'new'), 'Esc fecha e o foco volta ao botão de origem');

    // ---------- erro ao carregar posições / vazio / sem permissão
    w.failPos = true; await pg.click('#new'); await pg.waitForSelector('#rb-retry');
    ok(/Não foi possível carregar as posições\. Tente de novo\./.test(await txt(pg, '#rb')) && await pg.locator('[data-act=cancel]').isEnabled(), 'falha ao carregar posições: mensagem, "Tentar de novo" e Cancelar');
    if (SHOTS) await shot(pg, 'novo-erro-posicoes', width);
    w.failPos = false; await pg.click('#rb-retry'); await pg.waitForSelector('#rf'); ok(true, '"Tentar de novo" recupera'); await pg.keyboard.press('Escape');
    w.positions = []; await pg.waitForTimeout(100); await pg.click('#new'); await pg.waitForSelector('.rj-empty');
    ok(/Ainda não há posição para resgatar\./.test(await txt(pg, '#rb')) && /integralização efetivada/.test(await txt(pg, '#rb')) && (await pg.textContent('[data-act=cancel]')) === 'Fechar' && await pg.locator('[data-act=ok]').isHidden(), 'sem posição: estado vazio com orientação e só "Fechar"');
    if (SHOTS) await shot(pg, 'novo-vazio', width);
    await pg.click('[data-act=cancel]'); w.positions = null;
    w.fail.partner_position_card = 'not_found'; await pg.click('#new'); await pg.waitForSelector('#rf-cretry');
    ok(/Não encontrado/.test(await txt(pg, '#rf-card')) && await pg.locator('[data-act=cancel]').isEnabled(), 'sem permissão/erro no cartão: mensagem do servidor e "Tentar de novo"');
    w.fail = {}; await pg.click('#rf-cretry'); await settle(pg); ok((await pg.locator('#rf-card .mini-card').count()) === 5, 'cartão: "Tentar de novo" recupera');
    await pg.keyboard.press('Escape');

    ok(errs.length === 0, 'novo resgate: sem erro de JS nem violação de CSP' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

    // ---------- pré-preenchimento por Solicitação (Aceitar) e CSV/lista
    if (wide) {
      await pg.goto(origin + '/#/debentures/resgates'); await pg.waitForSelector('table.deb tbody tr');
      const heads = await pg.locator('table.deb thead th').allTextContents();
      ok(heads.slice(0, 4).join('|') === 'Data|Investidor|Tipo|Série', 'lista: coluna Tipo entre Investidor e Série');
      const rows = await pg.locator('table.deb tbody tr').count();
      ok(rows === 4, 'lista: 4 linhas');
      const tags = await pg.locator('table.deb tbody td:nth-child(3)').allTextContents();
      ok(tags.filter((t) => /^Juros/.test(t.trim())).length === 2 && tags.filter((t) => /^Resgate/.test(t.trim())).length === 2, 'lista: tags Resgate e Juros');
      const jRow = await pg.locator('table.deb tbody tr', { hasText: 'Juros' }).first().locator('td').allTextContents();
      ok(jRow[4].trim() === '—' && jRow[5].trim() === '—', 'lista: juros mostra "—" em Qtd. e P.U. (sem "0")');
      ok((await pg.locator('table.deb tfoot td').nth(1).textContent()).trim().length > 0, 'lista: rodapé de total');
      await pg.click('#rr-filt'); await pg.selectOption('#rr-panel [name=kind]', 'juros'); await pg.waitForTimeout(300);
      ok(await pg.locator('table.deb tbody tr').count() === 2 && (await txt(pg, '#rr-badge')) === '1', 'filtro Tipo = Pagamento de juros: 2 linhas e badge 1');
      ok((await txt(pg, 'table.deb tfoot')).replace(/\s/g, '').includes('—'), 'filtro só juros: total de quantidade "—"');
      await pg.selectOption('#rr-panel [name=kind]', 'resgate'); await pg.waitForTimeout(300);
      ok(await pg.locator('table.deb tbody tr').count() === 2 && !/Juros/.test(await txt(pg, 'table.deb tbody')), 'filtro Tipo = Resgate: 2 linhas, nenhuma de juros');
      await pg.click('#rr-clear'); await pg.waitForTimeout(300);
      ok(await pg.locator('table.deb tbody tr').count() === 4, 'limpar filtros volta tudo');
      ok(!(await hscroll(pg)), 'lista: sem rolagem horizontal da página');
      if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `lista-${width}.png`), fullPage: true });
      const ctx2 = await setup(browser, width, newWorld(), { acceptDownloads: true });
      await ctx2.pg.goto(origin + '/#/debentures/resgates'); await ctx2.pg.waitForSelector('table.deb tbody tr');
      const [dl] = await Promise.all([ctx2.pg.waitForEvent('download'), ctx2.pg.click('#exp')]);
      const csvTxt = fs.readFileSync(await dl.path(), 'utf8'); const lines = csvTxt.replace(/^﻿/, '').split('\r\n');
      ok(lines[0].split(';').slice(0, 4).join('|') === 'Data|Investidor|Tipo|CPF/CNPJ' && lines.filter((l) => l.split(';')[2] === 'Juros').length === 2 && lines.filter((l) => l.split(';')[2] === 'Resgate').length === 2, 'CSV: coluna Tipo (Resgate/Juros) depois de Investidor');
      await ctx2.ctx.close();

      // ---------- detalhe de juros: último evento (j2) editável
      await pg.locator('table.deb tbody tr', { hasText: '1.200,50' }).locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      const sub = await txt(pg, '.drawer .modal-head');
      ok(/pagamento de juros de/.test(sub) && await pg.locator('.drawer [data-act=bol]').count() === 0, 'detalhe de juros: subtítulo "pagamento de juros" e SEM botão Boletim');
      const d1 = (await txt(pg, '#rd')).replace(/ /g, ' ');
      ok(/Líquido ao investidor/.test(d1) && /Debêntures mantidas/.test(d1) && /Custo das debêntures\s*R\$ 0,00/.test(d1) && /Rendimento volta a contar de/.test(d1) && /Juros/.test(d1), 'detalhe de juros: minicards e linhas do desenho');
      ok(await pg.locator('.drawer [data-act=edit]').isEnabled() && await pg.locator('.drawer [data-act=del]').isEnabled() && await pg.locator('#rd-lock').count() === 0, 'detalhe: último evento da posição pode editar e excluir');
      if (SHOTS) await shot(pg, 'detalhe-juros-ultimo', width);
      await pg.click('.drawer [data-act=edit]');
      ok(await pg.inputValue('#ef-amt') === '1.200,50' && await pg.locator('label[for=ef-amt]').count() === 1 && await pg.locator('#ef [name=qty]').count() === 0, 'edição de juros: valor bruto e data (sem quantidade)');
      await pg.fill('#ef-amt', ''); await pg.click('#ef [data-ok]');
      ok(/Informe o valor e a data/.test(await txt(pg, '#ef-err')), 'edição de juros: valida vazio');
      await pg.fill('#ef-amt', '900,00'); await pg.fill('#ef-date', br(D(8)));
      w.fail.partner_interest_update = 'amount_exceeds_available'; w.failOnce = true; await pg.click('#ef [data-ok]'); await pg.waitForSelector('#ef-err:not([hidden])');
      ok(/passa do rendimento disponível/.test(await txt(pg, '#ef-err')) && await pg.locator('.drawer').count() === 1, 'edição de juros: erro do servidor na caixa, painel aberto');
      w.fail = {}; w.failOnce = false;
      await pg.click('#ef [data-ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'));
      const up = lastCall(w, 'partner_interest_update');
      ok(up && up.args.p.id === 'j2' && up.args.p.amount === 900 && up.args.p.date === D(8), 'edição de juros: partner_interest_update com id, valor e data');
      ok(/Pagamento de juros salvo/.test(await txt(pg, '#toast-root')), 'edição de juros: toast');
      // excluir com confirmação
      await pg.locator('table.deb tbody tr', { hasText: '1.200,50' }).locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      const before = w.calls.filter((c) => c.fn === 'partner_redemption_delete').length;
      await pg.click('.drawer [data-act=del]'); await pg.waitForSelector('#modal-root .modal:has-text("Excluir pagamento de juros")');
      ok(/O rendimento volta a contar da data do pagamento anterior/.test(await txt(pg, '#modal-root')) && w.calls.filter((c) => c.fn === 'partner_redemption_delete').length === before, 'excluir juros: confirmação com o texto específico, nada gravado ainda');
      if (SHOTS) await shot(pg, 'excluir-juros-confirmacao', width);
      await pg.click('#modal-root [data-act=cancel]'); await pg.waitForTimeout(200);
      ok(w.calls.filter((c) => c.fn === 'partner_redemption_delete').length === before, 'excluir juros: Cancelar não grava');
      await pg.locator('table.deb tbody tr', { hasText: '1.200,50' }).locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      await pg.click('.drawer [data-act=del]'); await pg.waitForSelector('#modal-root .modal:has-text("Excluir pagamento de juros")'); await pg.click('#modal-root [data-act=ok]');
      await pg.waitForSelector('#toast-root .toast', { timeout: 5000 }); await pg.waitForTimeout(200);
      ok(lastCall(w, 'partner_redemption_delete').args.p_id === 'j2' && /Pagamento de juros excluído/.test(await txt(pg, '#toast-root')), 'excluir juros: partner_redemption_delete e toast');

      // ---------- juros que NÃO é o último (j1) e resgate com juros depois (r1)
      await pg.locator('table.deb tbody tr', { hasText: '3.000,00' }).first().locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      ok(/Este não é o último movimento desta posição/.test(await txt(pg, '#rd-lock')) && await pg.locator('.drawer [data-act=edit]').isDisabled() && await pg.locator('.drawer [data-act=del]').isDisabled(), 'juros que não é o último: explica por quê e desabilita Editar/Excluir');
      ok(/Por integralização/.test(await txt(pg, '#rd')) && await pg.locator('#rd table tbody tr').count() === 2, 'detalhe de juros: tabela por integralização');
      if (SHOTS) await shot(pg, 'detalhe-juros-bloqueado', width);
      await pg.waitForTimeout(450); ok((await overflow(pg, '.drawer')).length === 0, 'detalhe de juros: sem corte' + (await overflow(pg, '.drawer')).join(', '));
      await pg.keyboard.press('Escape');
      await pg.locator('table.deb tbody tr', { hasText: '10.954,10' }).locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      ok(/Há pagamento de juros depois deste resgate/.test(await txt(pg, '#rd-lock')) && await pg.locator('.drawer [data-act=bol]').count() === 1 && await pg.locator('.drawer [data-act=bol]').isEnabled(), 'resgate com juros depois: bloqueia editar/excluir com motivo; Boletim segue disponível');
      await pg.keyboard.press('Escape');
      await pg.locator('table.deb tbody tr', { hasText: '1.234.500,00' }).locator('[data-rv]').click(); await pg.waitForSelector('.drawer');
      ok(await pg.locator('#rd-lock').count() === 0 && await pg.locator('.drawer [data-act=edit]').isEnabled() && /Debêntures|debêntures/.test(await txt(pg, '#rd')) && /resgate de/.test(await txt(pg, '.drawer .modal-head')), 'resgate comum sem juros: nada muda (edita, exclui, boletim)');
      await pg.click('.drawer [data-act=edit]'); ok(await pg.locator('#ef [name=qty]').count() === 1, 'edição de resgate comum: continua por quantidade e data');
      await pg.keyboard.press('Escape');

    }
    ok(errs.length === 0, 'lista/detalhe: sem erro de JS nem violação de CSP' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }

  // ---- portal do investidor (link pessoal)
  for (const width of [320, 768, 1280]) {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, width, w);
    await pg.goto(originA + '/investidor.html#tok'); await pg.waitForSelector('table'); await pg.waitForTimeout(300);
    const t = (await pg.textContent('body')).replace(/ /g, ' ');
    const trs = await pg.locator('table').last().locator('tbody tr').allTextContents();
    ok(/Resgates e pagamentos de juros/.test(t) && trs.length === 2 && /Pagamento de juros/.test(trs[1]) && !/Pagamento de juros.*\b0\b/.test(trs[1].replace(/R\$[^R]*/g, '')) && /—/.test(trs[1]) && /Resgate/.test(trs[0]), `portal ${width}px: juros aparece como "Pagamento de juros" com Qtd "—", resgate segue como Resgate`);
    ok(!(await hscroll(pg)), `portal ${width}px: sem rolagem horizontal da página` + (await hscroll(pg) ? ' ' + JSON.stringify(await overflow(pg, 'body')) + ' sw=' + await pg.evaluate(() => document.documentElement.scrollWidth) : ''));
    if (SHOTS && width !== 320) await pg.screenshot({ path: path.join(SHOTS, `portal-${width}.png`), fullPage: true });
    ok(errs.length === 0, `portal ${width}px: sem erro de JS/CSP` + errs.join(';'));
    await ctx.close();
  }

  await browser.close(); srvA.close(); srvB.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
