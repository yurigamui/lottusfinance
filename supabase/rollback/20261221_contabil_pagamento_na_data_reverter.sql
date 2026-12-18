-- Reverte 20261221500000: pagamento de operação/comissão/escrituração volta a usar a data da operação.
do $$
declare
  v_oid oid := to_regprocedure('public._acct_sync(uuid)'); v_def text; v_acl text; v_acl2 text; v_n int;
  s_old text := $q$coalesce(p.paid_at, p.created_at)::date d$q$;
  s_new text := $q$coalesce((select coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date from public.operations o where o.id = p.ref_id and o.funder_id = f and p.kind in ('operacao','comissao_operacao','escrituracao')), coalesce(p.paid_at, p.created_at)::date) d$q$;
begin
  if v_oid is null then raise exception 'pre_check: _acct_sync não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl, v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid;
  if v_acl <> v_acl2 then raise exception 'post_check: ACL mudou'; end if;
  if position(s_old in v_def) > 0 or position(s_new in v_def) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
