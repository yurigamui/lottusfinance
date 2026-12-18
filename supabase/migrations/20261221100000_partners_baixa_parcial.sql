-- Partners · Cobrança: BAIXA PARCIAL de parcela (receber parte do valor e manter o saldo em aberto) · APLICADA em produção em 21/12/2026 com OK do Yuri ("Aplique tudo").
-- Decisão do Yuri (18/12/2026): "Sim, valor parcial" e imputação "juros primeiro" (multa, mora e juros acumulados são abatidos antes do principal; Código Civil art. 354).
-- SÓ funções e tabela NOVAS: nenhuma função existente é alterada (partner_mark_received, partner_baixa_extrato_v2, partner_installments_payoff e _close_charge ficam como estão). Reversão: supabase/rollback/20261221_baixa_parcial_reverter.sql.
-- Teste local: bash scripts/partners-local/parcial-run.sh
-- REGRAS (mesmos parâmetros de partner_installments_payoff: taxa efetiva da operação, multa e mora do contrato; mora pro-rata dias/30; multa UMA vez):
--   1) Cada recebimento parcial é gravado em receivable_partials (valor, data, quanto abateu de encargos e de principal). A parcela segue ABERTA (receivable_charges.status = 'open').
--   2) Reconstituição por "replay" em ordem de data: acumula multa (1x, sobre o principal em aberto no 1º dia de atraso) e mora (sobre o principal em aberto, desde o último evento); o valor abate primeiro os
--      encargos e depois o principal. Antes do vencimento não há encargos: o valor reduz o principal com o desconto à taxa da operação (principal reduzido = valor × (1+taxa)^(dias/30)).
--   3) Sem nenhum parcial, o saldo é IGUAL ao valor de quitação de partner_installments_payoff (teste local compara).
--   4) Quando o saldo chega a zero (≤ R$ 0,01), a parcela é fechada com _close_charge(paid, manual) e paid_amount = soma dos recebimentos (como a baixa total).
--   5) Valor maior que o saldo na data é recusado (exceeds_balance): o excedente não é devolução automática. Data: não futura (+1 dia) e não anterior ao último parcial.
--   6) Só a baixa MANUAL tem parcial nesta migração. Baixa parcial com linha do extrato (conciliação, lançamento contábil bank:) fica para etapa própria. Nenhum lançamento contábil novo é criado.
--   7) Desfazer: apenas o ÚLTIMO parcial de uma parcela ainda aberta (partner_baixa_parcial_undo).
-- Permissão: mesma da baixa manual (_partner() com can_sign). Todas as consultas filtram pelo fundo do usuário.
do $$
declare v_fn text; v_col text;
begin
  if to_regclass('public.receivable_partials') is not null then raise exception 'pre_check: receivable_partials já existe (migração já aplicada?)'; end if;
  foreach v_fn in array array['public._partner()', 'public._close_charge(uuid,text,text,date,numeric,uuid)', 'public._today_br()', 'public._payoff_calc(numeric,date,numeric,numeric,numeric,date)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['operations.id', 'operations.funder_id', 'operations.status', 'operations.company_id', 'operations.effective_monthly_rate', 'operations.monthly_rate', 'operations.late_fine_percent', 'operations.late_interest_percent', 'operations.instrument',
      'operation_items.operation_id', 'operation_items.installment_id', 'operation_items.amount', 'invoice_installments.id', 'invoice_installments.due_date',
      'receivable_charges.installment_id', 'receivable_charges.status', 'receivable_charges.due_date', 'activity_log.company_id', 'activity_log.actor_id', 'activity_log.action', 'activity_log.details'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
end $$;

create table public.receivable_partials (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null references public.funders (id) on delete cascade,
  operation_id uuid not null,
  installment_id uuid not null,
  paid_on date not null,
  amount numeric(14, 2) not null check (amount > 0),
  applied_charges numeric(14, 2) not null default 0 check (applied_charges >= 0),     -- abatido de multa/mora/juros
  applied_principal numeric(14, 2) not null default 0 check (applied_principal >= 0), -- abatido do principal (valor de face; antes do vencimento já considera o desconto)
  created_by uuid,
  created_at timestamptz not null default now());
create index receivable_partials_inst_idx on public.receivable_partials (installment_id, paid_on, created_at);
create index receivable_partials_funder_idx on public.receivable_partials (funder_id);
alter table public.receivable_partials enable row level security;                  -- sem política: só pelas RPCs
revoke all on table public.receivable_partials from public, anon, authenticated;
comment on table public.receivable_partials is 'Recebimentos parciais de parcela (Cobrança). Escrita só por partner_baixa_parcial / _undo.';

-- Replay puro. p_pays = [{"on":"2026-12-01","amt":100.00}, ...] em ordem de data. Devolve o estado em p_asof (sem alterar nada).
create or replace function public._partial_replay(p_face numeric, p_due date, p_rate numeric, p_fine numeric, p_mora numeric, p_pays jsonb, p_asof date)
returns jsonb language plpgsql immutable security definer set search_path to '' as $f$
declare v_p numeric := p_face; v_c numeric := 0; v_last date := null; v_fined boolean := false; v_r numeric := greatest(coalesce(p_rate, 0), 0);
  x jsonb; t date; a numeric; y numeric; z numeric; v_paid numeric := 0; v_n int := 0; v_val numeric; v_ap_c numeric; v_ap_p numeric; v_out jsonb := '[]'::jsonb; v_cf boolean; v_cc numeric; v_pp numeric;
begin
  for x in select * from jsonb_array_elements(coalesce(p_pays, '[]'::jsonb)) loop
    t := (x ->> 'on')::date; a := (x ->> 'amt')::numeric;
    if t > p_due then                                    -- acumula encargos até t
      if not v_fined then v_c := v_c + round(v_p * greatest(coalesce(p_fine, 0), 0) / 100, 2); v_fined := true; end if;
      v_c := v_c + round(v_p * greatest(coalesce(p_mora, 0), 0) / 100 * (t - greatest(coalesce(v_last, p_due), p_due)) / 30.0, 2);
    end if;
    v_last := t;
    if t <= p_due then
      v_ap_c := 0; v_ap_p := a;
      v_p := greatest(v_p - case when v_r > 0 then a * power(1 + v_r, (p_due - t) / 30.0) else a end, 0);
    else
      y := least(a, v_c); v_ap_c := y; v_ap_p := a - y; v_c := v_c - y; v_p := greatest(v_p - (a - y), 0);
    end if;
    v_paid := v_paid + a; v_n := v_n + 1;
    v_out := v_out || jsonb_build_array(jsonb_build_object('on', t, 'amt', a, 'applied_charges', v_ap_c, 'applied_principal', v_ap_p));
  end loop;
  -- valor em p_asof (sem gravar)
  v_cc := v_c; v_cf := v_fined;
  if p_asof > p_due then
    if not v_cf then v_cc := v_cc + round(v_p * greatest(coalesce(p_fine, 0), 0) / 100, 2); end if;
    v_cc := v_cc + round(v_p * greatest(coalesce(p_mora, 0), 0) / 100 * (p_asof - greatest(coalesce(v_last, p_due), p_due)) / 30.0, 2);
    v_val := round(v_p + v_cc, 2);
  else
    v_cc := 0;
    v_val := round(case when v_r > 0 then v_p / power(1 + v_r, (p_due - p_asof) / 30.0) else v_p end, 2);
  end if;
  return jsonb_build_object('face', p_face, 'due_date', p_due, 'principal_open', round(v_p, 2), 'charges_open', round(v_cc, 2), 'value', v_val,
    'paid_total', round(v_paid, 2), 'n_partials', v_n, 'days', p_due - p_asof, 'as_of', p_asof, 'partials', v_out);
end $f$;

-- Estado de uma parcela (lê parâmetros da operação e os parciais gravados). p_extra = parcial ainda não gravado (preview/validação).
create or replace function public._partial_state(p_installment uuid, p_asof date, p_extra jsonb default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare o record; v_pays jsonb;
begin
  select oi.amount face, coalesce(rc.due_date, ii.due_date) due, coalesce(op.effective_monthly_rate, op.monthly_rate) rate, op.late_fine_percent fine, op.late_interest_percent mora
    into o
    from public.operation_items oi join public.operations op on op.id = oi.operation_id join public.invoice_installments ii on ii.id = oi.installment_id
    left join public.receivable_charges rc on rc.installment_id = oi.installment_id
   where oi.installment_id = p_installment order by op.paid_at desc nulls last limit 1;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('on', rp.paid_on, 'amt', rp.amount) order by rp.paid_on, rp.created_at, rp.id), '[]'::jsonb) into v_pays from public.receivable_partials rp where rp.installment_id = p_installment;
  if p_extra is not null then v_pays := v_pays || jsonb_build_array(p_extra); end if;
  return public._partial_replay(o.face, o.due, o.rate, o.fine, o.mora, v_pays, p_asof);
