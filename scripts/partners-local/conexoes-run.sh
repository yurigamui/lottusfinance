#!/usr/bin/env bash
# Testa a migração 20261216100000 (Conexões · API do fundo) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54398}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261216100000_partners_conexoes_api.sql"; RB="$ROOT/supabase/rollback/20261216_conexoes_api_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_conexoes_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG"
"${P[@]}" -At -f "$D/_conexoes_test.sql" 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^DO$\|^UPDATE\|^$" | tee "$WORK/out.txt"
echo "--- rollback com dados (deve recusar) ---"
"${P[@]}" -f "$RB" 2>&1 | grep -m1 rollback_bloqueado || true
echo "--- rollback sem dados ---"
"${P[@]}" -At -c "delete from public.funder_api_keys"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select to_regclass('public.funder_api_keys'), (select count(*) from pg_proc where proname in ('fund_api_call','_api_updated_values','_api_ops_statuses') or proname like 'partner_api_key%')"
echo "--- reaplica ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
