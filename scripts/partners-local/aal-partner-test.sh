#!/usr/bin/env bash
# Testa a migração 20261206120000 (_partner() sem mfa_required) num Postgres LOCAL descartável. Nunca toca o Supabase.
# Uso: scripts/partners-local/aal-partner-test.sh
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54332}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -t -A -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261206120000_partners_aal2_desligado.sql"
"${P[@]}" -f "$D/_stub_aal.sql" 2>&1 | grep -v NOTICE || true
"${P[@]}" -f "$D/_aal_seed.sql"
"${P[@]}" -f "$D/_aal_pre.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /" | grep -v "^ *chk\|^---\|^(1\|^$"
echo "== aplicando migração"; "${P[@]}" -f "$MIG"
"${P[@]}" -f "$D/_aal_post.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /" | grep -v "^$"
echo "== idempotência"; "${P[@]}" -f "$MIG"; "${P[@]}" -f "$D/_aal_idem.sql" 2>&1 | sed "s/^psql:[^ ]* NOTICE:  /  /" | grep -v "^$"
echo "TUDO OK"
