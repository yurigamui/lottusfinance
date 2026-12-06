/* Seções 2.3 a 2.5: Novo envio em 3 passos (#/envio/novo/1, /2 e /3): 1 Documento, 2 Signatários, 3 Revisão e envio.
   Carregada sob demanda pelo app (import()). O estado do assistente vive em variável do MÓDULO, por usuário (nunca em storage, URL ou console; o PDF jamais sai da memória).
   A tela só monta o pedido e traduz as respostas; quem decide é o servidor (sign_env_create). Todo texto entra por DOM (h/setKids), nunca por HTML. */
import { h, setKids, icon, ICON, bannerIcon, safeHashHref, pageHead, emptyState, loading, setTitle, toast, focusEl, focusH1 } from '../lib/ui.js?v=20261203d';
import { onForget } from '../lib/api.js?v=20261203d';
import { normName, normEmail, maskCpf, fmtDataBR, fmtTamanho } from '../lib/fmt.js?v=20261203d';
import { V, cp, dupEmails, lerPdf, enviarPdf, impressao, chaveIdem, soltarIdem, classifyEnvio, localizarEnvio } from '../lib/envio.js?v=20261203d';
import { marcarNovo } from './documentos.js?v=20261203d';
import { passo2 } from './envio-sig.js?v=20261203d';

