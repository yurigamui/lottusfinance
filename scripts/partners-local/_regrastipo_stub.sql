-- Stub local descartável para 20261221200000. O _acct_sync abaixo reproduz TEXTUALMENTE (cópia do corpo em produção) só os 2 laços alterados; o resto é omitido.
create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table public.funders (id uuid primary key, acct_start date, treasury_since timestamptz);
create table public.companies (id uuid primary key, legal_name text);
create table public.operations (id uuid primary key, funder_id uuid, company_id uuid, status text, start_date date, paid_at timestamptz, approved_at timestamptz, created_at timestamptz default now(), commission_amount numeric, escrituracao_amount numeric, originator_id uuid, escriturador_id uuid);
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid, kind text, ref_id uuid, account_id uuid, status text, amount numeric, paid_at timestamptz, created_at timestamptz default now(), who text, label text, expense_account_id uuid, direction text, event_id uuid);
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid, entry_date date, source text, history text, sig text, event_id uuid);
create table public.acct_lines (id bigserial primary key, entry_id uuid references public.acct_entries on delete cascade, account_id uuid, debit numeric, credit numeric);
create table public.acct_events (id uuid primary key default gen_random_uuid(), funder_id uuid, name text, active boolean default true);
create table public.acct_rules (funder_id uuid, scope text, tx_type text, event_id uuid, primary key (funder_id, scope, tx_type));
create table public.debenture_redemptions (id uuid primary key, kind text);
create function public._today_br() returns date language sql as $$ select date '2026-12-18' $$;
create function public._acct_key(f uuid, k text) returns uuid language sql as $$ select md5(k)::uuid $$;
create function public._acct_bank(f uuid, b uuid) returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000b0'::uuid $$;
create function public._acct_event_jsonb(f uuid, e uuid, a numeric, b uuid) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('a','00000000-0000-0000-0000-0000000000e1','s',a), jsonb_build_object('a','00000000-0000-0000-0000-0000000000e2','s',-a)) $$;
create function public._acct_rule_catalog() returns jsonb language sql immutable as $$
  select jsonb_build_array(
    jsonb_build_object('key','operacao','label','Operação paga','base','valor de face','group','Operações','emitted',true,'default','x'),
    jsonb_build_object('key','estorno_operacao','label','Estorno de operação','base','valor de face','group','Operações','emitted',false,'default','Não gera lançamento: ao estornar, o lançamento da operação simplesmente some','pending','O estorno deve aparecer como lançamento de reversão (com data) em vez de sumir?'),
    jsonb_build_object('key','apropriacao_operacao','label','Apropriação do rendimento de operações','base','rendimento do período','group','Operações','emitted',false,'default','Não gera lançamento: o Rendimento a apropriar não é reconhecido ao longo do tempo','pending','Reconhecer a receita por competência? Periodicidade e contas.'),
    jsonb_build_object('key','juros_nota_comercial','label','Juros de nota comercial','base','juros do período','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Como contabilizar os juros da nota comercial (provisão e pagamento)?'),
    jsonb_build_object('key','recebimento_sacado','label','Recebimento do sacado (liquidação)','base','valor recebido','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Quais contas na liquidação do título (baixa dos direitos creditórios, banco, rendimento)? Vale também para recompra?'));
