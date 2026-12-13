/* Lottus Sign: acesso ao Supabase (Auth e sign_me) e tradução de erros. A senha nunca é registrada nem guardada aqui. */
let sb = null;
let cfg = {};
let meCache = null;

function timedFetch(url, opts) {
  const ms = Number(cfg.timeoutMs) || 15000;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const parent = opts && opts.signal;
  if (parent) parent.addEventListener('abort', () => ctl.abort());
  return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
}

export function initApi(config) {
  cfg = config || {};
  sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  });
}

export const redirectTo = () => location.origin + location.pathname;

export async function getSession() {
  try { const { data } = await sb.auth.getSession(); return data && data.session ? data.session : null; } catch (e) { return null; }
}

export async function signIn(email, password) {
  meCache = null;
  try { return await sb.auth.signInWithPassword({ email, password }); } catch (e) { return { error: e }; }
}

/* AL-03: o cadastro pede só e-mail e senha; o nome é pedido uma vez, no passo 1 do onboarding (sign_profile_save) */
export async function signUp(email, password, versions) {
  const data = { terms_version: versions.terms, privacy_version: versions.privacy };
  try { return await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo(), data } }); } catch (e) { return { error: e }; }
}

export async function resend(email) {
  try { return await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo() } }); } catch (e) { return { error: e }; }
}

/* 1.2: recuperação de senha. Só o Auth (custo zero); a senha nunca é registrada nem guardada aqui. Devolvem { error } e nunca lançam. */
export async function recover(email) {
  try { return await sb.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() }); } catch (e) { return { error: e }; }
}
export async function updatePassword(password) {
  try { return await sb.auth.updateUser({ password }); } catch (e) { return { error: e }; }
}
/* 1.6 D2: encerra as OUTRAS sessões e mantém esta. O signOut do supabase-js engole 401, 403 e 404 (A12-B2), por isso é fetch direto:
   só 204 ou 200 é sucesso. Devolve { error: null } ou { error } com status (0 = rede) e nunca lança. */
export async function signOutOthers() {
  const sess = await getSession();
  if (!sess || !sess.access_token) { const e = new Error('sem sessão'); e.status = 401; return { error: e }; }
  try {
    const r = await timedFetch(String(cfg.supabaseUrl || '').replace(/\/$/, '') + '/auth/v1/logout?scope=others', {
      method: 'POST', headers: { apikey: cfg.supabaseKey, authorization: 'Bearer ' + sess.access_token, 'content-type': 'application/json' }, body: '{}',
    });
    if (r.status === 204 || r.status === 200) return { error: null };
    const e = new Error('logout ' + r.status); e.status = r.status; return { error: e };
  } catch (x) { const e = new Error('network'); e.name = 'AuthRetryableFetchError'; e.status = 0; return { error: e }; }
}

/* 1.6 D1: confere a senha atual num cliente DESCARTÁVEL (sem armazenamento, sem renovação, sem hash). O cliente principal não é tocado
   (signInWithPassword nele derrubaria a sessão aal2). Depois da conferência a sessão descartável é revogada no servidor (scope local). */
export async function confirmPassword(email, password) {
  let tmp;
  try {
    tmp = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lottus-sign-reauth' },
      global: { fetch: timedFetch },
    });
    const { error } = await tmp.auth.signInWithPassword({ email, password });
    if (error) return { error };
    try { await tmp.auth.signOut({ scope: 'local' }); } catch (e) { /* a sessão descartável some com a página */ }
    return { error: null };
  } catch (e) { return { error: e }; }
}

/* 1.6: usuário lido do servidor (e-mail da conta, last_sign_in_at e fatores) */
export async function getUser() {
  try { const { data, error } = await sb.auth.getUser(); return error ? { error } : { user: data && data.user }; } catch (e) { return { error: e }; }
}

