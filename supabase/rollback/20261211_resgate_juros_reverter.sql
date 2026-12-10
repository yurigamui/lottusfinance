-- Reverte 20261211100000_partners_resgate_juros.sql: funções voltam ao corpo de produção lido em 09/12/2026 e os objetos novos são removidos.
-- RECUSA reverter se existir pagamento de juros gravado (dado financeiro): nesse caso decidir com o Yuri (exportar e excluir pelo sistema) antes.
-- Rodar dentro de uma transação (begin; ...; commit;). Os rótulos de juros somem das listas; a contabilidade volta ao que era na próxima abertura da Contabilidade.
begin;
lock table public.debenture_redemptions, public.debenture_subscriptions in share row exclusive mode;
do $$ begin
  if exists (select 1 from public.debenture_redemptions where kind = 'juros') then
    raise exception 'rollback_bloqueado: existem pagamentos de juros gravados (debenture_redemptions.kind = juros)';
  end if;
end $$;

-- public._acct_alloc(uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._acct_alloc(p_funder uuid)
 RETURNS TABLE(red_id uuid, sub_id uuid, qty numeric, red_date date, val numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with lots as (
    select b.id sub_id, b.series_id, b.investor_id, b.quantity q, b.unit_price up, coalesce(b.pay_date, b.created_at::date) d,
           sum(b.quantity) over (partition by b.series_id, b.investor_id order by coalesce(b.pay_date, b.created_at::date), b.created_at, b.id) cum
      from public.debenture_subscriptions b where b.funder_id = p_funder and b.status = 'paid'),
  reds as (
    select x.id red_id, x.series_id, x.investor_id, x.quantity q, x.pay_date,
           sum(x.quantity) over (partition by x.series_id, x.investor_id order by x.pay_date, x.created_at, x.id) cum
      from public.debenture_redemptions x where x.funder_id = p_funder and x.status = 'paid' and x.pay_date is not null)
  select r.red_id, l.sub_id, o.q, r.pay_date,
         round(o.q * coalesce(public._lot_pu(l.series_id, l.d, l.up, r.pay_date), l.up), 2)
    from reds r join lots l on l.series_id = r.series_id and l.investor_id = r.investor_id,
         lateral (select least(l.cum, r.cum) - greatest(l.cum - l.q, r.cum - r.q) q) o
   where o.q > 0;
$function$;

-- public._acct_post_val(uuid,uuid,date,date,uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._acct_post_val(p_funder uuid, p_series uuid, p_start date, p_today date, p_bank uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
 SET work_mem TO '64MB'
AS $function$
declare r record; v_rule boolean;
begin
  drop table if exists pg_temp._vp;
  create temp table _vp on commit drop as
  with lots as (select b.id, b.series_id, b.quantity q, b.unit_price up, b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b
                 where b.funder_id = p_funder and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= p_today and (p_series is null or b.series_id = p_series)),
  ser as (select s.id, case when s.kind = 'debenture' then s.valuation_freq else 'monthly' end fq, s.maturity,
                 (select ev.id from public.acct_events ev where ev.id = s.valuation_event_id and ev.active and ev.kind = 'apropriacao' and s.kind = 'debenture') vev
            from public.debenture_series s where s.id in (select l.series_id from lots l)),
  sched as materialized (select s.id sid, p.e from ser s,
                 lateral (select (select min(l.d) from lots l where l.series_id = s.id) mind, case when s.fq = 'daily' then least(p_today - 1, coalesce(s.maturity, p_today - 1)) else p_today end pto) w,
                 lateral public._series_points(s.id, s.fq, case when s.fq = 'daily' then greatest(w.mind, w.pto - 1094) else w.mind end, w.pto, s.maturity) p(e)),
  pts as (select l.*, sc.e from lots l join sched sc on sc.sid = l.series_id and sc.e >= l.d),
  acc as (select p.id, p.e, sum(al.qty) q, sum(al.val) v from pts p join pg_temp._al al on al.sub_id = p.id and al.red_date <= p.e group by p.id, p.e),
  cc as (select p.id, p.series_id, p.e, round(greatest(p.q - coalesce(a.q, 0), 0) * coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up), 2) - p.amount + coalesce(a.v, 0) c
           from pts p left join acc a on a.id = p.id and a.e = p.e),
  ag as (select q.series_id sid, q.e, 'monthly'::text fq, sr.vev, sum(q.x) xs, sum(q.c) cs
           from (select cc.id, cc.series_id, cc.e, cc.c, cc.c - coalesce(lag(cc.c) over (partition by cc.id order by cc.e), 0) x from cc
                  where cc.series_id in (select id from ser where fq = 'monthly')) q
           join ser sr on sr.id = q.series_id
          group by q.series_id, q.e, sr.vev
         union all
         select cc.series_id, cc.e, sr.fq, sr.vev, null::numeric, sum(cc.c)
           from cc join ser sr on sr.id = cc.series_id and sr.fq <> 'monthly'
          group by cc.series_id, cc.e, sr.fq, sr.vev),
  sa as (select z.sid, a.deb, a.val from (select l.series_id sid, (array_agg(l.id order by l.id))[1] lot from lots l group by l.series_id) z cross join lateral public._acct_sub(p_funder, z.lot) a)
  select y.sid, y.e, y.fq, y.vev, round(y.x, 2) x, sa.deb, sa.val,
         'val:' || y.sid || ':' || case when y.fq = 'monthly' then to_char(y.e, 'YYYY-MM') else to_char(y.e, 'YYYY-MM-DD') end src,
         'Valorização de debêntures · ' || case when y.fq = 'monthly' then to_char(y.e, 'YYYY-MM') else to_char(y.e, 'DD/MM/YYYY') end hist
    from (select ag.sid, ag.e, ag.fq, ag.vev, case when ag.fq = 'monthly' then ag.xs else round(ag.cs, 2) - coalesce(lag(round(ag.cs, 2)) over (partition by ag.sid order by ag.e), 0) end x from ag) y
    join sa on sa.sid is not distinct from y.sid
   where round(y.x, 2) <> 0 and y.e >= p_start;
  insert into pg_temp._valid (src) select src from pg_temp._vp on conflict do nothing;
  select exists (select 1 from public.acct_rules rr join public.acct_events ev on ev.id = rr.event_id and ev.active where rr.funder_id = p_funder and rr.scope = 'lottus' and rr.tx_type = 'valorizacao') into v_rule;
  if not v_rule then
    create index on pg_temp._vp (src); analyze pg_temp._vp;
    delete from pg_temp._vp v where v.vev is null and exists (select 1 from public.acct_entries e
     where e.funder_id = p_funder and e.source = v.src and e.entry_date = v.e and e.history = v.hist and e.event_id is null
       and e.sig = (select string_agg(q.a || ':' || q.s, ',' order by q.a, q.s) from (values (v.val::text, to_char(v.x, 'FM999999999990.00')), (v.deb::text, to_char(-v.x, 'FM999999999990.00'))) q(a, s)));
  end if;
  for r in select * from pg_temp._vp order by e, src loop
    perform public._acct_post(p_funder, r.e, r.hist, r.src, jsonb_build_array(jsonb_build_object('a', r.val, 's', r.x), jsonb_build_object('a', r.deb, 's', -r.x)), r.vev, p_bank);
  end loop;
end $function$;

-- public._acct_sync(uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._acct_sync(p_funder uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_src text; n int := 0; x record; v_lines jsonb; v_sum numeric; v_bankid uuid;
  a_bank uuid; a_dc uuid; a_rend uuid; a_deb uuid; a_ir uuid; a_iof uuid; a_com uuid; a_forn uuid; a_resg uuid; d_com uuid; d_esc uuid; d_rend uuid; d_div uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('acct_sync:' || f::text, 0));
  perform public._acct_seed(f); perform public._acct_seed_tipos(f);
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  a_bank := public._acct_key(f, 'banco_default'); a_dc := public._acct_key(f, 'dc_vencer'); a_rend := public._acct_key(f, 'rend_apropriar'); a_deb := public._acct_key(f, 'deb_pagar');
  a_ir := public._acct_key(f, 'ir_retido'); a_iof := public._acct_key(f, 'iof_retido'); a_com := public._acct_key(f, 'comissoes_pagar'); a_forn := public._acct_key(f, 'fornecedores'); a_resg := public._acct_key(f, 'resgates_pagar');
  d_com := public._acct_key(f, 'desp_comissao'); d_esc := public._acct_key(f, 'desp_escrit'); d_rend := public._acct_key(f, 'desp_rend_deb'); d_div := public._acct_key(f, 'desp_diversa');
  select id, public._acct_bank(f, id) into v_bankid, a_bank from public.funder_bank_accounts where funder_id = f order by created_at limit 1;
  a_bank := coalesce(a_bank, public._acct_key(f, 'banco_default'));

  drop table if exists pg_temp._al;
  create temp table _al on commit drop as select * from public._acct_alloc(f);
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;

  for r in select b.id, b.amount, b.commission_amount, coalesce(b.pay_date, b.created_at::date) d, i.legal_name,
                   (select ds.integralization_event_id from public.debenture_series ds join public.acct_events ev on ev.id = ds.integralization_event_id and ev.active and ev.kind = 'recebimento' and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) where ds.id = b.series_id and ds.kind = 'debenture') iev
              from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id
            where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) >= v_start loop
    select s.deb into x from public._acct_sub(f, r.id) s;
    v_src := 'sub:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Integralização de debêntures · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)), r.iev, v_bankid);
    if coalesce(r.commission_amount, 0) > 0 then
      v_src := 'comsub:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Comissão de originação · integralização', v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
  end loop;

  perform public._acct_post_val(f, null, v_start, v_today, v_bankid);

  for r in select x2.id, x2.cost, x2.gain, x2.gross, x2.iof, x2.ir, x2.pay_date d, i.legal_name from public.debenture_redemptions x2 join public.funder_parties i on i.id = x2.investor_id
            where x2.funder_id = f and x2.status = 'paid' and x2.pay_date >= v_start loop
    v_src := 'red:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    select coalesce(jsonb_agg(jsonb_build_object('a', (select s.deb from public._acct_sub(f, al.sub_id) s), 's', al.val)), '[]'::jsonb), coalesce(sum(al.val), 0) into v_lines, v_sum
      from pg_temp._al al where al.red_id = r.id and al.val <> 0;
    if jsonb_array_length(v_lines) = 0 then
      v_lines := jsonb_build_array(jsonb_build_object('a', a_deb, 's', r.cost)); v_sum := r.cost;
    end if;
    perform public._acct_post(f, r.d, 'Resgate de debêntures · ' || r.legal_name, v_src, v_lines || (select coalesce(jsonb_agg(jsonb_build_object('a', q.va, 's', q.dd) order by q.rn), jsonb_build_array(jsonb_build_object('a', d_rend, 's', r.gross - v_sum))) from (select z.va, z.rn, round(r.gross * z.cv / nullif(v_sum, 0) - z.cv, 2) - coalesce(round(r.gross * lag(z.cv) over (order by z.rn) / nullif(v_sum, 0) - lag(z.cv) over (order by z.rn), 2), 0) dd from (select s2.va, row_number() over (order by s2.va) rn, sum(s2.sv) over (order by s2.va) cv from (select (select s.val from public._acct_sub(f, al.sub_id) s) va, sum(al.val) sv from pg_temp._al al where al.red_id = r.id and al.val <> 0 group by 1) s2) z) q where q.dd is not null) || jsonb_build_array(
      jsonb_build_object('a', a_ir, 's', -r.ir), jsonb_build_object('a', a_iof, 's', -r.iof), jsonb_build_object('a', a_resg, 's', -(r.gross - r.ir - r.iof))));
  end loop;

  for r in select o.id, o.gross_amount, o.net_amount, coalesce(o.paid_at, o.approved_at, o.created_at)::date d, c.legal_name
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start loop
    v_src := 'op:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', r.gross_amount), jsonb_build_object('a', a_bank, 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', -(r.gross_amount - r.net_amount))));
  end loop;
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
    if r.kind = 'avulso' and r.event_id is not null then
      perform public._acct_post(f, r.d, coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, ''), v_src, public._acct_event_jsonb(f, r.event_id, r.amount, r.account_id));
    else
      perform public._acct_post(f, r.d, case when r.kind = 'avulso' then coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, '') else 'Pagamento · ' || coalesce(r.who, r.kind) end, v_src, jsonb_build_array(
        jsonb_build_object('a', case r.kind when 'avulso' then coalesce(r.expense_account_id, case when r.direction = 'in' then public._acct_key(f, 'a_classificar') else d_div end) when 'resgate' then a_resg when 'escrituracao' then a_forn else a_com end, 's', case when r.direction = 'in' then -r.amount else r.amount end),
        jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', case when r.direction = 'in' then r.amount else -r.amount end)));
    end if;
  end loop;

  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;

-- public._position_qty(uuid,uuid,date,uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._position_qty(p_series uuid, p_investor uuid, p_asof date DEFAULT NULL::date, p_exclude uuid DEFAULT NULL::uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select sum(quantity) from public.debenture_subscriptions where series_id = p_series and investor_id = p_investor and status = 'paid' and (p_asof is null or pay_date <= p_asof)), 0)
       - coalesce((select sum(quantity) from public.debenture_redemptions where series_id = p_series and investor_id = p_investor and id is distinct from p_exclude
            and ((p_asof is null and status in ('pending','paid')) or (p_asof is not null and status = 'paid' and pay_date <= p_asof))), 0);
$function$;

-- public._position_value(uuid,uuid,date): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._position_value(p_series uuid, p_investor uuid, p_asof date DEFAULT NULL::date)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_asof date := coalesce(p_asof, public._today_br()); red numeric; cum numeric := 0; rem numeric; v numeric := 0; lot record;
begin
  select coalesce(sum(quantity), 0) into red from public.debenture_redemptions
   where series_id = p_series and investor_id = p_investor and ((p_asof is null and status in ('pending','paid')) or (p_asof is not null and status = 'paid' and pay_date <= p_asof));
  for lot in select coalesce(pay_date, created_at::date) as d, quantity as q, unit_price as up from public.debenture_subscriptions
              where series_id = p_series and investor_id = p_investor and status = 'paid' and (p_asof is null or pay_date <= p_asof)
              order by coalesce(pay_date, created_at::date), created_at loop
    cum := cum + lot.q; rem := least(lot.q, greatest(0, cum - red));
    if rem > 0 then v := v + rem * public._lot_pu(p_series, lot.d, lot.up, v_asof); end if;
  end loop;
  return v;
end $function$;

-- public._positions(uuid,uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._positions(p_funder uuid, p_investor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(x order by x->>'investor', x->>'series'), '[]'::jsonb) from (
    select jsonb_build_object('investor_id', i.id, 'investor', i.legal_name, 'document', i.cnpj, 'email', i.email, 'series_id', s.id, 'series', s.emission || ' · ' || s.series, 'quantity', q.qty,
        'pu', round(q.val / q.qty, 12), 'value', round(q.val, 2),
        'invested', q.cost, 'gain', round(q.val, 2) - q.cost, 'indexer', s.indexer, 'rate', s.rate, 'maturity', s.maturity) x
    from public.funder_parties i join public.debenture_series s on s.funder_id = i.funder_id
    cross join lateral (select public._position_qty(s.id, i.id) qty, public._position_value(s.id, i.id) val,
        coalesce((select sum(amount) from public.debenture_subscriptions where series_id = s.id and investor_id = i.id and status = 'paid'), 0)
        - coalesce((select sum(cost) from public.debenture_redemptions where series_id = s.id and investor_id = i.id and status in ('pending','paid')), 0) cost) q
    where i.funder_id = p_funder and i.kind = 'investidor' and (p_investor is null or i.id = p_investor) and q.qty > 0) t;
$function$;

-- public._redemption_calc(uuid,uuid,numeric,date,uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._redemption_calc(p_series uuid, p_investor uuid, p_qty numeric, p_date date, p_exclude uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.debenture_series; pu numeric; need numeric := p_qty; lot record; cum numeric := 0; red numeric; take numeric;
  v_cost numeric := 0; v_gross numeric := 0; v_gain numeric := 0; v_iof numeric := 0; v_ir numeric := 0; det jsonb := '[]'::jsonb;
  days int; g numeric; c numeric; i numeric; r numeric; ir_rate numeric; iof_rate numeric;
  iof_tab numeric[] := array[96,93,90,86,83,80,76,73,70,66,63,60,56,53,50,46,43,40,36,33,30,26,23,20,16,13,10,6,3];
  v_exempt boolean := false;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'invalid_input'; end if;
  select * into s from public.debenture_series where id = p_series;
  if not found then raise exception 'not_found'; end if;
  if not s.early_redemption and (s.maturity is null or s.maturity > p_date) then raise exception 'not_redeemable'; end if;
  select coalesce(sum(quantity), 0) into red from public.debenture_redemptions where series_id = p_series and investor_id = p_investor and status in ('pending','paid') and id is distinct from p_exclude;
  v_exempt := s.tax_exempt and exists (select 1 from public.funder_parties where id = p_investor and length(cnpj) = 11);
  for lot in select coalesce(pay_date, created_at::date) as lot_date, quantity as q, unit_price as up from public.debenture_subscriptions
      where series_id = p_series and investor_id = p_investor and status = 'paid' order by coalesce(pay_date, created_at::date), created_at loop
    cum := cum + lot.q;
    take := least(least(lot.q, greatest(0, cum - red)), need);
    if take <= 0 then continue; end if;
    need := need - take;
    days := greatest(0, p_date - lot.lot_date);
    c := take * lot.up; g := take * public._lot_pu(p_series, lot.lot_date, lot.up, p_date); i := greatest(g - c, 0);
    iof_rate := case when v_exempt or days >= 30 or days < 1 then 0 else iof_tab[days] / 100 end;
    ir_rate := case when v_exempt then 0 when days <= 180 then 0.225 when days <= 360 then 0.20 when days <= 720 then 0.175 else 0.15 end;
    r := round(i * iof_rate, 2);
    v_cost := v_cost + c; v_gross := v_gross + g; v_gain := v_gain + (g - c); v_iof := v_iof + r; v_ir := v_ir + round((i - r) * ir_rate, 2);
    det := det || jsonb_build_object('date', lot.lot_date, 'quantity', take, 'days', days, 'ir_rate', ir_rate, 'iof_rate', iof_rate);
    exit when need = 0;
  end loop;
  if need > 0 then raise exception 'insufficient_position'; end if;
  pu := round(v_gross / p_qty, 12);
  return jsonb_build_object('quantity', p_qty, 'pu', pu, 'gross', round(v_gross, 2), 'cost', round(v_cost, 2), 'gain', round(v_gain, 2), 'iof', v_iof, 'ir', v_ir,
    'net', round(v_gross, 2) - v_iof - v_ir, 'detail', det, 'date', p_date);
end $function$;

-- public._acct_src_party(uuid,text): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._acct_src_party(p_funder uuid, p_src text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case split_part(p_src, ':', 1)
    when 'sub' then (select jsonb_build_object('name', i.legal_name, 'doc', i.cnpj) from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id where b.id = nullif(split_part(p_src, ':', 2), '')::uuid and b.funder_id = p_funder)
    when 'red' then (select jsonb_build_object('name', i.legal_name, 'doc', i.cnpj) from public.debenture_redemptions r join public.funder_parties i on i.id = r.investor_id where r.id = nullif(split_part(p_src, ':', 2), '')::uuid and r.funder_id = p_funder)
    when 'op' then (select jsonb_build_object('name', c.legal_name, 'doc', c.cnpj) from public.operations o join public.companies c on c.id = o.company_id where o.id = nullif(split_part(p_src, ':', 2), '')::uuid and o.funder_id = p_funder)
    when 'pay' then (select jsonb_build_object('name', p.who, 'doc', p.doc) from public.fund_payments p where p.id = nullif(split_part(p_src, ':', 2), '')::uuid and p.funder_id = p_funder)
  end;
$function$;

-- public.partner_acct_entry_list(integer): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_acct_entry_list(p_limit integer DEFAULT 1000)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(q.j order by q.d desc, q.k) from (
    select e.entry_date d, e.id::text k, jsonb_build_object(
        'key', 'e:' || e.id, 'date', e.entry_date,
        'kind', case split_part(coalesce(e.source, 'manual:'), ':', 1) when 'pay' then 'Pagamento' when 'op' then 'Operação' when 'sub' then 'Integralização' when 'red' then 'Resgate' when 'val' then 'Valorização'
                  when 'comop' then 'Comissão' when 'comsub' then 'Comissão' when 'escr' then 'Escrituração' else 'Lançamento' end,
        'description', e.history, 'amount', coalesce(l.deb, 0), 'event_id', e.event_id, 'event', ev.name,
        'parties', case when pt.pj is null then '[]'::jsonb else jsonb_build_array(pt.pj) end, 'lines', coalesce(l.lines, '[]'::jsonb)) j
      from public.acct_entries e
      left join public.acct_events ev on ev.id = e.event_id
      left join lateral (select public._acct_src_party(m.funder_id, coalesce(e.source, '')) pj) pt on true
      left join lateral (select sum(x.debit) deb, jsonb_agg(jsonb_build_object('account_id', a.id, 'code', a.code, 'name', a.name, 'debit', x.debit, 'credit', x.credit) order by x.id) lines
                           from public.acct_lines x join public.acct_accounts a on a.id = x.account_id where x.entry_id = e.id) l on true
     where e.funder_id = m.funder_id
     order by e.entry_date desc, e.id limit greatest(least(coalesce(p_limit, 1000), 5000), 1)) q), '[]'::jsonb);
end $function$;

-- public._treasury_items(uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public._treasury_items(p_funder uuid)
 RETURNS TABLE(kind text, ref_id uuid, op_id uuid, label text, who text, doc text, pix_key text, bank jsonb, amount numeric, ref_date date, state text, error text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with f as (select coalesce(treasury_since, now()) as since from public.funders where id = p_funder)
  -- pagamento ao cedente (acompanha a operação; a ação continua na tela da operação)
  select 'operacao', o.id, o.id, 'Operação · ' || case o.instrument when 'nota_comercial' then 'Nota comercial' when 'ccb' then 'CCB' else 'Cessão de duplicatas' end,
         c.legal_name, c.cnpj, c.cnpj,
         (select jsonb_build_object('bank_code', b.bank_code, 'bank_name', b.bank_name, 'branch', b.branch, 'account_number', b.account_number, 'account_digit', b.account_digit, 'account_type', b.account_type) from public.bank_accounts b where b.id = o.bank_account_id),
         o.net_amount, coalesce(o.paid_at, o.approved_at, o.created_at)::date,
         case when o.status::text in ('paid','settled') or p.status = 'done' then 'paid' when p.status = 'processing' then 'processing' when p.status = 'failed' then 'failed' else 'pending' end, p.error
    from public.operations o join public.companies c on c.id = o.company_id left join public.operation_payouts p on p.operation_id = o.id, f
   where o.funder_id = p_funder and (o.status::text = 'approved' or (o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at) >= f.since))
  union all
  select 'comissao_operacao', o.id, o.id, 'Comissão · operação', r.name, r.document, r.pix_key, r.bank, o.commission_amount, coalesce(o.approved_at, o.created_at)::date, 'pending', null
    from public.operations o join public.funder_originators r on r.id = o.originator_id, f
   where o.funder_id = p_funder and o.commission_amount > 0 and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at) >= f.since
  union all
  select 'comissao_integralizacao', b.id, null, 'Comissão · integralização', r.name, r.document, r.pix_key, r.bank, b.commission_amount, coalesce(b.pay_date, b.created_at::date), 'pending', null
    from public.debenture_subscriptions b join public.funder_originators r on r.id = b.originator_id, f
   where b.funder_id = p_funder and b.status = 'paid' and b.commission_amount > 0 and coalesce(b.pay_date::timestamptz, b.created_at) >= f.since
  union all
  select 'resgate', x.id, null, 'Resgate · ' || s.emission || ' · ' || s.series, i.legal_name, i.cnpj, null, i.bank, x.net, coalesce(x.pay_date, x.created_at::date), 'pending', null
    from public.debenture_redemptions x join public.funder_parties i on i.id = x.investor_id join public.debenture_series s on s.id = x.series_id, f
   where x.funder_id = p_funder and x.status = 'paid' and x.net > 0 and x.created_at >= f.since
  union all
  select 'escrituracao', o.id, o.id, 'Escrituração · ' || case o.instrument when 'ccb' then 'CCB' else 'Nota comercial' end, e.legal_name, e.cnpj, null, e.bank, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date, 'pending', null
    from public.operations o join public.funder_parties e on e.id = o.escriturador_id, f
   where o.funder_id = p_funder and o.escrituracao_amount > 0 and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at) >= f.since;
$function$;

-- public.partner_redemption_create(jsonb): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_redemption_create(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); c jsonb; v_id uuid; v_date date := coalesce(nullif(p->>'date','')::date, public._today_br());
begin
  if not exists (select 1 from public.debenture_series where id = (p->>'series_id')::uuid and funder_id = m.funder_id) or not exists (select 1 from public.funder_parties where id = (p->>'investor_id')::uuid and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  c := public._redemption_calc((p->>'series_id')::uuid, (p->>'investor_id')::uuid, (p->>'quantity')::numeric, v_date);
  insert into public.debenture_redemptions (funder_id, series_id, investor_id, quantity, unit_price, gross, cost, gain, iof, ir, net, detail, status, pay_date, created_by)
  values (m.funder_id, (p->>'series_id')::uuid, (p->>'investor_id')::uuid, (c->>'quantity')::numeric, (c->>'pu')::numeric, (c->>'gross')::numeric, (c->>'cost')::numeric, (c->>'gain')::numeric, (c->>'iof')::numeric, (c->>'ir')::numeric, (c->>'net')::numeric, c->'detail', 'paid', v_date, auth.uid())
  returning id into v_id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'redemption_created', jsonb_build_object('redemption_id', v_id));
  return jsonb_build_object('id', v_id) || c;
end $function$;

-- public.partner_redemption_update(jsonb): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_redemption_update(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); r public.debenture_redemptions; c jsonb; v_q numeric; v_date date;
begin
  select * into r from public.debenture_redemptions where id = (p->>'id')::uuid and funder_id = m.funder_id and status in ('pending','paid') for update;
  if not found then raise exception 'invalid_status'; end if;
  v_q := coalesce(nullif(p->>'quantity','')::numeric, r.quantity); v_date := coalesce(nullif(p->>'date','')::date, r.pay_date, public._today_br());
  if v_q < 1 then raise exception 'invalid_input'; end if;
  c := public._redemption_calc(r.series_id, r.investor_id, v_q, v_date, r.id);
  update public.debenture_redemptions set quantity = (c->>'quantity')::numeric, unit_price = (c->>'pu')::numeric, gross = (c->>'gross')::numeric, cost = (c->>'cost')::numeric, gain = (c->>'gain')::numeric,
    iof = (c->>'iof')::numeric, ir = (c->>'ir')::numeric, net = (c->>'net')::numeric, detail = c->'detail', pay_date = case when r.status = 'paid' then v_date else r.pay_date end where id = r.id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'redemption_updated', jsonb_build_object('redemption_id', r.id));
  return jsonb_build_object('ok', true) || c;
end $function$;

-- public.partner_redemption_delete(uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_redemption_delete(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); r public.debenture_redemptions;
begin
  select * into r from public.debenture_redemptions where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  delete from public.fund_collection_signers where collection_id in (select id from public.fund_collections where funder_id = m.funder_id and kind = 'boletim_resgate' and ref_id = p_id);
  delete from public.fund_collections where funder_id = m.funder_id and kind = 'boletim_resgate' and ref_id = p_id;
  delete from public.debenture_redemptions where id = p_id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'redemption_deleted', jsonb_build_object('redemption_id', p_id, 'status', r.status, 'net', r.net));
  return jsonb_build_object('ok', true);
end $function$;

-- public.partner_redemptions_list(): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_redemptions_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'series', s.emission || ' · ' || s.series, 'series_id', r.series_id, 'investor_id', r.investor_id, 'investor', i.legal_name, 'document', i.cnpj, 'quantity', r.quantity, 'unit_price', r.unit_price,
      'gross', r.gross, 'cost', r.cost, 'gain', r.gain, 'iof', r.iof, 'ir', r.ir, 'net', r.net, 'detail', r.detail, 'status', r.status, 'pay_date', r.pay_date, 'created_at', r.created_at) order by r.created_at desc)
    from public.debenture_redemptions r join public.debenture_series s on s.id = r.series_id join public.funder_parties i on i.id = r.investor_id where r.funder_id = m.funder_id), '[]'::jsonb);
