/* Lottus Invest: registro do aceite dos Termos e da Política (seção 1.2). Só em memória e em sessionStorage da aba.
   Ele só é gravado no banco por invest_accept_terms depois do vínculo (seção 1.4): aqui nenhuma RPC é chamada. */
import { safeStore } from './ui.js?v=b11646b22e';

const KEY = 'lottus.invest.aceite';
const store = safeStore('sessionStorage');
let mem = null;

/* versões lidas de config.js ([preencher] até o jurídico publicar) */
export function registrarAceite(cfg) {
  const c = cfg || {};
  mem = { terms: c.termsVersion || '[preencher]', privacy: c.privacyVersion || '[preencher]', at: new Date().toISOString() };
  store.set(KEY, JSON.stringify(mem));
  return mem;
}

export function getAceite() {
  if (mem) return mem;
  try { const v = JSON.parse(store.get(KEY) || 'null'); if (v && typeof v === 'object') { mem = v; return v; } } catch (e) { /* valor inválido: sem aceite */ }
  return null;
}

export function limparAceite() { mem = null; store.del(KEY); }
