/* Lottus Sign 2.3 a 2.5 (Novo envio): lógica sem DOM. Leitura e validação do PDF no navegador, SHA-256, validadores de campo, chave de idempotência,
   tradução dos erros do envio e a INTERFACE ÚNICA de envio (enviarPdf): só ela conhece pdf_b64 (a 2.9 troca por Storage sem mexer nas telas).
   Carregado sob demanda (import()) pelo assistente. Nada aqui guarda PDF, CPF, e-mail ou nome de signatário em storage, URL ou console. */
import { envPage, classify, getSession, cfgDe, rpcError } from './api.js?v=20261203d';
import { safeStore } from './ui.js?v=20261203d';
import { normName, normEmail, isEmail, INVISIVEL, cpfOk, onlyDigits } from './fmt.js?v=20261203d';

export const MAX_BYTES = 10485760; /* 10 MB, como o servidor */
export const cp = (s) => Array.from(String(s == null ? '' : s)).length; /* pontos de código, como o char_length do servidor */
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

/* ---------- PDF ---------- */
/* Devolve { ok, bytes, tamanho, nomeArquivo, sha256, avisos[] } ou { ok:false, erro: 'grande'|'naopdf'|'vazio'|'leitura'|'crypto', tamanho? } (chaves, nunca texto).
   Ordem da spec RN3.2: tamanho ANTES de ler; tipo; vazio; leitura; cabeçalho %PDF-; SHA-256. Só o cabeçalho, o mínimo e o máximo bloqueiam; %%EOF e /Encrypt só avisam. */
export async function lerPdf(file) {
  const tam = file && typeof file.size === 'number' ? file.size : 0;
  const nomeArquivo = String((file && file.name) || '');
  if (tam > MAX_BYTES) return { ok: false, erro: 'grande', tamanho: tam };
  if (file.type && file.type !== 'application/pdf') return { ok: false, erro: 'naopdf' };
  if (tam < 100) return { ok: false, erro: 'vazio' };
  let buf;
  try { buf = await file.arrayBuffer(); } catch (e) { return { ok: false, erro: 'leitura' }; }
  const u8 = new Uint8Array(buf);
  if (u8.length < 5 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3], u8[4]) !== '%PDF-') return { ok: false, erro: 'naopdf' };
  const subtle = typeof crypto !== 'undefined' && crypto.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return { ok: false, erro: 'crypto' };
  let dig;
  try { dig = await subtle.digest('SHA-256', buf); } catch (e) { return { ok: false, erro: 'crypto' }; }
  const dec = new TextDecoder('latin1');
  const fim = dec.decode(u8.subarray(Math.max(0, u8.length - 4096)));
  const avisos = [];
  if (!/%%EOF/.test(fim.slice(-1024))) avisos.push('eof');
  if (/\/Encrypt/.test(dec.decode(u8.subarray(0, 4096))) || /\/Encrypt/.test(fim)) avisos.push('senha');
  return { ok: true, bytes: u8, tamanho: u8.length, nomeArquivo, sha256: hex(dig), avisos };
}

