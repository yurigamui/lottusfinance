// Seção 2.8 (banco): sign_env_inbox e sign_env_my_link lidos pela Inbox, em Postgres LOCAL isolado. ANTES = até a M7 (reset.sh antes28); DEPOIS = + M8 (20261203130000). Nada em produção.
// Numeração T1..T10 derivada do AC17 da spec e do bloco "2.8 Inbox" de decisoes.md (a lista própria do arquiteto não está nos arquivos lidos):
//   T1 cada um vê só os seus; T2 outro usuário não vê (e-mail de caixa mista casa); T3 IDOR de p_signer (not_found); T4 anon sem execução; T5 e-mail não confirmado;
//   T6 MFA aal1 = aal2_required (leituras e my_link); T7 filtros (cancelado, recusado, vencido somem; quem assinou fica); T8 sequencial (waiting e not_your_turn);
//   T9 desempenho (EXPLAIN, p95, payload com 200 e 1.000); T10 conteúdo do JSON (sem CPF/PDF/id de envelope; só os campos da lista) e as pós-condições da M8.
// FUNDOS (sign_my_documents / sign_my_link): NÃO VERIFICADO (T-06: o ambiente não tem dados reais do Partners). Aqui só se confere ACL, volatilidade e que a trava da M8 está no corpo.
// Uso: SIGN_SCHEMA=/root/sign-schema.sql SIGN_DB=<unico> SIGN_DB_ANTES=<unico>_antes node t-inbox-db.cjs
const { check, done, res } = require('./lib.cjs');
const { banco, reset, DB, PORT } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES'); process.exit(2); }
const zlib = require('zlib'), crypto = require('crypto');
const { Client } = require('pg');
const { mk, cpfValido, uid } = require('./onb-lib.cjs');
const em = (n) => `onb${n}@teste.example`;
const info = (s) => res.lines.push('  (medido) ' + s);
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
const erro = (r, re) => r.status >= 400 && re.test(r.msg || '');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const pdf = Buffer.from('%PDF-1.4\n% inbox-db\n' + 'x'.repeat(1024)).toString('base64');
const claims = (sub, aal) => JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal: aal || 'aal1' });
async function comoAuth(c, sub, sql, params, aal) {
  await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(sub, aal)]); await c.query('set local role authenticated');
  const t0 = process.hrtime.bigint();
  try { const r = await c.query(sql, params); return { ms: Number(process.hrtime.bigint() - t0) / 1e6, rows: r.rows }; } finally { await c.query('rollback'); }
}

async function cenario(X) {
  const [ana, bruno, carla, davi, maria] = [6001, 6002, 6003, 6004, 6005].map(em);
  for (const n of [6001, 6002, 6003, 6005]) { await mk(X.q, n, { verif: 'email', done: true }); await X.q(`select public._sign_account($1::uuid)`, [uid(n)]); await X.q(`update public.sign_accounts set exempt = true where user_id = $1`, [uid(n)]); }
  await mk(X.q, 6004, { verif: 'email', done: true, confirmado: false });
  await X.fake.loadUsers();
  const sg = (n, email) => ({ name: 'Signatário Exemplo ' + n, email, cpf: cpfValido(9100 + n) });
  const mkEnv = async (nome, signers, extra) => { const r = await X.rpc('sign_env_create', { p: { name: nome, filename: 'a.pdf', pdf_b64: pdf, signers, ...(extra || {}) } }, ana); if (r.status !== 200) throw new Error('create: ' + JSON.stringify(r.body)); return r.body.id; };
  const sigs = (id) => X.q(`select id, email, status, sort from public.sign_env_signers where envelope_id = $1 order by sort`, [id]);
  return { ana, bruno, carla, davi, maria, sg, mkEnv, sigs };
}

