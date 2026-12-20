-- Partners · Registrar recebimento: valor atualizado numa data escolhida (antecipação: desconto; atraso: multa e mora até a data informada).
-- Igual a partner_installments_payoff, com a data de referência (p_asof, até hoje). APLICADA em produção.
create or replace function public.partner_installments_payoff_at(p_installments uuid[], p_asof date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner();
begin
  if p_installments is null or cardinality(p_installments) = 0 or cardinality(p_installments) > 200 or p_asof is null then raise exception 'invalid_input'; end if;
  if p_asof > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data no futuro'; end if;
  return jsonb_build_object('as_of', p_asof, 'items', coalesce((select jsonb_agg(jsonb_build_object('installment_id', ii.id) || public._payoff_calc(oi.amount, coalesce(rc.due_date, ii.due_date), coalesce(o.effective_monthly_rate, o.monthly_rate), o.late_fine_percent, o.late_interest_percent, p_asof) order by coalesce(rc.due_date, ii.due_date))
    from public.operation_items oi
    join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status in ('paid', 'settled') and o.instrument is distinct from 'fluxo_futuro'
    join public.invoice_installments ii on ii.id = oi.installment_id
    left join public.receivable_charges rc on rc.installment_id = oi.installment_id
    where oi.installment_id = any (p_installments) and coalesce(rc.status, 'open') = 'open'), '[]'::jsonb));
end $$;
revoke all on function public.partner_installments_payoff_at(uuid[], date) from public, anon;
grant execute on function public.partner_installments_payoff_at(uuid[], date) to authenticated;
