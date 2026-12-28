/* Lottus Invest: acesso ao Supabase. Nada é registrado em console; senha, e-mail, tokens e sessão nunca saem daqui para log, DOM ou URL.
   Dois clientes: `sb` guarda a sessão (localStorage, chave própria) e serve a entrada, a sessão e o MFA; `sa` nunca guarda sessão e serve as chamadas
   anônimas (convite, cadastro, reenvio), para que um cadastro nunca escreva uma sessão no armazenamento compartilhado com as outras abas. */
let sb = null;
let sa = null;
let store = null;
let storageOk = false;
let cfg = {};
export const AUTH_KEY = 'lottus.invest.auth';

function timedFetch(url, opts) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), Number(cfg.timeoutMs) || 15000);
  const parent = opts && opts.signal;
  if (parent) parent.addEventListener('abort', () => ctl.abort());
  return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
}

/* localStorage se funcionar; senão memória da aba (a sessão vale só nesta aba e a tela avisa) */
function pickStorage() {
  try {
    const k = '__lottus_probe';
    window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k);
    storageOk = true;
    return window.localStorage;
  } catch (e) {
    storageOk = false;
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  }
}

const common = { global: { fetch: timedFetch } };
/* detectSessionInUrl é sempre false: nenhuma sessão nasce do hash da URL (o link do e-mail só traz o usuário até aqui; ele entra com e-mail e senha) */
const makeAuth = () => window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, Object.assign({ auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: AUTH_KEY, storage: store } }, common));
const makeAnon = () => window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, Object.assign({ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lottus.invest.anon' } }, common));

export function initApi(config) {
  cfg = config || {};
  store = pickStorage();
  sb = makeAuth();
  sa = makeAnon();
}

/* false quando o navegador bloqueia o localStorage (a sessão fica só na aba) */
export const armazenamentoOk = () => storageOk;
/* há algo guardado em lottus.invest.auth? (evita requisição à toa quando não há sessão) */
export function temSessaoGuardada() { try { return store.getItem(AUTH_KEY) != null; } catch (e) { return false; } }

export const getConfig = () => cfg;

/* invest_invite_get(p_token), pública. Devolve { status: 'ok', invite: { name, email, fund } } | { status: 'unavailable' } | { status: 'error' }.
   null do servidor = indisponível (inválido, vencido, usado e limite excedido são indistinguíveis). */
export async function inviteGet(token) {
  let res;
  try { res = await sa.rpc('invest_invite_get', { p_token: token }); } catch (e) { return { status: 'error' }; }
  if (!res || res.error) return { status: 'error' };
  const d = res.data;
  if (d == null) return { status: 'unavailable' };
  if (typeof d !== 'object' || Array.isArray(d)) return { status: 'unavailable' };
  const name = typeof d.name === 'string' ? d.name.trim() : '';
  const email = typeof d.email === 'string' ? d.email.trim() : '';
  const fund = typeof d.fund === 'string' ? d.fund.trim() : '';
  if (!name && !email && !fund) return { status: 'unavailable' };
  return { status: 'ok', invite: { name, email, fund } };
}

/* Destino do link do e-mail: a entrada, nunca o convite (o token do convite não viaja pelo Auth). */
const redirectTo = () => location.origin + '/#/entrar';

/* Descarta qualquer sessão que o Auth tenha devolvido (confirmação de e-mail desligada no painel): encerra localmente
   e, se o encerramento falhar, troca o cliente por um novo (a sessão vivia só na memória do cliente antigo). */
async function dropSession() {
  try { await sa.auth.signOut({ scope: 'local' }); } catch (e) { /* o cliente novo abaixo garante */ }
  sa = makeAnon();
}

/* Classifica o erro do Auth sem expor a mensagem crua: limite | senha | existe | credenciais | naoconfirmado | codigo | rede | geral */
export function classify(e) {
  if (!e) return null;
  const code = String(e.code || e.error_code || '');
  const msg = String(e.message || '');
  const st = e.status;
  if (st === 429 || /over_\w*rate_limit|rate.?limit|too many/i.test(code + ' ' + msg)) return 'limite';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'credenciais';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return 'naoconfirmado';
  if (/^mfa_(verification|challenge)/.test(code) || code === 'mfa_verification_failed') return 'codigo';
  if (code === 'weak_password' || /password should be|weak password|password is too/i.test(msg)) return 'senha';
  if (code === 'user_already_exists' || /already registered|already been registered/i.test(msg)) return 'existe';
  if (e.name === 'AuthRetryableFetchError' || st === 0 || st >= 500 || (!st && /fetch|network|abort|load failed/i.test(msg))) return 'rede';
  return 'geral';
}

/* signUp: devolve { kind } com kind = 'ok' | 'sessao' | 'limite' | 'senha' | 'rede' | 'geral'. Nunca lança, nunca devolve a mensagem do Auth.
   'existe' vira 'ok': a tela é a mesma de e-mail novo (sem enumeração de e-mail). A senha só vai no corpo desta chamada. */
export async function signUp(email, password) {
  let res;
  try { res = await sa.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.data && res.data.session) { await dropSession(); return { kind: 'sessao' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: k === 'existe' ? 'ok' : k }; }
  return { kind: 'ok' };
}

/* ---------- entrada (seção 1.3) ---------- */
/* signInWithPassword: { kind } = 'ok' | 'credenciais' | 'naoconfirmado' | 'limite' | 'rede' | 'geral'. Nunca lança nem devolve a mensagem do Auth.
   E-mail inexistente e senha errada chegam do Auth como o mesmo erro (invalid_credentials): a tela também é a mesma. */
export async function signIn(email, password) {
  let res;
  try { res = await sb.auth.signInWithPassword({ email, password }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: ['credenciais', 'naoconfirmado', 'limite', 'rede'].includes(k) ? k : 'geral' }; }
  if (!res || !res.data || !res.data.session) return { kind: 'geral' };
  return { kind: 'ok' };
}

/* Sessão válida (não expirada; o cliente renova com o refresh token se preciso) ou null. Nunca expõe o token a quem chama além do objeto. */
export async function getSession() {
  try { const { data } = await sb.auth.getSession(); return data && data.session ? data.session : null; } catch (e) { return null; }
}

/* nível de garantia do MFA lido do próprio JWT (sem rede): { current, next } ou null.
   Só UX (decide cedo se mostra o passo do código). A barreira real é do servidor: invest_me, invest_legal_pending e invest_accept_terms respondem
   'mfa_required' a sessão aal1 de quem tem fator verificado (I-024), e as telas levam ao passo do código e repetem a chamada. */
export async function mfaNivel() {
  try {
    const r = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!r || r.error || !r.data) return null;
    return { current: r.data.currentLevel, next: r.data.nextLevel };
  } catch (e) { return null; }
}
export const mfaPendente = (n) => !!n && n.next === 'aal2' && n.current === 'aal1';

/* 'ok' (sessão completa) | 'mfa' (senha certa, falta o código) | 'nenhum' */
export async function acesso() {
  const s = await getSession();
  if (!s) return 'nenhum';
  return mfaPendente(await mfaNivel()) ? 'mfa' : 'ok';
}

/* id do fator TOTP verificado do usuário (da própria sessão; sem a lista, 1 consulta ao Auth) ou null */
export async function mfaFatorId() {
  const s = await getSession();
  let fs = s && s.user && Array.isArray(s.user.factors) ? s.user.factors : null;
  if (!fs) {
    try { const r = await sb.auth.mfa.listFactors(); fs = r && r.data && Array.isArray(r.data.totp) ? r.data.totp : []; } catch (e) { fs = []; }
  }
  const f = fs.find((x) => x && x.factor_type === 'totp' && x.status === 'verified');
  return f ? f.id : null;
}

/* desafio e verificação do código: { kind } = 'ok' | 'codigo' | 'limite' | 'rede' | 'geral' */
export async function mfaVerify(factorId, code) {
  let res;
  try { res = await sb.auth.mfa.challengeAndVerify({ factorId, code }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) {
    const k = classify(res.error);
    if (k === 'limite' || k === 'rede' || k === 'codigo') return { kind: k };
    return { kind: res.error.status === 400 || res.error.status === 422 ? 'codigo' : 'geral' };
  }
  return { kind: 'ok' };
}

/* encerra a sessão só neste navegador. Se o Auth não responder, a chave guardada é apagada à mão (a tela nunca fica presa à sessão). */
export async function signOutLocal() {
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* apagado abaixo */ }
  try { store.removeItem(AUTH_KEY); } catch (e) { /* sem armazenamento */ }
}

/* reenvio do e-mail de confirmação: { kind } = 'ok' | 'limite' | 'rede' | 'geral' */
export async function resend(email) {
  let res;
  try { res = await sa.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo() } }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: k === 'existe' || k === 'senha' ? 'geral' : k }; }
  return { kind: 'ok' };
}