end $function$;

-- public.partner_subs_list(): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_subs_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'series', s.emission || ' · ' || s.series, 'series_id', s.id, 'investor_id', i.id, 'investor', i.legal_name, 'document', i.cnpj,
      'unit_price', b.unit_price, 'quantity', b.quantity, 'amount', b.amount, 'requested', b.requested_amount, 'status', b.status, 'pay_date', b.pay_date, 'created_at', b.created_at,
      'cur_pu', public._lot_pu(s.id, coalesce(b.pay_date, b.created_at::date), b.unit_price, public._today_br()),
      'originator_id', b.originator_id, 'originator', o.name, 'commission_kind', b.commission_kind, 'commission_value', b.commission_value, 'commission_amount', b.commission_amount) order by b.created_at desc)
    from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id join public.funder_parties i on i.id = b.investor_id
    left join public.funder_originators o on o.id = b.originator_id where b.funder_id = m.funder_id), '[]'::jsonb);
end $function$;

-- public.partner_position_detail(uuid,uuid): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_position_detail(p_investor uuid, p_series uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner();
begin
  if not exists (select 1 from public.funder_parties where id = p_investor and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  return jsonb_build_object('subs', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'quantity', b.quantity, 'unit_price', b.unit_price, 'amount', b.amount, 'status', b.status, 'pay_date', b.pay_date, 'created_at', b.created_at,
        'originator_id', b.originator_id, 'commission_kind', b.commission_kind, 'commission_value', b.commission_value, 'commission_amount', b.commission_amount) order by b.created_at)
      from public.debenture_subscriptions b where b.investor_id = p_investor and b.series_id = p_series and b.funder_id = m.funder_id), '[]'::jsonb),
    'redemptions', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'quantity', r.quantity, 'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at)
      from public.debenture_redemptions r where r.investor_id = p_investor and r.series_id = p_series and r.funder_id = m.funder_id), '[]'::jsonb),
    'quantity', public._position_qty(p_series, p_investor));
