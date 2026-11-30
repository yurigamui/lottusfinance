// Pacote C2-12, item de banco (AC-R2 / AC14): nome por LISTA DE PERMISSÃO (_sign_name_ok), em banco LOCAL isolado.
//   ANTES  = SIGN_DB_ANTES: esquema + migrações até 20261129120000 (lista de proibição da 1.2 / C2-13)
//   DEPOIS = SIGN_DB:       tudo (inclui 20261130120000)
//   MEIO   = SIGN_DB_meio:  como ANTES (a migração é aplicada 2x e revertida no teste)
// Os caracteres invisíveis são montados com String.fromCodePoint: este arquivo não contém invisíveis literais.
// Uso: SIGN_DB=sign_c212 SIGN_DB_ANTES=sign_c212_antes node t-ciclo2-12-db.cjs
const { check, done, res } = require('./lib.cjs');
const { banco, reset, psqlFile, DB, ROOT } = require('./perfil-lib.cjs');
if (!process.env.SIGN_DB || !process.env.SIGN_DB_ANTES) { console.error('defina SIGN_DB e SIGN_DB_ANTES (bancos isolados do teste; nunca use o "sign" compartilhado)'); process.exit(2); }
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { mk } = require('./onb-lib.cjs');
const MIG = path.join(ROOT, 'supabase/migrations/20261130120000_sign_ciclo2_1_2.sql');
const DB_MEIO = DB + '_meio';
const sec = (n) => res.lines.push('# ' + n);
const snap = async (db) => (await db.q(`select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as d, coalesce(p.proacl::text, '') as acl from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).reduce((m, x) => { m[x.sig] = x; return m; }, {});
const priv = async (db, sig, role) => (await db.q(`select has_function_privilege($1, ('public.' || $2)::regprocedure, 'execute') as ok`, [role, sig]))[0].ok;
const pubGrant = async (db, sig) => (await db.q(`select exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = ('public.' || $1)::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE') as ok`, [sig]))[0].ok;
const C = (...n) => String.fromCodePoint(...n);

(async () => {
  console.info('recriando bancos locais isolados (ANTES, DEPOIS, MEIO)...');
  reset('antes12'); reset('depois');
  cp.execFileSync(path.join(ROOT, 'scripts/sign-local/reset.sh'), ['depois'], { env: { ...process.env, SIGN_SCHEMA: process.env.SIGN_SCHEMA || '/root/sign-schema.sql', SIGN_DB: DB_MEIO, SIGN_SO_ATE: '1.2' }, encoding: 'utf8' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-c2-12-'));
  const A = await banco(process.env.SIGN_DB_ANTES), D = await banco(DB), M = await banco(DB_MEIO);
  const loc = (await D.q(`select datcollate as c, datctype as t, pg_encoding_to_char(encoding) as e from pg_database where datname = current_database()`))[0];
  res.lines.push(`  (medido) locale do Postgres local: collate=${loc.c} ctype=${loc.t} encoding=${loc.e}; 'é','ç','中' ~ [[:alpha:]]: ` + JSON.stringify((await D.q(`select 'é' ~ '[[:alpha:]]' as a, 'ç' ~ '[[:alpha:]]' as b, '中' ~ '[[:alpha:]]' as c`))[0]));

  // [rótulo, nome, esperado DEPOIS]. ANTES é MEDIDO e anotado; só os "aceitos antes e depois" são exigidos também no ANTES.
  const casos = [
    ['U+3164 como 2ª palavra', 'Ana ' + C(0x3164), false], ['U+2800 como 2ª palavra', 'Ana ' + C(0x2800), false], ['U+2061 como 2ª palavra', 'Ana ' + C(0x2061), false],
    ['U+034F como 2ª palavra', 'Ana ' + C(0x34f), false], ['controle C0 (BEL) no meio', 'Ana' + C(7) + ' Souza', false], ['controle C0 (U+0001) no fim', 'Ana Souza' + C(1), false],
    ['NBSP + espaço + NBSP', C(0xa0) + ' ' + C(0xa0), false], ['". ."', '. .', false], ['"1 2"', '1 2', false], ['"Ana 123" (2ª palavra sem letra)', 'Ana 123', false],
    ['"Ana" (1 palavra)', 'Ana', false], ['U+200B entre palavras reais', 'Ana' + C(0x200b) + ' Souza', false], ['U+FFA0 como 2ª palavra', 'Ana ' + C(0xffa0), false],
    ['U+3000 (espaço ideográfico) como separador', 'Ana' + C(0x3000) + 'Souza', false], ['marca combinante solta U+0301 como 2ª palavra', 'Ana ' + C(0x301), false],
    ['141 caracteres', 'a'.repeat(70) + ' ' + 'b'.repeat(70), false],
    ['"Ana Souza"', 'Ana Souza', true], ['"José Maria"', 'José Maria', true], ['"Maria da Conceição D\'Ávila"', "Maria da Conceição D'Ávila", true],
    ['NFC: "Jose" + U+0301 decomposto', 'Jose' + C(0x301) + ' Maria', true], ['espaços repetidos "Ana   Souza"', 'Ana   Souza', true], ['140 caracteres', 'a'.repeat(69) + ' ' + 'b'.repeat(70), true],
    ['alfabeto não latino "李 小龙"', '李 小龙', true], ['hífen e apóstrofo "Anne-Marie O\'Neill"', "Anne-Marie O'Neill", true], ['"Ana 3o" (palavra com letra e dígito)', 'Ana 3o', true],
  ];
  sec('AC14: nomes em _sign_profile_apply (via sign_profile_save), sign_me.profile_complete e sign_onboarding_done, ANTES e DEPOIS');
  let n = 700; const antes = [];
  for (const [rot, nome, dep] of casos) {
    n += 1;
    for (const X of [A, D]) { await mk(X.q, n, { nome, verif: 'email' }); await X.fake.loadUsers(); }
    const em = `onb${n}@teste.example`;
    const row = {};
    for (const [lab, X] of [['ANTES', A], ['DEPOIS', D]]) {
      const pc = (await X.rpc('sign_me', {}, em)).body.profile_complete;
      const od = await X.rpc('sign_onboarding_done', {}, em);
      const odOk = od.status === 200 && od.body.onboarding_done === true;
      // gravação: usa uma conta SEM nome, com CPF livre
      const w = n + 500; await mk(X.q, w, { nome: null, verif: 'email' }); await X.fake.loadUsers();
      const sv = await X.rpc('sign_profile_save', { p: { name: nome, cpf: '' } }, `onb${w}@teste.example`);
      const svOk = sv.status === 200 && !!sv.body && sv.body.ok !== false;
      row[lab] = { pc, od: odOk, sv: svOk, svMsg: sv.msg };
    }
    const d = row.DEPOIS;
    check(`DEPOIS [${rot}]: profile_complete, sign_onboarding_done e _sign_profile_apply dão o MESMO resultado (${dep ? 'aceita' : 'recusa'})`, d.pc === dep && d.od === dep && d.sv === dep, d);
    if (!dep) check(`DEPOIS [${rot}]: a gravação é recusada com invalid_name`, /invalid_name/.test(d.svMsg), d.svMsg);
    if (dep) check(`ANTES [${rot}]: já aceitava (aceito antes e depois)`, row.ANTES.pc && row.ANTES.od && row.ANTES.sv, row.ANTES);
    else antes.push(`${rot}: ANTES pc=${row.ANTES.pc} done=${row.ANTES.od} grava=${row.ANTES.sv}`);
  }
  res.lines.push('  (medido) ANTES, nomes que a nova regra recusa:'); for (const l of antes) res.lines.push('    ' + l);
  const falhaAntes = antes.filter((l) => /pc=true|done=true|grava=true/.test(l));
  check('prova da falha: ANTES aceitava pelo menos 5 dos nomes recusados DEPOIS', falhaAntes.length >= 5, falhaAntes.length);
  // o que a gravação faz com o nome aceito: NFC
  { const w = 900; await mk(D.q, w, { nome: null, verif: 'email' }); await D.fake.loadUsers();
    await D.rpc('sign_profile_save', { p: { name: 'Jose' + C(0x301) + ' Maria', cpf: '' } }, `onb${w}@teste.example`);
    const g = (await D.q(`select full_name from public.profiles where id = (select id from auth.users where email = $1)`, [`onb${w}@teste.example`]))[0].full_name;
    check('a gravação normaliza em NFC ("Jose"+U+0301 vira "José", 4+1+5 caracteres)', g === 'José Maria' && g.length === 10, [g, g.length]);
    check('NÃO ALTERA dado: conta antiga com nome aceito antes (só invisível entre palavras) continua gravada igual; profile_complete=false mas nada é reescrito', await (async () => {
      const x = 901; await mk(D.q, x, { nome: 'Ana' + C(0x200b) + ' Souza', verif: 'email', done: true }); await D.fake.loadUsers();
      const me = (await D.rpc('sign_me', {}, `onb${x}@teste.example`)).body;
      const nome = (await D.q(`select full_name from public.profiles where id = $1`, [require('./onb-lib.cjs').uid(x)]))[0].full_name;
      return me.profile_complete === false && me.onboarding_done === true && nome === 'Ana' + C(0x200b) + ' Souza';
    })()); }
  check('_sign_name_ok(null) e vazio são falsos; _sign_name_norm continua igual', (await D.q(`select public._sign_name_ok(null) a, public._sign_name_ok('') b, public._sign_name_norm('  Ana   Souza ') c`)).every((r) => r.a === false && r.b === false && r.c === 'Ana Souza'));
  check('o contrato de sign_me não mudou (mesmas chaves antes e depois)', JSON.stringify(Object.keys((await A.rpc('sign_me', {}, 'onb717@teste.example')).body).sort()) === JSON.stringify(Object.keys((await D.rpc('sign_me', {}, 'onb717@teste.example')).body).sort()));

  sec('Varredura de TODOS os pontos de código (auditoria 1.6, M2 e B3): "Ana " + caractere + "Souza"');
  {
    const t0 = Date.now();
    const aceitos = new Set((await D.q(`select cp from generate_series(1, 1114111) cp where cp not between 55296 and 57343 and public._sign_name_ok('Ana ' || chr(cp) || 'Souza')`)).map((r) => r.cp));
    const ruim = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zs}\p{Zl}\p{Zp}\p{M}]/u; /* categorias que a lista de permissão recusa (Node) */
    const perigosos = []; let recusadosNovos = 0; let letras = 0;
    for (const cp of aceitos) { const ch = String.fromCodePoint(cp); if (cp !== 0x20 && ruim.test(ch)) perigosos.push('U+' + cp.toString(16).toUpperCase()); }
    for (let cp = 1; cp < 0x110000; cp++) { if (cp >= 0xd800 && cp <= 0xdfff) continue; const ch = String.fromCodePoint(cp); if (!aceitos.has(cp) && !ruim.test(ch) && !/[\u00AA\u00BA]/.test(ch)) recusadosNovos++; if (/\p{L}/u.test(ch) && aceitos.has(cp)) letras++; }
    res.lines.push(`  (medido) varredura de 1.112.064 pontos de código em ${((Date.now() - t0) / 1000).toFixed(0)} s: ${aceitos.size} aceitos; ${recusadosNovos} recusados que o Node (Unicode mais novo) considera atribuídos; ${letras} letras aceitas`);
    check('nenhum ponto de código de categoria Cc, Cf, Cs, Co, Cn, Zs, Zl, Zp ou de marca (M) é aceito (incl. tags U+E0020-E007F, não atribuídos e uso privado)', perigosos.length === 0, perigosos.slice(0, 12));
    for (const [rot, cp] of [['tag U+E0041', 0xe0041], ['tag U+E0001', 0xe0001], ['Cf U+0600', 0x600], ['Cf U+FFF9', 0xfff9], ['Cn U+0378', 0x378], ['Co U+E000', 0xe000], ['Co U+F8FF', 0xf8ff], ['marca U+0483', 0x483], ['marca U+20E3', 0x20e3], ['seletor U+E0100', 0xe0100], ['ordinal ª', 0xaa], ['ordinal º', 0xba], ['U+3164', 0x3164], ['U+2800', 0x2800]]) check(`${rot} recusado`, !aceitos.has(cp));
    for (const [rot, cp] of [['espaço comum', 0x20], ['apóstrofo', 0x27], ['hífen', 0x2d], ['ponto', 0x2e], ['é', 0xe9], ['ç', 0xe7], ['Á', 0xc1], ['ã', 0xe3], ['A', 0x41], ['dígito 3', 0x33], ['中', 0x4e2d], ['я', 0x44f]]) check(`${rot} aceito`, aceitos.has(cp));
    check('o conjunto aceito é grande o bastante (≥ 100 mil letras de todos os alfabetos pré-compostos)', letras >= 100000, letras);
    // nomes com o caractere no começo, no fim, e o mesmo resultado nas 3 portas para um caso do conjunto novo
    for (const [rot, ch] of [['tag U+E0041', String.fromCodePoint(0xe0041)], ['ordinal ª', 'ª']]) {
      const w = 950 + rot.length; await mk(D.q, w, { nome: 'Davi ' + ch + 'Sem Acesso', verif: 'email' }); await D.fake.loadUsers();
      const em = `onb${w}@teste.example`; const pc = (await D.rpc('sign_me', {}, em)).body.profile_complete; const od = await D.rpc('sign_onboarding_done', {}, em);
      await mk(D.q, w + 100, { nome: null, verif: 'email' }); await D.fake.loadUsers(); const sv = await D.rpc('sign_profile_save', { p: { name: 'Davi ' + ch + 'Sem Acesso', cpf: '' } }, `onb${w + 100}@teste.example`);
      check(`${rot} dentro do nome: profile_complete=false, sign_onboarding_done recusa e sign_profile_save recusa (invalid_name)`, pc === false && od.status === 400 && sv.status === 400 && /invalid_name/.test(sv.msg), [pc, od.status, sv.msg]);
    }
  }

  sec('Grants e segurança (DEPOIS)');
  {
    for (const f of ['_sign_name_ok(text)', '_sign_profile_apply(uuid,text,text,text)']) check(`${f}: nem anon, nem authenticated, nem public executam`, !(await priv(D, f, 'anon')) && !(await priv(D, f, 'authenticated')) && !(await pubGrant(D, f)));
    check('as duas funções têm search_path vazio; _sign_profile_apply é SECURITY DEFINER', (await D.q(`select count(*)::int n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_sign_name_ok','_sign_profile_apply') and p.proconfig @> array['search_path=""']`))[0].n === 2);
    const src = fs.readFileSync(MIG, 'utf8');
    const top = src.slice(0, 4000);
    check('cabeçalho: "O que NÃO reverte", "Como reverter", "NÃO APLICADA" e o locale registrado', /O que NÃO reverte/.test(top) && /Como reverter/.test(top) && /NÃO APLICADA/.test(top) && /C\.UTF-8/.test(top));
    check('a migração não altera dado (sem update, delete, insert, truncate fora de comentário e fora do corpo de _sign_profile_apply)', !/\b(truncate|delete from|update public\.(?!profiles))\b/i.test(src.replace(/--.*$/gm, '')));
    check('a migração não contém NENHUM caractere invisível/controle/combinante literal (só escapes \\uXXXX)', ![...src].some((ch) => /[\p{Cc}\p{Cf}\p{Zs}\p{Mn}]/u.test(ch) && ch !== ' ' && ch !== '\n'));
    check('a migração traz as faixas como escapes', /\\u2800/.test(src) && /\\u3164/.test(src) && /\\u0300-\\u036F/.test(src));
    const anon = await D.rpc('sign_profile_save', { p: { name: 'Ana Souza', cpf: '' } }); const lg = await D.rpc('_sign_name_ok', { p: 'Ana Souza' }, 'onb701@teste.example');
    check('anon não grava perfil (401); usuário logado não chama _sign_name_ok (403)', anon.status === 401 && lg.status === 403, [anon.status, lg.status]);
  }

  sec('Idempotência (2x) e reversão (banco MEIO = até 20261129120000)');
  {
    const rev = path.join(tmp, 'reversao-c2-12.sql');
    cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-c2-12.sh'), [DB_MEIO, rev], { encoding: 'utf8' });
    check('reversão gerada FORA do repositório com as 2 funções', (fs.readFileSync(rev, 'utf8').match(/CREATE OR REPLACE FUNCTION/g) || []).length === 2 && !rev.startsWith(ROOT));
    check('o gerador recusa gravar dentro do repositório', (() => { try { cp.execFileSync(path.join(ROOT, 'scripts/sign-local/gerar-reversao-c2-12.sh'), [DB_MEIO, path.join(ROOT, 'x-rev.sql')], { stdio: 'pipe' }); return false; } catch (x) { return x.status === 2; } })());
    const s0 = await snap(M);
    psqlFile(DB_MEIO, MIG); const s1 = await snap(M); psqlFile(DB_MEIO, MIG); const s2 = await snap(M);
    check('idem: 2ª aplicação sem erro; definições e ACLs de todas as funções idênticas', JSON.stringify(s1) === JSON.stringify(s2));
    const mudou = Object.keys(s1).filter((k) => !s0[k] || s0[k].d !== s1[k].d).sort();
    check('a migração muda só as 2 funções esperadas, sem criar nenhuma', JSON.stringify(mudou) === JSON.stringify(['_sign_name_ok(text)', '_sign_profile_apply(uuid,text,text,text)']) && Object.keys(s1).length === Object.keys(s0).length, mudou);
    check('ACLs não mudam', mudou.every((f) => s0[f].acl === s1[f].acl));
    await mk(M.q, 71, { nome: 'Ana ' + C(0x3164), verif: 'email' }); await M.fake.loadUsers();
    check('com a migração: "Ana"+U+3164 é recusado em sign_onboarding_done', (await M.rpc('sign_onboarding_done', {}, 'onb71@teste.example')).status === 400);
    psqlFile(DB_MEIO, rev); const s3 = await snap(M);
    check('rev: as 2 funções voltam à definição anterior (hash idêntico)', ['_sign_name_ok(text)', '_sign_profile_apply(uuid,text,text,text)'].every((f) => s3[f].d === s0[f].d));
    await mk(M.q, 72, { nome: 'Ana ' + C(0x3164), verif: 'email' }); await M.fake.loadUsers();
    check('rev: depois da reversão o comportamento antigo volta (aceita "Ana"+U+3164)', (await M.rpc('sign_onboarding_done', {}, 'onb72@teste.example')).status === 200);
    psqlFile(DB_MEIO, MIG);
    check('rev: reaplicar a migração depois da reversão volta ao mesmo estado', JSON.stringify(await snap(M)) === JSON.stringify(s1));
  }

  await Promise.all([A, D, M].map((x) => x.close()));
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
