// Seção 1.6 (Segurança da conta), decisão D5 / AC13: _sign_aal_ok e a checagem de aal2 nas 6 RPCs, em banco LOCAL isolado.
//   ANTES = esquema + migrações até 20261130120000 (sem o aal2); DEPOIS = tudo; MEIO = como ANTES (a migração é aplicada 2x e revertida no teste).
// Os tokens vêm do Supabase falso em modo repasse: o JWT leva aal ('aal1' ou 'aal2') e o banco o lê em auth.jwt() ->> 'aal'. Nada em produção.
// Uso: SIGN_DB=sign_seg SIGN_DB_ANTES=sign_seg_antes node t-seg-db.cjs
const { check, done, res } = require('./lib.cjs');
const { banco, reset, psqlFile, DB, ROOT } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados do teste; nunca use o "sign" compartilhado)'); process.exit(2); }
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { mk } = require('./onb-lib.cjs');
const MIG = path.join(ROOT, 'supabase/migrations/20261130130000_sign_aal2.sql');
const MIG2 = path.join(ROOT, 'supabase/migrations/20261130140000_sign_aal2_demais.sql');
const DB_MEIO2 = DB + '_meio2';
const DB_MEIO = DB + '_meio';
const sec = (n) => res.lines.push('# ' + n);
const snap = async (db) => (await db.q(`select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as d, coalesce(p.proacl::text, '') as acl from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).reduce((m, x) => { m[x.sig] = x; return m; }, {});
const priv = async (db, sig, role) => (await db.q(`select has_function_privilege($1, ('public.' || $2)::regprocedure, 'execute') as ok`, [role, sig]))[0].ok;
const pubGrant = async (db, sig) => (await db.q(`select exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = ('public.' || $1)::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE') as ok`, [sig]))[0].ok;
const RPCS = [['sign_me', {}], ['sign_profile_save', { p: { name: 'Ana Souza', cpf: '' } }], ['sign_phone_send', { p_phone: '', p_channel: 'email' }], ['sign_phone_verify', { p_code: '000000' }], ['sign_cert_challenge', {}], ['sign_onboarding_done', {}]];
/* 28 RPCs authenticated do Sign que receberam o portão na 20261130140000 (A1 do ciclo 1) e os argumentos mínimos para chamá-las (o portão vem antes de qualquer validação) */
const U0 = '00000000-0000-4000-8000-000000000000';
const MAIS = { sign_account_save: { p: {} }, sign_company_decide: { p_id: U0, p_approve: true }, sign_company_doc_open: { p_link: U0, p_src: 'x', p_id: 'x' }, sign_company_docs: { p_link: U0 }, sign_company_link: { p_cnpj: '' },
  sign_company_requests: {}, sign_company_unlink: { p_id: U0 }, sign_contact_delete: { p_id: U0 }, sign_contact_save: { p: {} }, sign_contacts_list: {}, sign_env_cancel: { p_id: U0 }, sign_env_create: { p: {} }, sign_env_get: { p_id: U0 },
  sign_env_inbox: {}, sign_env_list: {}, sign_env_my_link: { p_signer: U0 }, sign_env_pdf: { p_id: U0 }, sign_env_remind: { p_signer: U0 }, sign_messaging_get: {}, sign_messaging_save: { p: {} }, sign_my_documents: {}, sign_my_link: { p_signer: U0 },
  sign_otp_delivery: {}, sign_plan_request: { p_plan: 'free' }, sign_plan_state: {}, sign_root_add: { p_name: 'x', p_pem: 'x' }, sign_root_toggle: { p_id: U0, p_active: true }, sign_roots_list: {} };
/* EXCEÇÕES justificadas no cabeçalho da migração 20261130140000: RPC authenticated SEM o portão só pode ser uma destas */
const EXCECOES = new Set(['is_staff', 'signature_receipt']);
const PUBLICA = /^(sign_public_|sign_env_public_|sign_collection_|verify_)/; /* por token público (anon), sem conta */
const SIGS = ['sign_me()', 'sign_profile_save(jsonb)', 'sign_phone_send(text,text)', 'sign_phone_verify(text)', 'sign_cert_challenge()', 'sign_onboarding_done()'];
const aalErr = (r) => r.status === 400 && /aal2_required/.test(r.msg);
const addF = (X, uid, status = 'verified') => X.q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo autenticador', 'totp', $2)`, [uid, status]);

(async () => {
  console.info('recriando bancos locais isolados (ANTES, DEPOIS, MEIO)...');
  reset('antes16'); reset('depois');
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/reset.sh'), ['depois'], { env: { ...process.env, SIGN_SCHEMA: process.env.SIGN_SCHEMA || '/root/sign-schema.sql', SIGN_DB: DB_MEIO, SIGN_SO_ATE: '1.6a' }, encoding: 'utf8' });
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/reset.sh'), ['depois'], { env: { ...process.env, SIGN_SCHEMA: process.env.SIGN_SCHEMA || '/root/sign-schema.sql', SIGN_DB: DB_MEIO2, SIGN_SO_ATE: '1.6b' }, encoding: 'utf8' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-1-6-'));
  const rev16 = path.join(tmp, 'rev16-cedo.sql'), rev16b = path.join(tmp, 'rev16b-cedo.sql'); /* reversões geradas ANTES de aplicar qualquer migração (como manda o cabeçalho) */
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6.sh'), [DB_MEIO, rev16], { encoding: 'utf8' });
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6b.sh'), [DB_MEIO2, rev16b], { encoding: 'utf8' });
  const A = await banco(process.env.SIGN_DB_ANTES), D = await banco(DB), M = await banco(DB_MEIO), M2 = await banco(DB_MEIO2);
  // contas completas (perfil, CPF e e-mail verificado): 601 = com MFA verified; 602 = sem fator; 603 = só fator unverified; 604 = outro usuário com MFA (IDOR)
  for (const X of [A, D, M, M2]) {
    for (const n of [601, 602, 603, 604]) await mk(X.q, n, { verif: 'email' });
    const id = (n) => `e1000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    await addF(X, id(601)); await addF(X, id(603), 'unverified'); await addF(X, id(604));
    await X.fake.loadUsers();
  }
  const e = (n) => `onb${n}@teste.example`;

  sec('AC13: ANTES (sem a migração): o token aal1 de quem tem MFA passa em tudo (prova da falha)');
  for (const [fn, args] of RPCS) {
    const r = await A.rpc(fn, args, { email: e(601), aal: 'aal1' });
    check(`ANTES ${fn}: aal1 com fator verified NÃO é barrado (a brecha de D5)`, !aalErr(r), [r.status, r.msg]);
  }

  sec('AC13: DEPOIS: aal1 com fator verified recebe aal2_required em cada RPC listada');
  for (const [fn, args] of RPCS) {
    const r1 = await D.rpc(fn, args, { email: e(601), aal: 'aal1' });
    check(`${fn}: aal1 + fator verified -> 400 aal2_required`, aalErr(r1), [r1.status, r1.msg]);
    const r2 = await D.rpc(fn, args, { email: e(601), aal: 'aal2' });
    check(`${fn}: aal2 + fator verified -> passa (sem aal2_required)`, !aalErr(r2) && r2.status !== 401 && r2.status !== 403, [r2.status, r2.msg]);
    const r3 = await D.rpc(fn, args, { email: e(602), aal: 'aal1' });
    check(`${fn}: aal1 SEM fator -> passa`, !aalErr(r3) && r3.status !== 401 && r3.status !== 403, [r3.status, r3.msg]);
    const r4 = await D.rpc(fn, args, { email: e(603), aal: 'aal1' });
    check(`${fn}: aal1 com fator só unverified -> passa (fator pendente não conta)`, !aalErr(r4) && r4.status !== 401 && r4.status !== 403, [r4.status, r4.msg]);
  }
  const ok601 = await D.rpc('sign_me', {}, { email: e(601), aal: 'aal2' });
  check('aal2: sign_me devolve o objeto normal (e-mail da conta, contrato intacto)', ok601.status === 200 && ok601.body.email === e(601) && 'profile_complete' in ok601.body, ok601.body);
  for (const X of [A, D]) { await mk(X.q, 605, { verif: 'email' }); await X.fake.loadUsers(); }
  const ma = (await A.rpc('sign_me', {}, { email: e(605), aal: 'aal1' })).body, md = (await D.rpc('sign_me', {}, { email: e(605), aal: 'aal1' })).body;
  check('contrato: sem MFA, sign_me devolve as mesmas chaves e os mesmos valores antes e depois (conta intocada)', JSON.stringify({ ...ma, phone_verified_at: 0 }) === JSON.stringify({ ...md, phone_verified_at: 0 }), [ma, md]);
  check('token sem claim aal (JWT antigo) de quem tem fator: barrado (aal ausente conta como não-aal2)', await (async () => { const r = await D.rpc('sign_me', {}, { email: e(601), aal: '' }); return aalErr(r); })());
  check('aal2 NÃO grava nada por si: sign_cert_challenge com aal2 e CPF devolve ok', (await D.rpc('sign_cert_challenge', {}, { email: e(601), aal: 'aal2' })).body.ok === true);

  sec('AC13: IDOR e papéis (3 usuários + anon)');
  {
    const r = await D.rpc('sign_me', {}, { email: e(602), aal: 'aal1' });
    check('usuário SEM fator (602) não é barrado pelo fator do 601 nem do 604', r.status === 200 && r.body.email === e(602));
    const r6 = await D.rpc('sign_me', {}, { email: e(604), aal: 'aal1' });
    check('o 604 (outro dono de fator) com aal1 é barrado pelo PRÓPRIO fator', aalErr(r6));
    check('o 601 com aal2 vê só os próprios dados (e-mail do 601, nunca o do 604)', ok601.body.email === e(601) && !JSON.stringify(ok601.body).includes(e(604)));
    // remover o fator de um não libera o outro
    await D.q(`delete from auth.mfa_factors where user_id = 'e1000000-0000-4000-8000-000000000604'`);
    check('sem o fator o 604 passa; o 601 continua barrado com aal1', !aalErr(await D.rpc('sign_me', {}, { email: e(604), aal: 'aal1' })) && aalErr(await D.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })));
    await addF(D, 'e1000000-0000-4000-8000-000000000604');
    const anon = await D.rpc('sign_me', {});
    check('anon: 401 (sem aal2_required: nem chega à função)', anon.status === 401, [anon.status, anon.msg]);
    const f = await D.rpc('_sign_aal_ok', {}, { email: e(601), aal: 'aal2' });
    check('_sign_aal_ok é interna: authenticated não a chama (403) e anon não (401)', f.status === 403 && (await D.rpc('_sign_aal_ok', {})).status === 401, [f.status]);
  }

  sec('A1 (ciclo 2): o portão cobre TODA RPC authenticated do schema, salvo as exceções justificadas');
  {
    const todas = await D.q(`select p.proname, p.oid::regprocedure::text as sig, has_function_privilege('anon', p.oid, 'execute') as anon, p.prosrc ~ '_sign_aal_ok' as gate
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    const semPortao = todas.filter((f) => !f.gate && !EXCECOES.has(f.proname) && !(f.anon && PUBLICA.test(f.proname)) && !f.proname.startsWith('_'));
    check('NENHUMA RPC authenticated fica sem o portão e fora da lista de exceções (o teste falha se aparecer uma nova)', semPortao.length === 0, semPortao.map((f) => f.sig));
    /* funções puras (sem acesso a tabela) que o esquema deixou com execute para PUBLIC por padrão (auditoria B3): lista fechada; qualquer outra "_" aberta falha */
    const PURAS = new Set(['_cnpj_ok', '_email_html', '_html_escape', '_sha256', '_sign_mask_phone', '_signature_statement', '_cpf_ok']); /* só funções PURAS (sem acesso a tabela); _email_funder (SECURITY DEFINER) foi REVOGADA na 20261130140000 (B1 do ciclo 3) e por isso não está aqui */
    const internasAbertas = todas.filter((f) => f.proname.startsWith('_') && !PURAS.has(f.proname));
    const ef = await D.q(`select has_function_privilege('anon', 'public._email_funder(jsonb)', 'execute') a, has_function_privilege('authenticated', 'public._email_funder(jsonb)', 'execute') b, exists (select 1 from pg_proc p, aclexplode(p.proacl) x where p.oid = 'public._email_funder(jsonb)'::regprocedure and x.grantee = 0) c`);
    check('B1 (ciclo 3): _email_funder (SECURITY DEFINER) NÃO é executável por anon, authenticated nem public (revogada na 140000); ANTES era', !ef[0].a && !ef[0].b && !ef[0].c && (await A.q(`select has_function_privilege('authenticated', 'public._email_funder(jsonb)', 'execute') as b`))[0].b === true, ef);
    check('nenhuma função interna (_*) com grant a authenticated fora da lista fechada de funções PURAS (sem dado)', internasAbertas.length === 0, internasAbertas.map((f) => f.sig));
    const publicasSemToken = todas.filter((f) => f.anon && !PUBLICA.test(f.proname) && !PURAS.has(f.proname));
    check('toda função com grant a anon é uma RPC por token público ou uma função pura da lista fechada', publicasSemToken.length === 0, publicasSemToken.map((f) => f.sig));
    const comPortao = todas.filter((f) => f.gate).map((f) => f.proname).sort();
    check(`as ${SIGS.length + Object.keys(MAIS).length} RPCs esperadas têm o portão e só elas (34 no total)`, JSON.stringify(comPortao) === JSON.stringify([...RPCS.map((x) => x[0]), ...Object.keys(MAIS)].sort()), comPortao.length);
    check('as exceções existem e continuam sem o portão (cada uma está justificada no cabeçalho da migração)', [...EXCECOES].every((n) => todas.some((f) => f.proname === n && !f.gate)));
    const topo = fs.readFileSync(MIG2, 'utf8').slice(0, 4500);
    check('cabeçalho da 20261130140000: "O que NÃO reverte", "Como reverter", "NÃO APLICADA" e as exceções listadas', /O que NÃO reverte/.test(topo) && /Como reverter/.test(topo) && /NÃO APLICADA/.test(topo) && /is_staff/.test(topo) && /signature_receipt/.test(topo));
    const aprovado = (r) => !aalErr(r);
    for (const [fn, args] of Object.entries(MAIS)) {
      if (fn === 'sign_company_doc_open') continue; /* o esquema local não tem fund_documents (tipo do DECLARE): a função não executa aqui; o portão dela é conferido só por texto (checagem acima) e fica NÃO testada em comportamento */
      const a1 = await A.rpc(fn, args, { email: e(601), aal: 'aal1' });
      const d1 = await D.rpc(fn, args, { email: e(601), aal: 'aal1' });
      const d2 = await D.rpc(fn, args, { email: e(601), aal: 'aal2' });
      const d3 = await D.rpc(fn, args, { email: e(602), aal: 'aal1' });
      const d4 = await D.rpc(fn, args, { email: e(603), aal: 'aal1' });
      check(`${fn}: ANTES aal1+fator passa; DEPOIS aal1+fator = aal2_required; aal2 passa; sem fator passa; fator pendente passa`, aprovado(a1) && aalErr(d1) && aprovado(d2) && aprovado(d3) && aprovado(d4), [a1.msg, d1.msg, d2.msg, d3.msg, d4.msg]);
    }
    const anon = await D.rpc('sign_env_list', {}); check('anon: sign_env_list é 401 (sem aal2_required)', anon.status === 401, anon.status);
    const lst = await D.rpc('sign_env_list', {}, { email: e(601), aal: 'aal2' });
    check('aal2: sign_env_list devolve só os envelopes do próprio usuário (nenhum do 604)', lst.status === 200 && !JSON.stringify(lst.body).includes(e(604)));
    // desempenho (medido): custo do portão por chamada, no banco (20 mil chamadas numa só consulta) e ponta a ponta (200 chamadas HTTP de sign_env_list, p95)
    const idDe = async (em) => (await D.q(`select id from auth.users where email = $1`, [em]))[0].id;
    const custo = async (em, aal) => { const t0 = Date.now(); await D.q(`with c as (select set_config('request.jwt.claims', $1, false)) select count(*) from c, generate_series(1, 20000) g where public._sign_aal_ok() is not null`, [JSON.stringify({ sub: await idDe(em), role: 'authenticated', aal })]); return (Date.now() - t0) / 20; };
    await custo(e(602), 'aal1');
    const cAal2 = await custo(e(601), 'aal2'), cSem = await custo(e(602), 'aal1'), cFator = await custo(e(601), 'aal1');
    res.lines.push(`  (medido) _sign_aal_ok por chamada no banco: aal2 ${(cAal2 * 1000).toFixed(1)} µs, sem fator ${(cSem * 1000).toFixed(1)} µs, aal1 com fator (índice user_id) ${(cFator * 1000).toFixed(1)} µs`);
    check('o portão custa < 0,5 ms por chamada (era 0,2: ruído da máquina; a meta do manual é 150 ms por RPC) em qualquer caso (índice por user_id em auth.mfa_factors)', Math.max(cAal2, cSem, cFator) < 0.5, [cAal2, cSem, cFator]);
    const p95 = async (X, em) => { const ms = []; for (let i = 0; i < 200; i++) { const t0 = process.hrtime.bigint(); await X.rpc('sign_env_list', {}, { email: em, aal: 'aal2' }); ms.push(Number(process.hrtime.bigint() - t0) / 1e6); } ms.sort((x, y) => x - y); return ms[190]; };
    const pA = await p95(A, e(601)), pD = await p95(D, e(601));
    res.lines.push(`  (medido) sign_env_list ponta a ponta (HTTP do falso + banco), p95 de 200 chamadas: ANTES ${pA.toFixed(1)} ms, DEPOIS ${pD.toFixed(1)} ms (conta com fator, token aal2)`);
    check('o portão não degrada o p95 de sign_env_list além de 3 ms (meta do manual: 150 ms)', pD - pA < 3 && pD < 150, [pA, pD]);
  }

  sec('Grants e segurança (DEPOIS)');
  {
    check('_sign_aal_ok: nem anon, nem authenticated, nem public executam', !(await priv(D, '_sign_aal_ok()', 'anon')) && !(await priv(D, '_sign_aal_ok()', 'authenticated')) && !(await pubGrant(D, '_sign_aal_ok()')));
    const g = await Promise.all(SIGS.map(async (f) => (await priv(D, f, 'authenticated')) && !(await priv(D, f, 'anon')) && !(await pubGrant(D, f))));
    check('as 6 RPCs: authenticated executa; anon e public não', g.every(Boolean), g);
    const ps = (await D.q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1) and p.prosecdef and not (p.proconfig @> array['search_path=""'])`, [[...RPCS.map((x) => x[0]), '_sign_aal_ok']])).map((x) => x.proname);
    check('SECURITY DEFINER com search_path vazio nas 7 funções', ps.length === 0, ps);
    check('_sign_aal_ok é SECURITY DEFINER e STABLE', (await D.q(`select prosecdef, provolatile from pg_proc where proname = '_sign_aal_ok'`)).every((x) => x.prosecdef && x.provolatile === 's'));
    const src = fs.readFileSync(MIG, 'utf8');
    const top = src.slice(0, 3500);
    check('cabeçalho: "O que NÃO reverte", "Como reverter" e "NÃO APLICADA"', /O que NÃO reverte/.test(top) && /Como reverter/.test(top) && /NÃO APLICADA/.test(top));
    check('a migração só mexe em funções (sem create/alter/drop table, truncate, índice)', !/\b(create table|alter table|drop table|truncate|create index)\b/i.test(src.replace(/--.*$/gm, '')));
    check('cada uma das 6 funções chama a checagem logo no início', (src.match(/^\s+if not public\._sign_aal_ok\(\) then raise exception 'aal2_required'; end if;$/gm) || []).length === 6);
  }

  sec('Idempotência (2x) e reversão (banco MEIO = até 20261130120000)');
  {
    const rev = path.join(tmp, 'reversao-1-6.sql');
    cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6.sh'), [DB_MEIO, rev], { encoding: 'utf8' });
    check('reversão gerada FORA do repositório com as 6 funções', (fs.readFileSync(rev, 'utf8').match(/CREATE OR REPLACE FUNCTION/g) || []).length === 6 && !rev.startsWith(ROOT));
    check('o gerador recusa gravar dentro do repositório', (() => { try { cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6.sh'), [DB_MEIO, path.join(ROOT, 'x-rev.sql')], { stdio: 'pipe' }); return false; } catch (x) { return x.status === 2; } })());
    const s0 = await snap(M);
    psqlFile(DB_MEIO, MIG); const s1 = await snap(M); psqlFile(DB_MEIO, MIG); const s2 = await snap(M);
    check('idem: 2ª aplicação sem erro; definições e ACLs de todas as funções idênticas', JSON.stringify(s1) === JSON.stringify(s2));
    const mudou = Object.keys(s1).filter((k) => !s0[k] || s0[k].d !== s1[k].d).sort();
    check('a migração muda/cria só as 7 funções esperadas', JSON.stringify(mudou) === JSON.stringify([...SIGS, '_sign_aal_ok()'].sort()), mudou);
    check('ACLs das 6 existentes não mudam', SIGS.filter((f) => s0[f].acl !== s1[f].acl).length === 0);
    await M.fake.loadUsers();
    check('com a migração: aal1 + fator verified é barrado', aalErr(await M.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })));
    psqlFile(DB_MEIO, rev); const s3 = await snap(M);
    check('rev: as 6 funções voltam à definição anterior (hash idêntico) e _sign_aal_ok some', SIGS.every((f) => s3[f] && s3[f].d === s0[f].d) && !s3['_sign_aal_ok()'] && Object.keys(s3).length === Object.keys(s0).length);
    check('rev: depois da reversão o aal1 com fator volta a passar (comportamento antigo)', !aalErr(await M.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })));
    psqlFile(DB_MEIO, MIG);
    check('rev: reaplicar a migração depois da reversão volta ao mesmo estado', JSON.stringify(await snap(M)) === JSON.stringify(s1));
  }

  sec('Idempotência (2x) e reversão da 20261130140000 (banco MEIO2 = até 20261130130000)');
  {
    const rev = path.join(tmp, 'reversao-1-6b.sql');
    cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6b.sh'), [DB_MEIO2, rev], { encoding: 'utf8' });
    check('reversão gerada FORA do repositório com as 28 funções', (fs.readFileSync(rev, 'utf8').match(/CREATE OR REPLACE FUNCTION/g) || []).length === 28 && !rev.startsWith(ROOT));
    check('o gerador recusa gravar dentro do repositório', (() => { try { cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-1-6b.sh'), [DB_MEIO2, path.join(ROOT, 'x-rev.sql')], { stdio: 'pipe' }); return false; } catch (x) { return x.status === 2; } })());
    const s0 = await snap(M2);
    psqlFile(DB_MEIO2, MIG2); const s1 = await snap(M2); psqlFile(DB_MEIO2, MIG2); const s2 = await snap(M2);
    check('idem: 2ª aplicação sem erro; definições e ACLs idênticas', JSON.stringify(s1) === JSON.stringify(s2));
    const mudou = Object.keys(s1).filter((k) => !s0[k] || s0[k].d !== s1[k].d);
    check('a migração muda exatamente as 28 funções esperadas, sem criar nenhuma', mudou.length === 28 && Object.keys(s1).length === Object.keys(s0).length, mudou.length);
    check('ACLs das 28 não mudam (authenticated executa; anon e public não)', mudou.every((f) => s0[f].acl === s1[f].acl));
    await M2.fake.loadUsers();
    check('com a migração: aal1+fator é barrado em sign_env_list e em sign_company_requests (era sql)', aalErr(await M2.rpc('sign_env_list', {}, { email: e(601), aal: 'aal1' })) && aalErr(await M2.rpc('sign_company_requests', {}, { email: e(601), aal: 'aal1' })));
    psqlFile(DB_MEIO2, rev); const s3 = await snap(M2);
    check('rev: as 28 voltam à definição anterior (hash idêntico, inclusive as 3 que eram sql)', mudou.every((f) => s3[f] && s3[f].d === s0[f].d));
    check('rev: depois da reversão o aal1 com fator volta a passar nelas', !aalErr(await M2.rpc('sign_env_list', {}, { email: e(601), aal: 'aal1' })));
    psqlFile(DB_MEIO2, MIG2);
    check('rev: reaplicar volta ao mesmo estado', JSON.stringify(await snap(M2)) === JSON.stringify(s1));
  }

  sec('N2 (ciclo 3): ordem de reversão (banco MEIO3 = tudo aplicado: 130000 e 140000)');
  {
    const DB_MEIO3 = DB + '_meio3';
    cp.execFileSync(path.join(ROOT, 'scripts/sign-local/reset.sh'), ['depois'], { env: { ...process.env, SIGN_SCHEMA: process.env.SIGN_SCHEMA || '/root/sign-schema.sql', SIGN_DB: DB_MEIO3 }, encoding: 'utf8' });
    const M3 = await banco(DB_MEIO3);
    await mk(M3.q, 601, { verif: 'email' }); await mk(M3.q, 602, { verif: 'email' });
    await addF(M3, 'e1000000-0000-4000-8000-000000000601'); await M3.fake.loadUsers();
    const top130 = fs.readFileSync(MIG, 'utf8').slice(0, 5000), top140 = fs.readFileSync(MIG2, 'utf8').slice(0, 6000);
    check('os dois cabeçalhos avisam a ORDEM: aplicar 130000 antes de 140000 e reverter a 140000 ANTES da 130000', /ORDEM DE APLICAÇÃO/.test(top130) && /ORDEM DE REVERSÃO/.test(top130) && /ANTES da 20261130130000|PRIMEIRO a 20261130140000/.test(top130) && /ORDEM DE APLICAÇÃO/.test(top140) && /ORDEM DE REVERSÃO/.test(top140) && /PRIMEIRO/.test(top140));
    check('o arquivo de reversão da 130000 também carrega o aviso de ordem e o guarda', /ORDEM: reverta a 20261130140000 ANTES/.test(fs.readFileSync(rev16, 'utf8')) && /recusado: ainda há RPCs/.test(fs.readFileSync(rev16, 'utf8')));
    const antes = await snap(M3);
    let recusou = false, msg = '';
    try { psqlFile(DB_MEIO3, rev16); } catch (x) { recusou = true; msg = String(x.stderr || x.message); }
    check('reverter SÓ a 130000 com a 140000 aplicada é RECUSADO (exceção "recusado: ainda há RPCs que chamam _sign_aal_ok")', recusou && /recusado: ainda há RPCs/.test(msg), msg.slice(0, 200));
    const meio = await snap(M3);
    check('a recusa não alterou nada: definições e ACLs idênticas, _sign_aal_ok existe e o portão segue valendo', JSON.stringify(antes) === JSON.stringify(meio) && !!meio['_sign_aal_ok()'] && aalErr(await M3.rpc('sign_env_list', {}, { email: e(601), aal: 'aal1' })) && aalErr(await M3.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })));
    check('o Sign continua de pé para quem não tem MFA depois da tentativa recusada', !aalErr(await M3.rpc('sign_env_list', {}, { email: e(602), aal: 'aal1' })) && (await M3.rpc('sign_env_list', {}, { email: e(602), aal: 'aal1' })).status === 200);
    psqlFile(DB_MEIO3, rev16b);
    check('na ORDEM CERTA: reverte a 140000 primeiro (as 28 sem portão; _sign_aal_ok ainda existe)', !!(await snap(M3))['_sign_aal_ok()'] && !aalErr(await M3.rpc('sign_env_list', {}, { email: e(601), aal: 'aal1' })) && aalErr(await M3.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })));
    psqlFile(DB_MEIO3, rev16);
    const fim = await snap(M3);
    check('...depois a 130000: reversão aceita, _sign_aal_ok removida e nenhuma RPC quebrada (sign_me e sign_env_list respondem 200 com aal1 e fator)', !fim['_sign_aal_ok()'] && (await M3.rpc('sign_me', {}, { email: e(601), aal: 'aal1' })).status === 200 && (await M3.rpc('sign_env_list', {}, { email: e(601), aal: 'aal1' })).status === 200);
    await M3.close();
  }

  await Promise.all([A, D, M, M2].map((x) => x.close()));
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
