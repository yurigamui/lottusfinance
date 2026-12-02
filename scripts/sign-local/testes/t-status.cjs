// Seção 2.1, AC1: statusDe (função pura) em Node, sem navegador. Também confere o mapa STATUS e o fmtDataBR/fmtMilhar.
const { check, done } = require('./lib.cjs');
const path = require('path'), { pathToFileURL } = require('url');
const L = path.resolve(__dirname, '../../../apps/sign/js/lib/');
(async () => {
  const { statusDe } = await import(pathToFileURL(path.join(L, 'status.js')).href);
  const { STATUS } = await import(pathToFileURL(path.join(L, 'ui.js')).href);
  const { fmtDataBR, fmtMilhar } = await import(pathToFileURL(path.join(L, 'fmt.js')).href);
  const AG = Date.parse('2026-12-01T12:00:00Z');
  const fut = '2026-12-10T00:00:00Z', pas = '2026-11-20T00:00:00Z';
  const sg = (...st) => st.map((s) => ({ status: s }));
  const casos = [
    ['aberto sem assinatura', { status: 'open', expires_at: fut, signers: sg('pending', 'pending') }, 'enviado'],
    ['aberto com 1 de 3', { status: 'open', expires_at: fut, signers: sg('signed', 'pending', 'pending') }, 'aguardando'],
    ['status expired', { status: 'expired', expires_at: pas, signers: sg('pending') }, 'expirado'],
    ['aberto com validade vencida', { status: 'open', expires_at: pas, signers: sg('pending') }, 'expirado'],
    ['aberto vencido mesmo com 1 assinatura', { status: 'open', expires_at: pas, signers: sg('signed', 'pending') }, 'expirado'],
    ['cancelled sem recusa', { status: 'cancelled', signers: sg('pending') }, 'cancelado'],
    ['cancelled com declined', { status: 'cancelled', signers: sg('declined', 'pending') }, 'recusado'],
    ['open com declined (inconsistente)', { status: 'open', expires_at: fut, signers: sg('declined') }, 'recusado'],
    ['completed', { status: 'completed', expires_at: fut, signers: sg('signed') }, 'assinado'],
    ['completed com validade vencida', { status: 'completed', expires_at: pas, signers: sg('signed') }, 'assinado'],
    ['expires_at igual a agora não expira', { status: 'open', expires_at: new Date(AG).toISOString(), signers: sg('pending') }, 'enviado'],
    ['1 ms depois de agora não expira; 1 ms antes expira', null, null],
    ['expires_at inválido', { status: 'open', expires_at: 'lixo', signers: sg('pending') }, 'enviado'],
    ['expires_at nulo', { status: 'open', expires_at: null, signers: sg('pending') }, 'enviado'],
    ['expires_at ausente', { status: 'open', signers: [] }, 'enviado'],
    ['status desconhecido', { status: 'weird', signers: [] }, null],
    ['status ausente', { signers: [] }, null],
    ['null', null, null], ['undefined', undefined, null], ['{}', {}, null], ['string', 'open', null], ['array', [], null],
    ['signers ausente', { status: 'open', expires_at: fut }, null],
    ['signers não é lista', { status: 'open', signers: 'x' }, null],
    ['signers com null dentro', { status: 'open', expires_at: fut, signers: [null, 1, { status: 'signed' }] }, 'aguardando'],
  ];
  for (const [rot, env, esp] of casos) {
    if (env === null && esp === null && rot.startsWith('1 ms')) {
      check('expires_at 1 ms depois de agora não expira', statusDe({ status: 'open', expires_at: new Date(AG + 1).toISOString(), signers: [] }, AG) === 'enviado');
      check('expires_at 1 ms antes de agora expira', statusDe({ status: 'open', expires_at: new Date(AG - 1).toISOString(), signers: [] }, AG) === 'expirado');
      continue;
    }
    let r, lancou = false; try { r = statusDe(env, AG); } catch (e) { lancou = true; }
    check(`AC1 ${rot} -> ${esp}`, !lancou && r === esp, r);
  }
  check('agora inválido (NaN) não expira e não lança', statusDe({ status: 'open', expires_at: pas, signers: [] }, NaN) === 'enviado');
  check('sem agora usa o relógio (validade longe do futuro -> enviado)', statusDe({ status: 'open', expires_at: '2999-01-01T00:00:00Z', signers: [] }) === 'enviado');
  const ent = Object.getOwnPropertyDescriptor({ get status() { throw new Error('x'); }, signers: [] }, 'status');
  let l2 = false, r2; try { r2 = statusDe({ get status() { throw new Error('x'); }, signers: [] }, AG); } catch (e) { l2 = true; }
  check('getter que lança: devolve null sem lançar', !l2 && r2 === null && !!ent);
  check('STATUS não tem rascunho', !('rascunho' in STATUS), Object.keys(STATUS));
  check('STATUS tem exatamente os 6 status', JSON.stringify(Object.keys(STATUS)) === JSON.stringify(['enviado', 'aguardando', 'assinado', 'recusado', 'expirado', 'cancelado']));
  check('cada selo tem rótulo, classe e ícone', Object.values(STATUS).every((s) => s.label && s.cls && s.icon));
  check('fmtDataBR: dd/mm/aaaa em São Paulo (02h UTC ainda é o dia anterior)', fmtDataBR('2026-12-02T02:00:00Z') === '01/12/2026', fmtDataBR('2026-12-02T02:00:00Z'));
  check('fmtDataBR: inválidos viram "—"', [null, undefined, '', 'lixo', 0, {}, 'Invalid Date'].every((v) => fmtDataBR(v) === '—'));
  check('fmtMilhar', fmtMilhar(1000) === '1.000' && fmtMilhar(120) === '120' && fmtMilhar(10000) === '10.000' && fmtMilhar(NaN) === '0');
  done();
})().catch((e) => { console.error(e); process.exit(2); });
