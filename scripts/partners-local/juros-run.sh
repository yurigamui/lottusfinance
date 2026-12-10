#!/usr/bin/env bash
# Testa a migração 20261211100000 (pagamento só dos juros) e o rollback num Postgres LOCAL descartável. Nunca toca o Supabase.
# Precisa dos corpos de produção (pg_get_functiondef, um arquivo por função) em $PRODFN. Uso: PRODFN=/caminho/prodfn scripts/partners-local/juros-run.sh
set -euo pipefail
D="$(cd "$(dirname "$0")" && pwd)"; ROOT="$D/../.."; : "${PRODFN:?defina PRODFN com a pasta dos corpos de produção}"
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"; WORK="$(mktemp -d)"; PORT="${PG_PORT:-54337}"
RUN=(); [ "$(id -u)" = 0 ] && { chown postgres "$WORK"; chmod 755 "$WORK"; RUN=(su postgres -c); }
q() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
q "$BIN/initdb -D $WORK/data -A trust -U postgres >/dev/null"
q "$BIN/pg_ctl -D $WORK/data -o '-p $PORT -k $WORK' -l $WORK/log -w start >/dev/null"
trap 'q "$BIN/pg_ctl -D $WORK/data -m fast stop >/dev/null" || true; rm -rf "$WORK"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres -d postgres)
export PGOPTIONS="-c client_min_messages=notice -c check_function_bodies=off"
MIG="$ROOT/supabase/migrations/20261211100000_partners_resgate_juros.sql"; REV="$ROOT/supabase/rollback/20261211_resgate_juros_reverter.sql"
cd "$D"
"${P[@]}" -f _stub_partners.sql 2>&1 | grep -v NOTICE || true
"${P[@]}" -f _juros_stub.sql
# corpos reais de produção (os que a migração lê e altera, mais os de que ela depende)
for f in _series_points _lot_pu _acct_alloc _acct_post _acct_post_val _acct_sync _acct_src_party _position_qty _position_value _positions _redemption_calc _treasury_items partner_redemption_create partner_redemption_update \
         partner_redemption_confirm partner_redemption_cancel partner_redemption_delete partner_redemptions_list partner_subs_list partner_position_detail partner_fund_summary partner_cashflow invest_portfolio portal_investor_view partner_acct_entry_list; do
  sed '/^AS \$function\$$/! s/\$function\$$/$function$;/' "$PRODFN/$f.sql" | "${P[@]}"
done
# _series_pu de produção (migração 20261210120000, já aplicada)
awk '/^create or replace function public\._series_pu/,/^\$function\$;/' "$ROOT/supabase/migrations/20261210120000_partners_pu_sem_lacunas.sql" > "$WORK/series_pu.sql"; "${P[@]}" -f "$WORK/series_pu.sql"
# estado de produção para o fundo de teste
"${P[@]}" <<'SQL'
insert into public.funders (id) values ('00000000-0000-0000-0000-0000000000f1');
insert into public.funder_members (id, funder_id, user_id) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1');
insert into public.acct_accounts (funder_id, code, name, system_key) select '00000000-0000-0000-0000-0000000000f1', '1.' || k, k, k from unnest(array['banco_default','dc_vencer','rend_apropriar','deb_pagar','ir_retido','iof_retido','comissoes_pagar','fornecedores','resgates_pagar','desp_comissao','desp_escrit','desp_rend_deb','desp_diversa']) k;
insert into public.debenture_series (id, funder_id, emission, series) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000f1', '1', 'MODELO');
insert into public.funder_parties (id, funder_id, legal_name, cnpj) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000f1', 'Modelo', '12345678901');
insert into public.debenture_subscriptions (id, funder_id, series_id, investor_id, amount, quantity, unit_price, pay_date) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 1000, 1, 1000, '2025-01-01');
insert into public.debenture_valuations (series_id, on_date, unit_price) select '00000000-0000-0000-0000-0000000000b1', d::date, round(1000 * power(1.01, (d::date - date '2025-01-01') / 30.0), 8) from generate_series('2025-01-01'::date, '2026-12-09'::date, interval '1 day') d;
update public.debenture_subscriptions set quantity = 10, amount = 10000 where id = '00000000-0000-0000-0000-0000000000e1';
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, amount, quantity, unit_price, pay_date, created_at) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 15000, 15, 1000, '2025-03-10', '2025-03-10 10:00+00'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 5000, 5, 1000, '2025-06-20', '2025-06-20 10:00+00');
insert into public.debenture_redemptions (funder_id, series_id, investor_id, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 4, 1050, 4200, 4000, 200, 0, 45, 4155, 'paid', '2025-04-15'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 8, 1100, 8800, 8000, 800, 0, 180, 8620, 'paid', '2025-09-01');
SQL
# o teste de produção, com os ids do fundo de teste local
sed -e 's/<ID_FUNDO>/00000000-0000-0000-0000-0000000000f1/g' -e 's/<USER_ID_MEMBRO>/00000000-0000-0000-0000-0000000000c1/' -e 's/<ID_SERIE_MODELO>/00000000-0000-0000-0000-0000000000b1/' \
    -e 's/<ID_INVESTIDOR_MODELO>/00000000-0000-0000-0000-0000000000d1/' -e 's/<ID_APORTE_MODELO>/00000000-0000-0000-0000-0000000000e1/' "$D/_juros_test.sql" > "$WORK/t.sql"
