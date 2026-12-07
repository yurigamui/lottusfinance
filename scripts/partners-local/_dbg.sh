#!/usr/bin/env bash
# Testa a migração 20261208120000 (série: evento contábil e periodicidade da valorização) num Postgres LOCAL descartável. Nunca toca o Supabase.
# Uso: scripts/partners-local/serie-run.sh [perf]   (sem argumento: testes; "perf": também mede o desempenho)
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54333}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
export PGOPTIONS="-c client_min_messages=notice"
MIG0="$ROOT/supabase/migrations/20261202120000_partners_treasury_evento_contabil.sql"
MIG="$ROOT/supabase/migrations/20261208120000_partners_serie_evento_periodicidade.sql"
REV="$ROOT/supabase/rollback/20261208_serie_evento_periodicidade_reverter.sql"
sed 's/public\._acct_sync(p_funder uuid)/public._acct_sync_prod(p_funder uuid)/' "$D/_prod_acct_sync.sql" > "$WORK/prod_copy.sql"
cd "$D"
"${P[@]}" -f _stub_partners.sql 2>&1 | grep -v NOTICE || true
"${P[@]}" -f "$MIG0" 2>&1 | grep -v NOTICE || true
"${P[@]}" -f _stub_serie.sql; "${P[@]}" -f _prod_acct_sync.sql; "${P[@]}" -f "$WORK/prod_copy.sql"
echo "== estado de produção: _acct_sync_prod e _acct_sync idênticas (corpo real)"; "${P[@]}" -t -c "select (select prosrc from pg_proc where proname='_acct_sync') = (select prosrc from pg_proc where proname='_acct_sync_prod') as corpos_iguais"
echo "== aplicando migração"; "${P[@]}" -f "$MIG"
echo "== reaplicando (idempotência)"; "${P[@]}" -f "$MIG"; echo "  ok"
"${P[@]}" -f _seed.sql; "${P[@]}" -f _serie_seed.sql
export WORK; "${P[@]}" -f _serie_perf_seed.sql >/dev/null 2>&1; cat "$DBG" | "${P[@]}" 2>&1 | tail -2; grep "duration:|Query Text" "$WORK/log" | cut -c1-170 | head -40; exit 0
echo "== testes (eventos, RPCs, segurança)"; "${P[@]}" -f _serie_test2.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
if [ "${1:-}" = perf ]; then echo "== desempenho"; "${P[@]}" -f _serie_perf.sql 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'; fi
if [ -f "$REV" ]; then
  echo "== reversão"; "${P[@]}" -f "$REV"
  "${P[@]}" -t -c "select (select prosrc from pg_proc where proname='_acct_sync') = (select prosrc from pg_proc where proname='_acct_sync_prod') as sync_voltou_ao_de_producao, to_regclass('public.debenture_series_acct_points') is null as tabela_removida, not exists (select 1 from information_schema.columns where table_name='debenture_series' and column_name in ('valuation_freq','integralization_event_id','valuation_event_id')) as colunas_removidas, to_regprocedure('public.partner_series_acct_get(uuid)') is null as rpc_removida, (select count(*) from pg_proc where proname='_acct_post')=1 as post_so_5_args"
  echo "== reaplicação depois da reversão"; "${P[@]}" -f "$MIG"; echo "  ok"
fi