end $f$;

-- Saldo/valor atualizado de parcelas EM ABERTO do fundo (com ou sem parciais). Sem parciais = valor de quitação de partner_installments_payoff.
create or replace function public.partner_installments_balance(p_installments uuid[]) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); v_asof date := public._today_br();
begin
  if p_installments is null or cardinality(p_installments) = 0 or cardinality(p_installments) > 200 then raise exception 'invalid_input'; end if;
  return jsonb_build_object('as_of', v_asof, 'items', coalesce((select jsonb_agg(jsonb_build_object('installment_id', oi.installment_id) || (public._partial_state(oi.installment_id, v_asof) - 'partials') order by oi.installment_id)
      from public.operation_items oi join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status in ('paid', 'settled') and o.instrument is distinct from 'fluxo_futuro'
      left join public.receivable_charges rc on rc.installment_id = oi.installment_id
     where oi.installment_id = any (p_installments) and coalesce(rc.status, 'open') = 'open'), '[]'::jsonb));
end $f$;

-- Lista dos recebimentos parciais de uma parcela (para a tela).
create or replace function public.partner_installment_partials(p_installment uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner();
begin
  if not exists (select 1 from public.operation_items oi join public.operations o on o.id = oi.operation_id where oi.installment_id = p_installment and o.funder_id = m.funder_id) then raise exception 'not_found'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', rp.id, 'paid_on', rp.paid_on, 'amount', rp.amount, 'applied_charges', rp.applied_charges, 'applied_principal', rp.applied_principal, 'created_at', rp.created_at) order by rp.paid_on, rp.created_at, rp.id)
                     from public.receivable_partials rp where rp.installment_id = p_installment and rp.funder_id = m.funder_id), '[]'::jsonb);