const T = {
  rot: ['Documento', 'Signatários', 'Revisão e envio'],
  sub: ['Escolha o PDF que será assinado.', 'Informe quem assina, em que ordem e por quanto tempo.', 'Confira tudo antes de enviar. Depois do envio não é possível editar.'],
  voltarDoc: 'Voltar para Documentos', etapas: 'Etapas', concluido: ' (concluído)', continuar: 'Continuar', voltar: 'Voltar', editar: 'Editar', tentar: 'Tentar de novo',
  retomada: 'Retomamos o seu envio de onde você parou.', enviadoAntes: 'Seu documento foi enviado. Este é um novo envio, em branco.', verEnviado: 'Ver o documento enviado', antes: 'Falta concluir esta etapa antes.', resumo: 'Corrija os campos marcados para continuar.',
  escolher: 'Escolher PDF', arraste: 'ou arraste o arquivo para cá', soltar: 'Solte o PDF aqui', ajudaArq: 'Só PDF, até 10 MB.', lendo: 'Lendo o arquivo…', trocar: 'Trocar arquivo', remover: 'Remover',
  nome: 'Nome do documento', ajudaNome: 'Aparece para você e para quem assina.', msg: 'Mensagem para os signatários (opcional)', semPdf: 'Escolha um PDF para continuar.',
  perdido: 'Escolha o PDF de novo. Os outros dados foram mantidos.', j04: '[preencher] Aviso sobre documentos que exigem forma legal específica (J-04).',
  arqErro: {
    grande: (t) => `O arquivo tem ${fmtTamanho(t, true)}. O limite é 10 MB.`, naopdf: 'Este arquivo não é um PDF. Escolha um arquivo PDF.', vazio: 'O arquivo está vazio ou corrompido. Escolha outro PDF.',
    leitura: 'Não foi possível ler o arquivo. Escolha-o de novo.', varios: 'Envie um PDF por vez.', crypto: 'Seu navegador não consegue calcular o código do documento. Use um navegador atualizado.',
  },
  aviso: { eof: 'Este PDF pode estar incompleto. Se quem assina não conseguir abrir, envie outro arquivo.', senha: 'Este PDF parece protegido por senha. Quem assina pode não conseguir abri-lo.' },
  blocos: ['Documento', 'Signatários', 'Ordem e validade', 'Mensagem', 'Nível de assinatura', 'O que acontece depois'],
  sha: 'Código do documento (SHA-256)', shaAjuda: 'Calculado neste navegador a partir do seu arquivo.', semMsg: 'Sem mensagem', avancada: 'Avançada',
  depois: ['Enviamos o convite por e-mail a todos os signatários.', 'Enviamos o convite por e-mail ao primeiro signatário. Os demais recebem quando o anterior assinar.', 'Você acompanha o andamento em Documentos.'],
  aceite: '[preencher] Texto do aceite do método de assinatura (J-01).', aceiteErro: 'Marque a confirmação para enviar.',
  enviar: 'Enviar para assinatura', enviando: 'Enviando…', msgEnviando: 'Enviando o documento. Não feche esta página.', demora: 'Isso pode levar alguns segundos.', conferindo: 'Conferindo se o envio foi concluído…',
  naoConcluido: 'O envio não foi concluído. Você pode tentar de novo.', naoConfere: 'Não foi possível confirmar se o envio foi concluído. Confira em Documentos ou tente de novo.',
  conta: 'Conferindo sua conta', contaErro: 'Não foi possível conferir sua conta agora.', verifique: 'Antes de enviar, verifique seu contato.', verificar: 'Verificar agora', perfil: 'Ir para Perfil',
  divergente: 'O código do documento enviado não confere com o do seu arquivo. Não assine nem compartilhe este envio; avise o suporte.', irDoc: 'Ir para Documentos', irConta: 'Ir para Conta',
  semEmail: 'Confirme seu e-mail para enviar documentos.', ok: 'Documento enviado', okTodos: 'Enviamos o convite por e-mail aos signatários.', okPrimeiro: 'Enviamos o convite por e-mail ao primeiro signatário.',
  e: {
    identity_required: 'Para enviar documentos, verifique seu contato antes.',
    plan_limit: 'Você atingiu o limite de envios do seu plano neste período. Nada foi enviado e seus dados continuam aqui.',
    daily_limit: 'Você atingiu o limite diário de envios. Nada foi enviado. Tente de novo mais tarde.',
    email_limit: 'Um dos destinatários já recebeu muitos e-mails hoje, ou você atingiu o limite de e-mails de hoje. Nada foi enviado. Tente de novo amanhã.',
    account_suspended: 'Sua conta está suspensa para envios. Nada foi enviado.',
    invalid_pdf: 'O servidor recusou o arquivo. Escolha o PDF de novo.',
    invalid_name: 'O nome do documento deve ter de 1 a 140 caracteres.',
    semPermissao: 'Sua conta não tem permissão para enviar documentos. Nada foi enviado.',
    invalid_message: 'Use até 1.000 caracteres.',
    invalid_signers: 'Informe de 1 a 10 signatários.',
    invalid_signer: 'Um dos signatários tem dados que não foram aceitos. Revise nome, e-mail e CPF.',
    duplicate_signer: 'Há e-mails repetidos entre os signatários.',
    invalid_expires: 'Informe um número inteiro de 1 a 90.',
    profile_incomplete: 'Complete seu perfil para enviar documentos.',
    sha256_mismatch: 'O arquivo foi alterado durante o envio. Tente de novo.',
    limite: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
    geral: 'Não foi possível enviar agora. Tente de novo.',
  },
};
/* destino de cada erro do servidor (RN5.6). passo: volta a esse passo; acao: botão do banner; nova: troca a chave de idempotência */
const DEST = {
  identity_required: { acao: 'verificar' }, plan_limit: { acao: 'voltar' }, daily_limit: { acao: 'voltar' }, email_limit: { acao: 'voltar' }, account_suspended: { acao: 'doc' }, semPermissao: { acao: 'doc' }, profile_incomplete: { acao: 'perfil' },
  invalid_pdf: { passo: 1, foco: 'arq', semPdf: true }, invalid_name: { passo: 1, foco: 'nome' }, invalid_message: { passo: 1, foco: 'msg' },
  invalid_signers: { passo: 2, foco: 'add' }, invalid_signer: { passo: 2, foco: 'linha' }, duplicate_signer: { passo: 2, foco: 'dup' }, invalid_expires: { passo: 2, foco: 'dias' },
  sha256_mismatch: { acao: 'tentar', nova: true }, limite: { acao: 'tentar' }, invalid_sequential: { acao: 'tentar', nova: true, t: 'geral' }, invalid_idem: { acao: 'tentar', nova: true, t: 'geral' }, idem_mismatch: { acao: 'tentar', nova: true, t: 'geral' },
};

/* ---------------------------------------------------------------- estado (só memória do módulo) */
let S = null;
let preservar = false; /* true só nos desvios que mantêm o estado (identidade, perfil) */
let avisoPend = null; /* 'retomada' | 'antes': vale para a próxima tela */
let linhaN = 0;
/* C2b-5: o último envio concluído, só em memória do módulo (10 min, a conta que o fez); apagado ao escolher um PDF, em onForget e na troca de usuário */
let ultimoEnvio = null; /* { id, uid, t } */
const TTL_ULTIMO = 10 * 60e3;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ultimoValido = (uid) => !!ultimoEnvio && ultimoEnvio.uid === uid && Date.now() - ultimoEnvio.t < TTL_ULTIMO;
let UI = null; /* a tela do passo 3 em exibição: o envio em andamento atualiza SEMPRE a tela atual, mesmo depois de Voltar do navegador */
const novaLinha = () => ({ id: ++linhaN, nome: '', email: '', cpf: '', papel: '', voce: false, e: {} });
const novo = (uid) => ({ uid, passo: 1, pdf: null, pdfPerdido: false, lendo: false, nome: '', nomeEditado: false, mensagem: '', sigs: [novaLinha()], seq: false, dias: '30', aceite: false, enviando: false, fase: 'conta', me: null, erro: null, erroPasso: null, foco: '', erroArq: '', validar: false, encerrado: false });
const linhaVazia = (r) => !r.nome.trim() && !r.email.trim() && !r.cpf.trim() && !r.papel.trim() && !r.voce;
const temConteudo = (s) => !!s && !!(s.pdf || s.pdfPerdido || s.nome.trim() || s.mensagem.trim() || s.sigs.some((r) => !linhaVazia(r)));
export const temEstado = () => temConteudo(S);
const ASSIST = /^#\/envio\/novo(\/[123])?$/;
const ROTA = (n) => '#/envio/novo/' + n;

