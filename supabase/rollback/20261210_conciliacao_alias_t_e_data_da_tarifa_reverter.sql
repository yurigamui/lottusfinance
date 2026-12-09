-- Reverte só o alias do ramo operacao de 20261210150000 (a data da tarifa volta com: substituir de volta o trecho coalesce(...) por f.created_at::date em partner_bank_recon). Só use se a migração causar problema pior.
do $rb$
declare d text; f record;
begin
  select oid into f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'partner_bank_reconcile';
  d := pg_get_functiondef(f.oid);
  execute replace(replace(d, $q$select -y.amount, y.state into v_amt, v_state from public._treasury_items(m.funder_id) y where y.kind = 'operacao' and y.ref_id = v_ref;$q$, $q$select -t.amount, t.state into v_amt, v_state from public._treasury_items(m.funder_id) t where t.kind = 'operacao' and t.ref_id = v_ref;$q$), 'x', 'x');
end $rb$;
