-- Reverte 20261218400000: _my_funder_id() volta a devolver o vínculo mais antigo.
do $$
declare v_oid oid := to_regprocedure('public._my_funder_id()'); v_def text; v_n int;
  v_old text := $o$order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;$o$;
  v_new text := $n$order by fm.created_at limit 1;$n$;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_n <> 1 then raise exception 'pre_check: trecho ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, v_old, v_new);
end $$;
