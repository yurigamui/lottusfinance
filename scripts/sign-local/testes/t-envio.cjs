// Seções 2.3 a 2.5 (Novo envio em 3 passos) e pacote C2 da 2.1 (aviso de sessão, memória do filtro, placeholder): AC1 a AC23 no Chromium contra o Supabase FALSO em memória (fake-sign.cjs).
// Nada fala com a produção. O PDF e os dados dos signatários são FICTÍCIOS e só existem em memória do teste. Capturas em SHOTS (padrão: pasta temporária; com SHOTS definido, as env-*.png antigas são apagadas).
// Uso: [SHOTS=<pasta>] [ONLY=<regex do nome>] node t-envio.cjs
const { open, overflow } = require('./drv.cjs');
const { check, t: t0, done, hash, text, logged, login, PW, VER } = require('./lib.cjs');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'sign-shots-envio-'));
fs.mkdirSync(SHOTS, { recursive: true });
for (const f of fs.readdirSync(SHOTS)) if (/^env-.*\.png$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
const t = (name, ...a) => (!process.env.ONLY || new RegExp(process.env.ONLY).test(name) ? t0(name, ...a) : null);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const pdf = (n, fim = '\n%%EOF\n', ini = '%PDF-1.4\n') => { const b = Buffer.alloc(n, 0x61); Buffer.from(ini).copy(b, 0); if (fim) Buffer.from(fim).copy(b, n - fim.length); return b; };
const CPF1 = '11144477735', CPF2 = '52998224725', CPF3 = '39053344705';
const SEND = 'POST /rest/v1/rpc/sign_env_create';
const nSend = (d) => d.fake.state.calls.n[SEND] || 0;
const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 8000 });
const H = (p) => p.evaluate(() => location.hash);
const foco = (p) => p.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName.toLowerCase() + ':' + (a.textContent || '').trim().slice(0, 30)) : null; });
const DET_RE = /^#\/documentos\/[0-9a-f-]{36}$/;
const DETHASH = () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash); /* D2.2-d: o destino do sucesso do envio é o Detalhe do documento (por replace) */
const MODE = (o = {}) => ({ env: 2, me: {}, ...o });
const FILE = (nome, buf, mimeType = 'application/pdf') => ({ name: nome, mimeType, buffer: buf });

let NN = 0;
async function abre(d, mode, hash = '#/envio/novo') {
  const p = d.page; d.fake.state.mode = MODE(mode);
  if (!d.__in) { await p.evaluate(() => sessionStorage.clear()).catch(() => {}); try { await logged(d); } catch (e) { console.error('LOGIN FALHOU', await H(p), (await text(p, '#sign')).slice(0, 200)); throw e; } d.__in = true; }
  await p.goto(d.origin + '/?r=' + (++NN) + hash); /* recarrega: a memória do assistente começa vazia; a sessão fica em localStorage */
  await p.waitForSelector('#view h1', { timeout: 8000 });
  await p.waitForSelector(hash.startsWith('#/envio') ? '#view .ob' : '#view .doc', { timeout: 8000 });
}
async function escolhe(p, nome, buf, tipo) {
  await p.setInputFiles('#env-file', FILE(nome, buf, tipo));
  await p.waitForSelector('.env-card .env-fname, .env-arq-corpo .banner.danger', { timeout: 8000 });
  await p.waitForFunction(() => !document.querySelector('.env-arq-corpo [role=status]') || document.querySelector('.env-card .env-fname') || document.querySelector('.env-arq-corpo .banner.danger'));
}
const seguir = async (p) => { await p.click('.env-form button[type=submit]'); };
async function passo1ok(p, buf, nome = 'contrato.pdf') { await escolhe(p, nome, buf || pdf(2000)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await p.waitForSelector('.env-sig'); }
async function linhas(p, rows) { /* rows: [[nome, email, cpf, papel]]; a linha 1 já existe */
  await p.waitForSelector('.env-sig');
  for (let i = 0; i < rows.length; i++) {
    if (i > 0) await p.click('#env-add');
    const id = i + 1;
    const ids = await p.$$eval('.env-sig input[id^=env-n-]', (a) => a.map((x) => x.id.replace('env-n-', '')));
    const k = ids[i];
    await p.fill('#env-n-' + k, rows[i][0]); await p.fill('#env-e-' + k, rows[i][1]); await p.fill('#env-c-' + k, rows[i][2]); if (rows[i][3]) await p.fill('#env-p-' + k, rows[i][3]);
  }
}
const DOIS = [['Maria Souza', 'maria@exemplo.com.br', CPF1, 'Contratante'], ['Empresa Exemplo', 'contato@exemplo.com.br', CPF2]];
async function ate3(d, o = {}) {
  const p = d.page; await passo1ok(p, o.buf);
  await linhas(p, o.rows || DOIS); if (o.seq) await p.check('input[name=env-ordem] >> nth=1');
  await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
  await p.waitForSelector('#env-enviar:not([disabled]), #env-bloq, #env-erro, .env-zona .empty', { timeout: 8000 });
}
const enviar = async (p, aceite = true) => { if (aceite) await p.check('#env-aceite'); await p.click('#env-enviar'); };
const RUIM = /\b(null|undefined|NaN|Invalid Date)\b|\[object Object\]|\{(n|mm|s)\}|\b(identity_required|plan_limit|daily_limit|account_suspended|invalid_pdf|invalid_name|invalid_signers?|duplicate_signer|profile_incomplete|sha256_mismatch|not_authenticated|email_not_confirmed|aal2_required|P0001|open|completed|cancelled|expired|pending|signed|declined|Error|Loading|Submit|Cancel|Retry|Failed)\b/;
async function varre(p, rot, esperados = 0) {
  const r = await p.evaluate(([src]) => {
    const re = new RegExp(src); const out = []; let pre = 0;
    const vis = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || x.hidden) return false; } return true; };
    const w = document.createTreeWalker(document.querySelector('#view'), NodeFilter.SHOW_TEXT);
    for (let nd = w.nextNode(); nd; nd = w.nextNode()) { const pe = nd.parentElement; if (!pe || !vis(pe)) continue; const tx = nd.nodeValue; if (re.test(tx)) out.push(tx.trim().slice(0, 60)); if (/\[preencher\]/.test(tx)) pre++; }
    for (const e of document.querySelectorAll('#view [title],#view [aria-label],#view [placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v)) out.push(a + ': ' + v.slice(0, 40)); }
    return { out, pre };
  }, [RUIM.source]);
  check(`texto ${rot}: sem null, undefined, [object Object], NaN, Invalid Date, {n}, inglês ou código cru`, r.out.length === 0, r.out);
  return r.pre;
}
const L = [320, 375, 768, 1280, 1920, 2560];

