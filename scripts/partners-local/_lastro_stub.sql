create role authenticated; create role anon;
create table public.funder_members (id uuid, funder_id uuid, user_id uuid);
create table public.operations (id uuid primary key, funder_id uuid, status text, gross_amount numeric, series_id uuid);
create table public.debenture_series (id uuid primary key, funder_id uuid, status text, total_amount numeric);
create table public.funder_changes (funder_id uuid, member_id uuid, action text, details jsonb);
create function public._partner() returns public.funder_members language sql as $$ select * from public.funder_members limit 1 $$;
create function public._series_allocated(p_series uuid, p_except uuid default null) returns numeric language sql stable as $$ select coalesce(sum(o.gross_amount),0) from public.operations o where o.series_id = p_series and o.status in ('approved','paid') and o.id is distinct from p_except $$;
-- cópia do corpo de produção (lido em 14/12/2026)
CREATE OR REPLACE FUNCTION public.partner_set_operation_series(p_id uuid, p_series uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare m public.funder_members := public._partner(); o public.operations; s public.debenture_series;
begin
  select * into o from public.operations where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  if o.status in ('paid','settled','rejected','cancelled') then raise exception 'invalid_status'; end if;
  if p_series is not null then
    select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id and status = 'open';
    if not found then raise exception 'not_found'; end if;
    if s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;
  end if;
  update public.operations set series_id = p_series where id = p_id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'operation_series_set', jsonb_build_object('operation_id', p_id, 'series_id', p_series));
  return jsonb_build_object('ok', true);
end $function$;
revoke execute on function public.partner_set_operation_series(uuid,uuid) from public, anon; grant execute on function public.partner_set_operation_series(uuid,uuid) to authenticated;
