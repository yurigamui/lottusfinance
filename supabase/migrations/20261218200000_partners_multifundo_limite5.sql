-- Partners · Multi-fundo: sobe o teto de cadastros próprios por conta de 3 para 5 (decisão do Yuri, 18/12/2026) · APLICADA em produção em 18/12/2026 com o OK do Yuri.
-- Altera SÓ public.partner_signup (função compartilhada com o cadastro aberto): troca ">= 3 then raise exception 'signup_limit'" por ">= 5 ...".
-- Técnica patch exato: aborta se o trecho antigo não ocorrer exatamente 1 vez; ACL/owner/security definer comparados antes e depois. Reversão: supabase/rollback/20261218_multifundo_limite5_reverter.sql.
-- Depende de: 20261218100000_partners_multifundo.sql (aplicar ANTES ou junto; ela define _partner_max_funders = 5 para a lista "pode adicionar").
-- Efeito: a conta nova (0 cadastros) não muda; quem já tem 3 passa a poder criar até 5. O teto conta funder_billing.signup_by = usuário (fundos criados pela própria pessoa).
do $$
declare v_old text := $o$if (select count(*) from public.funder_billing where signup_by = u.id) >= 3 then raise exception 'signup_limit'; end if;$o$;
        v_new text := $n$if (select count(*) from public.funder_billing where signup_by = u.id) >= 5 then raise exception 'signup_limit'; end if;$n$;
        v_def text; v_n int; v_acl_before text; v_acl_after text; v_oid oid := to_regprocedure('public.partner_signup(jsonb)');
begin
  if v_oid is null then raise exception 'pre_check: partner_signup(jsonb) não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl_before, v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do teto ocorre % vez(es) em partner_signup (esperado 1)', v_n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = v_oid;
  if v_acl_before <> v_acl_after then raise exception 'post_check: ACL de partner_signup mudou (% -> %)', v_acl_before, v_acl_after; end if;
  if position(v_new in (select pg_get_functiondef(v_oid))) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
