#!/usr/bin/env bash
# Testa a migração 20261222100000 (cobrança de fluxo futuro) e o rollback num Postgres LOCAL descartável.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54405}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261222100000_partners_cobranca_fluxo_futuro.sql"; RB="$ROOT/supabase/rollback/20261222_cobranca_fluxo_futuro_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_ff_stub.sql" >/dev/null
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -At -f "$D/_ff_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select count(*) from pg_proc where proname = 'partner_receivables_ff'" | sed "s/^/funções restantes (esperado 0): /"
! grep -q FALHOU "$WORK/out.txt"
