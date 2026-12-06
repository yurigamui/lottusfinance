-- Reprodução mínima do banco de produção para testar a migração de evento contábil da Tesouraria (Postgres LOCAL descartável).
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select '{"aal":"aal2"}'::jsonb $$;

create table public.funders (id uuid primary key default gen_random_uuid(), active boolean not null default true, treasury_since timestamptz not null default now() - interval '1 year');
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, user_id uuid not null, name text not null default 'm', cpf text not null default '0', can_sign boolean not null default true, active boolean not null default true, created_at timestamptz not null default now());
create table public.partner_prefs (user_id uuid primary key, funder_id uuid);
create table public.backoffice_settings (id int primary key, require_mfa boolean not null default false);
insert into public.backoffice_settings values (1, false);
create table public.funder_bank_accounts (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, label text not null);
create table public.funder_changes (id bigserial primary key, funder_id uuid not null, member_id uuid, action text not null, details jsonb not null default '{}', created_at timestamptz not null default now());
create table public.acct_accounts (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, code text not null, name text not null, system_key text, active boolean not null default true, unique (funder_id, code));
create table public.acct_events (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, name text not null, kind text not null check (kind in ('pagamento','recebimento')), account_id uuid references public.acct_accounts, active boolean not null default true, unique (funder_id, kind, name));
create table public.acct_event_lines (id bigserial primary key, event_id uuid not null references public.acct_events on delete cascade, account_id uuid references public.acct_accounts, side text not null check (side in ('D','C')), pct numeric not null default 100, pos int not null default 0);
create table public.acct_rules (funder_id uuid not null references public.funders on delete cascade, scope text not null check (scope in ('lottus','extrato')), tx_type text not null, event_id uuid not null references public.acct_events on delete cascade, primary key (funder_id, scope, tx_type));
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid not null, entry_date date not null, history text not null, source text, sig text, created_by uuid, created_at timestamptz not null default now(), unique (funder_id, source));
create table public.acct_lines (id bigserial primary key, entry_id uuid not null references public.acct_entries on delete cascade, account_id uuid not null, debit numeric not null default 0, credit numeric not null default 0);
create table public.fund_recurring (id uuid primary key default gen_random_uuid());
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, kind text not null check (kind in ('comissao_operacao','comissao_integralizacao','resgate','escrituracao','avulso')), ref_id uuid not null, account_id uuid references public.funder_bank_accounts on delete set null, status text not null check (status in ('pending','processing','paid','failed')), method text not null default 'manual' check (method in ('manual','api')), amount numeric not null, external_id text, error text, note text, paid_at timestamptz, paid_by uuid, created_at timestamptz not null default now(), who text, label text, doc text, pix_key text, due_date date, direction text not null default 'out' check (direction in ('out','in')), party_kind text, event_id uuid references public.acct_events on delete set null, note_text text, recurring_id uuid references public.fund_recurring on delete set null, cp_bank jsonb, unique (kind, ref_id));
create table public.fund_payment_fees (funder_id uuid, kind text, ref_id uuid, fee numeric, method text);
-- itens do sistema (stub de _treasury_items, que em produção lê operações, resgates etc.)
create table public.stub_items (funder_id uuid, kind text, ref_id uuid, label text, who text, amount numeric, ref_date date);
create function public._treasury_items(p_funder uuid) returns table(kind text, ref_id uuid, op_id uuid, label text, who text, doc text, pix_key text, bank jsonb, amount numeric, ref_date date, state text, error text)
language sql stable as $$ select s.kind, s.ref_id, null::uuid, s.label, s.who, null::text, null::text, null::jsonb, s.amount, s.ref_date, 'pending'::text, null::text from public.stub_items s where s.funder_id = p_funder $$;
create function public._acct_src_party(p_funder uuid, p_src text) returns jsonb language sql stable as $$ select case when p_src like 'pay:%' then jsonb_build_object('name', 'Contraparte Exemplo', 'doc', '00000000000') end $$;
create function public._today_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public._acct_bank(p_funder uuid, p_bank uuid) returns uuid language sql stable as $$ select id from public.acct_accounts where funder_id = p_funder and system_key = 'banco' $$;

-- ORIGINAIS de produção (lidos em 02/12): servem de linha de base antes da migração
create or replace function public._partner() returns public.funder_members language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members%rowtype;
begin
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and (select require_mfa from public.backoffice_settings where id = 1) then raise exception 'mfa_required'; end if;
  return m;
end; $function$;
create or replace function public._acct_event_jsonb(p_funder uuid, p_event uuid, p_amount numeric, p_bank uuid) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r record; v_out jsonb := '[]'::jsonb; v_sum numeric := 0; v_s numeric; v_n int := 0; v_tot int;
begin
  select count(*) into v_tot from public.acct_event_lines where event_id = p_event;
  for r in select * from public.acct_event_lines where event_id = p_event order by pos, id loop
    v_n := v_n + 1;
    v_s := (case when r.side = 'D' then 1 else -1 end) * round(p_amount * r.pct / 100, 2);
    v_sum := v_sum + v_s;
    if v_n = v_tot and abs(v_sum) > 0.004 then v_s := v_s - v_sum; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('a', coalesce(r.account_id, public._acct_bank(p_funder, p_bank)), 's', v_s));
  end loop;
  return v_out;
end $function$;
create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language plpgsql security definer set search_path to '' as $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found and not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;
  end if;
  if v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
    if v_ev is not null and (v_key <> 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then
      select coalesce(sum(greatest((x->>'s')::numeric, 0)), 0) into v_base from jsonb_array_elements(p_lines) x;
      if v_base > 0 then v_lines := public._acct_event_jsonb(p_funder, v_ev, v_base, case when v_pref = 'pay' then v_pay.account_id else null end); end if;
    end if;
  end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig from (select x->>'a' a, to_char(round((x->>'s')::numeric, 2), 'FM999999999990.00') s from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0) q;
  if v_sig is null then return; end if;
  select * into e from public.acct_entries where funder_id = p_funder and source = p_source;
  if found then
    if e.entry_date = p_date and e.sig = v_sig and e.history = p_hist then return; end if;
    delete from public.acct_entries where id = e.id;
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop v_sum := v_sum + round((l->>'s')::numeric, 2); end loop;
  if abs(v_sum) > 0.005 then raise exception 'unbalanced %', p_source; end if;
  insert into public.acct_entries (funder_id, entry_date, history, source, sig) values (p_funder, p_date, p_hist, p_source, v_sig) returning id into v_id;
  insert into public.acct_lines (entry_id, account_id, debit, credit)
  select v_id, (x->>'a')::uuid, greatest(round((x->>'s')::numeric, 2), 0), greatest(-round((x->>'s')::numeric, 2), 0) from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0;
end $function$;
revoke execute on all functions in schema public from public;
