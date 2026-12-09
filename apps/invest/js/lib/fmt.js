/* Lottus Invest: formatos e validações de texto (sem dependências). A regra que vale é a do servidor. */

/* token do convite: "iv_" + 48 hexadecimais minúsculos */
export const INVITE_TOKEN_RE = /^iv_[0-9a-f]{48}$/;
export const isInviteToken = (v) => typeof v === 'string' && INVITE_TOKEN_RE.test(v);

/* texto vindo do servidor: só string não vazia; qualquer outra coisa vira '' */
export const str = (v) => (typeof v === 'string' ? v : '');
