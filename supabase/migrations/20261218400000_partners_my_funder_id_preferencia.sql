-- Partners · Multi-fundo (P-MULTI-02): _my_funder_id() passa a respeitar o fundo EM USO (partner_prefs), igual a _partner() · APLICADA em produção em 18/12/2026 com o OK do Yuri.
-- Por quê (lido em produção, 18/12/2026): _my_funder_id() devolve o vínculo MAIS ANTIGO (order by created_at limit 1). Ela é usada por (1) as 3 políticas do Storage "partners: boletos do fundo" (enviar/ler/trocar),
--   (2) _partner_can_read('boletos') e (3) _email_funder(p_meta) como último recurso. Com 2+ fundos, quem está no fundo B (em uso) só conseguiria enviar/ler boletos do fundo A (o mais antigo).
-- O QUE MUDA: só a cláusula ORDER BY, que passa a ser a mesma de _partner(): fundo da preferência primeiro, depois o mais antigo. Quem tem 1 fundo, ou nenhuma preferência, continua com o mesmo resultado.
-- Patch exato (aborta se o trecho não ocorrer 1 vez; ACL conferida antes/depois). Nenhuma política do Storage é tocada. Reversão: supabase/rollback/20261218_my_funder_id_preferencia_reverter.sql.
do $$
declare v_oid oid := to_regprocedure('public._my_funder_id()'); v_def text; v_acl_before text; v_acl_after text; v_n int;
  v_old text := $o$order by fm.created_at limit 1;$o$;
  v_new text := $n$order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;$n$;
begin
  if v_oid is null then raise exception 'pre_check: _my_funder_id() não encontrada'; end if;
  if to_regclass('public.partner_prefs') is null then raise exception 'pre_check: partner_prefs não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl_before, v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do order by ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = v_oid;
  if v_acl_before <> v_acl_after then raise exception 'post_check: ACL de _my_funder_id mudou (% -> %)', v_acl_before, v_acl_after; end if;
  if position('partner_prefs' in (select pg_get_functiondef(v_oid))) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
