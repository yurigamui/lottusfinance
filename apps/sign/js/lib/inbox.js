/* Seção 2.8: Inbox (documentos para assinar). Lógica pura, sem DOM e sem imports (testável em Node). Nunca lança.
   Lista branca de campos (RN2): qualquer outro campo do payload (cpf, email, token, pdf_b64) é descartado antes de chegar ao DOM. */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PASSO = 50;
export const FAIXAS = ['agora', 'vez', 'feito'];
export const ROTULO_FAIXA = { agora: 'Para assinar agora', vez: 'Aguardando a sua vez', feito: 'Já assinados' };

/* RN6: mapa único de situação. Ícone por nome (ICON de lib/ui.js); nunca código cru na tela. */
export const SIT_INBOX = {
  agora: { label: 'Aguardando a sua assinatura', cls: 'tag brand', icon: 'enviar', expl: '' },
  vez: { label: 'Ainda não é a sua vez', cls: 'tag muted', icon: 'relogio', expl: 'Você receberá o convite quando for a sua vez.' },
  draft: { label: 'Ainda não liberado para assinatura', cls: 'tag muted', icon: 'relogio', expl: '' },
  feito: { label: 'Você assinou', cls: 'tag success', icon: 'check', expl: '' },
  desconhecida: { label: 'Situação desconhecida', cls: 'tag muted', icon: 'interrogacao', expl: 'Atualize a lista mais tarde.' },
};

/* RN8: mapa único de erros de "Assinar". `reler`: a lista é relida depois (o estado pode ter mudado). */
export const MSG_INBOX = {
  indisponivel: { texto: 'Este documento não está mais disponível para assinatura. Ele pode ter sido cancelado, ter vencido ou já ter sido assinado.', reler: true },
  vez: { texto: 'Ainda não é a sua vez de assinar este documento.', reler: true },
  email: { texto: 'Confirme seu e-mail para assinar.', reler: true },
  limite: { texto: 'Muitas tentativas. Aguarde um pouco e tente de novo.', reler: false },
  geral: { texto: 'Não foi possível abrir agora. Tente de novo.', reler: false },
};

/* erros de leitura (estado de erro total e avisos de fonte) */
export const MSG_LEITURA = {
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  geral: 'Não foi possível carregar seus documentos agora. Tente de novo.',
  limite: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  modulo: 'Não foi possível abrir esta tela agora. Tente de novo.',
  email: 'Confirme seu e-mail para ver seus documentos para assinar.',
  negado: 'Você não tem acesso a esta lista.',
  sign: 'Não foi possível carregar seus documentos do Lottus Sign agora.',
  fundos: 'Não foi possível carregar seus documentos de fundos agora.',
};

const str = (v) => (typeof v === 'string' ? v : '');
const INVIS = /[​-‏‪-‮⁠⁦-⁩­᠎﻿]/g;
const limpo = (v) => str(v).replace(INVIS, '').trim();

/* RN2/RN3: lê o item com a lista branca. Item sem id UUID válido é descartado (null). */
function lerItem(raw, origem) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = str(raw.id);
  if (!UUID.test(id)) return null;
  const quem = limpo(origem === 'sign' ? raw.from : raw.fund);
  const it = { origem, id: id.toLowerCase(), nome: limpo(raw.name) || 'Documento sem nome', quem, status: str(raw.status), waiting: raw.waiting === true, sent_at: str(raw.sent_at), signed_at: str(raw.signed_at), expires_at: origem === 'sign' ? str(raw.expires_at) : '', code: limpo(raw.code) };
  it.faixa = faixaDe(it, origem);
  it.sit = situacaoDe(it, origem);
  return it;
}

/* RN2: resposta que não é array é erro; devolve os itens válidos na ordem do servidor */
export function lerLista(d, origem) {
  if (!Array.isArray(d)) { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; e.status = 200; throw e; }
  const out = [];
  for (const r of d) { const it = lerItem(r, origem); if (it) out.push(it); }
  return out;
}

