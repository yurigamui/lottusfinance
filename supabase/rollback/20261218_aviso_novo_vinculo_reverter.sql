-- Reverte 20261218300000: remove o aviso por e-mail de partner_save_member (volta ao corpo anterior). E-mails já enviados/registrados em email_log permanecem.
do $$
declare
  v_oid oid := to_regprocedure('public.partner_save_member(jsonb)'); v_def text; v_n int; i int;
  v_start int; v_end int;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid;
  if position('partner_member_added' in v_def) = 0 then raise exception 'pre_check: aviso não está presente'; end if;
  v_def := replace(v_def, ' v_was text;', '');
  v_def := replace(v_def, E'v_was := (select case when x.active then ''active'' else ''inactive'' end from public.funder_members x where x.funder_id = m.funder_id and x.user_id = v_uid);\n  insert into', 'insert into');
  v_start := position('  if v_active and v_was is distinct from ''active''' in v_def);
  v_end := position('  end if;' in substr(v_def, v_start + 10)) ;
  if v_start = 0 then raise exception 'pre_check: bloco do aviso não encontrado'; end if;
  -- o bloco termina no último "end if;" antes de "return public._partner_members_json"
  v_end := position('  return public._partner_members_json' in v_def);
  v_def := substr(v_def, 1, v_start - 1) || substr(v_def, v_end);
  if position('v_was' in v_def) > 0 or position('partner_member_added' in v_def) > 0 then raise exception 'post_check: resto do aviso'; end if;
  execute v_def;
end $$;
