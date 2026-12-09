/* Lottus Invest: limite de reenvio do e-mail de confirmação, só como conforto de uso (a defesa real é o limite do Auth).
   60 s entre envios e 3 por hora por navegador; os horários ficam em sessionStorage da aba (ou só em memória se bloqueado). */
import { safeStore } from './ui.js?v=20261209c';

const KEY = 'lottus.invest.reenvio';
const store = safeStore('sessionStorage');
export const ESPERA_MS = 60000;
export const JANELA_MS = 3600000;
export const MAX_POR_HORA = 3;
let mem = [];

function lista() {
  let a = null;
  try { a = JSON.parse(store.get(KEY) || 'null'); } catch (e) { a = null; }
  if (!Array.isArray(a)) a = mem;
  const agora = Date.now();
  return a.filter((t) => typeof t === 'number' && agora - t < JANELA_MS);
}

export const noReenviosNaHora = () => lista().length;
export const atingiuLimite = () => lista().length >= MAX_POR_HORA;
export function registrarEnvio() {
  const a = lista(); a.push(Date.now()); mem = a;
  store.set(KEY, JSON.stringify(a));
}
