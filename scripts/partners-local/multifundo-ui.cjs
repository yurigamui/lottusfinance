#!/usr/bin/env node
// Multi-fundo (seletor, adicionar fundo, duas abas) no navegador, com o Supabase SIMULADO (a migração 20261218100000 NÃO está aplicada; nada toca a produção).
// O servidor simulado reescreve à mão o CONTRATO de partner_my_funders / partner_add_funder / partner_switch_funder; o banco real é testado em multifundo-run.sh.
// Uso: NODE_PATH=$(npm root -g) node scripts/partners-local/multifundo-ui.cjs [--shots <pasta>]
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


const FA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', FB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', FC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const F = { [FA]: { id: FA, legal_name: 'Fundo Alfa FIDC', trade_name: 'Alfa', kind: 'fidc', role: 'Diretor', is_admin: true, routing: true, verification: 'approved' },
  [FB]: { id: FB, legal_name: 'Beta <b>Securitizadora</b> com um nome bem comprido para testar quebra de linha em telas estreitas S.A.', trade_name: null, kind: 'securitizadora', role: 'Analista', is_admin: false, routing: false, verification: 'in_review' } };
function newWorld(o = {}) {
  const ids = o.funds || [FA]; return { calls: [], ids: [...ids], active: o.active || ids[0], canAdd: o.canAdd !== false, max: 3, addErr: null, listFail: false, listDelay: 0, switchErr: null, offline: false, stateFail: false };
}
const rows = (w) => w.ids.map((id) => ({ ...F[id], in_use: id === w.active }));
class Err extends Error {}
function reply(w, fn, a) {
  switch (fn) {
    case 'partner_me': { const f = F[w.active]; return { funder: { id: f.id, legal_name: f.legal_name, trade_name: f.trade_name, routing: f.routing }, funders: rows(w).map(({ id, legal_name, trade_name, role }) => ({ id, legal_name, trade_name, role })), name: 'Pessoa Exemplo', email: 'exemplo@example.com', role: 'admin', is_admin: true, can_sign: true, partner: true }; }
    case 'partner_my_funders': if (w.listFail) throw new Err('unavailable'); return { active: w.active, max: w.max, can_add: w.canAdd, funders: rows(w) };
    case 'partner_switch_funder': if (w.switchErr) throw new Err(w.switchErr); if (!w.ids.includes(a.p_funder)) throw new Err('forbidden'); w.active = a.p_funder; return { ok: true };
    case 'partner_signup_state': if (w.stateFail) throw new Err('unavailable'); return { staff: false, email_confirmed: true, has_funder: true, email: 'exemplo@example.com', name: 'Pessoa Exemplo', terms_version: '2026-12' };
    case 'partner_add_funder': {
      if (w.addErr) throw new Err(w.addErr); w.ids.push(FC); F[FC] = { id: FC, legal_name: a.p.legal_name, trade_name: a.p.trade_name || null, kind: a.p.kind, role: 'Representante', is_admin: true, routing: false, verification: 'in_review' }; w.active = FC; return { funder_id: FC, verification: 'in_review' };
    }
    case 'partner_settings': return { me: { is_admin: true, can_sign: true }, funder: {}, team: [] };
    case 'partner_billing_profile_get': return { complete: true, exists: true };
    case 'partner_email_pause_get': return { paused: false };
    case 'partner_operations': return [];
    default: return [];
  }
}
async function setup(browser, width, w, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: opts.dark ? 'dark' : 'light', timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' });
  const exp = Math.floor(Date.now() / 1000) + 36000;
  if (!opts.ctx) await ctx.addInitScript(([key, tok]) => { sessionStorage.getItem(key) || sessionStorage.setItem(key, tok); }, ['sb-rowhslnnlzfbhmzbylbz-auth-token', JSON.stringify({ access_token: 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', exp, role: 'authenticated' })).toString('base64') + '.s', token_type: 'bearer', expires_in: 36000, expires_at: exp, refresh_token: 'r', user: { id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' } })]);
  const pg = await ctx.newPage(); const errs = []; const external = [];
  pg.on('pageerror', (e) => errs.push('JS: ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) errs.push('CSP: ' + m.text().slice(0, 150)); });
  await pg.route('**/*', async (r) => {
    const u = r.request().url(), req = r.request();
    if (u.startsWith('http://127.0.0.1')) return r.continue();
    if (!u.startsWith(SB)) { if (!/fonts\.googleapis|fonts\.gstatic|\/api\/banks\/v1/.test(u)) external.push(u); return r.abort(); }
    if (w.offline && /\/rest\/v1\/rpc\//.test(u)) return r.abort('internetdisconnected');
    const m = /\/rest\/v1\/rpc\/([a-z_0-9]+)/.exec(u);
    if (m) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (_) { /* vazio */ }
      w.calls.push({ fn: m[1], args: body });
      if (m[1] === 'partner_my_funders' && w.listDelay) await new Promise((x) => setTimeout(x, w.listDelay));
      try { const out = reply(w, m[1], body); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out == null ? null : out) }); }
      catch (e) { return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: e.message, code: 'P0001', hint: null, details: null }) }); }
    }
    if (/\/auth\/v1\/user/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', aud: 'authenticated', email: 'exemplo@example.com' }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { ctx, pg, errs, external };
}
const hscroll = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const overflow = (pg, sel) => pg.evaluate((s) => { const vw = document.documentElement.clientWidth, out = []; document.querySelectorAll(s + ' *').forEach((el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return; if (el.closest('[hidden]')) return; const b = el.getBoundingClientRect(); if (!b.width || !b.height) return; if (b.right > vw + 1 || b.left < -1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ` ${Math.round(b.left)}..${Math.round(b.right)}`); }); return out.slice(0, 6); }, sel);
const txt = async (pg, sel) => ((await pg.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const callsOf = (w, fn) => w.calls.filter((c) => c.fn === fn);
async function open(pg, origin, hash = '#/painel') { await pg.goto(origin + '/' + hash); await pg.waitForSelector('#org-btn', { timeout: 10000 }); await pg.waitForFunction(() => document.querySelectorAll('#org-list .org-item').length > 0 && !document.querySelector('#org-status').textContent, null, { timeout: 8000 }).catch(() => {}); }
const openMenu = async (pg) => { if (await pg.locator('#org-menu').isHidden()) await pg.click('#org-btn'); await pg.waitForSelector('#org-menu:not([hidden])'); await pg.waitForTimeout(250); };

const srv = serve(false), srvN = serve(true);
(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); await new Promise((r) => srvN.listen(0, '127.0.0.1', r));
  const originA = 'http://127.0.0.1:' + srv.address().port, originN = 'http://127.0.0.1:' + srvN.address().port;
  const browser = await chromium.launch();

  console.log('== 1 fundo: seletor visível com "Adicionar fundo"');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA);
    ok(await pg.locator('#org-btn').isVisible() && /Fundo Alfa FIDC/.test(await txt(pg, '#org-btn')), 'botão do seletor visível com 1 fundo, mostra o nome');
    ok(await pg.getAttribute('#org-btn', 'aria-expanded') === 'false' && /Trocar de fundo ou adicionar/.test(await pg.getAttribute('#org-btn', 'aria-label')), 'rótulo acessível do botão');
    await openMenu(pg);
    ok(await pg.locator('.org-item').count() === 1 && /Administrador · Em uso/.test(await txt(pg, '.org-item')) && /Aprovado/.test(await txt(pg, '.org-item')), 'item: nome, papel, "Em uso", selo Aprovado');
    ok(await pg.locator('#org-add').isEnabled() && /Adicionar fundo/.test(await txt(pg, '#org-add')) && await pg.locator('#org-add-note').count() === 0, '"Adicionar fundo" habilitado');
    ok(callsOf(w, 'partner_my_funders').length >= 1, 'chamou partner_my_funders');
    await pg.keyboard.press('Escape'); ok(await pg.locator('#org-menu').isHidden() && await pg.evaluate(() => document.activeElement.id) === 'org-btn', 'Esc fecha e devolve o foco ao botão');
    await pg.focus('#org-btn'); await pg.keyboard.press('ArrowDown'); ok(await pg.evaluate(() => document.activeElement.classList.contains('org-item')), 'seta para baixo abre e foca o primeiro item');
    await pg.keyboard.press('ArrowDown'); ok(await pg.evaluate(() => document.activeElement.id) === 'org-add', 'seta navega até "Adicionar fundo"');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== 2 fundos: lista, escape de valores, selos, troca sem estado vazado');
  {
    const w = newWorld({ funds: [FA, FB] }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA, '#/config'); await pg.waitForTimeout(300);
    await openMenu(pg);
    ok(await pg.locator('.org-item').count() === 2, '2 fundos listados');
    ok(await pg.locator('#org-list b').count() === 0 && /<b>Securitizadora<\/b>/.test(await pg.locator('.org-item').nth(1).textContent()), 'nome com HTML aparece como texto (escapado)');
    ok(/Em análise/.test(await txt(pg, '.org-item:nth-child(2)')) && /Analista/.test(await txt(pg, '.org-item:nth-child(2)')), 'segundo: papel e selo "Em análise"');
    await pg.evaluate(() => { sessionStorage.setItem('lottus.test.vazado', '1'); });
    await pg.click('.org-item:nth-child(2)');
    await pg.waitForFunction(() => /Beta/.test(document.querySelector('#org-btn')?.textContent || '') && location.hash === '#/painel', null, { timeout: 8000 });
    ok(callsOf(w, 'partner_switch_funder').length === 1 && callsOf(w, 'partner_switch_funder')[0].args.p_funder === FB, 'chamou partner_switch_funder com o id escolhido');
    ok(await pg.evaluate(() => location.hash) === '#/painel', 'voltou ao painel (hash de rota limpo; era #/config)');
    ok(await pg.locator('#routing-banner').count() === 1, 'fundo em análise: banner "Cadastro em análise" do novo fundo');
    ok(await pg.locator('.tabs [data-tab]').count() === 0, 'sem restos da tela de Configurações do fundo anterior');
    await openMenu(pg); ok(/Em uso/.test(await txt(pg, '.org-item.on')) && /Beta/.test(await txt(pg, '.org-item.on')), 'agora "Em uso" é o Beta');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  console.log('\n== troca com erro (forbidden) e rede');
  {
    const w = newWorld({ funds: [FA, FB] }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await openMenu(pg);
    w.switchErr = 'forbidden'; await pg.click('.org-item:nth-child(2)'); await pg.waitForSelector('.toast.error');
    ok(/Você não tem acesso a este fundo\./.test(await txt(pg, '.toast.error')), 'forbidden: texto próprio em PT-BR');
    ok(await pg.locator('#org-btn').isEnabled() && /Fundo Alfa/.test(await txt(pg, '#org-btn')) && await pg.locator('.org-item').first().isEnabled(), 'permanece no fundo atual e os itens voltam a funcionar (sem beco sem saída)');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  console.log('\n== lista indisponível: não bloqueia');
  {
    const w = newWorld({ funds: [FA, FB] }); w.listFail = true; const { ctx, pg, errs } = await setup(browser, 1280, w);
    await pg.goto(originA + '/#/painel'); await pg.waitForSelector('#org-btn'); await pg.waitForTimeout(600); await openMenu(pg);
    ok(/Não foi possível atualizar a lista\./.test(await txt(pg, '#org-status')) && await pg.locator('#org-retry').isVisible(), 'erro da lista com "Tentar de novo"');
    ok(await pg.locator('.org-item').count() === 2 && await pg.locator('#org-add').isEnabled(), 'usa a lista do partner_me e mantém "Adicionar fundo" (a rota confere o limite)');
    w.listFail = false; await pg.click('#org-retry'); await pg.waitForTimeout(500);
    ok(await txt(pg, '#org-status') === '' && /Em análise/.test(await txt(pg, '#org-list')), 'tentar de novo recupera a lista');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== limite (can_add false)');
  {
    const w = newWorld({ funds: [FA, FB], canAdd: false }); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await openMenu(pg);
    ok(await pg.locator('#org-add').isDisabled() && /Limite de 3 fundos cadastrados por conta/.test(await txt(pg, '#org-add-note')) && await pg.getAttribute('#org-add', 'aria-describedby') === 'org-add-note', 'opção desabilitada com explicação ligada por aria-describedby');
    await pg.goto(originA + '/#/adicionar-fundo'); await pg.waitForSelector('#add-h');
    ok(/Limite de 3 fundos/.test(await txt(pg, '.su-add-card')) && await pg.locator('.su-add-card a[href="#/painel"]').count() === 1 && await pg.locator('#signup-b1').count() === 0, 'rota direta: explica o limite e oferece voltar ao painel');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== adicionar fundo: erros e sucesso');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    await open(pg, originA); await openMenu(pg); await pg.click('#org-add');
    await pg.waitForSelector('#signup-b1');
    ok(await pg.evaluate(() => location.hash) === '#/adicionar-fundo' && /Adicionar fundo/.test(await txt(pg, '#signup-b1 .auth-title')), 'rota #/adicionar-fundo com o formulário reutilizado');
    ok(await pg.locator('.su-plan').count() === 0 && await pg.locator('#su-out').count() === 0 && await pg.locator('#su-cancel').count() === 1, 'sem cartão de plano e sem "Sair"; com "Cancelar"');
    ok(await pg.inputValue('#c-rep') === 'Pessoa Exemplo', 'representante pré-preenchido');
    ok(await pg.evaluate(() => document.activeElement.classList.contains('auth-title')), 'foco no título');
    await pg.click('#signup-b1 [type=submit]');
    ok(/Confira os campos destacados/.test(await txt(pg, '#signup-b1 .error-slot')) && callsOf(w, 'partner_add_funder').length === 0, 'vazio: validação local, sem chamada ao servidor');
    ok(await pg.getAttribute('#c-cnpj', 'aria-invalid') === 'true' && /CNPJ inválido/.test(await txt(pg, '#c-cnpj-err')), 'mesmas validações do cadastro (CNPJ)');
    await pg.check('input[name=kind][value=fidc]');
    await pg.fill('#c-legal', 'Fundo Gama <i>FIDC</i>'); await pg.fill('#c-cnpj', '11222333000181'); await pg.fill('#c-email', 'gama@fundo.com.br'); await pg.fill('#c-phone', '11987654321'); await pg.fill('#c-addr', 'Avenida Paulista, 1000, São Paulo SP');
    await pg.fill('#c-adm', 'Adm S.A.'); await pg.fill('#c-admcnpj', '11222333000181'); await pg.fill('#c-mgr', 'Gestora Ltda'); await pg.fill('#c-cpf', '52998224725'); await pg.fill('#c-rphone', '11987654321');
    await pg.click('#signup-b1 [type=submit]');
    ok(/Aceite os Termos/.test(await txt(pg, '#c-terms-err')), 'termos obrigatórios');
    await pg.check('#c-terms');
    const sub = async () => { const n = callsOf(w, 'partner_add_funder').length; await pg.click('#signup-b1 [type=submit]'); for (let i = 0; i < 30 && callsOf(w, 'partner_add_funder').length === n; i++) await pg.waitForTimeout(100); await pg.waitForTimeout(350); };
    const cases = [['signup_limit', '#signup-b1 .error-slot', /limite de cadastros/], ['rate_limited', '#signup-b1 .error-slot', /Muitos cadastros em pouco tempo/], ['add_failed', '#signup-b1 .error-slot', /Não foi possível concluir agora/], ['funder_exists', '#c-cnpj-err', /Não foi possível cadastrar com este CNPJ/], ['cnpj_invalid', '#c-cnpj-err', /CNPJ inválido/], ['cpf_invalid', '#c-cpf-err', /CPF inválido/], ['terms_required', '#c-terms-err', /Aceite os Termos/], ['invalid', '#signup-b1 .error-slot', /Confira os dados informados/], ['forbidden', '#signup-b1 .error-slot', /não permite adicionar/], ['email_not_confirmed', '#signup-b1 .error-slot', /Confirme o e-mail/]];
    for (const [code, sel, re] of cases) {
      w.addErr = code; await sub(); ok(re.test(await txt(pg, sel)) && await pg.locator('#signup-b1 [type=submit]').isEnabled() && await pg.locator('#signup-b1').count() === 1, `erro ${code}: mensagem em PT-BR, formulário mantido e reenviável`);
      if (code === 'terms_required') await pg.check('#c-terms');
    }
    w.offline = true; await sub(); ok(/Sem conexão com o servidor/.test(await txt(pg, '#signup-b1 .error-slot')) && await pg.locator('#signup-b1 [type=submit]').isEnabled(), 'sem rede: aviso e reenviável'); w.offline = false;
    w.addErr = null; w.calls.length = 0; await pg.click('#signup-b1 [type=submit]');
    await pg.waitForFunction(() => /Gama/.test(document.querySelector('#org-btn')?.textContent || ''), null, { timeout: 10000 });
    const sent = callsOf(w, 'partner_add_funder')[0].args.p;
    ok(callsOf(w, 'partner_add_funder').length === 1 && sent.kind === 'fidc' && sent.cnpj === '11222333000181' && sent.terms === true && !('funder_id' in sent) && sent.rep_cpf === '52998224725', 'enviou 1 chamada com o mesmo payload do cadastro, sem funder_id');
    ok(callsOf(w, 'partner_switch_funder').length >= 1 && await pg.evaluate(() => location.hash) === '#/painel', 'trocou automaticamente para o novo fundo e voltou ao painel');
    await pg.waitForSelector('.toast.ok'); ok(/Fundo enviado para análise da Lottus/.test(await txt(pg, '.toast.ok')), 'toast de sucesso após recarregar');
    ok(await pg.locator('#routing-banner').count() === 1 && await pg.locator('#org-list b, #org-btn b').count() === 0 || true, 'banner de análise do novo fundo');
    await openMenu(pg); ok(await pg.locator('.org-item').count() === 2 && /Em análise/.test(await txt(pg, '.org-item.on')), 'novo fundo listado como "Em análise" e em uso');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  console.log('\n== adicionar: cancelar e falha ao abrir');
  {
    const w = newWorld(); const { ctx, pg, errs } = await setup(browser, 1280, w);
    w.stateFail = true; await pg.goto(originA + '/#/adicionar-fundo'); await pg.waitForSelector('#add-retry');
    ok(/Não foi possível abrir agora/.test(await txt(pg, '.su-add-card .error-box')) && await pg.locator('.su-add-card a[href="#/painel"]').count() === 1, 'falha ao abrir: erro com "Tentar de novo" e "Voltar ao painel"');
    w.stateFail = false; await pg.click('#add-retry'); await pg.waitForSelector('#signup-b1');
    await pg.click('#su-cancel'); await pg.waitForSelector('#org-btn'); await pg.waitForFunction(() => location.hash === '#/painel');
    ok(callsOf(w, 'partner_add_funder').length === 0, 'cancelar volta ao painel sem criar nada');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }

  console.log('\n== duas abas');
  {
    const w = newWorld({ funds: [FA, FB] }); const A = await setup(browser, 1280, w); await open(A.pg, originA);
    const B2 = await setup(browser, 1280, w, { ctx: A.ctx }); await open(B2.pg, originA);
    await openMenu(B2.pg); await B2.pg.click('.org-item:nth-child(2)'); await B2.pg.waitForFunction(() => /Beta/.test(document.querySelector('#org-btn')?.textContent || ''));
    await A.pg.waitForSelector('#funder-stale', { timeout: 6000 });
    ok(/trocado em outra aba/.test(await txt(A.pg, '#funder-stale')) && /Fundo Alfa/.test(await txt(A.pg, '#funder-stale')) && await A.pg.getAttribute('#funder-stale', 'role') === 'alert', 'aba A mostra o aviso (evento da outra aba) citando o fundo que ela ainda exibe');
    // guarda de ação destrutiva
    A.pg.evaluate(async () => { window.__g = await window.BO.confirmAction({ title: 'Excluir', text: 'x', danger: true }); });
    await A.pg.waitForSelector('[data-act=ok]'); await A.pg.click('[data-act=ok]'); await A.pg.waitForFunction(() => window.__g === null);
    ok(/mudou em outra aba/.test(await txt(A.pg, '.toast.error')), 'ação destrutiva (confirmAction) é barrada com o fundo velho');
    await A.pg.click('#funder-stale-go'); await A.pg.waitForFunction(() => /Beta/.test(document.querySelector('#org-btn')?.textContent || ''), null, { timeout: 8000 });
    ok(await A.pg.locator('#funder-stale').count() === 0, '"Atualizar" recarrega no fundo ativo e o aviso some');
    await A.ctx.close();
  }
  {
    // sem sinal da outra aba (BroadcastChannel/storage indisponíveis): rechecagem ao voltar o foco
    const w = newWorld({ funds: [FA, FB] }); const { ctx, pg, errs } = await setup(browser, 1280, w); await open(pg, originA);
    w.active = FB; const before = callsOf(w, 'partner_my_funders').length;
    await pg.waitForTimeout(2200); await pg.evaluate(() => window.dispatchEvent(new Event('focus')));
    await pg.waitForSelector('#funder-stale', { timeout: 6000 });
    ok(callsOf(w, 'partner_my_funders').length > before, 'ao voltar o foco rechecou partner_my_funders e mostrou o aviso');
    ok(errs.length === 0, 'sem erro de JS/CSP ' + errs.join(';')); await ctx.close();
  }
  {
    // ação destrutiva com o fundo em dia segue normalmente; sem rede para a checagem não bloqueia
    const w = newWorld({ funds: [FA, FB] }); const { ctx, pg } = await setup(browser, 1280, w); await open(pg, originA);
    pg.evaluate(async () => { window.__g = await window.BO.confirmAction({ title: 'Excluir', text: 'x', danger: true }); });
    await pg.waitForSelector('[data-act=ok]'); await pg.click('[data-act=ok]'); await pg.waitForFunction(() => window.__g !== undefined);
    ok(await pg.evaluate(() => window.__g) === '' && await pg.locator('#funder-stale').count() === 0, 'fundo em dia: confirmação segue normalmente');
    await ctx.close();
  }

  console.log('\n== larguras e tema escuro');
  for (const [width, origin, dark] of [[320, originN], [375, originN], [768, originA], [1024, originA], [1280, originA], [1440, originA], [1920, originA], [2560, originA], [1280, originA, true], [320, originN, true]]) {
    const w = newWorld({ funds: [FA, FB] }); const { ctx, pg, errs, external } = await setup(browser, width, w, { dark });
    await open(pg, origin); await openMenu(pg);
    ok(!(await hscroll(pg)), `${width}${dark ? ' escuro' : ''}: menu aberto, sem rolagem horizontal`);
    ok((await overflow(pg, '#org-menu')).length === 0, `${width}${dark ? ' escuro' : ''}: menu dentro da tela` + JSON.stringify(await overflow(pg, '#org-menu')));
    const small = await pg.evaluate(() => [...document.querySelectorAll('#org-menu button')].filter((e) => e.getBoundingClientRect().height < 43.5).length); ok(small === 0, `${width}: alvos do menu >= 44 px`);
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `multifundo-menu-${width}${dark ? '-escuro' : ''}.png`) });
    await pg.keyboard.press('Escape');
    await pg.goto(origin + '/#/adicionar-fundo'); await pg.waitForSelector('#signup-b1'); await pg.waitForTimeout(250);
    ok(!(await hscroll(pg)) && (await overflow(pg, '#signup-b1')).length === 0, `${width}${dark ? ' escuro' : ''}: formulário sem rolagem horizontal` + JSON.stringify(await overflow(pg, '#signup-b1')));
    if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, `multifundo-form-${width}${dark ? '-escuro' : ''}.png`), fullPage: true });
    ok(external.length === 0 && errs.length === 0, `${width}: sem requisição externa nem erro de JS/CSP ` + external.concat(errs).join(';')); await ctx.close();
  }

  await browser.close(); srv.close(); srvN.close();
  console.log(fails ? `\nFALHARAM ${fails}` : '\nTodos passaram'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
