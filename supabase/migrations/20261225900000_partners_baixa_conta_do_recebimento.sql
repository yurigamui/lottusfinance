-- Baixa: o usuário informa em qual conta recebeu, e o lançamento do recebimento sai nela (não em "Bancos a identificar").
alter table public.receivable_charges add column if not exists bank_account_id uuid references public.funder_bank_accounts(id) on delete set null;
alter table public.future_flow_payments add column if not exists account_id uuid references public.funder_bank_accounts(id) on delete set null;

drop function if exists public.partner_mark_received_v2(uuid, jsonb, date);
create or replace function public.partner_mark_received_v2(p_id uuid, p_items jsonb, p_paid_on date default null, p_account uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations%rowtype; v_day date := coalesce(p_paid_on, public._today_br()); r record;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  select * into o from public.operations where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'paid' then raise exception 'invalid_status'; end if;
  if v_day > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data no futuro'; end if;
  if p_account is not null and not exists (select 1 from public.funder_bank_accounts where id = p_account and funder_id = m.funder_id) then raise exception 'invalid_input'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then raise exception 'items_required'; end if;
  for r in select (x ->> 'installment_id')::uuid k, (x ->> 'amount')::numeric amt from jsonb_array_elements(p_items) x loop
    if r.amt is null or r.amt < 0 or r.amt > 1000000000 then raise exception 'invalid_input'; end if;
    continue when not exists (select 1 from public.operation_items where operation_id = p_id and installment_id = r.k);
    if exists (select 1 from public.receivable_partials where installment_id = r.k) then raise exception 'invalid' using detail = 'Há recebimento parcial nesta parcela; registre o saldo como parcial.'; end if;
    update public.buybacks set status = 'cancelled', updated_at = now() where installment_id = r.k and status = 'open';
    update public.payment_cases set status = 'cancelled', note = coalesce(note || ' · ', '') || 'baixa manual do fundo', resolved_at = now() where installment_id = r.k and status = 'open' and kind = 'paid_to_assignor';
    perform public._close_charge(r.k, 'paid', 'manual', v_day, round(r.amt, 2), null);
    if p_account is not null then update public.receivable_charges set bank_account_id = p_account where installment_id = r.k; end if;
  end loop;
  insert into public.activity_log (company_id, actor_id, action, details) values (o.company_id, auth.uid(), 'funder_marked_received', jsonb_build_object('operation_id', p_id, 'items', p_items, 'paid_on', v_day, 'account', p_account));
  select * into o from public.operations where id = p_id;
  return public.stage(o);
end $$;
revoke all on function public.partner_mark_received_v2(uuid, jsonb, date, uuid) from public, anon;
grant execute on function public.partner_mark_received_v2(uuid, jsonb, date, uuid) to authenticated;

drop function if exists public.partner_ff_receive_manual(uuid, date, numeric, numeric, numeric, numeric);
create or replace function public.partner_ff_receive_manual(p_op uuid, p_paid_on date, p_principal numeric, p_interest numeric, p_fine numeric default 0, p_mora numeric default 0, p_account uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations; s record; v_tot numeric; v_extra numeric; ip numeric; pp numeric; v_last date; v_inst uuid; v_id uuid; v_closed boolean := false; v_bal numeric;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_paid_on is null or p_paid_on > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data inválida'; end if;
  if least(coalesce(p_principal, -1), coalesce(p_interest, -1), coalesce(p_fine, -1), coalesce(p_mora, -1)) < 0 then raise exception 'invalid_input'; end if;
  if p_account is not null and not exists (select 1 from public.funder_bank_accounts where id = p_account and funder_id = m.funder_id) then raise exception 'invalid_input'; end if;
  select * into o from public.operations where id = p_op and funder_id = m.funder_id and instrument = 'fluxo_futuro' for update;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'paid' then raise exception 'invalid_status'; end if;
  v_tot := round(p_principal + p_interest, 2); v_extra := round(p_fine + p_mora, 2);
  if v_tot + v_extra <= 0 then raise exception 'invalid_input'; end if;
  select max(paid_on) into v_last from public.future_flow_payments where operation_id = o.id;
  if v_last is not null and p_paid_on < v_last then raise exception 'invalid' using detail = 'Há recebimento mais recente já registrado; desfaça-o antes.'; end if;
  if p_paid_on < coalesce(o.start_date, o.paid_at::date, o.created_at::date) then raise exception 'invalid' using detail = 'Data anterior à data inicial da operação'; end if;
  select * into s from public._ff_state(o.id, p_paid_on);
  v_bal := round(s.principal + s.interest, 2);
  if v_tot > v_bal + 0.01 then raise exception 'invalid' using detail = 'Valor acima do saldo atualizado em ' || to_char(p_paid_on, 'DD/MM/YYYY') || ' (' || to_char(v_bal, 'FM999G999G990D00') || ')'; end if;
  ip := least(v_tot, round(s.interest, 2)); pp := v_tot - ip;
  insert into public.future_flow_payments (funder_id, operation_id, paid_on, amount, interest_part, principal_part, extra, account_id) values (m.funder_id, o.id, p_paid_on, v_tot, ip, pp, v_extra, p_account) returning id into v_id;
  select oi.installment_id into v_inst from public.operation_items oi where oi.operation_id = o.id limit 1;
  select * into s from public._ff_state(o.id, p_paid_on);
  if round(s.principal + s.interest, 2) <= 0.01 then
    perform public._close_charge(v_inst, 'paid', 'manual', p_paid_on, (select sum(amount + extra) from public.future_flow_payments where operation_id = o.id), null);
    v_closed := true;
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'ff_received_manual', jsonb_build_object('operation_id', o.id, 'payment_id', v_id, 'amount', v_tot, 'extra', v_extra, 'paid_on', p_paid_on, 'account', p_account));
  return jsonb_build_object('ok', true, 'id', v_id, 'recebido', v_tot + v_extra, 'juros', ip, 'principal', pp, 'multa_mora', v_extra, 'saldo', round(s.principal + s.interest, 2), 'quitada', v_closed);
end $$;
revoke all on function public.partner_ff_receive_manual(uuid, date, numeric, numeric, numeric, numeric, uuid) from public, anon;
grant execute on function public.partner_ff_receive_manual(uuid, date, numeric, numeric, numeric, numeric, uuid) to authenticated;

-- _acct_sync: lançamentos de recebimento usam a conta informada na baixa
do $$
declare v_def text; v_new text; a1 text; a2 text; v_oid oid := 'public._acct_sync(uuid)'::regprocedure; n int; k int;
  pairs text[][] := array[
    array[$q$select rc.id, (rc.paid_at at time zone$q$, $q$select rc.id, rc.bank_account_id acc, (rc.paid_at at time zone$q$],
    array[$q$jsonb_build_object('a', public._acct_bank(f, null), 's', r.face)$q$, $q$jsonb_build_object('a', public._acct_bank(f, r.acc), 's', r.face)$q$],
    array[$q$jsonb_build_object('a', public._acct_bank(f, null), 's', round(r.got - r.face, 2))$q$, $q$jsonb_build_object('a', public._acct_bank(f, r.acc), 's', round(r.got - r.face, 2))$q$],
    array[$q$select p.id, p.paid_on d, p.amount,$q$, $q$select p.id, p.account_id acc, p.paid_on d, p.amount,$q$],
    array[$q$jsonb_build_object('a', public._acct_bank(f, null), 's', r.amount + r.extra)$q$, $q$jsonb_build_object('a', public._acct_bank(f, r.acc), 's', r.amount + r.extra)$q$]];
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('rc.bank_account_id acc' in v_def) > 0 then return; end if;
  v_new := v_def;
  for k in 1 .. array_length(pairs, 1) loop
    n := (length(v_new) - length(replace(v_new, pairs[k][1], ''))) / length(pairs[k][1]);
    if n <> 1 then raise exception 'âncora % ocorre % vez(es)', k, n; end if;
    v_new := replace(v_new, pairs[k][1], pairs[k][2]);
  end loop;
  execute v_new;
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
