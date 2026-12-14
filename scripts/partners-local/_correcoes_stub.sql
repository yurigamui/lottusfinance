do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create table public.funder_members (funder_id uuid, user_id uuid);
create table public.companies (id uuid primary key, cnpj text, legal_name text);
create table public.operations (id uuid primary key, funder_id uuid, company_id uuid, status text, instrument text, monthly_rate numeric, effective_monthly_rate numeric, late_fine_percent numeric, late_interest_percent numeric);
create table public.invoice_installments (id uuid primary key, due_date date, number int);
create table public.operation_items (operation_id uuid, installment_id uuid, amount numeric);
create table public.receivable_charges (installment_id uuid, status text, due_date date);
create table public.operation_note_terms (operation_id uuid, code text);
create table public.debenture_series (id uuid primary key, funder_id uuid, kind text, indexer text, rate numeric, unit_price numeric, individual_accrual boolean);
create table public.debenture_subscriptions (id uuid primary key, funder_id uuid, series_id uuid, investor_id uuid, quantity numeric, unit_price numeric, amount numeric, status text);
create function public._partner() returns public.funder_members language sql as $$ select * from public.funder_members limit 1 $$;
create function public._today_br() returns date language sql as $$ select date '2026-12-14' $$;
create function public._doc_norm(t text) returns text language sql as $$ select regexp_replace(t,'\D','','g') $$;
create function public._series_pu(s uuid, d date) returns numeric language sql as $$ select 1.10::numeric $$;
create function public._lot_pu_of(b uuid, d date) returns numeric language sql as $$ select 1.20::numeric $$;
create function public._op_updated_value(p uuid, d date default null) returns jsonb language sql as $$ select '{"value":1}'::jsonb $$;
create function public._series_integralized_value(p uuid, d date default null) returns numeric language sql as $$ select 0::numeric $$;
create function public.partner_operations(p_tab text) returns jsonb language sql stable as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'updated', public._op_updated_value(o.id), 'sig', 1)), '[]') from public.operations o $f$;
create function public.partner_receivables(p_view text default 'open', p_q text default null) returns jsonb language sql stable as $f$
  select coalesce(jsonb_agg(jsonb_build_object('installment_id', ii.id, 'operation_id', o.id, 'instrument', o.instrument, 'due_date', ii.due_date)), '[]')
  from public.operation_items oi join public.operations o on o.id = oi.operation_id join public.invoice_installments ii on ii.id = oi.installment_id $f$;
grant execute on function public.partner_operations(text), public.partner_receivables(text,text) to authenticated;
