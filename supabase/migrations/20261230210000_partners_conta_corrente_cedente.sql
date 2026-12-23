-- Já aplicada em produção.
-- Nota comercial/CCB com integralização parcial ("Conta Corrente Cedente"):
--  * operations.funding_cc: o valor da nota corre juros desde o início e o fundo integraliza conforme tem caixa.
--  * Contabilidade: no início D Nota Comercial / C Conta Corrente Cedente (2.1.01.005); em cada integralização D Conta Corrente Cedente / C Banco.
--    Saldo zero na conta corrente do cedente = operação integralmente paga (a operação passa a "paga" e gera as cobranças).
--  * partner_register_payment recusa pagar uma operação em conta corrente que ainda tem saldo a integralizar (funding_incomplete).
--  * RPCs: partner_op_cc_set, partner_op_fund, partner_op_fund_undo, partner_op_fundings.
alter table public.operations add column if not exists funding_cc boolean not null default false;

create table if not exists public.operation_fundings (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null references public.funders(id),
  operation_id uuid not null references public.operations(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  funded_on date not null,
  account_id uuid,
  line_ids uuid[] not null default '{}',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists operation_fundings_op_idx on public.operation_fundings (operation_id);
alter table public.operation_fundings enable row level security;
revoke all on public.operation_fundings from anon, authenticated;

create or replace function public._acct_cc(p_funder uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; n int := 5; c text;
begin
  perform public._acct_seed(p_funder);
  select id into v from public.acct_accounts where funder_id = p_funder and system_key = 'conta_corrente_cedente';
  if v is not null then return v; end if;
  loop
    c := '2.1.01.' || lpad(n::text, 3, '0');
    exit when not exists (select 1 from public.acct_accounts where funder_id = p_funder and code = c);
    n := n + 1;
  end loop;
  insert into public.acct_accounts (funder_id, code, name, kind, nature, system_key) values (p_funder, c, 'Conta Corrente Cedente', 'analitica', 'C', 'conta_corrente_cedente') returning id into v;
  return v;
end $$;
revoke all on function public._acct_cc(uuid) from public, anon, authenticated;

create or replace function public.partner_op_fundings(p_op uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations; v_f numeric;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  select coalesce(sum(amount), 0) into v_f from public.operation_fundings where operation_id = p_op;
  return jsonb_build_object('cc', o.funding_cc, 'net', o.net_amount, 'funded', v_f, 'remaining', greatest(o.net_amount - v_f, 0),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'amount', x.amount, 'funded_on', x.funded_on, 'account_id', x.account_id, 'lines', cardinality(x.line_ids)) order by x.funded_on, x.created_at) from public.operation_fundings x where x.operation_id = p_op), '[]'::jsonb));
end $$;

create or replace function public.partner_op_cc_set(p_op uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); o public.operations;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.instrument::text not in ('nota_comercial', 'ccb') then raise exception 'invalid'; end if;
  if o.status::text <> 'approved' then raise exception 'invalid_status'; end if;
  if exists (select 1 from public.operation_tranches where operation_id = p_op and status = 'paid') then raise exception 'has_paid_tranches'; end if;
  if not p_on and exists (select 1 from public.operation_fundings where operation_id = p_op) then raise exception 'has_fundings'; end if;
  update public.operations set funding_cc = p_on where id = p_op;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_cc_set', jsonb_build_object('operation_id', p_op, 'on', p_on));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.partner_op_fund(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); o public.operations; v_amt numeric := round((p ->> 'amount')::numeric, 2);
  v_date date := coalesce(nullif(p ->> 'date', '')::date, public._today_br()); v_acc uuid := nullif(p ->> 'account_id', '')::uuid;
  v_lines uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p -> 'line_ids', '[]'::jsonb)) x), '{}');
  v_f numeric; v_done boolean := false;
