#!/usr/bin/env node
// Contabilidade (Partners), front: Movimentações com origem, editar/excluir só em manuais, seleção em lote, editar lançamento,
// catálogo de Regras de Lançamento (e fallback), no navegador com o Supabase SIMULADO (a migração 20261217100000 NÃO está aplicada).
// O servidor simulado é o CONTRATO das RPCs reescrito à mão; as regras reais do banco são testadas em contabil-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/contabil-ui.cjs [--shots <pasta>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = '/home/user/lottusfinance/apps/partners';
const SB = 'https://rowhslnnlzfbhmzbylbz.supabase.co';
const shotsIdx = process.argv.indexOf('--shots'); const SHOTS = shotsIdx > 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json' };
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy:\s*(.*)/)[1].replace(/;?\s*upgrade-insecure-requests/, '');
const serve = (narrow) => http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) p = path.join(ROOT, 'index.html');
  let body = fs.readFileSync(p);
  if (narrow && p.endsWith('styles.css')) body = Buffer.from(body.toString('utf8').replace('@media (max-width:767px){\n  #app,#modal-root,#toast-root{display:none!important}', '@media (max-width:0px){\n  #app,#modal-root,#toast-root{display:none!important}'));
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'content-security-policy': csp }); res.end(body);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ok  ' : '  FALHOU  ') + m); };
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const LINES = (a, b, v) => [{ account_id: a, code: a === 'a2' ? '3.1.01' : '1.1.01', name: a === 'a2' ? 'Conta A' : 'Banco Exemplo', debit: v, credit: 0 }, { account_id: b, code: b === 'a3' ? '3.1.02' : '1.1.01', name: b === 'a3' ? 'Conta B' : 'Banco Exemplo', debit: 0, credit: v }];
const entry = (n, o) => ({ key: 'e:' + uid(n), date: o.date || '2026-12-01', kind: o.kind || 'Lançamento', description: o.desc, amount: o.v, event_id: null, event: o.event || null, parties: [], lines: LINES('a2', 'a3', o.v), editable: !!o.editable, origin: o.origin, src: o.src || null, ref: o.ref || null });
const CATALOG = [
  ...['integralizacao', 'valorizacao', 'resgate', 'juros'].map((k, i) => ({ key: k, label: ['Integralização recebida', 'Valorização de debêntures', 'Resgate de debêntures', 'Pagamento de juros de debêntures'][i], base: 'valor', group: 'Debêntures', emitted: true, default: 'D Banco / C Debêntures' })),
  ...['operacao', 'comissao_operacao'].map((k) => ({ key: k, label: k === 'operacao' ? 'Operação paga ao cedente' : 'Comissão de originação (operação)', base: 'valor de face', group: 'Operações', matrix: k === 'operacao', emitted: true, default: 'D Direitos / C Banco' })),
  ...['pg_resgate', 'pg_juros', 'pg_avulso'].map((k) => ({ key: k, label: 'Tesouraria ' + k, base: 'valor pago', group: 'Tesouraria', emitted: true, default: 'D A pagar / C Banco' })),
  { key: 'tarifa_pagamento', label: 'Tarifa de pagamento (Pix/TED)', base: 'tarifa', group: 'Tesouraria', emitted: false, default: 'Não gera lançamento hoje', pending: 'Qual conta de despesa bancária? A tarifa entra por este lançamento ou pelo extrato?' },
  { key: 'estorno_operacao', label: 'Estorno de operação', base: 'valor de face', group: 'Operações', emitted: false, default: 'Não gera lançamento', pending: 'O estorno deve aparecer como lançamento de reversão?' },
  { key: 'recebimento_sacado', label: 'Recebimento de principal', base: 'valor da parcela', group: 'Operações', matrix: true, emitted: true, default: 'Sem evento: não lança' },
  { key: 'fatura_lottus', label: 'Fatura da Lottus ao fundo', base: 'valor da fatura', group: 'Tesouraria', emitted: false, default: 'Não gera lançamento hoje', pending: 'A fatura entra na contabilidade do fundo?' },
];
function newWorld(o = {}) {
  const w = { calls: [], fail: {}, canSign: o.canSign !== false, refuse: {}, rules: [{ scope: 'extrato', tx_type: 'tarifa_x', event_id: 'ev1' }, { scope: 'lottus', tx_type: 'operacao', event_id: 'ev1' }, { scope: 'lottus', tx_type: 'juros', event_id: 'ev1' }],
    entries: o.entries || [
      entry(1, { desc: 'Ajuste de caixa <b>x</b>', v: 100, editable: true, origin: 'manual', date: '2026-12-03' }),
      entry(2, { desc: 'Reclassificação de despesa', v: 250.5, editable: true, origin: 'manual', date: '2026-12-02' }),
      entry(3, { desc: 'Lançamento antigo', v: 10, editable: true, origin: 'manual', date: '2026-11-20' }),
      entry(4, { desc: 'Pagamento de comissão', v: 77, kind: 'Pagamento', editable: false, origin: 'auto', src: 'pay', ref: 'abcdef12-0000', date: '2026-12-04', event: 'Comissão' }),
      entry(5, { desc: 'Pix recebido', v: 500, editable: false, origin: 'bank', date: '2026-12-05' }),
    ] };
  return w;
}
function rpcReply(w, fn, a) {
  if (w.fail[fn]) { const code = w.fail[fn]; if (w.failOnce) delete w.fail[fn]; throw new Error(code); }
  switch (fn) {
    case 'partner_me': return { funder: { id: 'f1', legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo' }, name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: w.canSign, routing: true };
    case 'partner_settings': return { me: { is_admin: true, can_sign: w.canSign }, funder: {}, members: [] };
    case 'partner_acct_post': return w.missing ? { ok: true, missing: w.missing } : { ok: true, missing: [] };
    case 'partner_acct_entry_list': return w.entries;
    case 'partner_acct_chart': return { accounts: [{ id: 'a1', code: '1.1.01', name: 'Banco Exemplo', kind: 'analitica', nature: 'D', active: true }, { id: 'a2', code: '3.1.01', name: 'Conta A', kind: 'analitica', nature: 'D', active: true }, { id: 'a3', code: '3.1.02', name: 'Conta B', kind: 'analitica', nature: 'C', active: true }] };
    case 'partner_acct_entries_delete': {
      const refused = [], del = [];
      a.p_ids.forEach((id) => { if (w.refuse[id]) refused.push({ id, reason: w.refuse[id] }); else del.push(id); });
      w.entries = w.entries.filter((e) => !del.includes(e.key.slice(2)));
      return { ok: true, deleted: del.length, refused };
    }
    case 'partner_acct_entry_update': return { ok: true, id: a.p.id };
    case 'partner_acct_entry_save': return { ok: true };
    case 'partner_acct_events': return [{ id: 'ev1', name: 'Evento Um', kind: 'pagamento', active: true, lines: [] }];
    case 'partner_acct_rules': return { rules: w.rules };
    case 'partner_acct_rule_catalog': return CATALOG;
    case 'partner_acct_rules_save': return { ok: true };
    case 'partner_acct_rules_seed': return { ok: true, created: 3, kept: 1 };
    default: return [];
  }
}
async function setup(browser, width, w, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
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
      try { return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rpcReply(w, m[1], body) ?? null) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001' }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs };
}
const txt = (pg, sel) => pg.evaluate((s) => (document.querySelector(s) || {}).textContent || '', sel);
const calls = (w, fn) => w.calls.filter((c) => c.fn === fn);
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const openMov = async (pg, origin) => { await pg.goto(origin + '/#/tesouraria/movimentacoes'); await pg.waitForSelector('table.mov, #mv-retry, .empty', { timeout: 8000 }); await pg.waitForTimeout(150); };
const shot = async (pg, name, width) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true }); };