/* C2-2: sessão que termina descarta SÓ os bytes do PDF (os textos ficam); saída voluntária zera tudo */
onForget((motivo) => {
  ultimoEnvio = null;
  if (!S) return;
  if (motivo === 'saida') { S = null; return; }
  if (S.pdf) { S.pdf = null; S.pdfPerdido = true; }
  S.enviando = false; S.fase = 'conta';
});

const erro1 = () => (!S.pdf ? T.semPdf : V.nomeDoc(S.nome) || V.msg(S.mensagem));
const linhaErros = (r) => ({ nome: V.sigNome(r.nome), email: V.sigEmail(r.email), cpf: V.sigCpf(r.cpf), papel: V.papel(r.papel) });
const valido2 = () => S.sigs.length >= 1 && S.sigs.length <= 10 && !V.dias(S.dias) && !dupEmails(S.sigs).length && S.sigs.every((r) => Object.values(linhaErros(r)).every((x) => !x));
const pendente = () => (erro1() ? 1 : !valido2() ? 2 : 3);

/* ---------------------------------------------------------------- peças */
function banner(kind, texto, role, ...acoes) {
  return h('div', { class: 'banner ' + kind, role: role || null }, icon(bannerIcon(kind), 'ico'), h('div', { class: 'grow' }, texto), ...acoes);
}
function etapas(passo) {
  return h('ol', { class: 'ob-steps', 'aria-label': T.etapas }, T.rot.map((rot, i) => {
    const n = i + 1; const feito = n < passo;
    return h('li', { class: n === passo ? 'on' : feito ? 'done' : '', 'aria-current': n === passo ? 'step' : null },
      h('span', { 'aria-hidden': 'true' }, feito ? '✓' : String(n)), rot, feito ? h('span', { class: 'sr-only' }, T.concluido) : null);
  }));
}
/* campo com rótulo, ajuda e erro ligado por aria-describedby/aria-invalid */
function campo(id, rotulo, input, ajuda) {
  input.id = id;
  const err = h('div', { class: 'ferr', id: id + '-err', hidden: true });
  const aj = ajuda ? h('div', { class: 'help', id: id + '-help' }, ajuda) : null;
  const f = {
    node: h('div', { class: 'field' }, h('label', { for: id }, rotulo), input, aj, err), input,
    set(msg) {
      err.hidden = !msg; err.textContent = msg || '';
      if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      const d = [aj ? id + '-help' : '', msg ? id + '-err' : ''].filter(Boolean).join(' ');
      if (d) input.setAttribute('aria-describedby', d); else input.removeAttribute('aria-describedby');
    },
  };
  return f;
}
const dataFim = (dias) => fmtDataBR(new Date(Date.now() + Number(dias) * 864e5).toISOString());
const nomeBase = (n) => Array.from(String(n || '').replace(/\.pdf$/i, '')).slice(0, 140).join('');

