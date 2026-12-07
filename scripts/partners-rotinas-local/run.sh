#!/usr/bin/env bash
# Testa a migração de rotinas com gatilho (Partners) num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54332}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261204120000_partners_rotinas_gatilho.sql"
MIG3="$ROOT/supabase/migrations/20261207120000_partners_rotinas_destinatarios.sql"
"${P[@]}" -f "$D/_stub.sql" 2>&1 | grep -v NOTICE || true
"${P[@]}" -f "$D/_stub_lote4.sql" 2>&1 | grep -v NOTICE || true
echo "== aplicando migração"; "${P[@]}" -f "$MIG"
"${P[@]}" -f "$ROOT/supabase/migrations/20261204140000_partners_anexos_relatorios.sql"
echo "== testes"; "${P[@]}" -f "$D/_test.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "== testes anexos"; "${P[@]}" -f "$D/_test_anexos.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "== lote 4 · parte A (foto do lembrete antigo do sacado, antes da migração nova)"; "${P[@]}" -f "$D/_test_lote4_a.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "== aplicando migração do lote 4"; "${P[@]}" -f "$MIG3" 2>&1 | grep -v NOTICE || true
echo "== lote 4 · parte B (vencimento com modelo, pessoas escolhidas, reenvio, isolamento, segurança)"; "${P[@]}" -f "$D/_test_lote4_b.sql" 2>&1 | grep -v "^ t \|^---\|^ *$\|row)\|^ expect_err\|^ *$" | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "== reaplicando as três migrações (idempotência)"; "${P[@]}" -f "$MIG" 2>&1 | grep -v NOTICE || true; "${P[@]}" -f "$ROOT/supabase/migrations/20261204140000_partners_anexos_relatorios.sql" 2>&1 | grep -v NOTICE || true; "${P[@]}" -f "$MIG3" 2>&1 | grep -v NOTICE || true
"${P[@]}" -c "select public.run_fund_reminders() >= 0 as sem_ambiguidade" -t | grep -q t && echo "  ok (run_fund_reminders() sem ambiguidade)"
echo "== reversão (rollback do lote 4)"; "${P[@]}" -f "$ROOT/supabase/rollback/20261207_rotinas_destinatarios_reverter.sql" 2>&1 | grep -v NOTICE || true
"${P[@]}" -c "select to_regclass('public.fund_routine_recipients') is null as tabela_removida, to_regprocedure('public._notif_run_sel(uuid,timestamptz)') is null as funcao_removida" -t; echo "  ok"
