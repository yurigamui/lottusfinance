// Seção 2.8, AC1: funções puras da Inbox (lib/inbox.js) em Node, sem navegador: faixaDe, situacaoDe, lista branca, MSG_INBOX, token, tipoAbrir/tipoLeitura, datas, subTexto.
// Também confere que a lib não importa nada (testável sozinha) e que o código novo não usa innerHTML nem script/estilo inline. Dados fictícios.
const { check, done } = require('./lib.cjs');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const APP = path.resolve(__dirname, '../../../apps/sign');
const { inboxFx, CPF_INBOX } = require('./fake-sign.cjs');
(async () => {
  const I = await import(pathToFileURL(path.join(APP, 'js/lib/inbox.js')).href);
  const f = (it, o) => { try { return I.faixaDe(it, o); } catch (e) { return 'LANÇOU ' + e; } };
  const s = (it, o) => { try { return I.situacaoDe(it, o).label; } catch (e) { return 'LANÇOU ' + e; } };
  const T = [
    ['sign pending, waiting false', { status: 'pending', waiting: false }, 'sign', 'agora', 'Aguardando a sua assinatura'],
    ['sign pending, waiting ausente', { status: 'pending' }, 'sign', 'agora', 'Aguardando a sua assinatura'],
    ['sign pending, waiting true', { status: 'pending', waiting: true }, 'sign', 'vez', 'Ainda não é a sua vez'],
    ['sign pending, waiting "true" (string) não vale', { status: 'pending', waiting: 'true' }, 'sign', 'agora', 'Aguardando a sua assinatura'],
    ['sign signed', { status: 'signed' }, 'sign', 'feito', 'Você assinou'],
    ['sign signed com waiting true: signed precede', { status: 'signed', waiting: true }, 'sign', 'feito', 'Você assinou'],
    ['sign declined', { status: 'declined' }, 'sign', 'vez', 'Situação desconhecida'],
    ['sign desconhecido', { status: 'weird' }, 'sign', 'vez', 'Situação desconhecida'],
    ['sign sem status', {}, 'sign', 'vez', 'Situação desconhecida'],
    ['sign sent (status de fundos) é desconhecido', { status: 'sent' }, 'sign', 'vez', 'Situação desconhecida'],
    ['fundos sent', { status: 'sent' }, 'fundos', 'agora', 'Aguardando a sua assinatura'],
    ['fundos draft', { status: 'draft' }, 'fundos', 'vez', 'Ainda não liberado para assinatura'],
    ['fundos signed', { status: 'signed' }, 'fundos', 'feito', 'Você assinou'],
    ['fundos pending (status do Sign) é desconhecido', { status: 'pending' }, 'fundos', 'vez', 'Situação desconhecida'],
    ['fundos desconhecido', { status: 'declined' }, 'fundos', 'vez', 'Situação desconhecida'],
    ['item null', null, 'sign', 'vez', 'Situação desconhecida'],
    ['item undefined', undefined, 'fundos', 'vez', 'Situação desconhecida'],
    ['array vazio', [], 'sign', 'vez', 'Situação desconhecida'],
    ['string', 'x', 'sign', 'vez', 'Situação desconhecida'],
    ['origem desconhecida', { status: 'pending' }, 'x', 'vez', 'Situação desconhecida'],
    ['origem ausente', { status: 'signed' }, undefined, 'feito', 'Você assinou'],
  ];
  for (const [rot, it, o, fx, sx] of T) { const a = f(it, o), b = s(it, o); check(`AC1 faixaDe/situacaoDe: ${rot}`, a === fx && b === sx, [a, b]); }
  const cls = { agora: 'tag brand', vez: 'tag muted', feito: 'tag success' };
  check('AC1 selos: classes e ícones (nunca só cor)', I.SIT_INBOX.agora.cls === cls.agora && I.SIT_INBOX.vez.cls === cls.vez && I.SIT_INBOX.draft.cls === 'tag muted' && I.SIT_INBOX.feito.cls === cls.feito && I.SIT_INBOX.desconhecida.cls === 'tag muted' && Object.values(I.SIT_INBOX).every((x) => x.icon && x.label));
  check('AC1 frases: neutra do design e "Atualize a lista mais tarde."', I.SIT_INBOX.vez.expl === 'Você receberá o convite quando for a sua vez.' && I.SIT_INBOX.desconhecida.expl === 'Atualize a lista mais tarde.' && I.SIT_INBOX.draft.expl === '');

  // lista branca (RN2)
  const est = I.lerLista(inboxFx('sign', 'estranho'), 'sign');
  const txt = JSON.stringify(est);
  check('AC1 lista branca: cpf, email, token e pdf_b64 do payload nunca chegam ao item', !txt.includes(CPF_INBOX) && !txt.includes('390.533') && !txt.includes('vazado@') && !txt.includes('env_aaaa') && !txt.includes('JVBERi'));
  const chaves = [...new Set(est.flatMap((x) => Object.keys(x)))].sort().join();
  check('AC1 lista branca: só os campos esperados no item lido', chaves === 'code,expires_at,faixa,id,nome,origem,quem,sent_at,signed_at,sit,status,waiting', chaves);
  check('AC1 itens com id inválido, ausente, null e string são descartados; sobram 4 de 8', est.length === 4, est.map((x) => x.nome));
  check('AC1 item sem nome vira "Documento sem nome"; from nulo vira ""; code ausente vira ""', est.some((x) => x.nome === 'Documento sem nome') && est.find((x) => x.nome.startsWith('مستند')).quem === '' && est.find((x) => x.nome.startsWith('مستند')).code === '');
  check('AC1 texto de terceiro fica literal (nenhum HTML interpretado)', est[0].nome.includes('<script>') && est[0].quem.includes('<img'));
  for (const ruim of [{}, null, 'x', 5, undefined]) { let e = null; try { I.lerLista(ruim, 'sign'); } catch (x) { e = x; } check(`AC1 resposta que não é array (${JSON.stringify(ruim)}) é erro resposta_invalida`, e && e.code === 'resposta_invalida'); }
  check('AC1 payload do Fundos: lê fund em quem e não lê from/expires_at', (() => { const r = I.lerLista([{ id: 'b0000000-0000-4000-8000-000000000001', name: 'T', fund: 'Fundo X', from: 'ninguém', expires_at: '2027-01-01T00:00:00Z', status: 'sent' }], 'fundos')[0]; return r.quem === 'Fundo X' && r.expires_at === ''; })());
  check('AC1 podeAssinar: só faixa "agora" com id válido', I.lerLista(inboxFx('sign', 'todos'), 'sign').filter(I.podeAssinar).length === 1 && I.lerLista(inboxFx('fundos', 'todos'), 'fundos').filter(I.podeAssinar).length === 1 && !I.podeAssinar(null) && !I.podeAssinar({ faixa: 'agora', id: 'x' }));

  // token (RN7.2) e URL
  const hx = 'ab12'.repeat(16);
  const tk = [['env_' + hx, 'sign', true], ['col_' + hx, 'fundos', true], ['col_' + hx, 'sign', false], ['env_' + hx, 'fundos', false], ['env_' + hx.slice(1), 'sign', false], ['env_' + hx + 'a', 'sign', false], ['env_' + hx.toUpperCase(), 'sign', false], ['', 'sign', false], [undefined, 'sign', false], [null, 'fundos', false], [123, 'sign', false], ['env_' + 'g'.repeat(64), 'sign', false], ['x env_' + hx, 'sign', false], ['env_' + hx + '\n', 'sign', false]];
  for (const [t, o, ok] of tk) check(`AC1 token ${String(JSON.stringify(t)).slice(0, 24)} em ${o}: ${ok ? 'aceito' : 'recusado'}`, I.tokenOk(t, o) === ok);
  check('AC1 urlAssinar: caminho com ?t= só para token válido; senão vazio', I.urlAssinar('sign', 'env_' + hx) === '/assinar.html?t=env_' + hx && I.urlAssinar('sign', 'lixo') === '' && I.urlAssinar('fundos', 'env_' + hx) === '');

  // erros (RN8)
  const E = (message, status, code) => ({ message, status, code });
  const ab = [['not_open', E('not_open', 400), 'geral', 'indisponivel'], ['not_found', E('not_found', 400), 'geral', 'indisponivel'], ['not_your_turn', E('not_your_turn', 400), 'geral', 'vez'], ['email', E('email_not_confirmed', 400), 'naoconfirmado', 'email'],
    ['429', E('x', 429), 'limite', 'limite'], ['500', E('boom', 500), 'geral', 'geral'], ['rede', E('Failed to fetch', 0), 'rede', 'geral'], ['sessao', E('JWT expired', 401), 'sessao', 'sessao'], ['mfa', E('aal2_required', 400), 'mfa', 'mfa'], ['null', null, 'geral', 'geral']];
  for (const [rot, e, k, esp] of ab) check(`AC1 tipoAbrir ${rot}`, I.tipoAbrir(e, k) === esp, I.tipoAbrir(e, k));
  check('AC1 MSG_INBOX cobre os tipos com o texto exato da RN8', I.MSG_INBOX.indisponivel.texto === 'Este documento não está mais disponível para assinatura. Ele pode ter sido cancelado, ter vencido ou já ter sido assinado.' && I.MSG_INBOX.vez.texto === 'Ainda não é a sua vez de assinar este documento.' && I.MSG_INBOX.email.texto === 'Confirme seu e-mail para assinar.' && I.MSG_INBOX.limite.texto === 'Muitas tentativas. Aguarde um pouco e tente de novo.' && I.MSG_INBOX.geral.texto === 'Não foi possível abrir agora. Tente de novo.');
  check('AC1 MSG_INBOX: relê a lista para not_open/not_found, vez e email; não para limite e geral', I.MSG_INBOX.indisponivel.reler && I.MSG_INBOX.vez.reler && I.MSG_INBOX.email.reler && !I.MSG_INBOX.limite.reler && !I.MSG_INBOX.geral.reler);
  const lt = [[E('x', 403), 'geral', 'negado'], [E('x', 400, '42501'), 'geral', 'negado'], [E('email_not_confirmed'), 'naoconfirmado', 'email'], [E('x', 429), 'limite', 'limite'], [E('x', 0), 'rede', 'rede'], [E('x', 500), 'geral', 'geral'], [E('x', 401), 'sessao', 'sessao'], [E('x'), 'mfa', 'mfa']];
  for (const [e, k, esp] of lt) check(`AC1 tipoLeitura ${esp} (${k})`, I.tipoLeitura(e, k) === esp);

  // datas (RN4) e textos
  check('AC1 datas: ausente, vazia, inválida e número viram "" (nunca "Invalid Date")', ['', undefined, null, 'lixo', 5, '2026-13-45'].every((v) => I.dataBR(v) === '' && I.dataHoraBR(v) === '' && I.isoDe(v) === ''));
  check('AC1 datas: fuso de São Paulo, dd/mm/aaaa e dd/mm/aaaa HH:mm', I.dataBR('2026-12-01T01:30:00Z') === '30/11/2026' && I.dataHoraBR('2026-12-01T13:05:00Z') === '01/12/2026 10:05' && I.isoDe('2026-12-01T13:05:00Z') === '2026-12-01T13:05:00.000Z');
  check('AC1 subTexto: 0, 1, N e milhar', I.subTexto(0) === 'Nenhum documento aguardando a sua assinatura agora.' && I.subTexto(1) === '1 documento aguardando a sua assinatura' && I.subTexto(2) === '2 documentos aguardando a sua assinatura' && I.subTexto(1500) === '1.500 documentos aguardando a sua assinatura');
  check('AC1 rótulos das faixas', I.ROTULO_FAIXA.agora === 'Para assinar agora' && I.ROTULO_FAIXA.vez === 'Aguardando a sua vez' && I.ROTULO_FAIXA.feito === 'Já assinados' && I.PASSO === 50);

  // higiene do código novo (RN13, CSP)
  const fontes = ['js/lib/inbox.js', 'js/views/inbox.js'].map((p) => [p, fs.readFileSync(path.join(APP, p), 'utf8')]);
  check('AC13 nenhum innerHTML, outerHTML, insertAdjacentHTML, document.write, eval nem new Function nos arquivos novos', fontes.every(([, c]) => !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(c)));
  check('AC13 nenhum console.*, localStorage, sessionStorage nem "style" inline nos arquivos novos', fontes.every(([, c]) => !/console\.|localStorage|sessionStorage|setAttribute\('style'|\.style\./.test(c)));
  check('lib/inbox.js não importa nada (lógica pura)', !/^import /m.test(fontes[0][1]));
  check('o token só aparece na montagem da URL (nenhum data-* nem title com token)', !/data-|title:/.test(fontes[1][1].replace(/\/\*[\s\S]*?\*\//g, '')));
  done();
})().catch((x) => { console.error('ERRO NO TESTE:', x); process.exit(2); });
