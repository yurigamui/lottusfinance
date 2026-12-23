-- Partners: ao baixar (ou desfazer a baixa de) uma cobrança de operação com série por rendimento das operações,
-- a valorização da série é recalculada desde o início. Antes, a valorização só preenchia dias faltantes,
-- e um recebimento lançado depois (conciliação com data passada) não valorizava a debênture nos dias anteriores.
create or replace function public._trg_charge_revalue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select distinct o.series_id
      from new_rows n
      join old_rows ol on ol.id = n.id
      join public.operations o on o.id = n.operation_id
      join public.debenture_series s on s.id = o.series_id and s.valuation_by_ops
     where o.series_id is not null
       and (n.status, n.paid_at, n.paid_amount) is distinct from (ol.status, ol.paid_at, ol.paid_amount)
  loop
    perform public._series_autovalue(r.series_id, true);
  end loop;
  return null;
end $$;

drop trigger if exists charge_revalue on public.receivable_charges;
create trigger charge_revalue after update on public.receivable_charges
  referencing old table as old_rows new table as new_rows
  for each statement execute function public._trg_charge_revalue();

revoke all on function public._trg_charge_revalue() from public, anon, authenticated;
