-- Partners: desliga a exigência de segundo fator (aal2) no portão do Partners, public._partner().
-- NÃO APLICADA em produção: só com OK explícito do Yuri.
--
-- Decisão do Yuri (dono do produto): tirar o autenticador (TOTP/MFA) do Partners, inclusive a exigência no banco.
--
-- Efeito
--   _partner() deixa de levantar 'mfa_required'. As RPCs partner_* (que começam por "m := public._partner()") passam a exigir
--   só login válido (auth.uid()) de membro ativo de um fundo ativo; sem isso continua 'forbidden'.
--   Fica igual: assinatura, retorno (funder_members), plpgsql, STABLE, SECURITY DEFINER, search_path vazio e a ACL existente
--   (create or replace preserva as permissões; nenhum grant/revoke novo aqui).
--   Fica igual: backoffice_settings.require_mfa (flag compartilhada com o Admin, NÃO alterada), _staff e tudo do Admin,
--   _sign_aal_ok() e as funções sign_* (continuam exigindo aal2 de quem tem autenticador cadastrado), auth.mfa_factors.
--
-- Ordem de publicação: aplicar ESTA migração ANTES de publicar o front novo do Partners (ver docs/agente/partners/release-aal2.md).
--
-- Como reverter: recriar a função com a definição de produção anterior (lida em 06/12/2026):
--   create or replace function public._partner()
--    returns funder_members
--    language plpgsql
--    stable security definer
--    set search_path to ''
--   as $function$
--   declare m public.funder_members%rowtype;
--   begin
--     select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
--     where fm.user_id = auth.uid() and fm.active
--     order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
--     if not found then raise exception 'forbidden'; end if;
--     if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and (select require_mfa from public.backoffice_settings where id = 1) then
--       raise exception 'mfa_required';
--     end if;
--     return m;
--   end;
--   $function$;
--
-- Idempotente: create or replace repetido não muda nada na 2ª execução.

create or replace function public._partner()
 returns funder_members
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members%rowtype;
begin
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  return m;
end;
$function$;
