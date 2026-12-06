#!/usr/bin/env bash
# Testa a migração de formatação de contratos (public._render) num Postgres LOCAL descartável. Nunca toca o Supabase.
# Uso: scripts/partners-local/render-test.sh
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54332}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
export PGOPTIONS="-c client_min_messages=notice"
MIG="$ROOT/supabase/migrations/20261203150000_partners_contratos_formatacao.sql"
"${P[@]}" -f "$MIG"
echo "== testes"; "${P[@]}" -f "$D/_render_test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "== migração reaplicada (idempotência)"; "${P[@]}" -f "$MIG"; echo "  ok"
