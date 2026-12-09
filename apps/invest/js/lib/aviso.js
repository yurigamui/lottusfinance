/* Lottus Invest: avisos que vêm de fora da tela (link do e-mail). Só em memória: nunca storage, URL ou console.
   Cada aviso é exibido uma vez, no alerta do topo de #/entrar, e some. */
const TEXTOS = {
  confirmado: { tipo: 'ok', texto: 'E-mail confirmado. Entre com seu e-mail e senha.' },
  link_vencido: { tipo: 'err', texto: 'Este link venceu ou já foi usado. Peça um novo.' },
  sessao: { tipo: 'warn', texto: 'Sua sessão terminou. Entre de novo para continuar.' },
};

let aviso = null;
let recuperacao = false;

export const setAviso = (k) => { aviso = TEXTOS[k] ? k : null; };
export const limparAviso = () => { aviso = null; };
export const temAviso = () => aviso !== null;
/* devolve { tipo, texto } e apaga (uma vez só) ou null */
export function takeAviso() { const k = aviso; aviso = null; return k ? TEXTOS[k] : null; }

/* type=recovery: marca para a seção 1.5 (Nova senha). Não guarda token nenhum. */
export const setRecuperacao = () => { recuperacao = true; };
export const hasRecuperacao = () => recuperacao;
export const takeRecuperacao = () => { const r = recuperacao; recuperacao = false; return r; };

/* Lê o hash do Auth e devolve o aviso. Só olha type e error/error_code; os tokens não são lidos, guardados nem registrados. */
export function avisoDoHash(raw) {
  const p = new URLSearchParams(String(raw || '').replace(/^#/, ''));
  const type = p.get('type');
  const erro = p.get('error_code') || p.get('error');
  if (erro) return 'link_vencido'; /* otp_expired, access_denied ou qualquer outro erro */
  if (type === 'signup') return 'confirmado';
  if (type === 'recovery') return 'recuperacao';
  return null;
}

/* Vínculo (1.4): e-mail ainda não confirmado. A entrada abre direto em "Confirme seu e-mail" para este e-mail (só memória, uma vez). */
let naoConfirmado = null;
export const setNaoConfirmado = (email) => { naoConfirmado = typeof email === 'string' && email ? email : null; };
export function takeNaoConfirmado() { const e = naoConfirmado; naoConfirmado = null; return e; }
