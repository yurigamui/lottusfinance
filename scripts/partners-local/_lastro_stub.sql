create role authenticated; create role anon; create role service_role;
create table public.funder_members (id uuid, funder_id uuid, user_id uuid);
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid, status text, gross_amount numeric, net_amount numeric, series_id uuid, instrument text);
create table public.operation_tranches (id uuid primary key default gen_random_uuid(), operation_id uuid, funder_id uuid, seq int, release_date date, amount numeric, status text default 'pending');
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

create function public._today_br() returns date language sql as $$ select date '2026-12-18' $$;
-- cópia dos corpos de produção (lidos em 18/12/2026)
CREATE OR REPLACE FUNCTION public._manual_schedule(p_instrument text, p_amount numeric, p_rate numeric, p_n integer, p_first date) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
declare v_pmt numeric; v_sum numeric := 0; v_amt numeric; i int; out jsonb := '[]'::jsonb;
begin
  if p_n < 1 or p_n > 360 or p_amount <= 0 then raise exception 'invalid_input'; end if;
  if p_instrument = 'cessao' then v_pmt := round(p_amount / p_n, 2);
  elsif coalesce(p_rate, 0) = 0 then v_pmt := round(p_amount / p_n, 2);
  else v_pmt := round(p_amount * p_rate / (1 - power(1 + p_rate, -p_n)), 2); end if;
  for i in 1..p_n loop
    if i = p_n then v_amt := case when p_instrument = 'cessao' or coalesce(p_rate,0) = 0 then p_amount - v_sum else v_pmt end; else v_amt := v_pmt; end if;
    v_sum := v_sum + v_amt;
    out := out || jsonb_build_object('number', i::text, 'due_date', (p_first + ((i - 1) * interval '1 month'))::date, 'amount', v_amt);
  end loop;
  return out;
end $function$;
CREATE OR REPLACE FUNCTION public._manual_schedule(p_instrument text, p_amount numeric, p_rate numeric, p_n integer, p_first date, p_months integer) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO '' AS $function$
declare v_pmt numeric; v_sum numeric := 0; v_amt numeric; i int; out jsonb := '[]'::jsonb; v_k int := greatest(coalesce(p_months, 1), 1); v_r numeric;
begin
  if p_n < 1 or p_n > 360 or p_amount <= 0 or v_k > 12 then raise exception 'invalid_input'; end if;
  v_r := case when coalesce(p_rate, 0) = 0 then 0 else power(1 + p_rate, v_k) - 1 end;
  if p_instrument = 'cessao' or v_r = 0 then v_pmt := round(p_amount / p_n, 2);
  else v_pmt := round(p_amount * v_r / (1 - power(1 + v_r, -p_n)), 2); end if;
  for i in 1..p_n loop
    if i = p_n then v_amt := case when p_instrument = 'cessao' or v_r = 0 then p_amount - v_sum else v_pmt end;
    else v_amt := v_pmt; end if;
    v_sum := v_sum + v_amt;
    out := out || jsonb_build_object('number', i::text, 'due_date', (p_first + ((i - 1) * v_k * interval '1 month'))::date, 'amount', v_amt);
  end loop;
  return out;
end $function$;
CREATE OR REPLACE FUNCTION public._manual_pricing(p_instrument text, p_amount numeric, p_rate numeric, p_items jsonb, p_start date DEFAULT NULL::date) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO '' AS $function$
declare v_today date := coalesce(p_start, public._today_br()); x jsonb; v_gross numeric := 0; v_pv numeric := 0; v_net numeric; v_scale numeric; rows jsonb := '[]'::jsonb; v_days int; v_item_pv numeric;
begin
  for x in select * from jsonb_array_elements(p_items) loop v_gross := v_gross + (x->>'amount')::numeric; end loop;
  if v_gross <= 0 then raise exception 'invalid_input'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    v_days := greatest(((x->>'due_date')::date - v_today), 1);
    v_item_pv := (x->>'amount')::numeric / power(1 + coalesce(p_rate,0), v_days / 30.0);
    v_pv := v_pv + v_item_pv;
  end loop;
  v_net := case when p_instrument = 'cessao' then round(v_pv, 2) else p_amount end;
  v_scale := v_net / v_pv;
  for x in select * from jsonb_array_elements(p_items) loop
    v_days := greatest(((x->>'due_date')::date - v_today), 1);
    v_item_pv := ((x->>'amount')::numeric / power(1 + coalesce(p_rate,0), v_days / 30.0)) * v_scale;
    rows := rows || jsonb_build_object('number', x->>'number', 'due_date', x->>'due_date', 'amount', (x->>'amount')::numeric, 'days', v_days, 'discount', round((x->>'amount')::numeric - v_item_pv, 2));
  end loop;
  return jsonb_build_object('gross', v_gross, 'net', v_net, 'discount', v_gross - v_net, 'items', rows);
end $function$;
CREATE OR REPLACE FUNCTION public.partner_manual_preview(p jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
declare m public.funder_members := public._partner(); v_items jsonb; v_rate numeric := coalesce((p->>'monthly_rate')::numeric, 0);
  v_start date := nullif(p->>'start_date', '')::date;
begin
  if p->>'instrument' not in ('nota_comercial','ccb','cessao') then raise exception 'invalid_input'; end if;
  v_items := case when jsonb_typeof(p->'installments') = 'array' and jsonb_array_length(p->'installments') > 0 then p->'installments'
    else public._manual_schedule(p->>'instrument', (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1)) end;
  return public._manual_pricing(p->>'instrument', (p->>'amount')::numeric, v_rate, v_items, v_start);
end $function$;
-- create: versão REDUZIDA (sem empresa/fatura/série); mantém exatamente as três linhas que a migração substitui
CREATE OR REPLACE FUNCTION public.partner_manual_create(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare m public.funder_members := public._partner();
  v_inst text := p->>'instrument'; v_rate numeric := coalesce((p->>'monthly_rate')::numeric, 0); v_items jsonb; v_pr jsonb; v_op uuid; v_start date := coalesce(nullif(p->>'start_date', '')::date, public._today_br());
begin
  if v_inst not in ('nota_comercial','ccb','cessao','fluxo_futuro') then raise exception 'invalid_input'; end if;
  v_items := case when jsonb_typeof(p->'installments') = 'array' and jsonb_array_length(p->'installments') > 0 then p->'installments'
    else public._manual_schedule(v_inst, (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1)) end;
  if v_inst = 'fluxo_futuro' then v_pr := jsonb_build_object('gross', (p->>'amount')::numeric, 'net', (p->>'amount')::numeric, 'discount', 0, 'items', '[]'::jsonb); else v_pr := public._manual_pricing(v_inst, (p->>'amount')::numeric, v_rate, v_items, v_start); end if;
  insert into public.operations (status, gross_amount, net_amount, funder_id, instrument) values ('in_review', (v_pr->>'gross')::numeric, (v_pr->>'net')::numeric, m.funder_id, v_inst) returning id into v_op;
  if v_inst = 'fluxo_futuro' and p->>'rate_kind' = 'pos' then null; end if; insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'manual_operation_created', jsonb_build_object('operation_id', v_op, 'instrument', v_inst, 'start_date', v_start));
  return jsonb_build_object('id', v_op, 'net', v_pr->'net', 'gross', v_pr->'gross');
end $function$;
revoke execute on function public.partner_manual_preview(jsonb), public.partner_manual_create(jsonb) from public, anon; grant execute on function public.partner_manual_preview(jsonb), public.partner_manual_create(jsonb) to authenticated;
