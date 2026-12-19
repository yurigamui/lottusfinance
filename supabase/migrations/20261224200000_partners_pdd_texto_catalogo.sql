-- Texto do catálogo de regras: a PDD agora fica em Configurações › Política de crédito › PDD (patch exato; ACL conferida).
do $$
declare v_cat oid := to_regprocedure('public._acct_rule_catalog()'); v_def text; v_acl text;
begin
  select coalesce(proacl::text, ''), replace(pg_get_functiondef(oid), E'\r', '') into v_acl, v_def from pg_proc where oid = v_cat;
  if position('definida em Configurações › PDD' in v_def) > 0 then
    execute replace(v_def, 'definida em Configurações › PDD', 'definida em Configurações › Política de crédito › PDD');
    if (select coalesce(proacl::text, '') from pg_proc where oid = v_cat) <> v_acl then raise exception 'post_check: ACL do catálogo mudou'; end if;
  end if;
end $$;
