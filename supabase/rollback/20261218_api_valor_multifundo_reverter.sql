-- Reverte 20261218500000: volta a eleger só membro que não tem outro fundo ativo.
do $$
declare v_oid oid := to_regprocedure('public._api_updated_values(uuid,uuid[])'); v_def text; v_n int;
  v_anchor text := $o$and m.user_id is not null $o$;
  v_add text := $n$and m.user_id is not null 
     and not exists (select 1 from public.funder_members m2 where m2.user_id = m.user_id and m2.active and m2.funder_id <> p_funder)$n$;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid;
  if position('m2.funder_id <> p_funder' in v_def) > 0 then raise exception 'pre_check: restrição já presente'; end if;
  v_n := (length(v_def) - length(replace(v_def, 'and m.user_id is not null', ''))) / length('and m.user_id is not null');
  if v_n <> 1 then raise exception 'pre_check: âncora ocorre % vez(es) (esperado 1)', v_n; end if;
  v_def := regexp_replace(v_def, 'and m\.user_id is not null[ ]*', E'and m.user_id is not null \n     and not exists (select 1 from public.funder_members m2 where m2.user_id = m.user_id and m2.active and m2.funder_id <> p_funder)\n   ');
  execute v_def;
end $$;
