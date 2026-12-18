#!/usr/bin/env bash
# Testa a migração 20261221100000 (baixa parcial) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54394}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261221100000_partners_baixa_parcial.sql"; RB="$ROOT/supabase/rollback/20261221_baixa_parcial_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_parcial_stub.sql" >/dev/null
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica (tabela já existe): ok"
"${P[@]}" -At -f "$D/_parcial_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select (select count(*) from pg_proc where proname in ('partner_baixa_parcial','partner_baixa_parcial_preview','partner_baixa_parcial_undo','partner_installments_balance','partner_installment_partials','_partial_state','_partial_replay')) || '|' || coalesce(to_regclass('public.receivable_partials')::text,'sem tabela')" | sed 's/^/restantes (esperado 0|sem tabela): /'
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "reaplica depois do rollback: ok"
! grep -q FALHOU "$WORK/out.txt"
