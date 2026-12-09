/* Lottus Invest: formatos e validações de texto (sem dependências). A regra que vale é a do servidor. */

/* token do convite: "iv_" + 48 hexadecimais minúsculos */
export const INVITE_TOKEN_RE = /^iv_[0-9a-f]{48}$/;
export const isInviteToken = (v) => typeof v === 'string' && INVITE_TOKEN_RE.test(v);

/* texto vindo do servidor: só string não vazia; qualquer outra coisa vira '' */
export const str = (v) => (typeof v === 'string' ? v : '');

/* ---- e-mail e senha (adaptado do Sign; a regra que vale é a do servidor) ---- */
export const LIMITS = { email: 254, passwordMin: 10, passwordMaxBytes: 72 };
export const normEmail = (v) => String(v == null ? '' : v).trim().toLowerCase();
export function isEmail(v) {
  const s = String(v || '');
  return s.length > 0 && s.length <= LIMITS.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}
export const passwordMissing = (v) => Math.max(0, LIMITS.passwordMin - String(v || '').length);
/* L4: o Auth limita a senha a 72 bytes (UTF-8). Acento e emoji ocupam mais de 1 byte; o campo também tem maxlength de 72. */
export const passwordBytes = (v) => new TextEncoder().encode(String(v || '')).length;
export const passwordTooLong = (v) => passwordBytes(v) > LIMITS.passwordMaxBytes;
/* só espaços (ou vazia depois de aparar) não é senha */
export const passwordBlank = (v) => String(v || '').length > 0 && String(v).trim() === '';

/* e-mail mascarado para a tela "e-mail diferente": primeira letra do usuário e do domínio, o resto do domínio mantido (j***@e***.com) */
export function maskEmail(v) {
  const s = String(v || '').trim();
  const at = s.lastIndexOf('@');
  if (at < 1) return '';
  const user = s.slice(0, at); const dom = s.slice(at + 1);
  const dot = dom.indexOf('.');
  if (!dom || dot < 1) return '';
  return Array.from(user)[0] + '***@' + Array.from(dom)[0] + '***' + dom.slice(dot);
}
