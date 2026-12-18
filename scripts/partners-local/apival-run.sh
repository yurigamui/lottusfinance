#!/usr/bin/env bash
# Testa a migração 20261218500000 (API valor_atualizado com multi-fundo) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54396}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261218500000_partners_api_valor_multifundo.sql"; RB="$ROOT/supabase/rollback/20261218_api_valor_multifundo_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_apival_stub.sql" >/dev/null
echo "--- ANTES da migração (esperado: o bug, valor vazio para fundo só com membros multi-fundo) ---"
"${P[@]}" -At -c "select public._api_updated_values('00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-0000000000a1']::uuid[])"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica: ok"
"${P[@]}" -At -f "$D/_apival_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select position('m2.funder_id <> p_funder' in pg_get_functiondef('public._api_updated_values(uuid,uuid[])'::regprocedure)) > 0" | sed 's/^/restrição voltou (esperado t): /'
"${P[@]}" -At -c "update public.funder_members set active = true; select public._api_updated_values('00000000-0000-0000-0000-00000000000a', array['00000000-0000-0000-0000-0000000000a1']::uuid[])" | tail -1 | sed 's/^/após rollback, fundo A volta a {}: /'
! grep -q FALHOU "$WORK/out.txt"
