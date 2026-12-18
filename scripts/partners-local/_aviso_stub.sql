-- Stub local descartável para testar a migração 20261218300000. partner_save_member = corpo REAL lido em produção em 18/12/2026.
create extension if not exists pgcrypto;
create schema if not exists auth; create schema if not exists extensions;
create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.funders (id uuid primary key default gen_random_uuid(), legal_name text, trade_name text);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, user_id uuid, name text, cpf text, email text, role text, can_sign boolean, is_admin boolean, approval_limit numeric, active boolean default true, invited_by uuid, unique (funder_id, user_id));
create table public.staff_users (user_id uuid, active boolean);
create table public.app_settings (id int primary key, partners_url text); insert into public.app_settings values (1, 'https://partners.exemplo.test/');
create table public.sent (to_ text, subject text, html text, text_ text, kind text, meta jsonb);
create function public._send_email(p_to text, p_subject text, p_html text, p_text text, p_kind text, p_meta jsonb default '{}', p_from text default null, p_track boolean default false) returns uuid language plpgsql as $$
begin if p_to like 'falha@%' then raise exception 'smtp caiu'; end if; insert into public.sent values (p_to, p_subject, p_html, p_text, p_kind, p_meta); return gen_random_uuid(); end $$;
create function public._html_escape(p text) returns text language sql immutable as $$ select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') $$;
create function public._email_html(p_title text, p_paragraphs text[], p_button text default null, p_url text default null) returns text language sql immutable as $$ select p_title || '|' || array_to_string(p_paragraphs, '|') || '|' || coalesce(p_button, '') || '|' || coalesce(p_url, '') $$;
create function public._partner_admin() returns public.funder_members language sql stable as $$ select * from public.funder_members where user_id = auth.uid() and is_admin and active limit 1 $$;
create function public._funder_change(m public.funder_members, a text, d jsonb) returns void language sql as $$ select 1 $$;
create function public._partner_members_json(f uuid) returns jsonb language sql as $$ select to_jsonb((select count(*) from public.funder_members where funder_id = f)) $$;
create function public.partner_save_member(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  m public.funder_members := public._partner_admin();
  v_uid uuid; v_cpf text := regexp_replace(coalesce(p ->> 'cpf', ''), '[^0-9]', '', 'g');
  v_access text := coalesce(p ->> 'access', 'approver'); v_active boolean := coalesce((p ->> 'active')::boolean, true);
  v_email text := lower(trim(coalesce(p ->> 'email', ''))); v_lim numeric := nullif(p ->> 'approval_limit', '')::numeric;
begin
  if v_access not in ('admin', 'approver', 'viewer') then raise exception 'invalid'; end if;
  if length(v_cpf) <> 11 or coalesce(trim(p ->> 'name'), '') = '' or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then raise exception 'invalid'; end if;
  if v_lim is not null and v_lim <= 0 then raise exception 'invalid'; end if;
  select id into v_uid from auth.users where lower(email) = v_email;
  if v_uid is null then raise exception 'user_not_found'; end if;
  if exists (select 1 from public.staff_users s where s.user_id = v_uid and s.active) then raise exception 'member_elsewhere'; end if;
  if v_uid = m.user_id and (v_access <> 'admin' or not v_active) then raise exception 'cannot_demote_self'; end if;
  insert into public.funder_members (funder_id, user_id, name, cpf, email, role, can_sign, is_admin, approval_limit, active, invited_by)
  values (m.funder_id, v_uid, trim(p ->> 'name'), v_cpf, v_email, nullif(trim(p ->> 'role'), ''), v_access <> 'viewer', v_access = 'admin', v_lim, v_active, auth.uid())
  on conflict (funder_id, user_id) do update
    set name = excluded.name, cpf = excluded.cpf, email = excluded.email, role = excluded.role, can_sign = excluded.can_sign,
        is_admin = excluded.is_admin, approval_limit = excluded.approval_limit, active = excluded.active;
  perform public._funder_change(m, 'member_saved', jsonb_build_object('email', v_email, 'access', v_access, 'approval_limit', v_lim, 'active', v_active));
  return public._partner_members_json(m.funder_id);
end $function$;
revoke all on function public.partner_save_member(jsonb) from public, anon; grant execute on function public.partner_save_member(jsonb) to authenticated;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
create function public.t_err(q text) returns text language plpgsql as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
-- dados: admin a1 do fundo F1; pessoas existentes
insert into public.funders (id, legal_name, trade_name) values ('00000000-0000-0000-0000-0000000000f1', 'Fundo Um Ltda', 'Fundo Um');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','admin@x.test'),('00000000-0000-0000-0000-0000000000b1','ana@x.test'),('00000000-0000-0000-0000-0000000000b2','falha@x.test');
insert into public.funder_members (funder_id, user_id, name, is_admin, active) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000a1','Carla Admin', true, true);
