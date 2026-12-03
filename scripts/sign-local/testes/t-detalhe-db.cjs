// Seção 2.2, AC19 (banco): sign_env_get lido pela tela do Detalhe, em Postgres LOCAL isolado (esquema + todas as migrações, reset.sh depois). Nada em produção.
// Cobre: IDOR (dono x outro), anon, sem sub, e-mail não confirmado, nenhum CPF de 11 dígitos, sem pdf_b64, kinds reais dentro do mapa EVENTO, EXPLAIN/p95/payload com
//   10 signatários e 500 eventos, e a lista branca lerEnvelope sobre o corpo real. Dados fictícios.
// Uso: SIGN_SCHEMA=/root/sign-schema.sql SIGN_DB=<unico> SIGN_DB_ANTES=<unico>_antes node t-detalhe-db.cjs
const { check, done, res } = require('./lib.cjs');
const { banco, reset, ROOT, PORT, DB } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES'); process.exit(2); }
const path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { pathToFileURL } = require('url');
const { Client } = require('pg');
const { mk, cpfValido, uid } = require('./onb-lib.cjs');
const em = (n) => `onb${n}@teste.example`;
const info = (s) => res.lines.push('  (medido) ' + s);
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
const claims = (sub) => JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal: 'aal1' });
async function comoAuth(c, sub, sql, params) {
  await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims(sub)]); await c.query('set local role authenticated');
  const t0 = process.hrtime.bigint();
  try { const r = await c.query(sql, params); return { ms: Number(process.hrtime.bigint() - t0) / 1e6, rows: r.rows }; } finally { await c.query('rollback'); }
}
(async () => {
  reset('depois');
  const D = await banco(DB);
  const cli = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: DB }); await cli.connect();
  try {
    for (const n of [3001, 3002]) await mk(D.q, n, { verif: 'email', done: true, ...(n === 3001 ? {} : {}) });
    await mk(D.q, 3003, { verif: 'email', done: true, confirmado: false });
    for (const n of [3001, 3002]) { await D.q(`select public._sign_account($1::uuid)`, [uid(n)]); await D.q(`update public.sign_accounts set exempt = true where user_id = $1`, [uid(n)]); }
    await D.fake.loadUsers();
    const ana = em(3001), bruno = em(3002), davi = em(3003);
    const sg = Array.from({ length: 10 }, (_, i) => ({ name: `Signatário Exemplo ${'ABCDEFGHIJ'[i]}`, email: `sg${i}@exemplo.com.br`, cpf: cpfValido(7000 + i) }));
    const pdf = Buffer.from('%PDF-1.4\n% det-db\n' + 'x'.repeat(2048)).toString('base64');
    const r = await D.rpc('sign_env_create', { p: { name: 'Contrato do Detalhe', filename: 'c.pdf', pdf_b64: pdf, signers: sg } }, ana);
    check('ana cria um envelope com 10 signatários', r.status === 200 && r.body.id, r);
    const id = r.body.id;
    const g = await D.rpc('sign_env_get', { p_id: id }, ana);
    check('dono: 200 e 10 signatários', g.status === 200 && g.body.signers.length === 10, g.status);
    const txt = JSON.stringify(g.body);
    check('nenhum CPF de 11 dígitos e todos mascarados (***.ddd.ddd-**)', !/(?<![0-9a-f])\d{11}(?![0-9a-f])/.test(txt) && g.body.signers.every((s) => /^\*\*\*\.\d{3}\.\d{3}-\*\*$/.test(s.cpf)), txt.match(/(?<![0-9a-f])\d{11}(?![0-9a-f])/));
    check('sem pdf_b64 e sem PDF em nenhum campo', !('pdf_b64' in g.body) && !txt.includes(pdf.slice(0, 40)));
    check('IDOR: bruno (outro dono) recebe not_found', (await D.rpc('sign_env_get', { p_id: id }, bruno)).status === 400 && /not_found/.test((await D.rpc('sign_env_get', { p_id: id }, bruno)).msg));
    check('e-mail não confirmado: email_not_confirmed', /email_not_confirmed/.test((await D.rpc('sign_env_get', { p_id: id }, davi)).msg || ''));
    const an = await D.rpc('sign_env_get', { p_id: id }, null).catch((e) => ({ status: 0, msg: String(e) }));
    check('anon: sem 200 e sem dados do envelope', an.status !== 200 && !JSON.stringify(an.body || '').includes(id), an.status);
    const sem = await comoAuth(cli, null, `select public.sign_env_get($1::uuid)`, [id]).catch((e) => ({ erro: String(e.message) }));
    check('sem sub no token: not_authenticated', /not_authenticated/.test(sem.erro || ''), sem.erro);

    // ---- kinds reais: todos os eventos produzidos pelos fluxos reais ficam dentro do mapa EVENTO
    const dm = await import(pathToFileURL(path.join(ROOT, 'apps/sign/js/lib/detalhe.js')).href);
    const sa = (await D.q(`select id from public.sign_env_signers where envelope_id = $1 order by sort limit 1`, [id]))[0].id;
    await D.q(`select public._senv_event($1::uuid, $2::uuid, 'viewed')`, [id, sa]);
    for (const k of ['reminder_sent', 'cpf_mismatch', 'signed', 'declined', 'cancelled', 'completed']) await D.q(`select public._senv_event($1::uuid, $2::uuid, $3)`, [id, k === 'cancelled' || k === 'completed' ? null : sa, k]);
    const g2 = await D.rpc('sign_env_get', { p_id: id }, ana);
    const kinds = [...new Set(g2.body.events.map((e) => e.kind))];
    check('kinds reais ⊆ mapa EVENTO (nenhum cai em "Evento registrado")', kinds.length >= 8 && kinds.every((k) => Object.prototype.hasOwnProperty.call(dm.EVENTO, k)), kinds);
    const lido = dm.lerEnvelope(g2.body);
    check('lerEnvelope sobre o corpo real: 10 signatários, eventos na ordem do servidor, sem owner/state/pdf', lido.signers.length === 10 && lido.events.length === g2.body.events.length && !('pdf_b64' in lido) && !('owner_email' in lido));
    check('eventoDe nunca devolve "Evento registrado" para os kinds reais', g2.body.events.every((e) => dm.eventoDe(lido.events.find((x) => x.at === e.at && x.kind === e.kind) || e, false).texto !== 'Evento registrado'));

    // ---- desempenho: 10 signatários e 500 eventos
    await D.q(`do $$ declare v_i int; begin for v_i in 1..490 loop perform public._senv_event('${id}'::uuid, (select id from public.sign_env_signers where envelope_id = '${id}' order by sort limit 1), 'viewed'); end loop; end $$`);
    const n = Number((await D.q(`select count(*)::int as n from public.sign_env_events where envelope_id = $1`, [id]))[0].n);
    const g3 = await D.rpc('sign_env_get', { p_id: id }, ana);
    const raw = Buffer.byteLength(JSON.stringify(g3.body)), gz = zlib.gzipSync(JSON.stringify(g3.body)).length;
    info(`payload com ${n} eventos e 10 signatários: ${(raw / 1024).toFixed(1)} kB bruto, ${(gz / 1024).toFixed(1)} kB gzip`);
    check('payload medido com 10 signatários e 500 eventos (spec: só medir e declarar; nenhum teto)', n >= 500 && raw > 0 && gz > 0, [n, raw, gz]);
    const ms = []; for (let i = 0; i < 30; i++) ms.push((await comoAuth(cli, uid(3001), `select public.sign_env_get($1::uuid)`, [id])).ms);
    info(`sign_env_get (10 signatários, ${n} eventos): p95 ${p95(ms).toFixed(1)} ms, mediana ${[...ms].sort((a, b) => a - b)[15].toFixed(1)} ms`);
    check('p95 de sign_env_get <= 150 ms (spec) no banco local', p95(ms) <= 150, p95(ms));
    await cli.query('begin'); await cli.query(`select set_config('request.jwt.claims', $1, true)`, [claims(uid(3001))]);
    const ex = (await cli.query(`explain (analyze, costs off) select public.sign_env_get($1::uuid)`, [id])).rows.map((x) => Object.values(x)[0]).join('\n'); await cli.query('rollback');
    info('EXPLAIN: ' + ex.split('\n').slice(0, 2).join(' | '));
  } finally { await cli.end().catch(() => {}); try { await D.close(); } catch { /* já fechado */ } }
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
