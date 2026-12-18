create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table public.funders (id uuid primary key, acct_start date, treasury_since timestamptz);
create table public.funder_members (id uuid primary key, funder_id uuid, can_sign boolean);
create table public.operations (id uuid primary key, funder_id uuid, status text, paid_at timestamptz, payout_reference text, updated_at timestamptz, gross_amount numeric, net_amount numeric, legal text);
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid, entry_date date, source text, history text, sig text, event_id uuid);
create table public.acct_lines (id bigserial primary key, entry_id uuid references public.acct_entries on delete cascade, account_id uuid, debit numeric, credit numeric);
create function public._today_br() returns date language sql as $$ select current_setting('t.hoje')::date $$;
create function public._partner() returns public.funder_members language sql as $$ select * from public.funder_members limit 1 $$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language plpgsql as $$
declare e uuid; l jsonb; sg text;
begin
  select string_agg((x->>'a')||':'||round((x->>'s')::numeric,2),',' order by x->>'a') into sg from jsonb_array_elements(p_lines) x;
  select id into e from public.acct_entries where funder_id=p_funder and source=p_source;
  if e is not null then delete from public.acct_entries where id=e; end if;
  insert into public.acct_entries(funder_id,entry_date,history,source,sig) values (p_funder,p_date,p_hist,p_source,sg) returning id into e;
  insert into public.acct_lines(entry_id,account_id,debit,credit) select e,(x->>'a')::uuid,greatest((x->>'s')::numeric,0),greatest(-(x->>'s')::numeric,0) from jsonb_array_elements(p_lines) x;
end $$;
CREATE OR REPLACE FUNCTION public._acct_sync(p_funder uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare f uuid := p_funder; v_start date; r record; v_src text; n int := 0;
begin
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;
  for r in select o.id, o.gross_amount, o.net_amount, o.paid_at::date d, o.legal from public.operations o where o.funder_id = f and o.status in ('paid','settled') and o.paid_at::date >= v_start loop
    v_src := 'op:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal, v_src, jsonb_build_array(jsonb_build_object('a','00000000-0000-0000-0000-0000000000d1','s', r.gross_amount), jsonb_build_object('a','00000000-0000-0000-0000-0000000000b1','s', -r.net_amount), jsonb_build_object('a','00000000-0000-0000-0000-0000000000e1','s', -(r.gross_amount - r.net_amount))));
  end loop;

  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;
revoke all on function public._acct_sync(uuid) from public, anon, authenticated;
grant execute on function public._acct_sync(uuid) to service_role;
create function public.partner_operation_undo_payment(p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); o public.operations;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if o.status::text <> 'paid' then raise exception 'invalid_status'; end if;
  update public.operations set status = 'approved', paid_at = null, payout_reference = null, updated_at = now() where id = p_op;
  perform public._acct_sync(m.funder_id);
  return jsonb_build_object('ok', true);
end $function$;
revoke all on function public.partner_operation_undo_payment(uuid) from public, anon;
grant execute on function public.partner_operation_undo_payment(uuid) to authenticated;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
insert into public.funders values ('00000000-0000-0000-0000-00000000000f','2025-01-01',null);
insert into public.funder_members values ('00000000-0000-0000-0000-0000000000aa','00000000-0000-0000-0000-00000000000f',true);
insert into public.operations values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000f','paid','2026-12-10 12:00+00',null,now(),1000,900,'Cedente X');
insert into public.operations values ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-00000000000f','paid','2026-12-11 12:00+00',null,now(),500,450,'Cedente Y');
