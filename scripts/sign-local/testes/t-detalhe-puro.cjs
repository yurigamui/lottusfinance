// Seção 2.2, AC1: funções puras do Detalhe (lib/detalhe.js) em Node, sem navegador: situacaoDe, EVENTO/eventoDe, CPF mascarado, lista branca, acoes, tipoErro, bannerDe,
// paridade statusDe(get) = statusDe(list) = state do servidor, fmtDataHoraBR. Dados fictícios.
const { check, done } = require('./lib.cjs');
const path = require('path'), { pathToFileURL } = require('url');
const L = path.resolve(__dirname, '../../../apps/sign/js/lib/');
const { detFx, geraEnvs, CPF_CHEIO } = require('./fake-sign.cjs');
(async () => {
  const D = await import(pathToFileURL(path.join(L, 'detalhe.js')).href);
  const { fmtDataBR } = await import(pathToFileURL(path.join(L, 'fmt.js')).href);
  const { fmtDataHoraBR, fmtHoraBR } = D; /* C2-07: saíram de fmt.js (entrada) para lib/detalhe.js (lazy) */
  const { statusDe } = await import(pathToFileURL(path.join(L, 'status.js')).href);
  const ID = 'e0000000-0000-4000-8000-000000000001';

  // ---- situacaoDe: todos os ramos da RN6
  const S = (o) => ({ status: 'pending', ...o });
  const k = (s, env, st) => D.situacaoDe(s, env, st);
  const aberto = { sequential: false }, seq = { sequential: true };
  const casos = [
    ['recusou (precede assinou)', S({ status: 'declined' }), aberto, 'recusado', 'recusou', ''],
    ['assinou', S({ status: 'signed' }), aberto, 'aguardando', 'assinou', ''],
    ['assinou em envelope assinado', S({ status: 'signed' }), aberto, 'assinado', 'assinou', ''],
    ['pendente em cancelado', S(), aberto, 'cancelado', 'naoassinou', 'Envio cancelado.'],
    ['pendente em expirado', S({ viewed_at: 'x' }), aberto, 'expirado', 'naoassinou', 'Prazo vencido.'],
    ['pendente em recusado', S(), aberto, 'recusado', 'naoassinou', 'Envio encerrado por uma recusa.'],
    ['pendente em assinado (impossível): desconhecida', S(), aberto, 'assinado', 'desconhecida', ''],
    ['pendente com estado nulo: desconhecida', S(), aberto, null, 'desconhecida', ''],
    ['abriu', S({ viewed_at: '2026-12-01T10:00:00Z', notified_at: '2026-12-01T09:00:00Z' }), aberto, 'enviado', 'abriu', ''],
    ['abriu em aguardando', S({ viewed_at: '2026-12-01T10:00:00Z' }), aberto, 'aguardando', 'abriu', ''],
    ['convite enviado', S({ notified_at: '2026-12-01T09:00:00Z' }), aberto, 'enviado', 'convite', ''],
    ['sequencial sem notified_at: aguardando a vez', S(), seq, 'enviado', 'vez', ''],
    ['não sequencial sem notified_at: convite ainda não enviado', S(), aberto, 'enviado', 'naoenviado', ''],
    ['status desconhecido', { status: 'weird' }, aberto, 'enviado', 'desconhecida', ''],
    ['{}', {}, aberto, 'enviado', 'desconhecida', ''],
    ['null', null, aberto, 'enviado', 'desconhecida', ''],
    ['undefined', undefined, undefined, undefined, 'desconhecida', ''],
    ['string', 'x', aberto, 'enviado', 'desconhecida', ''],
  ];
  for (const [rot, s, env, st, esp, frase] of casos) { let r; try { r = k(s, env, st); } catch (e) { r = { lancou: String(e) }; } check(`AC1 situacaoDe: ${rot}`, r.k === esp && r.frase === frase, r); }
  const rotulos = { recusou: 'Recusou', assinou: 'Assinou', naoassinou: 'Não assinou', abriu: 'Abriu o documento', convite: 'Convite enviado', vez: 'Aguardando a vez', naoenviado: 'Convite ainda não enviado', desconhecida: 'Situação desconhecida' };
  const cls = { recusou: 'tag danger', assinou: 'tag success', naoassinou: 'tag muted', abriu: 'tag warning', convite: 'tag brand', vez: 'tag muted', naoenviado: 'tag muted', desconhecida: 'tag muted' };
  const ics = { recusou: 'x', assinou: 'check', naoassinou: 'circuloCortado', abriu: 'relogio', convite: 'enviar', vez: 'relogio', naoenviado: 'relogio', desconhecida: 'interrogacao' };
  check('AC1 SIT: rótulo, classe e ícone de cada situação conforme a spec', Object.keys(rotulos).every((x) => D.SIT[x].label === rotulos[x] && D.SIT[x].cls === cls[x] && D.SIT[x].icon === ics[x]), D.SIT);

  // ---- EVENTO: 9 tipos, desconhecido, com e sem nome
  const ev = (kind, signer) => ({ kind, at: '2026-12-01T10:00:00Z', signer: signer || '' });
  const tab = [
    ['created', 'Você criou o envio', 'Você criou o envio', 'documentos'],
    ['sent', 'Convite enviado a Ana', 'Convites enviados', 'enviar'],
    ['viewed', 'Ana abriu o documento', 'Um signatário abriu o documento', 'olho'],
    ['reminder_sent', 'Lembrete enviado a Ana', 'Lembrete enviado', 'relogio'],
    ['link_issued', 'Ana gerou um novo link de assinatura', 'Um signatário gerou um novo link de assinatura', 'olho'],
    ['cpf_mismatch', 'A tentativa de confirmação de Ana falhou', 'Uma tentativa de confirmação falhou', 'alerta'],
    ['signed', 'Ana assinou', 'Um signatário assinou', 'check'],
    ['declined', 'Ana recusou assinar', 'Um signatário recusou assinar', 'x'],
    ['cancelled', 'Envio cancelado', 'Envio cancelado', 'circuloCortado'],
    ['completed', 'Todos assinaram. Documento concluído', 'Todos assinaram. Documento concluído', 'check'],
  ];
  for (const [kd, com, sem, ic] of tab) { const a = D.eventoDe(ev(kd, 'Ana'), false), b = D.eventoDe(ev(kd), false); check(`AC1 EVENTO ${kd}: com nome, sem nome e ícone`, a.texto === com && b.texto === sem && a.icon === ic && b.icon === ic, [a, b]); }
  check('AC1 EVENTO cancelled com recusa: "Envio encerrado por uma recusa"', D.eventoDe(ev('cancelled'), true).texto === 'Envio encerrado por uma recusa');
  for (const x of [ev('novo_tipo'), ev(''), {}, null, undefined, ev('__proto__'), ev('constructor'), ev('toString'), ev(7)]) { const r = D.eventoDe(x, false); check(`AC1 EVENTO desconhecido (${JSON.stringify(x && x.kind)}): "Evento registrado" sem código cru`, r.texto === 'Evento registrado' && r.icon === 'interrogacao', r); }
  check('AC1 EVENTO: o código cru nunca aparece no texto', tab.every(([kd]) => !D.eventoDe(ev(kd, 'Ana'), false).texto.includes(kd) && !D.eventoDe(ev(kd), false).texto.includes('_')));

  // ---- CPF mascarado (RN8)
  check('AC1 CPF: aceita ***.444.777-**', D.cpfVisivel('***.444.777-**') === '***.444.777-**');
  for (const v of [CPF_CHEIO, '444.777.888-99', '', null, undefined, 12345678901, '***.444.777-**x', 'x***.444.777-**', '•••.444.777-••', '***.44.777-**']) check(`AC1 CPF: recusa ${JSON.stringify(v)}`, D.cpfVisivel(v) === '');

  // ---- lista branca (RN17)
  const raw = detFx('indevidos', ID);
  const env = D.lerEnvelope(raw);
  const json = JSON.stringify(env);
  check('AC1 lista branca: pdf_b64, cpf indevido, owner_*, state, ip/hash de evento não passam', !/JVBERi|44477788899|dona@exemplo|Dona Exemplo|"state"|203\.0\.113\.9|"hhhh/.test(json) && !('pdf_b64' in env) && env.events.every((e) => !('ip' in e) && !('hash' in e)), Object.keys(env));
  check('AC1 lista branca: signatário só leva os campos previstos', Object.keys(env.signers[0]).sort().join() === 'cpf,decline_reason,declined_at,email,hash,id,invite_block,invite_retry_at,ip,is_me,last_remind_at,name,notified_at,role,signed_at,status,user_agent,viewed_at', Object.keys(env.signers[0]));
  const servAntigo = D.lerEnvelope(detFx('servidorAntigo', ID));
  check('AC1 servidor antigo (11 dígitos): o CPF vira vazio já na leitura', servAntigo.signers.every((s) => s.cpf === '') && !JSON.stringify(servAntigo).includes('44477788899') && !JSON.stringify(servAntigo).includes('444.777.888'));
  for (const x of [null, undefined, 'x', 7, [], {}, { signers: 'x', events: 5 }, { signers: [null, 1, 'a'], events: [null, 3] }]) { let r; try { r = D.lerEnvelope(x); } catch (e) { r = null; } check(`AC1 lerEnvelope(${JSON.stringify(x)}) não lança e devolve listas`, !!r && Array.isArray(r.signers) && Array.isArray(r.events)); }

  // ---- paridade de status
  const AG = Date.now();
  const nomes = ['enviado', 'aguardando', 'assinado', 'recusado', 'cancelado', 'expirado', 'dez', 'sequencial', 'aberto', 'semSignatarios'];
  const lista = geraEnvs(12);
  const estadoServidor = { enviado: 'enviado', aguardando: 'aguardando', assinado: 'assinado', recusado: 'recusado', cancelado: 'cancelado', expirado: 'expirado', dez: 'recusado', sequencial: 'enviado', aberto: 'enviado', semSignatarios: 'enviado' };
  for (const n of nomes) { const g = detFx(n, ID); check(`AC1 paridade ${n}: statusDe(get) = state do servidor`, statusDe(g, AG) === estadoServidor[n] && g.state === estadoServidor[n], [statusDe(g, AG), g.state]); }
  check('AC1 paridade: statusDe(get lido pela lista branca) = statusDe(get cru)', nomes.every((n) => statusDe(D.lerEnvelope(detFx(n, ID)), AG) === statusDe(detFx(n, ID), AG)));
  const TIPOS = ['enviado', 'aguardando', 'assinado', 'recusado', 'expirado', 'cancelado'];
  check('AC1 paridade com a lista (grade da 2.1): o mesmo item lido por get e por list dá o mesmo status', lista.every((it, i) => statusDe(it, AG) === TIPOS[i % 6] && statusDe(D.lerEnvelope(it), AG) === TIPOS[i % 6]));
  const vencido = detFx('enviado', ID, { expires_at: new Date(AG - 3600e3).toISOString() });
  check('AC1 expiração por relógio local: aberto vencido = expirado (exceção declarada à paridade com state)', statusDe(vencido, AG) === 'expirado' && vencido.state === 'enviado');

  // ---- ações
  const ac = D.acoesDoEnvelope({}, 'enviado', Date.now());
  check('AC1 acoesDoEnvelope: 5 ids na ordem; sem signatários só "Cancelar envio" fica disponível (a 2.6 mudou a assinatura: env, estado, agora)', ac.map((a) => a.id).join() === 'lembrar,cancelar,copiar-link,baixar-original,baixar-final' && ac.filter((a) => a.disponivel).map((a) => a.id).join() === 'cancelar' && ac.every((a) => a.rotulo), ac);
  check('AC1 acoesDoEnvelope: rótulos exatos', ac.map((a) => a.rotulo).join('|') === 'Lembrar signatários|Cancelar envio|Copiar meu link|Baixar original|Baixar PDF assinado');
  for (const e of ['assinado', 'recusado', 'cancelado', 'expirado', null]) check(`AC1 acoesDoEnvelope(${e}): todas indisponíveis, com motivo`, D.acoesDoEnvelope({}, e, Date.now()).every((a) => a.disponivel === false && a.motivo));

  // ---- progresso, tipoErro, bannerDe
  check('AC1 progresso: k de n', D.progresso([{ status: 'signed' }, { status: 'pending' }]) === '1 de 2 assinaram' && D.progresso([{ status: 'signed' }]) === '1 de 1 assinou' && D.progresso([{ status: 'pending' }]) === '0 de 1 assinou' && D.progresso([]) === 'Sem signatários' && D.progresso(null) === 'Sem signatários');
  const te = (o) => D.tipoErro(Object.assign(new Error(o.message || ''), o));
  const errs = [['not_found', { message: 'not_found', status: 400 }, 'naoencontrado'], ['401', { message: 'JWT expired', status: 401 }, 'sessao'], ['not_authenticated', { message: 'not_authenticated', status: 400 }, 'sessao'],
    ['aal2', { message: 'x', code: 'aal2_required', status: 400 }, 'mfa'], ['email', { message: 'x', code: 'email_not_confirmed', status: 400 }, 'naoconfirmado'], ['403', { message: 'permission denied', code: '42501', status: 403 }, 'negado'],
    ['42501 sem status', { message: 'permission denied', code: '42501' }, 'negado'], ['429', { message: 'Too Many Requests', status: 429 }, 'limite'], ['500', { message: 'boom', status: 500 }, 'geral'], ['rede', { message: 'network', name: 'AuthRetryableFetchError', status: 0 }, 'rede'],
    ['resposta_invalida', { message: 'resposta_invalida', code: 'resposta_invalida', status: 200 }, 'geral']];
  for (const [rot, o, esp] of errs) check(`AC1 tipoErro ${rot} = ${esp}`, te(o) === esp, te(o));
  const b = (st, e) => D.bannerDe(st, D.lerEnvelope(e), fmtDataBR);
  const dd = (v) => fmtDataBR(v);
  const rec = detFx('recusado', ID);
  check('AC1 bannerDe recusado com nome e data', b('recusado', rec).kind === 'danger' && b('recusado', rec).texto === `Bruno Exemplo Silva recusou assinar em ${dd(rec.signers[1].declined_at)}. O envio foi encerrado e ninguém mais pode assinar.`, b('recusado', rec));
  const recSemData = { ...rec, declined_at: null, signers: [rec.signers[0], { ...rec.signers[1], declined_at: null, name: '' }] };
  check('AC1 bannerDe recusado sem data e sem nome', b('recusado', recSemData).texto === 'Um signatário recusou assinar. O envio foi encerrado e ninguém mais pode assinar.', b('recusado', recSemData));
  const can = detFx('cancelado', ID);
  check('AC1 bannerDe cancelado (info) com e sem data', b('cancelado', can).kind === 'info' && b('cancelado', can).texto === `Este envio foi cancelado em ${dd(can.cancelled_at)}. Ninguém mais pode assinar.` && b('cancelado', { ...can, cancelled_at: null }).texto === 'Este envio foi cancelado. Ninguém mais pode assinar.');
  const exp = detFx('expirado', ID);
  check('AC1 bannerDe expirado (info)', b('expirado', exp).kind === 'info' && b('expirado', exp).texto === `O prazo terminou em ${dd(exp.expires_at)}. Ninguém mais pode assinar este envio.`);
  const ass = detFx('assinado', ID);
  check('AC1 bannerDe assinado (success) com e sem data', b('assinado', ass).kind === 'success' && b('assinado', ass).texto === `Todos assinaram. O envio foi concluído em ${dd(ass.completed_at)}.` && b('assinado', { ...ass, completed_at: null }).texto === 'Todos assinaram. O envio foi concluído.');
  check('AC1 bannerDe enviado e aguardando: sem banner; desconhecido: info', b('enviado', rec) === null && b('aguardando', rec) === null && b(null, rec).kind === 'info' && b(null, rec).texto === 'Não foi possível identificar a situação deste envio.');
  check('AC1 bannerDe nunca diz "links deixaram de funcionar" nem "entregue"', ['recusado', 'cancelado', 'expirado', 'assinado', null].every((s) => !/link|entregue|recebido/i.test(b(s, rec).texto)));

  // ---- datas
  check('AC1 fmtDataHoraBR: dd/mm/aaaa HH:mm em America/Sao_Paulo', fmtDataHoraBR('2026-12-01T15:30:00Z') === '01/12/2026 12:30' && fmtDataHoraBR('2026-12-01T02:05:00Z') === '30/11/2026 23:05', [fmtDataHoraBR('2026-12-01T15:30:00Z'), fmtDataHoraBR('2026-12-01T02:05:00Z')]);
  check('AC1 fmtDataHoraBR: ausente e inválida viram "—"', ['', null, undefined, 'lixo', 5, {}].every((v) => fmtDataHoraBR(v) === '—'));
  check('AC1 fmtHoraBR: HH:mm', fmtHoraBR(Date.parse('2026-12-01T15:30:00Z')) === '12:30' && fmtHoraBR(NaN) === '—');
  // ---- ciclo 3 (N-01): o convite que não saiu
  {
    const NOW = Date.parse('2026-12-03T15:00:00Z');
    const mk = (sg, extra) => ({ sequential: true, signers: sg, ...extra });
    const ass = (n) => ({ id: 'a' + n, name: 'Pessoa ' + n, email: `p${n}@exemplo.com.br`, status: 'signed', notified_at: '2026-12-03T10:00:00Z' });
    const pend = (n, o) => ({ id: 'a' + n, name: 'Pessoa ' + n, email: `p${n}@exemplo.com.br`, status: 'pending', notified_at: '', last_remind_at: '', invite_block: '', invite_retry_at: '', is_me: false, ...o });
    const e1 = mk([ass(1), pend(2, { invite_block: 'dest', invite_retry_at: '2026-12-04T10:00:00Z' })]);
    check('N-01 situacaoDe: sequencial, anterior assinou e sem convite = "Convite ainda não enviado" (NUNCA "Aguardando a vez")', D.situacaoDe(e1.signers[1], e1, 'enviado').k === 'naoenviado', D.situacaoDe(e1.signers[1], e1, 'enviado').k);
    const e2 = mk([pend(1, { notified_at: '2026-12-03T10:00:00Z' }), pend(2)]);
    check('N-01 situacaoDe: sequencial, anterior ainda pendente e sem convite = "Aguardando a vez" (a vez é de outro)', D.situacaoDe(e2.signers[1], e2, 'enviado').k === 'vez');
    check('N-01 situacaoDe: sem a referência na lista (cópia) cai no comportamento antigo (vez) em sequencial', D.situacaoDe({ ...e2.signers[1] }, e2, 'enviado').k === 'vez');
    check('N-01 aVez: sem ordem sempre; sequencial só depois de todos os anteriores assinarem', D.aVez({ sequential: false, signers: [pend(1), pend(2)] }, 1) === true && D.aVez(e1, 1) === true && D.aVez(e2, 1) === false);
    const l1 = D.lembreteDe(e1, 'enviado', 1, NOW);
    check('N-01 lembreteDe: convite pendente na vez, teto ainda vale: mostra, é convite, indisponível até invite_retry_at', l1.mostra && l1.convite === true && l1.disponivel === false && l1.proximo === Date.parse('2026-12-04T10:00:00Z'), l1);
    const l2 = D.lembreteDe(e1, 'enviado', 1, Date.parse('2026-12-06T15:00:00Z'));
    check('N-01 lembreteDe: 72 h depois (invite_retry_at passou): convite disponível', l2.mostra && l2.convite === true && l2.disponivel === true && l2.proximo === 0, l2);
    const l3 = D.lembreteDe(mk([ass(1), pend(2)]), 'enviado', 1, NOW);
    check('N-01 lembreteDe: convite pendente sem bloqueio conhecido: disponível', l3.convite === true && l3.disponivel === true);
    check('N-01 lembreteDe: fora da vez, sem convite: sem botão; é você (is_me): sem botão (usa Copiar meu link); envio fechado: sem botão', D.lembreteDe(e2, 'enviado', 1, NOW).mostra === false && D.lembreteDe(mk([ass(1), pend(2, { is_me: true })]), 'enviado', 1, NOW).mostra === false && D.lembreteDe(e1, 'cancelado', 1, NOW).mostra === false);
    check('N-01 lembreteDe: com convite enviado nada muda (lembrete normal, não é convite)', (() => { const r = D.lembreteDe(mk([pend(1, { notified_at: '2026-12-03T10:00:00Z' })]), 'enviado', 0, NOW); return r.mostra && r.convite === undefined && r.disponivel; })());
    const ac = D.acoesDoEnvelope(e1, 'enviado', NOW).find((a) => a.id === 'lembrar');
    check('N-01 acoes: o convite pendente NÃO entra no lote "Lembrar signatários" (tem botão próprio)', ac.disponivel === false && ac.alvos.length === 0);
    const t1 = D.textoConvite(e1.signers[1], e1, NOW);
    check('N-01 textoConvite: nome, "ainda não foi enviado", a vez, motivo do teto traduzido (sem número) e quando tentar de novo', t1.startsWith('O convite para Pessoa 2 ainda não foi enviado.') && /Já é a vez/.test(t1) && /Esta pessoa já recebeu muitos e-mails seus hoje\./.test(t1) && /Você poderá tentar de novo amanhã às /.test(t1) && !/\d{2,}/.test(t1.replace(/\d{2}:\d{2}/, '')), t1);
    const t2 = D.textoConvite(pend(3, { invite_block: 'owner', invite_retry_at: '2026-12-03T20:30:00Z' }), mk([ass(1), ass(2), pend(3)]), NOW);
    check('N-01 textoConvite: limite do dono, "hoje às"', /Você atingiu o limite de e-mails enviados por hoje\./.test(t2) && /hoje às 17:30/.test(t2), t2);
    check('N-01 textoConvite: depois de liberar não repete o motivo como impeditivo', /Já é possível tentar de novo\./.test(D.textoConvite(e1.signers[1], e1, Date.parse('2026-12-06T15:00:00Z'))) && !/ainda não foi enviado\.[^]*poderá tentar/.test(D.textoConvite(e1.signers[1], e1, Date.parse('2026-12-06T15:00:00Z'))));
    check('N-01 textoConvite: sem bloqueio nem ordem, só o fato; sem nome usa o e-mail; nunca lança', D.textoConvite(pend(4, { name: '' }), { sequential: false, signers: [] }, NOW) === 'O convite para p4@exemplo.com.br ainda não foi enviado.' && D.textoConvite(null, null, NOW).startsWith('O convite para esta pessoa'));
    const le = D.lerEnvelope({ id: 'x', signers: [{ id: 's', invite_block: 'dest', invite_retry_at: '2026-12-04T10:00:00Z' }, { id: 't', invite_block: 'outro' }, { id: 'u' }] });
    check('N-01 lerEnvelope: invite_block só aceita dest e owner; o resto vira vazio', le.signers[0].invite_block === 'dest' && le.signers[0].invite_retry_at === '2026-12-04T10:00:00Z' && le.signers[1].invite_block === '' && le.signers[2].invite_block === '' && le.signers[2].invite_retry_at === '');
    const ed = D.eventoDe({ kind: 'invite_deferred', signer: 'Pessoa 2', at: '2026-12-03T10:00:00Z' }, false);
    check('N-01 eventoDe invite_deferred: texto próprio e ícone de alerta; sem nome, texto genérico; nunca o código cru', ed.texto === 'O convite para Pessoa 2 não pôde ser enviado agora' && ed.icon === 'alerta' && D.eventoDe({ kind: 'invite_deferred', signer: '' }, false).texto === 'Um convite não pôde ser enviado agora');
  }

  done();
})();