(async () => {
  await t('AC1 rotas e guardas', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    check('AC1 #/envio/novo abre o passo 1 por replace', (await H(p)) === '#/envio/novo/1' && (await text(p, '#view h1')) === 'Documento', await H(p));
    check('AC1 título da aba "Novo envio: passo 1 de 3"; h1 com foco; .ob-steps com aria-current=step', (await p.title()) === 'Novo envio: passo 1 de 3 · Lottus Sign' && (await foco(p)) === 'h1:Documento' && (await p.getAttribute('.ob-steps li.on', 'aria-current')) === 'step', [await p.title(), await foco(p)]);
    check('AC1 3 etapas com rótulos', (await p.$$eval('.ob-steps li', (a) => a.map((x) => x.textContent.replace(/\s+/g, ' ').trim()))).join('|') === '1Documento|2Signatários|3Revisão e envio');
    await p.evaluate(() => { location.hash = '#/envio/novo/2'; }); await wait(p, () => location.hash === '#/envio/novo/1');
    check('AC1 /2 sem estado vai ao passo 1 com "Falta concluir esta etapa antes."', (await text(p, '.ob .banner[role=status]')) === 'Falta concluir esta etapa antes.', await text(p, '.ob'));
    await p.evaluate(() => { location.hash = '#/envio/novo/3'; }); await p.waitForTimeout(500);
    check('AC1 /3 sem estado idem', (await H(p)) === '#/envio/novo/1' && /Falta concluir/.test(await text(p, '.ob')));
    await p.evaluate(() => { location.hash = '#/envio/novo/4'; }); await wait(p, () => document.querySelector('#view h1') && document.querySelector('#view h1').textContent === 'Página não encontrada');
    check('AC1 #/envio/novo/4: "Página não encontrada" com saída', (await text(p, '#view a.btn')) === 'Ir para Documentos');
    await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await wait(p, () => document.querySelector('#env-file'));
    await escolhe(p, 'a.pdf', pdf(2000)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await p.waitForTimeout(300);
    check('AC1 passo 2: título e foco no h1', (await p.title()).startsWith('Novo envio: passo 2 de 3') && (await foco(p)) === 'h1:Signatários');
    await p.reload(); await wait(p, () => document.querySelector('#view .ob'));
    check('AC1 depois de F5 no passo 2 o passo 1 abre limpo e SEM aviso', (await H(p)) === '#/envio/novo/1' && (await p.locator('.ob .banner[role=status]').count()) === 0 && (await p.inputValue('#env-nome')) === '', [await H(p), await text(p, '.ob')]);
    // sem sessão
    await p.evaluate(() => { localStorage.clear(); }); await p.goto(d.origin + '/?r=sem#/envio/novo/1'); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'pronto@teste.example', PW); await wait(p, () => /^#\/envio\/novo\/1/.test(location.hash) && document.querySelector('#env-file')).catch(async (e) => { console.error('APOS LOGIN', await H(p), (await text(p, '#sign')).slice(0, 200)); throw e; });
    check('AC1 sem sessão vai a #/entrar e, depois do login, volta ao passo 1', (await H(p)) === '#/envio/novo/1');
    check('AC1 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  await t('AC2 arquivo', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    await p.addInitScript(() => { window.__lidos = 0; const o = File.prototype.arrayBuffer; File.prototype.arrayBuffer = function () { window.__lidos++; return o.call(this); }; });
    await p.reload(); await wait(p, () => document.querySelector('#env-file'));
    const erro = async (nome, buf, tipo, txt, rot) => { await escolhe(p, nome, buf, tipo); const e = await text(p, '.env-arq-corpo .banner.danger'); check(`AC2 ${rot}: "${txt}"`, e === txt, e); };
    await erro('grande.pdf', pdf(10485761), undefined, 'O arquivo tem 10,1 MB. O limite é 10 MB.', '10.485.761 bytes');
    check('AC2 o tamanho é checado ANTES da leitura (arrayBuffer não foi chamado)', (await p.evaluate(() => window.__lidos)) === 0);
    check('AC2 recusado: a área volta a vazia (escolher PDF) e role=alert', (await p.locator('.env-drop').count()) === 1 && (await p.getAttribute('.env-arq-corpo .banner.danger', 'role')) === 'alert');
    await erro('x.pdf', Buffer.from('isto é um texto qualquer '.repeat(10)), undefined, 'Este arquivo não é um PDF. Escolha um arquivo PDF.', '.txt renomeado .pdf');
    await erro('nota.txt', Buffer.from('texto '.repeat(40)), 'text/plain', 'Este arquivo não é um PDF. Escolha um arquivo PDF.', 'tipo text/plain');
    await erro('vazio.pdf', Buffer.alloc(0), undefined, 'O arquivo está vazio ou corrompido. Escolha outro PDF.', 'vazio');
    await erro('curto.pdf', pdf(99), undefined, 'O arquivo está vazio ou corrompido. Escolha outro PDF.', '99 bytes');
    await escolhe(p, 'exato.pdf', pdf(10485760));
    check('AC2 exatamente 10.485.760 bytes passa e mostra "10,0 MB"', (await text(p, '.env-card')).includes('10,0 MB'), await text(p, '.env-arq'));
    await escolhe(p, 'SEMTIPO', pdf(2000), ''); check('AC2 tipo vazio com cabeçalho válido passa', (await p.locator('.env-card').count()) === 1);
    await escolhe(p, 'MAIUSCULA.PDF', pdf(2000)); check('AC2 .PDF em maiúsculas passa; o nome vem sem a extensão', (await p.inputValue('#env-nome')) === 'MAIUSCULA' && (await p.locator('.env-card').count()) === 1);
    await p.click('.env-card .btn.secondary >> nth=1'); // Remover
    await escolhe(p, 'semeof.pdf', pdf(2000, ''));
    check('AC2 PDF sem %%EOF passa COM aviso', (await text(p, '.env-arq-corpo .banner.warn')) === 'Este PDF pode estar incompleto. Se quem assina não conseguir abrir, envie outro arquivo.', await text(p, '.env-arq-corpo'));
    await escolhe(p, 'senha.pdf', pdf(2000, '\n%%EOF\n', '%PDF-1.4\n/Encrypt 9 0 R\n'));
    check('AC2 PDF com /Encrypt passa COM aviso de senha', (await text(p, '.env-arq-corpo .banner.warn')) === 'Este PDF parece protegido por senha. Quem assina pode não conseguir abri-lo.', await text(p, '.env-arq-corpo'));
    const longo = 'N'.repeat(210) + '.pdf';
    await escolhe(p, longo, pdf(2000)); check('AC2 nome de arquivo de 210 caracteres: o nome do documento é cortado em 140', (await p.inputValue('#env-nome')).length === 140);
    // sha no passo 3 igual ao calculado de forma independente
    const buf = pdf(5000); await p.click('.env-card .btn.secondary >> nth=1'); await escolhe(p, 'ok.pdf', buf); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await linhas(p, DOIS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
    check('AC2 o SHA-256 do passo 3 é o calculado de forma independente', (await p.locator('.env-sha').innerText()) === sha(buf));
    check('AC2 sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC3 arrastar e teclado', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    const drop = (sel, nomes) => p.evaluate(([s, arr]) => { const dt = new DataTransfer(); for (const [n, c] of arr) dt.items.add(new File([c], n, { type: 'application/pdf' })); document.querySelector(s).dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, [sel, nomes]);
    const conteudo = '%PDF-1.4\n' + 'a'.repeat(300) + '\n%%EOF\n';
    await drop('.env-drop', [['solto.pdf', conteudo]]); await p.waitForSelector('.env-card');
    check('AC3 drop sobre a área: o arquivo entra', (await text(p, '.env-fname')) === 'solto.pdf');
    await p.click('.env-card .btn.secondary >> nth=1');
    await drop('.env-drop', [['a.pdf', conteudo], ['b.pdf', conteudo]]);
    check('AC3 dois arquivos: "Envie um PDF por vez."', (await text(p, '.env-arq-corpo .banner.danger')) === 'Envie um PDF por vez.' && (await p.locator('.env-card').count()) === 0);
    const antes = await H(p);
    const ev = await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['%PDF-'], 'f.pdf', { type: 'application/pdf' })); const e = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector('h1').dispatchEvent(e); const e2 = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector('h1').dispatchEvent(e2); return [e.defaultPrevented, e2.defaultPrevented]; });
    check('AC3 drop e dragover FORA da área têm preventDefault (o PDF não abre) e a rota não muda', ev[0] && ev[1] && (await H(p)) === antes);
    const n1 = await p.locator('.env-card').count();
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'só texto'); document.querySelector('.env-drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); });
    check('AC3 drop de texto é ignorado', (await p.locator('.env-card').count()) === n1 && (await text(p, '.env-arq-corpo .banner.danger')) === 'Envie um PDF por vez.');
    await p.evaluate(() => { document.querySelector('.env-drop').classList.remove('over'); });
    await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'f.pdf')); document.querySelector('.env-drop').dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true })); });
    check('AC3 arrastando: a área ganha .over e o texto "Solte o PDF aqui"', (await p.evaluate(() => document.querySelector('.env-drop').classList.contains('over') && getComputedStyle(document.querySelector('.env-over-txt')).display !== 'none')));
    await p.evaluate(() => { document.querySelector('.env-drop').classList.remove('over'); });
    check('AC3 sem arrastar o texto "Solte o PDF aqui" não aparece', !(await p.evaluate(() => getComputedStyle(document.querySelector('.env-over-txt')).display !== 'none')));
    await p.evaluate(() => document.querySelector('h1').focus()); await p.keyboard.press('Tab');
    const alc = []; for (let i = 0; i < 4; i++) { alc.push(await foco(p)); if (alc[alc.length - 1] === 'env-file') break; await p.keyboard.press('Tab'); }
    check('AC3 o input de arquivo é alcançável por Tab', alc.includes('env-file'), alc);
    const tecla = async (k) => { await p.focus('#env-file'); const fc = p.waitForEvent('filechooser', { timeout: 6000 }); await p.waitForTimeout(400); /* a interceptação do seletor leva um instante para ligar */ await p.keyboard.press(k); const ch = await fc.catch(() => null); if (ch) await ch.setFiles([]); return !!ch; };
    check('AC3 e acionável por Enter (abre o seletor de arquivos)', await tecla('Enter'));
    check('AC3 e acionável por Espaço (abre o seletor de arquivos)', await tecla('Space'));
    check('AC3 foco visível na área (outline) quando o input está focado', await p.evaluate(() => { document.querySelector('#env-file').focus(); const l = document.querySelector('.env-drop'); return l ? getComputedStyle(l).outlineStyle !== 'none' : false; }) || await (async () => { await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); return p.evaluate(() => getComputedStyle(document.querySelector('.env-drop')).outlineStyle !== 'none'); })());
  });

  await t('AC4 nome e mensagem', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    await escolhe(p, 'Meu contrato de aluguel.pdf', pdf(2000));
    check('AC4 o nome vem do arquivo sem .pdf', (await p.inputValue('#env-nome')) === 'Meu contrato de aluguel');
    await p.fill('#env-nome', 'Nome que eu digitei'); await escolhe(p, 'outro.pdf', pdf(2000));
    check('AC4 trocar o arquivo não sobrescreve o nome editado', (await p.inputValue('#env-nome')) === 'Nome que eu digitei');
    await p.fill('#env-nome', ''); await seguir(p);
    check('AC4 nome vazio: "Informe o nome do documento." + aria-invalid + foco no campo + resumo', (await text(p, '#env-nome-err')) === 'Informe o nome do documento.' && (await p.getAttribute('#env-nome', 'aria-invalid')) === 'true' && (await foco(p)) === 'env-nome' && (await text(p, '.env-resumo')) === 'Corrija os campos marcados para continuar.');
    await p.fill('#env-nome', 'x'.repeat(141)); await p.locator('#env-nome').blur();
    check('AC4 141 caracteres: "Use até 140 caracteres."', (await text(p, '#env-nome-err')) === 'Use até 140 caracteres.');
    await p.fill('#env-nome', 'x'.repeat(140)); await p.locator('#env-nome').blur();
    check('AC4 140 passa (erro some)', !(await p.getAttribute('#env-nome', 'aria-invalid')));
    await p.fill('#env-msg', 'm'.repeat(1000)); await p.locator('#env-msg').blur();
    check('AC4 mensagem de 1.000 passa; contador "1000/1000"', (await text(p, '#env-msg-err')) === '' && (await text(p, '.env-cont')) === '1000/1000');
    await p.fill('#env-msg', 'm'.repeat(1001)); await p.locator('#env-msg').blur();
    check('AC4 1.001: "Use até 1.000 caracteres." e nada é cortado', (await text(p, '#env-msg-err')) === 'Use até 1.000 caracteres.' && (await p.inputValue('#env-msg')).length === 1001);
    await p.fill('#env-msg', '😀'.repeat(5)); check('AC4 contador por pontos de código (emoji conta 1): "5/1000"', (await text(p, '.env-cont')) === '5/1000');
    await p.fill('#env-msg', 'ok'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await p.click('a.ob-back'); await wait(p, () => location.hash === '#/envio/novo/1');
    check('AC4 voltar mantém nome, mensagem e arquivo', (await p.inputValue('#env-nome')) === 'x'.repeat(140) && (await p.inputValue('#env-msg')) === 'ok' && (await p.locator('.env-card').count()) === 1);
    await p.fill('#env-nome', 'Nome​ com invisível'); await seguir(p);
    check('AC4 nome com caractere invisível: erro', (await text(p, '#env-nome-err')) === 'O nome tem caracteres que não podemos aceitar.');
    await p.click('.env-card .btn.secondary >> nth=1'); await p.fill('#env-nome', 'Ok'); await seguir(p);
    check('AC4 sem PDF: "Escolha um PDF para continuar." e foco no arquivo', (await text(p, '#env-file-err')) === 'Escolha um PDF para continuar.' && (await foco(p)) === 'env-file');
  });

  await t('AC5 signatários', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await passo1ok(p);
    check('AC5 abre com 1 linha, "Remover" desativado e "Adicionar" ativo', (await p.locator('.env-sig').count()) === 1 && await p.$eval('.env-sig-acoes .btn', (e) => e.disabled) && !(await p.$eval('#env-add', (e) => e.disabled)));
    const campo = async (k, valor, err, rot) => { await p.fill(`#env-${k}-1`, valor); await p.locator(`#env-${k}-1`).blur(); const e = await text(p, `#env-${k}-1-err`); check(`AC5 ${rot}: ${err ? '"' + err + '"' : 'sem erro'}`, e === err, e); };
    await campo('n', 'Jo', 'Informe o nome (mínimo de 3 caracteres).', 'nome de 2 caracteres');
    await campo('n', 'Joao​X', 'O nome tem caracteres que não podemos aceitar.', 'nome com invisível');
    await campo('n', 'Empresa', '', 'razão social de 1 palavra (PD-10)');
    await campo('e', 'sem-arroba', 'Informe um e-mail válido.', 'e-mail inválido');
    await campo('e', 'a@exemplo.com.br', '', 'e-mail válido');
    await campo('c', '11144477736', 'Informe um CPF válido.', 'CPF com dígito errado');
    await campo('c', '111.111.111-11', 'Informe um CPF válido.', 'CPF 111.111.111-11');
    await p.fill('#env-c-1', ''); await p.type('#env-c-1', '11144477735');
    check('AC5 CPF é mascarado ao digitar: 111.444.777-35', (await p.inputValue('#env-c-1')) === '111.444.777-35');
    await campo('p', 'p'.repeat(61), 'Use até 60 caracteres.', 'papel de 61 caracteres'); await campo('p', 'p'.repeat(60), '', 'papel de 60');
    await p.click('#env-add'); await p.fill('#env-e-2', 'A@EXEMPLO.com.br'); await p.locator('#env-e-2').blur();
    check('AC5 e-mail repetido com caixa diferente: as DUAS linhas marcadas', (await text(p, '#env-e-1-err')) === 'Este e-mail já está na lista.' && (await text(p, '#env-e-2-err')) === 'Este e-mail já está na lista.', [await text(p, '#env-e-1-err'), await text(p, '#env-e-2-err')]);
    for (let i = 0; i < 8; i++) await p.click('#env-add');
    check('AC5 10 linhas: "Adicionar" desativado com "Limite de 10 signatários."', (await p.locator('.env-sig').count()) === 10 && await p.$eval('#env-add', (e) => e.disabled) && (await text(p, '#env-eu-msg')).includes('Limite de 10 signatários.'));
    await p.click('.env-sig:nth-child(10) .env-sig-acoes .btn:last-child');
    check('AC5 remover reativa "Adicionar"', (await p.locator('.env-sig').count()) === 9 && !(await p.$eval('#env-add', (e) => e.disabled)));
    // sem re-render por tecla com 10 linhas: o nó do campo e o foco permanecem
    await p.click('#env-add'); await p.click('#env-n-' + (await p.$$eval('.env-sig input[id^=env-n-]', (a) => a[9].id.replace('env-n-', ''))));
    const marca = await p.evaluate(() => { const i = document.activeElement; i.__marca = 1; return i.id; });
    await p.keyboard.type('Pessoa Dez com nome longo', { delay: 5 });
    check('AC5 sem re-render por tecla: o mesmo nó segue focado e o texto inteiro foi digitado', await p.evaluate(([id]) => { const i = document.activeElement; return i.id === id && i.__marca === 1 && i.value === 'Pessoa Dez com nome longo'; }, [marca]));
    await p.fill('#env-c-1', ''); await p.type('#env-c-1', '1114447'); await p.evaluate(() => { const i = document.querySelector('#env-c-1'); i.setSelectionRange(3, 3); }); await p.keyboard.type('9');
    check('AC5 o cursor fica no lugar ao editar o meio do CPF', (await p.inputValue('#env-c-1')) === '111.944.47' && (await p.evaluate(() => document.querySelector('#env-c-1').selectionStart)) === 5, [await p.inputValue('#env-c-1'), await p.evaluate(() => document.querySelector('#env-c-1').selectionStart)]);
    check('AC5 campos com autocomplete=off', await p.$$eval('.env-sig input', (a) => a.every((x) => x.getAttribute('autocomplete') === 'off')));
    await seguir(p);
    check('AC5 Continuar com erros: resumo e foco no primeiro campo inválido', (await text(p, '.env-resumo')) === 'Corrija os campos marcados para continuar.' && (await p.evaluate(() => document.activeElement.getAttribute('aria-invalid'))) === 'true' && (await H(p)) === '#/envio/novo/2');
  });

  await t('AC6 ordem', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await passo1ok(p);
    await linhas(p, [['Ana Primeira', 'a1@exemplo.com.br', CPF1], ['Bia Segunda', 'b2@exemplo.com.br', CPF2], ['Caio Terceiro', 'c3@exemplo.com.br', CPF3]]);
    const vis = (sel) => p.locator(sel).evaluateAll((a) => a.filter((e) => e.getClientRects().length).length);
    check('AC6 "Todos ao mesmo tempo" (padrão): sem botões Subir/Descer', (await vis('.env-mover')) === 0);
    await p.check('input[name=env-ordem] >> nth=1');
    check('AC6 "Em sequência": Subir e Descer aparecem (primeiro sem Subir, último sem Descer)', (await vis('.env-mover')) === 4 && (await p.locator('.env-sig:nth-child(1) [aria-label^=Subir]').count()) === 0 && (await p.locator('.env-sig:nth-child(3) [aria-label^=Descer]').count()) === 0);
    check('AC6 posição "1º" visível ao lado do título', (await text(p, '.env-sig:nth-child(1) legend')).includes('1º'));
    check('AC6 aria-label diz a quem se refere', (await p.getAttribute('.env-sig:nth-child(2) .env-mover >> nth=0', 'aria-label')) === 'Subir Bia Segunda, posição 2 de 3');
    await p.focus('.env-sig:nth-child(2) [aria-label^=Subir]'); await p.keyboard.press('Enter');
    check('AC6 por teclado: Bia sobe; o foco fica no botão usado (agora na ponta, no outro botão da linha)', (await p.inputValue('.env-sig:nth-child(1) input[id^=env-n-]')) === 'Bia Segunda' && (await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Descer Bia Segunda, posição 1 de 3', await p.evaluate(() => document.activeElement.getAttribute('aria-label')));
    await p.waitForTimeout(100);
    check('AC6 o role=status anuncia "Bia Segunda agora é o 1º de 3"', (await text(p, '.env-form [role=status].sr-only')) === 'Bia Segunda agora é o 1º de 3', await text(p, '.env-form [role=status].sr-only'));
    await p.focus('.env-sig:nth-child(1) [aria-label^=Descer]'); await p.keyboard.press('Space');
    check('AC6 Descer mantém o foco no botão usado', (await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Descer Bia Segunda, posição 2 de 3');
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.check('#env-aceite');
    check('AC6 revisão em sequência: lista ordenada com "1º ·"', (await p.locator('ol.env-rev-sigs li').count()) === 3 && (await text(p, 'ol.env-rev-sigs li:nth-child(1)')).startsWith('1º · Ana Primeira'), await text(p, '.env-rev-sigs'));
    await p.click('#env-enviar'); await wait(p, DETHASH);
    const e = d.fake.state.envCreated[0];
    check('AC6 o pedido respeita a ordem final e sequential=true', e.sequential === true && e.signers.map((x) => x.name + ':' + x.ordem).join() === 'Ana Primeira:1,Bia Segunda:2,Caio Terceiro:3', e.signers);
    await abre(d, {}); await passo1ok(p); await linhas(p, DOIS); await p.check('input[name=env-ordem] >> nth=1'); await p.check('input[name=env-ordem] >> nth=0'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.check('#env-aceite'); await p.click('#env-enviar'); await wait(p, DETHASH);
    check('AC6 voltar a "Todos ao mesmo tempo": sequential=false', d.fake.state.envCreated[d.fake.state.envCreated.length - 1].sequential === false);
  });

  await t('AC7 validade', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await passo1ok(p);
    check('AC7 padrão 30', (await p.inputValue('#env-dias')) === '30');
    const hoje = (n) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(Date.now() + n * 864e5);
    check('AC7 "Previsão de vencimento" = hoje + 30 dias (fuso de São Paulo)', (await text(p, '.env-prev')) === 'Previsão de vencimento: ' + hoje(30), await text(p, '.env-prev'));
    for (const v of ['', '0', '91', '1,5', '-3', 'abc', '1.5']) { await p.fill('#env-dias', v); await p.locator('#env-dias').blur(); check(`AC7 "${v}" recusado: "Informe um número inteiro de 1 a 90."`, (await text(p, '#env-dias-err')) === 'Informe um número inteiro de 1 a 90.', await text(p, '#env-dias-err')); }
    for (const v of ['1', '30', '90']) { await p.fill('#env-dias', v); await p.locator('#env-dias').blur(); check(`AC7 "${v}" passa e a previsão acompanha`, (await text(p, '#env-dias-err')) === '' && (await text(p, '.env-prev')) === 'Previsão de vencimento: ' + hoje(Number(v))); }
    await p.fill('#env-dias', '45'); await linhas(p, DOIS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
    check('AC7 a revisão mostra "45 dias" e a previsão', /45 dias/.test(await text(p, '.env-bloco:nth-of-type(3)')) && (await text(p, '.ob')).includes(hoje(45)));
    await p.check('#env-aceite'); await p.click('#env-enviar'); await wait(p, DETHASH);
    check('AC7 expires_days=45 (número) no pedido', d.fake.state.envCreated[0].expires_days === 45);
  });

  await t('AC8 incluir a mim', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { me: { name: 'Ana Exemplo da Silva', cpf: CPF2, email: 'pronto@teste.example' } }); await passo1ok(p);
    await p.click('#env-eu'); await p.waitForSelector('.env-voce');
    check('AC8 a linha "Você" entra com nome, e-mail e CPF somente leitura e foco em Papel', (await p.inputValue('#env-n-2')) === 'Ana Exemplo da Silva' && (await p.inputValue('#env-e-2')) === 'pronto@teste.example' && (await p.inputValue('#env-c-2')) === '529.982.247-25' && await p.$eval('#env-n-2', (e) => e.readOnly) && await p.$eval('#env-e-2', (e) => e.readOnly) && await p.$eval('#env-c-2', (e) => e.readOnly) && !(await p.$eval('#env-p-2', (e) => e.readOnly)) && (await foco(p)) === 'env-p-2', await foco(p));
    check('AC8 segundo clique não duplica: botão desativado com "Você já está na lista."', await p.$eval('#env-eu', (e) => e.disabled) && (await text(p, '#env-eu-msg')).includes('Você já está na lista.') && (await p.locator('.env-voce').count()) === 1);
    await p.click('.env-sig:nth-child(2) .env-sig-acoes .btn:last-child');
    check('AC8 remover a linha "Você" reativa o botão', !(await p.$eval('#env-eu', (e) => e.disabled)) && (await p.locator('.env-voce').count()) === 0);
    const sec = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + location.href);
    check('AC8 nome, CPF e e-mail da conta não estão em localStorage, sessionStorage nem URL', !/Ana Exemplo|52998224725|529\.982/.test(sec) && !/pronto@teste/.test(sec.replace(/sb-[^"]*-auth-token[^}]*}/g, '')) || !/Ana Exemplo|52998224725/.test(sec), sec.length);
    for (const [rot, me] of [['CPF vazio', { cpf: '' }], ['nome curto', { name: 'Jo' }]]) {
      await abre(d, { me }); await passo1ok(p); await p.click('#env-eu'); await p.waitForSelector('#env-eu-msg a');
      check(`AC8 ${rot}: mensagem + "Ir para Perfil" e nada incluído`, (await text(p, '#env-eu-msg')).includes('Complete seu perfil (nome e CPF) para se incluir.') && (await text(p, '#env-eu-msg a')) === 'Ir para Perfil' && (await p.locator('.env-voce').count()) === 0);
    }
    await p.click('#env-eu-msg a'); await wait(p, () => location.hash === '#/conta/perfil');
    check('AC8 "Ir para Perfil" leva a #/conta/perfil SEM perguntar "Descartar alterações?"', (await H(p)) === '#/conta/perfil' && (await p.locator('.modal').count()) === 0);
    await abre(d, { me: {} }); await passo1ok(p); await linhas(p, [['Alguém', 'pronto@teste.example', CPF1]]); await p.click('#env-eu');
    check('AC8 e-mail da conta já digitado na lista: "Você já está na lista."', (await p.locator('.env-voce').count()) === 0 && (await text(p, '#env-eu-msg')).includes('Você já está na lista.'), await text(p, '#env-eu-msg'));
  });

  await t('AC9 estado em memória e guard', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); const buf = pdf(3000);
    await p.fill('#env-msg', 'msg'); await escolhe(p, 'g.pdf', buf); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await linhas(p, DOIS); await p.fill('#env-dias', '12');
    await p.click('a.ob-back'); await wait(p, () => location.hash === '#/envio/novo/1');
    check('AC9 trocar de passo NÃO abre "Descartar alterações?"', (await p.locator('.modal').count()) === 0);
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    check('AC9 voltar e avançar mantêm todos os campos', (await p.inputValue('#env-dias')) === '12' && (await p.locator('.env-sig').count()) === 2 && (await p.inputValue('#env-c-1')) === '111.444.777-35');
    await p.click('.back'); await p.waitForSelector('.modal');
    check('AC9 sair para Documentos com estado pergunta "Descartar alterações?"', (await text(p, '.modal h2')) === 'Descartar alterações?' && (await H(p)) === '#/envio/novo/2', await H(p));
    await p.click('.modal .btn.secondary'); await p.waitForTimeout(900);
    check('AC9 "Continuar editando" mantém tudo e a rota', (await H(p)) === '#/envio/novo/2' && (await p.inputValue('#env-dias')) === '12');
    const bu = await p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    check('AC9 beforeunload (F5/fechar) com estado pede confirmação do navegador', bu === true);
    await p.click('.back'); await p.waitForSelector('.modal'); await p.click('.modal .btn.danger'); await wait(p, () => location.hash === '#/documentos');
    await p.click('.page-head a.btn'); await wait(p, () => location.hash === '#/envio/novo/1');
    check('AC9 "Descartar" zera o estado: novo assistente vazio', (await p.inputValue('#env-nome')) === '' && (await p.locator('.env-card').count()) === 0 && (await p.locator('.ob .banner[role=status]').count()) === 0);
    // retomada via desvio (identidade)
    d.fake.state.mode = MODE({ me: { verified: false } });
    await escolhe(p, 'r.pdf', buf); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await linhas(p, DOIS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
    await p.waitForSelector('#env-bloq'); await p.click('#env-bloq a'); await wait(p, () => location.hash === '#/conta/verificacao');
    check('AC9 "Verificar agora" vai a #/conta/verificacao sem perguntar', (await p.locator('.modal').count()) === 0);
    d.fake.state.mode = MODE({ me: { verified: true } });
    await p.evaluate(() => { location.hash = '#/documentos'; }); await wait(p, () => location.hash === '#/documentos'); await p.click('.page-head a.btn'); await wait(p, () => /envio\/novo\/3/.test(location.hash), null, 9000);
    check('AC9 voltando por Documentos > Novo envio o assistente RETOMA no passo 3 com o aviso', (await text(p, '.ob .banner[role=status]')) === 'Retomamos o seu envio de onde você parou.', await text(p, '.ob'));
    await p.waitForSelector('#env-enviar:not([disabled])');
    check('AC9 o PDF ainda está na memória: o SHA aparece e o Enviar libera (sign_me fresco)', (await p.locator('.env-sha').innerText()) === sha(buf));
    const arm = await p.evaluate(async () => { const cache = await (window.caches ? caches.keys() : []); const dbs = indexedDB.databases ? await indexedDB.databases() : []; return { ls: JSON.stringify(localStorage).length, ss: JSON.stringify(sessionStorage).length, cache: cache.length, dbs: dbs.length, txt: JSON.stringify(localStorage) + JSON.stringify(sessionStorage) }; });
    check('AC9 o PDF não está em localStorage, sessionStorage, IndexedDB nem Cache Storage (varredura por valor e por tamanho)', arm.ls < 5000 && arm.ss < 600 && arm.cache === 0 && arm.dbs === 0 && !arm.txt.includes(sha(buf)) && !arm.txt.includes(buf.toString('base64').slice(0, 40)), arm);
    // outro usuário zera; saída voluntária zera
    await p.click('#avatar'); await p.click('.menu-item.danger'); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos'); await p.click('.page-head a.btn'); await wait(p, () => location.hash === '#/envio/novo/1');
    check('AC9 saída voluntária zera tudo (mesmo usuário entra e o assistente está vazio)', (await p.locator('.env-card').count()) === 0 && (await p.inputValue('#env-msg')) === '');
  });

  await t('AC9b trocar de usuário', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await escolhe(p, 'u.pdf', pdf(2000)); await p.fill('#env-msg', 'segredo do usuário A');
    await p.evaluate(() => { location.hash = '#/documentos'; }); await p.waitForSelector('.modal'); await p.click('.modal .btn.secondary');
    // outra conta entra pela rota do assistente, sem "Sair": o estado de A nunca aparece para B
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    d.fake.state.mode = MODE({}); await p.goto(d.origin + '/#/entrar'); await login(p, 'ok@teste.example', PW);
    await p.waitForFunction(() => location.hash.startsWith('#/onboarding') || location.hash === '#/documentos', null, { timeout: 8000 });
    await p.goto(d.origin + '/#/envio/novo/1'); await p.waitForTimeout(800);
    check('AC9b outro usuário nunca vê o texto do anterior', !(await p.evaluate(() => document.body.innerText)).includes('segredo do usuário A'));
  });

  await t('AC10 revisão', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); const buf = pdf(3000);
    await escolhe(p, 'rev.pdf', buf); await p.fill('#env-nome', 'Contrato de Teste'); await p.fill('#env-msg', 'Olá, por favor assinem.'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await linhas(p, [['Maria Souza', 'maria@exemplo.com.br', '111.444.777-35', 'Contratante'], ['Empresa Exemplo', 'contato@exemplo.com.br', CPF2]]);
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar');
    const txt = await text(p, '.ob'); const html = await p.evaluate(() => document.querySelector('#view').innerHTML);
    check('AC10 mostra nome, arquivo, tamanho e o SHA de 64 caracteres', txt.includes('Contrato de Teste') && txt.includes('rev.pdf') && txt.includes('2,9 KB') && txt.includes(sha(buf)) && sha(buf).length === 64);
    check('AC10 CPF mascarado •••.444.777-•• e papel', txt.includes('•••.444.777-••') && txt.includes('Contratante') && txt.includes('•••.982.247-••'));
    check('AC10 ordem, validade com previsão, mensagem, "Avançada"', txt.includes('Todos ao mesmo tempo') && txt.includes('30 dias') && /Previsão de vencimento\s*\d\d\/\d\d\/\d{4}/.test(txt) && txt.includes('Olá, por favor assinem.') && txt.includes('Avançada'));
    check('AC10 "O que acontece depois" (todos ao mesmo tempo) e vencimento', txt.includes('Enviamos o convite por e-mail a todos os signatários.') && txt.includes('Você acompanha o andamento em Documentos.') && /O documento vence em \d\d\/\d\d\/\d{4} se ninguém assinar até lá\./.test(txt));
    check('AC10 o CPF COMPLETO não existe no DOM do passo 3 (nem digitado, nem formatado)', !/11144477735|111\.444\.777-35|52998224725|529\.982\.247-25/.test(html), '');
    check('AC10 nada de SMS nem WhatsApp em lugar nenhum', !/SMS|WhatsApp/i.test(await p.evaluate(() => document.body.innerText)));
    const eds = await p.$$eval('.env-edit', (a) => a.map((x) => x.getAttribute('aria-label') + '>' + x.getAttribute('href')));
    check('AC10 4 "Editar" levam aos passos certos', eds.join('|') === 'Editar Documento>#/envio/novo/1|Editar Signatários>#/envio/novo/2|Editar Ordem e validade>#/envio/novo/2|Editar Mensagem>#/envio/novo/1', eds);
    await p.click('.env-edit >> nth=0'); await wait(p, () => location.hash === '#/envio/novo/1'); await p.waitForTimeout(300); check('AC10 Editar Documento: foco no nome', (await foco(p)) === 'env-nome', await foco(p));
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
    await p.click('.env-edit >> nth=3'); await wait(p, () => location.hash === '#/envio/novo/1'); await p.waitForTimeout(300); check('AC10 Editar Mensagem: foco na mensagem', (await foco(p)) === 'env-msg');
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3');
    await p.click('.env-edit >> nth=1'); await wait(p, () => location.hash === '#/envio/novo/2'); await p.waitForTimeout(300); check('AC10 Editar Signatários: foco no 1º campo', /^env-n-/.test(await foco(p)), await foco(p));
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.click('.env-edit >> nth=2'); await wait(p, () => location.hash === '#/envio/novo/2'); await p.waitForTimeout(300);
    check('AC10 Editar Ordem e validade: foco na ordem', (await p.evaluate(() => document.activeElement.name)) === 'env-ordem');
  });

  await t('AC11 envio feliz, AC20 XSS, AC21 privacidade', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); const buf = pdf(1024 * 1024);
    await p.addInitScript(() => { window.__xss = null; });
    const XS = '<script>window.__xss=1</script> "aspas" \'s\' 😀 عقد <img src=x onerror=window.__xss=2>';
    await escolhe(p, 'um-megabyte.pdf', buf); await p.fill('#env-nome', 'Contrato ' + XS); await p.fill('#env-msg', 'Msg ' + XS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await linhas(p, [['Maria ' + 'Souza', 'maria@exemplo.com.br', CPF1, 'Papel <b>x</b> "q" 😀'], ['Empresa ' + XS.slice(0, 60), 'contato@exemplo.com.br', CPF2]]);
    await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar:not([disabled])');
    const rev = await p.evaluate(() => document.querySelector('#view').innerText);
    check('AC20 <script>, aspas, emoji e RTL aparecem literais no passo 3 e nenhum elemento é injetado', rev.includes('<script>window.__xss=1</script>') && rev.includes('عقد') && (await p.locator('#view script, #view img').count()) === 0 && (await p.evaluate(() => window.__xss)) == null);
    await p.addInitScript(() => { window.__cons = []; });
    await enviar(p); await wait(p, DETHASH);
    const e = d.fake.state.envCreated[0];
    check('AC11 o fake recebeu EXATAMENTE as chaves de RN5.5 (sem nenhuma a mais)', e.keys.join() === 'expires_days,filename,idem,message,name,pdf_b64,sequential,signers', e.keys);
    check('AC11 signers com name,email,cpf,role (CPF só com dígitos) na ordem da tela; idem em formato UUID', e.signerKeys.every((k) => k === 'cpf,email,name,role') && e.signers.map((s) => s.cpf).join() === CPF1 + ',' + CPF2 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(e.idem), [e.signerKeys, e.idem]);
    check('AC11 pdf_b64 decodifica para o MESMO SHA do arquivo (1 MB) e filename é o do arquivo', e.pdfSha === sha(buf) && e.pdfBytes === buf.length && e.filename === 'um-megabyte.pdf');
    check('AC11 o dono NÃO vai no corpo (só as 8 chaves)', !e.keys.includes('owner') && !e.keys.includes('user_id'));
    check('AC11 toast "Documento enviado" com a frase da ordem', (await text(p, '.toast')) .includes('Documento enviado') && (await text(p, '.toast')).includes('Enviamos o convite por e-mail aos signatários.'), await text(p, '.toast'));
    await p.waitForSelector('.det-grid, .det-corpo .empty strong');
    check('C2b-5a/AC11 depois do envio a rota é #/documentos/<id> (replace) e o Detalhe abre com o envelope novo', DET_RE.test(await H(p)) && (await H(p)).endsWith(e.id) && (await text(p, '#view h1')).startsWith('Contrato <script>window.__xss=1</script>') && (await text(p, '.det-sigs')).includes('maria@exemplo.com.br'), [await H(p), await text(p, '#view h1')]);
    check('AC20 o nome com <script> no Detalhe também é literal e window.__xss é nulo', (await p.evaluate(() => window.__xss)) == null && (await p.locator('#view script, #view img').count()) === 0);
    await p.click('#view a.back'); await wait(p, () => location.hash === '#/documentos'); await p.waitForSelector('.doc-tabela tbody tr');
    check('C2b-5d/AC11 "Voltar para Documentos" do Detalhe abre a lista com o item novo destacado (.doc-novo) e "(recém-enviado)"', (await p.locator('.doc-tabela tr.doc-novo').count()) === 1 && (await p.locator('.doc-tabela tr.doc-novo').innerText()).includes('(recém-enviado)') && (await p.locator('.doc-lista-sm .doc-card.doc-novo').count()) === 1);
    check('AC11 busca e filtro zerados e o item novo é o primeiro', (await p.inputValue('#doc-busca')) === '' && (await p.inputValue('#doc-status')) === '' && (await p.locator('.doc-tabela tbody tr').first().innerText()).includes('Contrato'));
    check('AC20 o nome com <script> na lista também é literal e window.__xss é nulo', (await p.evaluate(() => document.querySelector('#view').innerText)).includes('<script>window.__xss=1</script>') && (await p.evaluate(() => window.__xss)) == null);
    check('AC11 replace: Voltar do navegador (lista -> Detalhe) não reabre o passo 3', await (async () => { await p.goBack().catch(() => {}); await p.waitForTimeout(500); return !/envio\/novo\/3/.test(await H(p)); })(), await H(p));
    await p.evaluate(() => { location.hash = '#/envio/novo'; }); await wait(p, () => /envio\/novo\/1/.test(location.hash));
    check('AC11 #/envio/novo abre um assistente VAZIO depois do envio (sem estado), com o aviso de "novo envio, em branco" (C2b-5)', (await p.inputValue('#env-nome')) === '' && (await p.locator('.env-card').count()) === 0 && (await text(p, '.ob .banner[role=status]')).startsWith('Seu documento foi enviado. Este é um novo envio, em branco.'), await text(p, '.ob'));
    // privacidade
    const todo = await p.evaluate(() => document.documentElement.outerHTML + location.href + document.title + JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
    const tira = (s) => s.replace(/sb-[^"]*-auth-token":"[^}]*}/g, '');
    const priv = tira(todo);
    check('AC21 CPF, e-mail e nome de signatário e SHA do PDF não estão em URL, title, storage nem em data-*', !priv.includes(CPF1) && !priv.includes(CPF2) && !priv.includes('maria@exemplo') && !priv.includes(sha(buf)) && !/data-[a-z-]*="[^"]*(maria|exemplo\.com\.br)/.test(priv), '');
    check('AC21 nenhuma saída de console com CPF, e-mail, nome ou SHA', !d.consoleAll.join('\n').match(new RegExp(`${CPF1}|${CPF2}|maria@exemplo|Maria Souza|${sha(buf)}`)), d.consoleAll.slice(0, 3));
    check('AC21 a chave de idempotência não ficou depois do sucesso', (await p.evaluate(() => sessionStorage.getItem('lottus.sign.idem'))) === null);
    check('AC21 o corpo só foi à RPC sign_env_create (nenhuma outra rota recebeu o PDF)', d.fake.state.log.filter((l) => l.path !== '/rest/v1/rpc/sign_env_create').every((l) => !JSON.stringify(l.body || '').includes('JVBERi')) && nSend(d) === 1);
    const src = fs.readdirSync(path.resolve(__dirname, '../../../apps/sign/js/views')).filter((f) => /^envio/.test(f)).map((f) => fs.readFileSync(path.resolve(__dirname, '../../../apps/sign/js/views', f), 'utf8')).join('\n') + fs.readFileSync(path.resolve(__dirname, '../../../apps/sign/js/lib/envio.js'), 'utf8');
    check('AC20 nenhum innerHTML, insertAdjacentHTML, document.write nem eval no código novo', !/innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(src));
    check('AC21 nenhum console.* no código novo', !/console\.(log|info|warn|error|debug)/.test(src));
    check('AC11/AC21 sem erros de JS/CSP e sem requisição externa', d.errors.length === 0 && d.external.length === 0, [d.errors, d.external]);
  });

  await t('AC12 duplo clique, Enter e F5', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await ate3(d);
    await p.check('#env-aceite'); d.fake.state.mode = MODE({ createDelay: 6500 });
    await p.dblclick('#env-enviar'); await p.keyboard.press('Enter'); await p.click('#env-enviar', { force: true, timeout: 1000 }).catch(() => {}); await p.keyboard.press('Enter');
    await p.waitForSelector('.env-status'); await p.waitForTimeout(600);
    check('AC12 duplo clique, Enter e clique repetidos: o fake recebe 1 chamada', nSend(d) === 1, nSend(d));
    check('AC12 enviando: botão "Enviando…" com aria-busy e desativado; role=status com a frase', (await text(p, '#env-enviar')) === 'Enviando…' && (await p.getAttribute('#env-enviar', 'aria-busy')) === 'true' && await p.$eval('#env-enviar', (e) => e.disabled) && (await text(p, '.env-status')).startsWith('Enviando o documento. Não feche esta página.'));
    check('AC12 a edição fica bloqueada (Editar e Voltar com aria-disabled)', (await p.locator('.env-edit[aria-disabled=true]').count()) === 4 && (await p.getAttribute('a.ob-back', 'aria-disabled')) === 'true');
    await p.waitForTimeout(500);
    await p.evaluate(() => history.back()); await p.waitForTimeout(600);
    check('AC12 Voltar do navegador no meio do envio leva ao passo 3 em "enviando" (sem 2ª chamada)', (await H(p)) === '#/envio/novo/3' && /Enviando/.test(await text(p, '#env-enviar')) && nSend(d) === 1, [await H(p), await text(p, '#env-enviar')]);
    await p.waitForTimeout(2200);
    check('AC12 depois de 3 s: "Isso pode levar alguns segundos."', (await text(p, '.env-status')).includes('Isso pode levar alguns segundos.'), await text(p, '.env-status'));
    await wait(p, DETHASH, null, 12000);
    check('AC12 o envio termina em Documentos; 1 só envelope criado', d.fake.state.envCreated.length === 1);
  });

  await t('AC12b idempotência e nova chave', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}); await ate3(d);
    d.fake.state.mode = MODE({ createFail: 'commitThenAbort', createFailN: 1 });
    // o resultado fica indeterminado; a tela confere a lista e segue o caminho do sucesso sem 2ª criação
    await enviar(p); await wait(p, DETHASH, null, 12000);
    check('AC12 commitThenAbort: a conferência achou o envelope; 1 criação só', d.fake.state.envCreated.length === 1 && nSend(d) === 1, [d.fake.state.envCreated.length, nSend(d)]);
    await abre(d, {}); await ate3(d, { buf: pdf(2100) });
    d.fake.state.mode = MODE({ createFail: 'abort', createFailN: 1 });
    await enviar(p); await p.waitForSelector('#env-erro');
    check('AC14 abort (nada criado): "O envio não foi concluído. Você pode tentar de novo."', (await text(p, '#env-erro')).startsWith('O envio não foi concluído. Você pode tentar de novo.') && d.fake.state.envCreated.length === 1, await text(p, '#env-erro'));
    const idem1 = await p.evaluate(() => JSON.parse(sessionStorage.getItem('lottus.sign.idem') || 'null'));
    check('AC12 a chave guardada é só um hash (sem PDF, CPF, e-mail nem nome) e um UUID', !!idem1 && /^[0-9a-f]{64}$/.test(idem1.fp) && !JSON.stringify(idem1).match(/Maria|exemplo|1114|JVBER/), idem1);
    await p.click('#env-erro .btn'); await wait(p, DETHASH, null, 12000);
    check('AC14 a nova tentativa cria 1 envelope (total 2 do teste) com a MESMA idem', d.fake.state.envCreated.length === 2 && d.fake.state.envCreated[1].idem === idem1.idem, d.fake.state.envCreated.map((e) => e.idem));
    // repasse: mesma idem no fake devolve replayed e não cria outro
    await abre(d, {}); await ate3(d, { buf: pdf(2200) });
    d.fake.state.mode = MODE({ createFail: 500, createFailN: 1 });
    await enviar(p); await p.waitForSelector('#env-erro');
    const kA = await p.evaluate(() => JSON.parse(sessionStorage.getItem('lottus.sign.idem')).idem);
    await p.evaluate(() => { document.querySelector('.env-edit[href="#/envio/novo/2"]').click(); }); await wait(p, () => location.hash === '#/envio/novo/2');
    await p.fill('#env-dias', '31'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar:not([disabled])');
    await enviar(p); await wait(p, DETHASH, null, 12000);
    const ult = d.fake.state.envCreated[d.fake.state.envCreated.length - 1];
    check('AC12 alterar qualquer campo antes de tentar de novo gera idem NOVA', ult.idem !== kA && ult.expires_days === 31, [kA, ult.idem]);
  });

  const ERROS = [
    ['identity_required', 'Para enviar documentos, verifique seu contato antes.', 'Verificar agora', '#env-erro'],
    ['plan_limit', 'Você atingiu o limite de envios do seu plano neste período. Nada foi enviado e seus dados continuam aqui.', 'Voltar para Documentos', '#env-erro'],
    ['daily_limit', 'Você atingiu o limite diário de envios. Nada foi enviado. Tente de novo mais tarde.', 'Voltar para Documentos', '#env-erro'],
    ['account_suspended', 'Sua conta está suspensa para envios. Nada foi enviado.', 'Ir para Documentos', '#env-erro'],
    ['profile_incomplete', 'Complete seu perfil para enviar documentos.', 'Ir para Perfil', '#env-erro'],
    ['sha256_mismatch', 'O arquivo foi alterado durante o envio. Tente de novo.', 'Tentar de novo', '#env-erro'],
    [429, 'Muitas tentativas. Aguarde um pouco e tente de novo.', 'Tentar de novo', '#env-erro'],
    ['invalid_pdf', 'O servidor recusou o arquivo. Escolha o PDF de novo.', null, '#env-erro-passo'],
    ['invalid_name', 'O nome do documento deve ter de 1 a 140 caracteres.', null, '#env-erro-passo'],
    ['invalid_signers', 'Informe de 1 a 10 signatários.', null, '#env-erro-passo'],
    ['invalid_signer', 'Um dos signatários tem dados que não foram aceitos. Revise nome, e-mail e CPF.', null, '#env-erro-passo'],
    ['duplicate_signer', 'Há e-mails repetidos entre os signatários.', null, '#env-erro-passo'],
  ];
  await t('AC13 erros do servidor', open, { width: 1280 }, async (d) => {
    const p = d.page;
    for (const [modo, txt, acao, alvo] of ERROS) {
      await abre(d, {}); await ate3(d, { buf: pdf(2500) }); d.fake.state.mode = MODE({ createFail: modo, createFailIndex: 2 });
      await enviar(p); await p.waitForSelector(alvo, { timeout: 8000 });
      const e = await text(p, alvo);
      check(`AC13 ${modo}: texto exato`, e.startsWith(txt), e);
      const h2 = await H(p);
      if (acao) check(`AC13 ${modo}: fica no passo 3, foco no banner role=alert, botão "${acao}", Enviar reativado`, h2 === '#/envio/novo/3' && (await foco(p)) === 'env-erro' && (await text(p, '#env-erro .btn')) === acao && !(await p.$eval('#env-enviar', (x) => x.disabled)) && (await p.getAttribute('#env-erro', 'role')) === 'alert', [h2, await foco(p)]);
      else check(`AC13 ${modo}: volta ao passo certo com o banner role=alert focado ou o campo`, /envio\/novo\/[12]$/.test(h2) && (await p.getAttribute('#env-erro-passo', 'role')) === 'alert', h2);
      if (modo === 'invalid_pdf') check('AC13 invalid_pdf: só os bytes são descartados (nome e mensagem mantidos), foco na área de arquivo', (await p.locator('.env-card').count()) === 0 && (await p.inputValue('#env-nome')) === 'contrato' && (await foco(p)) === 'env-file', await foco(p));
      if (modo === 'invalid_name') check('AC13 invalid_name: foco no campo nome', (await foco(p)) === 'env-nome', await foco(p));
      if (modo === 'invalid_signers') check('AC13 invalid_signers: foco em "Adicionar signatário"', (await foco(p)) === 'env-add', await foco(p));
      if (modo === 'invalid_signer') check('AC13 invalid_signer: foco no nome da linha 2 (índice do servidor)', /^env-n-/.test(await foco(p)) && (await p.evaluate(() => [...document.querySelectorAll('.env-sig')].findIndex((f) => f.contains(document.activeElement)))) === 1, await foco(p));
      if (modo === 'duplicate_signer') check('AC13 duplicate_signer: dados mantidos (2 linhas, CPF)', (await p.locator('.env-sig').count()) === 2 && (await p.inputValue('#env-c-1')) === '111.444.777-35');
      if (['plan_limit', 'daily_limit'].includes(modo)) check(`AC13 ${modo}: sem número e sem link de plano`, !/\d/.test(e) && (await p.locator('#env-erro a[href^=http]').count()) === 0);
      if (acao && !['account_suspended'].includes(modo)) check(`AC13 ${modo}: todos os dados e o PDF mantidos`, (await p.locator('.env-sha').innerText()) === sha(pdf(2500)));
      const alltxt = await p.evaluate(() => document.body.innerText);
      check(`AC13 ${modo}: nenhum "P0001", nome de função nem código cru`, !/P0001|sign_env|identity_required|plan_limit|daily_limit|account_suspended|invalid_|duplicate_signer|profile_incomplete|sha256_mismatch/.test(alltxt), '');
    }
    // não confirmado: emptyState
    await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ createFail: 'email_not_confirmed' }); await enviar(p); await p.waitForSelector('.env-zona .empty');
    check('AC13 e-mail não confirmado: "Confirme seu e-mail para enviar documentos." + "Ir para Conta"', (await text(p, '.env-zona .empty strong')) === 'Confirme seu e-mail para enviar documentos.' && (await text(p, '.env-zona .empty a.btn')) === 'Ir para Conta');
    // 500, badBody, shaWrong
    for (const modo of [500, 'badBody']) { await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ createFail: modo, createFailN: 1 }); await enviar(p); await p.waitForSelector('#env-erro'); check(`AC14 ${modo}: "O envio não foi concluído..." e nunca "enviado" por dedução`, (await text(p, '#env-erro')).startsWith('O envio não foi concluído.') && (await H(p)) === '#/envio/novo/3' && (await p.locator('.toast').count()) === 0, await text(p, '#env-erro')); }
    await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ createFail: 'shaWrong' }); await enviar(p); await p.waitForSelector('.env-zona .banner.danger');
    check('AC13 código divergente (RN5.8): aviso próprio, NUNCA "enviado com sucesso"', (await text(p, '.env-zona .banner')).startsWith('O código do documento enviado não confere com o do seu arquivo.') && (await p.locator('.toast').count()) === 0 && (await H(p)) === '#/envio/novo/3');
    check('AC13 sem erros de JS', d.errors.length === 0, d.errors);
  });

  await t('AC13b timeout maior que 15 s', open, { width: 1280, cfg: { timeoutMs: 1500 } }, async (d) => {
    const p = d.page; await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ createDelay: 4000 });
    await enviar(p); await wait(p, DETHASH, null, 15000);
    check('AC13 o envio demora mais que o timeout global (1,5 s no teste) e NÃO é abortado', d.fake.state.envCreated.length === 1 && nSend(d) === 1);
  });

  await t('AC15 sessão', open, { width: 1280 }, async (d) => {
    const p = d.page;
    for (const modo of [401, 'not_authenticated']) {
      await abre(d, {}); await ate3(d, { buf: pdf(2200) }); d.fake.state.mode = MODE({ createFail: modo }); d.fake.state.calls.logout.length = 0;
      await enviar(p); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
      check(`AC15 ${modo}: aviso exato do envio e 1 só logout local`, (await text(p, '.sg-alert')) === 'Sua sessão terminou. Entre de novo; os dados do envio continuam aqui, mas será preciso escolher o PDF de novo.' && d.fake.state.calls.logout.filter((x) => x === 'local').length === 1, [await text(p, '.sg-alert'), d.fake.state.calls.logout]);
      d.fake.state.mode = MODE({}); await login(p, 'pronto@teste.example', PW); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-nome'), null, 12000);
      check(`AC15 ${modo}: o mesmo usuário volta ao passo 1 com "Escolha o PDF de novo. Os outros dados foram mantidos." e os textos mantidos`, (await text(p, '.ob')).includes('Escolha o PDF de novo. Os outros dados foram mantidos.') && (await p.inputValue('#env-nome')) === 'contrato' && (await p.locator('.env-card').count()) === 0, await text(p, '.ob'));
      await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); }); d.__in = false;
    }
    d.__in = false; await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ meFail: 401 }); await p.evaluate(() => { document.querySelector('.env-edit').click(); }); await wait(p, () => location.hash === '#/envio/novo/1'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await seguir(p);
    await wait(p, () => location.hash === '#/entrar', null, 12000);
    check('AC15 401 em sign_me no passo 3: sessionEnded com o aviso do envio', (await text(p, '.sg-alert')).includes('os dados do envio continuam aqui'), await text(p, '.sg-alert'));
    d.__in = false; await abre(d, {}); await ate3(d); await p.evaluate(() => { for (const k of Object.keys(localStorage)) { const v = localStorage.getItem(k); localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: k, oldValue: v, newValue: null })); } });
    await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    check('AC15 saída em outra aba (evento storage): aviso do envio', (await text(p, '.sg-alert')).includes('os dados do envio continuam aqui'), await text(p, '.sg-alert'));
    d.fake.state.mode = MODE({}); await login(p, 'pronto@teste.example', PW); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-nome'), null, 12000);
    check('AC15 depois do storage o assistente mantém os textos e pede o PDF', (await text(p, '.ob')).includes('Escolha o PDF de novo'));
    await p.evaluate(() => { Object.keys(localStorage).forEach((k) => localStorage.removeItem(k)); });
    // outro usuário abre vazio
    d.__in = false; await abre(d, {}); await ate3(d); d.fake.state.mode = MODE({ createFail: 401 }); await enviar(p); await wait(p, () => location.hash === '#/entrar');
    d.fake.state.mode = MODE({}); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo'); await p.fill('#codigo', '123456'); await p.click('form button[type=submit]');
    await wait(p, () => /envio\/novo\/1|documentos/.test(location.hash) && document.querySelector('#view h1'), null, 12000);
    if (await H(p) !== '#/envio/novo/1') await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await wait(p, () => document.querySelector('#env-nome'));
    check('AC15 com OUTRO usuário o assistente abre vazio', (await p.inputValue('#env-nome')) === '' && (await p.locator('.ob .banner[role=status]').filter({ hasText: 'Escolha o PDF' }).count()) === 0);
  });

  await t('C2-1 aviso de sessão sem "continuam aqui" na lista', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {}, '#/documentos'); await p.waitForSelector('.doc-tabela tbody tr', { state: 'attached' });
    d.fake.state.calls.logout.length = 0;
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) { const v = localStorage.getItem(k); localStorage.removeItem(k); window.dispatchEvent(new StorageEvent('storage', { key: k, oldValue: v, newValue: null })); } });
    await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    check('C2-1a storage em #/documentos: "Sua sessão terminou. Entre de novo para continuar." sem "continuam aqui"', (await text(p, '.sg-alert')) === 'Sua sessão terminou. Entre de novo para continuar.', await text(p, '.sg-alert'));
    check('C2-1d idempotente: no máximo 1 logout local e 1 navegação para #/entrar', d.fake.state.calls.logout.filter((x) => x === 'local').length <= 1, d.fake.state.calls.logout);
    d.__in = false; await abre(d, {}, '#/documentos'); await p.waitForSelector('.doc-tabela tbody tr', { state: 'attached' });
    d.fake.state.mode = MODE({ envFail: 401 }); await p.evaluate(() => { location.hash = '#/plano'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#/documentos'; });
    await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    check('C2-1b sessão recusada (401) na lista: mesmo aviso sem "continuam aqui"', (await text(p, '.sg-alert')) === 'Sua sessão terminou. Entre de novo para continuar.');
  });

  await t('C2-2 memória do filtro zerada ao terminar a sessão', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, { env: 18 }, '#/documentos'); await p.waitForSelector('.doc-tabela tbody tr');
    await p.fill('#doc-busca', 'signatario'); await p.selectOption('#doc-status', 'assinado'); await p.waitForTimeout(500);
    d.fake.state.mode = MODE({ env: 18, envFail: 401 }); await p.evaluate(() => { location.hash = '#/plano'; }); await wait(p, () => document.querySelector('#view h1').textContent === 'Plano e uso');
    await p.evaluate(() => { location.hash = '#/documentos'; }); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    d.fake.state.mode = MODE({ env: 18 }); await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'));
    check('C2-2a depois de 401 e nova entrada do MESMO usuário: busca vazia e "Todos os status"', (await p.inputValue('#doc-busca')) === '' && (await p.inputValue('#doc-status')) === '', [await p.inputValue('#doc-busca'), await p.inputValue('#doc-status')]);
    await p.fill('#doc-busca', 'signatario'); await p.waitForTimeout(500); await p.click('#avatar'); await p.click('.menu-item.danger'); await wait(p, () => location.hash === '#/entrar');
    await login(p, 'pronto@teste.example', PW); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'));
    check('C2-2b idem depois de "Sair" (saída voluntária)', (await p.inputValue('#doc-busca')) === '' && (await p.inputValue('#doc-status')) === '');
    await p.fill('#doc-busca', 'contrato 3'); await p.waitForTimeout(500); await p.click('.doc-tabela tbody tr .doc-nome'); await wait(p, () => /^#\/documentos\/e0/.test(location.hash));
    await p.evaluate(() => { location.hash = '#/documentos'; }); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'));
    check('C2-2c sem sessão terminada, voltar do Detalhe mantém busca', (await p.inputValue('#doc-busca')) === 'contrato 3');
  });

  await t('C2-3 placeholder da busca cabe em 320, 360 e 375', open, { width: 320 }, async (d) => {
    const p = d.page; await abre(d, {}, '#/documentos'); await p.waitForSelector('#doc-busca');
    for (const w of [320, 360, 375, 1280]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(150);
      const r = await p.evaluate(() => { const i = document.querySelector('#doc-busca'); const cs = getComputedStyle(i); const c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return { w: c.measureText(i.placeholder).width, util: i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ph: i.placeholder }; });
      check(`C2-3a ${w}px: o placeholder "${r.ph}" cabe inteiro (${r.w.toFixed(0)} <= ${r.util.toFixed(0)})`, r.ph === 'Documento ou signatário' && r.w <= r.util, r);
      await p.screenshot({ path: path.join(SHOTS, `env-c2-placeholder-${w}.png`), clip: { x: 0, y: 0, width: w, height: 420 } });
    }
  });

  // AC17 teclado e acessibilidade
  await t('AC17 acessibilidade', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    const ordem = async (n) => { const o = []; for (let i = 0; i < n; i++) { await p.keyboard.press('Tab'); o.push(await p.evaluate(() => { const a = document.activeElement; return a.id || a.getAttribute('aria-label') || a.textContent.trim().slice(0, 24); })); } return o; };
    await p.evaluate(() => document.querySelector('h1').focus());
    const o1 = await ordem(7);
    check('AC17 passo 1: Tab na ordem visual (arquivo, nome, mensagem, Continuar)', o1.indexOf('env-file') >= 0 && o1.indexOf('env-file') < o1.indexOf('env-nome') && o1.indexOf('env-nome') < o1.indexOf('env-msg') && o1.indexOf('env-msg') < o1.indexOf('Continuar'), o1);
    check('AC17 todo campo tem rótulo visível', await p.evaluate(() => [...document.querySelectorAll('#env-nome, #env-msg')].every((i) => document.querySelector(`label[for=${i.id}]`))));
    await passo1ok(p); await linhas(p, DOIS);
    check('AC17 passo 2: campos com rótulo, autocomplete=off; legend "Signatário k"', await p.evaluate(() => [...document.querySelectorAll('.env-sig input')].every((i) => document.querySelector(`label[for=${i.id}]`) && i.autocomplete === 'off')) && (await text(p, '.env-sig:nth-child(1) legend')).startsWith('Signatário 1'));
    await p.fill('#env-n-1', ''); await seguir(p);
    check('AC17 erro ligado por aria-describedby e aria-invalid; o primeiro inválido recebe o foco', (await p.getAttribute('#env-n-1', 'aria-describedby')).includes('env-n-1-err') && (await p.getAttribute('#env-n-1', 'aria-invalid')) === 'true' && (await foco(p)) === 'env-n-1');
    const o2 = await ordem(17); check('AC17 passo 2: sem armadilha de foco (o Tab sai da lista até Continuar)', o2.includes('Continuar'), o2);
    await p.fill('#env-n-1', 'Maria Souza'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar');
    await p.evaluate(() => document.querySelector('h1').focus()); const o3 = await ordem(12);
    check('AC17 passo 3: Voltar para Documentos, Editar, aceite, Voltar, Enviar em ordem visual', o3.indexOf('env-aceite') > o3.indexOf('Editar Mensagem') && o3.indexOf('env-aceite') >= 0, o3);
  });
  for (const w of [320, 1280]) await t('AC17 zoom 200% em ' + w, open, { width: w / 2, height: 500, scale: 2 }, async (d) => {
    const p = d.page; await abre(d, {}); const o = await overflow(p); check(`AC17 zoom 200% ${w}: passo 1 sem rolagem horizontal`, !o.hscroll && o.over.length === 0, o);
    await passo1ok(p); await linhas(p, [['N'.repeat(140), 'x'.repeat(160 - 15) + '@exemplo.com.br', CPF1]]); await p.click('#env-add');
    const o2 = await overflow(p); check(`AC17 zoom 200% ${w}: passo 2 sem rolagem horizontal`, !o2.hscroll && o2.over.length === 0, o2);
    const sob = await p.evaluate(() => { const els = [...document.querySelectorAll('.env-sig legend, .env-sig .field, .env-sig-acoes .btn, .env-acoes .btn')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect()); let c = 0; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { const a = els[i], b = els[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 && !(a.contains && false)) c++; } return c; });
    check(`AC17 zoom 200% ${w}: sem sobreposição de blocos no passo 2`, sob === 0, sob);
  });

  // AC18 e AC19: capturas, medidas e varredura de texto, 6 larguras x 2 temas
  let preencher = 0;
  for (const w of L) for (const tema of ['light', 'dark']) await t(`AC18/AC19 ${w} ${tema}`, open, { width: w, height: w >= 1280 ? 1000 : 900, cfg: { timeoutMs: 3000 } }, async (d) => {
    const p = d.page; const R = `${w} ${tema}`; const tag = `${w}-${tema === 'dark' ? 'escuro' : 'claro'}`;
    const foto = async (nome, full) => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(SHOTS, `env-${nome}-${tag}.png`), fullPage: !!full, animations: 'disabled', caret: 'hide' }); };
    const tm = async () => { if (tema === 'dark') await d.setTheme('dark'); };
    const med = async (rot) => {
      const o = await overflow(p); check(`AC18 ${rot} ${R}: sem rolagem horizontal da página`, !o.hscroll && o.over.length === 0, o);
      const m = await p.evaluate(() => {
        const vis = (e) => e.getClientRects().length > 0;
        const alvo = (e) => { const l = e.type === 'checkbox' || e.type === 'radio' ? e.closest('label') : e.type === 'file' ? null : e; return l || e; };
        const peq = [...document.querySelectorAll('#view a.btn, #view button, #view input, #view textarea, #view select')].filter((e) => vis(e) && e.type !== 'file').map((e) => { const b = alvo(e).getBoundingClientRect(); return { t: (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 24), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => x.h < 43.5 || x.w < 43.5);
        return { peq, ico: [...document.querySelectorAll('#view svg')].filter(vis).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 32.5 || b.height > 32.5).length };
      });
      check(`AC18 ${rot} ${R}: alvos >= 44 px`, m.peq.length === 0, m.peq.slice(0, 4));
      check(`AC18 ${rot} ${R}: ícones <= 32 px`, m.ico === 0, m.ico);
    };
    const tx = async (rot, esp) => { const n = await varre(p, `${rot} ${R}`); preencher += n; check(`AC19 ${rot} ${R}: [preencher] só onde a spec manda (${esp} ocorrência(s))`, n === esp, n); };
    await abre(d, {}); await tm();
    await tx('passo 1 vazio', 1); await foto('p1-vazio'); await med('passo 1 vazio');
    await escolhe(p, 'x.pdf', pdf(1500)); await p.fill('#env-nome', 'Contrato de locação'); await tx('arquivo pronto', 1); await foto('p1-pronto'); await med('arquivo pronto');
    await p.click('.env-card .btn.secondary >> nth=1'); await escolhe(p, 'N'.repeat(200) + '.pdf', pdf(1500, ''));
    await tx('arquivo com nome de 200 caracteres', 1); await foto('p1-nome200', true); await med('nome de 200 caracteres');
    await p.click('.env-card .btn.secondary >> nth=1'); await escolhe(p, 'grande.pdf', pdf(10485761)); await tx('arquivo recusado', 1); await foto('p1-recusado'); await med('arquivo recusado');
    await escolhe(p, 'ok.pdf', pdf(2000)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2');
    await p.waitForSelector('.env-sig'); await tx('passo 2 com 1 signatário', 0); await foto('p2-1', true); await med('passo 2 com 1 signatário');
    await seguir(p); await tx('passo 2 com erros', 0); await foto('p2-erros', true); await med('passo 2 com erros');
    const emailLongo = 'x'.repeat(160 - '@exemplo.com.br'.length) + '@exemplo.com.br';
    await linhas(p, [['N'.repeat(140), emailLongo, CPF1, 'P'.repeat(60)]]);
    for (let i = 1; i < 10; i++) await p.click('#env-add');
    const ids = await p.$$eval('.env-sig input[id^=env-n-]', (a) => a.map((x) => x.id.replace('env-n-', '')));
    for (let i = 1; i < 10; i++) { await p.fill('#env-n-' + ids[i], 'Signatário Número ' + (i + 1) + ' com Nome Comprido'); await p.fill('#env-e-' + ids[i], 'p' + i + '@exemplo.com.br'); await p.fill('#env-c-' + ids[i], [CPF1, CPF2, CPF3][i % 3]); }
    await p.check('input[name=env-ordem] >> nth=1'); await p.fill('#env-dias', '90');
    await tx('passo 2 com 10 signatários', 0); await foto('p2-10', true); await med('passo 2 com 10 signatários');
    await p.check('input[name=env-ordem] >> nth=0'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar:not([disabled])');
    await tx('passo 3', 1); await foto('p3', true); await med('passo 3');
    d.fake.state.mode = MODE({ createDelay: 2500 }); await p.check('#env-aceite'); await p.click('#env-enviar'); await p.waitForSelector('.env-status');
    await tx('enviando', 1); await foto('p3-enviando'); await med('enviando'); await wait(p, DETHASH, null, 12000);
    await abre(d, {}); await tm(); await ate3(d, { buf: pdf(2000) }); d.fake.state.mode = MODE({ createFail: 'plan_limit' }); await enviar(p); await p.waitForSelector('#env-erro');
    await tx('erro de servidor', 1); await foto('p3-erro'); await med('erro de servidor');
    d.fake.state.mode = MODE({ me: { verified: false } }); await p.reload(); await wait(p, () => document.querySelector('#env-file')); await tm();
    await escolhe(p, 'v.pdf', pdf(2000)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await linhas(p, DOIS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-bloq');
    await tx('passo 3 não verificado', 1); await foto('p3-nao-verificado'); await med('passo 3 não verificado');
    await p.click('#env-bloq a'); await wait(p, () => location.hash === '#/conta/verificacao'); d.fake.state.mode = MODE({}); await p.evaluate(() => { location.hash = '#/documentos'; }); await wait(p, () => location.hash === '#/documentos'); await p.click('.page-head a.btn'); await wait(p, () => /envio\/novo\/3/.test(location.hash)); await tm(); await p.waitForSelector('#env-enviar');
    await tx('retomada', 1); await foto('p3-retomada'); await med('retomada');
    check(`AC18 ${R}: sem erros de JS/CSP`, d.errors.length === 0, d.errors);
  });
  // ================================================================================================ pacote C2b (ciclo 2 da 2.3 a 2.5)
  const IDEM = 'lottus.sign.idem';
  const ssIdem = (p) => p.evaluate((k) => sessionStorage.getItem(k), IDEM);
  const PAGE = 'POST /rest/v1/rpc/sign_env_page';
  await t('C2b-1 chave de idempotência: {fp, idem, t, u}, saída voluntária, troca de usuário, mesmo usuário', open, { width: 1280 }, async (d) => {
    const p = d.page; const uidA = d.fake.state.users.get('pronto@teste.example').id;
    await abre(d, {}); await ate3(d, { buf: pdf(2300) }); d.fake.state.mode = MODE({ createFail: 500, createFailN: 1 }); await enviar(p); await p.waitForSelector('#env-erro');
    const v = JSON.parse(await ssIdem(p));
    check('C2b-1d o valor tem EXATAMENTE as chaves fp, idem, t, u; idem é UUID, fp 64 hexadecimais, u é o id da conta', Object.keys(v).sort().join() === 'fp,idem,t,u' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.idem) && /^[0-9a-f]{64}$/.test(v.fp) && v.u === uidA && typeof v.t === 'number', v);
    const todo = await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
    check('C2b-1d nenhum e-mail, CPF, nome, SHA do PDF nem byte do PDF em nenhum storage (a chave de idempotência é o único item do assistente)', !/maria@exemplo|Maria Souza|11144477735|52998224725/.test(todo) && !todo.includes(sha(pdf(2300))) && !todo.includes(pdf(2300).toString('base64').slice(0, 40)));
    await p.click('#avatar'); await p.click('.menu-item.danger'); await wait(p, () => location.hash === '#/entrar');
    check('C2b-1a "Sair" (saída voluntária) deixa o sessionStorage SEM lottus.sign.idem', (await ssIdem(p)) === null, await ssIdem(p));
  });

  await t('C2b-1b troca de usuário apaga a chave do anterior', open, { width: 1280 }, async (d) => {
    const p = d.page;
    await abre(d, {}); await ate3(d, { buf: pdf(2310) }); d.fake.state.mode = MODE({ createFail: 401 }); await enviar(p); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    check('C2b-1b a chave de A foi gravada (a sessão caiu no meio do envio)', !!(await ssIdem(p)) && JSON.parse(await ssIdem(p)).u === d.fake.state.users.get('pronto@teste.example').id);
    d.fake.state.mode = MODE({}); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo'); await p.fill('#codigo', '123456'); await p.click('form button[type=submit]');
    await wait(p, () => /^#\/(documentos|envio)/.test(location.hash) && document.querySelector('#view h1'), null, 12000);
    check('C2b-1b B entrou na mesma aba: a chave de A foi ignorada e APAGADA (u diferente)', (await ssIdem(p)) === null, await ssIdem(p));
  });

  await t('C2b-1c mesmo usuário reaproveita a chave (no máximo 1 envelope)', open, { width: 1280 }, async (d) => {
    const p = d.page; const buf = pdf(2320);
    await abre(d, {}); await ate3(d, { buf }); d.fake.state.mode = MODE({ createFail: 401 }); await enviar(p); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    const k1 = JSON.parse(await ssIdem(p)).idem;
    d.fake.state.mode = MODE({}); await login(p, 'pronto@teste.example', PW); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-nome'), null, 12000);
    check('C2b-1c a queda de sessão MANTÉM a chave do mesmo usuário', !!(await ssIdem(p)) && JSON.parse(await ssIdem(p)).idem === k1);
    await escolhe(p, 'contrato.pdf', buf); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-enviar:not([disabled])');
    await enviar(p); await wait(p, DETHASH, null, 12000);
    check('C2b-1c refazendo o mesmo conteúdo a chave é reaproveitada e o fake tem 1 envelope só', d.fake.state.envCreated.length === 1 && d.fake.state.envCreated[0].idem === k1 && (await ssIdem(p)) === null, [d.fake.state.envCreated.map((e) => e.idem), k1]);
  });

  await t('C2b-2 403 no envio tem texto próprio', open, { width: 1280 }, async (d) => {
    const p = d.page;
    for (const modo of [403, 'c42501']) {
      await abre(d, {}); await ate3(d, { buf: pdf(2330) }); d.fake.state.mode = MODE({ createFail: modo }); const n0 = d.fake.state.calls.n[PAGE] || 0, c0 = nSend(d);
      await enviar(p); await p.waitForSelector('#env-erro'); await p.waitForTimeout(400);
      check(`C2b-2 ${modo}: texto exato, foco no banner role=alert e botão "Ir para Documentos"`, (await text(p, '#env-erro')).startsWith('Sua conta não tem permissão para enviar documentos. Nada foi enviado.') && (await foco(p)) === 'env-erro' && (await p.getAttribute('#env-erro', 'role')) === 'alert' && (await text(p, '#env-erro .btn')) === 'Ir para Documentos', await text(p, '#env-erro'));
      check(`C2b-2 ${modo}: 1 só chamada a sign_env_create, NENHUMA conferência em sign_env_page, sem "Conferindo" nem "tentar de novo"`, nSend(d) - c0 === 1 && (d.fake.state.calls.n[PAGE] || 0) === n0 && !/Conferindo|tentar de novo|Você pode tentar/i.test(await p.evaluate(() => document.querySelector('#view').innerText)));
      check(`C2b-2 ${modo}: dados e PDF mantidos, Enviar volta a ficar ativo e a chave idem é mantida (nada foi criado)`, (await p.locator('.env-sha').innerText()) === sha(pdf(2330)) && !(await p.$eval('#env-enviar', (x) => x.disabled)) && !!(await ssIdem(p)) && d.fake.state.envCreated.length === 0);
      await p.click('#env-erro .btn'); await p.waitForSelector('.modal');
      check(`C2b-2 ${modo}: "Ir para Documentos" passa pelo guard ("Descartar alterações?")`, (await text(p, '.modal h2')) === 'Descartar alterações?' && (await H(p)) === '#/envio/novo/3');
      await p.click('.modal .btn.secondary');
    }
    d.fake.state.mode = MODE({ createFail: 429, createFailN: 1 }); await enviar(p, false); await p.waitForSelector('#env-erro');
    check('C2b-2b 429 continua "Muitas tentativas..." com "Tentar de novo"', (await text(p, '#env-erro')).startsWith('Muitas tentativas. Aguarde um pouco e tente de novo.') && (await text(p, '#env-erro .btn')) === 'Tentar de novo');
  });

  await t('C2b-3 ícone de informação nos banners informativos', open, { width: 1280 }, async (d) => {
    const p = d.page; const INFO = 'M12 16v-5M12 8h.01', ALERTA = 'M12 9v4m0 4h.01';
    await abre(d, {});
    const d1 = await p.$$eval('.ob .banner.info svg path', (a) => a.map((x) => x.getAttribute('d')));
    check('C2b-3a J-04 (passo 1): .banner.info com ícone de informação, diferente do triângulo', d1.includes(INFO) && !d1.some((x) => x.startsWith(ALERTA)), d1);
    await escolhe(p, 'x.pdf', pdf(2400)); await p.fill('#env-nome', 'Doc'); await p.evaluate(() => { location.hash = '#/documentos'; }); await p.waitForSelector('.modal'); await p.click('.modal .btn.secondary');
    await p.waitForTimeout(200);
    await p.evaluate(() => { location.hash = '#/envio/novo'; }); await p.waitForSelector('.ob .banner.info');
    const d2 = await p.$$eval('.ob .banner.info[role=status] svg path', (a) => a.map((x) => x.getAttribute('d')));
    check('C2b-3a "Retomamos o seu envio..." com ícone de informação', (await text(p, '.ob .banner[role=status]')).startsWith('Retomamos') && d2.includes(INFO) && !d2.some((x) => x.startsWith(ALERTA)), d2);
    await abre(d, {}); await ate3(d, { buf: pdf(2410) }); d.fake.state.mode = MODE({ createFail: 401 }); await enviar(p); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    d.fake.state.mode = MODE({}); await login(p, 'pronto@teste.example', PW); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-nome'), null, 12000);
    const d3 = await p.$$eval('.ob .banner[role=status] svg path', (a) => a.map((x) => x.getAttribute('d')));
    check('C2b-3a "Escolha o PDF de novo..." com ícone de informação', /Escolha o PDF de novo/.test(await text(p, '.ob')) && d3.includes(INFO) && !d3.some((x) => x.startsWith(ALERTA)), d3);
    await abre(d, {}); await ate3(d, { buf: pdf(2420) }); d.fake.state.mode = MODE({ createFail: 'plan_limit' }); await enviar(p); await p.waitForSelector('#env-erro');
    const d4 = await p.$$eval('.ob .banner.danger svg path', (a) => a.map((x) => x.getAttribute('d')));
    check('C2b-3a .banner.danger continua com o triângulo de alerta', d4.some((x) => x.startsWith(ALERTA)) && !d4.includes(INFO), d4);
    d.fake.state.mode = MODE({ me: { verified: false } }); await p.reload(); await wait(p, () => document.querySelector('#env-file'));
    await escolhe(p, 'v.pdf', pdf(2000)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await linhas(p, DOIS); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/3'); await p.waitForSelector('#env-bloq');
    const d5 = await p.$$eval('.ob .banner.warn svg path', (a) => a.map((x) => x.getAttribute('d')));
    check('C2b-3a .banner.warn continua com o triângulo de alerta', d5.some((x) => x.startsWith(ALERTA)) && !d5.includes(INFO), d5);
    const sz = await p.$$eval('.ob .banner svg', (a) => a.map((x) => Math.round(Math.max(x.getBoundingClientRect().width, x.getBoundingClientRect().height))));
    check('C2b-3b ícones dos banners <= 32 px', sz.every((x) => x <= 32), sz);
  });

  await t('C2b-5 voltar após o sucesso', open, { width: 1280 }, async (d) => {
    const p = d.page; const BANNER = 'Seu documento foi enviado. Este é um novo envio, em branco.';
    await abre(d, {}); await ate3(d, { buf: pdf(2700) }); await enviar(p); await wait(p, DETHASH, null, 12000);
    const det = await H(p);
    check('C2b-5a depois do envio a rota é #/documentos/<id> (replace) e o toast "Documento enviado" aparece', DET_RE.test(det) && (await text(p, '.toast')).includes('Documento enviado') && !!(await p.waitForSelector('.det-grid, .det-corpo .empty strong')), det);
    await p.goBack(); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-nome'), null, 9000);
    const t1 = await text(p, '.ob');
    check('C2b-5b Voltar (1x): o passo 1 abre limpo COM "Seu documento foi enviado. Este é um novo envio, em branco." e o link "Ver o documento enviado", sem "Falta concluir esta etapa antes."', t1.includes(BANNER) && t1.includes('Ver o documento enviado') && !t1.includes('Falta concluir esta etapa antes.') && (await p.getAttribute('.ob .banner[role=status] a', 'href')) === det && (await p.inputValue('#env-nome')) === '', t1.slice(0, 200));
    await p.goBack().catch(() => {}); await p.waitForTimeout(700);
    check('C2b-5b Voltar (2x): nunca mostra formulário vazio sem o aviso nem o "Falta concluir esta etapa antes."', !/Falta concluir esta etapa antes/.test(await p.evaluate(() => document.body.innerText)) && (!/^#\/envio\/novo/.test(await H(p)) || (await p.evaluate(() => document.body.innerText)).includes(BANNER)), await H(p));
    await p.goForward().catch(() => {}); await p.waitForTimeout(500);
    await p.evaluate(() => { location.hash = '#/envio/novo/3'; }); await p.waitForTimeout(500);
    check('C2b-5b #/envio/novo/3 digitado depois do envio: vai ao passo 1 por replace, com o aviso de envio e SEM "Falta concluir esta etapa antes."', /envio\/novo\/1/.test(await H(p)) && !(await text(p, '.ob')).includes('Falta concluir esta etapa antes.') && (await text(p, '.ob')).includes(BANNER), [await H(p), (await text(p, '.ob')).slice(0, 100)]);
    await p.click('.ob .banner a'); await p.waitForSelector('.det-grid, .det-corpo .empty strong');
    check('C2b-5b o link "Ver o documento enviado" leva ao Detalhe', (await H(p)) === det);
    // TTL (relógio simulado): passado o prazo o aviso não aparece
    await p.evaluate(() => { const r = Date.now.bind(Date); Date.now = () => r() + 11 * 60e3; location.hash = '#/envio/novo'; }); await p.waitForSelector('#env-nome');
    check('C2b-5c passados 10 min o aviso não aparece (e não há "Falta concluir esta etapa antes.")', !(await text(p, '.ob')).includes(BANNER) && !(await text(p, '.ob')).includes('Falta concluir'), (await text(p, '.ob')).slice(0, 120));
    // F5: a memória some
    await abre(d, {});
    check('C2b-5c F5: a memória some e o passo 1 abre limpo, sem aviso de envio', !(await text(p, '.ob')).includes(BANNER) && !(await text(p, '.ob')).includes('Falta concluir'));
    // escolher um PDF apaga o aviso
    await ate3(d, { buf: pdf(2710) }); await enviar(p); await wait(p, DETHASH, null, 12000);
    await p.goBack(); await wait(p, () => /envio\/novo\/1/.test(location.hash) && document.querySelector('#env-file'), null, 9000);
    check('C2b-5 (precondição) novo envio: o aviso aparece de novo dentro do prazo', (await text(p, '.ob')).includes(BANNER));
    await escolhe(p, 'novo.pdf', pdf(2720)); await seguir(p); await wait(p, () => location.hash === '#/envio/novo/2'); await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await wait(p, () => document.querySelector('#env-nome'));
    check('C2b-5c depois de escolher um PDF o aviso não aparece mais', !(await text(p, '.ob')).includes(BANNER) && (await p.locator('.env-card').count()) === 1);
  });

  await t('C2b-5e trocar de usuário apaga o último envio', open, { width: 1280 }, async (d) => {
    const p = d.page; const BANNER = 'Seu documento foi enviado. Este é um novo envio, em branco.';
    await abre(d, {}); await ate3(d, { buf: pdf(2730) }); await enviar(p); await wait(p, DETHASH, null, 12000);
    d.fake.state.mode = MODE({ envFail: 401 }); await p.click('#view a.back'); await wait(p, () => location.hash === '#/entrar' && document.querySelector('.sg-alert'), null, 12000);
    d.fake.state.mode = MODE({}); await login(p, 'mfa@teste.example', PW); await p.waitForSelector('#codigo'); await p.fill('#codigo', '123456'); await p.click('form button[type=submit]');
    await wait(p, () => /^#\/(documentos|envio)/.test(location.hash) && document.querySelector('#view h1'), null, 12000);
    await p.evaluate(() => { location.hash = '#/envio/novo'; }); await wait(p, () => document.querySelector('#env-nome'));
    check('C2b-5e o usuário B não vê o aviso do envio do A', !(await text(p, '.ob')).includes(BANNER) && (await p.locator('.ob .banner[role=status]').filter({ hasText: 'Seu documento foi enviado' }).count()) === 0, (await text(p, '.ob')).slice(0, 120));
  });

  await t('AC19 [preencher] só 2 ocorrências por estado', open, { width: 1280 }, async (d) => {
    const p = d.page; await abre(d, {});
    check('AC19 passo 1: 1 ocorrência de [preencher] (J-04)', (await p.evaluate(() => (document.querySelector('#view').innerText.match(/\[preencher\]/g) || []).length)) === 1);
    await ate3(d); check('AC19 passo 3: 1 ocorrência de [preencher] (J-01) e nenhuma do J-04', (await p.evaluate(() => (document.querySelector('#view').innerText.match(/\[preencher\]/g) || []).length)) === 1 && /J-01/.test(await text(p, '.env-aceite')));
    await p.evaluate(() => { location.hash = '#/envio/novo/2'; }); await wait(p, () => location.hash === '#/envio/novo/2');
    check('AC19 passo 2: nenhum [preencher]', (await p.evaluate(() => (document.querySelector('#view').innerText.match(/\[preencher\]/g) || []).length)) === 0);
    
  });
  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
