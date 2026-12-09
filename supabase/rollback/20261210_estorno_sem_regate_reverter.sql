-- Reverte 20261210100000: volta os dois gatilhos ao corpo de produção lido em 09/12/2026.
create or replace function public._operation_documents_gate()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_missing jsonb;
begin
  if new.status in ('approved', 'paid') and old.status is distinct from new.status then
    v_missing := public._operation_documents_missing(new.id);
    if jsonb_array_length(v_missing) > 0 then
      raise exception 'documents_missing' using detail = (select string_agg(x, '; ') from jsonb_array_elements_text(v_missing) x);
    end if;
  end if;
  return new;
end;
$function$;
create or replace function public._operation_series_gate()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare s public.debenture_series;
begin
  if new.funder_id is distinct from old.funder_id then new.series_id := null; end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and new.funder_id is not null then
    if new.series_id is null then
      if exists (select 1 from public.debenture_series where funder_id = new.funder_id and status = 'open') then raise exception 'series_required'; end if;
    else
      select * into s from public.debenture_series where id = new.series_id;
      if s.total_amount - public._series_allocated(s.id, new.id) < new.gross_amount then raise exception 'series_full'; end if;
    end if;
  end if;
  return new;
end $function$;
