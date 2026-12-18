-- Stub local descartável para 20261220100000. _acct_post (7 args) e _acct_event_jsonb = corpos REAIS lidos em produção (18/12/2026).
-- _acct_sync é um corpo REDUZIDO que mantém o mesmo trecho-âncora ("  analyze pg_temp._valid;") e as mesmas variáveis (f, v_start, r, v_src, d_div, a_bank). _acct_rule_catalog reduzido (linhas reais da tarifa, juros e fatura).
create role authenticated nologin; create role anon nologin; create role service_role nologin;
create table public.funders (id uuid primary key);
create table public.acct_accounts (id uuid primary key default gen_random_uuid(), funder_id uuid, code text, name text);
create table public.acct_events (id uuid primary key default gen_random_uuid(), funder_id uuid, name text, active boolean default true);
create table public.acct_event_lines (id bigserial primary key, event_id uuid references public.acct_events, pos int, side text, pct numeric, account_id uuid);
create table public.acct_rules (funder_id uuid, scope text, tx_type text, event_id uuid, primary key (funder_id, scope, tx_type));
create table public.acct_entries (id uuid primary key default gen_random_uuid(), funder_id uuid, entry_date date, history text, source text, sig text, created_by uuid, created_at timestamptz default now(), event_id uuid);
create table public.acct_lines (id bigserial primary key, entry_id uuid references public.acct_entries on delete cascade, account_id uuid, debit numeric, credit numeric);
create table public.fund_payment_fees (funder_id uuid, kind text, ref_id uuid, account_id uuid, method text, fee numeric, who text, created_at timestamptz default now(), primary key (funder_id, kind, ref_id));
create table public.fund_payments (id uuid primary key default gen_random_uuid(), funder_id uuid, kind text, ref_id uuid, account_id uuid, status text, amount numeric, paid_at timestamptz, created_at timestamptz default now(), event_id uuid);
create table public.operations (id uuid primary key default gen_random_uuid(), funder_id uuid, paid_at timestamptz);
create table public.debenture_redemptions (id uuid primary key, kind text);
create function public._acct_bank(p_funder uuid, p_bank uuid) returns uuid language sql stable as $$ select coalesce(p_bank, '00000000-0000-0000-0000-00000000ba00'::uuid) $$;
create function public._acct_event_jsonb(p_funder uuid, p_event uuid, p_amount numeric, p_bank uuid) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare r record; v_out jsonb := '[]'::jsonb; v_sum numeric := 0; v_s numeric; v_n int := 0; v_tot int;
begin
  select count(*) into v_tot from public.acct_event_lines where event_id = p_event;
  for r in select * from public.acct_event_lines where event_id = p_event order by pos, id loop
    v_n := v_n + 1;
    v_s := (case when r.side = 'D' then 1 else -1 end) * round(p_amount * r.pct / 100, 2);
    v_sum := v_sum + v_s;
    if v_n = v_tot and abs(v_sum) > 0.004 then v_s := v_s - v_sum; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('a', coalesce(r.account_id, public._acct_bank(p_funder, p_bank)), 's', v_s));
  end loop;
  return v_out;
end $function$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb, p_event uuid, p_bank uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid := p_event; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' when 'jur' then 'juros' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found then
      if v_pay.kind <> 'avulso' and v_pay.event_id is not null then v_ev := v_pay.event_id;
      elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then
        v_key := 'pg_' || v_pay.kind;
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
-- _acct_sync REDUZIDO (mesmas variáveis e mesma âncora do real). Gera 1 lançamento 'op:' fictício só para provar que os demais automáticos não são afetados.
create function public._acct_sync(p_funder uuid) returns jsonb language plpgsql security definer set search_path to '' set jit to 'off' as $function$
declare f uuid := p_funder; v_start date := date '2026-01-01'; r record; v_src text; n int := 0; a_bank uuid := '00000000-0000-0000-0000-00000000ba00'; d_div uuid := '00000000-0000-0000-0000-0000000000d1'; a_dc uuid := '00000000-0000-0000-0000-0000000000dc';
begin
  perform pg_advisory_xact_lock(hashtextextended('acct_sync:' || f::text, 0));
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;
  for r in select o.id, o.paid_at::date d from public.operations o where o.funder_id = f and o.paid_at is not null and o.paid_at::date >= v_start loop
    v_src := 'op:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação paga', v_src, jsonb_build_array(jsonb_build_object('a', a_dc, 's', 100), jsonb_build_object('a', a_bank, 's', -100)));
  end loop;

  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;