/* ---------- vínculo (seção 1.4) ---------- */
/* Chamadas com a sessão (cliente `sb`). Nenhuma recebe id de usuário. O servidor responde só com a mensagem do erro (forbidden, invite_unavailable,
   email_not_confirmed, version_unavailable, mfa_required, terms_pending). Sessão recusada (401/JWT) vira 'sessao'; rede, 500, timeout e resposta fora do formato viram 'rede'. */
const MSGS = ['invite_unavailable', 'email_not_confirmed', 'forbidden', 'version_unavailable', 'mfa_required', 'terms_pending', 'terms_unavailable', 'invalid_year'];
/* erros que as telas tratam à parte: o passo do código (aal2) e o aceite pendente */
const EXTRA = ['mfa_required', 'terms_pending'];
function rpcKind(e) {
  const msg = String(e && e.message ? e.message : '').trim();
  if (MSGS.includes(msg)) return msg;
  if (e && (e.status === 401 || /^PGRST30\d$/.test(String(e.code || '')) || /jwt/i.test(msg))) return 'sessao';
  return 'rede';
}
/* terms_unavailable (nenhuma versão de Termos/Privacidade publicada) só tem tela própria no Painel (2.3). Para as demais chamadas (Parte 1) continua valendo como falha de serviço: 'rede'. */
async function rpcSessao(nome, args, { termosIndisponivel } = {}) {
  let res;
  try { res = await sb.rpc(nome, args); } catch (e) { return { kind: 'rede' }; }
  if (!res) return { kind: 'rede' };
  /* servidor: true quando o servidor respondeu 5xx (a tela usa o texto de "serviço com problema"; sem resposta é "conexão"). O kind continua 'rede'. */
  if (res.error) { let k = rpcKind(res.error); if (k === 'terms_unavailable' && !termosIndisponivel) k = 'rede'; return k === 'rede' && typeof res.status === 'number' && res.status >= 500 ? { kind: 'rede', servidor: true } : { kind: k }; }
  if (typeof res.status === 'number' && (res.status < 200 || res.status > 299)) return res.status === 401 ? { kind: 'sessao' } : { kind: 'rede', servidor: res.status >= 500 }; /* erro sem corpo (502 do proxy): nunca conta como sucesso */
  return { kind: 'ok', data: res.data };
}

