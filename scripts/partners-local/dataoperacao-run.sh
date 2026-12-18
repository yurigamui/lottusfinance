#!/usr/bin/env bash
# Testa a migração 20261221200000 (lançamentos de operação datados no dia da operação) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54396}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261221200000_partners_contabil_data_operacao.sql"; RB="$ROOT/supabase/rollback/20261221_contabil_data_operacao_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_dataop_stub.sql" >/dev/null
"${P[@]}" -At -c "select pg_get_functiondef('public._acct_sync(uuid)'::regprocedure)" > "$WORK/antes.txt"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica (âncoras já trocadas): ok"
"${P[@]}" -At -f "$D/_dataop_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select pg_get_functiondef('public._acct_sync(uuid)'::regprocedure)" > "$WORK/depois.txt"
diff -q "$WORK/antes.txt" "$WORK/depois.txt" >/dev/null && echo "_acct_sync voltou idêntica ao original: ok" || { echo "DIFERENTE após rollback"; diff "$WORK/antes.txt" "$WORK/depois.txt" | head; exit 1; }
! grep -q FALHOU "$WORK/out.txt"
