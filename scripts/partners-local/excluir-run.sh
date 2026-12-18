#!/usr/bin/env bash
# Testa a migração 20261221300000 (só lança com evento contábil parametrizado) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54402}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261221800000_partners_op_amend_excluir_parcela.sql"; RB="$ROOT/supabase/rollback/20261221_op_amend_excluir_parcela_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_excluir_stub.sql" >/dev/null
for fn in "partner_op_amend(uuid,jsonb)"; do "${P[@]}" -At -c "select pg_get_functiondef('public.$fn'::regprocedure)" > "$WORK/antes_$fn.txt"; done
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica (âncoras já trocadas): ok"
"${P[@]}" -At -f "$D/_excluir_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
for fn in "partner_op_amend(uuid,jsonb)"; do
  "${P[@]}" -At -c "select pg_get_functiondef('public.$fn'::regprocedure)" > "$WORK/depois_$fn.txt"
  diff -q "$WORK/antes_$fn.txt" "$WORK/depois_$fn.txt" >/dev/null && echo "$fn voltou idêntica ao original: ok" || { echo "DIFERENTE após rollback: $fn"; diff "$WORK/antes_$fn.txt" "$WORK/depois_$fn.txt" | head -10; exit 1; }
done
! grep -q FALHOU "$WORK/out.txt"