/* ---------- validadores (conforto: quem decide é o servidor). Devolvem o texto do erro ou '' ---------- */
const bad = (s) => INVISIVEL.test(s.normalize('NFC'));
export const MSG = {
  nomeVazio: 'Informe o nome do documento.', nome140: 'Use até 140 caracteres.', msg1000: 'Use até 1.000 caracteres.',
  sigNome: 'Informe o nome (mínimo de 3 caracteres).', invis: 'O nome tem caracteres que não podemos aceitar.', sigEmail: 'Informe um e-mail válido.',
  repetido: 'Este e-mail já está na lista.', sigCpf: 'Informe um CPF válido.', papel60: 'Use até 60 caracteres.', papelInvis: 'O papel tem caracteres que não podemos aceitar.',
  dias: 'Informe um número inteiro de 1 a 90.',
};
export const V = {
  nomeDoc(v) { const s = normName(v); return !s ? MSG.nomeVazio : cp(s) > 140 ? MSG.nome140 : bad(s) ? MSG.invis : ''; },
  msg(v) { return cp(v) > 1000 ? MSG.msg1000 : ''; },
  /* PD-10: razão social vale (1 palavra); mínimo 3 caracteres, ao menos uma letra, máximo 140, sem invisíveis */
  sigNome(v) { const s = normName(v); return cp(s) < 3 || !/\p{L}/u.test(s) ? MSG.sigNome : cp(s) > 140 ? MSG.nome140 : bad(s) ? MSG.invis : ''; },
  sigEmail(v) { return isEmail(normEmail(v)) ? '' : MSG.sigEmail; },
  sigCpf(v) { return cpfOk(v) ? '' : MSG.sigCpf; },
  papel(v) { const s = normName(v); return cp(s) > 60 ? MSG.papel60 : bad(s) ? MSG.papelInvis : ''; },
  dias(v) { const s = String(v == null ? '' : v).trim(); return /^\d{1,4}$/.test(s) && Number(s) >= 1 && Number(s) <= 90 ? '' : MSG.dias; },
};
export const dupEmails = (rows) => { /* índices de linhas com e-mail repetido (sem diferenciar maiúsculas) */
  const c = new Map(); for (const r of rows) { const e = normEmail(r.email); if (e) c.set(e, (c.get(e) || 0) + 1); }
  return rows.map((r, i) => (c.get(normEmail(r.email)) > 1 ? i : -1)).filter((i) => i >= 0);
};

/* ---------- idempotência (P2-02) ---------- */
/* Impressão digital do envio: hash de {sha256 do PDF, nome, arquivo, mensagem, ordem, dias, signatários}. Qualquer campo que mude muda a chave.
   Só o hash vai ao sessionStorage (nunca o PDF, o SHA do PDF, CPF, e-mail ou nome). */
export async function impressao(d) {
  const canon = JSON.stringify([d.sha256, d.nome, Array.from(String(d.nomeArquivo || '').trim()).slice(0, 200).join('') || 'documento.pdf', /* C2b-4: o nome do arquivo como o servidor o grava (trim, 200 pontos de código, vazio = documento.pdf) */ d.mensagem || '', !!d.sequencial, d.dias, d.signatarios.map((s) => [s.name, s.email, s.cpf, s.role || ''])]);
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canon)));
}
const store = safeStore('sessionStorage');
export const IDEM_KEY = 'lottus.sign.idem';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* C2b-1: a chave guardada é {fp, idem, t, u} (u = id da conta que a gerou). Registro de outra conta é ignorado E apagado; a saída voluntária (api.forgetAll) e a troca de usuário (router) também o apagam. */
function lerIdem(uid) {
  let v = null; try { v = JSON.parse(store.get(IDEM_KEY) || 'null'); } catch (e) { v = null; }
  if (v && v.u !== uid) { store.del(IDEM_KEY); return null; }
  return v;
}
/* Mesma impressão = mesma chave (mesmo depois de F5, na mesma aba, e da queda de sessão do MESMO usuário): o servidor reconhece o repasse e não cria outro envelope. Impressão nova = chave nova. */
export function chaveIdem(fp, uid) {
  const v = lerIdem(uid);
  if (v && v.fp === fp && UUID.test(String(v.idem)) && Date.now() - Number(v.t) < 20 * 3600e3) return v.idem; /* o servidor guarda a chave por 24 h */
  const idem = crypto.randomUUID();
  store.set(IDEM_KEY, JSON.stringify({ fp, idem, t: Date.now(), u: uid }));
  return idem;
}
export const soltarIdem = () => store.del(IDEM_KEY);

/* 2.3: criação do envelope. É fetch direto (como signOutOthers) porque o corpo pode ter ~14 MB e o limite de 15 s do timedFetch abortaria o envio com resultado
   indeterminado: aqui o limite é cfg.envioTimeoutMs (120 s). Só enviarPdf chama esta função. Lança Error com code, status e detail (nunca com o corpo). */
