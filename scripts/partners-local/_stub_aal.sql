-- Stub mínimo para testar _partner() (Postgres LOCAL descartável).
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal', nullif(current_setting('test.aal', true), '')) $$;
create table public.funders (id uuid primary key, active boolean not null default true);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, user_id uuid not null, active boolean not null default true, created_at timestamptz not null default now());
create table public.partner_prefs (user_id uuid primary key, funder_id uuid);
create table public.backoffice_settings (id int primary key, require_mfa boolean not null default false);
insert into public.backoffice_settings values (1, true);
-- definição de produção (lida em 06/12/2026)
CREATE OR REPLACE FUNCTION public._partner()
 RETURNS funder_members
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members%rowtype;
begin
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and (select require_mfa from public.backoffice_settings where id = 1) then
    raise exception 'mfa_required';
  end if;
  return m;
end;
$function$;
-- ACL de teste (não-padrão, para provar que é preservada)
revoke all on function public._partner() from public, anon;
grant execute on function public._partner() to authenticated;
-- _sign_aal_ok original (20261130130000)
create table auth.mfa_factors (user_id uuid, status text);
create or replace function public._sign_aal_ok() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') $$;
