/* Lottus Sign 2.2 (Detalhe do documento): lógica sem DOM. Lista branca de campos, situação por signatário, texto dos eventos, CPF só mascarado,
   encaixes das ações e classificação de erro. Funções puras: nunca lançam, sem relógio escondido, sem storage. Carregado sob demanda pelo app. */
import { statusDe } from './status.js?v=20261203c';
import { classify } from './api.js?v=20261203c';

const str = (v) => (typeof v === 'string' ? v : '');
/* nome, e-mail e papel: sem caracteres invisíveis (mesma regra do shell e da lista); mensagem, motivo, IP e navegador ficam literais */
const INVIS = /[​-‏‪-‮⁠⁦-⁩­᠎﻿]/g;
const limpo = (v) => str(v).replace(INVIS, '').trim();
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* RN8: só o formato mascarado do servidor (***.444.777-**) chega à tela; qualquer outro valor (inclusive 11 dígitos de um servidor sem a M3) some */
export const CPF_MASCARADO = /^\*\*\*\.\d{3}\.\d{3}-\*\*$/;
export const cpfVisivel = (v) => (typeof v === 'string' && CPF_MASCARADO.test(v) ? v : '');

/* RN17: lista branca. Devolve só o que a tela usa; owner_name, owner_email, state, pdf_b64, cpf indevido e ip/hash de evento nunca são lidos. */
export function lerEnvelope(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const sg = (Array.isArray(r.signers) ? r.signers : []).filter((s) => s && typeof s === 'object').map((s) => ({
    id: str(s.id), name: limpo(s.name), email: limpo(s.email), cpf: cpfVisivel(s.cpf), role: limpo(s.role), status: str(s.status),
    notified_at: str(s.notified_at), viewed_at: str(s.viewed_at), signed_at: str(s.signed_at), last_remind_at: str(s.last_remind_at), declined_at: str(s.declined_at),
    hash: str(s.hash), decline_reason: str(s.decline_reason), ip: str(s.ip), user_agent: str(s.user_agent), is_me: s.is_me === true, /* 2.6 D2.6-d: vem do servidor (M3); ausente = falso */
    invite_block: s.invite_block === 'dest' || s.invite_block === 'owner' ? s.invite_block : '', invite_retry_at: str(s.invite_retry_at), /* 2.6 ciclo 3 (N-01): por que o convite pendente não saiu e quando libera */
  }));
  const ev = (Array.isArray(r.events) ? r.events : []).filter((e) => e && typeof e === 'object').map((e) => ({ kind: str(e.kind), at: str(e.at), signer: limpo(e.signer) }));
  return {
    id: str(r.id), name: limpo(r.name), message: str(r.message), filename: limpo(r.filename), sha256: str(r.sha256), sequential: r.sequential === true, status: str(r.status),
    created_at: str(r.created_at), updated_at: str(r.updated_at), completed_at: str(r.completed_at), cancelled_at: str(r.cancelled_at), declined_at: str(r.declined_at), expires_at: str(r.expires_at),
    signers: sg, events: ev,
  };
}

/* RN6: situação de cada signatário. estado = statusDe(env). Chaves de ícone de ui.js (ICON). */
export const SIT = {
  recusou: { label: 'Recusou', cls: 'tag danger', icon: 'x' },
  assinou: { label: 'Assinou', cls: 'tag success', icon: 'check' },
  naoassinou: { label: 'Não assinou', cls: 'tag muted', icon: 'circuloCortado' },
  abriu: { label: 'Abriu o documento', cls: 'tag warning', icon: 'relogio' },
  convite: { label: 'Convite enviado', cls: 'tag brand', icon: 'enviar' },
  vez: { label: 'Aguardando a vez', cls: 'tag muted', icon: 'relogio' },
  naoenviado: { label: 'Convite ainda não enviado', cls: 'tag muted', icon: 'relogio' },
  desconhecida: { label: 'Situação desconhecida', cls: 'tag muted', icon: 'interrogacao' },
};
const FRASE = { cancelado: 'Envio cancelado.', expirado: 'Prazo vencido.', recusado: 'Envio encerrado por uma recusa.' };
/* é a vez do signatário i? (todos antes já assinaram; sem ordem, sempre) */
export const aVez = (env, i) => !env.sequential || env.signers.slice(0, i).every((x) => x && x.status === 'signed');
export function situacaoDe(s, env, estado) {
  try {
    const x = s && typeof s === 'object' ? s : {};
    if (x.status === 'declined') return { ...SIT.recusou, k: 'recusou', frase: '' };
    if (x.status === 'signed') return { ...SIT.assinou, k: 'assinou', frase: '' };
    if (x.status !== 'pending') return { ...SIT.desconhecida, k: 'desconhecida', frase: '' };
    if (FRASE[estado]) return { ...SIT.naoassinou, k: 'naoassinou', frase: FRASE[estado] };
    if (estado !== 'enviado' && estado !== 'aguardando') return { ...SIT.desconhecida, k: 'desconhecida', frase: '' };
    if (x.viewed_at) return { ...SIT.abriu, k: 'abriu', frase: '' };
    if (x.notified_at) return { ...SIT.convite, k: 'convite', frase: '' };
    /* N-01: sem convite, "Aguardando a vez" só vale quando a vez é MESMO de outro (ordem real); na vez dele o convite é que falta */
    const i = env && Array.isArray(env.signers) ? env.signers.indexOf(s) : -1;
    return env && env.sequential && (i < 0 || !aVez(env, i)) ? { ...SIT.vez, k: 'vez', frase: '' } : { ...SIT.naoenviado, k: 'naoenviado', frase: '' };
  } catch (e) {
    return { ...SIT.desconhecida, k: 'desconhecida', frase: '' };
  }
}

