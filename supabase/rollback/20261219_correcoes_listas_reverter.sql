-- Reverte 20261219100000_partners_correcoes_listas.sql (só tira as chaves e funções novas; nada de dado).
create or replace function pg_temp.unpatch_fn(p_sig text, p_new text, p_old text) returns void language plpgsql as $f$
declare v_def text; v_cnt int;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  v_cnt := (length(v_def) - length(replace(v_def, p_new, ''))) / length(p_new);
  if v_cnt <> 1 then raise exception 'unpatch %: trecho encontrado % vez(es)', p_sig, v_cnt; end if;
  execute replace(v_def, p_new, p_old);
end $f$;
select pg_temp.unpatch_fn('public.partner_operations(text)', $n$'updated', public._op_updated_value(o.id), 'payoff', public._op_payoff(o.id),$n$, $o$'updated', public._op_updated_value(o.id),$o$);
select pg_temp.unpatch_fn('public.partner_receivables(text,text)',
  $n$'installment_id', ii.id, 'operation_id', o.id, 'op_code', coalesce((select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text, 8))), 'parcelas_total', (select count(*) from public.operation_items z where z.operation_id = o.id), 'instrument', o.instrument,$n$,
  $o$'installment_id', ii.id, 'operation_id', o.id, 'instrument', o.instrument,$o$);
drop function public.partner_installments_payoff(uuid[]); drop function public.partner_cedentes_open(); drop function public.partner_investors_integralized();
drop function public._op_payoff(uuid, date); drop function public._sub_integralized_value(uuid, date); drop function public._payoff_calc(numeric, date, numeric, numeric, numeric, date);
