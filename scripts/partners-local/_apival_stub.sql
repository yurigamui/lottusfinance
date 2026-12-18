-- Stub local descartável. _api_updated_values = corpo REAL lido em produção (18/12/2026). _op_updated_value: stub que reproduz a conferência de membro do fundo da operação.
create schema if not exists auth; create role authenticated nologin; create role anon nologin; create role service_role nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.funders (id uuid primary key);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, user_id uuid, active boolean default true, is_admin boolean default false);
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, gross numeric);
create function public._op_updated_value(p_op uuid, p_asof date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare o public.operations;
begin
  select * into o from public.operations where id = p_op;
  if not found then return null; end if;
  if not exists (select 1 from public.funder_members m where m.user_id = (select auth.uid()) and m.active and m.funder_id = o.funder_id) then return null; end if;
  return jsonb_build_object('value', o.gross);
end $$;
create function public._api_updated_values(p_funder uuid, p_ops uuid[]) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid; v_old text; v_res jsonb;
begin
  if p_ops is null or cardinality(p_ops) = 0 then return '{}'::jsonb; end if;
  select m.user_id into v_uid from public.funder_members m where m.funder_id = p_funder and m.active and m.user_id is not null 
     and not exists (select 1 from public.funder_members m2 where m2.user_id = m.user_id and m2.active and m2.funder_id <> p_funder)
   order by m.is_admin desc, m.id limit 1;
  if v_uid is null then return '{}'::jsonb; end if;
  v_old := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  begin
    select coalesce(jsonb_object_agg(o.id::text, public._op_updated_value(o.id)), '{}'::jsonb) into v_res from public.operations o where o.funder_id = p_funder and o.id = any (p_ops);
  exception when others then
    v_res := '{}'::jsonb;
  end;
  perform set_config('request.jwt.claim.sub', coalesce(v_old, ''), true);
  return v_res;
end $function$;
revoke all on function public._api_updated_values(uuid, uuid[]) from public, anon, authenticated; grant execute on function public._api_updated_values(uuid, uuid[]) to service_role;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.funders (id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
-- A e B: só membros que participam dos DOIS fundos. C: um membro só em C.
insert into public.funder_members (funder_id, user_id, is_admin) values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000001', true),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000001', true),
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-000000000002', true);
insert into public.operations (id, funder_id, gross) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000a', 100),
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000000b', 200),
 ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000000c', 300);
