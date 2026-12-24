-- partners: a prévia do resgate aceitava só quantidade inteira (p_qty bigint), e a tela
-- mostrava "Confira os valores informados" ao digitar quantidade quebrada.
-- A criação do resgate e o cálculo já usam numeric (até 6 casas); só a prévia precisa mudar.
drop function if exists public.partner_redemption_preview(uuid, uuid, bigint, date);

create function public.partner_redemption_preview(p_series uuid, p_investor uuid, p_qty numeric, p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner();
begin
  if not exists (select 1 from public.debenture_series where id = p_series and funder_id = m.funder_id) or not exists (select 1 from public.funder_parties where id = p_investor and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  return public._redemption_calc(p_series, p_investor, p_qty, coalesce(p_date, public._today_br())) || jsonb_build_object('available', public._position_qty(p_series, p_investor));
end $$;

revoke all on function public.partner_redemption_preview(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.partner_redemption_preview(uuid, uuid, numeric, date) to authenticated;
