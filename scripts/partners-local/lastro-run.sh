#!/usr/bin/env bash
# Testa 20261219200000 (lastro trocável em qualquer situação) e o rollback num Postgres LOCAL descartável. O corpo de partner_set_operation_series no stub é cópia do de produção (14/12/2026).
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54397}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
cd "$D"
"${P[@]}" -v ON_ERROR_STOP=1 -f _lastro_stub.sql
"${P[@]}" -At -f _lastro_test.sql 2>&1 | grep -v "^$\|unpatch\|patch_fn\|^-*$\|row)"
echo "--- rollback"
"${P[@]}" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/rollback/20261219_lastro_troca_livre_reverter.sql" >/dev/null
"${P[@]}" -At -c "select 'rollback: volta a recusar paga = '||(pg_get_functiondef('public.partner_set_operation_series(uuid,uuid)'::regprocedure) like '%invalid_status%')"
"${P[@]}" -At -c "select 'rollback B: preview '||(pg_get_functiondef('public.partner_manual_preview(jsonb)'::regprocedure) not like '%amortization%')||' · create '||(pg_get_functiondef('public.partner_manual_create(jsonb)'::regprocedure) not like '%tranches%')||' · coluna removida '||(not exists (select 1 from information_schema.columns where table_name='operations' and column_name='amortization'))"
