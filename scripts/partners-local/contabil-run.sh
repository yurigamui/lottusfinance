#!/usr/bin/env bash
# Testa a migração 20261217100000 (Contabilidade: lançamentos manuais, lote, regras) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54399}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261217100000_partners_contabil_manuais.sql"; RB="$ROOT/supabase/rollback/20261217_contabil_manuais_reverter.sql"
# extrai os corpos REAIS do repositório: _acct_post de 7 args (20261208) e partner_acct_entry_list (20261202, já com o rótulo 'Juros' da 20261211 aplicado na mão)
{
  awk '/^create or replace function public._acct_post\(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb, p_event uuid, p_bank uuid\)/{f=1} f{print} f&&/^end \$function\$;/{exit}' "$ROOT/supabase/migrations/20261208120000_partners_serie_evento_periodicidade.sql"
  echo "create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language plpgsql security definer set search_path to '' as \$function\$ begin perform public._acct_post(p_funder, p_date, p_hist, p_source, p_lines, null::uuid, null::uuid); end \$function\$;"
  awk '/^create or replace function public.partner_acct_entry_list/{f=1} f{print} f&&/^end \$function\$;/{exit}' "$ROOT/supabase/migrations/20261202120000_partners_treasury_evento_contabil.sql"
} > "$WORK/_real.sql"
[ "$(grep -c 'create or replace function' "$WORK/_real.sql")" = 3 ] || { echo "extração falhou"; exit 1; }
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_contabil_stub.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$WORK/_real.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_contabil_pre.sql" > "$WORK/pre.txt"   # linha de base: lista e _acct_post ANTES da migração (para provar que nada muda sem regra)
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG"
"${P[@]}" -At -f "$D/_contabil_test.sql" 2>&1 | grep -v "^SET$\|^GRANT\|^REVOKE\|^INSERT\|^RESET\|^CREATE\|^DO$\|^UPDATE\|^DELETE\|^$" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
"${P[@]}" -At -c "select (select count(*) from pg_proc where proname in ('partner_acct_entries_delete','partner_acct_entry_update','partner_acct_rule_catalog','_acct_is_manual','_acct_rule_catalog')),
  (select count(*) from pg_proc where proname = '_acct_post' and prosrc like '%''jur''%'), (select count(*) from pg_proc where proname = 'partner_acct_entry_list' and prosrc like '%editable%')"
echo "--- reaplica ---"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "reaplicou ok"
! grep -q FALHOU "$WORK/out.txt"