end $function$;

-- public.partner_fund_summary(): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_fund_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); pos jsonb := public._positions(m.funder_id);
begin
  return jsonb_build_object(
    'series_open', (select count(*) from public.debenture_series where funder_id = m.funder_id and status = 'open'),
    'pl', coalesce((select sum((x->>'value')::numeric) from jsonb_array_elements(pos) x), 0),
    'invested', coalesce((select sum((x->>'invested')::numeric) from jsonb_array_elements(pos) x), 0),
    'investors', (select count(distinct x->>'investor_id') from jsonb_array_elements(pos) x),
    'subs_pending', (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(amount), 0)) from public.debenture_subscriptions where funder_id = m.funder_id and status = 'pending'),
    'redemptions_pending', (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(net), 0)) from public.debenture_redemptions where funder_id = m.funder_id and status = 'pending'),
    'fee_open', coalesce((select sum(amount) from public.platform_fees where funder_id = m.funder_id and status = 'open'), 0));
end $function$;

-- public.partner_cashflow(date,date): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.partner_cashflow(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.funder_members := public._partner(); v_today date := public._today_br(); v_from date := coalesce(p_from, public._today_br()); v_to date := coalesce(p_to, public._today_br() + 30);
begin
  if v_to < v_from or v_to - v_from > 800 then raise exception 'invalid_input'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.due_date, x.label) from (
    -- recorrências (receitas e despesas)
    select 'recorrente'::text source, r.id::text id, d.due due_date, r.direction, r.label, r.who, r.amount::numeric amount,
           coalesce((select case p.status when 'paid' then 'paid' else 'pending' end from public.fund_recurring_runs u join public.fund_payments p on p.ref_id = u.payment_ref where u.recurring_id = r.id and u.due_date = d.due limit 1), 'planned') status, e.name event
      from public.fund_recurring r join lateral (select public._recurring_due(r.frequency, r.start_date, g) due from generate_series(0, 1200) g) d on d.due between v_from and v_to and (r.end_date is null or d.due <= r.end_date)
      left join public.acct_events e on e.id = r.event_id where r.funder_id = m.funder_id and r.active
    union all
    -- pagamentos pendentes na Tesouraria (sem recorrência); atrasados aparecem sempre
    select 'pagamento', p.id::text, coalesce(p.due_date, p.created_at::date), coalesce(p.direction, 'out'), coalesce(p.label, 'Pagamento'), coalesce(p.who, ''), p.amount, 'pending', null
      from public.fund_payments p where p.funder_id = m.funder_id and p.status = 'pending' and p.recurring_id is null and coalesce(p.due_date, p.created_at::date) <= v_to
    union all
    -- resgates de debêntures (D+)
    select 'resgate', r.id::text, r.pay_date, 'out', 'Resgate · ' || s.series, i.legal_name, r.net, r.status, null
      from public.debenture_redemptions r join public.debenture_series s on s.id = r.series_id join public.funder_parties i on i.id = r.investor_id
      where r.funder_id = m.funder_id and r.status = 'pending' and r.pay_date is not null and r.pay_date <= v_to
    union all
    -- parcelas a receber (cobrança); vencidas aparecem sempre
    select 'cobranca', oi.installment_id::text, coalesce(rc.due_date, ii.due_date), 'in', 'Parcela ' || coalesce(ii.number::text, '') || ' · ' || coalesce(iv.number, ''), coalesce(iv.recipient_name, ''), oi.amount, 'pending', null
      from public.operation_items oi join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status in ('paid', 'settled')
      join public.invoice_installments ii on ii.id = oi.installment_id left join public.receivable_charges rc on rc.installment_id = oi.installment_id
      join public.invoices iv on iv.id = ii.invoice_id
      where coalesce(rc.status, 'open') = 'open' and coalesce(rc.due_date, ii.due_date) <= v_to
  ) x), '[]'::jsonb);
