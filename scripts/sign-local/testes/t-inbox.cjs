// Seção 2.8 (Inbox, #/documentos/para-assinar), AC2 a AC16, no Chromium contra o Supabase FALSO em memória (fake-sign.cjs, state.mode.inbox = true). Nada fala com a produção.
// Cobre: rota e menu, faixas e itens, CPF ausente, abrir (Sign e Fundos) com a navegação a assinar.html INTERCEPTADA (o teste só confere a URL), token inválido, erros de "Assinar",
// duas fontes, estados, retorno pós-login, muitos dados, XSS, texto, capturas 320..2560 claro e escuro (rolagem horizontal, alvos de toque, contraste do selo muted) e teclado.
// Capturas em SHOTS (padrão: pasta temporária). ONLY=<regex> roda só os testes cujo nome casa.
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, logged, login, PW } = require('./lib.cjs');
const { SID, FID, CPF_INBOX } = require('./fake-sign.cjs');
const fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sign-shots-inbox-'));
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/^ins-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
const t = (name, ...a) => (!process.env.ONLY || new RegExp(process.env.ONLY).test(name) ? t0(name, ...a) : null);
const H = '#/documentos/para-assinar';
const R = (fn) => 'POST /rest/v1/rpc/' + fn;
const n = (d, fn) => d.fake.state.calls.n[R(fn)] || 0;
const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 12000 });
const pronta = (p) => wait(p, () => document.querySelector('.ins') && !document.querySelector('.ins-corpo .spinner'));
const ativo = (p) => p.evaluate(() => { const a = document.activeElement; return a ? a.tagName + ':' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40) : null; });
const M = (o) => ({ inbox: true, ...o });
const hex = /^[0-9a-f]{64}$/;
// intercepta a navegação a assinar.html (nada é carregado); guarda as URLs
async function interceptar(d) {
  const urls = [];
  await d.ctx.route(/\/assinar\.html/, (r) => { urls.push(r.request().url()); r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stub</title><h1>assinar (stub)</h1>' }); });
  return urls;
}
async function abre(d, mode, o = {}) { d.fake.state.mode = M(mode); await logged(d, { email: o.email, hash: H }); await pronta(d.page); if (o.theme === 'dark') await d.setTheme('dark'); }
// reabre: a primeira vez entra pelo login; as seguintes só recarregam a rota com outro modo (a sessão continua)
async function reabre(d, mode, o) { if (d.__logado) return recarrega(d, mode); d.__logado = true; return abre(d, mode, o); }
async function recarrega(d, mode) { d.fake.state.mode = M(mode); await d.page.reload(); await d.page.waitForSelector('#view h1', { timeout: 12000 }).catch(() => {}); await pronta(d.page); }
const itens = (p) => p.locator('.ins-item').count();
const btns = (p) => p.locator('.ins-acao button').count();
const faixaTxt = (p) => p.$$eval('.ins-h', (a) => a.map((x) => x.textContent));
const RUIM = /\b(null|undefined|NaN|Invalid Date)\b|\[object Object\]|\{(n|mm|s)\}|\[preencher\]|\b(pending|signed|waiting|draft|sent|declined|not_open|not_found|not_your_turn|not_authenticated|email_not_confirmed|aal2_required|Error|Loading|Retry|Failed)\b/;
async function varre(p, rot) {
  const ach = await p.evaluate((src) => {
    const re = new RegExp(src); const out = [];
    const vis = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || x.hidden) return false; } return true; };
    const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) { const pe = nd.parentElement; if (!pe || !vis(pe)) continue; if (re.test(nd.nodeValue) && !pe.closest('.ins-nome, .ins-origem, .ins-cod')) out.push(nd.nodeValue.trim().slice(0, 60)); }
    for (const e of document.querySelectorAll('#view [title],#view [aria-label]')) for (const a of ['title', 'aria-label']) { const v = e.getAttribute(a); if (v && re.test(v) && !e.closest('.ins-item')) out.push(a + ':' + v.slice(0, 50)); }
    return out;
  }, RUIM.source);
  check(`AC14 texto ${rot}: sem null, undefined, [object Object], NaN, Invalid Date, {n}, [preencher], inglês ou código cru`, ach.length === 0, ach);
}
// contraste (AA 4,5:1) de um elemento: cor do texto sobre o fundo composto dos ancestrais
async function contraste(p, sel) {
  return p.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
    const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    let bg = [255, 255, 255, 1]; const cadeia = [];
    for (let x = el; x; x = x.parentElement) cadeia.push(rgba(getComputedStyle(x).backgroundColor));
    for (let i = cadeia.length - 1; i >= 0; i--) { const c = cadeia[i]; bg = [0, 1, 2].map((k) => c[k] * c[3] + bg[k] * (1 - c[3])).concat(1); }
    const fg = rgba(getComputedStyle(el).color); const fgc = [0, 1, 2].map((k) => fg[k] * fg[3] + bg[k] * (1 - fg[3]));
    const L = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const a = L(fgc), b = L(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, sel);
}
const alvos = (p, min) => p.evaluate((m) => [...document.querySelectorAll('#view .ins button, #view .ins a.btn')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || '').trim().slice(0, 20), h: Math.round(b.height), w: Math.round(b.width) }; }).filter((x) => x.h < m), min);