begin
  select * into o from public.operations where id = (p ->> 'op_id')::uuid and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if not o.funding_cc or o.status::text <> 'approved' then raise exception 'invalid_status'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'invalid'; end if;
  if v_date > public._today_br() or v_date < coalesce(o.start_date, o.approved_at::date) then raise exception 'invalid_date'; end if;
  if v_acc is not null and not exists (select 1 from public.funder_bank_accounts where id = v_acc and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  select coalesce(sum(amount), 0) into v_f from public.operation_fundings where operation_id = o.id;
  if v_f + v_amt > o.net_amount + 0.005 then raise exception 'above_remaining'; end if;
  insert into public.operation_fundings (funder_id, operation_id, amount, funded_on, account_id, line_ids) values (m.funder_id, o.id, v_amt, v_date, v_acc, v_lines);
  if cardinality(v_lines) > 0 then
    update public.bank_statement_lines set status = 'reconciled', match_kind = 'operacao', match_ref = o.id where funder_id = m.funder_id and id = any (v_lines) and status = 'pending';
  end if;
  v_f := v_f + v_amt;
  if abs(o.net_amount - v_f) <= 0.005 then
    perform public.partner_register_payment(o.id, jsonb_build_object('reference', 'INTEG-' || to_char(v_date, 'YYYYMMDD'), 'kind', 'other', 'other_account', true, 'date', to_char(v_date, 'YYYY-MM-DD')));
    v_done := true;
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_funded', jsonb_build_object('operation_id', o.id, 'amount', v_amt, 'date', v_date, 'done', v_done));
  return jsonb_build_object('ok', true, 'funded', v_f, 'remaining', greatest(o.net_amount - v_f, 0), 'done', v_done);
end $$;

create or replace function public.partner_op_fund_undo(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); x public.operation_fundings; o public.operations;
begin
  select * into x from public.operation_fundings where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into o from public.operations where id = x.operation_id for update;
  if o.status::text <> 'approved' then raise exception 'invalid_status'; end if;
  update public.bank_statement_lines set status = 'pending', match_kind = null, match_ref = null where funder_id = m.funder_id and id = any (x.line_ids) and match_ref = o.id;
  delete from public.operation_fundings where id = p_id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_fund_undone', jsonb_build_object('operation_id', o.id, 'amount', x.amount));
  return jsonb_build_object('ok', true);
end $$;

do $$
declare d text; d0 text;
begin
  -- contabilidade
  d := pg_get_functiondef('public._acct_sync(uuid)'::regprocedure); d0 := d;
  d := replace(d, $a$ and not exists (select 1 from public.operation_tranches tt where tt.operation_id = o.id and tt.status = 'paid') loop$a$,
                  $b$ and not o.funding_cc and not exists (select 1 from public.operation_tranches tt where tt.operation_id = o.id and tt.status = 'paid') loop$b$);
  if d = d0 then raise exception 'anchor_op'; end if;
  d0 := d;
  d := replace(d, $a$  for r in select t.id, t.amount, t.account_id, t.paid_at::date d, t.seq, c.legal_name, o.instrument::text ins$a$,
$b$  for r in select o.id, o.net_amount, coalesce(o.start_date, o.approved_at::date) d, c.legal_name, o.instrument::text ins
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.funding_cc and o.status::text in ('approved','paid','settled') and coalesce(o.start_date, o.approved_at::date) >= v_start loop
    v_src := 'ccop:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação · conta corrente do cedente · ' || r.legal_name, v_src, jsonb_build_array(
      jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', r.net_amount),
      jsonb_build_object('a', public._acct_cc(f), 's', -r.net_amount),
      jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', 0)));
  end loop;
  for r in select fu.id, fu.amount, fu.account_id, fu.funded_on d, c.legal_name
             from public.operation_fundings fu join public.operations o on o.id = fu.operation_id join public.companies c on c.id = o.company_id
            where fu.funder_id = f and o.funding_cc and o.status::text in ('approved','paid','settled') and fu.funded_on >= v_start loop
    v_src := 'ccf:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Integralização da operação · ' || r.legal_name, v_src, jsonb_build_array(
      jsonb_build_object('a', public._acct_cc(f), 's', r.amount),
      jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', -r.amount)));
  end loop;
$b$ || $a$  for r in select t.id, t.amount, t.account_id, t.paid_at::date d, t.seq, c.legal_name, o.instrument::text ins$a$);
  if d = d0 then raise exception 'anchor_cc'; end if;
  execute d;
  -- pagamento integral só quando a conta corrente zera
  d := pg_get_functiondef('public.partner_register_payment(uuid,jsonb)'::regprocedure); d0 := d;
  d := replace(d, $a$  if o.status <> 'approved' then raise exception 'invalid_status'; end if;$a$,
$b$  if o.status <> 'approved' then raise exception 'invalid_status'; end if;
  if o.funding_cc and abs(o.net_amount - (select coalesce(sum(x.amount), 0) from public.operation_fundings x where x.operation_id = o.id)) > 0.005 then raise exception 'funding_incomplete'; end if;$b$);
  if d = d0 then raise exception 'anchor_pay'; end if;
  execute d;
end $$;

revoke all on function public.partner_op_fundings(uuid), public.partner_op_cc_set(uuid, boolean), public.partner_op_fund(jsonb), public.partner_op_fund_undo(uuid) from public, anon;
grant execute on function public.partner_op_fundings(uuid), public.partner_op_cc_set(uuid, boolean), public.partner_op_fund(jsonb), public.partner_op_fund_undo(uuid) to authenticated;
