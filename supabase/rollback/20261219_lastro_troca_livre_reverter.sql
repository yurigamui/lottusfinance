-- Reverte 20261219200000_partners_lastro_troca_livre.sql: (A) volta a recusar a troca de lastro em operação paga/liquidada/recusada/cancelada; (B) tira tipo de parcela e tranches da criação manual.
-- Se já existirem operações criadas com tranches/tipo de parcela, as tranches (operation_tranches) permanecem; só a coluna operations.amortization é apagada (o tipo escolhido se perde).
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

-- (B)
select pg_temp.unpatch_fn('public.partner_manual_preview(jsonb)',
  $n$public._manual_schedule(p->>'instrument', (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1), nullif(p->>'amortization', ''))$n$,
  $o$public._manual_schedule(p->>'instrument', (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1))$o$);
select pg_temp.unpatch_fn('public.partner_manual_create(jsonb)',
  $n$public._manual_schedule(v_inst, (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1), nullif(p->>'amortization', ''))$n$,
  $o$public._manual_schedule(v_inst, (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1))$o$);
select pg_temp.unpatch_fn('public.partner_manual_create(jsonb)',
  $n$if nullif(p->>'amortization', '') is not null and v_inst <> 'fluxo_futuro' then update public.operations set amortization = p->>'amortization' where id = v_op; end if;
  if jsonb_typeof(p->'tranches') = 'array' and jsonb_array_length(p->'tranches') > 0 then
    if exists (select 1 from jsonb_array_elements(p->'tranches') t where coalesce((t->>'amount')::numeric, 0) <= 0 or nullif(t->>'release_date', '') is null) then raise exception 'invalid_input'; end if;
    if abs((select sum((t->>'amount')::numeric) from jsonb_array_elements(p->'tranches') t) - (v_pr->>'net')::numeric) > 0.01 then raise exception 'tranches_sum'; end if;
    insert into public.operation_tranches (operation_id, funder_id, seq, release_date, amount)
      select v_op, m.funder_id, (row_number() over (order by t->>'release_date', ord))::int, (t->>'release_date')::date, round((t->>'amount')::numeric, 2) from jsonb_array_elements(p->'tranches') with ordinality as q(t, ord);
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'manual_operation_created', jsonb_build_object('operation_id', v_op, 'instrument', v_inst, 'start_date', v_start, 'amortization', nullif(p->>'amortization', ''), 'tranches', case when jsonb_typeof(p->'tranches') = 'array' then jsonb_array_length(p->'tranches') end));$n$,
  $o$insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'manual_operation_created', jsonb_build_object('operation_id', v_op, 'instrument', v_inst, 'start_date', v_start));$o$);
drop function public._manual_schedule(text, numeric, numeric, integer, date, integer, text);
alter table public.operations drop constraint if exists operations_amortization_check;
alter table public.operations drop column if exists amortization;
