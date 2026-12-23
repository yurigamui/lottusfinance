-- Reconhecimento periódico dos juros das operações (nota comercial / CCB), configurável por operação.
-- operations.interest_recognition: null = só no recebimento (padrão); 'daily', 'monthly', 'quarterly', 'semiannual', 'annual'.
-- Lançamentos: 'aprj:<op>:<AAAAMMDD>' (D Juros a receber / C Juros Recebidos) e, no recebimento de cada parcela,
-- 'aprb:<cobrança>' (D Juros Recebidos / C Juros a receber) para o juros recebido não ser contado duas vezes.
alter table public.operations add column if not exists interest_recognition text;
alter table public.operations drop constraint if exists operations_interest_recognition_chk;
alter table public.operations add constraint operations_interest_recognition_chk check (interest_recognition is null or interest_recognition in ('daily', 'monthly', 'quarterly', 'semiannual', 'annual'));

create or replace function public._acct_juros_receber(f uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_code text;
begin
  select id into v from public.acct_accounts where funder_id = f and system_key = 'juros_receber';
  if v is not null then return v; end if;
  v_code := '1.1.09.' || lpad((select coalesce(max(substring(code from '[0-9]+$')::int), 0) + 1 from public.acct_accounts where funder_id = f and code ~ '^1\.1\.09\.[0-9]+$')::text, 3, '0');
  insert into public.acct_accounts (funder_id, code, kind, name, nature, system_key, active) values (f, v_code, 'analitica', 'Juros a receber das operações', 'D', 'juros_receber', true) returning id into v;
  return v;
end $$;

create or replace function public._acct_post_op_interest(f uuid, v_start date, v_today date) returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_src text; a_jr uuid;
begin
  if not exists (select 1 from public.operations o where o.funder_id = f and o.interest_recognition is not null and o.status::text in ('paid', 'settled')) then return; end if;
  a_jr := public._acct_juros_receber(f);
  -- apropriação nos pontos da periodicidade (e nas datas de recebimento das parcelas)
  for r in
    with ops as (select o.id op, c.legal_name, o.instrument::text ins, o.interest_recognition md, coalesce(o.juros_periodicos, false) per,
                        coalesce(o.start_date, o.paid_at::date, o.created_at::date) d0, coalesce(o.paid_at, o.approved_at, o.created_at)::date dp
                   from public.operations o join public.companies c on c.id = o.company_id
                  where o.funder_id = f and o.status::text in ('paid', 'settled') and not o.funding_cc and o.interest_recognition is not null and o.instrument::text in ('nota_comercial', 'ccb')),
         it as (select ops.op, ops.d0, ops.dp, oi.installment_id inst, oi.discount disc,
                       ops.d0 + case when ops.per then coalesce(lag(oi.days) over (partition by ops.op order by oi.days), 0) else 0 end ws, ops.d0 + oi.days we
                  from ops join public.operation_items oi on oi.operation_id = ops.op where oi.days > 0 and coalesce(oi.discount, 0) > 0),
         pay as (select it.*, (select min((rc.paid_at at time zone 'America/Sao_Paulo')::date) from public.receivable_charges rc where rc.operation_id = it.op and rc.installment_id = it.inst and rc.status = 'paid' and rc.paid_at is not null) pd from it),
         pts as (select p.op, g::date d from ops p, generate_series(greatest(p.dp, v_start), v_today, interval '1 day') g
                  where case p.md when 'daily' then true
                                  when 'monthly' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date
                                  when 'quarterly' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) in (3, 6, 9, 12)
                                  when 'semiannual' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) in (6, 12)
                                  when 'annual' then g::date = (date_trunc('month', g) + interval '1 month - 1 day')::date and extract(month from g) = 12 end
                 union select py.op, py.pd from pay py where py.pd between greatest(py.dp, v_start) and v_today),
         cum as (select pt.op, pt.d, round(sum(py.disc * least(1, greatest(0, (least(pt.d, coalesce(py.pd, pt.d)) - py.ws)::numeric / (py.we - py.ws)))), 2) c from pts pt join pay py on py.op = pt.op group by 1, 2)
    select cu.op, o.legal_name, o.ins, cu.d, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.d), 0) delta from cum cu join ops o on o.op = cu.op
  loop
    continue when r.delta < 0.01;
    v_src := 'aprj:' || r.op || ':' || to_char(r.d, 'YYYYMMDD'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Apropriação de juros ' || to_char(r.d, 'DD/MM/YYYY') || ' · ' || r.legal_name, v_src,
      jsonb_build_array(jsonb_build_object('a', a_jr, 's', r.delta), jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', -r.delta)));
  end loop;
  -- no recebimento: passa o juros já apropriado de "Juros a receber" para o recebido (a receita não é contada duas vezes)
  for r in
    with ops as (select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.juros_periodicos, false) per,
                        coalesce(o.start_date, o.paid_at::date, o.created_at::date) d0, coalesce(o.paid_at, o.approved_at, o.created_at)::date dp
                   from public.operations o join public.companies c on c.id = o.company_id
                  where o.funder_id = f and o.status::text in ('paid', 'settled') and not o.funding_cc and o.interest_recognition is not null and o.instrument::text in ('nota_comercial', 'ccb')),
         it as (select ops.op, ops.legal_name, ops.ins, ops.dp, oi.installment_id inst, oi.amount face, oi.discount disc,
                       ops.d0 + case when ops.per then coalesce(lag(oi.days) over (partition by ops.op order by oi.days), 0) else 0 end ws, ops.d0 + oi.days we
                  from ops join public.operation_items oi on oi.operation_id = ops.op where oi.days > 0 and coalesce(oi.discount, 0) > 0)
    select rc.id cid, it.legal_name, it.ins, (rc.paid_at at time zone 'America/Sao_Paulo')::date d,
           least(round(it.disc * least(1, greatest(0, (((rc.paid_at at time zone 'America/Sao_Paulo')::date - it.ws)::numeric / (it.we - it.ws)))), 2),
                 round(coalesce(rc.paid_amount, it.face) - least(it.face - it.disc, coalesce(rc.paid_amount, it.face)), 2)) amt
      from it join public.receivable_charges rc on rc.operation_id = it.op and rc.installment_id = it.inst and rc.status = 'paid' and rc.paid_at is not null
     where (rc.paid_at at time zone 'America/Sao_Paulo')::date >= greatest(it.dp, v_start)
  loop
    continue when r.amt < 0.01;
    v_src := 'aprb:' || r.cid; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Juros apropriados recebidos · ' || r.legal_name, v_src,
      jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', r.amt), jsonb_build_object('a', a_jr, 's', -r.amt)));
  end loop;
end $$;
revoke all on function public._acct_juros_receber(uuid), public._acct_post_op_interest(uuid, date, date) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public._acct_sync(uuid)'::regprocedure) into d;
  n := replace(d, $q$  perform public._acct_post_val(f, null, v_start, v_today, v_bankid);$q$, $q$  perform public._acct_post_op_interest(f, v_start, v_today);
  perform public._acct_post_val(f, null, v_start, v_today, v_bankid);$q$);
  if n = d then raise exception 'patch _acct_sync nao aplicou'; end if;
  execute n;
end $$;

create or replace function public.partner_op_interest_set(p_op uuid, p_mode text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); o public.operations; v_mode text := nullif(trim(coalesce(p_mode, '')), '');
begin
  if v_mode is not null and v_mode not in ('daily', 'monthly', 'quarterly', 'semiannual', 'annual') then raise exception 'invalid'; end if;
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.instrument::text not in ('nota_comercial', 'ccb') then raise exception 'invalid'; end if;
  update public.operations set interest_recognition = v_mode where id = p_op;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_interest_set', jsonb_build_object('operation_id', p_op, 'mode', v_mode));
  perform public._acct_sync(m.funder_id);
  return jsonb_build_object('ok', true, 'mode', v_mode);
end $$;

create or replace function public.partner_op_interest(p_op uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id and instrument::text in ('nota_comercial', 'ccb');
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('mode', o.interest_recognition, 'cc', o.funding_cc, 'status', o.status::text,
    'recognized', coalesce((select sum(l.debit) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id where e.funder_id = m.funder_id and e.source like 'aprj:' || p_op || ':%'), 0),
    'reclassified', coalesce((select sum(l.credit) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.receivable_charges rc on e.source = 'aprb:' || rc.id where e.funder_id = m.funder_id and rc.operation_id = p_op and l.credit > 0), 0));
end $$;
revoke all on function public.partner_op_interest_set(uuid, text), public.partner_op_interest(uuid) from public, anon;
grant execute on function public.partner_op_interest_set(uuid, text), public.partner_op_interest(uuid) to authenticated;
