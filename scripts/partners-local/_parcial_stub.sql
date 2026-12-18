-- Stub local descartável para 20261221100000 (baixa parcial). _payoff_calc = corpo da migração 20261219100000 (aplicada em produção).
create schema if not exists auth; create role authenticated nologin; create role anon nologin; create role service_role nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.funders (id uuid primary key);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid references public.funders, user_id uuid, can_sign boolean default true, active boolean default true);
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid, status text, company_id uuid default gen_random_uuid(), effective_monthly_rate numeric, monthly_rate numeric, late_fine_percent numeric, late_interest_percent numeric, instrument text, paid_at timestamptz default now());
create table public.invoice_installments (id uuid primary key default gen_random_uuid(), due_date date);
create table public.operation_items (operation_id uuid, installment_id uuid, amount numeric);
create table public.receivable_charges (installment_id uuid primary key, status text default 'open', due_date date, paid_amount numeric, closed_reason text);
create table public.activity_log (company_id uuid, actor_id uuid, action text, details jsonb);
create table public.buybacks (installment_id uuid, status text, updated_at timestamptz);
create table public.payment_cases (installment_id uuid, status text, note text, resolved_at timestamptz, kind text);
create function public._today_br() returns date language sql stable as $$ select current_setting('test.today')::date $$;
create function public._partner() returns public.funder_members language plpgsql stable as $$ declare m public.funder_members; begin select * into m from public.funder_members where user_id = auth.uid() and active limit 1; if not found then raise exception 'forbidden'; end if; return m; end $$;
create function public._close_charge(p_installment uuid, p_status text, p_reason text, p_on date, p_amount numeric, p_payment uuid) returns boolean language plpgsql as $$ begin
  insert into public.receivable_charges (installment_id, status) values (p_installment, 'open') on conflict do nothing;
  update public.receivable_charges set status = p_status, closed_reason = p_reason, paid_amount = p_amount where installment_id = p_installment and status = 'open'; return true; end $$;
create or replace function public._payoff_calc(p_amount numeric, p_due date, p_rate numeric, p_fine numeric, p_mora numeric, p_asof date)
returns jsonb language plpgsql immutable security definer set search_path to '' as $f$
declare v_days int := p_due - p_asof; v_disc numeric := 0; v_fine numeric := 0; v_mora numeric := 0; v_r numeric := greatest(coalesce(p_rate, 0), 0);
begin
  if v_days > 0 and v_r > 0 then v_disc := round(p_amount - p_amount / power(1 + v_r, v_days / 30.0), 2);
  elsif v_days < 0 then
    v_fine := round(p_amount * greatest(coalesce(p_fine, 0), 0) / 100, 2);
    v_mora := round(p_amount * greatest(coalesce(p_mora, 0), 0) / 100 * (-v_days) / 30.0, 2);
  end if;
  return jsonb_build_object('face', p_amount, 'due_date', p_due, 'days', v_days, 'rate', v_r, 'discount', v_disc, 'fine', v_fine, 'mora', v_mora,
    'value', round(p_amount - v_disc + v_fine + v_mora, 2));
end $f$;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
create function public.t_err(q text) returns text language plpgsql as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
insert into public.funders values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b');
insert into public.funder_members (funder_id, user_id, can_sign) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000001', true),('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000002', false),('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000003', true);
-- Operação do fundo A (paga): 3% a.m., multa 2%, mora 1% a.m. Parcela I1 vence 2026-12-01 (R$ 1000); I2 vence 2027-03-01 (R$ 1000); I3 vence 2026-12-31 (R$ 500)
insert into public.operations (id, funder_id, status, effective_monthly_rate, monthly_rate, late_fine_percent, late_interest_percent, instrument) values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-00000000000a','paid',0.03,0.03,2,1,'cessao');
insert into public.invoice_installments (id, due_date) values ('00000000-0000-0000-0000-0000000000c1','2026-12-01'),('00000000-0000-0000-0000-0000000000c2','2027-03-01'),('00000000-0000-0000-0000-0000000000c3','2026-12-31');
insert into public.operation_items values ('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1',1000),('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c2',1000),('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c3',500);
create function public.t_q(q text) returns text language plpgsql security definer as $$ declare r text; begin execute q into r; return r; end $$;
grant execute on function public.t_q(text) to authenticated;
