/* Lottus Sign 2.6 (lembrar, cancelar e copiar link): lógica e textos sem DOM. Funções puras: nunca lançam. Carregado sob demanda junto de views/detalhe-acoes.js.
   O código cru do servidor nunca vai à tela: tudo passa por tipoErroAcao e MSG_ACAO. O token do link só existe em variável local (RN-C1). */
import { classify } from './api.js?v=20261203c';
import { INTERVALO_LEMBRETE_H } from './detalhe.js?v=20261203c';

/* RN-G8: sessao | mfa | naoconfirmado | naoencontrado | naoaberto | intervalo | vez | negado | limite | emailDest | emailDono | suspensa | identidade | rede | indeterminado | resposta | geral */
export function tipoErroAcao(e) {
  try {
    const msg = String((e && e.message) || '');
    if (/\bemail_limit\b/.test(msg)) return e && e.detail === 'owner' ? 'emailDono' : 'emailDest'; /* M-2: teto técnico de e-mails em 24 h (detail dest | owner) */
    if (/\baccount_suspended\b/.test(msg)) return 'suspensa'; /* ciclo 3 (N-3): o servidor revalida a conta no lembrete */
    if (/\bidentity_required\b/.test(msg)) return 'identidade';
    if (/\bnot_found\b/.test(msg)) return 'naoencontrado';
    if (/\bnot_open\b/.test(msg)) return 'naoaberto';
    if (/\btoo_soon\b/.test(msg)) return 'intervalo';
    if (/\bnot_your_turn\b/.test(msg)) return 'vez';
    if (e && e.code === 'resposta_invalida') return 'resposta';
    const k = classify(e);
    if (k === 'sessao' || k === 'mfa' || k === 'naoconfirmado' || k === 'limite' || k === 'rede') return k;
    if (e && (e.status === 403 || String(e.code) === '42501')) return 'negado';
    if (e && Number(e.status) >= 500) return 'indeterminado';
    return 'geral';
  } catch (x) { return 'geral'; }
}

export const MSG_ACAO = {
  intervalo: 'Esta pessoa já recebeu um lembrete há pouco. Você poderá enviar outro {quando}.',
  intervaloSem: 'Esta pessoa já recebeu um lembrete há pouco. Tente de novo mais tarde.',
  vezLembrar: 'Ainda não é a vez desta pessoa assinar. Ela receberá o convite quando chegar a vez.',
  vezCopiar: 'Ainda não é a sua vez de assinar.',
  naoencontrado: 'Não encontramos este item. Atualizamos a tela.',
  naoconfirmado: 'Confirme seu e-mail para copiar o seu link.',
  negado: 'Você não tem permissão para esta ação.',
  limite: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  emailDest: 'Esta pessoa já recebeu muitos e-mails hoje. Tente de novo amanhã.',
  emailDono: 'Você atingiu o limite de e-mails enviados por hoje. Tente de novo amanhã.',
  suspensa: 'Sua conta está suspensa para envios. Nenhum e-mail foi enviado.',
  identidade: 'Para enviar e-mails, verifique seu contato antes. Nenhum e-mail foi enviado.',
  resposta: 'Não foi possível gerar o link agora. Tente de novo.',
  geral: { lembrar: 'Não foi possível enviar o lembrete agora. Tente de novo.', cancelar: 'Não foi possível cancelar agora. Tente de novo.', copiar: 'Não foi possível gerar o link agora. Tente de novo.' },
  indeterminado: {
    lembrar: 'Sem conexão. Não foi possível confirmar o envio do lembrete. Atualizamos as informações: confira “Último lembrete em” antes de tentar de novo.',
    cancelar: 'Sem conexão. Não foi possível confirmar o cancelamento. Atualizamos as informações: confira a situação antes de tentar de novo.',
    copiar: 'Sem conexão. Não foi possível gerar o link. Tente de novo.',
  },
  conflito: {
    cancelado: 'Este envio já estava cancelado.', assinado: 'Este envio já foi concluído: todos assinaram. Não dá para cancelar.',
    recusado: 'Este envio já foi encerrado por uma recusa.', expirado: 'O prazo deste envio já terminou.',
    fechado: 'Este envio já não está aberto, então esta ação não está mais disponível.', semLeitura: 'Este envio já não está aberto. Atualize a página para ver a situação.',
  },
  respondeu: '{nome} já respondeu a este envio.',
};
/* falha parcial do lote: motivo curto por tipo */
export const CURTO = { emailDest: 'limite diário de e-mails desta pessoa', emailDono: 'limite diário de e-mails', suspensa: 'conta suspensa', identidade: 'identidade não verificada', intervalo: 'já recebeu um lembrete há pouco', vez: 'ainda não é a vez', naoaberto: 'o envio não está mais aberto', naoencontrado: 'não encontrado', rede: 'sem confirmação do envio', indeterminado: 'sem confirmação do envio', geral: 'não foi possível enviar' };

