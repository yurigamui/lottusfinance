/* Lottus Invest, Evolução: formatos de data e eixo por fatiamento de texto (sem new Date: sem deslocamento de fuso). Só formata; nunca calcula valores. */
import { num } from './painel-fmt.js?v=b11646b22e';

const NBSP = '\u00a0';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})/;

/* AAAA-MM-DD -> "jan/26" ou '' */
export function mesAbrev(v) {
  const m = ISO.exec(typeof v === 'string' ? v : '');
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return MESES[Number(m[2]) - 1] + '/' + m[1].slice(2);
}
/* AAAA-MM-DD -> "jan/2026" ou '' */
export function mesAno(v) {
  const m = ISO.exec(typeof v === 'string' ? v : '');
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return MESES[Number(m[2]) - 1] + '/' + m[1];
}
/* chave do mês (AAAA-MM) ou '' */
export const chaveMes = (v) => { const m = ISO.exec(typeof v === 'string' ? v : ''); return m ? m[1] + '-' + m[2] : ''; };

const fmts = {};
/* rótulo do eixo Y: R$ 250.000.000 (dec = 0) ou R$ 2,50 (dec = 2) */
export function moedaEixo(v, dec) {
  const n = num(v);
  if (n === null) return '—';
  const f = fmts[dec] || (fmts[dec] = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return (n < 0 && Math.abs(n) > 0 ? '-' : '') + 'R$' + NBSP + f.format(Math.abs(n));
}