(async () => {
  console.info('recriando bancos locais isolados (ANTES = até M7, DEPOIS = + M8)...');
  reset('antes28'); reset('depois');
  const A = await banco(process.env.SIGN_DB_ANTES), D = await banco(DB);
  const cli = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: DB }); await cli.connect();
  try {
    for (const [X, rot] of [[A, 'ANTES'], [D, 'DEPOIS']]) {
      const c = await cenario(X);
      // dois envelopes de bruno, um de carla, um com e-mail de caixa mista, e os que NÃO devem aparecer
      const e1 = await c.mkEnv('Contrato B1', [c.sg(1, c.bruno), c.sg(2, 'terceiro@exemplo.com.br')]);
      const e2 = await c.mkEnv('Contrato B2', [c.sg(3, c.bruno)]);
      const e3 = await c.mkEnv('Contrato C1', [c.sg(4, c.carla)]);
      const eMix = await c.mkEnv('Contrato caixa mista', [c.sg(5, 'Mista.Caixa@Exemplo.com.br')]);
      await X.q(`update public.sign_env_signers set email = 'Onb6002@Teste.Example' where envelope_id = $1`, [eMix]); /* e-mail do bruno com caixa mista: o lower() casa */
      const eCan = await c.mkEnv('Contrato cancelado', [c.sg(6, c.bruno), c.sg(7, 'x1@exemplo.com.br')]);
      const eRec = await c.mkEnv('Contrato recusado', [c.sg(8, c.bruno)]);
      const eVen = await c.mkEnv('Contrato vencido', [c.sg(9, c.bruno)]);
      const eAss = await c.mkEnv('Contrato assinado depois cancelado', [c.sg(10, c.bruno), c.sg(11, 'x2@exemplo.com.br')]);
      const sCan = (await c.sigs(eCan))[0], sRec = (await c.sigs(eRec))[0], sVen = (await c.sigs(eVen))[0], sAss = (await c.sigs(eAss))[0];
      await X.rpc('sign_env_cancel', { p_id: eCan }, c.ana);
      await X.q(`update public.sign_env_signers set status = 'declined' where id = $1`, [sRec.id]); await X.q(`update public.sign_envelopes set status = 'cancelled', cancelled_at = now() where id = $1`, [eRec]);
      await X.q(`update public.sign_envelopes set expires_at = now() - interval '1 day' where id = $1`, [eVen]);
      await X.q(`update public.sign_env_signers set status = 'signed', signed_at = now() where id = $1`, [sAss.id]);
      await X.rpc('sign_env_cancel', { p_id: eAss }, c.ana);
      const seq = await c.mkEnv('Contrato sequencial', [c.sg(12, c.carla), c.sg(13, c.bruno)], { sequential: true });
      const [sq1, sq2] = await c.sigs(seq);
      const cp = await c.sigs(e1), cb2 = await c.sigs(e2);
      const meusIds = new Set([cp[0].id, cb2[0].id, sAss.id, sq2.id, (await c.sigs(eMix))[0].id]);

      const L = await X.rpc('sign_env_inbox', {}, c.bruno);
      const itens = Array.isArray(L.body) ? L.body : [];
      const ids = new Set(itens.map((x) => x.id));
      check(`T1 ${rot}: bruno recebe 200 e uma lista`, L.status === 200 && Array.isArray(L.body), [L.status, L.msg]);
      check(`T1 ${rot}: vê exatamente os seus (B1, B2, caixa mista, assinado e o sequencial) e nenhum de outro e-mail`, ids.size === meusIds.size && [...meusIds].every((i) => ids.has(i)), [ids.size, meusIds.size]);
      check(`T2 ${rot}: e-mail de caixa mista casa por lower()`, ids.has((await c.sigs(eMix))[0].id));
      const LC = await X.rpc('sign_env_inbox', {}, c.carla); const idC1 = (await c.sigs(e3))[0].id;
      check(`T2 ${rot}: carla não vê nenhum item do bruno (e vê os dela)`, LC.status === 200 && !LC.body.some((x) => meusIds.has(x.id)) && LC.body.some((x) => x.id === idC1), LC.body.length);
      check(`T2 ${rot}: o dono (ana) que não é signatário recebe lista vazia`, (await X.rpc('sign_env_inbox', {}, c.ana)).body.length === 0);

      check(`T3 ${rot}: p_signer de bruno na chamada de carla = not_found (IDOR)`, erro(await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, c.carla), /^not_found$/));
      check(`T3 ${rot}: o dono do envelope também recebe not_found`, erro(await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, c.ana), /^not_found$/));
      check(`T3 ${rot}: id inexistente = not_found (mesma resposta)`, erro(await X.rpc('sign_env_my_link', { p_signer: crypto.randomUUID() }, c.bruno), /^not_found$/));
      const lk = await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, c.bruno);
      check(`T3 ${rot}: o próprio recebe só { token } env_ + 64 hex`, lk.status === 200 && Object.keys(lk.body).join() === 'token' && /^env_[0-9a-f]{64}$/.test(lk.body.token), lk.body);
      check(`T3 ${rot}: o hash guardado é o sha256 do token devolvido`, (await X.q(`select token_hash from public.sign_env_signers where id = $1`, [cp[0].id]))[0].token_hash === sha(lk.body.token));

      // T4 anon
      const an1 = await X.rpc('sign_env_inbox', {}, null), an2 = await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, null);
      check(`T4 ${rot}: anon sem 200 e sem dado (leitura e my_link)`, an1.status !== 200 && an2.status !== 200 && !JSON.stringify([an1.body, an2.body]).includes(cp[0].id), [an1.status, an2.status]);
      const priv = (await X.q(`select p::regprocedure::text as f, has_function_privilege('anon', p, 'execute') as a, has_function_privilege('public', p, 'execute') as pu, has_function_privilege('authenticated', p, 'execute') as au
        from unnest(array['public.sign_env_inbox()'::regprocedure, 'public.sign_env_my_link(uuid)'::regprocedure, 'public.sign_my_documents()'::regprocedure, 'public.sign_my_link(uuid)'::regprocedure]) p`));
      check(`T4 ${rot}: ACL das 4 funções: sem execute para anon e public, com authenticated`, priv.length === 4 && priv.every((r) => !r.a && !r.pu && r.au), priv);

      // T5 e-mail não confirmado
      check(`T5 ${rot}: sem e-mail confirmado: email_not_confirmed na leitura e no my_link`, erro(await X.rpc('sign_env_inbox', {}, c.davi), /email_not_confirmed/) && erro(await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, c.davi), /email_not_confirmed/));

      // T6 MFA
      await X.q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo', 'totp', 'verified')`, [uid(6002)]);
      check(`T6 ${rot}: com MFA e token aal1: aal2_required na leitura e no my_link`, erro(await X.rpc('sign_env_inbox', {}, c.bruno), /aal2_required/) && erro(await X.rpc('sign_env_my_link', { p_signer: cp[0].id }, c.bruno), /aal2_required/));
      const ok2 = await X.rpc('sign_env_inbox', {}, { email: c.bruno, aal: 'aal2' });
      check(`T6 ${rot}: com aal2 a leitura volta a funcionar`, ok2.status === 200 && Array.isArray(ok2.body), ok2.msg);
      await X.q(`delete from auth.mfa_factors where user_id = $1`, [uid(6002)]);

      // T7 filtros
      const mapa = new Map(itens.map((x) => [x.id, x]));
      check(`T7 ${rot}: envelope cancelado, recusado ou vencido NÃO aparece para quem não assinou`, !ids.has(sCan.id) && !ids.has(sRec.id) && !ids.has(sVen.id));
      check(`T7 ${rot}: quem assinou continua aparecendo mesmo com o envelope cancelado depois (status signed, com signed_at)`, mapa.has(sAss.id) && mapa.get(sAss.id).status === 'signed' && !!mapa.get(sAss.id).signed_at);
      check(`T7 ${rot}: o pendente aparece com status pending e waiting false`, mapa.get(cp[0].id).status === 'pending' && mapa.get(cp[0].id).waiting === false);

      // T8 sequencial
      const mq2 = mapa.get(sq2.id);
      check(`T8 ${rot}: sequencial: waiting verdadeiro para o 2º (bruno) enquanto o 1º não assinou`, !!mq2 && mq2.waiting === true && mq2.status === 'pending', mq2);
      const LC2 = await X.rpc('sign_env_inbox', {}, c.carla);
      check(`T8 ${rot}: sequencial: waiting falso para o 1º (carla)`, LC2.body.find((x) => x.id === sq1.id).waiting === false);
      check(`T8 ${rot}: not_your_turn ao pedir o link do 2º`, erro(await X.rpc('sign_env_my_link', { p_signer: sq2.id }, c.bruno), /not_your_turn/));
      await X.q(`update public.sign_env_signers set status = 'signed', signed_at = now() where id = $1`, [sq1.id]);
      check(`T8 ${rot}: depois que o 1º assina, waiting do 2º vira falso e o link sai (200)`, (await X.rpc('sign_env_inbox', {}, c.bruno)).body.find((x) => x.id === sq2.id).waiting === false && (await X.rpc('sign_env_my_link', { p_signer: sq2.id }, c.bruno)).status === 200);

      // T10 conteúdo do JSON
      const txt = JSON.stringify(L.body);
      const cpfs = [...new Set([...(await X.q(`select cpf from public.sign_env_signers`)).map((r) => r.cpf)])].filter(Boolean);
      check(`T10 ${rot}: nenhum CPF (nem de 11 dígitos) nem PDF no JSON`, !/(?<![0-9a-f])\d{11}(?![0-9a-f])/.test(txt) && !cpfs.some((v) => txt.includes(v)) && !txt.includes('pdf_b64') && !txt.includes(pdf.slice(0, 30)));
      const permitidas = rot === 'DEPOIS' ? ['code', 'expires_at', 'from', 'id', 'name', 'sent_at', 'signed_at', 'status', 'waiting'] : ['code', 'from', 'id', 'name', 'sent_at', 'signed_at', 'status', 'waiting'];
      check(`T10 ${rot}: só os campos esperados (${permitidas.join(', ')}) e nenhum id de envelope`, itens.every((x) => Object.keys(x).sort().join() === permitidas.join()) && !itens.some((x) => [e1, e2, seq].includes(x.id)), Object.keys(itens[0] || {}));
      check(`T10 ${rot}: from = nome ou e-mail do remetente; code com até 24 caracteres`, itens.every((x) => typeof x.from === 'string' && x.from.length > 0 && typeof x.code === 'string' && x.code.length <= 24));
      const ordem = itens.map((x) => Date.parse(x.signed_at || x.sent_at));
      check(`T10 ${rot}: ordem do servidor: mais recente primeiro`, ordem.every((v, i) => i === 0 || ordem[i - 1] >= v) && itens.length >= 5);
      if (rot === 'DEPOIS') {
        check('T10 DEPOIS (M8): expires_at só nos pendentes (nulo no que já assinou) e no futuro', itens.filter((x) => x.status === 'pending').every((x) => Date.parse(x.expires_at) > Date.now()) && itens.filter((x) => x.status === 'signed').every((x) => x.expires_at === null), itens.map((x) => x.expires_at));
        const emp = await X.q(`select p.provolatile, p.prosecdef, p.proconfig, position('for update of s' in pg_get_functiondef(p.oid)) > 0 as trava from pg_proc p where p.oid = 'public.sign_my_link(uuid)'::regprocedure`);
        check('T10 DEPOIS (M8): sign_my_link com trava for update of s, DEFINER, VOLATILE, search_path vazio (só o corpo; comportamento de Fundos NÃO verificado)', emp[0].trava && emp[0].prosecdef && emp[0].provolatile === 'v' && String(emp[0].proconfig) === 'search_path=""', emp[0]);
      } else {
        check('T10 ANTES (até M7): sem expires_at e sem trava no my_link de fundos (prova o delta da M8)', itens.every((x) => !('expires_at' in x)) && !(await X.q(`select position('for update of s' in pg_get_functiondef('public.sign_my_link(uuid)'::regprocedure)) > 0 as t`))[0].t);
      }
    }

    // ---------------------------------------------------------- T9: desempenho no banco DEPOIS (200 e 1.000 itens do mesmo e-mail)
    await mk(D.q, 6007, { verif: 'email', done: true }); await D.fake.loadUsers();
    const bruno = em(6007);
    const sub = uid(6007);
    const ana = (await D.q(`select id from auth.users where email = $1`, [em(6001)]))[0].id;
    const envBase = (await D.q(`select pdf_b64, pdf_bytes, sha256 from public.sign_envelopes limit 1`))[0];
    let tem = 0;
    for (const alvo of [200, 1000]) {
      const mais = alvo - tem; tem = alvo;
      await D.q(`insert into public.sign_envelopes (owner, owner_name, owner_email, name, filename, pdf_b64, pdf_bytes, sha256, sequential, status)
        select $1, 'Remetente Exemplo', $2, 'carga ' || g, 'a.pdf', $3, $4, $5, g % 3 = 0, 'open' from generate_series(1, $6) g`, [ana, em(6001), envBase.pdf_b64, envBase.pdf_bytes, envBase.sha256, mais]);
      await D.q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, sort, status, notified_at)
        select e.id, 'Signatário Carga', $1, $2, 2, case when random() < 0.3 then 'signed' else 'pending' end, now() from public.sign_envelopes e where e.name like 'carga %' and not exists (select 1 from public.sign_env_signers x where x.envelope_id = e.id)`, [bruno, cpfValido(9999)]);
      await D.q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, sort, status, notified_at)
        select e.id, 'Primeiro', 'primeiro@exemplo.com.br', $1, 1, 'pending', now() from public.sign_envelopes e where e.name like 'carga %' and e.sequential and not exists (select 1 from public.sign_env_signers x where x.envelope_id = e.id and x.sort = 1)`, [cpfValido(9998)]);
      await D.q('analyze public.sign_env_signers'); await D.q('analyze public.sign_envelopes');
      const ms = []; let ultimo = null;
      for (let i = 0; i < 25; i++) { const r = await comoAuth(cli, sub, `select public.sign_env_inbox() as j`, []); ms.push(r.ms); ultimo = r.rows[0].j; }
      const raw = Buffer.byteLength(JSON.stringify(ultimo)), gz = zlib.gzipSync(JSON.stringify(ultimo)).length;
      info(`sign_env_inbox com ${alvo} itens (${ultimo.length} devolvidos): p95 ${p95(ms).toFixed(1)} ms, mediana ${[...ms].sort((a, b) => a - b)[12].toFixed(1)} ms, payload ${(raw / 1024).toFixed(1)} kB bruto / ${(gz / 1024).toFixed(1)} kB gzip`);
      check(`T9: ${alvo} itens: todos devolvidos`, ultimo.length === alvo, ultimo.length);
      check(`T9: ${alvo} itens: p95 <= 150 ms (gatilho de paginação do servidor, P2.8-07)`, p95(ms) <= 150, p95(ms));
      check(`T9: ${alvo} itens: payload <= 256 kB (gatilho de paginação, P2.8-07)`, raw <= 256 * 1024, raw);
      await cli.query('begin'); await cli.query(`select set_config('request.jwt.claims', $1, true)`, [claims(sub)]);
      const ex = (await cli.query(`explain (analyze, costs off) select s.id from public.sign_env_signers s join public.sign_envelopes e on e.id = s.envelope_id where lower(s.email) = $1 and ((e.status = 'open' and e.expires_at >= now()) or s.status = 'signed')`, [bruno])).rows.map((x) => Object.values(x)[0]).join('\n');
      await cli.query('rollback');
      info(`EXPLAIN (${alvo}): ` + ex.split('\n').filter((l) => /Scan|Join|Execution/.test(l)).map((l) => l.trim().slice(0, 90)).join(' | '));
      check(`T9: ${alvo} itens: o índice sign_env_signers_email_idx (lower(email)) existe (se o plano o usa é só informativo: todas as linhas casam)`, (await D.q(`select 1 from pg_indexes where indexname = 'sign_env_signers_email_idx' and indexdef like '%lower(email)%'`)).length === 1);
    }
    // FUNDOS: informativo, NÃO é verificação
    const f = await D.rpc('sign_my_documents', {}, em(6002));
    info(`FUNDOS (sign_my_documents) NÃO VERIFICADO: resposta local status ${f.status}, ${Array.isArray(f.body) ? f.body.length + ' item(ns)' : f.msg}`);
  } finally { await cli.end().catch(() => {}); try { await A.close(); await D.close(); } catch { /* já fechado */ } }
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
