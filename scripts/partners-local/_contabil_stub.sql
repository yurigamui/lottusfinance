-- Stub mínimo para testar 20261217100000_partners_contabil_manuais.sql num Postgres local (NÃO é produção). _acct_post (7 args) e partner_acct_entry_list são extraídos
-- das migrações do repositório pelo contabil-run.sh (arquivo _contabil_real.sql), para que os patches sejam testados contra o texto real.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.funders (id uuid primary key, active boolean not null default true, treasury_since timestamptz not null default now() - interval '1 year');
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, user_id uuid not null, can_sign boolean not null default true, is_admin boolean not null default false, active boolean not null default true);
create table public.funder_changes (id bigserial primary key, funder_id uuid not null, member_id uuid, action text not null, details jsonb not null default '{}', created_at timestamptz not null default now());
create table public.acct_accounts (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, code text not null, name text not null, kind text not null default 'analitica', active boolean not null default true);
create table public.acct_events (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, name text not null, kind text not null, active boolean not null default true);
create table public.acct_event_lines (id bigserial primary key, event_id uuid not null references public.acct_events on delete cascade, account_id uuid references public.acct_accounts, side text not null, pct numeric not null default 100, pos int not null default 0);
create table public.acct_rules (funder_id uuid not null references public.funders on delete cascade, scope text not null, tx_type text not null, event_id uuid not null references public.acct_events on delete cascade, primary key (funder_id, scope, tx_type));
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid not null, entry_date date not null, history text not null, source text, sig text, event_id uuid references public.acct_events on delete set null, created_by uuid, created_at timestamptz not null default now(), unique (funder_id, source));
create table public.acct_lines (id bigserial primary key, entry_id uuid not null references public.acct_entries on delete cascade, account_id uuid not null, debit numeric not null default 0, credit numeric not null default 0);
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid not null, kind text not null, ref_id uuid not null, account_id uuid, event_id uuid, status text not null default 'paid', amount numeric not null default 0);
create table public.debenture_redemptions (id uuid primary key default gen_random_uuid(), kind text not null default 'resgate');
create table public.pay_stub (x int);
create function public._today_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public._acct_bank(p_funder uuid, p_bank uuid) returns uuid language sql stable as $$ select id from public.acct_accounts where funder_id = p_funder and code = '1.1.01' $$;
create function public._acct_src_party(p_funder uuid, p_src text) returns jsonb language sql stable as $$ select null::jsonb $$;
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members; begin select * into m from public.funder_members where user_id = auth.uid() and active; if not found then raise exception 'forbidden'; end if; return m; end $$;
create function public._acct_event_jsonb(p_funder uuid, p_event uuid, p_amount numeric, p_bank uuid) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r record; v_out jsonb := '[]'::jsonb; v_sum numeric := 0; v_s numeric; v_n int := 0; v_tot int;
begin
  select count(*) into v_tot from public.acct_event_lines where event_id = p_event;
  for r in select * from public.acct_event_lines where event_id = p_event order by pos, id loop
    v_n := v_n + 1; v_s := (case when r.side = 'D' then 1 else -1 end) * round(p_amount * r.pct / 100, 2); v_sum := v_sum + v_s;
    if v_n = v_tot and abs(v_sum) > 0.004 then v_s := v_s - v_sum; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('a', coalesce(r.account_id, public._acct_bank(p_funder, p_bank)), 's', v_s));
  end loop; return v_out;
end $function$;
-- funções de produção que a migração só confere/substitui (corpos simulados; os de produção NÃO estão no repositório)
create function public.partner_acct_entry_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.funder_members := public._partner(); v_id uuid; l jsonb;
begin
  insert into public.acct_entries (funder_id, entry_date, history, source) values (m.funder_id, (p->>'date')::date, p->>'history', 'manual:' || gen_random_uuid()) returning id into v_id;
  for l in select * from jsonb_array_elements(p->'lines') loop insert into public.acct_lines (entry_id, account_id, debit, credit) values (v_id, (l->>'account_id')::uuid, coalesce((l->>'debit')::numeric, 0), coalesce((l->>'credit')::numeric, 0)); end loop;
  return jsonb_build_object('id', v_id);
end $$;
create function public.partner_acct_entry_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.funder_members := public._partner();
begin delete from public.acct_entries where id = p_id and funder_id = m.funder_id and source is null; if not found then raise exception 'not_found'; end if; return jsonb_build_object('ok', true); end $$;
create function public.partner_acct_rules_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.funder_members := public._partner(); r jsonb;
begin
  delete from public.acct_rules where funder_id = m.funder_id and scope = 'lottus';
  for r in select * from jsonb_array_elements(p->'rules') loop insert into public.acct_rules values (m.funder_id, r->>'scope', r->>'tx_type', (r->>'event_id')::uuid); end loop; return jsonb_build_object('ok', true); end $$;
create function public.partner_acct_rules() returns jsonb language sql security definer set search_path to '' as $$ select '{"rules":[]}'::jsonb $$;
create function public._acct_sync(p_funder uuid) returns jsonb language sql as $$ select '{}'::jsonb $$;
revoke execute on all functions in schema public from public;
grant execute on function public.partner_acct_entry_save(jsonb), public.partner_acct_entry_delete(uuid), public.partner_acct_rules_save(jsonb), public.partner_acct_rules() to authenticated;
grant select on all tables in schema public to authenticated;
grant usage on schema public to authenticated, anon, service_role; grant usage on schema auth to authenticated, anon, service_role;
-- fundos, membros, contas
insert into public.funders (id) values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.funder_members (funder_id, user_id, can_sign, is_admin) values
 ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', true, true),
 ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c2', false, false),
 ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c3', true, true);
insert into public.acct_accounts (id, funder_id, code, name, kind, active) values
 ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000000f1', '1.1.01', 'Banco', 'analitica', true),
 ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-0000000000f1', '5.1.01', 'Despesa', 'analitica', true),
 ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-0000000000f1', '5.1', 'Despesas', 'sintetica', true),
 ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-0000000000f1', '5.1.99', 'Inativa', 'analitica', false),
 ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000f2', '1.1.01', 'Banco B', 'analitica', true);
