-- Já aplicada em produção.
-- Nota comercial e CCB passam a aceitar taxa pós-fixada (CDI + spread ou IPCA + spread), como o fluxo futuro.
-- 1) partner_manual_create: grava rate_kind 'pos' e rate_index ('cdi' | 'ipca') também em nota_comercial e ccb.
--    monthly_rate guarda o spread (equivalente mensal). As parcelas continuam sendo as informadas (projeção do contrato).
-- 2) partner_op_indexer(p_op, p_on): fator do índice e fator total (índice + spread) desde o início da operação, para mostrar o valor liberado atualizado.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.partner_manual_create(jsonb)'::regprocedure);
  d := replace(d, $a$if v_inst = 'fluxo_futuro' and p->>'rate_kind' = 'pos' then$a$, $b$if v_inst in ('fluxo_futuro', 'nota_comercial', 'ccb') and p->>'rate_kind' = 'pos' then$b$);
  execute d;
end $$;

create or replace function public.partner_op_indexer(p_op uuid, p_on date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); o public.operations; o0 public.operations;
  v_on date := coalesce(p_on, public._today_br()); v_start date; v_asof date; f numeric; fi numeric;
begin
  select * into o from public.operations where id = p_op and funder_id = m.funder_id and instrument in ('nota_comercial', 'ccb');
  if not found then raise exception 'not_found'; end if;
  if coalesce(o.rate_kind, 'pre') <> 'pos' then return jsonb_build_object('rate_kind', coalesce(o.rate_kind, 'pre')); end if;
  v_start := coalesce(o.start_date, o.paid_at::date, o.created_at::date);
  select max(ref_date) into v_asof from public.index_rates where kind = o.rate_index;
  f := public._ff_factor(o, v_start, v_on);
  o0 := o; o0.monthly_rate := 0;
  fi := public._ff_factor(o0, v_start, v_on);
  return jsonb_build_object('rate_kind', 'pos', 'rate_index', o.rate_index, 'spread_aa', round((power(1 + o.monthly_rate, 12) - 1) * 100, 4),
    'start_date', v_start, 'as_of', v_on, 'index_asof', v_asof, 'projected', v_asof is null or v_asof < v_on - 35,
    'index_factor', round(fi, 8), 'total_factor', round(f, 8), 'released', o.net_amount, 'updated', round(o.net_amount * f, 2));
end $$;
revoke all on function public.partner_op_indexer(uuid, date) from public, anon;
grant execute on function public.partner_op_indexer(uuid, date) to authenticated;