$$;
CREATE OR REPLACE FUNCTION public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb, p_event uuid, p_bank uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid := p_event; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' when 'jur' then 'juros' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found then
      if v_pay.kind <> 'avulso' and v_pay.event_id is not null then v_ev := v_pay.event_id;
      elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then
        v_key := case when v_pay.kind = 'resgate'
                       and exists (select 1 from public.debenture_redemptions dr where dr.id = v_pay.ref_id and dr.kind = 'juros')
                       and exists (select 1 from public.acct_rules rj join public.acct_events ej on ej.id = rj.event_id and ej.active where rj.funder_id = p_funder and rj.scope = 'lottus' and rj.tx_type = 'pg_juros')
                      then 'pg_juros' else 'pg_' || v_pay.kind end;
      end if;
    end if;
  end if;
  if v_ev is null and v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
  if v_ev is not null and (p_event is not null or v_key is distinct from 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then
    select coalesce(sum(greatest((x->>'s')::numeric, 0)), 0) into v_base from jsonb_array_elements(p_lines) x;
    if v_base > 0 then
      v_lines := public._acct_event_jsonb(p_funder, v_ev, v_base, case when v_pref = 'pay' then v_pay.account_id when p_event is not null then p_bank else null end);
      if p_event is not null and v_pref = 'val' and (p_lines->0->>'s')::numeric < 0 then
        select jsonb_agg(jsonb_build_object('a', x.v->>'a', 's', -((x.v->>'s')::numeric)) order by x.n) into v_lines from jsonb_array_elements(v_lines) with ordinality x(v, n);
      end if;
    end if;
  end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig from (select x->>'a' a, to_char(round((x->>'s')::numeric, 2), 'FM999999999990.00') s from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0) q;
  if v_sig is null then return; end if;
  select * into e from public.acct_entries where funder_id = p_funder and source = p_source;
  if found then
    if e.entry_date = p_date and e.sig = v_sig and e.history = p_hist then
      update public.acct_entries set event_id = coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end) where id = e.id and event_id is distinct from coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end);
      return;
    end if;
    delete from public.acct_entries where id = e.id;
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop v_sum := v_sum + round((l->>'s')::numeric, 2); end loop;
  if abs(v_sum) > 0.005 then raise exception 'unbalanced %', p_source; end if;
  insert into public.acct_entries (funder_id, entry_date, history, source, sig, event_id) values (p_funder, p_date, p_hist, p_source, v_sig, coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end)) returning id into v_id;
  insert into public.acct_lines (entry_id, account_id, debit, credit)
  select v_id, (x->>'a')::uuid, greatest(round((x->>'s')::numeric, 2), 0), greatest(-round((x->>'s')::numeric, 2), 0) from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0;