/* 1.6 MFA (TOTP). Tudo devolve { error } e nunca lança; segredo, QR e código nunca vão a storage, URL ou console. */
export async function mfaLevel() {
  try { const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); return error ? { error } : { current: data.currentLevel, next: data.nextLevel }; } catch (e) { return { error: e }; }
}
export async function mfaFactors() {
  try { const { data, error } = await sb.auth.mfa.listFactors(); return error ? { error } : { all: (data && data.all) || [] }; } catch (e) { return { error: e }; }
}
/* O QR vem como SVG (data URI do supabase-js sem codificação). Só SVG é aceito; é recodificado para uma data URI segura. */
function qrSrc(raw) {
  let t = String(raw || '');
  if (/^data:image\/svg\+xml/i.test(t)) t = t.slice(t.indexOf(',') + 1);
  try { t = decodeURIComponent(t); } catch (e) { /* já era SVG cru */ }
  return /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t) ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t) : '';
}
export async function mfaEnroll() {
  try {
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Aplicativo autenticador' });
    if (error) return { error };
    return { id: data.id, qr: qrSrc(data.totp && data.totp.qr_code), secret: String((data.totp && data.totp.secret) || '') };
  } catch (e) { return { error: e }; }
}
/* challenge + verify: com sucesso a sessão passa a aal2 (o cliente guarda a nova) */
export async function mfaVerify(factorId, code) {
  try { meCache = null; meFlight = null; const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code }); return { error: error || null }; } catch (e) { return { error: e }; }
}
export async function mfaUnenroll(factorId) {
  try { const { error } = await sb.auth.mfa.unenroll({ factorId }); return { error: error || null }; } catch (e) { return { error: e }; }
}

export async function setSessionFrom(access_token, refresh_token) {
  meCache = null;
  try { return await sb.auth.setSession({ access_token, refresh_token }); } catch (e) { return { error: e }; }
}

/* C2-2: telas que guardam dado em memória (filtro da lista, assistente de envio) registram aqui como esquecê-lo. motivo: 'sessao' (terminou) ou 'saida' (o usuário saiu). */
const forgets = [];
export const onForget = (fn) => { forgets.push(fn); };
/* C2b-1: a chave de idempotência do envio (sessionStorage, {fp, idem, t, u}) some na saída voluntária (mesmo sem o módulo do assistente carregado) e quando a conta da aba é outra (idemAlheia); a queda de sessão a mantém, para o mesmo usuário não duplicar o envio */
const IDEM = 'lottus.sign.idem';
export function idemAlheia(uid) { try { const v = JSON.parse(window.sessionStorage.getItem(IDEM) || 'null'); if (v && v.u !== uid) window.sessionStorage.removeItem(IDEM); } catch (e) { /* sem armazenamento ou valor ilegível */ } }
function forgetAll(motivo) {
  if (motivo === 'saida') { try { window.sessionStorage.removeItem(IDEM); } catch (e) { /* sem armazenamento */ } }
  for (const f of forgets) { try { f(motivo); } catch (e) { /* limpeza best effort */ } }
}

/* Saída pedida pelo usuário: apaga também o rascunho em memória. O evento SIGNED_OUT chega com voluntary=true. */
let voluntary = false;
export async function signOut() {
  meCache = null; meFlight = null; draft = null; voluntary = true; forgetAll('saida');
  try { await sb.auth.signOut(); } catch (e) { /* o armazenamento local é limpo mesmo assim */ }
  setTimeout(() => { voluntary = false; }, 1000);
}

/* Sessão que já terminou (token recusado, saída em outra aba): limpa o armazenamento local sem avisar o servidor e SEM apagar o rascunho. */
export async function dropSession() {
  meCache = null; meFlight = null; voluntary = true; forgetAll('sessao');
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* já estava limpa */ }
  setTimeout(() => { voluntary = false; }, 1000);
}

export function onSignedOut(cb) {
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { meCache = null; meFlight = null; cb(voluntary); } });
}

/* Erro de RPC (PostgREST) -> Error com code/status/name. A mensagem crua nunca vai para a tela; ela só serve ao classify. */
let onMfa = null;
export function onMfaRequired(cb) { onMfa = cb; }
/* aviso a mostrar na próxima tela logada (ex.: a troca de senha não conseguiu sair dos outros aparelhos) e pedido de foco, só em memória */
let notice = null; let next = null;
export const setNotice = (n) => { notice = n; };
export const takeNotice = () => { const n = notice; notice = null; return n; };
export const setNext = (k) => { next = k; };
export const takeNext = () => { const k = next; next = null; return k; };

export const cfgDe = () => cfg; /* 2.3: o assistente (lazy) lê a configuração para o envio com limite de tempo próprio */
export function rpcError(e, status) {
  const err = new Error(String(e.message || ''));
  err.code = /email_not_confirmed/.test(err.message) ? 'email_not_confirmed' : /aal2_required/.test(err.message) ? 'aal2_required' : /onboarding_incomplete/.test(err.message) ? 'onboarding_incomplete' : (e.code || '');
  err.status = e.status ?? status;
  err.name = e.name || 'Error';
  if (e.details) err.detail = String(e.details); /* 2.3: posição (1 a 10) do signatário em invalid_signer e duplicate_signer */
  if (err.code === 'aal2_required' && onMfa) setTimeout(onMfa, 0);
  return err;
}

