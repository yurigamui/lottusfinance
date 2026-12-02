-- Partners · Tesouraria › Movimentações: devolve o nome do evento contábil de cada movimentação.
-- Só movimentações avulsas guardam o evento (fund_payments.event_id). Os itens do sistema
-- (operação, comissão, resgate, escrituração) ficam com 'event' nulo até o Yuri definir o evento de cada um (ver pendências).
-- NÃO APLICADA. Aplicar em branch, testar e só então produção, com OK do Yuri.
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
        'direction', 'out', 'status', coalesce(p.status, t.state), 'error', coalesce(p.error, t.error), 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', p.external_id, 'event', null,
        'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = t.kind and ff.ref_id = t.ref_id)) j,
      coalesce(p.status, t.state) = 'paid' paid, t.ref_date d
    from public._treasury_items(m.funder_id) t
    left join public.fund_payments p on p.kind = t.kind and p.ref_id = t.ref_id and t.kind <> 'operacao'
    left join public.funder_bank_accounts a on a.id = p.account_id
    union all
    select jsonb_build_object('kind', 'avulso', 'ref_id', p.ref_id, 'op_id', null, 'label', p.label, 'who', p.who, 'document', p.doc, 'pix_key', p.pix_key, 'bank', p.cp_bank, 'amount', p.amount, 'date', coalesce(p.paid_at::date, p.due_date),
        'direction', p.direction, 'status', p.status, 'error', p.error, 'method', p.method, 'paid_at', p.paid_at, 'account_id', p.account_id, 'account', a.label, 'external_id', null, 'note', p.note_text, 'ext', coalesce(p.note, '') like 'ext:%', 'recurring_id', p.recurring_id,
        'event_id', p.event_id, 'event', ev.name,
        'fee', (select ff.fee from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id), 'fee_method', (select ff.method from public.fund_payment_fees ff where ff.funder_id = m.funder_id and ff.kind = 'avulso' and ff.ref_id = p.ref_id)),
      p.status = 'paid', coalesce(p.paid_at::date, p.due_date)
    from public.fund_payments p left join public.funder_bank_accounts a on a.id = p.account_id left join public.acct_events ev on ev.id = p.event_id
    where p.funder_id = m.funder_id and p.kind = 'avulso') q), '[]'::jsonb);
end $function$;

revoke execute on function public.partner_treasury_list() from public, anon;
grant execute on function public.partner_treasury_list() to authenticated;
