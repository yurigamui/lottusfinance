#!/usr/bin/env bash
# Testa a migração 20261213100000 (Marca) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54398}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_marca_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261213100000_partners_marca.sql"
"${P[@]}" -At -f "$D/_marca_test.sql" 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^$" | tee "$WORK/out.txt"
echo "--- rollback com dados (deve recusar) ---"
"${P[@]}" -c "set test.uid='00000000-0000-0000-0000-0000000000c1'" -c "select 1" >/dev/null
"${P[@]}" -At -c "insert into public.funder_brand (funder_id) values ('00000000-0000-0000-0000-0000000000f1')" >/dev/null
"${P[@]}" -f "$ROOT/supabase/rollback/20261213_marca_reverter.sql" 2>&1 | tail -2 || true
echo "--- rollback sem dados ---"
"${P[@]}" -At -c "delete from public.funder_brand; delete from storage.objects where bucket_id='partner-brand'"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/rollback/20261213_marca_reverter.sql" && echo "rollback ok"
"${P[@]}" -At -c "select to_regclass('public.funder_brand'), (select count(*) from storage.buckets where id='partner-brand'), (select count(*) from pg_proc where proname like 'partners_brand%' or proname like '_brand%')"
echo "--- reaplica ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261213100000_partners_marca.sql" && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