(async () => {
  // ================================================================================================ AC2
  await t('AC2 rota, título, foco e menu', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { inboxSign: 'faixas', inboxFundos: 'faixas' });
    check('AC2 h1 "Documentos para assinar"; nem "em construção" nem "Página não encontrada"', (await text(p, '#view h1')) === 'Documentos para assinar' && !/construção|Página não encontrada/.test(await text(p, '#view')));
    check('AC2 título da aba sem dado de usuário', (await p.title()) === 'Documentos para assinar · Lottus Sign', await p.title());
    check('AC2 o foco está no h1', (await ativo(p)) === 'H1:Documentos para assinar', await ativo(p));
    const cur = (nome) => p.getAttribute(`.nav-btn[aria-label="${nome}"]`, 'aria-current');
    check('AC2 menu: "Para assinar" com aria-current=page e "Documentos" sem', (await cur('Para assinar')) === 'page' && (await cur('Documentos')) === null);
    check('AC2 o item "Para assinar" fica logo abaixo de "Documentos"', (await p.$$eval('.nav-btn', (a) => a.map((x) => x.getAttribute('aria-label')))).slice(0, 2).join() === 'Documentos,Para assinar');
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas', env: 3 });
    await p.evaluate(() => { location.hash = '#/documentos'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Documentos');
    check('AC2 em #/documentos: "Documentos" aceso e "Para assinar" não', (await cur('Documentos')) === 'page' && (await cur('Para assinar')) === null);
    d.fake.state.mode = M({ get: 'enviado', inboxSign: 'faixas', inboxFundos: 'faixas' });
    await p.evaluate(() => { location.hash = '#/documentos/e0000000-0000-4000-8000-000000000001'; }); await wait(p, () => document.querySelector('.det-grid'));
    check('AC2 no Detalhe por UUID: "Documentos" aceso e "Para assinar" não (regressão da 2.2)', (await cur('Documentos')) === 'page' && (await cur('Para assinar')) === null);
    await p.evaluate(() => { location.hash = '#/documentos/para-assinar/x'; }); await wait(p, () => /Página não encontrada/.test(document.querySelector('#view h1').textContent));
    check('AC2 #/documentos/para-assinar/x cai em "Página não encontrada" com saída', /Página não encontrada/.test(await text(p, '#view h1')) && (await p.locator('#view a').count()) > 0);
    check('AC2 sem erro de JS e nenhum pedido externo (CSP)', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  // ================================================================================================ AC3
  await t('AC3 faixas, contadores, itens e datas', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { inboxSign: 'faixas', inboxFundos: 'faixas' });
    check('AC3 três faixas com contador, na ordem agora, vez, feito', (await faixaTxt(p)).join('|') === 'Para assinar agora (2)|Aguardando a sua vez (2)|Já assinados (2)', await faixaTxt(p));
    check('AC3 .page-sub "2 documentos aguardando a sua assinatura"', (await text(p, '.page-sub')) === '2 documentos aguardando a sua assinatura', await text(p, '.page-sub'));
    check('AC3 uma lista por faixa (ul) e cada faixa é uma section rotulada pelo h2', (await p.locator('section.ins-faixa[aria-labelledby]').count()) === 3 && (await p.locator('ul.ins-lista').count()) === 3);
    const agora = await text(p, '.ins-faixa:nth-of-type(1) .ins-item:nth-child(1)');
    check('AC3 item Sign "agora": nome, "Enviado por", código, selo, "Enviado em" e "Vence em"', /^Contrato 1 Enviado por Remetente 1 Código do documento \(início\): c0de1abcdef/.test(agora) && /Aguardando a sua assinatura/.test(agora) && /Enviado em \d\d\/\d\d\/\d{4}/.test(agora) && /Vence em \d\d\/\d\d\/\d{4}/.test(agora), agora);
    const fundo = await text(p, '.ins-faixa:nth-of-type(1) .ins-item:nth-child(2)');
    check('AC3 item Fundos "agora": "Fundo Fundo 1" e sem "Vence em"', /Termo 1 Fundo Fundo 1/.test(fundo) && !/Vence em/.test(fundo), fundo);
    const vez = await text(p, '.ins-faixa:nth-of-type(2) .ins-item:nth-child(1)');
    check('AC3 item "vez" (Sign): selo, frase neutra, sem botão', /Ainda não é a sua vez/.test(vez) && /Você receberá o convite quando for a sua vez\./.test(vez) && (await p.locator('.ins-faixa:nth-of-type(2) button').count()) === 0, vez);
    const draft = await text(p, '.ins-faixa:nth-of-type(2) .ins-item:nth-child(2)');
    check('AC3 item Fundos draft: "Ainda não liberado para assinatura", sem frase e sem botão', /Ainda não liberado para assinatura/.test(draft) && !/convite/.test(draft), draft);
    const feito = await text(p, '.ins-faixa:nth-of-type(3) .ins-item:nth-child(1)');
    check('AC3 item assinado: selo "Você assinou" e "Você assinou em dd/mm/aaaa HH:mm"; sem "Vence em"', /Você assinou/.test(feito) && /Você assinou em \d\d\/\d\d\/\d{4} \d\d:\d\d/.test(feito) && !/Vence em/.test(feito), feito);
    check('AC3 botão "Assinar" só nos 2 itens "agora" (aria-label com o nome)', (await btns(p)) === 2 && (await p.$$eval('.ins-acao button', (a) => a.map((x) => x.getAttribute('aria-label')))).join('|') === 'Assinar Contrato 1|Assinar Termo 1');
    check('AC3 aviso do token uma vez na faixa "agora", ligado por aria-describedby', (await text(p, '#ins-ajuda')) === 'Ao abrir, o link enviado por e-mail deixa de valer. Use sempre este botão.' && (await p.getAttribute('.ins-acao button', 'aria-describedby')) === 'ins-ajuda');
    check('AC3 todo <time> com datetime ISO válido', await p.$$eval('.ins-item time', (a) => a.length >= 6 && a.every((x) => !Number.isNaN(Date.parse(x.getAttribute('datetime'))))));
    await varre(p, 'faixas');
    // só uma faixa
    await recarrega(d, { inboxSign: 'so_agora', inboxFundos: 'vazio' });
    check('AC3 só uma faixa: as outras não são desenhadas; sub "1 documento aguardando a sua assinatura"', (await faixaTxt(p)).join() === 'Para assinar agora (1)' && (await text(p, '.page-sub')) === '1 documento aguardando a sua assinatura');
    // todos os status
    await recarrega(d, { inboxSign: 'todos', inboxFundos: 'todos' });
    check('AC3 todos os status: 11 itens; desconhecidos (declined, weird, ausente) sem botão e com "Situação desconhecida"', (await itens(p)) === 11 && (await p.locator('.ins-sit .tag', { hasText: 'Situação desconhecida' }).count()) === 5 && (await btns(p)) === 2, [await itens(p), await btns(p)]);
    check('AC3 "Atualize a lista mais tarde." nos desconhecidos', (await p.locator('.ins-expl', { hasText: 'Atualize a lista mais tarde.' }).count()) === 5);
    await varre(p, 'todos os status');
    // estranho: dados ausentes
    await recarrega(d, { inboxSign: 'estranho', inboxFundos: 'vazio' });
    const tx = await text(p, '#view');
    check('AC3 dados ausentes: itens com id inválido descartados (4 de 8); nome vazio vira "Documento sem nome"', (await itens(p)) === 4 && /Documento sem nome/.test(tx), await itens(p));
    check('AC3 data inválida ou ausente some, nunca "Invalid Date"; from/fund nulo omite a linha; código ausente omite a linha', !/Invalid Date|null|undefined/.test(tx) && (await p.locator('.ins-item', { hasText: 'مستند' }).locator('.ins-origem').count()) === 0 && (await p.locator('.ins-item', { hasText: 'مستند' }).locator('.ins-cod').count()) === 0);
    await varre(p, 'dados ausentes');
    // vazio
    await recarrega(d, { inboxSign: 'vazio', inboxFundos: 'vazio' });
    check('AC3/AC10 vazio: título, texto e "Ir para Documentos" exatos; sub sem documentos', /^Nenhum documento para assinar Aqui aparecem os documentos enviados para o e-mail da sua conta\. Documentos cancelados ou com o prazo vencido não aparecem\. Ir para Documentos$/.test(await text(p, '.ins-corpo')) && (await p.getAttribute('.ins-corpo a.btn', 'href')) === '#/documentos' && (await text(p, '.page-sub')) === 'Nenhum documento aguardando a sua assinatura agora.', await text(p, '.ins-corpo'));
    await varre(p, 'vazio');
    await p.click('.ins-corpo a.btn'); await wait(p, () => location.hash === '#/documentos');
    check('AC3 "Ir para Documentos" leva a #/documentos', (await hash(p)) === '#/documentos');
  });

  // ================================================================================================ AC4 + AC13
  await t('AC4 e AC13 CPF ausente, XSS e privacidade', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { inboxSign: 'estranho', inboxFundos: 'estranho' });
    const dump = await p.evaluate(() => JSON.stringify({ body: document.documentElement.outerHTML, ls: { ...localStorage }, ss: { ...sessionStorage }, title: document.title, url: location.href }));
    check('AC4 nenhum CPF (11 dígitos, pontuado, e-mail vazado, token ou PDF do payload) no DOM, storage, URL ou título', !dump.includes(CPF_INBOX) && !dump.includes('390.533.447-05') && !dump.includes('vazado@') && !dump.includes('env_' + 'a'.repeat(64)) && !dump.includes('JVBERi'), '');
    check('AC4 não existe campo, botão ou texto de CPF na tela', (await p.locator('.ins input').count()) === 0 && !/CPF/i.test(await text(p, '.ins')));
    check('AC4 nenhum data-* nem title nos itens', (await p.$$eval('.ins [title]', (a) => a.length)) === 0 && (await p.$$eval('.ins *', (a) => a.every((e) => ![...e.attributes].some((x) => x.name.startsWith('data-'))))));
    check('AC4 console sem CPF, nomes, remetentes nem tokens', !d.consoleAll.some((c) => /39053344705|390\.533|vazado|script|Contrato|Termo|env_|col_/.test(c)), d.consoleAll.slice(0, 3));
    check('AC13 <script> e <img onerror> aparecem LITERAIS; window.__xss nulo; nenhum script/img novo no DOM da tela', (await p.evaluate(() => window.__xss === undefined && !document.querySelector('#view script, #view img[src="x"]'))) && /<script>window\.__xss=1<\/script>/.test(await text(p, '.ins-nome')) && /<img src=x onerror=window\.__xss=2>/.test(await text(p, '.ins-origem')));
    check('AC13 aspas, emoji e RTL literais; nomes com dir=auto', /"aspas" 'simples' 😀/.test(await text(p, '#view')) && (await p.$$eval('.ins-nome', (a) => a.every((x) => x.getAttribute('dir') === 'auto'))));
    check('AC13 nome de documento, remetente e fundo fora de URL, título e storage', !(await p.evaluate(() => JSON.stringify([location.href, document.title, { ...localStorage }, { ...sessionStorage }]))).match(/Contrato|Termo|script|Remetente|Fundo/));
  });

  // ================================================================================================ AC5 e AC6
  for (const [origem, mode, fn, pre, idf] of [['Sign', { inboxSign: 'n5', inboxFundos: 'vazio' }, 'sign_env_my_link', 'env_', SID], ['Fundos', { inboxSign: 'vazio', inboxFundos: 'n5' }, 'sign_my_link', 'col_', FID]]) {
    await t(`AC5/AC6 abrir (${origem})`, open, { width: 1280 }, async (d) => {
      const p = d.page; const urls = await interceptar(d);
      await abre(d, { ...mode, inboxLinkDelay: 700 });
      const I = d.fake.state.inbox;
      check(`AC5 ${origem}: n5 tem 2 itens "agora" (2 botões) e os demais sem botão`, (await btns(p)) === 2 && (await itens(p)) === 5, [await btns(p), await itens(p)]);
      const b = p.locator('.ins-acao button').first();
      await b.dblclick();
      await wait(p, () => document.querySelector('.ins-acao button[aria-busy=true]'));
      const durante = await p.evaluate(() => { const bs = [...document.querySelectorAll('.ins-acao button')]; return { busy: bs[0].getAttribute('aria-busy'), txt: bs[0].textContent, lab: bs[0].getAttribute('aria-label'), outros: bs.slice(1).map((x) => x.getAttribute('aria-disabled')), atu: document.querySelector('#ins-atualizar').getAttribute('aria-disabled') }; });
      check(`AC5 ${origem}: durante a chamada o botão tem aria-busy e "Abrindo…"; os demais "Assinar" e "Atualizar" aria-disabled`, durante.busy === 'true' && durante.txt === 'Abrindo…' && /^Abrindo /.test(durante.lab) && durante.outros.every((x) => x === 'true') && durante.atu === 'true', durante);
      await p.keyboard.press('Enter'); await p.keyboard.press('Space'); /* repetidos durante a chamada */
      await wait(p, () => location.pathname === '/assinar.html', null, 8000).catch(() => {});
      check(`AC5 ${origem}: clique duplo, Enter e Espaço repetidos = exatamente 1 chamada a ${fn}`, I.links.length === 1 && I.links[0].fn === fn, I.links.map((x) => x.fn));
      check(`AC5 ${origem}: corpo da chamada exatamente { p_signer: id do signatário }`, JSON.stringify(I.links[0].body) === JSON.stringify({ p_signer: idf(1) }), I.links[0].body);
      const u = new URL(urls[0] || 'http://x/');
      check(`AC5 ${origem}: navega (mesma aba) a <origem>/assinar.html?t=${pre}… com 64 hex`, urls.length === 1 && u.origin === d.origin && u.pathname === '/assinar.html' && u.searchParams.get('t') === I.tokens[0] && u.searchParams.get('t').startsWith(pre) && hex.test(u.searchParams.get('t').slice(4)), urls);
      check(`AC5 ${origem}: o token não está em console, storage nem na URL do Sign`, !d.consoleAll.some((c) => c.includes(I.tokens[0])) && !(await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).includes(I.tokens[0].slice(4)));
      await p.goBack(); await wait(p, () => location.hash === '#/documentos/para-assinar' && document.querySelector('.ins-item'), null, 15000);
      const volta = await p.evaluate(() => ({ busy: !!document.querySelector('.ins-acao button[aria-busy]'), txt: [...document.querySelectorAll('.ins-acao button')].map((x) => x.textContent).join() }));
      check(`AC5 ${origem}: ao voltar (Voltar do navegador) a Inbox é lida de novo e o botão não fica preso em "Abrindo…"`, !volta.busy && volta.txt === 'Assinar,Assinar', volta);
      check(`AC5 ${origem}: depois de voltar o token não aparece na URL, no DOM nem no título`, !(await p.evaluate((tk) => document.documentElement.outerHTML.includes(tk) || location.href.includes(tk) || document.title.includes(tk), I.tokens[0])));
    });
  }

  // ================================================================================================ AC7
  await t('AC7 token com formato inválido', open, { width: 1280 }, async (d) => {
    const p = d.page; const urls = await interceptar(d);
    for (const [orig, modo] of [['sign', 'curto'], ['sign', 'prefixo'], ['sign', 'maiuscula'], ['sign', 'badBody'], ['fundos', 'curto'], ['fundos', 'prefixo']]) {
      await reabre(d, { inboxSign: orig === 'sign' ? 'so_agora' : 'vazio', inboxFundos: orig === 'fundos' ? 'so_agora' : 'vazio', inboxLink: { [orig]: modo } });
      await p.click('.ins-acao button');
      await wait(p, () => document.querySelector('#ins-res [role=alert]'));
      const txt = await text(p, '#ins-res');
      check(`AC7 ${orig}/${modo}: nada é aberto, mensagem genérica, botão volta e nenhum token no DOM`, urls.length === 0 && /^Não foi possível abrir agora\. Tente de novo\. Dispensar$/.test(txt) && !(await p.locator('.ins-acao button[aria-busy]').count()) && !(await p.evaluate(() => /(env|col)_[0-9a-fA-F]{20}/.test(document.documentElement.outerHTML))), [urls, txt]);
    }
  });

  // ================================================================================================ AC8
  await t('AC8 erros de "Assinar"', open, { width: 1280 }, async (d) => {
    const p = d.page; const urls = await interceptar(d);
    const casos = [['not_open', 'Este documento não está mais disponível para assinatura. Ele pode ter sido cancelado, ter vencido ou já ter sido assinado.', true], ['not_found', 'Este documento não está mais disponível para assinatura. Ele pode ter sido cancelado, ter vencido ou já ter sido assinado.', true],
      ['not_your_turn', 'Ainda não é a sua vez de assinar este documento.', true], ['email_not_confirmed', 'Confirme seu e-mail para assinar.', true], [429, 'Muitas tentativas. Aguarde um pouco e tente de novo.', false],
      [500, 'Não foi possível abrir agora. Tente de novo.', false], ['abort', 'Não foi possível abrir agora. Tente de novo.', false]];
    for (const [modo, msg, reler] of casos) {
      await reabre(d, { inboxSign: 'so_agora', inboxFundos: 'vazio', inboxLink: { sign: modo } });
      const antes = n(d, 'sign_env_inbox'); const antesF = n(d, 'sign_my_documents'); const l0 = d.fake.state.inbox.links.length;
      await p.click('.ins-acao button');
      await wait(p, () => document.querySelector('#ins-res [role=alert]'));
      await p.waitForTimeout(500);
      const txt = await text(p, '#ins-res');
      check(`AC8 ${modo}: texto exato da RN8, role=alert e "Dispensar"`, txt.startsWith(msg) && txt.endsWith('Dispensar') && (await p.getAttribute('#ins-res .banner', 'role')) === 'alert', txt);
      check(`AC8 ${modo}: ${reler ? 'a lista é relida 1 vez (as duas fontes)' : 'a lista NÃO é relida'}; 1 chamada ao link; nada aberto; foco na mensagem`, n(d, 'sign_env_inbox') - antes === (reler ? 1 : 0) && n(d, 'sign_my_documents') - antesF === (reler ? 1 : 0) && d.fake.state.inbox.links.length - l0 === 1 && urls.length === 0 && (await ativo(p)).startsWith('DIV:'), [n(d, 'sign_env_inbox') - antes, d.fake.state.inbox.links.length - l0, await ativo(p)]);
      if (modo === 'email_not_confirmed') check('AC8 email_not_confirmed oferece "Ir para Conta" (#/conta/perfil)', (await p.getAttribute('#ins-res a.btn', 'href')) === '#/conta/perfil');
      await p.click('#ins-res button');
      check(`AC8 ${modo}: "Dispensar" some com a mensagem e devolve o foco ao "Assinar"`, (await p.locator('#ins-res .banner').count()) === 0 && (await ativo(p)).startsWith('BUTTON:Assinar'), await ativo(p));
      check(`AC8 ${modo}: o botão "Assinar" está pronto de novo (sem aria-busy)`, (await p.locator('.ins-acao button[aria-busy]').count()) === 0);
    }
  });
  await t('AC8b releitura tira o item que mudou', open, { width: 1280 }, async (d) => {
    const p = d.page; await interceptar(d);
    const fx = require('./fake-sign.cjs').inboxFx;
    await abre(d, { inboxSign: (k) => (k === 1 ? fx('sign', 'so_agora') : []), inboxFundos: 'vazio', inboxLink: { sign: 'not_open' } });
    await p.click('.ins-acao button'); await wait(p, () => document.querySelector('#ins-res [role=alert]') && !document.querySelector('.ins-item'));
    check('AC8 not_open: a lista relida já não tem o documento (vazio) e a mensagem fica', (await itens(p)) === 0 && /não está mais disponível/.test(await text(p, '#ins-res')) && /Nenhum documento para assinar/.test(await text(p, '.ins-corpo')));
  });
  await t('AC8c 401 ao abrir leva a #/entrar e volta', open, { width: 1280 }, async (d) => {
    const p = d.page; await interceptar(d);
    await abre(d, { inboxSign: 'so_agora', inboxFundos: 'vazio', inboxLink: { sign: 401 } });
    await p.click('.ins-acao button'); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert, .sg-msg'));
    check('AC8 401: aviso "Sua sessão terminou. Entre de novo para continuar." e a chamada não se repete sozinha', /Sua sessão terminou\. Entre de novo para continuar\./.test(await text(p, '#sign')) && d.fake.state.inbox.links.length === 1);
    d.fake.state.mode = M({ inboxSign: 'so_agora', inboxFundos: 'vazio' });
    await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos/para-assinar' && document.querySelector('.ins-item'));
    check('AC8 401: depois do login volta à Inbox', (await hash(p)) === H);
  });
  await t('AC8d aal2_required ao abrir leva ao código e volta', open, { width: 1280 }, async (d) => {
    const p = d.page; await interceptar(d);
    d.fake.state.mode = M({ inboxSign: 'so_agora', inboxFundos: 'vazio' });
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await wait(p, () => document.querySelector('#codigo'));
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, () => /^#\/documentos/.test(location.hash) && document.querySelector('.shell h1'));
    await p.evaluate((h) => { location.hash = h; }, H); await pronta(p);
    d.fake.state.mode = M({ inboxSign: 'so_agora', inboxFundos: 'vazio', inboxLink: { sign: 'aal2_required' }, inboxLinkN: 1 });
    await p.click('.ins-acao button'); await wait(p, () => document.querySelector('#codigo'));
    check('AC8 aal2_required: vai à etapa do código, sem mensagem de erro de "Assinar" e sem repetir a chamada', !!(await p.$('#codigo')) && d.fake.state.inbox.links.length === 1);
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, (h) => location.hash === h && document.querySelector('.ins-item'), H);
    check('AC8 aal2_required: depois do código volta à Inbox e o botão está livre', (await hash(p)) === H && (await p.locator('.ins-acao button[aria-busy]').count()) === 0 && d.fake.state.inbox.links.length === 1);
  });

  // ================================================================================================ AC9
  await t('AC9 duas fontes com falha independente', open, { width: 1280 }, async (d) => {
    const p = d.page;
    await abre(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { sign: 500 } });
    check('AC9 Sign falha, Fundos funciona: itens de Fundos visíveis e aviso do Sign com "Tentar de novo"', (await itens(p)) === 3 && /Não foi possível carregar seus documentos do Lottus Sign agora\./.test(await text(p, '.ins-avisos')) && (await p.getAttribute('.ins-avisos .banner', 'role')) === 'status', await text(p, '.ins-avisos'));
    check('AC9 não há estado de erro total nem esconde os documentos de Fundos', (await p.locator('.ins-corpo [role=alert]').count()) === 0 && /Termo 1/.test(await text(p, '.ins-corpo')));
    const fs0 = n(d, 'sign_my_documents'), ss0 = n(d, 'sign_env_inbox');
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas' });
    await p.click('.ins-avisos button'); await wait(p, () => !document.querySelector('.ins-avisos .banner') && document.querySelectorAll('.ins-item').length === 6);
    check('AC9 "Tentar de novo" relê SÓ o Sign (Fundos não é relido) e o foco vai ao h1', n(d, 'sign_env_inbox') - ss0 === 1 && n(d, 'sign_my_documents') === fs0 && (await ativo(p)) === 'H1:Documentos para assinar', [n(d, 'sign_env_inbox') - ss0, n(d, 'sign_my_documents') - fs0, await ativo(p)]);
    await recarrega(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { fundos: 500 } });
    check('AC9 o inverso: Fundos falha, Sign funciona: 3 itens e aviso de fundos', (await itens(p)) === 3 && /Não foi possível carregar seus documentos de fundos agora\./.test(await text(p, '.ins-avisos')));
    const s1 = n(d, 'sign_env_inbox'), f1 = n(d, 'sign_my_documents');
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { fundos: 500 } });
    await p.click('.ins-avisos button');
    await p.waitForTimeout(600);
    check('AC9 nova falha da fonte: continua o aviso; só Fundos foi relido', n(d, 'sign_my_documents') - f1 === 1 && n(d, 'sign_env_inbox') === s1 && /fundos/.test(await text(p, '.ins-avisos')));
    // as duas falham
    await recarrega(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { sign: 500, fundos: 500 } });
    check('AC9 as duas falham: erro total (role=alert) com texto geral e "Tentar de novo"; sem aviso de fonte', /^Não foi possível carregar seus documentos agora\. Tente de novo\. Tentar de novo$/.test(await text(p, '.ins-corpo')) && (await p.getAttribute('.ins-corpo .banner', 'role')) === 'alert' && (await p.locator('.ins-avisos .banner').count()) === 0, await text(p, '.ins-corpo'));
    const s2 = n(d, 'sign_env_inbox'), f2 = n(d, 'sign_my_documents');
    await p.dblclick('.ins-corpo button'); await p.waitForTimeout(500);
    check('AC9/AC10 "Tentar de novo" com duplo clique = 1 requisição por fonte; nova falha leva o foco à mensagem', n(d, 'sign_env_inbox') - s2 === 1 && n(d, 'sign_my_documents') - f2 === 1 && (await p.evaluate(() => document.activeElement.getAttribute('role'))) === 'alert', [n(d, 'sign_env_inbox') - s2, n(d, 'sign_my_documents') - f2, await ativo(p)]);
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas' });
    await p.click('.ins-corpo button'); await wait(p, () => document.querySelectorAll('.ins-item').length === 6);
    check('AC10 "Tentar de novo" com sucesso leva o foco ao h1', (await ativo(p)) === 'H1:Documentos para assinar', await ativo(p));
  });
  await t('AC9b leituras em paralelo e resposta antiga descartada', open, { width: 1280 }, async (d) => {
    const p = d.page; const fx = require('./fake-sign.cjs').inboxFx;
    await abre(d, { inboxSign: 'vazio', inboxFundos: 'vazio', inboxDelay: { sign: 700, fundos: 700 } });
    await recarrega(d, { inboxSign: 'vazio', inboxFundos: 'vazio', inboxDelay: { sign: 700, fundos: 700 } });
    const rd = d.fake.state.inbox.reads.slice(-2);
    check('AC9 as duas chamadas saem em paralelo (a segunda parte antes de a primeira responder)', rd.length === 2 && Math.max(rd[0].t0, rd[1].t0) < Math.min(rd[0].t1, rd[1].t1) && Math.abs(rd[0].t0 - rd[1].t0) < 150, rd);
    // resposta atrasada: a leitura 2 (lenta) devolveria o item antigo; sai da rota e volta antes dela chegar
    const antigo = fx('sign', 'so_agora').map((x) => ({ ...x, name: 'ITEM ANTIGO' })); const novo = fx('sign', 'so_agora').map((x) => ({ ...x, name: 'ITEM NOVO' }));
    d.fake.state.mode = M({ inboxSign: (k) => (k === 2 ? antigo : novo), inboxFundos: 'vazio' });
    await p.reload(); await pronta(p);
    d.fake.state.mode.inboxDelay = { sign: 1500 };
    await p.click('#ins-atualizar'); await p.waitForTimeout(150);
    d.fake.state.mode.inboxDelay = {};
    await p.evaluate(() => { location.hash = '#/plano'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Plano e uso');
    await p.evaluate((h) => { location.hash = h; }, H); await wait(p, () => document.querySelector('.ins-item'));
    await p.waitForTimeout(1800);
    check('AC9 a resposta atrasada de uma leitura antiga é descartada (0 render do item antigo)', /ITEM NOVO/.test(await text(p, '.ins-corpo')) && !/ITEM ANTIGO/.test(await text(p, '#view')), await text(p, '.ins-corpo'));
  });
  await t('AC9c Atualizar', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { inboxSign: 'faixas', inboxFundos: 'faixas' });
    const s0 = n(d, 'sign_env_inbox'), f0 = n(d, 'sign_my_documents');
    check('AC9 ao montar: exatamente 1 leitura por fonte', s0 === 1 && f0 === 1, [s0, f0]);
    await p.click('#ins-atualizar'); await wait(p, () => /Atualizado às \d\d:\d\d/.test(document.querySelector('.ins-status').textContent));
    check('AC9 "Atualizar": 1 leitura por fonte, foco no botão e anúncio "Atualizado às HH:mm" em role=status', n(d, 'sign_env_inbox') - s0 === 1 && n(d, 'sign_my_documents') - f0 === 1 && (await ativo(p)) === 'BUTTON:Atualizar' && (await p.getAttribute('.ins-status', 'role')) === 'status', await ativo(p));
  });

  // ================================================================================================ AC10
  await t('AC10 estados', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas', inboxDelay: { sign: 1500, fundos: 1500 } });
    await d.go('#/entrar'); await login(p, 'pronto@teste.example', PW);
    await p.waitForFunction(() => /^#\/documentos/.test(location.hash) && document.querySelector('.shell'));
    await p.evaluate((h) => { location.hash = h; }, H); await wait(p, () => document.querySelector('.ins'));
    check('AC10 carregando: role=status com rótulo e "Atualizar" desativado; sem sub', (await p.getAttribute('.ins-corpo .spinner', 'role')) === 'status' && (await p.getAttribute('.ins-corpo .spinner', 'aria-label')) === 'Carregando documentos para assinar' && (await p.locator('#ins-atualizar:disabled').count()) === 1);
    await varre(p, 'carregando'); await pronta(p);
    const erros = [['abort', 'Sem conexão. Verifique a internet e tente de novo.'], [500, 'Não foi possível carregar seus documentos agora. Tente de novo.'], [429, 'Muitas tentativas. Aguarde um pouco e tente de novo.'], ['badBody', 'Não foi possível carregar seus documentos agora. Tente de novo.']];
    for (const [modo, msg] of erros) {
      await recarrega(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { sign: modo, fundos: modo } });
      check(`AC10 erro total (${modo}): texto do tipo, role=alert e "Tentar de novo"; menu segue`, (await text(p, '.ins-corpo')).startsWith(msg) && (await p.getAttribute('.ins-corpo .banner', 'role')) === 'alert' && (await p.locator('.nav-btn').count()) >= 3, await text(p, '.ins-corpo'));
      await varre(p, 'erro ' + modo);
    }
    await recarrega(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { sign: 'email_not_confirmed', fundos: 'email_not_confirmed' } });
    check('AC10 e-mail não confirmado: texto e "Ir para Conta"', /^Confirme seu e-mail para ver seus documentos para assinar\. Ir para Conta$/.test(await text(p, '.ins-corpo')) && (await p.getAttribute('.ins-corpo a.btn', 'href')) === '#/conta/perfil', await text(p, '.ins-corpo'));
    await varre(p, 'email não confirmado');
    await recarrega(d, { inboxSign: 'faixas', inboxFundos: 'faixas', inboxFail: { sign: 403, fundos: 403 } });
    check('AC10 403: "Você não tem acesso a esta lista." e "Ir para Documentos"', /^Você não tem acesso a esta lista\. Ir para Documentos$/.test(await text(p, '.ins-corpo')) && (await p.getAttribute('.ins-corpo a.btn', 'href')) === '#/documentos', await text(p, '.ins-corpo'));
    // módulo que não baixa
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'faixas' });
    await p.evaluate(() => { location.hash = '#/plano'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Plano e uso');
    await d.ctx.route(/\/js\/views\/inbox\.js/, (r) => r.abort());
    await p.reload(); await wait(p, () => location.hash === '#/plano'); await p.evaluate((h) => { location.hash = h; }, H);
    await wait(p, () => document.querySelector('#view [role=alert] button'));
    check('AC10 módulo que não baixa: erro com texto, role=alert, título e "Tentar de novo"', /Não foi possível abrir esta tela agora\. Tente de novo\./.test(await text(p, '#view')) && (await text(p, '#view h1')) === 'Documentos para assinar');
    await d.ctx.unroute(/\/js\/views\/inbox\.js/);
    await p.click('#view [role=alert] button'); await wait(p, () => document.querySelectorAll('.ins-item').length === 6);
    check('AC10 depois de "Tentar de novo" o módulo carrega e a lista aparece', (await itens(p)) === 6);
  });

  // ================================================================================================ AC11
  await t('AC11a entrada fria e retorno', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'vazio' });
    await d.go(H); await wait(p, () => location.hash === '#/entrar');
    check('AC11a sem sessão: #/entrar com "Entre na sua conta para ver o documento." (não "sessão terminou")', /Entre na sua conta para ver o documento\./.test(await text(p, '#sign')) && !/Sua sessão terminou/.test(await text(p, '#sign')), (await text(p, '#sign')).slice(0, 120));
    check('AC11a o destino guardado é só o marcador de rota', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === H);
    await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos/para-assinar' && document.querySelector('.ins-item'));
    check('AC11a depois do login cai na Inbox, não em #/documentos; destino consumido', (await hash(p)) === H && (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === null);
  });
  await t('AC11b sessão expirada durante o uso', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { inboxSign: 'faixas', inboxFundos: 'vazio' });
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'vazio', inboxFail: { sign: 401, fundos: 401 } });
    await p.click('#ins-atualizar'); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert, .sg-msg'));
    check('AC11b leitura com 401: aviso "Sua sessão terminou. Entre de novo para continuar."', /Sua sessão terminou\. Entre de novo para continuar\./.test(await text(p, '#sign')));
    d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'vazio' });
    await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos/para-assinar' && document.querySelector('.ins-item'));
    check('AC11b depois do login volta à Inbox', (await hash(p)) === H);
  });
  await t('AC11c MFA (aal1)', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'vazio' });
    await d.go(H); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'mfa@teste.example', PW); await wait(p, () => document.querySelector('#codigo'));
    check('AC11c conta com MFA: etapa do código; destino guardado', !!(await p.$('#codigo')) && (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === H);
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, () => location.hash === '#/documentos/para-assinar' && document.querySelector('.ins-item'));
    check('AC11c depois do código cai na Inbox', (await hash(p)) === H);
  });
  await t('AC11d onboarding pendente guarda o destino', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = M({ inboxSign: 'faixas', inboxFundos: 'vazio' });
    await d.go(H); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'ok@teste.example', PW); await wait(p, () => /^#\/onboarding/.test(location.hash));
    check('AC11d onboarding pendente: vai ao onboarding e o destino da Inbox continua guardado (a conclusão do onboarding até a Inbox NÃO foi percorrida neste teste)', /^#\/onboarding/.test(await hash(p)) && (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === H);
  });

  // ================================================================================================ AC12
  await t('AC12 muitos dados', open, { width: 1280 }, async (d) => {
    const p = d.page; const fx = require('./fake-sign.cjs').inboxFx;
    await abre(d, { inboxSign: 'n200', inboxFundos: 'vazio' });
    check('AC12 200 itens: 50 por faixa e "Mostrar mais 17" nas duas primeiras (67), "Mostrar mais 16" na terceira (66)', (await itens(p)) === 150 && (await p.$$eval('.ins-mais button', (a) => a.map((x) => x.textContent))).join('|') === 'Mostrar mais 17|Mostrar mais 17|Mostrar mais 16' && (await faixaTxt(p)).join('|') === 'Para assinar agora (67)|Aguardando a sua vez (67)|Já assinados (66)', await faixaTxt(p));
    const nomes = await p.$$eval('.ins-faixa:nth-of-type(1) .ins-nome', (a) => a.map((x) => x.textContent));
    const srv = fx('sign', 'n200').filter((x) => x.status === 'pending' && !x.waiting).slice(0, 50).map((x) => x.name);
    check('AC12 ordem igual à do servidor (a primeira faixa)', JSON.stringify(nomes) === JSON.stringify(srv));
    await p.locator('.ins-mais button').first().click();
    check('AC12 "Mostrar mais": a faixa passa a 67 itens', (await p.locator('.ins-faixa:nth-of-type(1) .ins-item').count()) === 67);
    check('AC12 foco no primeiro item novo', (await ativo(p)) === 'BUTTON:Assinar Contrato 151', await ativo(p));
    check('AC12 anúncio "Mostrando 67 de 67" e a faixa fica sem botão "Mostrar mais"', (await text(p, '.ins-status')) === 'Mostrando 67 de 67' && (await p.locator('.ins-mais').count()) === 2);
    // 1.000 itens: sem tarefa longa > 200 ms
    await p.evaluate(() => { window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* sem longtask */ } });
    d.fake.state.mode = M({ inboxSign: 'n1000', inboxFundos: 'vazio' });
    const t0r = Date.now(); await p.click('#ins-atualizar'); await wait(p, () => document.querySelector('.ins-h') && /\(334\)/.test(document.querySelector('.ins-h').textContent));
    const ms = Date.now() - t0r; const longas = await p.evaluate(() => window.__long);
    check('AC12 1.000 itens: 200 itens desenhados (a faixa "agora" mantém os 100 já mostrados; as outras 50) e nenhuma tarefa longa > 200 ms', (await itens(p)) === 200 && longas.every((x) => x <= 200), longas);
    res(`1.000 itens: Atualizar até a lista pronta ${ms} ms (inclui a rede local e o fake); tarefas longas: ${JSON.stringify(longas)}`);
    await varre(p, '200/1000 itens');
  });

  // ================================================================================================ AC15 + AC16
  const LARG = [320, 360, 375, 768, 1024, 1280, 1920, 2560];
  const ESTADOS = [
    ['sucesso', { inboxSign: 'faixas', inboxFundos: 'faixas' }], ['uma-faixa', { inboxSign: 'so_agora', inboxFundos: 'vazio' }], ['vazio', { inboxSign: 'vazio', inboxFundos: 'vazio' }],
    ['erro-total', { inboxSign: 'vazio', inboxFundos: 'vazio', inboxFail: { sign: 500, fundos: 500 } }], ['parcial', { inboxSign: 'faixas', inboxFundos: 'vazio', inboxFail: { fundos: 500 } }],
    ['sem-permissao', { inboxFail: { sign: 'email_not_confirmed', fundos: 'email_not_confirmed' } }], ['n200', { inboxSign: 'n200', inboxFundos: 'vazio' }], ['longos', { inboxSign: 'longos', inboxFundos: 'longos' }],
    ['abrindo', { inboxSign: 'n5', inboxFundos: 'vazio', inboxLinkDelay: 4000 }], ['erro-abrir', { inboxSign: 'n5', inboxFundos: 'vazio', inboxLink: { sign: 'not_open' } }],
  ];
  for (const w of LARG) {
    await t(`AC15 capturas e medidas ${w}px`, open, { width: w, height: w >= 1920 ? 1080 : 800 }, async (d) => {
      const p = d.page; await interceptar(d);
      await abre(d, ESTADOS[0][1]);
      for (const tema of ['light', 'dark']) {
        await d.setTheme(tema); const tn = tema === 'dark' ? 'escuro' : 'claro';
        for (const [nome, mode] of ESTADOS) {
          d.fake.state.mode = M(mode);
          await p.evaluate(() => { location.hash = '#/plano'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Plano e uso');
          await p.evaluate((h) => { location.hash = h; }, H); await wait(p, () => document.querySelector('.ins'));
          if (nome === 'abrindo' || nome === 'erro-abrir') { await pronta(p); await p.click('.ins-acao button'); await wait(p, (nm) => nm === 'abrindo' ? document.querySelector('.ins-acao button[aria-busy=true]') : document.querySelector('#ins-res [role=alert]'), nome); await p.waitForTimeout(300); } else await pronta(p);
          await p.waitForTimeout(120);
          await p.screenshot({ path: path.join(SHOTS, `ins-${nome}-${w}-${tn}.png`), fullPage: nome !== 'n200' });
          const o = await overflow(p);
          check(`AC15 ${w} ${tn} ${nome}: sem rolagem horizontal (largura do documento = janela) e nada fora da borda`, !o.hscroll && o.over.length === 0, o);
          if (['sucesso', 'n200', 'longos'].includes(nome)) check(`AC15 ${w} ${tn} ${nome}: selos, textos e datas dentro da própria coluna do item (sem sobreposição)`, await p.evaluate(() => [...document.querySelectorAll('.ins-item')].every((li) => [...li.children].every((c) => c.scrollWidth <= c.clientWidth + 1) && [...li.querySelectorAll('.ins-sit .tag')].every((g) => g.getBoundingClientRect().right <= g.closest('.ins-sit').getBoundingClientRect().right + 1))));
          if (w <= 1023 && ['sucesso', 'erro-total', 'parcial', 'erro-abrir', 'n200'].includes(nome)) { const peq = await alvos(p, 44); check(`AC15 ${w} ${tn} ${nome}: alvos de toque >= 44 px de altura (todos os botões e links-botão da tela)`, peq.length === 0, peq); }
          if (nome === 'sucesso') { await varre(p, `${w} ${tn}`); const c = await contraste(p, '.ins-sit .tag.muted'); check(`AC15 ${w} ${tn}: contraste do selo muted >= 4,5:1`, c !== null && c >= 4.5, c); }
        }
      }
      if (w === 320 || w === 1280) { const peq = await alvos(p, 44); res(`${w}px: botões abaixo de 44 px de lado (informativo): ${JSON.stringify(peq)}`); }
    });
  }
  await t('AC16 teclado', open, { width: 1280 }, async (d) => {
    const p = d.page; await interceptar(d); await abre(d, { inboxSign: 'n200', inboxFundos: 'n5', inboxFail: {} });
    await recarrega(d, { inboxSign: 'n200', inboxFundos: 'n5' });
    const seq = []; for (let i = 0; i < 24; i++) { await p.keyboard.press('Tab'); seq.push(await ativo(p)); }
    check('AC16 Tab: "Ir para o conteúdo" primeiro, depois o menu, "Atualizar" e o primeiro "Assinar"', /conteúdo/i.test(seq[0]) && seq.some((x) => /Para assinar/.test(x)) && seq.indexOf('BUTTON:Atualizar') > 0 && seq.some((x) => /^BUTTON:Assinar /.test(x)), seq);
    check('AC16 foco visível (outline) no botão focado', await p.evaluate(() => { document.querySelector('.ins-acao button').focus(); const c = getComputedStyle(document.activeElement); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 1 || c.boxShadow !== 'none'; }));
    const mais = await p.locator('.ins-mais button').first(); await mais.focus(); await p.keyboard.press('Enter');
    check('AC16 "Mostrar mais" funciona pelo teclado e o foco vai a um item novo', /Assinar/.test(await ativo(p)) || /Contrato|Termo/.test(await ativo(p)), await ativo(p));
    const todos = []; for (let i = 0; i < 400; i++) { await p.keyboard.press('Tab'); todos.push(await ativo(p)); if (todos.length > 3 && /^BODY/.test(todos[todos.length - 1])) break; }
    check('AC16 sem armadilha: a sequência de Tab sai da página (volta ao início) em menos de 400 passos', todos.some((x) => /^BODY|^HTML/.test(x || '')) || todos.length < 400, todos.length);
  });
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
function res(s) { require('./lib.cjs').res.lines.push('  (medido) ' + s); }
