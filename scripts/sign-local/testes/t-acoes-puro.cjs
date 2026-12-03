// Seção 2.6, AC1 a AC5: funções puras das ações (lib/detalhe.js: acoesDoEnvelope, lembreteDe, quandoBR; lib/detalhe-acoes.js: tipoErroAcao, MSG_ACAO, tokenOk, linkDe, conflitoMsg) em Node, sem navegador.
// Dados fictícios. Uso: node t-acoes-puro.cjs
const { check, done } = require('./lib.cjs');
const path = require('path'), { pathToFileURL } = require('url');
const L = path.resolve(__dirname, '../../../apps/sign/js/lib/');
(async () => {
  const D = await import(pathToFileURL(path.join(L, 'detalhe.js')).href);
  const A = await import(pathToFileURL(path.join(L, 'detalhe-acoes.js')).href);
  const T0 = Date.parse('2026-12-03T15:00:00Z'); /* 12:00 em Brasília */
  const iso = (min) => new Date(T0 + min * 60000).toISOString();
  const P = (o) => ({ id: 'x' + Math.random(), name: 'Pessoa Exemplo', email: 'p@exemplo.com.br', status: 'pending', notified_at: iso(-300), last_remind_at: '', is_me: false, ...o });
  const env = (signers, o) => ({ sequential: false, signers, ...o });
  const by = (l, id) => l.find((a) => a.id === id);

  // ---- AC1 tabela
  const ID = ['lembrar', 'cancelar', 'copiar-link', 'baixar-original', 'baixar-final'];
  const caso = (rot, e, st, fn) => { const l = D.acoesDoEnvelope(e, st, T0); check(`AC1 ${rot}: 5 ids na ordem`, l.map((a) => a.id).join() === ID.join(), l.map((a) => a.id)); fn(l); };
  caso('enviado, 2 elegíveis', env([P(), P()]), 'enviado', (l) => {
    check('AC1 lembrar disponível com alvos [0,1], sem motivo; cancelar disponível; copiar invisível', by(l, 'lembrar').disponivel && by(l, 'lembrar').alvos.join() === '0,1' && by(l, 'lembrar').motivo === '' && by(l, 'cancelar').disponivel && !by(l, 'copiar-link').visivel, l);
    check('AC1 downloads: visíveis, indisponíveis, "Disponível em breve."', ['baixar-original', 'baixar-final'].every((i) => by(l, i).visivel && !by(l, i).disponivel && by(l, i).motivo === 'Disponível em breve.'));
  });
  caso('aguardando com um assinado e um pendente', env([P({ status: 'signed' }), P()]), 'aguardando', (l) => check('AC1 alvos só o pendente', by(l, 'lembrar').alvos.join() === '1' && by(l, 'cancelar').disponivel));
  caso('nenhum signatário', env([]), 'enviado', (l) => check('AC1 lembrar: "Não há signatários aguardando assinatura que já tenham recebido o convite."', !by(l, 'lembrar').disponivel && by(l, 'lembrar').motivo === 'Não há signatários aguardando assinatura que já tenham recebido o convite.'));
  caso('só não notificados (sequencial)', env([P({ notified_at: '' }), P({ notified_at: '' })], { sequential: true }), 'enviado', (l) => check('AC1 sequencial sem notified_at: semPendentes, sem alvos', !by(l, 'lembrar').disponivel && by(l, 'lembrar').motivo.startsWith('Não há signatários') && !by(l, 'lembrar').alvos.length));
  caso('todos em intervalo (1 h e 3 h atrás)', env([P({ last_remind_at: iso(-60) }), P({ last_remind_at: iso(-180) })]), 'enviado', (l) => {
    check('AC1 intervalo: motivo com o MENOR proximo (o lembrete de 3 h atrás libera em +3 h = 15:00 de hoje) e proximo em ms', by(l, 'lembrar').motivo === 'Poderá lembrar de novo hoje às 15:00.' && by(l, 'lembrar').proximo === T0 + 3 * 3600e3 && !by(l, 'lembrar').disponivel, by(l, 'lembrar'));
  });
  caso('um elegível e um em intervalo', env([P({ last_remind_at: iso(-60) }), P()]), 'enviado', (l) => check('AC1 alvos só o elegível (índice 1); lembrar disponível', by(l, 'lembrar').alvos.join() === '1' && by(l, 'lembrar').disponivel));
  caso('dono é signatário pendente (não sequencial)', env([P({ is_me: true }), P()]), 'enviado', (l) => check('AC1 is_me fora de "alvos"; copiar visível e disponível', by(l, 'lembrar').alvos.join() === '1' && by(l, 'copiar-link').visivel && by(l, 'copiar-link').disponivel));
  caso('só o dono pendente', env([P({ is_me: true })]), 'enviado', (l) => check('AC1 só is_me: lembrar indisponível (semPendentes); copiar disponível', !by(l, 'lembrar').disponivel && by(l, 'copiar-link').disponivel));
  caso('sequencial, dono em 2º e o 1º não assinou', env([P(), P({ is_me: true })], { sequential: true }), 'enviado', (l) => check('AC1 copiar: "Ainda não é a sua vez."', by(l, 'copiar-link').visivel && !by(l, 'copiar-link').disponivel && by(l, 'copiar-link').motivo === 'Ainda não é a sua vez.'));
  caso('sequencial, dono em 2º e o 1º assinou', env([P({ status: 'signed' }), P({ is_me: true })], { sequential: true }), 'aguardando', (l) => check('AC1 copiar disponível na vez', by(l, 'copiar-link').disponivel));
  caso('sequencial, dono é o último e há dois antes', env([P({ status: 'signed' }), P({ status: 'signed' }), P({ is_me: true })], { sequential: true }), 'aguardando', (l) => check('AC1 copiar disponível', by(l, 'copiar-link').disponivel));
  caso('dono já assinou', env([P({ status: 'signed', is_me: true }), P()]), 'aguardando', (l) => check('AC1 copiar: "Você já assinou."', by(l, 'copiar-link').motivo === 'Você já assinou.' && !by(l, 'copiar-link').disponivel));
  caso('dono recusou', env([P({ status: 'declined', is_me: true }), P()]), 'recusado', (l) => check('AC1 em envelope recusado: copiar leva o motivo do estado', by(l, 'copiar-link').motivo === 'Envio encerrado por uma recusa.'));
  caso('dono recusou (estado ainda aberto, caso de borda)', env([P({ status: 'declined', is_me: true }), P()]), 'enviado', (l) => check('AC1 copiar: "Você recusou este envio."', by(l, 'copiar-link').motivo === 'Você recusou este envio.'));
  const motivos = { cancelado: 'Envio cancelado.', assinado: 'Todos já assinaram.', recusado: 'Envio encerrado por uma recusa.', expirado: 'Prazo vencido.' };
  for (const st of [...Object.keys(motivos), null, 'status-x']) caso(`estado ${st}`, env([P(), P({ is_me: true })]), st, (l) => {
    const m = motivos[st] || 'Não foi possível identificar a situação deste envio.';
    check(`AC1 ${st}: lembrar, cancelar e copiar indisponíveis com o motivo exato "${m}"`, ['lembrar', 'cancelar', 'copiar-link'].every((i) => !by(l, i).disponivel && by(l, i).motivo === m), l.map((a) => a.motivo));
  });
  // nunca lança
  let lancou = null;
  for (const [e, st] of [[{}, 'enviado'], [undefined, 'enviado'], [null, null], [{ signers: 'x' }, 'enviado'], [{ signers: [null, 1, 'a'] }, 'enviado'], [env([P({ last_remind_at: 'lixo' })]), 'enviado'], [env([P({ last_remind_at: iso(600) })]), 'enviado'], [env([P({ last_remind_at: 7 })]), 'aguardando']]) { try { const l = D.acoesDoEnvelope(e, st, T0); if (!Array.isArray(l) || l.length !== 5) lancou = 'forma'; } catch (x) { lancou = String(x); } }
  check('AC1 nunca lança com {}, undefined, null, signers inválido, last_remind_at inválido ou futuro', lancou === null, lancou);
  const inv = D.acoesDoEnvelope(env([P({ last_remind_at: 'lixo' })]), 'enviado', T0);
  check('AC1 last_remind_at inválido conta como ausente (elegível)', by(inv, 'lembrar').disponivel);
  const fut = D.acoesDoEnvelope(env([P({ last_remind_at: iso(600) })]), 'enviado', T0);
  check('AC1 last_remind_at no futuro: em intervalo, sem lançar e sem "Invalid Date"', !by(fut, 'lembrar').disponivel && !/Invalid|NaN|undefined|null/.test(by(fut, 'lembrar').motivo), by(fut, 'lembrar').motivo);

  // ---- AC2 limite das 6 h
  check('AC2 INTERVALO_LEMBRETE_H = 6 (único lugar)', D.INTERVALO_LEMBRETE_H === 6);
  const em = (ms) => D.acoesDoEnvelope(env([P({ last_remind_at: new Date(T0 - ms).toISOString() })]), 'enviado', T0);
  const h6 = 6 * 3600e3;
  check('AC2 há 5h59m59s: não elegível, com proximo = último + 6 h', !by(em(h6 - 1000), 'lembrar').disponivel && by(em(h6 - 1000), 'lembrar').proximo === T0 + 1000);
  check('AC2 há 6h00m00s: elegível', by(em(h6), 'lembrar').disponivel);
  check('AC2 há 6h00m01s: elegível; ausente: elegível', by(em(h6 + 1000), 'lembrar').disponivel && by(D.acoesDoEnvelope(env([P()]), 'enviado', T0), 'lembrar').disponivel);

  // ---- AC3 quandoBR
  const q = (t, a) => D.quandoBR(Date.parse(t), Date.parse(a));
  check('AC3 hoje às HH:mm', q('2026-12-03T20:30:00Z', '2026-12-03T15:00:00Z') === 'hoje às 17:30', q('2026-12-03T20:30:00Z', '2026-12-03T15:00:00Z'));
  check('AC3 amanhã às HH:mm', q('2026-12-04T10:00:00Z', '2026-12-03T15:00:00Z') === 'amanhã às 07:00');
  check('AC3 outro dia: "em dd/mm/aaaa às HH:mm"', q('2026-12-10T13:05:00Z', '2026-12-03T15:00:00Z') === 'em 10/12/2026 às 10:05');
  check('AC3 virada de ano: 31/12 23:00 (Brasília) + 6 h = "amanhã às 05:00"', q('2027-01-01T08:00:00Z', '2027-01-01T02:00:00Z') === 'amanhã às 05:00', q('2027-01-01T08:00:00Z', '2027-01-01T02:00:00Z'));
  check('AC3 virada de ano: 3 dias depois = "em 03/01/2027 às ..."', q('2027-01-03T13:00:00Z', '2026-12-31T02:00:00Z') === 'em 03/01/2027 às 10:00');
  check('AC3 29/02/2028 (ano bissexto) e 28/02 amanhã', q('2028-02-29T15:00:00Z', '2028-02-28T15:00:00Z') === 'amanhã às 12:00' && q('2028-03-01T15:00:00Z', '2028-02-29T15:00:00Z') === 'amanhã às 12:00' && q('2028-02-29T15:00:00Z', '2028-02-20T15:00:00Z') === 'em 29/02/2028 às 12:00');
  check('AC3 fuso America/Sao_Paulo: 02:00 UTC do dia 4 ainda é o dia 3 em Brasília', q('2026-12-04T02:00:00Z', '2026-12-03T15:00:00Z') === 'hoje às 23:00');
  check('AC3 inválido vira "" (nunca "Invalid Date")', [NaN, 'x', undefined, null].every((v) => D.quandoBR(v, T0) === '' || !/Invalid|NaN/.test(D.quandoBR(v, T0))) && D.quandoBR(NaN, T0) === '' && D.quandoBR(T0, NaN) === '');

  // ---- AC4 tipoErroAcao
  const E = (msg, o) => Object.assign(new Error(msg), o || {});
  const tab = [
    [E('not_found'), 'naoencontrado'], [E('not_open'), 'naoaberto'], [E('too_soon'), 'intervalo'], [E('not_your_turn'), 'vez'],
    [E('aal2_required', { code: 'aal2_required' }), 'mfa'], [E('email_not_confirmed', { code: 'email_not_confirmed' }), 'naoconfirmado'], [E('not_authenticated'), 'sessao'],
    [E('JWT expired', { status: 401 }), 'sessao'], [E('x', { status: 403 }), 'negado'], [E('permission denied', { code: '42501', status: 403 }), 'negado'], [E('x', { status: 429 }), 'limite'],
    [E('boom', { status: 500 }), 'indeterminado'], [E('boom', { status: 503 }), 'indeterminado'], [E('network', { name: 'AuthRetryableFetchError', status: 0 }), 'rede'], [E('The user aborted a request.', { name: 'AbortError' }), 'rede'],
    [E('resposta_invalida', { code: 'resposta_invalida', status: 200 }), 'resposta'], [E('algo estranho', { status: 400 }), 'geral'], [null, 'geral'], [undefined, 'geral'], ['texto', 'geral'], [{}, 'geral'],
    [E('not_found', { status: 401 }), 'naoencontrado'],
  ];
  for (const [e, esp] of tab) check(`AC4 tipoErroAcao(${e && e.message ? e.message + (e.status ? '/' + e.status : '') : String(e)}) = ${esp}`, A.tipoErroAcao(e) === esp, A.tipoErroAcao(e));
  const ee = (msg, detail) => Object.assign(new Error(msg), { status: 400, code: 'P0001', detail });
  check('C2 M-2 tipoErroAcao: email_limit com detail owner = emailDono; dest ou sem detail = emailDest', A.tipoErroAcao(ee('email_limit', 'owner')) === 'emailDono' && A.tipoErroAcao(ee('email_limit', 'dest')) === 'emailDest' && A.tipoErroAcao(ee('email_limit')) === 'emailDest');
  check('C2 M-2 cada tipo tem texto próprio em MSG_ACAO e motivo curto em CURTO, sem o código cru', ['emailDest', 'emailDono'].every((k) => typeof A.MSG_ACAO[k] === 'string' && A.MSG_ACAO[k].length > 20 && !/email_limit/.test(A.MSG_ACAO[k]) && typeof A.CURTO[k] === 'string'));
  check('C2 A-09 o texto do prazo é montado de INTERVALO_LEMBRETE_H (único lugar): troca na constante = troca no texto', A.TXT.prazo1.includes(`depois de ${D.INTERVALO_LEMBRETE_H} horas`) && A.TXT.prazoN.includes(`depois de ${D.INTERVALO_LEMBRETE_H} horas`) && /const INTERVALO_LEMBRETE_H = \d+;/.test(require('fs').readFileSync(path.join(L, 'detalhe.js'), 'utf8')) && !/\b6 horas\b/.test(require('fs').readFileSync(path.join(L, 'detalhe-acoes.js'), 'utf8')));
  const folhas = (o) => Object.values(o).flatMap((v) => (typeof v === 'string' ? [v] : folhas(v)));
  const todos = folhas(A.MSG_ACAO).concat(folhas(A.CURTO), folhas(D.MOTIVO), Object.values(D.AVISO));
  check('AC4 nenhum código cru nem inglês em MSG_ACAO, CURTO, MOTIVO e AVISO', todos.every((t) => !/\b(too_soon|not_open|not_your_turn|aal2_required|not_found|not_authenticated|email_not_confirmed|null|undefined|NaN|Invalid)\b|\[preencher\]|\[object/.test(t)), todos.filter((t) => /_/.test(t)));
  check('AC4 todo texto tem pontuação final (frase completa)', folhas(A.MSG_ACAO).every((t) => /[.:]$/.test(t)));
  check('AC4 conflitoMsg: cancelar em cada estado, lembrar e copiar', A.conflitoMsg('cancelar', 'cancelado') === 'Este envio já estava cancelado.' && A.conflitoMsg('cancelar', 'assinado') === 'Este envio já foi concluído: todos assinaram. Não dá para cancelar.' && A.conflitoMsg('cancelar', 'recusado') === 'Este envio já foi encerrado por uma recusa.' && A.conflitoMsg('cancelar', 'expirado') === 'O prazo deste envio já terminou.' && A.conflitoMsg('lembrar', 'cancelado', 'Ana') === 'Este envio já não está aberto, então esta ação não está mais disponível.' && A.conflitoMsg('lembrar', 'enviado', 'Ana') === 'Ana já respondeu a este envio.' && A.conflitoMsg('copiar', 'aguardando', 'signed') === 'Você já assinou.');

  // ---- ciclo 3: erros novos do lembrete (N-3) e textos do convite
  check('C3 tipoErroAcao: account_suspended = suspensa; identity_required = identidade', A.tipoErroAcao(new Error('account_suspended')) === 'suspensa' && A.tipoErroAcao(new Error('identity_required')) === 'identidade');
  check('C3 MSG_ACAO suspensa e identidade: texto próprio, sem código cru, sem número', /suspensa/.test(A.MSG_ACAO.suspensa) && /verifique/.test(A.MSG_ACAO.identidade) && ![A.MSG_ACAO.suspensa, A.MSG_ACAO.identidade].some((t) => /_|\d/.test(t)));
  check('C3 CURTO (lote) cobre suspensa e identidade', !!A.CURTO.suspensa && !!A.CURTO.identidade);
  check('C3 TXT do convite: título com o nome, e-mail no corpo, prazo montado de INTERVALO_LEMBRETE_H (6)', A.TXT.tConvite1('Ana') === 'Enviar o convite a Ana?' && A.TXT.corpoConvite('a@b.c').includes('a@b.c') && /6 horas/.test(A.TXT.prazoConvite) && A.TXT.reenviar === 'Reenviar convite');

  // ---- AC5 token e link
  const hex = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
  check('AC5 aceita env_ + 64 hex minúsculo', A.tokenOk('env_' + hex) === true);
  for (const [rot, v] of [['maiúsculas', 'env_' + hex.toUpperCase()], ['63 caracteres', 'env_' + hex.slice(1)], ['65 caracteres', 'env_' + hex + 'a'], ['sem prefixo', hex], ['prefixo errado', 'tok_' + hex], ['número', 123], ['null', null], ['objeto', { token: 'env_' + hex }], ['array', ['env_' + hex]], ['vazio', ''], ['espaço no fim', 'env_' + hex + ' '], ['quebra de linha', 'env_' + hex + '\n'], ['não hex', 'env_' + 'g'.repeat(64)], ['undefined', undefined]]) check(`AC5 recusa ${rot}`, A.tokenOk(v) === false);
  check('AC5 linkDe: <origem>/assinar.html?t=<token>; token inválido = "" (nada é copiado)', A.linkDe('https://sign.exemplo.test', 'env_' + hex) === 'https://sign.exemplo.test/assinar.html?t=env_' + hex && A.linkDe('https://x', 'lixo') === '' && A.linkDe('https://x', null) === '');
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
