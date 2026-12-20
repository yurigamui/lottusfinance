-- Notas comerciais com juros periódicos e principal no vencimento final (bullet): Ideal Guapo, Rede Guapo e Combustíveis Guapo.
-- Antes: cada parcela tinha "deságio" calculado por valor presente, como se amortizasse principal.
-- Agora: parcelas intermediárias = só juros (deságio = valor da parcela); última = principal + juros restantes.
-- Os totais da operação não mudam (soma dos deságios = bruto - líquido; soma de valor - deságio = líquido).
-- operations.juros_periodicos marca essas operações; o juro apropriado por mês passa a seguir cada período de juros
-- (da parcela anterior até o vencimento da parcela, capitalizando à taxa mensal da operação).
alter table public.operations add column if not exists juros_periodicos boolean not null default false;

do $$
declare v_ids uuid[] := array(select o.id from public.operations o join public.companies c on c.id = o.company_id
                               where o.instrument::text = 'nota_comercial' and c.legal_name ~* 'guapo');
  v_n int; v_bad int;
begin
  update public.operations set juros_periodicos = true where id = any(v_ids);
  get diagnostics v_n = row_count;
  if v_n <> 3 then raise exception 'esperava 3 operações Guapo, achei %', v_n; end if;
  update public.operation_items oi set discount = case when oi.days = m.maxd then oi.amount - o.net_amount else oi.amount end
    from public.operations o,
         (select operation_id, max(days) maxd from public.operation_items group by 1) m
   where o.id = oi.operation_id and m.operation_id = oi.operation_id and o.id = any(v_ids);
  select count(*) into v_bad from public.operations o
   where o.id = any(v_ids) and (round((select sum(discount) from public.operation_items where operation_id = o.id), 2) <> round(o.gross_amount - o.net_amount, 2)
      or round((select sum(amount - discount) from public.operation_items where operation_id = o.id), 2) <> round(o.net_amount, 2));
  if v_bad > 0 then raise exception 'totais da operação mudaram'; end if;
end $$;

create or replace function public._series_ops_cum(p_series uuid, p_date date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(round(sum(case
      when o.bul then oi.discount * least(1, greatest(0, (power(1 + o.r, (p_date - (o.ds + oi.pd))::numeric / 30.0) - 1) / nullif(power(1 + o.r, (oi.days - oi.pd)::numeric / 30.0) - 1, 0)))
      when p_date >= o.ds + oi.days then oi.discount
      else least(oi.discount, greatest(0, (oi.amount - oi.discount) * (power(1 + o.r, (p_date - o.ds)::numeric / 30.0) - 1))) end), 2), 0)
    from (select o.id, o.series_id, o.status, o.instrument, o.juros_periodicos bul, coalesce(o.monthly_rate, 0) r,
                 coalesce(o.start_date, o.paid_at::date, o.approved_at::date, o.created_at::date) ds from public.operations o) o
    join (select x.operation_id, x.days, x.amount, x.discount, coalesce(lag(x.days) over (partition by x.operation_id order by x.days), 0) pd from public.operation_items x) oi on oi.operation_id = o.id
   where o.series_id = p_series and o.status::text in ('paid','settled') and o.instrument::text <> 'fluxo_futuro'
     and oi.days > 0 and oi.discount > 0 and o.ds < p_date;
$$;
revoke all on function public._series_ops_cum(uuid, date) from public, anon, authenticated;

do $$
declare d text; acl_a text; acl_b text; i int; n int; pairs text[][] := array[
  ['ds, coalesce(o.monthly_rate, 0) rt', 'ds, coalesce(o.monthly_rate, 0) rt, o.juros_periodicos bul'],
  ['it as (select b.op, b.ds, b.rt, oi.days, oi.amount, oi.discount from base b', 'it as (select b.op, b.ds, b.rt, b.bul, oi.days, oi.amount, oi.discount, b.ds + coalesce(lag(oi.days) over (partition by b.op order by oi.days), 0) ps from base b'],
  ['round(sum(case when m.me >= i.ds + i.days then i.discount', 'round(sum(case when i.bul then i.discount * least(1, greatest(0, (power(1 + i.rt, (m.me - i.ps)::numeric / 30.0) - 1) / nullif(power(1 + i.rt, (i.ds + i.days - i.ps)::numeric / 30.0) - 1, 0))) when m.me >= i.ds + i.days then i.discount']];
begin
  d := pg_get_functiondef('public._acct_sync(uuid)'::regprocedure);
  select proacl::text into acl_a from pg_proc where oid = 'public._acct_sync(uuid)'::regprocedure;
  for i in 1 .. array_length(pairs, 1) loop
    n := (length(d) - length(replace(d, pairs[i][1], ''))) / length(pairs[i][1]);
    if n <> 1 then raise exception 'ancora % ocorre % vezes', i, n; end if;
    d := replace(d, pairs[i][1], pairs[i][2]);
  end loop;
  execute d;
  select proacl::text into acl_b from pg_proc where oid = 'public._acct_sync(uuid)'::regprocedure;
  if acl_a is distinct from acl_b then raise exception 'ACL mudou'; end if;
end $$;
