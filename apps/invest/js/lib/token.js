/* Lottus Invest: token do convite (RN17). Só em memória e em sessionStorage da aba; nunca localStorage, console ou URL externa. */
import { safeStore } from './ui.js?v=d29ef0dedf';
import { isInviteToken } from './fmt.js?v=d29ef0dedf';

const KEY = 'lottus.invest.convite';
const store = safeStore('sessionStorage');
let mem = null;
let blocked = false;

export function setToken(t) {
  mem = t;
  store.set(KEY, t);
  blocked = store.get(KEY) !== t; /* armazenamento bloqueado: fica só em memória */
}

export function getToken() {
  if (mem) return mem;
  const v = store.get(KEY);
  if (isInviteToken(v)) { mem = v; return v; }
  return null;
}

export function clearToken() { mem = null; blocked = false; store.del(KEY); }

export const storageBlocked = () => blocked;
