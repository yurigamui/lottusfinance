/* Lottus Sign: validação e normalização de texto (sem dependências). A regra que vale é a do servidor. */
export const LIMITS = { email: 254, name: 140, passwordMin: 10 };

export function normEmail(v) { return String(v == null ? '' : v).trim().toLowerCase(); }

export function isEmail(v) {
  const s = String(v || '');
  return s.length > 0 && s.length <= LIMITS.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

export function normName(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

/* A14-B3 e C2-12 (A12-M2): faixas de invisíveis, controles, espaços especiais e marcas que o servidor recusa no nome (lista de permissão em _sign_name_ok); só conforto: quem decide é o servidor */
export const INVISIVEL = /(?! )[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zs}\p{Zl}\p{Zp}\p{M}\u00AA\u00BA\u115F\u1160\u2800\u3164\uFFA0]/u; /* categorias recusadas pelo servidor (auditoria 1.6 M2/B3); o espaço comum é a exceção */

export function nameOk(v) {
  const s = normName(v);
  const w = s.normalize('NFC').split(' ').filter(Boolean);
  return !INVISIVEL.test(s.normalize('NFC')) && s.length >= 3 && s.length <= LIMITS.name && w.length >= 2 && w.every((x) => /\p{L}/u.test(x)); /* 2+ palavras, cada uma com uma letra (como o servidor) */
}

/* ---- CPF e celular (seção 1.4). O servidor é a autoridade; aqui só conforto de uso. ---- */
export const onlyDigits = (v) => String(v == null ? '' : v).replace(/\D/g, '');

/* 11 dígitos, sem sequência repetida, com os dois dígitos verificadores (mesma regra do servidor, _cpf_ok) */
export function cpfOk(v) {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/* máscara só visual: 000.000.000-00 (aceita menos de 11 dígitos enquanto se digita) */
export function fmtCpf(v) {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/^(\d{3})(\d{1,3})?(\d{1,3})?(\d{1,2})?$/, (m, a, b, c, e) => a + (b ? '.' + b : '') + (c ? '.' + c : '') + (e ? '-' + e : ''));
}

/* CPF travado: mostra só os 6 dígitos do meio (•••.456.789-••) */
export function maskCpf(v) {
  const d = onlyDigits(v);
  return d.length === 11 ? '•••.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-••' : '';
}

/* V6-05: o titular do certificado (ex.: "CN=NOME:12345678909") nunca mostra o CPF inteiro; mesma regra do servidor (_sign_mask_cpf_text).
   Só troca sequências de 11 dígitos (com ou sem pontuação); CNPJ de 14 dígitos fica como está. */
export function maskSubject(v) {
  return String(v == null ? '' : v).replace(/(?<!\d)\d{3}\.?(\d{3})\.?(\d{3})-?\d{2}(?!\d)/g, '•••.$1.$2-••');
}

/* celular com código do país (5511987651234) -> (11) •••••-1234; só DDD e os 4 últimos dígitos aparecem */
export function maskPhone(v) {
  let d = onlyDigits(v);
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  if (d.length < 8) return d ? '•••' + d.slice(-2) : '';
  const ddd = d.length >= 10 ? '(' + d.slice(0, 2) + ') ' : '';
  return ddd + (d.length - (ddd ? 2 : 0) >= 9 ? '•••••' : '••••') + '-' + d.slice(-4);
}

export function passwordMissing(v) { return Math.max(0, LIMITS.passwordMin - String(v || '').length); }

/* ---- 2.1: datas e contagens para a lista. Data inválida ou ausente vira "—" (nunca "Invalid Date" nem "NaN"). ---- */
let fmtDia = null;
export function fmtDataBR(v) {
  if (typeof v !== 'string' || v === '') return '—';
  const t = Date.parse(v);
  if (!Number.isFinite(t)) return '—';
  try {
    if (!fmtDia) fmtDia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
    return fmtDia.format(t);
  } catch (e) { return '—'; }
}

/* milhar com ponto: 1000 -> 1.000 */
export function fmtMilhar(n) { return String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/* 2.3: tamanho de arquivo em pt-BR (1 MB = 1.048.576 bytes, como o servidor). cima=true arredonda para cima (mensagem de arquivo grande demais: nunca "10,0 MB. O limite é 10 MB.") */
export function fmtTamanho(bytes, cima) {
  const n = Math.max(0, Math.trunc(Number(bytes) || 0));
  if (n < 1024) return `${n} bytes`;
  const v = (x) => ((cima ? Math.ceil(x * 10) : Math.round(x * 10)) / 10).toFixed(1).replace('.', ',');
  const kb = n / 1024;
  return kb < 1023.95 ? `${v(kb)} KB` : `${v(n / 1048576)} MB`;
}

/* 2.2: data e hora "dd/mm/aaaa HH:mm" (America/Sao_Paulo). Ausente ou inválida vira "—". */
let fmtDH = null;
export function fmtDataHoraBR(v) {
  const t = typeof v === 'string' && v !== '' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t)) return '—';
  try {
    if (!fmtDH) fmtDH = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(fmtDH.formatToParts(t).map((x) => [x.type, x.value]));
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
  } catch (e) { return '—'; }
}
/* HH:mm do horário de Brasília (rótulo "Informações lidas às") */
export function fmtHoraBR(t) {
  const n = typeof t === 'number' ? t : Date.parse(t);
  return Number.isFinite(n) ? fmtDataHoraBR(new Date(n).toISOString()).slice(11) : '—';
}
