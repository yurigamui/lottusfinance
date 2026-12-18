-- Partners · Cobrança: FLUXO FUTURO APARECE EM "COBRANÇA" · APLICADA em produção em 22/12/2026 com OK do Yuri.
-- Pedido do Yuri (21/12/2026): "As cobranças de fluxo futuro devem aparecer em Cobranças".
-- Hoje: partner_receivables exclui instrument = 'fluxo_futuro' (a operação tem uma parcela fictícia de 31/12/2099 e o saldo é recalculado todo dia por _ff_state).
-- Depois: nova RPC partner_receivables_ff(p_view, p_q) devolve uma linha por operação de fluxo futuro paga (saldo atualizado hoje = principal + juros de _ff_state) no mesmo formato dos itens da Cobrança.
--   open: saldo > 0 · paid: já recebido por inteiro (saldo 0 e com recebimentos) · overdue/next7: nenhuma (o fluxo futuro não tem vencimento).
-- partner_receivables NÃO muda. Só leitura; escopo do fundo do membro; execute só para authenticated. Reversão: drop function public.partner_receivables_ff(text, text);
create or replace function public.partner_receivables_ff(p_view text default 'open', p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); v_today date := public._today_br(); v_q text := nullif(trim(coalesce(p_q, '')), ''); v_qd text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if coalesce(p_view, 'open') not in ('open', 'paid', 'all') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x->>'cedente') from (
    select jsonb_build_object(
      'installment_id', (select oi.installment_id from public.operation_items oi where oi.operation_id = o.id limit 1), 'operation_id', o.id,
      'op_code', coalesce((select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text, 8))),
      'parcelas_total', 1, 'instrument', 'fluxo_futuro', 'due_date', v_today, 'amount', round(s.principal + s.interest, 2), 'balance', round(s.principal + s.interest, 2),
      'parcela', '', 'document', '', 'sacado', c.legal_name, 'sacado_cnpj', c.cnpj, 'cedente', c.legal_name, 'cedente_cnpj', c.cnpj,
      'series', (select ds.emission || ' · ' || ds.series from public.debenture_series ds where ds.id = o.series_id),
      'status', case when round(s.principal + s.interest, 2) > 0 then 'open' else 'paid' end, 'ff', true, 'paid_total', s.paid) x
    from public.operations o
    join public.companies c on c.id = o.company_id
    cross join lateral public._ff_state(o.id, v_today) s
    where o.funder_id = m.funder_id and o.instrument = 'fluxo_futuro' and o.status in ('paid', 'settled')
      and case when coalesce(p_view, 'open') = 'open' then round(s.principal + s.interest, 2) > 0
               when p_view = 'paid' then round(s.principal + s.interest, 2) <= 0 and coalesce(s.paid, 0) > 0 else true end
      and (v_q is null or c.legal_name ilike '%' || v_q || '%' or (v_qd <> '' and c.cnpj like '%' || v_qd || '%'))) t), '[]'::jsonb);
end $$;
revoke all on function public.partner_receivables_ff(text, text) from public, anon;
grant execute on function public.partner_receivables_ff(text, text) to authenticated;
