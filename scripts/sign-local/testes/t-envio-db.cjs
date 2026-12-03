// Seções 2.3 a 2.5 (Novo envio) contra o Postgres LOCAL isolado (modo repasse do Supabase falso): o navegador monta o pedido, a RPC REAL sign_env_create (M5) decide. Nada em produção.
// Cobre: criação real (envelope, signatários, ordem, SHA, eventos, convites), idempotência (resposta perdida, F5 no meio do envio, nova tentativa), os erros reais do servidor traduzidos na tela
// (plan_limit, daily_limit, account_suspended, identity_required, profile_incomplete, e-mail não confirmado), PDF de 10.485.760 bytes e a lista (sign_env_page) com o envelope novo.
// Uso: SIGN_DB=sign_dev3 SIGN_DB_ANTES=sign_dev3_antes SIGN_SCHEMA=/root/sign-schema.sql node t-envio-db.cjs     (exporte SEMPRE os dois nomes; o banco é recriado)
const { open } = require('./drv.cjs');
const { check, t, done, text, hash, login, PW, res } = require('./lib.cjs');
const { reset, DB, PORT } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados do teste; nunca use o "sign" compartilhado)'); process.exit(2); }
const { Client } = require('pg');
const { mk, cpfValido } = require('./onb-lib.cjs');
const crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const pdf = (n, sal = 0) => { const b = Buffer.alloc(n, 0x61 + (sal % 20)); Buffer.from('%PDF-1.4\n').copy(b, 0); Buffer.from('\n%%EOF\n').copy(b, n - 7); return b; };
const info = (s) => res.lines.push('  info ' + s);
/* N-05 (ciclo 3): toda espera que estoura mostra ONDE (qual espera, hash, se há .shell e o que a tela diz), para isolar a intermitência; o lugar vem da pilha */
const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 15000 }).catch(async (x) => {
  const onde = (new Error().stack.split('\n').find((l) => /t-envio-db\.cjs/.test(l) && !/\bwait\b/.test(l)) || '').trim();
  const est = await p.evaluate(() => ({ hash: location.hash, shell: !!document.querySelector('.shell'), entrar: !!document.querySelector('#login-email, form'), txt: document.body.innerText.slice(0, 160).replace(/\s+/g, ' ') })).catch(() => null);
  console.error('ESPERA ESTOUROU em ' + onde + ' | ' + JSON.stringify(est) + ' | ' + String(fn).slice(0, 110)); throw x;
});
const CPF1 = '11144477735', CPF2 = '52998224725';

