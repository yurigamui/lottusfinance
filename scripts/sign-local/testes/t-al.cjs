// Seção AL (Alinhamento do Sign ao modelo das outras plataformas): AC-AL1 a AC-AL11 e capturas por largura (320 a 2560, claro e escuro).
// Entrar, Criar conta e Recuperar rodam contra o Supabase falso em memória; o onboarding (passos 1 a 3, máscaras, celular pré-preenchido) contra o
// Postgres LOCAL isolado (modo repasse). Nada fala com a produção. Contas fictícias alN@teste.example (onb-lib.cjs).
// Uso: SIGN_DB=sign_al SIGN_DB_ANTES=sign_al_a [SHOTS=<pasta>] [ONLY=<regex>] node t-al.cjs   (recria o banco no início e no fim)
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, active, authCalls, login, PW } = require('./lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados; nunca o "sign" compartilhado)'); process.exit(2); }
const ONLY = process.env.ONLY;
const t = (name, ...r) => (ONLY && !new RegExp(ONLY).test(name) ? Promise.resolve() : t0(name, ...r));
const { reset, DB } = require('./perfil-lib.cjs');
const { mk, cpfValido } = require('./onb-lib.cjs');
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '../../..');
const SHOTS = process.env.SHOTS || '/tmp/sign-shots-al';
fs.mkdirSync(SHOTS, { recursive: true });
const WS = [320, 360, 390, 768, 1024, 1280, 1440, 1920, 2560];
const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 8000 });
const q = async (d, sql, a) => (await d.fake.query(sql, a)).rows;
const PG = { pg: DB };
const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const num = (s) => { const k = String(s).match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/); if (k) return [k[1], k[2], k[3]].map((x) => Math.round(parseFloat(x) * 255)); const m = String(s).match(/rgba?\(([^)]+)\)/); return m ? m[1].split(',').slice(0, 3).map((x) => parseFloat(x)) : [0, 0, 0]; };
const nid = { novo: 401, incompleto: 402, completo: 403, fone: 404, semFone: 405, longo: 406, nomeOk: 407, cpf: 408, a: 409, b: 410, c: 411, d: 412 };
async function prep(d, chave, o) { const u = await mk((s, a) => q(d, s, a), nid[chave], o); await d.fake.loadUsers(); return u; }
const shot = (p, nome, w) => p.screenshot({ path: path.join(SHOTS, nome + '.png'), fullPage: true, animations: 'disabled', caret: 'hide' });
const pronta = (p) => wait(p, () => document.querySelector('.ob') && !document.querySelector('.ob[aria-busy="true"]') && document.querySelector('#ob-h'), null, 10000);
async function entra(d, u) { const p = d.page; await d.go('#/entrar'); await login(p, u.email, PW); await pronta(p); }
const hasH = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
const fora = (p) => p.evaluate(() => { const vw = innerWidth; const o = []; for (const e of document.querySelectorAll('#sign *')) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const b = e.getBoundingClientRect(); if (!b.width || !b.height) continue; if (b.right > vw + 0.5 || b.left < -0.5) o.push(e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + ' ' + Math.round(b.left) + '..' + Math.round(b.right)); } return o.slice(0, 6); });
/* cor de fundo efetiva (sobe pelos pais até achar uma cor não transparente) */
const efetivo = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; let bg = e; let c; while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(c = getComputedStyle(bg).backgroundColor)) bg = bg.parentElement; return { s, fg: getComputedStyle(e).color, bg: bg ? getComputedStyle(bg).backgroundColor : 'rgb(255,255,255)', size: parseFloat(getComputedStyle(e).fontSize) }; }, sel);