end $function$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language sql security definer set search_path to '' as $$ select public._acct_post(p_funder, p_date, p_hist, p_source, p_lines, null::uuid, null::uuid) $$;
create function public._acct_sync(p_funder uuid) returns jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_src text; n int := 0; a_forn uuid; a_com uuid; d_com uuid; d_esc uuid; d_div uuid;
begin
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  a_forn := public._acct_key(f,'fornecedores'); a_com := public._acct_key(f,'comissoes_pagar'); d_com := public._acct_key(f,'desp_comissao'); d_esc := public._acct_key(f,'desp_escrit'); d_div := public._acct_key(f,'desp_diversa');
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;
  for r in select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date d, c.legal_name, o.originator_id, o.escriturador_id
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date >= v_start loop
    if coalesce(r.commission_amount, 0) > 0 and r.originator_id is not null then
      v_src := 'comop:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Comissão de originação · operação ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
    if coalesce(r.escrituracao_amount, 0) > 0 and r.escriturador_id is not null then
      v_src := 'escr:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Custo de escrituração · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_esc, 's', r.escrituracao_amount), jsonb_build_object('a', a_forn, 's', -r.escrituracao_amount)));
    end if;
  end loop;

  for r in select p.id, p.kind, p.amount, p.account_id, coalesce((select coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date from public.operations o where o.id = p.ref_id and o.funder_id = f and p.kind in ('operacao','comissao_operacao','escrituracao')), coalesce(p.paid_at, p.created_at)::date) d, p.who, p.label, p.expense_account_id, p.direction, p.event_id from public.fund_payments p
            where p.funder_id = f and p.status = 'paid' and coalesce(p.paid_at, p.created_at)::date >= v_start loop
    continue when r.d < v_start;
    v_src := 'pay:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Pagamento · ' || coalesce(r.who, r.kind), v_src, jsonb_build_array(jsonb_build_object('a', d_div, 's', r.amount), jsonb_build_object('a', a_forn, 's', -r.amount)));
  end loop;

  for r in select o.id, o.gross_amount, o.net_amount, coalesce(o.paid_at, o.approved_at, o.created_at)::date d, c.legal_name
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start loop
    v_src := 'op:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', r.gross_amount), jsonb_build_object('a', public._acct_bank(f, null), 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', -(r.gross_amount - r.net_amount))));
  end loop;
  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;
revoke all on function public._acct_sync(uuid) from public, anon, authenticated;
grant execute on function public._acct_sync(uuid) to service_role;

create function public._acct_ikey(f uuid, k text, ins text) returns uuid language sql as $$ select md5(k || coalesce(ins,''))::uuid $$;
create table public.operation_items (operation_id uuid, installment_id uuid, amount numeric, days int, discount numeric);
create table public.receivable_charges (id uuid primary key default gen_random_uuid(), funder_id uuid, operation_id uuid, installment_id uuid, status text, paid_at timestamptz, paid_amount numeric);
create table public.bank_recon_batches (id uuid primary key default gen_random_uuid(), funder_id uuid, items jsonb);
alter table public.operations add column instrument text; alter table public.operations add column monthly_rate numeric; alter table public.operations add column gross_amount numeric, add column net_amount numeric;

alter table public.acct_events add column kind text default 'pagamento', add column account_id uuid;
create table public.acct_event_lines (id bigserial primary key, event_id uuid references public.acct_events on delete cascade, account_id uuid, side text, pct numeric default 100, pos int default 0);
create table public.acct_accounts (id uuid primary key, funder_id uuid, kind text default 'analitica', active boolean default true, code text, name text, system_key text);
create table public.funder_changes (id bigserial primary key, funder_id uuid, member_id uuid, action text, details jsonb);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid);
insert into public.funder_members (funder_id) values ('00000000-0000-0000-0000-00000000000f');
create function public._partner() returns public.funder_members language sql as $$ select * from public.funder_members limit 1 $$;
create function public._partner_admin() returns public.funder_members language sql as $$ select * from public.funder_members limit 1 $$;
create function public._acct_events_seed(f uuid) returns void language sql as $$ select 1 $$;
create or replace function public._acct_ikey(f uuid, k text, ins text) returns uuid language sql as $$ select md5(k || coalesce(ins,''))::uuid $$;
create function public.partner_acct_events() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'active', e.active,
      'lines', (select jsonb_agg(jsonb_build_object('account_id', l.account_id, 'account', coalesce(a.code || ' · ' || a.name, 'Banco'), 'side', l.side, 'pct', l.pct) order by l.pos, l.id)
                from public.acct_event_lines l left join public.acct_accounts a on a.id = l.account_id where l.event_id = e.id)) order by e.kind, e.name)
    from public.acct_events e where e.funder_id = m.funder_id), '[]'::jsonb);