/* RN10: texto e ícone de cada tipo de evento (tipos conferidos em /sign_env_events: created, sent, reminder_sent, link_issued, invite_deferred, viewed, cpf_mismatch, signed, declined, cancelled, completed).
   O código cru nunca vai à tela. recusa = o envelope tem signatário que recusou. */
const E = (c, sem, icon) => ({ c, sem, icon });
export const EVENTO = {
  created: E(() => 'Você criou o envio', 'Você criou o envio', 'documentos'),
  sent: E((n) => `Convite enviado a ${n}`, 'Convites enviados', 'enviar'),
  viewed: E((n) => `${n} abriu o documento`, 'Um signatário abriu o documento', 'olho'),
  reminder_sent: E((n) => `Lembrete enviado a ${n}`, 'Lembrete enviado', 'relogio'),
  link_issued: E((n) => `${n} gerou um novo link de assinatura`, 'Um signatário gerou um novo link de assinatura', 'olho'),
  invite_deferred: E((n) => `O convite para ${n} não pôde ser enviado agora`, 'Um convite não pôde ser enviado agora', 'alerta'),
  cpf_mismatch: E((n) => `A tentativa de confirmação de ${n} falhou`, 'Uma tentativa de confirmação falhou', 'alerta'),
  signed: E((n) => `${n} assinou`, 'Um signatário assinou', 'check'),
  declined: E((n) => `${n} recusou assinar`, 'Um signatário recusou assinar', 'x'),
  cancelled: E(null, 'Envio cancelado', 'circuloCortado'),
  completed: E(() => 'Todos assinaram. Documento concluído', 'Todos assinaram. Documento concluído', 'check'),
};
export function eventoDe(ev, recusa) {
  try {
    const k = ev && typeof ev.kind === 'string' && Object.prototype.hasOwnProperty.call(EVENTO, ev.kind) ? ev.kind : '';
    if (!k) return { texto: 'Evento registrado', icon: 'interrogacao' };
    const d = EVENTO[k];
    if (k === 'cancelled') return { texto: recusa ? 'Envio encerrado por uma recusa' : d.sem, icon: d.icon };
    const n = ev.signer ? String(ev.signer) : '';
    return { texto: n && d.c ? d.c(n) : d.sem, icon: d.icon };
  } catch (e) {
    return { texto: 'Evento registrado', icon: 'interrogacao' };
  }
}

/* 2.2: data e hora "dd/mm/aaaa HH:mm" (America/Sao_Paulo). Ausente ou inválida vira "—". */
let fmtDH = null;
export function fmtDataHoraBR(v) {
  const t = typeof v === 'string' && v !== '' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) return '—';
  try {
    if (!fmtDH) fmtDH = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(fmtDH.formatToParts(t).map((x) => [x.type, x.value]));
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  } catch (e) { return '—'; }
}
/* HH:mm do horário de Brasília (rótulo "Informações lidas às") */
export function fmtHoraBR(t) {
  const n = typeof t === 'number' ? t : Date.parse(t);
  return Number.isFinite(n) ? fmtDataHoraBR(new Date(n).toISOString()).slice(11) : '—';
}

/* ---------------- 2.6: ações do envelope (puras: nunca lançam, recebem o `agora`) ---------------- */
export const INTERVALO_LEMBRETE_H = 6; /* espelho do servidor (sign_env_remind: 6 horas); o teste de banco reprova divergência (D2.6-g) */
const H_MS = INTERVALO_LEMBRETE_H * 3600e3;

