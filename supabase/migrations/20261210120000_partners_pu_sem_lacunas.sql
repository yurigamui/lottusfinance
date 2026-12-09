-- Partners · P.U. das séries com indexador: sem lacunas e rendimento igual para todos os aportes (lote 5, item 3).
-- Causa lida em produção (09/12/2026): a 6ª Série (pré, 2,65% a.m.) foi criada em 07/12 com aportes de 02/12 e de 07/12. O cron diário
-- (_series_autovalue_all) só grava o dia corrente, então 03 a 07/12 nunca ganharam linha em debenture_valuations. _series_pu devolvia o P.U. inicial
-- (R$ 1.000) para 07/12 e, como o cálculo individual do lote é P.U.(hoje) / P.U.(data do aporte), o aporte de 07/12 herdou o rendimento de 02/12 a 08/12.
-- Esta migração: (1) _series_autovalue passa a preencher a partir da primeira data útil SEM linha (não só hoje): lacunas se fecham sozinhas, inclusive aportes retroativos;
-- (2) _series_pu, quando não existe nenhuma linha até a data, calcula pelo índice (P.U. inicial x fator do início até a data) em vez de congelar no P.U. inicial;
-- (3) fecha agora as lacunas existentes (só séries abertas com indexador automático). Cada aporte rende a partir da própria data: P.U.(data) / P.U.(data do aporte).
-- Corpos de produção idênticos, exceto os trechos marcados "MUDA". APLICADA em produção em 09/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261210_pu_sem_lacunas_reverter.sql
create or replace function public._series_autovalue(p_series uuid, p_backfill boolean default false)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare s public.debenture_series; v_start date; v_end date; v_from date;
begin
  select * into s from public.debenture_series where id = p_series;
  if not found or s.indexer in ('manual', 'period') or s.status <> 'open' or not coalesce(s.pu_updates, false) then return 0; end if;
  v_start := public._series_start(p_series);
  v_end := public._today_br();
  -- MUDA: primeira data útil sem linha (fecha lacunas); sem lacuna, só hoje (como antes)
  select min(g::date) into v_from from generate_series((v_start + 1)::timestamp, v_end::timestamp, interval '1 day') g
   where extract(isodow from g) < 6 and not exists (select 1 from public.debenture_valuations v where v.series_id = p_series and v.on_date = g::date);
  return public._series_fill(p_series, case when p_backfill then v_start + 1 else coalesce(v_from, v_end) end, v_end);
end $function$;

create or replace function public._series_pu(p_series uuid, p_date date)
 returns numeric
 language sql
 stable security definer
 set search_path to ''
as $function$
  select case when s.pu_updates then coalesce((select v.unit_price from public.debenture_valuations v where v.series_id = s.id and v.on_date <= p_date order by v.on_date desc limit 1),
            -- MUDA: sem linha até a data, índice automático: P.U. inicial corrigido do início até a data (antes: P.U. inicial parado)
            case when s.indexer in ('cdi', 'cdi_plus', 'ipca', 'ipca_plus', 'pre') and p_date > public._series_start(s.id)
                 then round(s.unit_price * public._series_factor(s, public._series_start(s.id), p_date), 8) end,
            s.unit_price) else s.unit_price end
  from public.debenture_series s where s.id = p_series;
$function$;

-- fecha as lacunas de hoje (idempotente: sem lacunas, só regrava o dia corrente)
select public._series_autovalue_all();
