set client_min_messages = notice;
grant usage on schema public, auth to authenticated; grant all on all tables in schema public to authenticated; grant execute on all functions in schema public to authenticated;
\set OP '00000000-0000-0000-0000-0000000000a0'
\set I1 '00000000-0000-0000-0000-0000000000c1'
\set I2 '00000000-0000-0000-0000-0000000000c2'
\set I3 '00000000-0000-0000-0000-0000000000c3'
set test.today = '2026-12-31';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
-- 1) sem parciais: saldo = valor de quitação (_payoff_calc), atrasada, antecipada e no dia
select public.t_chk(abs((public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric - (public._payoff_calc(1000, '2026-12-01', 0.03, 2, 1, '2026-12-31') ->> 'value')::numeric) < 0.005 and (public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric = 1030.00, 'sem parcial, atrasada: saldo = quitação = 1030,00');
select public.t_chk(abs((public.partner_installments_balance(array[:'I2']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric - (public._payoff_calc(1000, '2027-03-01', 0.03, 2, 1, '2026-12-31') ->> 'value')::numeric) < 0.011, 'sem parcial, antecipada: saldo = quitação (desconto à taxa)');
select public.t_chk((public.partner_installments_balance(array[:'I3']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric = 500.00, 'sem parcial, no dia do vencimento: face');
-- 2) parcial de 100 hoje (atraso 30 dias): abate encargos (30) e depois principal (70)
select public.t_chk((public.partner_baixa_parcial_preview(:'I1', 100) -> 'after' ->> 'value')::numeric = 930.00 and (public.partner_baixa_parcial_preview(:'I1', 100) -> 'after' ->> 'principal_open')::numeric = 930.00, 'prévia: após 100 o saldo é 930,00 (principal 930,00, encargos 0)');
select public.t_chk(public.t_q('select count(*) from public.receivable_partials') = '0', 'a prévia não grava');
select public.partner_baixa_parcial(:'OP', :'I1', 100) ->> 'saldo';
select public.t_chk(public.t_q('select (applied_charges = 30 and applied_principal = 70)::text from public.receivable_partials') = 'true', 'juros primeiro: 30,00 de encargos e 70,00 de principal');
select public.t_chk(coalesce(public.t_q('select status from public.receivable_charges where installment_id = ''00000000-0000-0000-0000-0000000000c1'''),'open') = 'open', 'a parcela continua ABERTA');
-- 3) 30 dias depois: mora sobre o principal restante (930 × 1% = 9,30)
set test.today = '2027-01-30';
select public.t_chk((public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric = 939.30, 'um mês depois: 930,00 + mora 9,30 = 939,30 (mora só sobre o principal que sobrou)');
select public.t_chk((public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'paid_total')::numeric = 100.00 and (public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'n_partials')::int = 1, 'saldo informa total recebido e nº de parciais');
select public.partner_baixa_parcial(:'OP', :'I1', 50) ->> 'saldo';
select public.t_chk(public.t_q('select (applied_charges = 9.30 and applied_principal = 40.70)::text from (select * from public.receivable_partials order by paid_on desc, created_at desc limit 1) z') = 'true', '2º parcial: 9,30 de mora e 40,70 de principal');
select public.t_chk((public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric = 889.30, 'saldo = 889,30 (principal 889,30)');
-- 4) validações
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1', 5000)$q$) = 'exceeds_balance', 'valor maior que o saldo: exceeds_balance');
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1', 10, date '2027-01-01')$q$) = 'date_order', 'data anterior ao último parcial: date_order');
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1', 10, date '2027-03-01')$q$) like '%invalid%', 'data futura recusada');
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1', 0)$q$) = 'invalid_input', 'valor zero recusado');
-- 5) desfazer: só o último
select public.t_chk(public.t_err(format($q$select public.partner_baixa_parcial_undo(%L)$q$, public.t_q('select id from public.receivable_partials order by paid_on, created_at limit 1')::uuid)) = 'not_last', 'desfazer o 1º com o 2º existente: not_last');
select public.partner_baixa_parcial_undo(public.t_q('select id from public.receivable_partials order by paid_on desc, created_at desc limit 1')::uuid);
select public.t_chk(public.t_q('select count(*) from public.receivable_partials') = '1' and (public.partner_installments_balance(array[:'I1']::uuid[]) -> 'items' -> 0 ->> 'value')::numeric = 939.30, 'desfeito o último: saldo volta a 939,30');
-- 6) quitar o saldo fecha a parcela
select public.t_chk((public.partner_baixa_parcial(:'OP', :'I1', 939.30) ->> 'closed')::boolean, 'pagar exatamente o saldo fecha a parcela');
select public.t_chk(public.t_q('select (status = ''paid'' and paid_amount = 1039.30)::text from public.receivable_charges where installment_id = ''00000000-0000-0000-0000-0000000000c1''') = 'true', 'parcela paga com paid_amount = soma dos recebimentos (100 + 939,30)');
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c1', 10)$q$) = 'invalid_status', 'parcela já paga: sem novo parcial');
select public.t_chk(public.t_err(format($q$select public.partner_baixa_parcial_undo(%L)$q$, public.t_q('select id from public.receivable_partials order by paid_on desc, created_at desc limit 1')::uuid)) = 'invalid_status', 'parcela fechada: não desfaz');
-- 7) antecipada (I2, vence 2027-03-01, hoje 2027-01-30 = 30 dias): parcial reduz o principal com desconto
select public.t_chk((public.partner_baixa_parcial_preview(:'I2', 500) -> 'before' ->> 'value')::numeric = 970.87, 'antecipada: saldo antes = 970,87 (1000 / 1,03)');
select public.t_chk((public.partner_baixa_parcial_preview(:'I2', 500) -> 'after' ->> 'value')::numeric = 470.87, 'antecipada: após 500 o saldo é 470,87 (consistente: 970,87 - 500)');
-- 8) isolamento e permissão
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial_preview('00000000-0000-0000-0000-0000000000c2', 10)$q$) = 'not_found', 'outro fundo: not_found (prévia)');
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c2', 10)$q$) = 'not_found', 'outro fundo: not_found (baixa)');
select public.t_chk(jsonb_array_length(public.partner_installments_balance(array[:'I2']::uuid[]) -> 'items') = 0, 'outro fundo: saldo não devolve parcela alheia');
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.t_chk(public.t_err($q$select public.partner_baixa_parcial('00000000-0000-0000-0000-0000000000a0','00000000-0000-0000-0000-0000000000c2', 10)$q$) = 'forbidden', 'sem can_sign: forbidden');
reset role;
revoke all on all tables in schema public from authenticated;
revoke execute on function public._partial_replay(numeric,date,numeric,numeric,numeric,jsonb,date) from authenticated;
select public.t_chk(has_function_privilege('authenticated','public.partner_baixa_parcial(uuid,uuid,numeric,date)','execute') and not has_function_privilege('anon','public.partner_baixa_parcial(uuid,uuid,numeric,date)','execute') and not has_function_privilege('authenticated','public._partial_replay(numeric,date,numeric,numeric,numeric,jsonb,date)','execute') and not has_table_privilege('authenticated','public.receivable_partials','select'), 'ACL: RPCs só authenticated, internas só service_role, tabela sem acesso direto');
