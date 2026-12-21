-- Excluir operação (qualquer status), revertendo tudo.
-- Pedido do Yuri em 27/12/2026. Exige can_sign e a confirmação digitando o código da operação.
-- Recusa se houver operação filha (parent_id) ou novação ligada; nesses casos desfazer antes.
-- Passos: (1) desfaz toda conciliação do extrato que toque a operação (reusa partner_bank_line_undo,
-- que desfaz o lote inteiro), (2) abre exceção local (lottus.allow_purge, só nesta transação) para a trava
-- _guard_delete, (3) apaga recebimentos, pagamentos de fluxo futuro, estornos, itens, notas sem uso e a operação
-- (o resto cai em cascata), (4) registra em funder_changes, (5) _acct_sync remove os lançamentos órfãos.
create or replace function public.partner_operation_delete(p_op uuid, p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.funder_members := public._partner();
  o public.operations;
  v_code text;
  v_refs text[];
  v_lines uuid[];
  l uuid;
  v_undone int := 0;
  v_inv uuid[];
  v_n_items int; v_n_paid int; v_gross numeric;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  v_code := coalesce(nullif(o.code, ''), (select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text, 8)));
  if coalesce(trim(p_confirm), '') <> v_code then
    raise exception 'invalid' using detail = 'Confirmação incorreta: digite o código da operação (' || v_code || ').';
  end if;
  if exists (select 1 from public.operations x where x.parent_id = p_op) then
    raise exception 'invalid' using detail = 'Existe operação derivada desta; exclua ou desvincule antes.';
  end if;
  if exists (select 1 from public.operation_novations n where n.old_operation_id = p_op or n.new_operation_id = p_op) then
    raise exception 'invalid' using detail = 'A operação participa de uma novação; desfaça a novação antes.';
  end if;

  select count(*), coalesce(sum(oi.amount), 0) into v_n_items, v_gross from public.operation_items oi where oi.operation_id = p_op;
  select count(*) into v_n_paid from public.receivable_charges rc where rc.operation_id = p_op and rc.status = 'paid';

  -- identificadores que podem aparecer em conciliações
  select array_agg(x) into v_refs from (
    select p_op::text x
    union select oi.installment_id::text from public.operation_items oi where oi.operation_id = p_op
    union select t.id::text from public.operation_tranches t where t.operation_id = p_op
    union select f.id::text from public.future_flow_payments f where f.operation_id = p_op
    union select p.id::text from public.fund_payments p where p.ref_id = p_op
  ) s;

  select array_agg(distinct ln.id) into v_lines from public.bank_statement_lines ln
   where ln.funder_id = m.funder_id and ln.status = 'reconciled' and (
     ln.match_ref::text = any(v_refs)
     or (ln.match_kind in ('lote', 'baixa') and exists (
           select 1 from public.bank_recon_batches b
            where b.id = ln.match_ref and b.funder_id = m.funder_id
              and (exists (select 1 from jsonb_array_elements(b.items) e where e ->> 'ref' = any(v_refs))
                   or exists (select 1 from unnest(b.payments) bp where bp::text = any(v_refs))))));
  foreach l in array coalesce(v_lines, '{}') loop
    if exists (select 1 from public.bank_statement_lines z where z.id = l and z.status = 'reconciled') then
      perform public.partner_bank_line_undo(l);
      v_undone := v_undone + 1;
    end if;
  end loop;

  select array_agg(distinct ii.invoice_id) into v_inv from public.operation_items oi join public.invoice_installments ii on ii.id = oi.installment_id where oi.operation_id = p_op;

  perform set_config('lottus.allow_purge', 'on', true);
  delete from public.receivable_partials where operation_id = p_op;
  delete from public.future_flow_payments where operation_id = p_op;
  delete from public.acct_op_reversals where operation_id = p_op;
  delete from public.fund_payments where ref_id = p_op and kind = 'escrituracao';
  delete from public.fund_documents where operation_id = p_op;
  delete from public.operation_items where operation_id = p_op;
  delete from public.invoices i where i.id = any(coalesce(v_inv, '{}')) and not exists (
    select 1 from public.operation_items oi join public.invoice_installments ii on ii.id = oi.installment_id where ii.invoice_id = i.id);
  delete from public.operations where id = p_op;
  perform set_config('lottus.allow_purge', 'off', true);

  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'operation_deleted', jsonb_build_object('operation_id', p_op, 'code', v_code, 'status', o.status, 'items', v_n_items, 'gross', v_gross,
          'paid_installments', v_n_paid, 'paid_at', o.paid_at, 'reconciliations_undone', v_undone));
  perform public._acct_sync(m.funder_id);
  return jsonb_build_object('ok', true, 'code', v_code, 'items', v_n_items, 'paid_installments', v_n_paid, 'reconciliations_undone', v_undone);
end $$;

revoke all on function public.partner_operation_delete(uuid, text) from public, anon;
grant execute on function public.partner_operation_delete(uuid, text) to authenticated;
