-- Reverte 20261210120000: _series_autovalue e _series_pu voltam ao corpo de produção lido em 09/12/2026.
-- ATENÇÃO: as linhas de debenture_valuations gravadas para fechar lacunas NÃO são apagadas (são valores corretos do índice); a contabilidade das séries é recalculada na próxima abertura da Contabilidade.
create or replace function public._series_autovalue(p_series uuid, p_backfill boolean default false)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare s public.debenture_series; v_start date; v_end date;
begin
  select * into s from public.debenture_series where id = p_series;
  if not found or s.indexer in ('manual', 'period') or s.status <> 'open' or not coalesce(s.pu_updates, false) then return 0; end if;
  v_start := public._series_start(p_series);
  v_end := public._today_br();
  return public._series_fill(p_series, case when p_backfill then v_start + 1 else v_end end, v_end);
end $function$;
create or replace function public._series_pu(p_series uuid, p_date date)
 returns numeric
 language sql
 stable security definer
 set search_path to ''
as $function$
  select case when s.pu_updates then coalesce((select v.unit_price from public.debenture_valuations v where v.series_id = s.id and v.on_date <= p_date order by v.on_date desc limit 1), s.unit_price) else s.unit_price end
  from public.debenture_series s where s.id = p_series;
$function$;
