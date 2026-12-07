-- REVERSÃO da migração 20261208120000_partners_serie_evento_periodicidade.sql (D-LOT4-02). Usar só com OK do Yuri.
-- Volta ao estado de produção lido em 07/12/2026: _acct_sync (docs/agente/partners/ref-producao-acct-sync.md) e _acct_post de 5 argumentos (migração 20261202120000).
-- ATENÇÃO (este script faz, na ordem): (a) restaura _acct_sync e _acct_post de produção; (b) APAGA as RPCs, funções e travas novas;
-- (c) APAGA a tabela debenture_series_acct_points (datas do modo Manual) e as colunas integralization_event_id, valuation_event_id e valuation_freq
-- (a configuração de evento e de periodicidade de cada série se perde; a contabilidade volta a ser mensal e pelas contas padrão ou regras do fundo na próxima _acct_sync);
-- (d) APAGA os eventos contábeis do tipo 'apropriacao' (e as regras que apontam para eles) e volta o CHECK para pagamento/recebimento.
-- Se preferir guardar algo, copie antes: create table x as select * from public.debenture_series_acct_points; idem para as colunas e os eventos.

begin;

create or replace function public._acct_sync(p_funder uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_valid text[] := '{}'; v_src text; n int := 0; x record; v_lines jsonb; v_sum numeric;
  a_bank uuid; a_dc uuid; a_rend uuid; a_deb uuid; a_ir uuid; a_iof uuid; a_com uuid; a_forn uuid; a_resg uuid; d_com uuid; d_esc uuid; d_rend uuid; d_div uuid;
begin
  perform public._acct_seed(f); perform public._acct_seed_tipos(f);
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  a_bank := public._acct_key(f, 'banco_default'); a_dc := public._acct_key(f, 'dc_vencer'); a_rend := public._acct_key(f, 'rend_apropriar'); a_deb := public._acct_key(f, 'deb_pagar');
  a_ir := public._acct_key(f, 'ir_retido'); a_iof := public._acct_key(f, 'iof_retido'); a_com := public._acct_key(f, 'comissoes_pagar'); a_forn := public._acct_key(f, 'fornecedores'); a_resg := public._acct_key(f, 'resgates_pagar');
  d_com := public._acct_key(f, 'desp_comissao'); d_esc := public._acct_key(f, 'desp_escrit'); d_rend := public._acct_key(f, 'desp_rend_deb'); d_div := public._acct_key(f, 'desp_diversa');
  select public._acct_bank(f, id) into a_bank from public.funder_bank_accounts where funder_id = f order by created_at limit 1;
  a_bank := coalesce(a_bank, public._acct_key(f, 'banco_default'));

  drop table if exists pg_temp._al;
  create temp table _al on commit drop as select * from public._acct_alloc(f);

  -- integralizações pagas: D Banco / C Debêntures da integralização; comissão do originador
  for r in select b.id, b.amount, b.commission_amount, coalesce(b.pay_date, b.created_at::date) d, i.legal_name from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id
            where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) >= v_start loop
    select s.deb into x from public._acct_sub(f, r.id) s;
    v_src := 'sub:' || r.id; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.d, 'Integralização de debêntures · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)));
    if coalesce(r.commission_amount, 0) > 0 then
      v_src := 'comsub:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Comissão de originação · integralização', v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
  end loop;

  -- valorização: por integralização, mês a mês e até hoje (D Despesa de valorização / C Debêntures)
  for r in
    with lots as (select b.id, b.series_id, b.quantity q, b.unit_price up, b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b
                   where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= v_today),
    pts as (select l.*, least((date_trunc('month', g) + interval '1 month - 1 day')::date, v_today) e from lots l, lateral generate_series(date_trunc('month', l.d::timestamp), date_trunc('month', v_today::timestamp), interval '1 month') g),
    cc as (select p.id, p.e, round(greatest(p.q - coalesce(a.q, 0), 0) * coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up), 2) - p.amount + coalesce(a.v, 0) c
             from pts p left join lateral (select sum(al.qty) q, sum(al.val) v from pg_temp._al al where al.sub_id = p.id and al.red_date <= p.e) a on true)
    select q.sid, q.e, to_char(q.e, 'YYYY-MM') ym, sum(q.x) x, (array_agg(q.id))[1] id from (select cc.id, (select bb.series_id from public.debenture_subscriptions bb where bb.id = cc.id) sid, cc.e, cc.c - coalesce(lag(cc.c) over (partition by cc.id order by cc.e), 0) x from cc) q where q.e = (date_trunc('month', q.e) + interval '1 month - 1 day')::date group by q.sid, q.e
  loop
    continue when round(r.x, 2) = 0 or r.e < v_start;
    select s.deb, s.val into x from public._acct_sub(f, r.id) s;
    v_src := 'val:' || r.sid || ':' || r.ym; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.e, 'Valorização de debêntures · ' || r.ym, v_src, jsonb_build_array(jsonb_build_object('a', x.val, 's', round(r.x, 2)), jsonb_build_object('a', x.deb, 's', -round(r.x, 2))));
  end loop;

  -- resgates: baixa das integralizações (FIFO), tributos retidos e valor líquido a pagar ao investidor
  for r in select x2.id, x2.cost, x2.gain, x2.gross, x2.iof, x2.ir, x2.pay_date d, i.legal_name from public.debenture_redemptions x2 join public.funder_parties i on i.id = x2.investor_id
            where x2.funder_id = f and x2.status = 'paid' and x2.pay_date >= v_start loop
    v_src := 'red:' || r.id; v_valid := v_valid || v_src;
    select coalesce(jsonb_agg(jsonb_build_object('a', (select s.deb from public._acct_sub(f, al.sub_id) s), 's', al.val)), '[]'::jsonb), coalesce(sum(al.val), 0) into v_lines, v_sum
      from pg_temp._al al where al.red_id = r.id and al.val <> 0;
    if jsonb_array_length(v_lines) = 0 then
      v_lines := jsonb_build_array(jsonb_build_object('a', a_deb, 's', r.cost)); v_sum := r.cost;
    end if;
    perform public._acct_post(f, r.d, 'Resgate de debêntures · ' || r.legal_name, v_src, v_lines || (select coalesce(jsonb_agg(jsonb_build_object('a', q.va, 's', q.dd) order by q.rn), jsonb_build_array(jsonb_build_object('a', d_rend, 's', r.gross - v_sum))) from (select z.va, z.rn, round(r.gross * z.cv / nullif(v_sum, 0) - z.cv, 2) - coalesce(round(r.gross * lag(z.cv) over (order by z.rn) / nullif(v_sum, 0) - lag(z.cv) over (order by z.rn), 2), 0) dd from (select s2.va, row_number() over (order by s2.va) rn, sum(s2.sv) over (order by s2.va) cv from (select (select s.val from public._acct_sub(f, al.sub_id) s) va, sum(al.val) sv from pg_temp._al al where al.red_id = r.id and al.val <> 0 group by 1) s2) z) q where q.dd is not null) || jsonb_build_array(
      jsonb_build_object('a', a_ir, 's', -r.ir), jsonb_build_object('a', a_iof, 's', -r.iof), jsonb_build_object('a', a_resg, 's', -(r.gross - r.ir - r.iof))));
  end loop;

  -- operações pagas ao cedente
  for r in select o.id, o.gross_amount, o.net_amount, coalesce(o.paid_at, o.approved_at, o.created_at)::date d, c.legal_name
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start loop
    v_src := 'op:' || r.id; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', r.gross_amount), jsonb_build_object('a', a_bank, 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', -(r.gross_amount - r.net_amount))));
  end loop;
  for r in select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d, c.legal_name, o.originator_id, o.escriturador_id
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop
    if coalesce(r.commission_amount, 0) > 0 and r.originator_id is not null then
      v_src := 'comop:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Comissão de originação · operação ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
    if coalesce(r.escrituracao_amount, 0) > 0 and r.escriturador_id is not null then
      v_src := 'escr:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Custo de escrituração · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_esc, 's', r.escrituracao_amount), jsonb_build_object('a', a_forn, 's', -r.escrituracao_amount)));
    end if;
  end loop;

  -- pagamentos da Tesouraria
  for r in select p.id, p.kind, p.amount, p.account_id, coalesce(p.paid_at, p.created_at)::date d, p.who, p.label, p.expense_account_id, p.direction, p.event_id from public.fund_payments p
            where p.funder_id = f and p.status = 'paid' and coalesce(p.paid_at, p.created_at)::date >= v_start loop
    v_src := 'pay:' || r.id; v_valid := v_valid || v_src;
    if r.kind = 'avulso' and r.event_id is not null then
      perform public._acct_post(f, r.d, coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, ''), v_src, public._acct_event_jsonb(f, r.event_id, r.amount, r.account_id));
    else
      perform public._acct_post(f, r.d, case when r.kind = 'avulso' then coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, '') else 'Pagamento · ' || coalesce(r.who, r.kind) end, v_src, jsonb_build_array(
        jsonb_build_object('a', case r.kind when 'avulso' then coalesce(r.expense_account_id, case when r.direction = 'in' then public._acct_key(f, 'a_classificar') else d_div end) when 'resgate' then a_resg when 'escrituracao' then a_forn else a_com end, 's', case when r.direction = 'in' then -r.amount else r.amount end),
        jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', case when r.direction = 'in' then r.amount else -r.amount end)));
    end if;
  end loop;

  delete from public.acct_entries where funder_id = f and source is not null and source !~ '^(bank|manual):' and not (source = any(v_valid));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;


create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found then
      if v_pay.kind <> 'avulso' and v_pay.event_id is not null then v_ev := v_pay.event_id;  -- evento escolhido no pagamento
      elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;
    end if;
  end if;
  if v_ev is null and v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
  if v_ev is not null and (v_key is distinct from 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then
    select coalesce(sum(greatest((x->>'s')::numeric, 0)), 0) into v_base from jsonb_array_elements(p_lines) x;
    if v_base > 0 then v_lines := public._acct_event_jsonb(p_funder, v_ev, v_base, case when v_pref = 'pay' then v_pay.account_id else null end); end if;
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

-- restaura as RPCs de eventos de produção (ref-producao-eventos.md)
create or replace function public.partner_acct_event_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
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
create or replace function public.partner_acct_events() returns jsonb language plpgsql security definer set search_path to '' as $f$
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
create or replace function public.partner_acct_event_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $f$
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

drop trigger if exists series_acct_guard on public.debenture_series;
drop trigger if exists event_lines_apropriacao on public.acct_event_lines;
drop function if exists public.partner_series_acct_get(uuid);
drop function if exists public.partner_series_acct_save(uuid, jsonb);
drop function if exists public.partner_series_acct_point_add(uuid, date);
drop function if exists public.partner_series_acct_point_remove(uuid, date);
drop function if exists public.partner_series_acct_list();
drop function if exists public._acct_series_sync(uuid, uuid);
drop function if exists public._acct_post_val(uuid, uuid, date, date, uuid);
drop function if exists public._acct_post(uuid, date, text, text, jsonb, uuid, uuid);
drop function if exists public._series_points(uuid, text, date, date, date);
drop function if exists public._period_fits(text, date, date);
drop function if exists public._period_min_days(text);
drop function if exists public._trg_series_acct_guard();
drop function if exists public._trg_event_lines_apropriacao();
drop table if exists public.debenture_series_acct_points;
drop index if exists public.debenture_series_integ_event_idx;
drop index if exists public.debenture_series_val_event_idx;
alter table public.debenture_series drop constraint if exists debenture_series_valuation_freq_check;
alter table public.debenture_series drop column if exists integralization_event_id;
alter table public.debenture_series drop column if exists valuation_event_id;
alter table public.debenture_series drop column if exists valuation_freq;
delete from public.acct_events where kind = 'apropriacao';
alter table public.acct_events drop constraint if exists acct_events_kind_check;
alter table public.acct_events add constraint acct_events_kind_check check (kind in ('pagamento', 'recebimento'));

-- Refaz a contabilidade derivada dos fundos que têm séries (volta aos lançamentos mensais `val:<série>:AAAA-MM` e remove os de outras periodicidades).
select public._acct_sync(f.id) from public.funders f where exists (select 1 from public.debenture_series s where s.funder_id = f.id);

commit;
