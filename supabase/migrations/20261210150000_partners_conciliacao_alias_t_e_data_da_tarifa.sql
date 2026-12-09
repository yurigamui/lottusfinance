-- Partners · (1) Conciliação: corrige "record "t" is not assigned yet" ao conciliar operação a pagar; (2) data da taxa do Pix = dia do pagamento, não do lançamento.
-- (1) partner_bank_reconcile declara a variável record "t"; o ramo 'operacao' (acrescentado na migração 20261209150000) usava o alias "t" na consulta e colidia com ela.
--     Muda só o alias para "y" nesse ramo.
-- (2) partner_bank_recon: a linha 'tarifa' usava f.created_at::date (dia em que a taxa foi digitada). Passa a usar o dia do pagamento:
--     fund_payments.paid_at (ou vencimento, se ainda pendente) > operations.paid_at (operação) > created_at.
-- Substituição de texto sobre o corpo de produção (falha se o trecho não existir exatamente uma vez).
-- APLICADA em produção em 09/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261210_conciliacao_alias_t_e_data_da_tarifa_reverter.sql
do $mig$
declare d text; f record;
  a_old constant text := $q$select -t.amount, t.state into v_amt, v_state from public._treasury_items(m.funder_id) t where t.kind = 'operacao' and t.ref_id = v_ref;$q$;
  a_new constant text := $q$select -y.amount, y.state into v_amt, v_state from public._treasury_items(m.funder_id) y where y.kind = 'operacao' and y.ref_id = v_ref;$q$;
  b_old constant text := $q$-f.fee, f.created_at::date, 'paid'$q$;
  b_new constant text := $q$-f.fee, coalesce((select p2.paid_at::date from public.fund_payments p2 where p2.funder_id = f.funder_id and p2.kind = f.kind and p2.ref_id = f.ref_id and p2.status = 'paid'), (select o2.paid_at::date from public.operations o2 where f.kind = 'operacao' and o2.id = f.ref_id and o2.paid_at is not null), (select p3.due_date from public.fund_payments p3 where p3.funder_id = f.funder_id and p3.kind = f.kind and p3.ref_id = f.ref_id), f.created_at::date), 'paid'$q$;
begin
  select oid into f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_reconcile';
  d := pg_get_functiondef(f.oid);
  if (length(d) - length(replace(d, a_old, ''))) <> length(a_old) then raise exception 'reconcile: trecho do ramo operacao não encontrado exatamente uma vez'; end if;
  execute replace(d, a_old, a_new);
  select oid into f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_recon';
  d := pg_get_functiondef(f.oid);
  if (length(d) - length(replace(d, b_old, ''))) <> length(b_old) then raise exception 'recon: trecho da tarifa não encontrado exatamente uma vez'; end if;
  execute replace(d, b_old, b_new);
end $mig$;
