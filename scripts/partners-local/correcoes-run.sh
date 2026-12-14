#!/usr/bin/env bash
# Testa 20261219100000 (correções de listas: valor de quitação, op_code, cedentes em aberto, investidores integralizado) e o rollback, num Postgres LOCAL descartável.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54398}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
cd "$D"
"${P[@]}" -v ON_ERROR_STOP=1 -f _correcoes_stub.sql
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261219100000_partners_correcoes_listas.sql"
"${P[@]}" -At -f _correcoes_test.sql
echo "--- reaplicar (deve recusar)"
{ "${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261219100000_partners_correcoes_listas.sql" 2>&1 || true; } | grep -m1 "pre_check" || { echo "ERRO: não recusou"; exit 1; }
echo "--- rollback"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/rollback/20261219_correcoes_listas_reverter.sql"
"${P[@]}" -At -c "select 'funções novas restantes: '||count(*) from pg_proc where proname in ('_payoff_calc','_op_payoff','partner_cedentes_open','partner_investors_integralized','partner_installments_payoff','_sub_integralized_value')"
"${P[@]}" -At -c "select pg_get_functiondef('public.partner_operations(text)'::regprocedure) like '%payoff%' as op_ainda_tem_payoff, pg_get_functiondef('public.partner_receivables(text,text)'::regprocedure) like '%op_code%' as rec_ainda_tem_opcode"
