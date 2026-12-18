-- Stub local descartável para 20261222100000 (partner_receivables_ff). _ff_state é simulado por tabela (a regra real é testada em outro lugar).
create role authenticated nologin; create role anon nologin;
create table public.funders (id uuid primary key);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid, user_id uuid, active boolean default true);
create table public.companies (id uuid primary key, legal_name text, cnpj text);
create table public.debenture_series (id uuid primary key, emission text, series text);
create table public.operations (id uuid primary key, funder_id uuid, company_id uuid, instrument text, status text, series_id uuid);
create table public.operation_items (operation_id uuid, installment_id uuid);
create table public.operation_note_terms (operation_id uuid, code text);
create table public.ff_stub (op uuid primary key, principal numeric, interest numeric, paid numeric);
create function public._today_br() returns date language sql as $$ select date '2026-12-22' $$;
create function public._partner() returns public.funder_members language plpgsql stable as $$ declare m public.funder_members; begin select * into m from public.funder_members where user_id = nullif(current_setting('app.uid', true), '')::uuid and active; if not found then raise exception 'forbidden'; end if; return m; end $$;
create function public._ff_state(p_op uuid, p_d date) returns table (principal numeric, interest numeric, paid numeric) language sql as $$ select principal, interest, paid from public.ff_stub where op = p_op $$;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.funders values ('00000000-0000-0000-0000-00000000000f'), ('00000000-0000-0000-0000-0000000000f2');
insert into public.funder_members (funder_id, user_id) values ('00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a0'), ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000a1');
insert into public.companies values ('00000000-0000-0000-0000-0000000000c1','Alfa Ltda','11222333000144'), ('00000000-0000-0000-0000-0000000000c2','Beta SA','55666777000188');
insert into public.debenture_series values ('00000000-0000-0000-0000-0000000000d1','1ª emissão','Série A');
insert into public.operations values
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c1','fluxo_futuro','paid','00000000-0000-0000-0000-0000000000d1'),
 ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c2','fluxo_futuro','settled',null),
 ('00000000-0000-0000-0000-0000000000b3','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c2','fluxo_futuro','approved',null),
 ('00000000-0000-0000-0000-0000000000b4','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c2','cessao','paid',null),
 ('00000000-0000-0000-0000-0000000000b5','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c1','fluxo_futuro','paid',null);
insert into public.ff_stub values
 ('00000000-0000-0000-0000-0000000000b1', 1000.004, 200.006, 0),
 ('00000000-0000-0000-0000-0000000000b2', 0, 0, 500),
 ('00000000-0000-0000-0000-0000000000b3', 900, 0, 0),
 ('00000000-0000-0000-0000-0000000000b4', 800, 0, 0),
 ('00000000-0000-0000-0000-0000000000b5', 700, 0, 0);