/* ---------------------------------------------------------------- passo 1: documento */
function passo1(X) {
  const { ctx, vivo } = X;
  const input = h('input', { type: 'file', class: 'sr-only', id: 'env-file', accept: 'application/pdf,.pdf', 'aria-describedby': 'env-file-ajuda env-file-err' });
  const corpo = h('div', { class: 'env-arq-corpo' });
  const arqErr = h('div', { class: 'ferr', id: 'env-file-err', hidden: true });
  const fNome = campo('env-nome', T.nome, h('input', { class: 'input', type: 'text', autocomplete: 'off', dir: 'auto', value: S.nome }), T.ajudaNome);
  const area = h('textarea', { class: 'input', rows: '4', autocomplete: 'off', dir: 'auto' }); area.value = S.mensagem;
  const cont = h('span', { class: 'env-cont' }, `${cp(S.mensagem)}/1000`);
  const fMsg = campo('env-msg', T.msg, area, null);
  fMsg.node.append(h('div', { class: 'help env-cont-box' }, cont));
  const resumo = h('div', { class: 'env-resumo', role: 'alert', tabindex: '-1' });
  let seqL = 0;

  function pintaArq() {
    const nos = [];
    if (S.pdfPerdido && !S.pdf) nos.push(banner('info', T.perdido, 'status'));
    if (S.erroArq) nos.push(banner('danger', S.erroArq, 'alert'));
    if (S.lendo) nos.push(h('div', { class: 'filebox env-card' }, h('span', { role: 'status' }, T.lendo)));
    else if (S.pdf) {
      nos.push(h('div', { class: 'filebox env-card' }, icon(ICON.documentos, 'ico env-ico'),
        h('div', { class: 'env-card-txt' }, h('div', { class: 'env-fname', dir: 'auto' }, S.pdf.nomeArquivo), h('div', { class: 'help' }, fmtTamanho(S.pdf.tamanho))),
        h('div', { class: 'env-card-btn' },
          h('button', { class: 'btn secondary sm', type: 'button', onclick: () => input.click() }, T.trocar),
          h('button', { class: 'btn secondary sm', type: 'button', onclick: () => { S.pdf = null; S.erroArq = ''; pintaArq(); focusEl(input); } }, T.remover))));
      for (const a of S.pdf.avisos) nos.push(banner('warn', T.aviso[a], 'status'));
    } else nos.push(drop());
    setKids(corpo, nos);
  }
  /* área de arrastar: o próprio input (sr-only, focável por teclado) abre o seletor pelo rótulo */
  function drop() {
    const l = h('label', { class: 'filebox env-drop', for: 'env-file' }, icon(ICON.documentos, 'ico env-ico'), h('strong', null, T.escolher), h('span', null, T.arraste),
      h('span', { class: 'help', id: 'env-file-ajuda' }, T.ajudaArq), h('span', { class: 'env-over-txt' }, T.soltar));
    const on = (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); l.classList.add('over'); } };
    l.addEventListener('dragenter', on); l.addEventListener('dragover', on);
    l.addEventListener('dragleave', (e) => { if (!l.contains(e.relatedTarget)) l.classList.remove('over'); });
    l.addEventListener('drop', (e) => { e.preventDefault(); l.classList.remove('over'); const fl = e.dataTransfer ? [...e.dataTransfer.files] : []; if (fl.length) aceitar(fl); });
    return l;
  }
  async function aceitar(fl) {
    const meu = ++seqL;
    if (fl.length > 1) { S.erroArq = T.arqErro.varios; pintaArq(); return; }
    S.erroArq = ''; S.lendo = true; arqErr.hidden = true; ultimoEnvio = null; pintaArq();
    const r = await lerPdf(fl[0]);
    if (!vivo() || meu !== seqL) return;
    S.lendo = false;
    if (!r.ok) { S.erroArq = r.erro === 'grande' ? T.arqErro.grande(r.tamanho) : T.arqErro[r.erro]; pintaArq(); return; }
    S.pdf = r; S.pdfPerdido = false;
    if (!S.nomeEditado) { S.nome = nomeBase(r.nomeArquivo); fNome.input.value = S.nome; fNome.set(''); }
    pintaArq();
    const t = corpo.querySelector('.env-card .btn'); if (t) focusEl(t);
  }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.click(); } }); /* Enter e Espaço abrem o seletor (o Enter nativo não é igual em todos os navegadores) */
  input.addEventListener('change', () => { const fl = [...input.files]; input.value = ''; if (fl.length) aceitar(fl); });
  fNome.input.addEventListener('input', () => { S.nome = fNome.input.value; S.nomeEditado = true; if (fNome.input.hasAttribute('aria-invalid')) fNome.set(V.nomeDoc(S.nome)); });
  fNome.input.addEventListener('blur', () => { if (S.nome || S.nomeEditado) fNome.set(V.nomeDoc(S.nome)); });
  area.addEventListener('input', () => { S.mensagem = area.value; cont.textContent = `${cp(S.mensagem)}/1000`; if (area.hasAttribute('aria-invalid')) fMsg.set(V.msg(S.mensagem)); });
  area.addEventListener('blur', () => fMsg.set(V.msg(S.mensagem)));

  function mostraErros() {
    const en = V.nomeDoc(S.nome), em = V.msg(S.mensagem), sp = !S.pdf && !S.lendo;
    fNome.set(en); fMsg.set(em); arqErr.hidden = !sp; arqErr.textContent = sp ? T.semPdf : '';
    if (sp) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    return sp ? input : en ? fNome.input : em ? area : null;
  }
  function seguir(ev) {
    ev.preventDefault();
    if (S.lendo) return;
    const alvo = mostraErros();
    if (alvo) { setKids(resumo, T.resumo); focusEl(alvo); return; }
    ctx.go(ROTA(2));
  }
  pintaArq();
  const form = h('form', { class: 'env-form', novalidate: true, onsubmit: seguir }, h('div', { class: 'env-arq' }, input, corpo, arqErr), fNome.node, fMsg.node, resumo,
    h('div', { class: 'ob-actions' }, h('button', { class: 'btn', type: 'submit' }, T.continuar)));
  const foca = { arq: input, nome: fNome.input, msg: area };
  if (S.erroPasso) mostraErros();
  return { nodes: [banner('info', T.j04, null), h('section', { class: 'card ob-card' }, form)], foca, validar: () => { mostraErros(); } };
}

