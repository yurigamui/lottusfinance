#!/usr/bin/env bash
# Testa a migração 20261221300000 (só lança com evento contábil parametrizado) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54404}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -h "$WORK" -p "$PORT" -U postgres -d postgres)
MIG="$ROOT/supabase/migrations/20261222200000_partners_contabil_regras_por_tipo.sql"; RB="$ROOT/supabase/rollback/20261222_contabil_regras_por_tipo_reverter.sql"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$D/_regrastipo_stub.sql" >/dev/null
for m in 20261221300000_partners_contabil_exige_evento 20261221600000_partners_contabil_recebimento_baixa_dc 20261221700000_partners_contabil_apropriacao_mensal 20261221900000_partners_contabil_juros_nota_comercial; do "${P[@]}" -v ON_ERROR_STOP=1 -f "$ROOT/supabase/migrations/$m.sql" >/dev/null; done
for fn in "_acct_post(uuid,date,text,text,jsonb,uuid,uuid)" "_acct_sync(uuid)" "_acct_rule_catalog()" "partner_acct_events()" "partner_acct_event_save(jsonb)"; do "${P[@]}" -At -c "select pg_get_functiondef('public.$fn'::regprocedure)" > "$WORK/antes_$fn.txt"; done
"${P[@]}" -At -c "select public._acct_sync('00000000-0000-0000-0000-00000000000f')" >/dev/null
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" && echo "migração aplicada"
"${P[@]}" -v ON_ERROR_STOP=1 -f "$MIG" >/dev/null 2>&1 && echo "ERRO: reaplicou sem falhar" || echo "não reaplica (âncoras já trocadas): ok"
"${P[@]}" -At -f "$D/_regrastipo_test.sql" 2>&1 | grep "ok  \|FALHOU\|ERROR" | tee "$WORK/out.txt"
echo "--- rollback ---"
"${P[@]}" -c "update public.acct_event_lines set base = null" >/dev/null; "${P[@]}" -v ON_ERROR_STOP=1 -f "$RB" && echo "rollback ok"
for fn in "_acct_post(uuid,date,text,text,jsonb,uuid,uuid)" "_acct_sync(uuid)" "_acct_rule_catalog()" "partner_acct_events()" "partner_acct_event_save(jsonb)"; do
  "${P[@]}" -At -c "select pg_get_functiondef('public.$fn'::regprocedure)" > "$WORK/depois_$fn.txt"
  diff -q "$WORK/antes_$fn.txt" "$WORK/depois_$fn.txt" >/dev/null && echo "$fn voltou idêntica ao original: ok" || { echo "DIFERENTE após rollback: $fn"; diff "$WORK/antes_$fn.txt" "$WORK/depois_$fn.txt" | head -10; exit 1; }
done
! grep -q FALHOU "$WORK/out.txt"
