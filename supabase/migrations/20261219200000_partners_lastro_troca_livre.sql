-- Partners · (A) lastro (série) da operação só para controle/filtro e trocável em QUALQUER situação da operação (pedido do Yuri, 14/12/2026);
--          (B) pagamento em tranches e tipo de parcela (Price, SAC, Bullet) em qualquer tipo de operação (pedido do Yuri, 18/12/2026).
-- APLICADA em produção em 18/12/2026 com o OK do Yuri (partes A e B). Reversão: supabase/rollback/20261219_lastro_troca_livre_reverter.sql · teste local: scripts/partners-local/lastro-run.sh.
-- O QUE MUDA em partner_set_operation_series(p_id, p_series):
--   1) deixa de recusar paid/settled/rejected/cancelled ('invalid_status'): a série pode ser trocada (ou limpa) em qualquer situação.
--   2) a conferência de capacidade ('series_full') só vale quando a operação conta na alocação da série (hoje: approved/paid) ou ainda vai contar
--      (requested/in_review); operações liquidadas, recusadas ou canceladas não ocupam a série, então não são barradas.
--   3) o registro de auditoria (funder_changes) passa a guardar a série anterior e a situação da operação.
-- Nada mais muda: juros da operação NÃO entram no P.U./valorização da debênture em nenhuma função de produção (conferido em 14/12/2026);
--   _series_allocated continua somando só o valor de face (gross_amount) para controle de capacidade.
do $c$ begin
  if to_regprocedure('public.partner_set_operation_series(uuid,uuid)') is null then raise exception 'pre_check: partner_set_operation_series não existe'; end if;
end $c$;
create or replace function pg_temp.patch_fn(p_sig text, p_old text, p_new text) returns void language plpgsql as $f$
declare v_def text; v_cnt int; v_acl_before text; v_acl_after text;
begin
  v_def := pg_get_functiondef(p_sig::regprocedure);
  select coalesce(proacl::text, '') into v_acl_before from pg_proc where oid = p_sig::regprocedure;
  v_cnt := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_cnt <> 1 then raise exception 'pre_check: patch %: trecho encontrado % vez(es) (esperado 1): %', p_sig, v_cnt, left(p_old, 100); end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = p_sig::regprocedure;
  if v_acl_before <> v_acl_after then raise exception 'patch %: ACL mudou (% -> %)', p_sig, v_acl_before, v_acl_after; end if;
end $f$;
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$if o.status in ('paid','settled','rejected','cancelled') then raise exception 'invalid_status'; end if;$o$,
  $n$null; -- lastro trocável em qualquer situação da operação (só controle/filtro)$n$);
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$if s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$o$,
  $n$if o.status not in ('settled','rejected','cancelled') and s.total_amount - public._series_allocated(s.id, o.id) < o.gross_amount then raise exception 'series_full'; end if;$n$);
select pg_temp.patch_fn('public.partner_set_operation_series(uuid,uuid)',
  $o$jsonb_build_object('operation_id', p_id, 'series_id', p_series)$o$,
  $n$jsonb_build_object('operation_id', p_id, 'series_id', p_series, 'previous_series_id', o.series_id, 'status', o.status)$n$);

-- =====================================================================================================================================================
-- (B) Tipo de parcela (Price / SAC / Bullet) e liberação em tranches na criação de qualquer operação manual (pedido do Yuri, 18/12/2026)
--   - operations.amortization (nullable; price|sac|bullet): só registra a escolha feita na criação (não altera operações existentes).
--   - _manual_schedule ganha uma versão com p_amort. price = cálculo atual (parcela fixa; cessão = divisão igual). sac = amortização igual + juros sobre o saldo.
--     bullet = juros a cada período e principal na última parcela (com taxa zero: parcela única no último vencimento). Cessão: sac = divisão igual; bullet = parcela única
--     no último vencimento (títulos não têm juros no cronograma; o desconto continua vindo de _manual_pricing). Sem p_amort, o comportamento é o atual.
--   - partner_manual_preview e partner_manual_create aceitam p.amortization e, na criação, p.tranches = [{release_date, amount}] (soma = líquido da operação, igual
--     à regra de partner_op_tranches_set). Sem esses campos nada muda. partner_op_tranches_set (já em produção) continua servindo para editar tranches depois.
alter table public.operations add column if not exists amortization text;
do $c2$ begin
  if not exists (select 1 from pg_constraint where conname = 'operations_amortization_check') then
    alter table public.operations add constraint operations_amortization_check check (amortization is null or amortization in ('price', 'sac', 'bullet'));
  end if;
end $c2$;