async function envCreate(p) {
  const cfg = cfgDe(); const sess = await getSession();
  if (!sess || !sess.access_token) { const e = new Error('not_authenticated'); e.status = 401; throw e; }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), Number(cfg.envioTimeoutMs) || 120000);
  let r; let txt;
  try {
    r = await fetch(String(cfg.supabaseUrl || '').replace(/\/$/, '') + '/rest/v1/rpc/sign_env_create', {
      method: 'POST', headers: { apikey: cfg.supabaseKey, authorization: 'Bearer ' + sess.access_token, 'content-type': 'application/json' }, body: JSON.stringify({ p }), signal: ctl.signal });
    txt = await r.text();
  } catch (x) { const e = new Error('network'); e.name = 'AuthRetryableFetchError'; e.status = 0; throw e; } finally { clearTimeout(t); }
  let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (x) { d = null; }
  if (!r.ok) throw rpcError(d && typeof d === 'object' ? d : {}, r.status);
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || typeof d.sha256 !== 'string') { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; e.status = 200; throw e; }
  return { id: d.id, sha256: d.sha256, replayed: d.replayed === true };
}

/* ---------- envio ---------- */
/* base64 sem laço de String.fromCharCode: FileReader.readAsDataURL sobre um Blob (não trava a página com 10 MB) */
const paraBase64 = (bytes) => new Promise((ok, no) => {
  const fr = new FileReader();
  fr.onload = () => { const s = String(fr.result); ok(s.slice(s.indexOf(',') + 1)); };
  fr.onerror = () => no(fr.error);
  fr.readAsDataURL(new Blob([bytes], { type: 'application/pdf' }));
});

/* INTERFACE ÚNICA. signatarios: [{ name, email, cpf (11 dígitos), role }] na ordem final. Devolve { id, sha256, replayed } ou lança Error (code, status, detail).
   O corpo leva exatamente: name, filename, message (só se houver), sequential, expires_days, signers, pdf_b64, idem. Nada do usuário logado (o dono vem do token). */
export async function enviarPdf({ bytes, nome, nomeArquivo, mensagem, signatarios, sequencial, dias, idem }) {
  const p = {
    name: nome, filename: Array.from(nomeArquivo || '').slice(0, 200).join('') || 'documento.pdf', sequential: !!sequencial, expires_days: Number(dias),
    signers: signatarios.map((s) => ({ name: s.name, email: s.email, cpf: onlyDigits(s.cpf), role: s.role || '' })), pdf_b64: await paraBase64(bytes), idem,
  };
  if (mensagem) p.message = mensagem;
  return envCreate(p);
}

/* ---------- erros ---------- */
const CODIGOS = ['identity_required', 'plan_limit', 'daily_limit', 'email_limit', 'account_suspended', 'invalid_pdf', 'invalid_name', 'invalid_signers', 'invalid_signer', 'duplicate_signer',
  'profile_incomplete', 'sha256_mismatch', 'invalid_message', 'invalid_expires', 'invalid_sequential', 'invalid_idem', 'idem_mismatch'];
/* Casa o código do servidor; senão devolve classify(e): sessao | mfa | naoconfirmado | limite | rede | geral. classify (compartilhado) não muda. */
export function classifyEnvio(e) {
  const msg = String((e && e.message) || '');
  for (const k of CODIGOS) if (new RegExp('\\b' + k + '\\b').test(msg)) return k;
  const c = classify(e);
  /* C2b-2: 403 ou 42501 é "sem permissão": nada foi criado, não é resultado indeterminado (não confere a lista nem diz "tentar de novo") */
  return c === 'geral' && e && (e.status === 403 || String(e.code) === '42501') ? 'semPermissao' : c;
}

/* D2.5-e: resultado indeterminado. Procura na lista um envelope criado agora (mesmo código de 24 caracteres do SHA-256, mesmo número de signatários).
   A janela é a do clique de Enviar (menos 1 min de tolerância de relógio), dentro dos 10 min da spec. Não achou NÃO prova que falhou: a nova tentativa usa a mesma chave. */
export async function localizarEnvio({ sha256, n, desde }) {
  const d = await envPage({ limit: 10 });
  const it = d.items.find((x) => x && x.code === sha256.slice(0, 24) && Array.isArray(x.signers) && x.signers.length === n && Date.parse(x.created_at) >= desde - 60000 && Date.now() - Date.parse(x.created_at) < 600000);
  return it ? { id: String(it.id) } : null;
}
