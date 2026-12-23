/* Lottus Invest: CSV seguro para Excel em português do Brasil.
   - separador ';' e decimal com vírgula (o Excel pt-BR abre em colunas), BOM UTF-8 no início (acentos corretos), linhas separadas por CRLF;
   - proteção contra injeção de fórmula: texto que começa com = + - @ TAB ou CR ganha um apóstrofo na frente (nunca vira fórmula);
   - células com ; " ou quebra de linha vão entre aspas, com as aspas internas dobradas. Números não passam por essa regra (são formatados aqui, sem milhar). */
const SEP = ';';
const PERIGO = /^[=+\-@\t\r]/;
const fDec = new Intl.NumberFormat('pt-BR', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 8 });
const fQtd = new Intl.NumberFormat('pt-BR', { useGrouping: false, minimumFractionDigits: 0, maximumFractionDigits: 8 });

/* número (ou texto numérico) -> '1234,56'; vazio, nulo ou não finito -> '' */
export function numeroCsv(v, qtd) {
  if (v === null || v === undefined || v === '') return '';
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? (qtd ? fQtd : fDec).format(n) : '';
}

/* uma célula de TEXTO: neutraliza fórmula e escapa */
export function textoCsv(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (PERIGO.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/* linhas: matriz; cada célula é { n: número, q?: true } (numérica; q = quantidade, sem casas fixas), ou texto/nulo (texto). Devolve o arquivo inteiro, com BOM. */
export function montarCsv(cabecalho, linhas) {
  const cel = (c) => (c && typeof c === 'object' && 'n' in c ? numeroCsv(c.n, c.q === true) : textoCsv(c));
  return '\ufeff' + [cabecalho.map(textoCsv).join(SEP), ...linhas.map((l) => l.map(cel).join(SEP))].join('\r\n') + '\r\n';
}

/* baixa o texto como arquivo (Blob + link temporário; nada vai à rede). Devolve true se tentou baixar. */
export function baixarCsv(nome, texto) {
  try {
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; a.rel = 'noopener'; a.hidden = true;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch (e) { return false; }
}