(async () => {
  const srvA = serve(false), srvB = serve(true);
  await new Promise((r) => srvA.listen(0, '127.0.0.1', r)); await new Promise((r) => srvB.listen(0, '127.0.0.1', r));
  const oA = 'http://127.0.0.1:' + srvA.address().port, oB = 'http://127.0.0.1:' + srvB.address().port;
  const browser = await chromium.launch();

  // ---------- funcional (1280)
  {
    console.log('\n== funcional 1280');
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await openMov(pg, oA);
    const body = await txt(pg, 'table.mov');
    ok(!/<th>Origem<\/th>/.test(await pg.content()) && !/gerado pelo sistema/.test(body), 'coluna Origem removida da tabela de movimentações');
    ok(await pg.locator('table.mov td[title*="não pode ser alterado aqui"]').count() >= 1 && await pg.locator('table.mov td[title*="extrato conciliado"]').count() >= 1, 'motivo do travamento aparece como dica (title) na descrição');
    ok(await pg.locator('[data-medit]').count() === 3 && await pg.locator('[data-mdel]').count() === 3 && await pg.locator('[data-msel]').count() === 3, 'Editar, Excluir e checkbox só nos 3 editáveis');
    const rowAuto = pg.locator('table.mov tbody tr', { hasText: 'Pagamento de comissão' });
    ok(await rowAuto.locator('button, input').count() === 0, 'linha automática: nenhum botão nem checkbox');
    ok(/Ajuste de caixa <b>x<\/b>/.test(await txt(pg, 'table.mov')) && await pg.locator('table.mov b', { hasText: 'x' }).count() === 0, 'descrição com HTML é escapada');
    if (SHOTS) await shot(pg, 'mov', 1280);

    // seleção
    ok(/Nenhum selecionado/.test(await txt(pg, '#mv-count')) && await pg.locator('#mv-bulk').isDisabled(), 'sem seleção: contador "Nenhum selecionado" e botão em lote desabilitado');
    await pg.check('#mv-all');
    ok(/3 selecionados/.test(await txt(pg, '#mv-count')) && /Excluir selecionados \(3\)/.test(await txt(pg, '#mv-bulk')) && await pg.locator('[data-msel]:checked').count() === 3, 'selecionar todos os editáveis: 3, botão "Excluir selecionados (3)"');
    await pg.uncheck('[data-msel]:nth-of-type(1) >> nth=0');
    ok(/2 selecionados/.test(await txt(pg, '#mv-count')) && await pg.evaluate(() => document.getElementById('mv-all').indeterminate), 'desmarcar um: 2 selecionados e "todos" indeterminado');
    // cancelar não apaga
    await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal');
    const ct = (await txt(pg, '#modal-root .modal')).replace(/\s/g, ' ');
    ok(/Excluir 2 lançamentos/.test(ct) && /2 lançamentos manuais serão apagados/.test(ct) && /de \d\d\/\d\d\/\d{4} a \d\d\/\d\d\/\d{4}/.test(ct), 'confirmação: quantidade e intervalo de datas (' + ct.slice(0, 110) + ')');
    await pg.click('#modal-root [data-act=cancel]'); await pg.waitForTimeout(200);
    ok(calls(w, 'partner_acct_entries_delete').length === 0 && /2 selecionados/.test(await txt(pg, '#mv-count')), 'Cancelar: nada apagado e a seleção continua');
    // confirmar
    await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]');
    await pg.waitForSelector('#toast-root .toast'); await pg.waitForTimeout(300);
    const dc = calls(w, 'partner_acct_entries_delete');
    ok(dc.length === 1 && dc[0].args.p_ids.length === 2 && dc[0].args.p_strict === false && /2 lançamentos excluídos/.test(await txt(pg, '#toast-root')), 'confirmar: 1 chamada com 2 ids, p_strict false, toast');
    ok(await pg.locator('[data-msel]').count() === 1 && /Nenhum selecionado/.test(await txt(pg, '#mv-count')), 'lista recarregada: sobra 1 editável, seleção limpa');
    // exclusão individual
    await pg.click('[data-mdel]'); await pg.waitForSelector('#modal-root .modal');
    ok(/Excluir 1 lançamento/.test(await txt(pg, '#modal-root .modal')), 'excluir individual: mesma confirmação');
    await pg.click('#modal-root [data-act=cancel]'); await pg.waitForTimeout(150);
    ok(calls(w, 'partner_acct_entries_delete').length === 1, 'individual cancelado: nada chamado');
    await pg.click('[data-mdel]'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]'); await pg.waitForTimeout(500);
    ok(calls(w, 'partner_acct_entries_delete').length === 2 && /1 lançamento excluído/.test(await txt(pg, '#toast-root')), 'individual confirmado: chamada de lote com 1 id');
    ok(await pg.locator('[data-msel]').count() === 0 && await pg.locator('#mv-bar .mv-bar').count() === 0, 'sem editáveis: barra de seleção some');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join('|'));
    await ctx.close();
  }

  // ---------- recusas parciais, erro total, período fechado
  {
    console.log('\n== recusas');
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    w.refuse[uid(2)] = 'period_closed'; w.refuse[uid(3)] = 'entry_locked';
    await openMov(pg, oA); await pg.check('#mv-all'); await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]');
    await pg.waitForSelector('#modal-root .modal-head:has-text("Exclusão parcial")'); const t = (await txt(pg, '#modal-root .modal')).replace(/\s/g, ' ');
    ok(/1 lançamento foi excluído/.test(t) && /2 foram recusados/.test(t) && /período fechado/.test(t) && /automático ou do extrato/.test(t) && /Reclassificação de despesa/.test(t), 'refused[]: mostra 1 apagado, 2 recusados com motivo em português e descrição');
    ok(await pg.evaluate(() => document.activeElement && document.activeElement.matches('#modal-root [data-act=ok]')), 'foco no botão "Entendi"');
    await pg.click('#modal-root [data-act=ok]'); await pg.waitForTimeout(200);
    ok(await pg.locator('[data-msel]').count() === 2, 'depois: os 2 recusados seguem na lista');
    // erro total do servidor
    w.fail.partner_acct_entries_delete = 'cannot_sign'; w.failOnce = true; delete w.refuse[uid(2)]; delete w.refuse[uid(3)];
    await pg.check('#mv-all'); await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]');
    await pg.waitForSelector('#modal-root .modal-head:has-text("Nada foi excluído")');
    ok(/não tem permissão/.test(await txt(pg, '#modal-root .modal')) && await pg.locator('#mv-bulk').isEnabled(), 'erro cannot_sign: mensagem em português, sem apagar, tela segue utilizável');
    await pg.click('#modal-root [data-act=ok]');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join('|'));
    await ctx.close();
  }

  // ---------- lote grande: 450 manuais em lotes de 200
  {
    console.log('\n== lote grande');
    const big = Array.from({ length: 450 }, (_, i) => entry(1000 + i, { desc: 'Manual ' + i, v: 1 + i, editable: true, origin: 'manual', date: '2026-10-' + String(1 + (i % 28)).padStart(2, '0') }));
    const w = newWorld({ entries: big }); const { ctx, pg } = await setup(browser, 1280, w);
    await openMov(pg, oA); await pg.check('#mv-all');
    ok(/450 selecionados/.test(await txt(pg, '#mv-count')) && await pg.locator('[data-msel]').count() < 25, 'selecionar todos pega o filtro inteiro (450), não só a página (' + await pg.locator('[data-msel]').count() + ' lançamentos visíveis)');
    await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]'); await pg.waitForSelector('#toast-root .toast'); await pg.waitForTimeout(300);
    const sizes = calls(w, 'partner_acct_entries_delete').map((c) => c.args.p_ids.length);
    ok(sizes.join(',') === '200,200,50' && /450 lançamentos excluídos/.test(await txt(pg, '#toast-root')), 'lotes de até 200: ' + sizes.join(','));
    ok(/Nenhuma movimentação contábil ainda/.test(await txt(pg, '#ml')), 'lista vazia depois: estado vazio');
    await ctx.close();
  }

  // ---------- editar manual
  {
    console.log('\n== editar');
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await openMov(pg, oA);
    await pg.locator('table.mov tbody tr', { hasText: 'Reclassificação' }).locator('[data-medit]').click(); await pg.waitForSelector('.drawer #mvf');
    ok(/Editar lançamento/.test(await txt(pg, '.drawer')) && await pg.inputValue('#mvf [name=hist]') === 'Reclassificação de despesa' && await pg.inputValue('#mvf [name=on]') === '02/12/2026' && await pg.inputValue('#mvf [name=acc0]') === 'a2' && await pg.inputValue('#mvf [name=acc1]') === 'a3', 'drawer em modo edição vem preenchido (descrição, data, contas)');
    ok(/250,50/.test(await pg.inputValue('#mvf [name=d0]')) && /250,50/.test(await pg.inputValue('#mvf [name=c1]')) && /fecha/.test(await txt(pg, '#mv-tot')), 'valores de débito/crédito e total "fecha"');
    await pg.fill('#mvf [name=hist]', 'Novo histórico');
    await pg.fill('#mvf [name=d0]', '300,00');
    await pg.click('.drawer [data-act=ok]'); await pg.waitForTimeout(200);
    ok(/iguais aos créditos/.test(await txt(pg, '#mv-err')) && calls(w, 'partner_acct_entry_update').length === 0, 'partida dobrada desfeita: erro no formulário, nada enviado');
    await pg.fill('#mvf [name=c1]', '300,00');
    w.fail.partner_acct_entry_update = 'period_closed'; w.failOnce = true;
    await pg.click('.drawer [data-act=ok]'); await pg.waitForSelector('#mv-err:not([hidden])');
    ok(/Período fechado/.test(await txt(pg, '#mv-err')) && await pg.locator('.drawer').count() === 1, 'period_closed: mensagem em português, painel aberto');
    await pg.click('.drawer [data-act=ok]'); await pg.waitForFunction(() => !document.querySelector('.drawer'));
    const u = calls(w, 'partner_acct_entry_update').pop();
    ok(u && u.args.p.id === uid(2) && u.args.p.date === '2026-12-02' && u.args.p.history === 'Novo histórico' && u.args.p.lines.length === 2 && u.args.p.lines[0].debit === 300 && u.args.p.lines[1].credit === 300 && /Lançamento salvo/.test(await txt(pg, '#toast-root')), 'salvar: partner_acct_entry_update com id, data, histórico e linhas; toast');
    ok(calls(w, 'partner_acct_entry_save').length === 0, 'edição não cria lançamento novo');
    // novo continua igual
    await pg.click('#mv-new'); await pg.waitForSelector('.drawer #mvf');
    ok(/Nova movimentação/.test(await txt(pg, '.drawer')) && await pg.inputValue('#mvf [name=hist]') === '', 'Nova movimentação segue vazia');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
    // erro entry_locked na edição
    await pg.locator('table.mov tbody tr', { hasText: 'Lançamento antigo' }).locator('[data-medit]').click(); await pg.waitForSelector('.drawer #mvf');
    w.fail.partner_acct_entry_update = 'entry_locked'; w.failOnce = true; await pg.click('.drawer [data-act=ok]'); await pg.waitForSelector('#mv-err:not([hidden])');
    ok(/automático ou de conciliação/.test(await txt(pg, '#mv-err')), 'entry_locked: mensagem em português');
    await pg.keyboard.press('Escape');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join('|'));
    await ctx.close();
  }

  // ---------- estados: sem permissão, erro ao carregar
  {
    console.log('\n== estados');
    const w = newWorld({ canSign: false }); const { ctx, pg } = await setup(browser, 1280, w);
    await openMov(pg, oA);
    ok(await pg.locator('[data-medit], [data-mdel], [data-msel], #mv-new, #mv-bulk').count() === 0 && /só consulta/.test(await txt(pg, '#app')), 'sem permissão de assinar: sem botões nem checkbox e com texto explicativo');
    await ctx.close();
    const w2 = newWorld(); w2.fail.partner_acct_entry_list = 'boom'; w2.failOnce = true; const s2 = await setup(browser, 1280, w2);
    await openMov(s2.pg, oA);
    ok(await s2.pg.locator('#mv-retry').count() === 1, 'erro ao carregar: mensagem e "Tentar de novo"');
    await s2.pg.click('#mv-retry'); await s2.pg.waitForSelector('table.mov'); ok(true, '"Tentar de novo" recupera');
    await s2.ctx.close();
  }

  // ---------- Regras de Lançamento: catálogo e fallback
  {
    console.log('\n== regras');
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(oA + '/#/config/contabilidade/regras'); await pg.waitForSelector('#rf table.pol');
    const hs = await pg.locator('#rf h2').allTextContents();
    ok(hs.join('|') === 'Comissionamento|Cessão|Nota comercial|CCB|Confissão de dívida|Fluxo futuro|Tesouraria|Operações', 'seções: Comissionamento, uma por tipo de operação e as demais (' + hs.join('|') + ')');
    ok(!/Debêntures|Padrão \(todos\)|Por tipo de operação/.test(await txt(pg, '#rf')) && await pg.locator('#rf select[data-k=resgate]').count() === 0, 'sem Debêntures, sem coluna "Padrão" e sem "Por tipo de operação"');
    ok(await pg.locator('#rf details.rl-sec').count() === 8 && await pg.locator('#rf table.pol thead th').count() === 16, 'todas as seções usam o mesmo bloco recolhível e a mesma tabela (2 colunas)');
    ok(/regras sem evento/.test(await txt(pg, '.rl-sum')) && await pg.locator('#rf details.rl-sec[open]').count() >= 1, 'resumo no topo mostra quantas regras faltam e abre só as seções incompletas');
    ok(await pg.locator('#rf select[data-k="operacao:ccb"]').count() === 1 && await pg.locator('#rf select[data-k="recebimento_sacado:fluxo_futuro"]').count() === 1, 'cada tipo tem seus movimentos');
    ok(await pg.inputValue('#rf select[data-k="operacao:ccb"]') === 'ev1' && await pg.inputValue('#rf select[data-k="recebimento_sacado:ccb"]') === '', 'regra padrão antiga vem preenchida no tipo; sem regra, vazio');
    ok(await pg.locator('#rf .tag:text("Ainda não gera lançamento")').count() === 3 && /Qual conta de despesa bancária/.test(await txt(pg, '#rf')) && await pg.locator('#rf select[data-k=tarifa_pagamento]').isDisabled(), 'emitted=false: selo, pergunta pendente do catálogo e seletor desabilitado');
    const before = calls(w, 'partner_acct_rules_save').length;
    await pg.click('#rf [type=submit]'); await pg.waitForTimeout(300);
    ok(calls(w, 'partner_acct_rules_save').length === before && /Falta escolher o evento contábil em 6 regras/.test(await txt(pg, '#rferr')) && await pg.locator('#rf select[aria-invalid=true]').count() === 6, 'salvar com regra sem evento é recusado e marca as 6 pendentes');
    for (const el of await pg.locator('#rf select[data-req]').elementHandles()) { if (!(await el.inputValue())) await el.selectOption('ev1'); }
    await pg.click('#rf [type=submit]'); await pg.waitForTimeout(300);
    const sv = calls(w, 'partner_acct_rules_save').pop().args.p.rules;
    ok(sv.some((r) => r.tx_type === 'operacao:ccb') && sv.some((r) => r.tx_type === 'recebimento_sacado:cessao') && sv.filter((r) => r.tx_type === 'operacao').length === 1, 'salvar envia a regra por tipo (operacao:ccb) e mantém a padrão antiga uma vez');
    ok(sv.some((r) => r.scope === 'extrato' && r.tx_type === 'tarifa_x') && sv.some((r) => r.tx_type === 'juros') && sv.some((r) => r.tx_type === 'comissao_operacao'), 'salvar reenvia as regras do extrato e as já gravadas (inclusive as que a tela não mostra)');
    await pg.click('#seed'); await pg.waitForSelector('#modal-root .modal'); await pg.click('#modal-root [data-act=ok]'); await pg.waitForTimeout(400);
    ok(calls(w, 'partner_acct_rules_seed').length === 1, 'botão "Criar eventos padrão" confirma e chama partner_acct_rules_seed');
    if (SHOTS) await shot(pg, 'regras', 1280);
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join('|'));
    await ctx.close();
    const w2 = newWorld(); w2.fail.partner_acct_rule_catalog = 'boom'; const s2 = await setup(browser, 1280, w2);
    await s2.pg.goto(oA + '/#/config/contabilidade/regras'); await s2.pg.waitForSelector('#rf table.pol');
    ok(await s2.pg.locator('#rf tbody select').count() === 9 && /catálogo completo/.test(await txt(s2.pg, '#rf')), 'RPC do catálogo falha: usa a lista conhecida (9 visíveis) e avisa');
    for (const el of await s2.pg.locator('#rf select[data-req]').elementHandles()) { if (!(await el.inputValue())) await el.selectOption('ev1'); }
    await s2.pg.click('#rf [type=submit]'); await s2.pg.waitForTimeout(300);
    ok(calls(w2, 'partner_acct_rules_save').pop().args.p.rules.some((r) => r.tx_type === 'juros'), 'fallback: regra gravada fora da lista fixa (juros) não é apagada ao salvar');
    await s2.ctx.close();
  }

  // ---------- larguras
  for (const [width, origin] of [[320, oB], [768, oA], [1280, oA], [2560, oA]]) {
    console.log(`\n== largura ${width}px`);
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, width, w, width >= 768 ? 900 : 700);
    await openMov(pg, origin);
    ok(await pg.locator('table.mov').count() === 1 && !(await hscroll(pg)), 'movimentações: sem rolagem horizontal da página');
    await pg.check('#mv-all'); await shot(pg, 'mov-sel', width);
    const bar = await pg.evaluate(() => { const b = document.querySelector('.mv-bar').getBoundingClientRect(), vw = document.documentElement.clientWidth; return b.left >= 0 && b.right <= vw + 1; });
    ok(bar && !(await hscroll(pg)), 'barra de seleção cabe na tela');
    await pg.click('#mv-bulk'); await pg.waitForSelector('#modal-root .modal');
    ok(await pg.evaluate(() => { const b = document.querySelector('#modal-root .modal').getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth + 1; }), 'modal de confirmação cabe na tela');
    await pg.click('#modal-root [data-act=cancel]');
    await pg.locator('[data-medit]').first().click(); await pg.waitForSelector('.drawer #mvf'); await pg.waitForTimeout(500); await shot(pg, 'editar', width);
    ok(await pg.evaluate(() => { const b = document.querySelector('.drawer').getBoundingClientRect(); return b.left >= -1 && b.right <= document.documentElement.clientWidth + 1; }) && !(await hscroll(pg)), 'drawer de edição cabe na tela');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
    // tema escuro
    await pg.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); document.documentElement.classList.add('dark'); }); await shot(pg, 'mov-escuro', width);
    await pg.goto(origin + '/#/config/contabilidade/regras'); await pg.waitForSelector('#rf table.pol');
    ok(!(await hscroll(pg)), 'regras: sem rolagem horizontal da página');
    ok(errs.length === 0, 'sem erro de JS/CSP' + errs.join('|'));
    await ctx.close();
  }

  {
    console.log('\n== eventos não parametrizados: erro pedindo para parametrizar');
    const w = newWorld(); w.missing = [{ key: 'escrituracao', label: 'Custo de escrituração' }, { key: 'pg_escrituracao', label: 'Pagamento de escrituração' }];
    const { ctx, pg, errs } = await setup(browser, 1280, w); await openMov(pg, oA); await pg.waitForSelector('#toast-root .toast', { timeout: 5000 });
    const tt = await txt(pg, '#toast-root');
    ok(/Parametrize o evento contábil para lançar: Custo de escrituração, Pagamento de escrituração/.test(tt) && /Contabilidade › Regras/.test(tt) && /não são lançados/.test(tt), 'toast de erro lista o que falta e aponta Configurações › Contabilidade › Regras');
    ok(await pg.locator('#toast-root .toast.error').count() >= 1, 'toast é do tipo erro');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
    const w2 = newWorld(); const s2 = await setup(browser, 1280, w2); await openMov(pg === null ? s2.pg : s2.pg, oA); await s2.pg.waitForTimeout(500);
    ok(await s2.pg.locator('#toast-root .toast.error').count() === 0, 'sem pendências: nenhum erro'); await s2.ctx.close();
  }

  await browser.close(); srvA.close(); srvB.close();
  console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo certo'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
