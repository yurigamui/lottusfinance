#!/usr/bin/env bash
# Testa a migração 20261215100000 (Faturamento perfil) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54397}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_faturamento_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261215100000_partners_faturamento_perfil.sql"
"${P[@]}" -At -f "$D/_faturamento_test.sql" 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^$" | tee "$WORK/out.txt"
echo "--- rollback com dados (deve recusar) ---"
"${P[@]}" -At -c "insert into public.funder_billing_profile (funder_id,emails,billing_name,billing_doc,cep,logradouro,numero,bairro,cidade,uf) values ('00000000-0000-0000-0000-0000000000f2',array['x@y.com'],'Fundo B','11222333000181','01310100','Av X','1','Centro','São Paulo','SP') on conflict do nothing" >/dev/null
"${P[@]}" -f "$ROOT/supabase/rollback/20261215_faturamento_perfil_reverter.sql" 2>&1 | grep -m1 rollback_bloqueado || true
echo "--- rollback sem dados ---"
"${P[@]}" -At -c "delete from public.funder_billing_profile"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/rollback/20261215_faturamento_perfil_reverter.sql" && echo "rollback ok"
"${P[@]}" -At -c "select to_regclass('public.funder_billing_profile'), (select count(*) from pg_proc where proname like '%billing_profile%' or proname like '_billing_emails_ok' or proname='_bo_billing_guard')"
echo "--- reaplica ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/20261215100000_partners_faturamento_perfil.sql" && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