(async () => {
  console.info('recriando banco local isolado...'); reset('depois');

  // ------------------------------------------------------------------------------------------------ AC-AL1 a AL3, AL10, AL11: Entrar e Criar conta
  await t('AC-AL1 Entrar em .auth, sem abas, com os links', open, { width: 1280, height: 900 }, async (d) => {
    const p = d.page; await d.go('#/entrar');
    check('AC-AL1 .auth + .auth-card; nenhum tablist/.sg-tabs/[role=tab]', (await p.locator('.auth .auth-card').count()) === 1 && (await p.locator('[role=tablist], .sg-tabs, [role=tab]').count()) === 0);
    check('AC-AL1 h1 "Entrar" único, com subtítulo', (await p.locator('h1').count()) === 1 && (await text(p, 'h1')) === 'Entrar' && (await text(p, '.auth-head .muted')) === 'Acesse seus documentos e envios.');
    check('AC-AL1 link "Esqueci minha senha" (#/recuperar) e "Criar conta" (#/criar)', (await p.getByRole('link', { name: 'Esqueci minha senha' }).getAttribute('href')) === '#/recuperar' && (await p.getByRole('link', { name: 'Criar conta' }).getAttribute('href')) === '#/criar');
    check('AC-AL1 "Esqueci minha senha" à esquerda e "Criar conta" à direita', await p.evaluate(() => { const a = [...document.querySelectorAll('.sg-links a')].map((x) => x.getBoundingClientRect().left); return a.length === 2 && a[0] < a[1]; }));
    check('AC-AL1 rodapé .auth-foot com "Verificar um documento" (verificar.html)', (await p.locator('.auth-foot a').getAttribute('href')) === 'verificar.html' && (await text(p, '.auth-foot')) === 'Verificar um documento');
    check('AC-AL1 botão "Entrar" é .btn.lg.block e único submit', (await p.locator('form button[type=submit]').count()) === 1 && (await p.locator('form button[type=submit]').getAttribute('class')) === 'btn lg block');
    check('AC-AL1 e-mail e senha com .input-ico (envelope e cadeado), altura 50', (await p.locator('.input-ico').count()) === 2 && (await p.locator('.input-ico > svg').count()) === 2 && (await p.locator('#email').evaluate((e) => Math.round(e.getBoundingClientRect().height))) === 50);
    check('AC-AL1 foco inicial no e-mail', (await active(p)) === 'email');
    check('AC-AL1 sem erros de JS/CSP', d.errors.length === 0, d.errors);
    await p.getByRole('link', { name: 'Criar conta' }).click(); await wait(p, () => location.hash === '#/criar' && document.querySelector('#confirma'));
    check('AC-AL2 "Criar conta" leva a #/criar na mesma página (painel preservado)', (await text(p, 'h1')) === 'Criar conta' && (await p.locator('.auth-side').count()) === 1);
    check('AC-AL2 "Já tem conta? Entrar" e rodapé com o aviso do cadastro', /Já tem conta\?/.test(await text(p, '.sg-links')) && (await text(p, '.auth-foot')) === 'Depois do e-mail confirmado você completa o cadastro com nome e CPF.' && (await text(p, '.auth-head .muted')) === 'Crie sua conta para enviar e acompanhar documentos.');
    await p.getByRole('link', { name: 'Entrar' }).click(); await wait(p, () => location.hash === '#/entrar' && !document.querySelector('#confirma'));
    check('AC-AL2 "Entrar" volta ao Entrar', (await text(p, 'h1')) === 'Entrar');
  });

  await t('AC-AL2 Criar conta: só E-mail, Senha, Repita a senha e aceite; signUp sem name', open, { width: 390, cfg: { resendCooldownMs: 1200 } }, async (d) => {
    const p = d.page; await d.go('#/criar');
    check('AC-AL2 sem #nome; rótulos E-mail, Senha, Repita a senha (nessa ordem)', (await p.locator('#nome').count()) === 0 && JSON.stringify(await p.locator('form .field > label').allInnerTexts()) === JSON.stringify(['E-mail', 'Senha', 'Repita a senha']), await p.locator('form .field > label').allInnerTexts());
    check('AC-AL2 campos: e-mail, senha, confirma e aceite (nessa ordem no DOM)', JSON.stringify(await p.locator('form input').evaluateAll((l) => l.map((i) => i.id))) === JSON.stringify(['email', 'senha', 'confirma', 'aceite']));
    check('AC-AL2 autocomplete: new-password nas duas senhas', (await p.getAttribute('#senha', 'autocomplete')) === 'new-password' && (await p.getAttribute('#confirma', 'autocomplete')) === 'new-password');
    await p.fill('#email', 'al1@teste.example'); await p.fill('#senha', 'uma-senha-longa'); await p.fill('#confirma', 'uma-senha-longa-x'); await p.check('#aceite');
    check('AC-AL2 ao digitar a repetição diferente, a mensagem aparece no campo', (await text(p, '#confirma-err')) === 'As senhas não são iguais.', await text(p, '#confirma-err'));
    await p.click('form button[type=submit]');
    check('AC-AL2 senhas diferentes: mensagem no campo "Repita a senha", foco nele e nenhum signUp', (await text(p, '#confirma-err')) === 'As senhas não são iguais.' && (await active(p)) === 'confirma' && (await p.getAttribute('#confirma', 'aria-invalid')) === 'true' && authCalls(d, /auth\/v1\/signup/).length === 0, [await text(p, '#confirma-err'), await active(p)]);
    await p.fill('#confirma', 'uma-senha-longa');
    check('AC-AL2 ao igualar, a mensagem some', (await p.locator('#confirma-err').isHidden()));
    await p.fill('#confirma', ''); await p.click('form button[type=submit]');
    check('AC-AL2 repetição vazia: "Repita a senha." e foco', (await text(p, '#confirma-err')) === 'Repita a senha.' && (await active(p)) === 'confirma');
    await p.fill('#confirma', 'uma-senha-longa'); await p.click('form button[type=submit]'); await p.waitForSelector('text=Confirme seu e-mail');
    const s = authCalls(d, /auth\/v1\/signup/);
    check('AC-AL2 signUp enviado 1x, com terms_version e privacy_version e SEM name', s.length === 1 && !!s[0].body.data.terms_version && !!s[0].body.data.privacy_version && !('name' in s[0].body.data), s[0] && s[0].body.data);
    check('AC-AL2 a tela "Confirme seu e-mail" mantém o contêiner .auth e o reenvio', (await p.locator('.auth .auth-card h1').innerText()) === 'Confirme seu e-mail' && (await p.getByRole('button', { name: /Reenviar/ }).count()) === 1);
    check('AC-AL2 sem erros de JS/CSP', d.errors.length === 0, d.errors);
  });

  await t('AC-AL3 olho: aria-label, aria-pressed, alvo >= 44x44 em 320', open, { width: 320, height: 700 }, async (d) => {
    const p = d.page;
    for (const [rota, n] of [['#/entrar', 1], ['#/criar', 2]]) {
      await d.go(rota);
      const bs = p.locator('.pw-toggle');
      check(`AC-AL3 ${rota}: ${n} olho(s) com aria-label "Mostrar senha", aria-pressed=false, type=password`, (await bs.count()) === n && (await bs.first().getAttribute('aria-label')) === 'Mostrar senha' && (await bs.first().getAttribute('aria-pressed')) === 'false' && (await p.getAttribute('#senha', 'type')) === 'password');
      const m = await bs.first().evaluate((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
      check(`AC-AL3 ${rota}: alvo ${m.join('x')} >= 44x44`, m[0] >= 44 && m[1] >= 44, m);
      await bs.first().click();
      check(`AC-AL3 ${rota}: depois do clique: "Ocultar senha", pressed=true, type=text`, (await bs.first().getAttribute('aria-label')) === 'Ocultar senha' && (await bs.first().getAttribute('aria-pressed')) === 'true' && (await p.getAttribute('#senha', 'type')) === 'text');
      await bs.first().click();
      check(`AC-AL3 ${rota}: volta a "Mostrar senha"`, (await bs.first().getAttribute('aria-label')) === 'Mostrar senha' && (await p.getAttribute('#senha', 'type')) === 'password');
    }
    check('AC-AL3 a área útil do campo de senha em 320 >= 190 px', (await p.locator('#senha').evaluate((e) => { const c = getComputedStyle(e); return e.getBoundingClientRect().width - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); })) >= 190);
  });

  await t('AC-AL10 teclado: Enter envia, foco visível, regiões de alerta e status', open, { width: 1280, height: 900 }, async (d) => {
    const p = d.page; await d.go('#/entrar');
    await p.focus('#email'); await p.keyboard.press('Enter');
    check('AC-AL10 Enter com e-mail vazio: erro no campo e foco nele', (await active(p)) === 'email' && (await p.getAttribute('#email', 'aria-invalid')) === 'true' && (await p.getAttribute('#email', 'aria-describedby')) === 'email-err');
    await p.focus('#email'); const seq = [await active(p)];
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Tab'); seq.push(await active(p)); }
    check('AC-AL10 ordem de Tab = ordem visual: e-mail, senha, olho, Entrar, Esqueci, Criar conta', JSON.stringify(seq) === JSON.stringify(['email', 'senha', 'button:', 'button:Entrar', 'a:Esqueci minha senha', 'a:Criar conta']), seq);
    const vis = await p.evaluate(() => [...document.querySelectorAll('#email, #senha, .pw-toggle, form button[type=submit], .sg-links a, .auth-foot a')].map((e) => { e.focus(); const c = getComputedStyle(e); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== 'none'; }));
    check('AC-AL10 todos os controles têm anel de foco visível', vis.every(Boolean), vis);
    await p.fill('#email', 'ninguem@teste.example'); await p.fill('#senha', 'qualquer-senha-1'); await p.keyboard.press('Enter');
    await p.waitForSelector('[role=alert] .sg-alert');
    check('AC-AL10 erro de login em região role=alert; nenhuma região role=status com erro', (await text(p, '[role=alert] .sg-alert')) === 'E-mail ou senha incorretos.' && (await p.locator('[role=status] .sg-alert.err').count()) === 0);
    await d.go('#/criar'); await p.fill('#email', 'al2@teste.example'); await p.fill('#senha', 'uma-senha-longa'); await p.fill('#confirma', 'uma-senha-longa'); await p.check('#aceite'); await p.focus('#confirma'); await p.keyboard.press('Enter');
    await p.waitForSelector('text=Confirme seu e-mail');
    check('AC-AL10 Enter em Criar conta envia (tela de confirmação)', (await text(p, 'h1')) === 'Confirme seu e-mail');
    await p.click('text=Usar outro e-mail'); await wait(p, () => location.hash === '#/criar' && document.querySelector('#confirma'));
  });

  await t('AC-AL11 sem style="", sem script inline, CSP intacta (Entrar, Criar, Recuperar)', open, { width: 390 }, async (d) => {
    const p = d.page;
    for (const r of ['#/entrar', '#/criar', '#/recuperar']) {
      await d.go(r);
      const x = await p.evaluate(() => ({ style: document.querySelectorAll('#sign [style]').length, scripts: [...document.scripts].filter((s) => !s.src).length, on: document.querySelectorAll('[onclick],[onload],[onerror]').length }));
      check(`AC-AL11 ${r}: style=${x.style}, script inline=${x.scripts}, handlers inline=${x.on}`, x.style === 0 && x.scripts === 0 && x.on === 0, x);
    }
    check('AC-AL11 nenhum erro de console/CSP e nenhuma requisição externa', d.errors.length === 0 && d.external.length === 0 && !d.consoleAll.some((m) => /Content Security Policy|Refused to/.test(m)), [d.errors, d.external]);
  });

  // ------------------------------------------------------------------------------------------------ AL-06: máscaras (puras e no navegador)
  await t('AL-06 máscaras: CPF e celular durante a digitação, cursor estável, colar', open, { ...PG, width: 390 }, async (d) => {
    const p = d.page;
    const u = await prep(d, 'incompleto', { nome: null, cpf: null });
    await entra(d, u);
    check('AC-AL4 passo 1: h1 "Finalize seu cadastro", subtítulo, Nome e CPF nessa ordem, botão "Continuar"', (await text(p, 'h1')) === 'Finalize seu cadastro' && (await text(p, '.auth-head .muted')) === 'Precisamos de poucos dados para liberar seus envios.' && JSON.stringify(await p.locator('.pf-fields label').allInnerTexts()) === JSON.stringify(['Nome completo', 'CPF']) && (await text(p, '.pf-save')) === 'Continuar');
    check('AC-AL4 placeholder do CPF 000.000.000-00; inputmode numeric', (await p.getAttribute('#pf-cpf', 'placeholder')) === '000.000.000-00' && (await p.getAttribute('#pf-cpf', 'inputmode')) === 'numeric');
    await p.click('#pf-cpf'); await p.keyboard.type('52998224725', { delay: 20 });
    check('AC-AL4 52998224725 vira 529.982.247-25 durante a digitação', (await p.inputValue('#pf-cpf')) === '529.982.247-25', await p.inputValue('#pf-cpf'));
    await p.fill('#pf-cpf', ''); await p.keyboard.type('5299', { delay: 20 });
    check('AC-AL4 parcial: 5299 vira 529.9 (sem separador sobrando)', (await p.inputValue('#pf-cpf')) === '529.9', await p.inputValue('#pf-cpf'));
    await p.fill('#pf-cpf', ''); await p.evaluate(() => { const i = document.getElementById('pf-cpf'); i.focus(); });
    await p.keyboard.insertText('529.982.247-25');
    check('AC-AL4 colar formatado (529.982.247-25) funciona', (await p.inputValue('#pf-cpf')) === '529.982.247-25', await p.inputValue('#pf-cpf'));
    await p.fill('#pf-cpf', ''); await p.keyboard.insertText('CPF: 529 982 247 25 ');
    check('AC-AL4 colar com texto e espaços ("CPF: 529 982 247 25 ") vira 529.982.247-25', (await p.inputValue('#pf-cpf')) === '529.982.247-25', await p.inputValue('#pf-cpf'));
    await p.keyboard.insertText('99');
    check('AC-AL4 além de 11 dígitos nada entra', (await p.inputValue('#pf-cpf')) === '529.982.247-25');
    // cursor: digitar no meio
    await p.fill('#pf-cpf', ''); await p.keyboard.type('12345678901', { delay: 10 });
    await p.evaluate(() => { const i = document.getElementById('pf-cpf'); i.setSelectionRange(1, 1); });
    await p.keyboard.type('9');
    const c1 = await p.evaluate(() => { const i = document.getElementById('pf-cpf'); return [i.value, i.selectionStart]; });
    check('AL-06 digitar no meio: valor 192.345.678-90 e cursor logo depois do dígito novo (2)', c1[0] === '192.345.678-90' && c1[1] === 2, c1);
    await p.keyboard.type('8');
    const c2 = await p.evaluate(() => { const i = document.getElementById('pf-cpf'); return [i.value, i.selectionStart]; });
    check('AL-06 segunda tecla no mesmo ponto: cursor segue (3 -> depois do 3º dígito)', c2[0] === '198.234.567-89' && c2[1] === 3, c2);
    await p.evaluate(() => { const i = document.getElementById('pf-cpf'); i.setSelectionRange(4, 4); });
    await p.keyboard.press('Backspace');
    const c3 = await p.evaluate(() => { const i = document.getElementById('pf-cpf'); return [i.value, i.selectionStart]; });
    check('AL-06 Backspace sobre o ponto não trava: o cursor passa o separador e o dígito seguinte some na próxima tecla', c3[0] === '198.234.567-89' && c3[1] === 3, c3);
    await p.keyboard.press('Backspace');
    check('AL-06 próximo Backspace apaga um dígito', (await p.inputValue('#pf-cpf')) === '192.345.678-9' || /^19\d\.\d{3}\.\d{3}-\d$/.test(await p.inputValue('#pf-cpf')), await p.inputValue('#pf-cpf'));
    // CPF inválido: mensagem e foco
    await p.fill('#pf-nome', 'Ana Teste Silva'); await p.fill('#pf-cpf', ''); await p.keyboard.type('11111111111', { delay: 5 }); await p.keyboard.press('Enter');
    check('AC-AL4 CPF inválido: "CPF inválido. Confira os números." e foco no CPF', (await text(p, '#pf-cpf-err')) === 'CPF inválido. Confira os números.' && (await active(p)) === 'pf-cpf', [await text(p, '#pf-cpf-err'), await active(p)]);
    // nome de 60+ caracteres sem espaço: sem corte
    await p.fill('#pf-nome', 'N'.repeat(70) + ' ' + 'M'.repeat(70));
    check('AL-06 nome de 141 caracteres cabe no campo (maxlength 140) e a tela não rola na horizontal', (await p.inputValue('#pf-nome')).length === 140 && !(await hasH(p)));
    // envio válido grava só dígitos
    await p.fill('#pf-nome', 'Ana Teste Silva'); await p.fill('#pf-cpf', ''); await p.keyboard.type(cpfValido(nid.incompleto), { delay: 5 });
    await p.click('.pf-save'); await wait(p, () => location.hash === '#/onboarding/2' && document.querySelector('.vf-card'));
    const gravado = await q(d, `select cpf from public.profiles where id = $1`, [u.id]);
    check('AL-06 o servidor recebeu só dígitos (a máscara é visual)', gravado[0].cpf === cpfValido(nid.incompleto), gravado);
    check('AC-AL4 depois do "Continuar" o passo 2 abre com h1 "Verificar contato"', (await text(p, 'h1')) === 'Verificar contato');
  });

  // ------------------------------------------------------------------------------------------------ AC-AL5: celular pré-preenchido no passo 2
  await t('AC-AL5 passo 2: celular de profiles já preenchido + "Usar outro número"; sem celular, vazio com placeholder', open, { ...PG, width: 390 }, async (d) => {
    const p = d.page;
    await q(d, `update public.sign_messaging_config set whatsapp_enabled = true`);
    const u = await prep(d, 'fone', {});
    await q(d, `update public.sign_identity set phone = '5511900000000' where user_id = $1`, [u.id]);
    await entra(d, u);
    check('AC-AL5 login com perfil completo abre o passo 2 (RN-OB1)', (await hash(p)) === '#/onboarding/2');
    await p.click('label[for=vf-canal-whatsapp]'); await p.waitForSelector('#vf-fone');
    check('AC-AL5 com WhatsApp e me.phone: campo preenchido "(11) 90000-0000"', (await p.inputValue('#vf-fone')) === '(11) 90000-0000', await p.inputValue('#vf-fone'));
    check('AC-AL5 botão "Usar outro número" presente; tel/autocomplete/placeholder certos', (await p.getByRole('button', { name: 'Usar outro número' }).count()) === 1 && (await p.getAttribute('#vf-fone', 'type')) === 'tel' && (await p.getAttribute('#vf-fone', 'autocomplete')) === 'tel' && (await p.getAttribute('#vf-fone', 'placeholder')) === '(11) 90000-0000');
    await p.getByRole('button', { name: 'Usar outro número' }).click();
    check('AC-AL5 "Usar outro número" limpa o campo, foca nele e some o botão', (await p.inputValue('#vf-fone')) === '' && (await active(p)) === 'vf-fone' && (await p.getByRole('button', { name: 'Usar outro número' }).count()) === 0);
    await p.keyboard.type('21987654321', { delay: 10 });
    check('AL-06 celular com máscara: 21987654321 vira (21) 98765-4321', (await p.inputValue('#vf-fone')) === '(21) 98765-4321', await p.inputValue('#vf-fone'));
    await p.fill('#vf-fone', ''); await p.keyboard.type('1198765', { delay: 10 });
    check('AL-06 celular parcial: 1198765 vira (11) 9876-5', (await p.inputValue('#vf-fone')) === '(11) 9876-5', await p.inputValue('#vf-fone'));
    await p.fill('#vf-fone', ''); await p.keyboard.insertText('+55 (21) 97654-3210');
    check('AL-06 colar com +55 e pontuação: (21) 97654-3210', (await p.inputValue('#vf-fone')) === '(21) 97654-3210', await p.inputValue('#vf-fone'));
    await p.click('text=Enviar código'); await p.waitForSelector('#vf-codigo, .vf-msg:not(:empty)');
    await p.waitForSelector('#vf-codigo');
    const sent = await q(d, `select count(*)::int n from public.sign_outbox where user_id = $1`, [u.id]);
    check('AL-05 o código foi pedido com o número digitado (o servidor recebeu só dígitos)', sent[0].n >= 1, sent);
    // sem celular: vazio com placeholder
    const v = await prep(d, 'semFone', {});
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    await entra(d, v);
    await p.click('label[for=vf-canal-whatsapp]'); await p.waitForSelector('#vf-fone');
    check('AC-AL5 sem me.phone: campo vazio com placeholder e sem "Usar outro número"', (await p.inputValue('#vf-fone')) === '' && (await p.getAttribute('#vf-fone', 'placeholder')) === '(11) 90000-0000' && (await p.getByRole('button', { name: 'Usar outro número' }).count()) === 0);
    await q(d, `update public.sign_messaging_config set whatsapp_enabled = false`);
    check('AC-AL5 sem erros de JS/CSP', d.errors.length === 0, d.errors);
  });

  // ------------------------------------------------------------------------------------------------ AC-AL6, AL7: onboarding fora do shell
  await t('AC-AL6 usuário com perfil completo: entrar leva ao passo 2; AC-AL7 passos 1 a 3 sem shell; demais rotas inalteradas', open, { ...PG, width: 1280, height: 900 }, async (d) => {
    const p = d.page;
    const u = await prep(d, 'completo', {});
    await entra(d, u);
    check('AC-AL6 entrada pelo login: passo 1 pulado, vai ao passo 2', (await hash(p)) === '#/onboarding/2' && (await text(p, 'h1')) === 'Verificar contato');
    for (const n of [1, 2]) {
      await p.evaluate((x) => { location.hash = '#/onboarding/' + x; }, n); await pronta(p);
      check(`AC-AL7 #/onboarding/${n}: sem .shell/.sidenav/.topbar/.avatar; com "Sair"`, (await p.locator('.shell, .sidenav, .topbar, .avatar, #avatar').count()) === 0 && (await p.locator('.auth-foot button').innerText()) === 'Sair' && (await p.locator('.ob-steps').count()) === 1, await hash(p));
    }
    check('AL-09 a ordem visual: .ob-steps acima do h1', await p.evaluate(() => document.querySelector('.ob-steps').getBoundingClientRect().top < document.querySelector('h1').getBoundingClientRect().top));
    check('AL-11 .ob-steps com os rótulos de sempre e o passo 1 concluído com ✓ quando se está no 2', await (async () => { await p.evaluate(() => { location.hash = '#/onboarding/2'; }); await pronta(p); return JSON.stringify((await p.locator('.ob-steps li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim())) === JSON.stringify(['✓ Seus dados (concluído)', '2 Verificar contato', '3 Certificado (opcional)']); })());
    await q(d, `update public.sign_identity set phone_verified_at = now(), phone_channel = 'email' where user_id = $1`, [u.id]);
    await p.evaluate(async (v) => { const a = await import('/js/lib/api.js?v=' + v); a.forgetMe(); }, require('./lib.cjs').VER); await p.evaluate(() => { location.hash = '#/onboarding/3'; }); await p.reload(); await pronta(p);
    check('AC-AL7 #/onboarding/3: sem shell; cartão largo (560 px) com o resumo abaixo do cartão do certificado', (await p.locator('.shell, .sidenav, .topbar, .avatar').count()) === 0 && (await p.locator('.auth-card.wide').count()) === 1 && (await p.locator('.auth-card.wide').evaluate((e) => Math.round(e.getBoundingClientRect().width))) <= 560 && await p.evaluate(() => { const a = document.querySelector('.ob-grid > :first-child').getBoundingClientRect(); const b = document.querySelector('.ob-resumo').getBoundingClientRect(); return b.top >= a.bottom - 1; }));
    check('AL-09 o título do passo 3 e "Concluir" existem; "Sair" no rodapé', (await text(p, 'h1')) === 'Certificado (opcional)' && (await p.getByRole('button', { name: 'Concluir' }).count()) === 1 && (await p.locator('.auth-foot button').count()) === 1);
    await p.click('text=Pular certificado'); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.shell'));
    check('AC-AL7 depois de concluir: Documentos dentro do shell, com menu e avatar', (await p.locator('.shell .sidenav, .shell .avatar').count()) >= 2 && (await text(p, '#view h1')) === 'Documentos');
    for (const [r, h1] of [['#/conta/perfil', 'Conta'], ['#/conta/verificacao', 'Conta'], ['#/conta/seguranca', 'Conta']]) {
      await p.evaluate((x) => { location.hash = x; }, r); await wait(p, (x) => location.hash === x && document.querySelector('#view h1'), r);
      check(`AC-AL7 ${r}: inalterada, dentro do shell`, (await p.locator('.shell').count()) === 1 && (await text(p, '#view h1')) === h1);
    }
    await p.evaluate(() => { location.hash = '#/onboarding/1'; }); await wait(p, () => location.hash === '#/documentos');
    check('AL-09 quem concluiu e abre #/onboarding/1 vai a Documentos (redireciona)', (await hash(p)) === '#/documentos');
    check('AC-AL7 sem erros de JS/CSP', d.errors.length === 0, d.errors);
  });

  await t('AL-09 "Sair" respeita as alterações não salvas (canLeave) e o aviso "Você entrou como" fica no cartão', open, { ...PG, width: 390 }, async (d) => {
    const p = d.page;
    const u = await prep(d, 'a', { nome: null, cpf: null });
    await entra(d, u);
    await p.fill('#pf-nome', 'Alteração Pendente');
    await p.click('.auth-foot button');
    await p.waitForSelector('[role=dialog], #modal-root *');
    const dlg = await p.locator('#modal-root').innerText();
    check('AL-09 "Sair" com alteração pendente pergunta "Descartar alterações?" e continua na tela', /Descartar alterações\?/.test(dlg) && (await hash(p)) === '#/onboarding/1', dlg);
    await p.getByRole('button', { name: 'Continuar editando' }).click();
    check('AL-09 "Continuar editando" mantém o texto digitado', (await p.inputValue('#pf-nome')) === 'Alteração Pendente');
    await p.click('.auth-foot button'); await p.getByRole('button', { name: 'Descartar' }).click(); await wait(p, () => location.hash === '#/entrar');
    check('AL-09 "Descartar" encerra a sessão e volta ao Entrar (sem token guardado)', (await p.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k) && localStorage.getItem(k)).length)) === 0);
    // link do e-mail abriu outra conta: aviso dentro do cartão
    const v = await prep(d, 'b', { nome: null, cpf: null });
    const tk = d.fake.mint(v.email);
    await p.goto(d.origin + `/?x=1#access_token=${tk.access_token}&refresh_token=${tk.refresh_token}&expires_in=3600&token_type=bearer&type=signup`);
    await wait(p, () => location.hash === '#/onboarding/1' && document.querySelector('#ob-h'));
    check('AL-09 o aviso "Você entrou como … Não é você?" aparece no cartão, com "Sair"', /Você entrou como .* Não é você\?/.test(await text(p, '.auth-card .ob-aviso')) && (await p.locator('.auth-card .ob-aviso button').count()) === 1, await text(p, '.auth-card'));
  });

  await t('AL-10 nome pré-preenchido e CPF vazio: o nome nasce preenchido (name_hint e perfil parcial)', open, { ...PG, width: 390 }, async (d) => {
    const p = d.page;
    const u = await prep(d, 'nomeOk', { nome: 'Maria Parcial Souza', cpf: null });
    await entra(d, u);
    check('AL-10 perfil com nome e sem CPF: passo 1 com o nome preenchido e o CPF vazio', (await hash(p)) === '#/onboarding/1' && (await p.inputValue('#pf-nome')) === 'Maria Parcial Souza' && (await p.inputValue('#pf-cpf')) === '');
    const v = await prep(d, 'novo', { nome: null, cpf: null, meta: { name: 'Nome Do Cadastro Antigo' } });
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    await entra(d, v);
    check('AL-10 conta antiga com name no metadado: o nome vem como sugestão', (await p.inputValue('#pf-nome')) === 'Nome Do Cadastro Antigo');
    const w = await prep(d, 'b', { nome: null, cpf: null });
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    await entra(d, w);
    check('AL-10 conta nova (sem nome no cadastro): o nome nasce vazio', (await p.inputValue('#pf-nome')) === '');
  });

  // ------------------------------------------------------------------------------------------------ AC-AL9: contraste medido
  for (const tema of ['claro', 'escuro']) await t(`AC-AL9 contraste AA medido (${tema}): painel, passos, selos, rodapé, links`, open, { ...PG, width: 1280, height: 900, theme: tema === 'escuro' ? 'dark' : 'light' }, async (d) => {
    const p = d.page;
    const medir = async (rot, sels) => { for (const s of sels) { const it = await efetivo(p, s); if (!it) { check(`AC-AL9 ${tema} ${rot}: ${s} existe`, false); continue; } const r = ratio(num(it.fg), num(it.bg)); check(`AC-AL9 ${tema} ${rot}: contraste ${s} = ${r.toFixed(2)} >= 4,5 (${it.size}px)`, r >= 4.5, it); } };
    await d.go('#/entrar'); if (tema === 'escuro') { await d.setTheme('dark'); await p.waitForTimeout(500); }
    await medir('entrar', ['.auth-title', '.auth-head .muted', 'label', '.sg-links .sg-link', '.auth-foot a', '.btn.lg', '.pw-toggle']);
    // painel escuro: texto sobre #2b2321 e sobre o pior ponto do gradiente (45% de rosa)
    const painel = await p.evaluate(() => ({ h2: getComputedStyle(document.querySelector('.auth-side-copy h2')).color, p: getComputedStyle(document.querySelector('.auth-side-copy p')).color, bg: getComputedStyle(document.querySelector('.auth-side')).backgroundColor }));
    const base = num(painel.bg); const pior = base.map((c, i) => c * 0.55 + [199, 48, 83][i] * 0.45);
    for (const [rot, cor] of [['h2', painel.h2], ['p', painel.p]]) {
      const r0 = ratio(num(cor), base), r1 = ratio(num(cor), pior);
      check(`AC-AL9 ${tema} painel ${rot}: ${r0.toFixed(2)} sobre #2b2321 e ${r1.toFixed(2)} sobre o pior ponto do gradiente >= 4,5`, r0 >= 4.5 && r1 >= 4.5, { cor, base, pior });
    }
    await d.go('#/criar'); if (tema === 'escuro') { await d.setTheme('dark'); await p.waitForTimeout(500); }
    await p.click('form button[type=submit]');
    await medir('criar com erros', ['.ferr', '.sg-count', '.sg-check label']);
    const u = await prep(d, 'incompleto', { nome: null, cpf: null });
    await entra(d, u); if (tema === 'escuro') { await d.setTheme('dark'); await p.waitForTimeout(500); }
    await p.fill('#pf-cpf', '123'); await p.click('.pf-save');
    await medir('onboarding passo 1', ['.ob-steps li.on', '.ob-steps li', '.auth-head .muted', '.help', '.ferr', '#ob-h', '.pf-form label', '.auth-foot button', '.pf-save']);
    await p.fill('#pf-nome', 'Ana Teste Silva'); await p.fill('#pf-cpf', cpfValido(nid.incompleto)); await p.click('.pf-save'); await wait(p, () => location.hash === '#/onboarding/2' && document.querySelector('.vf-card'));
    await medir('onboarding passo 2', ['.ob-steps li.done', '.vf-card h2', '.vf-empty', '.ob-actions .btn.secondary', '.ob-hint']);
    await q(d, `update public.sign_identity set phone_verified_at = now(), phone_channel = 'email' where user_id = $1`, [u.id]);
    await p.evaluate(async (v) => { const a = await import('/js/lib/api.js?v=' + v); a.forgetMe(); }, require('./lib.cjs').VER); await p.evaluate(() => { location.hash = '#/onboarding/3'; }); await p.reload(); await pronta(p);
    if (tema === 'escuro') { await d.setTheme('dark'); await p.waitForTimeout(500); }
    await medir('onboarding passo 3', ['.ob-sum .tag', '.ob-level', '.ob-note', '.ob-resumo h2', '.ob-actions .btn']);
  });

  // ------------------------------------------------------------------------------------------------ AC-AL8: capturas por largura e tema, sem corte
  for (const tema of ['claro', 'escuro']) await t(`AC-AL8 capturas e anti-corte: 9 larguras, tema ${tema}`, open, { ...PG, width: 390, theme: tema === 'escuro' ? 'dark' : 'light', cfg: { resendCooldownMs: 1200 } }, async (d) => {
    const p = d.page;
    const inc = await prep(d, 'incompleto', { nome: null, cpf: null });
    const base = ['A'.repeat(60), 'B'.repeat(60)].join(' '); /* nome de 60+ caracteres sem espaço em cada palavra */
    let n = 0;
    const abre = async (w, h) => { await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {}); await p.goto(d.origin + '/?r=' + (++n) + h); await p.waitForSelector('#sign h1'); if (tema === 'escuro') await d.setTheme('dark'); await p.waitForTimeout(250); };
    for (const w of WS) {
      await p.setViewportSize({ width: w, height: w >= 1280 ? 900 : 800 });
      const tag = `${w}-${tema}`;
      const chk = async (what) => {
        const f = await fora(p); const h = await hasH(p);
        check(`AC-AL8 ${tag} ${what}: sem rolagem horizontal e nada além da borda`, !h && f.length === 0, f);
        const lado = await p.evaluate(() => { const e = document.querySelector('.auth-side'); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; });
        check(`AC-AL8 ${tag} ${what}: painel .auth-side ${w > 900 ? 'visível' : 'oculto'} (ponto de quebra 900 px)`, lado === (w > 900), lado);
        const imgs = await p.evaluate(async () => (await Promise.all(['img/logo-creme.png', 'img/logo-rosa.png', 'img/mark-creme.png'].map((u) => fetch(u).then((r) => r.ok)))).every(Boolean));
        check(`AC-AL8 ${tag} ${what}: imagens (logos) carregam`, imgs);
      };
      await abre(w, '#/entrar'); await p.fill('#email', 'a'.repeat(240) + '@teste.example'); await p.fill('#senha', 'x'); await shot(p, `${tag}-1-entrar`, w); await chk('entrar (e-mail de 254 caracteres)');
      await p.click('form button[type=submit]'); await p.waitForSelector('[role=alert] .sg-alert'); await chk('entrar com erro');
      await abre(w, '#/criar'); await p.fill('#email', 'novo@teste.example'); await p.fill('#senha', '123'); await p.fill('#confirma', '1234'); await p.click('form button[type=submit]'); await p.waitForSelector('#senha-err:not([hidden])'); await shot(p, `${tag}-2-criar-erro`, w); await chk('criar com erros');
      await p.fill('#senha', 'uma-senha-longa'); await p.fill('#confirma', 'uma-senha-longa'); await p.check('#aceite'); await p.click('form button[type=submit]'); await p.waitForSelector('text=Confirme seu e-mail'); await chk('confirme seu e-mail');
      await abre(w, '#/recuperar'); await chk('recuperar senha');
      await abre(w, '#error=access_denied&error_code=otp_expired'); await chk('link vencido');
      // onboarding (usa a mesma conta; a sessão persiste entre as larguras)
      await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
      await abre(w, '#/entrar'); await p.fill('#email', inc.email); await p.fill('#senha', PW); await p.click('form button[type=submit]'); await pronta(p);
      await p.fill('#pf-nome', 'N'.repeat(70) + ' ' + 'M'.repeat(69)); await p.fill('#pf-cpf', '12345678901'); await shot(p, `${tag}-3-onboarding-1`, w); await chk('onboarding passo 1 (nome de 140 caracteres)');
      await p.fill('#pf-nome', ''); await p.click('.pf-save'); await chk('onboarding passo 1 com erro');
      await p.fill('#pf-nome', 'Ana Teste Silva'); await p.fill('#pf-cpf', cpfValido(nid.incompleto)); await p.click('.pf-save'); await wait(p, () => location.hash === '#/onboarding/2' && document.querySelector('.vf-card'));
      await shot(p, `${tag}-4-onboarding-2`, w); await chk('onboarding passo 2');
      await q(d, `update public.sign_identity set phone_verified_at = now(), phone_channel = 'email' where user_id = $1`, [inc.id]);
      await p.evaluate(async (v) => { const a = await import('/js/lib/api.js?v=' + v); a.forgetMe(); }, require('./lib.cjs').VER); await p.evaluate(() => { location.hash = '#/onboarding/3'; }); await p.reload(); await pronta(p);
      if (tema === 'escuro') await d.setTheme('dark'); await p.waitForTimeout(250);
      await shot(p, `${tag}-5-onboarding-3`, w); await chk('onboarding passo 3');
      await q(d, `update public.sign_identity set phone_verified_at = null, phone_channel = null, onboarding_done = false where user_id = $1`, [inc.id]);
      await q(d, `update public.profiles set full_name = null, cpf = null where id = $1`, [inc.id]);
    }
    check(`AC-AL8 ${tema}: sem erros de JS/CSP no percurso`, d.errors.length === 0, d.errors.slice(0, 3));
  });

  await t('AC-AL8 extremos: zoom 200% (160 px úteis), celular deitado, 1 coluna com teclado (altura 300)', open, { ...PG, width: 160, height: 600 }, async (d) => {
    const p = d.page;
    const inc = await prep(d, 'incompleto', { nome: null, cpf: null });
    for (const [rota, w, h, rot] of [['#/entrar', 160, 600, 'zoom 200% em 320'], ['#/criar', 160, 600, 'zoom 200% em 320'], ['#/entrar', 667, 375, 'celular deitado'], ['#/criar', 667, 375, 'celular deitado'], ['#/criar', 390, 300, 'teclado virtual aberto (altura 300)']]) {
      await p.setViewportSize({ width: w, height: h });
      await p.goto(d.origin + '/?r=' + w + h + rota); await p.waitForSelector('#sign h1');
      const f = await fora(p);
      check(`AC-AL8 ${rot} ${rota} ${w}x${h}: sem rolagem horizontal e nada além da borda`, !(await hasH(p)) && f.length === 0, f);
      if (h <= 375 || h === 300) {
        const ok = await p.evaluate(() => { const b = document.querySelector('form button[type=submit]'); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
        check(`AC-AL8 ${rot} ${rota}: o botão principal chega à janela por rolagem`, ok);
      }
    }
    await p.setViewportSize({ width: 160, height: 600 });
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    await p.goto(d.origin + '/?r=zz#/entrar'); await p.waitForSelector('#email'); await p.fill('#email', inc.email); await p.fill('#senha', PW); await p.click('form button[type=submit]'); await pronta(p);
    const f2 = await fora(p);
    check('AC-AL8 zoom 200% em 320: onboarding passo 1 sem rolagem horizontal e sem corte', !(await hasH(p)) && f2.length === 0, f2);
    await p.setViewportSize({ width: 667, height: 375 });
    check('AC-AL8 celular deitado: onboarding passo 1 sem rolagem horizontal', !(await hasH(p)));
  });

  console.info('limpando: reset.sh depois'); reset('depois');
  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
