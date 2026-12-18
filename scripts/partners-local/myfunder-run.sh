#!/usr/bin/env bash
# Testa a migração 20261218400000 (_my_funder_id respeita o fundo em uso) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54399}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261218400000_partners_my_funder_id_preferencia.sql"; RB="$ROOT/supabase/rollback/20261218_my_funder_id_preferencia_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_myfunder_stub.sql" >/dev/null
"${P[@]}" -At -c "select pg_get_functiondef('public._my_funder_id()'::regprocedure)" > "$WORK/antes.txt"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica: ok"
"${P[@]}" -At -f "$D/_myfunder_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select pg_get_functiondef('public._my_funder_id()'::regprocedure)" > "$WORK/depois.txt"
diff -q "$WORK/antes.txt" "$WORK/depois.txt" >/dev/null && echo "função voltou idêntica ao original: ok" || { echo "DIFERENTE após rollback"; exit 1; }
! grep -q FALHOU "$WORK/out.txt"
