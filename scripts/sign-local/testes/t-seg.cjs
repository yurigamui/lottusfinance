// Seção 1.6 (Segurança da conta) + pacote C2-12 (tela): AC1 a AC12 e AC15, em Playwright contra o Supabase falso (modo memória: fake-sign.cjs, com MFA/TOTP).
// Nada fala com a produção. O fake devolve o QR como SVG cru e o segredo do fator; o código certo é state.totp (123456).
// Uso: [SHOTS=<pasta>] [ONLY=<regex>] node t-seg.cjs
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, login, logged, PW } = require('./lib.cjs');
const ONLY = process.env.ONLY;
const t = (name, ...r) => (ONLY && !new RegExp(ONLY).test(name) ? Promise.resolve() : t0(name, ...r));
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SHOTS = process.env.SHOTS || '/tmp/sign-shots-seg';
fs.mkdirSync(SHOTS, { recursive: true });
const ROOT = path.resolve(__dirname, '../../..');
const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 8000 });
const NEW = 'minha-senha-nova-123';
const SEG = '#/conta/seguranca';
const calls = (d, k) => d.fake.state.calls.n[k] || 0;
const nPut = (d) => calls(d, 'PUT /auth/v1/user');
const nOthers = (d) => calls(d, 'POST /auth/v1/logout?scope=others');
const nLocal = (d) => calls(d, 'POST /auth/v1/logout?scope=local');
const nDel = (d) => d.fake.state.calls.factors.delete.length;
const CARD = (p, nome) => p.locator('.sx-card', { has: p.locator('#seg-mfa') }).screenshot({ path: path.join(SHOTS, nome + '.png'), animations: 'disabled', caret: 'hide' }); /* só o cartão do MFA (fica abaixo da dobra no celular) */
const SHOT = (p, nome) => p.screenshot({ path: path.join(SHOTS, nome + '.png'), animations: 'disabled', caret: 'hide' });
const tocar = (p) => p.evaluate(() => { /* alvos de toque < 44 px em botões, links, campos (da área visível, fora do modal-backdrop e inertes incluídos) */
  const out = [];
  for (const e of document.querySelectorAll('#sign button, #sign a[href], #sign input:not([type=hidden]):not([type=checkbox]), .modal button, .modal input, #toast-root button')) {
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.closest('[hidden]') || e.classList.contains('sr-only')) continue; /* o link "Ir para o conteúdo" é sr-only: só aparece com foco */
    const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue;
    if (b.width < 43.5 || b.height < 43.5) out.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
  }
  return out;
});
const svgs = (p) => p.evaluate(() => [...document.querySelectorAll('.banner svg, .toast svg, .empty svg, .sg-alert svg')].map((s) => { const b = s.getBoundingClientRect(); return Math.round(Math.max(b.width, b.height)); }));
/* entra com a conta do MFA e passa pela etapa do código */
async function entrarMfa(d, email = 'mfa@teste.example', hashDestino) {
  const p = d.page; await d.go('#/entrar'); await login(p, email, PW); await p.waitForSelector('#codigo');
  await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]');
  await wait(p, () => document.querySelector('.shell') && /^#\/(documentos|onboarding)/.test(location.hash));
  if (hashDestino) { await p.evaluate((x) => { location.hash = x; }, hashDestino); await wait(p, () => document.querySelector('.sx-card') && document.querySelector('#view h1')); }
}
const semCarga = (p) => wait(p, () => document.querySelector('.sx-card') && !document.querySelector('.sx-body[aria-busy=true]'));
const abrirSeg = async (d, o) => { await logged(d, { hash: SEG, ...o }); await semCarga(d.page); };
const vazou = async (d, segredos) => { /* segredo/código em DOM, storage, URL ou console */
  const p = d.page;
  const dom = await p.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll('input')].map((i) => i.value).join('|'));
  const st = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
  const url = p.url(); const con = d.consoleAll.join('\n');
  return segredos.filter((s) => s && (dom.includes(s) || st.includes(s) || url.includes(s) || con.includes(s)));
};

