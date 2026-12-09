-- Partners · Estornar pagamento: a volta de "paga" para "aprovada" não é uma aprovação nova.
-- Problema (lido em produção em 09/12/2026): partner_operation_undo_payment faz update status 'paid' -> 'approved', e dois gatilhos de operations
-- tratam isso como aprovação nova: _operation_documents_gate (exige documentos assinados: documents_missing) e _operation_series_gate (exige série:
-- series_required / series_full). Operações pagas sem documentos no sistema ou sem série não podiam ser estornadas.
-- Muda só a condição dos dois gatilhos: não valem quando a origem é 'paid'. Corpos de produção idênticos nas demais linhas.
-- APLICADA em produção em 09/12/2026 com OK do Yuri. Reversão: supabase/rollback/20261210_estorno_sem_regate_reverter.sql
create or replace function public._operation_documents_gate()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare v_missing jsonb;
begin
  if new.status in ('approved', 'paid') and old.status is distinct from new.status and not (old.status::text = 'paid' and new.status::text = 'approved') then
    v_missing := public._operation_documents_missing(new.id);
    if jsonb_array_length(v_missing) > 0 then
      raise exception 'documents_missing' using detail = (select string_agg(x, '; ') from jsonb_array_elements_text(v_missing) x);
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public._operation_series_gate()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare s public.debenture_series;
begin
  if new.funder_id is distinct from old.funder_id then new.series_id := null; end if;
  if new.status = 'approved' and old.status is distinct from 'approved' and old.status::text <> 'paid' and new.funder_id is not null then
    if new.series_id is null then
      if exists (select 1 from public.debenture_series where funder_id = new.funder_id and status = 'open') then raise exception 'series_required'; end if;
    else
      select * into s from public.debenture_series where id = new.series_id;
      if s.total_amount - public._series_allocated(s.id, new.id) < new.gross_amount then raise exception 'series_full'; end if;
    end if;
  end if;
  return new;
end $function$;
