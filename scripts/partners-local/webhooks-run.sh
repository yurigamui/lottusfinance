#!/usr/bin/env bash
# Testa a migração 20261217200000 (Conexões · webhooks de saída) e o rollback num Postgres LOCAL descartável, e a biblioteca da função de borda (Node). Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54397}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG1="$ROOT/supabase/migrations/20261216100000_partners_conexoes_api.sql"; MIG="$ROOT/supabase/migrations/20261217200000_partners_conexoes_webhooks.sql"; RB="$ROOT/supabase/rollback/20261217_conexoes_webhooks_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_conexoes_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG1"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_webhooks_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG"
"${P[@]}" -At -f "$D/_webhooks_test.sql" 2>&1 | grep -E "^(ok   |FALHOU|TOTAL|psql:)" | tee "$WORK/out.txt"
echo "--- rollback com webhook cadastrado (deve recusar) ---"
RBOUT="$("${P[@]}" -f "$RB" 2>&1 || true)"
if grep -q rollback_bloqueado <<<"$RBOUT"; then echo "recusou como esperado"; else echo "FALHOU: rollback não recusou" | tee -a "$WORK/out.txt"; fi
echo "--- rollback sem webhooks ---"
"${P[@]}" -At -c "delete from public.funder_webhooks"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select to_regclass('public.funder_webhooks'), to_regclass('public.funder_webhook_events'), (select count(*) from pg_proc where proname like '\_fwh\_%' or proname like 'partner_webhook%'), (select count(*) from pg_trigger where tgname like 'fwh\_%'), (select count(*) from pg_trigger where tgname = 't_preexistente'), (select count(*) from vault.decrypted_secrets where name like 'fwh\_%')"
echo "--- reaplica ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "reaplicou ok"
echo "--- biblioteca da função de borda (Node) ---"
node --experimental-strip-types --no-warnings "$D/webhooks-lib-test.mjs" | tee -a "$WORK/lib.txt"
! grep -q FALHOU "$WORK/out.txt" "$WORK/lib.txt"
