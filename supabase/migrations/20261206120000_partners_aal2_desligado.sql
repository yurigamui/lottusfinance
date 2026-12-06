-- Partners: desliga a exigência de segundo fator (aal2) nas RPCs que usam public._sign_aal_ok().
-- NÃO APLICADA em produção: só com OK explícito do Yuri.
--
-- Decisão do Yuri (dono do produto): tirar o autenticador (TOTP/MFA) do Partners.
--
-- O que muda
--   _sign_aal_ok() passa a devolver SEMPRE true. As ~45 RPCs que começam por
--   "if not public._sign_aal_ok() then raise exception 'aal2_required'" (criadas em 20261130130000 e 20261130140000)
--   deixam de exigir o código do autenticador: ações financeiras e de cadastro passam a exigir só a senha (JWT válido).
--   Nenhuma RPC é recriada; assinatura, volatilidade (stable), security definer, search_path vazio e permissões ficam como estão
--   (a função é interna: revoke all de public, anon e authenticated, como na 20261130130000).
--   Nada é apagado de auth.mfa_factors. Nada do Admin muda (_staff e mfa_required continuam como estão).
--
-- Como reverter
--   Recriar a função com a definição original (true se o JWT tem aal = 'aal2' OU o usuário não tem fator 'verified' em auth.mfa_factors):
--     create or replace function public._sign_aal_ok()
--     returns boolean language sql stable security definer set search_path = ''
--     as $$
--       select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
--           or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
--     $$;
--     revoke all on function public._sign_aal_ok() from public, anon, authenticated;
--   Detalhes em docs/agente/partners/release-aal2.md. O front do Partners não tem mais tela de autenticador (ver o commit do front).
--
-- Idempotente: create or replace e revoke repetidos não mudam nada na 2ª execução.

create or replace function public._sign_aal_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select true
$$;

revoke all on function public._sign_aal_ok() from public, anon, authenticated;
