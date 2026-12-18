#!/usr/bin/env bash
# Testa a migração 20261218100000 (Partners multi-fundo) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54397}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261218100000_partners_multifundo.sql"; RB="$ROOT/supabase/rollback/20261218_multifundo_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_multifundo_stub.sql" >/dev/null
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG"
L5="$ROOT/supabase/migrations/20261218200000_partners_multifundo_limite5.sql"; L5RB="$ROOT/supabase/rollback/20261218_multifundo_limite5_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$L5" && echo "limite5 aplicado"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$L5" >/dev/null 2>&1 && echo "ERRO: limite5 reaplicou sem falhar" || echo "limite5 não reaplica (trecho já trocado): ok"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$L5RB" && echo "rollback limite5 ok"
"${P[@]}" -At -c "select position('>= 3 then raise exception ''signup_limit' in pg_get_functiondef('public.partner_signup(jsonb)'::regprocedure)) > 0" | sed 's/^/teto voltou a 3 (esperado t): /'
"${P[@]}" -v ON_ERROR_STOP=1 -f "$L5" && echo "limite5 reaplicado após rollback"
echo "--- reaplica (idempotência) ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" 2>&1 | { grep -v "NOTICE" || true; }; echo "reaplicou ok"
"${P[@]}" -At -f "$D/_multifundo_test.sql" 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^DO$\|^UPDATE\|^$" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select (select count(*) from pg_proc where proname in ('partner_my_funders','partner_add_funder','_partner_max_funders')) || '|' || (select count(*) from pg_proc where proname='partner_switch_funder')" | sed 's/^/funções restantes (esperado 0|1): /'
echo "--- reaplica depois do rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
