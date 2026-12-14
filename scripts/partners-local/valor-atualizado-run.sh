#!/usr/bin/env bash
# Testa a migração 20261214100000 (Valor atualizado / Valor integralizado) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
# Os stubs (_valor_stub.sql) reproduzem só os trechos de produção que a migração toca; _ff_state e partner_operation_note são STUBS, não os corpos de produção.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54399}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261214100000_partners_valor_atualizado.sql"; REV="$ROOT/supabase/rollback/20261214_valor_atualizado_reverter.sql"
cd "$D"
"${P[@]}" -v ON_ERROR_STOP=1 -f _valor_stub.sql
"${P[@]}" -v ON_ERROR_STOP=1 -f _valor_seed.sql
echo "--- desempenho: base + 200 operações e 10 séries x 30 aportes (antes da migração = linha de base)"
"${P[@]}" -v ON_ERROR_STOP=1 -f _valor_perf_seed.sql
"${P[@]}" -At -f _valor_perf_before.sql
"${P[@]}" -At -c "create table zz_def as select p.proname, pg_get_functiondef(p.oid) d, p.proacl::text acl from pg_proc p where p.proname in ('partner_operations','partner_series_list')"
echo "--- migração"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG"
echo "--- desempenho depois + contrato (hash das linhas sem a chave nova = hash de antes)"
"${P[@]}" -At -f _valor_perf_after.sql
"${P[@]}" -At -c "delete from public.operations where status = 'perf'; delete from public.stub_note where op not in (select id from public.operations); delete from public.debenture_subscriptions where series_id in (select id from public.debenture_series where emission = 'perf'); delete from public.debenture_series where emission = 'perf'" >/dev/null
echo "--- testes"
"${P[@]}" -At -f _valor_test.sql 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^$" | tee "$WORK/out.txt"
echo "--- reaplicar sobre migração já aplicada (deve recusar)"
{ "${P[@]}" -f "$MIG" 2>&1 || true; } | grep -m1 "pre_check" || { echo "ERRO: não recusou"; exit 1; }
echo "--- rollback"
"${P[@]}" -v ON_ERROR_STOP=1 -c "begin" -f "$REV" -c "commit" && echo "rollback ok"
"${P[@]}" -At -c "select (select count(*) from pg_proc where proname in ('_op_note','_note_chain_value','_op_updated_value','_series_integralized_value')) || ' funções restantes (esperado 0)'" \
  -c "select (select count(*) from pg_proc where pronamespace='public'::regnamespace and pg_get_functiondef(oid) like '%updated%' and proname = 'partner_operations') || ' partner_operations ainda com updated (esperado 0)'" \
  -c "select (select count(*) from pg_proc where proname='partner_series_list' and pg_get_functiondef(oid) like '%integralized_value%') || ' partner_series_list ainda com integralized_value (esperado 0)'"
"${P[@]}" -At -c "select (select count(*) from zz_def z join pg_proc p on p.proname = z.proname and p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and pg_get_functiondef(p.oid) = z.d and coalesce(p.proacl::text,'') = coalesce(z.acl,'')) || ' de 2 funções idênticas (corpo e ACL) às de antes da migração (esperado 2)'"
echo "--- reaplica depois do rollback"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
