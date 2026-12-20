-- Tesouraria: partner_treasury_list devolve 'op_date' (data da operação = start_date) para o pagamento de escrituração
-- vir preenchido com a data da operação. Patch exato (já aplicado em produção).
do $$
declare v_def text; v_old text := $q$'amount', t.amount, 'date', t.ref_date,$q$;
  v_new text := $q$'amount', t.amount, 'date', t.ref_date, 'op_date', (select oo.start_date from public.operations oo where oo.id = t.op_id),$q$;
  n int; a1 text; a2 text; v_oid oid := 'public.partner_treasury_list()'::regprocedure;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('''op_date''' in v_def) > 0 then raise notice 'já aplicado'; return; end if;
  n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if n <> 1 then raise exception 'âncora ocorre % vez(es)', n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