end $f$;

-- Prévia: como ficaria o saldo se recebesse p_amount em p_paid_on (não grava).
create or replace function public.partner_baixa_parcial_preview(p_installment uuid, p_amount numeric, p_paid_on date default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); v_day date := coalesce(p_paid_on, public._today_br()); v_before jsonb; v_after jsonb; v_last date;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'invalid_input'; end if;
  if v_day > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data no futuro'; end if;
  if not exists (select 1 from public.operation_items oi join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id where oi.installment_id = p_installment) then raise exception 'not_found'; end if;
  select max(paid_on) into v_last from public.receivable_partials where installment_id = p_installment;
  if v_last is not null and v_day < v_last then raise exception 'date_order'; end if;
  v_before := public._partial_state(p_installment, v_day);
  if p_amount > (v_before ->> 'value')::numeric + 0.01 then raise exception 'exceeds_balance'; end if;
  v_after := public._partial_state(p_installment, v_day, jsonb_build_object('on', v_day, 'amt', p_amount));
  return jsonb_build_object('before', v_before - 'partials', 'after', v_after - 'partials', 'closes', (v_after ->> 'value')::numeric <= 0.01);
end $f$;

create or replace function public.partner_baixa_parcial(p_op uuid, p_installment uuid, p_amount numeric, p_paid_on date default null) returns jsonb
language plpgsql volatile security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); o public.operations%rowtype; v_day date := coalesce(p_paid_on, public._today_br()); v_before jsonb; v_after jsonb; v_last date; v_row jsonb; v_closed boolean; v_paid numeric;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then raise exception 'invalid_input'; end if;
  select * into o from public.operations where id = p_op and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'paid' then raise exception 'invalid_status'; end if;
  if v_day > public._today_br() + 1 then raise exception 'invalid' using detail = 'Data no futuro'; end if;
  if not exists (select 1 from public.operation_items where operation_id = p_op and installment_id = p_installment) then raise exception 'not_found'; end if;
  if exists (select 1 from public.receivable_charges where installment_id = p_installment and status <> 'open') then raise exception 'invalid_status'; end if;
  select max(paid_on) into v_last from public.receivable_partials where installment_id = p_installment;
  if v_last is not null and v_day < v_last then raise exception 'date_order'; end if;
  v_before := public._partial_state(p_installment, v_day);
  if p_amount > (v_before ->> 'value')::numeric + 0.01 then raise exception 'exceeds_balance'; end if;
  v_after := public._partial_state(p_installment, v_day, jsonb_build_object('on', v_day, 'amt', p_amount));
  v_row := (v_after -> 'partials') -> ((jsonb_array_length(v_after -> 'partials')) - 1);
  insert into public.receivable_partials (funder_id, operation_id, installment_id, paid_on, amount, applied_charges, applied_principal, created_by)
  values (m.funder_id, p_op, p_installment, v_day, p_amount, (v_row ->> 'applied_charges')::numeric, (v_row ->> 'applied_principal')::numeric, auth.uid());
  v_closed := (v_after ->> 'value')::numeric <= 0.01;
  v_paid := (v_after ->> 'paid_total')::numeric;
  if v_closed then
    update public.buybacks set status = 'cancelled', updated_at = now() where installment_id = p_installment and status = 'open';
    update public.payment_cases set status = 'cancelled', note = coalesce(note || ' · ', '') || 'baixa do fundo', resolved_at = now() where installment_id = p_installment and status = 'open' and kind = 'paid_to_assignor';
    perform public._close_charge(p_installment, 'paid', 'manual', v_day, v_paid, null);
  end if;
  insert into public.activity_log (company_id, actor_id, action, details)
  values (o.company_id, auth.uid(), 'funder_partial_received', jsonb_build_object('operation_id', p_op, 'installment_id', p_installment, 'amount', p_amount, 'paid_on', v_day, 'closed', v_closed));
  return jsonb_build_object('ok', true, 'closed', v_closed, 'paid_total', v_paid, 'saldo', case when v_closed then 0 else (v_after ->> 'value')::numeric end,
    'applied_charges', (v_row ->> 'applied_charges')::numeric, 'applied_principal', (v_row ->> 'applied_principal')::numeric);