end
$function$;
create function public.partner_acct_event_save(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; n int := 0; nb int := 0; sd numeric := 0; sc numeric := 0; v_pct numeric; v_kind text;
begin
  if coalesce(trim(p->>'name'), '') = '' or p->>'kind' not in ('pagamento','recebimento','apropriacao') or jsonb_typeof(p->'lines') <> 'array' then raise exception 'invalid_input'; end if;
  for l in select * from jsonb_array_elements(p->'lines') loop
    n := n + 1; v_pct := coalesce(nullif(l->>'pct','')::numeric, 100);
    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 then raise exception 'invalid_input'; end if;
    if nullif(l->>'account_id','') is null then nb := nb + 1;
    elsif not exists (select 1 from public.acct_accounts where id = (l->>'account_id')::uuid and funder_id = m.funder_id and kind = 'analitica' and active) then raise exception 'invalid_account'; end if;
    if l->>'side' = 'D' then sd := sd + v_pct; else sc := sc + v_pct; end if;
  end loop;
  v_kind := p->>'kind';
  if n < 2 or nb > 1 or abs(sd - sc) > 0.0001 or sd = 0 then raise exception 'unbalanced'; end if;
  if v_id is null then
    insert into public.acct_events (funder_id, name, kind) values (m.funder_id, trim(p->>'name'), p->>'kind') returning id into v_id;
  else
    update public.acct_events set name = trim(p->>'name'), account_id = null, active = coalesce((p->>'active')::boolean, active) where id = v_id and funder_id = m.funder_id;
    delete from public.acct_event_lines where event_id = v_id;
  end if;
  insert into public.acct_event_lines (event_id, account_id, side, pct, pos)
  select v_id, nullif(x.v->>'account_id','')::uuid, x.v->>'side', coalesce(nullif(x.v->>'pct','')::numeric, 100), x.i
  from jsonb_array_elements(p->'lines') with ordinality as x(v, i);
  return jsonb_build_object('id', v_id);
end
$function$;
revoke all on function public.partner_acct_events() from public, anon; grant execute on function public.partner_acct_events() to authenticated;
revoke all on function public.partner_acct_event_save(jsonb) from public, anon; grant execute on function public.partner_acct_event_save(jsonb) to authenticated;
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

insert into public.acct_events (id, funder_id, name) values ('00000000-0000-0000-0000-0000000000ee','00000000-0000-0000-0000-00000000000f','Evento escrituração');
update public.operations set instrument='duplicata';
-- 4 parcelas: A paga exata, B paga a maior, C paga a menor, D paga via extrato (lote)
insert into public.operation_items values
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',1000),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2',1000),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b3',1000),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b4',1000),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b5',1000);
insert into public.receivable_charges (id,funder_id,operation_id,installment_id,status,paid_at,paid_amount) values
 ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1','paid','2026-12-10 15:00+00',null),
 ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2','paid','2026-12-11 15:00+00',1050),
 ('00000000-0000-0000-0000-0000000000c3','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b3','paid','2026-12-12 15:00+00',970),
 ('00000000-0000-0000-0000-0000000000c4','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b4','paid','2026-12-13 15:00+00',1000),
 ('00000000-0000-0000-0000-0000000000c5','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b5','open',null,null);
insert into public.bank_recon_batches (funder_id, items) values ('00000000-0000-0000-0000-00000000000f', '[{"kind":"parcela","ref":"00000000-0000-0000-0000-0000000000b4"}]');
insert into public.operations (id, funder_id, company_id, status, paid_at, approved_at, created_at, gross_amount, net_amount, instrument) values
 ('00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c0','paid','2026-10-15 15:00+00','2026-10-15 14:00+00','2026-10-15 13:00+00',3000,2700,'duplicata');
insert into public.operation_items (operation_id, installment_id, amount, days) values
 ('00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000f1',1000,30),
 ('00000000-0000-0000-0000-0000000000a9','00000000-0000-0000-0000-0000000000f2',2000,60);
-- nota comercial paga em 15/10/2026, taxa 2% a.m., 3 parcelas de 1000 com 30/60/90 dias; desconto = parcela - valor presente
insert into public.operations (id, funder_id, company_id, status, start_date, paid_at, approved_at, created_at, gross_amount, net_amount, instrument, monthly_rate) values
 ('00000000-0000-0000-0000-0000000000a8','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-0000000000c0','paid','2026-10-15','2026-10-15 15:00+00','2026-10-15 14:00+00','2026-10-15 13:00+00',3000,2883.88,'nota_comercial',0.02);
insert into public.operation_items (operation_id, installment_id, amount, days, discount) select '00000000-0000-0000-0000-0000000000a8', gen_random_uuid(), 1000, d, round(1000 - 1000 / power(1.02, d / 30.0), 2) from unnest(array[30,60,90]) d;
update public.operations set instrument = 'cessao' where id in ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a9');
update public.operations set gross_amount = 1000, net_amount = 900, status = 'paid', paid_at = '2026-12-10 15:00+00' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.acct_accounts values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000f', 'analitica', true, '1.1.03.001', 'DC a vencer', 'dc_vencer'), ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000f', 'analitica', true, '1.1.03.002', 'Rend a apropriar', 'rend_apropriar'), ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000f', 'analitica', true, '4.1.01', 'Rec DC', 'rec_dc');
