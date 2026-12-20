-- Recebimento parcial: informa em qual conta o valor entrou; quando o último parcial fecha a parcela, o lançamento do recebimento sai nessa conta.
alter table public.receivable_partials add column if not exists bank_account_id uuid references public.funder_bank_accounts(id) on delete set null;
do $$
declare v_def text; v_new text; n int; k int; a1 text;
  pairs text[][] := array[
    array[$q$p_paid_on date DEFAULT NULL::date)$q$, $q$p_paid_on date DEFAULT NULL::date, p_account uuid DEFAULT NULL::uuid)$q$],
    array[$q$if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'invalid_input'; end if;$q$, $q$if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'invalid_input'; end if;
  if p_account is not null and not exists (select 1 from public.funder_bank_accounts where id = p_account and funder_id = m.funder_id) then raise exception 'invalid_input'; end if;$q$],
    array[$q$applied_principal, created_by)$q$, $q$applied_principal, created_by, bank_account_id)$q$],
    array[$q$(v_row ->> 'applied_principal')::numeric, auth.uid());$q$, $q$(v_row ->> 'applied_principal')::numeric, auth.uid(), p_account);$q$],
    array[$q$perform public._close_charge(p_installment, 'paid', 'manual', v_day, v_paid, null);$q$, $q$perform public._close_charge(p_installment, 'paid', 'manual', v_day, v_paid, null);
    update public.receivable_charges set bank_account_id = coalesce(p_account, (select x.bank_account_id from public.receivable_partials x where x.installment_id = p_installment and x.bank_account_id is not null order by x.paid_on desc, x.created_at desc limit 1), bank_account_id) where installment_id = p_installment;$q$]];
begin
  if to_regprocedure('public.partner_baixa_parcial(uuid,uuid,numeric,date,uuid)') is not null then return; end if;
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = 'public.partner_baixa_parcial(uuid,uuid,numeric,date)'::regprocedure;
  v_new := v_def;
  for k in 1 .. array_length(pairs, 1) loop
    n := (length(v_new) - length(replace(v_new, pairs[k][1], ''))) / length(pairs[k][1]);
    if n <> 1 then raise exception 'âncora % ocorre % vez(es)', k, n; end if;
    v_new := replace(v_new, pairs[k][1], pairs[k][2]);
  end loop;
  execute v_new;
  drop function public.partner_baixa_parcial(uuid, uuid, numeric, date);
  revoke all on function public.partner_baixa_parcial(uuid, uuid, numeric, date, uuid) from public, anon;
  grant execute on function public.partner_baixa_parcial(uuid, uuid, numeric, date, uuid) to authenticated;
end $$;