/* invest_claim(p_token?): { kind } = 'ok' | 'invite_unavailable' | 'email_not_confirmed' | 'forbidden' | 'sessao' | 'rede' (o servidor não exige aal2 aqui; mfa_required e terms_pending passam adiante por segurança). Sem token, vale o vínculo por e-mail (RN6). */
export async function claim(token) {
  const r = await rpcSessao('invest_claim', token ? { p_token: token } : {});
  if (r.kind !== 'ok') return { kind: r.kind === 'version_unavailable' ? 'rede' : r.kind };
  return { kind: 'ok' };
}

/* invest_me(): { kind: 'ok', me: { name, funds, pending: [{kind, version}] } } | { kind } = 'forbidden' | 'sessao' | 'mfa_required' | 'terms_pending' | 'rede'. E-mail do servidor não é guardado. */
export async function me() {
  const r = await rpcSessao('invest_me', {});
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { kind: 'rede' };
  const funds = Array.isArray(d.funds) ? d.funds.filter((x) => typeof x === 'string') : [];
  const pend = Array.isArray(d.pending_legal) ? d.pending_legal : null;
  if (!pend) return { kind: 'rede' };
  const pending = [];
  for (const x of pend) {
    if (!x || typeof x.kind !== 'string' || typeof x.version !== 'string') return { kind: 'rede' };
    pending.push({ kind: x.kind, version: x.version });
  }
  return { kind: 'ok', me: { name: typeof d.name === 'string' ? d.name : '', funds, pending } };
}

/* invest_accept_terms(p_terms_version?, p_privacy_version?), aceite parcial e idempotente. Recebe { terms, privacy } e envia SOMENTE as chaves informadas
   (as versões vêm de pending_legal; nunca de config.js). Sem nenhuma versão não há chamada: { kind: 'version_unavailable' } sem rede.
   { kind: 'ok', pending: [{kind, version}] (o pending_legal do retorno) } | { kind } = 'version_unavailable' | 'forbidden' | 'sessao' | 'mfa_required' | 'terms_pending' | 'rede' */
export async function acceptTerms({ terms, privacy } = {}) {
  const args = {};
  if (typeof terms === 'string' && terms) args.p_terms_version = terms;
  if (typeof privacy === 'string' && privacy) args.p_privacy_version = privacy;
  if (!Object.keys(args).length) return { kind: 'version_unavailable' };
  const r = await rpcSessao('invest_accept_terms', args);
  if (r.kind !== 'ok') return { kind: r.kind, servidor: !!r.servidor };
  const pend = parseLegal(r.data && typeof r.data === 'object' ? r.data.pending_legal : null);
  return pend ? { kind: 'ok', pending: pend } : { kind: 'rede', servidor: false }; /* sem pending_legal válido: o aceite é idempotente, a tela repete */
}

/* [{kind, version}] válido ou null */
function parseLegal(arr) {
  if (!Array.isArray(arr)) return null;
  const out = [];
  for (const x of arr) {
    if (!x || typeof x.kind !== 'string' || typeof x.version !== 'string') return null;
    out.push({ kind: x.kind, version: x.version });
  }
  return out;
}

/* invest_legal_pending() (seção 1.8): { kind: 'ok', pending: [{kind, version}] } | { kind } = 'forbidden' | 'sessao' | 'mfa_required' | 'rede' (com servidor: true no 5xx). Nada é guardado aqui. */
export async function legalPending() {
  const r = await rpcSessao('invest_legal_pending', {});
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'mfa_required'].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const pending = parseLegal(r.data);
  return pending ? { kind: 'ok', pending } : { kind: 'rede' };
}

/* ---------- painel (seções 2.3 a 2.7) ---------- */
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const txt = (v) => typeof v === 'string';
/* numérico para exibir: número ou texto numérico; qualquer outra coisa o front mostra como "—" (o formato decide, nunca recalcula) */
const numOk = (v) => v === null || v === undefined || typeof v === 'number' || typeof v === 'string';
const dataOuNula = (v) => v === null || v === undefined || typeof v === 'string';
const TIPOS = ['redemption', 'interest', 'maturity'];

/* Cada chave da resposta é validada sozinha: chave inválida vira null (a tela mostra erro só daquela parte). Linhas fora do formato invalidam a parte inteira. */
function lista(arr, linha) {
  if (!Array.isArray(arr)) return null;
  const out = [];
  for (const x of arr) { const l = obj(x) ? linha(x) : null; if (!l) return null; out.push(l); }
  return out;
}
const fundoDe = (x) => (txt(x.fund_id) && x.fund_id ? { fundId: x.fund_id, fund: txt(x.fund) ? x.fund : '' } : null);

/* invest_painel(p_funder?): { kind: 'ok', data } | { kind } = 'sessao' | 'forbidden' | 'mfa_required' | 'terms_pending' | 'terms_unavailable' | 'rede' | 'invalido'.
   p_funder é só filtro (o servidor confere contra os vínculos da sessão). Nada é guardado aqui. */