create or replace function public._manual_schedule(p_instrument text, p_amount numeric, p_rate numeric, p_n integer, p_first date, p_months integer, p_amort text)
returns jsonb language plpgsql immutable set search_path to '' as $f$
declare v_k int := greatest(coalesce(p_months, 1), 1); v_r numeric; v_a text := coalesce(nullif(p_amort, ''), 'price'); v_bal numeric; v_prin numeric; v_int numeric; v_amt numeric;
  v_sum numeric := 0; i int; n int := 0; out jsonb := '[]'::jsonb;
begin
  if v_a not in ('price', 'sac', 'bullet') then raise exception 'invalid_input'; end if;
  if v_a = 'price' or (p_instrument = 'cessao' and v_a = 'sac') then return public._manual_schedule(p_instrument, p_amount, p_rate, p_n, p_first, p_months); end if;
  if p_n < 1 or p_n > 360 or p_amount <= 0 or v_k > 12 then raise exception 'invalid_input'; end if;
  v_r := case when coalesce(p_rate, 0) = 0 then 0 else power(1 + p_rate, v_k) - 1 end;
  if p_instrument = 'cessao' or (v_a = 'bullet' and v_r = 0) then
    return jsonb_build_array(jsonb_build_object('number', '1', 'due_date', (p_first + ((p_n - 1) * v_k * interval '1 month'))::date, 'amount', p_amount));
  end if;
  v_bal := p_amount;
  for i in 1..p_n loop
    if v_a = 'sac' then
      v_prin := case when i = p_n then v_bal else round(p_amount / p_n, 2) end;
    else
      v_prin := case when i = p_n then v_bal else 0 end;
    end if;
    v_int := round(v_bal * v_r, 2);
    v_amt := v_prin + v_int;
    v_bal := v_bal - v_prin;
    if v_amt > 0 then
      n := n + 1; v_sum := v_sum + v_amt;
      out := out || jsonb_build_object('number', n::text, 'due_date', (p_first + ((i - 1) * v_k * interval '1 month'))::date, 'amount', v_amt);
    end if;
  end loop;
  return out;
end $f$;
revoke execute on function public._manual_schedule(text, numeric, numeric, integer, date, integer, text) from public, anon, authenticated;
grant execute on function public._manual_schedule(text, numeric, numeric, integer, date, integer, text) to service_role;

select pg_temp.patch_fn('public.partner_manual_preview(jsonb)',
  $o$public._manual_schedule(p->>'instrument', (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1))$o$,
  $n$public._manual_schedule(p->>'instrument', (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1), nullif(p->>'amortization', ''))$n$);

select pg_temp.patch_fn('public.partner_manual_create(jsonb)',
  $o$public._manual_schedule(v_inst, (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1))$o$,
  $n$public._manual_schedule(v_inst, (p->>'amount')::numeric, v_rate, coalesce((p->>'n')::int, 1), (p->>'first_due')::date, coalesce(nullif(p->>'period_months', '')::int, 1), nullif(p->>'amortization', ''))$n$);

select pg_temp.patch_fn('public.partner_manual_create(jsonb)',
  $o$insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'manual_operation_created', jsonb_build_object('operation_id', v_op, 'instrument', v_inst, 'start_date', v_start));$o$,
  $n$if nullif(p->>'amortization', '') is not null and v_inst <> 'fluxo_futuro' then update public.operations set amortization = p->>'amortization' where id = v_op; end if;
  if jsonb_typeof(p->'tranches') = 'array' and jsonb_array_length(p->'tranches') > 0 then
    if exists (select 1 from jsonb_array_elements(p->'tranches') t where coalesce((t->>'amount')::numeric, 0) <= 0 or nullif(t->>'release_date', '') is null) then raise exception 'invalid_input'; end if;
    if abs((select sum((t->>'amount')::numeric) from jsonb_array_elements(p->'tranches') t) - (v_pr->>'net')::numeric) > 0.01 then raise exception 'tranches_sum'; end if;
    insert into public.operation_tranches (operation_id, funder_id, seq, release_date, amount)
      select v_op, m.funder_id, (row_number() over (order by t->>'release_date', ord))::int, (t->>'release_date')::date, round((t->>'amount')::numeric, 2) from jsonb_array_elements(p->'tranches') with ordinality as q(t, ord);
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'manual_operation_created', jsonb_build_object('operation_id', v_op, 'instrument', v_inst, 'start_date', v_start, 'amortization', nullif(p->>'amortization', ''), 'tranches', case when jsonb_typeof(p->'tranches') = 'array' then jsonb_array_length(p->'tranches') end));$n$);
