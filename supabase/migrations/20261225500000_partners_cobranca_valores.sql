-- Cobrança: partner_receivables passa a devolver por parcela 'initial' (valor de face menos o desconto da operação)
-- e 'updated' (valor de hoje: com desconto se antecipado, multa e mora se atrasado; recebido, se já pago).
-- Patch exato em public.partner_receivables(text, text) (já aplicado em produção).
do $$
declare v_def text; v_old text := $q$'due_date', coalesce(rc.due_date, ii.due_date), 'amount', oi.amount,$q$;
  v_new text := $q$'due_date', coalesce(rc.due_date, ii.due_date), 'amount', oi.amount, 'initial', oi.amount - coalesce(oi.discount, 0), 'updated', case when rc.status = 'paid' then coalesce(rc.paid_amount, oi.amount) else (public._payoff_calc(oi.amount, coalesce(rc.due_date, ii.due_date), coalesce(o.effective_monthly_rate, o.monthly_rate), o.late_fine_percent, o.late_interest_percent, v_today)->>'value')::numeric end,$q$;
  n int; a1 text; a2 text; v_oid oid := 'public.partner_receivables(text,text)'::regprocedure;
begin
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into a1, v_def from pg_proc where oid = v_oid;
  if position('''initial''' in v_def) > 0 then raise notice 'já aplicado'; return; end if;
  n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if n <> 1 then raise exception 'âncora ocorre % vez(es)', n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into a2 from pg_proc where oid = v_oid;
  if a1 <> a2 then raise exception 'ACL mudou'; end if;
end $$;
