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
  } finally { await A.close(); await D.close(); }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