/* ---------------------------------------------------------------- passo 3: revisão e envio */
function passo3(X) {
  const { ctx, vivo } = X;
  const kv = (t, ...d) => [h('dt', null, t), h('dd', { dir: 'auto' }, ...d)];
  const edit = (n, nome, foco) => h('a', { class: 'btn secondary sm env-edit', href: ROTA(n), 'aria-label': `${T.editar} ${nome}`, onclick: (e) => { if (S.enviando || S.fase === 'conferindo') { e.preventDefault(); return; } S.foco = foco; } }, T.editar);
  const bloco = (i, n, foco, ...conteudo) => h('section', { class: 'card ob-card env-bloco', 'aria-labelledby': 'env-b' + i },
    h('div', { class: 'card-head' }, h('h2', { id: 'env-b' + i }, T.blocos[i]), n ? edit(n, T.blocos[i], foco) : null), ...conteudo);
  const dias = Number(S.dias);
  const sigs = h((S.seq ? 'ol' : 'ul'), { class: 'env-rev-sigs' }, S.sigs.map((r, i) => h('li', null,
    h('div', { class: 'env-rev-nome', dir: 'auto' }, S.seq ? `${i + 1}º · ` : null, normName(r.nome), r.voce ? h('span', { class: 'tag brand env-voce' }, 'Você') : null),
    h('div', { dir: 'auto' }, normEmail(r.email)), h('div', null, 'CPF ' + maskCpf(r.cpf)), normName(r.papel) ? h('div', { class: 'help', dir: 'auto' }, normName(r.papel)) : null)));
  const resumo = [
    bloco(0, 1, 'nome', h('dl', { class: 'kv' }, kv(T.nome, normName(S.nome)), kv('Arquivo', S.pdf.nomeArquivo), kv('Tamanho', fmtTamanho(S.pdf.tamanho)),
      kv(T.sha, h('code', { class: 'env-sha' }, S.pdf.sha256), h('div', { class: 'help' }, T.shaAjuda)))),
    bloco(1, 2, 'sig', sigs),
    bloco(2, 2, 'ordem', h('dl', { class: 'kv' }, kv('Como assinam', S.seq ? 'Em sequência' : 'Todos ao mesmo tempo'), kv('Validade', dias === 1 ? '1 dia' : `${dias} dias`), kv('Previsão de vencimento', dataFim(dias)))),
    bloco(3, 1, 'msg', S.mensagem.trim() ? h('p', { class: 'env-msg-txt', dir: 'auto' }, S.mensagem.trim()) : h('p', { class: 'help' }, T.semMsg)),
    bloco(4, 0, '', h('p', null, T.avancada)),
    bloco(5, 0, '', h('ul', { class: 'env-depois' }, h('li', null, S.seq ? T.depois[1] : T.depois[0]), h('li', null, T.depois[2]), h('li', null, `O documento vence em ${dataFim(dias)} se ninguém assinar até lá.`))),
  ];
  const zona = h('div', { class: 'env-zona' });
  const bloq = []; /* elementos travados durante o envio */
  let temporizador = null;

  const aceite = h('input', { type: 'checkbox', id: 'env-aceite', 'aria-describedby': 'env-aceite-err', checked: S.aceite ? true : null });
  aceite.addEventListener('change', () => { S.aceite = aceite.checked; aceiteErr.hidden = true; aceite.removeAttribute('aria-invalid'); });
  const aceiteErr = h('div', { class: 'ferr', id: 'env-aceite-err', hidden: true }, T.aceiteErro);
  const link = (txt, href, extra) => h('a', { class: 'btn secondary sm', href, onclick: () => { if (extra) preservar = true; } }, txt);
  const botao = h('button', { class: 'btn', type: 'button', id: 'env-enviar', onclick: () => enviar() });

  function acaoDoErro(e) {
    if (e.acao === 'verificar') return link(T.verificar, '#/conta/verificacao', true);
    if (e.acao === 'perfil') return link(T.perfil, '#/conta/perfil', true);
    if (e.acao === 'voltar') return link(T.voltarDoc, '#/documentos');
    if (e.acao === 'doc') return link(T.irDoc, '#/documentos');
    if (e.acao === 'tentar') return h('button', { class: 'btn secondary sm', type: 'button', onclick: () => enviar() }, T.tentar);
    return null;
  }
  function pinta() {
    if (!vivo()) return;
    const ocupado = S.enviando || S.fase === 'conferindo';
    const nos = [];
    const me = S.me;
    const bloqueio = S.fase === 'conta' ? '' : S.semEmail ? 'e' : S.meErro ? 'm' : !me || me.verified !== true ? 'v' : me.profile_complete === false ? 'p' : '';
    if (S.fase === 'conta') nos.push(loading(T.conta));
    else if (S.semEmail) nos.push(emptyState(T.semEmail, null, h('a', { class: 'btn', href: '#/conta/perfil' }, T.irConta)));
    else {
      if (S.divergente) nos.push(banner('danger', T.divergente, 'alert', link(T.irDoc, '#/documentos')));
      else {
        if (bloqueio === 'm') nos.push(Object.assign(banner('danger', T.contaErro, 'alert', h('button', { class: 'btn secondary sm', type: 'button', onclick: () => conferirConta(true) }, T.tentar)), { id: 'env-bloq' }));
        if (bloqueio === 'v') nos.push(Object.assign(banner('warn', T.verifique, null, link(T.verificar, '#/conta/verificacao', true)), { id: 'env-bloq' }));
        if (bloqueio === 'p') nos.push(Object.assign(banner('warn', T.e.profile_incomplete, null, link(T.perfil, '#/conta/perfil', true)), { id: 'env-bloq' }));
        if (S.erro) { const b = banner('danger', S.erro.texto, 'alert', acaoDoErro(S.erro)); b.id = 'env-erro'; b.tabIndex = -1; nos.push(b); }
        nos.push(h('label', { class: 'env-aceite' }, aceite, h('span', null, T.aceite)), aceiteErr);
        if (S.enviando) nos.push(h('p', { class: 'env-status', role: 'status' }, T.msgEnviando, ' ', h('span', { id: 'env-demora' })));
        if (S.fase === 'conferindo') nos.push(h('p', { class: 'env-status', role: 'status' }, T.conferindo));
        botao.textContent = S.enviando ? T.enviando : T.enviar;
        botao.disabled = ocupado || !!bloqueio;
        if (S.enviando) botao.setAttribute('aria-busy', 'true'); else botao.removeAttribute('aria-busy');
        if (bloqueio) botao.setAttribute('aria-describedby', 'env-bloq'); else botao.removeAttribute('aria-describedby');
        aceite.disabled = ocupado;
        nos.push(h('div', { class: 'ob-actions' }, voltarBtn, botao));
      }
    }
    voltarBtn.setAttribute('aria-disabled', ocupado ? 'true' : 'false');
    setKids(zona, nos);
    for (const el of X.root.querySelectorAll('.env-edit, .back')) { if (ocupado) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); }
  }
  const voltarBtn = h('a', { class: 'btn secondary ob-back', href: ROTA(2), onclick: (e) => { if (S.enviando || S.fase === 'conferindo') e.preventDefault(); } }, T.voltar);

  async function conferirConta(retry) {
    if (!vivo()) return;
    S.fase = 'conta'; S.meErro = false; pinta();
    try { S.me = await ctx.api.me({ fresh: true }); } catch (e) {
      if (!vivo()) return;
      const k = classifyEnvio(e);
      if (k === 'sessao') { ctx.sessionEnded('sessaoEnvio'); return; }
      if (k === 'mfa') return;
      S.fase = 'pronto'; if (k === 'naoconfirmado') S.semEmail = true; else S.meErro = true;
      pinta(); if (retry) focusEl(X.root.querySelector('#env-bloq')); return;
    }
    if (!vivo()) return;
    S.fase = 'pronto'; S.semEmail = false; pinta();
  }

  async function enviar() {
    if (S.enviando || S.fase !== 'pronto') return;
    if (!S.aceite) { aceite.setAttribute('aria-invalid', 'true'); aceiteErr.hidden = false; focusEl(aceite); return; }
    if (!S.pdf) { S.pdfPerdido = true; S.erroPasso = { texto: T.perdido, foco: 'arq' }; ctx.go(ROTA(1)); return; }
    const p = pendente();
    if (p < 3) { S.validar = true; S.erroPasso = null; ctx.go(ROTA(p)); return; }
    const meu = S;
    S.enviando = true; S.erro = null;
    const t0 = Date.now();
    pinta();
    temporizador = setTimeout(() => { const d = UI.root.querySelector('#env-demora'); if (d) d.textContent = T.demora; }, 3000);
    const signatarios = S.sigs.map((r) => ({ name: normName(r.nome), email: normEmail(r.email), cpf: r.cpf.replace(/\D/g, ''), role: normName(r.papel) }));
    let res = null; let falha = null;
    try {
      const dados = { bytes: S.pdf.bytes, nome: normName(S.nome), nomeArquivo: S.pdf.nomeArquivo, mensagem: S.mensagem.trim(), signatarios, sequencial: S.seq, dias: S.dias };
      const fp = await impressao({ ...dados, sha256: S.pdf.sha256 });
      res = await enviarPdf({ ...dados, idem: chaveIdem(fp, meu.uid) });
    } catch (e) { falha = e; }
    clearTimeout(temporizador);
    if (S !== meu) return; /* o usuário descartou o envio enquanto esperava */
    meu.enviando = false; meu.fase = 'pronto';
    if (!falha) { sucesso(meu, res); return; }
    const k = classifyEnvio(falha);
    if (k === 'sessao') { ctx.sessionEnded('sessaoEnvio'); return; }
    if (k === 'mfa') { UI.pinta(); return; }
    if (k === 'naoconfirmado') { meu.semEmail = true; UI.pinta(); return; }
    const d = DEST[k];
    if (!d) { await indeterminado(meu, signatarios.length, t0); return; }
    if (d.nova) soltarIdem();
    if (d.passo) {
      if (d.semPdf) { meu.pdf = null; meu.pdfPerdido = false; }
      meu.erroPasso = { texto: T.e[k], foco: d.foco, idx: /^\d+$/.test(String(falha.detail || '')) ? Number(falha.detail) - 1 : -1 };
      ctx.go(ROTA(d.passo)); return;
    }
    meu.erro = { texto: T.e[d.t || k], acao: d.acao };
    UI.pinta(); focusEl(UI.root.querySelector('#env-erro'));
  }

  async function indeterminado(meu, n, t0) {
    meu.fase = 'conferindo'; UI.pinta();
    let ach = null; let falhou = false;
    try { ach = await localizarEnvio({ sha256: meu.pdf.sha256, n, desde: t0 }); } catch (e) {
      if (S !== meu) return;
      if (classifyEnvio(e) === 'sessao') { ctx.sessionEnded('sessaoEnvio'); return; }
      falhou = true;
    }
    if (S !== meu) return;
    if (ach) { meu.fase = 'pronto'; sucesso(meu, { id: ach.id, sha256: meu.pdf.sha256, replayed: false }); return; }
    meu.fase = 'pronto'; meu.erro = { texto: falhou ? T.naoConfere : T.naoConcluido, acao: 'tentar' };
    UI.pinta(); focusEl(UI.root.querySelector('#env-erro'));
  }

  function sucesso(meu, res) {
    soltarIdem();
    marcarNovo(res.id);
    if (res.sha256 !== meu.pdf.sha256) { meu.divergente = true; meu.encerrado = true; UI.pinta(); focusEl(UI.root.querySelector('.env-zona .banner')); return; } /* RN5.8: nunca "enviado" */
    const seq = meu.seq;
    S = null;
    toast(T.ok, seq ? T.okPrimeiro : T.okTodos, 'ok');
    ultimoEnvio = UUID_RE.test(String(res.id)) ? { id: res.id, uid: meu.uid, t: Date.now() } : null; /* C2b-5 */
    ctx.go(UUID_RE.test(String(res.id)) ? '#/documentos/' + String(res.id).toLowerCase() : '#/documentos', true); /* D2.2-d: o destino do sucesso é o Detalhe */
  }

  const retomado = S.enviando || S.fase === 'conferindo'; /* Voltar do navegador no meio do envio: a tela mostra o estado "enviando", sem reiniciar nada */
  if (!retomado) { S.fase = 'conta'; S.divergente = false; S.semEmail = false; S.erro = null; setTimeout(() => conferirConta(false), 0); }
  UI = { pinta, root: X.root };
  X.depois = () => pinta();
  return { nodes: [...resumo, zona] };
}

