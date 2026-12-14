-- Stub mínimo para testar 20261218100000_partners_multifundo.sql num Postgres local (NÃO é produção).
-- _partner() é o corpo lido em produção (06/12/2026). partner_signup é uma SIMPLIFICAÇÃO (o corpo real só existe em produção): cria fundo routing=false e membro administrador;
-- recusa CNPJ repetido ('funder_exists'), CNPJ vazio ('cnpj_invalid') e termos ausentes ('terms_required'). Sem limite próprio de 3 (para provar o limite de 5 desta migração).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create table public.funders (id uuid primary key default gen_random_uuid(), legal_name text not null, trade_name text, kind text default 'fidc', cnpj text unique, active boolean not null default true, routing boolean not null default false);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, user_id uuid, name text, role text default 'Representante',
  is_admin boolean default false, can_sign boolean default false, active boolean default true, created_at timestamptz not null default now());
create table public.partner_prefs (user_id uuid primary key, funder_id uuid references public.funders);
create table public.funder_changes (id bigserial primary key, funder_id uuid references public.funders on delete cascade, member_id uuid, action text, details jsonb, created_at timestamptz default now());
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members%rowtype;
begin
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  return m;
end; $function$;
create function public.partner_signup(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_f uuid;
begin
  if auth.uid() is null then raise exception 'unauthorized'; end if;
  if coalesce(p->>'cnpj', '') = '' then raise exception 'cnpj_invalid'; end if;
  if coalesce(p->>'terms', '') <> 'true' then raise exception 'terms_required'; end if;
  if exists (select 1 from public.funders where cnpj = p->>'cnpj') then raise exception 'funder_exists'; end if;
  insert into public.funders (legal_name, cnpj, kind, routing, active) values (p->>'legal_name', p->>'cnpj', p->>'kind', false, true) returning id into v_f;
  insert into public.funder_members (funder_id, user_id, role, is_admin, can_sign) values (v_f, auth.uid(), 'Representante', true, true);
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.partner_signup(jsonb) to authenticated;
-- RPC de exemplo no mesmo padrão de todas as partner_*: lê só pelo fundo de _partner() (prova de isolamento)
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, gross_amount numeric);
create function public.partner_ops_demo() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare m public.funder_members := public._partner();
begin return coalesce((select jsonb_agg(o.gross_amount order by o.gross_amount) from public.operations o where o.funder_id = m.funder_id), '[]'::jsonb); end $$;
grant execute on function public.partner_ops_demo() to authenticated;
-- dados: usuários u1..u6
--  u1 em F1 (mais antigo) e F2; u2 só em F3; u3 sem vínculo; u4 membro inativo em F1; u5 em F4 inativo (fundo desativado) e F1; u6 com 1 fundo antigo (F5) e depois cria 3
insert into public.funders (id, legal_name, trade_name, cnpj, routing) values
 ('00000000-0000-0000-0000-0000000000f1','Fundo Um SA','Um','11111111000100', true),
 ('00000000-0000-0000-0000-0000000000f2','Fundo Dois SA',null,'22222222000100', false),
 ('00000000-0000-0000-0000-0000000000f3','Fundo Tres SA','Tres','33333333000100', true),
 ('00000000-0000-0000-0000-0000000000f5','Fundo Cinco SA','Cinco','55555555000100', true);
insert into public.funders (id, legal_name, cnpj, active) values ('00000000-0000-0000-0000-0000000000f4','Fundo Quatro Inativo SA','44444444000100', false);
insert into public.funder_members (id, funder_id, user_id, is_admin, active, created_at) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c1', true,  true, now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c1', true,  true, now() - interval '20 days'),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-0000000000c2', true,  true, now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c4', false, false, now() - interval '30 days'),
 ('00000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000c5', true,  true, now() - interval '40 days'),
 ('00000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c5', false, true, now() - interval '10 days'),
 ('00000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000c6', true,  true, now() - interval '30 days');
insert into public.operations (funder_id, gross_amount) values
 ('00000000-0000-0000-0000-0000000000f1', 100), ('00000000-0000-0000-0000-0000000000f1', 101),
 ('00000000-0000-0000-0000-0000000000f2', 200),
 ('00000000-0000-0000-0000-0000000000f3', 300);
