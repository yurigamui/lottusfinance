-- Reprodução mínima de produção para testar a migração de pagamento de juros num Postgres LOCAL descartável (juros-run.sh).
do $$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if; end $$;
-- Aplicar DEPOIS de _stub_partners.sql. Os corpos das funções são os REAIS de produção (pg_get_functiondef de 09/12/2026): o script os carrega de $PRODFN (juros-run.sh).
alter table public.funders add column if not exists acct_start date;
alter table public.acct_accounts add column if not exists kind text not null default 'analitica';
alter table public.acct_accounts add column if not exists nature text;
alter table public.funder_bank_accounts add column if not exists created_at timestamptz not null default now();
alter table public.fund_payments add column if not exists expense_account_id uuid;
create or replace function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('test.uid', true), ''))::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{"aal":"aal2"}')::jsonb $$;

create table public.funder_parties (id uuid primary key default gen_random_uuid(), funder_id uuid not null, legal_name text not null, cnpj text, kind text not null default 'investidor', email text, bank jsonb);
create table public.companies (id uuid primary key default gen_random_uuid(), legal_name text not null default 'c', cnpj text);
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid, company_id uuid, status text, gross_amount numeric, net_amount numeric, paid_at timestamptz, approved_at timestamptz, created_at timestamptz default now(), instrument text, commission_amount numeric, escrituracao_amount numeric, originator_id uuid, escriturador_id uuid);
create table public.debenture_series (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, kind text not null default 'debenture' check (kind in ('debenture','fidc_quota')),
  emission text not null, series text not null, total_amount numeric not null default 0, unit_price numeric not null default 1000, indexer text not null default 'pre', rate numeric default 0, maturity date, issue_date date, status text not null default 'open',
  early_redemption boolean not null default true, individual_accrual boolean not null default true, pu_updates boolean not null default true, tax_exempt boolean not null default false,
  valuation_freq text not null default 'monthly', valuation_event_id uuid, integralization_event_id uuid, created_at timestamptz not null default now(), unique (funder_id, emission, series));
create table public.debenture_subscriptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, series_id uuid not null references public.debenture_series on delete cascade, investor_id uuid not null, status text not null default 'paid',
  amount numeric not null, requested_amount numeric, quantity numeric not null, unit_price numeric not null, pay_date date, created_at timestamptz not null default now(), commission_amount numeric default 0, commission_kind text, commission_value numeric, originator_id uuid, created_by uuid);
create table public.debenture_redemptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, series_id uuid not null references public.debenture_series, investor_id uuid not null references public.funder_parties,
  quantity numeric not null check (quantity > 0), unit_price numeric not null, gross numeric not null, cost numeric not null, gain numeric not null, iof numeric not null default 0, ir numeric not null default 0, net numeric not null, detail jsonb,
  status text not null check (status in ('pending','paid','cancelled')), pay_date date, created_by uuid, created_at timestamptz not null default now());
