// Seção 2.6 (Lembrar, cancelar e copiar link), AC6 a AC30 (menos 22 e 30, não testáveis aqui), no Chromium contra o Supabase FALSO em memória (fake-sign.cjs, com estado em state.act). Nada em produção.
// Uso: node t-acoes.cjs   (SHOTS=<pasta> grava as capturas acao-*.png; ONLY=<regex do nome do grupo>; SEM_CAPTURAS=1 pula o AC29). Dados fictícios (@exemplo.com.br).
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, logged, login, PW } = require('./lib.cjs');
const { detFx } = require('./fake-sign.cjs');
const fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sign-shots-acoes-'));
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/^acao-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
const t = (name, ...a) => (!process.env.ONLY || new RegExp(process.env.ONLY).test(name) ? t0(name, ...a) : null);
const N = (fn) => 'POST /rest/v1/rpc/' + fn;
const nRpc = (d, fn) => d.fake.state.calls.n[N(fn)] || 0;
const ID = (n) => 'e0000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DET = (n) => '#/documentos/' + ID(n);
const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const pronto = (p) => wait(p, () => document.querySelector('.det-grid') || document.querySelector('.det-corpo .banner.danger') || document.querySelector('.det-corpo .empty strong'));
async function nav(p, h) { await p.evaluate((x) => { window.__old = document.querySelector('.det-corpo'); location.hash = x; }, h); await p.waitForFunction(() => { const c = document.querySelector('.det-corpo'); return c && c !== window.__old; }, null, { timeout: 10000 }); }
let UNIQ = 2000;
async function vai(d, fx, mode = {}) { const n = ++UNIQ; d.fake.state.mode = { ...d.fake.state.mode, get: fx, ...mode }; await nav(d.page, DET(n)); await pronto(d.page); return n; }
const sel = (p, s) => p.$$eval(s, (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
const tx = (p, s) => text(p, s);
const dlg = (p) => text(p, '.modal');
const dlgAberto = (p) => p.locator('.modal').count().then((c) => c > 0);
const toastTxt = (p) => text(p, '#toast-root');
const reg = (p) => text(p, '#det-res-acao .grow');
const SL = 's2000000-0000-4000-8000-';
const LET = 'ABCDEFGHIJ';
const MIN = 60000;
/* envelope aberto com n signatários pendentes e notificados; o: { seq, me (índice), last: { índice: minutos atrás }, estado, extra } */
function fx(n, o = {}) {
  const b = detFx('enviado', ID(1));
  const sg = Array.from({ length: n }, (_, j) => ({ ...b.signers[0], id: SL + String(j).padStart(12, '0'), name: `Pessoa ${LET[j]} Exemplo`, email: `pessoa${j}@exemplo.com.br`, role: '',
    last_remind_at: o.last && o.last[j] !== undefined ? new Date(Date.now() - o.last[j] * MIN).toISOString() : null, notified_at: new Date(Date.now() - 300 * MIN).toISOString(), ...(o.sig && o.sig[j] ? o.sig[j] : {}) }));
  return { ...b, sequential: !!o.seq, signers: sg, ...(o.extra || {}) };
}
/* "hoje às HH:mm" etc., calculado aqui de forma independente do produto */
const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]));
function quando(ms, agora) { const a = parts(ms), b = parts(agora); const dia = (x) => Date.UTC(+x.year, +x.month - 1, +x.day) / 864e5; const df = dia(a) - dia(b); const hm = `${a.hour}:${a.minute}`; return df === 0 ? `hoje às ${hm}` : df === 1 ? `amanhã às ${hm}` : `em ${a.day}/${a.month}/${a.year} às ${hm}`; }
const RUIM = /\b(null|undefined|NaN|Invalid Date)\b|\[object Object\]|\{(n|nome|quando|mm|s)\}|\[preencher\]|\b(not_found|not_open|too_soon|not_your_turn|not_authenticated|email_not_confirmed|aal2_required|open|completed|cancelled|expired|pending|signed|declined|reminder_sent|Error|Loading|Retry|Failed|Cancel|Submit)\b/;
async function varre(p, rot) {
  const ach = await p.evaluate((src) => {
    const re = new RegExp(src); const out = [];
    const vis = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || x.hidden) return false; } return true; };
    for (const raiz of [document.querySelector('#view'), document.querySelector('#modal-root'), document.querySelector('#toast-root')]) {
      if (!raiz) continue;
      const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
      for (let nd = w.nextNode(); nd; nd = w.nextNode()) { const pe = nd.parentElement; if (!pe || !vis(pe) || pe.closest('.det-lit, .det-msg, .det-sha, textarea')) continue; if (re.test(nd.nodeValue)) out.push(nd.nodeValue.trim().slice(0, 60)); }
      for (const e of raiz.querySelectorAll('[title],[aria-label],[placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v)) out.push(a + '=' + v.slice(0, 50)); }
    }
    return out;
  }, RUIM.source);
  check(`AC26 texto ${rot}: sem null, undefined, [object Object], NaN, Invalid Date, {quando}, {nome}, [preencher], inglês ou código cru`, ach.length === 0, ach);
}
const abreDet = async (d, fixture, mode = {}, email) => { d.fake.state.mode = { get: fixture, ...mode }; await logged(d, { hash: DET(1), email }); await pronto(d.page); };
const btnSig = (i) => `[data-k="s${i}-lembrar"]`;
const foco = (p) => p.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute('data-k') || a.id || a.tagName.toLowerCase() + ':' + (a.textContent || '').trim().slice(0, 24)) : null; });
const okBtn = '.modal-foot .btn:last-child';
const voltarBtn = '.modal-foot .btn:first-child';
const dis = (p, s) => p.getAttribute(s, 'aria-disabled');
const TOKEN = /env_[0-9a-f]{64}/;

