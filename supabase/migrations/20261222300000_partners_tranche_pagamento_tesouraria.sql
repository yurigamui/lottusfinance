-- Partners · Tranches: PAGAMENTO PELO MESMO FLUXO DA TESOURARIA · APLICADA em produção em 22/12/2026 com OK do Yuri (testada em transação revertida com uma tranche real; nada gravado)
-- Pedido do Yuri (22/12/2026): o registro de pagamento das tranches deve seguir o mesmo fluxo do reconhecimento do pagamento comum (modal da Tesouraria: conta, data, tarifa).
-- Hoje: partner_op_tranche_pay só marca a tranche como paga (data de hoje); a Tesouraria não conhece tranches e mostra a operação inteira (kind 'operacao').
-- Depois: _treasury_items passa a listar cada tranche (kind 'tranche', favorecido = cedente) e deixa de listar a linha 'operacao' das operações que têm tranches;
--   partner_treasury_pay aceita kind 'tranche' (exige conta do fundo e data até hoje, marca a tranche paga com a data e a conta, define paid_at da operação se ainda não houver);
--   partner_treasury_list devolve data, conta e método da tranche paga. operation_tranches ganha account_id.
-- Contabilidade: NADA muda (a tranche não cria fund_payments; o lançamento da operação continua em op:). Pix pela API NÃO vale para tranche (só registro manual).
-- Altera por patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida): _treasury_items, partner_treasury_pay, partner_treasury_list.
-- Reversão: supabase/rollback/20261222_tranche_pagamento_tesouraria_reverter.sql
alter table public.operation_tranches add column if not exists account_id uuid references public.funder_bank_accounts (id) on delete set null;
do $$
declare
  o_items oid := to_regprocedure('public._treasury_items(uuid)'); o_pay oid := to_regprocedure('public.partner_treasury_pay(jsonb)'); o_list oid := to_regprocedure('public.partner_treasury_list()');
  v_def text; v_n int; i int; a_items text; a_pay text; a_list text; v_b text;
  i_old text[] := array[
    $q$   where o.funder_id = p_funder and (o.status::text = 'approved' or (o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at) >= f.since))$q$,
    $q$  select 'comissao_operacao', o.id, o.id, 'Comissão · operação'$q$];
  i_new text[] := array[
    $q$   where o.funder_id = p_funder and (o.status::text = 'approved' or (o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at) >= f.since))
     and not exists (select 1 from public.operation_tranches tt where tt.operation_id = o.id and tt.status in ('pending', 'paid'))$q$,
    $q$  select 'tranche', t.id, t.operation_id, 'Pagamento da operação · tranche ' || t.seq, c.legal_name, c.cnpj, c.cnpj,
         (select jsonb_build_object('bank_code', b.bank_code, 'bank_name', b.bank_name, 'branch', b.branch, 'account_number', b.account_number, 'account_digit', b.account_digit, 'account_type', b.account_type) from public.bank_accounts b where b.id = o.bank_account_id),
         t.amount, coalesce(t.paid_at, t.release_date), case when t.status = 'paid' then 'paid' else 'pending' end, null
    from public.operation_tranches t join public.operations o on o.id = t.operation_id join public.companies c on c.id = o.company_id, f
   where t.funder_id = p_funder and t.status in ('pending', 'paid') and o.status::text in ('approved', 'paid', 'settled') and (t.status = 'pending' or coalesce(t.paid_at, t.release_date) >= f.since::date)
  union all
  select 'comissao_operacao', o.id, o.id, 'Comissão · operação'$q$];
  p_old text := $q$  if p->>'kind' = 'operacao' then return public.partner_register_payment($q$;
  p_new text := $q$  if p->>'kind' = 'tranche' then
    -- tranche: mesmo modal da Tesouraria; exige conta do fundo e data até hoje; só registro manual (sem Pix pela API)
    if v_acc is null or not exists (select 1 from public.funder_bank_accounts where id = v_acc and funder_id = m.funder_id) then raise exception 'not_found'; end if;
    if v_date > public._today_br() then raise exception 'invalid_date'; end if;
    select * into t from public.operation_tranches where id = (p->>'ref_id')::uuid and funder_id = m.funder_id for update;
    if not found then raise exception 'not_found'; end if;
    if t.status <> 'pending' then raise exception 'already_done'; end if;
    update public.operation_tranches set status = 'paid', paid_at = v_date, paid_by = auth.uid(), account_id = v_acc where id = t.id;
    update public.operations set paid_at = coalesce(paid_at, v_date::timestamptz) where id = t.operation_id;
    insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'op_tranche_paid', jsonb_build_object('operation_id', t.operation_id, 'tranche', t.seq, 'amount', t.amount, 'account_id', v_acc, 'via', 'tesouraria'));
    return jsonb_build_object('ok', true, 'remaining', (select count(*) from public.operation_tranches where operation_id = t.operation_id and status = 'pending'));
  end if;
  if p->>'kind' = 'operacao' then return public.partner_register_payment($q$;
  l_old text[] := array[
    $q$    left join public.funder_bank_accounts a on a.id = p.account_id
    left join public.acct_events ev on ev.id = p.event_id
    union all$q$,
    $q$'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', p.external_id,$q$];
  l_new text[] := array[
    $q$    left join public.operation_tranches tr on t.kind = 'tranche' and tr.id = t.ref_id
    left join public.funder_bank_accounts a on a.id = coalesce(p.account_id, tr.account_id)
    left join public.acct_events ev on ev.id = p.event_id
    union all$q$,
    $q$'method', coalesce(p.method, case when tr.status = 'paid' then 'manual' end), 'paid_at', coalesce(p.paid_at, tr.paid_at::timestamptz), 'account_id', coalesce(p.account_id, tr.account_id), 'account', a.label, 'external_id', p.external_id,$q$];
begin
  if o_items is null or o_pay is null or o_list is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_items, v_def from pg_proc where oid = o_items;
  if position('''tranche''' in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  for i in 1 .. 2 loop
    v_n := (length(v_def) - length(replace(v_def, i_old[i], ''))) / length(i_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % de _treasury_items ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, i_old[i], i_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_pay, v_def from pg_proc where oid = o_pay;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> 1 then raise exception 'pre_check: trecho de partner_treasury_pay ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a_list, v_def from pg_proc where oid = o_list;
  for i in 1 .. 2 loop
    v_n := (length(v_def) - length(replace(v_def, l_old[i], ''))) / length(l_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % de partner_treasury_list ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, l_old[i], l_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_items; if v_b <> a_items then raise exception 'post_check: ACL de _treasury_items mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_pay;   if v_b <> a_pay then raise exception 'post_check: ACL de partner_treasury_pay mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = o_list;  if v_b <> a_list then raise exception 'post_check: ACL de partner_treasury_list mudou'; end if;
  if position('''tranche''' in pg_get_functiondef(o_items)) = 0 or position('''tranche''' in pg_get_functiondef(o_pay)) = 0 or position('operation_tranches tr' in pg_get_functiondef(o_list)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
