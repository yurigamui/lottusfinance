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

export function initApi(config) {
  cfg = config || {};
  sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  });
}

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