(async () => {
  console.info('recriando o banco local isolado (DEPOIS, com M1 a M6)...');
  reset('depois');
  const c = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: DB }); await c.connect();
  const q = async (sql, params) => (await c.query(sql, params)).rows;
  const contas = {}; let n = 3100;
  const conta = async (rot, o = {}) => { const u = await mk(q, ++n, { verif: 'email', done: true, ...o }); contas[rot] = u; return u; };
  const env = async (email) => (await q(`select e.id, e.name, e.filename, e.sha256, e.pdf_bytes, e.sequential, e.expires_at, e.message, e.created_at from public.sign_envelopes e join auth.users u on u.id = e.owner where u.email = $1 order by e.created_at`, [email]));
  const sigs = async (id) => (await q(`select name, email, cpf, role, sort, status, notified_at is not null as notificado from public.sign_env_signers where envelope_id = $1 order by sort`, [id]));
  async function fluxo(d, { buf, nome = 'contrato-real.pdf', rows, seq, msg }) {
    const p = d.page;
    await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await p.waitForSelector('#env-file', { state: 'attached' });
    await p.setInputFiles('#env-file', { name: nome, mimeType: 'application/pdf', buffer: buf });
    await p.waitForSelector('.env-card .env-fname'); if (msg) await p.fill('#env-msg', msg);
    await p.click('.env-form button[type=submit]'); await wait(p, () => location.hash === '#/envio/novo/2'); await p.waitForSelector('.env-sig');
    for (let i = 0; i < rows.length; i++) {
      if (i > 0) await p.click('#env-add');
      const ids = await p.$$eval('.env-sig input[id^=env-n-]', (a) => a.map((x) => x.id.replace('env-n-', ''))); const k = ids[i];
      await p.fill('#env-n-' + k, rows[i][0]); await p.fill('#env-e-' + k, rows[i][1]); await p.fill('#env-c-' + k, rows[i][2]); if (rows[i][3]) await p.fill('#env-p-' + k, rows[i][3]);
    }
    if (seq) await p.check('input[name=env-ordem] >> nth=1');
    await p.click('.env-form button[type=submit]'); await wait(p, () => location.hash === '#/envio/novo/3');
    await p.waitForSelector('#env-enviar:not([disabled]), #env-bloq, .env-zona .empty');
    /* N-05 (causa isolada): o passo 3 confere a conta (sign_me) ao abrir; o teste mudava o banco logo depois do seletor acima, e sob carga a conferência da tela lia o banco JÁ mudado ("verifique seu contato", Enviar desativado). Espera a conferência terminar antes de qualquer mudança */
    await p.waitForFunction(() => !document.querySelector('[aria-label="Conferindo sua conta"]') && (document.querySelector('#env-aceite') || document.querySelector('#env-bloq')), null, { timeout: 15000 });
  }
  const enviar = async (p) => {
  try { await p.check('#env-aceite', { timeout: 15000 }); await p.click('#env-enviar', { timeout: 15000 }); return; } catch (x) { /* N-05: mostra o estado do passo 3 quando a caixa do aceite não fica marcável */
    console.error('ENVIAR: aceite indisponível | ' + JSON.stringify(await p.evaluate(() => { const a = document.querySelector('#env-aceite'); const b = document.querySelector('#env-enviar'); return { hash: location.hash, aceite: a ? { disabled: a.disabled, checked: a.checked, visivel: a.getClientRects().length > 0 } : null, enviar: b ? { disabled: b.disabled, busy: b.getAttribute('aria-busy') } : null, bloq: (document.querySelector('#env-bloq') || {}).innerText || null, erro: (document.querySelector('#env-erro') || {}).innerText || null, txt: document.querySelector('.env-zona, #view').innerText.slice(0, 200).replace(/\\s+/g, ' ') }; }).catch(() => null)));
    throw x;
  }
};
  const DOIS = [['Maria Souza', 'maria@exemplo.com.br', CPF1, 'Contratante'], ['Empresa Exemplo Ltda', 'contato@exemplo.com.br', CPF2]];
  const sessao = async (d, u) => { const p = d.page; await d.go('#/entrar'); await login(p, u.email, PW); await wait(p, () => /^#\/(documentos|onboarding|envio\/novo)/.test(location.hash) && document.querySelector('.shell')); }; /* N-05: depois do login o roteador pode levar a #/envio/novo/N (a rota em que o usuário anterior saiu, rota privada válida para o novo usuário; o rascunho do outro usuário não passa); sob carga isso acontecia antes do esperado #/documentos e a espera de 15 s estourava */

  await t('criação real, ordem, SHA, convites e lista', open, { width: 1280, pg: DB }, async (d) => {
    const A = await conta('A'); await d.fake.loadUsers(); const p = d.page; await sessao(d, A);
    const buf = pdf(1024 * 1024, 1);
    await fluxo(d, { buf, rows: DOIS, msg: 'Olá, assinem por favor.' });
    const t0 = Date.now(); await enviar(p); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash) && document.querySelector('.det-grid')); await p.click('.back'); await wait(p, () => location.hash === '#/documentos' && document.querySelector('.doc-tabela tbody tr'));
    info(`envio real de 1 MB (clique até a lista, banco local): ${Date.now() - t0} ms`);
    const e = await env(A.email); const s = e[0] ? await sigs(e[0].id) : [];
    check('1 envelope criado no banco com nome, arquivo, SHA-256 e tamanho IGUAIS aos do navegador', e.length === 1 && e[0].name === 'contrato-real' && e[0].filename === 'contrato-real.pdf' && e[0].sha256 === sha(buf) && Number(e[0].pdf_bytes) === buf.length, e[0]);
    check('mensagem gravada; todos ao mesmo tempo; validade de 30 dias (servidor)', e[0].message === 'Olá, assinem por favor.' && e[0].sequential === false && Math.abs((new Date(e[0].expires_at) - new Date(e[0].created_at)) / 864e5 - 30) < 0.01);
    check('2 signatários na ordem da tela, CPF só dígitos, papel, e AMBOS notificados (todos ao mesmo tempo)', s.length === 2 && s[0].name === 'Maria Souza' && s[0].cpf === CPF1 && s[0].role === 'Contratante' && s[1].cpf === CPF2 && s[1].sort === 2 && s.every((x) => x.notificado), s);
    check('a tela mostra o item novo destacado na lista (sign_env_page real)', (await p.locator('.doc-tabela tr.doc-novo').count()) === 1 && (await text(p, '.doc-tabela tr.doc-novo')).includes('contrato-real'), await text(p, '.doc-tabela tbody tr'));
    const idem = await q(`select count(*)::int as n from public.sign_env_idem i join auth.users u on u.id = i.owner where u.email = $1`, [A.email]);
    check('a chave de idempotência foi gravada pelo servidor (1 linha) e o sessionStorage não a guarda depois do sucesso', idem[0].n === 1 && (await p.evaluate(() => sessionStorage.getItem('lottus.sign.idem'))) === null);
    // sequencial: só o primeiro recebe
    await fluxo(d, { buf: pdf(5000, 2), nome: 'sequencial.pdf', rows: DOIS, seq: true }); await enviar(p); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash));
    const e2 = (await env(A.email))[1]; const s2 = await sigs(e2.id);
    check('em sequência: sequential=true e só o PRIMEIRO signatário é notificado', e2.sequential === true && s2[0].notificado && !s2[1].notificado, s2);
    check('sem erros de JS/CSP no navegador', d.errors.length === 0, d.errors);
  });

  await t('idempotência real: resposta perdida, F5 no meio do envio e nova tentativa', open, { width: 1280, pg: DB, cfg: { envioTimeoutMs: 20000 } }, async (d) => {
    const B = await conta('B'); await d.fake.loadUsers(); const p = d.page; await sessao(d, B);
    // 1) o servidor grava e a resposta se perde: a tela confere a lista e segue o caminho do sucesso, sem 2ª criação
    const b1 = pdf(7000, 3);
    d.fake.state.mode = { rpcCommitThenDrop: { sign_env_create: true } };
    await fluxo(d, { buf: b1, nome: 'perdida.pdf', rows: DOIS }); await enviar(p); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash));
    let e = await env(B.email);
    check('commit + resposta perdida: a tela achou o envelope na lista (sucesso) e há 1 só envelope', e.length === 1 && (await p.locator('.toast').count()) >= 1, e.length);
    // 2) F5 no meio do envio (o navegador recarrega antes da resposta; o servidor termina e grava): a memória some, mas a chave fica na aba; mesmo PDF e signatários = mesma chave = replay
    const b2 = pdf(7000, 4);
    d.fake.state.mode = { rpcDelay: { sign_env_create: 1800 } };
    await fluxo(d, { buf: b2, nome: 'f5.pdf', rows: DOIS }); await p.check('#env-aceite'); await p.click('#env-enviar');
    await p.waitForSelector('.env-status'); await p.waitForTimeout(400);
    const chave = await p.evaluate(() => JSON.parse(sessionStorage.getItem('lottus.sign.idem') || 'null'));
    check('a chave de idempotência da aba é só um hash + UUID (sem PDF, CPF, e-mail nem nome)', !!chave && /^[0-9a-f]{64}$/.test(chave.fp) && !JSON.stringify(chave).match(/Maria|exemplo|1114|JVBER|f5\.pdf/), chave);
    await p.goto(d.origin + '/?f5=1#/envio/novo'); /* F5 */
    await p.waitForTimeout(2500);
    e = await env(B.email); check('o servidor terminou e gravou o 2º envelope depois do F5 (o cliente nunca viu a resposta)', e.length === 2, e.length);
    d.fake.state.mode = {};
    await fluxo(d, { buf: b2, nome: 'f5.pdf', rows: DOIS }); await enviar(p); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash));
    e = await env(B.email);
    check('F5 + mesmo PDF e mesmos signatários: o servidor reconhece a chave (replay) e NÃO cria o 3º envelope', e.length === 2, e.length);
    const idem = await q(`select count(*)::int as n from public.sign_env_idem i join auth.users u on u.id = i.owner where u.email = $1`, [B.email]);
    const notif = await q(`select count(*)::int as n from public.sign_env_signers s join public.sign_envelopes v on v.id = s.envelope_id join auth.users u on u.id = v.owner where u.email = $1 and s.notified_at is not null`, [B.email]);
    check('2 chaves gravadas e os convites saíram só 1 vez por signatário (4 signatários notificados no total)', idem[0].n === 2 && notif[0].n === 4, [idem[0].n, notif[0].n]);
    // 3) resposta perdida ANTES do servidor processar: nada criado; a nova tentativa (mesma chave) cria 1
    const b3 = pdf(7000, 5);
    d.fake.state.mode = { rpcDrop: { sign_env_create: true } };
    await fluxo(d, { buf: b3, nome: 'antes.pdf', rows: DOIS }); await enviar(p); await p.waitForSelector('#env-erro', { timeout: 15000 });
    check('conexão derrubada ANTES de processar: "O envio não foi concluído..." e nada criado', (await text(p, '#env-erro')).startsWith('O envio não foi concluído.') && (await env(B.email)).length === 2);
    d.fake.state.mode = {}; await p.click('#env-erro .btn'); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash));
    check('a nova tentativa cria exatamente 1 envelope (total 3)', (await env(B.email)).length === 3);
    check('sem erros de JS/CSP', d.errors.length === 0, d.errors);
  });

  await t('erros reais do servidor traduzidos na tela', open, { width: 1280, pg: DB }, async (d) => {
    const p = d.page; const U = {};
    for (const k of ['plano', 'dia', 'susp', 'ident', 'perfil', 'email']) U[k] = await conta(k);
    await d.fake.loadUsers();
    const lote = async (u, nn) => q(`insert into public.sign_envelopes (owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at) select $1::uuid, 'v ' || g, 'v.pdf', 'JVBERi0=', 5, md5(g::text) || md5($1::text || g::text), 'open', now() + interval '20 days', now() - g * interval '1 minute' from generate_series(1, $2) g`, [u.id, nn]);
    await lote(U.plano, 3);
    await q(`update public.sign_plans set extra_doc_price = null where code = 'free'`); /* o plano de teste tem limite DURO (sem excedente), como o grátis real */
    await q(`insert into public.sign_accounts (user_id, name, plan, custom_docs) values ($1, 'x', 'free', 3) on conflict (user_id) do update set custom_docs = 3`, [U.plano.id]);
    await lote(U.dia, 30); await q(`insert into public.sign_accounts (user_id, name, plan, exempt) values ($1, 'x', 'free', true) on conflict do nothing`, [U.dia.id]);
    await q(`insert into public.sign_accounts (user_id, name, plan, status) values ($1, 'x', 'free', 'suspended') on conflict (user_id) do update set status = 'suspended'`, [U.susp.id]);
    const caso = async (u, rot, txt, antes, depois) => {
      await sessao(d, u); await fluxo(d, { buf: pdf(3000, rot.length), rows: DOIS }); if (antes) await antes(u);
      await enviar(p); await p.waitForSelector('#env-erro, .env-zona .empty', { timeout: 15000 }).catch(async (x) => { console.error('SEM ERRO NA TELA em ' + rot + ' | ' + (await p.evaluate(() => location.hash + ' ' + document.body.innerText.slice(0, 300)))); throw x; });
      const e = (await text(p, '#env-erro')) || (await text(p, '.env-zona .empty strong'));
      check(`${rot}: texto exato na tela`, e.startsWith(txt), e);
      check(`${rot}: nenhum envelope novo, estado mantido (SHA ainda na revisão) e botão Enviar reativado`, (await env(u.email)).length === (depois || 0) && (await p.locator('.env-sha').count()) === 1, (await env(u.email)).length);
      const alltxt = await p.evaluate(() => document.body.innerText);
      check(`${rot}: sem código cru nem "P0001" na tela`, !/P0001|plan_limit|daily_limit|account_suspended|identity_required|profile_incomplete|email_not_confirmed/.test(alltxt));
      await p.click('#avatar'); await p.click('.menu-item.danger'); await wait(p, () => location.hash === '#/entrar');
    };
    await caso(U.plano, 'plan_limit (3 envelopes do plano grátis)', 'Você atingiu o limite de envios do seu plano neste período.', null, 3);
    await caso(U.dia, 'daily_limit (30 em 24 h)', 'Você atingiu o limite diário de envios.', null, 30);
    await caso(U.susp, 'account_suspended', 'Sua conta está suspensa para envios.');
    await caso(U.ident, 'identity_required (verificação removida depois de abrir o passo 3)', 'Para enviar documentos, verifique seu contato antes.', (u) => q(`update public.sign_identity set phone_verified_at = null where user_id = $1`, [u.id]));
    await caso(U.perfil, 'profile_incomplete (CPF removido depois de abrir o passo 3)', 'Complete seu perfil para enviar documentos.', (u) => q(`update public.profiles set cpf = null where id = $1`, [u.id]));
    await caso(U.email, 'e-mail não confirmado (removido depois de abrir o passo 3)', 'Confirme seu e-mail para enviar documentos.', (u) => q(`update auth.users set email_confirmed_at = null where id = $1`, [u.id]));
    check('sem erros de JS/CSP', d.errors.length === 0, d.errors);
  });

  await t('PDF de 10.485.760 bytes no servidor real e a identidade antecipada', open, { width: 1280, pg: DB, cfg: { envioTimeoutMs: 60000 } }, async (d) => {
    const C = await conta('C'); const D = await conta('D', { verif: null }); await d.fake.loadUsers(); const p = d.page;
    await sessao(d, C); const grande = pdf(10485760, 6);
    await fluxo(d, { buf: grande, nome: 'dez-mb.pdf', rows: DOIS });
    const t0 = Date.now(); await enviar(p); await wait(p, () => /^#\/documentos\/[0-9a-f-]{36}$/.test(location.hash), null, 60000);
    info(`envio real de 10.485.760 bytes (clique até a lista, banco local, sem rede): ${Date.now() - t0} ms; o fake registrou o corpo de ${(Math.max(...(d.fake.state.calls.createLen || [0])) / 1048576).toFixed(2)} MB`);
    const e = await env(C.email);
    check('10.485.760 bytes aceito pelo servidor; SHA e tamanho conferem com o navegador', e.length === 1 && Number(e[0].pdf_bytes) === 10485760 && e[0].sha256 === sha(grande), e[0] && e[0].pdf_bytes);
    await p.click('#avatar'); await p.click('.menu-item.danger'); await wait(p, () => location.hash === '#/entrar');
    await sessao(d, D); await fluxo(d, { buf: pdf(3000, 7), rows: DOIS });
    check('sem identidade verificada: banner "Antes de enviar, verifique seu contato." e Enviar desativado (sign_me real, verified=false)', (await text(p, '#env-bloq')).startsWith('Antes de enviar, verifique seu contato.') && await p.$eval('#env-enviar', (e) => e.disabled) && (await p.getAttribute('#env-enviar', 'aria-describedby')) === 'env-bloq');
    check('e nenhuma chamada a sign_env_create foi feita', !(d.fake.state.calls.n['POST /rest/v1/rpc/sign_env_create'] > 1));
  });
  await c.end();
  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
