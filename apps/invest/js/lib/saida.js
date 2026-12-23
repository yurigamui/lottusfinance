/* Lottus Invest: limpeza total ao sair (seção 1.6). Estado em memória, aceite, token do convite e todo storage do Invest,
   exceto os contadores de reenvio e de recuperação (a defesa contra repetição não some ao sair). */
import { limparEstado } from './estado.js?v=b11646b22e';
import { limparAceite } from './aceite.js?v=b11646b22e';
import { clearToken } from './token.js?v=b11646b22e';
import { KEY_REENVIO, KEY_RECUPERAR } from './reenvio.js?v=b11646b22e';

const PREFIXO = 'lottus.invest.';
const MANTER = [KEY_REENVIO, KEY_RECUPERAR];

export function limparTudo() {
  limparEstado(); limparAceite(); clearToken();
  for (const kind of ['localStorage', 'sessionStorage']) {
    let s = null;
    try { s = window[kind]; } catch (e) { s = null; }
    if (!s) continue;
    try {
      const ks = [];
      for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(PREFIXO) && !MANTER.includes(k)) ks.push(k); }
      ks.forEach((k) => s.removeItem(k));
    } catch (e) { /* sem armazenamento */ }
  }
}
