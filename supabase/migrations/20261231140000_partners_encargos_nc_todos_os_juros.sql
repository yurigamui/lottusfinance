-- Modelo clássico de juros das operações: o direito creditório entra pelo valor total das parcelas e todos os juros previstos ficam em
-- "(-) Encargos" (rend_apropriar), apropriados contra "Juros Recebidos" na periodicidade da operação (padrão: mensal).
-- Substitui a regra de 27/12 (juros só no recebimento). Vale para toda operação paga com juros previstos nas parcelas.
-- JÁ APLICADA no banco de produção. Operações pagas por tranches também entram. Lançamentos (todos regenerados pela sincronização):
--   aprx:<op>        no pagamento: D direito creditório / C (-) Encargos, pelo total dos juros das parcelas.
--   aprj:<op>:<data> apropriação contratual: D (-) Encargos / C Juros Recebidos.
--   aprk:<op>:<data> correção pelo índice (pós-fixadas): D Juros a receber / C Juros Recebidos.
--   aprb:<cobrança>  no recebimento da parcela: baixa o restante dos encargos e o direito creditório dos juros, desfaz a receita já
--                    apropriada (o recebimento já lança a receita) e a correção apropriada.
-- Os lançamentos de recebimento existentes (rec:, recj:, bank:baixa:) não mudam: baixam o principal e lançam o juros recebido.
create or replace function public._acct_post_op_interest(f uuid, v_start date, v_today date) returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_src text; a_jr uuid; v_ln jsonb;
begin
  -- no pagamento: todos os juros previstos das parcelas vão para (-) Encargos
  for r in
    select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.paid_at, o.approved_at, o.created_at)::date dp, sum(oi.discount) tot
      from public.operations o join public.companies c on c.id = o.company_id join public.operation_items oi on oi.operation_id = o.id
     where o.funder_id = f and o.status::text in ('paid', 'settled') and not o.funding_cc and oi.days > 0 and coalesce(oi.discount, 0) > 0
       and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start
     group by 1, 2, 3, 4
  loop
    v_src := 'aprx:' || r.op; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.dp, 'Juros previstos da operação · ' || r.legal_name, v_src,
      jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', r.tot), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', -r.tot)));
  end loop;
  -- apropriação nos pontos da periodicidade e nas datas de recebimento
  for r in
    with ops as (select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.interest_recognition, 'monthly') md, coalesce(o.juros_periodicos, false) per, o.rate_kind::text rk,
                        to_jsonb(o) || '{"monthly_rate":0}'::jsonb oj, coalesce(o.start_date, o.paid_at::date, o.created_at::date) d0, coalesce(o.paid_at, o.approved_at, o.created_at)::date dp
                   from public.operations o join public.companies c on c.id = o.company_id
                  where o.funder_id = f and o.status::text in ('paid', 'settled') and not o.funding_cc
                    and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start),
         it as (select ops.op, ops.d0, ops.dp, ops.rk, ops.oj, oi.amount - oi.discount net, oi.installment_id inst, oi.discount disc,
                       ops.d0 + case when ops.per then coalesce(lag(oi.days) over (partition by ops.op order by oi.days), 0) else 0 end ws, ops.d0 + oi.days we
                  from ops join public.operation_items oi on oi.operation_id = ops.op where oi.days > 0 and coalesce(oi.discount, 0) > 0),
         pay as (select it.*, (select min((rc.paid_at at time zone 'America/Sao_Paulo')::date) from public.receivable_charges rc where rc.operation_id = it.op and rc.installment_id = it.inst and rc.status = 'paid' and rc.paid_at is not null) pd from it),
         pts as (select p.op, g::date d from ops p, generate_series(p.dp, v_today, interval '1 day') g
                  where p.op in (select op from it) and case p.md when 'daily' then true
                                  when 'monthly' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date
                                  when 'quarterly' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) in (3, 6, 9, 12)
                                  when 'semiannual' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) in (6, 12)
                                  when 'annual' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) = 12 end
                 union select py.op, py.pd from pay py where py.pd between py.dp and v_today),
         cum as (select pt.op, pt.d, round(sum(py.disc * z.fr), 2) c, round(sum((py.net + py.disc * z.fr) * (z.fi - 1)), 2) k
                   from pts pt join pay py on py.op = pt.op
                  cross join lateral (select least(1, greatest(0, (least(pt.d, coalesce(py.pd, pt.d)) - py.ws)::numeric / (py.we - py.ws))) fr,
                                             case when py.rk = 'pos' and least(pt.d, coalesce(py.pd, pt.d)) > py.ws then public._ff_factor(jsonb_populate_record(null::public.operations, py.oj), py.ws, least(pt.d, coalesce(py.pd, pt.d))) else 1 end fi) z
                  group by 1, 2)
    select cu.op, o.legal_name, o.ins, cu.d, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.d), 0) dc, cu.k - coalesce(lag(cu.k) over (partition by cu.op order by cu.d), 0) dk
      from cum cu join ops o on o.op = cu.op
  loop
    if r.dc >= 0.01 then
      v_src := 'aprj:' || r.op || ':' || to_char(r.d, 'YYYYMMDD'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Apropriação de juros ' || to_char(r.d, 'DD/MM/YYYY') || ' · ' || r.legal_name, v_src,
        jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', r.dc), jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', -r.dc)));
    end if;
    if r.dk >= 0.01 then
      a_jr := public._acct_juros_receber(f);
      v_src := 'aprk:' || r.op || ':' || to_char(r.d, 'YYYYMMDD'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Correção pelo índice ' || to_char(r.d, 'DD/MM/YYYY') || ' · ' || r.legal_name, v_src,
        jsonb_build_array(jsonb_build_object('a', a_jr, 's', r.dk), jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', -r.dk)));
    end if;
  end loop;
  -- no recebimento da parcela
  for r in
    with ops as (select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.juros_periodicos, false) per, o.rate_kind::text rk,
                        to_jsonb(o) || '{"monthly_rate":0}'::jsonb oj, coalesce(o.start_date, o.paid_at::date, o.created_at::date) d0, coalesce(o.paid_at, o.approved_at, o.created_at)::date dp
                   from public.operations o join public.companies c on c.id = o.company_id
                  where o.funder_id = f and o.status::text in ('paid', 'settled') and not o.funding_cc
                    and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start),
         it as (select ops.op, ops.legal_name, ops.ins, ops.dp, ops.rk, ops.oj, oi.amount - oi.discount net, oi.installment_id inst, oi.amount face, oi.discount disc,
                       ops.d0 + case when ops.per then coalesce(lag(oi.days) over (partition by ops.op order by oi.days), 0) else 0 end ws, ops.d0 + oi.days we
                  from ops join public.operation_items oi on oi.operation_id = ops.op where oi.days > 0 and coalesce(oi.discount, 0) > 0),
         ch as (select it.*, rc.id cid, (rc.paid_at at time zone 'America/Sao_Paulo')::date pd, coalesce(rc.paid_amount, it.face) got
                  from it join public.receivable_charges rc on rc.operation_id = it.op and rc.installment_id = it.inst and rc.status = 'paid' and rc.paid_at is not null),
         cx as (select ch.*, least(1, greatest(0, (ch.pd - ch.ws)::numeric / (ch.we - ch.ws))) fr,
                       case when ch.rk = 'pos' and ch.pd > ch.ws then public._ff_factor(jsonb_populate_record(null::public.operations, ch.oj), ch.ws, ch.pd) else 1 end fi
                  from ch where ch.pd >= v_start and ch.got - least(ch.face - ch.disc, ch.got) > 0)
    select cx.cid, cx.legal_name, cx.ins, cx.pd d, cx.disc, round(cx.disc * cx.fr, 2) ac, greatest(0, round((cx.net + cx.disc * cx.fr) * (cx.fi - 1), 2)) kk from cx
  loop
    v_ln := jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', r.ac + r.kk), jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', -r.disc));
    if round(r.disc - r.ac, 2) <> 0 then v_ln := v_ln || jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', round(r.disc - r.ac, 2))); end if;
    if r.kk >= 0.01 then v_ln := v_ln || jsonb_build_array(jsonb_build_object('a', public._acct_juros_receber(f), 's', -r.kk)); end if;
    v_src := 'aprb:' || r.cid; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Baixa dos juros previstos no recebimento · ' || r.legal_name, v_src, v_ln);
  end loop;
end $$;

create or replace function public.partner_op_interest(p_op uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id and instrument::text in ('nota_comercial', 'ccb');
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('mode', coalesce(o.interest_recognition, 'monthly'), 'cc', o.funding_cc, 'status', o.status::text,
    'recognized', coalesce((select sum(l.credit) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id where e.funder_id = m.funder_id and (e.source like 'aprj:' || p_op || ':%' or e.source like 'aprk:' || p_op || ':%') and l.credit > 0), 0),
    'received', coalesce((select sum(l.credit) from public.acct_entries e join public.receivable_charges rc on e.source = 'aprb:' || rc.id join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id
                           where e.funder_id = m.funder_id and rc.operation_id = p_op and a.system_key like 'dc_vencer%'), 0));
end $$;
