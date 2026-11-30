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
const DB_MEIO = DB + '_meio';
const sec = (n) => res.lines.push('# ' + n);
const snap = async (db) => (await db.q(`select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as d, coalesce(p.proacl::text, '') as acl from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).reduce((m, x) => { m[x.sig] = x; return m; }, {});
const priv = async (db, sig, role) => (await db.q(`select has_function_privilege($1, ('public.' || $2)::regprocedure, 'execute') as ok`, [role, sig]))[0].ok;
const pubGrant = async (db, sig) => (await db.q(`select exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = ('public.' || $1)::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE') as ok`, [sig]))[0].ok;
const RPCS = [['sign_me', {}], ['sign_profile_save', { p: { name: 'Ana Souza', cpf: '' } }], ['sign_phone_send', { p_phone: '', p_channel: 'email' }], ['sign_phone_verify', { p_code: '000000' }], ['sign_cert_challenge', {}], ['sign_onboarding_done', {}]];
const SIGS = ['sign_me()', 'sign_profile_save(jsonb)', 'sign_phone_send(text,text)', 'sign_phone_verify(text)', 'sign_cert_challenge()', 'sign_onboarding_done()'];
const aalErr = (r) => r.status === 400 && /aal2_required/.test(r.msg);
const addF = (X, uid, status = 'verified') => X.q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo autenticador', 'totp', $2)`, [uid, status]);

(async () => {
  console.info('recriando bancos locais isolados (ANTES, DEPOIS, MEIO)...');
  reset('antes16'); reset('depois');
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/reset.sh'), ['depois'], { env: { ...process.env, SIGN_SCHEMA: process.env.SIGN_SCHEMA || '/root/sign-schema.sql', SIGN_DB: DB_MEIO, SIGN_SO_ATE: '1.6a' }, encoding: 'utf8' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-1-6-'));
  const A = await banco(process.env.SIGN_DB_ANTES), D = await banco(DB), M = await banco(DB_MEIO);
  // contas completas (perfil, CPF e e-mail verificado): 601 = com MFA verified; 602 = sem fator; 603 = só fator unverified; 604 = outro usuário com MFA (IDOR)
  for (const X of [A, D, M]) {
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

  await Promise.all([A, D, M].map((x) => x.close()));
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
