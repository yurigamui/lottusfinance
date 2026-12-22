-- Tesouraria: recebimentos da Cobrança (parcelas, fluxo futuro e parciais) e desfazer a baixa
create or replace function public._reopen_charge(p_installment uuid) returns void language plpgsql security definer set search_path = '' as $f$
declare v_op uuid;
begin
  update public.receivable_charges set status = 'open', paid_at = null, closed_at = null, closed_reason = null, paid_amount = null, payment_id = null, updated_at = now()
   where installment_id = p_installment and status <> 'open';
  select oi.operation_id into v_op from public.operation_items oi join public.operations o on o.id = oi.operation_id and o.status in ('paid', 'settled') where oi.installment_id = p_installment order by o.paid_at desc limit 1;
  if v_op is not null then
    update public.operations set status = 'paid', settled_at = null, updated_at = now() where id = v_op and status = 'settled';
    update public.invoices i set status = 'in_operation' where i.status = 'settled' and i.id in (select ii.invoice_id from public.invoice_installments ii where ii.id = p_installment);
  end if;
end $f$;
revoke all on function public._reopen_charge(uuid) from public, anon, authenticated;

create or replace function public.partner_receipt_undo(p_kind text, p_ref uuid) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare m public.funder_members := public._partner(); c public.receivable_charges; r public.future_flow_payments; x public.receivable_partials; v_inst uuid; v_op uuid;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_kind = 'recebimento' then
    select * into c from public.receivable_charges where installment_id = p_ref and funder_id = m.funder_id and status = 'paid' for update;
    if not found then raise exception 'invalid_status'; end if;
    if exists (select 1 from public.bank_recon_batches b where b.funder_id = m.funder_id and exists (select 1 from jsonb_array_elements(b.items) e where e->>'kind' = 'parcela' and (e->>'ref')::uuid = p_ref)) then
      raise exception 'invalid' using detail = 'Este recebimento foi conciliado pelo extrato: desfaça pela Conciliação.';
    end if;
    perform public._reopen_charge(p_ref); v_op := c.operation_id;
  elsif p_kind = 'recebimento_ff' then
    select * into r from public.future_flow_payments where id = p_ref and funder_id = m.funder_id for update;
    if not found then raise exception 'not_found'; end if;
    if r.line_id is not null or r.batch is not null then raise exception 'invalid' using detail = 'Este recebimento foi conciliado pelo extrato: desfaça pela Conciliação.'; end if;
    if exists (select 1 from public.future_flow_payments y where y.operation_id = r.operation_id and (y.paid_on, y.created_at, y.id) > (r.paid_on, r.created_at, r.id)) then raise exception 'not_last'; end if;
    select oi.installment_id into v_inst from public.operation_items oi where oi.operation_id = r.operation_id limit 1;
    delete from public.future_flow_payments where id = r.id;
    perform public._reopen_charge(v_inst); v_op := r.operation_id;
    insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'ff_received_undone', jsonb_build_object('operation_id', r.operation_id, 'amount', r.amount, 'extra', r.extra, 'paid_on', r.paid_on));
  elsif p_kind = 'recebimento_parcial' then
    select * into x from public.receivable_partials where id = p_ref and funder_id = m.funder_id for update;
    if not found then raise exception 'not_found'; end if;
    if exists (select 1 from public.receivable_partials y where y.installment_id = x.installment_id and (y.paid_on, y.created_at, y.id) > (x.paid_on, x.created_at, x.id)) then raise exception 'not_last'; end if;
    perform public._reopen_charge(x.installment_id);
    delete from public.receivable_partials where id = x.id; v_op := x.operation_id;
    insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'partial_received_undone', jsonb_build_object('operation_id', x.operation_id, 'installment_id', x.installment_id, 'amount', x.amount, 'paid_on', x.paid_on));
  else
    raise exception 'invalid_input';
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'receipt_undone', jsonb_build_object('kind', p_kind, 'ref', p_ref, 'operation_id', v_op));
  perform public._acct_sync(m.funder_id);
  return jsonb_build_object('ok', true);
end $f$;
revoke all on function public.partner_receipt_undo(text, uuid) from public, anon;
grant execute on function public.partner_receipt_undo(text, uuid) to authenticated;

-- (aplicado em produção, trechos adicionais — corpo completo está no banco)
-- partner_treasury_list: três ramos novos (recebimento = parcelas pagas da Cobrança; recebimento_ff; recebimento_parcial),
--   direction 'in', status 'paid'; method 'extrato' quando conciliado pelo extrato (sem botão Desfazer), 'manual' nos demais.
-- _operation_documents_gate: não exige documentos na volta de 'settled' para 'paid' (reabertura de baixa).