/* ---------------------------------------------------------------- página */
const eventoJanela = (nome, fn, limpa) => { window.addEventListener(nome, fn); limpa.push(() => window.removeEventListener(nome, fn)); };

export function render(ctx) {
  const uid = ctx.session && ctx.session.user ? ctx.session.user.id : '';
  if (S && S.uid !== uid) S = null; /* outro usuário recomeça do zero */
  if (ultimoEnvio && ultimoEnvio.uid !== uid) ultimoEnvio = null;
  if (!S) S = novo(uid);
  const meu = S;
  let morto = false;
  const m = /^#\/envio\/novo\/([123])$/.exec(ctx.route);
  const pedido = m ? Number(m[1]) : 0;
  const hashAtual = () => (location.hash || '').split('?')[0];
  const cleanup = [];
  const vivo = () => !morto && S === meu;
  ctx.setGuard({
    dirty: () => !!S && !S.encerrado && (temConteudo(S) || S.enviando) && !ASSIST.test(hashAtual()) && !preservar,
    keep() { /* o estado já está em memória do módulo; só os bytes do PDF se perdem (api.forgetAll) */ },
  });
  const limpar = () => {
    morto = true; for (const f of cleanup) { try { f(); } catch (e) { /* limpeza best effort */ } }
    if (!ASSIST.test(hashAtual())) { if (preservar) preservar = false; else S = null; } /* saiu do assistente: zera, menos nos desvios que mantêm o estado */
  };
  /* F5 e fechar a aba: pergunta do navegador (o guard do roteador só olha mudança de rota) */
  eventoJanela('beforeunload', (e) => { if (S && S === meu && !S.encerrado && temConteudo(S)) { e.preventDefault(); e.returnValue = ''; } }, cleanup);
  /* arquivo solto fora da área não abre o PDF nem derruba o assistente */
  const pd = (e) => e.preventDefault();
  eventoJanela('dragover', pd, cleanup); eventoJanela('drop', pd, cleanup);

  /* guarda de rota e de passo (D2.3-f e D2.3-g) */
  const pend = pendente();
  let alvo = pedido || (temConteudo(S) ? Math.min(S.passo || 1, pend) : 1);
  if (pedido > pend) alvo = pend;
  if (S.enviando && pedido !== 3) alvo = 3;
  if (alvo !== pedido) {
    if (!pedido && temConteudo(S) && !S.enviando) avisoPend = 'retomada';
    else if (pedido > pend && !ctx.first && !S.pdfPerdido && !(ultimoValido(uid) && !temConteudo(S))) avisoPend = 'antes'; /* C2b-5: depois de um envio, voltar do navegador não acusa "falta concluir" */
    ctx.go(ROTA(alvo), true);
    return limpar;
  }
  const passo = alvo;
  S.passo = passo;
  setTitle(`Novo envio: passo ${passo} de 3`);

  const root = h('div', { class: 'ob env' + (passo > 1 ? ' wide' : '') });
  const X = { S, ctx, vivo, root, cleanup, campo, banner, T, novaLinha, linhaErros, dataFim, preservar: () => { preservar = true; } };
  const aviso = avisoPend; avisoPend = null;
  const p = passo === 1 ? passo1(X) : passo === 2 ? passo2(X) : passo3(X);
  const erroPasso = S.erroPasso; S.erroPasso = null;
  const hrefEnviado = ultimoValido(uid) && !temConteudo(S) && passo === 1 ? safeHashHref('#/documentos/' + ultimoEnvio.id) : '';
  const banners = [aviso ? banner('info', aviso === 'retomada' ? T.retomada : T.antes, 'status') : null,
    passo === 1 && ultimoValido(uid) && !temConteudo(S) ? banner('info', T.enviadoAntes, 'status', hrefEnviado ? h('a', { class: 'btn secondary sm', href: hrefEnviado }, T.verEnviado) : null) : null,
    erroPasso && erroPasso.texto ? Object.assign(banner('danger', erroPasso.texto, 'alert'), { id: 'env-erro-passo', tabIndex: -1 }) : null];
  setKids(root, pageHead(T.rot[passo - 1], T.sub[passo - 1], null, { href: '#/documentos', label: T.voltarDoc }), etapas(passo), ...banners, ...p.nodes);
  setKids(ctx.view, root);
  if (X.depois) X.depois();
  /* foco: erro do servidor > "Editar" > h1 (no 1º carregamento o Tab começa em "Ir para o conteúdo") */
  const foco = S.foco; S.foco = '';
  if (erroPasso && erroPasso.texto && p.foca && p.foca[erroPasso.foco]) focusEl(p.foca[erroPasso.foco]);
  else if (erroPasso && erroPasso.texto) focusEl(root.querySelector('#env-erro-passo'));
  else if (foco && p.foca && p.foca[foco]) focusEl(p.foca[foco]);
  else if (!ctx.first) focusH1(ctx.view);
  if (S.validar) { S.validar = false; if (p.validar) p.validar(); }
  return limpar;
}
