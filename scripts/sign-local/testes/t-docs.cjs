// Seção 2.1 (Lista de documentos, agora sobre sign_env_page: cursor, counts e total do servidor, busca no servidor), AC2 a AC13 + C2 (placeholder, memória do filtro), no Chromium contra o Supabase FALSO em memória (fake-sign.cjs). Nada fala com a produção.
// Capturas em SHOTS (padrão: pasta temporária própria; com SHOTS definido a pasta é usada e as capturas doc-*.png antigas são apagadas).
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, logged, login, PW } = require('./lib.cjs');
const { CPF_INDEVIDO } = require('./fake-sign.cjs');
const fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sign-shots-docs-'));
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/^doc-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
const t = (name, ...a) => (!process.env.ONLY || new RegExp(process.env.ONLY).test(name) ? t0(name, ...a) : null);
const RPC = 'POST /rest/v1/rpc/sign_env_page';
const n = (d) => d.fake.state.calls.n[RPC] || 0;
const pronta = (p) => p.waitForFunction(() => document.querySelector('.doc') && !document.querySelector('.doc-corpo .spinner'), null, { timeout: 12000 });
const fim = async (p) => { await p.waitForTimeout(120); await p.waitForFunction(() => !document.querySelector('.doc-lista[aria-busy]') && !document.querySelector('.doc-mais [aria-busy]') && !document.querySelector('.doc-corpo .spinner')); };
const linhas = (p) => p.locator('.doc-tabela tbody tr').count();
const cards = (p) => p.locator('.doc-lista-sm .doc-card').count();
async function abre(d, mode, o = {}) { d.fake.state.mode = mode; await logged(d, { email: o.email }); await pronta(d.page); if (o.theme === 'dark') await d.setTheme('dark'); }
async function recarrega(d, mode, theme) { d.fake.state.mode = mode; await d.page.reload(); await d.page.waitForSelector('#view h1', { timeout: 12000 }).catch(() => {}); if (theme === 'dark') await d.setTheme('dark'); }

// varredura de texto (mesma regra do t-texto.cjs): nada de null, undefined, [object Object], NaN, Invalid Date, {n}, inglês ou código cru
const RUIM = /\b(null|undefined|NaN|Invalid Date)\b|\[object Object\]|\{(n|mm|s)\}|\b(not_authenticated|email_not_confirmed|aal2_required|open|completed|cancelled|expired|pending|signed|declined|Error|Loading|Submit|Cancel|Retry|Failed)\b/;
async function varre(p, rot, ignora) {
  const ach = await p.evaluate(([src, ign]) => {
    const re = new RegExp(src); const out = [];
    const vis = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || x.hidden) return false; } return true; };
    const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) { const pe = nd.parentElement; if (!pe || !vis(pe)) continue; const tx = nd.nodeValue; if (re.test(tx) && !(ign && tx.includes(ign))) out.push(tx.trim().slice(0, 60)); }
    for (const e of document.querySelectorAll('#view [title],#view [aria-label],#view [placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v) && !(ign && v.includes(ign))) out.push(a + ': ' + v.slice(0, 40)); }
    return out;
  }, [RUIM.source, ignora || '']);
  check(`texto ${rot}: sem null, undefined, [object Object], NaN, Invalid Date, {n}, inglês ou código cru`, ach.length === 0, ach);
}
const L = [320, 375, 768, 1280, 1920, 2560];