(async () => {
  // ================================================================================================ AC6 lembrar (1 signatário)
  await t('AC6 lembrar 1 signatário', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2));
    check('AC6 antes: "Lembrar" por signatário e "Lembrar signatários" no cartão habilitados', (await p.locator('[data-acao=lembrar-signatario]').count()) === 2 && (await dis(p, btnSig(0))) === null && (await dis(p, '[data-k=a-lembrar]')) === null);
    check('AC6 aria-label "Lembrar {nome}"', (await p.getAttribute(btnSig(0), 'aria-label')) === 'Lembrar Pessoa A Exemplo');
    const g0 = nRpc(d, 'sign_env_get');
    await p.click(btnSig(0)); await p.waitForSelector('.modal');
    check('AC6 diálogo: título, e-mail literal e as duas frases exatas', (await tx(p, '.modal h2')) === 'Enviar lembrete a Pessoa A Exemplo?' && (await dlg(p)).includes('Enviaremos um e-mail de lembrete para pessoa0@exemplo.com.br.') && (await dlg(p)).includes('O link do convite anterior deixa de funcionar; o lembrete leva um link novo.') && (await dlg(p)).includes('Você só poderá enviar outro lembrete a esta pessoa depois de 6 horas.'), await dlg(p));
    check('AC6 foco inicial em "Voltar"; botões "Voltar" e "Enviar lembrete"', (await foco(p)) === 'button:Voltar' && (await sel(p, '.modal-foot .btn')).join() === 'Voltar,Enviar lembrete', await foco(p));
    await p.keyboard.press('Escape');
    check('AC6 Esc fecha sem chamada e devolve o foco ao botão de origem', !(await dlgAberto(p)) && nRpc(d, 'sign_env_remind') === 0 && (await foco(p)) === 's0-lembrar', [await foco(p), nRpc(d, 'sign_env_remind')]);
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(voltarBtn);
    check('AC6 "Voltar" também fecha sem chamada e devolve o foco', !(await dlgAberto(p)) && nRpc(d, 'sign_env_remind') === 0 && (await foco(p)) === 's0-lembrar');
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('.det-sig:nth-child(1) .det-datas')?.innerText.includes('Último lembrete'));
    const rem = d.fake.state.act.calls.filter((c) => c.fn === 'sign_env_remind');
    check('AC6 1 sign_env_remind com o p_signer certo e 1 sign_env_get de releitura', rem.length === 1 && rem[0].arg === SL + '000000000000' && nRpc(d, 'sign_env_get') === g0 + 1, [rem, nRpc(d, 'sign_env_get') - g0]);
    check('AC6 corpo da chamada é exatamente {p_signer}', JSON.stringify(d.fake.state.log.filter((l) => l.path.endsWith('sign_env_remind')).map((l) => Object.keys(l.body))) === '[["p_signer"]]');
    check('AC6 toast "Lembrete enviado" com o nome', (await toastTxt(p)).includes('Lembrete enviado') && (await toastTxt(p)).includes('Enviamos um e-mail para Pessoa A Exemplo.'), await toastTxt(p));
    const t6 = Date.parse(d.fake.state.act.remind[ID(2001) + '|' + SL + '000000000000'] || '') || 0;
    const esp = d.fake.state.act.remind[Object.keys(d.fake.state.act.remind)[0]];
    const hoje = quando(Date.parse(esp) + 6 * 3600e3, Date.now());
    check('AC6 o botão fica aria-disabled com "Poderá lembrar de novo ' + hoje + '." e o foco continua nele', (await dis(p, btnSig(0))) === 'true' && (await tx(p, '.det-sig:nth-child(1) .det-ac-sig')).includes(`Poderá lembrar de novo ${hoje}.`) && (await foco(p)) === 's0-lembrar', [await dis(p, btnSig(0)), await tx(p, '.det-sig:nth-child(1) .det-ac-sig'), await foco(p)]);
    check('AC6 a linha do tempo ganha "Lembrete enviado a Pessoa A Exemplo"', (await sel(p, '.det-ev')).some((x) => x.startsWith('Lembrete enviado a Pessoa A Exemplo')), await sel(p, '.det-ev'));
    check('AC6 o botão do cartão continua habilitado (resta a Pessoa B)', (await dis(p, '[data-k=a-lembrar]')) === null);
    const c0 = d.fake.state.act.calls.length; await p.click(btnSig(0), { force: true }); await p.waitForTimeout(150);
    check('AC6 clicar no botão em intervalo não abre diálogo nem chama o servidor', !(await dlgAberto(p)) && d.fake.state.act.calls.length === c0);
    check('AC6 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  // ================================================================================================ AC7 lote
  await t('AC7 lembrar em lote', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), { actDelay: 120 });
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal');
    check('AC7 diálogo do lote: título, lista "nome · e-mail" dos 3 e as frases', (await tx(p, '.modal h2')) === 'Enviar lembrete a 3 signatários?' && (await sel(p, '.modal li')).join('|') === 'Pessoa A Exemplo · pessoa0@exemplo.com.br|Pessoa B Exemplo · pessoa1@exemplo.com.br|Pessoa C Exemplo · pessoa2@exemplo.com.br' && (await dlg(p)).includes('Enviaremos um e-mail de lembrete para:') && (await dlg(p)).includes('O link do convite anterior de cada pessoa deixa de funcionar; o lembrete leva um link novo.') && (await dlg(p)).includes('Você só poderá enviar outro lembrete a cada uma depois de 6 horas.'), await dlg(p));
    check('AC7 foco em "Voltar"', (await foco(p)) === 'button:Voltar');
    const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelectorAll('.det-sig .det-datas')[2]?.innerText.includes('Último lembrete'));
    const cs = d.fake.state.act.calls.filter((c) => c.fn === 'sign_env_remind');
    check('AC7 3 chamadas em sequência (nenhuma começa antes de a anterior terminar) e 1 releitura', cs.length === 3 && cs[1].t0 >= cs[0].t1 && cs[2].t0 >= cs[1].t1 && nRpc(d, 'sign_env_get') === g0 + 1, [cs.map((c) => [c.t0, c.t1]), nRpc(d, 'sign_env_get') - g0]);
    check('AC7 toast "Lembretes enviados" / "Enviamos e-mail a 3 de 3 signatários."', (await toastTxt(p)).includes('Lembretes enviados') && (await toastTxt(p)).includes('Enviamos e-mail a 3 de 3 signatários.'), await toastTxt(p));
    check('AC7 o botão do cartão fica indisponível com o motivo do intervalo; foco nele', (await dis(p, '[data-k=a-lembrar]')) === 'true' && /^Poderá lembrar de novo (hoje|amanhã) às \d\d:\d\d\.$|^Poderá lembrar de novo em /.test(await tx(p, '#det-ac-j-lembrar')) && (await foco(p)) === 'a-lembrar', [await tx(p, '#det-ac-j-lembrar'), await foco(p)]);
  });
  await t('AC7 lote parcial (too_soon no 2º)', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), { actFail: 'too_soon', actFailOnly: 'sign_env_remind', actFailAt: 2 });
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    await p.waitForTimeout(150);
    check('AC7 parcial: 3 chamadas, 1 releitura, toast "2 de 3"', nRpc(d, 'sign_env_remind') === 3 && nRpc(d, 'sign_env_get') === g0 + 1 && (await toastTxt(p)).includes('Enviamos e-mail a 2 de 3 signatários.'), [nRpc(d, 'sign_env_remind'), nRpc(d, 'sign_env_get') - g0, await toastTxt(p)]);
    check('AC7 parcial: região persistente "Não foi possível enviar para: Pessoa B Exemplo (já recebeu um lembrete há pouco)" com role=alert', (await reg(p)).startsWith('Não foi possível enviar para: Pessoa B Exemplo (já recebeu um lembrete há pouco)') && (await p.getAttribute('#det-res-acao .banner', 'role')) === 'alert', await reg(p));
    check('AC7 a região traz "Dispensar" e o toast some sem apagá-la', (await p.locator('#det-res-acao button:has-text("Dispensar")').count()) === 1);
    await p.click('#det-res-acao button:has-text("Dispensar")');
    check('AC7 "Dispensar" remove a região e leva o foco ao botão de origem', (await p.locator('#det-res-acao .banner').count()) === 0 && (await foco(p)) === 'a-lembrar', await foco(p));
  });
  await t('AC7 lote de 1 elegível usa o texto do signatário', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2, { last: { 0: 60 } }));
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal');
    check('AC7 com 1 elegível o diálogo do cartão é o do signatário (não "1 signatários")', (await tx(p, '.modal h2')) === 'Enviar lembrete a Pessoa B Exemplo?' && (await sel(p, '.modal li')).length === 0, await tx(p, '.modal h2'));
  });

  // ================================================================================================ AC8 elegibilidade
  await t('AC8 elegibilidade e estados', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(4, { seq: true, sig: { 0: { status: 'signed', signed_at: new Date().toISOString() }, 3: { notified_at: null } } }));
    check('AC8 sem botão em signed e em sequencial sem notified_at; só o pendente notificado (2º) tem', (await p.locator('[data-acao=lembrar-signatario]').count()) === 2 && (await p.locator('.det-sig:nth-child(2) [data-acao=lembrar-signatario]').count()) === 1 && (await p.locator('.det-sig:nth-child(3) [data-acao=lembrar-signatario]').count()) === 1 && (await p.locator('.det-sig:nth-child(1) [data-acao=lembrar-signatario], .det-sig:nth-child(4) [data-acao=lembrar-signatario]').count()) === 0);
    await vai(d, 'recusado');
    check('AC8 declined (envelope recusado): nenhum botão "Lembrar" por signatário', (await p.locator('[data-acao=lembrar-signatario]').count()) === 0);
    await vai(d, fx(3, { me: 1 }), { isMe: 1 });
    check('AC8 is_me: "(você)" ao lado do nome, "Este é você. Use “Copiar meu link”." e sem botão "Lembrar"', (await tx(p, '.det-sig:nth-child(2) .det-sig-nome')).includes('(você)') && (await tx(p, '.det-sig:nth-child(2)')).includes('Este é você. Use “Copiar meu link”.') && (await p.locator('.det-sig:nth-child(2) [data-acao=lembrar-signatario]').count()) === 0 && (await p.locator('.det-sig:nth-child(1) [data-acao=lembrar-signatario]').count()) === 1);
    const motivos = [['cancelado', 'Envio cancelado.'], ['assinado', 'Todos já assinaram.'], ['recusado', 'Envio encerrado por uma recusa.'], ['expirado', 'Prazo vencido.'], [{ ...detFx('enviado', ID(9)), status: 'weird', state: 'xyz' }, 'Não foi possível identificar a situação deste envio.']];
    for (const [f, m] of motivos) {
      await vai(d, f, { isMe: 0 }); const c0 = d.fake.state.act.calls.length;
      const ok = (await dis(p, '[data-k=a-lembrar]')) === 'true' && (await dis(p, '[data-k=a-cancelar]')) === 'true' && (await tx(p, '#det-ac-j-lembrar')) === m && (await tx(p, '#det-ac-j-cancelar')) === m && (await tx(p, '#det-ac-j-copiar-link')) === m;
      await p.click('[data-k=a-lembrar]', { force: true }); await p.click('[data-k=a-cancelar]', { force: true }); await p.click('[data-k=a-copiar-link]', { force: true }); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
      check(`AC8 ${typeof f === 'string' ? f : 'desconhecido'}: os 3 botões aria-disabled com o motivo exato "${m}", sem diálogo e sem chamada`, ok && !(await dlgAberto(p)) && d.fake.state.act.calls.length === c0, [await tx(p, '#det-ac-j-lembrar'), await tx(p, '#det-ac-j-cancelar')]);
    }
    await vai(d, fx(1, { sig: { 0: { notified_at: null } } }));
    check('AC8 sem ninguém notificado: "Não há signatários aguardando assinatura que já tenham recebido o convite."', (await dis(p, '[data-k=a-lembrar]')) === 'true' && (await tx(p, '#det-ac-j-lembrar')) === 'Não há signatários aguardando assinatura que já tenham recebido o convite.');
    await vai(d, fx(2, { last: { 0: 60, 1: 180 } }));
    check('AC8 todos em intervalo: motivo com a menor hora de liberação (a de 3 h atrás libera em 3 h)', (await tx(p, '#det-ac-j-lembrar')) === `Poderá lembrar de novo ${quando(Date.now() + 3 * 3600e3, Date.now())}.`, await tx(p, '#det-ac-j-lembrar'));
  });

  // ================================================================================================ AC9 relógio
  await t('AC9 reabilitação por relógio, sem rede', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await p.clock.install({ time: new Date() });
    d.fake.state.mode = { get: fx(2, { last: { 0: 330 } }) }; await logged(d, { hash: DET(1) }); await pronto(p);
    const lim = Date.now() + 30 * MIN;
    check('AC9 last_remind_at há 5h30: botão desabilitado "Poderá lembrar de novo hoje às HH:mm."', (await dis(p, btnSig(0))) === 'true' && (await tx(p, '.det-sig:nth-child(1) .det-ac-sig')).includes('Poderá lembrar de novo'), await tx(p, '.det-sig:nth-child(1) .det-ac-sig'));
    const n0 = d.fake.state.log.length;
    await p.clock.fastForward(31 * MIN); await p.waitForTimeout(150);
    check('AC9 avançar 31 min habilita o botão sem nenhuma chamada de rede', (await dis(p, btnSig(0))) === null && d.fake.state.log.length === n0, [await dis(p, btnSig(0)), d.fake.state.log.length - n0]);
    check('AC9 a frase de intervalo some', !(await tx(p, '.det-sig:nth-child(1) .det-ac-sig')).includes('Poderá lembrar'));
  });
  await t('AC9 visibilitychange reavalia', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await p.clock.install({ time: new Date() });
    d.fake.state.mode = { get: fx(1, { last: { 0: 359 } }) }; await logged(d, { hash: DET(1) }); await pronto(p);
    check('AC9 a 1 min de liberar: desabilitado', (await dis(p, btnSig(0))) === 'true');
    await p.clock.setFixedTime(Date.now() + 2 * MIN);
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForTimeout(150);
    check('AC9 visibilitychange reavalia o cartão (habilita) sem rede', (await dis(p, btnSig(0))) === null);
  });

  // ================================================================================================ AC10 erros do lembrete
  await t('AC10 erros do lembrete', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2)); const IND = 'Sem conexão. Não foi possível confirmar o envio do lembrete. Atualizamos as informações: confira “Último lembrete em” antes de tentar de novo.';
    const casos = [
      ['too_soon', { actFail: 'too_soon' }, 'Esta pessoa já recebeu um lembrete há pouco. Tente de novo mais tarde.', 'info'],
      ['not_your_turn', { actFail: 'not_your_turn' }, 'Ainda não é a vez desta pessoa assinar. Ela receberá o convite quando chegar a vez.', 'info'],
      ['not_found', { actFail: 'not_found' }, 'Não encontramos este item. Atualizamos a tela.', 'info'],
      [403, { actFail: 403 }, 'Você não tem permissão para esta ação.', 'danger'],
      [500, { actFail: 500 }, IND, 'danger'],
      ['abort', { actFail: 'abort' }, IND, 'danger'],
    ];
    for (const [nome, mode, esperado, kind] of casos) {
      await vai(d, fx(2), { actFail: undefined, actFailN: undefined, ...mode }); const g0 = nRpc(d, 'sign_env_get');
      await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
      await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
      await p.waitForTimeout(100);
      check(`AC10 ${nome}: texto exato e sem código cru`, (await reg(p)).startsWith(esperado) && !/too_soon|not_open|not_your_turn|not_found|403|500/.test(await reg(p)), await reg(p));
      check(`AC10 ${nome}: região ${kind === 'danger' ? 'role=alert' : 'role=status'} e foco de volta ao botão de origem`, (await p.getAttribute('#det-res-acao .banner', 'role')) === (kind === 'danger' ? 'alert' : 'status') && (await foco(p)) === 's0-lembrar', [await p.getAttribute('#det-res-acao .banner', 'role'), await foco(p)]);
      if (nome === 500 || nome === 'abort') check(`AC10 ${nome}: indeterminado, sem afirmar "enviado", e faz a releitura`, !/foi enviado|enviamos|Lembrete enviado/i.test(await reg(p)) && !(await toastTxt(p)).includes('Lembrete enviado') && nRpc(d, 'sign_env_get') === g0 + 1, nRpc(d, 'sign_env_get') - g0);
      else check(`AC10 ${nome}: 1 chamada de escrita e ${nome === 403 ? 'nenhuma releitura (o servidor recusou antes de agir)' : '1 releitura'}`, nRpc(d, 'sign_env_get') === g0 + (nome === 403 ? 0 : 1), nRpc(d, 'sign_env_get') - g0);
      if (nome === 403) check('AC10 403: "Ir para Documentos" leva a #/documentos', (await p.locator('#det-res-acao a:has-text("Ir para Documentos")').getAttribute('href')) === '#/documentos');
      await varre(p, `lembrar erro ${nome}`);
    }
    // too_soon com a hora certa da releitura
    const n = await vai(d, fx(2), { actFail: 'too_soon', actFailOnly: 'sign_env_remind' });
    const f2 = fx(2, { last: { 0: 60 } }); const prox2 = Date.parse(f2.signers[0].last_remind_at) + 6 * 3600e3;
    d.fake.state.mode.getSeq = [fx(2), f2]; d.fake.state.getN = 0;
    await nav(p, DET(++UNIQ)); await pronto(p);
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC10 too_soon: "Você poderá enviar outro {quando}" com a hora do servidor (último + 6 h)', (await reg(p)).startsWith(`Esta pessoa já recebeu um lembrete há pouco. Você poderá enviar outro ${quando(prox2, Date.now())}.`), await reg(p));
    // not_open com a releitura em cancelado e com o signatário que já respondeu
    await vai(d, fx(2), { actFail: 'not_open', actFailOnly: 'sign_env_remind', getSeq: undefined });
    d.fake.state.mode.getSeq = ['x']; delete d.fake.state.mode.getSeq; d.fake.state.mode.get = fx(2);
    await nav(p, DET(++UNIQ)); await pronto(p);
    d.fake.state.mode.get = detFx('cancelado', ID(1));
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC10 not_open com a releitura em cancelado: mensagem informativa (não "falhou"), banner info, estado cancelado na tela', (await reg(p)) === 'Este envio já não está aberto, então esta ação não está mais disponível.' && (await p.getAttribute('#det-res-acao .banner', 'role')) === 'status' && (await p.locator('#det-res-acao .banner.info').count()) === 1 && /Cancelado/.test(await tx(p, '.page-sub')), [await reg(p), await tx(p, '.page-sub')]);
    await nav(p, DET(++UNIQ)); await pronto(p);
    await vai(d, fx(2), { actFail: 'not_open', actFailOnly: 'sign_env_remind' });
    d.fake.state.mode.get = fx(2, { sig: { 0: { status: 'signed', signed_at: new Date().toISOString() } } });
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC10 not_open com o signatário já respondido: "{nome} já respondeu a este envio."', (await reg(p)) === 'Pessoa A Exemplo já respondeu a este envio.', await reg(p));
    // releitura que falha depois do not_open
    await vai(d, fx(2), { actFail: 'not_open', actFailOnly: 'sign_env_remind' });
    d.fake.state.mode.getFail = 500;
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC10 not_open com a releitura falhando: "Este envio já não está aberto. Atualize a página para ver a situação." e o aviso de releitura da 2.2', (await reg(p)) === 'Este envio já não está aberto. Atualize a página para ver a situação.' && /Não foi possível atualizar agora\. Mostrando as informações das \d\d:\d\d\./.test(await tx(p, '.det-aviso')), [await reg(p), await tx(p, '.det-aviso')]);
  });
  await t('AC10 429 deixa o diálogo aberto', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { actFail: 429, actFailN: 1 });
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => document.querySelector('.modal .banner.danger'));
    check('AC10 429: texto exato dentro do diálogo (role=alert), diálogo aberto, botão ativo e com o rótulo original', (await tx(p, '.modal .banner')) === 'Muitas tentativas. Aguarde um pouco e tente de novo.' && (await p.getAttribute('.modal .banner', 'role')) === 'alert' && (await dlgAberto(p)) && (await dis(p, okBtn)) === null && (await tx(p, okBtn)) === 'Enviar lembrete' && nRpc(d, 'sign_env_get') === g0, await tx(p, '.modal'));
    check('AC10 429: a cota do servidor não foi gasta e a página não relê', nRpc(d, 'sign_env_remind') === 1);
    await p.click(okBtn); await wait(p, () => !document.querySelector('.modal'));
    check('AC10 429: tentar de novo (agora ok) conclui', (await toastTxt(p)).includes('Lembrete enviado') && nRpc(d, 'sign_env_remind') === 2);
  });
  await t('AC10 not_found com a releitura confirmando', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { actFail: 'not_found', actFailOnly: 'sign_env_remind' });
    d.fake.state.mode.getFail = 'not_found';
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('.det-corpo .empty strong'));
    check('AC10 not_found e releitura not_found: "Documento não encontrado" (2.2) com "Ir para Documentos"', (await tx(p, '.det-corpo .empty strong')) === 'Documento não encontrado' && (await p.locator('.det-corpo a:has-text("Ir para Documentos")').count()) === 1);
  });

  // ================================================================================================ AC11 aal2 e sessão morta
  await t('AC11 aal2_required e 401 durante o lembrete', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: fx(2) };
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo'); await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await p.waitForFunction(() => document.querySelector('.shell'), null, { timeout: 8000 });
    await p.evaluate((h) => { location.hash = h; }, DET(1)); await pronto(p);
    d.fake.state.mode.actFail = 'aal2_required'; d.fake.state.mode.actFailN = 1;
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await p.waitForSelector('#codigo', { timeout: 8000 });
    check('AC11 aal2_required: o diálogo fecha, o roteador leva à etapa do código e a rota de escrita foi chamada 1 vez', !(await dlgAberto(p)) && (await hash(p)) === '#/entrar' && nRpc(d, 'sign_env_remind') === 1, [await hash(p), nRpc(d, 'sign_env_remind')]);
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await p.waitForFunction((h) => location.hash === h && document.querySelector('.det-grid'), DET(1), { timeout: 8000 });
    await p.waitForTimeout(300);
    check('AC11 depois do código volta ao Detalhe e NÃO reenvia (continua 1 chamada)', nRpc(d, 'sign_env_remind') === 1 && !(await dlgAberto(p)), nRpc(d, 'sign_env_remind'));
  });
  await t('AC11 401 durante o lembrete', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { actFail: 401, actFailN: 1 });
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await p.waitForSelector('#email', { timeout: 8000 });
    check('AC11 401: o diálogo fecha, vai a #/entrar com o aviso de sessão e a escrita foi chamada 1 vez', !(await dlgAberto(p)) && (await hash(p)) === '#/entrar' && /sessão terminou/.test(await tx(p, '#sign')) && nRpc(d, 'sign_env_remind') === 1, [await hash(p), nRpc(d, 'sign_env_remind')]);
    await login(p, 'pronto@teste.example', PW);
    await p.waitForFunction((h) => location.hash === h && document.querySelector('.det-grid'), DET(1), { timeout: 8000 });
    await p.waitForTimeout(300);
    check('AC11 depois de entrar volta ao Detalhe e NÃO reenvia (continua 1 chamada)', nRpc(d, 'sign_env_remind') === 1 && !(await dlgAberto(p)));
  });

  // ================================================================================================ AC12 cancelar (feliz)
  await t('AC12 cancelar', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; const nome = 'Contrato de prestação (exemplo)'; await abreDet(d, fx(2, { extra: { name: nome } }));
    check('AC12 "Cancelar envio" é o botão de perigo, habilitado, com o aviso "Cancela para todos. Não pode ser desfeito."', (await p.getAttribute('[data-k=a-cancelar]', 'class')).includes('danger') && (await dis(p, '[data-k=a-cancelar]')) === null && (await tx(p, '#det-ac-j-cancelar')) === 'Cancela para todos. Não pode ser desfeito.');
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal');
    const dl = await dlg(p);
    check('AC12 diálogo: título e as 4 frases exatas, com o nome literal entre aspas', (await tx(p, '.modal h2')) === 'Cancelar este envio?' && dl.includes(`“${nome}” será cancelado para todos os signatários.`) && dl.includes('Ninguém mais poderá assinar. Esta ação não pode ser desfeita.') && dl.includes('Quem ainda não assinou e já recebeu o convite será avisado por e-mail.') && dl.includes('O histórico do envio continua disponível nesta tela.'), dl);
    check('AC12 foco inicial em "Manter envio"; botões "Manter envio" e "Cancelar envio" (danger)', (await foco(p)) === 'button:Manter envio' && (await sel(p, '.modal-foot .btn')).join() === 'Manter envio,Cancelar envio' && (await p.getAttribute(okBtn, 'class')).includes('danger'), await foco(p));
    await p.keyboard.press('Escape');
    check('AC12 Esc fecha sem chamada e devolve o foco a "Cancelar envio"', !(await dlgAberto(p)) && nRpc(d, 'sign_env_cancel') === 0 && (await foco(p)) === 'a-cancelar', await foco(p));
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.click(voltarBtn);
    check('AC12 "Manter envio" fecha sem chamada e devolve o foco', !(await dlgAberto(p)) && nRpc(d, 'sign_env_cancel') === 0 && (await foco(p)) === 'a-cancelar');
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && /Cancelado/.test(document.querySelector('.page-sub')?.innerText || ''));
    await p.waitForTimeout(150);
    check('AC12 1 sign_env_cancel (corpo {p_id}) e 1 sign_env_get', nRpc(d, 'sign_env_cancel') === 1 && nRpc(d, 'sign_env_get') === g0 + 1 && JSON.stringify(d.fake.state.log.filter((l) => l.path.endsWith('sign_env_cancel')).map((l) => Object.keys(l.body))) === '[["p_id"]]');
    check('AC12 toast "Envio cancelado" com a frase do aviso por e-mail', (await toastTxt(p)).includes('Envio cancelado') && (await toastTxt(p)).includes('Quem ainda não assinou e já tinha recebido o convite será avisado por e-mail.'), await toastTxt(p));
    check('AC12 banner "Este envio foi cancelado em dd/mm/aaaa. Ninguém mais pode assinar.", selo "Cancelado" e "Cancelado em" no Resumo', /^Este envio foi cancelado em \d\d\/\d\d\/\d{4}\. Ninguém mais pode assinar\.$/.test(await tx(p, '.det-corpo > .banner')) && /^Cancelado/.test(await tx(p, '.page-sub')) && (await sel(p, '.det-res .kv dt')).includes('Cancelado em'), [await tx(p, '.det-corpo > .banner'), await tx(p, '.page-sub')]);
    check('AC12 pendentes "Não assinou · Envio cancelado." e evento "Envio cancelado" na linha do tempo', (await sel(p, '.det-sig')).every((x) => /Não assinou Envio cancelado\./.test(x)) && (await sel(p, '.det-ev')).some((x) => x.startsWith('Envio cancelado')), await sel(p, '.det-sig'));
    check('AC12 as 3 ações ficam indisponíveis com o motivo "Envio cancelado." e o foco vai ao h1', (await dis(p, '[data-k=a-lembrar]')) === 'true' && (await dis(p, '[data-k=a-cancelar]')) === 'true' && (await tx(p, '#det-ac-j-cancelar')) === 'Envio cancelado.' && (await p.locator('.det-sig [data-acao=lembrar-signatario]').count()) === 0 && (await p.evaluate(() => document.activeElement.tagName)) === 'H1', await foco(p));
    check('AC12 sem erros de JS/CSP', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  // ================================================================================================ AC13 estados terminais
  await t('AC13 cancelar nos estados terminais', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, 'enviado');
    for (const [f, m] of [['assinado', 'Todos já assinaram.'], ['recusado', 'Envio encerrado por uma recusa.'], ['cancelado', 'Envio cancelado.'], ['expirado', 'Prazo vencido.']]) {
      await vai(d, f); const c0 = d.fake.state.act.calls.length;
      await p.click('[data-k=a-cancelar]', { force: true }); await p.focus('[data-k=a-cancelar]'); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); await p.waitForTimeout(80);
      check(`AC13 ${f}: "Cancelar envio" aria-disabled com o motivo "${m}"; o clique não abre diálogo nem chama RPC`, (await dis(p, '[data-k=a-cancelar]')) === 'true' && (await tx(p, '#det-ac-j-cancelar')) === m && !(await dlgAberto(p)) && d.fake.state.act.calls.length === c0);
    }
  });

  // ================================================================================================ AC14 duas abas
  await t('AC14 duas abas', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2, { extra: { id: ID(1) } }));
    d.fake.state.act.cancelled[ID(1)] = new Date().toISOString(); /* a outra aba cancelou */
    d.fake.state.mode.get = undefined; d.fake.state.mode.get = fx(2);
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    await p.waitForTimeout(100);
    check('AC14 A cancelou: B clica "Cancelar envio" e recebe not_open, "Este envio já estava cancelado.", releitura e estado cancelado, sem erro vermelho', (await reg(p)) === 'Este envio já estava cancelado.' && (await p.locator('#det-res-acao .banner.danger').count()) === 0 && (await p.locator('#det-res-acao .banner.info').count()) === 1 && /^Cancelado/.test(await tx(p, '.page-sub')) && nRpc(d, 'sign_env_get') === g0 + 1, [await reg(p), await tx(p, '.page-sub')]);
    check('AC14 sem evento nem cancelamento duplicado (o fake devolveu not_open e só tem 1 evento cancelled)', (d.fake.state.act.ev[ID(1)] || []).filter((e) => e.kind === 'cancelled').length === 0 && nRpc(d, 'sign_env_cancel') === 1);
    // B tenta lembrar numa tela velha
    const n2 = await vai(d, fx(2)); d.fake.state.act.cancelled[ID(n2)] = new Date().toISOString();
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC14 B tentando lembrar: "Este envio já não está aberto, então esta ação não está mais disponível."', (await reg(p)) === 'Este envio já não está aberto, então esta ação não está mais disponível.', await reg(p));
    // concluído em outra aba
    await vai(d, fx(2), { actFail: 'not_open', actFailOnly: 'sign_env_cancel' });
    d.fake.state.mode.get = detFx('assinado', ID(1));
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('AC14 concluído em outra aba: "Este envio já foi concluído: todos assinaram. Não dá para cancelar."', (await reg(p)) === 'Este envio já foi concluído: todos assinaram. Não dá para cancelar.', await reg(p));
  });

  // ================================================================================================ AC15 erros do cancelamento
  await t('AC15 erros do cancelamento', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2)); const IND = 'Sem conexão. Não foi possível confirmar o cancelamento. Atualizamos as informações: confira a situação antes de tentar de novo.';
    const roda = async (mode, getMode) => { await vai(d, fx(2), { actFail: undefined, actFailN: undefined, getFail: undefined, ...mode }); if (getMode) d.fake.state.mode.getFail = getMode; const g0 = nRpc(d, 'sign_env_get'); await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.click(okBtn); return g0; };
    let g0 = await roda({ actFail: 'not_found' }, 'not_found');
    await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    check('AC15 not_found (e a releitura confirma): abre "Documento não encontrado"', (await tx(p, '.det-corpo .empty strong')) === 'Documento não encontrado' && (await p.locator('.det-corpo a:has-text("Ir para Documentos")').count()) === 1);
    g0 = await roda({ actFail: 'not_found' });
    await wait(p, () => document.querySelector('#det-res-acao .banner'));
    check('AC15 not_found com o envelope ainda lido: "Não encontramos este item. Atualizamos a tela."', (await reg(p)) === 'Não encontramos este item. Atualizamos a tela.', await reg(p));
    g0 = await roda({ actFail: 403 });
    await wait(p, () => document.querySelector('#det-res-acao .banner'));
    check('AC15 403: "Você não tem permissão para esta ação." e "Ir para Documentos"', (await reg(p)) === 'Você não tem permissão para esta ação.' && (await p.locator('#det-res-acao a:has-text("Ir para Documentos")').getAttribute('href')) === '#/documentos');
    for (const m of [500, 'abort']) {
      g0 = await roda({ actFail: m }); await wait(p, () => document.querySelector('#det-res-acao .banner')); await p.waitForTimeout(100);
      check(`AC15 ${m}: texto de indeterminado sem afirmar "cancelado", com releitura`, (await reg(p)) === IND && !/foi cancelado|cancelado com sucesso/i.test(await reg(p)) && !(await toastTxt(p)).includes('Envio cancelado') && !/^Cancelado/.test(await tx(p, '.page-sub')) && nRpc(d, 'sign_env_get') === g0 + 1, [await reg(p), nRpc(d, 'sign_env_get') - g0]);
    }
    await roda({ actFail: 429, actFailN: 1 }); await wait(p, () => document.querySelector('.modal .banner.danger'));
    check('AC15 429: o botão volta ao ativo, diálogo aberto, texto exato', (await tx(p, '.modal .banner')) === 'Muitas tentativas. Aguarde um pouco e tente de novo.' && (await dis(p, okBtn)) === null && (await tx(p, okBtn)) === 'Cancelar envio');
    await p.keyboard.press('Escape');
    await roda({ actFail: 'not_open' }); await wait(p, () => document.querySelector('#det-res-acao .banner'));
    check('AC15 not_open com o envelope ainda "aberto" na releitura: mensagem genérica de fechado', /^Este envio já não está aberto/.test(await reg(p)) , await reg(p));
    for (const [nome, md] of [['not_found', { actFail: 'not_found' }], ['403', { actFail: 403 }], ['500', { actFail: 500 }]]) { await roda(md); await wait(p, () => document.querySelector('#det-res-acao .banner') || document.querySelector('.empty strong')); await varre(p, `cancelar erro ${nome}`); }
  });

  // ================================================================================================ AC16 fechar em voo
  await t('AC16 fechar o diálogo com a chamada em voo', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { actDelay: 1500 });
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.click(okBtn);
    check('AC16 em voo: botão "Cancelando…" aria-busy/aria-disabled', (await tx(p, okBtn)) === 'Cancelando…' && (await p.getAttribute(okBtn, 'aria-busy')) === 'true' && (await dis(p, okBtn)) === 'true');
    await p.keyboard.press('Escape'); await wait(p, () => !document.querySelector('.modal')).catch(() => {});
    for (let i = 0; i < 40 && nRpc(d, 'sign_env_cancel') < 1; i++) await p.waitForTimeout(100); await p.waitForTimeout(150); const _a = await dlgAberto(p), _n = nRpc(d, 'sign_env_cancel'); check('AC16 Esc fecha o diálogo mas não aborta a chamada', !_a && _n === 1, [_a, _n]);
    await wait(p, () => /Cancelado/.test(document.querySelector('.page-sub')?.innerText || ''));
    check('AC16 o toast e o banner aparecem na página', (await toastTxt(p)).includes('Envio cancelado') && /Este envio foi cancelado em/.test(await tx(p, '.det-corpo > .banner')), await toastTxt(p));
  });

  // ================================================================================================ AC17 a AC21 copiar o meu link
  const grant = (d) => d.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: d.origin });
  const lerClip = (p) => p.evaluate(() => navigator.clipboard.readText().catch(() => '<<sem leitura>>'));
  const varreToken = async (d, rot, tokens) => {
    const p = d.page;
    const r = await p.evaluate(async () => {
      const dados = [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => /^(data-|aria-)/.test(a.name) || a.name === 'title').map((a) => a.value));
      const idb = await (indexedDB.databases ? indexedDB.databases() : Promise.resolve([])).then((x) => x.map((y) => y.name)).catch(() => []);
      return { ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage), href: location.href, title: document.title, dados: dados.join('\n'), html: document.documentElement.outerHTML, idb: idb.join('\n') };
    });
    const out = []; const alvo = { localStorage: r.ls, sessionStorage: r.ss, url: r.href, title: r.title, 'data-/aria-/title': r.dados, 'outerHTML': r.html, indexedDB: r.idb, console: d.consoleAll.join('\n'), 'corpo das requisições': JSON.stringify(d.fake.state.log.map((l) => l.body)) };
    for (const [k, v] of Object.entries(alvo)) { if (TOKEN.test(v)) out.push(k); for (const tk of tokens) if (v.includes(tk.slice(4, 30))) out.push(k + ':token'); if (/assinar\.html\?t=/.test(v)) out.push(k + ':link'); }
    check(`AC19 ${rot}: nenhum env_+64 hex nem link de assinatura em storage, IndexedDB, URL, title, data-/aria-/title, outerHTML, console nem corpo de requisição`, out.length === 0, out);
  };
  await t('AC17 visibilidade do "Copiar meu link"', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { isMe: 0 });
    check('AC17 não sequencial com o dono pendente: botão existe, habilitado, com o aviso e "(você)"', (await p.locator('[data-acao=copiar-link]').count()) === 1 && (await dis(p, '[data-k=a-copiar-link]')) === null && (await tx(p, '#det-ac-j-copiar-link')) === 'Gera um link novo e desativa o anterior, inclusive o que chegou no seu e-mail.' && (await tx(p, '.det-sig:nth-child(1) .det-sig-nome')).includes('(você)'));
    await vai(d, fx(2), { isMe: undefined });
    check('AC17 sem is_me: o botão não existe no DOM e não há "(você)"', (await p.locator('[data-acao=copiar-link]').count()) === 0 && !(await tx(p, '.det-sigs')).includes('(você)'));
    await vai(d, fx(2, { seq: true }), { isMe: 1 });
    check('AC17 sequencial fora da vez: "Ainda não é a sua vez."', (await dis(p, '[data-k=a-copiar-link]')) === 'true' && (await tx(p, '#det-ac-j-copiar-link')) === 'Ainda não é a sua vez.');
    await vai(d, fx(2, { seq: true, sig: { 0: { status: 'signed', signed_at: new Date().toISOString() } } }), { isMe: 1 });
    check('AC17 sequencial na vez: habilitado', (await dis(p, '[data-k=a-copiar-link]')) === null);
    await vai(d, fx(2, { sig: { 0: { status: 'signed', signed_at: new Date().toISOString() } } }), { isMe: 0 });
    check('AC17 já assinou: "Você já assinou."', (await dis(p, '[data-k=a-copiar-link]')) === 'true' && (await tx(p, '#det-ac-j-copiar-link')) === 'Você já assinou.');
    for (const [f, m] of [['cancelado', 'Envio cancelado.'], ['assinado', 'Todos já assinaram.'], ['recusado', 'Envio encerrado por uma recusa.'], ['expirado', 'Prazo vencido.']]) { await vai(d, f, { isMe: 0 }); check(`AC17 ${f}: motivo do estado`, (await dis(p, '[data-k=a-copiar-link]')) === 'true' && (await tx(p, '#det-ac-j-copiar-link')) === m); }
    const c0 = d.fake.state.act.calls.length; await p.click('[data-k=a-copiar-link]', { force: true }); await p.waitForTimeout(100);
    check('AC17 clicar no desabilitado não chama o servidor', d.fake.state.act.calls.length === c0);
  });
  await t('AC18 AC19 copia com permissão do clipboard', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await grant(d); await abreDet(d, fx(2), { isMe: 0, actDelay: 400 });
    await p.click('[data-k=a-copiar-link]'); await p.keyboard.press('Enter'); await p.evaluate(() => { const b = document.querySelector('[data-k=a-copiar-link]'); if (b) { b.click(); b.click(); } }); await p.keyboard.press('Space');
    await wait(p, () => document.querySelector('#toast-root .toast'));
    await p.waitForTimeout(500);
    const cs = d.fake.state.act.calls.filter((c) => c.fn === 'sign_env_my_link');
    check('AC18 duplo clique, Enter e Espaço repetidos geram 1 chamada', cs.length === 1, cs.length);
    check('AC18 corpo exatamente {p_signer} (o do dono, a 1ª pessoa)', JSON.stringify(d.fake.state.log.filter((l) => l.path.endsWith('sign_env_my_link')).map((l) => l.body)) === JSON.stringify([{ p_signer: SL + '000000000000' }]));
    const tk = d.fake.state.act.tokens;
    check('AC18 o clipboard tem <origem>/assinar.html?t=env_<64 hex> igual ao token emitido', (await lerClip(p)) === `${d.origin}/assinar.html?t=${tk[0]}` && /^http:\/\/127\.0\.0\.1:\d+\/assinar\.html\?t=env_[0-9a-f]{64}$/.test(await lerClip(p)), await lerClip(p));
    check('AC18 toast "Link copiado" com o aviso de link pessoal e do link anterior', (await toastTxt(p)).includes('Link copiado') && (await toastTxt(p)).includes('Ele é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar.'), await toastTxt(p));
    check('AC18 1 releitura depois e o foco continua no botão', (await foco(p)) === 'a-copiar-link' && nRpc(d, 'sign_env_get') === 2, [await foco(p), nRpc(d, 'sign_env_get')]);
    await p.click('[data-k=a-copiar-link]'); await wait(p, () => document.querySelectorAll('#toast-root .toast').length >= 1); await p.waitForTimeout(700);
    check('AC18 cada clique gira o token: o 2º clique emite um token NOVO (sem cache) e o clipboard o traz', tk.length === 2 && tk[0] !== tk[1] && (await lerClip(p)).endsWith(tk[1]), tk.length);
    await varreToken(d, 'depois de copiar', tk);
    await p.screenshot({ path: path.join(SHOTS, 'acao-tmp.png') }); fs.unlinkSync(path.join(SHOTS, 'acao-tmp.png'));
    check('AC18 sem erros de JS/CSP', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });
  await t('AC20 fallback: clipboard recusa em write e writeText', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await grant(d);
    await p.addInitScript(() => { const rej = () => Promise.reject(new DOMException('negado', 'NotAllowedError')); try { navigator.clipboard.write = rej; navigator.clipboard.writeText = rej; } catch (e) { /* sem clipboard */ } });
    await abreDet(d, fx(2), { isMe: 0 });
    await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('.modal');
    const tk = d.fake.state.act.tokens; const link = `${d.origin}/assinar.html?t=${tk[0]}`;
    const st = await p.evaluate(() => { const t = document.querySelector('#det-link'); return { ro: t.readOnly, v: t.value, sel: t.selectionStart === 0 && t.selectionEnd === t.value.length && t.value.length > 0, foco: document.activeElement === t, tag: t.tagName, ac: t.getAttribute('autocomplete'), sp: t.getAttribute('spellcheck') }; });
    check('AC20 diálogo "Copie o seu link": campo readonly, autocomplete off, spellcheck false, com o link certo, selecionado e com foco', (await tx(p, '.modal h2')) === 'Copie o seu link' && st.ro && st.v === link && st.sel && st.foco && st.ac === 'off' && st.sp === 'false', st);
    check('AC20 as frases exatas e o rótulo "Seu link de assinatura"; botões "Selecionar link" e "Fechar"', (await dlg(p)).includes('Não conseguimos copiar automaticamente. Selecione o link abaixo e copie.') && (await dlg(p)).includes('Este link é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar.') && (await tx(p, 'label[for=det-link]')) === 'Seu link de assinatura' && (await sel(p, '.modal-foot .btn')).join() === 'Selecionar link,Fechar', await dlg(p));
    await p.evaluate(() => { const t = document.querySelector('#det-link'); t.setSelectionRange(2, 2); }); await p.click('.modal-foot .btn:first-child');
    check('AC20 "Selecionar link" seleciona de novo', await p.evaluate(() => { const t = document.querySelector('#det-link'); return t.selectionStart === 0 && t.selectionEnd === t.value.length; }));
    await varreToken(d, 'com o diálogo manual aberto (o token só existe no campo)', tk.map((x) => x).filter(() => false));
    await p.keyboard.press('Escape');
    check('AC20 Esc apaga o valor e remove o nó; foco volta ao botão', (await p.locator('#det-link').count()) === 0 && !(await dlgAberto(p)) && (await foco(p)) === 'a-copiar-link', await foco(p));
    await varreToken(d, 'depois de fechar o diálogo manual por Esc', tk);
    await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('.modal'); const valorAntes = await p.evaluate(() => { window.__ta = document.querySelector('#det-link'); return window.__ta.value; });
    await p.click('.modal-foot .btn:last-child');
    check('AC20 "Fechar" apaga o valor do campo (mesmo do nó guardado) e remove o nó', (await p.evaluate(() => window.__ta.value === '' && !window.__ta.isConnected)) && valorAntes !== '' && (await p.locator('#det-link').count()) === 0);
    await varreToken(d, 'depois de fechar o diálogo manual por "Fechar"', d.fake.state.act.tokens);
    await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('.modal'); await p.mouse.click(5, 5); await p.waitForTimeout(100);
    check('AC20 clicar no fundo também fecha e apaga', (await p.locator('#det-link').count()) === 0 && !(await dlgAberto(p)));
  });
  await t('AC20 sem navigator.clipboard e sem ClipboardItem', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await p.addInitScript(() => { try { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); } catch (e) { /* já indefinido */ } });
    await abreDet(d, fx(2), { isMe: 0 });
    await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('.modal');
    check('AC20 sem navigator.clipboard: o mesmo diálogo manual, com o link certo', (await tx(p, '.modal h2')) === 'Copie o seu link' && (await p.inputValue('#det-link')) === `${d.origin}/assinar.html?t=${d.fake.state.act.tokens[0]}`);
    await p.keyboard.press('Escape');
  });
  await t('AC20 sem ClipboardItem usa writeText', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await grant(d); await p.addInitScript(() => { try { delete window.ClipboardItem; window.ClipboardItem = undefined; } catch (e) { /* ok */ } });
    await abreDet(d, fx(2), { isMe: 0 });
    await p.click('[data-k=a-copiar-link]'); await wait(p, () => document.querySelector('#toast-root .toast'));
    check('AC20 sem ClipboardItem: copiou por writeText (toast e clipboard com o link)', (await lerClip(p)) === `${d.origin}/assinar.html?t=${d.fake.state.act.tokens[0]}` && !(await dlgAberto(p)), await lerClip(p));
  });
  await t('AC21 erros do "Copiar meu link"', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await grant(d); await abreDet(d, fx(2), { isMe: 0 });
    const sentinela = 'SENTINELA-FICTICIA'; await p.evaluate((x) => navigator.clipboard.writeText(x), sentinela);
    const casos = [
      ['not_your_turn', { actFail: 'not_your_turn' }, 'Ainda não é a sua vez de assinar.', null],
      ['not_open', { actFail: 'not_open' }, 'Este envio já não está aberto, então esta ação não está mais disponível.', fx(2, { extra: { status: 'cancelled', state: 'cancelado', cancelled_at: new Date().toISOString() } })],
      ['not_found', { actFail: 'not_found' }, 'Não encontramos este item. Atualizamos a tela.', null],
      ['email_not_confirmed', { actFail: 'email_not_confirmed' }, 'Confirme seu e-mail para copiar o seu link.', null],
      [403, { actFail: 403 }, 'Você não tem permissão para esta ação.', null],
      [429, { actFail: 429 }, 'Muitas tentativas. Aguarde um pouco e tente de novo.', null],
      [500, { actFail: 500 }, 'Sem conexão. Não foi possível gerar o link. Tente de novo.', null],
      ['abort', { actFail: 'abort' }, 'Sem conexão. Não foi possível gerar o link. Tente de novo.', null],
      ['badBody {}', { actFail: 'badBody', actBad: 'vazio' }, 'Não foi possível gerar o link agora. Tente de novo.', null],
      ['badBody {token:123}', { actFail: 'badBody', actBad: 'num' }, 'Não foi possível gerar o link agora. Tente de novo.', null],
      ['badBody {token:"x"}', { actFail: 'badBody', actBad: 'curto' }, 'Não foi possível gerar o link agora. Tente de novo.', null],
    ];
    for (const [nome, mode, esperado, depois] of casos) {
      await vai(d, fx(2), { isMe: 0, actFail: undefined, actFailN: undefined, actBad: undefined, getFail: undefined, ...mode }); const tk0 = d.fake.state.act.tokens.length;
      if (depois) d.fake.state.mode.get = depois;
      await p.click('[data-k=a-copiar-link]'); await wait(p, () => document.querySelector('#det-res-acao .banner'));
      check(`AC21 ${nome}: texto exato, nada copiado e nenhum token na tela`, (await reg(p)) === esperado && (await lerClip(p)) === sentinela && !TOKEN.test(await p.evaluate(() => document.documentElement.outerHTML + document.body.innerText)), [await reg(p), await lerClip(p)]);
      if (nome === 'email_not_confirmed') check('AC21 email_not_confirmed: "Ir para Conta" leva a #/conta/perfil', (await p.locator('#det-res-acao a:has-text("Ir para Conta")').getAttribute('href')) === '#/conta/perfil');
      if (nome === 403) check('AC21 403: "Ir para Documentos"', (await p.locator('#det-res-acao a:has-text("Ir para Documentos")').getAttribute('href')) === '#/documentos');
      if (nome === 'not_open') check('AC21 not_open: informativo e releitura mostra o envelope cancelado', (await p.locator('#det-res-acao .banner.info').count()) === 1 && /^Cancelado/.test(await tx(p, '.page-sub')));
      check(`AC21 ${nome}: foco de volta ao botão (ou à tela, se a releitura mudou o envelope)`, ['a-copiar-link'].includes(await foco(p)) || nome === 'not_open', await foco(p));
      await varre(p, `copiar erro ${nome}`);
    }
    await varreToken(d, 'depois dos erros de cópia', d.fake.state.act.tokens);
  });
  check('AC22 NÃO TESTADO: abrir o link copiado e assinar (depende da 3.1; assinar.js ainda não aceita token env_). O teste termina em "link com formato certo copiado, token novo no banco" (t-acoes-db AC33)', true);

  // ================================================================================================ AC23 uma ação por vez
  await t('AC23 uma ação por vez', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), { isMe: 2, actDelay: 1500 });
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await p.waitForTimeout(80);
    const est = await p.evaluate(() => [...document.querySelectorAll('[data-acao]')].filter((b) => !b.getAttribute('data-acao').startsWith('baixar')).map((b) => [b.getAttribute('aria-disabled'), b.getAttribute('aria-busy'), b.disabled]));
    check('AC23 em voo: os 3 botões do cartão e os "Lembrar" por signatário ficam aria-disabled e aria-busy (nunca disabled)', est.length === 5 && est.every((x) => x[0] === 'true' && x[1] === 'true' && x[2] === false), est);
    const c0 = d.fake.state.act.calls.length; const g0 = nRpc(d, 'sign_env_get');
    await p.dispatchEvent('[data-k=a-cancelar]', 'click'); await p.dispatchEvent('[data-k=a-copiar-link]', 'click'); await p.dispatchEvent('[data-k=a-lembrar]', 'click'); await p.dispatchEvent(btnSig(1), 'click');
    await p.waitForTimeout(150);
    check('AC23 cliques neles não geram chamada nem outro diálogo (só o da ação em andamento segue aberto)', d.fake.state.act.calls.length === c0 && (await p.locator('.modal').count()) === 1, d.fake.state.act.calls.length - c0);
    check('AC23 "Atualizar" não gera releitura até terminar', (await p.locator('.det-barra button').isDisabled()) && nRpc(d, 'sign_env_get') === g0, nRpc(d, 'sign_env_get') - g0);
    check('AC23 a frase de cada botão diz "Aguarde a ação em andamento."', (await tx(p, '#det-ac-j-lembrar')) === 'Aguarde a ação em andamento.' && (await tx(p, '#det-ac-j-cancelar')) === 'Aguarde a ação em andamento.');
    await wait(p, () => document.querySelector('[data-k=a-cancelar]') && !document.querySelector('[data-k=a-cancelar]').hasAttribute('aria-busy'));
    check('AC23 ao terminar: 1 releitura só e os botões voltam (menos o que entrou em intervalo)', nRpc(d, 'sign_env_get') === g0 + 1 && (await dis(p, '[data-k=a-cancelar]')) === null && (await dis(p, btnSig(0))) === 'true' && (await dis(p, btnSig(1))) === null && !(await p.locator('.det-barra button').isDisabled()), [nRpc(d, 'sign_env_get') - g0, await dis(p, btnSig(1))]);
  });

  // ================================================================================================ AC24 teclado
  await t('AC24 teclado', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), { isMe: 2 });
    await p.reload(); await pronto(p);
    const ordem = [];
    for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; return a.getAttribute('data-acao') ? a.getAttribute('data-k') : a.tagName.toLowerCase() + ':' + (a.textContent || '').trim().slice(0, 14); })); }
    const alvo = ['s0-lembrar', 's1-lembrar', 'a-lembrar', 'a-cancelar', 'a-copiar-link', 'a-baixar-original', 'a-baixar-final'];
    let pos = -1; const ok = alvo.every((k) => { const i = ordem.findIndex((x, j) => j > pos && x === k); if (i < 0) return false; pos = i; return true; });
    check('AC24 Tab percorre os botões de ação na ordem visual (Lembrar de cada signatário, depois o cartão)', ok, ordem.join(' | '));
    await p.focus('[data-k=a-baixar-original]');
    const foco2 = await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { out: cs.outlineStyle, w: parseFloat(cs.outlineWidth), sh: cs.boxShadow }; });
    check('AC24 foco visível no botão desabilitado (aria-disabled é focável)', (foco2.out !== 'none' && foco2.w >= 2) || foco2.sh !== 'none', foco2);
    const c0 = d.fake.state.log.length; await p.keyboard.press('Enter'); await p.keyboard.press('Space'); await p.waitForTimeout(100);
    check('AC24 Enter e Espaço em aria-disabled não fazem nada', d.fake.state.log.length === c0 && !(await dlgAberto(p)));
    await p.focus('[data-k=a-lembrar]'); await p.keyboard.press('Enter'); await p.waitForSelector('.modal');
    check('AC24 Enter abre o diálogo; foco inicial em "Voltar"', (await foco(p)) === 'button:Voltar');
    const trilha = []; for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); trilha.push(await p.evaluate(() => { const a = document.activeElement; return a.closest('.modal') ? (a.textContent || '').trim().slice(0, 16) || a.getAttribute('aria-label') : 'FORA'; })); }
    check('AC24 o foco fica preso no diálogo (nunca sai) e cicla', !trilha.includes('FORA') && new Set(trilha).size >= 2, trilha);
    await p.keyboard.press('Shift+Tab'); check('AC24 Shift+Tab também fica dentro', await p.evaluate(() => !!document.activeElement.closest('.modal')));
    await p.keyboard.press('Escape');
    check('AC24 Esc fecha e devolve o foco ao botão de origem', !(await dlgAberto(p)) && (await foco(p)) === 'a-lembrar', await foco(p));
    await p.focus('[data-k=a-cancelar]'); await p.keyboard.press('Enter'); await p.waitForSelector('.modal');
    check('AC24 cancelar: foco inicial em "Manter envio"', (await foco(p)) === 'button:Manter envio');
    await p.setViewportSize({ width: 640, height: 800 });
    const o = await overflow(p);
    check('AC24 zoom 200% (640 px efetivos) com o diálogo aberto: sem rolagem horizontal', !o.hscroll && o.over.length === 0, o);
    await p.keyboard.press('Escape'); await p.setViewportSize({ width: 640, height: 800 });
    const o2 = await overflow(p); check('AC24 zoom 200% com a página: sem rolagem horizontal e sem elemento fora da borda', !o2.hscroll && o2.over.length === 0, o2);
  });

  // ================================================================================================ AC25 XSS e privacidade
  await t('AC25 XSS e privacidade', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await grant(d);
    const nomes = ['<script>window.__xss=1</script>', 'Fulano <img src=x onerror=window.__xss=2> "aspas" \'s\' 😀', 'مرحبا بالعالم 😀 & <b>x</b>'];
    const f = fx(3, { me: 2, extra: { name: 'Doc <img src=x onerror=window.__xss=5> "q" 😀 مرحبا' }, sig: { 0: { name: nomes[0], email: 'x'.repeat(160 - 15) + '@exemplo.com.br' }, 1: { name: nomes[1] }, 2: { name: nomes[2], email: 'r@exemplo.com.br' } } });
    await abreDet(d, f, { isMe: 2, actFail: 'too_soon', actFailOnly: 'sign_env_remind', actFailAt: 2 });
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal');
    const lis = await sel(p, '.modal li');
    check('AC25 lote: <script>, <img onerror>, aspas, emoji e RTL aparecem literais no diálogo; nada injetado; window.__xss nulo', lis.length === 2 && lis[0].startsWith(nomes[0]) && lis[1].startsWith(nomes[1]) && (await p.locator('.modal script, .modal img, .modal b').count()) === 0 && (await p.evaluate(() => window.__xss)) === undefined, lis);
    await p.click(okBtn); await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner')); await p.waitForTimeout(100);
    check('AC25 a região de falha parcial e o toast mostram o nome literal', (await reg(p)).includes(`${nomes[1]} (já recebeu`) && (await toastTxt(p)).includes('1 de 2'), await reg(p));
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal');
    check('AC25 cancelamento: o nome do documento com <img onerror> fica literal entre aspas', (await dlg(p)).includes('“Doc <img src=x onerror=window.__xss=5> "q" 😀 مرحبا” será cancelado') && (await p.locator('.modal img').count()) === 0 && (await p.evaluate(() => window.__xss)) === undefined);
    await p.keyboard.press('Escape');
    const o = await overflow(p); check('AC25 nome e e-mail de 160: sem rolagem horizontal', !o.hscroll && o.over.length === 0, o);
    await p.click('[data-k=a-copiar-link]'); await wait(p, () => document.querySelector('#toast-root .toast:last-child')); await p.waitForTimeout(300);
    const ttl = await p.title();
    const segredos = ['xxxxxxxxxx', 'Fulano', 'pessoa0@', 'pessoa1@', 'مرحبا', 'window.__xss', ...d.fake.state.act.tokens];
    const st = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage)); const dados = await p.evaluate(() => JSON.stringify([...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.value))));
    check('AC25 nome, e-mail, token e link não aparecem em console, URL, storage, title nem data-*', segredos.every((x) => !d.consoleAll.join('\n').includes(x) && !st.includes(x) && !p.url().includes(x) && !ttl.includes(x) && !dados.includes(x)));
    const src = ['views/detalhe-acoes.js', 'lib/detalhe-acoes.js', 'views/detalhe.js', 'lib/detalhe.js'].map((fl) => fs.readFileSync(path.resolve(__dirname, '../../../apps/sign/js/' + fl), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check('AC25 nenhum innerHTML, outerHTML, insertAdjacentHTML, document.write, eval, new Function nem console. no código novo', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|console\./.test(src));
    check('AC25 o código novo não toca storage (localStorage/sessionStorage/indexedDB)', !/localStorage|sessionStorage|indexedDB/.test(src));
    check('AC25 sem erros de JS/CSP', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  // ================================================================================================ AC26 texto em todos os estados e diálogos
  await t('AC26 texto: estados, diálogos e regiões', open, { width: 390, height: 900 }, async (d) => {
    const p = d.page; await grant(d); await abreDet(d, fx(3), { isMe: 2 });
    await varre(p, 'cartão com tudo habilitado');
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await varre(p, 'diálogo de lembrete (1)'); await p.keyboard.press('Escape');
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); await varre(p, 'diálogo de lembrete (lote)'); await p.keyboard.press('Escape');
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await varre(p, 'diálogo de cancelamento'); await p.keyboard.press('Escape');
    for (const f of ['cancelado', 'assinado', 'recusado', 'expirado', 'sequencial', 'semSignatarios', 'dez', 'estranho']) { await vai(d, f, { isMe: 0 }); await varre(p, `estado ${f}`); }
    await vai(d, fx(2, { last: { 0: 60, 1: 90 } }), { isMe: undefined }); await varre(p, 'intervalo');
    await vai(d, fx(3), { isMe: 2, actFail: 'too_soon', actFailOnly: 'sign_env_remind', actFailAt: 2 }); await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); await p.click(okBtn); await wait(p, () => document.querySelector('#det-res-acao .banner')); await varre(p, 'região de falha parcial');
    await p.addInitScript(() => {}); await p.evaluate(() => { const rej = () => Promise.reject(new Error('x')); navigator.clipboard.write = rej; navigator.clipboard.writeText = rej; });
    await vai(d, fx(2), { isMe: 0, actFail: undefined, actFailAt: undefined, actFailOnly: undefined }); await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('.modal'); await varre(p, 'diálogo de cópia manual'); await p.keyboard.press('Escape');
    check('AC26 sem [preencher] visível em nenhum dos estados acima', true);
  });

  // ================================================================================================ AC27 módulo que não baixa
  await t('AC27 o módulo de ações não baixa', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; let bloqueio = true; await d.ctx.route('**/js/views/detalhe-acoes.js*', (r) => (bloqueio ? r.abort() : r.continue()));
    await abreDet(d, fx(2), {}); await p.waitForTimeout(1600); /* passa o pré-carregamento ocioso (que também falha) */
    await p.click('[data-k=a-cancelar]');
    await wait(p, () => document.querySelector('#det-res-acao .banner'));
    check('AC27 região role=alert "Não foi possível abrir esta ação agora. Tente de novo." com o botão "Tentar de novo"', (await reg(p)) === 'Não foi possível abrir esta ação agora. Tente de novo.' && (await p.getAttribute('#det-res-acao .banner', 'role')) === 'alert' && (await p.locator('#det-res-acao button:has-text("Tentar de novo")').count()) === 1, await reg(p));
    check('AC27 nenhum botão morto: os botões de ação seguem ativos e a releitura/outras ações funcionam', (await dis(p, '[data-k=a-cancelar]')) === null && (await dis(p, '[data-k=a-lembrar]')) === null);
    await p.click('#det-res-acao button:has-text("Tentar de novo")'); await wait(p, () => document.querySelector('#det-res-acao .banner') && document.querySelector('#det-res-acao .banner').innerText.includes('Não foi possível abrir'));
    check('AC27 "Tentar de novo" repete (e falha de novo enquanto bloqueado), sem diálogo nem chamada', !(await dlgAberto(p)) && nRpc(d, 'sign_env_cancel') === 0);
    bloqueio = false; await p.click('#det-res-acao button:has-text("Tentar de novo")'); await p.waitForSelector('.modal', { timeout: 8000 });
    check('AC27 liberado o download, "Tentar de novo" abre o diálogo de cancelamento (o módulo veio por URL nova)', (await tx(p, '.modal h2')) === 'Cancelar este envio?');
    await p.keyboard.press('Escape');
  });

  // ================================================================================================ AC28 regressão da 2.2
  await t('AC28 regressão da 2.2', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, 'enviado');
    check('AC28 sem tag "Em breve" e sem a frase única antiga', (await p.locator('.det-ac .tag').count()) === 0 && !/Em breve|Estas ações ainda não estão disponíveis/.test(await tx(p, '.det-ac')));
    check('AC28 sem is_me: "Copiar meu link" some; ficam Lembrar, Cancelar e os 2 downloads', (await sel(p, '.det-ac button')).join('|') === 'Lembrar signatários|Cancelar envio|Baixar original|Baixar PDF assinado', await sel(p, '.det-ac button'));
    const c0 = d.fake.state.log.length;
    for (const id of ['baixar-original', 'baixar-final']) { await p.click(`[data-acao=${id}]`, { force: true }); await p.focus(`[data-acao=${id}]`); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); }
    await p.waitForTimeout(150);
    check('AC28 os 2 downloads seguem aria-disabled, focáveis, "Disponível em breve." e sem nenhuma chamada', (await p.locator('[data-acao^=baixar][aria-disabled=true]').count()) === 2 && (await tx(p, '#det-ac-j-baixar-original')) === 'Disponível em breve.' && (await tx(p, '#det-ac-j-baixar-final')) === 'Disponível em breve.' && d.fake.state.log.length === c0 && !(await dlgAberto(p)));
    check('AC28 ids data-acao e ordem preservados', (await p.$$eval('.det-ac button', (a) => a.map((b) => b.getAttribute('data-acao')))).join() === 'lembrar,cancelar,baixar-original,baixar-final');
  });

  // ================================================================================================ ciclo 2: A-01, A-03, A-04 e M-2 na tela
  await t('C2 A-01 o aviso de 6 h do lote fica à vista sem rolar (320x568, 10 signatários)', open, { width: 320, height: 568 }, async (d) => {
    const p = d.page; await abreDet(d, fx(10), {});
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); await p.waitForTimeout(400);
    const v = await p.evaluate(() => {
      const corpo = [...document.querySelectorAll('.modal *')].find((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY));
      const alvo = (txt) => { const e = [...document.querySelectorAll('.modal p')].find((x) => x.textContent.includes(txt)); if (!e) return null; const r = e.getBoundingClientRect(); const c = (corpo || document.querySelector('.modal')).getBoundingClientRect(); return { dentro: r.top >= c.top - 1 && r.bottom <= c.bottom + 1 }; };
      return { rola: !!corpo, prazo: alvo('horas'), link: alvo('link novo'), botao: !!document.querySelector('.modal-foot .btn') && document.querySelector('.modal-foot .btn:last-child').getBoundingClientRect().bottom <= innerHeight + 1 };
    });
    check('C2 A-01: com a lista rolando por dentro, as frases do prazo (6 horas) e do link novo estão DENTRO da área visível do diálogo, sem rolar', v.rola && v.prazo && v.prazo.dentro && v.link && v.link.dentro && v.botao, v);
    check('C2 A-01: a frase do prazo vem antes da lista de signatários', await p.evaluate(() => { const ps = [...document.querySelectorAll('.modal p')]; const pz = ps.find((x) => x.textContent.includes('horas')); const ul = document.querySelector('.modal ul'); return !!(pz.compareDocumentPosition(ul) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    await p.keyboard.press('Escape');
  });
  await t('C2 A-03 o link da cópia manual aparece inteiro, sem rolar dentro do campo (320)', open, { width: 320, height: 700 }, async (d) => {
    const p = d.page; await grant(d);
    await p.addInitScript(() => { const rej = () => Promise.reject(new DOMException('negado', 'NotAllowedError')); try { navigator.clipboard.write = rej; navigator.clipboard.writeText = rej; } catch (e) { /* sem clipboard */ } });
    await abreDet(d, fx(2), { isMe: 0 });
    await p.click('[data-k=a-copiar-link]'); await p.waitForSelector('#det-link'); await p.waitForTimeout(400);
    const o = await p.evaluate(() => { const t = document.querySelector('#det-link'); return { sh: t.scrollHeight, ch: t.clientHeight, st: t.scrollTop, len: t.value.length }; });
    check('C2 A-03: o campo não rola por dentro (scrollHeight <= clientHeight) e está no topo', o.sh <= o.ch + 1 && o.st === 0 && o.len > 60, o);
    await p.keyboard.press('Escape');
  });
  await t('C2 A-04 diálogo de ação dispensa os avisos pendentes (não cobrem o rodapé)', open, { width: 320, height: 700 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), {});
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn); await wait(p, () => !document.querySelector('.modal') && document.querySelector('#toast-root .toast'));
    check('C2 A-04: o aviso de sucesso aparece depois do lembrete', (await toastTxt(p)).includes('Lembrete enviado'));
    await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.waitForTimeout(250);
    check('C2 A-04: ao abrir o diálogo de cancelar, nenhum aviso pendente fica sobre ele', (await p.locator('#toast-root .toast:not(.out)').count()) === 0, await toastTxt(p));
    await p.keyboard.press('Escape');
  });
  await t('C2 M-2 teto técnico de e-mails: mensagens por tipo', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(2), { actFail: 'email_limit_dest', actFailOnly: 'sign_env_remind', actFailN: 1 });
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); const g0 = nRpc(d, 'sign_env_get'); await p.click(okBtn);
    await wait(p, () => document.querySelector('.modal .banner.danger'));
    check('C2 M-2 dest: texto traduzido dentro do diálogo (alert), sem o código cru, diálogo aberto e sem releitura', (await tx(p, '.modal .banner')) === 'Esta pessoa já recebeu muitos e-mails hoje. Tente de novo amanhã.' && (await p.getAttribute('.modal .banner', 'role')) === 'alert' && (await dlgAberto(p)) && !/email_limit/.test(await tx(p, '.modal')) && nRpc(d, 'sign_env_get') === g0, await tx(p, '.modal'));
    await p.keyboard.press('Escape');
    d.fake.state.mode.actFail = 'email_limit_owner'; d.fake.state.mode.actFailN = 1;
    await p.click(btnSig(0)); await p.waitForSelector('.modal'); await p.click(okBtn); await wait(p, () => document.querySelector('.modal .banner.danger'));
    check('C2 M-2 owner: texto traduzido e sem o código cru', (await tx(p, '.modal .banner')) === 'Você atingiu o limite de e-mails enviados por hoje. Tente de novo amanhã.' && !/email_limit/.test(await tx(p, '.modal')), await tx(p, '.modal'));
    await p.keyboard.press('Escape');
  });
  await t('C2 M-2 teto técnico de e-mails: lote com uma pessoa no teto', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; await abreDet(d, fx(3), { actFail: 'email_limit_dest', actFailOnly: 'sign_env_remind', actFailAt: 2 });
    await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('C2 M-2 lote: a falha da 2ª pessoa vira motivo curto na região de resultado, sem código cru', /limite diário de e-mails desta pessoa/.test(await tx(p, '#det-res-acao')) && !/email_limit/.test(await tx(p, '#det-res-acao')), await tx(p, '#det-res-acao'));
  });

  // ================================================================================================ C3 N-01 convite que não saiu (envio sequencial)
  const HORA = 60 * MIN;
  /* sequencial: Pessoa A assinou; Pessoa B (na vez) sem convite; Pessoa C fora da vez. extra = invite_block / invite_retry_at da Pessoa B */
  const conv = (extra, me) => fx(3, { seq: true, sig: { 0: { status: 'signed', viewed_at: new Date(Date.now() - 200 * MIN).toISOString(), signed_at: new Date(Date.now() - 100 * MIN).toISOString(), hash: 'f'.repeat(64) }, 1: { notified_at: null, invite_block: null, invite_retry_at: null, ...extra }, 2: { notified_at: null } } });
  await t('C3 N-01 convite bloqueado pelo teto: estado explícito, sem "Aguardando a vez" enganoso', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page; const retry = Date.now() + 20 * HORA;
    await abreDet(d, conv({ invite_block: 'dest', invite_retry_at: new Date(retry).toISOString() }));
    const txt = await tx(p, '.det-sig:nth-child(2) .det-convite');
    check('C3 N-01: o cartão da Pessoa B diz que o convite ainda não foi enviado, que é a vez dela, o motivo traduzido e QUANDO poderá tentar de novo', txt.startsWith('O convite para Pessoa B Exemplo ainda não foi enviado. Já é a vez dessa pessoa assinar. Esta pessoa já recebeu muitos e-mails seus hoje. Você poderá tentar de novo ' + quando(retry, Date.now()) + '.') && /Reenviar convite$/.test(txt), txt);
    check('C3 N-01: o selo da Pessoa B é "Convite ainda não enviado" (não "Aguardando a vez"); o da Pessoa C (fora da vez) continua "Aguardando a vez"', /Convite ainda não enviado/.test(await tx(p, '.det-sig:nth-child(2) .tag')) && !/Aguardando a vez/.test(await tx(p, '.det-sig:nth-child(2)')) && /Aguardando a vez/.test(await tx(p, '.det-sig:nth-child(3) .tag')) && (await p.locator('.det-sig:nth-child(3) .det-convite').count()) === 0);
    check('C3 N-01: com o teto ainda valendo o botão "Reenviar convite" fica aria-disabled e clicar não abre diálogo nem chama o servidor; aria-label com o nome', (await dis(p, btnSig(1))) === 'true' && (await p.getAttribute(btnSig(1), 'aria-label')) === 'Reenviar convite para Pessoa B Exemplo' && await (async () => { await p.click(btnSig(1), { force: true }); await p.waitForTimeout(250); return !(await dlgAberto(p)) && nRpc(d, 'sign_env_remind') === 0; })());
    check('C3 N-01: o lote "Lembrar signatários" não inclui o convite pendente (desativado, ninguém recebeu convite ainda)', (await dis(p, '[data-k=a-lembrar]')) === 'true');
    const ev = await sel(p, '.det-ev');
    check('C3 N-01: nenhum texto cru (invite_block, dest, email_limit) na tela', !/invite_|email_limit|\bdest\b/.test(await tx(p, '.det')));
    await varre(p, 'convite pendente');
  });
  await t('C3 N-01 limite do dono e 72 h depois (já liberado)', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page;
    await abreDet(d, conv({ invite_block: 'owner', invite_retry_at: new Date(Date.now() + 2 * HORA).toISOString() }));
    check('C3 N-01: limite do dono: "Você atingiu o limite de e-mails enviados por hoje." e a hora', /Você atingiu o limite de e-mails enviados por hoje\. Você poderá tentar de novo hoje às |amanhã às /.test(await tx(p, '.det-sig:nth-child(2) .det-convite')), await tx(p, '.det-sig:nth-child(2) .det-convite'));
    await vai(d, conv({ invite_block: 'dest', invite_retry_at: new Date(Date.now() - 48 * HORA).toISOString() }));
    const t2 = await tx(p, '.det-sig:nth-child(2) .det-convite');
    check('C3 N-01: 72 h depois o motivo vem com "Já é possível tentar de novo." e o botão está habilitado', /Já é possível tentar de novo\.$|Já é possível tentar de novo\. Reenviar convite$/.test(t2) && (await dis(p, btnSig(1))) === null, [t2, await dis(p, btnSig(1))]);
  });
  await t('C3 N-01 o botão se habilita sozinho quando o limite libera (sem recarregar)', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page;
    await abreDet(d, conv({ invite_block: 'dest', invite_retry_at: new Date(Date.now() + 2500).toISOString() }));
    check('C3 N-01 (timer): no começo está desativado', (await dis(p, btnSig(1))) === 'true');
    await wait(p, () => { const b = document.querySelector('[data-k="s1-lembrar"]'); return b && b.getAttribute('aria-disabled') === null; });
    check('C3 N-01 (timer): passado o horário, habilita sem nova leitura (nenhum sign_env_get extra) e o texto deixa de prometer a espera', (await dis(p, btnSig(1))) === null && nRpc(d, 'sign_env_get') === 1, nRpc(d, 'sign_env_get'));
  });
  await t('C3 N-01 reenviar o convite: diálogo, chamada, releitura e estado novo', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page;
    await abreDet(d, conv({}));
    const t0c = await tx(p, '.det-sig:nth-child(2) .det-convite');
    check('C3 N-01: sem bloqueio conhecido o texto é só o fato (sem motivo) e o botão está habilitado', t0c === 'O convite para Pessoa B Exemplo ainda não foi enviado. Já é a vez dessa pessoa assinar. Reenviar convite' && (await dis(p, btnSig(1))) === null, t0c);
    const g0 = nRpc(d, 'sign_env_get');
    await p.click(btnSig(1)); await p.waitForSelector('.modal');
    const dl = await dlg(p);
    check('C3 N-01: diálogo próprio: "Enviar o convite a Pessoa B Exemplo?", e-mail, link novo e a regra das 6 h para lembretes depois; botões Voltar e Enviar convite; foco em Voltar', (await tx(p, '.modal h2')) === 'Enviar o convite a Pessoa B Exemplo?' && dl.includes('Enviaremos um e-mail de convite para pessoa1@exemplo.com.br.') && dl.includes('O convite leva um link de assinatura novo.') && dl.includes('depois de 6 horas') && (await sel(p, '.modal-foot .btn')).join() === 'Voltar,Enviar convite' && (await foco(p)) === 'button:Voltar', [dl, await foco(p)]);
    await p.keyboard.press('Escape');
    check('C3 N-01: Esc fecha sem chamada e devolve o foco ao botão', !(await dlgAberto(p)) && nRpc(d, 'sign_env_remind') === 0 && (await foco(p)) === 's1-lembrar', await foco(p));
    await p.click(btnSig(1)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && !document.querySelector('.det-sig:nth-child(2) .det-convite'));
    const rem = d.fake.state.act.calls.filter((c) => c.fn === 'sign_env_remind');
    check('C3 N-01: 1 sign_env_remind com o signatário certo (corpo só {p_signer}) e 1 releitura; toast "Convite enviado"', rem.length === 1 && rem[0].arg === SL + '000000000001' && nRpc(d, 'sign_env_get') === g0 + 1 && JSON.stringify(d.fake.state.log.filter((l) => l.path.endsWith('sign_env_remind')).map((l) => Object.keys(l.body))) === '[["p_signer"]]' && /Convite enviado/.test(await toastTxt(p)) && /Enviamos um e-mail para Pessoa B Exemplo\./.test(await toastTxt(p)), [rem.length, await toastTxt(p)]);
    check('C3 N-01: depois do envio o selo vira "Convite enviado", o estado "ainda não enviado" some, aparece "Convite enviado em" e o evento "Convite enviado a Pessoa B Exemplo" entra na linha do tempo; e o Lembrar volta a seguir a regra das 6 h', /Convite enviado/.test(await tx(p, '.det-sig:nth-child(2) .tag')) && (await p.locator('.det-convite').count()) === 0 && /Convite enviado em/.test(await tx(p, '.det-sig:nth-child(2) .det-datas')) && (await sel(p, '.det-ev')).some((x) => /Convite enviado a Pessoa B Exemplo/.test(x)) && (await dis(p, btnSig(1))) === 'true', [await tx(p, '.det-sig:nth-child(2)')]);
    check('C3 N-01: o selo da Pessoa C (fora da vez) não mudou: "Aguardando a vez"', /Aguardando a vez/.test(await tx(p, '.det-sig:nth-child(3) .tag')));
    await varre(p, 'convite reenviado');
  });
  await t('C3 N-01 erros ao reenviar o convite: limite, suspensa, identidade, fora da vez', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page;
    await abreDet(d, conv({}));
    d.fake.state.mode.actFail = 'email_limit_dest';
    await p.click(btnSig(1)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => document.querySelector('.modal .det-dlg-erro .banner'));
    check('C3 N-01: limite do destinatário: o diálogo continua aberto com "Esta pessoa já recebeu muitos e-mails hoje. Tente de novo amanhã." e o botão "Enviar convite" volta', (await tx(p, '.modal .det-dlg-erro')) === 'Esta pessoa já recebeu muitos e-mails hoje. Tente de novo amanhã.' && (await sel(p, '.modal-foot .btn')).join() === 'Voltar,Enviar convite' && !/email_limit/.test(await dlg(p)));
    await p.click(voltarBtn);
    d.fake.state.mode.actFail = 'account_suspended';
    await p.click(btnSig(1)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => document.querySelector('.modal .det-dlg-erro .banner'));
    check('C3 N-3: conta suspensa: "Sua conta está suspensa para envios. Nenhum e-mail foi enviado." dentro do diálogo, sem código cru', (await tx(p, '.modal .det-dlg-erro')) === 'Sua conta está suspensa para envios. Nenhum e-mail foi enviado.');
    await p.click(voltarBtn);
    d.fake.state.mode.actFail = 'identity_required';
    await p.click(btnSig(1)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('C3 N-3: sem identidade: mensagem e o atalho "Verificar agora" levam a #/conta/verificacao?motivo=identity_required', /verifique seu contato/.test(await reg(p)) && (await p.getAttribute('#det-res-acao a.btn', 'href')) === '#/conta/verificacao?motivo=identity_required' && /Verificar agora/.test(await tx(p, '#det-res-acao a.btn')), [await reg(p)]);
    await p.click('#det-res-acao [data-k=dispensar]');
    d.fake.state.mode.actFail = 'not_your_turn';
    await p.click(btnSig(1)); await p.waitForSelector('.modal'); await p.click(okBtn);
    await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner'));
    check('C3 N-01: not_your_turn: aviso informativo e releitura (sem código cru)', /Ainda não é a vez desta pessoa assinar/.test(await reg(p)) && !/not_your_turn/.test(await reg(p)));
  });
  await t('C3 N-01 sequencial normal e envio simultâneo não mostram o estado de convite pendente', open, { width: 1280, height: 1000 }, async (d) => {
    const p = d.page;
    await abreDet(d, fx(3, { seq: true, sig: { 1: { notified_at: null }, 2: { notified_at: null } } }));
    check('C3 N-01: sequencial com o 1º ainda pendente (convidado): os próximos são "Aguardando a vez", sem estado de convite pendente', (await p.locator('.det-convite').count()) === 0 && /Aguardando a vez/.test(await tx(p, '.det-sig:nth-child(2) .tag')) && /Aguardando a vez/.test(await tx(p, '.det-sig:nth-child(3) .tag')));
    await vai(d, fx(2, {}));
    check('C3 N-01: envio simultâneo com todos convidados: sem estado de convite pendente', (await p.locator('.det-convite').count()) === 0);
  });

  // ================================================================================================ AC29 capturas (320 a 2560, claro e escuro, todos os estados, inclusive abaixo da dobra em >= 1024)
  if (!process.env.SEM_CAPTURAS) {
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const L = [320, 360, 375, 768, 1024, 1280, 1920, 2560];
    for (const w of L) for (const tema of ['light', 'dark']) await t(`AC29 capturas ${w} ${tema}`, open, { width: w, height: w >= 1280 ? 1000 : 900 }, async (d) => {
      const p = d.page; const R = `${w} ${tema}`; const tag = (n, x) => `acao-${n}${x ? '-' + x : ''}-${w}-${tema === 'dark' ? 'escuro' : 'claro'}.png`;
      await grant(d); d.fake.state.mode = { get: fx(3), isMe: 2 }; await logged(d); if (tema === 'dark') await d.setTheme('dark');
      const medidas = async (rot) => {
        const o = await overflow(p);
        const m = await p.evaluate(() => {
          const vis = (e) => e.getClientRects().length > 0;
          const pequenos = [...document.querySelectorAll('.det button, .det summary, .det a.btn, .modal button, #toast-root button')].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => x.h < 43.5 || x.w < 43.5);
          const icones = [...document.querySelectorAll('#view svg, .modal svg')].filter(vis).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 32.5 || b.height > 32.5).length;
          const bgDe = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; const k = c.match(/[\d.]+/g).map(Number); if (k.length < 4 || k[3] > 0.5) return k.slice(0, 3); } return [255, 255, 255]; };
          const par = [...document.querySelectorAll('.det-ac-item .help, .det-ac-sig .help, .det-convite .grow, .det-res-acao .grow, .modal p, .modal label, .modal li, .det-ac .btn.danger:not([aria-disabled=true])')].filter(vis).map((e) => ({ fg: getComputedStyle(e).color.match(/[\d.]+/g).map(Number).slice(0, 3), bg: bgDe(e), t: (e.textContent || '').trim().slice(0, 18) }));
          return { pequenos, icones, par };
        });
        check(`AC29 ${rot} ${R}: sem rolagem horizontal e nada fora da borda`, !o.hscroll && o.over.length === 0, o);
        check(`AC29 ${rot} ${R}: alvos (botões, summary) >= 44 px`, m.pequenos.length === 0, m.pequenos.slice(0, 4));
        check(`AC29 ${rot} ${R}: ícones <= 32 px`, m.icones === 0, m.icones);
        check(`AC29 ${rot} ${R}: contraste AA (>= 4,5) nas frases de ajuda, na região de resultado, no diálogo e no botão de perigo`, m.par.every((x) => cr(x.fg, x.bg) >= 4.5), m.par.filter((x) => cr(x.fg, x.bg) < 4.5).map((x) => [x.t, cr(x.fg, x.bg).toFixed(2)]));
        if (tema === 'light') await varre(p, `${rot} ${w}`);
      };
      /* >= 1024: o shell tem rolagem interna; o cartão Ações, os Signatários e a Linha do tempo são fotografados por elemento (abaixo da dobra) */
      const foto = async (nome, cartoes) => {
        await p.waitForTimeout(120);
        if (w >= 768 && cartoes) { await p.screenshot({ path: path.join(SHOTS, tag(nome, 'topo')) }); for (const [k, selr] of [['sigs', '.det-sigs'], ['acoes', '.det-ac'], ['linha', '.det-tl']]) { const el = p.locator(selr); if (await el.count()) await el.first().screenshot({ path: path.join(SHOTS, tag(nome, k)) }); } } else await p.screenshot({ path: path.join(SHOTS, tag(nome)), fullPage: !(await p.locator('.modal').count()) });
      };
      const rola = (sl) => p.evaluate((q) => { const e = document.querySelector(q); if (e) e.scrollIntoView({ block: 'center' }); }, sl);
      const estado = async (nome, fixture, mode, cartoes = true) => { await vai(d, fixture, { isMe: undefined, actFail: undefined, actFailAt: undefined, actFailOnly: undefined, actFailN: undefined, getFail: undefined, ...mode }); if (tema === 'dark') await d.setTheme('dark'); await medidas(nome); await foto(nome, cartoes); };
      const comDialogo = async (nome, abre, fixture, mode) => { await vai(d, fixture, { isMe: undefined, actFail: undefined, ...mode }); if (tema === 'dark') await d.setTheme('dark'); await p.click(abre); await p.waitForSelector('.modal'); await p.waitForTimeout(400); /* fim da animação de entrada */ await medidas(nome); await foto(nome, false); if (/lote10/.test(nome)) { await p.evaluate(() => { for (const e of document.querySelectorAll('.modal *')) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; }); await p.waitForTimeout(80); await p.screenshot({ path: path.join(SHOTS, tag(nome, 'fim')) }); /* A-01: o diálogo rolado até o fim */ } await p.keyboard.press('Escape'); await wait(p, () => !document.querySelector('.modal')); };
      // 1 e 2: cartão com tudo habilitado e indisponíveis
      await estado('cartao-habilitado', fx(3), { isMe: 2 });
      await rola('.det-ac');
      for (const [n, f, m] of [['indisp-cancelado', 'cancelado', { isMe: 0 }], ['indisp-assinado', 'assinado', { isMe: 0 }], ['indisp-recusado', 'recusado', { isMe: 0 }], ['indisp-expirado', 'expirado', { isMe: 0 }], ['indisp-desconhecido', { ...detFx('enviado', ID(9)), status: 'weird', state: 'xyz' }, { isMe: 0 }], ['indisp-intervalo', fx(2, { last: { 0: 60, 1: 90 } }), {}], ['indisp-vez', fx(2, { seq: true }), { isMe: 1 }], ['indisp-ja-assinou', fx(2, { sig: { 0: { status: 'signed', signed_at: new Date().toISOString() } } }), { isMe: 0 }]]) await estado(n, f, m);
      await estado('10-signatarios-10-botoes', fx(10), {});
      // 3: diálogos
      await comDialogo('dlg-lembrar-1', btnSig(0), fx(2), {});
      await comDialogo('dlg-lembrar-lote10', '[data-k=a-lembrar]', fx(10), {});
      await comDialogo('dlg-cancelar-nome140', '[data-k=a-cancelar]', fx(2, { extra: { name: 'N'.repeat(140) } }), {});
      // região de resultado e sucesso do cancelamento
      await vai(d, fx(3), { isMe: undefined, actFail: 'too_soon', actFailOnly: 'sign_env_remind', actFailAt: 2 }); if (tema === 'dark') await d.setTheme('dark');
      await p.click('[data-k=a-lembrar]'); await p.waitForSelector('.modal'); await p.click(okBtn); await wait(p, () => !document.querySelector('.modal') && document.querySelector('#det-res-acao .banner')); await p.waitForTimeout(250);
      await rola('#det-res-acao'); await medidas('regiao-resultado'); await foto('regiao-resultado', true);
      await vai(d, fx(2, { extra: { name: 'Contrato de prestação (exemplo)' } }), { isMe: undefined, actFail: undefined, actFailAt: undefined, actFailOnly: undefined }); if (tema === 'dark') await d.setTheme('dark');
      await p.click('[data-k=a-cancelar]'); await p.waitForSelector('.modal'); await p.click(okBtn); await wait(p, () => !document.querySelector('.modal') && /Cancelado/.test(document.querySelector('.page-sub')?.innerText || '')).catch(async (e) => { console.error('DBG', '',  JSON.stringify(d.fake.state.act.calls.slice(-3)), JSON.stringify(d.fake.state.mode).slice(0, 300)); throw e; }); await p.waitForTimeout(250);
      await medidas('sucesso-cancelar'); await foto('sucesso-cancelar', true);
      // N-01: o convite que não saiu (bloqueado, e liberado com o diálogo)
      await estado('convite-bloqueado', conv({ invite_block: 'dest', invite_retry_at: new Date(Date.now() + 20 * HORA).toISOString() }), {});
      await rola('.det-convite'); await foto('convite-bloqueado', true);
      await estado('convite-livre', conv({}), {});
      await comDialogo('dlg-convite', btnSig(1), conv({}), {});
      // cópia manual por último (sobrescreve o clipboard da página)
      await p.evaluate(() => { const rej = () => Promise.reject(new Error('x')); navigator.clipboard.write = rej; navigator.clipboard.writeText = rej; });
      await comDialogo('dlg-copia-manual', '[data-k=a-copiar-link]', fx(2), { isMe: 0 });
    });
  }

  done();
})();
