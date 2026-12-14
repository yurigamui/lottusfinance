-- Stub mínimo para testar 20261214100000_partners_valor_atualizado.sql num Postgres local (NÃO é produção; os corpos abaixo são simplificações).
-- partner_operations e partner_series_list reproduzem APENAS os trechos exatos que a migração substitui (lidos de produção em 11/12/2026); _ff_state e partner_operation_note são stubs.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function public._today_br() returns date language sql stable as $$ select coalesce(nullif(current_setting('test.today', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date) $$;
create table public.funders (id uuid primary key);
create table public.funder_members (id uuid primary key, funder_id uuid references public.funders, user_id uuid, active boolean default true);
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members; begin select * into m from public.funder_members where user_id = auth.uid() and active; if not found then raise exception 'not_partner'; end if; return m; end $$;
create type public.op_instrument as enum ('cessao', 'nota_comercial', 'confissao_divida', 'fluxo_futuro');
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, status text, gross_amount numeric, net_amount numeric, paid_at timestamptz, settled_at timestamptz,
  instrument public.op_instrument, funder_decline_note text, monthly_rate numeric, rate_kind text, start_date date);
create table public.debenture_series (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, kind text not null default 'debenture', emission text, series text, total_amount numeric default 0,
  unit_price numeric not null default 1000, indexer text not null default 'pre', rate numeric default 0, individual_accrual boolean not null default true, pu_updates boolean not null default true);
create table public.debenture_subscriptions (id uuid primary key default gen_random_uuid(), series_id uuid references public.debenture_series, amount numeric, quantity numeric, unit_price numeric, status text, pay_date date, created_at timestamptz default now());
create table public.debenture_valuations (series_id uuid, on_date date, unit_price numeric);
-- P.U. da série (stub): último valor gravado até a data, senão o inicial. Aporte: P.U.(asof)/P.U.(data do aporte) x preço do aporte, como _lot_pu para individual_accrual.
create function public._series_pu(p_series uuid, p_date date) returns numeric language sql stable security definer set search_path='' as $$
  select coalesce((select v.unit_price from public.debenture_valuations v where v.series_id = p_series and v.on_date <= p_date order by v.on_date desc limit 1), (select unit_price from public.debenture_series where id = p_series)) $$;
create function public._lot_pu_of(p_sub uuid, p_asof date) returns numeric language sql stable security definer set search_path='' as $$
  select case when s.individual_accrual then b.unit_price * public._series_pu(s.id, p_asof) / public._series_pu(s.id, coalesce(b.pay_date, b.created_at::date)) else public._series_pu(s.id, p_asof) end
    from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id where b.id = p_sub $$;
-- fluxo futuro (stub): principal = bruto - pagamentos; juros compostos diários sobre o principal desde o início; pós-fixado sem índice = index_unavailable
create table public.ff_pay (op uuid, amount numeric, on_date date);
create function public._ff_state(p_op uuid, p_on date) returns table(principal numeric, interest numeric, last_on date, paid numeric) language plpgsql stable security definer set search_path='' as $$
declare o public.operations; v_paid numeric;
begin
  select * into o from public.operations where id = p_op;
  if o.rate_kind = 'pos' and current_setting('test.no_index', true) = '1' then raise exception 'index_unavailable'; end if;
  select coalesce(sum(amount), 0) into v_paid from public.ff_pay where op = p_op and on_date <= p_on;
  return query select o.gross_amount - v_paid, round((o.gross_amount - v_paid) * (power(1 + o.monthly_rate / 100, (p_on - o.start_date) / 30.0) - 1), 2), null::date, v_paid;
end $$;
-- cronograma da nota (stub): devolve o JSON guardado; o formato (seq, due_date, opening, interest, installment, closing, status) é o lido em apps/partners/js/portal.js
create table public.stub_note (op uuid primary key, note jsonb);
create function public.partner_operation_note(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members := public._partner(); r jsonb;
begin
  select note into r from public.stub_note where op = p_id; if not found then raise exception 'not_found'; end if; return r;
end $$;
-- partner_operations (stub): duas ramificações; só a 1ª tem o trecho exato que a migração troca
create function public.partner_operations(p_tab text) returns setof jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members := public._partner();
begin
  return query
  select jsonb_build_object('id', o.id, 'status', o.status, 'gross', o.gross_amount, 'net', o.net_amount, 'instrument', o.instrument, 'paid_at', o.paid_at, 'settled_at', o.settled_at, 'note', o.funder_decline_note, 'instrument', o.instrument, 'sig', case when true then '{}'::jsonb end)
    from public.operations o where o.funder_id = m.funder_id
  union all
  select jsonb_build_object('id', oo.id, 'note', oo.funder_decline_note) from public.operations oo where p_tab = 'declined' and oo.funder_id = m.funder_id;
end $$;
-- partner_series_list (stub): só o trecho 'integralized' exato
create function public.partner_series_list() returns setof jsonb language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members := public._partner();
begin
  return query
  select jsonb_build_object('id', s.id, 'kind', s.kind, 'allocated', 0,
    'integralized', (select coalesce(sum(amount),0) from public.debenture_subscriptions x where x.series_id = s.id and x.status = 'paid'),
    'current_pu', case when s.indexer = 'period' then s.unit_price * (1 + s.rate / 100) else public._series_pu(s.id, public._today_br()) end)
    from public.debenture_series s where s.funder_id = m.funder_id;
end $$;
revoke execute on function public.partner_series_list() from public, anon; grant execute on function public.partner_series_list() to authenticated;
revoke execute on function public.partner_operations(text) from public, anon; grant execute on function public.partner_operations(text) to authenticated;
insert into public.funders values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.funder_members values
 ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', true),
 ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c3', true);
create table public.debenture_redemptions (id uuid primary key default gen_random_uuid(), series_id uuid, investor_id uuid, kind text not null default 'resgate', quantity numeric, status text, pay_date date);
create index on public.debenture_valuations (series_id, on_date);
create table public.operation_items (id uuid primary key default gen_random_uuid(), operation_id uuid, amount numeric, discount numeric, days int);
create table public.operation_confissoes (id uuid primary key default gen_random_uuid(), operation_id uuid, principal numeric, saldo numeric, monthly_rate numeric);