create index on public.debenture_redemptions (series_id, investor_id);
create table public.debenture_valuations (id uuid primary key default gen_random_uuid(), series_id uuid not null references public.debenture_series on delete cascade, on_date date not null, unit_price numeric not null, unique (series_id, on_date));
create table public.debenture_series_acct_points (series_id uuid not null references public.debenture_series(id) on delete cascade, point_date date not null, created_by uuid, created_at timestamptz not null default now(), unique (series_id, point_date));
create table public.fund_collections (id uuid primary key default gen_random_uuid(), funder_id uuid, kind text, ref_id uuid);
create table public.fund_collection_signers (id uuid primary key default gen_random_uuid(), collection_id uuid);
create table public.platform_fees (id uuid primary key default gen_random_uuid(), funder_id uuid, status text, amount numeric);
create table public.funder_originators (id uuid primary key default gen_random_uuid(), name text);
create table public.invoices (id uuid primary key default gen_random_uuid()); 
create table public.investor_access (investor_id uuid, funder_id uuid, token_hash text, last_seen timestamptz);
create table public.invest_accounts (user_id uuid, party_id uuid, funder_id uuid);
create table public.bank_statement_lines (id uuid primary key default gen_random_uuid(), funder_id uuid, status text, match_kind text, match_ref text, tx_date date, amount numeric, description text, created_at timestamptz default now(), entry_id uuid);
create table public.bank_recon_batches (id uuid primary key default gen_random_uuid(), items jsonb, payments uuid[]);
-- auxiliares da contabilidade (stubs; os corpos reais de _acct_sync/_acct_post_val/_acct_post/_acct_alloc vêm de produção)
create function public._acct_seed(p_funder uuid) returns void language sql as $$ select 1 $$;
create function public._acct_seed_tipos(p_funder uuid) returns void language sql as $$ select 1 $$;
create function public._acct_key(p_funder uuid, p_key text) returns uuid language sql stable as $$ select id from public.acct_accounts where funder_id = p_funder and system_key = p_key $$;
create function public._acct_ikey(p_funder uuid, p_key text, p_instr text) returns uuid language sql stable as $$ select public._acct_key(p_funder, p_key) $$;
create or replace function public._acct_bank(p_funder uuid, p_bank uuid) returns uuid language sql stable as $$ select id from public.acct_accounts where funder_id = p_funder and system_key = 'banco_default' $$;
create function public._acct_sub(p_funder uuid, p_sub uuid) returns table(deb uuid, val uuid) language plpgsql as $$
declare v_sid uuid;
begin
  select b.series_id into v_sid from public.debenture_subscriptions b where b.id = p_sub;
  insert into public.acct_accounts (funder_id, code, name, system_key) values (p_funder, '2.1.02.' || substr(v_sid::text, 1, 8), 'Debêntures', 'serdeb:' || v_sid), (p_funder, '5.1.02.' || substr(v_sid::text, 1, 8), 'Despesa de valorização', 'serval:' || v_sid) on conflict do nothing;
  return query select (select a.id from public.acct_accounts a where a.funder_id = p_funder and a.system_key = 'serdeb:' || v_sid), (select a.id from public.acct_accounts a where a.funder_id = p_funder and a.system_key = 'serval:' || v_sid);
end $$;
create function public._series_start(p_series uuid) returns date language sql stable as $$ select coalesce(issue_date, created_at::date) from public.debenture_series where id = p_series $$;
create function public._series_factor(s public.debenture_series, d1 date, d2 date) returns numeric language sql stable as $$ select 1::numeric $$;
create or replace function public._today_br() returns date language sql stable as $$ select coalesce(nullif(current_setting('test.today', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date) $$;
alter table public.acct_entries add column if not exists event_id uuid;
create table public.operation_payouts (id uuid primary key default gen_random_uuid(), operation_id uuid, status text, error text);
create table public.bank_accounts (id uuid primary key default gen_random_uuid(), bank_code text, bank_name text, branch text, account_number text, account_digit text, account_type text);
alter table public.operations add column if not exists bank_account_id uuid;
alter table public.funder_originators add column if not exists document text, add column if not exists pix_key text, add column if not exists bank jsonb;
alter table public.fund_recurring add column if not exists funder_id uuid, add column if not exists direction text, add column if not exists label text, add column if not exists who text, add column if not exists amount numeric,
  add column if not exists frequency text, add column if not exists start_date date, add column if not exists end_date date, add column if not exists active boolean default true, add column if not exists event_id uuid;
create table public.fund_recurring_runs (recurring_id uuid, due_date date, payment_ref uuid);
alter table public.fund_payments add column if not exists recurring_id uuid, add column if not exists due_date date, add column if not exists direction text default 'out', add column if not exists ext boolean;
create table public.receivable_charges (installment_id uuid, status text, due_date date);
create table public.invoice_installments (id uuid primary key default gen_random_uuid(), invoice_id uuid, number int, due_date date);
create table public.operation_items (id uuid primary key default gen_random_uuid(), operation_id uuid, installment_id uuid, amount numeric);
alter table public.invoices add column if not exists number text, add column if not exists recipient_name text;
create function public._recurring_due(f text, s date, g int) returns date language sql immutable as $$ select s + g $$;

-- stub mínimo de partner_boletim_text (corpo real de produção não está no repositório); contém a linha que a migração altera
create or replace function public.partner_boletim_text(p_kind text, p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); r public.debenture_redemptions;
begin
  select * into r from public.debenture_redemptions where id = p_id and funder_id = m.funder_id; if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('quantidade', r.quantity::text);
end $function$;
