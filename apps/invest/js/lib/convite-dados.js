/* Lottus Invest: consulta do convite com cache só em memória (por token), usada pelas telas 1.1 e 1.2.
   Voltar de outra tela não gasta o limite de consultas; recarregar a página refaz a chamada. Erro nunca é guardado. */
const cache = new Map();

export async function obterConvite(api, token, forcar) {
  const hit = !forcar && cache.get(token);
  if (hit) return hit;
  const r = await api.inviteGet(token);
  if (r.status !== 'error') cache.set(token, r);
  return r;
}

/* resultado já em memória, ou undefined (sem chamada de rede) */
export const peekConvite = (token) => cache.get(token);
