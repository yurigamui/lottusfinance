/* Lottus Invest: acesso ao Supabase. Nada é registrado em console; o token só viaja no corpo da RPC. */
let sb = null;
let cfg = {};

function timedFetch(url, opts) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), Number(cfg.timeoutMs) || 15000);
  const parent = opts && opts.signal;
  if (parent) parent.addEventListener('abort', () => ctl.abort());
  return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
}

/* Até o login (seção 1.3) nada de sessão é guardado: persistSession:false (a memória do cliente é a única) e o hash da URL nunca é lido pelo Auth. */
function makeClient() {
  return window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  });
}

export function initApi(config) {
  cfg = config || {};
  sb = makeClient();
}

export const getConfig = () => cfg;

export async function getSession() {
  try { const { data } = await sb.auth.getSession(); return data && data.session ? data.session : null; } catch (e) { return null; }
}

/* invest_invite_get(p_token), pública. Devolve { status: 'ok', invite: { name, email, fund } } | { status: 'unavailable' } | { status: 'error' }.
   null do servidor = indisponível (inválido, vencido, usado e limite excedido são indistinguíveis). */
export async function inviteGet(token) {
  let res;
  try { res = await sb.rpc('invest_invite_get', { p_token: token }); } catch (e) { return { status: 'error' }; }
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
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* o cliente novo abaixo garante */ }
  sb = makeClient();
}

/* Classifica o erro do Auth sem expor a mensagem crua: limite | senha | existe | rede | geral */
export function classify(e) {
  if (!e) return null;
  const code = String(e.code || e.error_code || '');
  const msg = String(e.message || '');
  const st = e.status;
  if (st === 429 || /over_\w*rate_limit|rate.?limit|too many/i.test(code + ' ' + msg)) return 'limite';
  if (code === 'weak_password' || /password should be|weak password|password is too/i.test(msg)) return 'senha';
  if (code === 'user_already_exists' || /already registered|already been registered/i.test(msg)) return 'existe';
  if (e.name === 'AuthRetryableFetchError' || st === 0 || st >= 500 || (!st && /fetch|network|abort|load failed/i.test(msg))) return 'rede';
  return 'geral';
}

/* signUp: devolve { kind } com kind = 'ok' | 'sessao' | 'limite' | 'senha' | 'rede' | 'geral'. Nunca lança, nunca devolve a mensagem do Auth.
   'existe' vira 'ok': a tela é a mesma de e-mail novo (sem enumeração de e-mail). A senha só vai no corpo desta chamada. */
export async function signUp(email, password) {
  let res;
  try { res = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.data && res.data.session) { await dropSession(); return { kind: 'sessao' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: k === 'existe' ? 'ok' : k }; }
  return { kind: 'ok' };
}

/* reenvio do e-mail de confirmação: { kind } = 'ok' | 'limite' | 'rede' | 'geral' */
export async function resend(email) {
  let res;
  try { res = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo() } }); } catch (e) { return { kind: classify(e) || 'rede' }; }
  if (res && res.error) { const k = classify(res.error); return { kind: k === 'existe' || k === 'senha' ? 'geral' : k }; }
  return { kind: 'ok' };
}
