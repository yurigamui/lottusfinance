#!/usr/bin/env node
// Série › Contabilidade e Contabilidade › Eventos (tipo Apropriação) no navegador, com o Supabase SIMULADO (nada toca a produção).
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/serie-ui.cjs [--shots <pasta>]
// Servidor simulado = as regras do servidor reescritas à mão (freq x prazo, pontos, listas): o comportamento REAL do banco é testado em serie-run.sh.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = '/home/user/lottusfinance/apps/partners';
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const shotsIdx = process.argv.indexOf('--shots'); const SHOTS = shotsIdx > 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const srv = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(fs.readFileSync(p));
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const FREQS = ['daily', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'maturity', 'manual'];
const MIN = { daily: 1, biweekly: 15, monthly: 28, quarterly: 90, semiannual: 180, annual: 365 };

function newWorld(opts = {}) {
  const w = { calls: [], failGet: !!opts.failGet,
    events: [ { id: 'e-rec', name: 'Recebimento de debêntures · conta de captação', kind: 'recebimento', active: true, has_bank: true, lines: [] }, { id: 'e-apr', name: 'Apropriação de valorização', kind: 'apropriacao', active: true, has_bank: false, lines: [] }, { id: 'e-pag', name: 'Pagamento', kind: 'pagamento', active: true, has_bank: true, lines: [] } ],
    series: [
      { id: 's1', kind: 'debenture', emission: '1ª', series: 'Única', description: 'Captação capital de giro 2026 com um nome bem comprido para testar quebra de linha na célula', operations: 3, status: 'open', indexer: 'cdi_plus', rate: 4, rate_unit: 'aa', maturity: '2028-12-31', issue_date: '2024-01-01', current_pu: 1234.56, total_amount: 5000000, unit_price: 1000, allocated: 1200000, integralized: 900000, interest_payment: 'maturity', created_at: '2024-01-01T00:00:00Z', early_redemption: false, grace_days: 0, species: 'quirografaria', convertible: false },
      { id: 's2', kind: 'debenture', emission: '2ª', series: '3', description: '', operations: 0, status: 'open', indexer: 'pre', rate: 15, rate_unit: 'aa', maturity: null, issue_date: null, current_pu: 1000, total_amount: 100000, unit_price: 1000, allocated: 0, integralized: 0, interest_payment: 'maturity', created_at: '2026-06-01T00:00:00Z' },
      { id: 's3', kind: 'fidc_quota', emission: '3ª', series: 'Única', description: '', operations: 1, status: 'open', indexer: 'manual', rate: 0, rate_unit: 'aa', maturity: null, issue_date: null, current_pu: 1000, total_amount: 100000, unit_price: 1000, allocated: 0, integralized: 0, interest_payment: 'maturity', created_at: '2026-06-01T00:00:00Z' },
    ],
    acct: { s1: { int: null, val: null, freq: 'monthly', points: [] }, s2: { int: 'e-rec', val: 'e-apr', freq: 'quarterly', points: [] } } };
  return w;
}
function rpcReply(w, fn, a) {
  const S = (id) => w.series.find((s) => s.id === id);
  switch (fn) {
    case 'partner_me': return { funder: { id: 'f1', legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, routing: true };
    case 'partner_operations': return [];
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, members: [] };
    case 'partner_series_list': return w.series;
    case 'partner_series_offers': return [];
    case 'partner_series_acct_list': if (w.noList) throw new Error('function not found'); return w.series.filter((s) => s.kind === 'debenture').map((s) => ({ series_id: s.id, valuation_freq: (w.acct[s.id] || { freq: 'monthly' }).freq, integralization_event: (w.acct[s.id] || {}).int ? 'x' : null, valuation_event: (w.acct[s.id] || {}).val ? 'y' : null }));
    case 'partner_series_acct_get': {
      if (w.failGet) throw new Error('Could not find the function public.partner_series_acct_get in the schema cache');
      const s = S(a.p_series), c = w.acct[s.id] || { int: null, val: null, freq: 'monthly', points: [] };
      const start = s.issue_date || s.created_at.slice(0, 10);
      return { series_id: s.id, kind: s.kind, supported: s.kind === 'debenture', valuation_freq: c.freq, integralization_event_id: c.int, valuation_event_id: c.val, start, maturity: s.maturity,
        integralization_events: w.events.filter((e) => e.kind === 'recebimento' && e.has_bank).map((e) => ({ id: e.id, name: e.name, inactive: false })), valuation_events: w.events.filter((e) => e.kind === 'apropriacao').map((e) => ({ id: e.id, name: e.name, inactive: false })), points: c.points.slice().sort() };
    }
    case 'partner_series_acct_save': {
      const s = S(a.p_series), c = w.acct[s.id] || (w.acct[s.id] = { int: null, val: null, freq: 'monthly', points: [] });
      const fq = a.p.valuation_freq; if (fq !== 'manual' && !(fq === 'maturity' ? !!s.maturity : (!s.maturity || (Date.parse(s.maturity) - Date.parse(s.issue_date || s.created_at.slice(0, 10))) / 864e5 >= MIN[fq]))) throw new Error('freq_out_of_term');
      c.int = a.p.integralization_event_id; c.val = a.p.valuation_event_id; c.freq = fq; return { ok: true, synced: !w.unsynced };
    }
    case 'partner_series_acct_point_add': { const c = w.acct[a.p_series] || (w.acct[a.p_series] = { int: null, val: null, freq: 'monthly', points: [] }); if (a.p_date > '2026-12-07') throw new Error('date_in_future'); if (!c.points.includes(a.p_date)) c.points.push(a.p_date); return { ok: true, synced: true, points: c.points.slice().sort() }; }
    case 'partner_series_acct_point_remove': { const c = w.acct[a.p_series]; c.points = c.points.filter((d) => d !== a.p_date); return { ok: true, synced: true, points: c.points.slice().sort() }; }
    case 'partner_series_save': { if (!a.p.id) { const id = 'new1'; w.series.push({ ...a.p, id, operations: 0, status: 'open', current_pu: a.p.unit_price, allocated: 0, integralized: 0, created_at: '2026-12-07T00:00:00Z' }); return { id }; } Object.assign(S(a.p.id), a.p); return { id: a.p.id }; }
    case 'partner_series_offer': return { ok: true };
    case 'partner_acct_events': return w.events;
    case 'partner_acct_chart': return { accounts: [ { id: 'a1', code: '1.1.01', name: 'Banco Exemplo', kind: 'analitica', nature: 'D', active: true, system_key: 'banco', bank_account_id: 'b1' }, { id: 'a2', code: '3.1.01', name: 'Conta A', kind: 'analitica', nature: 'D', active: true }, { id: 'a3', code: '3.1.02', name: 'Conta B', kind: 'analitica', nature: 'C', active: true } ] };
    case 'partner_acct_event_save': { w.lastEvent = a.p; w.events.push({ id: 'e-new', name: a.p.name, kind: a.p.kind, active: true, has_bank: a.p.lines.some((l) => !l.account_id), lines: a.p.lines.map((l) => ({ ...l, account: 'Conta' })) }); return { id: 'e-new' }; }
    default: return [];
  }
}
async function setup(browser, width, w) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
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
      try { const out = rpcReply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001' }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
// largura da gaveta e do conteúdo: nada passa da borda do viewport
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; let p = el.parentElement, clip = false; while (p && !p.matches(s)) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') { clip = true; break; } p = p.parentElement; } if (!clip && (b.right > vw + 1 || b.left < -1)) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); }, sel);
const smallTargets = (pg, root) => pg.evaluate((r) => [...document.querySelectorAll(r + ' button, ' + r + ' a, ' + r + ' select.input, ' + r + ' input.input')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().height < 43.5 && !e.closest('[hidden]')).map((e) => (e.id || e.name || e.textContent.trim().slice(0, 20)) + ':' + Math.round(e.getBoundingClientRect().height)), root);

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  for (const width of [768, 1024, 1280, 1920])   // abaixo de 768 px o app mostra só o aviso "use o computador" (outro lote), então 320/390 não se aplicam mais
   {
    console.log(`\n== largura ${width}px`);
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, width, w);
    await pg.goto(origin + '/#/debentures/series'); await pg.waitForSelector('table.deb tbody tr', { state: 'attached', timeout: 8000 }); await pg.waitForTimeout(500);
    if (process.env.DBGUI) console.log(await pg.evaluate(() => { const r = document.querySelector('table.deb tbody tr'); const b = r.getBoundingClientRect(); return JSON.stringify([b.width, b.height, getComputedStyle(r).display, getComputedStyle(r).visibility, getComputedStyle(r).opacity, getComputedStyle(r.closest('table')).display, r.closest('table').getBoundingClientRect().height, r.parentElement.getAttribute('class')]); }));
    const cellOf = (r) => pg.textContent(`table.deb tbody tr:nth-child(${r}) td:nth-child(7)`);
    ok(/^Valorização mensal\s*Valorizar/.test((await cellOf(1)).trim()), 'tabela: legenda "Valorização mensal" na coluna de ações, ao lado do botão Valorizar');
    ok(await pg.locator('table.deb thead th').count() === 7, 'tabela: nenhuma coluna nova (7 colunas)');
    ok(/Valorização trimestral · evento próprio/.test(await cellOf(2)), 'tabela: série com evento mostra "evento próprio"');
    ok(!/Valorização/.test(await cellOf(3)), 'tabela: cota de FIDC sem legenda');
    ok(!(await hscroll(pg)), 'tabela: sem rolagem horizontal da página');
    // legenda: nenhuma palavra quebrada no meio, no máximo 3 linhas, linha da tabela sem altura excessiva
    const cellFit = await pg.evaluate(() => {
      const bad = [];
      document.querySelectorAll('[data-acct-tag]').forEach((el) => {
        const cs = getComputedStyle(el), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.35, w = el.clientWidth;
        const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + cs.font; document.body.appendChild(probe);
        el.textContent.split(/\s+/).filter(Boolean).forEach((wd) => { probe.textContent = wd; if (probe.getBoundingClientRect().width > w + 1) bad.push(`palavra "${wd}" ${Math.round(probe.getBoundingClientRect().width)}>${w}`); });
        probe.remove();
        const lines = Math.round(el.getBoundingClientRect().height / lh); if (lines > 3) bad.push(`${lines} linhas`);
        const rh = el.closest('tr').getBoundingClientRect().height; if (rh > 140) bad.push(`linha com ${Math.round(rh)} px`);
        if (el.scrollWidth > el.clientWidth + 1) bad.push('texto cortado');
      });
      return bad;
    });
    ok(cellFit.length === 0, 'tabela: legenda sem palavra quebrada no meio, até 3 linhas e linha de até 140 px' + (cellFit.length ? ' ' + cellFit.join('; ') : ''));
    const tagFit = await pg.evaluate(() => [...document.querySelectorAll('[data-acct-tag]')].every((el) => { const td = el.closest('td').getBoundingClientRect(), b = el.getBoundingClientRect(); return el.scrollWidth <= el.clientWidth + 1 && b.right <= td.right + 1 && b.height > 0; }));
    const cols = await pg.evaluate(() => [...document.querySelectorAll('table.deb thead th')].map((th) => Math.round(th.getBoundingClientRect().width)));
    console.log('   larguras das colunas:', cols.join(' / '));
    const BASE = { 768: [39, 50, 50], 1024: [106, 137, 137], 1280: [108, 139, 139], 1920: [108, 139, 139] }[width];   // largura de P.U./Emitido/Alocado antes da legenda
    ok(BASE.every((b, i) => cols[3 + i] >= b - 1), `tabela: colunas de valor não ficaram mais estreitas que antes (${cols.slice(3, 6).join('/')} >= ${BASE.join('/')})`);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `serie-tabela-${width}.png`), fullPage: true });
    // editar série 1
    await pg.click('[data-edit=s1]'); await pg.waitForSelector('#acct-body #ac-freq');
    ok(await pg.locator('#ac-freq option').count() === 8, 'form: 8 periodicidades');
    ok(await pg.inputValue('#ac-freq') === 'monthly', 'form: padrão Mensal');
    ok((await pg.locator('#ac-freq option:disabled').count()) === 0, 'form: série 2024-2028, nenhuma opção desabilitada');
    { const t = await pg.textContent('#acct-sec'); ok(!/Sem evento: usa a regra/.test(t) && !/reescreve os lançamentos/.test(t) && !/No último dia de cada mês/.test(t) && !/Indisponíveis para o prazo/.test(t) && !/Eventos do tipo/.test(t) && /Na desvalorização, as mesmas linhas valem com débito e crédito invertidos\./.test(t), 'B: textos removidos, valorização começa em Na desvalorização'); console.log('   TEXTO:', t.replace(/\s+/g,' ').slice(0,500)); }
    ok(await pg.locator('#ac-int option').count() === 2 && await pg.locator('#ac-val option').count() === 2, 'form: selects só com eventos do tipo certo (Sem evento + 1)');
    ok(await pg.locator('label[for=ac-int], label[for=ac-val], label[for=ac-freq]').count() === 3, 'form: rótulos visíveis ligados aos campos');
    ok(!(await hscroll(pg)), 'form: sem rolagem horizontal');
    await pg.waitForTimeout(700); const ov = await overflow(pg, '.drawer'); ok(ov.length === 0, 'form: nada passa da borda' + (ov.length ? ' ' + ov.join(', ') : ''));
    const sm = await smallTargets(pg, '#acct-sec'); ok(sm.length === 0, 'form: alvos de toque >= 44 px' + (sm.length ? ' ' + sm.join(', ') : ''));
    if (SHOTS) { await pg.locator('#acct-sec').scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(SHOTS, `serie-contabilidade-${width}.png`) }); }
    // prazo curto: mensal em diante desabilitadas e erro ao salvar
    await pg.fill('[name=issue_date]', '01/12/2026'); await pg.fill('[name=maturity]', '20/12/2026');
    ok(await pg.locator('#ac-freq option:disabled').count() === 4 && /indisponível/.test(await pg.textContent('#ac-freq option[value=monthly]')), 'prazo de 19 dias: mensal, trimestral, semestral e anual desabilitadas com dica');
    ok(!(await pg.locator('#ac-fh').count()) && !/Indisponíveis para o prazo/.test(await pg.textContent('#acct-sec')), 'B: sem dica de periodicidade'); ok((await pg.locator('#ac-freq option:disabled').evaluateAll(o=>o.every(x=>/\(indisponível\)/.test(x.textContent)))), 'B: desabilitadas marcadas (indisponível)');
    ok(/Mensal não cabe no prazo desta série/.test(await pg.textContent('#acct-sec')), 'erro ao lado do campo (mensal já escolhida)');
    await pg.click('[data-act=ok]'); ok(/não cabe no prazo/.test(await pg.textContent('#sf-err')) && !w.calls.some((c) => c.fn === 'partner_series_save'), 'salvar bloqueado antes de chamar o servidor');
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `serie-prazo-curto-${width}.png`) });
    await pg.selectOption('#ac-freq', 'biweekly');
    // evento e salvar
    await pg.evaluate(() => { const s = document.querySelector('#ac-int'); s.value = 'e-rec'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'), null, { timeout: 5000 });
    const sv = w.calls.find((c) => c.fn === 'partner_series_acct_save');
    ok(sv && sv.args.p_series === 's1' && sv.args.p.valuation_freq === 'biweekly' && sv.args.p.integralization_event_id === 'e-rec' && sv.args.p.valuation_event_id === null, 'salvar: partner_series_acct_save com freq, eventos e a série certa');
    // manual: datas
    await pg.waitForSelector('table.deb'); await pg.click('[data-edit=s1]'); await pg.waitForSelector('#ac-freq');
    ok(await pg.inputValue('#ac-freq') === 'biweekly', 'reabrir: periodicidade salva volta no campo');
    await pg.selectOption('#ac-freq', 'manual');
    ok(await pg.locator('#ac-man').isVisible() && /Nenhuma data cadastrada/.test(await pg.textContent('#ac-man')), 'manual: estado vazio com orientação');
    await pg.fill('#ac-pdate', '08/12/2026'); await pg.click('#ac-padd'); ok(/até hoje/.test(await pg.textContent('#ac-man')), 'manual: data futura recusada na tela');
    await pg.fill('#ac-pdate', '30/06/2026'); await pg.click('#ac-padd'); await pg.waitForSelector('.acct-pts li');
    await pg.fill('#ac-pdate', '31/03/2026'); await pg.click('#ac-padd'); await pg.waitForFunction(() => document.querySelectorAll('.acct-pts li').length === 2);
    ok((await pg.locator('.acct-pts li').allTextContents()).join('|').includes('31/03/2026') && w.acct.s1.points.slice().sort().join() === '2026-03-31,2026-06-30', 'manual: datas adicionadas (ordenadas)');
    const sm2 = await smallTargets(pg, '#acct-sec'); ok(sm2.length === 0, 'manual: alvos de toque >= 44 px' + (sm2.length ? ' ' + sm2.join(', ') : ''));
    ok(!(await hscroll(pg)) && (await overflow(pg, '.drawer')).length === 0, 'manual: sem corte nem rolagem horizontal');
    if (SHOTS) { await pg.locator('#acct-sec').scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(SHOTS, `serie-manual-${width}.png`) }); }
    await pg.click('[data-ptdel="2026-03-31"]'); await pg.waitForFunction(() => document.querySelectorAll('.acct-pts li').length === 1); ok(w.acct.s1.points.join() === '2026-06-30', 'manual: data removida');
    await pg.click('[data-act=cancel]');
    // cota de FIDC: seção escondida; série sem vencimento
    await pg.click('[data-edit=s3]'); await pg.waitForSelector('#sf'); ok(!(await pg.locator('#acct-sec').isVisible()), 'cota de FIDC: seção Contabilidade escondida'); await pg.click('[data-act=cancel]');
    await pg.click('[data-edit=s2]'); await pg.waitForSelector('#ac-freq');
    ok((await pg.locator('#ac-freq option:disabled').allTextContents()).join().includes('No vencimento'), 'sem vencimento: só "No vencimento" desabilitada');
    ok(await pg.inputValue('#ac-freq') === 'quarterly' && await pg.inputValue('#ac-int') === 'e-rec' && await pg.inputValue('#ac-val') === 'e-apr', 'edição: valores salvos carregam nos campos');
    await pg.click('[data-act=cancel]');
    // nova série: usa partner_acct_events; trocar para cota esconde
    await pg.click('#new'); await pg.waitForSelector('#ac-freq');
    ok(await pg.locator('#ac-int option').count() === 2, 'nova série: eventos vindos de partner_acct_events (só recebimento com Banco)');
    await pg.fill('[name=total_amount]', '1.000,00'); await pg.fill('[name=rate]', '5,00'); await pg.selectOption('#ac-freq', 'daily');
    await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'), null, { timeout: 5000 });
    ok(w.calls.some((c) => c.fn === 'partner_series_acct_save' && c.args.p_series === 'new1' && c.args.p.valuation_freq === 'daily'), 'nova série: salva a contabilidade com o id criado');
    // erro ao carregar: a série ainda pode ser salva
    const w2 = newWorld({ failGet: true }); const c2 = await setup(browser, width, w2);
    await c2.pg.goto(origin + '/#/debentures/series'); await c2.pg.waitForSelector('[data-edit=s1]'); await c2.pg.click('[data-edit=s1]'); await c2.pg.waitForSelector('#ac-retry');
    ok(/Não foi possível carregar as opções de contabilidade/.test(await c2.pg.textContent('#acct-sec')) && /salvar a série sem elas/.test(await c2.pg.textContent('#acct-sec')), 'erro de carregamento: mensagem com saída (salvar sem elas) e botão Tentar de novo');
    w2.failGet = false; await c2.pg.click('#ac-retry'); await c2.pg.waitForSelector('#ac-freq'); ok(true, 'tentar de novo recupera');
    w2.failGet = true; await c2.pg.click('[data-act=cancel]'); await c2.pg.click('[data-edit=s1]'); await c2.pg.waitForSelector('#ac-retry');
    await c2.pg.click('[data-act=ok]'); await c2.pg.waitForFunction(() => !document.querySelector('.drawer'), null, { timeout: 5000 });
    ok(w2.calls.some((c) => c.fn === 'partner_series_save') && !w2.calls.some((c) => c.fn === 'partner_series_acct_save'), 'erro de carregamento: salvar a série funciona sem chamar a contabilidade');
    if (SHOTS) { await c2.pg.click('[data-edit=s1]'); await c2.pg.waitForSelector('#ac-retry'); await c2.pg.locator('#acct-sec').scrollIntoViewIfNeeded(); await c2.pg.screenshot({ path: path.join(SHOTS, `serie-erro-${width}.png`) }); }
    ok(c2.errs.length === 0, 'erro de carregamento: sem erro de JS/CSP' + c2.errs.join(';')); await c2.ctx.close();
    // Contabilidade › Eventos: tipo Apropriação
    await pg.goto(origin + '/#/config/contabilidade/eventos'); await pg.waitForSelector('#newev', { timeout: 8000 });
    await pg.click('#newev'); await pg.waitForSelector('#ef');
    ok(await pg.locator('[data-seg=kind] button').count() === 3 && /Apropriação/.test(await pg.textContent('[data-seg=kind]')), 'eventos: Tipo tem Apropriação');
    ok(await pg.locator('#ln select[data-k=account_id] option:first-child').first().textContent() === 'Banco', 'eventos: Pagamento mantém a opção Banco');
    await pg.click('[data-seg=kind] [data-v=apropriacao]');
    ok(!(await pg.locator('#ln select[data-k=account_id]').first().innerHTML()).includes('>Banco<') && /Usado na valorização das debêntures/.test(await pg.textContent('#ek')), 'eventos: Apropriação sem opção Banco e com explicação');
    await pg.fill('[name=name]', 'Apropriação teste'); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('#ef'), null, { timeout: 5000 });
    ok(w.lastEvent && w.lastEvent.kind === 'apropriacao' && w.lastEvent.lines.every((l) => l.account_id), 'eventos: salva kind apropriacao sem linha Banco');
    ok(/Apropriação/.test(await pg.textContent('table')), 'eventos: lista mostra o Tipo Apropriação');
    ok(!(await hscroll(pg)), 'eventos: sem rolagem horizontal');
    ok(errs.length === 0, 'sem erro de JS nem violação de CSP' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
