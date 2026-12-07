#!/usr/bin/env bash
# Testa a migração 20261209130000 (contrato-mãe opcional) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
# Uso: scripts/partners-local/mae-run.sh
# Estado "antes": os corpos de produção são os do próprio arquivo de rollback (não há outra cópia no repositório).
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54334}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
export PGOPTIONS="-c client_min_messages=notice"
MIG="$ROOT/supabase/migrations/20261209130000_partners_contrato_mae_opcional.sql"
REV="$ROOT/supabase/rollback/20261209_contrato_mae_opcional_reverter.sql"
flt() { sed 's/^psql:[^ ]* NOTICE:  /  /' | grep -v '^  ok - ' || true; }
cd "$D"
"${P[@]}" -f _mae_stub.sql
echo "== estado anterior (corpos de produção = arquivo de rollback) + grants"; "${P[@]}" -f "$REV"; "${P[@]}" -f _mae_grants.sql
echo "== aplicando migração"; "${P[@]}" -f "$MIG"
echo "== reaplicando (idempotência)"; "${P[@]}" -f "$MIG"; echo "  ok"
echo "== testes (mostra só falhas e total)"; "${P[@]}" -f _mae_test.sql 2>&1 | flt
"${P[@]}" -t -c "select count(*) || ' verificações ok de ' || (select count(*) from public._mae_res) from public._mae_res where ok"
echo "== reversão"; "${P[@]}" -f "$REV"
echo "== testes pós-reversão"; "${P[@]}" -f _mae_rollback_test.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /' | grep -c 'ok - ' | sed 's/^/  verificações ok: /'
echo "== reaplicando a migração depois da reversão + suíte completa"; "${P[@]}" -f "$MIG"; "${P[@]}" -f _mae_test.sql 2>&1 | flt
"${P[@]}" -t -c "select count(*) || ' verificações ok de ' || (select count(*) from public._mae_res) from public._mae_res where ok"