end $function$;

-- public.invest_portfolio(): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.invest_portfolio()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_pos jsonb := '[]'::jsonb; a record; v jsonb;
begin
  if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if;
  for a in select ia.party_id, ia.funder_id, coalesce(f.trade_name, f.legal_name) fund from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = auth.uid() loop
    select coalesce(jsonb_agg(x || jsonb_build_object('fund', a.fund)), '[]'::jsonb) into v from jsonb_array_elements(public._positions(a.funder_id, a.party_id)) x;
    v_pos := v_pos || v;
  end loop;
  return jsonb_build_object('as_of', public._today_br(), 'positions', v_pos,
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('fund', coalesce(f.trade_name, f.legal_name), 'series', s.emission || ' · ' || s.series, 'amount', b.amount, 'quantity', b.quantity, 'unit_price', b.unit_price, 'status', b.status, 'pay_date', b.pay_date, 'created_at', b.created_at) order by b.created_at desc)
      from public.invest_accounts ia join public.debenture_subscriptions b on b.investor_id = ia.party_id join public.debenture_series s on s.id = b.series_id join public.funders f on f.id = b.funder_id where ia.user_id = auth.uid() and b.status <> 'cancelled'), '[]'::jsonb),
    'redemptions', coalesce((select jsonb_agg(jsonb_build_object('fund', coalesce(f.trade_name, f.legal_name), 'series', s.emission || ' · ' || s.series, 'quantity', r.quantity, 'gross', r.gross, 'iof', r.iof, 'ir', r.ir, 'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at desc)
      from public.invest_accounts ia join public.debenture_redemptions r on r.investor_id = ia.party_id join public.debenture_series s on s.id = r.series_id join public.funders f on f.id = r.funder_id where ia.user_id = auth.uid() and r.status <> 'cancelled'), '[]'::jsonb));
end $function$;

-- public.portal_investor_view(text): corpo de produção lido em 09/12/2026
CREATE OR REPLACE FUNCTION public.portal_investor_view(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.investor_access; i public.funder_parties; v_out jsonb;
begin
  select * into a from public.investor_access where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found then return null; end if;
  update public.investor_access set last_seen = now() where investor_id = a.investor_id;
  select * into i from public.funder_parties where id = a.investor_id;
  return jsonb_build_object(
    'fund', (select coalesce(trade_name, legal_name) from public.funders where id = a.funder_id),
    'investor', jsonb_build_object('name', i.legal_name, 'document', i.cnpj),
    'as_of', public._today_br(),
    'positions', public._positions(a.funder_id, a.investor_id),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('series', s.emission || ' · ' || s.series, 'amount', b.amount, 'quantity', b.quantity, 'unit_price', b.unit_price, 'status', b.status, 'pay_date', b.pay_date, 'created_at', b.created_at) order by b.created_at desc)
        from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id where b.investor_id = a.investor_id), '[]'::jsonb),
    'redemptions', coalesce((select jsonb_agg(jsonb_build_object('series', s.emission || ' · ' || s.series, 'quantity', r.quantity, 'gross', r.gross, 'iof', r.iof, 'ir', r.ir, 'net', r.net, 'status', r.status, 'pay_date', r.pay_date) order by r.created_at desc)
        from public.debenture_redemptions r join public.debenture_series s on s.id = r.series_id where r.investor_id = a.investor_id and r.status <> 'cancelled'), '[]'::jsonb));
