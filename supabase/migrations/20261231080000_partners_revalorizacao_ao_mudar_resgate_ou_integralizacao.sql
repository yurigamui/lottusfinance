-- Partners: como o PU das séries por operações desconta resgates e considera as integralizações, qualquer mudança
-- em resgates ou integralizações dessas séries recalcula a valorização da série desde o início.
create or replace function public._trg_series_revalue_new() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select distinct n.series_id from new_rows n join public.debenture_series s on s.id = n.series_id and s.valuation_by_ops where n.series_id is not null loop
    perform public._series_autovalue(r.series_id, true);
  end loop;
  return null;
end $$;
revoke all on function public._trg_series_revalue_new() from public, anon, authenticated;

drop trigger if exists series_revalue_ins on public.debenture_redemptions;
create trigger series_revalue_ins after insert on public.debenture_redemptions referencing new table as new_rows for each statement execute function public._trg_series_revalue_new();
drop trigger if exists series_revalue_upd on public.debenture_redemptions;
create trigger series_revalue_upd after update on public.debenture_redemptions referencing new table as new_rows for each statement execute function public._trg_series_revalue_new();
drop trigger if exists series_revalue_ins on public.debenture_subscriptions;
create trigger series_revalue_ins after insert on public.debenture_subscriptions referencing new table as new_rows for each statement execute function public._trg_series_revalue_new();
drop trigger if exists series_revalue_upd on public.debenture_subscriptions;
create trigger series_revalue_upd after update on public.debenture_subscriptions referencing new table as new_rows for each statement execute function public._trg_series_revalue_new();
