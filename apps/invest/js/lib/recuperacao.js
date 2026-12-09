/* Seção 1.5: tokens do link de recuperação. Vivem SÓ em memória (nunca storage, URL, DOM ou console) e saem ao sair da rota #/nova-senha. */
let tokens = null;

export function setTokens(access, refresh) {
  const ok = (v) => typeof v === 'string' && v.length > 0 && v.length <= 4096;
  tokens = ok(access) && ok(refresh) ? { access, refresh } : null;
}
export const getTokens = () => tokens;
export const temTokens = () => tokens !== null;
export const limparTokens = () => { tokens = null; };