end $function$;

-- boletim de resgate: remove só o trecho que a migração acrescentou (preserva qualquer outra mudança feita depois no corpo da função)
do $$
declare v_def text; v_old text := $o$ if r.kind = 'juros' then raise exception 'interest_no_boletim'; end if;$o$; v_cnt int;
begin
  v_def := pg_get_functiondef('public.partner_boletim_text(text,uuid)'::regprocedure);
  v_cnt := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_cnt <> 1 then raise exception 'rollback: trecho de boletim encontrado % vez(es) (esperado 1)', v_cnt; end if;
  execute replace(v_def, v_old, '');
end $$;
-- objetos novos (as funções acima já não os usam)
drop trigger if exists debenture_subscriptions_lot_guard on public.debenture_subscriptions;
drop trigger if exists debenture_valuations_interest_guard on public.debenture_valuations;
drop trigger if exists debenture_series_interest_guard on public.debenture_series;
drop function if exists public._val_interest_guard();
drop function if exists public._series_interest_guard();
drop trigger if exists debenture_redemptions_juros_sum on public.debenture_redemptions;
drop function if exists public.partner_interest_preview(uuid, uuid, date, numeric);
drop function if exists public.partner_interest_create(jsonb);
drop function if exists public.partner_interest_update(jsonb);
drop function if exists public.partner_position_card(uuid, uuid, date);
drop function if exists public._interest_calc(uuid, uuid, date, numeric, uuid);
drop function if exists public._interest_lots(uuid, uuid, date);
drop function if exists public._interest_series_check(uuid, date);
drop function if exists public._lot_bases(uuid);
drop function if exists public._lot_pu_of(uuid, date);
-- restaura a nulidade original de unit_price (guardada no comentário da tabela filha) antes de apagá-la
do $$ declare v_c text := obj_description('public.debenture_redemption_lots'::regclass, 'pg_class');
begin
  if v_c = 'unit_price_era_not_null=true' then alter table public.debenture_redemptions alter column unit_price set not null; end if;
end $$;
drop table if exists public.debenture_redemption_lots;
drop function if exists public._redemption_lot_guard();
drop function if exists public._interest_sum_guard();
drop function if exists public._sub_lot_guard();
drop index if exists public.debenture_redemptions_juros_dia_uq;
alter table public.debenture_redemptions drop constraint if exists debenture_redemptions_kind_shape;
alter table public.debenture_redemptions drop constraint if exists debenture_redemptions_kind_check;
alter table public.debenture_redemptions add constraint debenture_redemptions_quantity_check check (quantity > 0);   -- nome e definição originais conferidos em produção em 09/12/2026
alter table public.debenture_redemptions drop column if exists kind;
commit;
