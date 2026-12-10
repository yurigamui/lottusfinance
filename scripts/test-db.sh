#!/usr/bin/env bash
# Testa as migrações de supabase/migrations num Postgres LOCAL descartável (nunca no Supabase).
# Uso: scripts/test-db.sh            (precisa de initdb/pg_ctl/psql do PostgreSQL 15+)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
WORK="$(mktemp -d)"; PORT="${PG_PORT:-54330}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
export PGOPTIONS="-c client_min_messages=warning"
P=(psql -X -q -v ON_ERROR_STOP=1 -v ROOT="$ROOT" -h "$WORK" -p "$PORT" -U postgres -d postgres)
"${P[@]}" -f "$ROOT/supabase/tests/_stub_wealth.sql"
"${P[@]}" -f "$ROOT/supabase/tests/_stub_admin_billing.sql"   # Admin: planos, preços e cobrança (reprodução mínima de produção)
"${P[@]}" -f "$ROOT/supabase/tests/_stub_admin_sign.sql"      # Admin/Sign: assinaturas das RPCs de escrita da mensageria
"${P[@]}" -f "$ROOT/supabase/tests/_stub_invest.sql"           # Invest: convites, vínculos e auth.uid() simulado
# PG_ONLY="regex" (opcional) roda só migrações e testes cujo nome casa (ex.: PG_ONLY='admin|seguranca'); o padrão roda tudo.
sel() { if [ -n "${PG_ONLY:-}" ]; then grep -E "$PG_ONLY" || true; else cat; fi; }
MIGS=$(ls "$ROOT"/supabase/migrations/*.sql | sel); TESTS=$(ls "$ROOT"/supabase/tests/[!_]*.sql | sel)
for m in $MIGS; do echo "· aplicando $(basename "$m")"; "${P[@]}" -f "$m"; done
# idempotência. invest_accept_terms(text,text) é dropada antes: a 2ª migração do Invest lhe dá defaults e create or replace da 1ª não os remove.
for m in $MIGS; do "${P[@]}" -c "drop function if exists public.invest_accept_terms(text, text)"; "${P[@]}" -f "$m"; done
echo "· migrações reaplicadas sem erro (idempotentes)"
for t in $TESTS; do echo "· teste $(basename "$t")"; PGOPTIONS="" "${P[@]}" -t -f "$t" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /; s/^NOTICE:  /  /' | grep -v '^\s*$'; done
