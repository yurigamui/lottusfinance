-- Reprodução mínima do que a produção tem e o repositório não: série de debêntures, integralizações e funções internas da contabilidade (Postgres LOCAL).
-- Aplicar DEPOIS de _stub_partners.sql e da migração 20261202120000. O corpo de _acct_sync é o REAL de produção (ref-producao-acct-sync.md), em _prod_acct_sync.sql.
alter table public.funders add column if not exists acct_start date;
alter table public.acct_accounts add column if not exists kind text not null default 'analitica';
create function public._acct_events_seed(p_funder uuid) returns void language sql as $$ select 1 $$;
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
-- eventos de produção (ref-producao-eventos.md), antes da migração
create function public.partner_acct_event_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; n int := 0; nb int := 0; sd numeric := 0; sc numeric := 0; v_pct numeric;
begin
  if coalesce(trim(p->>'name'), '') = '' or p->>'kind' not in ('pagamento','recebimento') or jsonb_typeof(p->'lines') <> 'array' then raise exception 'invalid_input'; end if;
  for l in select * from jsonb_array_elements(p->'lines') loop
    n := n + 1; v_pct := coalesce(nullif(l->>'pct','')::numeric, 100);
    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 then raise exception 'invalid_input'; end if;
    if nullif(l->>'account_id','') is null then nb := nb + 1;
    elsif not exists (select 1 from public.acct_accounts where id = (l->>'account_id')::uuid and funder_id = m.funder_id and kind = 'analitica' and active) then raise exception 'invalid_account'; end if;
    if l->>'side' = 'D' then sd := sd + v_pct; else sc := sc + v_pct; end if;
  end loop;
  if n < 2 or nb > 1 or abs(sd - sc) > 0.0001 or sd = 0 then raise exception 'unbalanced'; end if;
  if v_id is null then
    insert into public.acct_events (funder_id, name, kind) values (m.funder_id, trim(p->>'name'), p->>'kind') returning id into v_id;
  else
    update public.acct_events set name = trim(p->>'name'), account_id = null, active = coalesce((p->>'active')::boolean, active) where id = v_id and funder_id = m.funder_id;
    if not found then raise exception 'not_found'; end if;
    delete from public.acct_event_lines where event_id = v_id;
  end if;
  insert into public.acct_event_lines (event_id, account_id, side, pct, pos)
  select v_id, nullif(x.v->>'account_id','')::uuid, x.v->>'side', coalesce(nullif(x.v->>'pct','')::numeric, 100), x.i
  from jsonb_array_elements(p->'lines') with ordinality as x(v, i);
  return jsonb_build_object('id', v_id);
exception when unique_violation then raise exception 'duplicate_code';
end
$f$;
create function public.partner_acct_events() returns jsonb language plpgsql security definer set search_path to '' as $f$
declare m public.funder_members := public._partner();
begin
  perform public._acct_events_seed(m.funder_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'active', e.active,
      'used', exists (select 1 from public.fund_payments p where p.event_id = e.id),
      'has_bank', exists (select 1 from public.acct_event_lines l where l.event_id = e.id and l.account_id is null),
      'lines', (select jsonb_agg(jsonb_build_object('account_id', l.account_id, 'account', coalesce(a.code || ' · ' || a.name, 'Banco'), 'side', l.side, 'pct', l.pct) order by l.pos, l.id)
                from public.acct_event_lines l left join public.acct_accounts a on a.id = l.account_id where l.event_id = e.id)) order by e.kind, e.name)
    from public.acct_events e where e.funder_id = m.funder_id), '[]'::jsonb);
end
$f$;
create function public.partner_acct_event_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare m public.funder_members := public._partner_admin();
begin
  if exists (select 1 from public.fund_payments where event_id = p_id) then
    update public.acct_events set active = false where id = p_id and funder_id = m.funder_id;
  else
    delete from public.acct_events where id = p_id and funder_id = m.funder_id;
  end if;
  return jsonb_build_object('ok', true);
end
$f$;
