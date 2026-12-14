-- Reverte 20261215100000_partners_faturamento_perfil.sql: remove RPCs, internas e a tabela funder_billing_profile.
-- RECUSA reverter se houver perfil gravado (dado do fundo): decidir com o Yuri (exportar/apagar pelo sistema) antes.
-- Não toca _cnpj_ok, _staff nem funder_billing/bill_invoices. Linhas 'billing_profile_saved' em funder_changes permanecem (auditoria).
begin;
lock table public.funder_billing_profile in access exclusive mode;   -- impede gravação entre a checagem e o drop
do $$ begin
  if to_regclass('public.funder_billing_profile') is not null and exists (select 1 from public.funder_billing_profile) then
    raise exception 'rollback_bloqueado: existem perfis gravados em funder_billing_profile';
  end if;
end $$;
drop function if exists public.bo_billing_profile_save(uuid, jsonb);
drop function if exists public.bo_billing_profile_get(uuid);
drop function if exists public.partner_billing_profile_save(jsonb);
drop function if exists public.partner_billing_profile_get();
drop function if exists public._billing_profile_write(uuid, uuid, jsonb, text, uuid);
drop function if exists public._bo_billing_guard(boolean);
drop function if exists public._billing_profile_of(uuid);
drop function if exists public._billing_profile_clean(jsonb);
drop table if exists public.funder_billing_profile;
drop function if exists public._billing_emails_ok(text[]);
commit;
