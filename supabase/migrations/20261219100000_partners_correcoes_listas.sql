-- Partners · correções de 14/12/2026 (pedidos 2, 3, 4, 5 e 6 do Yuri). APLICADA em produção em 17/12/2026 com o OK do Yuri.
-- Reversão: supabase/rollback/20261219_correcoes_listas_reverter.sql · testes locais: scripts/partners-local/correcoes-run.sh.
--
-- O QUE MUDA
--   1) VALOR ATUALIZADO = valor de quitação hoje, por parcela em aberto (pedido 4). Regra (decisão técnica, a confirmar com o Yuri, ver P-VAL-10):
--        - antes do vencimento: valor presente = parcela / (1 + taxa_mensal)^(dias/30), com a taxa efetiva da operação (a mesma do contrato)  -> DESCONTO;
--        - no vencimento: valor da parcela;
--        - depois do vencimento: parcela + multa (late_fine_percent, uma vez) + mora (late_interest_percent ao mês, pro-rata por dia: dias/30) -> ACRÉSCIMO.
--      Funções novas: _payoff_calc (conta pura), _op_payoff (soma da operação), partner_installments_payoff(uuid[]) (usada no "Dar baixa").
--      partner_operations ganha a chave 'payoff' ({value, open_count, overdue_count}) ao lado de 'updated' (que continua igual).
--   2) partner_receivables ganha 'op_code' (código da nota, ou os 8 primeiros caracteres do id) e 'parcelas_total' em cada item (pedidos 5 e 6).
--   3) partner_cedentes_open(): valor em aberto por cedente (pedido 2).   4) partner_investors_integralized(): valor integralizado por investidor (pedido 3).
-- COMO: as duas funções existentes mudam por substituição EXATA de trecho (aborta se não achar uma vez só; ACL conferida antes e depois).
-- Não é idempotente (repetir falha no bloco 0). Sem BEGIN/COMMIT: para provar sem gravar, rodar dentro de begin; ...; rollback;.

-- 0) Conferência -----------------------------------------------------------------------------------------------------------------------------------
do $c$ begin
  if to_regprocedure('public._op_updated_value(uuid,date)') is null then raise exception 'pre_check: falta 20261214100000 (valor atualizado)'; end if;
  if to_regprocedure('public._payoff_calc(numeric,date,numeric,numeric,numeric,date)') is not null then raise exception 'pre_check: migração já aplicada'; end if;
  if to_regprocedure('public._series_integralized_value(uuid,date)') is null then raise exception 'pre_check: falta _series_integralized_value'; end if;
end $c$;

-- 1) Conta pura do valor de quitação -----------------------------------------------------------------------------------------------------------------
-- p_rate = taxa mensal em fração (0.03 = 3% a.m.); p_fine e p_mora em % (2 = 2%). dias > 0 = antecipado; dias < 0 = atrasado.
create or replace function public._payoff_calc(p_amount numeric, p_due date, p_rate numeric, p_fine numeric, p_mora numeric, p_asof date)
returns jsonb language plpgsql immutable security definer set search_path to '' as $f$
declare v_days int := p_due - p_asof; v_disc numeric := 0; v_fine numeric := 0; v_mora numeric := 0; v_r numeric := greatest(coalesce(p_rate, 0), 0);
begin
  if v_days > 0 and v_r > 0 then v_disc := round(p_amount - p_amount / power(1 + v_r, v_days / 30.0), 2);
  elsif v_days < 0 then
    v_fine := round(p_amount * greatest(coalesce(p_fine, 0), 0) / 100, 2);
    v_mora := round(p_amount * greatest(coalesce(p_mora, 0), 0) / 100 * (-v_days) / 30.0, 2);
  end if;
  return jsonb_build_object('face', p_amount, 'due_date', p_due, 'days', v_days, 'rate', v_r, 'discount', v_disc, 'fine', v_fine, 'mora', v_mora,
    'value', round(p_amount - v_disc + v_fine + v_mora, 2));
end $f$;

