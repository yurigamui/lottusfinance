/* Lottus Invest, Painel: formatos de exibição (pt-BR). Só formata; o front NÃO soma, não converte e não recalcula valores (RN2.C). */
const NBSP = ' ';
const fMoeda = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fPu = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
const fQtd = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/* número ou texto numérico do servidor; qualquer outra coisa (null, NaN, Infinity, texto) vira null */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); return Number.isFinite(n) ? n : null; }
  return null;
}

/* R$ 1.234,56 (espaço inseparável depois do R$). Negativo: -R$ 1.234,56 (o sinal é parte do texto). Não finito: "—". */
export function moeda(v, f) {
  const n = num(v);
  if (n === null) return '—';
  const s = (f || fMoeda).format(Math.abs(n));
  return (n < 0 && /[1-9]/.test(s) ? '-' : '') + 'R$' + NBSP + s;
}
/* P.U.: de 2 a 8 casas, sem zeros à direita além de 2 */
export const pu = (v) => moeda(v, fPu);
export function quantidade(v) { const n = num(v); return n === null ? '—' : fQtd.format(n); }
/* true quando o valor é negativo e continua negativo depois de arredondado a 2 casas (classe .neg) */
export function negativo(v) { const n = num(v); return n !== null && n < 0 && /[1-9]/.test(fMoeda.format(Math.abs(n))); }
/* true quando o valor é exatamente zero (conferência de "vazio", não cálculo) */
export const zero = (v) => num(v) === 0;

/* AAAA-MM-DD (ou data com hora: só os 10 primeiros caracteres) -> dd/mm/aaaa, por fatiamento de texto (sem new Date: sem deslocamento de fuso). Inválida: ''. */
export function dataBr(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof v === 'string' ? v.slice(0, 10) : '');
  if (!m) return '';
  const mes = Number(m[2]); const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return '';
  return m[3] + '/' + m[2] + '/' + m[1];
}
/* AAAA-MM-DD válido (para o atributo datetime) ou '' */
export function dataIso(v) { return dataBr(v) ? String(v).slice(0, 10) : ''; }
