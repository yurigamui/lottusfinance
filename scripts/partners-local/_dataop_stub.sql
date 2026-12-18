-- Stub local descartável para 20261221200000. O _acct_sync abaixo reproduz TEXTUALMENTE (cópia do corpo em produção) só os 2 laços alterados; o resto é omitido.
create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table public.funders (id uuid primary key, acct_start date, treasury_since timestamptz);
create table public.companies (id uuid primary key, legal_name text);
create table public.operations (id uuid primary key, funder_id uuid, company_id uuid, status text, start_date date, paid_at timestamptz, approved_at timestamptz, created_at timestamptz default now(), commission_amount numeric, escrituracao_amount numeric, originator_id uuid, escriturador_id uuid);
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid, kind text, ref_id uuid, account_id uuid, status text, amount numeric, paid_at timestamptz, created_at timestamptz default now(), who text, label text, expense_account_id uuid, direction text, event_id uuid);
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid, entry_date date, source text, history text);
create function public._today_br() returns date language sql as $$ select date '2026-12-18' $$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb, p_event uuid, p_bank uuid) returns void language sql as $$ delete from public.acct_entries where funder_id = p_funder and source = p_source; insert into public.acct_entries (funder_id, entry_date, source, history) values (p_funder, p_date, p_source, p_hist) $$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language sql as $$ select public._acct_post(p_funder, p_date, p_hist, p_source, p_lines, null::uuid, null::uuid) $$;
create function public._acct_key(f uuid, k text) returns uuid language sql as $$ select gen_random_uuid() $$;
create function public._acct_bank(f uuid, b uuid) returns uuid language sql as $$ select gen_random_uuid() $$;
create function public._acct_event_jsonb(f uuid, e uuid, a numeric, b uuid) returns jsonb language sql as $$ select '[]'::jsonb $$;
create function public._acct_sync(p_funder uuid) returns jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_src text; n int := 0; a_forn uuid; a_com uuid; d_com uuid; d_esc uuid; d_div uuid;
begin
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;
  for r in select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d, c.legal_name, o.originator_id, o.escriturador_id
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop
    if coalesce(r.commission_amount, 0) > 0 and r.originator_id is not null then
      v_src := 'comop:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Comissão de originação · operação ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
    if coalesce(r.escrituracao_amount, 0) > 0 and r.escriturador_id is not null then
      v_src := 'escr:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Custo de escrituração · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_esc, 's', r.escrituracao_amount), jsonb_build_object('a', a_forn, 's', -r.escrituracao_amount)));
    end if;
  end loop;

  for r in select p.id, p.kind, p.amount, p.account_id, coalesce(p.paid_at, p.created_at)::date d, p.who, p.label, p.expense_account_id, p.direction, p.event_id from public.fund_payments p
            where p.funder_id = f and p.status = 'paid' and coalesce(p.paid_at, p.created_at)::date >= v_start loop
    v_src := 'pay:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Pagamento · ' || coalesce(r.who, r.kind), v_src, '[]'::jsonb);
  end loop;

  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;
revoke all on function public._acct_sync(uuid) from public, anon, authenticated;
grant execute on function public._acct_sync(uuid) to service_role;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.funders values ('00000000-0000-0000-0000-00000000000f', '2025-01-01', null);
insert into public.companies values ('00000000-0000-0000-0000-0000000000c0', 'Cedente X');
-- operação com data 25/03/2025 aprovada em 18/12/2026; segunda operação sem start_date (usa paid_at)
insert into public.operations (id, funder_id, company_id, status, start_date, paid_at, approved_at, created_at, commission_amount, escrituracao_amount, originator_id, escriturador_id) values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c0','approved','2025-03-25',null,'2026-12-18 14:00+00','2026-12-18 13:00+00',100,22500,'00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c0','paid',null,'2025-06-10 12:00+00','2026-12-18 14:00+00','2026-12-18 13:00+00',0,500,null,'00000000-0000-0000-0000-0000000000b2'),
 ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c0','approved','2024-01-10',null,'2026-12-18 14:00+00','2026-12-18 13:00+00',0,900,null,'00000000-0000-0000-0000-0000000000b2');
insert into public.fund_payments (id, funder_id, kind, ref_id, status, amount, paid_at, who) values
 ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-00000000000f','escrituracao','00000000-0000-0000-0000-0000000000a1','paid',22500,'2026-12-18 15:00+00','Escriturador'),
 ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-00000000000f','comissao_operacao','00000000-0000-0000-0000-0000000000a1','paid',100,'2026-12-18 15:00+00','Originador'),
 ('00000000-0000-0000-0000-0000000000d3','00000000-0000-0000-0000-00000000000f','avulso','00000000-0000-0000-0000-0000000000f1','paid',50,'2026-12-14 15:00+00','Fornecedor'),
 ('00000000-0000-0000-0000-0000000000d4','00000000-0000-0000-0000-00000000000f','comissao_integralizacao','00000000-0000-0000-0000-0000000000f2','paid',70,'2026-12-16 15:00+00','Originador');
