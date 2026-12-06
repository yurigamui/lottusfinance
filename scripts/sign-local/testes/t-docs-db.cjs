// Seção 2.1, AC14 e parte do AC15 (banco), em banco LOCAL isolado: IDOR com 2 usuários, ordem, expired derivado, forma do JSON, anon, not_authenticated,
// aal2_required e EXPLAIN/p95/payload com 200, 1.000 e 10.000 envelopes (volume SINTÉTICO, só no banco local; apagado no fim). Nada em produção.
// Uso: SIGN_DB=sign_dev21 SIGN_DB_ANTES=sign_dev21_antes SIGN_SCHEMA=/root/sign-schema.sql node t-docs-db.cjs     (exporte SEMPRE os dois nomes)
const { check, done, res } = require('./lib.cjs');
const { banco, reset, DB } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados do teste; nunca use o "sign" compartilhado)'); process.exit(2); }
const { Client } = require('pg');
const zlib = require('zlib');
const { mk } = require('./onb-lib.cjs');
const sec = (n) => res.lines.push('# ' + n);
const info = (s) => res.lines.push('  info ' + s);
const U0 = 'f1000000-0000-4000-8000-000000000001';

async function volume(q, owner, n, tag) {
  await q(`insert into public.sign_envelopes (id, owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at, completed_at)
    select gen_random_uuid(), $1, $3 || ' ' || g, 'v.pdf', 'JVBERi0=', 5, md5(g::text || $3) || md5($3 || g::text), (array['open','open','completed','cancelled'])[1 + g % 4],
      now() + (case when g % 7 = 0 then -3 else 20 end) * interval '1 day', now() - g * interval '7 minutes', case when g % 4 = 2 then now() else null end
    from generate_series(1, $2) g`, [owner, n, tag]);
  await q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, role, sort, status, signed_at)
    select e.id, 'Signatário ' || s, 's' || s || '.' || substr(e.id::text, 1, 8) || '@exemplo.com.br', '11144477735', null, s,
      case when e.status = 'completed' then 'signed' when s = 1 and e.status = 'open' and e.name like '%0' then 'signed' else 'pending' end, case when e.status = 'completed' then now() else null end
    from public.sign_envelopes e, generate_series(1, 3) s where e.name like $1 || ' %'`, [tag]);
}

(async () => {
  console.info('recriando bancos locais isolados (ANTES e DEPOIS)...');
  reset('ambos');
  const X = await banco(DB);
  const q = X.q;
  try {
    sec('AC14 dois usuários: IDOR, ordem, expired derivado e forma do JSON');
    const A = await mk(q, 2101, { verif: 'email', done: true }), B = await mk(q, 2102, { verif: 'email', done: true });
    await X.fake.loadUsers();
    const ins = async (owner, nome, dias, status, venceDias, signers) => {
      const id = (await q(`insert into public.sign_envelopes (owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at) values ($1, $2, 'a.pdf', 'JVBERi0=', 5, md5($2) || md5($2 || 'x'), $3, now() + $4 * interval '1 day', now() - $5 * interval '1 day') returning id`, [owner, nome, status, venceDias, dias]))[0].id;
      let i = 0; for (const st of signers) await q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, sort, status, signed_at) values ($1, $2, $3, '11144477735', $4, $5, case when $5 = 'signed' then now() else null end)`, [id, 'Signatária ' + (++i), `x${i}.${nome.replace(/\W/g, '')}@exemplo.com.br`, i, st]);
      return id;
    };
    const a1 = await ins(A.id, 'A mais antigo', 5, 'open', 20, ['pending', 'signed']);
    const a2 = await ins(A.id, 'A vencido derivado', 3, 'open', -1, ['pending']);
    const a3 = await ins(A.id, 'A mais novo', 1, 'completed', 20, ['signed']);
    const b1 = await ins(B.id, 'B segredo do B', 2, 'open', 20, ['pending']);
    const ra = await X.rpc('sign_env_list', {}, A.email), rb = await X.rpc('sign_env_list', {}, B.email);
    check('A recebe 200 e uma lista', ra.status === 200 && Array.isArray(ra.body), ra);
    check('IDOR: A vê só os 3 dele e nenhum de B', ra.body.length === 3 && !JSON.stringify(ra.body).includes('segredo do B') && !ra.body.some((e) => e.id === b1));
    check('IDOR: B vê só o dele e nenhum de A', rb.body.length === 1 && rb.body[0].id === b1 && !JSON.stringify(rb.body).includes('A mais'));
    check('o RPC não aceita parâmetro de dono (argumentos extras são recusados/ignorados: 404 PGRST202 no PostgREST)', (await X.rpc('sign_env_list', { p_owner: B.id }, A.email)).status === 404);
    check('ordem decrescente por created_at', JSON.stringify(ra.body.map((e) => e.id)) === JSON.stringify([a3, a2, a1]), ra.body.map((e) => e.name));
    check('status "expired" derivado de open com validade vencida; completed e open ficam como estão', ra.body.find((e) => e.id === a2).status === 'expired' && ra.body.find((e) => e.id === a3).status === 'completed' && ra.body.find((e) => e.id === a1).status === 'open', ra.body.map((e) => e.status));
    const K = (o) => Object.keys(o).sort().join(',');
    check('forma do JSON do envelope (lista branca da spec 2.1 + campos da Parte 2: state, updated_at, cancelled_at, declined_at; sem pdf, owner, mensagem)', ra.body.every((e) => K(e) === 'cancelled_at,code,completed_at,created_at,declined_at,expires_at,id,name,sequential,signers,state,status,updated_at'), K(ra.body[0]));
    check('forma do JSON do signatário: id, name, email, status, signed_at + last_remind_at e declined_at da Parte 2 (sem CPF)', ra.body.every((e) => e.signers.every((s) => K(s) === 'declined_at,email,id,last_remind_at,name,signed_at,status')) && !JSON.stringify(ra.body).includes('11144477735'));
    check('signatários na ordem de sort', ra.body.find((e) => e.id === a1).signers.map((s) => s.name).join() === 'Signatária 1,Signatária 2');
    const an = await X.rpc('sign_env_list', {}, null);
    check('anon não executa (401, permission denied)', an.status === 401 && /permission denied/i.test(an.msg), an);
    // sem auth.uid(): papel authenticated sem sub -> not_authenticated (P0001, HTTP 400 no PostgREST) - confere a mensagem real (R2.1-8)
    const c = new Client({ host: '127.0.0.1', port: Number(process.env.PGPORT) || 54350, user: 'postgres', database: DB }); await c.connect();
    let msg = '';
    try { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', '{"role":"authenticated"}', true)`); await c.query('set local role authenticated'); await c.query('select public.sign_env_list()'); } catch (e) { msg = e.code + ' ' + e.message; } finally { await c.query('rollback').catch(() => {}); }
    check('authenticated sem sub: erro P0001 "not_authenticated" (o classify da 2.1 o trata como sessão morta)', msg === 'P0001 not_authenticated' || /not_authenticated/.test(msg), msg);
    // MFA: fator verificado + token aal1 = aal2_required; aal2 passa
    await q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo autenticador', 'totp', 'verified')`, [A.id]);
    const m1 = await X.rpc('sign_env_list', {}, { email: A.email, aal: 'aal1' }), m2 = await X.rpc('sign_env_list', {}, { email: A.email, aal: 'aal2' });
    check('com MFA ativo e token aal1: 400 aal2_required', m1.status === 400 && /aal2_required/.test(m1.msg), m1);
    check('com MFA ativo e token aal2: 200 e os mesmos 3 envelopes', m2.status === 200 && m2.body.length === 3);
    await q(`delete from auth.mfa_factors where user_id = $1`, [A.id]);
    check('Parte 2 (P2.1-08 / B-03): com e-mail NÃO confirmado sign_env_list responde 400 email_not_confirmed (o "ACHADO" da 2.1 virou regra; o ramo da tela deixa de ser só defensivo)', await (async () => { await q(`update auth.users set email_confirmed_at = null where id = $1`, [B.id]); const r = await X.rpc('sign_env_list', {}, B.email); await q(`update auth.users set email_confirmed_at = now() where id = $1`, [B.id]); info('e-mail não confirmado: HTTP ' + r.status + ' ' + r.msg); return r.status === 400 && /email_not_confirmed/.test(r.msg); })());

    // ---------- volume sintético ----------
    sec('AC15 banco: volume sintético (3 signatários por envelope) em ' + DB + ' (apagado no fim)');
    const V = await mk(q, 2103, { verif: 'email', done: true }); await X.fake.loadUsers();
    const RUIDO = await mk(q, 2104, { verif: 'email', done: true });
    await volume(q, RUIDO.id, 5000, 'ruido');
    const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
    const medir = async (cli, n, execs) => {
      const ms = [];
      let corpo = '';
      for (let i = 0; i < execs; i++) {
        await cli.query('begin');
        await cli.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: V.id, role: 'authenticated', aud: 'authenticated', aal: 'aal1' })]);
        await cli.query('set local role authenticated');
        const t0 = process.hrtime.bigint();
        const r = await cli.query('select public.sign_env_list()::text as j');
        ms.push(Number(process.hrtime.bigint() - t0) / 1e6);
        corpo = r.rows[0].j;
        await cli.query('rollback');
      }
      return { ms, corpo };
    };
    let tot = 0;
    for (const n of [200, 1000, 10000]) {
      await volume(q, V.id, n - tot, 'vol'); tot = n;
      await q('analyze public.sign_envelopes'); await q('analyze public.sign_env_signers');
      const { ms, corpo } = await medir(c, n, 30);
      const lista = JSON.parse(corpo);
      const bruto = Buffer.byteLength(corpo), gz = zlib.gzipSync(corpo).length;
      info(`${n} envelopes x 3 signatários: p95 ${p95(ms).toFixed(1)} ms, mediana ${[...ms].sort((a, b) => a - b)[15].toFixed(1)} ms (30 execuções, ponta a ponta no cliente do banco, papel authenticated, com o portão _sign_aal_ok); payload ${(bruto / 1024).toFixed(0)} kB bruto, ${(gz / 1024).toFixed(0)} kB gzip`);
      check(`${n}: devolve ${n} envelopes só do dono`, lista.length === n);
      if (n === 200) check('200 envelopes: p95 do banco <= 150 ms (meta da ficha)', p95(ms) <= 150, p95(ms));
      // EXPLAIN do SELECT equivalente ao do RPC (o EXPLAIN do corpo da função não é visível por fora)
      await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: V.id, role: 'authenticated' })]);
      const ex = (await c.query(`explain (analyze, buffers, costs off, timing off, summary on) select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end,
        'created_at', e.created_at, 'completed_at', e.completed_at, 'expires_at', e.expires_at, 'sequential', e.sequential, 'code', left(e.sha256, 24),
        'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'status', s.status, 'signed_at', s.signed_at) order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id)) order by e.created_at desc)
        from public.sign_envelopes e where e.owner = $1`, [V.id])).rows.map((r) => r['QUERY PLAN']);
      await c.query('rollback');
      const plano = ex.join('\n');
      res.lines.push('  EXPLAIN ' + n + ' envelopes:\n    ' + ex.slice(0, 14).join('\n    '));
      const seqEnv = /Seq Scan on sign_envelopes/.test(plano);
      check(`${n}: sign_env_signers sempre por índice (envelope_id); sign_envelopes por índice (owner) ${n === 10000 ? 'ou Seq Scan justificado (o dono tem 2/3 da tabela)' : 'sem Seq Scan'}`, /sign_env_signers_env_idx/.test(plano) && !/Seq Scan on sign_env_signers/.test(plano) && (n === 10000 || /sign_envelopes_owner_created_id_idx/.test(plano) && !seqEnv), plano.split('\n').filter((l) => /Scan/.test(l)));
      if (seqEnv) info(n + ': o planejador escolheu Seq Scan em sign_envelopes (o dono tem 10.000 de 15.000 linhas; mais barato que o índice)');
      const tempo = Number((plano.match(/Execution Time: ([\d.]+)/) || [])[1]);
      info(`${n}: tempo de execução do SELECT equivalente (EXPLAIN ANALYZE) ${tempo} ms`);
      if (n === 1000) info('gatilho P2-05 com 1.000: ' + (p95(ms) > 150 || gz > 150 * 1024 ? 'ACIONADO (abrir migração de paginação no servidor)' : 'não acionado pelo banco (p95 <= 150 ms e gzip <= 150 kB); a tela é medida em medir-2-1.cjs'));
    }
    await c.end();
    await q(`delete from public.sign_env_signers where envelope_id in (select id from public.sign_envelopes where owner = any($1))`, [[V.id, RUIDO.id, A.id, B.id]]);
    await q(`delete from public.sign_envelopes where owner = any($1)`, [[V.id, RUIDO.id, A.id, B.id]]);
    check('volume sintético apagado do banco local', (await q(`select count(*)::int as n from public.sign_envelopes where owner = any($1)`, [[V.id, RUIDO.id, A.id, B.id]]))[0].n === 0);
  } finally { X.close(); }
  done();
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(2); });
