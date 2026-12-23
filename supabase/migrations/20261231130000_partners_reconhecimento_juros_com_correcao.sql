-- Reconhecimento periódico dos juros: passa a incluir a correção pelo índice (IPCA/CDI) das operações pós-fixadas.
-- JÁ APLICADA no banco de produção. Valor de cada parcela no dia t = (principal da parcela + juros contratuais proporcionais) × fator do índice
-- (de _ff_factor com spread zero, desde o início da janela da parcela) − principal da parcela. No recebimento, o valor apropriado da parcela
-- (com correção) passa de "Juros a receber" para "Juros recebidos" quando houver juros recebido; a receita final é sempre o que foi recebido.
-- A migração anterior (20261231120000) define a função; este arquivo registra as substituições feitas nela.
do $$
declare d text; n text;
  fx text := $f$case when py.rk = 'pos' and least(pt.d, coalesce(py.pd, pt.d)) > py.ws then public._ff_factor(jsonb_populate_record(null::public.operations, py.oj), py.ws, least(pt.d, coalesce(py.pd, pt.d))) else 1 end$f$;
begin
  select pg_get_functiondef('public._acct_post_op_interest(uuid,date,date)'::regprocedure) into d;
  n := replace(d, $q$o.interest_recognition md, coalesce(o.juros_periodicos, false) per,$q$, $q$o.interest_recognition md, coalesce(o.juros_periodicos, false) per, o.rate_kind::text rk, to_jsonb(o) || '{"monthly_rate":0}'::jsonb oj,$q$);
  if n = d then raise exception 'p1'; end if; d := n;
  n := replace(d, $q$select ops.op, ops.d0, ops.dp, oi.installment_id inst, oi.discount disc,$q$, $q$select ops.op, ops.d0, ops.dp, ops.rk, ops.oj, oi.amount - oi.discount net, oi.installment_id inst, oi.discount disc,$q$);
  if n = d then raise exception 'p2'; end if; d := n;
  n := replace(d, $q$round(sum(py.disc * least(1, greatest(0, (least(pt.d, coalesce(py.pd, pt.d)) - py.ws)::numeric / (py.we - py.ws)))), 2)$q$,
     $q$round(sum((py.net + py.disc * least(1, greatest(0, (least(pt.d, coalesce(py.pd, pt.d)) - py.ws)::numeric / (py.we - py.ws)))) * $q$ || fx || $q$ - py.net), 2)$q$);
  if n = d then raise exception 'p3'; end if; d := n;
  n := replace(d, $q$select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.juros_periodicos, false) per,$q$, $q$select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.juros_periodicos, false) per, o.rate_kind::text rk, to_jsonb(o) || '{"monthly_rate":0}'::jsonb oj,$q$);
  if n = d then raise exception 'p4'; end if; d := n;
  n := replace(d, $q$select ops.op, ops.legal_name, ops.ins, ops.dp, oi.installment_id inst, oi.amount face, oi.discount disc,$q$, $q$select ops.op, ops.legal_name, ops.ins, ops.dp, ops.rk, ops.oj, oi.amount - oi.discount net, oi.installment_id inst, oi.amount face, oi.discount disc,$q$);
  if n = d then raise exception 'p5'; end if; d := n;
  n := replace(d, $q$least(round(it.disc * least(1, greatest(0, (((rc.paid_at at time zone 'America/Sao_Paulo')::date - it.ws)::numeric / (it.we - it.ws)))), 2),
                 round(coalesce(rc.paid_amount, it.face) - least(it.face - it.disc, coalesce(rc.paid_amount, it.face)), 2)) amt$q$,
     $q$case when round(coalesce(rc.paid_amount, it.face) - least(it.face - it.disc, coalesce(rc.paid_amount, it.face)), 2) > 0
                then round((it.net + it.disc * least(1, greatest(0, (((rc.paid_at at time zone 'America/Sao_Paulo')::date - it.ws)::numeric / (it.we - it.ws))))) * case when it.rk = 'pos' and (rc.paid_at at time zone 'America/Sao_Paulo')::date > it.ws then public._ff_factor(jsonb_populate_record(null::public.operations, it.oj), it.ws, (rc.paid_at at time zone 'America/Sao_Paulo')::date) else 1 end - it.net, 2) else 0 end amt$q$);
  if n = d then raise exception 'p6'; end if;
  execute n;
end $$;
