-- Partners: o índice da série por operações passa a descontar as debêntures já resgatadas. O ganho de cada
-- recebimento de juros é dividido pelo valor atual das debêntures que seguem em circulação naquele dia
-- (quantidade integralizada antes do dia, menos os resgates com data anterior ao dia, baixados por lote na ordem
-- das integralizações de cada investidor, como no cálculo do resgate), cada lote pelo seu PU.
create or replace function public._series_ops_index(p_series uuid, p_date date)
 returns numeric
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_idx numeric := 1; v_c0 numeric := 0; r record; l record; v_base numeric; ed date[] := '{}'; ei numeric[] := '{}'; k int;
begin
  for r in
    select q.d, public._series_ops_cum(p_series, q.d) c
      from (select distinct (rc.paid_at at time zone 'America/Sao_Paulo')::date d
              from public.receivable_charges rc join public.operations o on o.id = rc.operation_id
             where o.series_id = p_series and o.status::text in ('paid', 'settled') and o.instrument::text <> 'fluxo_futuro' and rc.status = 'paid') q
     where q.d <= p_date order by q.d
  loop
    v_base := 0;
    for l in
      select x.d, x.up, greatest(0, least(x.q, x.cum - coalesce(rd.red, 0))) outq
        from (select b.investor_id, b.quantity q, b.unit_price up, coalesce(b.pay_date, b.created_at::date) d,
                     sum(b.quantity) over (partition by b.investor_id order by coalesce(b.pay_date, b.created_at::date), b.created_at, b.id) cum
                from public.debenture_subscriptions b where b.series_id = p_series and b.status = 'paid') x
        left join (select j.investor_id, sum(j.quantity) red from public.debenture_redemptions j
                    where j.series_id = p_series and j.kind = 'resgate' and j.status in ('pending', 'paid') and j.pay_date < r.d group by 1) rd on rd.investor_id = x.investor_id
       where x.d < r.d
    loop
      k := (select max(i) from generate_subscripts(ed, 1) i where ed[i] <= l.d);
      v_base := v_base + l.outq * l.up * v_idx / coalesce(ei[k], 1);
    end loop;
    if v_base > 0 and r.c > v_c0 then v_idx := round(v_idx * (1 + (r.c - v_c0) / v_base), 12); end if;
    v_c0 := r.c; ed := ed || r.d; ei := ei || v_idx;
  end loop;
  return v_idx;
end $function$;
