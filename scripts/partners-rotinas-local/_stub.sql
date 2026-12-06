do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create table public.funders (id uuid primary key default gen_random_uuid(), reminders_on boolean not null default false, legal_name text);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, is_admin boolean default true);
create table public.fund_notification_templates (id uuid primary key default gen_random_uuid(), funder_id uuid not null, attachment text);
alter table public.fund_notification_templates add constraint fund_notification_templates_attachment_check check (attachment is null or attachment = any (array['vencimentos_semana','vencidos','carteira']));
create table public.fund_notification_routines (
  id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, name text not null check (length(name) between 1 and 80),
  audience text not null check (audience in ('cedente','sacado','investidor','originador','usuario')), content text not null check (content in ('vencimentos_semana','vencidos','resumo_carteira')),
  frequency text not null default 'weekly' check (frequency in ('daily','weekly','monthly')), weekday int not null default 1 check (weekday between 0 and 6),
  month_day int not null default 1 check (month_day between 1 and 28), send_hour int not null default 8 check (send_hour between 0 and 23),
  template_id uuid references public.fund_notification_templates on delete set null, active boolean not null default true, last_run_on date, last_sent int, created_at timestamptz not null default now());
create table public.fund_reminder_rules (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, days int not null check (days between -90 and 90),
  kind text not null default 'lembrete' check (kind in ('lembrete','vencimento','cobranca','urgente')), active boolean not null default true, created_at timestamptz not null default now(), unique (funder_id, days));
create function public._today_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public._partner() returns public.funder_members language sql stable as $$ select m.* from public.funder_members m where m.id = nullif(current_setting('test.member', true), '')::uuid $$;
create function public._partner_admin() returns public.funder_members language sql stable as $$ select m.* from public.funder_members m where m.id = nullif(current_setting('test.member', true), '')::uuid $$;
create table public.run_log (routine_id uuid, at timestamptz default now());
create function public._notif_run(p_id uuid) returns integer language plpgsql as $$ begin insert into public.run_log (routine_id) values (p_id); update public.fund_notification_routines set last_run_on = public._today_br(), last_sent = 1 where id = p_id; return 1; end $$;
create function public._fund_reminder_rules(p_funder uuid) returns table(days integer, kind text) language sql stable as $$
  select r.days, r.kind from public.fund_reminder_rules r where r.funder_id = p_funder and r.active and exists (select 1 from public.fund_reminder_rules x where x.funder_id = p_funder)
  union all select d.days, d.kind from (values (-3,'lembrete'),(0,'vencimento'),(1,'cobranca'),(5,'cobranca')) d(days,kind) where not exists (select 1 from public.fund_reminder_rules x where x.funder_id = p_funder) $$;
-- dados "de produção": fundo A com regras personalizadas, fundo B padrão, fundo C com lembretes desligados, fundo D com sentinela (sem lembretes), rotina antiga semanal
insert into public.funders (id, reminders_on, legal_name) values
 ('aaaaaaaa-0000-0000-0000-000000000001', true, 'A'), ('aaaaaaaa-0000-0000-0000-000000000002', true, 'B'), ('aaaaaaaa-0000-0000-0000-000000000003', false, 'C'), ('aaaaaaaa-0000-0000-0000-000000000004', true, 'D');
insert into public.funder_members (id, funder_id) values ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001');
insert into public.fund_reminder_rules (funder_id, days, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', -2, 'lembrete'), ('aaaaaaaa-0000-0000-0000-000000000001', 3, 'cobranca');
insert into public.fund_reminder_rules (funder_id, days, kind, active) values ('aaaaaaaa-0000-0000-0000-000000000004', 0, 'vencimento', false);
insert into public.fund_notification_routines (id, funder_id, name, audience, content, frequency, weekday, send_hour) values ('cccccccc-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Antiga','sacado','vencimentos_semana','weekly',1,8);

-- tabelas mínimas para os anexos de relatório (item 10)
create table public.companies (id uuid primary key, legal_name text, cnpj text);
create table public.operations (id uuid primary key, company_id uuid, funder_id uuid, status text, gross_amount numeric, net_amount numeric, monthly_rate numeric, created_at timestamptz, paid_at timestamptz);
create table public.invoices (id uuid primary key, number text, recipient_name text, recipient_cnpj text);
create table public.invoice_installments (id uuid primary key, invoice_id uuid, number text, due_date date, amount numeric);
create table public.operation_items (operation_id uuid, installment_id uuid, amount numeric, discount numeric, iof numeric);
create table public.receivable_charges (id uuid primary key default gen_random_uuid(), installment_id uuid, due_date date, status text, paid_at timestamptz);
create table public.acct_accounts (id uuid primary key, code text, name text);
create table public.acct_events (id uuid primary key, name text);
create table public.acct_entries (id uuid primary key, funder_id uuid, entry_date date, history text, event_id uuid);
create table public.acct_lines (id uuid primary key default gen_random_uuid(), entry_id uuid, account_id uuid, debit numeric, credit numeric);
create table public.funder_bank_accounts (id uuid primary key, label text);
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid, kind text, ref_id uuid default gen_random_uuid(), status text, paid_at timestamptz, due_date date, who text, label text, amount numeric, direction text, note text, account_id uuid);
create table public.fund_payment_fees (funder_id uuid, kind text, ref_id uuid, fee numeric);
create function public._treasury_items(p_funder uuid) returns table(kind text, ref_id uuid, label text, who text, amount numeric, ref_date date, state text) language sql stable as $$ select 'cedente'::text, gen_random_uuid(), 'Pagamento de operação'::text, 'Cedente X'::text, 1000::numeric, public._today_br() + 2, 'pending'::text $$;
create function public._notif_attachment(p_funder uuid, p_kind text, p_audience text, p_doc text) returns jsonb language sql as $$ select '[{"base":true}]'::jsonb $$;
grant select on all tables in schema public to authenticated;
