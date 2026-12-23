-- Já aplicada em produção.
-- A alocação das séries de debêntures passa a ser pelo valor LÍQUIDO (liberado ao cedente) das operações aprovadas ou pagas,
-- e não mais pelo bruto. Afeta: _series_allocated, _operation_series_gate, partner_manual_create, partner_operation_series,
-- partner_set_operation_series. (partner_series_list e invest_offers usam _series_allocated e acompanham.)
do $$
declare d text; d0 text; r record;
begin
  create or replace function public._series_allocated(p_series uuid, p_except uuid default null)
  returns numeric language sql stable security definer set search_path = '' as $f$
    select coalesce(sum(o.net_amount), 0) from public.operations o
    where o.series_id = p_series and o.status in ('approved','paid') and o.id is distinct from p_except;
  $f$;

  d := pg_get_functiondef('public._operation_series_gate()'::regprocedure); d0 := d;
  d := replace(d, 'new.gross_amount then raise exception', 'new.net_amount then raise exception');
  if d = d0 then raise exception 'anchor_gate'; end if; execute d;

  d := pg_get_functiondef('public.partner_manual_create(jsonb)'::regprocedure); d0 := d;
  d := replace(d, $a$ < (v_pr->>'gross')::numeric then raise exception 'series_full'$a$, $b$ < (v_pr->>'net')::numeric then raise exception 'series_full'$b$);
  if d = d0 then raise exception 'anchor_manual'; end if; execute d;

  d := pg_get_functiondef('public.partner_operation_series(uuid)'::regprocedure); d0 := d;
  d := replace(d, '>= o.gross_amount', '>= o.net_amount');
  if d = d0 then raise exception 'anchor_opseries'; end if; execute d;

  d := pg_get_functiondef('public.partner_set_operation_series(uuid,uuid)'::regprocedure); d0 := d;
  d := replace(d, '< o.gross_amount then raise exception', '< o.net_amount then raise exception');
  if d = d0 then raise exception 'anchor_setseries'; end if; execute d;
end $$;