-- 1b) Parcelas em aberto de uma operação com o valor de quitação (mesmo critério de "em aberto" de partner_receivables)
create or replace function public._op_payoff(p_op uuid, p_asof date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v_asof date := coalesce(p_asof, public._today_br()); r record; v_sum numeric := 0; v_n int := 0; v_od int := 0; v_c jsonb;
begin
  for r in select oi.amount, coalesce(rc.due_date, ii.due_date) due, coalesce(o.effective_monthly_rate, o.monthly_rate) rate, o.late_fine_percent fine, o.late_interest_percent mora
             from public.operations o join public.operation_items oi on oi.operation_id = o.id join public.invoice_installments ii on ii.id = oi.installment_id
             left join public.receivable_charges rc on rc.installment_id = oi.installment_id
            where o.id = p_op and o.status = 'paid' and o.instrument is distinct from 'fluxo_futuro' and coalesce(rc.status, 'open') = 'open' loop
    v_c := public._payoff_calc(r.amount, r.due, r.rate, r.fine, r.mora, v_asof);
    v_sum := v_sum + (v_c->>'value')::numeric; v_n := v_n + 1; if (v_c->>'days')::int < 0 then v_od := v_od + 1; end if;
  end loop;
  if v_n = 0 then return null; end if;
  return jsonb_build_object('value', round(v_sum, 2), 'open_count', v_n, 'overdue_count', v_od, 'as_of', v_asof);
exception when others then return null;
end $f$;

-- 1c) valor integralizado de UM aporte (mesma regra de _series_integralized_value, por aporte)
create or replace function public._sub_integralized_value(p_sub uuid, p_asof date default null) returns numeric language plpgsql stable security definer set search_path to '' as $f$
declare b public.debenture_subscriptions; s public.debenture_series; v_asof date := coalesce(p_asof, public._today_br()); v_pu numeric;
begin
  select * into b from public.debenture_subscriptions where id = p_sub;
  if not found or b.status <> 'paid' then return 0; end if;
  select * into s from public.debenture_series where id = b.series_id;
  if s.kind::text = 'fidc_quota' then return b.amount; end if;
  if coalesce(s.individual_accrual, false) and s.indexer::text <> 'period' then return round(b.quantity * coalesce(public._lot_pu_of(b.id, v_asof), b.unit_price), 2); end if;
  v_pu := case when s.indexer::text = 'period' then s.unit_price * (1 + s.rate / 100) else public._series_pu(s.id, v_asof) end;
  return round(b.quantity * v_pu, 2);
exception when others then return b.amount;
end $f$;

revoke execute on function public._payoff_calc(numeric, date, numeric, numeric, numeric, date), public._op_payoff(uuid, date), public._sub_integralized_value(uuid, date) from public, anon, authenticated;
grant execute on function public._payoff_calc(numeric, date, numeric, numeric, numeric, date), public._op_payoff(uuid, date), public._sub_integralized_value(uuid, date) to service_role;

-- 2) RPCs novas -------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.partner_installments_payoff(p_installments uuid[]) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); v_asof date := public._today_br();
begin
  if p_installments is null or cardinality(p_installments) = 0 or cardinality(p_installments) > 200 then raise exception 'invalid_input'; end if;
  return jsonb_build_object('as_of', v_asof, 'items', coalesce((select jsonb_agg(jsonb_build_object('installment_id', ii.id) || public._payoff_calc(oi.amount, coalesce(rc.due_date, ii.due_date),
        coalesce(o.effective_monthly_rate, o.monthly_rate), o.late_fine_percent, o.late_interest_percent, v_asof) order by coalesce(rc.due_date, ii.due_date))
      from public.operation_items oi
      join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status in ('paid', 'settled') and o.instrument is distinct from 'fluxo_futuro'
      join public.invoice_installments ii on ii.id = oi.installment_id
      left join public.receivable_charges rc on rc.installment_id = oi.installment_id
      where oi.installment_id = any (p_installments) and coalesce(rc.status, 'open') = 'open'), '[]'::jsonb));
end $f$;

create or replace function public.partner_cedentes_open() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner(); v_today date := public._today_br();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('cnpj', public._doc_norm(c.cnpj), 'open_amount', x.a, 'open_count', x.n, 'overdue_amount', x.od))
    from (select o.company_id, sum(oi.amount) a, count(*) n, coalesce(sum(oi.amount) filter (where coalesce(rc.due_date, ii.due_date) < v_today), 0) od
            from public.operation_items oi
            join public.operations o on o.id = oi.operation_id and o.funder_id = m.funder_id and o.status in ('paid', 'settled') and o.instrument is distinct from 'fluxo_futuro'
            join public.invoice_installments ii on ii.id = oi.installment_id
            left join public.receivable_charges rc on rc.installment_id = oi.installment_id
           where coalesce(rc.status, 'open') = 'open' group by o.company_id) x join public.companies c on c.id = x.company_id), '[]'::jsonb);
end $f$;

create or replace function public.partner_investors_integralized() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('investor_id', t.investor_id, 'integralized', t.v, 'count', t.n))
    from (select b.investor_id, round(sum(public._sub_integralized_value(b.id)), 2) v, count(*) n from public.debenture_subscriptions b
           where b.funder_id = m.funder_id and b.status = 'paid' group by b.investor_id) t), '[]'::jsonb);
end $f$;

revoke execute on function public.partner_installments_payoff(uuid[]), public.partner_cedentes_open(), public.partner_investors_integralized() from public, anon;
grant execute on function public.partner_installments_payoff(uuid[]), public.partner_cedentes_open(), public.partner_investors_integralized() to authenticated;

-- 3) Alteração das funções existentes por substituição exata ---------------------------------------------------------------------------------------
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;

select pg_temp.patch_fn('public.partner_operations(text)',
  $o$'updated', public._op_updated_value(o.id),$o$,
  $n$'updated', public._op_updated_value(o.id), 'payoff', public._op_payoff(o.id),$n$);

select pg_temp.patch_fn('public.partner_receivables(text,text)',
  $o$'installment_id', ii.id, 'operation_id', o.id, 'instrument', o.instrument,$o$,
  $n$'installment_id', ii.id, 'operation_id', o.id, 'op_code', coalesce((select t.code from public.operation_note_terms t where t.operation_id = o.id), upper(left(o.id::text, 8))), 'parcelas_total', (select count(*) from public.operation_items z where z.operation_id = o.id), 'instrument', o.instrument,$n$);
