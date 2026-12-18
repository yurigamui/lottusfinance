// Lottus Partners — despachante de webhooks de saída do fundo. PUBLICADA em produção em 18/12/2026 com o OK do Yuri (v1; sem WEBHOOKS_CRON_SECRET todo POST dá 401). Depende da migração 20261217200000 (_fwh_due/_fwh_secret/_fwh_result/_fwh_purge) e do OK do Yuri.
// Chamada por agendador (a definir pelo Maestro: pg_cron + pg_net ou agendador do Supabase) a cada minuto: POST com Authorization: Bearer <WEBHOOKS_CRON_SECRET>.
// Por evento: reserva no banco (_fwh_due) -> revalida a URL -> resolve DNS e recusa IP privado -> POST assinado (HMAC-SHA256, t=timestamp) com timeout curto, SEM seguir redirects
// -> informa o resultado (_fwh_result). Retentativas e auto-desativação são do banco. NUNCA registra segredo, corpo enviado ou corpo da resposta.
// Segredos: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (padrão) e WEBHOOKS_CRON_SECRET (definir). verify_jwt DESLIGADO (a função autentica pelo segredo do agendador).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { checkUrl, classify, isPrivateIp, safeEqual, sign, type Outcome } from './lib.ts';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CRON = Deno.env.get('WEBHOOKS_CRON_SECRET') ?? '';
const TIMEOUT_MS = 8000, BATCH = 20, CONCURRENCY = 5, MAX_BODY = 64 * 1024;
const HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });

async function resolvesPublic(host: string): Promise<boolean> {
  const ips: string[] = [];
  for (const t of ['A', 'AAAA'] as const) {
    try { ips.push(...(await Deno.resolveDns(host, t))); } catch (_) { /* sem registro deste tipo */ }
  }
  return ips.length > 0 && ips.every((ip) => !isPrivateIp(ip));          // qualquer endereço privado recusa o host inteiro
}

type Ev = { id: string; webhook_id: string; url: string; type: string; attempts: number; payload: unknown };

async function deliver(ev: Ev): Promise<{ out: Outcome; http: number | null }> {
  const bad = checkUrl(ev.url);
  if (bad) return { out: { status: 'failed', error: bad }, http: null };
  const host = new URL(ev.url).hostname;
  let ok = false;
  try { ok = await resolvesPublic(host); } catch (_) { return { out: { status: 'retry', error: 'dns' }, http: null }; }
  if (!ok) return { out: { status: 'retry', error: 'dns_or_private_ip' }, http: null };
  const { data: secret, error: se } = await sb.rpc('_fwh_secret', { p_webhook: ev.webhook_id });
  if (se || !secret) return { out: { status: 'retry', error: 'secret_unavailable' }, http: null };
  const body = JSON.stringify(ev.payload);
  if (body.length > MAX_BODY) return { out: { status: 'failed', error: 'payload_too_large' }, http: null };
  const t = Math.floor(Date.now() / 1000);
  try {
    const res = await fetch(ev.url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), body,
      headers: { 'content-type': 'application/json', 'user-agent': 'Lottus-Webhooks/1', 'lottus-event-id': ev.id, 'lottus-event-type': ev.type,
                 'lottus-delivery-attempt': String(ev.attempts), 'lottus-signature': await sign(String(secret), body, t) },
    });
    try { await res.body?.cancel(); } catch (_) { /* corpo da resposta nunca é lido */ }
    return { out: classify(res.status), http: res.status };
  } catch (e) {
    const name = (e as Error)?.name;
    return { out: { status: 'retry', error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network' }, http: null };
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '');
  if (!CRON || !m || !safeEqual(m[1], CRON)) return json({ erro: 'nao_autorizado' }, 401);
  const { data, error } = await sb.rpc('_fwh_due', { p_limit: BATCH });
  if (error) { console.error('partners-webhooks: _fwh_due', error.code ?? ''); return json({ erro: 'erro_interno' }, 500); }
  const evs = (data ?? []) as Ev[];
  const stats = { recebidos: evs.length, entregues: 0, retentativas: 0, falhas: 0 };
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, evs.length) }, async () => {
    while (i < evs.length) {
      const ev = evs[i++];
      const { out, http } = await deliver(ev);
      const { error: re } = await sb.rpc('_fwh_result', { p_id: ev.id, p_status: out.status, p_error: out.error, p_http: http });
      if (re) console.error('partners-webhooks: _fwh_result', ev.id, re.code ?? '');
      if (out.status === 'delivered') stats.entregues++; else if (out.status === 'retry') stats.retentativas++; else stats.falhas++;
    }
  }));
  const { error: pe } = await sb.rpc('_fwh_purge');
  if (pe) console.error('partners-webhooks: _fwh_purge', pe.code ?? '');
  return json(stats);
});
