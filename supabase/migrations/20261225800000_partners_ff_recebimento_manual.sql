-- Fluxo futuro: recebimento manual (mesma tela dos demais tipos): data, principal, juros, multa e mora, com recebimento parcial.
-- O valor abate primeiro os juros do saldo (regra do fluxo futuro); multa e mora entram como receita de juros (rec_dc).
alter table public.future_flow_payments add column if not exists extra numeric not null default 0;

create or replace function public.partner_ff_receive_manual(p_op uuid, p_paid_on date, p_principal numeric, p_interest numeric, p_fine numeric default 0, p_mora numeric default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations; s record; v_tot numeric; v_extra numeric; ip numeric; pp numeric; v_last date; v_inst uuid; v_id uuid; v_closed boolean := false; v_bal numeric;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_paid_on is null or p_paid_on > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data inválida'; end if;
  if least(coalesce(p_principal, -1), coalesce(p_interest, -1), coalesce(p_fine, -1), coalesce(p_mora, -1)) < 0 then raise exception 'invalid_input'; end if;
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
  insert into public.future_flow_payments (funder_id, operation_id, paid_on, amount, interest_part, principal_part, extra) values (m.funder_id, o.id, p_paid_on, v_tot, ip, pp, v_extra) returning id into v_id;
  select oi.installment_id into v_inst from public.operation_items oi where oi.operation_id = o.id limit 1;
  select * into s from public._ff_state(o.id, p_paid_on);
  if round(s.principal + s.interest, 2) <= 0.01 then
    perform public._close_charge(v_inst, 'paid', 'manual', p_paid_on, (select sum(amount + extra) from public.future_flow_payments where operation_id = o.id), null);
    v_closed := true;
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'ff_received_manual', jsonb_build_object('operation_id', o.id, 'payment_id', v_id, 'amount', v_tot, 'extra', v_extra, 'paid_on', p_paid_on));
  return jsonb_build_object('ok', true, 'id', v_id, 'recebido', v_tot + v_extra, 'juros', ip, 'principal', pp, 'multa_mora', v_extra, 'saldo', round(s.principal + s.interest, 2), 'quitada', v_closed);
end $$;
revoke all on function public.partner_ff_receive_manual(uuid, date, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.partner_ff_receive_manual(uuid, date, numeric, numeric, numeric, numeric) to authenticated;

-- Desfaz o último recebimento manual (enquanto a cobrança do fluxo ainda está aberta)
create or replace function public.partner_ff_payment_undo(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); r public.future_flow_payments;
begin
  if not coalesce(m.can_sign, false) then raise exception 'forbidden'; end if;
  select * into r from public.future_flow_payments where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if r.line_id is not null or r.batch is not null then raise exception 'invalid_status'; end if;
  if exists (select 1 from public.future_flow_payments x where x.operation_id = r.operation_id and (x.paid_on, x.created_at, x.id) > (r.paid_on, r.created_at, r.id)) then raise exception 'not_last'; end if;
  if exists (select 1 from public.operation_items oi join public.receivable_charges rc on rc.installment_id = oi.installment_id where oi.operation_id = r.operation_id and rc.status <> 'open') then raise exception 'invalid_status'; end if;
  delete from public.future_flow_payments where id = r.id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'ff_received_undone', jsonb_build_object('operation_id', r.operation_id, 'amount', r.amount, 'extra', r.extra, 'paid_on', r.paid_on));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.partner_ff_payment_undo(uuid) from public, anon;
grant execute on function public.partner_ff_payment_undo(uuid) to authenticated;

-- partner_ff_status: devolve multa+mora e se o recebimento é manual (pode ser desfeito)
do $$
declare v_def text; v_old text := $q$'interest', p.interest_part, 'principal', p.principal_part)$q$;
  v_new text := $q$'interest', p.interest_part, 'principal', p.principal_part, 'extra', p.extra, 'manual', (p.line_id is null and p.batch is null))$q$;
  n int; a1 text; a2 text; v_oid oid := 'public.partner_ff_status(uuid)'::regprocedure;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('''manual''' in v_def) > 0 then return; end if;
  n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if n <> 1 then raise exception 'âncora status ocorre % vez(es)', n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;

-- _acct_sync: recebimento manual do fluxo futuro gera lançamento (D Banco; C DC a vencer pelo principal; C Receita de DC por juros, multa e mora)
do $$
declare v_def text; n int; a1 text; a2 text; v_oid oid := 'public._acct_sync(uuid)'::regprocedure;
  o2 text := $q$for r in select o.id, o.commission_amount, o.escrituracao_amount,$q$;
  n2 text := $q$for r in select p.id, p.paid_on d, p.amount, p.interest_part, p.principal_part, p.extra, c.legal_name
              from public.future_flow_payments p join public.operations o on o.id = p.operation_id join public.companies c on c.id = o.company_id
             where p.funder_id = f and p.line_id is null and p.batch is null and p.paid_on >= v_start loop
    v_src := 'ffp:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Recebimento · fluxo futuro · ' || r.legal_name, v_src,
      jsonb_build_array(jsonb_build_object('a', public._acct_bank(f, null), 's', r.amount + r.extra))
      || case when r.principal_part > 0 then jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', 'fluxo_futuro'), 's', -r.principal_part)) else '[]'::jsonb end
      || case when r.interest_part + r.extra > 0 then jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', 'fluxo_futuro'), 's', -(r.interest_part + r.extra))) else '[]'::jsonb end);
  end loop;
  $q$ || o2;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('''ffp:''' in v_def) > 0 then return; end if;
  n := (length(v_def) - length(replace(v_def, o2, ''))) / length(o2); if n <> 1 then raise exception 'âncora sync ocorre % vez(es)', n; end if;
  execute replace(v_def, o2, n2);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