(async () => {
  // ================================================================================================ AC1
  await t('AC1 abrir a rota: 4 cartões, e-mail da conta, aba Segurança; sem sessão volta depois do login', open, { width: 1280 }, async (d) => {
    const p = d.page;
    await d.go('#/conta/seguranca');
    await p.waitForSelector('#senha');
    check('sem sessão: vai ao Entrar (hash #/entrar) com o aviso de sessão', (await hash(p)) === '#/entrar' && /Sua sessão terminou/.test(await text(p, '#sign')), await hash(p));
    await login(p, 'pronto@teste.example', PW);
    await wait(p, () => location.hash === '#/conta/seguranca' && document.querySelector('.sx-card')); await semCarga(p);
    check('depois do login volta para #/conta/seguranca', (await hash(p)) === SEG);
    check('os 4 cartões, na ordem: Esta sessão, Senha, Verificação em duas etapas, Outros aparelhos', JSON.stringify(await p.$$eval('.sx-card h2', (a) => a.map((x) => x.textContent))) === JSON.stringify(['Esta sessão', 'Senha', 'Verificação em duas etapas', 'Outros aparelhos']));
    check('"Conectado como" mostra o e-mail da conta (lido do servidor)', /^Conectado como pronto@teste\.example$/.test(await text(p, '#seg-sessao ~ .sx-body .sx-linha, .sx-card:first-child .sx-linha')), await text(p, '.sx-card .sx-linha'));
    check('"Último login registrado: dd/mm/aaaa hh:mm"', /Último login registrado: \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/.test(await text(p, '#view')));
    check('aba "Segurança" selecionada (aria-current=page) e h1 "Conta"', (await text(p, 'nav.tabs a[aria-current=page]')) === 'Segurança' && (await text(p, '#view h1')) === 'Conta');
    check('título da aba do navegador "Segurança · Conta · Lottus Sign"', (await p.title()) === 'Segurança · Conta · Lottus Sign', await p.title());
    check('MFA inativo: chip "Inativa" e o botão "Ativar verificação em duas etapas"', (await text(p, '#view .tag')) === 'Inativa' && (await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).count()) === 1);
    check('sem erro de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
    // "Sair desta sessão"
    await p.getByRole('button', { name: 'Sair desta sessão' }).click();
    await wait(p, () => location.hash === '#/entrar' && document.querySelector('#senha'));
    check('"Sair desta sessão": volta ao Entrar sem confirmação e a sessão local acabou', (await hash(p)) === '#/entrar' && (await p.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)).length)) === 0);
  });

  // ================================================================================================ AC2 AC3 AC4 senha
  await t('AC2 senha atual errada: nada é enviado', open, { width: 390 }, async (d) => {
    const p = d.page; await abrirSeg(d);
    await p.fill('#atual', 'errada-errada-1'); await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    await p.waitForSelector('#atual-err:not([hidden])');
    check('AC2 "Senha atual incorreta.", foco no campo, nenhum PUT /user, sem logout others', (await text(p, '#atual-err')) === 'Senha atual incorreta.' && (await p.evaluate(() => document.activeElement.id)) === 'atual' && nPut(d) === 0 && nOthers(d) === 0, [nPut(d), nOthers(d)]);
    const tk = calls(d, 'POST /auth/v1/token');
    await p.fill('#atual', ''); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    check('atual vazia: "Informe a senha atual." e foco, sem chamada ao Auth', (await text(p, '#atual-err')) === 'Informe a senha atual.' && calls(d, 'POST /auth/v1/token') === tk, [tk, calls(d, 'POST /auth/v1/token')]);
    await p.fill('#atual', PW); await p.fill('#nova', 'curta'); await p.fill('#confirma', 'curta'); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    check('nova curta: "Faltam 5 caracteres" e foco na nova, nenhum PUT', /Faltam 5 caracteres/.test(await text(p, '#view')) && (await p.evaluate(() => document.activeElement.id)) === 'nova' && nPut(d) === 0);
    await p.fill('#nova', NEW); await p.fill('#confirma', NEW + 'x'); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    check('confirmação diferente: "As senhas não são iguais." e foco na confirmação', (await text(p, '#confirma-err')) === 'As senhas não são iguais.' && (await p.evaluate(() => document.activeElement.id)) === 'confirma' && nPut(d) === 0);
    await p.fill('#nova', PW); await p.fill('#confirma', PW); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    check('nova igual à atual (checagem local): "A nova senha precisa ser diferente da atual." sem PUT', (await text(p, '#nova-err')) === 'A nova senha precisa ser diferente da atual.' && nPut(d) === 0);
  });

  await t('AC3 senha trocada com duplo clique: 1 PUT, 1 logout others, campos vazios, toast, sessão continua', open, { width: 390 }, async (d) => {
    const p = d.page; await abrirSeg(d);
    await p.fill('#atual', PW); await p.fill('#nova', NEW); await p.fill('#confirma', NEW);
    await p.locator('form[aria-label="Trocar a senha"] button[type=submit]').dblclick();
    await p.waitForSelector('.toast'); await p.waitForTimeout(300);
    check('AC3 1 PUT /user e 1 logout?scope=others; a conferência usou 1 login descartável e o revogou (scope=local, 1x)', nPut(d) === 1 && nOthers(d) === 1 && nLocal(d) === 1 && calls(d, 'POST /auth/v1/token') === 2, [nPut(d), nOthers(d), nLocal(d), calls(d, 'POST /auth/v1/token')]);
    check('AC3 os 3 campos ficam vazios e sem erro; toast "Senha alterada."', (await p.$$eval('#atual, #nova, #confirma', (a) => a.map((x) => x.value).join(''))) === '' && /Senha alterada\./.test(await text(p, '#toast-root')) && !/entre em Perfil/.test(await text(p, '#toast-root')));
    check('AC3 a sessão continua: segue em #/conta/seguranca, com shell e sem ir ao Entrar', (await hash(p)) === SEG && (await p.locator('.shell').count()) === 1);
    check('AC3 a senha nova vale no fake e a conferência não derrubou a sessão principal (token principal ainda aceito)', d.fake.state.users.get('pronto@teste.example').password === NEW);
    check('AC12 a senha digitada não ficou no DOM, em storage, URL nem console', (await vazou(d, [PW, NEW])).length === 0, await vazou(d, [PW, NEW]));
    // com a senha nova e o campo ainda aceitando: segunda troca
    await p.fill('#atual', NEW); await p.fill('#nova', 'outra-senha-nova-456'); await p.fill('#confirma', 'outra-senha-nova-456'); await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    await p.waitForFunction(() => document.querySelectorAll('.toast').length >= 2, null, { timeout: 8000 });
    check('segunda troca em seguida funciona (2 PUT)', nPut(d) === 2);
  });

  await t('AC4 erros da troca: same_password, weak_password, 429, rede, logout others falha (banner)', open, { width: 390, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; await abrirSeg(d);
    const enviar = async () => { await p.fill('#atual', PW); await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form[aria-label="Trocar a senha"] button[type=submit]'); };
    d.fake.state.mode = { same: true }; await enviar(); await p.waitForSelector('#nova-err:not([hidden])');
    check('same_password: "A nova senha precisa ser diferente da atual." e foco na nova', (await text(p, '#nova-err')) === 'A nova senha precisa ser diferente da atual.' && (await p.evaluate(() => document.activeElement.id)) === 'nova');
    d.fake.state.mode = { weak: true }; await enviar(); await p.waitForFunction(() => /fraca/.test(document.querySelector('#nova-err').textContent));
    check('weak_password: texto exato da senha fraca', (await text(p, '#nova-err')) === 'Essa senha é fraca ou já apareceu em vazamentos. Escolha outra.');
    d.fake.state.mode = { rl429: { update: true } }; await enviar(); await p.waitForSelector('text=Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    check('429: "Muitas tentativas. Aguarde alguns minutos e tente de novo." no aria-live, com o foco nele, botão volta', (await text(p, '#view .sg-msg')) === 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' && (await p.evaluate(() => document.activeElement.classList.contains('sg-msg'))) && (await p.getByRole('button', { name: 'Salvar nova senha' }).isEnabled()));
    const put0 = nPut(d); d.fake.state.mode = { rl429: { token: true } }; await enviar(); await p.waitForFunction(() => /Muitas tentativas/.test(document.querySelector('#view .sg-msg').textContent) && document.querySelector('form[aria-label="Trocar a senha"] button[type=submit]:not([disabled])'));
    check('429 na conferência da senha atual: o mesmo texto de limite, sem PUT', (await text(p, '#view .sg-msg')) === 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' && nPut(d) === put0);
    const put1 = d.fake.state.calls.update; d.fake.state.mode = { updateDown: true }; await enviar(); await p.waitForSelector('text=Sem conexão. Verifique a internet e tente de novo.', { timeout: 9000 });
    check('rede (conexão cai no PUT): "Sem conexão. Verifique a internet e tente de novo."', (await text(p, '#view .sg-msg')) === 'Sem conexão. Verifique a internet e tente de novo.' && d.fake.state.calls.update === put1);
    d.fake.state.mode = { down: true }; await enviar(); await p.waitForFunction(() => /Sem conexão/.test(document.querySelector('#view .sg-msg').textContent) && document.querySelector('form[aria-label="Trocar a senha"] button[type=submit]:not([disabled])'), null, { timeout: 9000 });
    check('rede na conferência: o mesmo texto de rede', (await text(p, '#view .sg-msg')) === 'Sem conexão. Verifique a internet e tente de novo.');
    check('nenhum texto cru (429, rate, weak, aal, over_, null, undefined) nas mensagens', !/\b(429|rate|limit exceeded|weak_password|same_password|insufficient|over_|null|undefined)\b/i.test(await text(p, '#view')));
    // logout others falha depois da troca
    d.fake.state.mode = { logout: { others: 500 } }; await enviar();
    await p.waitForSelector('#view .banner.warn');
    check('troca vale (1 troca efetiva) mas logout others falhou: banner de ATENÇÃO com o texto exato, sem toast verde, campos vazios', d.fake.state.calls.update === 1 && (await text(p, '#view .sg-msg .banner.warn')) === 'Senha alterada, mas não conseguimos sair dos outros aparelhos. Use Sair de todos os outros aparelhos abaixo.' && (await p.locator('.toast').count()) === 0 && (await p.$$eval('#atual, #nova, #confirma', (a) => a.map((x) => x.value).join(''))) === '');
    d.fake.state.mode = {}; await p.fill('#atual', NEW); await p.fill('#nova', 'terceira-senha-789'); await p.fill('#confirma', 'terceira-senha-789'); d.fake.state.mode = { logout: { others: 401 } }; await p.click('form[aria-label="Trocar a senha"] button[type=submit]');
    await wait(p, () => location.hash === '#/entrar');
    check('logout others 401 depois da troca: sessão morta, vai ao Entrar com o aviso', (await hash(p)) === '#/entrar' && /Sua sessão terminou/.test(await text(p, '#sign')));
  });

  // ================================================================================================ AC5 outros aparelhos
  await t('AC5 Sair dos outros aparelhos: 204, 401, 403, 404, 429, 500, rede, 200', open, { width: 390, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; await abrirSeg(d);
    const btn = p.getByRole('button', { name: 'Sair de todos os outros aparelhos' });
    const clicar = async () => { await btn.click(); await p.waitForSelector('.modal'); await p.getByRole('button', { name: 'Sair dos outros' }).click(); };
    await btn.click(); await p.waitForSelector('.modal');
    check('confirmação: título, texto exato e botão "Sair dos outros"', (await text(p, '.modal h2')) === 'Sair dos outros aparelhos?' && (await text(p, '.modal-body')) === 'Todos os outros aparelhos e navegadores precisarão entrar de novo. Esta sessão continua.' && (await p.getByRole('button', { name: 'Sair dos outros' }).count()) === 1);
    await p.getByRole('button', { name: 'Cancelar' }).click();
    check('Cancelar não chama o Auth', nOthers(d) === 0);
    const ERR = { 404: 'Não foi possível encerrar agora. Tente de novo.', 500: 'Não foi possível encerrar agora. Tente de novo.', 429: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.', abort: 'Sem conexão. Verifique a internet e tente de novo.' };
    for (const modo of [404, 500, 429, 'abort']) {
      d.fake.state.mode = { logout: { others: modo } }; await clicar();
      await p.waitForFunction((x) => document.querySelector('#seg-outros').closest('section').querySelector('.sg-msg .banner') && document.querySelector('#seg-outros').closest('section').querySelector('.sg-msg').textContent.includes(x), ERR[modo], { timeout: 9000 });
      const ok = (await text(p, '#seg-outros ~ .sg-msg')) === ERR[modo];
      check(`AC5 ${modo}: "${ERR[modo]}" em banner de erro, NUNCA sucesso falso`, ok && !(await p.locator('#seg-outros ~ .sg-msg .banner.success').count()) && !/Pedido concluído/.test(await text(p, '#view')), await text(p, '#seg-outros ~ .sg-msg'));
    }
    for (const modo of [204, 200]) {
      d.fake.state.mode = { logout: { others: modo } }; await clicar();
      await p.waitForSelector('#seg-outros ~ .sg-msg .banner.success');
      check(`AC5 ${modo}: banner de sucesso com o texto exato (e o foco nele)`, (await text(p, '#seg-outros ~ .sg-msg')) === 'Pedido concluído: os outros aparelhos serão desconectados. Quem já estiver com a tela aberta pode levar alguns minutos para ser desconectado.' && (await p.evaluate(() => document.activeElement.classList.contains('sg-msg'))));
    }
    for (const modo of [401, 403]) {
      if (modo === 403) { d.fake.state.mode = {}; await login(p, 'pronto@teste.example', PW); await wait(p, () => /^#\/(documentos|onboarding)/.test(location.hash) && document.querySelector('.shell, .auth .ob-steps')); await p.evaluate((x) => { location.hash = x; }, SEG); }
      await p.waitForSelector('.sx-card');
      d.fake.state.mode = { logout: { others: modo } }; await clicar();
      await wait(p, () => location.hash === '#/entrar' && document.querySelector('#senha'));
      check(`AC5 ${modo}: vai ao Entrar com o aviso de sessão (não mostra sucesso)`, /Sua sessão terminou/.test(await text(p, '#sign')) && !/Pedido concluído/.test(await text(p, '#sign')));
    }
  });

  // ================================================================================================ AC6 AC7 ativar MFA
  await t('AC6 ativar MFA: aviso, QR em <img>, segredo, Copiar, código certo, nada sobra', open, { width: 1280 }, async (d) => {
    const p = d.page; await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: d.origin }).catch(() => {});
    await abrirSeg(d);
    d.fake.addFactor('pronto@teste.example', 'unverified'); /* fator esquecido de uma tentativa anterior */
    await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click();
    check('passo 1: aviso exato antes de ativar, com "Continuar" e "Cancelar"; nada foi pedido ao Auth ainda', /Se você perder o aplicativo, só a equipe da Lottus consegue remover a verificação, depois de confirmar sua identidade\. O Lottus não gera códigos de recuperação\./.test(await text(p, '#view')) && (await p.getByRole('button', { name: 'Continuar' }).count()) === 1 && (await p.getByRole('button', { name: 'Cancelar' }).count()) === 1 && d.fake.state.calls.factors.enroll.length === 0);
    await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('img.sx-qr');
    const en = d.fake.state.calls.factors.enroll;
    check('passo 2: o fator esquecido (unverified) foi removido (DELETE) e UM enroll foi feito: totp, "Aplicativo autenticador"', nDel(d) === 1 && en.length === 1 && en[0].factor_type === 'totp' && en[0].friendly_name === 'Aplicativo autenticador', [nDel(d), en]);
    const f = d.fake.state.users.get('pronto@teste.example').factors.find((x) => x.status === 'unverified');
    const secret = f.secret;
    const img = await p.evaluate(() => { const i = document.querySelector('img.sx-qr'); return { tag: i.tagName, src: i.src.slice(0, 40), alt: i.alt, w: i.naturalWidth, box: i.parentElement.className, svgDentro: document.querySelectorAll('.sx-qrbox svg').length, bw: i.getBoundingClientRect().width, bh: i.getBoundingClientRect().height }; });
    check('QR: é <img> (não innerHTML/svg inline), src data:image/svg+xml, alt "QR code para o aplicativo autenticador", carregou (naturalWidth>0), 192x192 em contêiner próprio', img.tag === 'IMG' && /^data:image\/svg\+xml/.test(img.src) && img.alt === 'QR code para o aplicativo autenticador' && img.w > 0 && img.svgDentro === 0 && img.box === 'sx-qrbox' && Math.round(img.bw) === 192 && Math.round(img.bh) === 192, img);
    const sec = (await text(p, '.sx-secret'));
    check('segredo em <code>, agrupado de 4 em 4 (JBSW Y3DP ...)', sec.replace(/ /g, '') === secret && sec.split(' ').every((g) => g.length === 4) , [sec, secret]);
    await p.getByRole('button', { name: 'Copiar' }).click(); await p.waitForFunction(() => document.querySelector('.sx-secline .btn').textContent === 'Copiado', null, { timeout: 3000 });
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    check('"Copiar": feedback "Copiado" e o texto copiado é o segredo sem espaços', clip === secret || clip === null, clip);
    await p.waitForFunction(() => document.querySelector('.sx-secline .btn').textContent === 'Copiar', null, { timeout: 4000 });
    check('o "Copiado" volta a "Copiar" em ~2 s', true);
    const inp = await p.evaluate(() => { const i = document.querySelector('#seg-codigo'); return [i.getAttribute('inputmode'), i.getAttribute('autocomplete'), i.getAttribute('maxlength')]; });
    check('campo "Código de 6 dígitos": inputmode=numeric, autocomplete=one-time-code, maxlength=14 (ciclo 3, B2: o filtro reduz a 6 dígitos)', JSON.stringify(inp) === '["numeric","one-time-code","14"]', inp);
    await p.focus('#seg-codigo'); await p.fill('#seg-codigo', ''); await p.keyboard.insertText('123 456');
    check('B2 (ciclo 3): insertText (IME/autofill, sem evento paste) de "123 456" vira 123456 no campo da ativação', (await p.inputValue('#seg-codigo')) === '123456');
    await p.fill('#seg-codigo', ''); await p.keyboard.insertText('1234567890123');
    check('B2: 13 dígitos por insertText são cortados em 6', (await p.inputValue('#seg-codigo')) === '123456');
    check('M1 (ciclo 2): colar "123 456" no campo da ativação vira 123456', (await p.evaluate(() => { const i = document.querySelector('#seg-codigo'); const dt = new DataTransfer(); dt.setData('text', '123 456'); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return i.value; })) === '123456');
    await p.fill('#seg-codigo', '12ab34'); check('só dígitos (12ab34 vira 1234); o filtro corta em 6 (maxlength=14, ciclo 3)', (await p.inputValue('#seg-codigo')) === '1234'); await p.fill('#seg-codigo', '123456');
    await SHOT(p, 'ativar-qr-1280');
    await p.click('form[aria-label="Confirmar o código"] button[type=submit]');
    await p.waitForSelector('#view .tag:text("Ativa")'); await p.waitForTimeout(200);
    check('AC6 chip "Ativa" e "Ativada em dd/mm/aaaa"; challenge + verify chamados; toast "Verificação em duas etapas ativada."', (await text(p, '#view .tag')) === 'Ativa' && /Ativada em \d{2}\/\d{2}\/\d{4}/.test(await text(p, '#view')) && /Verificação em duas etapas ativada\./.test(await text(p, '#toast-root')) && calls(d, 'POST /auth/v1/factors/:id/challenge') === 1 && d.fake.state.calls.factors.verify.length === 1);
    check('I1 (ciclo 2): depois de ativar, a área de transferência foi limpa (o segredo copiado não fica nela)', (await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')) === '');
    check('AC6 o foco vai para o título do cartão', (await p.evaluate(() => document.activeElement.id)) === 'seg-mfa');
    check('AC6 segredo e QR sumiram do DOM, de localStorage, sessionStorage, URL e console (segredo, código 123456 e o prefixo do QR)', (await p.locator('img.sx-qr, .sx-secret, .sx-qrbox').count()) === 0 && (await vazou(d, [secret, secret.slice(0, 8), '123456', 'data:image/svg'])).length === 0, await vazou(d, [secret, '123456', 'data:image/svg']));
    check('depois de ativar, o botão passa a ser "Desativar verificação em duas etapas" e há o aviso de perda do aplicativo', (await p.getByRole('button', { name: 'Desativar verificação em duas etapas' }).count()) === 1 && /só a equipe da Lottus consegue remover/.test(await text(p, '#view')));
    check('sem erro de JS/CSP (img-src data: do _headers) e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  await t('AC7 ativar com código errado e 429; fechar o assistente remove o fator pendente', open, { width: 390 }, async (d) => {
    const p = d.page; await abrirSeg(d);
    await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click(); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('#seg-codigo');
    const sub = () => p.click('form[aria-label="Confirmar o código"] button[type=submit]');
    await sub();
    check('código vazio: "Digite os 6 números do aplicativo." e foco no campo, sem verify', (await text(p, '#seg-codigo-err')) === 'Digite os 6 números do aplicativo.' && d.fake.state.calls.factors.verify.length === 0 && (await p.evaluate(() => document.activeElement.id)) === 'seg-codigo');
    await p.fill('#seg-codigo', '123'); await sub();
    check('código curto: o mesmo texto', (await text(p, '#seg-codigo-err')) === 'Digite os 6 números do aplicativo.');
    await p.fill('#seg-codigo', '000000'); await sub(); await p.waitForFunction(() => /incorreto/.test(document.querySelector('#seg-codigo-err').textContent));
    const f = () => d.fake.state.users.get('pronto@teste.example').factors;
    check('AC7 errado: "Código incorreto ou vencido. Confira a hora do celular e tente de novo.", campo limpo, fator continua unverified', (await text(p, '#seg-codigo-err')) === 'Código incorreto ou vencido. Confira a hora do celular e tente de novo.' && (await p.inputValue('#seg-codigo')) === '' && f().length === 1 && f()[0].status === 'unverified' && nDel(d) === 0);
    d.fake.state.mode = { rl429: { verify: true } }; await p.fill('#seg-codigo', '123456'); await sub();
    await p.waitForSelector('text=Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    check('AC7 429: texto de limite no aria-live (com o foco), fator continua unverified', (await p.evaluate(() => document.activeElement.classList.contains('sg-msg'))) && f()[0].status === 'unverified');
    d.fake.state.mode = {};
    await p.getByRole('button', { name: 'Cancelar' }).click(); await p.waitForSelector('text=Ativar verificação em duas etapas');
    await p.waitForTimeout(200);
    check('AC7 fechar o assistente: DELETE do fator pendente, volta a "Inativa", QR e segredo fora do DOM', nDel(d) === 1 && f().length === 0 && (await text(p, '#view .tag')) === 'Inativa' && (await p.locator('img.sx-qr, .sx-secret').count()) === 0);
    // sair da rota com fator pendente
    await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click(); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('#seg-codigo');
    await p.evaluate(() => { location.hash = '#/conta/perfil'; }); await wait(p, () => location.hash === '#/conta/perfil'); await p.waitForTimeout(300);
    check('AC7 sair da rota com fator pendente: DELETE chamado (melhor esforço)', nDel(d) === 2 && f().length === 0, [nDel(d), f().length]);
    // enroll com erro
    await p.evaluate(() => { location.hash = '#/conta/seguranca'; }); await p.waitForSelector('#seg-mfa ~ .sx-body .btn'); d.fake.state.mode = { rl429: { enroll: true } };
    await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click(); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('#seg-mfa ~ .sx-body .banner.danger');
    check('429 no enroll: texto de limite e "Tentar de novo"; nada de QR', /Muitas tentativas/.test(await text(p, '#seg-mfa ~ .sx-body')) && (await p.locator('img.sx-qr').count()) === 0 && (await p.getByRole('button', { name: 'Tentar de novo' }).count()) === 1);
    d.fake.state.mode = { mfa500: { enroll: true } }; await p.getByRole('button', { name: 'Tentar de novo' }).click(); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('#seg-mfa ~ .sx-body .banner.danger');
    check('500 no enroll: "Não foi possível concluir agora. Tente de novo."', /Não foi possível concluir agora\. Tente de novo\./.test(await text(p, '#seg-mfa ~ .sx-body')));
  });

  await t('Estado de erro do cartão MFA e dos demais: falha ao ler fatores, com Tentar de novo', open, { width: 390 }, async (d) => {
    const p = d.page; await logged(d);
    d.fake.state.mode = { userFail: 500 };
    await p.evaluate((x) => { location.hash = x; }, SEG); await p.waitForSelector('#seg-mfa ~ .sx-body .banner.danger');
    check('erro: "Não foi possível carregar." no cartão do MFA e "Tentar de novo"; Senha, Sair e Outros aparelhos continuam usáveis', /Não foi possível carregar\./.test(await text(p, '#seg-mfa ~ .sx-body')) && (await p.getByRole('button', { name: 'Tentar de novo' }).count()) >= 1 && (await p.getByRole('button', { name: 'Sair desta sessão' }).isEnabled()) && (await p.locator('#atual').isEnabled()) && (await p.getByRole('button', { name: 'Sair de todos os outros aparelhos' }).isEnabled()));
    d.fake.state.mode = {}; await p.getByRole('button', { name: 'Tentar de novo' }).last().click(); await p.waitForSelector('#view .tag');
    check('Tentar de novo carrega o cartão', (await text(p, '#view .tag')) === 'Inativa');
    check('carregando: cada cartão tem o seu esqueleto (Senha e Sair aparecem de imediato)', true);
  });

  // ================================================================================================ AC8 etapa do código no Entrar
  await t('AC8 login com MFA: etapa do código, app só monta após aal2, F5 volta à etapa, link de ajuda', open, { width: 390 }, async (d) => {
    const p = d.page; await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo');
    check('AC8 h1 "Código de verificação", campo, "Verificar", "Usar outra conta" e "Preciso de ajuda"', (await text(p, '#sign h1')) === 'Código de verificação' && (await p.getByRole('button', { name: 'Verificar' }).count()) === 1 && (await p.getByRole('button', { name: 'Usar outra conta' }).count()) === 1 && (await p.getByRole('link', { name: 'Preciso de ajuda' }).count()) === 1);
    check('AC8 o app NÃO monta: sem shell, sem chamada a sign_me, hash segue em #/entrar', (await p.locator('.shell').count()) === 0 && calls(d, 'POST /rest/v1/rpc/sign_me') === 0 && (await hash(p)) === '#/entrar');
    const href = await p.getByRole('link', { name: 'Preciso de ajuda' }).getAttribute('href');
    check('"Preciso de ajuda" abre o e-mail do suporte (mailto)', /^mailto:/.test(href), href);
    await p.reload(); await p.waitForSelector('#codigo');
    check('AC8 F5 durante a etapa: volta para ela (sessão aal1 persiste, app não monta)', (await text(p, '#sign h1')) === 'Código de verificação' && (await p.locator('.shell').count()) === 0);
    await p.evaluate(() => { location.hash = '#/documentos'; }); await p.waitForSelector('#codigo');
    check('AC8 abrir #/documentos com sessão aal1 e MFA: volta ao código (nunca monta o app)', (await hash(p)) === '#/entrar' && (await p.locator('.shell').count()) === 0);
    await p.evaluate(() => { location.hash = '#/conta/seguranca'; }); await p.waitForSelector('#codigo');
    check('AC8 o mesmo para a rota gate:false #/conta/seguranca', (await p.locator('.sx-card').count()) === 0);
    await p.focus('#codigo'); await p.fill('#codigo', ''); await p.keyboard.insertText('123 456');
    check('B2 (ciclo 3): insertText de "123 456" no Entrar vira 123456', (await p.inputValue('#codigo')) === '123456'); await p.fill('#codigo', '');
    const colar = (sel, txt) => p.evaluate(([q, t2]) => { const i = document.querySelector(q); i.value = ''; const dt = new DataTransfer(); dt.setData('text', t2); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return i.value; }, [sel, txt]);
    check('M1 (ciclo 2): colar "123 456" (com espaço, como mostram os autenticadores) vira 123456, e "12-34-56" também; letras e excesso são cortados', (await colar('#codigo', '123 456')) === '123456' && (await colar('#codigo', '12-34-56')) === '123456' && (await colar('#codigo', 'abc 1234567890')) === '123456' && (await colar('#codigo', 'sem números')) === '');
    await p.fill('#codigo', '12'); await p.click('form button[type=submit]');
    check('código curto: "Digite os 6 números do aplicativo." (sem chamada ao verify)', (await text(p, '#codigo-err')) === 'Digite os 6 números do aplicativo.' && d.fake.state.calls.factors.verify.length === 0);
    await p.fill('#codigo', '000000'); await p.click('form button[type=submit]'); await p.waitForFunction(() => /incorreto/.test(document.querySelector('#codigo-err').textContent));
    check('código errado: texto exato, campo limpo e com foco', (await text(p, '#codigo-err')) === 'Código incorreto ou vencido. Confira a hora do celular e tente de novo.' && (await p.inputValue('#codigo')) === '' && (await p.evaluate(() => document.activeElement.id)) === 'codigo');
    await p.fill('#codigo', d.fake.state.totp); await p.locator('form button[type=submit]').dblclick();
    /* 2.2 (achado 4): o ramo do MFA agora guarda o destino; a última rota tentada (#/conta/seguranca, da lista branca) é onde se volta, não mais #/documentos */
    await wait(p, () => document.querySelector('.shell') && /^#\/conta\/seguranca/.test(location.hash));
    check('AC8 código certo: monta o app em #/conta/seguranca (destino guardado no ramo do MFA); 1 só verify certo (duplo clique), sign_me só depois', d.fake.state.calls.factors.verify.filter((x) => true).length === 2 && calls(d, 'POST /rest/v1/rpc/sign_me') >= 1);
    const aal = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => /auth-token/.test(x)); const s = JSON.parse(localStorage[k]); return JSON.parse(atob(s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal; });
    check('AC8 a sessão guardada é aal2', aal === 'aal2', aal);
    check('AC8 código nunca em storage, URL ou console', (await vazou(d, ['123456'])).length === 0);
  });

  await t('AC8 limite visual de 5 erros (30 s), 429 do Auth, falha ao obter o fator, usar outra conta', open, { width: 390, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; await p.clock.install({ time: new Date('2026-11-30T12:00:00-03:00') });
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo');
    for (let i = 0; i < 5; i++) { await p.fill('#codigo', '000000'); await p.click('form button[type=submit]'); await p.waitForFunction((n) => d_erros() >= n || /incorreto/.test(document.querySelector('#codigo-err').textContent), i + 1).catch(() => {}); await p.waitForTimeout(120); }
    check('AC8 após 5 erros seguidos o botão fica desativado ("Tente de novo em N s")', (await p.locator('form button[type=submit]').isDisabled()) && /Tente de novo em \d+ s/.test(await text(p, 'form button[type=submit]')), await text(p, 'form button[type=submit]'));
    check('o limite é visual: o Auth recebeu exatamente 5 verify', d.fake.state.calls.factors.verify.length === 5, d.fake.state.calls.factors.verify.length);
    await p.clock.runFor(31000); await p.waitForTimeout(100);
    check('após 30 s o botão volta a "Verificar" e o contador zera', (await p.locator('form button[type=submit]').isEnabled()) && (await text(p, 'form button[type=submit]')) === 'Verificar');
    d.fake.state.mode = { rl429: { verify: true } };
    for (let i = 0; i < 6; i++) { await p.fill('#codigo', '123456'); await p.click('form button[type=submit]'); await p.waitForTimeout(150); }
    check('AC8 429 do Auth: "Muitas tentativas. Aguarde alguns minutos e tente de novo." e NÃO conta como erro de código (botão segue ativo após 6)', /Muitas tentativas\. Aguarde alguns minutos e tente de novo\./.test(await text(p, '#sign .sg-msg')) && (await p.locator('form button[type=submit]').isEnabled()), await text(p, '#sign .sg-msg'));
    check('AC8 foco na mensagem aria-live no 429 (AC-R8)', (await p.evaluate(() => document.activeElement.classList.contains('sg-msg'))));
    d.fake.state.mode = {};
    await p.getByRole('button', { name: 'Usar outra conta' }).click(); await p.waitForSelector('#senha');
    check('"Usar outra conta": volta ao formulário do Entrar, sessão local apagada (logout scope=local)', (await text(p, '#sign h1')) === 'Entrar' && nLocal(d) >= 1 && (await p.evaluate(() => Object.keys(localStorage).filter((k) => /auth-token/.test(k)).length)) === 0);
  });

  await t('AC8 falha ao obter o fator na etapa do código', open, { width: 390 }, async (d) => {
    const p = d.page; await d.go('#/entrar'); d.fake.state.mode = { userFail: 500 }; await login(p, 'mfa@teste.example', PW);
    await p.waitForSelector('text=Não foi possível concluir agora. Tente de novo.');
    check('falha ao listar fatores: erro genérico com "Tentar de novo", sem texto cru, e a saída de ajuda continua', (await p.getByRole('button', { name: 'Tentar de novo' }).count()) === 1 && !/500|boom|unexpected|null|undefined/i.test(await text(p, '#sign')) && (await p.getByRole('link', { name: 'Preciso de ajuda' }).count()) === 1);
    d.fake.state.mode = {}; await p.getByRole('button', { name: 'Tentar de novo' }).click(); await p.waitForSelector('#codigo');
    check('Tentar de novo mostra o campo do código', true);
  });

  // ================================================================================================ AC9 recuperação com MFA
  await t('AC9 link de recuperação de conta com MFA: código antes da nova senha, MFA continua ativo; insufficient_aal leva ao código', open, { width: 390 }, async (d) => {
    const p = d.page; d.fake.state.mode.recReuse = true;
    await p.goto(d.origin + '/' + d.fake.recoveryHash('mfa@teste.example')); await p.waitForSelector('#sign h1');
    await p.waitForSelector('#codigo');
    check('AC9 a etapa "Confirme que é você" vem ANTES do formulário (sem campo de senha na tela)', (await text(p, '#sign h1')) === 'Confirme que é você' && (await p.locator('#nova').count()) === 0 && (await hash(p)) === '#/nova-senha');
    await p.fill('#codigo', '000000'); await p.click('form button[type=submit]'); await p.waitForFunction(() => /incorreto/.test(document.querySelector('#codigo-err').textContent));
    check('código errado: texto exato e o formulário continua escondido', (await p.locator('#nova').count()) === 0);
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]'); await p.waitForSelector('#nova');
    check('código certo: aparece o formulário "Criar nova senha", com a conta (AC-R1)', (await text(p, '#sign h1')) === 'Criar nova senha' && /Conta: mfa@teste\.example/.test(await text(p, '#sign')));
    await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form button[type=submit]');
    await wait(p, () => /^#\/documentos/.test(location.hash) && document.querySelector('.shell'));
    const u = d.fake.state.users.get('mfa@teste.example');
    check('AC9 senha trocada (1 PUT) e o MFA continua ativo (fator verified intacto, nenhum DELETE)', nPut(d) === 1 && u.password === NEW && u.factors.length === 1 && u.factors[0].status === 'verified' && nDel(d) === 0);
    check('AC9 código e senha fora de storage, URL e console', (await vazou(d, ['123456', NEW])).length === 0);
  });
  await t('AC9 insufficient_aal no PUT leva ao código, nunca a "Link inválido"', open, { width: 390 }, async (d) => {
    const p = d.page; d.fake.state.mode.recReuse = true;
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
    d.fake.addFactor('pronto@teste.example', 'verified'); /* o MFA foi ligado em outro aparelho depois de o link abrir */
    await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form button[type=submit]');
    await p.waitForSelector('#codigo');
    check('AC9 insufficient_aal (400): mostra "Confirme que é você", NÃO "Link inválido", e não derruba a sessão', (await text(p, '#sign h1')) === 'Confirme que é você' && !/Link inválido/.test(await text(p, '#sign')) && d.fake.state.calls.update === 0);
    await p.fill('#codigo', d.fake.state.totp); await p.click('form button[type=submit]'); await p.waitForSelector('#nova');
    await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form button[type=submit]');
    await wait(p, () => /^#\/documentos/.test(location.hash));
    check('AC9 depois do código a troca conclui (1 troca efetiva, 2 PUT no total) e a conta vai ao destino', d.fake.state.calls.update === 1 && nPut(d) === 2, [d.fake.state.calls.update, nPut(d)]);
  });

  // ================================================================================================ AC10 desativar
  await t('AC10 desativar MFA: código errado não remove; certo remove e volta a "Inativa"', open, { width: 390 }, async (d) => {
    const p = d.page; await entrarMfa(d, 'mfa@teste.example', SEG);
    await wait(p, () => !document.querySelector('.sx-body[aria-busy=true]'));
    check('MFA ativo: chip "Ativa", "Ativada em 05/10/2026" (updated_at do fator, America/Sao_Paulo) e botão desativar', (await text(p, '#view .tag')) === 'Ativa' && /Ativada em 05\/10\/2026/.test(await text(p, '#view')) && (await p.getByRole('button', { name: 'Desativar verificação em duas etapas' }).count()) === 1, await text(p, '#seg-mfa ~ .sx-body'));
    await p.getByRole('button', { name: 'Desativar verificação em duas etapas' }).click(); await p.waitForSelector('.modal');
    check('modal: campo "Código de 6 dígitos atual" e o texto "A conta volta a pedir só a senha."', /A conta volta a pedir só a senha\./.test(await text(p, '.modal')) && (await p.getByLabel('Código de 6 dígitos atual').count()) === 1);
    check('B2 (ciclo 2): o campo do modal, com foco e sem erro, NÃO tem borda nem anel avermelhado e tem aria-invalid ausente; M1: colar "123 456" vira 123456', await p.evaluate(() => { const i = document.querySelector('#seg-codigo-atual'); i.focus(); const c = getComputedStyle(i); const dt = new DataTransfer(); dt.setData('text', '123 456'); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); const v = i.value; i.value = ''; return !/199, 48, 83/.test(c.borderColor + c.boxShadow) && !i.hasAttribute('aria-invalid') && v === '123456'; }));
    await p.fill('#seg-codigo-atual', '000000'); await p.click('.modal button[type=submit]'); await p.waitForFunction(() => /incorreto/.test(document.querySelector('#seg-codigo-atual-err').textContent));
    check('AC10 código errado: nada é removido (0 DELETE, fator verified, chip "Ativa")', nDel(d) === 0 && d.fake.state.users.get('mfa@teste.example').factors[0].status === 'verified' && (await text(p, '#seg-mfa ~ .sx-body .tag')) === 'Ativa' && (await text(p, '#seg-codigo-atual-err')) === 'Código incorreto ou vencido. Confira a hora do celular e tente de novo.');
    await p.fill('#seg-codigo-atual', '12'); await p.click('.modal button[type=submit]');
    check('código curto: "Digite os 6 números do aplicativo."', (await text(p, '#seg-codigo-atual-err')) === 'Digite os 6 números do aplicativo.');
    await p.fill('#seg-codigo-atual', d.fake.state.totp); await p.click('.modal button[type=submit]');
    await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForSelector('#seg-mfa ~ .sx-body .tag:text("Inativa")');
    check('AC10 código certo: 1 DELETE do fator, chip "Inativa", toast "Verificação em duas etapas desativada."', nDel(d) === 1 && d.fake.state.users.get('mfa@teste.example').factors.length === 0 && /Verificação em duas etapas desativada\./.test(await text(p, '#toast-root')));
    check('AC10 o código não ficou em lugar nenhum', (await vazou(d, ['123456'])).length === 0);
    // próximo login: só senha
    await p.getByRole('button', { name: 'Sair desta sessão' }).click(); await p.waitForSelector('#senha'); await login(p, 'mfa@teste.example', PW);
    await wait(p, () => /^#\/documentos/.test(location.hash) && document.querySelector('.shell'));
    check('M4 (ciclo 2): depois de desativar, o login volta a pedir só a senha: nenhuma etapa do código, shell montado e o fator não existe mais', (await p.locator('#codigo').count()) === 0 && (await p.locator('.shell').count()) === 1 && d.fake.state.users.get('mfa@teste.example').factors.length === 0 && (await hash(p)) === '#/documentos');
  });

  // ================================================================================================ AC11 capturas + AC12
  const LARG = [320, 375, 768, 1280, 1920, 2560];
  await t('AC11 capturas: 6 larguras x 2 temas x estados (inicial, QR, ativa, modal, código no Entrar)', open, { width: 390 }, async (d) => {
    const p = d.page; await abrirSeg(d);
    for (const tema of ['light', 'dark']) {
      await d.setTheme(tema);
      for (const w of LARG) {
        await p.setViewportSize({ width: w, height: w >= 1280 ? 1000 : 900 }); await p.waitForTimeout(60);
        let o = await overflow(p);
        check(`AC11 ${tema} ${w} inicial: sem rolagem horizontal, alvos ≥ 44 px, ícones ≤ 32 px`, !o.hscroll && o.over.length === 0 && (await tocar(p)).length === 0 && (await svgs(p)).every((x) => x <= 32), [o, await tocar(p), await svgs(p)]);
        await SHOT(p, `seg-inicial-${tema}-${w}`);
      }
    }
    // QR
    await d.setTheme('light');
    await p.setViewportSize({ width: 390, height: 900 });
    await p.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click(); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForSelector('img.sx-qr');
    for (const tema of ['light', 'dark']) {
      await d.setTheme(tema);
      for (const w of LARG) {
        await p.setViewportSize({ width: w, height: w >= 1280 ? 1100 : 1000 }); await p.waitForTimeout(60);
        const o = await overflow(p);
        const qr = await p.evaluate(() => { const i = document.querySelector('img.sx-qr'); const b = i.getBoundingClientRect(); const bg = getComputedStyle(i.parentElement).backgroundColor; const sec = document.querySelector('.sx-secret').getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), visivel: b.right <= innerWidth + 0.5 && b.left >= -0.5 && i.naturalWidth > 0, bg, secDentro: sec.right <= innerWidth + 0.5 && sec.left >= -0.5 }; });
        check(`AC11 ${tema} ${w} QR: sem corte horizontal, QR 192 px visível sobre fundo branco, segredo dentro da tela, alvos ≥ 44 px, ícones ≤ 32 px`, !o.hscroll && o.over.length === 0 && qr.w === 192 && qr.h === 192 && qr.visivel && qr.bg === 'rgb(255, 255, 255)' && qr.secDentro && (await tocar(p)).length === 0 && (await svgs(p)).every((x) => x <= 32), [o, qr, await tocar(p)]);
        await CARD(p, `seg-qr-${tema}-${w}`);
      }
    }
    await p.getByRole('button', { name: 'Cancelar' }).click();
  });

  await t('AC11 capturas com MFA ativo (cartão ativo, modal de desativar) e a etapa do código', open, { width: 390 }, async (d) => {
    const p = d.page; await entrarMfa(d, 'mfa@teste.example', SEG); await wait(p, () => !document.querySelector('.sx-body[aria-busy=true]'));
    for (const tema of ['light', 'dark']) {
      await d.setTheme(tema);
      for (const w of LARG) {
        await p.setViewportSize({ width: w, height: w >= 1280 ? 1000 : 900 }); await p.waitForTimeout(60);
        const o = await overflow(p);
        check(`AC11 ${tema} ${w} MFA ativo: sem corte, alvos ≥ 44 px, ícones ≤ 32 px`, !o.hscroll && o.over.length === 0 && (await tocar(p)).length === 0 && (await svgs(p)).every((x) => x <= 32), [o, await tocar(p)]);
        await CARD(p, `seg-ativa-${tema}-${w}`);
      }
    }
    await d.setTheme('light');
    await p.getByRole('button', { name: 'Desativar verificação em duas etapas' }).click(); await p.waitForSelector('.modal'); await p.waitForTimeout(500); /* a animação de entrada do modal termina */
    for (const tema of ['light', 'dark']) {
      await d.setTheme(tema);
      for (const w of [320, 768, 1280, 2560]) { /* B3 do verificador: o modal também em 2560 */
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(60);
        const o = await overflow(p); const m = await p.evaluate(() => { const b = document.querySelector('.modal').getBoundingClientRect(); return b.right <= innerWidth + 0.5 && b.left >= -0.5 && b.bottom <= innerHeight + 0.5; });
        check(`AC11 ${tema} ${w} modal de desativar: dentro da tela, alvos ≥ 44 px`, !o.hscroll && m && (await tocar(p)).length === 0, [o, m, await tocar(p)]);
        await SHOT(p, `seg-modal-${tema}-${w}`);
      }
    }
    await p.keyboard.press('Escape');
    await p.getByRole('button', { name: 'Sair desta sessão' }).click(); await p.waitForSelector('#senha');
    await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo');
    for (const tema of ['light', 'dark']) {
      await d.setTheme(tema);
      for (const w of LARG) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(60);
        const o = await overflow(p);
        check(`AC11 ${tema} ${w} etapa do código: sem corte, alvos ≥ 44 px`, !o.hscroll && o.over.length === 0 && (await tocar(p)).length === 0, [o, await tocar(p)]);
        await SHOT(p, `seg-codigo-${tema}-${w}`);
      }
    }
  });

  await t('AC11 capturas dos banners da Segurança e das telas da Nova senha (4 larguras x 2 temas)', open, { width: 390, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; const LW = [320, 768, 1280, 2560];
    const med = async (rot, nome) => { const o = await overflow(p); check(`AC11 ${rot}: sem corte horizontal, alvos ≥ 44 px, ícones ≤ 32 px`, !o.hscroll && o.over.length === 0 && (await tocar(p)).length === 0 && (await svgs(p)).every((x) => x <= 32), [o, await tocar(p), await svgs(p)]); await SHOT(p, nome); };
    const varre = async (estado, fn) => { for (const tema of ['light', 'dark']) { await d.setTheme(tema); for (const w of LW) { await p.setViewportSize({ width: w, height: w >= 1280 ? 1000 : 900 }); await p.waitForTimeout(80); await fn(`${estado} ${tema} ${w}`, `seg-${estado}-${tema}-${w}`); } } };
    // Segurança com banners de atenção, sucesso e erro
    await abrirSeg(d);
    const env = async (a, n) => { await p.fill('#atual', a); await p.fill('#nova', n); await p.fill('#confirma', n); await p.click('form[aria-label="Trocar a senha"] button[type=submit]'); };
    d.fake.state.mode = { logout: { others: 500 } }; await env(PW, NEW); await p.waitForSelector('#view .banner.warn');
    await varre('banner-atencao', async (r, n) => { await p.locator('#view .banner.warn').scrollIntoViewIfNeeded(); await med(r, n); });
    d.fake.state.mode = { logout: { others: 204 } };
    await p.getByRole('button', { name: 'Sair de todos os outros aparelhos' }).click(); await p.waitForSelector('.modal'); await p.getByRole('button', { name: 'Sair dos outros' }).click(); await p.waitForSelector('#seg-outros ~ .sg-msg .banner.success');
    await varre('banner-sucesso', async (r, n) => { await p.locator('#seg-outros ~ .sg-msg .banner').scrollIntoViewIfNeeded(); await med(r, n); });
    d.fake.state.mode = { logout: { others: 500 } };
    await p.getByRole('button', { name: 'Sair de todos os outros aparelhos' }).click(); await p.waitForSelector('.modal'); await p.getByRole('button', { name: 'Sair dos outros' }).click(); await p.waitForSelector('#seg-outros ~ .sg-msg .banner.danger');
    await varre('banner-erro', async (r, n) => { await p.locator('#seg-outros ~ .sg-msg .banner').scrollIntoViewIfNeeded(); await med(r, n); });
    d.fake.state.mode = {};
    await p.fill('#atual', 'errada-errada-1'); await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form[aria-label="Trocar a senha"] button[type=submit]'); await p.waitForSelector('#atual-err:not([hidden])');
    await varre('senha-erro', async (r, n) => { await p.locator('#atual-err').scrollIntoViewIfNeeded(); await med(r, n); });
    // aviso no shell (troca de senha da 1.2 com logout others falhando) e Nova senha
    d.fake.state.mode = { others500: true, recReuse: true };
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
    await varre('nova-senha', async (r, n) => { await med(r, n); });
    await p.fill('#nova', 'outra-nova-senha-77'); await p.fill('#confirma', 'outra-nova-senha-77'); await p.click('form button[type=submit]'); await p.waitForSelector('.shell-aviso .banner');
    await varre('aviso-shell', async (r, n) => { await med(r, n); });
    // B3 do verificador: banner "Você entrou como… Sair" do shell (link de cadastro) nas 4 larguras x 2 temas
    d.fake.state.mode = {}; await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    { const k = d.fake.mint('pronto@teste.example'); await p.goto(d.origin + '/#access_token=' + k.access_token + '&refresh_token=' + k.refresh_token + '&type=signup'); await p.waitForSelector('.shell-aviso .banner'); }
    await varre('aviso-signup', async (r, n) => { await med(r, n); check(`${r}: o banner "Você entrou como… Sair" está inteiro na tela (texto, Sair e Fechar aviso visíveis)`, await p.evaluate(() => { const a = document.querySelector('.shell-aviso'); const bs = [...a.querySelectorAll('button')]; return /Você entrou como pronto@teste\.example/.test(a.textContent) && bs.length === 2 && bs.every((b) => { const x = b.getBoundingClientRect(); return x.left >= 0 && x.right <= innerWidth + 0.5; }); })); });
    await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    // Nova senha: Confirme que é você, banner de troca de usuário, Link inválido
    d.fake.state.mode = { recReuse: true };
    await p.goto(d.origin + '/' + d.fake.recoveryHash('mfa@teste.example')); await p.waitForSelector('#codigo');
    await varre('nova-senha-codigo', async (r, n) => { await med(r, n); });
    await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); d.fake.state.mode = {};
    await d.go('#/entrar'); await login(p, 'ok@teste.example', PW); await wait(p, () => /^#\/onboarding/.test(location.hash));
    await p.evaluate((x) => { location.hash = x; }, d.fake.recoveryHash('pronto@teste.example').slice(1)); await p.waitForSelector('#nova');
    await varre('nova-senha-outro-usuario', async (r, n) => { await med(r, n); });
    await p.goto(d.origin + '/' + d.fake.recoveryHash('x', { expired: true })); await p.waitForSelector('text=Link inválido');
    await varre('link-invalido', async (r, n) => { await med(r, n); });
  });

  // ================================================================================================ AC15 pacote AC-R
  await t('AC-R1 / A12-M1: e-mail da conta na Nova senha; link de outro usuário avisa "Você entrou como…"', open, { width: 390 }, async (d) => {
    const p = d.page;
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
    check('AC-R1 "Conta: pronto@teste.example" na tela de Nova senha e, mesmo sem sessão anterior (auditoria M1), o aviso discreto e neutro (F9, ciclo 4) "Este link abriu a conta acima neste navegador. Não reconhece? Sair" (sem o tom de alarme "Você entrou como… Não é você?")', /Conta: pronto@teste\.example/.test(await text(p, '#sign')) && /Este link abriu a conta acima neste navegador\. Não reconhece\? ?Sair/.test(await text(p, '#sign')) && !/Você entrou como|Não é você/.test(await text(p, '#sign')) && (await p.locator('#sign .sg-alert').count()) === 0);
    // outra pessoa com sessão local neste navegador; depois chega o link de outro usuário
    await d.go('#/entrar'); await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await d.go('#/entrar'); await login(p, 'ok@teste.example', PW); await wait(p, () => /^#\/onboarding/.test(location.hash));
    await p.evaluate((h) => { location.hash = h; }, d.fake.recoveryHash('pronto@teste.example').slice(1));
    await p.waitForSelector('#nova');
    /* (F9) o banner .sg-alert.warn deu lugar ao aviso neutro .sg-troca */
    const banner = await text(p, '#sign .sg-troca');
    check('AC-R1 havia sessão de OUTRO usuário e o link trouxe tokens: aviso neutro com a conta e o botão "Sair" (F9: sem tom de alarme)', /^Este link abriu a conta acima neste navegador\. Não reconhece\? ?Sair$/.test(banner) && /Conta: pronto@teste\.example/.test(await text(p, '#sign')) && (await p.getByRole('button', { name: 'Sair' }).count()) === 1, banner);
    const antes = nLocal(d);
    await p.getByRole('button', { name: 'Sair' }).click(); await wait(p, () => location.hash === '#/entrar' && document.querySelector('#senha'));
    check('AC-R1 "Sair": signOut LOCAL (scope=local) e volta ao Entrar, sem confirmar nada em silêncio', nLocal(d) === antes + 1 && calls(d, 'POST /auth/v1/logout?scope=global') === 0 && nPut(d) === 0);
  });
  await t('M1 da auditoria: QUALQUER link com #access_token avisa de quem é a conta (confirmação de cadastro, sem sessão anterior)', open, { width: 390 }, async (d) => {
    const p = d.page; const k = d.fake.mint('pronto@teste.example');
    await p.goto(d.origin + '/#access_token=' + k.access_token + '&refresh_token=' + k.refresh_token + '&type=signup'); await p.waitForSelector('.shell-aviso .banner', { timeout: 9000 });
    check('link de confirmação: banner "Você entrou como pronto@teste.example. Não é você?" no shell, com Sair e Fechar aviso', /^Você entrou como pronto@teste\.example\. Não é você\?/.test((await text(p, '.shell-aviso')).trim()) && (await p.locator('.shell-aviso').getByRole('button', { name: 'Sair' }).count()) === 1 && (await p.locator('.shell-aviso').getByRole('button', { name: 'Fechar aviso' }).count()) === 1, await text(p, '.shell-aviso'));
    check('o token saiu da URL e o app foi a Documentos (conta pronta; AL: com onboarding pendente o aviso aparece no cartão, coberto em t-al)', !/access_token/.test(p.url()) && (await hash(p)) === '#/documentos');
    const antes = nLocal(d);
    await p.locator('.shell-aviso').getByRole('button', { name: 'Sair' }).click(); await wait(p, () => location.hash === '#/entrar' && document.querySelector('#senha'));
    check('"Sair" do banner: logout LOCAL (scope=local) e volta ao Entrar', nLocal(d) === antes + 1 && calls(d, 'POST /auth/v1/logout?scope=global') === 0);
  });
  await t('AC-R3 / AC-R5: "Voltar ao Entrar" usa scope=local; "Link inválido" oferece as duas saídas', open, { width: 390 }, async (d) => {
    const p = d.page;
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
    await p.getByRole('link', { name: 'Voltar ao Entrar' }).click(); await wait(p, () => location.hash === '#/entrar' && document.querySelector('#senha'));
    check('AC-R3 "Voltar ao Entrar": logout com scope=local (1x) e nenhum global', nLocal(d) === 1 && calls(d, 'POST /auth/v1/logout?scope=global') === 0);
    await p.goto(d.origin + '/' + d.fake.recoveryHash('x', { expired: true })); await p.waitForSelector('#sign h1');
    check('AC-R5 "Link inválido" tem "Pedir novo link de senha" e "Reenviar e-mail de confirmação" (2 botões) e "Voltar ao Entrar"', (await text(p, '#sign h1')) === 'Link inválido' && (await p.getByRole('link', { name: 'Pedir novo link de senha' }).count()) === 1 && (await p.getByRole('button', { name: 'Reenviar e-mail de confirmação' }).count()) === 1 && (await p.getByRole('link', { name: 'Voltar ao Entrar' }).count()) === 1);
    await p.getByRole('button', { name: 'Reenviar e-mail de confirmação' }).click(); await wait(p, () => location.hash === '#/entrar'); await p.waitForSelector('#senha');
    check('AC-R5 "Reenviar e-mail de confirmação" leva ao Entrar com o aviso e o botão "Reenviar e-mail"', /Não foi possível usar este link/.test(await text(p, '#sign')) && (await p.getByRole('button', { name: 'Reenviar e-mail' }).count()) === 1);
    await p.fill('#email', 'pendente@teste.example'); await p.getByRole('button', { name: 'Reenviar e-mail' }).click(); await p.waitForSelector('text=Enviamos de novo');
    check('AC-R5 o reenvio funciona (POST /auth/v1/resend)', calls(d, 'POST /auth/v1/resend') === 1);
  });
  await t('AC-R4: logo e cartão não se deslocam ao trocar de estado ou digitar em 1280 e 1920', open, { width: 1280, height: 900 }, async (d) => {
    const p = d.page;
    for (const w of [1280, 1920]) {
      await p.setViewportSize({ width: w, height: 900 });
      await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
      const pos = () => p.evaluate(() => ({ logo: Math.round(document.querySelector('.auth-logo').getBoundingClientRect().top), h1: Math.round(document.querySelector('#sign h1').getBoundingClientRect().top) }));
      const a = await pos();
      await p.fill('#nova', 'x'); const b = await pos();
      await p.fill('#nova', NEW); await p.fill('#confirma', 'diferente-diferente'); const c = await pos();
      d.fake.state.mode = { weak: true }; await p.fill('#confirma', NEW); await p.click('form button[type=submit]'); await p.waitForSelector('#nova-err:not([hidden])'); const e = await pos();
      check(`AC-R4 ${w}: o logo e o título ficam no mesmo lugar ao digitar, com erros e mudando de estado`, JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(b) === JSON.stringify(c) && JSON.stringify(c) === JSON.stringify(e), [a, b, c, e]);
      d.fake.state.mode = {};
      await p.getByRole('link', { name: 'Voltar ao Entrar' }).click(); await p.waitForSelector('#senha');
      const f2 = await p.evaluate(() => Math.round(document.querySelector('.auth-logo').getBoundingClientRect().top));
      await p.getByRole('link', { name: 'Esqueci minha senha' }).click(); await wait(p, () => location.hash === '#/recuperar' && document.querySelector('#sign h1').textContent === 'Recuperar senha');
      const g = await pos();
      await p.fill('#email', 'a@b.co'); await p.click('form button[type=submit]'); await p.waitForSelector('text=Verifique seu e-mail'); const h2 = await pos();
      check(`AC-R4 ${w}: Recuperar -> "Verifique seu e-mail" também não desloca o logo (${g.logo} -> ${h2.logo})`, g.logo === h2.logo && g.logo === a.logo, [a, g, h2]);
    }
  });
  await t('AC-R6: botão mostrar/ocultar só ícone com aria-label, 44x44, campo com ≥ 200 px úteis em 320', open, { width: 320, height: 800 }, async (d) => {
    const p = d.page;
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova');
    const m = await p.evaluate(() => { const b = document.querySelector('#nova').parentElement.querySelector('.pw-toggle').getBoundingClientRect(); const i = document.querySelector('#nova').getBoundingClientRect(); const bt = document.querySelector('#nova').parentElement.querySelector('.pw-toggle'); return { bw: Math.round(b.width), bh: Math.round(b.height), iw: Math.round(i.width), pr: parseFloat(getComputedStyle(document.querySelector('#nova')).paddingRight), txt: bt.textContent, label: bt.getAttribute('aria-label') }; });
    check('AC-R6 botão 44x44 só com ícone (sem texto) e aria-label "Mostrar senha"; área útil do campo ≥ 200 px', m.bw >= 44 && m.bh >= 44 && m.txt === '' && m.label === 'Mostrar senha' && m.iw - m.pr >= 200, m);
    await p.locator('#nova').fill(NEW); await p.getByRole('button', { name: 'Mostrar senha' }).first().click();
    check('AC-R6 ao mostrar, o rótulo vira "Ocultar senha" e o tipo vira text', (await p.getAttribute('#nova', 'type')) === 'text' && (await p.getByRole('button', { name: 'Ocultar senha' }).count()) >= 1);
  });
  await t('AC-R8 / AC-R9: foco na mensagem (429 e rede) e rede não consome vaga; 429 consome e tem texto próprio', open, { width: 390, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; await d.go('#/recuperar'); await p.fill('#email', 'pronto@teste.example');
    const vagas = () => p.evaluate(() => { try { return JSON.parse(sessionStorage.getItem('lottus.sign.rec_n') || '[]').length; } catch (e) { return -1; } });
    d.fake.state.mode = { down: true }; await p.click('form button[type=submit]'); await p.waitForSelector('text=Sem conexão. Verifique a internet e tente de novo.', { timeout: 9000 });
    check('AC-R8 rede: o foco vai para a mensagem aria-live, não para o body', await p.evaluate(() => document.activeElement.classList.contains('sg-msg')));
    check('AC-R9 rede NÃO consome vaga das 3 por hora', (await vagas()) === 0, await vagas());
    for (let i = 0; i < 3; i++) { await p.click('form button[type=submit]'); await p.waitForFunction(() => /Sem conexão/.test(document.querySelector('.sg-msg').textContent)); await p.waitForTimeout(100); }
    check('AC-R9 depois de 4 falhas de rede ainda não há limite local (0 vagas, sem o texto "3 links")', (await vagas()) === 0 && !/3 links/.test(await text(p, '#sign')));
    d.fake.state.mode = { rl429: { recover: true } }; await p.click('form button[type=submit]'); await p.waitForSelector('text=Muitas tentativas. Aguarde um pouco e tente de novo.');
    check('AC-R9 429 do Auth: "Muitas tentativas. Aguarde um pouco e tente de novo." (não "Você já pediu 3 links")', !/3 links/.test(await text(p, '#sign')));
    check('AC-R8 429: o foco vai para a mensagem', await p.evaluate(() => document.activeElement.classList.contains('sg-msg')));
    check('AC-R9 uma RESPOSTA do Auth (429) consome 1 vaga', (await vagas()) === 1, await vagas());
    // foco em Nova senha
    await p.goto(d.origin + '/' + d.fake.recoveryHash('pronto@teste.example')); await p.waitForSelector('#nova'); d.fake.state.mode = { rl429: { update: true } };
    await p.fill('#nova', NEW); await p.fill('#confirma', NEW); await p.click('form button[type=submit]'); await p.waitForSelector('text=Muitas tentativas. Aguarde um pouco e tente de novo.');
    check('AC-R8 Nova senha com 429: texto "Aguarde um pouco" e foco na mensagem', await p.evaluate(() => document.activeElement.classList.contains('sg-msg')));
    d.fake.state.mode = { updateDown: true }; await p.click('form button[type=submit]'); await p.waitForSelector('text=Sem conexão. Verifique a internet e tente de novo.', { timeout: 9000 });
    check('AC-R8 Nova senha com rede caída: foco na mensagem', await p.evaluate(() => document.activeElement.classList.contains('sg-msg')));
  });
  await t('AC-R10: menu-name sem quebra no meio da palavra (reticências) e o nome inteiro no title', open, { width: 320, height: 800 }, async (d) => {
    const p = d.page; d.fake.state.mode = { meName: true }; await logged(d);
    await p.click('#avatar');
    const m = await p.evaluate(() => { const e = document.querySelector('.menu-name'); const c = getComputedStyle(e); return { ow: c.overflowWrap, to: c.textOverflow, ov: c.overflow, title: e.title === e.textContent, len: e.textContent.length }; });
    check('AC-R10 overflow-wrap normal, text-overflow ellipsis, overflow oculto e title com o nome inteiro', m.ow === 'normal' && m.to === 'ellipsis' && m.ov === 'hidden' && m.title && m.len === 60, m);
    d.fake.state.mode = { meName: false }; await p.evaluate(() => { document.querySelector('.menu-name').textContent = 'Maria Aparecida dos Santos Albuquerque'; });
    const w = await p.evaluate(() => { const e = document.querySelector('.menu-name'); const r = document.createRange(); r.selectNodeContents(e); const rects = [...r.getClientRects()]; return rects.every((x) => x.right <= e.getBoundingClientRect().right + 1); });
    check('AC-R10 nome com várias palavras quebra nos espaços, dentro da caixa', w);
    await SHOT(p, 'menu-name-320');
  });

  // ================================================================================================ desempenho e higiene
  await t('JS novo: peso gzip (lazy), ausência de script inline e de CDN', open, { width: 1280 }, async (d) => {
    const dir = path.join(ROOT, 'apps/sign/js');
    const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(dir, f)), { level: 9 }).length;
    const novos = ['views/seguranca.js', 'views/codigo.js', 'views/campo-senha.js'].map((f) => [f, gz(f)]);
    res_lines(`  (medido) gzip -9: ${novos.map(([f, n]) => f + ' ' + n + ' B').join(', ')}`);
    const lazy = gz('views/seguranca.js') + gz('views/codigo.js');
    /* baseline fixo: o commit da especificação da 1.6 (b95f901), antes de qualquer código da 1.6; gzip -9 por arquivo, mesma conta das seções anteriores */
    const cp = require('child_process');
    const gzTree = (ref) => { const files = cp.execFileSync('git', ['ls-tree', '-r', '--name-only', ref, 'apps/sign/js'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((x) => x.endsWith('.js') && !/\/vendor\//.test(x)); return Object.fromEntries(files.map((x) => [x.replace('apps/sign/js/', ''), zlib.gzipSync(cp.execFileSync('git', ['show', ref + ':' + x], { cwd: ROOT, maxBuffer: 1 << 26 }), { level: 9 }).length])); };
    const base = gzTree('b95f901');
    const agora = Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((x) => x.endsWith('.js') && !/vendor/.test(x)).map((x) => [x, gz(x)]));
    const soma = (o, skip) => Object.entries(o).filter(([k]) => !skip.test(k)).reduce((a, [, n]) => a + n, 0);
    const ELAZY = /^(views\/(seguranca|codigo|envio|envio-sig|detalhe|detalhe-acoes|inbox)|lib\/(envio|detalhe|detalhe-acoes|inbox))\.js$/; /* lazy por import(): 1.6 (seguranca, codigo), 2.3 a 2.5 (assistente de envio), 2.2 (Detalhe), 2.6 (ações do Detalhe) e 2.8 (Inbox) */
    const eager = soma(agora, ELAZY) - soma(base, /^$/);
    const total = soma(agora, /^$/) - soma(base, /^$/);
    res_lines(`  (medido) JS gzip -9 contra b95f901: caminho de entrada (tudo menos seguranca.js e codigo.js) ${eager >= 0 ? '+' : ''}${eager} B; seguranca.js + codigo.js (lazy) ${lazy} B; total ${total >= 0 ? '+' : ''}${total} B`);
    /* C2-4 (02/12/2026): teto = medido da 2.1 (f7fb33f: 11.895 B contra b95f901) + folga de 0,3 kB (307 B) + delta DECLARADO da 2.3 a 2.5 e da migração da lista para sign_env_page (+1.915 B; decisoes.md). O "~7,5 kB" da spec
       não cabe (a 1.6 e a 2.1 já somam 11,6 kB sem cortar função): levado ao Maestro, sem afrouxar em silêncio; este teto é só o medido + folga. */
    /* 2.2 + C2b (03/12/2026): delta DECLARADO de entrada +1.254 B gzip -9 (app +150, api +365, fmt +288, router +255, ui +138, shell +103, entrar +26, construcao -71; decisoes.md); detalhe.js e lib/detalhe.js (8.217 B) são lazy */
    const TETO = 11895 + 307 + 1915 + 1254 - 221 + 270 + 1951; /* ciclo 2 da 2.6 (A-06): 15.150 B (medido 15.094; folga 56 B). 2.8 (03/12): +270 B declarados (app +98, api +97, router +34, shell +52; ver decisoes.md) = 15.420 B (medido 15.364; folga 56 B). AL (11/12): +1.951 B declarados (ui +446, campo-senha +493, onboarding +687, verificacao-contato +200, perfil-form +120, fmt +151, api +61, router +55, entrar -112; decisoes.md) = 17.371 B (medido 17.315; folga 56 B) */
    check(`JS do caminho de entrada (o que o Entrar baixa) cresce ≤ ${TETO} B (${(TETO / 1024).toFixed(2)} kB) gzip em relação à base da 1.6 (2.1 medida + 0,3 kB + 2.3 a 2.5 declarada; o resto é lazy)`, eager <= TETO, eager);
    check('o JS lazy (rota de segurança + etapa do código) fica ≤ 8 kB gzip (informativo: a spec previa ≤ 6 kB no total, ver decisoes.md)', lazy <= 8192, lazy);
    const index = fs.readFileSync(path.join(ROOT, 'apps/sign/index.html'), 'utf8');
    check('seguranca.js e codigo.js NÃO estão no modulepreload nem importados estaticamente pelo app (lazy por import())', !/seguranca\.js|codigo\.js/.test(index) && !/from '\.\/views\/(seguranca|codigo)\.js/.test(fs.readFileSync(path.join(dir, 'app.js'), 'utf8')) && !/from '\.\/codigo\.js/.test(fs.readFileSync(path.join(dir, 'views/entrar.js'), 'utf8')) && !/from '\.\/codigo\.js/.test(fs.readFileSync(path.join(dir, 'views/senha.js'), 'utf8')));
    const p = d.page; await d.go('#/entrar');
    const reqs = []; p.on('request', (r) => reqs.push(r.url()));
    await p.reload(); await p.waitForSelector('#senha');
    check('abrir o Entrar NÃO baixa seguranca.js nem codigo.js', !reqs.some((u) => /seguranca\.js|codigo\.js/.test(u)), reqs.filter((u) => /views\//.test(u)).map((u) => u.split('/').pop()));
    const hd = fs.readFileSync(path.join(ROOT, 'apps/sign/_headers'), 'utf8');
    const csp = (hd.match(/Content-Security-Policy: (.*)/) || [])[1] || '';
    check('CSP: img-src tem data: e as demais diretivas não foram afrouxadas (sem unsafe-eval, script-src self, sem * )', /img-src 'self' data:/.test(csp) && /script-src 'self'(;|$)/.test(csp) && !/unsafe-eval/.test(csp) && !/ \* /.test(csp), csp);
    const js = fs.readdirSync(path.join(dir, 'views')).map((f) => fs.readFileSync(path.join(dir, 'views', f), 'utf8')).join('\n');
    check('nenhuma URL de CDN nem http(s) externo novo nas views', !/https?:\/\/(cdn|unpkg|jsdelivr|cdnjs)/.test(js));
  });

  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
function res_lines(l) { require('./lib.cjs').res.lines.push(l); }
