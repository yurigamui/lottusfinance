-- Stub mínimo para testar 20261213100000_partners_marca.sql num Postgres local (NÃO é produção)
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb);
alter table storage.objects enable row level security;
create table public.funders (id uuid primary key, trade_name text, legal_name text);
create table public.funder_members (id uuid primary key, funder_id uuid references public.funders, user_id uuid, is_admin boolean default false, active boolean default true);
create table public.funder_changes (id bigserial primary key, funder_id uuid references public.funders on delete cascade, member_id uuid, action text, details jsonb, created_at timestamptz default now());
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members; begin select * into m from public.funder_members where user_id = auth.uid() and active; if not found then raise exception 'not_partner'; end if; return m; end $$;
create function public._partner_admin() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members := public._partner(); begin if not m.is_admin then raise exception 'forbidden'; end if; return m; end $$;
insert into public.funders values ('00000000-0000-0000-0000-0000000000f1','Fundo A','Fundo A SA'),('00000000-0000-0000-0000-0000000000f2','Fundo B','Fundo B SA');
insert into public.funder_members values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c1',true,true),
 ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c2',false,true),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c3',true,true);
