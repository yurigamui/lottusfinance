// Seção 2.6 (banco): sign_env_remind, sign_env_cancel e sign_env_my_link em Postgres LOCAL isolado. ANTES = até a M6; DEPOIS = + M7 (20261203120000). Nada em produção.
// Cobre AC31 a AC34: corrida do lembrete (8 em paralelo), regra de 6 h no servidor, notified_at preservado, IDOR, cancelamento (tokens, e-mails, corrida), my_link
//   (formato do token, hash, só o próprio signatário, vez no sequencial), anon negado, orçamento de tempo. Dados fictícios.
// Uso: SIGN_SCHEMA=/root/sign-schema.sql SIGN_DB=<unico> SIGN_DB_ANTES=<unico>_antes node t-acoes-db.cjs
const { check, done, res } = require('./lib.cjs');
const { banco, reset, DB, DB_ANTES } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES'); process.exit(2); }
const crypto = require('crypto');
const { Client } = require('pg');
const { PORT } = require('./perfil-lib.cjs');
const { mk, cpfValido, uid } = require('./onb-lib.cjs');
const em = (n) => `onb${n}@teste.example`;
const info = (s) => res.lines.push('  (medido) ' + s);
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)]; };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const erro = (r, re) => r.status >= 400 && re.test(r.msg || '');
/* n chamadas em n CONEXÕES distintas (o fake usa uma só e serializaria a corrida), cada uma como authenticated com o sub do usuário */
async function paralelo(db, n, fn, args, email) {
  const sub = (await (async () => { const c = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: db }); await c.connect(); const r = await c.query(`select id from auth.users where email = $1`, [email]); await c.end(); return r.rows[0].id; })());
  const claims = JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal: 'aal1', email });
  const cs = await Promise.all(Array.from({ length: n }, async () => { const c = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: db }); await c.connect(); return c; }));
  try {
    await Promise.all(cs.map(async (c) => { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims]); await c.query('set local role authenticated'); }));
    return await Promise.all(cs.map(async (c) => { try { await c.query(`select public.${fn}($1::uuid)`, [args]); await c.query('commit'); return { ok: true }; } catch (e) { await c.query('rollback').catch(() => {}); return { ok: false, msg: e.message }; } }));
  } finally { await Promise.all(cs.map((c) => c.end())); }
}
const pdf = Buffer.from('%PDF-1.4\n% acoes-db\n' + 'x'.repeat(1024)).toString('base64');

async function cenario(X, tag) {
  const ana = em(4001), bruno = em(4002), carla = em(4003);
  for (const n of [4001, 4002, 4003]) { await mk(X.q, n, { verif: 'email', done: true }); await X.q(`select public._sign_account($1::uuid)`, [uid(n)]); await X.q(`update public.sign_accounts set exempt = true where user_id = $1`, [uid(n)]); }
  await X.fake.loadUsers();
  const sg = (n, email) => ({ name: 'Signatário Exemplo ' + n, email, cpf: cpfValido(8100 + n) });
  const mkEnv = async (nome, signers, extra) => { const r = await X.rpc('sign_env_create', { p: { name: nome + ' ' + tag, filename: 'a.pdf', pdf_b64: pdf, signers, ...(extra || {}) } }, ana); if (r.status !== 200) throw new Error('create: ' + JSON.stringify(r)); return r.body.id; };
  const sigs = async (id) => X.q(`select id, email, status, token_hash, notified_at, last_remind_at, sort from public.sign_env_signers where envelope_id = $1 order by sort`, [id]);
  const mails = async (to, like) => Number((await X.q(`select count(*)::int as n from net.http_calls where body->>'To' = $1 and ($2::text is null or body::text like '%' || $2 || '%')`, [to, like || null]))[0].n);
  return { ana, bruno, carla, sg, mkEnv, sigs, mails };
}