/* sign_me: sem argumentos (a identidade vem do token, nunca de um parâmetro). Cache de 5 s e chamadas simultâneas
   dividem a mesma requisição (o shell e a tela pedem juntos). fresh:true ignora o cache (Tentar de novo). */
let meFlight = null;
export async function me(opts) {
  const fresh = !!(opts && opts.fresh);
  if (!fresh && meCache && Date.now() - meCache.t < 5000) return meCache.v;
  if (!fresh && meFlight) return meFlight;
  const run = (async () => {
    let res;
    try { res = await sb.rpc('sign_me'); } catch (e) { res = { error: e }; }
    if (res.error) throw rpcError(res.error, res.status);
    meCache = { t: Date.now(), v: res.data || {} };
    return meCache.v;
  })();
  meFlight = run;
  const clear = () => { if (meFlight === run) meFlight = null; };
  run.then(clear, clear);
  return run;
}

/* 1.4: grava nome (e CPF, só se ainda vazio) em profiles. O payload leva só name e cpf; quem é o usuário vem do token.
   Devolve sign_me atualizado e já o põe no cache. */
export async function profileSave(payload) {
  let res;
  try { res = await sb.rpc('sign_profile_save', { p: payload }); } catch (e) { res = { error: e }; }
  if (res.error) throw rpcError(res.error, res.status);
  failIfNotOk(res.data); /* 1.5: erros de CPF voltam como {ok:false, error} para a tentativa ficar gravada */
  meCache = { t: Date.now(), v: res.data || {} };
  return meCache.v;
}

/* 1.5: o servidor devolve {ok:false, error, remaining?, retry_after?} em vez de exceção nos casos esperados. Vira Error com code e dados. */
function failIfNotOk(d) {
  if (!d || d.ok !== false) return;
  const err = new Error(String(d.error || 'error'));
  err.code = String(d.error || '');
  err.status = 200;
  err.remaining = d.remaining;
  err.retryAfter = d.retry_after;
  throw err;
}

/* Verificação de contato (1.5). Devolvem o objeto do servidor (ok:true) ou lançam Error com code, remaining e retryAfter. */
async function callRpc(fn, args) {
  let res;
  try { res = await sb.rpc(fn, args); } catch (e) { res = { error: e }; }
  if (res.error) throw rpcError(res.error, res.status);
  failIfNotOk(res.data);
  return res.data || {};
}
export const phoneSend = (phone, channel) => callRpc('sign_phone_send', { p_phone: phone || '', p_channel: channel });
export async function phoneVerify(code) {
  const d = await callRpc('sign_phone_verify', { p_code: code });
  meCache = { t: Date.now(), v: d };
  return d;
}
export const certChallenge = () => callRpc('sign_cert_challenge', {});

/* 2.1: lista de envelopes do usuário (sign_env_list, sem argumentos: o dono vem do token). Devolve sempre um array; outra forma de resposta é erro. */
export async function envList() {
  const d = await callRpc('sign_env_list', {});
  if (!Array.isArray(d)) { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; e.status = 200; throw e; }
  return d;
}

/* 2.1 (migração da Parte 2): uma página da lista (sign_env_page). O cursor é (created_at, id) do último item e created_at é uma STRING OPACA: volta ao servidor exatamente como veio,
   sem Date, parse nem toISOString (o JS trunca os microssegundos e a página seguinte pularia linhas). total e counts só vêm na 1ª página. Outra forma de resposta é erro. */
export async function envPage({ limit, after, status, q } = {}) {
  const args = {};
  if (limit) args.p_limit = limit;
  if (after) { args.p_after_created = after.created_at; args.p_after_id = after.id; }
  if (status) args.p_status = status;
  if (q) args.p_q = q;
  const d = await callRpc('sign_env_page', args);
  if (!Array.isArray(d.items)) { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; e.status = 200; throw e; }
  return d;
}

/* 2.2: um envelope do usuário (sign_env_get). O dono vem do token; a lista branca de campos e a máscara do CPF são de lib/detalhe.js. Outra forma de resposta (não objeto) é erro. */
export async function envGet(id) {
  const d = await callRpc('sign_env_get', { p_id: id });
  if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.id !== 'string') { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; e.status = 200; throw e; }
  return d;
}

