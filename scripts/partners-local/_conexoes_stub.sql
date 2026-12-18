-- Stub mínimo para testar 20261216100000_partners_conexoes_api.sql num Postgres local (NÃO é produção; _op_updated_value, _series_* e _sha256 são simplificações).
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
-- igual ao auth.uid() do Supabase (conferir em produção): claim.sub, senão claims->>'sub'
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create function public._sha256(p text) returns text language sql immutable set search_path='' as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
create function public._today_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create table public.funders (id uuid primary key, trade_name text, legal_name text, bank_key text default 'SEGREDO-BANCO', webhook_token text default 'SEGREDO-WEBHOOK');
create table public.funder_members (id uuid primary key, funder_id uuid references public.funders, user_id uuid, is_admin boolean default false, active boolean default true);
create table public.funder_changes (id bigserial primary key, funder_id uuid references public.funders on delete cascade, member_id uuid, action text, details jsonb, created_at timestamptz default now());
create table public.partner_prefs (user_id uuid primary key, funder_id uuid);
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members; begin select * into m from public.funder_members where user_id = auth.uid() and active order by (funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, id limit 1; if not found then raise exception 'not_partner'; end if; return m; end $$;
create function public._partner_admin() returns public.funder_members language plpgsql stable security definer set search_path='' as $$
declare m public.funder_members := public._partner(); begin if not m.is_admin then raise exception 'forbidden'; end if; return m; end $$;
insert into public.funders (id, trade_name, legal_name) values ('00000000-0000-0000-0000-0000000000f1','Fundo A','Fundo A SA'),('00000000-0000-0000-0000-0000000000f2',null,'Fundo B SA'),('00000000-0000-0000-0000-0000000000f3','Fundo C','Fundo C SA');
insert into public.funder_members values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c1',true,true),
 ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c2',false,true),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c3',true,true),
 ('00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-0000000000c4',true,false);  -- fundo C: único membro inativo
create type public.op_instrument as enum ('cessao', 'nota_comercial', 'confissao_divida', 'fluxo_futuro');
create table public.companies (id uuid primary key, legal_name text, cnpj text, secret_doc text default 'DOC-SACADO');
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, company_id uuid references public.companies, status text, instrument public.op_instrument,
  start_date date, paid_at timestamptz, settled_at timestamptz, gross_amount numeric, net_amount numeric, monthly_rate numeric, created_at timestamptz default now());
create table public.debenture_series (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, kind text not null default 'debenture', emission text, series text, indexer text not null default 'pre',
  rate numeric default 0, rate_unit text default 'aa', maturity date, status text default 'active', issue_date date, total_amount numeric default 0, unit_price numeric not null default 1000, created_at timestamptz default now());
create table public.debenture_subscriptions (id uuid primary key default gen_random_uuid(), series_id uuid references public.debenture_series, amount numeric, status text);
create function public._series_pu(p_series uuid, p_date date) returns numeric language sql stable security definer set search_path='' as $$ select unit_price * 1.5 from public.debenture_series where id = p_series $$;
create function public._series_integralized_value(p_series uuid, p_asof date default null) returns numeric language sql stable security definer set search_path='' as $$
  select coalesce(sum(amount), 0) * 1.1 from public.debenture_subscriptions where series_id = p_series and status = 'paid' $$;