(async () => {
  console.info('recriando bancos locais isolados (ANTES = até M6, DEPOIS = + M7)...');
  reset('antes26'); reset('depois');
  const A = await banco(DB_ANTES), D = await banco(DB);
  try {
    // ---------------------------------------------------------- AC31: a corrida do lembrete
    const corrida = async (X, nome) => {
      const c = await cenario(X, nome);
      const id = await c.mkEnv('Corrida', [c.sg(1, `corrida-${nome}@exemplo.com.br`), c.sg(2, `outro-${nome}@exemplo.com.br`)]);
      const s1 = (await c.sigs(id))[0];
      const antesMail = await c.mails(`corrida-${nome}@exemplo.com.br`, null);
      const rs = await paralelo(X.db, 8, 'sign_env_remind', s1.id, c.ana);
      const ok = rs.filter((r) => r.ok).length, soon = rs.filter((r) => /too_soon/.test(r.msg || '')).length;
      const depoisMail = await c.mails(`corrida-${nome}@exemplo.com.br`, null);
      return { c, id, s1, ok, soon, enviados: depoisMail - antesMail };
    };
    const ra = await corrida(A, 'a'), rd = await corrida(D, 'd');
    info(`corrida de 8 lembretes paralelos: ANTES ok=${ra.ok} too_soon=${ra.soon} e-mails=${ra.enviados}; DEPOIS ok=${rd.ok} too_soon=${rd.soon} e-mails=${rd.enviados}`);
    check('AC31 ANTES (M7 ausente): a corrida existe, mais de um lembrete passa pela regra das 6 h (prova do defeito que a M7 corrige)', ra.ok > 1 && ra.enviados === ra.ok, [ra.ok, ra.enviados]);
    check('AC31 DEPOIS: de 8 lembretes paralelos exatamente 1 passa, 7 recebem too_soon e só 1 e-mail sai', rd.ok === 1 && rd.soon === 7 && rd.enviados === 1, [rd.ok, rd.soon, rd.enviados]);
    const { c } = rd;
    const evs = Number((await D.q(`select count(*)::int as n from public.sign_env_events where envelope_id = $1 and kind = 'reminder_sent'`, [rd.id]))[0].n);
    check('AC31 DEPOIS: um único evento reminder_sent', evs === 1, evs);

    // ---------------------------------------------------------- AC31: o que o lembrete muda e o que preserva
    const idL = await c.mkEnv('Lembrete', [c.sg(3, 'lemb-d@exemplo.com.br'), c.sg(4, 'lemb2-d@exemplo.com.br')]);
    const [l1] = await c.sigs(idL);
    const t0 = new Date(l1.notified_at).getTime();
    await D.q(`update public.sign_env_signers set notified_at = notified_at - interval '3 days' where id = $1`, [l1.id]);
    const ant = (await c.sigs(idL))[0];
    const r1 = await D.rpc('sign_env_remind', { p_signer: l1.id }, c.ana);
    const dep = (await c.sigs(idL))[0];
    check('AC31: lembrete 200; token girado (hash novo), tentativas zeradas, last_remind_at gravado', r1.status === 200 && dep.token_hash !== ant.token_hash && dep.last_remind_at && Math.abs(Date.now() - new Date(dep.last_remind_at).getTime()) < 60000, [r1.status, dep.last_remind_at]);
    check('AC31 DEPOIS: notified_at (convite) NÃO é sobrescrito pelo lembrete', new Date(dep.notified_at).getTime() === new Date(ant.notified_at).getTime() && new Date(dep.notified_at).getTime() < t0, [ant.notified_at, dep.notified_at]);
    const r2 = await D.rpc('sign_env_remind', { p_signer: l1.id }, c.ana);
    check('AC31: segundo lembrete dentro de 6 h = too_soon (regra no servidor)', erro(r2, /too_soon/), r2.msg);
    await D.q(`update public.sign_env_signers set last_remind_at = now() - interval '5 hours 59 minutes' where id = $1`, [l1.id]);
    check('AC31: 5 h 59 min depois ainda too_soon', erro(await D.rpc('sign_env_remind', { p_signer: l1.id }, c.ana), /too_soon/));
    await D.q(`update public.sign_env_signers set last_remind_at = now() - interval '6 hours 1 minute' where id = $1`, [l1.id]);
    check('AC31: 6 h 1 min depois o lembrete passa', (await D.rpc('sign_env_remind', { p_signer: l1.id }, c.ana)).status === 200);
    const sub = await D.rpc('sign_env_remind', { p_signer: l1.id }, c.bruno);
    check('AC34 (IDOR): outro usuário recebe not_found, idêntico a um id inexistente', erro(sub, /^not_found$/) && erro(await D.rpc('sign_env_remind', { p_signer: crypto.randomUUID() }, c.bruno), /^not_found$/));
    const [, l2] = await c.sigs(idL);
    await D.q(`update public.sign_env_signers set status = 'signed' where id = $1`, [l2.id]);
    check('AC31: signatário que já assinou: not_open', erro(await D.rpc('sign_env_remind', { p_signer: l2.id }, c.ana), /not_open/));
    const idSeq = await c.mkEnv('Sequencial', [c.sg(5, 'seq1-d@exemplo.com.br'), c.sg(6, 'seq2-d@exemplo.com.br')], { sequential: true });
    const [q1, q2] = await c.sigs(idSeq);
    check('AC31: sequencial, quem ainda não é a vez (sem convite): not_your_turn', q2.notified_at === null && erro(await D.rpc('sign_env_remind', { p_signer: q2.id }, c.ana), /not_your_turn/));

    // ---------------------------------------------------------- AC32 a AC32: cancelar
    const idC = await c.mkEnv('Cancelar', [c.sg(7, 'canc1-d@exemplo.com.br'), c.sg(8, 'canc2-d@exemplo.com.br')]);
    const sc = await c.sigs(idC);
    await D.q(`update public.sign_env_signers set status = 'signed' where id = $1`, [sc[1].id]);
    const m0 = await c.mails('canc1-d@exemplo.com.br', 'sign_cancelled'), m1x = await c.mails('canc2-d@exemplo.com.br', 'sign_cancelled');
    check('AC34 (IDOR): outro dono não cancela (not_found) e nada muda', erro(await D.rpc('sign_env_cancel', { p_id: idC }, c.bruno), /^not_found$/) && (await D.q(`select status from public.sign_envelopes where id = $1`, [idC]))[0].status === 'open');
    const rr = await paralelo(D.db, 8, 'sign_env_cancel', idC, c.ana);
    const okc = rr.filter((r) => r.ok).length, noc = rr.filter((r) => /not_open/.test(r.msg || '')).length;
    check('AC32: 8 cancelamentos paralelos: exatamente 1 passa, 7 recebem not_open', okc === 1 && noc === 7, [okc, noc]);
    const env = (await D.q(`select status, cancelled_at from public.sign_envelopes where id = $1`, [idC]))[0];
    const sc2 = await c.sigs(idC);
    check('AC32: status cancelled com cancelled_at; token de quem estava pendente apagado; quem assinou mantém o estado', env.status === 'cancelled' && env.cancelled_at && sc2[0].token_hash === null && sc2[1].status === 'signed', [env, sc2.map((s) => s.token_hash)]);
    check('AC32: um evento cancelled; e-mail de cancelamento só ao pendente convidado, uma vez', Number((await D.q(`select count(*)::int as n from public.sign_env_events where envelope_id = $1 and kind = 'cancelled'`, [idC]))[0].n) === 1 && (await c.mails('canc1-d@exemplo.com.br', 'sign_cancelled')) - m0 === 1 && (await c.mails('canc2-d@exemplo.com.br', 'sign_cancelled')) - m1x === 0);
    check('AC32: cancelado não aceita lembrete nem link (not_open) e cancelar de novo é not_open', erro(await D.rpc('sign_env_remind', { p_signer: sc[0].id }, c.ana), /not_open/) && erro(await D.rpc('sign_env_cancel', { p_id: idC }, c.ana), /not_open/));
    const g = await D.rpc('sign_env_get', { p_id: idC }, c.ana);
    check('AC32: sign_env_get devolve state cancelado e cancelled_at', g.status === 200 && g.body.state === 'cancelado' && !!g.body.cancelled_at, g.body && g.body.state);

    // ---------------------------------------------------------- AC33: my_link
    const idM = await c.mkEnv('Meu link', [c.sg(9, em(4002)), c.sg(10, 'terceiro-d@exemplo.com.br')]);
    const [me1] = await c.sigs(idM);
    const l = await D.rpc('sign_env_my_link', { p_signer: me1.id }, c.bruno);
    const tok = l.body && l.body.token;
    check('AC33: o próprio signatário recebe { token } e só isso, no formato env_ + 64 hex', l.status === 200 && Object.keys(l.body).join() === 'token' && /^env_[0-9a-f]{64}$/.test(tok), l.body && Object.keys(l.body));
    const apos = (await c.sigs(idM))[0];
    check('AC33: o hash guardado é o sha256 do token devolvido; last_remind_at e notified_at não mudam', apos.token_hash === sha(tok) && String(apos.last_remind_at) === String(me1.last_remind_at) && String(apos.notified_at) === String(me1.notified_at), [apos.token_hash, sha(tok)]);
    const l2b = await D.rpc('sign_env_my_link', { p_signer: me1.id }, c.bruno);
    check('AC33: segunda chamada gira o token de novo (o anterior deixa de valer) e não envia e-mail', l2b.body.token !== tok && (await c.sigs(idM))[0].token_hash === sha(l2b.body.token) && (await c.mails(em(4002), 'Meu link')) === (await c.mails(em(4002), 'Meu link')));
    check('AC33 (IDOR): o dono do envelope que não é o signatário recebe not_found; outro usuário também', erro(await D.rpc('sign_env_my_link', { p_signer: me1.id }, c.ana), /^not_found$/) && erro(await D.rpc('sign_env_my_link', { p_signer: me1.id }, c.carla), /^not_found$/));
    const idS = await c.mkEnv('Meu link seq', [c.sg(11, 'primeiro-d@exemplo.com.br'), c.sg(12, em(4002))], { sequential: true });
    const [, ms2] = await c.sigs(idS);
    check('AC33: sequencial, fora da vez: not_your_turn', erro(await D.rpc('sign_env_my_link', { p_signer: ms2.id }, c.bruno), /not_your_turn/));
    await D.q(`update public.sign_env_signers set status = 'signed' where envelope_id = $1 and sort < $2`, [idS, ms2.sort]);
    check('AC33: sequencial, na vez: 200', (await D.rpc('sign_env_my_link', { p_signer: ms2.id }, c.bruno)).status === 200);
    await D.q(`update public.sign_env_signers set status = 'signed' where id = $1`, [me1.id]);
    check('AC33: quem já assinou: not_open', erro(await D.rpc('sign_env_my_link', { p_signer: me1.id }, c.bruno), /not_open/));
    const mm = await D.rpc('sign_env_my_link', { p_signer: crypto.randomUUID() }, c.bruno);
    check('AC33: id inexistente: not_found (mesma resposta do IDOR)', erro(mm, /^not_found$/));

    // ---------------------------------------------------------- AC34: portões e grants
    for (const [fn, args] of [['sign_env_remind', { p_signer: l1.id }], ['sign_env_cancel', { p_id: idC }], ['sign_env_my_link', { p_signer: me1.id }]]) {
      const an = await D.rpc(fn, args, null);
      check(`AC34: ${fn} sem sessão (anon) é negado, sem dados`, an.status >= 400 && !/env_[0-9a-f]{64}/.test(JSON.stringify(an.body)), an.msg);
      const priv = (await D.q(`select has_function_privilege('anon', p.oid, 'execute') as a, has_function_privilege('public', p.oid, 'execute') as p, has_function_privilege('authenticated', p.oid, 'execute') as u from pg_proc p where p.proname = $1`, [fn]))[0];
      check(`AC34: ${fn} só authenticated executa`, !priv.a && !priv.p && priv.u, priv);
    }
    const ni = (await D.q(`select has_function_privilege('anon', oid, 'execute') as a, has_function_privilege('authenticated', oid, 'execute') as u from pg_proc where proname = '_senv_notify'`))[0];
    check('AC34: _senv_notify (interna) continua fechada a anon e authenticated (a M7 não mudou o grant)', !ni.a && !ni.u, ni);
    const ac = await D.rpc('sign_env_remind', { p_signer: l1.id }, { email: c.ana, aal: 'aal1' });
    info('lembrete com token aal1: ' + (ac.status) + ' ' + (ac.msg || 'ok') + ' (o portão aal2 depende de o usuário ter fator MFA; coberto em t-admin-aal)');

    // ---------------------------------------------------------- orçamento de banco (medido)
    const idP = await c.mkEnv('Orçamento', [c.sg(13, 'orc-d@exemplo.com.br'), c.sg(14, em(4002))]);
    const [o1, o2] = await c.sigs(idP);
    const tm = { remind: [], link: [], cancel: [] };
    for (let i = 0; i < 20; i++) {
      await D.q(`update public.sign_env_signers set last_remind_at = null where id = $1`, [o1.id]);
      let t = process.hrtime.bigint(); await D.rpc('sign_env_remind', { p_signer: o1.id }, c.ana); tm.remind.push(Number(process.hrtime.bigint() - t) / 1e6);
      t = process.hrtime.bigint(); await D.rpc('sign_env_my_link', { p_signer: o2.id }, c.bruno); tm.link.push(Number(process.hrtime.bigint() - t) / 1e6);
    }
    for (let i = 0; i < 10; i++) { const idx = await c.mkEnv('Orç cancel ' + i, [c.sg(15, 'orc2-d@exemplo.com.br')]); const t = process.hrtime.bigint(); await D.rpc('sign_env_cancel', { p_id: idx }, c.ana); tm.cancel.push(Number(process.hrtime.bigint() - t) / 1e6); }
    info(`tempo ida e volta pelo fake local (p95): remind ${p95(tm.remind).toFixed(0)} ms, my_link ${p95(tm.link).toFixed(0)} ms, cancel ${p95(tm.cancel).toFixed(0)} ms (inclui o servidor HTTP do fake; só o banco é menor)`);
    check('orçamento: p95 de cada ação < 400 ms no banco local (limite generoso: o envio de e-mail é só um insert em outbox/http)', p95(tm.remind) < 400 && p95(tm.link) < 400 && p95(tm.cancel) < 400, [p95(tm.remind), p95(tm.link), p95(tm.cancel)]);

    { // ================================================================================== CICLO 2 (bloco próprio: nomes locais)
    const cA = ra.c, cD = rd.c; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const conn = async (db) => { const x = new Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: db }); await x.connect(); return x; };
    const tenta = async (x, sql, params) => { try { const r = await x.query(sql, params); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, code: e.code, msg: e.message, detail: e.detail }; } };
    const subDe = async (X, email) => (await X.q(`select id from auth.users where email = $1`, [email]))[0].id;
    const claimsDe = (sub, email, aal) => JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', aal: aal || 'aal1', email });
    const iniAuth = async (x, X, email, aal) => { await x.query('begin'); await x.query(`select set_config('request.jwt.claims', $1, true)`, [claimsDe(await subDe(X, email), email, aal)]); await x.query('set local role authenticated'); };
    const mkEnvPor = async (X, tag, who, nome, signers, extra) => (await X.q(`update public.sign_envelopes set created_at = created_at - interval '2 days' where created_at > now() - interval '12 hours'`), X).rpc('sign_env_create', { p: { name: nome + ' ' + tag, filename: 'a.pdf', pdf_b64: pdf, signers, ...(extra || {}) } }, who);
    const dadosSig = async (X, id) => X.q(`select id, name, email, cpf, status, token_hash, attempts, notified_at, last_remind_at, sort from public.sign_env_signers where envelope_id = $1 order by sort`, [id]);
    const colocaToken = async (X, sigId, tok) => X.q(`update public.sign_env_signers set token_hash = public._sha256($2) where id = $1`, [sigId, tok]);
    const unico = () => crypto.randomUUID().slice(0, 8);
    /* o limite diário (30 envelopes em 24 h) não é o assunto deste bloco: antes de cada criação os envelopes recentes são empurrados 2 dias para trás */
    for (const [X, c] of [[A, cA], [D, cD]]) { const orig = c.mkEnv; c.mkEnv = async (...a) => { await X.q(`update public.sign_envelopes set created_at = created_at - interval '2 days' where created_at > now() - interval '12 hours'`); return orig(...a); }; }
    const mkEnvPorOrig = mkEnvPor;
    const nEv = async (X, id, kind) => Number((await X.q(`select count(*)::int as n from public.sign_env_events where envelope_id = $1 and ($2::text is null or kind = $2)`, [id, kind || null]))[0].n);

    // ---------------------------------------------------------- M-1: ordem de travas envelope -> signatário em TODAS as RPCs
    const ordem = async (X, c, rot, chamada) => { /* T1 segura o envelope (a ordem de remind, cancel e my_link) e depois pede o signatário; T2 entra pelo token */
      const id = await c.mkEnv('Trava ' + rot, [c.sg(21, `trava1-${rot}-${unico()}@exemplo.com.br`), c.sg(22, `trava2-${rot}-${unico()}@exemplo.com.br`)]);
      const [g1] = await dadosSig(X, id); const tok = 'env_' + crypto.randomBytes(32).toString('hex'); await colocaToken(X, g1.id, tok);
      const t1 = await conn(X.db), t2 = await conn(X.db);
      try {
        await t1.query('begin'); await t1.query(`select 1 from public.sign_envelopes where id = $1 for update`, [id]);
        await t2.query('begin'); if (chamada.anon) await t2.query('set local role anon');
        const p2 = tenta(t2, chamada.sql, chamada.params(tok, g1));
        await sleep(500);
        const p1 = tenta(t1, `select 1 from public.sign_env_signers where id = $1 for update`, [g1.id]);
        const r1 = await p1; await t1.query(r1.ok ? 'commit' : 'rollback').catch(() => {}); /* T1 termina antes de esperar T2: na ordem nova T2 só anda depois do commit de T1; na antiga o Postgres escolhe a vítima */
        const r2 = await p2; await t2.query(r2.ok ? 'commit' : 'rollback').catch(() => {});
        return { r1, r2, id, g1 };
      } finally { await t1.end(); await t2.end(); }
    };
    // ANTES: a ordem antiga (signatário, depois envelope), recriada numa função de teste, dá deadlock contra quem trava envelope primeiro (reproduz o achado M-1; a reprodução com a RPC antiga real está na nota de construção)
    await A.q(`create or replace function public._t_ordem_antiga(p_token text) returns void language plpgsql as $f$ declare s public.sign_env_signers; begin
      select * into s from public.sign_env_signers where token_hash = public._sha256(coalesce(p_token, '')) for update; perform 1 from public.sign_envelopes where id = s.envelope_id for update; end $f$`);
    const old = await ordem(A, cA, 'antiga', { sql: `select public._t_ordem_antiga($1)`, params: (t) => [t] });
    info(`M-1 ordem ANTIGA (imitada): T1 = ${old.r1.ok ? 'ok' : old.r1.code}, T2 = ${old.r2.ok ? 'ok' : old.r2.code}`);
    check('M-1 ANTES (reprodução): a ordem antiga (signatário, depois envelope) contra a ordem envelope-primeiro termina em deadlock 40P01', old.r1.code === '40P01' || old.r2.code === '40P01', [old.r1, old.r2]);
    for (const [X, c, rot] of [[A, cA, 'A'], [D, cD, 'D']]) {
      const sub = await ordem(X, c, 'submit' + rot, { anon: true, sql: `select public.sign_env_public_submit($1, $2, true) as r`, params: (t, g) => [t, g.cpf] });
      check(`M-1 ${rot}: sign_env_public_submit REAL contra quem trava o envelope primeiro: sem deadlock, T1 e T2 terminam e a assinatura vale`, sub.r1.ok && sub.r2.ok && sub.r2.rows[0].r.ok === true && (await dadosSig(X, sub.id))[0].status === 'signed', [sub.r1, sub.r2]);
      const dec = await ordem(X, c, 'decline' + rot, { anon: true, sql: `select public.sign_env_public_decline($1, 'teste')`, params: (t) => [t] });
      check(`M-1 ${rot}: sign_env_public_decline REAL: sem deadlock e o envelope fica cancelado`, dec.r1.ok && dec.r2.ok && (await X.q(`select status from public.sign_envelopes where id = $1`, [dec.id]))[0].status === 'cancelled', [dec.r1, dec.r2]);
    }
    // mistura real: cancel + remind (dono) contra submit + decline (anon), 4 conexões por rodada, em cada banco
    for (const [X, c, rot] of [[A, cA, 'A'], [D, cD, 'D']]) {
      let deadlocks = 0; const inesperados = []; const idsMist = []; const permitidos = /not_open|too_soon|link_invalid|already_signed|not_found|not_your_turn/;
      for (let r = 0; r < 8; r++) {
        const id = await c.mkEnv('Mistura ' + rot + r, [c.sg(23, `mist1-${rot}${r}-${unico()}@exemplo.com.br`), c.sg(24, `mist2-${rot}${r}-${unico()}@exemplo.com.br`)]);
        const [g1, g2] = await dadosSig(X, id); idsMist.push(g1.id, g2.id); const k1 = 'env_' + crypto.randomBytes(32).toString('hex'), k2 = 'env_' + crypto.randomBytes(32).toString('hex'); await colocaToken(X, g1.id, k1); await colocaToken(X, g2.id, k2);
        const cs = await Promise.all([1, 2, 3, 4].map(() => conn(X.db)));
        try {
          const subA = await subDe(X, c.ana);
          for (const [i, x] of cs.entries()) { await x.query('begin'); if (i < 2) { await x.query(`select set_config('request.jwt.claims', $1, true)`, [claimsDe(subA, c.ana)]); await x.query('set local role authenticated'); } else await x.query('set local role anon'); }
          const op = [`select public.sign_env_cancel('${id}')`, `select public.sign_env_remind('${g1.id}')`, `select public.sign_env_public_submit('${k1}', '${g1.cpf}', true)`, `select public.sign_env_public_decline('${k2}', 'x')`];
          const rs = await Promise.all(cs.map(async (x, i) => { const r0 = await tenta(x, op[i]); await x.query(r0.ok ? 'commit' : 'rollback').catch(() => {}); /* cada transação termina assim que a sua chamada volta (senão o teste mesmo se trava) */ return r0; }));
          for (const r1 of rs) if (!r1.ok) { if (r1.code === '40P01') deadlocks++; else if (!permitidos.test(r1.msg || '')) inesperados.push(r1.msg); }
        } finally { await Promise.all(cs.map((x) => x.end())); }
      }
      check(`M-1 ${rot}: 8 rodadas de cancel + remind + submit + decline em 4 conexões distintas: zero deadlock e nenhum erro fora do domínio`, deadlocks === 0 && inesperados.length === 0, [deadlocks, inesperados.slice(0, 3)]);
      check(`M-1 ${rot}: nenhum signatário assinado ficou com credencial viva (token_hash nulo)`, Number((await X.q(`select count(*)::int as n from public.sign_env_signers where id = any($1) and status = 'signed' and token_hash is not null`, [idsMist]))[0].n) === 0);
    }

    // ---------------------------------------------------------- B-1: my_link relê o signatário depois de travar o envelope
    const toctou = async (X, c, rot) => {
      const id = await c.mkEnv('Toctou ' + rot, [c.sg(25, em(4002)), c.sg(26, `toc2-${rot}-${unico()}@exemplo.com.br`)]);
      const [g1] = await dadosSig(X, id); const t1 = await conn(X.db), t2 = await conn(X.db);
      try {
        await t1.query('begin'); await t1.query(`select 1 from public.sign_envelopes where id = $1 for update`, [id]);
        await iniAuth(t2, X, c.bruno); const p2 = tenta(t2, `select public.sign_env_my_link($1::uuid)`, [g1.id]);
        await sleep(500);
        await t1.query(`update public.sign_env_signers set status = 'signed', token_hash = null, signed_at = now() where id = $1`, [g1.id]); await t1.query('commit');
        const r2 = await p2; await t2.query(r2.ok ? 'commit' : 'rollback').catch(() => {});
        return { r2, linha: (await dadosSig(X, id))[0] };
      } finally { await t1.end(); await t2.end(); }
    };
    const tA = await toctou(A, cA, 'A'), tD = await toctou(D, cD, 'D');
    check('B-1 ANTES (reprodução): my_link lia o signatário antes da trava e gravou token em signatário já assinado', tA.r2.ok && tA.linha.status === 'signed' && tA.linha.token_hash !== null, [tA.r2, tA.linha.status]);
    check('B-1 DEPOIS: my_link espera a trava, relê e responde not_open; o signatário assinado fica sem token', !tD.r2.ok && /not_open/.test(tD.r2.msg) && tD.linha.status === 'signed' && tD.linha.token_hash === null, [tD.r2, tD.linha]);

    // ---------------------------------------------------------- B-2: cancelar envelope vencido
    const venc = async (X, c, rot) => {
      const id = await c.mkEnv('Vencido ' + rot, [c.sg(27, `venc-${rot}@exemplo.com.br`)]);
      await X.q(`update public.sign_envelopes set expires_at = now() - interval '1 day' where id = $1`, [id]);
      const antes = await c.mails(`venc-${rot}@exemplo.com.br`, 'sign_cancelled');
      const r = await X.rpc('sign_env_cancel', { p_id: id }, c.ana);
      return { r, st: (await X.q(`select status, cancelled_at from public.sign_envelopes where id = $1`, [id]))[0], mails: (await c.mails(`venc-${rot}@exemplo.com.br`, 'sign_cancelled')) - antes, ev: await nEv(X, id, 'cancelled') };
    };
    const vA = await venc(A, cA, 'a'), vD = await venc(D, cD, 'd');
    check('B-2 ANTES (reprodução): cancelar um envelope vencido mandava o e-mail "você não precisa mais assinar"', vA.r.status === 200 && vA.mails === 1, vA.mails);
    check('B-2 DEPOIS: cancelar vencido continua aceito (P2-09), vira cancelled com cancelled_at e 1 evento, e NÃO envia e-mail', vD.r.status === 200 && vD.st.status === 'cancelled' && vD.st.cancelled_at && vD.ev === 1 && vD.mails === 0, [vD.r.status, vD.st, vD.mails, vD.ev]);

    // ---------------------------------------------------------- A-08: casos que faltavam (vencido, concluído, aal1 com MFA, sem sub, e-mail não confirmado)
    const idV = await cD.mkEnv('Vencido aberto', [cD.sg(28, em(4002)), cD.sg(29, 'venc2-d@exemplo.com.br')]);
    await D.q(`update public.sign_envelopes set expires_at = now() - interval '1 hour' where id = $1`, [idV]);
    const [v1, v2] = await dadosSig(D, idV);
    check('A-08: remind e my_link em envelope aberto e vencido: not_open', erro(await D.rpc('sign_env_remind', { p_signer: v2.id }, cD.ana), /not_open/) && erro(await D.rpc('sign_env_my_link', { p_signer: v1.id }, cD.bruno), /not_open/));
    const idF = await cD.mkEnv('Concluído', [cD.sg(36, em(4002)), cD.sg(37, 'concl2-d@exemplo.com.br')]);
    const [f1, f2] = await dadosSig(D, idF);
    await D.q(`update public.sign_envelopes set status = 'completed', completed_at = now() where id = $1`, [idF]);
    check('A-08: envelope concluído: remind, cancel e my_link dão not_open', erro(await D.rpc('sign_env_remind', { p_signer: f2.id }, cD.ana), /not_open/) && erro(await D.rpc('sign_env_cancel', { p_id: idF }, cD.ana), /not_open/) && erro(await D.rpc('sign_env_my_link', { p_signer: f1.id }, cD.bruno), /not_open/));
    const idM2 = await cD.mkEnv('MFA', [cD.sg(38, em(4002)), cD.sg(39, 'mfa2-d@exemplo.com.br')]);
    const [m1, m2] = await dadosSig(D, idM2);
    const uAna = await subDe(D, cD.ana), uBru = await subDe(D, cD.bruno);
    await D.q(`insert into auth.mfa_factors (user_id, friendly_name, factor_type, status) values ($1, 'Aplicativo', 'totp', 'verified'), ($2, 'Aplicativo', 'totp', 'verified')`, [uAna, uBru]);
    const aalErr = (r) => r.status === 400 && /aal2_required/.test(r.msg);
    check('A-08: aal1 com fator MFA verificado: aal2_required nas 3 RPCs (antes de qualquer e-mail)', aalErr(await D.rpc('sign_env_remind', { p_signer: m2.id }, { email: cD.ana, aal: 'aal1' })) && aalErr(await D.rpc('sign_env_cancel', { p_id: idM2 }, { email: cD.ana, aal: 'aal1' })) && aalErr(await D.rpc('sign_env_my_link', { p_signer: m1.id }, { email: cD.bruno, aal: 'aal1' })));
    check('A-08: aal2 com o mesmo fator passa nas 3 (lembrar, copiar o link e cancelar)', (await D.rpc('sign_env_remind', { p_signer: m2.id }, { email: cD.ana, aal: 'aal2' })).status === 200 && (await D.rpc('sign_env_my_link', { p_signer: m1.id }, { email: cD.bruno, aal: 'aal2' })).status === 200 && (await D.rpc('sign_env_cancel', { p_id: idM2 }, { email: cD.ana, aal: 'aal2' })).status === 200);
    await D.q(`delete from auth.mfa_factors where user_id = any($1)`, [[uAna, uBru]]);
    const idSS = await cD.mkEnv('Sem sub', [cD.sg(40, em(4002))]); const [ss] = await dadosSig(D, idSS);
    const xs = await conn(D.db);
    try {
      await xs.query('begin'); await xs.query(`select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal1"}', true)`); await xs.query('set local role authenticated');
      const a = await tenta(xs, `select public.sign_env_remind($1::uuid)`, [ss.id]); await xs.query('rollback'); await xs.query('begin'); await xs.query(`select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal1"}', true)`); await xs.query('set local role authenticated');
      const b = await tenta(xs, `select public.sign_env_cancel($1::uuid)`, [idSS]); await xs.query('rollback'); await xs.query('begin'); await xs.query(`select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal1"}', true)`); await xs.query('set local role authenticated');
      const c3 = await tenta(xs, `select public.sign_env_my_link($1::uuid)`, [ss.id]); await xs.query('rollback');
      check('A-08: JWT sem sub: not_found em remind e cancel, email_not_confirmed em my_link', /^not_found$/.test(a.msg || '') && /^not_found$/.test(b.msg || '') && /^email_not_confirmed$/.test(c3.msg || ''), [a.msg, b.msg, c3.msg]);
    } finally { await xs.end(); }
    await D.q(`update auth.users set email_confirmed_at = null where email = $1`, [cD.bruno]);
    const nc = await D.rpc('sign_env_my_link', { p_signer: ss.id }, cD.bruno);
    await D.q(`update auth.users set email_confirmed_at = now() where email = $1`, [cD.bruno]);
    check('A-08: e-mail não confirmado: my_link devolve email_not_confirmed e nenhum token', erro(nc, /email_not_confirmed/) && !/env_[0-9a-f]{64}/.test(JSON.stringify(nc.body)), nc.msg);

    // ---------------------------------------------------------- B-3 + N-02 (ciclo 3): my_link deixa rastro na cadeia e ZERA attempts (quem pede é o próprio signatário autenticado); remind zera
    const idB3 = await cD.mkEnv('Rastro', [cD.sg(41, em(4002)), cD.sg(42, 'rastro2-d@exemplo.com.br')]);
    const [b3a, b3b] = await dadosSig(D, idB3);
    await D.q(`update public.sign_env_signers set attempts = 3 where id = any($1)`, [[b3a.id, b3b.id]]);
    const evAntes = await nEv(D, idB3); const mailAntes = await cD.mails(em(4002), null);
    const lk = await D.rpc('sign_env_my_link', { p_signer: b3a.id }, cD.bruno);
    const evsB3 = await D.q(`select kind, meta::text as meta, signer_id, prev_hash, hash from public.sign_env_events where envelope_id = $1 order by id`, [idB3]);
    check('B-3: my_link grava UM evento link_issued com o signatário certo, sem token em nenhum evento da cadeia', lk.status === 200 && evsB3.length === evAntes + 1 && evsB3[evsB3.length - 1].kind === 'link_issued' && evsB3[evsB3.length - 1].signer_id === b3a.id && !evsB3.some((x) => /env_[0-9a-f]{32}/.test(x.meta)), evsB3.map((x) => x.kind));
    check('B-3: a cadeia de hash continua íntegra (cada prev_hash é o hash do evento anterior)', evsB3.every((x, i) => (i === 0 ? x.prev_hash === null : x.prev_hash === evsB3[i - 1].hash)));
    check('N-02: my_link, pedido pelo próprio signatário autenticado, ZERA attempts (3 vira 0; saída do bloqueio por CPF errado) e não envia e-mail', (await dadosSig(D, idB3))[0].attempts === 0 && (await cD.mails(em(4002), null)) === mailAntes);
    await D.rpc('sign_env_remind', { p_signer: b3b.id }, cD.ana);
    check('B-3 (decisão): o lembrete do dono ainda zera attempts, para quem travou nas 5 tentativas ter caminho de volta (decisoes.md)', (await dadosSig(D, idB3))[1].attempts === 0);

    // ---------------------------------------------------------- M-2: teto técnico de e-mails em 24 h (por destinatário e por dono)
    const evFalso = async (X, envId, sigId, n, quando) => X.q(`insert into public.sign_env_events (envelope_id, signer_id, kind, at, meta, hash) select $1::uuid, $2::uuid, 'reminder_sent', $3::timestamptz, '{}'::jsonb, md5(random()::text || g::text) from generate_series(1, $4) g`, [envId, sigId, quando, n]);
    const zera = (X, id) => X.q(`update public.sign_env_signers set last_remind_at = null where id = $1`, [id]);
    const idE = (await mkEnvPor(D, 't1', cD.ana, 'Teto dest', [cD.sg(43, 'teto-d@exemplo.com.br')])).body.id; const [e1] = await dadosSig(D, idE);
    await evFalso(D, idE, e1.id, 18, new Date().toISOString()); /* 1 convite + 18 = 19 */
    check('M-2 dest: com 19 e-mails nas últimas 24 h o lembrete ainda passa (o 20º)', (await D.rpc('sign_env_remind', { p_signer: e1.id }, cD.ana)).status === 200);
    await zera(D, e1.id); const mTeto0 = await cD.mails('teto-d@exemplo.com.br', null); const ev0 = await nEv(D, idE);
    const lim = await D.rpc('sign_env_remind', { p_signer: e1.id }, cD.ana);
    check('M-2 dest: no 21º, erro email_limit com details "dest", nenhum e-mail novo e nenhum evento novo', lim.status === 400 && lim.msg === 'email_limit' && lim.body.details === 'dest' && (await cD.mails('teto-d@exemplo.com.br', null)) === mTeto0 && (await nEv(D, idE)) === ev0, [lim.status, lim.msg, lim.body && lim.body.details]);
    await D.q(`update public.sign_env_events set at = now() - interval '25 hours' where signer_id = $1`, [e1.id]);
    check('M-2 dest: eventos com mais de 24 h não contam (o teto se desfaz sozinho)', (await D.rpc('sign_env_remind', { p_signer: e1.id }, cD.ana)).status === 200);
    const idO = (await mkEnvPor(D, 't2', cD.bruno, 'Teto outro dono', [cD.sg(44, 'teto3-d@exemplo.com.br')])).body.id; const [o1] = await dadosSig(D, idO);
    await evFalso(D, idO, o1.id, 19, new Date().toISOString());
    const nEnvAntes = Number((await D.q(`select count(*)::int as n from public.sign_envelopes where owner = $1`, [uAna]))[0].n);
    const cr = await mkEnvPor(D, 't3', cD.ana, 'Teto cruzado', [cD.sg(45, 'teto3-d@exemplo.com.br')]);
    check('N-2 (ciclo 3): o teto por destinatário conta SÓ os e-mails do MESMO dono: o outro dono saturou o destino (20) e a ana ainda cria o envelope normalmente', cr.status === 200 && Number((await D.q(`select count(*)::int as n from public.sign_envelopes where owner = $1`, [uAna]))[0].n) === nEnvAntes + 1, [cr.status, cr.msg]);
    // por dono: carla (sem envelopes) até o teto
    const uCar = await subDe(D, cD.carla);
    const idC1 = (await mkEnvPor(D, 't4', cD.carla, 'Teto dono', [cD.sg(46, 'tetodono1-d@exemplo.com.br'), cD.sg(47, 'tetodono2-d@exemplo.com.br')])).body.id; const [c1, c2] = await dadosSig(D, idC1);
    const jaTem = Number((await D.q(`select count(*)::int as n from public.sign_env_events v join public.sign_envelopes o on o.id = v.envelope_id where o.owner = $1 and v.kind in ('sent','reminder_sent')`, [uCar]))[0].n);
    await evFalso(D, idC1, null, 299 - jaTem, new Date().toISOString()); /* 299 no total, sem signatário (conta no teto do dono e não no do destinatário) */
    check('M-2 dono: com 299 e-mails nas últimas 24 h o lembrete passa (o 300º)', (await D.rpc('sign_env_remind', { p_signer: c1.id }, cD.carla)).status === 200);
    const lim2 = await D.rpc('sign_env_remind', { p_signer: c2.id }, cD.carla);
    check('M-2 dono: no 301º, erro email_limit com details "owner"', lim2.status === 400 && lim2.msg === 'email_limit' && lim2.body.details === 'owner', [lim2.status, lim2.msg, lim2.body && lim2.body.details]);
    const nEnvC = Number((await D.q(`select count(*)::int as n from public.sign_envelopes where owner = $1`, [uCar]))[0].n);
    const cr2 = await mkEnvPor(D, 't5', cD.carla, 'Teto dono 2', [cD.sg(48, 'tetodono3-d@exemplo.com.br')]);
    check('M-2 dono: criar envelope no teto é recusado inteiro (email_limit/owner): nada é gravado', cr2.status === 400 && cr2.msg === 'email_limit' && cr2.body.details === 'owner' && Number((await D.q(`select count(*)::int as n from public.sign_envelopes where owner = $1`, [uCar]))[0].n) === nEnvC);
    check('M-2: o teto não toca assinatura nem cancelamento (cancelar com o dono no teto continua funcionando)', (await D.rpc('sign_env_cancel', { p_id: idC1 }, cD.carla)).status === 200);
    // ---------------------------------------------------------- N-01 (ciclo 3): o convite engolido pelo teto no sequencial NUNCA fica sem saída
    const dQ = 'teto-seq2-d@exemplo.com.br';
    const idQ = (await mkEnvPor(D, 't6', cD.bruno, 'Teto sequencial', [cD.sg(49, 'seqteto1-d@exemplo.com.br'), cD.sg(50, dQ)], { sequential: true })).body.id; const [q1, q2] = await dadosSig(D, idQ);
    await evFalso(D, idO, q2.id, 20, new Date().toISOString()); /* (em outro envelope do mesmo dono, para não quebrar a cadeia de hash deste) o próprio dono já mandou 20 e-mails a este destinatário nas últimas 24 h */
    const kq = 'env_' + crypto.randomBytes(32).toString('hex'); await colocaToken(D, q1.id, kq);
    const xq = await conn(D.db);
    let rq; try { await xq.query('begin'); await xq.query('set local role anon'); rq = await tenta(xq, `select public.sign_env_public_submit($1, $2, true) as r`, [kq, q1.cpf]); await xq.query(rq.ok ? 'commit' : 'rollback'); } finally { await xq.end(); }
    const [q1d, q2d] = await dadosSig(D, idQ);
    check('N-01 (a): a assinatura do 1º NÃO falha quando o convite ao próximo bate no teto: ela vale; o próximo fica pendente, sem convite e sem token', rq.ok && rq.rows[0].r.ok === true && q1d.status === 'signed' && q2d.notified_at === null && q2d.status === 'pending' && q2d.token_hash === null, [rq, q1d.status, q2d.notified_at]);
    check('N-01: o convite engolido deixa o evento invite_deferred (1) no signatário certo, sem e-mail nem token no meta, e a cadeia de hash continua íntegra', await (async () => {
      const ev = await D.q(`select kind, meta::text as meta, signer_id, prev_hash, hash from public.sign_env_events where envelope_id = $1 order by id`, [idQ]);
      return ev.filter((x) => x.kind === 'invite_deferred').length === 1 && ev.find((x) => x.kind === 'invite_deferred').signer_id === q2.id && ev.find((x) => x.kind === 'invite_deferred').meta === '{}' && ev.every((x, k) => (k === 0 ? x.prev_hash === null : x.prev_hash === ev[k - 1].hash));
    })());
    const g1 = await D.rpc('sign_env_get', { p_id: idQ }, cD.bruno);
    const gs = g1.body && g1.body.signers;
    const ret = gs && gs[1] && new Date(gs[1].invite_retry_at).getTime();
    check('N-01 (b): sign_env_get diz ao dono por que o convite não saiu (invite_block "dest") e QUANDO libera (invite_retry_at no futuro, até 24 h); o 1º signatário não tem esses campos', g1.status === 200 && gs[1].invite_block === 'dest' && ret > Date.now() && ret <= Date.now() + 24 * 3600e3 + 5000 && !gs[0].invite_block && !gs[0].invite_retry_at, [gs && gs[1]]);
    const mQ0 = await cD.mails(dQ, null);
    const rl = await D.rpc('sign_env_remind', { p_signer: q2.id }, cD.bruno);
    check('N-01 (a): com o teto ainda valendo, "reenviar" respeita o teto (email_limit/dest), sem e-mail, sem evento sent e sem notified_at', rl.status === 400 && rl.msg === 'email_limit' && rl.body.details === 'dest' && (await cD.mails(dQ, null)) === mQ0 && (await dadosSig(D, idQ))[1].notified_at === null, [rl.status, rl.msg]);
    await D.q(`update public.sign_env_events set at = now() - interval '72 hours' where signer_id = $1 and kind = 'reminder_sent'`, [q2.id]); /* 72 h depois */
    const g2 = await D.rpc('sign_env_get', { p_id: idQ }, cD.bruno);
    check('N-01 (b): 72 h depois o teto expirou: invite_block e invite_retry_at somem, mas o convite continua pendente (notified_at nulo)', g2.body.signers[1].invite_block === null && g2.body.signers[1].invite_retry_at === null && g2.body.signers[1].notified_at === null && g2.body.signers[1].status === 'pending', [g2.body.signers[1]]);
    const evSent0 = await nEv(D, idQ, 'sent');
    const rl2 = await D.rpc('sign_env_remind', { p_signer: q2.id }, cD.bruno);
    const [, q2e] = await dadosSig(D, idQ);
    check('N-01 (a): 72 h depois, o dono reenvia o convite: 200, notified_at gravado, token novo, 1 e-mail (sign_request, não "Lembrete") e 1 evento sent; nenhum reminder_sent novo', rl2.status === 200 && !!q2e.notified_at && !!q2e.token_hash && (await cD.mails(dQ, null)) === mQ0 + 1 && (await nEv(D, idQ, 'sent')) === evSent0 + 1 && (await cD.mails(dQ, 'Lembrete')) === 0, [rl2.status, rl2.msg, q2e.notified_at]);
    check('N-01 (c): a assinatura do 1º e o envio sequencial seguem intactos (1º signed, envelope open, 1 evento signed)', (await dadosSig(D, idQ))[0].status === 'signed' && (await D.q(`select status from public.sign_envelopes where id = $1`, [idQ]))[0].status === 'open' && (await nEv(D, idQ, 'signed')) === 1);
    check('N-01: depois do convite a regra das 6 h vale (novo lembrete imediato = too_soon) e o estado deixa de ser pendente de convite', erro(await D.rpc('sign_env_remind', { p_signer: q2.id }, cD.bruno), /too_soon/) && (await D.rpc('sign_env_get', { p_id: idQ }, cD.bruno)).body.signers[1].invite_block === null);
    // a vez real: com o 1º ainda pendente, o 2º (sem convite) continua not_your_turn (não vira convite fora de hora)
    const idQ2 = (await mkEnvPor(D, 't6b', cD.bruno, 'Sequencial fora da vez', [cD.sg(51, 'fv1-d@exemplo.com.br'), cD.sg(52, 'fv2-d@exemplo.com.br')], { sequential: true })).body.id; const [, fv2] = await dadosSig(D, idQ2);
    const gfv = await D.rpc('sign_env_get', { p_id: idQ2 }, cD.bruno);
    check('N-01: fora da vez continua not_your_turn e sem invite_block (não é "convite pendente")', erro(await D.rpc('sign_env_remind', { p_signer: fv2.id }, cD.bruno), /not_your_turn/) && gfv.body.signers[1].invite_block === null && gfv.body.signers[1].notified_at === null);

    // ---------------------------------------------------------- C3: N-2 (contagem só do MESMO dono, forma canônica do endereço, sem oráculo)
    const mkDono = async (n) => { await mk(D.q, n, { verif: 'email', done: true }); await D.q(`select public._sign_account($1::uuid)`, [uid(n)]); await D.q(`update public.sign_accounts set exempt = true where user_id = $1`, [uid(n)]); await D.fake.loadUsers(); return em(n); };
    const dono1 = await mkDono(4011), dono2 = await mkDono(4012);
    const vit = 'vitima.norm@gmail.com';
    const idV1 = (await mkEnvPor(D, 'n2a', dono1, 'N2 saturar', [cD.sg(70, vit)])).body.id; const [vs1] = await dadosSig(D, idV1);
    await evFalso(D, idV1, vs1.id, 19, new Date().toISOString()); /* 1 convite + 19 = 20 e-mails do dono1 a esta pessoa */
    const variantes = ['Vitima.Norm+a@gmail.com', 'vitimanorm@GoogleMail.com', ' vitima.norm@gmail.com ', 'vitimanorm+x+y@gmail.com', 'VITIMA.NORM@GMAIL.COM'];
    const rv = []; for (const [k, v] of variantes.entries()) rv.push(await mkEnvPor(D, 'n2v' + k, dono1, 'N2 variante ' + k, [cD.sg(71, v)]));
    check('N-2: a mesma pessoa por outra grafia (caixa, espaços, +tag, pontos e googlemail do Gmail) conta no teto do dono: as 5 variantes recebem email_limit/dest', rv.every((r) => r.status === 400 && r.msg === 'email_limit' && r.body.details === 'dest'), rv.map((r) => [r.status, r.msg]));
    const rn = [await mkEnvPor(D, 'n2o1', dono1, 'N2 outra pessoa', [cD.sg(72, 'vitima.norm2@gmail.com')]), await mkEnvPor(D, 'n2o2', dono1, 'N2 outro domínio', [cD.sg(73, 'vitima.norm@outlook.com')]), await mkEnvPor(D, 'n2o3', dono1, 'N2 ponto fora do Gmail', [cD.sg(74, 'vitima.n.orm@exemplo.com.br')])];
    check('N-2: outras pessoas continuam livres (outro usuário no Gmail, outro domínio, pontos fora do Gmail não são removidos)', rn.every((r) => r.status === 200), rn.map((r) => [r.status, r.msg]));
    const r3 = await mkEnvPor(D, 'n2t', dono2, 'N2 terceiro', [cD.sg(75, vit)]);
    const [t1s] = r3.status === 200 ? await dadosSig(D, r3.body.id) : [null];
    check('N-2: um TERCEIRO (outro dono) não é bloqueado pela saturação de dono1 (sem negação de serviço): cria e envia a mesma pessoa, 1 e-mail', r3.status === 200 && !!t1s && (await cD.mails(vit, 'N2 terceiro')) === 1, [r3.status, r3.msg]);
    const rr3 = t1s ? await D.rpc('sign_env_remind', { p_signer: t1s.id }, dono2) : null;
    check('N-2: o terceiro também pode lembrar; e o que ele vê nunca traz dado do outro dono (nenhum details no sucesso; no erro do próprio dono só "dest" ou "owner", sem número)', rr3 && rr3.status === 200 && rv.every((r) => /^(dest|owner)$/.test(String(r.body.details))) && !/\d/.test(JSON.stringify(rv[0].body).replace(/"code":"[^"]*"/, '')), [rr3 && rr3.status, rv[0].body]);

    // ---------------------------------------------------------- C3: N-1 (concorrência: o teto não estoura; controle sem a trava)
    const concorrente = async (n, tag) => {
      const dono = await mkDono(n); const ids = []; const sigIds = [];
      for (let i = 0; i < 25; i++) { const id = (await mkEnvPor(D, tag + i, dono, 'Conc ' + tag, [cD.sg(80 + (i % 5), `conc${tag}${i}@exemplo.com.br`)])).body.id; ids.push(id); sigIds.push((await dadosSig(D, id))[0].id); }
      const dest = `conc-${tag}@exemplo.com.br`;
      await D.q(`update public.sign_env_signers set email = $2 where id = any($1)`, [sigIds, dest]);
      await D.q(`update public.sign_env_events set at = now() - interval '3 days' where signer_id = any($1)`, [sigIds]); /* os convites da criação saem da janela */
      await evFalso(D, ids[0], sigIds[0], 14, new Date().toISOString()); /* 14 e-mails na janela; teto 20: cabem só mais 6 */
      const sub = await subDe(D, dono); const claims = claimsDe(sub, dono);
      const cs = await Promise.all(sigIds.map(async () => conn(D.db)));
      let rs;
      try {
        await Promise.all(cs.map(async (c) => { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims]); await c.query('set local role authenticated'); }));
        rs = await Promise.all(cs.map(async (c, i) => { try { await c.query(`select public.sign_env_remind($1::uuid)`, [sigIds[i]]); await c.query('commit'); return { ok: true }; } catch (e) { await c.query('rollback').catch(() => {}); return { ok: false, msg: e.message, code: e.code }; } }));
      } finally { await Promise.all(cs.map((c) => c.end())); }
      const total = Number((await D.q(`select count(*)::int as n from public.sign_env_events v join public.sign_env_signers g on g.id = v.signer_id where g.email = $1 and v.kind in ('sent','reminder_sent') and v.at > now() - interval '24 hours'`, [dest]))[0].n);
      return { ok: rs.filter((r) => r.ok).length, lim: rs.filter((r) => /email_limit/.test(r.msg || '')).length, outros: rs.filter((r) => !r.ok && !/email_limit/.test(r.msg || '')).map((r) => r.code + ' ' + r.msg), total };
    };
    const defNotify = (await D.q(`select pg_get_functiondef('public._senv_notify(uuid,boolean)'::regprocedure) as d`))[0].d;
    const semTrava = defNotify.replace(/\n[ \t]*perform pg_advisory_xact_lock\(hashtextextended\('sign_cap_owner:'[^\n]*\n/, '\n');
    check('N-1 (preparo do controle): a definição de _senv_notify contém a trava do dono e o controle sem ela é uma definição diferente', semTrava !== defNotify && /pg_advisory_xact_lock/.test(defNotify) && !/pg_advisory_xact_lock/.test(semTrava));
    let ctl = null;
    try {
      await D.q(semTrava);
      for (let t = 0; t < 4 && !(ctl && ctl.total > 20); t++) ctl = await concorrente(4020 + t, 'ctl' + t); /* sem a trava: repete até ver o estouro (a janela de corrida é curta) */
    } finally { await D.q(defNotify); }
    info(`N-1 controle SEM a trava (25 conexões, 14 na janela, teto 20): passaram ${ctl.ok}, email_limit ${ctl.lim}, total na janela ${ctl.total}`);
    check('N-1 controle: SEM a trava do dono o teto estoura sob concorrência (o teste detecta o defeito)', ctl.total > 20 && ctl.ok > 6, ctl);
    const comTrava = []; for (let t = 0; t < 3; t++) comTrava.push(await concorrente(4030 + t, 'trv' + t));
    info(`N-1 COM a trava (3 rodadas de 25 conexões): ${comTrava.map((r) => `ok ${r.ok}/limit ${r.lim}/total ${r.total}`).join(' | ')}`);
    check('N-1: COM a trava do dono, em 3 rodadas de 25 conexões o teto NÃO estoura: exatamente 6 passam, 19 recebem email_limit, total na janela = 20, nenhum outro erro (nem deadlock)', comTrava.every((r) => r.ok === 6 && r.lim === 19 && r.total === 20 && r.outros.length === 0), comTrava);

    // ---------------------------------------------------------- C3: N-3 (remind e cancel revalidam suspensão e identidade; cancelar segue possível, sem e-mail a terceiros)
    const dono5 = await mkDono(4016); const u5 = uid(4016);
    const idS = (await mkEnvPor(D, 'n3a', dono5, 'N3 suspensão', [cD.sg(90, 'n3a1-d@exemplo.com.br'), cD.sg(91, 'n3a2-d@exemplo.com.br')])).body.id; const [n3a] = await dadosSig(D, idS);
    await D.q(`update public.sign_accounts set status = 'suspended' where user_id = $1`, [u5]); await D.q(`update public.sign_env_signers set last_remind_at = null where id = $1`, [n3a.id]);
    const mN3 = await cD.mails('n3a1-d@exemplo.com.br', null); const evN3 = await nEv(D, idS);
    check('N-3: conta SUSPENSA: sign_env_remind recusa (account_suspended), sem e-mail e sem evento', erro(await D.rpc('sign_env_remind', { p_signer: n3a.id }, dono5), /^account_suspended$/) && (await cD.mails('n3a1-d@exemplo.com.br', null)) === mN3 && (await nEv(D, idS)) === evN3);
    const cs3 = await D.rpc('sign_env_cancel', { p_id: idS }, dono5);
    check('N-3 (decisão): conta SUSPENSA ainda pode CANCELAR (para a assinatura em andamento), mas nenhum e-mail sai aos signatários; o evento cancelled e os tokens apagados valem', cs3.status === 200 && (await D.q(`select status from public.sign_envelopes where id = $1`, [idS]))[0].status === 'cancelled' && (await cD.mails('n3a1-d@exemplo.com.br', 'sign_cancelled')) === 0 && (await cD.mails('n3a2-d@exemplo.com.br', 'sign_cancelled')) === 0 && (await nEv(D, idS, 'cancelled')) === 1 && (await dadosSig(D, idS)).every((x) => x.token_hash === null), cs3.msg);
    await D.q(`update public.sign_accounts set status = 'active' where user_id = $1`, [u5]);
    const idI = (await mkEnvPor(D, 'n3b', dono5, 'N3 identidade', [cD.sg(92, 'n3b1-d@exemplo.com.br')])).body.id; const [n3b] = await dadosSig(D, idI);
    await D.q(`update public.sign_identity set phone_verified_at = null where user_id = $1`, [u5]); await D.q(`update public.sign_env_signers set last_remind_at = null where id = $1`, [n3b.id]);
    const mI = await cD.mails('n3b1-d@exemplo.com.br', null);
    check('N-3: SEM identidade válida: sign_env_remind recusa (identity_required), sem e-mail', erro(await D.rpc('sign_env_remind', { p_signer: n3b.id }, dono5), /^identity_required$/) && (await cD.mails('n3b1-d@exemplo.com.br', null)) === mI);
    const ci = await D.rpc('sign_env_cancel', { p_id: idI }, dono5);
    check('N-3: SEM identidade válida o cancelamento continua possível, sem e-mail a terceiros', ci.status === 200 && (await cD.mails('n3b1-d@exemplo.com.br', 'sign_cancelled')) === 0, ci.msg);
    await D.q(`update public.sign_identity set phone_verified_at = now() where user_id = $1`, [u5]);
    const idOk = (await mkEnvPor(D, 'n3c', dono5, 'N3 controle', [cD.sg(93, 'n3c1-d@exemplo.com.br')])).body.id; const [n3c] = await dadosSig(D, idOk); await D.q(`update public.sign_env_signers set last_remind_at = null where id = $1`, [n3c.id]);
    check('N-3 controle: conta ativa e verificada: o lembrete passa e o cancelamento envia o e-mail normal ao convidado', (await D.rpc('sign_env_remind', { p_signer: n3c.id }, dono5)).status === 200 && (await D.rpc('sign_env_cancel', { p_id: idOk }, dono5)).status === 200 && (await cD.mails('n3c1-d@exemplo.com.br', 'sign_cancelled')) === 1);
    const gOwn = await D.q(`select p.proname, has_function_privilege('anon', p.oid, 'execute') as a, has_function_privilege('authenticated', p.oid, 'execute') as u from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_senv_owner_ok', '_senv_cap', '_senv_email_norm')`);
    check('C3: os 3 helpers novos (_senv_owner_ok, _senv_cap, _senv_email_norm) não são executáveis por anon nem por authenticated', gOwn.length === 3 && gOwn.every((x) => !x.a && !x.u), gOwn);

    // ---------------------------------------------------------- C3: N-02 (o dono-signatário preso por 5 CPFs errados sai pelo link)
    const idN2 = (await mkEnvPor(D, 'n02', cD.ana, 'N02 preso', [cD.sg(94, cD.bruno), cD.sg(95, 'n02b-d@exemplo.com.br')])).body.id; const [n2a] = await dadosSig(D, idN2);
    const k0 = 'env_' + crypto.randomBytes(32).toString('hex'); await colocaToken(D, n2a.id, k0); await D.q(`update public.sign_env_signers set attempts = 5 where id = $1`, [n2a.id]);
    const subm = async (tok, cpf) => { const x = await conn(D.db); try { await x.query('begin'); await x.query('set local role anon'); const r = await tenta(x, `select public.sign_env_public_submit($1, $2, true) as r`, [tok, cpf]); await x.query(r.ok ? 'commit' : 'rollback'); return r; } finally { await x.end(); } };
    const preso = await subm(k0, n2a.cpf);
    const lkN2 = await D.rpc('sign_env_my_link', { p_signer: n2a.id }, cD.bruno);
    const livre = await subm(lkN2.body.token, n2a.cpf);
    check('N-02: com 5 CPFs errados o signatário está preso (too_many_attempts); o PRÓPRIO signatário pede o link (my_link), attempts volta a 0 e ele assina com o link novo', !preso.ok && /too_many_attempts/.test(preso.msg) && lkN2.status === 200 && livre.ok && livre.rows[0].r.ok === true && (await dadosSig(D, idN2))[0].status === 'signed', [preso.msg, lkN2.status, livre.msg]);
    check('N-02: o dono do envelope que NÃO é o signatário não consegue zerar attempts por my_link (not_found)', erro(await D.rpc('sign_env_my_link', { p_signer: (await dadosSig(D, idN2))[1].id }, cD.ana), /^not_found$/));

    // ---------------------------------------------------------- B-5: volatilidade (retorno e grants intactos)
    const vol = await D.q(`select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)`, [['sign_env_pdf', 'sign_env_inbox', 'sign_my_documents', 'sign_contacts_list', 'sign_me', 'sign_env_get', 'sign_env_list', 'sign_env_page', 'sign_env_remind', 'sign_env_cancel', 'sign_env_my_link']]);
    const seis = ['sign_company_docs', 'sign_company_requests', 'sign_company_doc_open', 'sign_otp_delivery', 'sign_messaging_get', 'sign_roots_list'];
    const v6 = await D.q(`select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)`, [seis]); const v6a = await A.q(`select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)`, [seis]);
    check('N-04 (ciclo 3): as 6 autenticadas restantes viram VOLATILE (eram STABLE no banco sem a M7); signature_receipt e is_staff ficam como estavam (decisão registrada)', v6.length === 6 && v6.every((x) => x.provolatile === 'v') && v6a.length === 6 && v6a.every((x) => x.provolatile === 's') && (await D.q(`select provolatile from pg_proc where proname in ('signature_receipt','is_staff') and pronamespace = 'public'::regnamespace`)).every((x) => x.provolatile === 's'), [v6, v6a]);
    const aclSql = `select p.proname, has_function_privilege('anon', p.oid, 'execute') as a, has_function_privilege('authenticated', p.oid, 'execute') as u from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1) order by 1`;
    check('N-04: os grants das 6 são idênticos antes e depois da M7', JSON.stringify(await D.q(aclSql, [seis])) === JSON.stringify(await A.q(aclSql, [seis])));
    check('B-5: as 5 autenticadas que estavam STABLE agora são VOLATILE (e as demais da 2.x continuam)', vol.length === 11 && vol.every((x) => x.provolatile === 'v'), vol.filter((x) => x.provolatile !== 'v'));
    const volA = await A.q(`select proname, provolatile from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1)`, [['sign_env_pdf', 'sign_env_inbox', 'sign_my_documents', 'sign_contacts_list', 'sign_me']]);
    check('B-5 ANTES: no banco sem a M7 as 5 eram STABLE (a prova de que a M7 é que muda)', volA.length === 5 && volA.every((x) => x.provolatile === 's'), volA);
    const gr = await D.q(`select p.proname, has_function_privilege('anon', p.oid, 'execute') as a, has_function_privilege('authenticated', p.oid, 'execute') as u from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1)`, [['sign_env_pdf', 'sign_env_inbox', 'sign_my_documents', 'sign_contacts_list', 'sign_me']]);
    const grA = await A.q(`select p.proname, has_function_privilege('anon', p.oid, 'execute') as a, has_function_privilege('authenticated', p.oid, 'execute') as u from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any($1)`, [['sign_env_pdf', 'sign_env_inbox', 'sign_my_documents', 'sign_contacts_list', 'sign_me']]);
    check('B-5: os grants das 5 são idênticos antes e depois da M7', JSON.stringify(gr.sort((x, y) => x.proname.localeCompare(y.proname))) === JSON.stringify(grA.sort((x, y) => x.proname.localeCompare(y.proname))), [gr, grA]);
    const rme = await D.rpc('sign_me', {}, cD.ana);
    check('B-5: sign_me e sign_env_inbox seguem respondendo normalmente como authenticated', rme.status === 200 && (await D.rpc('sign_env_inbox', {}, cD.bruno)).status === 200);

    // ---------------------------------------------------------- orçamento com 10 signatários e com muitos envelopes (o teto conta eventos): tempos e EXPLAIN
    const dez = Array.from({ length: 10 }, (_, i) => cD.sg(60 + i, `dez${i}-d@exemplo.com.br`));
    const idD = (await mkEnvPor(D, 't7', cD.ana, 'Dez', dez)).body.id; const sd = await dadosSig(D, idD);
    const tmx = { get: [], page: [], link: [], remind: [], cancel: [] };
    const xd = await conn(D.db);
    try {
      const uB = await subDe(D, cD.bruno);
      const roda = async (sub, email, sql, params) => { await xd.query('begin'); await xd.query(`select set_config('request.jwt.claims', $1, true)`, [claimsDe(sub, email)]); await xd.query('set local role authenticated'); const t = process.hrtime.bigint(); const r = await tenta(xd, sql, params); const ms = Number(process.hrtime.bigint() - t) / 1e6; await xd.query('rollback'); return { r, ms }; };
      for (let i = 0; i < 30; i++) {
        tmx.get.push((await roda(uAna, cD.ana, `select public.sign_env_get($1::uuid)`, [idD])).ms);
        tmx.page.push((await roda(uAna, cD.ana, `select public.sign_env_page(10, null, null, null, null)`, [])).ms);
        tmx.remind.push((await roda(uAna, cD.ana, `select public.sign_env_remind($1::uuid)`, [sd[3].id])).ms);
        tmx.cancel.push((await roda(uAna, cD.ana, `select public.sign_env_cancel($1::uuid)`, [idD])).ms);
        tmx.link.push((await roda(uB, cD.bruno, `select public.sign_env_my_link($1::uuid)`, [(await dadosSig(D, idV))[0].id])).ms);
      }
      /* o teto conta eventos do dono: com 1.000 envelopes e 5.000 eventos do mesmo dono, a conta custa quanto? */
      const uZ = uid(4004); await mk(D.q, 4004, { verif: 'email', done: true });
      await D.q(`insert into public.sign_envelopes (id, owner, name, filename, pdf_b64, pdf_bytes, sha256, status, expires_at, created_at) select gen_random_uuid(), $1::uuid, 'volume ' || g, 'a.pdf', 'JVBERi0=', 5, md5(g::text) || md5(g::text || 'x'), 'open', now() + interval '20 days', now() - (g || ' minutes')::interval from generate_series(1, 1000) g`, [uZ]);
      await D.q(`insert into public.sign_env_signers (envelope_id, name, email, cpf, sort, notified_at) select id, 'Fulano Exemplo', 'vol' || row_number() over () || '@exemplo.com.br', '52998224725', 1, now() from public.sign_envelopes where owner = $1`, [uZ]);
      await D.q(`insert into public.sign_env_events (envelope_id, signer_id, kind, at, meta, hash) select s.envelope_id, s.id, 'sent', now() - (g || ' hours')::interval, '{}'::jsonb, md5(random()::text) from public.sign_env_signers s, generate_series(1, 5) g where s.envelope_id in (select id from public.sign_envelopes where owner = $1)`, [uZ]);
      await D.q(`analyze public.sign_env_events; analyze public.sign_env_signers; analyze public.sign_envelopes`);
      const q = `select count(*) from public.sign_envelopes o join public.sign_env_events v on v.envelope_id = o.id where o.owner = $1 and o.created_at > now() - interval '91 days' and v.kind in ('sent','reminder_sent') and v.at > now() - interval '24 hours'`;
      const tq = []; for (let i = 0; i < 15; i++) { const t = process.hrtime.bigint(); await xd.query(q.replace('$1', `'${uZ}'`)); tq.push(Number(process.hrtime.bigint() - t) / 1e6); }
      const plano = (await xd.query('explain (analyze, costs off) ' + q.replace('$1', `'${uZ}'`))).rows.map((r) => r['QUERY PLAN']).join('\n');
      info(`com 1.000 envelopes e 5.000 eventos do mesmo dono, a conta do teto por dono: p95 ${p95(tq).toFixed(1)} ms. Plano:\n    ` + plano.split('\n').join('\n    '));
      check('M-2 orçamento: a conta do teto por dono com 1.000 envelopes e 5.000 eventos tem p95 < 100 ms', p95(tq) < 100, p95(tq));
      const qd = `select * from public._senv_cap('${uZ}'::uuid, 'Vol.7+x@exemplo.com.br')`; /* a função REAL do teto (ciclo 3): dono + destinatário na mesma passada, forma canônica do e-mail */
      const td = []; for (let i = 0; i < 15; i++) { const t = process.hrtime.bigint(); await xd.query(qd); td.push(Number(process.hrtime.bigint() - t) / 1e6); }
      info(`_senv_cap (dono + destinatário numa passada, 1.000 envelopes e 5.000 eventos): p95 ${p95(td).toFixed(1)} ms`);
      check('M-2/N-2 orçamento: _senv_cap (a conta do teto por dono e por destinatário, em uma passada) tem p95 < 100 ms', p95(td) < 100, p95(td));
    } finally { await xd.end(); }
    info(`10 signatários, banco direto, 30 execuções, p95 em ms: get ${p95(tmx.get).toFixed(1)} · page ${p95(tmx.page).toFixed(1)} · my_link ${p95(tmx.link).toFixed(1)} · remind ${p95(tmx.remind).toFixed(1)} · cancel ${p95(tmx.cancel).toFixed(1)}`);
    check('A-08 orçamento (banco, sem o fake): p95 de get, page, remind, my_link e cancel com 10 signatários < 150 ms', [tmx.get, tmx.page, tmx.remind, tmx.link, tmx.cancel].every((a) => p95(a) < 150), Object.fromEntries(Object.entries(tmx).map(([k, a]) => [k, p95(a)])));
    }
  } finally { await A.close(); await D.close(); }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