export async function painel(funderId) {
  const r = await rpcSessao('invest_painel', typeof funderId === 'string' && funderId ? { p_funder: funderId } : {}, { termosIndisponivel: true });
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'terms_unavailable', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!obj(d) || !txt(d.as_of)) return { kind: 'invalido' };
  const funds = lista(d.funds, (x) => (txt(x.id) && x.id && txt(x.name) ? { id: x.id, name: x.name } : null));
  if (!funds || (d.selected != null && !txt(d.selected))) return { kind: 'invalido' };
  const totals = lista(d.totals, (x) => { const f = fundoDe(x); return f && numOk(x.positions) && numOk(x.value) && numOk(x.invested) && numOk(x.gain) && numOk(x.interest_paid) ? { ...f, positions: x.positions, value: x.value, invested: x.invested, gain: x.gain, interestPaid: x.interest_paid } : null; });
  /* defesa: cotas (kind != 'debenture') nunca entram, mesmo que o servidor mande */
  const positions = lista(d.positions, (x) => { const f = fundoDe(x); return f && txt(x.series) && txt(x.kind) && numOk(x.quantity) && numOk(x.pu) && numOk(x.value) && dataOuNula(x.maturity) ? { ...f, seriesId: x.series_id, series: x.series, kind: x.kind, quantity: x.quantity, pu: x.pu, value: x.value, maturity: x.maturity || null } : null; });
  const upcoming = lista(d.upcoming, (x) => (txt(x.date) && TIPOS.includes(x.type) && txt(x.series) && numOk(x.net) ? { date: x.date, type: x.type, fundId: txt(x.fund_id) ? x.fund_id : '', fund: txt(x.fund) ? x.fund : '', series: x.series, net: x.net === undefined ? null : x.net, overdue: x.overdue === true } : null));
  const notices = Array.isArray(d.notices) ? d.notices.filter(obj).map((x) => ({ code: txt(x.code) ? x.code : '', fundId: txt(x.fund_id) ? x.fund_id : '', fund: txt(x.fund) ? x.fund : '', count: Number.isInteger(x.count) ? x.count : 0, since: txt(x.since) ? x.since : '' })) : null;
  const tr = obj(d.truncated) ? d.truncated : {}; const li = obj(d.limits) ? d.limits : {};
  return { kind: 'ok', data: {
    asOf: d.as_of, selected: d.selected || null, funds, totals,
    positions: positions ? positions.filter((p) => p.kind === 'debenture') : null, upcoming, notices,
    truncated: { positions: tr.positions === true, upcoming: tr.upcoming === true }, limits: { positions: li.positions, upcoming: li.upcoming },
  } };
}

/* ---------- evolução (Parte 3) ---------- */
const PERIODOS = ['6m', '12m', '24m', 'all'];
const dataIsoOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
const nOuNulo = (v) => (v === null || v === undefined ? null : v);
const cnt = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

/* um bloco (fundo ou série): pontos em ordem crescente de data, fluxos por mês, totais do período. Formato inválido: null (a resposta toda vira 'invalido'). */
function blocoEvolucao(x) {
  if (!obj(x) || !txt(x.fund_id) || !x.fund_id || !Array.isArray(x.points) || !Array.isArray(x.flows)) return null;
  const points = []; let ant = '';
  for (const p of x.points) {
    if (!obj(p) || !dataIsoOk(p.date) || !numOk(p.value) || !numOk(p.invested) || !numOk(p.quantity)) return null;
    const d = p.date.slice(0, 10);
    if (d <= ant) return null; /* datas repetidas ou fora de ordem */
    ant = d;
    points.push({ date: d, value: nOuNulo(p.value), invested: nOuNulo(p.invested), quantity: nOuNulo(p.quantity) });
  }
  const flows = [];
  for (const f of x.flows) {
    if (!obj(f) || !dataIsoOk(f.month) || !numOk(f.contributions) || !numOk(f.redemptions_net) || !numOk(f.interest_net)) return null;
    flows.push({ month: f.month.slice(0, 7), contributions: nOuNulo(f.contributions), redemptions: nOuNulo(f.redemptions_net), interest: nOuNulo(f.interest_net) });
  }
  const t = obj(x.period_totals) && numOk(x.period_totals.contributions) && numOk(x.period_totals.redemptions_net) && numOk(x.period_totals.interest_net)
    ? { contributions: nOuNulo(x.period_totals.contributions), redemptions: nOuNulo(x.period_totals.redemptions_net), interest: nOuNulo(x.period_totals.interest_net) } : null;
  const u = obj(x.undated_paid) ? x.undated_paid : {};
  return { fundId: x.fund_id, fund: txt(x.fund) ? x.fund : '', seriesId: txt(x.series_id) ? x.series_id : null, series: txt(x.series) ? x.series : '', status: x.status === 'closed' ? 'closed' : 'open',
    pending: cnt(x.pending_redemptions), points, flows, totals: t, undated: cnt(u.contributions) + cnt(u.redemptions) };
}

/* invest_evolucao(p_funder?, p_period, p_series?): { kind: 'ok', data } | { kind } = 'sessao' | 'forbidden' | 'mfa_required' | 'terms_pending' | 'terms_unavailable' | 'rede' | 'invalido'.
   p_funder e p_series são só filtros (o servidor confere contra os vínculos da sessão). 'busy' e 'invalid_period' viram 'rede' (a tela oferece "Tentar de novo"). Nada é guardado aqui. */
