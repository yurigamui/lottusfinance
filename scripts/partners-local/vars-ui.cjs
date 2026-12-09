#!/usr/bin/env node
// Configurações › Modelos › Contratos: campo "Inserir variável" (combobox), botões novos da barra e leitura somente leitura,
// no navegador, com o Supabase SIMULADO (nada toca a produção). Larguras 768, 1024, 1280 e 1920.
// Uso: NODE_PATH=/opt/node-tools/node_modules node scripts/partners-local/vars-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../apps/partners');
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const si = process.argv.indexOf('--shots'); const SHOTS = si > 0 ? path.resolve(process.argv[si + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const srv = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(fs.readFileSync(p));
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const TPL = [
  { kind: 'contrato_mae', title: 'Contrato-mãe de cessão', version: 3, body: 'Primeira linha do contrato.\nSegunda linha com texto.\nTerceira linha.' },
  { kind: 'termo_cessao', title: 'Termo de cessão', version: 2, body: '%%fmt1%%\n# **Termo** de cessão\nCedente: {{cedente_razao}}\n::centro:: *texto* __sub__' },
  { kind: 'boletim_resgate', title: 'Boletim de resgate', version: 1, body: 'Boletim {{investidor_nome}}' },
];
function reply(w, fn, a) {
  switch (fn) {
    case 'partner_me': return { funder: { id: 'f1', legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: w.admin ? 'admin' : 'viewer', is_admin: w.admin, can_sign: w.admin, routing: true };
    case 'partner_settings': return { me: { is_admin: w.admin, can_sign: w.admin }, funder: {}, members: [] };
    case 'partner_templates_list': return TPL;
    case 'partner_template_preview': return String(a.p_body || '').replace(/\{\{([a-z_]+)\}\}/g, 'Exemplo');
    case 'partner_template_save': w.saved = a; return { ok: true };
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
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply(w, m[1], body) ?? null) });
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; let p = el.parentElement, clip = false; while (p && !p.matches(s)) { const o = getComputedStyle(p).overflowX; if (o !== 'visible') { clip = true; break; } p = p.parentElement; } if (!clip && (b.right > vw + 1 || b.left < -1)) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); }, sel);
// o texto de uma opção/botão nunca é cortado dentro da sua caixa
const clipped = (pg, sel) => pg.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 24)), sel);

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  const openEditor = async (pg, kind) => { await pg.goto(origin + '/#/config/modelos/contratos'); await pg.waitForSelector('.tpl-btn', { timeout: 8000 }); await pg.click(`[data-k=${kind}]`); await pg.waitForSelector('#tf'); };
  for (const width of [768, 1024, 1280, 1920]) {
    console.log(`\n== largura ${width}px`);
    const w = { calls: [], admin: true }; const { ctx, pg, errs } = await setup(browser, width, w);
    await openEditor(pg, 'contrato_mae');
    const ta = pg.locator('textarea[name=body]'), inp = pg.locator('#vp-in'), val = () => ta.inputValue();
    const orig = TPL[0].body;
    ok(await pg.locator('.chip').count() === 0 && await pg.locator('[data-var]').count() === 0, 'chips removidos');
    ok(await inp.getAttribute('role') === 'combobox' && await inp.getAttribute('aria-expanded') === 'false' && await inp.getAttribute('aria-controls') === 'vp-list' && /Inserir variável/.test(await pg.textContent('label[for=vp-in]')), 'combobox: role, aria-expanded=false, aria-controls e rótulo visível');
    ok(await pg.locator('#vp-list[role=listbox]').count() === 1 && await pg.locator('#vp-list').isHidden(), 'listbox fechada no começo');
    // busca: só variáveis do contrato-mãe
    await inp.click();
    ok(await inp.getAttribute('aria-expanded') === 'true' && await pg.locator('#vp-list [role=option]').count() === 11, 'clique abre a lista com as 11 variáveis do contrato-mãe (e só elas)');
    ok(await pg.locator('#vp-list [role=group]').count() >= 3, 'itens agrupados (role=group com título)');
    await inp.fill('');
    await inp.pressSequentially('CNPJ');
    const opts = await pg.locator('#vp-list [role=option]').allTextContents();
    ok(opts.length === 2 && opts.every((t) => /CNPJ/.test(t)), 'digitar "CNPJ" filtra (2 opções)' + ' ' + JSON.stringify(opts));
    ok(/^vp-o-/.test(await inp.getAttribute('aria-activedescendant')) && await pg.locator('#vp-list [aria-selected=true]').count() === 1, 'aria-activedescendant aponta a opção ativa');
    await inp.fill(''); await inp.pressSequentially('zzzz');
    ok(/Nenhuma variável encontrada/.test(await pg.textContent('#vp-list')) && await pg.locator('#vp-list [role=option]').count() === 0, 'sem resultado: "Nenhuma variável encontrada"');
    await inp.fill(''); await inp.pressSequentially('ces');
    ok((await pg.locator('#vp-list [role=option]').allTextContents()).some((t) => /cessionária/i.test(t)), '"ces" encontra Cessionária');
    await inp.fill(''); await inp.pressSequentially('foro');
    ok(await pg.locator('#vp-list [role=option]').count() === 1, '"foro" -> 1 opção');
    // variável que não existe para a finalidade não aparece
    await inp.fill(''); await inp.pressSequentially('tabela');
    ok(await pg.locator('#vp-list [role=option]').count() === 0, 'variável do termo (tabela_pagamentos) não aparece no contrato-mãe');
    // inserir no cursor com Enter, foco volta, Ctrl+Z desfaz só isso
    await ta.focus(); await ta.evaluate((e) => e.setSelectionRange(10, 10));
    await inp.focus(); await inp.fill(''); await inp.pressSequentially('cedente cnpj'); await pg.keyboard.press('Enter');
    ok((await val()) === orig.slice(0, 10) + '{{cedente_cnpj}}' + orig.slice(10), 'Enter insere {{cedente_cnpj}} exatamente no cursor');
    ok(await pg.evaluate(() => document.activeElement.name === 'body') && await pg.locator('#vp-list').isHidden() && (await inp.inputValue()) === '', 'foco volta à textarea, lista fecha, campo limpo');
    ok(await ta.evaluate((e) => e.selectionStart === 26 && e.selectionEnd === 26), 'cursor logo depois da variável');
    await pg.keyboard.press('Control+z'); ok((await val()) === orig, 'Ctrl+Z desfaz a inserção');
    await pg.keyboard.press('Control+Shift+z'); ok((await val()).includes('{{cedente_cnpj}}'), 'Ctrl+Shift+Z refaz');
    await pg.keyboard.press('Control+z');
    // seleção é substituída
    await ta.evaluate((e) => e.setSelectionRange(0, 7)); await inp.focus(); await inp.pressSequentially('data de hoje'); await pg.keyboard.press('Enter');
    ok((await val()) === '{{data_extenso}}' + orig.slice(7), 'texto selecionado é substituído pela variável');
    await pg.keyboard.press('Control+z'); ok((await val()) === orig, 'Ctrl+Z restaura o trecho selecionado');
    // teclado: setas, Home/End do campo, Esc
    await inp.focus(); await inp.fill(''); await inp.pressSequentially('v'); // abre
    const n = await pg.locator('#vp-list [role=option]').count(); const first = await inp.getAttribute('aria-activedescendant');
    await pg.keyboard.press('ArrowDown'); const second = await inp.getAttribute('aria-activedescendant');
    ok(n >= 2 && first !== second, 'ArrowDown move a opção ativa');
    await pg.keyboard.press('ArrowUp'); ok(await inp.getAttribute('aria-activedescendant') === first, 'ArrowUp volta');
    await pg.keyboard.press('ArrowUp'); ok(await inp.getAttribute('aria-activedescendant') !== first, 'ArrowUp na primeira dá a volta para a última');
    await pg.keyboard.press('Escape');
    ok(await pg.locator('#vp-list').isHidden() && await inp.getAttribute('aria-expanded') === 'false' && await pg.evaluate(() => document.activeElement.name === 'body') && await pg.locator('#tf').count() === 1, 'Esc fecha a lista, devolve o foco à textarea e NÃO fecha o editor');
    await inp.focus(); await pg.keyboard.press('ArrowDown'); ok(await inp.getAttribute('aria-expanded') === 'true', 'ArrowDown com a lista fechada abre');
    await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); ok((await val()).length > orig.length && /\{\{[a-z_]+\}\}/.test(await val()), 'seta + Enter insere a opção escolhida');
    await pg.keyboard.press('Control+z'); ok((await val()) === orig, 'Ctrl+Z volta ao original');
    // clique do mouse
    await ta.evaluate((e) => e.setSelectionRange(orig.length, orig.length)); await inp.click(); await inp.pressSequentially('foro');
    await pg.locator('#vp-list [role=option]').first().click();
    ok((await val()) === orig + '{{foro}}' && await pg.evaluate(() => document.activeElement.name === 'body'), 'clique insere no cursor e devolve o foco');
    await pg.keyboard.press('Control+z');
    // Tab fecha
    await inp.focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Tab'); ok(await pg.locator('#vp-list').isHidden(), 'Tab fecha a lista');
    // layout com a lista aberta
    await inp.click(); await inp.fill(''); await inp.pressSequentially('o');
    ok(!(await hscroll(pg)), 'sem rolagem horizontal da página (lista aberta)');
    await pg.waitForTimeout(600);
    const ov = await overflow(pg, '.drawer'); ok(ov.length === 0, 'nada passa da borda' + (ov.length ? ' ' + ov.join(', ') : ''));
    const small = await pg.evaluate(() => [...document.querySelectorAll('#vp-in, #vp-list [role=option], .dm-bar button')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => (e.id || e.textContent.trim().slice(0, 20)) + ':' + Math.round(e.getBoundingClientRect().height)));
    ok(small.length === 0, 'alvos >= 44 px (campo, opções e botões da barra)' + (small.length ? ' ' + small.join(', ') : ''));
    const cl = await clipped(pg, '#vp-list [role=option] span, #vp-list [role=option] small, .dm-bar button'); ok(cl.length === 0, 'textos de opções e botões sem corte' + (cl.length ? ' ' + cl.join(', ') : ''));
    const inView = await pg.evaluate(() => { const r = document.querySelector('#vp-list').getBoundingClientRect(), d = document.querySelector('.drawer').getBoundingClientRect(); return r.right <= d.right + 1 && r.left >= d.left - 1; });
    ok(inView, 'lista dentro da gaveta');
    if (SHOTS) { await pg.locator('#vp-in').scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(SHOTS, `variaveis-lista-${width}.png`) }); }
    await pg.keyboard.press('Escape');
    // barra: botões novos
    for (const [lbl, blk] of [['Quebra de página', '---'], ['Bloco de assinaturas', '[[assinaturas]]']]) {
      const b = pg.locator(`.dm-bar button[aria-label="${lbl}"]`); ok(await b.count() === 1 && !!(await b.getAttribute('title')), `botão "${lbl}" com aria-label e title`);
    }
    ok(await pg.locator('.dm-bar button[aria-label="Limpar formatação"]').count() === 1 && !!(await pg.locator('.dm-bar button[aria-label="Limpar formatação"]').getAttribute('title')), 'botão "Limpar formatação" com aria-label e title');
    await ta.evaluate((e) => e.setSelectionRange(5, 5));
    await pg.click('.dm-bar button[aria-label="Quebra de página"]');
    let t1 = await val(); ok(t1.startsWith('%%fmt1%%\n') && t1.split('\n').includes('---') && await pg.locator('#fmt-note').isVisible(), 'Quebra de página: marcador acrescentado, "---" em linha própria e aviso de formatação');
    await pg.keyboard.press('Control+z'); ok((await val()) === orig, 'Ctrl+Z desfaz a quebra de página (inclui o marcador)');
    await ta.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length)); await pg.click('.dm-bar button[aria-label="Bloco de assinaturas"]');
    t1 = await val(); ok(t1.split('\n').includes('[[assinaturas]]'), 'Bloco de assinaturas: "[[assinaturas]]" em linha própria');
    await pg.click('[data-fmt=b]'); await pg.keyboard.press('Control+z');
    await ta.evaluate((e) => { e.focus(); e.setSelectionRange(0, e.value.length); }); await pg.click('[data-fmt=b]');
    ok(/\*\*/.test(await val()), 'Negrito segue funcionando'); await pg.click('.dm-bar button[aria-label="Limpar formatação"]');
    ok(!/\*\*/.test(await val()) && (await val()).includes('[[assinaturas]]'), 'Limpar formatação remove o negrito e mantém o bloco de assinaturas');
    await pg.keyboard.press('Control+z'); ok(/\*\*/.test(await val()), 'Ctrl+Z desfaz o limpar');
    ok(!(await hscroll(pg)), 'barra: sem rolagem horizontal');
    if (SHOTS) { await pg.locator('.dm-bar').scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(SHOTS, `variaveis-barra-${width}.png`) }); }
    // Limpar em texto sem formatação: aviso, sem mudar o texto
    await openEditor(pg, 'contrato_mae'); await pg.click('.dm-bar button[aria-label="Limpar formatação"]');
    ok((await pg.locator('textarea[name=body]').inputValue()) === orig && /não tem formatação/.test(await pg.textContent('#toast-root, .toast, body')), 'Limpar em modelo sem formatação: aviso e texto intacto');
    // modelo de termo (cessão): variáveis do termo
    await openEditor(pg, 'termo_cessao'); await pg.locator('#vp-in').click();
    ok(await pg.locator('#vp-list [role=option]').count() === 52, 'termo de cessão lista as 52 variáveis do termo de operação');
    await pg.locator('#vp-in').fill(''); await pg.locator('#vp-in').pressSequentially('tabela'); ok(await pg.locator('#vp-list [role=option]').count() === 3, '"tabela" no termo: 3 variáveis');
    await pg.keyboard.press('Escape');
    // boletim: variáveis de boletim
    await openEditor(pg, 'boletim_resgate'); await pg.locator('#vp-in').click(); ok(await pg.locator('#vp-list [role=option]').count() === 13, 'boletim lista as 13 variáveis de boletim');
    // salvar continua mandando o texto
    await pg.locator('#vp-in').fill(''); await pg.locator('#vp-in').pressSequentially('investidor nome'); await pg.keyboard.press('Enter');
    await pg.click('[data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('#tf'), null, { timeout: 5000 });
    ok(w.calls.some((c) => c.fn === 'partner_template_save' && c.args.p_kind === 'boletim_resgate' && /Boletim\{\{investidor_nome\}\}|\{\{investidor_nome\}\}/.test(c.args.p_body)), 'salvar: partner_template_save recebe o texto com a variável inserida');
    ok(errs.length === 0, 'sem erro de JS nem violação de CSP' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
    await ctx.close();
  }
  // somente leitura: sem campo de variável nem barra
  {
    console.log('\n== somente leitura (1280px)');
    const w = { calls: [], admin: false }; const { ctx, pg, errs } = await setup(browser, 1280, w);
    await openEditor(pg, 'contrato_mae');
    ok(await pg.locator('#vp-in').count() === 0 && await pg.locator('.dm-bar').count() === 0 && await pg.locator('textarea[name=body][readonly]').count() === 1, 'sem campo "Inserir variável" nem barra; texto somente leitura');
    ok(await pg.locator('[data-act=ok]').count() === 0, 'sem botão Salvar'); ok(errs.length === 0, 'sem erro de JS/CSP');
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
