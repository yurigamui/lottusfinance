-- Partners · Tesouraria: o evento contábil é escolhido a cada pagamento/recebimento (define as contas debitadas e creditadas).
-- 1) partner_treasury_pay grava o evento escolhido em fund_payments.event_id (itens do sistema; a operação paga pelo repasse não tem linha em fund_payments, fica sem evento).
-- 2) _acct_post usa o evento gravado no pagamento; sem ele, mantém a regra parametrizada de antes (acct_rules 'pg_<kind>').
-- 3) partner_treasury_list devolve 'event_id' e 'event' (nome) de cada movimentação.
-- NÃO APLICADA. Aplicar em branch, testar e só então produção, com OK do Yuri.

create or replace function public.partner_treasury_pay(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner(); t record; v_acc uuid := nullif(p->>'account_id','')::uuid; v_date date := coalesce(nullif(p->>'date','')::date, public._today_br()); v_ev uuid := nullif(p->>'event_id','')::uuid;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p->>'kind' = 'operacao' then return public.partner_register_payment((p->>'ref_id')::uuid, jsonb_build_object('reference', 'MANUAL-' || to_char(v_date, 'YYYYMMDD'), 'kind', 'other', 'other_account', true, 'date', to_char(v_date, 'YYYY-MM-DD'))); end if;
  if v_acc is null or not exists (select 1 from public.funder_bank_accounts where id = v_acc and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if v_ev is not null and not exists (select 1 from public.acct_events where id = v_ev and funder_id = m.funder_id and active) then raise exception 'not_found'; end if;
  if p->>'kind' = 'avulso' then
    update public.fund_payments set status = 'paid', method = 'manual', account_id = v_acc, event_id = coalesce(v_ev, event_id), paid_at = v_date::timestamptz, paid_by = auth.uid() where funder_id = m.funder_id and kind = 'avulso' and ref_id = (p->>'ref_id')::uuid and status = 'pending';
    if not found then raise exception 'invalid_status'; end if;
    return jsonb_build_object('ok', true);
  end if;
  select * into t from public._treasury_items(m.funder_id) x where x.kind = p->>'kind' and x.ref_id = (p->>'ref_id')::uuid;
  if not found then raise exception 'not_found'; end if;
  insert into public.fund_payments (funder_id, kind, ref_id, account_id, status, method, amount, note, paid_at, paid_by, event_id)
  values (m.funder_id, t.kind, t.ref_id, v_acc, 'paid', 'manual', t.amount, nullif(trim(p->>'note'), ''), v_date::timestamptz, auth.uid(), v_ev)
  on conflict (kind, ref_id) do update set account_id = excluded.account_id, status = 'paid', method = 'manual', error = null, note = excluded.note, paid_at = excluded.paid_at, paid_by = excluded.paid_by, event_id = excluded.event_id
    where public.fund_payments.status in ('failed');
  if not found then raise exception 'invalid_status'; end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'treasury_paid', jsonb_build_object('kind', t.kind, 'ref_id', t.ref_id, 'amount', t.amount, 'account_id', v_acc, 'event_id', v_ev));
  return jsonb_build_object('ok', true);
end $function$;

revoke execute on function public.partner_treasury_pay(jsonb) from public, anon;
grant execute on function public.partner_treasury_pay(jsonb) to authenticated;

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
    if e.entry_date = p_date and e.sig = v_sig and e.history = p_hist then return; end if;
    delete from public.acct_entries where id = e.id;
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop v_sum := v_sum + round((l->>'s')::numeric, 2); end loop;
  if abs(v_sum) > 0.005 then raise exception 'unbalanced %', p_source; end if;
  insert into public.acct_entries (funder_id, entry_date, history, source, sig) values (p_funder, p_date, p_hist, p_source, v_sig) returning id into v_id;
  insert into public.acct_lines (entry_id, account_id, debit, credit)
  select v_id, (x->>'a')::uuid, greatest(round((x->>'s')::numeric, 2), 0), greatest(-round((x->>'s')::numeric, 2), 0) from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0;
end $function$;

-- _acct_post é interna: mantém o grant original (só service_role/definer); conferir com `\df+` antes de aplicar.

create or replace function public.partner_treasury_list()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(q.j order by q.paid, q.d desc) from (
    select jsonb_build_object('kind', t.kind, 'ref_id', t.ref_id, 'op_id', t.op_id, 'label', t.label, 'who', t.who, 'document', t.doc, 'pix_key', t.pix_key, 'bank', t.bank, 'amount', t.amount, 'date', t.ref_date,
        'direction', 'out', 'status', coalesce(p.status, t.state), 'error', coalesce(p.error, t.error), 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', p.external_id,
        'event_id', p.event_id, 'event', ev.name,
        'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id)) j,
      coalesce(p.status, t.state) = 'paid' paid, t.ref_date d
    from public._treasury_items(m.funder_id) t
    left join public.fund_payments p on p.kind = t.kind and p.ref_id = t.ref_id and t.kind <> 'operacao'
    left join public.funder_bank_accounts a on a.id = p.account_id
    left join public.acct_events ev on ev.id = p.event_id
    union all
    select jsonb_build_object('kind', 'avulso', 'ref_id', p.ref_id, 'op_id', null, 'label', p.label, 'who', p.who, 'document', p.doc, 'pix_key', p.pix_key, 'bank', p.cp_bank, 'amount', p.amount, 'date', coalesce(p.paid_at::date, p.due_date),
        'direction', p.direction, 'status', p.status, 'error', p.error, 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', null, 'note', p.note_text, 'ext', coalesce(p.note, '') like 'ext:%', 'recurring_id', p.recurring_id,
        'event_id', p.event_id,
        'event', ev.name,
        'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id)),
      p.status = 'paid', coalesce(p.paid_at::date, p.due_date)
    from public.fund_payments p left join public.funder_bank_accounts a on a.id = p.account_id left join public.acct_events ev on ev.id = p.event_id
    where p.funder_id = m.funder_id and p.kind = 'avulso') q), '[]'::jsonb);
end $function$;

revoke execute on function public.partner_treasury_list() from public, anon;
grant execute on function public.partner_treasury_list() to authenticated;
