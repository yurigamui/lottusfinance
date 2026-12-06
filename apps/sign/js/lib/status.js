/* Lottus Sign (2.1): status de um envelope, derivado só do que sign_env_list e sign_env_get devolvem.
   Função pura: sem DOM, sem armazenamento, sem relógio escondido (o "agora" vem de quem chama). Nunca lança.
   Devolve uma chave de STATUS (lib/ui.js) ou null quando o dado não prova nenhum status; statusTag(null) mostra "Status desconhecido". */

const tempo = (v) => (typeof v === 'string' && v !== '' ? Date.parse(v) : NaN);

export function statusDe(env, agora = Date.now()) {
  try {
    if (!env || typeof env !== 'object' || !Array.isArray(env.signers)) return null;
    const st = env.status;
    if (env.signers.some((s) => s && typeof s === 'object' && s.status === 'declined')) return 'recusado';
    if (st === 'completed') return 'assinado';
    if (st === 'cancelled') return 'cancelado';
    if (st === 'expired') return 'expirado';
    if (st !== 'open') return null;
    const vence = tempo(env.expires_at);
    if (Number.isFinite(vence) && Number.isFinite(agora) && vence < agora) return 'expirado'; /* igualdade não expira (o servidor usa <) */
    return env.signers.some((s) => s && typeof s === 'object' && s.status === 'signed') ? 'aguardando' : 'enviado';
  } catch (e) {
    return null;
  }
}