end $f$;

create or replace function public.partner_baixa_parcial_undo(p_partial uuid) returns jsonb
language plpgsql volatile security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); r public.receivable_partials%rowtype; o public.operations%rowtype;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  select * into r from public.receivable_partials where id = p_partial and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.receivable_charges where installment_id = r.installment_id and status <> 'open') then raise exception 'invalid_status'; end if;
  if exists (select 1 from public.receivable_partials x where x.installment_id = r.installment_id and (x.paid_on, x.created_at, x.id) > (r.paid_on, r.created_at, r.id)) then raise exception 'not_last'; end if;
  delete from public.receivable_partials where id = r.id;
  select * into o from public.operations where id = r.operation_id;
  insert into public.activity_log (company_id, actor_id, action, details)
  values (o.company_id, auth.uid(), 'funder_partial_undone', jsonb_build_object('operation_id', r.operation_id, 'installment_id', r.installment_id, 'amount', r.amount, 'paid_on', r.paid_on));
  return jsonb_build_object('ok', true);
end $f$;

revoke execute on function public.partner_installments_balance(uuid[]), public.partner_installment_partials(uuid), public.partner_baixa_parcial_preview(uuid, numeric, date),
  public.partner_baixa_parcial(uuid, uuid, numeric, date), public.partner_baixa_parcial_undo(uuid) from public, anon;
grant execute on function public.partner_installments_balance(uuid[]), public.partner_installment_partials(uuid), public.partner_baixa_parcial_preview(uuid, numeric, date),
  public.partner_baixa_parcial(uuid, uuid, numeric, date), public.partner_baixa_parcial_undo(uuid) to authenticated;
revoke execute on function public._partial_replay(numeric, date, numeric, numeric, numeric, jsonb, date), public._partial_state(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public._partial_replay(numeric, date, numeric, numeric, numeric, jsonb, date), public._partial_state(uuid, date, jsonb) to service_role;