export const TXT = {
  voltar: 'Voltar', enviar: 'Enviar lembrete', enviando: 'Enviando…', manter: 'Manter envio', cancelar: 'Cancelar envio', cancelando: 'Cancelando…', fechar: 'Fechar', selecionar: 'Selecionar link', dispensar: 'Dispensar', tentar: 'Tentar de novo',
  irConta: 'Ir para Conta', irDocs: 'Ir para Documentos', verificar: 'Verificar agora',
  /* ciclo 3 (N-01): reenvio do convite que nunca saiu */
  reenviar: 'Reenviar convite', enviarConvite: 'Enviar convite', tConvite1: (n) => `Enviar o convite a ${n}?`, corpoConvite: (em) => `Enviaremos um e-mail de convite para ${em}.`, linkConvite: 'O convite leva um link de assinatura novo.', prazoConvite: `Depois do convite, você só poderá enviar um lembrete a esta pessoa depois de ${INTERVALO_LEMBRETE_H} horas.`, okConvite: 'Convite enviado',
  tLembrete1: (n) => `Enviar lembrete a ${n}?`, tLembreteN: (k) => `Enviar lembrete a ${k} signatários?`,
  corpo1: (em) => `Enviaremos um e-mail de lembrete para ${em}.`, corpoN: 'Enviaremos um e-mail de lembrete para:',
  link1: 'O link do convite anterior deixa de funcionar; o lembrete leva um link novo.', linkN: 'O link do convite anterior de cada pessoa deixa de funcionar; o lembrete leva um link novo.',
  /* A-09: o intervalo vem de INTERVALO_LEMBRETE_H (único lugar); o texto nunca diverge da regra */
  prazo1: `Você só poderá enviar outro lembrete a esta pessoa depois de ${INTERVALO_LEMBRETE_H} horas.`, prazoN: `Você só poderá enviar outro lembrete a cada uma depois de ${INTERVALO_LEMBRETE_H} horas.`,
  tCancelar: 'Cancelar este envio?',
  cancelar1: (n) => `“${n}” será cancelado para todos os signatários.`, cancelar2: 'Ninguém mais poderá assinar. Esta ação não pode ser desfeita.',
  cancelar3: 'Quem ainda não assinou e já recebeu o convite será avisado por e-mail.', cancelar4: 'O histórico do envio continua disponível nesta tela.',
  tCopia: 'Copie o seu link', copia1: 'Não conseguimos copiar automaticamente. Selecione o link abaixo e copie.', copia2: 'Este link é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar.', campo: 'Seu link de assinatura',
  okLembrar1: 'Lembrete enviado', okLembrar1m: (n) => `Enviamos um e-mail para ${n}.`, okLembrarN: 'Lembretes enviados', okLembrarNm: (k, n) => `Enviamos e-mail a ${k} de ${n} signatários.`,
  okCancelar: 'Envio cancelado', okCancelarm: 'Quem ainda não assinou e já tinha recebido o convite será avisado por e-mail.',
  okCopiar: 'Link copiado', okCopiarm: 'Ele é pessoal: não o envie a outras pessoas. O link anterior deixou de funcionar.',
  falhaLote: (l) => `Não foi possível enviar para: ${l}`,
};

/* RN-C3: o token só vale com este formato; qualquer outra coisa é resposta inválida e nada é copiado nem mostrado */
export const TOKEN_RE = /^env_[0-9a-f]{64}$/;
export const tokenOk = (t) => typeof t === 'string' && TOKEN_RE.test(t);
/* RN-C1/C-l: o link é montado no cliente; o token nunca vai a storage, URL do app, console nem DOM (fora do campo da cópia manual) */
export const linkDe = (origin, token) => (tokenOk(token) ? `${origin}/assinar.html?t=${token}` : '');

/* mensagem do conflito (not_open) pelo estado novo da releitura (RN-G7). estado: statusDe; a: 'cancelar'|'lembrar'|'copiar'; extra: nome (lembrar) ou status do signatário (copiar) */
export function conflitoMsg(a, estado, extra) {
  const c = MSG_ACAO.conflito;
  if (a === 'cancelar') return c[estado] && estado !== 'fechado' && estado !== 'semLeitura' ? c[estado] : c.fechado;
  if (estado === 'enviado' || estado === 'aguardando') {
    if (a === 'lembrar') return MSG_ACAO.respondeu.replace('{nome}', extra || 'Esta pessoa');
    return extra === 'declined' ? 'Você recusou este envio.' : 'Você já assinou.';
  }
  return c.fechado;
}
