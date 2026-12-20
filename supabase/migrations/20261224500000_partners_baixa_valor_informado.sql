-- Partners · Cobrança: baixa manual com o valor recebido informado (principal + juros + multa + mora), sem escolher transação do extrato.
-- O valor total vira paid_amount da cobrança; a contabilização já trata a diferença contra o valor de face (juros/multa a maior, desconto a menor)
-- e a conciliação com o extrato continua possível depois. p_items: [{"installment_id": uuid, "amount": numeric}].
create or replace function public.partner_mark_received_v2(p_id uuid, p_items jsonb, p_paid_on date default null)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations%rowtype; v_day date := coalesce(p_paid_on, public._today_br()); r record;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  select * into o from public.operations where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'paid' then raise exception 'invalid_status'; end if;
  if v_day > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data no futuro'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then raise exception 'items_required'; end if;
  for r in select (x ->> 'installment_id')::uuid k, (x ->> 'amount')::numeric amt from jsonb_array_elements(p_items) x loop
    if r.amt is null or r.amt < 0 or r.amt > 1000000000 then raise exception 'invalid_input'; end if;
    continue when not exists (select 1 from public.operation_items where operation_id = p_id and installment_id = r.k);
    if exists (select 1 from public.receivable_partials where installment_id = r.k) then raise exception 'invalid' using detail = 'Há recebimento parcial nesta parcela; registre o saldo como parcial.'; end if;
    update public.buybacks set status = 'cancelled', updated_at = now() where installment_id = r.k and status = 'open';
    update public.payment_cases set status = 'cancelled', note = coalesce(note || ' · ', '') || 'baixa manual do fundo', resolved_at = now() where installment_id = r.k and status = 'open' and kind = 'paid_to_assignor';
    perform public._close_charge(r.k, 'paid', 'manual', v_day, round(r.amt, 2), null);
  end loop;
  insert into public.activity_log (company_id, actor_id, action, details) values (o.company_id, auth.uid(), 'funder_marked_received', jsonb_build_object('operation_id', p_id, 'items', p_items, 'paid_on', v_day));
  select * into o from public.operations where id = p_id;
  return public.stage(o);
end $$;
revoke all on function public.partner_mark_received_v2(uuid, jsonb, date) from public, anon;
grant execute on function public.partner_mark_received_v2(uuid, jsonb, date) to authenticated;
