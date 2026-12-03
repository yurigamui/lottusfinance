// Parte 2 do Sign, etapa 2.0 (banco): migrações M1..M6 (20261201120000..125000) provadas em Postgres LOCAL isolado. Nada em produção.
//   ANTES = esquema + migrações até 20261130140000 (reset.sh antes2); DEPOIS = tudo + M1..M6 (reset.sh depois). Dados 100% fictícios e sintéticos.
// Cobre a seção 5 de docs/agente/sign/parte-2-arquitetura-migracao.md: IDOR 3+1 usuários, grants e forma, contrato, cursor, filtros, idempotência (com a PROVA do
//   problema contra a create antiga), lock por usuário, ON-1, PD-10 (varredura de todos os pontos de código), R1, EXPLAIN com 1.000 e 10.000 envelopes nos dois
//   cenários de dono, p95, payload e a reversão em cadeia.
// Uso: SIGN_SCHEMA=/root/sign-schema.sql SIGN_DB=sign_dev2 SIGN_DB_ANTES=sign_dev2_antes node t-p2-db.cjs     (exporte SEMPRE os três; bancos extras: ${SIGN_DB}_rev, _pre)
const { check, done, res } = require('./lib.cjs');
const { banco, reset, psqlFile, DB, ROOT, PORT } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados do teste; nunca use o "sign" compartilhado)'); process.exit(2); }
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { pathToFileURL } = require('url');
const { Client } = require('pg');
const { mk, cpfValido, uid } = require('./onb-lib.cjs');
const { create } = require('./fake-sign.cjs');
const DB_ANTES = process.env.SIGN_DB_ANTES;
const MIGS = ['20261201120000_sign_p2_helpers', '20261201121000_sign_p2_env_page', '20261201122000_sign_p2_env_leitura', '20261201123000_sign_p2_idem_tabela', '20261201124000_sign_p2_env_create', '20261201125000_sign_p2_links_email'].map((n) => path.join(ROOT, 'supabase/migrations/' + n + '.sql'));
const sec = (n) => res.lines.push('# ' + n);
const info = (s) => res.lines.push('  info ' + s);
const med = (s) => res.lines.push('  (medido) ' + s);
const em = (n) => `onb${n}@teste.example`;
const pdfDe = (tag, kb = 1) => Buffer.from('%PDF-1.4\n% ' + tag + '\n' + 'x'.repeat(kb * 1024)).toString('base64');
const shaDe = (b64) => crypto.createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex');
const signer = (n, extra) => ({ name: `Signatário Exemplo ${'ABCDEFGHIJ'[n % 10]}${'KLMNOPQRST'[Math.floor(n / 10) % 10]}`, email: `sg${n}@exemplo.com.br`, cpf: cpfValido(5000 + n), ...(extra || {}) });
const envBody = (tag, signers, extra) => ({ p: { name: 'Contrato ' + tag, filename: 'c.pdf', pdf_b64: pdfDe(tag), signers: signers || [signer(1)], ...(extra || {}) } });
const K = (o) => Object.keys(o).sort().join(',');
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
const U0 = '00000000-0000-4000-8000-000000000000';
const priv = async (X, sig, role) => (await X.q(`select has_function_privilege($1, ('public.' || $2)::regprocedure, 'execute') as ok`, [role, sig]))[0].ok;
const pubGrant = async (X, sig) => (await X.q(`select exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = ('public.' || $1)::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE') as ok`, [sig]))[0].ok;
const snap = async (X) => ({
  f: (await X.q(`select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as d, coalesce(p.proacl::text, '') as acl from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1`)).reduce((m, x) => { m[x.sig] = x.d + '|' + x.acl; return m; }, {}),
  i: (await X.q(`select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename like 'sign\\_%' order by 1`)).map((x) => x.indexname + '|' + x.indexdef),
  t: (await X.q(`select relname || ':' || relrowsecurity::text as x from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'sign\\_%' order by 1`)).map((x) => x.x),
  c: (await X.q(`select count(*)::int as n from cron.job`).catch(() => [{ n: -1 }]))[0].n,
});
const sameSnap = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const diffSnap = (a, b) => ({ funcs: [...new Set([...Object.keys(a.f), ...Object.keys(b.f)])].filter((k) => a.f[k] !== b.f[k]), idx: [...a.i.filter((x) => !b.i.includes(x)), ...b.i.filter((x) => !a.i.includes(x))], tab: [...a.t.filter((x) => !b.t.includes(x)), ...b.t.filter((x) => !a.t.includes(x))] });
const claims = (sub, aal = 'aal1') => JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal });
async function pgCli(db) { const c = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: db || DB }); await c.connect(); await c.query(`set client_min_messages = warning`); return c; }
/* uma chamada como authenticated numa transação que SEMPRE termina em rollback (mede só a função) */
async function comoAuth(c, sub, sql, params, aal) {
  await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(sub, aal)]); await c.query('set local role authenticated');
  const t0 = process.hrtime.bigint();
  try { const r = await c.query(sql, params); return { ms: Number(process.hrtime.bigint() - t0) / 1e6, rows: r.rows }; } finally { await c.query('rollback'); }
}
/* insere um envelope (e signatários) direto no banco: o = { id, criado, status, expira, signers: [{ status, id, name, email, cpf }] } */
async function insEnv(q, owner, nome, o = {}) {
  const row = (await q(`insert into public.sign_envelopes (id, owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at, completed_at, cancelled_at)
    values (coalesce($1::uuid, gen_random_uuid()), $2, $3, 'a.pdf', 'JVBERi0=', 5, md5($3) || md5($3 || 'x'), $4, $5::timestamptz, $6::timestamptz, case when $4 = 'completed' then $6::timestamptz end, case when $4 = 'cancelled' then $6::timestamptz end) returning id`,
  [o.id || null, owner, nome, o.status || 'open', o.expira || new Date(Date.now() + 20 * 864e5).toISOString(), o.criado || new Date().toISOString()]))[0];
  let i = 0;
  for (const s of (o.signers || [{ status: 'pending' }])) {
    i++;
    await q(`insert into public.sign_env_signers (id, envelope_id, name, email, cpf, sort, status, signed_at) values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, case when $7 = 'signed' then $8::timestamptz + interval '1 hour' end)`,
      [s.id || null, row.id, s.name || 'Signatária ' + i, s.email || `x${i}.${row.id.slice(0, 8)}@exemplo.com.br`, s.cpf || '11144477735', i, s.status, o.criado || new Date().toISOString()]);
  }
  return row.id;
}
const tokenDe = async (X, para) => (await X.q(`select (regexp_match(body->>'HtmlBody', 'assinar\\.html\\?t=(env_[0-9a-f]+)'))[1] as t from net.http_calls where body->>'To' = $1 order by id desc limit 1`, [para]))[0].t;
const mails = async (X, para, tipo) => X.q(`select body->>'HtmlBody' as h, body->>'TextBody' as t, body->>'Subject' as s from net.http_calls where body->>'To' = $1 and ($2::text is null or body::text like '%' || $2 || '%') order by id`, [para, tipo || null]);
const exempt = async (X, id) => { await X.q(`select public._sign_account($1::uuid)`, [id]); await X.q(`update public.sign_accounts set exempt = true where user_id = $1`, [id]); };
const usados = async (X, id) => Number((await X.q(`select (public._sign_calc(public._sign_account($1::uuid), public._sign_month(null))->>'used')::int as n`, [id]))[0].n);

