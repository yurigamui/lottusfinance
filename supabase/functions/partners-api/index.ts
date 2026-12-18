// Lottus Partners — API do fundo v1 (só leitura). PUBLICADA em 14/12/2026 (Yuri). Depende da migração 20261216100000 (fund_api_call) e do OK do Yuri.
// Autenticação: Authorization: Bearer lp_live_… (chave criada pelo admin do fundo em Partners > Conexões). A chave é conferida no banco pelo hash;
// o banco devolve só dados do fundo dono da chave. A chave NUNCA é registrada em log.
// Rotas (todas GET):
//   GET /v1/operacoes   ?limit=1..500 (padrão 100) &offset=0 &de=AAAA-MM-DD &ate=AAAA-MM-DD &updated=true|false
//   GET /v1/series      ?limit= &offset= &de= &ate=
//   GET /v1/perfil
// Segredos: só os padrão da função (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY). verify_jwt DESLIGADO (a função autentica pela chave).
// CORS: de propósito NENHUM Access-Control-Allow-Origin (uso servidor a servidor; a chave não deve ir a um navegador). OPTIONS responde 204 só com Allow: GET.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ROUTES: Record<string, string> = { operacoes: 'operacoes', series: 'series', perfil: 'perfil' };
const PARAMS = new Set(['limit', 'offset', 'de', 'ate', 'updated']);
const STATUS: Record<string, [number, string]> = {
  invalid_key: [401, 'Chave inválida ou revogada.'],
  expired_key: [401, 'Chave expirada.'],
  rate_limited: [429, 'Limite de 120 requisições por minuto por chave excedido. Tente de novo em instantes.'],
  unknown_resource: [404, 'Recurso não encontrado.'],
  invalid_params: [400, 'Parâmetro inválido.'],
};
const HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (o: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { ...HEAD, ...extra } });
const fail = (code: string, extra: Record<string, string> = {}) => {
  const [s, m] = STATUS[code] ?? [500, 'Erro interno.'];
  return json({ erro: { codigo: s === 500 ? 'erro_interno' : code, mensagem: m } }, s, extra);
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow: 'GET, OPTIONS' } });
  if (req.method !== 'GET') return json({ erro: { codigo: 'metodo', mensagem: 'Use GET.' } }, 405, { allow: 'GET, OPTIONS' });
  const url = new URL(req.url);
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  const key = m ? m[1] : '';
  if (!/^lp_live_[0-9a-f]{48}$/.test(key)) return fail('invalid_key');
  // o caminho chega como /partners-api/v1/...; aceitamos também sem o prefixo da função
  const parts = url.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  if (parts[0] === 'partners-api') parts.shift();
  if (parts[0] !== 'v1' || parts.length !== 2 || !(parts[1] in ROUTES)) return fail('unknown_resource');
  const params: Record<string, string> = {};
  let n = 0;
  for (const [k, v] of url.searchParams) {
    if (++n > 10 || !PARAMS.has(k) || v.length > 20) return fail('invalid_params');
    params[k] = v;
  }
  const { data, error } = await sb.rpc('fund_api_call', { p_key: key, p_resource: ROUTES[parts[1]], p_params: params });
  if (error) {
    const code = Object.keys(STATUS).find((c) => error.message.includes(c));
    if (!code) console.error('partners-api: erro do banco', error.code ?? '');   // nunca a mensagem inteira nem a chave
    return fail(code ?? 'erro', code === 'rate_limited' ? { 'retry-after': '60' } : {});
  }
  return json(data);
});