/* RN3: faixa por precedência. Nunca lança. */
export function faixaDe(item, origem) {
  const s = item && typeof item === 'object' ? item.status : undefined;
  if (s === 'signed') return 'feito';
  if (origem === 'sign') {
    if (s === 'pending') return item.waiting === true ? 'vez' : 'agora';
    return 'vez';
  }
  if (origem === 'fundos') {
    if (s === 'sent') return 'agora';
    return 'vez';
  }
  return 'vez';
}

/* RN6: chave do mapa SIT_INBOX. Nunca lança. */
export function situacaoDe(item, origem) {
  const f = faixaDe(item, origem);
  const s = item && typeof item === 'object' ? item.status : undefined;
  if (f === 'feito') return SIT_INBOX.feito;
  if (f === 'agora') return SIT_INBOX.agora;
  if (origem === 'sign' && s === 'pending') return SIT_INBOX.vez;
  if (origem === 'fundos' && s === 'draft') return SIT_INBOX.draft;
  return SIT_INBOX.desconhecida;
}

/* só item da faixa "agora" com id válido tem botão (RN3, "o que não inventar") */
export const podeAssinar = (it) => !!it && it.faixa === 'agora' && UUID.test(it.id);

/* RN7.2: formato do token por origem */
export function tokenOk(token, origem) {
  return typeof token === 'string' && (origem === 'sign' ? /^env_[0-9a-f]{64}$/ : /^col_[0-9a-f]{64}$/).test(token);
}

/* RN7.3: o único lugar que monta a URL de assinatura. O token existe só nela. */
export const urlAssinar = (origem, token) => (tokenOk(token, origem) ? '/assinar.html?t=' + token : '');

/* RN8: erro de "Assinar" -> { tipo, ...MSG_INBOX[tipo] } ou tipo 'sessao' | 'mfa'. k = classify(e). */
export function tipoAbrir(e, k) {
  if (k === 'sessao' || k === 'mfa') return k;
  const m = e && e.message ? String(e.message) : '';
  if (k === 'naoconfirmado') return 'email';
  if (/not_your_turn/.test(m)) return 'vez';
  if (/not_open|not_found/.test(m)) return 'indisponivel';
  if (k === 'limite') return 'limite';
  return 'geral';
}

/* leitura: k = classify(e) -> 'sessao' | 'mfa' | 'email' | 'negado' | 'rede' | 'limite' | 'geral' */
export function tipoLeitura(e, k) {
  if (k === 'sessao' || k === 'mfa') return k;
  if (k === 'naoconfirmado') return 'email';
  if (e && (e.status === 403 || e.code === '42501')) return 'negado';
  return k === 'rede' ? 'rede' : k === 'limite' ? 'limite' : 'geral';
}

/* datas (America/Sao_Paulo). Ausente ou inválida: '' (a linha some; nunca "Invalid Date"). */
let fmtD = null; let fmtDH = null;
const ms = (v) => { const t = typeof v === 'string' && v !== '' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : NaN; };
export const isoDe = (v) => { const t = ms(v); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
export function dataBR(v) {
  const t = ms(v);
  if (!Number.isFinite(t)) return '';
  try { if (!fmtD) fmtD = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }); return fmtD.format(t); } catch (e) { return ''; }
}
export function dataHoraBR(v) {
  const t = ms(v);
  if (!Number.isFinite(t)) return '';
  try {
    if (!fmtDH) fmtDH = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(fmtDH.formatToParts(t).map((x) => [x.type, x.value]));
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  } catch (e) { return ''; }
}
export function horaBR(t) {
  try { return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t); } catch (e) { return ''; }
}

const milhar = (n) => String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const subTexto = (n) => (n === 1 ? '1 documento aguardando a sua assinatura' : n > 1 ? `${milhar(n)} documentos aguardando a sua assinatura` : 'Nenhum documento aguardando a sua assinatura agora.');
