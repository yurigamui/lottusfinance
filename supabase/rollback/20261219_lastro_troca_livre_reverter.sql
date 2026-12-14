-- Reverte 20261219200000_partners_lastro_troca_livre.sql (volta a recusar a troca de lastro em operação paga/liquidada/recusada/cancelada).
create or replace function pg_temp.unpatch_fn(p_sig text, p_new text, p_old text) returns void language plpgsql as $f$
declare v_def text; v_cnt int;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  v_cnt := (length(v_def) - length(replace(v_def, p_new, ''))) / length(p_new);
  if v_cnt <> 1 then raise exception 'unpatch %: trecho encontrado % vez(es)', p_sig, v_cnt; end if;
  execute replace(v_def, p_new, p_old);
end $f$;
select pg_temp.unpatch_fn('public.partner_set_operation_series(uuid,uuid)', $n$null; -- lastro trocável em qualquer situação da operação (só controle/filtro)$n$, $o$if o.status in ('paid','settled','rejected','cancelled') then raise exception 'invalid_status'; end if;$o$);
select pg_temp.unpatch_fn('public.partner_set_operation_series(uuid,uuid)', $n$if o.status not in ('settled','rejected','cancelled') and s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$n$, $o$if s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$o$);
select pg_temp.unpatch_fn('public.partner_set_operation_series(uuid,uuid)', $n$jsonb_build_object('operation_id', p_id, 'series_id', p_series, 'previous_series_id', o.series_id, 'status', o.status)$n$, $o$jsonb_build_object('operation_id', p_id, 'series_id', p_series)$o$);