/* "hoje às HH:mm", "amanhã às HH:mm" ou "em dd/mm/aaaa às HH:mm" (America/Sao_Paulo). Inválido: '' (o chamador usa o texto sem hora). */
export function quandoBR(t, agora) {
  try {
    const a = fmtDataHoraBR(new Date(t).toISOString()); const b = fmtDataHoraBR(new Date(agora).toISOString());
    if (a === '—' || b === '—') return '';
    const dia = (x) => Date.UTC(+x.slice(6, 10), +x.slice(3, 5) - 1, +x.slice(0, 2)) / 864e5;
    const d = dia(a) - dia(b); const hm = a.slice(11);
    return d === 0 ? `hoje às ${hm}` : d === 1 ? `amanhã às ${hm}` : `em ${a.slice(0, 10)} às ${hm}`;
  } catch (e) { return ''; }
}

export const MOTIVO = {
  cancelado: 'Envio cancelado.', assinado: 'Todos já assinaram.', recusado: 'Envio encerrado por uma recusa.', expirado: 'Prazo vencido.',
  desconhecido: 'Não foi possível identificar a situação deste envio.', semPendentes: 'Não há signatários aguardando assinatura que já tenham recebido o convite.',
  eVoce: 'Este é você. Use “Copiar meu link”.', naoEVez: 'Ainda não é a sua vez.', jaAssinou: 'Você já assinou.', jaRecusou: 'Você recusou este envio.',
  ocupado: 'Aguarde a ação em andamento.', download: 'Disponível em breve.',
};
export const AVISO = {
  lembrar: 'Cada lembrete envia um e-mail com um link novo. O link anterior da pessoa deixa de funcionar.',
  'copiar-link': 'Gera um link novo e desativa o anterior, inclusive o que chegou no seu e-mail.',
  cancelar: 'Cancela para todos. Não pode ser desfeito.',
};
export const ACOES = [['lembrar', 'Lembrar signatários'], ['cancelar', 'Cancelar envio'], ['copiar-link', 'Copiar meu link'], ['baixar-original', 'Baixar original'], ['baixar-final', 'Baixar PDF assinado']];
const aberto = (e) => e === 'enviado' || e === 'aguardando';
const doEstado = (e) => (['cancelado', 'assinado', 'recusado', 'expirado'].includes(e) ? MOTIVO[e] : MOTIVO.desconhecido);

/* RN-A1: situação do botão "Lembrar" de UM signatário (espelho do servidor). mostra: existe botão; proximo: ms em que libera (só se em intervalo). */
export function lembreteDe(env, estado, i, agora) {
  try {
    const s = env && Array.isArray(env.signers) ? env.signers[i] : null;
    if (!s || !aberto(estado) || s.status !== 'pending' || s.is_me) return { mostra: false, disponivel: false, proximo: 0 };
    if (!s.notified_at) { /* N-01: na vez dele e sem convite = "Reenviar convite" (o servidor decide; o teto só libera depois de invite_retry_at) */
      if (!aVez(env, i)) return { mostra: false, disponivel: false, proximo: 0 };
      const r = Date.parse(s.invite_retry_at); const p = s.invite_block && Number.isFinite(r) && r > agora ? r : 0;
      return { mostra: true, convite: true, disponivel: !p, proximo: p };
    }
    const u = Date.parse(s.last_remind_at); const prox = Number.isFinite(u) ? u + H_MS : 0;
    return prox > agora ? { mostra: true, disponivel: false, proximo: prox } : { mostra: true, disponivel: true, proximo: 0 };
  } catch (e) { return { mostra: false, disponivel: false, proximo: 0 }; }
}

/* N-01: texto do estado "convite ainda não enviado" (nome, ordem, motivo do teto traduzido e quando tentar de novo). Sem número de limite. */
export function textoConvite(s, env, agora) {
  const n = s && (s.name || s.email) ? (s.name || s.email) : 'esta pessoa';
  let t = `O convite para ${n} ainda não foi enviado.${env && env.sequential ? ' Já é a vez dessa pessoa assinar.' : ''}`;
  if (s && s.invite_block) {
    const r = Date.parse(s.invite_retry_at); const q = Number.isFinite(r) && r > agora ? quandoBR(r, agora) : '';
    t += s.invite_block === 'owner' ? ' Você atingiu o limite de e-mails enviados por hoje.' : ' Esta pessoa já recebeu muitos e-mails seus hoje.';
    t += q ? ` Você poderá tentar de novo ${q}.` : Number.isFinite(r) ? ' Já é possível tentar de novo.' : ' Tente de novo mais tarde.';
  }
  return t;
}