/* 2.6: lembrar, cancelar e copiar o link. O dono vem do token; nenhuma recebe e-mail ou id de usuário. O servidor decide (6 h entre lembretes, só envelope aberto, é a vez).
   envMyLink devolve o token cru: quem chama valida o formato e o descarta (nunca guarda). */
export const envRemind = (signerId) => callRpc('sign_env_remind', { p_signer: signerId });
export const envCancel = (id) => callRpc('sign_env_cancel', { p_id: id });
export async function envMyLink(signerId) {
  const d = await callRpc('sign_env_my_link', { p_signer: signerId });
  return d.token;
}

/* 2.8: Inbox. Sem argumentos (a identidade vem do token); devolvem o array bruto (a lista branca é de lib/inbox.js). Abrir devolve o token cru: quem chama valida e descarta. */
export const inboxSign = () => callRpc('sign_env_inbox', {});
export const inboxFundos = () => callRpc('sign_my_documents', {});
export async function fundoMyLink(signerId) {
  const d = await callRpc('sign_my_link', { p_signer: signerId });
  return d.token;
}

/* 1.3: conclui o onboarding. O servidor decide (perfil completo e identidade verificada); sem isso lança Error com code 'onboarding_incomplete'.
   Devolve sign_me e o põe no cache. */
export async function onboardingDone() {
  const d = await callRpc('sign_onboarding_done', {});
  meCache = { t: Date.now(), v: d };
  return d;
}

/* O sign_me em cache fica velho depois de uma verificação ou de um vínculo: a próxima leitura vai ao servidor. */
export function forgetMe() { meCache = null; meFlight = null; }

/* Token da sessão para chamar a função de borda do certificado (nunca é guardado fora do cliente do Supabase). */
export async function accessToken() { const s = await getSession(); return s && s.access_token ? s.access_token : ''; }

/* Rascunho do perfil guardado só em memória (nunca em storage) enquanto a sessão termina e o usuário entra de novo. */
let draft = null;
export const setDraft = (uid, data) => { draft = uid ? { uid, data } : null; };
export const takeDraft = (uid) => { const d = draft && draft.uid === uid ? draft.data : null; draft = null; return d; };

/* Classifica um erro em: mfa | codigo | naoconfirmado | incompleto | sessao | limite | credenciais | senha | mesma | existe | nome | cpf | cpf_travado | cpf_usado | cpf_limite | entrada | rede | geral */
export function classify(e) {
  if (!e) return null;
  const code = String(e.code || e.error_code || '');
  const msg = String(e.message || '');
  const st = e.status;
  if (code === 'email_not_confirmed' || /email not confirmed|email_not_confirmed/i.test(msg)) return 'naoconfirmado';
  if (code === 'onboarding_incomplete' || /onboarding_incomplete/.test(msg)) return 'incompleto';
  if (code === 'aal2_required' || code === 'insufficient_aal' || /aal2_required|insufficient_aal|AAL2/i.test(msg)) return 'mfa'; /* antes de 'sessao': 401/403 de aal não é sessão morta */
  if (code === 'mfa_verification_failed' || code === 'mfa_challenge_expired' || /invalid totp|mfa_verification_failed|mfa_challenge_expired/i.test(code + ' ' + msg)) return 'codigo';
  if (/not_authenticated/.test(msg)) return 'sessao'; /* 2.1: RPC sem auth.uid() (400 P0001): sessão morta */
  if (/invalid_name/.test(msg)) return 'nome';
  if (/invalid_cpf/.test(msg)) return 'cpf';
  if (/cpf_locked/.test(msg)) return 'cpf_travado';
  if (/cpf_in_use/.test(msg)) return 'cpf_usado';
  if (/too_many_attempts/.test(msg)) return 'cpf_limite';
  if (/invalid_input/.test(msg)) return 'entrada';
  if (st === 401 || /^PGRST30\d$/.test(code) || /\bJWT\b|jwt expired/i.test(msg)) return 'sessao';
  if (st === 429 || /over_\w*rate_limit|rate limit|too many/i.test(code + ' ' + msg)) return 'limite';
  if (code === 'invalid_credentials' || /invalid login/i.test(msg)) return 'credenciais';
  if (code === 'same_password' || /different from the old password/i.test(msg)) return 'mesma';
  if (code === 'weak_password' || /password should be|weak password/i.test(msg)) return 'senha';
  if (code === 'user_already_exists' || /already registered|already been registered/i.test(msg)) return 'existe';
  if (e.name === 'AuthRetryableFetchError' || st === 0 || (!st && /fetch|network|abort|load failed/i.test(msg))) return 'rede';
  return 'geral';
}