export async function evolucao({ funder, period, series } = {}) {
  const args = { p_period: PERIODOS.includes(period) ? period : '12m' };
  if (typeof funder === 'string' && funder) args.p_funder = funder;
  if (typeof series === 'string' && series) args.p_series = series;
  const r = await rpcSessao('invest_evolucao', args, { termosIndisponivel: true });
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'terms_unavailable', 'invalid_year', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!obj(d) || !dataIsoOk(d.as_of) || !obj(d.period) || !txt(d.period.key)) return { kind: 'invalido' };
  const funds = lista(d.funds, (x) => (txt(x.id) && x.id && txt(x.name) ? { id: x.id, name: x.name } : null));
  if (!funds || (d.selected != null && !txt(d.selected)) || (d.selected_series != null && !txt(d.selected_series))) return { kind: 'invalido' };
  const sl = lista(d.series_list, (x) => (txt(x.series_id) && x.series_id && txt(x.fund_id) && txt(x.series) ? { seriesId: x.series_id, fundId: x.fund_id, fund: txt(x.fund) ? x.fund : '', series: x.series, status: x.status === 'closed' ? 'closed' : 'open' } : null));
  let blocos;
  if (d.selected_series) { const b = blocoEvolucao(d.series_data); blocos = b ? [b] : null; } else blocos = lista(d.totals_series, blocoEvolucao);
  if (!sl || !blocos) return { kind: 'invalido' };
  const tr = obj(d.truncated) ? d.truncated : {}; const li = obj(d.limits) ? d.limits : {};
  return { kind: 'ok', data: {
    asOf: d.as_of.slice(0, 10), selected: d.selected || null, selectedSeries: d.selected_series || null,
    period: { key: d.period.key, points: Number.isInteger(d.period.points) ? d.period.points : 0 },
    funds, seriesList: sl, blocos, truncated: { points: tr.points === true, series: tr.series === true }, limits: { series: li.series },
  } };
}

/* ---------- movimentações (extrato) ---------- */
const KINDS_MOV = ['aporte', 'resgate', 'juros'];
const STATUS_MOV = ['paid', 'pending'];
/* invest_movimentos(p_funder, p_series, p_from, p_to, p_kind, p_limit, p_offset): { kind: 'ok', data } | { kind } = 'sessao' | 'forbidden' | 'mfa_required' | 'terms_pending' | 'terms_unavailable' | 'rede' | 'invalido'.
   Todos os parâmetros são só filtros (o servidor confere contra os vínculos da sessão). 'invalid_kind', 'invalid_period' e 'busy' viram 'rede'. Nada é guardado aqui. */
export async function movimentos({ funder, series, from, to, tipo, limit, offset } = {}) {
  const args = {};
  if (typeof funder === 'string' && funder) args.p_funder = funder;
  if (typeof series === 'string' && series) args.p_series = series;
  if (dataIsoOk(from)) args.p_from = from.slice(0, 10);
  if (dataIsoOk(to)) args.p_to = to.slice(0, 10);
  if (KINDS_MOV.includes(tipo)) args.p_kind = tipo;
  if (Number.isInteger(limit) && limit > 0) args.p_limit = Math.min(limit, 100);
  if (Number.isInteger(offset) && offset > 0) args.p_offset = offset;
  const r = await rpcSessao('invest_movimentos', args, { termosIndisponivel: true });
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'terms_unavailable', 'invalid_year', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!obj(d) || !dataIsoOk(d.as_of) || !Number.isInteger(d.total) || d.total < 0 || !Number.isInteger(d.limit) || !Number.isInteger(d.offset) || !obj(d.summary)) return { kind: 'invalido' };
  const funds = lista(d.funds, (x) => (txt(x.id) && x.id && txt(x.name) ? { id: x.id, name: x.name } : null));
  const seriesList = lista(d.series_list, (x) => (txt(x.series_id) && x.series_id && txt(x.fund_id) && txt(x.series) ? { seriesId: x.series_id, fundId: x.fund_id, fund: txt(x.fund) ? x.fund : '', series: x.series } : null));
  const rows = lista(d.rows, (x) => (KINDS_MOV.includes(x.kind) && STATUS_MOV.includes(x.status) && (x.date === null || x.date === undefined || dataIsoOk(x.date)) && txt(x.series) && numOk(x.amount) && numOk(x.quantity) && numOk(x.unit_price)
    && numOk(x.gross) && numOk(x.iof) && numOk(x.ir) && numOk(x.net)
    ? { kind: x.kind, status: x.status, date: x.date ? x.date.slice(0, 10) : null, fund: txt(x.fund) ? x.fund : '', series: x.series, quantity: nOuNulo(x.quantity), unitPrice: nOuNulo(x.unit_price),
        gross: nOuNulo(x.gross), iof: nOuNulo(x.iof), ir: nOuNulo(x.ir), net: nOuNulo(x.net), amount: nOuNulo(x.amount) } : null));
  if (!funds || !seriesList || !rows) return { kind: 'invalido' };
  const s = d.summary; const n = (k) => nOuNulo(s[k]);
  return { kind: 'ok', data: { asOf: d.as_of.slice(0, 10), total: d.total, limit: d.limit, offset: d.offset, funds, seriesList, rows,
    summary: { contributions: n('contributions'), contributionsCount: cnt(s.contributions_count), redemptions: n('redemptions_net'), redemptionsCount: cnt(s.redemptions_count), interest: n('interest_net'), interestCount: cnt(s.interest_count),
      pendingRedemptions: n('pending_redemptions_net'), pendingRedemptionsCount: cnt(s.pending_redemptions_count), pendingContributions: n('pending_contributions'), pendingContributionsCount: cnt(s.pending_contributions_count) } } };
}

/* ---------- recuperar senha (seção 1.5) ---------- */
/* Destino do link de recuperação: a tela de nova senha. O Auth acrescenta o hash (#access_token=...&type=recovery). */
const redirectRecuperar = () => location.origin + '/#/nova-senha';

/* resetPasswordForEmail no cliente anônimo: { kind } = 'ok' | 'limite' | 'rede' | 'servidor' | 'geral'. Nunca lança nem devolve a mensagem do Auth.
   Conta inexistente (user_not_found) e e-mail não confirmado viram 'ok': a tela é a mesma (sem enumeração de e-mail). */
