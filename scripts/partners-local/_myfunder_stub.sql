-- Stub local descartável: _my_funder_id() = corpo REAL lido em produção (18/12/2026).
create schema if not exists auth; create role authenticated nologin; create role anon nologin; create role service_role nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.funders (id uuid primary key, active boolean default true);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, user_id uuid, active boolean default true, created_at timestamptz default now());
create table public.partner_prefs (user_id uuid primary key, funder_id uuid);
create function public._my_funder_id() returns uuid language sql stable security definer set search_path to '' as $function$
  select fm.funder_id from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active order by fm.created_at limit 1;
$function$;
revoke all on function public._my_funder_id() from public, anon; grant execute on function public._my_funder_id() to authenticated, service_role;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.funders (id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
-- u1: A (antigo) e B (novo); u2: só C; u3: A e B, preferência por um fundo INATIVO-> cai no mais antigo; u4: sem vínculo
insert into public.funder_members (funder_id, user_id, created_at) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000001', now() - interval '10 days'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000001', now() - interval '1 day'),
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-000000000002', now()),
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000003', now() - interval '10 days'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000003', now() - interval '1 day');
