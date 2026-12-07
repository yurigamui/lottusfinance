-- Reprodução mínima do que a produção tem e o repositório não: série de debêntures, integralizações e funções internas da contabilidade (Postgres LOCAL).
-- Aplicar DEPOIS de _stub_partners.sql e da migração 20261202120000. O corpo de _acct_sync é o REAL de produção (ref-producao-acct-sync.md), em _prod_acct_sync.sql.
alter table public.funders add column if not exists acct_start date;
alter table public.fund_payments add column if not exists expense_account_id uuid;
alter table public.funder_bank_accounts add column if not exists created_at timestamptz not null default now();
alter table public.funder_members add column if not exists is_admin boolean not null default true;
create function public._partner_admin() returns public.funder_members language plpgsql stable security definer set search_path to '' as $$
declare m public.funder_members := public._partner(); begin if not m.is_admin then raise exception 'forbidden'; end if; return m; end $$;
-- relógio simulado: set_config('test.today', '2026-03-15', false)
create or replace function public._today_br() returns date language sql stable as $$ select coalesce(nullif(current_setting('test.today', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date) $$;

create table public.funder_parties (id uuid primary key default gen_random_uuid(), funder_id uuid not null, legal_name text not null);
create table public.companies (id uuid primary key default gen_random_uuid(), legal_name text not null default 'c');
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid, company_id uuid, status text, gross_amount numeric, net_amount numeric, paid_at timestamptz, approved_at timestamptz, created_at timestamptz default now(), instrument text, commission_amount numeric, escrituracao_amount numeric, originator_id uuid, escriturador_id uuid);
create table public.debenture_series (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, kind text not null default 'debenture' check (kind in ('debenture','fidc_quota')),
  emission text not null, series text not null, total_amount numeric not null default 0, unit_price numeric not null default 1000, indexer text not null default 'pre', rate numeric default 0, maturity date, issue_date date, status text not null default 'open', created_at timestamptz not null default now(), unique (funder_id, emission, series));
create table public.debenture_subscriptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null, series_id uuid not null references public.debenture_series on delete cascade, investor_id uuid not null, status text not null default 'paid',
  amount numeric not null, quantity numeric not null, unit_price numeric not null, pay_date date, created_at timestamptz not null default now(), commission_amount numeric default 0);
create table public.debenture_redemptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null, investor_id uuid, status text, cost numeric, gain numeric, gross numeric, iof numeric, ir numeric, pay_date date);
-- P.U. diário (stub de _lot_pu) e alocação de resgates (stub de _acct_alloc)
create table public.stub_pu (series_id uuid not null, on_date date not null, pu numeric not null, primary key (series_id, on_date));
create table public.stub_alloc (sub_id uuid, red_id uuid, red_date date, qty numeric, val numeric);
create function public._lot_pu(p_series uuid, p_d date, p_up numeric, p_e date) returns numeric language sql stable as $$
  select p_up * (select pu from public.stub_pu where series_id = p_series and on_date <= p_e order by on_date desc limit 1) / nullif((select pu from public.stub_pu where series_id = p_series and on_date <= p_d order by on_date desc limit 1), 0) $$;
create function public._acct_alloc(p_funder uuid) returns table(sub_id uuid, red_id uuid, red_date date, qty numeric, val numeric) language sql stable as $$
  select a.sub_id, a.red_id, a.red_date, a.qty, a.val from public.stub_alloc a join public.debenture_subscriptions s on s.id = a.sub_id where s.funder_id = p_funder $$;
create function public._acct_seed(p_funder uuid) returns void language sql as $$ select 1 $$;
create function public._acct_seed_tipos(p_funder uuid) returns void language sql as $$ select 1 $$;
create function public._acct_key(p_funder uuid, p_key text) returns uuid language sql stable as $$ select id from public.acct_accounts where funder_id = p_funder and system_key = case when p_key = 'banco_default' then 'banco' else p_key end $$;
create function public._acct_ikey(p_funder uuid, p_key text, p_instr text) returns uuid language sql stable as $$ select public._acct_key(p_funder, p_key) $$;
create function public._acct_sub(p_funder uuid, p_sub uuid) returns table(deb uuid, val uuid) language plpgsql as $$
declare em text; n text;
begin
  select s.emission into em from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id where b.id = p_sub; n := lpad(regexp_replace(em, '\D', '', 'g'), 2, '0');
  insert into public.acct_accounts (funder_id, code, name, system_key) values (p_funder, '2.1.02.' || n, 'Debêntures · ' || em, 'emdebg:' || n), (p_funder, '5.1.02.' || n, 'Despesa de valorização · ' || em, 'emvalg:' || n) on conflict do nothing;
  return query select (select a.id from public.acct_accounts a where a.funder_id = p_funder and a.system_key = 'emdebg:' || n), (select a.id from public.acct_accounts a where a.funder_id = p_funder and a.system_key = 'emvalg:' || n);
end $$;