echo "== snapshot de antes (funções e hashes), migração e testes na MESMA sessão"
FNS="'_acct_alloc','_acct_post_val','_acct_sync','_position_qty','_position_value','_positions','_redemption_calc','_acct_src_party','_treasury_items','partner_redemption_create','partner_redemption_update','partner_redemption_delete','partner_redemptions_list','partner_subs_list','partner_position_detail','partner_fund_summary','partner_cashflow','invest_portfolio','portal_investor_view','partner_acct_entry_list'"
"${P[@]}" -c "create table public.zz_fn_before as select p.proname, pg_get_functiondef(p.oid) def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ($FNS)"
cat > "$WORK/snap.sql" <<'SQL'
create or replace function pg_temp.jcalc(p_s uuid, p_i uuid) returns text language plpgsql as $$ begin return public._redemption_calc(p_s, p_i, 1, public._today_br())::text; exception when others then return 'ERR:' || sqlerrm; end $$;
create temp table juros_snap as select 'alloc'::text k, md5(coalesce((select string_agg(a::text, '|' order by a::text) from public._acct_alloc('00000000-0000-0000-0000-0000000000f1') a), '')) h
  union all select 'pos', md5(coalesce((select string_agg(jsonb_build_object('i', x->'investor_id', 's', x->'series_id', 'q', x->'quantity', 'v', x->'value', 'inv', x->'invested', 'g', x->'gain')::text, '|' order by x->>'investor_id', x->>'series_id')
  from jsonb_array_elements(public._positions('00000000-0000-0000-0000-0000000000f1'::uuid)) x), ''))
  union all select 'calc', md5(coalesce((select string_agg(pg_temp.jcalc((x->>'series_id')::uuid, (x->>'investor_id')::uuid), '|' order by x->>'investor_id', x->>'series_id') from jsonb_array_elements(public._positions('00000000-0000-0000-0000-0000000000f1'::uuid)) x), ''));
SQL
set +e; "${P[@]}" -c "begin" -f "$WORK/snap.sql" -f "$MIG" -f "$WORK/t.sql" 2>&1 | grep -v "^ *patch_fn\|^---\|^ *$\|^(1 row)" | sed 's/^psql:[^ ]* NOTICE:  /  /'; set -e
if [ -f "$REV" ]; then
  echo "== migração aplicada de verdade (o teste acima foi revertido) e depois a reversão"; "${P[@]}" -f "$MIG" >/dev/null; "${P[@]}" -f "$REV"; echo "  reversão executada"
  "${P[@]}" -t -c "select to_regclass('public.debenture_redemption_lots') is null as tabela_removida, not exists (select 1 from information_schema.columns where table_name='debenture_redemptions' and column_name='kind') as kind_removida, (select count(*) from pg_proc where proname in ('_lot_pu_of','_lot_bases','_interest_calc','_interest_lots','_interest_series_check','partner_interest_create','partner_interest_update','partner_interest_preview','partner_position_card')) = 0 as funcoes_removidas"
  echo "== corpos das funções alteradas voltaram ao de produção (diferenças):"
  "${P[@]}" -t -c "select coalesce(string_agg(b.proname, ', '), 'nenhuma') from public.zz_fn_before b join pg_proc p on p.proname = b.proname and p.pronamespace = 'public'::regnamespace where pg_get_functiondef(p.oid) is distinct from b.def"
  echo "== reaplicação depois da reversão"; "${P[@]}" -f "$MIG" >/dev/null; echo "  ok"
fi
