-- Invest · Conta e segurança · lista dos aceites de termos já dados (APLICADA em produção em 24/12/2026 com OK do Yuri).
-- O que faz: invest_conta_aceites() devolve [{kind, version, accepted_at}] do auth.uid(), do mais recente ao mais antigo (máx. 50).
-- Decisão: exige aal2 (_invest_require_aal2) e vínculo em invest_accounts, mas NÃO exige _invest_require_terms: é metadado da própria pessoa
--   (como invest_legal_pending) e deve continuar legível enquanto não houver versão ativa ou houver aceite pendente.
-- Segurança: SECURITY DEFINER, search_path vazio, sem parâmetro (nenhum id de usuário), lista branca de chaves (sem id nem user_id), grant só a authenticated.
-- Reverter: supabase/rollback/20261223_invest_conta_reverter.sql
create or replace function public.invest_conta_aceites()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  perform public._invest_require_aal2();
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'version', x.version, 'accepted_at', x.accepted_at) order by x.accepted_at desc)
                   from (select kind, version, accepted_at from public.invest_acceptances where user_id = v_uid order by accepted_at desc limit 50) x), '[]'::jsonb);
end $function$;

revoke all on function public.invest_conta_aceites() from public, anon;
grant execute on function public.invest_conta_aceites() to authenticated;
