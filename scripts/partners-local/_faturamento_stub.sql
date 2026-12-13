-- Stub mínimo para testar 20261215100000_partners_faturamento_perfil.sql num Postgres local (NÃO é produção)
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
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
create function public._cnpj_ok(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare d int[]; s int; r int; w1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2]; w2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if p !~ '^\d{14}$' or p ~ '^(\d)\1{13}$' then return false; end if;
  select array_agg(substr(p, g, 1)::int order by g) into d from generate_series(1, 14) g;
  s := 0; for i in 1..12 loop s := s + d[i] * w1[i]; end loop; r := s % 11; if (case when r < 2 then 0 else 11 - r end) <> d[13] then return false; end if;
  s := 0; for i in 1..13 loop s := s + d[i] * w2[i]; end loop; r := s % 11; return (case when r < 2 then 0 else 11 - r end) = d[14];
end $$;
revoke all on function public._cnpj_ok(text) from public, anon, authenticated; grant execute on function public._cnpj_ok(text) to service_role;
create table public.staff_users (id uuid primary key, user_id uuid, level text);
insert into public.staff_users values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000e1','analyst'),('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000e2','approver');
create function public._staff(p_min text) returns public.staff_users language plpgsql stable security definer set search_path='' as $$
declare s public.staff_users; r text[] := array['analyst','approver','admin'];
begin select * into s from public.staff_users where user_id = auth.uid(); if not found then raise exception 'not_staff'; end if;
  if array_position(r, s.level) < array_position(r, p_min) then raise exception 'staff_forbidden'; end if; return s; end $$;
revoke all on function public._staff(text) from public, anon; grant execute on function public._staff(text) to authenticated;