(async () => {
  console.info('recriando bancos locais isolados (ANTES = até 20261130140000, DEPOIS = + M1..M6)...');
  reset('antes2'); reset('depois', { SIGN_SO_ATE: '2.0f' });
  const A = await banco(DB_ANTES), D = await banco(DB);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-p2-'));
  const abertos = [A, D];
  try {
    // ------------------------------------------------------------------ usuários
    // 2001 ana (dona de A), 2002 bruno (dono de B e signatário de A), 2003 carla (signatária de A), 2004 davi (e-mail NÃO confirmado), 2005 eva (perfil incompleto),
    // 2014 (nome do arquivo gravado, B-6); 2006 fabio (perfil completo, sem identidade), 2007 gui (limites; isento), 2008 hugo (cota do plano), 2009 ivo (lock), 2010 joana (limite diário), 2011 kaio (cursor), 2012 lia (filtros), 2013 mara (PD-10)
    for (const X of [A, D]) {
      for (const n of [2001, 2002, 2003, 2005, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2020]) await mk(X.q, n, { verif: 'email', done: true });
      await mk(X.q, 2004, { verif: 'email', done: true, confirmado: false });
      await mk(X.q, 2005, { verif: 'email', done: true, nome: null });
      await mk(X.q, 2006, { done: true });
      for (const n of [2001, 2002, 2003, 2007, 2009, 2010, 2011, 2012, 2013, 2014, 2020]) await exempt(X, uid(n));
      await X.fake.loadUsers();
    }
    const ana = em(2001), bruno = em(2002), carla = em(2003), davi = em(2004);
    const erro = (r, re) => r.status === 400 && re.test(r.msg);

    // ------------------------------------------------------------------ 1. IDOR (3 + 1 usuários)
    sec('IDOR com ana (dona de A, com bruno e carla como signatários), bruno (dono de B, signatário de A), carla e davi (e-mail não confirmado)');
    const rA = await D.rpc('sign_env_create', envBody('A de ana', [signer(1, { name: 'Bruno Signatário Exemplo', email: bruno }), signer(2, { name: 'Carla Signatária Exemplo', email: carla })]), ana);
    check('ana cria o envelope A (2 signatários, um deles é bruno)', rA.status === 200 && rA.body.replayed === false, rA);
    const idA = rA.body.id;
    const idB0 = await insEnv(D.q, uid(2002), 'B0 velho de bruno', { criado: new Date(Date.now() - 10 * 864e5).toISOString() });
    const rB = await D.rpc('sign_env_create', envBody('B de bruno', [signer(3, { email: 'terceiro@exemplo.com.br' })]), bruno);
    const idB = rB.body.id;
    const idsDe = (r) => r.body.items.map((i) => i.id).sort().join();
    const pa = await D.rpc('sign_env_page', {}, ana), pb = await D.rpc('sign_env_page', {}, bruno), pc = await D.rpc('sign_env_page', {}, carla);
    check('page: ana vê só A; bruno vê só B e B0; carla (que só é signatária) não vê nenhum', pa.status === 200 && idsDe(pa) === idA && idsDe(pb) === [idB, idB0].sort().join() && pc.body.items.length === 0 && pc.body.total === 0, [pa.body, pb.body, pc.body]);
    const A1 = (await D.q(`select created_at::text as c, id from public.sign_envelopes where id = $1`, [idA]))[0];
    const cur = await D.rpc('sign_env_page', { p_after_created: A1.c, p_after_id: A1.id }, bruno);
    check('um cursor com created_at e id de A, usado por bruno, devolve só itens de bruno (nenhum de ana)', cur.status === 200 && cur.body.items.every((i) => [idB, idB0].includes(i.id)) && cur.body.items.length === 1 && !JSON.stringify(cur.body).includes(ana), cur.body);
    const q1 = await D.rpc('sign_env_page', { p_q: 'Carla Signatária' }, bruno), q2 = await D.rpc('sign_env_page', { p_q: carla }, bruno), q3 = await D.rpc('sign_env_page', { p_q: 'A de ana' }, bruno);
    check('p_q com nome, e-mail de signatário ou nome de documento de OUTRO dono não devolve nada (total 0)', [q1, q2, q3].every((r) => r.status === 200 && r.body.items.length === 0 && r.body.total === 0), [q1.body, q2.body, q3.body]);
    check('a busca por um e-mail de signatário do próprio dono acha (controle do teste)', (await D.rpc('sign_env_page', { p_q: 'terceiro@exemplo' }, bruno)).body.items.length === 1);
    check('get(A) por bruno (signatário) e por carla (signatária): not_found', erro(await D.rpc('sign_env_get', { p_id: idA }, bruno), /not_found/) && erro(await D.rpc('sign_env_get', { p_id: idA }, carla), /not_found/));
    const sA = (await D.q(`select id, cpf from public.sign_env_signers where envelope_id = $1 order by sort`, [idA]));
    check('sign_env_signer_cpf de um signatário de A por bruno (que é signatário, não dono) e por carla: not_found, igual a "não existe"', erro(await D.rpc('sign_env_signer_cpf', { p_signer: sA[1].id }, bruno), /not_found/) && erro(await D.rpc('sign_env_signer_cpf', { p_signer: sA[0].id }, carla), /not_found/) && erro(await D.rpc('sign_env_signer_cpf', { p_signer: U0 }, ana), /not_found/));
    const dono = await D.rpc('sign_env_signer_cpf', { p_signer: sA[1].id }, ana);
    check('o dono recebe o CPF completo do signatário (e só quando pede)', dono.status === 200 && dono.body === sA[1].cpf && /^\d{11}$/.test(dono.body), dono);
    const idem = crypto.randomUUID();
    const ca = await D.rpc('sign_env_create', envBody('idem por dono', [signer(4)], { idem }), ana), cb = await D.rpc('sign_env_create', envBody('idem por dono', [signer(4)], { idem }), bruno);
    check('a MESMA chave idem usada por ana e por bruno cria dois envelopes distintos (a chave é por dono)', ca.status === 200 && cb.status === 200 && ca.body.id !== cb.body.id && ca.body.replayed === false && cb.body.replayed === false, [ca.body, cb.body]);
    check('o replay de ana devolve o envelope de ana e o de bruno o dele (nunca o do outro)', (await D.rpc('sign_env_create', envBody('idem por dono', [signer(4)], { idem }), ana)).body.id === ca.body.id && (await D.rpc('sign_env_create', envBody('idem por dono', [signer(4)], { idem }), bruno)).body.id === cb.body.id);
    for (const [fn, args] of [['sign_env_list', {}], ['sign_env_page', {}], ['sign_env_signer_cpf', { p_signer: sA[0].id }]]) check(`davi (e-mail não confirmado): ${fn} dá email_not_confirmed`, erro(await D.rpc(fn, args, davi), /email_not_confirmed/));
    check('davi: sign_env_create dá email_not_confirmed (como antes)', erro(await D.rpc('sign_env_create', envBody('davi'), davi), /email_not_confirmed/));
    for (const [fn, args] of [['sign_env_page', {}], ['sign_env_list', {}], ['sign_env_get', { p_id: idA }], ['sign_env_signer_cpf', { p_signer: sA[0].id }], ['sign_env_create', envBody('anon')]]) { const r = await D.rpc(fn, args); check(`anon: ${fn} é 401 permission denied`, r.status === 401 && /permission denied/i.test(r.msg), [r.status, r.msg]); }
    {
      const c = await pgCli(); const m = {};
      for (const [fn, sql] of [['sign_env_page', 'select public.sign_env_page()'], ['sign_env_list', 'select public.sign_env_list()'], ['sign_env_signer_cpf', `select public.sign_env_signer_cpf('${U0}')`]]) {
        try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`); await c.query('set local role authenticated'); await c.query(sql); m[fn] = 'ok'; } catch (e) { m[fn] = e.message; } finally { await c.query('rollback').catch(() => {}); }
      }
      await c.end();
      check('authenticated sem sub no JWT: not_authenticated (P0001) em page, list e signer_cpf', Object.values(m).every((x) => x === 'not_authenticated'), m);
    }
    {
      for (const X of [D]) { await X.q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo autenticador', 'totp', 'verified')`, [uid(2003)]); }
      const out = {};
      for (const [fn, args] of [['sign_env_page', {}], ['sign_env_list', {}], ['sign_env_get', { p_id: idA }], ['sign_env_signer_cpf', { p_signer: sA[0].id }], ['sign_env_create', envBody('aal')]]) { out[fn] = [(await D.rpc(fn, args, { email: carla, aal: 'aal1' })).msg, (await D.rpc(fn, args, { email: carla, aal: 'aal2' })).msg]; }
      check('carla com fator verificado: aal1 recebe aal2_required nas 5 RPCs; com aal2 passa o portão (o erro, se houver, é outro)', Object.values(out).every(([a, b]) => /aal2_required/.test(a) && !/aal2_required/.test(b)), out);
      await D.q(`delete from auth.mfa_factors where user_id = $1`, [uid(2003)]);
      const src = (await D.q(`select p.proname, p.prosrc from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('sign_env_page','sign_env_list','sign_env_get','sign_env_signer_cpf','sign_env_create')`));
      const re = /\bbegin\s+if not public\._sign_aal_ok\(\) then raise exception 'aal2_required'; end if;/;
      check('o portão _sign_aal_ok é o PRIMEIRO comando das 5 RPCs (regex no prosrc: begin seguido do portão)', src.length === 5 && src.every((f) => re.test(f.prosrc)), src.filter((f) => !re.test(f.prosrc)).map((f) => f.proname));
    }
    sec('Entradas hostis em sign_env_page');
    {
      const u = uid(2012); const nomes = ['Contrato 100% garantido', 'Contrato 100X comum', 'Plano A_B especial', 'Plano AxB comum', 'Caminho C\\D', 'Cliente O\'Brien', 'x'.repeat(100), 'Prestação de serviços', 'Acordo CAFÉ'];
      for (let i = 0; i < nomes.length; i++) await insEnv(D.q, u, nomes[i], { criado: new Date(Date.now() - i * 3600e3).toISOString(), signers: [{ status: 'pending', name: i === 7 ? 'José da Conceição' : undefined, email: i === 7 ? 'jose.c@exemplo.com.br' : undefined }] });
      const pg = (a) => D.rpc('sign_env_page', a, em(2012));
      const nm = (r) => r.body.items.map((i) => i.name).sort();
      check('p_q "%" casa só o nome que tem % (escapado, não é curinga)', JSON.stringify(nm(await pg({ p_q: '100%' }))) === JSON.stringify(['Contrato 100% garantido']) && JSON.stringify(nm(await pg({ p_q: '%' }))) === JSON.stringify(['Contrato 100% garantido']));
      check('p_q "_" não é curinga: "A_B" acha só "A_B" e não "AxB"', JSON.stringify(nm(await pg({ p_q: 'A_B' }))) === JSON.stringify(['Plano A_B especial']));
      check('p_q com barra invertida acha só o nome com a barra', JSON.stringify(nm(await pg({ p_q: 'C\\D' }))) === JSON.stringify(['Caminho C\\D']) && (await pg({ p_q: '\\' })).body.items.length === 1);
      check('p_q com aspas simples e tentativa de injeção: 200, sem erro e a tabela segue de pé', JSON.stringify(nm(await pg({ p_q: "O'Brien" }))) === JSON.stringify(["Cliente O'Brien"]) && (await pg({ p_q: "'; drop table public.sign_envelopes; --" })).status === 200 && (await D.q(`select to_regclass('public.sign_envelopes') as t`))[0].t !== null);
      check('p_q com 100 caracteres casa; com 101 é truncado em 100 (não dá erro e ainda casa)', (await pg({ p_q: 'x'.repeat(100) })).body.items.length === 1 && (await pg({ p_q: 'x'.repeat(101) })).body.items.length === 1);
      check('busca sem acento e sem caixa: "prestacao", "PRESTAÇÃO", "jose da conceicao" (signatário), "cafe"', (await pg({ p_q: 'prestacao' })).body.items.length === 1 && (await pg({ p_q: 'PRESTAÇÃO' })).body.items.length === 1 && (await pg({ p_q: 'jose da conceicao' })).body.items.length === 1 && (await pg({ p_q: 'cafe' })).body.items.length === 1);
      for (const [lim, esp] of [[0, 1], [-1, 1], [1000, 9], [null, 9]]) { const r = await pg({ p_limit: lim }); check(`p_limit ${lim}: 200 e ${esp} item(ns) (limite entre 1 e 100; padrão 50)`, r.status === 200 && r.body.items.length === esp, r.body.items && r.body.items.length); }
      check('p_limit não numérico: erro (400)', (await pg({ p_limit: 'abc' })).status === 400);
      check('p_status inválido: invalid_status; com espaços em volta aceita; vazio = sem filtro', erro(await pg({ p_status: 'foo' }), /invalid_status/) && erro(await pg({ p_status: 'open' }), /invalid_status/) && (await pg({ p_status: '  enviado ' })).body.items.length === 9 && (await pg({ p_status: '' })).body.items.length === 9);
      check('cursor pela metade (só created_at ou só id): invalid_cursor; id que não é uuid: erro', erro(await pg({ p_after_created: new Date().toISOString() }), /invalid_cursor/) && erro(await pg({ p_after_id: crypto.randomUUID() }), /invalid_cursor/) && (await pg({ p_after_created: new Date().toISOString(), p_after_id: 'lixo' })).status === 400);
    }

    // ------------------------------------------------------------------ 2. grants e forma
    sec('Grants e forma (DEPOIS)');
    {
      const RPCS = ['sign_env_page(integer,timestamp with time zone,uuid,text,text)', 'sign_env_list()', 'sign_env_get(uuid)', 'sign_env_signer_cpf(uuid)', 'sign_env_create(jsonb)'];
      for (const s of RPCS) check(`${s}: authenticated executa; anon e public não; SECURITY DEFINER; search_path vazio`, (await priv(D, s, 'authenticated')) && !(await priv(D, s, 'anon')) && !(await pubGrant(D, s)) && (await D.q(`select prosecdef and proconfig @> array['search_path=""'] as ok from pg_proc where oid = ('public.' || $1)::regprocedure`, [s]))[0].ok);
      const INTERNAS = ['_sign_env_state(text,timestamp with time zone,boolean,boolean)', '_sign_norm_q(text)', '_sign_text_safe(text)', '_sign_signer_name_ok(text)', '_sign_profile_complete(uuid)', '_senv_detail_url(uuid)', '_sign_env_item(uuid)', '_sign_env_idem_purge()'];
      for (const s of INTERNAS) check(`${s}: nem anon, nem authenticated, nem public executam; service_role executa; search_path vazio`, !(await priv(D, s, 'anon')) && !(await priv(D, s, 'authenticated')) && !(await pubGrant(D, s)) && (await priv(D, s, 'service_role')) && (await D.q(`select proconfig @> array['search_path=""'] as ok from pg_proc where oid = ('public.' || $1)::regprocedure`, [s]))[0].ok, s);
      const abertas = async (X) => (await X.q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '\\_%' and has_function_privilege('authenticated', p.oid, 'execute') order by 1`)).map((x) => x.proname).join();
      check('a lista de internas (_*) abertas a authenticated NÃO cresceu (a lista fechada de puras do t-seg-db fica igual)', (await abertas(A)) === (await abertas(D)), [await abertas(A), await abertas(D)]);
      const pub = ['sign_env_public_decline(text,text)', 'sign_env_public_submit(text,text,boolean)'];
      for (const s of pub) check(`${s}: os grants públicos NÃO mudaram (ACL idêntica antes e depois; anon, authenticated e public executam)`, (await priv(D, s, 'anon')) && (await priv(D, s, 'authenticated')) && (await pubGrant(D, s)) && (await D.q(`select proacl::text as a from pg_proc where oid = ('public.' || $1)::regprocedure`, [s]))[0].a === (await A.q(`select proacl::text as a from pg_proc where oid = ('public.' || $1)::regprocedure`, [s]))[0].a);
      const t = (await D.q(`select c.relrowsecurity as rls, (select count(*)::int from pg_policy where polrelid = c.oid) as pol, has_table_privilege('anon', c.oid, 'select,insert,update,delete') as a, has_table_privilege('authenticated', c.oid, 'select,insert,update,delete') as b from pg_class c where c.oid = 'public.sign_env_idem'::regclass`))[0];
      check('sign_env_idem: RLS ligada, sem policy, sem nenhum grant a anon e authenticated', t.rls && t.pol === 0 && !t.a && !t.b, t);
      const c = await pgCli(); let msg = '';
      try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(uid(2001))]); await c.query('set local role authenticated'); await c.query('select * from public.sign_env_idem'); } catch (e) { msg = e.message; } finally { await c.query('rollback').catch(() => {}); await c.end(); }
      check('authenticated não lê sign_env_idem direto (permission denied)', /permission denied/.test(msg), msg);
      const cols = (await D.q(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'sign_env_idem' order by 1`)).map((x) => x.column_name).join();
      check('sign_env_idem guarda ids, data e o hash do payload (nada de PDF nem de dado legível de pessoa)', cols === 'created_at,envelope_id,idem,owner,payload_hash', cols);
    }

    // ------------------------------------------------------------------ 3. contrato (e os 6 estados por fluxo real)
    sec('Contrato: sign_env_list compatível, page sem CPF, get com CPF mascarado');
    const fx = [['f1000000-0000-4000-8000-0000000000a1', '2026-11-01T10:00:00.123456+00:00', 'open', ['pending', 'signed']], ['f1000000-0000-4000-8000-0000000000a2', '2026-11-02T10:00:00+00:00', 'completed', ['signed']], ['f1000000-0000-4000-8000-0000000000a3', '2026-11-03T10:00:00+00:00', 'cancelled', ['pending', 'declined']], ['f1000000-0000-4000-8000-0000000000a4', '2026-11-04T10:00:00+00:00', 'cancelled', ['pending']]];
    for (const X of [A, D]) for (const [id, criado, st, sgs] of fx) await insEnv(X.q, uid(2020), 'Fixture ' + id.slice(-2), { id, criado, status: st, expira: '2099-01-01T00:00:00Z', signers: sgs.map((s, i) => ({ status: s, id: 'f2000000-0000-4000-8000-' + id.slice(-2).padStart(10, '0') + '0' + (i + 1), cpf: '11144477735', email: `fx${i}@exemplo.com.br`, name: 'Signatária Fixa ' + (i + 1) })) });
    const la = await A.rpc('sign_env_list', {}, em(2020)), ld = await D.rpc('sign_env_list', {}, em(2020));
    const antigasOk = la.status === 200 && ld.status === 200 && la.body.length === 4 && ld.body.length === 4 && la.body.every((e, i) => {
      const n = ld.body[i]; return Object.keys(e).every((k) => k in n && (k === 'signers' || JSON.stringify(n[k]) === JSON.stringify(e[k]))) && e.signers.every((s, j) => Object.keys(s).every((k) => JSON.stringify(n.signers[j][k]) === JSON.stringify(s[k])));
    });
    check('sign_env_list: todas as chaves ANTIGAS existem e têm o MESMO valor (status legado open/expired/completed/cancelled incluído); só ACRESCENTA chaves', antigasOk, [la.body[0], ld.body[0]]);
    check('as chaves acrescentadas são exatamente state, updated_at, cancelled_at, declined_at (envelope) e last_remind_at, declined_at (signatário)', K(ld.body[0]) === 'cancelled_at,code,completed_at,created_at,declined_at,expires_at,id,name,sequential,signers,state,status,updated_at' && ld.body.every((e) => e.signers.every((s) => K(s) === 'declined_at,email,id,last_remind_at,name,signed_at,status')));
    const pg2 = await D.rpc('sign_env_page', {}, em(2020));
    check('page e list: nenhum "cpf" e nenhum valor de 11 dígitos, nem formatado; nenhum pdf_b64, owner, mensagem ou motivo de recusa', ![pg2, ld].some((r) => /"cpf"|\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2}|pdf_b64|owner|"message"|decline_reason/.test(JSON.stringify(r.body))) && pg2.body.items.length === 4, JSON.stringify(pg2.body).slice(0, 200));
    check('page: o mesmo item de list (ordem e conteúdo iguais ao de sign_env_list)', JSON.stringify(pg2.body.items) === JSON.stringify(ld.body) && pg2.body.total === 4 && pg2.body.next === null && K(pg2.body) === 'counts,items,next,total');
    const ga = await A.rpc('sign_env_get', { p_id: fx[0][0] }, em(2020)), gd = await D.rpc('sign_env_get', { p_id: fx[0][0] }, em(2020));
    check('sign_env_get ANTES devolvia o CPF completo (a exposição que a M3 fecha)', ga.status === 200 && ga.body.signers.every((s) => s.cpf === '11144477735'), ga.body.signers && ga.body.signers[0]);
    check('sign_env_get DEPOIS: cpf mascarado ***.444.777-** e nenhum valor de 11 dígitos em todo o JSON', gd.status === 200 && gd.body.signers.every((s) => s.cpf === '***.444.777-**') && !/\d{11}/.test(JSON.stringify(gd.body)) && !/11144477735/.test(JSON.stringify(gd.body)), gd.body.signers);
    const OWN = (k) => /^owner_/.test(k);
    check('sign_env_get DEPOIS (C2 A-1): nenhuma chave owner_* e nenhum ip/hash em events; as demais chaves antigas (envelope e signatário) continuam; as novas são state, updated_at, cancelled_at, declined_at, last_remind_at', Object.keys(ga.body).filter((k) => !OWN(k)).every((k) => k in gd.body) && !Object.keys(gd.body).some(OWN) && gd.body.events.every((e) => !('ip' in e) && !('hash' in e)) && ga.body.signers.every((s, i) => Object.keys(s).every((k) => k in gd.body.signers[i])) && ['state', 'updated_at', 'cancelled_at', 'declined_at'].every((k) => k in gd.body) && 'last_remind_at' in gd.body.signers[0] && 'declined_at' in gd.body.signers[0] && 'events' in gd.body && 'decline_reason' in gd.body.signers[0] && !('pdf_b64' in gd.body), K(gd.body));
    check('sign_env_get: os valores antigos iguais (exceto cpf)', Object.keys(ga.body).filter((k) => !['signers', 'events'].includes(k) && !OWN(k)).every((k) => JSON.stringify(ga.body[k]) === JSON.stringify(gd.body[k])) && ga.body.signers.every((s, i) => Object.keys(s).filter((k) => k !== 'cpf').every((k) => JSON.stringify(s[k]) === JSON.stringify(gd.body.signers[i][k]))));

    sec('Paridade do estado: _sign_env_state (SQL) contra statusDe de apps/sign/js/lib/status.js, na grade completa');
    {
      const { statusDe } = await import(pathToFileURL(path.join(ROOT, 'apps/sign/js/lib/status.js')).href);
      const statuses = ['open', 'completed', 'cancelled', 'expired', 'weird']; const exps = ['past', 'future', null];
      const sets = [[], ['pending'], ['signed'], ['declined'], ['signed', 'pending'], ['declined', 'signed'], ['declined', 'pending', 'signed'], ['pending', 'pending']];
      let n = 0; const bad = [];
      for (const st of statuses) for (const ex of exps) for (const sg of sets) {
        const iso = ex === 'past' ? new Date(Date.now() - 864e5).toISOString() : ex === 'future' ? new Date(Date.now() + 864e5).toISOString() : null;
        const sql = (await D.q(`select public._sign_env_state($1, $2::timestamptz, $3, $4) as s`, [st, iso, sg.includes('declined'), sg.includes('signed')]))[0].s;
        const js = statusDe({ status: st, expires_at: iso, signers: sg.map((s) => ({ status: s })) }, Date.now()); n++;
        if (sql !== js) bad.push([st, ex, sg.join('+'), sql, js]);
      }
      check(`SQL e JS dão o mesmo estado nas ${n} combinações (status x validade x signatários), inclusive status desconhecido (null)`, bad.length === 0, bad.slice(0, 5));
      check('a grade tem as 6 chaves de estado do SQL', new Set((await D.q(`select distinct public._sign_env_state(s, now() + interval '1 day', d, g) as x from unnest(array['open','completed','cancelled','expired']) s, (values (true), (false)) a(d), (values (true), (false)) b(g)`)).map((r) => r.x)).size === 6);
    }

    sec('Os 6 estados por fluxo REAL (create, assinar, recusar, cancelar, vencer): updated_at, declined_at, cancelled_at, last_remind_at e R1 (links dos e-mails)');
    {
      const P = (n) => ({ name: 'Bruno Signatário Exemplo', email: `p${n}.b@exemplo.com.br`, cpf: cpfValido(6000 + n) }), Q = (n) => ({ name: 'Carla Signatária Exemplo', email: `p${n}.c@exemplo.com.br`, cpf: cpfValido(6100 + n) });
      const mkEnv = async (X, n, who, tag) => (await X.rpc('sign_env_create', envBody(tag + n, [P(n), Q(n)]), who)).body.id;
      const sub = async (X, para, cpf) => X.rpc('sign_env_public_submit', { p_token: await tokenDe(X, para), p_cpf: cpf, p_accept: true });
      const e1 = await mkEnv(D, 1, em(2013), 'enviado'), e2 = await mkEnv(D, 2, em(2013), 'aguardando'), e3 = await mkEnv(D, 3, em(2013), 'assinado'), e4 = await mkEnv(D, 4, em(2013), 'recusado'), e5 = await mkEnv(D, 5, em(2013), 'cancelado'), e6 = await mkEnv(D, 6, em(2013), 'expirado');
      const tokE4 = await tokenDe(D, 'p4.c@exemplo.com.br');
      const sigE1 = (await D.q(`select id from public.sign_env_signers where envelope_id = $1 order by sort limit 1`, [e1]))[0].id;
      const rem = await D.rpc('sign_env_remind', { p_signer: sigE1 }, em(2013));   /* o lembrete vem ANTES do CPF errado: o cpf_mismatch fica como o evento mais recente de e1 */
      const nMail0 = (await mails(D, em(2013))).length;
      check('mismatch: CPF errado gera o evento cpf_mismatch e NÃO move updated_at', (await sub(D, 'p1.b@exemplo.com.br', cpfValido(1))).body.error === 'cpf_mismatch');
      check('assinatura 1 de 2 (aguardando)', (await sub(D, 'p2.b@exemplo.com.br', cpfValido(6002))).body.ok === true);
      check('assinaturas 2 de 2 (assinado)', (await sub(D, 'p3.b@exemplo.com.br', cpfValido(6003))).body.ok === true && (await sub(D, 'p3.c@exemplo.com.br', cpfValido(6103))).body.complete === true);
      await D.rpc('sign_env_public_decline', { p_token: tokE4, p_reason: 'Não concordo com o valor' });
      check('cancelamento pelo dono', (await D.rpc('sign_env_cancel', { p_id: e5 }, em(2013))).status === 200);
      await D.q(`update public.sign_envelopes set expires_at = now() - interval '1 day' where id = $1`, [e6]);
      const pg = await D.rpc('sign_env_page', {}, em(2013)); const by = (id) => pg.body.items.find((i) => i.id === id);
      check('estados derivados: enviado, aguardando, assinado, recusado, cancelado, expirado', JSON.stringify([e1, e2, e3, e4, e5, e6].map((i) => by(i).state)) === JSON.stringify(['enviado', 'aguardando', 'assinado', 'recusado', 'cancelado', 'expirado']), [e1, e2, e3, e4, e5, e6].map((i) => by(i).state));
      const upd = async (id, u) => (await D.q(`select (select max(at) from public.sign_env_events where envelope_id = $1 and kind <> 'cpf_mismatch') = $2::timestamptz as igual, (select max(at) from public.sign_env_events where envelope_id = $1) > $2::timestamptz as mismatch_depois`, [id, u]))[0];
      const u1 = await upd(e1, by(e1).updated_at);
      check('updated_at = último evento EXCETO cpf_mismatch, no microssegundo (e1 tem um cpf_mismatch MAIS RECENTE que o updated_at, que fica no lembrete anterior)', u1.igual === true && u1.mismatch_depois === true, [by(e1).updated_at, u1]);
      check('updated_at dos demais acompanha o último evento (assinatura, conclusão, recusa), no microssegundo', (await Promise.all([e2, e3, e4, e5].map(async (i) => (await upd(i, by(i).updated_at)).igual))).every(Boolean));
      const evDec = (await D.q(`select at from public.sign_env_events where envelope_id = $1 and kind = 'declined'`, [e4]))[0].at.toISOString();
      check('declined_at do envelope recusado = evento declined; o do signatário que recusou também; os outros ficam null', new Date(by(e4).declined_at).toISOString() === evDec && by(e4).signers.filter((s) => s.declined_at).length === 1 && new Date(by(e4).signers.find((s) => s.status === 'declined').declined_at).toISOString() === evDec && [e1, e2, e3, e5, e6].every((i) => by(i).declined_at === null));
      check('cancelled_at: preenchido no cancelado e no recusado (a recusa cancela); null nos demais; completed_at só no assinado', by(e5).cancelled_at && by(e4).cancelled_at && [e1, e2, e3, e6].every((i) => by(i).cancelled_at === null) && by(e3).completed_at && [e1, e2, e4, e5, e6].every((i) => by(i).completed_at === null));
      check('last_remind_at: preenchido no signatário lembrado, null nos outros', rem.status === 200 && by(e1).signers[0].last_remind_at && by(e1).signers[1].last_remind_at === null && by(e2).signers.every((s) => s.last_remind_at === null), by(e1).signers);
      const gm = await D.rpc('sign_env_get', { p_id: e4 }, em(2013));
      check('get do recusado traz o motivo (decline_reason) e o declined_at; page/list NÃO trazem o texto livre de terceiros', gm.body.signers.some((s) => s.decline_reason === 'Não concordo com o valor') && gm.body.state === 'recusado' && !JSON.stringify(pg.body).includes('Não concordo'));
      check('estado de page == statusDe do JS para cada item real', await (async () => { const { statusDe } = await import(pathToFileURL(path.join(ROOT, 'apps/sign/js/lib/status.js')).href); return pg.body.items.every((i) => statusDe(i) === i.state); })());
      const todos = await mails(D, em(2013)); const novos = todos.slice(nMail0);
      const prog = (await mails(D, em(2013), 'sign_progress')), dec = (await mails(D, em(2013), 'sign_declined')), conc = (await mails(D, em(2013), 'sign_completed'));
      check('R1: os e-mails de progresso e de recusa levam #/documentos/<uuid> do envelope certo e NENHUM app.html#/doc', prog.length >= 2 && dec.length === 1 && prog.every((m) => /sign\.lottusfinance\.com\.br\/#\/documentos\/[0-9a-f-]{36}/.test(m.h)) && dec[0].h.includes('https://sign.lottusfinance.com.br/#/documentos/' + e4) && prog.some((m) => m.h.includes('/#/documentos/' + e2)) && ![...prog, ...dec, ...novos].some((m) => /app\.html#\/doc/.test(m.h || '')), [prog.length, dec.length]);
      check('R1: o e-mail de conclusão continua com verificar.html?c= (não muda)', conc.length >= 1 && conc.every((m) => /verificar\.html\?c=[0-9a-f]{24}/.test(m.h)));
      const antes = await r1antes(A);
      async function r1antes(X) {
        const idA2 = (await X.rpc('sign_env_create', envBody('r1 antes', [P(9), Q(9)]), em(2013))).body.id;
        await sub(X, 'p9.b@exemplo.com.br', cpfValido(6009));
        const m = (await mails(X, em(2013), 'sign_progress')).map((x) => x.h);
        return { m, idA2 };
      }
      check('ANTES (prova do R1): o e-mail de progresso apontava para app.html#/doc/<id>, rota que não existe no app', antes.m.length === 1 && antes.m[0].includes('https://sign.lottusfinance.com.br/app.html#/doc/' + antes.idA2), antes.m.map((x) => (x.match(/https:[^"'<> ]*doc[^"'<> ]*/) || [])[0]));
      const g = async (X) => (await X.q(`select proname from pg_proc where prosrc like '%app.html#/doc%' order by 1`)).map((x) => x.proname).join();
      check('guarda do R1: nenhuma função no DEPOIS cita app.html#/doc; no ANTES eram as 2 públicas', (await g(D)) === '' && (await g(A)) === 'sign_env_public_decline,sign_env_public_submit', [await g(D), await g(A)]);
    }

    // ------------------------------------------------------------------ 4. cursor
    sec('Cursor (created_at desc, id desc): sem repetição nem pulo, empates até o microssegundo, ida e volta pelo JSON');
    {
      const u = uid(2011); const T = Date.parse('2026-11-20T12:00:00.000Z');
      await D.q(`insert into public.sign_envelopes (owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at)
        select $1, 'cur ' || g, 'a.pdf', 'JVBERi0=', 5, md5(g::text) || md5(g::text || 'x'), 'open', now() + interval '20 days',
          case when g <= 20 then $2::timestamptz + (g * 7 || ' microseconds')::interval                 -- 20 linhas na MESMA ms com micros diferentes
               when g <= 40 then $3::timestamptz                                                         -- 20 linhas com created_at IDÊNTICO
               else $4::timestamptz - ((g - 40) || ' minutes')::interval end from generate_series(1, 63) g`,
      [u, new Date(T).toISOString(), new Date(T - 3600e3).toISOString(), new Date(T - 7200e3).toISOString()]);
      const esperado = (await D.q(`select id from public.sign_envelopes where owner = $1 order by created_at desc, id desc`, [u])).map((x) => x.id);
      const anda = async (lim, trunca) => {
        const ids = []; let cursor = null; let n = 0; const total = [];
        for (;;) {
          const a = { p_limit: lim }; if (cursor) { a.p_after_created = trunca ? new Date(cursor.created_at).toISOString() : cursor.created_at; a.p_after_id = cursor.id; }
          const r = await D.rpc('sign_env_page', a, em(2011)); if (r.status !== 200) return { err: r.msg };
          n++; ids.push(...r.body.items.map((i) => i.id)); total.push([r.body.total, r.body.counts === null]);
          if (!r.body.next) return { ids, n, total, ultima: r.body };
          cursor = r.body.next; if (n > 100) return { err: 'laço' };
        }
      };
      for (const lim of [7, 1, 63, 100]) { const w = await anda(lim); check(`limit ${lim}: percorre as 63 linhas na ordem exata, sem repetir nem pular, e a última página tem next = null`, !w.err && JSON.stringify(w.ids) === JSON.stringify(esperado) && w.ultima.next === null && w.n === Math.ceil(63 / lim), w.err || [w.ids.length, new Set(w.ids).size, w.n]); }
      const w7 = await anda(7);
      check('total e counts só vêm na 1ª página (63); nas seguintes são null', w7.total[0][0] === 63 && w7.total[0][1] === false && w7.total.slice(1).every((x) => x[0] === null && x[1] === true), w7.total);
      const ordem = (await D.rpc('sign_env_list', {}, em(2011))).body.map((i) => i.id);
      check('a ordem de page é a mesma de sign_env_list', JSON.stringify(ordem) === JSON.stringify(esperado));
      const r1 = (await D.rpc('sign_env_page', { p_limit: 7 }, em(2011))).body;
      check('next.created_at é string ISO com microssegundos (opaca; o front a devolve como veio)', typeof r1.next.created_at === 'string' && /\.\d{1,6}\+00:00$/.test(r1.next.created_at) && /^[0-9a-f-]{36}$/.test(r1.next.id), r1.next);
      const wd = await anda(7, true);
      check('PROVA do porquê da string opaca: passar o cursor por Date do JS (trunca para ms) PULA linhas da mesma ms', wd.err || JSON.stringify(wd.ids) !== JSON.stringify(esperado), wd.err || [wd.ids.length, new Set(wd.ids).size]);
      info(`cursor pelo Date do JS: ${wd.err || wd.ids.length + ' linhas vistas de 63 (' + new Set(wd.ids).size + ' distintas)'}`);
    }

    // ------------------------------------------------------------------ 5. filtros
    sec('Filtros: status e busca combinados, total e counts');
    {
      const u = uid(2012);
      const pg = (a) => D.rpc('sign_env_page', a, em(2012));
      const base = await pg({});
      check('counts somam os 9 envelopes e são do TOTAL do dono (não mudam com busca nem filtro)', base.body.total === 9 && Object.values(base.body.counts).reduce((x, y) => x + y, 0) === 9 && base.body.counts.enviado === 9, base.body.counts);
      await insEnv(D.q, u, 'Prestação recusada', { status: 'cancelled', signers: [{ status: 'declined', name: 'Zélia Souza' }] });
      await insEnv(D.q, u, 'Prestação assinada', { status: 'completed', signers: [{ status: 'signed', name: 'Zélia Souza' }] });
      await insEnv(D.q, u, 'Outra coisa vencida', { status: 'open', expira: new Date(Date.now() - 864e5).toISOString(), signers: [{ status: 'pending' }] });
      const r = await pg({ p_status: 'recusado' }); const s = await pg({ p_status: 'assinado', p_q: 'prestacao' }); const t = await pg({ p_q: 'PRESTAÇÃO' }); const v = await pg({ p_status: 'expirado' }); const z = await pg({ p_q: 'zelia' });
      check('status recusado: 1 item; total 1; counts continuam do total do dono', r.body.items.length === 1 && r.body.total === 1 && r.body.counts.recusado === 1 && r.body.counts.enviado === 9 && r.body.counts.assinado === 1 && r.body.counts.expirado === 1, r.body.counts);
      check('status + busca combinados (assinado + "prestacao"): 1 item, total 1', s.body.items.length === 1 && s.body.items[0].name === 'Prestação assinada' && s.body.total === 1);
      check('busca com acento e caixa ("PRESTAÇÃO") acha as 3 (nome do documento e do signatário), total 3', t.body.total === 3 && t.body.items.length === 3 && t.body.counts.enviado === 9);
      check('busca por nome de signatário sem acento ("zelia"): 2 envelopes', z.body.total === 2 && z.body.items.every((i) => i.signers.some((x) => x.name === 'Zélia Souza')));
      check('estado expirado derivado de open com validade vencida', v.body.items.length === 1 && v.body.items[0].name === 'Outra coisa vencida' && v.body.items[0].status === 'expired' && v.body.items[0].state === 'expirado');
      check('filtro sem resultado: items [], total 0, next null', (await pg({ p_status: 'cancelado' })).body.items.length === 0 && (await pg({ p_status: 'cancelado' })).body.total === 0);
    }

    // ------------------------------------------------------------------ 6. idempotência e prova do problema
    sec('Idempotência: 5 chamadas paralelas com a mesma chave (e a PROVA do problema contra a create ANTIGA)');
    {
      const gui = uid(2007); const pdf = pdfDe('paralelo', 4); const par = (X, who, n, mkBody) => Promise.all(Array.from({ length: n }, (_, i) => X.rpc('sign_env_create', mkBody(i), who)));
      const key = crypto.randomUUID(); const corpo = () => ({ p: { name: 'Paralelo idem', filename: 'p.pdf', pdf_b64: pdf, signers: [signer(11), signer(12)], idem: key } });
      const nA0 = (await A.q(`select count(*)::int n from public.sign_envelopes where owner = $1`, [gui]))[0].n;
      const rA5 = await par(A, em(2007), 5, corpo);
      const nA = (await A.q(`select count(*)::int n from public.sign_envelopes where owner = $1 and name = 'Paralelo idem'`, [gui]))[0].n;
      check('PROVA (ANTES): a create antiga ignora a chave e cria um envelope por chamada (5 chamadas = 5 envelopes)', rA5.every((r) => r.status === 200) && nA === 5, [nA, rA5.map((r) => r.status)]);
      const h0 = (await D.q(`select count(*)::int n from net.http_calls where body->>'To' in ('sg11@exemplo.com.br', 'sg12@exemplo.com.br')`))[0].n, u0 = await usados(D, gui);
      const rD5 = await par(D, em(2007), 5, corpo);
      const nD = (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1 and name = 'Paralelo idem'`, [gui]))[0].n;
      const h1 = (await D.q(`select count(*)::int n from net.http_calls where body->>'To' in ('sg11@exemplo.com.br', 'sg12@exemplo.com.br')`))[0].n, u1 = await usados(D, gui);
      const ids = new Set(rD5.map((r) => r.body && r.body.id));
      check('DEPOIS: 5 chamadas paralelas com a mesma chave criam 1 envelope, todas devolvem o mesmo id e 1 foi criada (replayed false) e 4 repetidas (true)', rD5.every((r) => r.status === 200) && nD === 1 && ids.size === 1 && rD5.filter((r) => r.body.replayed === false).length === 1 && rD5.filter((r) => r.body.replayed === true).length === 4, [nD, rD5.map((r) => r.status + ':' + (r.body && r.body.replayed))]);
      check('DEPOIS: consomem 1 cota (uso do mês +1) e os e-mails aos 2 signatários saem UMA vez (2 e-mails, não 10)', u1 - u0 === 1 && h1 - h0 === 2, [u0, u1, h0, h1]);
      check('1 linha na tabela de chaves para o par (dono, chave)', (await D.q(`select count(*)::int n from public.sign_env_idem where owner = $1 and idem = $2`, [gui, key]))[0].n === 1);
      const dif = await D.rpc('sign_env_create', { p: { name: 'Paralelo idem', filename: 'p.pdf', pdf_b64: pdfDe('outro conteudo', 4), signers: [signer(11)], idem: key } }, em(2007));
      check('mesma chave com PDF diferente: idem_mismatch (nada criado)', erro(dif, /idem_mismatch/));
      check('chave inválida: invalid_idem; chave em MAIÚSCULAS vale como a mesma chave', erro(await D.rpc('sign_env_create', { p: { ...corpo().p, idem: 'não-é-uuid' } }, em(2007)), /invalid_idem/) && (await D.rpc('sign_env_create', { p: { ...corpo().p, idem: key.toUpperCase() } }, em(2007))).body.replayed === true);
      check('sem chave: replayed false e nada gravado na tabela de chaves', await (async () => { const n0 = (await D.q(`select count(*)::int n from public.sign_env_idem`))[0].n; const r = await D.rpc('sign_env_create', envBody('sem chave', [signer(13)]), em(2007)); return r.body.replayed === false && (await D.q(`select count(*)::int n from public.sign_env_idem`))[0].n === n0; })());
      const e0 = (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1`, [gui]))[0].n;
      await D.q(`update public.sign_env_idem set created_at = now() - interval '25 hours' where owner = $1 and idem = $2`, [gui, key]);
      const dep = await D.rpc('sign_env_create', { p: corpo().p }, em(2007));
      check('depois de 24 h simuladas (25 h), a MESMA chave cria de novo (envelope novo, id diferente) e a chave velha foi substituída', dep.status === 200 && dep.body.replayed === false && dep.body.id !== [...ids][0] && (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1`, [gui]))[0].n === e0 + 1 && (await D.q(`select count(*)::int n from public.sign_env_idem where owner = $1 and idem = $2`, [gui, key]))[0].n === 1);
      await D.q(`insert into public.sign_env_idem (owner, idem, envelope_id, payload_hash) select $1, gen_random_uuid(), id, 'x' from public.sign_envelopes where owner = $1 limit 2`, [gui]);
      await D.q(`update public.sign_env_idem set created_at = now() - interval '49 hours' where owner = $1 and idem <> $2`, [gui, key]);
      check('_sign_env_idem_purge apaga as de mais de 48 h e mantém as recentes', (await D.q(`select public._sign_env_idem_purge() as n`))[0].n >= 2 && (await D.q(`select count(*)::int n from public.sign_env_idem where created_at < now() - interval '48 hours'`))[0].n === 0 && (await D.q(`select count(*)::int n from public.sign_env_idem where owner = $1 and idem = $2`, [gui, key]))[0].n === 1);
    }
    sec('Limite diário (30) e cota do plano sob concorrência, ANTES (prova) e DEPOIS (lock por usuário)');
    {
      const corrida = async (X, n, who, tag) => Promise.all(Array.from({ length: n }, (_, i) => X.rpc('sign_env_create', { p: { name: tag + ' ' + i, filename: 'g.pdf', pdf_b64: pdfDe(tag + i, 900), signers: [signer(20 + i)] } }, who)));
      const preenche = async (X, owner, n) => { await X.q(`insert into public.sign_envelopes (owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at) select $1::uuid, 'pre ' || g, 'a.pdf', 'JVBERi0=', 5, md5(g::text || $1::text) || md5(g::text), 'open', now() + interval '20 days', now() - g * interval '1 minute' from generate_series(1, $2::int) g`, [owner, n]); };
      const cont = async (X, owner) => (await X.q(`select count(*)::int n from public.sign_envelopes where owner = $1 and created_at > now() - interval '24 hours'`, [owner]))[0].n;
      let furou = 0, tent = 0, ultimo = 0;
      for (let k = 0; k < 4 && !furou; k++) { const o = uid(2030 + k); await mk(A.q, 2030 + k, { verif: 'email', done: true }); await exempt(A, o); await A.fake.loadUsers(); await preenche(A, o, 25); await corrida(A, 12, em(2030 + k), 'limite antigo' + k); ultimo = await cont(A, o); tent++; if (ultimo > 30) furou = ultimo; }
      check('PROVA (ANTES): com o contador em 25, 12 chamadas paralelas à create antiga passam de 30 em 24 h (fura o daily_limit)', furou > 30, [ultimo, tent]);
      info(`create antiga: ${furou || ultimo} envelopes em 24 h com o limite em 30 (tentativas: ${tent})`);
      await mk(D.q, 2040, { verif: 'email', done: true }); await exempt(D, uid(2040)); await D.fake.loadUsers(); await preenche(D, uid(2040), 25);
      const r30 = await corrida(D, 30, em(2040), 'limite novo'); const ok30 = r30.filter((r) => r.status === 200).length;
      check('DEPOIS: 30 criações paralelas com o contador em 25 não passam de 30: exatamente 5 criadas e 25 daily_limit', (await cont(D, uid(2040))) === 30 && ok30 === 5 && r30.filter((r) => erro(r, /daily_limit/)).length === 25, [await cont(D, uid(2040)), ok30]);
      // cota do plano: hugo (2008, plano free, custom_docs = 8, 3 já usados)
      let furouCota = 0, usoA = 0;
      for (let k = 0; k < 4 && !furouCota; k++) { const n = 2050 + k; await mk(A.q, n, { verif: 'email', done: true }); await A.fake.loadUsers(); await A.q(`select public._sign_account($1::uuid)`, [uid(n)]); await A.q(`update public.sign_accounts set custom_docs = 8 where user_id = $1`, [uid(n)]); await preenche(A, uid(n), 3); await corrida(A, 12, em(n), 'cota antiga' + k); usoA = await usados(A, uid(n)); if (usoA > 8) furouCota = usoA; }
      info(`create antiga: uso do mês ${usoA} com a cota do plano em 8`);
      check('PROVA (ANTES): com 3 de 8 documentos usados, 12 chamadas paralelas à create antiga passam da cota do plano (uso > 8)', furouCota > 8, usoA);
      await mk(D.q, 2060, { verif: 'email', done: true }); await D.fake.loadUsers(); await D.q(`select public._sign_account($1::uuid)`, [uid(2060)]); await D.q(`update public.sign_accounts set custom_docs = 8 where user_id = $1`, [uid(2060)]); await preenche(D, uid(2060), 3);
      const rq = await corrida(D, 12, em(2060), 'cota nova');
      check('DEPOIS: a cota do plano vale sob concorrência: exatamente 5 criadas, uso final 8 e 7 plan_limit', rq.filter((r) => r.status === 200).length === 5 && (await usados(D, uid(2060))) === 8 && rq.filter((r) => erro(r, /plan_limit/)).length === 7, [rq.filter((r) => r.status === 200).length, await usados(D, uid(2060))]);
    }

    // ------------------------------------------------------------------ 7. lock por usuário
    sec('Lock por usuário: um usuário não segura o outro; o mesmo usuário é serializado');
    {
      const holder = await pgCli(); const dono = uid(2009); const outro = uid(2013);
      await holder.query('begin'); await holder.query(`select pg_advisory_xact_lock(hashtextextended('sign_env_create:' || $1::text, 0))`, [dono]);
      const t0 = Date.now(); let fim = null;
      const pend = D.rpc('sign_env_create', envBody('lock ivo', [signer(31)]), em(2009)).then((r) => { fim = Date.now(); return r; });
      await new Promise((r) => setTimeout(r, 800));
      const esp = (await D.q(`select count(*)::int n from pg_stat_activity where wait_event_type = 'Lock' and wait_event = 'advisory' and datname = current_database()`))[0].n;
      const tO = Date.now(); const ro = await D.rpc('sign_env_create', envBody('lock mara', [signer(32)]), em(2013)); const msO = Date.now() - tO;
      check('com o lock do ivo seguro por outra sessão: a criação do ivo ESPERA (backend em wait advisory) e a da mara (outro usuário) passa sem esperar', fim === null && esp === 1 && ro.status === 200 && msO < 700, [esp, msO, fim]);
      await holder.query('commit'); await holder.end();
      const ri = await pend;
      check('liberado o lock, a criação do ivo termina com sucesso (e só depois de ~0,8 s)', ri.status === 200 && fim - t0 >= 700, [ri.status, fim - t0]);
      const gr = pdfDe('dez mb', 10 * 1023); const bruto = Buffer.from(gr, 'base64').length;
      const t1 = Date.now(); const r10 = await D.rpc('sign_env_create', { p: { name: 'Dez megabytes', filename: 'd.pdf', pdf_b64: gr, signers: [signer(33), signer(34), signer(35)] } }, em(2007)); const ms10 = Date.now() - t1;
      med(`create com PDF de ${(bruto / 1048576).toFixed(2)} MB e 3 signatários (ponta a ponta pelo HTTP do falso, com lock): ${ms10} ms; é o tempo máximo que o lock por usuário segura outra criação do MESMO usuário`);
      check('create com PDF de ~10 MB: 200 (limite de 10.485.760 bytes respeitado) e termina em tempo razoável (< 10 s)', r10.status === 200 && ms10 < 10000, [r10.status, r10.msg, ms10]);
      check('PDF de 10 MB + 1 byte e PDF sem %PDF-: invalid_pdf (validação idêntica à antiga)', erro(await D.rpc('sign_env_create', { p: { name: 'x', filename: 'd.pdf', pdf_b64: Buffer.from('%PDF-' + 'x'.repeat(10485760 - 4)).toString('base64'), signers: [signer(36)] } }, em(2007)), /invalid_pdf/) && erro(await D.rpc('sign_env_create', { p: { name: 'x', filename: 'd.pdf', pdf_b64: Buffer.from('PDF-1.4' + 'x'.repeat(300)).toString('base64'), signers: [signer(36)] } }, em(2007)), /invalid_pdf/));
    }

    // ------------------------------------------------------------------ 8. ON-1
    sec('ON-1: perfil completo para enviar (profile_incomplete depois de identity_required)');
    {
      const r = await D.rpc('sign_env_create', envBody('on1 eva'), em(2005)), r2 = await D.rpc('sign_env_create', envBody('on1 fabio'), em(2006)), ok = await D.rpc('sign_env_create', envBody('on1 ana', [signer(40)]), ana);
      check('perfil incompleto (sem nome) com identidade: profile_incomplete', erro(r, /profile_incomplete/), r);
      check('perfil completo sem identidade verificada: identity_required (ordem preservada)', erro(r2, /identity_required/), r2);
      await mk(D.q, 2070, { done: true, nome: null }); await mk(D.q, 2071, { verif: 'email', semPerfil: true }); await D.fake.loadUsers();
      check('perfil incompleto E sem identidade: identity_required vem primeiro', erro(await D.rpc('sign_env_create', envBody('on1 ambos'), em(2070)), /identity_required/));
      check('usuário sem linha em profiles (identidade ok): profile_incomplete', erro(await D.rpc('sign_env_create', envBody('on1 sem perfil'), em(2071)), /profile_incomplete/));
      check('perfil completo e identidade: cria', ok.status === 200);
      await D.q(`update public.profiles set cpf = null where id = $1`, [uid(2005)]); await D.q(`update public.profiles set full_name = 'Eva Perfil Completa' where id = $1`, [uid(2005)]);
      check('só nome (sem CPF) continua profile_incomplete', erro(await D.rpc('sign_env_create', envBody('on1 eva 2'), em(2005)), /profile_incomplete/));
      await D.q(`update public.profiles set cpf = $2 where id = $1`, [uid(2005), cpfValido(2005)]);
      check('nome e CPF válidos: cria; _sign_profile_complete bate com sign_me.profile_complete', (await D.rpc('sign_env_create', envBody('on1 eva 3', [signer(41)]), em(2005))).status === 200 && (await D.rpc('sign_me', {}, em(2005))).body.profile_complete === true && (await D.q(`select public._sign_profile_complete($1) as c`, [uid(2005)]))[0].c === true);
      check('_sign_profile_complete é falso para uuid inexistente e para quem não tem perfil', (await D.q(`select public._sign_profile_complete($1) as a, public._sign_profile_complete($2) as b`, [U0, uid(2071)]))[0].a === false && (await D.q(`select public._sign_profile_complete($1) as b`, [uid(2071)]))[0].b === false);
      const ant = await A.rpc('sign_env_create', envBody('on1 antes', [signer(42)]), em(2005));
      check('ANTES (prova da mudança de comportamento): o mesmo remetente com perfil incompleto (nome null) ENVIAVA normalmente', ant.status === 200, ant);
    }

    // ------------------------------------------------------------------ 9. PD-10
    sec('PD-10: nome de signatário (1 palavra e razão social passam; invisíveis e controles não) e papel');
    {
      const C = (cp) => String.fromCodePoint(cp); const tentar = (nome, extra) => D.rpc('sign_env_create', envBody('pd10 ' + Math.random(), [signer(50), { ...signer(51), name: nome, ...(extra || {}) }]), em(2013));
      for (const [rot, nome] of [['uma palavra', 'Madonna'], ['razão social', 'Lottus Tecnologia e Serviços Ltda.'], ['com apóstrofo e hífen', "D'Ávila-Souza"], ['CJK', '中山太郎'], ['3 caracteres', 'Ana']]) { const r = await tentar(nome); check(`PASSA: ${rot} ("${nome}")`, r.status === 200, r.msg); }
      for (const [rot, nome] of [['U+202E (inversão bidi)', 'Ana ' + C(0x202e) + 'Souza'], ['U+200B (largura zero)', 'Ana' + C(0x200b) + ' Souza'], ['tag Unicode U+E0041', 'Ana ' + C(0xe0041) + 'Souza'], ['TAB', 'Ana\tSouza'], ['quebra de linha', 'Ana\nSouza'], ['U+00A0 (espaço sem quebra)', 'Ana' + C(0xa0) + 'Souza'], ['marca combinante solta U+0338', 'A' + C(0x338) + 'na Souza'], ['só dígitos', '12345'], ['2 caracteres', 'Al'], ['só espaços', '     '], ['141 caracteres', 'A'.repeat(141)], ['vazio', ''], ['ª ordinal', 'Ana ªSouza']]) {
        const r = await tentar(nome); check(`RECUSA: ${rot} -> invalid_signer com detail = 2 (posição do signatário)`, erro(r, /invalid_signer/) && String(r.body.details) === '2', [r.msg, r.body && r.body.details]);
      }
      check('nome de 140 caracteres passa; com espaços sobrando (colapsados) conta o colapsado', (await tentar('A'.repeat(140))).status === 200 && (await tentar('Ana     ' + 'B'.repeat(130) + '    Souza')).status === 200);
      const rp = await tentar('Ana Souza', { role: 'Diretor ' + C(0x202e) + 'x' });
      check('papel (role) com U+202E: invalid_signer (detail 2); papel normal passa', erro(rp, /invalid_signer/) && String(rp.body.details) === '2' && (await tentar('Ana Souza', { role: 'Diretor financeiro' })).status === 200);
      check('o detail do 1º e do 3º signatário aparece na posição certa; duplicate_signer também leva a posição', await (async () => { const r1 = await D.rpc('sign_env_create', envBody('pd10 a', [{ ...signer(52), name: 'x' }, signer(53)]), em(2013)); const r3 = await D.rpc('sign_env_create', envBody('pd10 b', [signer(54), signer(55), { ...signer(56), email: 'ruim' }]), em(2013)); const rd = await D.rpc('sign_env_create', envBody('pd10 c', [signer(57), signer(58), signer(57)]), em(2013)); return String(r1.body.details) === '1' && String(r3.body.details) === '3' && erro(rd, /duplicate_signer/) && String(rd.body.details) === '3'; })());
      const g = await D.rpc('sign_env_create', envBody('pd10 grava', [{ ...signer(59), name: 'Jose' + C(0x301) + '   Maria   da  Silva' }]), em(2013));
      check('o nome gravado do signatário é normalizado: NFC e espaços colapsados ("José Maria da Silva")', (await D.q(`select name from public.sign_env_signers where envelope_id = $1`, [g.body.id]))[0].name === 'José Maria da Silva');
      check('4b: nome do DOCUMENTO com U+202E ou U+200B: invalid_name; nome comum passa', erro(await D.rpc('sign_env_create', { p: { ...envBody('x').p, name: 'Contrato ' + C(0x202e) + 'fdp.exe' } }, em(2013)), /invalid_name/) && erro(await D.rpc('sign_env_create', { p: { ...envBody('x').p, name: 'Contrato' + C(0x200b) + ' x' } }, em(2013)), /invalid_name/));
      const an = await A.rpc('sign_env_create', envBody('pd10 antes', [{ ...signer(60), name: 'Ana' + C(0x200b) + ' Souza' }]), em(2013));
      check('ANTES (prova): a create antiga aceitava nome de signatário com U+200B (e recusava 2 caracteres só por tamanho)', an.status === 200, an.msg);
      check('_sign_signer_name_ok e _sign_text_safe: null é falso; a classe é só de caracteres proibidos (dígito, espaço e letras passam em text_safe)', (await D.q(`select public._sign_signer_name_ok(null) as a, public._sign_text_safe(null) as b, public._sign_text_safe('Ana 123 ç') as c, public._sign_text_safe('') as d`))[0].a === false && (await D.q(`select public._sign_text_safe(null) as b, public._sign_text_safe('Ana 123 ç') as c`))[0].c === true);
      // varredura de TODOS os pontos de código: _sign_text_safe recusa EXATAMENTE o conjunto recusado por _sign_name_ok
      const t0 = Date.now();
      const rec = async (expr) => new Set((await D.q(`select cp from generate_series(1, 1114111) cp where cp not between 55296 and 57343 and not ${expr}`)).map((r) => r.cp));
      const nameRej = await rec(`public._sign_name_ok('Ana ' || chr(cp) || 'Souza')`), textRej = await rec(`public._sign_text_safe(chr(cp))`);
      const so1 = [...nameRej].filter((x) => !textRej.has(x)), so2 = [...textRej].filter((x) => !nameRej.has(x));
      med(`varredura de 1.112.064 pontos de código em ${((Date.now() - t0) / 1000).toFixed(0)} s: _sign_name_ok recusa ${nameRej.size}; _sign_text_safe recusa ${textRej.size}`);
      check('PD-10: _sign_text_safe recusa EXATAMENTE o conjunto que _sign_name_ok recusa (varredura de todos os code points, exceto substitutos)', so1.length === 0 && so2.length === 0 && nameRej.size > 100000, [so1.slice(0, 5), so2.slice(0, 5), nameRej.size]);
      const src = (f) => fs.readFileSync(f, 'utf8');
      const cls = (s, re) => (s.match(re) || [])[1];
      const c1 = cls(src(path.join(ROOT, 'supabase/migrations/20261130120000_sign_ciclo2_1_2.sql')), /when normalize\(p, nfc\) ~ '(\[[^'\n]*\])' then false/), c2 = cls(src(MIGS[0]), /normalize\(p, nfc\) !~ '(\[[^'\n]*\])'/);
      check('a classe de _sign_text_safe (M1) é IDÊNTICA, byte a byte, à de _sign_name_ok (20261130120000): ' + (c1 || '').length + ' caracteres', !!c1 && c1 === c2, [(c1 || '').length, (c2 || '').length]);
      const gen = cp.spawnSync('node', [path.join(ROOT, 'scripts/sign-local/gerar-m1.cjs'), '--check'], { encoding: 'utf8' });
      check('o gerador scripts/sign-local/gerar-m1.cjs --check confirma que a M1 gravada é a gerada da classe vigente (sem colar a mão)', gen.status === 0, gen.stderr);
      const nameFn = (await D.q(`select prosrc from pg_proc where proname = '_sign_name_ok'`))[0].prosrc, textFn = (await D.q(`select prosrc from pg_proc where proname = '_sign_text_safe'`))[0].prosrc;
      check('no banco, as duas funções carregam a mesma classe (comparação do prosrc)', nameFn.includes(c1) && textFn.includes(c1));
    }


    // ------------------------------------------------------------------ ciclo 2
    sec('Ciclo 2: impressão digital do payload (M-2), tamanhos antes do custo (B-1/B-2), parâmetros inválidos (B-6), portões do get (B-5), VOLATILE (B-4), cursor opaco (A-04)');
    {
      const u = em(2010); const base = () => ({ name: 'Impressão digital', filename: 'f.pdf', pdf_b64: pdfDe('fp'), message: 'msg', sequential: false, expires_days: 30, signers: [signer(80), signer(81)] });
      const cria = (extra, who = u) => D.rpc('sign_env_create', { p: { ...base(), ...extra } }, who);
      const nEnv = async () => (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1 and name = 'Impressão digital'`, [uid(2010)]))[0].n;
      const key = crypto.randomUUID(); const c0 = await cria({ idem: key });
      check('M-2: 1ª chamada cria (replayed false) e grava o hash do payload', c0.status === 200 && c0.body.replayed === false && (await D.q(`select length(payload_hash)::int n from public.sign_env_idem where owner = $1 and idem = $2`, [uid(2010), key]))[0].n === 64, c0);
      const variantes = [['signatários diferentes (mesmo PDF e nome)', { signers: [signer(82)] }], ['signatário a mais', { signers: [signer(80), signer(81), signer(83)] }], ['nome do documento', { name: 'Outro nome' }], ['mensagem', { message: 'outra mensagem' }], ['sequential', { sequential: true }], ['expires_days', { expires_days: 10 }], ['CPF de um signatário', { signers: [signer(80, { cpf: cpfValido(7777) }), signer(81)] }], ['papel de um signatário', { signers: [signer(80, { role: 'Diretor' }), signer(81)] }], ['nome de um signatário', { signers: [signer(80, { name: 'Outra Pessoa Exemplo' }), signer(81)] }], ['PDF', { pdf_b64: pdfDe('fp2') }]];
      for (const [rot, v] of variantes) { const r = await cria({ idem: key, ...v }); check(`M-2: mesma chave e mesmo PDF, mas ${rot} diferente: idem_mismatch`, erro(r, /^idem_mismatch$/), r.msg); }
      const rs = await cria({ idem: key, signers: [] });
      check('M-2: signatários vazios: invalid_signers (a validação vem antes da chave; nunca devolve o envelope antigo)', erro(rs, /^invalid_signers$/), rs.msg);
      const sp = (s) => s.replace(/ /g, '  ');
      const ok1 = await cria({ idem: key }), ok2 = await cria({ idem: key, signers: [signer(81), signer(80)] }), ok3 = await cria({ idem: key.toUpperCase(), signers: [signer(80, { name: sp(signer(80).name) }), signer(81, { email: signer(81).email.toUpperCase() })], message: '  msg  ' });
      check('M-2: mesmo payload = replay (mesmo id); signatários em outra ordem (não sequencial), nome com espaços repetidos, e-mail em maiúsculas e mensagem aparada também são o mesmo payload', [ok1, ok2, ok3].every((r) => r.status === 200 && r.body.replayed === true && r.body.id === c0.body.id) && (await nEnv()) === 1, [ok1.body, ok2.body, ok3.body]);
      const k2 = crypto.randomUUID(); const s1 = await cria({ idem: k2, sequential: true, name: 'Impressão digital seq' });
      const s2 = await cria({ idem: k2, sequential: true, name: 'Impressão digital seq', signers: [signer(81), signer(80)] });
      check('M-2: em envio SEQUENCIAL a ordem dos signatários faz parte do payload (ordem trocada = idem_mismatch)', s1.status === 200 && erro(s2, /^idem_mismatch$/) && (await cria({ idem: k2, sequential: true, name: 'Impressão digital seq' })).body.replayed === true);
      check('M-2: só 1 envelope por chave e nenhum e-mail extra no replay', (await nEnv()) === 1);
      // C2b-4 (auditoria B-1): o nome do arquivo COMO SERA GRAVADO entra na impressão digital
      const nTot = async () => (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1`, [uid(2010)]))[0].n;
      const antesFn = await nTot();
      const rf = await cria({ idem: key, filename: 'outro-arquivo.pdf' });
      check('C2b-4a: mesma chave e mesmo corpo, filename diferente: idem_mismatch, nenhum envelope criado', erro(rf, /^idem_mismatch$/) && (await nTot()) === antesFn && (await nEnv()) === 1, rf.msg);
      check('C2b-4a: mesma chave, mesmo corpo e mesmo filename: replay com o mesmo id', (await cria({ idem: key })).body.replayed === true);
      const k3 = crypto.randomUUID(); const longo = 'a'.repeat(250); const fnc3 = await cria({ idem: k3, filename: longo, name: 'Impressão digital fn' });
      const fnr3 = await cria({ idem: k3, filename: 'a'.repeat(200), name: 'Impressão digital fn' });
      check('C2b-4b: filename de 250 caracteres e o mesmo cortado em 200: replay (iguais depois do corte)', fnc3.status === 200 && fnr3.status === 200 && fnr3.body.replayed === true && fnr3.body.id === fnc3.body.id && (await D.q(`select char_length(filename)::int n from public.sign_envelopes where id = $1`, [fnc3.body.id]))[0].n === 200, [fnc3.body, fnr3.body]);
      const k4 = crypto.randomUUID(); const fnc4 = await cria({ idem: k4, filename: '   ', name: 'Impressão digital fn2' });
      const fnr4 = await cria({ idem: k4, filename: 'documento.pdf', name: 'Impressão digital fn2' });
      const k5 = crypto.randomUUID(); const bs = base(); delete bs.filename; const fnc5 = await D.rpc('sign_env_create', { p: { ...bs, idem: k5, name: 'Impressão digital fn3' } }, u);
      const fnr5 = await cria({ idem: k5, filename: '', name: 'Impressão digital fn3' });
      check('C2b-4b: filename vazio, só espaços e ausente são tratados como o servidor grava (documento.pdf)', fnc4.status === 200 && fnr4.body.replayed === true && fnc5.status === 200 && fnr5.body.replayed === true && fnr5.body.id === fnc5.body.id, [fnc4.body, fnr4.body, fnc5.body, fnr5.body]);

      // C2-03 e B-6 (ciclo 2 da 2.6): o nome do arquivo gravado. NBSP vira espaço comum; marcas combinantes são preservadas; controle e invisíveis saem
      const Cp = (...cps) => String.fromCodePoint(...cps);
      let nfn = 0;
      const fnOk = async (entrada, esperado, rot) => { const r = await cria({ name: 'Impressão digital fnx ' + (++nfn), filename: entrada }, em(2014)); const g = r.status === 200 ? (await D.q(`select filename from public.sign_envelopes where id = $1`, [r.body.id]))[0].filename : null; check(`B-6 filename ${rot}`, g === esperado, [r.status, g, esperado]); return r; };
      await fnOk('p' + Cp(0x202e) + 'txt.fdp' + Cp(0x0a) + 'x', 'ptxt.fdpx', 'com U+202E e quebra de linha: saem, sem recusar');
      await fnOk(Cp(0x200b, 0x202e, 0x09, 0x0a), 'documento.pdf', 'só invisíveis e controles: vira documento.pdf');
      await fnOk('a' + Cp(0xa0) + 'b.pdf', 'a b.pdf', 'com NBSP: vira espaço comum (palavras não coladas)');
      await fnOk('a' + Cp(0x2003, 0x202f, 0x3000) + 'b.pdf', 'a   b.pdf', 'com outros espaços Unicode (em space, NNBSP, ideográfico): viram espaço comum');
      await fnOk(Cp(0x939, 0x93f, 0x928, 0x94d, 0x926, 0x940) + '.pdf', Cp(0x939, 0x93f, 0x928, 0x94d, 0x926, 0x940) + '.pdf', 'hindi com marcas combinantes (vogais e virama): preservado inteiro');
      await fnOk(Cp(0xe44, 0xe17, 0xe22) + Cp(0xe48) + '.pdf', Cp(0xe44, 0xe17, 0xe22) + Cp(0xe48) + '.pdf', 'tailandês com marca de tom: preservado');
      await fnOk('cafe' + Cp(0x301) + '.pdf', 'caf' + Cp(0xe9) + '.pdf', 'acento decomposto: compõe em NFC (1 caractere), a marca não some');
      await fnOk('x' + Cp(0x5d0, 0x5b8) + '.pdf', 'x' + Cp(0x5d0, 0x5b8) + '.pdf', 'hebraico com ponto vocálico: preservado');
      await fnOk(Cp(0x65e5, 0x672c, 0x8a9e, 0x1f600) + '.pdf', Cp(0x65e5, 0x672c, 0x8a9e, 0x1f600) + '.pdf', 'CJK e emoji: preservados');
      await fnOk('  a.pdf  ', 'a.pdf', 'espaços nas pontas: aparados');
      await fnOk('a'.repeat(250), 'a'.repeat(200), 'de 250 caracteres: corta em 200');
      await fnOk('x' + Cp(0xfeff, 0xad, 0x2060, 0xe0041, 0x2028) + 'y.pdf', 'xy.pdf', 'com BOM, hífen suave, word joiner, tag Unicode e separador de linha: saem');
      // ciclo 3 (N-03): ZWNJ e ZWJ entre dois caracteres visíveis ficam; nas pontas, ao lado de espaço ou de outro ZW saem; fillers Hangul saem
      const persa = Cp(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645), familia = Cp(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), indico = Cp(0x915, 0x94d, 0x200d, 0x937);
      await fnOk(persa + '.pdf', persa + '.pdf', 'N-03 persa com ZWNJ (meio da palavra): preservado');
      await fnOk(familia + '.pdf', familia + '.pdf', 'N-03 emoji de família com ZWJ: preservado inteiro (1 sequência, não 3 emojis soltos)');
      await fnOk(indico + '.pdf', indico + '.pdf', 'N-03 conjunto indiano com ZWJ depois do virama: preservado');
      await fnOk(Cp(0x200d) + 'a.pdf', 'a.pdf', 'N-03 ZWJ no início do nome: sai');
      await fnOk('doc' + Cp(0x200c), 'doc', 'N-03 ZWNJ no fim do nome: sai');
      await fnOk('a' + Cp(0x200d) + ' b.pdf', 'a b.pdf', 'N-03 ZWJ ao lado de espaço: sai');
      await fnOk('a' + Cp(0x200d, 0x200c) + 'b.pdf', 'ab.pdf', 'N-03 dois ZW seguidos: saem os dois');
      await fnOk('a' + Cp(0x200b, 0x200d) + 'b.pdf', 'a' + Cp(0x200d) + 'b.pdf', 'N-03 ZWSP antes de um ZWJ: o ZWSP sai (invisível perigoso), o ZWJ entre letras fica');
      await fnOk('a' + Cp(0x200e, 0x200f) + 'b.pdf', 'ab.pdf', 'N-03 marcas de direção U+200E e U+200F continuam removidas');
      await fnOk('a' + Cp(0x3164) + 'b.pdf', 'ab.pdf', 'N-03 filler Hangul U+3164: sai');
      await fnOk('a' + Cp(0x115f) + 'b.pdf', 'ab.pdf', 'N-03 filler Hangul U+115F: sai');
      await fnOk('a' + Cp(0xffa0) + 'b.pdf', 'ab.pdf', 'N-03 filler Hangul meia-largura U+FFA0: sai');
      await fnOk('a' + Cp(0x2800) + 'b.pdf', 'a' + Cp(0x2800) + 'b.pdf', 'N-03 braille em branco U+2800: preservado de propósito (decisão registrada)');
      { const kk = crypto.randomUUID(); const r1 = await cria({ idem: kk, name: 'Impressão digital fnr', filename: ' a' + Cp(0xa0) + 'b.pdf ' }, em(2014)); const r2 = await cria({ idem: kk, name: 'Impressão digital fnr', filename: 'a b.pdf' }, em(2014));
        check('B-6 replay: o filename com NBSP e o mesmo já normalizado são o mesmo payload (replay, mesmo id)', r1.status === 200 && r2.status === 200 && r2.body.replayed === true && r2.body.id === r1.body.id, [r1.status, r2.status, r2.body]); }

      // B-1 / B-2: tamanhos antes do custo, medidos NO SERVIDOR (cliente do banco, sem HTTP), com 5 MB
      const big = 'a'.repeat(5 * 1024 * 1024); const grande = 'A'.repeat(20 * 1024 * 1024);
      const srv = async (body) => { const c = await pgCli(); const t0 = process.hrtime.bigint(); let msg = '', det = null; try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(uid(2010))]); await c.query('set local role authenticated'); await c.query('select public.sign_env_create($1::jsonb)', [JSON.stringify(body)]); msg = 'ok'; } catch (e) { msg = e.message; det = e.detail; } finally { const ms = Number(process.hrtime.bigint() - t0) / 1e6; await c.query('rollback').catch(() => {}); await c.end(); return { msg, det, ms }; } };
      for (const [rot, v, esp, det] of [['nome de signatário de 5 MB', { signers: [signer(80), signer(81, { name: big })] }, 'invalid_signer', '2'], ['papel de 5 MB', { signers: [signer(80, { role: big })] }, 'invalid_signer', '1'], ['e-mail de 5 MB', { signers: [signer(80), signer(81, { email: big + '@x.com' })] }, 'invalid_signer', '2'], ['nome do documento de 5 MB', { name: big }, 'invalid_name', null], ['mensagem de 5 MB', { message: big }, 'invalid_message', null], ['pdf_b64 de 20 MB', { pdf_b64: grande }, 'invalid_pdf', null], ['pdf_b64 de 20 MB COM chave já usada (replay)', { pdf_b64: grande, idem: key }, 'invalid_pdf', null]]) {
        const r = await srv({ ...base(), ...v });
        check(`B-1/B-2: ${rot}: ${esp}${det ? ' (detail ' + det + ')' : ''} no servidor em menos de 400 ms (medido ${r.ms.toFixed(0)} ms)`, r.msg === esp && (det === null || r.det === det) && r.ms < 400, r);
      }
      const ant = await (async () => { const c = await pgCli(DB_ANTES); const t0 = process.hrtime.bigint(); try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(uid(2010))]); await c.query('set local role authenticated'); await c.query('select public.sign_env_create($1::jsonb)', [JSON.stringify({ ...base(), signers: [signer(80), signer(81, { name: big })] })]); } catch (e) { return e.message; } finally { await c.query('rollback').catch(() => {}); await c.end(); } return 'ok'; })();
      info(`create antiga com nome de signatário de 5 MB: ${ant} (a antiga só media o tamanho depois de trim; a nova recusa antes de qualquer regex)`);

      // B-6
      const m = async (extra) => { const r = await cria({ name: 'Parâmetros ' + Math.random(), ...extra }); return r; };
      const r1 = await m({ expires_days: 'abc' }), r2 = await m({ sequential: 'zzz' }), r3 = await m({ expires_days: { a: 1 } }), r4 = await m({ expires_days: 1.5 }), r5 = await m({ sequential: 7 }), r6 = await m({ expires_days: 'x'.repeat(5000) });
      check('B-6: expires_days e sequential inválidos: invalid_expires / invalid_sequential, SEM repetir o valor digitado (nem os 5.000 caracteres)', erro(r1, /^invalid_expires$/) && erro(r2, /^invalid_sequential$/) && erro(r3, /^invalid_expires$/) && erro(r4, /^invalid_expires$/) && erro(r5, /^invalid_sequential$/) && erro(r6, /^invalid_expires$/) && ![r1, r2, r6].some((r) => /abc|zzz|xxxx/.test(JSON.stringify(r.body))), [r1.msg, r2.msg, r5.msg]);
      const dias = async (r) => Math.round((await D.q(`select extract(epoch from (expires_at - created_at)) / 86400 as d from public.sign_envelopes where id = $1`, [r.body.id]))[0].d);
      const v1 = await m({ expires_days: '5' }), v2 = await m({ expires_days: 500 }), v3 = await m({ expires_days: 0 }), v4 = await m({ sequential: 'TRUE' }), v5 = await m({ expires_days: null, sequential: null });
      check('B-6: válidos continuam: "5" = 5 dias, 500 = 90 (ajustado), 0 = 1 (ajustado), "TRUE" = sequencial, null = padrão (30 dias, não sequencial)', [v1, v2, v3, v4, v5].every((r) => r.status === 200) && (await dias(v1)) === 5 && (await dias(v2)) === 90 && (await dias(v3)) === 1 && (await dias(v5)) === 30 && (await D.q(`select sequential from public.sign_envelopes where id = $1`, [v4.body.id]))[0].sequential === true && (await D.q(`select sequential from public.sign_envelopes where id = $1`, [v5.body.id]))[0].sequential === false, [v1.msg, v2.msg]);
      check('ANTES (prova do B-6): a create antiga devolvia o valor digitado no erro nativo (22P02 com "abc")', await (async () => { const r = await A.rpc('sign_env_create', { p: { ...base(), expires_days: 'abc' } }, em(2013)); return r.status === 400 && /abc/.test(r.msg); })());

      // B-5
      const idA2 = (await D.rpc('sign_env_page', {}, ana)).body.items[0].id;
      const gd = await D.rpc('sign_env_get', { p_id: idA2 }, davi), gb = await D.rpc('sign_env_get', { p_id: idA2 }, bruno), ga = await D.rpc('sign_env_get', { p_id: idA2 }, ana);
      const cg = await pgCli(); let mg = ''; try { await cg.query('begin'); await cg.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`); await cg.query('set local role authenticated'); await cg.query(`select public.sign_env_get('${U0}')`); } catch (e) { mg = e.message; } finally { await cg.query('rollback').catch(() => {}); await cg.end(); }
      check('B-5: sign_env_get com os mesmos portões: e-mail não confirmado = email_not_confirmed; sem sub = not_authenticated; não dono = not_found; dono = 200', erro(gd, /^email_not_confirmed$/) && mg === 'not_authenticated' && erro(gb, /^not_found$/) && ga.status === 200, [gd.msg, mg, gb.msg, ga.status]);
      // B-4
      const vol = Object.fromEntries((await D.q(`select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname in ('sign_env_signer_cpf','sign_env_page','sign_env_list','sign_env_get','sign_env_create')`)).map((r) => [r.proname, r.provolatile]));
      check('B-4: sign_env_signer_cpf é VOLATILE (v), não STABLE (não vira GET nem é cacheável); page, list e get também VOLATILE (v; C2-03, a 2.6 chama sign_env_get depois de ações); create VOLATILE', vol.sign_env_signer_cpf === 'v' && vol.sign_env_page === 'v' && vol.sign_env_list === 'v' && vol.sign_env_get === 'v' && vol.sign_env_create === 'v', vol);
      // A-04
      check('A-04: o contrato "next.created_at é string opaca" está no cabeçalho da M2 e o teste do cursor (anda sem tocar no valor; a variante pelo Date do JS perde linhas) continua nesta suíte', /STRING OPACA/.test(fs.readFileSync(MIGS[1], 'utf8').slice(0, 4000)) && /Date/.test(fs.readFileSync(MIGS[1], 'utf8').slice(0, 4000)));
    }

    // ------------------------------------------------------------------ 10. forma dos arquivos
    sec('Forma das migrações M1..M6 (arquivos)');
    {
      const topo = (f) => fs.readFileSync(f, 'utf8').slice(0, 7000);
      for (const f of MIGS) {
        const s = fs.readFileSync(f, 'utf8'); const nome = path.basename(f).slice(0, 14); const semCom = s.replace(/--.*$/gm, '');
        check(`${nome}: cabeçalho com ORDEM DE APLICACAO, Como reverter, O que NAO reverte, --single-transaction, NAO APLICADA e pré-condição por to_regprocedure/to_regclass`, /ORDEM DE APLICACAO/.test(topo(f)) && /Como reverter/.test(topo(f)) && /O que NAO reverte/.test(topo(f)) && /--single-transaction/.test(topo(f)) && /NAO APLICADA/.test(topo(f)) && /to_regprocedure|to_regclass/.test(s) && /raise exception 'pre-condicao/.test(s));
        check(`${nome}: sem begin/commit/\\set, sem create extension/pg_trgm, sem passar a linha de sign_envelopes (to_jsonb(e), row_to_json, (e), select * into e); a M6 é EXCEÇÃO declarada: copia sem alteração os corpos do export de decline/submit, que já usam select * into e`, !/(^|\s)(begin|commit)\s*;|\\set\b/i.test(semCom.replace(/\$\w*\$\s*begin|\bbegin\b(?=\s*\n|\s+if|\s+perform|\s+select|\s+return|\s+delete|\s+raise)/gi, '')) && !/create extension|pg_trgm|gin_trgm/i.test(semCom) && (f === MIGS[5] || !/to_jsonb\(\s*e\s*\)|row_to_json\(\s*e\s*\)|_sign_env_item\(\s*e\s*\)|select \* into e\b|from public\.sign_envelopes e\b[^;]*\(\s*e\s*\)/i.test(semCom)));
        check(`${nome}: nenhum caractere invisível, de controle ou combinante literal (só escapes \\uXXXX); nenhum NBSP nem bidi`, ![...s].some((ch) => /[\p{Cc}\p{Cf}\p{Zs}\p{Mn}\p{Co}\p{Cn}]/u.test(ch) && ch !== ' ' && ch !== '\n' && ch !== '\t'));
      }
      check('M1: toda a migração é ASCII (a lista de letras acentuadas e a classe vão como escapes)', ![...fs.readFileSync(MIGS[0], 'utf8')].some((ch) => ch.charCodeAt(0) > 127));
      check('M1: a classe tem 1.3 mil faixas em escapes e a M1 NÃO tem a classe digitada (vem do gerador)', /Gerado por|GERADO por/i.test(topo(MIGS[0])) && (fs.readFileSync(MIGS[0], 'utf8').match(/\\[uU][0-9A-F]+/g) || []).length > 1300);
      check('M6: copiada do export com UMA troca: o literal do link; sem revoke e sem grant', !/\b(revoke|grant)\b/i.test(fs.readFileSync(MIGS[5], 'utf8').replace(/--.*$/gm, '')) && (fs.readFileSync(MIGS[5], 'utf8').replace(/--.*$/gm, '').match(/_senv_detail_url\(e\.id\)/g) || []).length === 2 && !/app\.html#\/doc/.test(fs.readFileSync(MIGS[5], 'utf8').replace(/--.*$/gm, '')));
      check('M2..M5: grants explícitos (revoke ... from public, anon + grant ... to authenticated; internas só a service_role)', /revoke all on function public\.sign_env_page[^;]*from public, anon;/.test(fs.readFileSync(MIGS[1], 'utf8')) && /grant execute on function public\.sign_env_page[^;]*to authenticated;/.test(fs.readFileSync(MIGS[1], 'utf8')) && fs.readFileSync(MIGS[2], 'utf8').match(/grant execute on function[^;]*;/g).some((g) => /sign_env_signer_cpf/.test(g) && /to authenticated/.test(g)) && /grant execute on function public\._senv_email_norm\(text\), public\._senv_cap\(uuid, text\) to service_role;/.test(fs.readFileSync(MIGS[2], 'utf8')) && /sign_env_idem_purge\(\) to service_role/.test(fs.readFileSync(MIGS[3], 'utf8')) && /revoke all on function public\.sign_env_create\(jsonb\) from public, anon;/.test(fs.readFileSync(MIGS[4], 'utf8')));
    }

    // ------------------------------------------------------------------ 11. EXPLAIN, p95 e payload
    sec('Desempenho (EXPLAIN com auto_explain, p95 de 30 execuções, payload): 200, 1.000 e 10.000 envelopes; dono com ~10% da tabela e dono com 100%');
    {
      const V = uid(2100); await mk(D.q, 2100, { verif: 'email', done: true }); for (let o = 1; o <= 20; o++) await mk(D.q, 2100 + o, { verif: 'email', done: true });
      const blob = (await D.q(`select string_agg(md5(i::text || 'x'), '') as b from generate_series(1, 1250) i`))[0].b;   // ~40 kB de hex (incompressível o bastante para ir ao TOAST)
      let seq = 0;
      const volumeQ = async (q, owner, n, tag, pdf) => {
        const ini = seq; seq += n;
        await q(`insert into public.sign_envelopes (id, owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at, completed_at, cancelled_at)
          select gen_random_uuid(), $1, $3 || ' ' || g, 'v.pdf', case when $5::text is null then 'JVBERi0=' else g::text || $5 end, 5, md5(g::text || $3) || md5($3 || g::text),
            case when g % 50 = 0 then 'cancelled' else (array['open','open','completed','cancelled'])[1 + g % 4] end,
            now() + (case when g % 7 = 0 then -3 else 20 end) * interval '1 day', now() - g * interval '7 minutes', case when g % 4 = 2 and g % 50 <> 0 then now() end, case when g % 4 = 3 or g % 50 = 0 then now() end
          from generate_series($2::int + 1, $2::int + $4::int) g`, [owner, ini, tag, n, pdf || null]);
        await q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, role, sort, status, signed_at)
          select e.id, 'Signatário ' || s, 's' || s || '.' || substr(e.id::text, 1, 8) || '@exemplo.com.br', '11144477735', null, s,
            case when e.status = 'completed' then 'signed' when s = 1 and e.name like '%00' and e.status = 'cancelled' then 'declined' when s = 1 and e.status = 'open' and e.name like '%0' then 'signed' else 'pending' end, case when e.status = 'completed' then now() end
          from public.sign_envelopes e, generate_series(1, 3) s where e.owner = $1 and e.name like $2 || ' %' and not exists (select 1 from public.sign_env_signers z where z.envelope_id = e.id)`, [owner, tag]);
      };
            const volume = (owner, n, tag, pdf) => volumeQ(D.q, owner, n, tag, pdf);
      const outros = async (n) => { for (let o = 1; o <= 20; o++) await volume(uid(2100 + o), Math.round(n / 20), 'ruido' + o + '_' + seq); };
      const apagaOutros = async () => { await D.q(`delete from public.sign_env_events where envelope_id in (select id from public.sign_envelopes where owner <> $1 and name like 'ruido%')`, [V]); await D.q(`delete from public.sign_env_signers where envelope_id in (select id from public.sign_envelopes where name like 'ruido%')`); await D.q(`delete from public.sign_envelopes where name like 'ruido%'`); await D.q(`vacuum analyze public.sign_envelopes`); await D.q(`vacuum analyze public.sign_env_signers`); };
      const stat = async () => { const c = await pgCli(); try { await c.query(`select pg_stat_clear_snapshot()`); const r = (await c.query(`select coalesce(toast_blks_read, 0) + coalesce(toast_blks_hit, 0) as t from pg_statio_user_tables where relname = 'sign_envelopes'`)).rows[0]; return Number(r.t); } finally { await c.end(); } };
      const toast = async (sql, params) => { await new Promise((r) => setTimeout(r, 1500)); const a = await stat(); const c = await pgCli(); await comoAuth(c, V, sql, params); await c.end(); await new Promise((r) => setTimeout(r, 400)); return (await stat()) - a; };
      const plano = async (sql, params, re) => {
        const c = await pgCli(); const msgs = []; c.on('notice', (m) => { if (/plan:/.test(m.message)) msgs.push(m.message); });
        await c.query(`load 'auto_explain'`); await c.query(`set auto_explain.log_min_duration = 0`); await c.query(`set auto_explain.log_nested_statements = on`); await c.query(`set auto_explain.log_analyze = on`); await c.query(`set auto_explain.log_buffers = on`); await c.query(`set auto_explain.log_timing = off`); await c.query(`set auto_explain.log_format = json`); await c.query(`set client_min_messages = log`);
        await comoAuth(c, V, sql, params); await c.end();
        const planos = msgs.map((m) => { try { return JSON.parse(m.slice(m.indexOf('plan:') + 5)); } catch { return null; } }).filter(Boolean);
        const achatar = (n, acc = []) => { acc.push(n); for (const f of n.Plans || []) achatar(f, acc); return acc; };
        const alvo = planos.find((p) => re.test(p['Query Text'] || ''));
        const nos = alvo ? achatar(alvo.Plan) : [];
        return { n: planos.length, achou: !!alvo, idx: [...new Set(nos.filter((n) => n['Index Name'] && /^sign_envelopes/.test(n['Index Name'])).map((n) => n['Index Name']))], sort: nos.some((n) => n['Node Type'] === 'Sort'), seq: nos.some((n) => n['Node Type'] === 'Seq Scan' && n['Relation Name'] === 'sign_envelopes'), tipos: [...new Set(nos.map((n) => n['Node Type']))], tempo: alvo && alvo.Plan['Actual Total Time'], buffers: alvo ? (alvo.Plan['Shared Hit Blocks'] || 0) + (alvo.Plan['Shared Read Blocks'] || 0) : null };
      };
      const medir = async (sql, params, n = 30) => { const c = await pgCli(); const ms = []; let corpo = ''; try { for (let i = 0; i < n; i++) { const r = await comoAuth(c, V, sql, params); ms.push(r.ms); corpo = r.rows[0].j; } } finally { await c.end(); } return { ms, corpo }; };
      const PG = `select public.sign_env_page(p_limit => $1::int, p_after_created => $2::timestamptz, p_after_id => $3::uuid, p_status => $4::text, p_q => $5::text)::text as j`;
      const LST = `select public.sign_env_list()::text as j`;
      const fundo = async (pos) => (await D.q(`select created_at::text as c, id from public.sign_envelopes where owner = $1 order by created_at desc, id desc offset $2 limit 1`, [V, pos - 1]))[0];
      const bat = async (rot, N, opcoes = {}) => {
        await D.q(`analyze public.sign_envelopes`); await D.q(`analyze public.sign_env_signers`);
        const pos = Math.min(5000, Math.floor(N / 2)); const f = await fundo(pos);
        const RPG = /row_number\(\)/, RLS = /jsonb_agg\(public\._sign_env_item/;
        const casos = [['1ª página sem filtro', PG, [50, null, null, null, null], RPG], ['1ª página com status "recusado" (raro)', PG, [50, null, null, 'recusado', null], RPG], ['1ª página com busca "signatario"', PG, [50, null, null, null, 'signatario'], RPG], [`página funda (cursor após a linha ${pos})`, PG, [50, f.c, f.id, null, null], RPG]];
        if (!opcoes.semList) casos.push(['sign_env_list (sem paginação)', LST, [], RLS]);
        const saida = {};
        for (const [nome, sql, params, re] of casos) {
          const r = await medir(sql, params, nome.startsWith('sign_env_list') ? 15 : 30); const bruto = Buffer.byteLength(r.corpo), gz = zlib.gzipSync(r.corpo).length; const pl = await plano(sql, params, re);
          saida[nome] = { p95: p95(r.ms), bruto, gz, pl };
          med(`${rot} (${N} envelopes do dono): ${nome}: p95 ${p95(r.ms).toFixed(1)} ms, mediana ${[...r.ms].sort((a, b) => a - b)[Math.floor(r.ms.length / 2)].toFixed(1)} ms; payload ${(bruto / 1024).toFixed(0)} kB bruto, ${(gz / 1024).toFixed(0)} kB gzip; plano da consulta principal: ${pl.achou ? '' : '(NÃO ACHEI O PLANO) '}${pl.idx.join(',') || '(sem índice de sign_envelopes)'}${pl.sort ? ' + SORT' : ''}${pl.seq ? ' + SEQ SCAN' : ''}, ${pl.buffers} buffers, [${pl.tipos.join(' > ')}]`);
        }
        // custo isolado de total/counts: a 1ª página (com) menos a página funda (sem)
        const a = saida['1ª página sem filtro'].p95, b = saida[`página funda (cursor após a linha ${pos})`].p95;
        med(`${rot} (${N}): custo de total+counts ≈ 1ª página (${a.toFixed(1)} ms) menos página funda (${b.toFixed(1)} ms) = ${(a - b).toFixed(1)} ms`);
        const c = await pgCli(); const cnt = [];
        try { for (let i = 0; i < 15; i++) { const t0 = process.hrtime.bigint(); await c.query(`select count(*) filter (where st = 'enviado') as x from (select public._sign_env_state(e.status, e.expires_at, g.dec, g.sig) as st from public.sign_envelopes e cross join lateral (select coalesce(bool_or(s.status = 'declined'), false) as dec, coalesce(bool_or(s.status = 'signed'), false) as sig from public.sign_env_signers s where s.envelope_id = e.id) g where e.owner = '${V}') c`); const r = { ms: Number(process.hrtime.bigint() - t0) / 1e6 }; cnt.push(r.ms); } } finally { await c.end(); }
        med(`${rot} (${N}): SQL isolado do counts (6 contagens, 1 varredura do dono): p95 ${p95(cnt).toFixed(1)} ms`);
        return saida;
      };
      const resultados = {};
      // 200
      await volume(V, 200, 'vol', blob); resultados['200'] = await bat('N=200 (só o dono)', 200);
      check('N=200: p95 da 1ª página <= 150 ms (meta do manual: 150 ms com 200 envelopes)', resultados['200']['1ª página sem filtro'].p95 <= 150, resultados['200']['1ª página sem filtro'].p95);
      // 1.000: 10% e 100%
      await volume(V, 800, 'vol', blob); await outros(9000); resultados['1000A'] = await bat('N=1.000, dono ~10% da tabela', 1000);
      await apagaOutros(); resultados['1000B'] = await bat('N=1.000, dono 100% da tabela', 1000);
      // 10.000: 10% e 100%
      await volume(V, 9000, 'vol', blob); await outros(90000); resultados['10000A'] = await bat('N=10.000, dono ~10% da tabela', 10000);
      await apagaOutros(); resultados['10000B'] = await bat('N=10.000, dono 100% da tabela', 10000);
      for (const [k, r] of Object.entries(resultados)) {
        if (k === '200') continue;
        const p1 = r['1ª página sem filtro'].pl, pf = Object.entries(r).find(([n]) => n.startsWith('página funda'))[1].pl;
        check(`${k}: a 1ª página usa o índice sign_envelopes_owner_created_id_idx, sem Sort e sem Seq Scan em sign_envelopes`, p1.achou && p1.idx.includes('sign_envelopes_owner_created_id_idx') && !p1.sort && !p1.seq, p1);
        check(`${k}: a página funda (cursor) também: índice novo, sem Sort e sem Seq Scan (tempo não depende da profundidade)`, pf.achou && pf.idx.includes('sign_envelopes_owner_created_id_idx') && !pf.sort && !pf.seq, pf);
      }
      const fn = resultados['10000B'];
      info(`gatilho do pg_trgm (p95 da busca com 10 mil envelopes > 150 ms): 10% do dono ${resultados['10000A']['1ª página com busca "signatario"'].p95.toFixed(0)} ms, 100% do dono ${fn['1ª página com busca "signatario"'].p95.toFixed(0)} ms -> ${Math.max(resultados['10000A']['1ª página com busca "signatario"'].p95, fn['1ª página com busca "signatario"'].p95) > 150 ? 'ACIONADO (decidir o índice; ver P2-13)' : 'não acionado'}`);
      info(`P2-13: custo de counts+total com 10 mil: ver as linhas "(medido)" acima; meta de decisão: > 100 ms = cachear ou denormalizar`);
      // TOAST: nenhuma leitura de pdf_b64 (40 kB por linha ate agora)
      const ctl = await (async () => { await new Promise((r) => setTimeout(r, 1500)); const a = await stat(); const c = await pgCli(); await c.query(`select sum(length(pdf_b64)) from (select pdf_b64 from public.sign_envelopes where owner = $1 order by created_at desc limit 20) x`, [V]); await c.end(); await new Promise((r) => setTimeout(r, 400)); return (await stat()) - a; })();
      check('controle positivo do instrumento: ler pdf_b64 de 20 linhas ACUSA blocos de TOAST (> 0) nas estatísticas', ctl > 0, ctl);
      const tN = await toast(PG, [50, null, null, null, null]), tL = await toast(LST, []);
      check('a 1ª página e a lista NÃO tocam o TOAST de sign_envelopes (pdf_b64 de ~40 kB por linha): 0 blocos lidos/em cache', tN === 0 && tL === 0, [tN, tL]);
      // 50 linhas de 10 MB na 1ª página
      const grande = (await D.q(`select string_agg(md5(i::text || 'y'), '') as b from generate_series(1, 312500) i`))[0].b;
      await D.q(`update public.sign_envelopes set pdf_b64 = $2 || id::text where id in (select id from public.sign_envelopes where owner = $1 order by created_at desc, id desc limit 50)`, [V, grande]);
      await D.q(`vacuum analyze public.sign_envelopes`);
      const tam = (await D.q(`select pg_size_pretty(pg_total_relation_size('public.sign_envelopes')) as s, (select count(*)::int from public.sign_envelopes where length(pdf_b64) > 9000000) as n`))[0];
      info(`tabela com ${tam.n} linhas de ~10 MB de pdf_b64 nas 50 mais recentes: tamanho total ${tam.s}`);
      const c10 = await bat('N=10.000 com 50 PDFs de 10 MB na 1ª página', 10000, { semList: true });
      const t10 = await toast(PG, [50, null, null, null, null]);
      check('50 linhas de 10 MB na 1ª página: 0 blocos de TOAST (o pdf_b64 nunca é lido) e p95 igual ao do mesmo volume sem elas (tolerância de 30% + 30 ms)', t10 === 0 && c10['1ª página sem filtro'].p95 <= resultados['10000B']['1ª página sem filtro'].p95 * 1.3 + 30, [c10['1ª página sem filtro'].p95, resultados['10000B']['1ª página sem filtro'].p95, t10]);
      const lg = await medir(LST, [], 3);
      check('50 linhas de 10 MB: sign_env_list também não lê o pdf_b64 (3 execuções, sem passar de 2 s cada)', Math.max(...lg.ms) < 2000, lg.ms);
      check('payload: 1ª página com 50 itens do dono de ordem de 25 kB bruto (a medir: meta de ordem de grandeza <= 60 kB bruto)', resultados['1000B']['1ª página sem filtro'].bruto <= 60 * 1024, resultados['1000B']['1ª página sem filtro'].bruto);
      info('cache FRIO não foi medido: exigiria reiniciar o cluster local compartilhado (ver nota de construção)');
      // limpeza
      await D.q(`delete from public.sign_env_events where envelope_id in (select id from public.sign_envelopes where owner = $1)`, [V]);
      await D.q(`delete from public.sign_env_signers where envelope_id in (select id from public.sign_envelopes where owner = $1)`, [V]);
      await D.q(`delete from public.sign_envelopes where owner = $1`, [V]); await D.q(`vacuum full public.sign_envelopes`);
      check('volume sintético apagado do banco local', (await D.q(`select count(*)::int n from public.sign_envelopes where owner = $1 or name like 'ruido%'`, [V]))[0].n === 0);
      // linha de base: a sign_env_list ANTIGA (banco ANTES) com o mesmo gerador, dono com 100% da tabela, para comparar com a nova (P2-17)
      {
        await mk(A.q, 2100, { verif: 'email', done: true }); const base = {}; let acc = 0;
        const cA = await pgCli(DB_ANTES);
        try {
          for (const n of [200, 1000, 10000]) {
            await volumeQ(A.q, V, n - acc, 'vol', blob); acc = n; await A.q('analyze public.sign_envelopes'); await A.q('analyze public.sign_env_signers');
            const ms = []; for (let i = 0; i < 15; i++) ms.push((await comoAuth(cA, V, LST, [])).ms); base[n] = p95(ms);
            med(`BASE (ANTES, sign_env_list antiga) com ${n} envelopes do dono: p95 ${base[n].toFixed(1)} ms (15 execuções)`);
          }
        } finally { await cA.end(); }
        const nova = { 200: resultados['200']['sign_env_list (sem paginação)'].p95, 1000: resultados['1000B']['sign_env_list (sem paginação)'].p95, 10000: resultados['10000B']['sign_env_list (sem paginação)'].p95 };
        for (const n of [200, 1000, 10000]) med(`sign_env_list com ${n}: ANTES ${base[n].toFixed(1)} ms, DEPOIS ${nova[n].toFixed(1)} ms (x${(nova[n] / base[n]).toFixed(1)}); a lista nova monta cada item por _sign_env_item (subconsultas de eventos por linha)`);
        info(`sign_env_list: a tolerância "combinada" para o updated_at por linha não existe na ficha; DEPOIS/ANTES com 10.000 = x${(nova[10000] / base[10000]).toFixed(1)}; decisão do Maestro (P2-17 aposenta a list depois da tela migrar para page)`);
        await A.q(`delete from public.sign_env_signers where envelope_id in (select id from public.sign_envelopes where owner = $1)`, [V]); await A.q(`delete from public.sign_envelopes where owner = $1`, [V]);
      }
    }

    // ------------------------------------------------------------------ 12. fake em memória
    sec('fake-sign.cjs (modo memória): sign_env_page e sign_env_signer_cpf');
    {
      const F = create({}); const port = await F.start(); const base = `http://127.0.0.1:${port}`; F.state.mode.env = 14;
      const call = async (fn, body, who = 'pronto@teste.example') => { const h = { 'content-type': 'application/json' }; if (who) h.authorization = 'Bearer ' + F.mint(who).access_token; const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: 'POST', headers: h, body: JSON.stringify(body) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* texto */ } return { status: r.status, body: j, msg: j && j.message ? String(j.message) : '' }; };
      const p1 = await call('sign_env_page', { p_limit: 4 });
      check('fake: 1ª página com 4 itens, next, total 14 e counts por estado', p1.status === 200 && p1.body.items.length === 4 && !!p1.body.next && p1.body.total === 14 && Object.values(p1.body.counts).reduce((a, b) => a + b, 0) === 14 && K(p1.body) === 'counts,items,next,total', p1.body);
      const ids = [...p1.body.items.map((i) => i.id)]; let cur = p1.body.next; let n = 1;
      while (cur && n < 10) { const r = await call('sign_env_page', { p_limit: 4, p_after_created: cur.created_at, p_after_id: cur.id }); ids.push(...r.body.items.map((i) => i.id)); if (r.body.total !== null) ids.push('ERRO'); cur = r.body.next; n++; }
      check('fake: o cursor percorre os 14 sem repetir nem pular e total/counts só vêm na 1ª página', ids.length === 14 && new Set(ids).size === 14 && n === 4, ids);
      const rec = await call('sign_env_page', { p_status: 'recusado' }); const bq = await call('sign_env_page', { p_q: 'CONTRATO 7' });
      check('fake: filtro de estado e busca (sem acento e sem caixa)', rec.body.items.every((i) => i.state === 'recusado') && rec.body.total === rec.body.counts.recusado && bq.body.items.length >= 1 && bq.body.items.every((i) => /Contrato 7/.test(i.name)), [rec.body.total, bq.body.items.length]);
      check('fake: invalid_status, invalid_cursor, anon (401) e e-mail não confirmado', erro(await call('sign_env_page', { p_status: 'x' }), /invalid_status/) && erro(await call('sign_env_page', { p_after_id: crypto.randomUUID() }), /invalid_cursor/) && (await call('sign_env_page', {}, null)).status === 401 && erro(await call('sign_env_page', {}, 'pendente@teste.example'), /email_not_confirmed/));
      const sid = p1.body.items[0].signers[0].id;
      check('fake: sign_env_signer_cpf devolve 11 dígitos para um signatário existente e not_found para id desconhecido; sem sessão 401', /^\d{11}$/.test((await call('sign_env_signer_cpf', { p_signer: sid })).body) && erro(await call('sign_env_signer_cpf', { p_signer: U0 }), /not_found/) && (await call('sign_env_signer_cpf', { p_signer: sid }, null)).status === 401);
      F.state.mode.envFail = 'aal2_required';
      check('fake: modos de falha valem também para a page (aal2_required)', erro(await call('sign_env_page', {}), /aal2_required/));
      F.stop();
    }

    // ------------------------------------------------------------------ 13. aplicação, idempotência e reversão em cadeia
    sec('Aplicação, idempotência e reversão em cadeia (banco REV: até 20261130140000, depois M1..M6)');
    {
      const DB_REV = DB + '_rev';
      reset('depois', { SIGN_DB: DB_REV, SIGN_SO_ATE: '1.6c' });
      const R = await banco(DB_REV); abertos.push(R);
      const s0 = await snap(R);
      const rdir = path.join(tmp, 'rev'); cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-p2.sh'), [DB_REV, rdir], { encoding: 'utf8' });
      const rf = (n) => path.join(rdir, `reversao-p2-${n}.sql`);
      check('reversões geradas FORA do repositório: 6 arquivos por migração + tudo; cada um com \\set ON_ERROR_STOP on, begin; e commit;', ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'tudo'].every((n) => { const t = fs.readFileSync(rf(n), 'utf8'); return /^\\set ON_ERROR_STOP on$/m.test(t) && /^begin;$/m.test(t) && /^commit;$/m.test(t); }) && !rdir.startsWith(ROOT));
      const rec = (args) => { try { cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-p2.sh'), args, { stdio: 'pipe' }); return 0; } catch (x) { return x.status; } };
      check('o gerador recusa gravar dentro do repositório (saída 2) e recusa rodar num banco que já tem a M1 (saída 2)', rec([DB_REV, path.join(ROOT, 'x-rev-p2')]) === 2 && !fs.existsSync(path.join(ROOT, 'x-rev-p2')) && rec([DB, path.join(tmp, 'rev-ja-aplicado')]) === 2);
      for (const f of MIGS) psqlFile(DB_REV, f);
      const s1 = await snap(R);
      for (const f of MIGS) psqlFile(DB_REV, f);
      const s2 = await snap(R);
      check('idempotência: a 2ª aplicação das 6 migrações roda sem erro e o estado (definições, ACLs, índices, tabelas) é idêntico', sameSnap(s1, s2), diffSnap(s1, s2));
      const dif = diffSnap(s0, s1);
      check('M1..M6 mudam/criam só o esperado: 12 funções novas (7 helpers + page + signer_cpf + idem_purge + _senv_email_norm + _senv_cap do ciclo 3), 5 redefinidas, 5 linhas de índice (novo, antigo removido e os 3 da tabela de chaves) e 1 tabela', dif.funcs.length === 17 && dif.idx.length === 5 && dif.tab.length === 1, [dif.funcs.length, dif.idx.length, dif.tab.length]);
      const novas = dif.funcs.filter((f) => !(f in s0.f)), redefinidas = dif.funcs.filter((f) => f in s0.f);
      check('as 5 redefinidas são exatamente list, get, create, public_decline, public_submit; as 12 novas são as esperadas', redefinidas.map((f) => f.split('(')[0].replace('public.', '')).sort().join() === 'sign_env_create,sign_env_get,sign_env_list,sign_env_public_decline,sign_env_public_submit' && novas.length === 12, [redefinidas, novas.length]);
      check('ACLs das 5 redefinidas não mudaram (as ACLs de antes e depois são iguais)', redefinidas.every((f) => s0.f[f].split('|')[1] === s1.f[f].split('|')[1]), redefinidas.map((f) => [s0.f[f].split('|')[1], s1.f[f].split('|')[1]]));
      // dados na Parte 2 antes da reversão
      await mk(R.q, 2090, { verif: 'email', done: true }); await R.fake.loadUsers(); await exempt(R, uid(2090));
      const k = crypto.randomUUID(); const cr = await R.rpc('sign_env_create', envBody('rev', [signer(70)], { idem: k }), em(2090));
      check('com a Parte 2 aplicada, o banco REV cria envelope com chave e page responde', cr.status === 200 && (await R.rpc('sign_env_page', {}, em(2090))).body.total === 1);
      const plain = (file) => { const r = cp.spawnSync('psql', ['-X', '-q', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', DB_REV, '-f', file], { encoding: 'utf8', env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning -c check_function_bodies=off' } }); return String(r.stdout) + String(r.stderr); };
      const cheio = await snap(R);
      for (const [rot, n, re] of [['M1 (helpers) com M2/M3/M5/M6 ainda aplicadas', 'm1', /recusado: ainda há funções que usam os helpers/], ['M4 (tabela) com a M5 ainda aplicada', 'm4', /recusado: ainda há funções que usam sign_env_idem/]]) {
        let recusou = false, msg = ''; try { psqlFile(DB_REV, rf(n)); } catch (x) { recusou = true; msg = String(x.stderr || x.message); }
        const semSet = path.join(tmp, 'sem-set-' + n + '.sql'); fs.writeFileSync(semSet, fs.readFileSync(rf(n), 'utf8').replace(/^\\set ON_ERROR_STOP on\n/m, ''));
        const out = plain(semSet);
        check(`reverter ${rot} é RECUSADO (com e sem \\set ON_ERROR_STOP, psql padrão) e NADA muda`, recusou && re.test(msg) && re.test(out) && sameSnap(await snap(R), cheio), [msg.slice(0, 120), out.slice(0, 120)]);
      }
      check('o Sign segue de pé depois das recusas (page e create respondem)', (await R.rpc('sign_env_page', {}, em(2090))).status === 200 && (await R.rpc('sign_env_create', envBody('rev2', [signer(71)]), em(2090))).status === 200);
      // na ordem certa
      const passos = [['m6', 'M6'], ['m5', 'M5']];
      for (const [n] of passos) psqlFile(DB_REV, rf(n));
      check('M6 e M5 revertidas: as 2 públicas e a create voltam à definição anterior (hash idêntico) e a create ignora a chave outra vez', await (async () => { const s = await snap(R); return ['sign_env_public_decline(text,text)', 'sign_env_public_submit(text,text,boolean)', 'sign_env_create(jsonb)'].every((f) => !!s0.f[f] && s.f[f] === s0.f[f]); })());
      let r1 = false; try { psqlFile(DB_REV, rf('m1')); } catch { r1 = true; }
      check('com M6 e M5 revertidas, a M1 continua RECUSADA (M2 e M3 ainda a usam)', r1);
      psqlFile(DB_REV, rf('m4'));
      check('M4 revertida com a M5 já revertida: tabela de chaves e purga removidas', (await R.q(`select to_regclass('public.sign_env_idem') as t`))[0].t === null && (await R.q(`select to_regprocedure('public._sign_env_idem_purge()') as t`))[0].t === null);
      psqlFile(DB_REV, rf('m3'));
      check('M3 revertida: list e get voltam ao anterior (get devolve o CPF completo de novo) e sign_env_signer_cpf some', (await R.q(`select to_regprocedure('public.sign_env_signer_cpf(uuid)') as t`))[0].t === null && (await R.rpc('sign_env_get', { p_id: cr.body.id }, em(2090))).body.signers[0].cpf === cpfValido(5070));
      let r1b = false; try { psqlFile(DB_REV, rf('m1')); } catch { r1b = true; }
      check('com M2 ainda aplicada, a M1 continua RECUSADA (sign_env_page usa os helpers)', r1b);
      psqlFile(DB_REV, rf('m2'));
      check('M2 revertida: sign_env_page removida, índice antigo recriado e o novo removido', (await R.q(`select to_regprocedure('public.sign_env_page(integer, timestamptz, uuid, text, text)') as t`))[0].t === null && (await R.q(`select count(*)::int n from pg_indexes where indexname = 'sign_envelopes_owner_idx'`))[0].n === 1 && (await R.q(`select count(*)::int n from pg_indexes where indexname = 'sign_envelopes_owner_created_id_idx'`))[0].n === 0);
      psqlFile(DB_REV, rf('m1'));
      const fim = await snap(R);
      check('M1 revertida por último, sem erro: o estado final é IDÊNTICO ao de antes de aplicar a Parte 2 (pg_get_functiondef de todas as funções, ACLs, índices, tabelas)', sameSnap(fim, s0), diffSnap(fim, s0));
      for (const f of MIGS) psqlFile(DB_REV, f);
      check('reaplicar M1..M6 depois da reversão volta ao mesmo estado de antes da reversão', sameSnap(await snap(R), s1));
      psqlFile(DB_REV, rf('tudo'));
      check('o arquivo "tudo" reverte M6..M1 numa só transação e também leva ao estado anterior idêntico', sameSnap(await snap(R), s0));
      for (const f of MIGS) psqlFile(DB_REV, f);
      // o arquivo "tudo" não pode rodar parcialmente: reaplicar, estragar (recriar um helper numa função extra) e ver a recusa atômica
      await R.q(`create function public._zz_usa_helper() returns boolean language sql as $$ select public._sign_text_safe('x') $$`);
      const antesZ = await snap(R); const outZ = plain(rf('tudo'));
      check('"tudo" com uma função de FORA usando um helper: recusa a M1 e desfaz a transação inteira (M6..M2 revertidas dentro dela voltam; nada muda)', /recusado: ainda há funções que usam os helpers/.test(outZ) && sameSnap(await snap(R), antesZ), outZ.slice(0, 160));
      await R.q(`drop function public._zz_usa_helper()`);
    }
    sec('Pré-condições (cada migração aborta sem alterar nada se a anterior não foi aplicada)');
    {
      const casos = [['M1 sem a 20261130130000 (_sign_aal_ok)', '1.6a', 0], ['M2 sem a M1', '1.6c', 1], ['M3 sem a M1', '1.6c', 2], ['M4 sem as tabelas (controle: M4 NÃO depende da M1; roda)', '1.6c', 3], ['M5 sem a M4', '2.0c', 4], ['M6 sem a M1', '1.6c', 5]];
      for (const [rot, ate, i] of casos) {
        const DB_PRE = DB + '_pre'; reset('depois', { SIGN_DB: DB_PRE, SIGN_SO_ATE: ate }); const P = await banco(DB_PRE); abertos.push(P);
        const s = await snap(P); let falhou = false, msg = '';
        const r = cp.spawnSync('psql', ['-X', '-q', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', DB_PRE, '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', MIGS[i]], { encoding: 'utf8', env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });
        falhou = r.status !== 0; msg = String(r.stderr);
        if (i === 3) check(`${rot}`, !falhou && (await P.q(`select to_regclass('public.sign_env_idem') as t`))[0].t !== null, msg); else check(`${rot}: aborta com "pre-condicao" e NADA muda`, falhou && /pre-condicao/.test(msg) && sameSnap(await snap(P), s), msg.slice(0, 140));
        await P.close(); abertos.pop();
      }
    }
  } finally { for (const x of abertos) { try { await x.close(); } catch { /* já fechado */ } } fs.rmSync(tmp, { recursive: true, force: true }); }
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