/* RN-A8: as 5 ações do cartão. [{id, rotulo, visivel, disponivel, motivo, alvos?, proximo?}]; alvos = índices dos signatários elegíveis. */
export function acoesDoEnvelope(env, estado, agora) {
  const sg = env && Array.isArray(env.signers) ? env.signers : [];
  const ab = aberto(estado);
  const me = sg.findIndex((s) => s && s.is_me === true);
  const lem = sg.map((s, i) => ({ i, ...lembreteDe(env, estado, i, agora) })).filter((x) => x.mostra && !x.convite); /* o convite pendente tem botão próprio por signatário; fora do lote */
  const alvos = lem.filter((x) => x.disponivel).map((x) => x.i);
  const prox = lem.filter((x) => !x.disponivel).map((x) => x.proximo).sort((a, b) => a - b)[0] || 0;
  const q = prox ? quandoBR(prox, agora) : '';
  const lembrar = { disponivel: alvos.length > 0, alvos, proximo: prox, motivo: alvos.length ? '' : !ab ? doEstado(estado) : lem.length ? (q ? `Poderá lembrar de novo ${q}.` : 'Poderá lembrar de novo mais tarde.') : MOTIVO.semPendentes };
  const cancelar = { disponivel: ab, motivo: ab ? '' : doEstado(estado) };
  let copiar = { disponivel: false, motivo: doEstado(estado) };
  if (ab && me >= 0) {
    const m = sg[me];
    const vez = !env.sequential || sg.slice(0, me).every((x) => x && x.status === 'signed');
    copiar = m.status === 'signed' ? { disponivel: false, motivo: MOTIVO.jaAssinou } : m.status === 'declined' ? { disponivel: false, motivo: MOTIVO.jaRecusou } : m.status !== 'pending' ? { disponivel: false, motivo: MOTIVO.desconhecido } : !vez ? { disponivel: false, motivo: MOTIVO.naoEVez } : { disponivel: true, motivo: '' };
  }
  const x = { lembrar, cancelar, 'copiar-link': copiar };
  return ACOES.map(([id, rotulo]) => (x[id] ? { id, rotulo, visivel: id !== 'copiar-link' || me >= 0, ...x[id] } : { id, rotulo, visivel: true, disponivel: false, motivo: MOTIVO.download }));
}

/* "k de n assinaram" (n = 1: "k de 1 assinou"); sem signatários: "Sem signatários" */
export function progresso(signers) {
  const n = Array.isArray(signers) ? signers.length : 0;
  if (!n) return 'Sem signatários';
  const k = signers.filter((s) => s && s.status === 'signed').length;
  return `${k} de ${n} ${n === 1 ? 'assinou' : 'assinaram'}`;
}

/* erro da leitura -> sessao | mfa | naoconfirmado | naoencontrado | negado | rede | limite | geral. classify (api.js) é só a reserva. */
export function tipoErro(e) {
  const msg = String((e && e.message) || '');
  if (/\bnot_found\b/.test(msg)) return 'naoencontrado';
  const k = classify(e);
  if (k === 'sessao' || k === 'mfa' || k === 'naoconfirmado' || k === 'rede' || k === 'limite') return k;
  if (e && (e.status === 403 || String(e.code) === '42501')) return 'negado';
  return 'geral';
}

export const MSG = {
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  geral: 'Não foi possível carregar este documento agora. Tente de novo.',
  limite: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  modulo: 'Não foi possível abrir esta tela agora. Tente de novo.',
  moduloAcao: 'Não foi possível abrir esta ação agora. Tente de novo.', /* 2.6 AC27 */
};

/* RN3: texto do banner do estado. Devolve { kind, texto } ou null (enviado e aguardando não têm banner). dataBR já formatada ('' se ausente). */
export function bannerDe(estado, env, fmt) {
  const dec = env.signers.find((s) => s.status === 'declined');
  const d = (v) => { const t = fmt(v); return t && t !== '—' ? t : ''; };
  if (estado === 'recusado') { const q = d(dec && dec.declined_at) || d(env.declined_at); return { kind: 'danger', texto: `${dec && dec.name ? dec.name : 'Um signatário'} recusou assinar${q ? ' em ' + q : ''}. O envio foi encerrado e ninguém mais pode assinar.` }; }
  if (estado === 'cancelado') { const q = d(env.cancelled_at); return { kind: 'info', texto: `Este envio foi cancelado${q ? ' em ' + q : ''}. Ninguém mais pode assinar.` }; }
  if (estado === 'expirado') { const q = d(env.expires_at); return { kind: 'info', texto: q ? `O prazo terminou em ${q}. Ninguém mais pode assinar este envio.` : 'O prazo terminou. Ninguém mais pode assinar este envio.' }; }
  if (estado === 'assinado') { const q = d(env.completed_at); return { kind: 'success', texto: `Todos assinaram. O envio foi concluído${q ? ' em ' + q : ''}.` }; }
  if (estado === 'enviado' || estado === 'aguardando') return null;
  return { kind: 'info', texto: 'Não foi possível identificar a situação deste envio.' };
}

export { statusDe };