-- stub: exige auth.uid() membro ativo do fundo dono e, como a nota comercial, uma sessão válida de _partner(); senão null / erro (mesmo desenho da produção)
create function public._op_updated_value(p_op uuid, p_asof date default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.operations; v numeric; r text;
begin
  select * into o from public.operations where id = p_op; if not found then return null; end if;
  if not exists (select 1 from public.funder_members m where m.user_id = (select auth.uid()) and m.active and m.funder_id = o.funder_id) then return null; end if;
  if o.settled_at is not null then return jsonb_build_object('value', null, 'as_of', public._today_br(), 'kind', 'liquidada', 'freq', 'daily', 'reason', null); end if;
  begin perform public._partner(); v := round(o.gross_amount * 1.1, 2); exception when others then r := 'erro'; end;
  return jsonb_build_object('value', v, 'as_of', public._today_br(), 'kind', o.instrument::text, 'freq', 'daily', 'reason', r);
end $$;
insert into public.companies values ('00000000-0000-0000-0000-0000000000d1','Cedente Um Ltda','11222333000181','DOC-1'),('00000000-0000-0000-0000-0000000000d2','Cedente Dois Ltda','22333444000195','DOC-2');
-- fundo A: 5 operações visíveis (approved/paid/settled), 2 ocultas (pending/declined); fundo B: 1
insert into public.operations (id, funder_id, company_id, status, instrument, start_date, paid_at, settled_at, gross_amount, net_amount, monthly_rate, created_at) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d1','paid','cessao','2026-01-10','2026-01-11 15:00+00',null,1000,950,0.02,'2026-01-09'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d1','settled','nota_comercial','2026-02-10','2026-02-11 15:00+00','2026-04-01 15:00+00',2000,2000,0.03,'2026-02-09'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d2','approved','fluxo_futuro','2026-03-10',null,null,3000,3000,0.01,'2026-03-09'),
 ('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d2','paid','confissao_divida','2026-04-10','2026-04-11 15:00+00',null,4000,4000,0.025,'2026-04-09'),
 ('10000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d2','paid','cessao',null,'2026-05-11 15:00+00',null,5000,5000,0.02,'2026-05-09 15:00+00'),
 ('10000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d2','pending','cessao','2026-06-10',null,null,6000,6000,0.02,'2026-06-09'),
 ('10000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000d2','declined','cessao','2026-06-11',null,null,7000,7000,0.02,'2026-06-10'),
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000d1','paid','cessao','2026-01-10','2026-01-11 15:00+00',null,9999,9999,0.02,'2026-01-09');
insert into public.debenture_series (id, funder_id, kind, emission, series, indexer, rate, maturity, issue_date, total_amount, unit_price) values
 ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f1','debenture','1ª','1ª','pre',12,'2028-01-01','2026-01-01',1000000,1000),
 ('30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f1','debenture','1ª','2ª','period',1.5,'2027-01-01','2026-06-01',500000,1000),
 ('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000f2','debenture','1ª','1ª','pre',10,'2028-01-01','2026-01-01',777000,1000);
insert into public.debenture_subscriptions (series_id, amount, status) values ('30000000-0000-0000-0000-000000000001',1000,'paid'),('30000000-0000-0000-0000-000000000001',500,'paid'),('30000000-0000-0000-0000-000000000001',9999,'pending');

create table public.operation_note_terms (operation_id uuid, issue_date date, maturity_date date);
create table public.invoice_installments (id uuid primary key default gen_random_uuid(), due_date date);
create table public.operation_items (id uuid primary key default gen_random_uuid(), operation_id uuid, installment_id uuid);
insert into public.invoice_installments (id, due_date) values ('50000000-0000-0000-0000-000000000001','2026-03-10'),('50000000-0000-0000-0000-000000000002','2026-02-20');
insert into public.operation_items (operation_id, installment_id) values ('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002');
insert into public.operation_note_terms values ('10000000-0000-0000-0000-000000000002','2026-02-10','2099-12-31'),('10000000-0000-0000-0000-000000000005','2026-05-20','2027-05-20');
-- fundos D e E: o único membro do D (u9) também é membro do E e prefere o E; E tem operação própria
insert into public.funders (id, trade_name, legal_name) values ('00000000-0000-0000-0000-0000000000f4','Fundo D','Fundo D SA'),('00000000-0000-0000-0000-0000000000f5','Fundo E','Fundo E SA');
insert into public.funder_members values ('00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000c9',true,true),
 ('00000000-0000-0000-0000-0000000000aa','00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000c9',true,true);
insert into public.partner_prefs values ('00000000-0000-0000-0000-0000000000c9','00000000-0000-0000-0000-0000000000f5');
insert into public.operations (id, funder_id, company_id, status, instrument, start_date, paid_at, gross_amount, net_amount, monthly_rate) values
 ('40000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000d1','paid','cessao','2026-07-01','2026-07-02 15:00+00',111,111,0.01),
 ('40000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000d1','paid','cessao','2026-07-01','2026-07-02 15:00+00',222,222,0.01);
