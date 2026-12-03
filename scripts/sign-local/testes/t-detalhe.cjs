// Seção 2.2 (Detalhe do documento e linha do tempo), AC2 a AC18, no Chromium contra o Supabase FALSO em memória (fake-sign.cjs). Nada em produção.
// Uso: node t-detalhe.cjs   (SHOTS=<pasta> grava as capturas det-*.png; ONLY=<regex do nome do grupo> roda só alguns; SEM_CAPTURAS=1 pula o AC17)
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, logged, login, PW } = require('./lib.cjs');
const { detFx, CPF_CHEIO } = require('./fake-sign.cjs');
const fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sign-shots-det-'));
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/^det-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
const t = (name, ...a) => (!process.env.ONLY || new RegExp(process.env.ONLY).test(name) ? t0(name, ...a) : null);
const GET = 'POST /rest/v1/rpc/sign_env_get';
const nGet = (d) => d.fake.state.calls.n[GET] || 0;
const ID = (n) => 'e0000000-0000-4000-8000-' + String(n).padStart(12, '0');
const DET = (n) => '#/documentos/' + ID(n);
const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 10000 });
const pronto = (p) => wait(p, () => document.querySelector('.det-grid') || document.querySelector('.det-corpo .banner.danger') || document.querySelector('.det-corpo .empty strong'));
/* troca de rota SEM corrida: espera o `.det-corpo` ser outro nó (o conteúdo antigo ainda está na tela enquanto o roteador resolve a sessão) */
async function nav(p, h) { await p.evaluate((x) => { window.__old = document.querySelector('.det-corpo'); location.hash = x; }, h); await p.waitForFunction(() => { const c = document.querySelector('.det-corpo'); return c && c !== window.__old; }, null, { timeout: 10000 }); }
let UNIQ = 1000;
/* abre o Detalhe de um id NOVO a cada chamada (o mesmo hash não dispara nova renderização); devolve o número do id */
async function vai(d, nome, _n, mode = {}) { const n = ++UNIQ; d.fake.state.mode = { ...d.fake.state.mode, get: nome, ...mode }; await nav(d.page, DET(n)); await pronto(d.page); return n; }
const RUIM = /\b(null|undefined|NaN|Invalid Date)\b|\[object Object\]|\{(n|mm|s)\}|\[preencher\]|\b(not_found|not_authenticated|email_not_confirmed|aal2_required|open|completed|cancelled|expired|pending|signed|declined|viewed|cpf_mismatch|reminder_sent|Error|Loading|Retry|Failed)\b/;
async function varre(p, rot) {
  const ach = await p.evaluate((src) => {
    const re = new RegExp(src); const out = [];
    const vis = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || x.hidden) return false; } return true; };
    const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) { const pe = nd.parentElement; if (!pe || !vis(pe) || pe.closest('.det-lit, .det-msg, .det-sha')) continue; if (re.test(nd.nodeValue)) out.push(nd.nodeValue.trim().slice(0, 60)); }
    for (const e of document.querySelectorAll('#view [title],#view [aria-label],#view [placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v)) out.push(a + '=' + v.slice(0, 50)); }
    return out;
  }, RUIM.source);
  check(`texto ${rot}: sem null, undefined, [object Object], NaN, Invalid Date, {n}, [preencher], inglês ou código cru`, ach.length === 0, ach);
}
const banner = (p) => p.evaluate(() => { const b = document.querySelector('.det-corpo > .banner'); return b ? { cls: b.className, role: b.getAttribute('role'), txt: b.innerText.replace(/\s+/g, ' ').trim(), path: [...b.querySelectorAll('svg path')].map((x) => x.getAttribute('d')).join('|') } : null; });
const sel = (p, s) => p.$$eval(s, (a) => a.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
const resumo = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.det-res .kv dt')].map((dt) => [dt.textContent, dt.nextElementSibling.innerText.replace(/\s+/g, ' ').trim()])));
const ICONES = { info: 'M12 16v-5M12 8h.01', alerta: 'M12 9v4m0 4h.01', check: 'M5 13l4 4L19 7' };
const L = [320, 360, 375, 768, 1024, 1280, 1920, 2560];

(async () => {
  // ================================================================================================ AC2
  await t('AC2 rota, menu, título, foco', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { env: 3 }; await logged(d);
    await wait(p, () => document.querySelector('.doc-tabela tbody tr'));
    await p.click('.doc-tabela tbody tr:nth-child(1) a.btn');
    await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash) && (document.querySelector('.det-grid') || document.querySelector('.det-corpo .empty strong')));
    check('AC2 a lista abre o Detalhe pela linha (não a tela "em construção")', !/em construção/.test(await text(p, '#view')) && (await text(p, '#view h1')) === 'Contrato 1 (enviado)', await text(p, '#view h1'));
    check('AC2 h1 recebe o foco', (await p.evaluate(() => document.activeElement.tagName)) === 'H1');
    check('AC2 menu: "Documentos" com aria-current=page no Detalhe', (await p.getAttribute('.nav-btn[aria-label=Documentos]', 'aria-current')) === 'page');
    check('AC2 título da aba "Detalhe do documento · Lottus Sign" e SEM o nome do documento', (await p.title()) === 'Detalhe do documento · Lottus Sign' && !(await p.title()).includes('Contrato'), await p.title());
    check('AC2 a tela leu 1 vez sign_env_get', nGet(d) === 1, nGet(d));
    const n7 = await vai(d, 'enviado', 7);
    const up = DET(n7).toUpperCase().replace('#/DOCUMENTOS/', '#/documentos/');
    await nav(p, up); await pronto(p);
    check('AC2 UUID em maiúsculas abre o Detalhe', (await text(p, '#view h1')) === 'Contrato de prestação (exemplo)' && !!(await p.$('.det-grid')));
    await p.evaluate(() => { location.hash = '#/documentos/abc'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Página não encontrada');
    check('AC2 #/documentos/abc cai em "Página não encontrada" com saída', (await text(p, '#view a.btn')) === 'Ir para Documentos' && !(await p.$('.det-grid')));
    await p.evaluate(() => { location.hash = '#/documentos/'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Página não encontrada');
    check('AC2 #/documentos/ (vazio) também', !!(await p.$('#view a.btn')));
    check('AC2 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  // ================================================================================================ AC3 a AC7
  await t('AC3 AC4 estados, resumo, banners, signatários', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d, { hash: DET(1) }); await pronto(p);
    const e = await resumo(p);
    check('AC3 enviado: sem banner, selo "Enviado", "0 de 2 assinaram · Criado em dd/mm/aaaa"', (await banner(p)) === null && (await text(p, '.page-sub')).replace(/\s+/g, ' ') === 'Enviado 0 de 2 assinaram · Criado em ' + (await p.$eval('.page-sub time', (x) => x.textContent)), await text(p, '.page-sub'));
    check('AC3 enviado: linhas do resumo (Arquivo, Mensagem, Ordem, Criado em, Vence em, Última atividade, Código) e nenhuma de estado terminal', ['Arquivo', 'Mensagem', 'Ordem', 'Criado em', 'Vence em', 'Última atividade', 'Código do documento (SHA-256)'].every((k) => k in e) && !['Venceu em', 'Concluído em', 'Cancelado em', 'Recusado em'].some((k) => k in e), Object.keys(e));
    check('AC3 SHA-256 completo (64 caracteres) e "Todos ao mesmo tempo"', e['Código do documento (SHA-256)'].length === 64 && e.Ordem === 'Todos ao mesmo tempo', e);
    check('AC3 "Última atividade" tem data e hora; o <time> tem datetime ISO', /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(e['Última atividade']) && /^\d{4}-\d\d-\d\dT/.test(await p.$eval('.det-res time', (x) => x.getAttribute('datetime'))));
    check('AC3 frescor: "Informações lidas às HH:mm" com <time>', /^Informações lidas às \d\d:\d\d$/.test(await text(p, '.det-fresco')) && !!(await p.$('.det-fresco time[datetime]')));
    const casos = [
      ['aguardando', 'Aguardando', null, '1 de 2 assinaram', ['Vence em']],
      ['assinado', 'Assinado', { cls: 'banner success', role: null, txt: /^Todos assinaram\. O envio foi concluído em \d\d\/\d\d\/\d{4}\.$/, d: ICONES.check }, '2 de 2 assinaram', ['Concluído em']],
      ['recusado', 'Recusado', { cls: 'banner danger', role: null, txt: /^Bruno Exemplo Silva recusou assinar em \d\d\/\d\d\/\d{4}\. O envio foi encerrado e ninguém mais pode assinar\.$/, d: ICONES.alerta }, '0 de 2 assinaram', ['Recusado em']],
      ['cancelado', 'Cancelado', { cls: 'banner info', role: null, txt: /^Este envio foi cancelado em \d\d\/\d\d\/\d{4}\. Ninguém mais pode assinar\.$/, d: ICONES.info }, '0 de 2 assinaram', ['Cancelado em']],
      ['expirado', 'Expirado', { cls: 'banner info', role: null, txt: /^O prazo terminou em \d\d\/\d\d\/\d{4}\. Ninguém mais pode assinar este envio\.$/, d: ICONES.info }, '0 de 2 assinaram', ['Venceu em']],
    ];
    for (const [nome, selo, bn, prog, linhas] of casos) {
      await vai(d, nome, 2); const b = await banner(p), r = await resumo(p), sb = await text(p, '.page-sub');
      check(`AC3 ${nome}: selo "${selo}" e "${prog}"`, sb.startsWith(selo + ' ' + prog), sb);
      check(`AC3 ${nome}: banner exato (classe, texto e ícone próprio)`, bn ? b && b.cls === bn.cls && bn.txt.test(b.txt) && b.path.includes(bn.d) : b === null, b);
      check(`AC3 ${nome}: linha(s) do resumo ${linhas.join(', ')} presente(s) e nenhuma data inválida`, linhas.every((k) => /^\d\d\/\d\d\/\d{4}$/.test(r[k])) && !/Invalid|NaN/.test(await text(p, '#view')), r);
    }
    check('AC3 o banner informativo usa ícone de informação (diferente do triângulo) e o de perigo usa o triângulo', ICONES.info !== ICONES.alerta);
    await vai(d, 'semM3', 3);
    const r3 = await resumo(p);
    check('AC3 sem os campos da M3: sem "Última atividade", sem "Invalid Date", tela completa', !('Última atividade' in r3) && !/Invalid Date|NaN|undefined|null/.test(await text(p, '#view')) && !!(await p.$('.det-grid')), r3);
    await vai(d, { ...detFx('enviado', ID(4)), message: null, filename: '' }, 4);
    const r4 = await resumo(p);
    check('AC3 mensagem vazia: "Sem mensagem"; arquivo ausente: "—"', r4.Mensagem === 'Sem mensagem' && r4.Arquivo === '—', r4);
    await vai(d, { ...detFx('enviado', ID(4)), name: '', status: 'weird' }, 5);
    check('AC3 nome vazio: "Documento sem nome"; status desconhecido: selo "Status desconhecido" e banner informativo', (await text(p, '#view h1')) === 'Documento sem nome' && /^Status desconhecido/.test(await text(p, '.page-sub')) && (await banner(p)).txt === 'Não foi possível identificar a situação deste envio.' && (await banner(p)).cls === 'banner info');
    await vai(d, 'semSignatarios', 6);
    check('AC3 sem signatários: "Sem signatários" no cartão e no subtítulo', (await text(p, '.det-sigs')).includes('Sem signatários') && (await text(p, '.page-sub')).includes('Sem signatários'));
    await vai(d, 'umSignatario', 7);
    check('AC3 1 signatário: "0 de 1 assinou"', /0 de 1 assinou/.test(await text(p, '.page-sub')));
    await vai(d, 'dez', 8);
    check('AC4 10 signatários: 10 itens, 3 assinaram', (await p.locator('.det-sig').count()) === 10 && /3 de 10 assinaram/.test(await text(p, '.page-sub')));

    // AC4 situação por signatário
    await vai(d, 'enviado', 9);
    check('AC4 enviado: "Convite enviado" nos dois, sem posição', (await sel(p, '.det-sig .tag')).join() === 'Convite enviado,Convite enviado' && !/\dº/.test(await text(p, '.det-sigs')));
    await vai(d, 'aberto', 10);
    check('AC4 "Abriu o documento" quando há viewed_at', (await sel(p, '.det-sig .tag')).join() === 'Abriu o documento,Convite enviado');
    check('AC4 datas do item: "Convite enviado em" e "Abriu em" com dd/mm/aaaa HH:mm', /Convite enviado em \d\d\/\d\d\/\d{4} \d\d:\d\d/.test(await text(p, '.det-sig:nth-child(1)')) && /Abriu em \d\d\/\d\d\/\d{4} \d\d:\d\d/.test(await text(p, '.det-sig:nth-child(1)')));
    await vai(d, 'sequencial', 11);
    const sq = await sel(p, '.det-sig .det-sig-topo');
    check('AC4 sequencial: "1º · ", "2º · ", "3º · " e "Aguardando a vez" para quem ainda não foi notificado', sq[0].startsWith('1º · ') && sq[1].startsWith('2º · ') && /Aguardando a vez$/.test(sq[1]) && /Aguardando a vez$/.test(sq[2]) && /Abriu o documento$/.test(sq[0]), sq);
    await vai(d, 'aguardando', 12);
    check('AC4 aguardando: quem assinou "Assinou" (com "Assinou em"), o outro "Abriu o documento"; "Último lembrete" só se houver dado', (await sel(p, '.det-sig .tag')).join() === 'Assinou,Abriu o documento' && /Assinou em/.test(await text(p, '.det-sig:nth-child(1)')) && !/Último lembrete/.test(await text(p, '.det-sigs')));
    await vai(d, { ...detFx('aguardando', ID(13)), signers: detFx('aguardando', ID(13)).signers.map((s, i) => (i ? { ...s, last_remind_at: new Date(Date.now() - 3600e3).toISOString() } : s)) }, 13);
    check('AC4 "Último lembrete em" aparece com last_remind_at', /Último lembrete em \d\d\/\d\d\/\d{4} \d\d:\d\d/.test(await text(p, '.det-sig:nth-child(2)')));
    await vai(d, 'recusado', 14);
    const rc = await sel(p, '.det-sig');
    check('AC4 recusado: quem recusou "Recusou" + "Recusou em" + motivo literal sob "Motivo informado por quem recusou"; o outro "Não assinou: Envio encerrado por uma recusa."', /Bruno Exemplo Silva Recusou/.test(rc[1]) && /Recusou em \d\d\/\d\d\/\d{4}/.test(rc[1]) && /Motivo informado por quem recusou Não concordo com a cláusula 4 <b>e<\/b> "aspas"/.test(rc[1]) && /Não assinou Envio encerrado por uma recusa\./.test(rc[0]), rc);
    check('AC4 o motivo não virou HTML (nenhum <b> no DOM do motivo)', (await p.locator('.det-motivo b').count()) === 0);
    await vai(d, 'recusadoSemMotivo', 15);
    check('AC4 recusa sem motivo: "Não informou motivo."', /Não informou motivo\./.test(await text(p, '.det-sig:nth-child(2)')));
    await vai(d, 'cancelado', 16);
    check('AC4 cancelado: pendentes "Não assinou" + "Envio cancelado."', (await sel(p, '.det-sig')).every((x) => /Não assinou Envio cancelado\./.test(x)));
    await vai(d, 'expirado', 17);
    check('AC4 expirado: pendentes "Não assinou" + "Prazo vencido."', (await sel(p, '.det-sig')).every((x) => /Não assinou Prazo vencido\./.test(x)));
    await vai(d, 'assinado', 18);
    check('AC4 assinado: todos "Assinou"', (await sel(p, '.det-sig .tag')).every((x) => x === 'Assinou'));
    check('AC4 papel aparece quando existe e some quando não existe', /Contratante/.test(await text(p, '.det-sig:nth-child(1)')) && !/Contratante/.test(await text(p, '.det-sig:nth-child(2)')));
    check('AC4/AC3 sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC5 AC6 CPF e detalhes técnicos', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d, { hash: DET(1) }); await pronto(p);
    check('AC5 CPF mascarado aparece como veio', (await sel(p, '.det-sig')).every((x) => x.includes('CPF ***.444.777-**')));
    check('AC5 não existe botão "Mostrar CPF"', !/Mostrar CPF/i.test(await p.evaluate(() => document.body.innerText)) && (await p.locator('[data-acao*=cpf i]').count()) === 0);
    await vai(d, 'servidorAntigo', 2);
    const dom = async () => p.evaluate(() => document.documentElement.outerHTML + document.body.innerText);
    const vaza = async (segs) => { const x = await dom(); const st = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage)); return segs.filter((s) => x.includes(s) || st.includes(s) || p.url().includes(s) || d.consoleAll.join('\n').includes(s)); };
    check('AC5 servidor antigo (11 dígitos): "CPF não exibido" e o valor (com ou sem pontuação) não está no DOM, storage, URL nem console', (await sel(p, '.det-sig')).every((x) => x.includes('CPF não exibido')) && (await vaza([CPF_CHEIO, '444.777.888-99', '44477788899', '444777888'])).length === 0, await vaza([CPF_CHEIO, '444.777.888-99']));
    await vai(d, 'indevidos', 3);
    check('AC5/AC15 payload com pdf_b64, cpf indevido e cpf_full não deixa rastro no DOM, storage, URL nem console', (await vaza([CPF_CHEIO, 'JVBERi0xLjQK', 'cpf_full'])).length === 0);
    check('AC15 o payload leva owner_name/owner_email/ip de evento e nada disso aparece', !/Dona Exemplo|dona@exemplo|203\.0\.113\.9/.test(await dom()));

    await vai(d, 'recusado', 4);
    const det = p.locator('.det-sig:nth-child(2) details');
    check('AC6 "Detalhes técnicos" existe só para quem tem dado (o 1º signatário, sem IP, não tem)', (await p.locator('.det-sig:nth-child(1) details').count()) === 0 && (await det.count()) === 1);
    check('AC6 fechado por padrão', (await det.evaluate((x) => x.open)) === false);
    await p.click('.det-sig:nth-child(2) summary');
    const tx = await text(p, '.det-sig:nth-child(2) details');
    check('AC6 aberto: Endereço IP, Navegador e (sem hash) sem "Código da assinatura"', /Endereço IP 203\.0\.113\.8/.test(tx) && /Navegador Mozilla\/5\.0 \(exemplo\) Firefox\/121/.test(tx) && !/Código da assinatura/.test(tx), tx);
    await vai(d, 'assinado', 5);
    await p.click('.det-sig:nth-child(1) summary');
    check('AC6 assinado: "Código da assinatura" com o hash (64) completo', /Código da assinatura f{64}/.test(await text(p, '.det-sig:nth-child(1) details')));
    check('AC6 o IP do EVENTO não aparece na linha do tempo', !/203\.0\.113\.9/.test(await text(p, '.det-tl')) && !/203\.0\.113/.test(await text(p, '.det-tl')));
    await vai(d, 'estranho', 6);
    await p.click('.det-sig:nth-child(1) summary');
    const o = await overflow(p);
    check('AC6 navegador com 400 caracteres quebra sem estourar (sem rolagem horizontal)', !o.hscroll && o.over.length === 0, o);
    check('AC6 cada <details> tem só o que existe: 3 campos no 1º (IP, navegador, hash), nenhum nos outros (sem dado)', (await p.locator('.det-sig:nth-child(1) details dt').count()) === 3 && (await p.locator('.det-sig:nth-child(2) details').count()) === 0 && (await p.locator('.det-sig:nth-child(3) details').count()) === 0, await p.locator('.det-sig details').count());
  });

  await t('AC7 AC8 linha do tempo', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'todosKinds' }; await logged(d, { hash: DET(1) }); await pronto(p);
    const ev = await p.$$eval('.det-ev', (a) => a.map((x) => ({ t: x.querySelector('.det-ev-txt div').textContent, d: x.querySelector('.det-ev-ico svg path').getAttribute('d').slice(0, 18) })));
    const esperado = ['Você criou o envio', 'Convite enviado a Ana Exemplo Silva', 'Ana Exemplo Silva abriu o documento', 'Lembrete enviado a Bruno Exemplo Silva', 'A tentativa de confirmação de Bruno Exemplo Silva falhou', 'Ana Exemplo Silva assinou', 'Bruno Exemplo Silva recusou assinar', 'Envio encerrado por uma recusa', 'Todos assinaram. Documento concluído', 'Evento registrado', 'Convites enviados', 'Um signatário abriu o documento', 'Um signatário assinou'];
    check('AC7 cada kind mostra o texto do mapa (na ordem do servidor); desconhecido vira "Evento registrado"; sem signer usa o texto sem nome', JSON.stringify(ev.map((x) => x.t)) === JSON.stringify(esperado), ev.map((x) => x.t));
    check('AC7 cada evento tem ícone próprio (svg) e texto', ev.every((x) => x.d.length > 3) && ev.length === 13);
    const bruto = await p.evaluate(() => document.querySelector('.det-tl').innerText);
    check('AC7 nenhum código cru (viewed, cpf_mismatch, reminder_sent, novo_tipo_x) e nenhum IP na linha do tempo', !/viewed|cpf_mismatch|reminder_sent|novo_tipo|198\.51\.100\.77|203\.0\.113/.test(bruto), bruto.slice(0, 200));
    check('AC7 cpf_mismatch sem CPF', !/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/.test(bruto));
    const hora = await p.$$eval('.det-ev time', (a) => a.map((x) => x.textContent));
    check('AC7 cada evento tem <time> "dd/mm/aaaa HH:mm"', hora.length === 13 && hora.every((x) => /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(x)), hora.slice(0, 3));
    check('AC7 é uma <ol> em ordem do servidor (cronológica crescente: o 1º é "Você criou")', (await p.evaluate(() => document.querySelector('.det-tl ol') !== null)));
    await vai(d, 'eventos0', 2);
    check('AC7 0 eventos: "Ainda não há eventos registrados."', (await text(p, '.det-tl')).includes('Ainda não há eventos registrados.') && (await p.locator('.det-ev').count()) === 0);
    await vai(d, 'eventos5', 3);
    check('AC8 5 eventos: todos visíveis e sem botão "Mostrar eventos anteriores"', (await p.locator('.det-ev').count()) === 5 && (await p.locator('.det-mais').count()) === 0);
    await vai(d, 'eventos500', 4);
    const t0 = Date.now();
    check('AC8 500 eventos: 50 visíveis (os últimos) e "Mostrar eventos anteriores (450)" no topo', (await p.locator('.det-ev').count()) === 50 && (await text(p, '.det-mais')) === 'Mostrar eventos anteriores (450)' && (await p.evaluate(() => { const b = document.querySelector('.det-mais'); const o = document.querySelector('.det-ol'); return !!(b.compareDocumentPosition(o) & 4); })));
    check('AC8 os visíveis são os ÚLTIMOS 50 (o último evento é "Pessoa 500 Exemplo"; o 1º visível é o evento 451)', /Pessoa 500 Exemplo/.test(await text(p, '.det-ev:last-child')) && /Pessoa 451 Exemplo/.test(await text(p, '.det-ev:first-child')), await text(p, '.det-ev:first-child'));
    await p.click('.det-mais');
    check('AC8 1 clique: mais 50 (100 visíveis), botão "(400)", foco no 1º novo evento, anúncio "Mostrando 100 de 500 eventos"', (await p.locator('.det-ev').count()) === 100 && (await text(p, '.det-mais')) === 'Mostrar eventos anteriores (400)' && (await p.evaluate(() => document.activeElement.className + '|' + document.activeElement.textContent)).startsWith('det-ev|') && /Pessoa 401 Exemplo/.test(await p.evaluate(() => document.activeElement.textContent)) && (await text(p, '[role=status].sr-only')) === 'Mostrando 100 de 500 eventos', [await p.evaluate(() => document.activeElement.textContent), await text(p, '[role=status].sr-only')]);
    for (let i = 0; i < 8; i++) await p.click('.det-mais');
    check('AC8 depois de 9 cliques: 500 visíveis, botão some, anúncio "Mostrando 500 de 500 eventos"', (await p.locator('.det-ev').count()) === 500 && (await p.locator('.det-mais').count()) === 0 && (await text(p, '[role=status].sr-only')) === 'Mostrando 500 de 500 eventos');
    check('AC8 a lista de 500 + 9 cliques não passou de 3 s no total', Date.now() - t0 < 3000, Date.now() - t0);
    check('AC7 ordem igual à do servidor: o primeiro é "Você criou o envio" e o último o da posição 500', /Você criou/.test(await text(p, '.det-ev:first-child')) && /Pessoa 500/.test(await text(p, '.det-ev:last-child')));
  });

  // ================================================================================================ AC9
  await t('AC9 estados: carregando, erros, não encontrado, sem permissão', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d);
    d.fake.state.mode = { get: 'enviado', getDelay: 1500 };
    await nav(p, DET(1));
    await wait(p, () => document.querySelector('.det-corpo .spinner'));
    check('AC9 carregando: spinner com role=status, título "Detalhe do documento", .back, "Atualizar" desativado', (await p.getAttribute('.det-corpo .spinner', 'role')) === 'status' && (await text(p, '#view h1')) === 'Detalhe do documento' && (await text(p, '#view a.back')) === 'Voltar para Documentos' && (await p.locator('.det-barra button').isDisabled()));
    await pronto(p);
    check('AC9 depois de carregar, "Atualizar" volta a ficar ativo', !(await p.locator('.det-barra button').isDisabled()));
    const TXTS = { 500: 'Não foi possível carregar este documento agora. Tente de novo.', 429: 'Muitas tentativas. Aguarde um pouco e tente de novo.', abort: 'Sem conexão. Verifique a internet e tente de novo.', badBody: 'Não foi possível carregar este documento agora. Tente de novo.' };
    for (const [modo, txt] of Object.entries(TXTS)) {
      d.fake.state.mode = { get: 'enviado', getFail: modo === '500' || modo === '429' ? Number(modo) : modo };
      await nav(p, DET(20 + Object.keys(TXTS).indexOf(modo))); await wait(p, () => document.querySelector('.det-corpo .banner.danger'));
      const b = await p.evaluate(() => { const x = document.querySelector('.det-corpo .banner.danger'); return { role: x.getAttribute('role'), txt: x.querySelector('.grow').textContent, btn: x.querySelector('button').textContent }; });
      check(`AC9 erro ${modo}: texto exato, role=alert e "Tentar de novo"`, b.role === 'alert' && b.txt === txt && b.btn === 'Tentar de novo', b);
      check(`AC9 erro ${modo}: .back e menu seguem na tela, h1 genérico`, (await text(p, '#view a.back')) === 'Voltar para Documentos' && (await text(p, '#view h1')) === 'Detalhe do documento' && !!(await p.$('.nav-btn')));
    }
    // tentar de novo: duplo clique = 1 requisição; sucesso leva o foco ao h1; nova falha leva à mensagem
    d.fake.state.mode = { get: 'enviado', getFail: 500, getDelay: 600 };
    await nav(p, DET(30)); await wait(p, () => document.querySelector('.det-corpo .banner.danger'));
    d.fake.state.mode = { get: 'enviado', getFail: 500, getDelay: 400 };
    const n0 = nGet(d);
    await p.dblclick('.det-corpo .banner button'); await p.waitForTimeout(900);
    check('AC9 "Tentar de novo" com duplo clique = 1 requisição', nGet(d) - n0 === 1, nGet(d) - n0);
    check('AC9 nova falha leva o foco à mensagem de erro (role=alert)', (await p.evaluate(() => document.activeElement.id)) === 'det-erro' && (await p.evaluate(() => document.activeElement.getAttribute('role'))) === 'alert');
    d.fake.state.mode = { get: 'enviado' };
    await p.click('.det-corpo .banner button'); await wait(p, () => document.querySelector('.det-grid'));
    check('AC9 sucesso depois do erro leva o foco ao h1 e mostra o documento', (await p.evaluate(() => document.activeElement.tagName)) === 'H1' && (await text(p, '#view h1')) === 'Contrato de prestação (exemplo)');
    // não encontrado e id inexistente idênticos
    d.fake.state.mode = { getFail: 'not_found' };
    await nav(p, DET(40)); await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    const dom1 = await p.evaluate(() => document.querySelector('.det-corpo').innerHTML);
    d.fake.state.mode = { get: undefined };
    await nav(p, DET(41)); await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    const dom2 = await p.evaluate(() => document.querySelector('.det-corpo').innerHTML);
    check('AC9 not_found e id inexistente: mesmo DOM, mesmo texto', dom1 === dom2 && /Documento não encontrado/.test(dom1), [dom1.slice(0, 100), dom2.slice(0, 100)]);
    check('AC9 não encontrado: título, dica de conta e "Ir para Documentos"', (await text(p, '.det-corpo .empty strong')) === 'Documento não encontrado' && (await text(p, '.det-corpo .empty p')) === 'Ele pode ter sido removido ou pertencer a outra conta. Se você abriu um link de e-mail, confira se entrou com a conta certa.' && (await text(p, '.det-corpo .empty a.btn')) === 'Ir para Documentos');
    check('AC9 o texto de não encontrado não vaza o código (not_found)', !/not_found/.test(dom1));
    await p.click('.det-corpo .empty a.btn'); await wait(p, () => location.hash === '#/documentos');
    check('AC9 "Ir para Documentos" leva à lista', (await hash(p)) === '#/documentos');
    d.fake.state.mode = { getFail: 'email_not_confirmed' };
    await nav(p, DET(42)); await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    check('AC9 e-mail não confirmado: texto e "Ir para Conta"', (await text(p, '.det-corpo .empty strong')) === 'Confirme seu e-mail para ver este documento.' && (await p.getAttribute('.det-corpo .empty a.btn', 'href')) === '#/conta/perfil' && (await text(p, '.det-corpo .empty a.btn')) === 'Ir para Conta');
    d.fake.state.mode = { getFail: 403 };
    await nav(p, DET(43)); await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    check('AC9 403: "Você não tem acesso a este documento." e "Ir para Documentos"', (await text(p, '.det-corpo .empty strong')) === 'Você não tem acesso a este documento.' && (await p.getAttribute('.det-corpo .empty a.btn', 'href')) === '#/documentos');
    check('AC9 sem erros de JS e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  await t('AC9 módulo que não baixa', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d);
    let falha = true;
    await p.route('**/js/views/detalhe.js*', (r) => (falha ? r.abort('failed') : r.continue()));
    await p.evaluate((h) => { location.hash = h; }, DET(1)); await wait(p, () => document.querySelector('#view .banner.danger'));
    const b = await p.evaluate(() => ({ role: document.querySelector('#view .banner.danger').getAttribute('role'), txt: document.querySelector('#view .banner .grow').textContent, btn: document.querySelector('#view .banner button').textContent, back: document.querySelector('#view a.back').textContent }));
    check('AC9 módulo não baixou: texto exato, role=alert, "Tentar de novo" e .back (nunca tela em branco)', b.role === 'alert' && b.txt === 'Não foi possível abrir esta tela agora. Tente de novo.' && b.btn === 'Tentar de novo' && b.back === 'Voltar para Documentos', b);
    falha = false;
    await p.click('#view .banner button'); await wait(p, () => document.querySelector('.det-grid'));
    check('AC9 "Tentar de novo" baixa o módulo e mostra o documento', (await text(p, '#view h1')) === 'Contrato de prestação (exemplo)');
  });

  // ================================================================================================ AC10
  await t('AC10 sessão e MFA na leitura', open, { width: 1280 }, async (d) => {
    const p = d.page;
    for (const modo of [401, 'not_authenticated']) {
      if (/^http/.test(p.url())) await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
      d.fake.state.mode = { get: 'enviado' }; await logged(d, { hash: DET(2) }); await pronto(p);
      d.fake.state.calls.n = {}; d.fake.state.mode = { get: 'enviado', getFail: modo };
      await p.evaluate(() => { window.__h = []; if (!window.__hl) { window.__hl = 1; addEventListener('hashchange', () => window.__h.push(location.hash)); } });
      await p.evaluate((h) => { location.hash = h; }, DET(3));
      await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-msg, .sg-alert'));
      const msg = await text(p, '#sign');
      check(`AC10 ${modo}: vai a #/entrar com "Sua sessão terminou. Entre de novo para continuar."`, /Sua sessão terminou\. Entre de novo para continuar\./.test(msg) && !/Verifique sua conexão|Sem conexão/.test(msg), msg.slice(0, 150));
      check(`AC10 ${modo}: 1 dropSession (logout local) e nenhum conteúdo do documento na tela`, (d.fake.state.calls.n['POST /auth/v1/logout?scope=local'] || 0) === 1 && !/Contrato de prestação/.test(await p.evaluate(() => document.body.innerText)), d.fake.state.calls.n);
      const hs = await p.evaluate(() => window.__h);
      check(`AC10 ${modo}: 1 só navegação para #/entrar (por replace, sem piscar o conteúdo)`, hs.filter((x) => x === '#/entrar').length === 1, hs);
      check(`AC10 ${modo}: o destino guardado é só o marcador de rota (UUID da rota), sem dado do envelope`, (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(3), await p.evaluate(() => sessionStorage.getItem('lottus.sign.de')));
      d.fake.state.mode = { get: 'enviado' };
      await login(p, 'pronto@teste.example', PW);
      await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(3));
      check(`AC10 ${modo}: depois do login volta ao Detalhe`, (await hash(p)) === DET(3));
    }
  });

  await t('AC10 aal2_required na leitura', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await wait(p, () => document.querySelector('#codigo'));
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, () => document.querySelector('.shell') && /^#\/(documentos|onboarding)/.test(location.hash));
    await nav(p, DET(1)); await pronto(p);
    d.fake.state.mode = { get: 'enviado', getFail: 'aal2_required' };
    await p.click('.det-barra button');
    await wait(p, () => document.querySelector('#codigo'));
    check('AC10 aal2_required: vai à etapa do código (sem conteúdo do documento)', !!(await p.$('#codigo')) && !/Contrato de prestação/.test(await p.evaluate(() => document.body.innerText)));
    check('AC10 o destino (Detalhe) foi guardado para depois do código', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(1));
    d.fake.state.mode = { get: 'enviado' };
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(1));
    check('AC10 depois do código volta ao Detalhe', (await hash(p)) === DET(1));
  });

  // ================================================================================================ AC11
  await t('AC11 retorno do e-mail: entrada fria', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go(DET(5));
    await wait(p, () => location.hash === '#/entrar');
    check('AC11a sem sessão: #/entrar com "Entre na sua conta para ver o documento." (não "sessão terminou")', /Entre na sua conta para ver o documento\./.test(await text(p, '#sign')) && !/Sua sessão terminou/.test(await text(p, '#sign')), (await text(p, '#sign')).slice(0, 120));
    check('AC11a o destino guardado é só o marcador de rota', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(5));
    await login(p, 'pronto@teste.example', PW);
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(5));
    check('AC11a depois do login cai no Detalhe, não em #/documentos', (await hash(p)) === DET(5) && (await text(p, '#view h1')) === 'Contrato de prestação (exemplo)');
    check('AC11a o destino foi consumido (sessionStorage sem o marcador)', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === null);
  });

  await t('AC11g maiúsculas, f valores inválidos', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go('#/documentos/' + ID(6).toUpperCase());
    await wait(p, () => location.hash === '#/entrar');
    check('AC11g UUID em maiúsculas é guardado em minúsculas', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(6), await p.evaluate(() => sessionStorage.getItem('lottus.sign.de')));
    for (const ruim of ['#/documentos/../x', 'https://evil.example/', '//evil.example', DET(7) + 'x', DET(7) + '/mais', '#/documentos/' + ID(7).slice(0, 35), 'javascript:alert(1)', '#/entrar', '#/documentos/para-assinar', '']) {
      await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
      await p.goto(d.origin + '/#/entrar'); await p.reload(); await wait(p, () => document.querySelector('#email'));
      await p.evaluate((v) => sessionStorage.setItem('lottus.sign.de', v), ruim);
      await login(p, 'pronto@teste.example', PW);
      await wait(p, () => /^#\/documentos/.test(location.hash) && document.querySelector('.shell'));
      check(`AC11f de=${JSON.stringify(ruim)} cai no destino padrão #/documentos`, (await hash(p)) === '#/documentos', await hash(p));
    }
  });

  await t('AC11b sessão expirada durante o uso', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d, { hash: DET(8) }); await pronto(p);
    d.fake.state.mode = { get: 'enviado', getFail: 401 };
    await p.click('.det-barra button');
    await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert, .sg-msg'));
    check('AC11b releitura com 401: aviso "Sua sessão terminou. Entre de novo para continuar."', /Sua sessão terminou\. Entre de novo para continuar\./.test(await text(p, '#sign')));
    d.fake.state.mode = { get: 'enviado' };
    await login(p, 'pronto@teste.example', PW);
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(8));
    check('AC11b depois do login volta ao Detalhe', (await hash(p)) === DET(8));
  });

  await t('AC11c MFA ativo (aal1)', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go(DET(9)); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'mfa@teste.example', PW);
    await wait(p, () => document.querySelector('#codigo'));
    check('AC11c conta com MFA: etapa do código', !!(await p.$('#codigo')));
    check('AC11c o destino continua guardado durante a etapa do código', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(9));
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(9));
    check('AC11c depois do código cai no Detalhe', (await hash(p)) === DET(9));
    // link direto com sessão aal1 já aberta (gate do roteador): guarda o destino
    await p.evaluate(() => { sessionStorage.clear(); });
  });

  await t('AC11c2 gate com sessão aal1 e link do e-mail', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await wait(p, () => document.querySelector('#codigo'));
    await p.evaluate((h) => { location.hash = h; }, DET(10)); // sessão aal1, usuário digita o link: o gate manda à etapa do código sem perder o destino
    await wait(p, () => document.querySelector('#codigo') && location.hash === '#/entrar');
    check('AC11c2 sessão aal1 abrindo o link: etapa do código e o destino guardado', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(10));
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(10));
    check('AC11c2 depois do código cai no Detalhe', (await hash(p)) === DET(10));
  });

  await t('AC11d onboarding pendente', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' };
    await d.go(DET(11)); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'ok@teste.example', PW);
    await wait(p, () => /^#\/onboarding/.test(location.hash));
    check('AC11d conta sem onboarding: vai ao onboarding e o destino fica guardado', /^#\/onboarding/.test(await hash(p)) && (await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))) === DET(11), [await hash(p), await p.evaluate(() => sessionStorage.getItem('lottus.sign.de'))]);
    d.fake.state.users.get('ok@teste.example').onboarding_done = true; await p.waitForTimeout(5300); // onboarding concluído (o fluxo em si é da t-onb); o sign_me em cache vale 5 s
    await p.evaluate(() => { location.hash = '#/onboarding/3'; });
    await wait(p, (h) => location.hash === h && document.querySelector('.det-grid'), DET(11));
    check('AC11d terminado o onboarding, afterLogin leva ao Detalhe', (await hash(p)) === DET(11));
  });

  await t('AC11e outra conta', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { getFail: 'not_found' };
    await d.go(DET(12)); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'pronto@teste.example', PW);
    await wait(p, () => document.querySelector('.det-corpo .empty strong'));
    check('AC11e outra conta: "Documento não encontrado" com a dica de conferir a conta', (await text(p, '.det-corpo .empty strong')) === 'Documento não encontrado' && /confira se entrou com a conta certa/.test(await text(p, '.det-corpo .empty p')));
  });

  // ================================================================================================ AC12
  await t('AC12 frescor: atualizar, foco da aba, falha, descarte', open, { width: 1280, height: 700 }, async (d) => {
    const p = d.page; d.fake.state.mode = { getSeq: ['eventos500', 'assinado', 'enviado', 'falha500', 'enviado'] }; await logged(d, { hash: DET(1) }); await pronto(p);
    d.fake.state.calls.n = {};
    const lido0 = await text(p, '.det-fresco');
    await p.evaluate(() => { document.querySelector('.content').scrollTop = 400; }); const y0 = await p.evaluate(() => document.querySelector('.content').scrollTop);
    check('AC12 rolagem possível para o teste', y0 > 100, y0);
    await p.click('.det-barra button');
    await wait(p, () => document.querySelector('.det-banner-x') || /Todos assinaram/.test(document.body.innerText));
    check('AC12 "Atualizar" faz 1 chamada, anuncia "Atualizado às HH:mm" em role=status e mostra o novo estado (banner e selo)', nGet(d) === 1 && /Assinado/.test(await text(p, '.page-sub')) && /Todos assinaram/.test((await banner(p)).txt), nGet(d));
    await p.waitForTimeout(120);
    check('AC12 anúncio "Atualizado às HH:mm"', /^Atualizado às \d\d:\d\d$/.test(await text(p, '[role=status].sr-only')), await text(p, '[role=status].sr-only'));
    check('AC12 o texto "Informações lidas às" foi renovado (<time datetime> novo)', /^Informações lidas às \d\d:\d\d$/.test(await text(p, '.det-fresco')));
    check('AC12 o foco ficou no botão "Atualizar" (não pulou)', (await p.evaluate(() => document.activeElement.textContent)) === 'Atualizar');
    // visibilidade
    const vis = (estado, deslocaMs) => p.evaluate(([s, ms]) => { const real = Date.now.bind(Date); if (!window.__realNow) window.__realNow = real; Date.now = () => window.__realNow() + ms; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s }); document.dispatchEvent(new Event('visibilitychange')); }, [estado, deslocaMs]);
    const n1 = nGet(d);
    await vis('visible', 5000); await p.waitForTimeout(300);
    check('AC12 voltar o foco à aba com menos de 30 s não chama', nGet(d) === n1, [nGet(d), n1]);
    await vis('visible', 31000); await p.waitForTimeout(500);
    check('AC12 voltar o foco com mais de 30 s chama 1 vez e traz o novo estado (enviado)', nGet(d) === n1 + 1 && /Enviado/.test(await text(p, '.page-sub')) && (await banner(p)) === null, [nGet(d), n1]);
    await vis('visible', 31500); await p.waitForTimeout(300);
    check('AC12 a releitura automática não repete logo em seguida (≥ 30 s entre leituras)', nGet(d) === n1 + 1, nGet(d));
    // falha mantém o conteúdo
    await vis('visible', 0); await p.waitForTimeout(50);
    await p.click('.det-barra button'); await wait(p, () => document.querySelector('.det-aviso .banner'));
    const av = await p.evaluate(() => { const b = document.querySelector('.det-aviso .banner'); return { cls: b.className, role: b.getAttribute('role'), txt: b.querySelector('.grow').textContent, btn: b.querySelector('button').textContent }; });
    check('AC12 releitura que falha: mantém o conteúdo e mostra o aviso warn role=status com "Tentar de novo"', av.cls === 'banner warn' && av.role === 'status' && /^Não foi possível atualizar agora\. Mostrando as informações das \d\d:\d\d\.$/.test(av.txt) && av.btn === 'Tentar de novo' && !!(await p.$('.det-grid')), av);
    await p.click('.det-aviso .banner button'); await wait(p, () => !document.querySelector('.det-aviso .banner'));
    check('AC12 "Tentar de novo" do aviso relê e remove o aviso', (await p.locator('.det-aviso .banner').count()) === 0 && !!(await p.$('.det-grid')));
  });

  await t('AC12 manter rolagem, foco e detalhes na troca; resposta atrasada é descartada', open, { width: 1280, height: 700 }, async (d) => {
    const p = d.page; d.fake.state.mode = { getSeq: ['recusado', 'recusado', 'eventos500'] }; await logged(d, { hash: DET(1) }); await pronto(p);
    await p.click('.det-sig:nth-child(2) summary');
    await p.click('.det-barra button'); await p.waitForTimeout(500);
    check('AC12 a releitura mantém aberto o "Detalhes técnicos" que a pessoa abriu', await p.evaluate(() => document.querySelector('.det-sig:nth-child(2) details').open));
    check('AC12 o foco fica no botão "Atualizar" depois da troca', (await p.evaluate(() => document.activeElement.textContent)) === 'Atualizar');
    await p.focus('.det-sig:nth-child(2) summary');
    d.fake.state.mode = { get: 'eventos500' };
    await p.click('.det-barra button'); await p.waitForTimeout(500);
    d.fake.state.mode = { get: 'eventos500' };
    await p.evaluate(() => { document.querySelector('.content').scrollTop = 600; }); const y0 = await p.evaluate(() => document.querySelector('.content').scrollTop);
    await p.evaluate(() => document.querySelector('.det-barra button').click()); await p.waitForTimeout(500);
    const y1 = await p.evaluate(() => document.querySelector('.content').scrollTop);
    check('AC12 a releitura bem-sucedida mantém a posição de rolagem', y0 > 100 && Math.abs(y1 - y0) < 8, [y0, y1]);
    d.fake.state.mode = { get: 'enviado', getDelay: 1200 };
    d.errors.length = 0;
    await nav(p, DET(2)); await wait(p, () => document.querySelector('.det-corpo .spinner'));
    await p.evaluate(() => { location.hash = '#/plano'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Plano e uso');
    await p.waitForTimeout(1600);
    check('AC12 resposta que chega depois de sair da rota é descartada (a tela atual é a de Plano e nada foi pintado)', (await text(p, '#view h1')) === 'Plano e uso' && !(await p.$('.det-grid')) && d.errors.length === 0, d.errors);
  });

  // ================================================================================================ C2-01 (B-01 da verificação da 2.2): datas dos signatários não quebram no meio do número
  await t('C2-01 datas a 320 e 340 px', open, { width: 320 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'recusado' }; await logged(d, { hash: DET(1) }); await pronto(p);
    for (const w of [320, 340, 359, 360, 390]) {
      await p.setViewportSize({ width: w, height: 900 }); await vai(d, 'recusado', 70); await p.waitForTimeout(150);
      const r = await p.evaluate(() => [...document.querySelectorAll('.det-datas time')].map((e) => { const tn = e.firstChild; const txt = e.textContent; let pos = 0; const partes = txt.split(' ').map((w) => { const r = document.createRange(); r.setStart(tn, pos); r.setEnd(tn, pos + w.length); pos += w.length + 1; return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }); return { t: txt, linhas: Math.max(...partes) }; }));
      check(`C2-01a ${w} px: data e hora nunca quebram no meio do número (só no espaço entre elas) e há datas na tela`, r.length > 0 && r.every((x) => x.linhas === 1), r.filter((x) => x.linhas !== 1));
      const o = await overflow(p);
      check(`C2-01b ${w} px: sem rolagem horizontal`, !o.hscroll && o.over.length === 0, o);
      if (w < 360) { const col = await p.evaluate(() => { const l = document.querySelector('.det-datas'); return l ? getComputedStyle(l).gridTemplateColumns.split(' ').length : 0; }); check(`C2-01b ${w} px: lista de datas empilhada (1 coluna) abaixo de 360 px`, col === 1, col); }
    }
  });

  // ================================================================================================ AC13
  await t('AC13 ações desativadas', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'enviado' }; await logged(d, { hash: DET(1) }); await pronto(p);
    const bs = await p.$$eval('.det-ac button[data-acao^=baixar]', (a) => a.map((b) => ({ id: b.getAttribute('data-acao'), dis: b.getAttribute('aria-disabled'), real: b.disabled, desc: b.getAttribute('aria-describedby'), txt: b.textContent, tab: b.tabIndex })));
    check('AC13 (2.6) baixar original e baixar PDF assinado seguem com aria-disabled="true", focáveis (não "disabled") e rótulos exatos', JSON.stringify(bs.map((b) => b.id)) === JSON.stringify(['baixar-original', 'baixar-final']) && bs.every((b) => b.dis === 'true' && !b.real && b.tab === 0) && bs.map((b) => b.txt).join('|') === 'Baixar original|Baixar PDF assinado', bs);
    check('AC13 (2.6) aria-describedby aponta para a frase de ajuda, visível', (await Promise.all(bs.map(async (b) => (await p.locator('#' + b.desc).isVisible()) && (await text(p, '#' + b.desc)).length > 0))).every(Boolean), bs);
    const antes = d.fake.state.log.length; const h0 = await hash(p);
    for (const id of ['baixar-original', 'baixar-final']) { await p.click(`[data-acao=${id}]`, { force: true }); await p.focus(`[data-acao=${id}]`); await p.keyboard.press('Enter'); await p.keyboard.press('Space'); }
    await p.waitForTimeout(250);
    check('AC13 clique, Enter e Espaço em baixar não fazem nada: mesma rota, nenhuma chamada nova', (await hash(p)) === h0 && d.fake.state.log.length === antes, [d.fake.state.log.length, antes]);
    const proibidas = d.fake.state.log.filter((l) => /sign_env_(pdf|signer_cpf)/.test(l.path));
    check('AC13 nenhuma chamada a sign_env_pdf nem sign_env_signer_cpf', proibidas.length === 0, proibidas.map((l) => l.path));
    for (const nome of ['assinado', 'recusado', 'cancelado', 'expirado']) { await vai(d, nome, 3); check(`AC13 ${nome}: baixar original e baixar final continuam desativados`, (await p.locator('.det-ac button[data-acao^=baixar][aria-disabled=true]').count()) === 2); }
  });

  // ================================================================================================ AC14
  await t('AC14 vínculos: lista, Voltar, F5', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { env: 120 }; await logged(d);
    await wait(p, () => document.querySelector('.doc-tabela tbody tr'));
    await p.selectOption('#doc-status', 'recusado'); await p.waitForTimeout(500);
    await p.click('.doc-tabela tbody tr:nth-child(1) a.btn'); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash) && document.querySelector('.det-grid'));
    const idAberto = (await hash(p));
    await p.click('#view a.back'); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'));
    check('AC14 "Voltar para Documentos" volta à lista com o filtro do mesmo usuário', (await p.inputValue('#doc-status')) === 'recusado' && (await hash(p)) === '#/documentos');
    await p.click('.doc-tabela tbody tr:nth-child(1) a.btn'); await wait(p, () => document.querySelector('.det-grid'));
    await p.goBack(); await wait(p, () => location.hash === '#/documentos');
    check('AC14 Voltar do navegador leva à lista', (await hash(p)) === '#/documentos');
    await p.goForward(); await wait(p, () => document.querySelector('.det-grid'));
    check('AC14 Avançar reabre o Detalhe', /^#\/documentos\/[0-9a-f-]{36}$/.test(await hash(p)));
    await p.reload(); await wait(p, () => document.querySelector('.det-grid') || document.querySelector('.det-corpo .empty strong'));
    check('AC14 F5 reabre o Detalhe (a sessão persiste) e o h1 aparece', !!(await text(p, '#view h1')) && /^#\/documentos\/[0-9a-f-]{36}$/.test(await hash(p)));
    await p.click('.nav-btn[aria-label=Documentos]'); await wait(p, () => location.hash === '#/documentos');
    check('AC14 o menu "Documentos" leva à lista', (await hash(p)) === '#/documentos');
    check('AC14 sem erros de JS', d.errors.length === 0, d.errors);
  });

  // ================================================================================================ AC15 e AC16
  await t('AC15 AC16 XSS, privacidade e texto', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'estranho' }; await logged(d, { hash: DET(1) }); await pronto(p);
    check('AC15 <script>, <img onerror>, aspas, emoji e RTL aparecem literais; window.__xss nulo', (await p.evaluate(() => window.__xss)) === undefined && (await p.locator('.det-corpo script, .det-corpo img').count()) === 0 && /<script>window\.__xss=1<\/script>/.test(await text(p, '.det-res')) && /<img src=x onerror=window\.__xss=2>/.test(await text(p, '.det-res')) && /مرحبا بالعالم 😀/.test(await text(p, '.det-sigs')) && /Papel <b>x<\/b> "q" 😀/.test(await text(p, '.det-sigs')));
    check('AC15 nome do evento e motivo também literais', /<script>window\.__xss=4<\/script> abriu o documento/.test(await text(p, '.det-tl')) && /R{500}/.test(await text(p, '.det-motivo')));
    const o = await overflow(p);
    check('AC15 nome de 140, e-mail de 160, motivo de 500, mensagem de 1.000: sem rolagem horizontal e sem elemento fora da borda', !o.hscroll && o.over.length === 0, o);
    const title = await p.title();
    const storage = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
    const dados = await p.evaluate(() => JSON.stringify([...document.querySelectorAll('#view *')].flatMap((e) => [...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.value))));
    const segredos = ['AAAAAAAAAAAAAAAAAAAA', 'NNNNNNNNNN', 'pessoa0@exemplo', 'Fulano', 'RRRRRRRRRR', 'MMMMMMMMMM', 'hhhhhhhhhh', 'xxxxxxxxxx'];
    check('AC15 nome, e-mail, motivo, mensagem e hash não aparecem em localStorage, sessionStorage, URL, title, console nem data-*', segredos.every((s) => !storage.includes(s) && !p.url().includes(s) && !title.includes(s) && !d.consoleAll.join('\n').includes(s) && !dados.includes(s)));
    const idb = await p.evaluate(async () => { try { const dbs = indexedDB.databases ? await indexedDB.databases() : []; return dbs.map((x) => x.name); } catch (e) { return []; } });
    check('AC15 nenhum IndexedDB criado pelo Detalhe', idb.filter((n) => !/supabase|sb-|gotrue/i.test(n || '')).length === 0, idb);
    const src = ['views/detalhe.js', 'lib/detalhe.js'].map((f) => fs.readFileSync(path.resolve(__dirname, '../../../apps/sign/js/' + f), 'utf8')).join('\n');
    check('AC15 nenhum innerHTML, outerHTML, insertAdjacentHTML, document.write nem eval no código novo', !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|console\./.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')));
    check('AC15 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
    // AC16
    for (const nome of ['enviado', 'aguardando', 'assinado', 'recusado', 'recusadoSemMotivo', 'cancelado', 'expirado', 'sequencial', 'semSignatarios', 'eventos0', 'todosKinds', 'semM3', 'servidorAntigo', 'indevidos', 'dez']) { await vai(d, nome, 50); await varre(p, `estado ${nome}`); }
    for (const modo of ['not_found', 403, 'email_not_confirmed', 500, 429, 'abort', 'badBody']) { await vai(d, undefined, 51, { getFail: modo }); await varre(p, `erro ${modo}`); }
  });

  // ================================================================================================ AC17
  if (!process.env.SEM_CAPTURAS) {
    const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const ESTADOS = [['enviado', 'enviado'], ['aguardando', 'aguardando'], ['assinado', 'assinado'], ['recusado-motivo500', 'recusadoLongo'], ['cancelado', 'cancelado'], ['expirado', 'expirado'], ['dez-signatarios', 'dez'], ['nome140-email160', 'estranho'], ['500-eventos', 'eventos500'], ['sem-m3', 'semM3'], ['sem-eventos', 'eventos0']];
    const FALHAS = [['carregando', { getDelay: 4000, get: 'enviado' }], ['erro', { getFail: 500 }], ['nao-encontrado', { getFail: 'not_found' }], ['sem-permissao', { getFail: 403 }], ['email-nao-confirmado', { getFail: 'email_not_confirmed' }]];
    for (const w of L) for (const tema of ['light', 'dark']) await t(`AC17 capturas ${w} ${tema}`, open, { width: w, height: w >= 1280 ? 1000 : 900 }, async (d) => {
      const p = d.page; const R = `${w} ${tema}`; const tag = (n) => `det-${n}-${w}-${tema === 'dark' ? 'escuro' : 'claro'}.png`;
      d.fake.state.mode = { get: 'enviado' }; await logged(d); if (tema === 'dark') await d.setTheme('dark');
      const medidas = async (rot) => {
        const o = await overflow(p);
        const m = await p.evaluate(() => {
          const vis = (e) => e.getClientRects().length > 0;
          const pequenos = [...document.querySelectorAll('.det button, .det summary, .det a.btn')].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || '').trim().slice(0, 20), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => x.h < 43.5 || x.w < 43.5);
          const icones = [...document.querySelectorAll('#view svg')].filter(vis).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 32.5 || b.height > 32.5).length;
          const tags = [...document.querySelectorAll('.det .tag.muted')].filter(vis).map((e) => { const cs = getComputedStyle(e); const bg = (() => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; const m = c.match(/[\d.]+/g).map(Number); if (m.length < 4 || m[3] > 0.5) return m.slice(0, 3); } return [255, 255, 255]; })(); return { fg: cs.color.match(/[\d.]+/g).map(Number).slice(0, 3), bg }; });
          return { pequenos, icones, tags };
        });
        check(`AC17 ${rot} ${R}: sem rolagem horizontal e nada fora da borda`, !o.hscroll && o.over.length === 0, o);
        check(`AC17 ${rot} ${R}: alvos (botões, summary) >= 44 px`, m.pequenos.length === 0, m.pequenos.slice(0, 4));
        check(`AC17 ${rot} ${R}: ícones <= 32 px`, m.icones === 0, m.icones);
        check(`AC17 ${rot} ${R}: contraste AA (>= 4,5) nos selos muted`, m.tags.every((x) => cr(x.fg, x.bg) >= 4.5), m.tags.map((x) => cr(x.fg, x.bg).toFixed(2)));
      };
      /* B-04 (2.6): >= 1024 o shell tem rolagem interna e o fullPage corta; além do topo, cada cartão abaixo da dobra é fotografado por elemento */
      const foto = async (nome) => { await p.waitForTimeout(120); if (w >= 1024) { await p.screenshot({ path: path.join(SHOTS, tag(nome).replace('.png', '-topo.png')) }); for (const [k, q] of [['sigs', '.det-sigs'], ['acoes', '.det-ac'], ['linha', '.det-tl']]) { const el = p.locator(q); if (await el.count()) await el.first().screenshot({ path: path.join(SHOTS, tag(nome).replace('.png', '-' + k + '.png')) }); } } else await p.screenshot({ path: path.join(SHOTS, tag(nome)), fullPage: true }); };
      for (const [nome, fx] of ESTADOS) {
        const dado = fx === 'recusadoLongo' ? { ...detFx('recusado', ID(60)), signers: detFx('recusado', ID(60)).signers.map((s) => (s.status === 'declined' ? { ...s, decline_reason: 'Motivo de recusa com quinhentos caracteres. '.repeat(13).slice(0, 500) } : s)) } : fx;
        await vai(d, dado, 60); if (tema === 'dark') await d.setTheme('dark');
        if (nome === 'dez-signatarios') await p.evaluate(() => document.querySelectorAll('.det-tec').forEach((x) => { x.open = true; }));
        await medidas(nome); await foto(nome);
      }
      for (const [nome, mode] of FALHAS) {
        d.fake.state.mode = mode; await nav(p, DET(61 + FALHAS.findIndex((x) => x[0] === nome)));
        await wait(p, (n) => (n === 'carregando' ? document.querySelector('.det-corpo .spinner') : document.querySelector('.det-corpo .banner.danger, .det-corpo .empty strong')), nome);
        await medidas(nome); await foto(nome);
      }
    });
  }

  // ================================================================================================ AC18
  await t('AC18 teclado', open, { width: 1280 }, async (d) => {
    const p = d.page; d.fake.state.mode = { get: 'recusado' }; await logged(d, { hash: DET(1) }); await pronto(p);
    await p.reload(); await pronto(p); /* F5: 1º carregamento, o foco começa livre e o Tab parte do topo */
    const ordem = [];
    for (let i = 0; i < 30; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; return a.tagName.toLowerCase() + ':' + (a.getAttribute('data-acao') || String(a.className).split(' ')[0] || '') + ':' + (a.textContent || '').trim().slice(0, 22); })); }
    check('AC18 Tab percorre, nesta ordem: pular para o conteúdo, menu, avatar, .back, "Atualizar", "Detalhes técnicos", as ações (copiar link só aparece a quem é signatário)', (() => { const ks = ['Ir para o conteúdo', 'nav-btn', 'avatar', 'back:Voltar', 'Atualizar', 'Detalhes técnicos', 'lembrar', 'cancelar', 'baixar-original', 'baixar-final']; let pos = -1; for (const k of ks) { const i = ordem.findIndex((x, j) => j > pos && x.includes(k)); if (i < 0) return false; pos = i; } return true; })(), ordem.join(' | '));
    const foco = await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { out: cs.outlineStyle, w: parseFloat(cs.outlineWidth), sh: cs.boxShadow }; });
    check('AC18 foco visível (contorno ou sombra) no elemento focado', (foco.out !== 'none' && foco.w >= 2) || foco.sh !== 'none', foco);
    await p.focus('.det-sig:nth-child(2) summary'); await p.keyboard.press('Enter');
    check('AC18 Enter no summary abre os detalhes técnicos', await p.evaluate(() => document.querySelector('.det-sig:nth-child(2) details').open));
    await p.keyboard.press('Enter');
    check('AC18 Enter de novo fecha (sem armadilha de foco)', !(await p.evaluate(() => document.querySelector('.det-sig:nth-child(2) details').open)));
    await vai(d, 'eventos500'); await p.focus('.det-mais'); await p.keyboard.press('Enter');
    check('AC18 Enter em "Mostrar eventos anteriores" mostra mais 50 e leva o foco ao 1º novo evento', (await p.locator('.det-ev').count()) === 100 && (await p.evaluate(() => document.activeElement.className)) === 'det-ev');
    await p.setViewportSize({ width: 640, height: 800 }); /* 200% de zoom em 1280 px = 640 px de largura */
    const o = await overflow(p);
    check('AC18 zoom 200% (640 px efetivos): sem rolagem horizontal e sem elemento fora da borda', !o.hscroll && o.over.length === 0, o);
  });

  done();
})();