export async function pedirRecuperacao(email) {
  let res;
  try { res = await sa.auth.resetPasswordForEmail(email, { redirectTo: redirectRecuperar() }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) {
    const e = res.error; const code = String(e.code || e.error_code || ''); const msg = String(e.message || '');
    if (code === 'user_not_found' || code === 'email_not_confirmed' || /user not found|email not confirmed/i.test(msg)) return { kind: 'ok' };
    const k = classify(e);
    if (k === 'rede') return { kind: e.status >= 500 ? 'servidor' : 'rede' }; /* 500 do Auth: erro de servidor; sem resposta: conexão */
    return { kind: k === 'limite' ? k : 'geral' };
  }
  return { kind: 'ok' };
}

/* Sessão temporária da recuperação: cliente próprio, SÓ em memória (persistSession false, sem renovação, sem leitura do hash). Nunca toca lottus.invest.auth. */
let sr = null;
const makeTemp = () => window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, Object.assign({ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lottus.invest.recup' } }, common));

/* erros de setSession/updateUser: limite | rede | servidor | igual | senha | aal2 | vencido | geral */
function classifyTroca(e) {
  const code = String(e.code || e.error_code || ''); const msg = String(e.message || ''); const st = e.status;
  /* o supabase-js troca o erro session_not_found por AuthSessionMissingError (sem code, status 400): sem esta checagem cairia em 'geral' */
  if (e.name === 'AuthSessionMissingError' || code === 'session_not_found' || /session.?missing|session_not_found/i.test(msg)) return 'vencido';
  if (code === 'same_password' || /different from the old|same as the old/i.test(msg)) return 'igual';
  if (code === 'insufficient_aal' || /aal2/i.test(code + ' ' + msg)) return 'aal2';
  const k = classify(e);
  if (k === 'limite' || k === 'senha') return k;
  if (k === 'rede') return st >= 500 ? 'servidor' : 'rede';
  if (st === 401 || st === 403 || /session_not_found|session_expired|bad_jwt|invalid_jwt|refresh_token|jwt|expired|invalid token|not authenticated|missing sub/i.test(code + ' ' + msg)) return 'vencido';
  return 'geral';
}

/* Cria a sessão temporária com os tokens do link (o Auth confere o token no servidor). { kind } = 'ok' | 'vencido' | 'rede' | 'servidor' | 'limite' | 'geral' */
export async function iniciarRecuperacao(access, refresh) {
  sr = makeTemp();
  let res;
  try { res = await sr.auth.setSession({ access_token: access, refresh_token: refresh }); } catch (e) { const k = classifyTroca(e); return { kind: k === 'geral' ? 'vencido' : k }; }
  if (res && res.error) { const k = classifyTroca(res.error); return { kind: ['rede', 'servidor', 'limite'].includes(k) ? k : 'vencido' }; }
  if (!res || !res.data || !res.data.session) return { kind: 'vencido' };
  return { kind: 'ok' };
}

/* updateUser({ password }) na sessão temporária: { kind } = 'ok' | 'igual' | 'senha' | 'aal2' | 'vencido' | 'limite' | 'rede' | 'servidor' | 'geral' */
export async function trocarSenha(password) {
  if (!sr) return { kind: 'vencido' };
  let res;
  try { res = await sr.auth.updateUser({ password }); } catch (e) { return { kind: classifyTroca(e) }; }
  if (res && res.error) return { kind: classifyTroca(res.error) };
  if (!res || !res.data || !res.data.user) return { kind: 'geral' };
  return { kind: 'ok' };
}

/* passo do código (MFA) na sessão temporária; mesma forma de mfaFatorId/mfaVerify, mas no cliente da recuperação */
export async function recFatorId() {
  if (!sr) return null;
  let fs = null;
  try { const { data } = await sr.auth.getSession(); fs = data && data.session && data.session.user && Array.isArray(data.session.user.factors) ? data.session.user.factors : null; } catch (e) { fs = null; }
  if (!fs) {
    try { const r = await sr.auth.mfa.listFactors(); fs = r && r.data && Array.isArray(r.data.totp) ? r.data.totp : []; } catch (e) { fs = []; }
  }
  const f = fs.find((x) => x && x.factor_type === 'totp' && x.status === 'verified');
  return f ? f.id : null;
}
export async function recMfaVerify(factorId, code) {
  if (!sr) return { kind: 'geral' };
  let res;
  try { res = await sr.auth.mfa.challengeAndVerify({ factorId, code }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) {
    const k = classify(res.error);
    if (k === 'limite' || k === 'rede' || k === 'codigo') return { kind: k };
    return { kind: res.error.status === 400 || res.error.status === 422 ? 'codigo' : 'geral' };
  }
  return { kind: 'ok' };
}

/* sucesso: encerra a sessão temporária em TODOS os dispositivos (scope global; falha tolerada, com tentativa local no lugar) e a sessão guardada neste navegador */
export async function encerrarRecuperacao() {
  const c = sr; sr = null;
  if (c) {
    let ok = false;
    try { const r = await c.auth.signOut({ scope: 'global' }); ok = !(r && r.error); } catch (e) { ok = false; }
    if (!ok) { try { await c.auth.signOut({ scope: 'local' }); } catch (e) { /* o cliente é descartado */ } }
  }
  await signOutLocal();
}
/* descarta a sessão temporária sem tocar na sessão guardada (sair da tela) */
export function descartarRecuperacao() { sr = null; }

/* ---------- conta (seção 1.6) ---------- */
/* E-mail da sessão (só do JWT/objeto da sessão local, sem rede). Nunca é guardado fora da tela. */
export async function emailSessao() {
  const s = await getSession();
  return s && s.user && typeof s.user.email === 'string' ? s.user.email : '';
}

/* invest_conta_aceites() (Conta): { kind: 'ok', aceites: [{kind: 'terms'|'privacy', version, at}] } | { kind } = 'forbidden' | 'sessao' | 'mfa_required' | 'rede' (servidor: true no 5xx).
   Só leitura dos aceites da própria pessoa; nada é guardado. Resposta fora do formato = 'rede'. */
export async function contaAceites() {
  const r = await rpcSessao('invest_conta_aceites', {});
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'mfa_required'].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  if (!Array.isArray(r.data)) return { kind: 'rede' };
  const aceites = [];
  for (const x of r.data) {
    if (!x || (x.kind !== 'terms' && x.kind !== 'privacy') || typeof x.version !== 'string' || typeof x.accepted_at !== 'string' || Number.isNaN(Date.parse(x.accepted_at))) return { kind: 'rede' };
    aceites.push({ kind: x.kind, version: x.version, at: x.accepted_at });
  }
  return { kind: 'ok', aceites };
}

/* encerra a sessão em todos os dispositivos. { kind } = 'ok' | 'rede' | 'servidor' | 'geral'. Falha NÃO apaga a sessão local (não sair pela metade).
   O Auth trata 401/403/404 como "sessão já inválida" e devolve sucesso. */
export async function signOutGlobal() {
  let res;
  try { res = await sb.auth.signOut({ scope: 'global' }); } catch (e) { return { kind: classify(e) === 'rede' ? 'rede' : 'geral' }; }
  if (res && res.error) { const e = res.error; return { kind: classify(e) === 'rede' ? (e.status >= 500 ? 'servidor' : 'rede') : 'geral' }; } /* 500 do Auth: erro de servidor; sem resposta: conexão */
  return { kind: 'ok' };
}

/* Fatores do usuário: { kind: 'ok', ativo: id do TOTP verificado | null, pendentes: [ids TOTP não verificados] } | { kind: 'rede' } */
export async function mfaEstado() {
  let r;
  try { r = await sb.auth.mfa.listFactors(); } catch (e) { return { kind: 'rede' }; }
  if (!r || r.error || !r.data || !Array.isArray(r.data.all)) return { kind: 'rede' };
  const totp = r.data.all.filter((x) => x && x.factor_type === 'totp');
  const ok = totp.find((x) => x.status === 'verified');
  return { kind: 'ok', ativo: ok ? ok.id : null, pendentes: totp.filter((x) => x.status !== 'verified').map((x) => x.id) };
}

/* QR do Auth chega como data:image/svg+xml. Só aceita SVG e recodifica (um <img> não executa script; a CSP já tem img-src data:). Qualquer outra coisa: sem QR (a chave basta). */
function qrSeguro(raw) {
  if (typeof raw !== 'string' || !/^data:image\/svg\+xml/i.test(raw) || raw.length > 20000) return '';
  const i = raw.indexOf(',');
  let svg = '';
  try { svg = decodeURIComponent(raw.slice(i + 1)); } catch (e) { svg = raw.slice(i + 1); }
  return /^\s*<svg[\s>]/i.test(svg) ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : '';
}

/* mfa.enroll TOTP: { kind: 'ok', id, secret, qr } | { kind } = 'limite' | 'rede' | 'geral'. A chave só volta a quem chamou (memória da tela). */
export async function mfaIniciar() {
  let res;
  try { res = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Invest ' + Date.now(), issuer: 'Lottus Invest' }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: k === 'limite' || k === 'rede' ? k : 'geral' }; }
  const d = res && res.data;
  if (!d || typeof d.id !== 'string' || !d.totp || typeof d.totp.secret !== 'string' || !d.totp.secret) return { kind: 'geral' };
  return { kind: 'ok', id: d.id, secret: d.totp.secret, qr: qrSeguro(d.totp.qr_code) };
}

/* mfa.unenroll: { kind } = 'ok' | 'aal2' | 'rede' | 'geral' */
export async function mfaRemover(factorId) {
  let res;
  try { res = await sb.auth.mfa.unenroll({ factorId }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) {
    const e = res.error; const code = String(e.code || e.error_code || '');
    if (code === 'insufficient_aal' || /aal2/i.test(code + ' ' + String(e.message || ''))) return { kind: 'aal2' };
    return { kind: classify(e) === 'rede' ? 'rede' : 'geral' };
  }
  return { kind: 'ok' };
}

/* ---------- detalhe da debênture (#/debenture/<series_id>) ---------- */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const listaOuNula = (arr, linha) => { if (!Array.isArray(arr)) return null; const out = []; for (const x of arr) { const l = obj(x) ? linha(x) : null; if (!l) return null; out.push(l); } return out; };

/* invest_serie(p_series): { kind: 'ok', data } | { kind } = 'sessao' | 'forbidden' | 'mfa_required' | 'terms_pending' | 'terms_unavailable' | 'rede' | 'invalido'.
   'forbidden' é a resposta única do servidor para série de outro, inexistente, cota ou sem aporte (a tela mostra "não encontrada"). Só entram as chaves da lista branca; nada é guardado aqui. */
export async function serie(seriesId) {
  if (typeof seriesId !== 'string' || !UUID_RE.test(seriesId)) return { kind: 'forbidden' };
  const r = await rpcSessao('invest_serie', { p_series: seriesId }, { termosIndisponivel: true });
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'terms_unavailable', 'invalid_year', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!obj(d) || !dataIsoOk(d.as_of) || !obj(d.series) || !obj(d.position) || d.series.series_id !== seriesId) return { kind: 'invalido' };
  const s = d.series; const p = d.position;
  if (!txt(s.emission) || !txt(s.series) || !numOk(p.quantity) || !numOk(p.value) || !numOk(p.pu_today)) return { kind: 'invalido' };
  const hist = listaOuNula(d.pu_history, (x) => (dataIsoOk(x.date) && numOk(x.pu) ? { date: x.date.slice(0, 10), pu: nOuNulo(x.pu) } : null));
  const subs = listaOuNula(d.subscriptions, (x) => (numOk(x.amount) && numOk(x.quantity) && numOk(x.unit_price) && dataOuNula(x.date) ? { date: x.date || null, amount: nOuNulo(x.amount), quantity: nOuNulo(x.quantity), unitPrice: nOuNulo(x.unit_price) } : null));
  const reds = listaOuNula(d.redemptions, (x) => (numOk(x.net) && numOk(x.quantity) && dataOuNula(x.date) && (x.status === 'paid' || x.status === 'pending') ? { date: x.date || null, status: x.status, quantity: nOuNulo(x.quantity), net: nOuNulo(x.net) } : null));
  const ints = listaOuNula(d.interest, (x) => (numOk(x.net) && dataOuNula(x.date) ? { date: x.date || null, net: nOuNulo(x.net) } : null));
  const t = obj(d.totals) && numOk(d.totals.invested) && numOk(d.totals.redeemed_net) && numOk(d.totals.interest_net)
    ? { invested: nOuNulo(d.totals.invested), redeemedNet: nOuNulo(d.totals.redeemed_net), interestNet: nOuNulo(d.totals.interest_net), pending: cnt(d.totals.pending_redemptions) } : null;
  const tr = obj(d.truncated) ? d.truncated : {};
  return { kind: 'ok', data: {
    asOf: d.as_of.slice(0, 10),
    serie: { id: s.series_id, fund: txt(s.fund) ? s.fund : '', emission: s.emission, series: s.series, issueDate: txt(s.issue_date) ? s.issue_date : null, maturity: txt(s.maturity) ? s.maturity : null, issuePu: nOuNulo(s.issue_pu) },
    position: { quantity: nOuNulo(p.quantity), value: nOuNulo(p.value), puToday: nOuNulo(p.pu_today), closed: p.closed === true },
    history: hist, subscriptions: subs, redemptions: reds, interest: ints, totals: t,
    truncated: { subscriptions: tr.subscriptions === true, redemptions: tr.redemptions === true, interest: tr.interest === true },
  } };
}

/* ---------- informe anual ---------- */
const CAMPOS_INFORME = ['balance_prev', 'balance_end', 'contributions', 'redemptions_gross', 'redemptions_cost', 'redemptions_gain', 'redemptions_iof', 'redemptions_ir', 'redemptions_net',
  'interest_gross', 'interest_iof', 'interest_ir', 'interest_net'];
function linhaInforme(x) {
  if (!obj(x) || !txt(x.fund_id) || !x.fund_id) return null;
  for (const c of CAMPOS_INFORME) if (!numOk(x[c])) return null;
  const o = { fundId: x.fund_id, fund: txt(x.fund) ? x.fund : '', contributionsCount: cnt(x.contributions_count), redemptionsCount: cnt(x.redemptions_count), interestCount: cnt(x.interest_count), undated: cnt(x.undated_paid) };
  for (const c of CAMPOS_INFORME) o[c.replace(/_([a-z])/g, (m, l) => l.toUpperCase())] = nOuNulo(x[c]);
  return o;
}
/* invest_informe(p_year, p_funder?): { kind: 'ok', data } | { kind } = 'sessao' | 'forbidden' | 'mfa_required' | 'terms_pending' | 'terms_unavailable' | 'rede' | 'invalido'.
   p_funder é só filtro (o servidor confere contra os vínculos da sessão). 'invalid_year' passa adiante (a tela volta ao ano anterior); 'busy' vira 'rede'. Nada é guardado aqui. */
export async function informe({ year, funder } = {}) {
  if (!Number.isInteger(year)) return { kind: 'invalido' };
  const args = { p_year: year };
  if (typeof funder === 'string' && funder) args.p_funder = funder;
  const r = await rpcSessao('invest_informe', args, { termosIndisponivel: true });
  if (r.kind !== 'ok') return { kind: ['forbidden', 'sessao', 'terms_unavailable', 'invalid_year', ...EXTRA].includes(r.kind) ? r.kind : 'rede', servidor: !!r.servidor };
  const d = r.data;
  if (!obj(d) || !dataIsoOk(d.as_of) || d.year !== year || !obj(d.period) || !dataIsoOk(d.period.to) || !dataIsoOk(d.period.prev_date)) return { kind: 'invalido' };
  const funds = lista(d.funds, (x) => (txt(x.id) && x.id && txt(x.name) ? { id: x.id, name: x.name } : null));
  const series = lista(d.series, (x) => { const l = linhaInforme(x); return l && txt(x.series_id) && x.series_id && txt(x.series) ? { ...l, seriesId: x.series_id, series: x.series } : null; });
  const fundTotals = lista(d.fund_totals, linhaInforme);
  const totals = linhaInforme({ ...(obj(d.totals) ? d.totals : {}), fund_id: 'total' });
  if (!funds || !series || !fundTotals || !totals || (d.selected != null && !txt(d.selected))) return { kind: 'invalido' };
  const tr = obj(d.truncated) ? d.truncated : {}; const li = obj(d.limits) ? d.limits : {};
  return { kind: 'ok', data: {
    asOf: d.as_of.slice(0, 10), year: d.year, selected: d.selected || null,
    period: { to: d.period.to.slice(0, 10), prev: d.period.prev_date.slice(0, 10), partial: d.period.partial === true },
    funds, series, fundTotals, totals, truncated: tr.series === true, limit: li.series,
  } };
}