create function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb) returns void language sql security definer set search_path to '' as $$ select public._acct_post(p_funder, p_date, p_hist, p_source, p_lines, null::uuid, null::uuid) $$;
create function public._acct_rule_catalog() returns jsonb language sql immutable set search_path to '' as $function$
  select jsonb_build_array(
    jsonb_build_object('key','pg_avulso','label','Movimentação avulsa sem evento','base','valor da movimentação','group','Tesouraria','emitted',true,'default','x'),
    jsonb_build_object('key','tarifa_pagamento','label','Tarifa de pagamento (Pix/TED)','base','tarifa informada no pagamento','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','Qual conta de despesa bancária? A tarifa entra por este lançamento ou pelo extrato (para não duplicar)?'),
    jsonb_build_object('key','juros_nota_comercial','label','Juros de nota comercial','base','juros do período','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Como contabilizar os juros da nota comercial (provisão e pagamento)?'),
    jsonb_build_object('key','fatura_lottus','label','Fatura da Lottus ao fundo','base','valor da fatura','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','A fatura da Lottus entra na contabilidade do fundo? Conta de despesa e momento (emissão ou pagamento).'));
$function$;
revoke all on function public._acct_sync(uuid), public._acct_rule_catalog() from public, anon, authenticated; grant execute on function public._acct_sync(uuid), public._acct_rule_catalog() to service_role;
create function public.t_chk(ok boolean, nome text) returns void language plpgsql as $$ begin raise notice '%', case when ok then 'ok     ' || nome else 'FALHOU ' || nome end; end $$;
-- Dados: fundo F, evento de tarifa (D 100% despesa bancária / C 100% banco da conta do pagamento), contas
insert into public.funders values ('00000000-0000-0000-0000-00000000000f');
insert into public.acct_accounts (id, funder_id, code, name) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-00000000000f','3.1','Despesas bancárias'),('00000000-0000-0000-0000-00000000ba01','00000000-0000-0000-0000-00000000000f','1.1','Banco A');
insert into public.acct_events (id, funder_id, name) values ('00000000-0000-0000-0000-0000000000ee','00000000-0000-0000-0000-00000000000f','Tarifa bancária');
insert into public.acct_event_lines (event_id, pos, side, pct, account_id) values ('00000000-0000-0000-0000-0000000000ee',1,'D',100,'00000000-0000-0000-0000-0000000000e1'),('00000000-0000-0000-0000-0000000000ee',2,'C',100,null);
-- operação paga (gera 'op:'), tarifa de operação (kind operacao), tarifa de pagamento da Tesouraria (kind avulso) e tarifa sem pagamento efetivado
insert into public.operations (id, funder_id, paid_at) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000f','2026-12-10 12:00-03'), ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-00000000000f', null);
insert into public.fund_payments (funder_id, kind, ref_id, account_id, status, amount, paid_at) values ('00000000-0000-0000-0000-00000000000f','avulso','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000ba01','paid',500,'2026-12-12 15:00-03'), ('00000000-0000-0000-0000-00000000000f','avulso','00000000-0000-0000-0000-0000000000b2',null,'pending',300,null);
insert into public.fund_payment_fees (funder_id, kind, ref_id, account_id, method, fee, who) values
 ('00000000-0000-0000-0000-00000000000f','operacao','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000ba01','pix', 3.50, 'Cedente X'),
 ('00000000-0000-0000-0000-00000000000f','avulso','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000ba01','ted', 8.90, 'Fornecedor Y'),
 ('00000000-0000-0000-0000-00000000000f','avulso','00000000-0000-0000-0000-0000000000b2',null,'pix', 2.00, 'Pendente'),
 ('00000000-0000-0000-0000-00000000000f','operacao','00000000-0000-0000-0000-0000000000a2',null,'pix', 1.00, 'Op sem pagamento');
