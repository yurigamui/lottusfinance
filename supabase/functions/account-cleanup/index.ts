/**
 * Lottus — Edge Function "account-cleanup"
 *
 * Apaga do Storage os arquivos de contas excluídas (documento, selfie e, quando a empresa
 * nunca operou, documentos e XMLs). O banco enche a fila storage_purge_queue; o Storage
 * só aceita exclusão pela API, por isso esta função existe.
 *
 * Chamada pelo banco (pg_net) com o cabeçalho x-lottus-internal. Não recebe parâmetros.
 * Deploy sem verificação de JWT no gateway (a função confere o token interno).
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

type Item = { id: number; bucket: string; path: string };

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const BATCH = 100;
const MAX_ROUNDS = 20;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: ok } = await admin.rpc('_internal_token_ok', { p_token: req.headers.get('x-lottus-internal') ?? '' });
  if (ok !== true) return json({ error: 'forbidden' }, 403);

  let removed = 0;
  let failed = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { data, error } = await admin.rpc('_storage_purge_next', { p_limit: BATCH });
    if (error) return json({ error: 'unavailable', removed, failed }, 500);
    const items = (data ?? []) as Item[];
    if (!items.length) break;

    const byBucket = new Map<string, Item[]>();
    for (const it of items) byBucket.set(it.bucket, [...(byBucket.get(it.bucket) ?? []), it]);

    let roundFailed = false;
    for (const [bucket, list] of byBucket) {
      // Arquivo que já não existe não é erro: a API só devolve os que apagou
      const { error: rmError } = await admin.storage.from(bucket).remove(list.map((x) => x.path))
        .catch((e: unknown) => ({ error: { message: e instanceof Error ? e.message : 'falha de rede' } }));
      await admin.rpc('_storage_purge_done', { p_ids: list.map((x) => x.id), p_error: rmError?.message ?? null });
      if (rmError) {
        failed += list.length;
        roundFailed = true;
      } else removed += list.length;
    }
    if (roundFailed || items.length < BATCH) break; // o que falhou fica para a próxima rodada
  }
  return json({ removed, failed });
});