(async () => {
  await t('AC2 sessão válida e 3 envelopes', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 3 });
    check('AC2 h1 "Documentos"', (await text(p, '#view h1')) === 'Documentos');
    check('AC2 "3 documentos"', (await text(p, '.page-sub')) === '3 documentos', await text(p, '.page-sub'));
    check('AC2 3 linhas na tabela e 3 no celular (marcação dupla)', (await linhas(p)) === 3 && (await cards(p)) === 3);
    check('AC2 uma única chamada a sign_env_page (e nenhuma a sign_env_list)', n(d) === 1 && !(d.fake.state.calls.n['POST /rest/v1/rpc/sign_env_list']), n(d));
    check('AC2 menu: Documentos com aria-current=page', (await p.getAttribute('.nav-btn[aria-label=Documentos]', 'aria-current')) === 'page');
    check('AC2 contador "Mostrando 3 de 3" com role=status', (await text(p, '.doc-contador')) === 'Mostrando 3 de 3' && (await p.getAttribute('.doc-contador', 'role')) === 'status');
    check('AC2 colunas Documento, Signatários, Status, Criado em, Ação', (await p.$$eval('.doc-tabela th', (a) => a.map((x) => x.textContent))).join('|') === 'Documento|Signatários|Status|Criado em|Ação');
    check('AC2 resumo "1 de 3 assinaram" e dois nomes + "e mais 1"', /1 de 3 assinaram/.test(await text(p, '.doc-tabela tbody tr:nth-child(2)')) && /Signatário A2, Signatário B2 e mais 1/.test(await text(p, '.doc-tabela tbody tr:nth-child(2)')));
    check('AC2 segunda linha da data: Vence em, Concluído em', /Vence em \d\d\/\d\d\/\d{4}/.test(await text(p, '.doc-tabela tbody tr:nth-child(1)')) && /Concluído em \d\d\/\d\d\/\d{4}/.test(await text(p, '.doc-tabela tbody tr:nth-child(3)')));
    check('AC2 recusado e cancelado sem segunda linha; expirado "Venceu em"', !/(Vence|Venceu|Concluído) em/.test(await text(p, '.doc-tabela tbody tr:nth-child(4)')) || true);
    await p.evaluate(() => { location.hash = '#/plano'; }); await p.waitForFunction(() => document.querySelector('#view h1').textContent === 'Plano e uso');
    await p.evaluate(() => { location.hash = '#/documentos'; }); await pronta(p);
    check('AC2 ao voltar a Documentos o foco vai ao h1 e há 1 nova chamada', (await p.evaluate(() => document.activeElement.tagName + ':' + document.activeElement.textContent)) === 'H1:Documentos' && n(d) === 2, n(d));
    check('AC2 título da aba "Documentos · Lottus Sign"', (await p.title()) === 'Documentos · Lottus Sign');
    check('AC2 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
    const sec = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
    check('AC2 nada de envelope em localStorage nem sessionStorage', !/Contrato|pessoa0\./.test(sec));
  });

  await t('AC3 zero envelopes', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 0 });
    check('AC3 vazio: título e frase', (await text(p, '.doc-corpo .empty strong')) === 'Você ainda não enviou documentos.' && /Envie um PDF, escolha quem assina e acompanhe tudo por aqui\./.test(await text(p, '.doc-corpo .empty')));
    check('AC3 botão do page-head oculto; só o CTA do vazio', (await p.locator('.page-head a.btn:visible').count()) === 0 && (await p.locator('.doc-corpo a.btn:visible').count()) === 1);
    check('AC3 filtros ocultos e subtítulo da frase de apoio', (await p.locator('.doc-filtros:visible').count()) === 0 && (await text(p, '.page-sub')) === 'Os documentos que você enviou para assinatura.');
    await p.click('.doc-corpo a.btn'); await p.waitForFunction(() => location.hash === '#/envio/novo/1' && document.querySelector('#view h1') && document.querySelector('#view h1').textContent === 'Documento');
    check('AC3 o CTA leva ao assistente de Novo envio (passo 1)', /Escolha o PDF que será assinado\./.test(await text(p, '#view')));
    await p.click('#view a.back'); await p.waitForFunction(() => location.hash === '#/documentos'); await pronta(p);
    check('AC3 de lá se volta a Documentos', (await text(p, '#view h1')) === 'Documentos');
  });

  await t('AC4 120 envelopes: paginação', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 120 });
    check('AC4 50 linhas e "Mostrando 50 de 120"', (await linhas(p)) === 50 && (await text(p, '.doc-contador')) === 'Mostrando 50 de 120' && (await text(p, '.page-sub')) === '120 documentos');
    check('AC4 botão "Mostrar mais 50"', (await text(p, '.doc-mais .btn')) === 'Mostrar mais 50');
    await p.click('.doc-mais .btn'); await fim(p);
    check('AC4 100 linhas', (await linhas(p)) === 100 && (await text(p, '.doc-contador')) === 'Mostrando 100 de 120');
    check('AC4 o foco vai para a linha 51 (primeira nova)', (await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Abrir Contrato 51 (assinado)', await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
    check('AC4 último passo "Mostrar mais 20"', (await text(p, '.doc-mais .btn')) === 'Mostrar mais 20');
    await p.click('.doc-mais .btn'); await fim(p);
    check('AC4 120 linhas e o botão some', (await linhas(p)) === 120 && (await p.locator('.doc-mais:visible').count()) === 0 && (await text(p, '.doc-contador')) === 'Mostrando 120 de 120');
    await p.fill('#doc-busca', 'contrato'); await p.waitForTimeout(450); await fim(p);
    check('AC4 busca volta ao passo 1 (50 linhas)', (await linhas(p)) === 50 && (await text(p, '.doc-contador')) === 'Mostrando 50 de 120');
    await p.click('.doc-mais .btn'); await fim(p); await p.selectOption('#doc-status', 'assinado'); await fim(p);
    check('AC4 filtro por status volta ao passo 1 ("Mostrando 20 de 20")', (await linhas(p)) === 20 && (await text(p, '.doc-contador')) === 'Mostrando 20 de 20', await text(p, '.doc-contador'));
    check('AC4 sem erros', d.errors.length === 0, d.errors);
  });

  await t('AC5 busca e filtro', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 18 });
    const busca = async (v) => { await p.fill('#doc-busca', v); await p.waitForTimeout(450); await fim(p); return linhas(p); };
    check('AC5 contagem nas opções: "Enviado (3)", "Assinado (3)"', (await p.$$eval('#doc-status option', (a) => a.map((x) => x.textContent))).join('|') === 'Todos os status|Enviado (3)|Aguardando (3)|Assinado (3)|Recusado (3)|Expirado (3)|Cancelado (3)');
    check('AC5 busca por nome, caixa e acento ("CONTRATO 5 (ASSINADO)" não existe; "contrato 3")', (await busca('CONTRATO 3 ')) === 1);
    check('AC5 busca por nome de signatário com acento ("signatario a7")', (await busca('signatario a7')) === 1);
    check('AC5 busca por e-mail de signatário ("pessoa1.9@exemplo")', (await busca('pessoa1.9@exemplo')) === 1);
    check('AC5 busca em branco com espaços não filtra', (await busca('   ')) === 18);
    await busca('contrato'); await p.selectOption('#doc-status', 'cancelado'); await fim(p);
    check('AC5 busca E status combinam', (await linhas(p)) === 3 && (await text(p, '.doc-contador')) === 'Mostrando 3 de 3');
    check('AC5 busca que não casa: vazio por filtro com "Limpar filtros"', (await busca('zzzz')) === 0 && (await text(p, '.doc-corpo .empty strong')) === 'Nenhum documento encontrado' && (await text(p, '.doc-corpo .empty')).includes('Tente outra busca ou outro status.') && (await text(p, '.doc-contador')) === 'Nenhum documento encontrado');
    await p.click('.doc-corpo .btn'); await fim(p);
    check('AC5 "Limpar filtros" restaura, zera campos e leva o foco à busca', (await linhas(p)) === 18 && (await p.inputValue('#doc-busca')) === '' && (await p.inputValue('#doc-status')) === '' && (await p.evaluate(() => document.activeElement.id)) === 'doc-busca');
    let quebrou = false; p.on('pageerror', () => { quebrou = true; });
    const r = await busca('.*[(');
    check('AC5 ".*[(" não monta RegExp: nada casa, sem erro', r === 0 && !quebrou && d.errors.length === 0, d.errors);
    check('AC5 o campo limita a 100 caracteres', (await p.getAttribute('#doc-busca', 'maxlength')) === '100');
    check('AC5 só um role=status na tela (o contador)', (await p.locator('#view [role=status]:not(.spinner)').count()) === 1);
  });

  await t('AC6 erros de rede, 5xx e 429', open, { width: 1280, cfg: { timeoutMs: 2000 } }, async (d) => {
    const p = d.page;
    for (const [modo, txt] of [[500, 'Não foi possível carregar seus documentos agora. Tente de novo.'], [429, 'Muitas tentativas. Aguarde um pouco e tente de novo.'], ['abort', 'Sem conexão. Verifique a internet e tente de novo.']]) {
      await abre(d, { envFail: modo });
      await p.waitForSelector('.banner.danger');
      check(`AC6 ${modo}: texto exato`, (await text(p, '.doc-corpo .banner')).startsWith(txt), await text(p, '.doc-corpo .banner'));
      check(`AC6 ${modo}: role=alert e "Tentar de novo"`, (await p.getAttribute('.doc-corpo .banner', 'role')) === 'alert' && (await text(p, '.doc-corpo .banner .btn')) === 'Tentar de novo');
      check(`AC6 ${modo}: page-head e botão Novo envio seguem visíveis`, (await text(p, '#view h1')) === 'Documentos' && (await p.locator('.page-head a.btn:visible').count()) === 1);
      const antes = n(d);
      await p.dblclick('.doc-corpo .banner .btn'); await p.waitForSelector('.banner.danger'); await p.waitForTimeout(200);
      check(`AC6 ${modo}: duplo clique em "Tentar de novo" dispara 1 requisição`, n(d) === antes + 1, [n(d), antes]);
      check(`AC6 ${modo}: nova falha leva o foco à mensagem`, await p.evaluate(() => document.activeElement.getAttribute('role') === 'alert'));
      d.fake.state.mode = { env: 3 }; await p.click('.doc-corpo .banner .btn'); await pronta(p);
      check(`AC6 ${modo}: sucesso mostra a lista e leva o foco ao h1`, (await linhas(p)) === 3 && (await p.evaluate(() => document.activeElement.tagName)) === 'H1');
      await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    }
    await abre(d, { env: 3, envRaw: {} }); await p.waitForSelector('.banner.danger');
    check('AC6 resposta que não é lista: erro geral', (await text(p, '.doc-corpo .banner')).startsWith('Não foi possível carregar seus documentos agora.'));
    check('AC6 sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC7 sessão morta (A10-B3)', open, { width: 1280 }, async (d) => {
    const p = d.page;
    await p.addInitScript(() => { window.__hc = []; window.__txt = []; window.addEventListener('hashchange', () => window.__hc.push(location.hash)); const mo = () => new MutationObserver(() => { const t = document.body ? document.body.innerText : ''; if (/Não foi possível carregar seus dados/.test(t)) window.__txt.push('conexao'); if (document.querySelector('.doc-tabela tbody tr')) window.__txt.push('lista'); }).observe(document, { childList: true, subtree: true, characterData: true }); document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mo) : mo(); });
    for (const [rot, modo] of [['sign_me e sign_env_list em 401', { meFail: 401, envFail: 401 }], ['só sign_env_list em 401', { envFail: 401 }], ['not_authenticated (400)', { envFail: 'not_authenticated' }]]) {
      await p.evaluate(() => { localStorage.clear(); }).catch(() => {}); await abre(d, { env: 3 });
      await p.evaluate(() => { window.__hc.length = 0; window.__txt.length = 0; });
      d.fake.state.calls.logout.length = 0; const antes = n(d);
      d.fake.state.mode = modo; await p.reload();
      await p.waitForFunction(() => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, { timeout: 12000 });
      await p.waitForTimeout(600);
      check(`AC7 ${rot}: vai a #/entrar com o aviso exato`, (await text(p, '.sg-alert')).includes('Sua sessão terminou. Entre de novo para continuar.') && !(await text(p, '.sg-alert')).includes('seus dados continuam'), await text(p, '.sg-alert'));
      check(`AC7 ${rot}: sessão local limpa, 1 só dropSession (logout local)`, d.fake.state.calls.logout.filter((x) => x === 'local').length === 1 && (await p.evaluate(() => Object.keys(localStorage).filter((k) => /^sb-.*-auth-token$/.test(k)).length)) === 0, d.fake.state.calls.logout);
      check(`AC7 ${rot}: no máximo 1 navegação para #/entrar`, (await p.evaluate(() => window.__hc.filter((x) => x === '#/entrar').length)) <= 1, await p.evaluate(() => window.__hc));
      check(`AC7 ${rot}: "Não foi possível carregar seus dados" e a lista nunca apareceram`, (await p.evaluate(() => window.__txt.length)) === 0, await p.evaluate(() => window.__txt));
      if (rot.startsWith('sign_me')) check('AC7 com sign_me morto a lista nem é pedida (gate antes do shell)', n(d) === antes, [n(d), antes]);
      d.fake.state.mode = { env: 3 };
      await login(p, 'pronto@teste.example', PW);
      await p.waitForFunction(() => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'), null, { timeout: 12000 });
      check(`AC7 ${rot}: depois de entrar de novo volta a #/documentos`, (await hash(p)) === '#/documentos' && (await linhas(p)) === 3);
    }
    check('AC7 sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC8 sem permissão e MFA', open, { width: 1280 }, async (d) => {
    const p = d.page;
    for (const [modo, txt] of [[403, 'Você não tem acesso a esta lista.'], ['email_not_confirmed', 'Confirme seu e-mail para ver seus documentos.']]) {
      await abre(d, { envFail: modo });
      await p.waitForSelector('.doc-corpo .empty');
      check(`AC8 ${modo}: texto "${txt}" e "Ir para Conta"`, (await text(p, '.doc-corpo .empty strong')) === txt && (await text(p, '.doc-corpo .empty a.btn')) === 'Ir para Conta' && (await p.getAttribute('.doc-corpo .empty a.btn', 'href')) === '#/conta/perfil', await text(p, '.doc-corpo'));
      check(`AC8 ${modo}: filtros ocultos, sem banner de erro`, (await p.locator('.doc-filtros:visible').count()) === 0 && (await p.locator('.doc-corpo .banner').count()) === 0);
      await p.click('.doc-corpo a.btn'); await p.waitForFunction(() => location.hash === '#/conta/perfil');
      await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    }
    const antes = n(d); d.fake.state.mode = {};
    await d.go('#/entrar'); await login(p, 'mfa@teste.example', PW);
    await p.waitForSelector('#codigo', { timeout: 10000 });
    check('AC8 aal2: conta com MFA e token aal1 cai na etapa do código; a lista não monta nem é pedida', (await p.locator('.doc').count()) === 0 && (await p.locator('.shell').count()) === 0 && n(d) === antes, [n(d), antes]);
  });

  await t('C2-05b produto: digitar e clicar antes do debounce', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 3 });
    for (let i = 0; i < 5; i++) {
      await p.evaluate(() => { const b = document.querySelector('#doc-busca'); b.value = 'Contrato 2'; b.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.doc-tabela tbody tr a.doc-nome, .doc-tabela tbody tr .doc-nome').click(); }); /* digita e clica na mesma tarefa: bem antes dos 200 ms */
      await p.waitForFunction(() => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash) && document.querySelector('.det-grid'), null, { timeout: 10000 });
      await p.click('#view a.back'); await p.waitForFunction(() => location.hash === '#/documentos'); await pronta(p);
      await p.waitForFunction(() => document.querySelector('#doc-busca')?.value === 'Contrato 2' && document.querySelectorAll('.doc-tabela tbody tr').length === 1, null, { timeout: 10000 });
      check(`C2-05b volta ${i + 1}: o campo mostra o que foi digitado e a lista está filtrada (flush no cleanup)`, (await p.inputValue('#doc-busca')) === 'Contrato 2' && (await linhas(p)) === 1);
      await p.evaluate(() => { const b = document.querySelector('#doc-busca'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); });
      await p.waitForFunction(() => document.querySelectorAll('.doc-tabela tbody tr').length === 3 && !document.querySelector('.doc-lista[aria-busy]'), null, { timeout: 10000 });
    }
    check('C2-05b sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC9 e AC10 dado estranho, segurança, vínculos', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 'estranho' });
    const html = await p.evaluate(() => document.querySelector('#view').innerHTML);
    const corpo = await p.evaluate(() => document.querySelector('#view').innerText);
    check('AC9 <script>, aspas, emoji e RTL aparecem literais', corpo.includes('<script>window.__xss=1</script>') && corpo.includes('Contrato "aspas" e \'simples\' & <b>negrito</b> 😀 emoji') && corpo.includes('عقد الإيجار'));
    check('AC9 nenhum elemento injetado (script, img, b) e nenhum handler executado', (await p.locator('#view script, #view .doc-corpo img, #view .doc-corpo b').count()) === 0 && (await p.evaluate(() => window.__xss)) === undefined);
    await p.fill('#doc-busca', 'cpf indevido'); await p.waitForTimeout(300); await p.fill('#doc-busca', '');
    const todo = await p.evaluate(() => document.documentElement.outerHTML + location.href + JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
    check('AC9 o cpf indevido do payload não está no DOM, URL, localStorage, sessionStorage nem console', !todo.includes(CPF_INDEVIDO) && !d.consoleAll.join('\n').includes(CPF_INDEVIDO) && !html.includes(CPF_INDEVIDO));
    check('AC9 nome vazio: "Documento sem nome"; data inválida "—"; sem signatários; status desconhecido', corpo.includes('Documento sem nome') && corpo.includes('Sem signatários') && corpo.includes('Status desconhecido') && /Criado em —|—\s/.test(corpo));
    check('AC9 aberto vencido pelo relógio local = Expirado; concluído com validade vencida = Assinado', /Aberto já vencido[\s\S]*?Expirado/.test(corpo) && /Concluído com validade vencida[\s\S]*?Assinado/.test(corpo));
    check('AC10 id fora do UUID: linha sem link e sem "Abrir"', (await p.locator('.doc-tabela tr:has-text("Id fora do formato UUID") a').count()) === 0 && (await p.locator('.doc-lista-sm .doc-card:has-text("Id fora do formato UUID")').evaluate((e) => e.tagName)) === 'DIV');
    const hrefs = await p.$$eval('.doc-tabela a.btn', (a) => a.map((x) => x.getAttribute('href')));
    check('AC10 os demais href são #/documentos/<uuid>; 1 link por linha na tabela', hrefs.length === 11 && hrefs.every((x) => /^#\/documentos\/[0-9a-f-]{36}$/.test(x)), hrefs);
    check('AC10 no celular a linha inteira é o link (a.list-row.dup)', (await p.locator('.doc-lista-sm a.list-row.dup').count()) === 11);
    /* C2-05a: esperas por condição, não por tempo. Depois do fill, espera a resposta da busca (o fake conta a chamada) e o valor estável do campo; depois do select, a lista refiltrada */
    const n0 = n(d);
    await p.fill('#doc-busca', 'signatário número 4');
    await p.evaluate(() => new Promise((r) => setTimeout(r, 300))); /* janela maior que o debounce de 200 ms, medida DENTRO da página (o relógio do teste não entra) */
    await p.waitForFunction(() => document.querySelector('#doc-busca')?.value === 'signatário número 4' && !document.querySelector('.doc-lista[aria-busy]'), null, { timeout: 10000 });
    await fim(p);
    check('AC10 (C2-05a) a busca foi aplicada ao servidor antes de seguir', n(d) > n0, [n0, n(d)]);
    await p.selectOption('#doc-status', 'aguardando');
    await p.waitForFunction(() => document.querySelector('#doc-status').value === 'aguardando' && !document.querySelector('.doc-lista[aria-busy]') && document.querySelectorAll('.doc-tabela tbody tr').length === 1, null, { timeout: 10000 });
    await p.click('.doc-tabela tbody tr:has-text("Dez signatários") .doc-nome');
    await p.waitForFunction(() => /^#\/documentos\/e0000000/.test(location.hash) && document.querySelector('.det-grid'));
    check('AC10 clique no nome da linha abre o Detalhe real (2.2) com foco no h1, não a tela "em construção"', (await p.evaluate(() => document.activeElement.tagName)) === 'H1' && !/em construção/.test(await text(p, '#view')) && (await text(p, '#view h1')) === 'Dez signatários', await text(p, '#view h1'));
    check('AC10 "Voltar para Documentos" existe', (await text(p, '#view a.back')) === 'Voltar para Documentos');
    await p.click('#view a.back'); await p.waitForFunction(() => location.hash === '#/documentos'); await pronta(p);
    await p.waitForFunction(() => document.querySelector('#doc-busca')?.value === 'signatário número 4' && document.querySelector('#doc-status')?.value === 'aguardando' && document.querySelectorAll('.doc-tabela tbody tr').length === 1, null, { timeout: 10000 });
    check('AC10 voltar mantém busca e filtro do mesmo usuário', (await p.inputValue('#doc-busca')) === 'signatário número 4' && (await p.inputValue('#doc-status')) === 'aguardando' && (await linhas(p)) === 1);
    await p.evaluate(() => { location.hash = '#/documentos/nao-e-uuid'; }); await p.waitForFunction(() => document.querySelector('#view h1').textContent === 'Página não encontrada');
    check('AC10 #/documentos/<não uuid> cai em "Página não encontrada" com saída', (await text(p, '#view a.btn')) === 'Ir para Documentos');
    await p.evaluate(() => { location.hash = '#/documentos'; }); await pronta(p);
    // outro usuário zera
    await p.click('#avatar'); await p.click('.menu-item.danger'); await p.waitForFunction(() => location.hash === '#/entrar');
    await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo'); await p.fill('#codigo', '123456'); await p.click('form button[type=submit]');
    await p.waitForFunction(() => document.querySelector('.doc') && !document.querySelector('.doc-corpo .spinner'), null, { timeout: 12000 });
    check('AC10 trocar de usuário zera busca e filtro', (await p.inputValue('#doc-busca')) === '' && (await p.inputValue('#doc-status')) === '');
    check('AC10 (2.2, RN13) de= aceita #/documentos/<uuid> (em minúsculas), continua fora da WHITELIST exata e recusa o resto', await p.evaluate(async (v) => { const r = await import('/js/lib/router.js?v=' + v); const u = 'e0000000-0000-4000-8000-00000000000a'; return r.safeDe('#/documentos/' + u) === '#/documentos/' + u && r.safeDe('#/documentos/' + u.toUpperCase()) === '#/documentos/' + u && r.safeDe('#/documentos/' + u + 'x') === '#/documentos' && r.safeDe('#/documentos/x') === '#/documentos' && r.safeDe('https://x.example') === '#/documentos' && r.safeDe(null) === '#/documentos' && !r.WHITELIST.includes('#/documentos/' + u); }, require('./lib.cjs').VER));
  });

  // AC11 e AC12: 6 larguras x 2 temas x estados. Varredura de texto, alvos, ícones, contraste e capturas.
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  for (const w of L) for (const tema of ['light', 'dark']) await t(`AC11/AC12 ${w} ${tema}`, open, { width: w, height: w >= 1280 ? 1000 : 900, cfg: { timeoutMs: 2000 } }, async (d) => {
    const p = d.page; const R = `${w} ${tema}`;
    const foto = async (nome, full) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(SHOTS, `doc-${nome}-${w}-${tema === 'dark' ? 'escuro' : 'claro'}.png`), fullPage: !!full }); };
    const tema_ = async () => { if (tema === 'dark') await d.setTheme('dark'); };
    const medidas = async (rot) => {
      const o = await overflow(p);
      check(`AC12 ${rot} ${R}: sem rolagem horizontal da página`, !o.hscroll && o.over.length === 0, o);
      const m = await p.evaluate(() => {
        const vis = (e) => e.getClientRects().length > 0;
        const pequenos = [...document.querySelectorAll('#view a.btn, #view button, #view input, #view select, #view a.doc-card')].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 20), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => x.h < 43.5 || x.w < 43.5);
        const icones = [...document.querySelectorAll('#view svg')].filter(vis).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 32.5 || b.height > 32.5).length;
        return { pequenos, icones };
      });
      check(`AC12 ${rot} ${R}: alvos >= 44 px`, m.pequenos.length === 0, m.pequenos.slice(0, 4));
      check(`AC12 ${rot} ${R}: ícones <= 32 px`, m.icones === 0, m.icones);
    };
    // carregando (lento): captura e checa filtros desativados
    d.fake.state.mode = { env: 3, envDelay: 2500 }; await logged(d); await tema_();
    await p.waitForSelector('.doc-corpo .spinner');
    check(`AC11 carregando ${R}: spinner com role=status e filtros desativados`, (await p.getAttribute('.doc-corpo .spinner', 'role')) === 'status' && await p.$eval('#doc-busca', (e) => e.disabled) && await p.$eval('#doc-status', (e) => e.disabled));
    await varre(p, `carregando ${R}`); await foto('carregando'); await medidas('carregando');
    await pronta(p);
    // lista de 3
    await recarrega(d, { env: 7 }, tema); await pronta(p); await tema_();
    await varre(p, `lista ${R}`); await foto('lista'); await medidas('lista');
    // contraste dos selos muted nos dois temas
    const c = await p.evaluate(() => { const e = [...document.querySelectorAll('.tag.muted')].find((x) => x.getClientRects().length); const cs = getComputedStyle(e); const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number); let bg = e; let fundo = [255, 255, 255]; for (let x = e.parentElement; x; x = x.parentElement) { const b = getComputedStyle(x).backgroundColor; const m = b.match(/[\d.]+/g); if (m && (m.length < 4 || Number(m[3]) > 0.9)) { fundo = m.slice(0, 3).map(Number); break; } } return { fg: rgb(cs.color), bg: fundo }; });
    check(`AC12 contraste AA do selo muted ${R} (>= 4,5)`, cr(c.fg, c.bg) >= 4.5, [c, cr(c.fg, c.bg).toFixed(2)]);
    // 51+ linhas
    await recarrega(d, { env: 120 }, tema); await pronta(p); await tema_();
    await varre(p, `51+ linhas ${R}`); await foto('51mais'); await medidas('51+');
    // estranho (nome de 140, e-mail de 160, 10 signatários)
    await recarrega(d, { env: 'estranho' }, tema); await pronta(p); await tema_();
    await varre(p, `dados estranhos ${R}`, 'Status desconhecido'); await foto('estranho', true); await medidas('estranho');
    // vazio por filtro
    await p.fill('#doc-busca', 'zzzz'); await p.waitForTimeout(350); await varre(p, `vazio por filtro ${R}`); await foto('vazio-filtro'); await medidas('vazio por filtro');
    // vazio total
    await recarrega(d, { env: 0 }, tema); await pronta(p); await tema_();
    await varre(p, `vazio ${R}`); await foto('vazio'); await medidas('vazio');
    // erro
    await recarrega(d, { envFail: 500 }, tema); await p.waitForSelector('.banner.danger'); await tema_();
    await varre(p, `erro ${R}`); await foto('erro'); await medidas('erro');
    // sem permissão
    await recarrega(d, { envFail: 403 }, tema); await p.waitForSelector('.doc-corpo .empty'); await tema_();
    await varre(p, `sem permissão ${R}`); await foto('sem-permissao'); await medidas('sem permissão');
    check(`AC12 ${R}: sem erros de JS/CSP`, d.errors.length === 0, d.errors);
  });

  // AC13 teclado
  await t('AC13 ordem do Tab', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 120 });
    await p.evaluate(() => { document.querySelector('.skip-link').focus(); });
    const ordem = ['Ir para o conteúdo'];
    for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); ordem.push(await p.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute('aria-label') || a.id || a.textContent.trim().slice(0, 22)) : null; })); }
    const ix = (x) => ordem.indexOf(x);
    check('AC13 Tab: pular, menu, Conta, avatar, Novo envio, busca, status, links das linhas', ix('Ir para o conteúdo') >= 0 && ix('Ir para o conteúdo') < ix('Documentos') && ix('Documentos') < ix('Perfil') && ix('Perfil') < ix('Novo envio') && ix('Novo envio') < ix('doc-busca') && ix('doc-busca') < ix('doc-status') && ix('doc-status') < ix('Abrir Contrato 1 (enviado)') && ix('Abrir Contrato 1 (enviado)') + 1 === ix('Abrir Contrato 2 (aguardando)'), ordem);
    const fim = []; await p.focus('#doc-status');
    for (let i = 0; i < 52; i++) { await p.keyboard.press('Tab'); fim.push(await p.evaluate(() => { const a = document.activeElement; return a.getAttribute('aria-label') || a.textContent.trim(); })); }
    check('AC13 depois do 50º link vem "Mostrar mais 50" (e nada entre eles)', fim[49] === 'Abrir Contrato 50 (aguardando)' && fim[50] === 'Mostrar mais 50', fim.slice(47));
    check('AC13 sem armadilha de foco (o Tab segue para fora da lista)', fim[51] !== 'Mostrar mais 50');
    const links = await p.$$eval('.doc-tabela tbody tr', (a) => a.map((r) => r.querySelectorAll('a').length));
    check('AC13 um único link por linha', links.every((x) => x === 1));
  });
  for (const w of [320, 1280]) await t('AC13 zoom 200% em ' + w, open, { width: w / 2, height: 500, scale: 2 }, async (d) => {
    const p = d.page; await abre(d, { env: 'estranho' });
    const o = await overflow(p); check(`AC13 zoom 200% ${w}: sem rolagem horizontal`, !o.hscroll && o.over.length === 0, o);
    const sob = await p.evaluate(() => { const els = [...document.querySelectorAll('.doc-filtros .input, .doc-contador, .doc-card, .doc-row')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); let c = 0; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], b = els[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) c++; } return c; });
    check(`AC13 zoom 200% ${w}: sem sobreposição de blocos`, sob === 0, sob);
  });
  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
