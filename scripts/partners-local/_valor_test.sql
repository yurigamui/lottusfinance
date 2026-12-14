\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function public.t_op(n int, d date default null) returns jsonb language sql as $$ select public._op_updated_value(('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, d) $$;
create function public.t_v(n int, d date default null) returns numeric language sql as $$ select (public.t_op(n, d)->>'value')::numeric $$;
create function public.t_s(n int, d date default null) returns numeric language sql as $$ select public._series_integralized_value(('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, d) $$;
set test.today = '2026-12-11'; set test.uid = '00000000-0000-0000-0000-0000000000c1';
-- A) segurança e contrato
select public.t_chk(not has_function_privilege('authenticated','public._op_updated_value(uuid,date)','execute') and not has_function_privilege('anon','public._op_updated_value(uuid,date)','execute') and has_function_privilege('service_role','public._op_updated_value(uuid,date)','execute'), 'A1 _op_updated_value só service_role');
select public.t_chk(not has_function_privilege('authenticated','public._series_integralized_value(uuid,date)','execute') and has_function_privilege('service_role','public._series_integralized_value(uuid,date)','execute'), 'A2 _series_integralized_value só service_role');
select public.t_chk(not has_function_privilege('authenticated','public._note_chain_value(jsonb,date,date)','execute') and not has_function_privilege('anon','public._note_chain_value(jsonb,date,date)','execute') and has_function_privilege('service_role','public._note_chain_value(jsonb,date,date)','execute'), 'A3b _note_chain_value só service_role');
select public.t_chk(not has_function_privilege('authenticated','public._op_note(uuid)','execute') and not has_function_privilege('anon','public._op_note(uuid)','execute'), 'A3 _op_note sem acesso de authenticated/anon');
select public.t_chk(has_function_privilege('authenticated','public.partner_operations(text)','execute') and not has_function_privilege('anon','public.partner_operations(text)','execute') and has_function_privilege('authenticated','public.partner_series_list()','execute') and not has_function_privilege('anon','public.partner_series_list()','execute'), 'A4 grants das duas funções existentes preservados');
select public.t_chk((select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = 'public.partner_operations(text)'::regprocedure), 'A5 partner_operations segue SECURITY DEFINER, STABLE, search_path vazio');
select public.t_chk((select bool_and(p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']) from pg_proc p where p.proname in ('_op_note','_note_chain_value','_op_updated_value','_series_integralized_value') and p.pronamespace = 'public'::regnamespace), 'A6 internas SECURITY DEFINER, STABLE, search_path vazio');
select public.t_chk((select length(d) - length(replace(d, $$'updated'$$, '')) = 9 from (select pg_get_functiondef('public.partner_operations(text)'::regprocedure) d) x), 'A7 chave updated aparece uma vez no corpo');
-- B) notas comerciais (pro-rata linear por dia entre as linhas do cronograma; hoje simulado = 2026-12-11)
select public.t_chk(public.t_v(101) = round(100000 + 1000 * 26 / 30.0, 2) and public.t_op(101)->>'kind' = 'nota_comercial' and public.t_op(101)->>'freq' = 'daily', 'B1 pré mensal, juros pagos: saldo 100000 + 26/30 dos juros de dez (100866,67); freq daily');
select public.t_chk(public.t_v(101, '2026-11-15') = 100000 and public.t_v(101, '2026-11-16') = round(100000 + 1000 / 30.0, 2) and public.t_v(101, '2026-12-15') = 101000, 'B1b início do período = 100000; um dia depois cresce 1/30; em 15/12 = saldo + parcela de dez/jan vencida e a pagar (101000)');
select public.t_chk(public.t_v(102) = round(100000 + 1000 * 26 / 30.0 + 1000, 2), 'B2 parcela de 15/11 vencida e a pagar entra: 101866,67');
select public.t_chk(public.t_v(103) = round(102010 + 1020.10 * 26 / 30.0, 2) and public.t_v(103, '2026-12-14') = round(102010 + 1020.10 * 29 / 30.0, 2) and public.t_v(103, '2026-12-15') = 103030.10 and public.t_v(103, '2026-11-14') = round(101000 + 1010 * 30 / 31.0, 2), 'B3 mensal capitalizado: valor sobe todo dia; em 15/12 = closing da linha; período de 31 dias usa 31');
select public.t_chk(public.t_v(103, '2026-12-12') > public.t_v(103, '2026-12-11') and public.t_v(103, '2026-12-13') > public.t_v(103, '2026-12-12'), 'B3b valores diferentes em dias consecutivos (sem degraus)');
select public.t_chk(public.t_v(104) = round(103030.10 + 3122.52 * 72 / 92.0, 2) and public.t_v(104, '2026-09-29') = round(100000 + 3030.10 * 91 / 92.0, 2) and public.t_v(104, '2026-12-31') = 106152.62, 'B4 trimestral: pro-rata dentro do trimestre; 1º período começa em paid_at (30/06)');
select public.t_chk(public.t_v(105) = round(100000 + 12000 * 164 / 365.0, 2) and public.t_v(105, '2027-06-29') = round(100000 + 12000 * 364 / 365.0, 2) and public.t_v(105, '2027-06-30') = 112000 and public.t_v(105, '2027-07-15') = 112000, 'B5 no vencimento: cresce todo dia até 112000 e, depois da última linha, closing 0 + parcela vencida pending');
select public.t_chk(public.t_v(106, '2026-12-09') = round(1000 + 1 * 8 / 9.0, 2) and public.t_v(106, '2026-12-10') = 1001 and public.t_v(106) = 1002 and public.t_v(106, '2026-12-12') = 1003, 'B6 diário: 1º período de 9 dias começa em paid_at (01/12); depois por linha');
select public.t_chk(public.t_v(107) = round(9300 + 1002 + 93 * 6 / 41.0, 2), 'B7 Price: closing + parcela vencida a pagar + pro-rata do período seguinte');
select public.t_chk(public.t_v(108) = 101000, 'B8 linha accrual capitaliza no closing (vencida hoje): 101000');
select public.t_chk(public.t_op(109)->>'reason' = 'sem_cronograma' and public.t_op(109)->'value' = 'null'::jsonb, 'B9 cronograma vazio: null + sem_cronograma');
select public.t_chk(public.t_op(110)->>'reason' = 'erro' and public.t_op(110)->'value' = 'null'::jsonb, 'B10 RPC da nota falha: null + erro (não levanta exceção)');
select public.t_chk(public.t_op(111)->>'kind' = 'nao_paga' and public.t_op(111)->'value' = 'null'::jsonb, 'B11 não paga (aprovada): null');
select public.t_chk(public.t_op(112)->>'kind' = 'liquidada' and public.t_op(112)->'value' = 'null'::jsonb, 'B12 liquidada: null');
-- B13) notas com várias tranches
select public.t_chk(abs(public.t_v(120, '2026-02-01') - round((1073666.97 + 64042.26 + 20936.51 * 10 / 31.0) + (1820819.31 + 31924.00 * 10 / 31.0), 2)) <= 0.01, 'B13 formato 1 (cadeias independentes) em 01/02/2026: soma das cadeias (tolerância 1 centavo pelo arredondamento por cadeia); parcela pending da tranche 1 incluída');
select public.t_chk(abs(public.t_v(120, '2025-12-30') - round((1115947.48 + 21761.75 * 8 / 31.0) + (1789444.95 + 31374.36 * 4 / 27.0), 2)) <= 0.01, 'B13b formato 1 em 30/12/2025: tranche 2 liberada em 26/12 cresce desde a liberação (4/27)');
select public.t_chk(public.t_v(120, '2025-12-20') = round(1094603.48 + 21344.00 * 28 / 30.0, 2), 'B13c formato 1 antes da liberação da tranche 2 (26/12): só a cadeia da tranche 1');
select public.t_chk(public.t_v(120, '2025-10-21') = 0, 'B13d formato 1 antes de qualquer liberação: 0');
select public.t_chk(public.t_v(121) = round(5608011 + 54678 * 23 / 61.0 - 500000, 2), 'B14 formato 2 (cadeia única) com tranche 4 pendente cuja linha já venceu: subtrai 500000 (sem juros sobre ela)');
select public.t_chk(public.t_v(122) = round(5608011 + 54678 * 23 / 61.0, 2), 'B14b formato 2 com todas as tranches pagas: cadeia global, sem subtração');
select public.t_chk(public.t_v(121, '2026-11-10') = round(5058690 + 49321 * (date '2026-11-10' - date '2026-08-01') / 109.0, 2), 'B14c formato 2: pendente cuja linha ainda não venceu não é subtraída');
select public.t_chk(public.t_v(121, '2026-12-11') + 500000 = public.t_v(122, '2026-12-11'), 'B14d formato 2: diferença pendente x paga = amount da tranche');
-- C) fluxo futuro
select public.t_chk(public.t_v(201) = (select round(principal + interest, 2) from public._ff_state(('00000000-0000-0000-0000-' || lpad('201', 12, '0'))::uuid, '2026-12-11')) and public.t_v(201) between 51000 and 52000 and public.t_op(201)->>'freq' = 'daily', 'C1 fluxo futuro = principal + juros de _ff_state (dia), diário');
select public.t_chk(public.t_v(202) < public.t_v(201) and public.t_v(202) > 40000 and public.t_v(202) = (select round(principal + interest, 2) from public._ff_state(('00000000-0000-0000-0000-' || lpad('202', 12, '0'))::uuid, '2026-12-11')), 'C2 fluxo futuro com pagamento parcial: principal em aberto menor');
select public.t_chk(public.t_v(201, '2026-12-12') > public.t_v(201, '2026-12-11'), 'C3 fluxo futuro cresce dia a dia');
set test.no_index = '1';
select public.t_chk(public.t_op(203)->>'reason' = 'index_unavailable' and public.t_op(203)->'value' = 'null'::jsonb and public.t_v(201) is not null, 'C4 índice indisponível (pós): null + index_unavailable, pré segue normal');
select public.t_chk((select count(*) from public.partner_operations('all')) = 25 and (select count(*) from public.partner_operations('all') r where r->'updated'->>'reason' = 'index_unavailable') = 1, 'C5 índice indisponível não derruba a lista (25 operações do fundo A)');
set test.no_index = '0';
select public.t_chk(public.t_v(203) > 50000, 'C6 pós com índice disponível: valor');
-- D) cessão, confissão, sem instrumento (todos diários)
select public.t_chk(public.t_v(301) = round(19000 + 1000 * 21 / 90.0, 2) and public.t_v(301, '2026-11-21') = round(19000 + 1000 / 90.0, 2) and public.t_op(301)->>'freq' = 'daily', 'D1 cessão com deságio: net + (gross-net) x dias/90 (maior prazo dos itens)');
select public.t_chk(public.t_v(301, '2026-12-30') = round(19000 + 1000 * 40 / 90.0, 2) and public.t_v(301, '2027-03-01') = 20000, 'D1b cessão: apropriação limitada ao gross depois do prazo');
select public.t_chk(public.t_v(302) = 20000 and public.t_v(302, '2027-01-01') = 20000, 'D2 cessão sem deságio (net = gross): valor = net');
select public.t_chk(public.t_v(304) = 19000 and public.t_v(304, '2027-06-01') = 19000, 'D3 cessão sem itens: net_amount');
select public.t_chk(public.t_v(307) = 20000, 'D4 cessão com prazo (10 dias) já vencido: gross');
select public.t_chk(public.t_v(303) = round(30000 * power(1.02, 21 / 30.0), 2) and public.t_v(303) > 30000 and public.t_op(303)->>'kind' = 'confissao_divida', 'D5 confissão com taxa 2% a.m. (fração 0,02): principal x 1,02^(21/30)');
select public.t_chk(public.t_v(306) = 30000 and public.t_v(306, '2027-06-01') = 30000, 'D6 confissão com taxa 0: principal');
select public.t_chk(public.t_op(305)->'value' = 'null'::jsonb and public.t_op(305)->>'reason' = 'sem_dados' and public.t_op(305)->>'kind' = 'sem_instrumento', 'D7 sem instrumento: null + sem_dados');
-- E) isolamento entre fundos
select public.t_chk(public._op_updated_value('00000000-0000-0000-0000-000000000901') is null, 'E1 membro do fundo A não obtém valor de operação do fundo B');
select public.t_chk(public._op_updated_value('00000000-0000-0000-0000-000000000999') is null, 'E2 operação inexistente: null');
set test.uid = '00000000-0000-0000-0000-0000000000c3';
select public.t_chk((select count(*) from public.partner_operations('all')) = 1 and (select (r->'updated'->>'value')::numeric from public.partner_operations('all') r) = 5050, 'E3 membro do fundo B vê só a sua operação, com valor 5050');
select public.t_chk(public.t_v(101) is null and public.t_op(101) is null, 'E4 membro do fundo B chamando a função para operação do A: null');
set test.uid = '';
select public.t_chk(public.t_op(101) is null, 'E5 sem sessão: null');
select public.t_chk(public.t_err($q$select * from public.partner_operations('all')$q$) = 'not_partner', 'E6 sem sessão partner_operations segue recusando (not_partner)');
set test.uid = '00000000-0000-0000-0000-0000000000c1';
-- F) contrato de partner_operations
select public.t_chk((select count(*) from public.partner_operations('all') r where r ? 'updated') = 25, 'F1 toda operação do fundo tem a chave updated');
select public.t_chk((select count(*) from public.partner_operations('declined') r where not r ? 'status' and r ? 'updated') = 0 and (select count(*) from public.partner_operations('declined') r where not r ? 'status') = 25, 'F2 ramificação de recusadas intacta (sem updated)');
select public.t_chk((select (r->'updated'->>'value') is null from public.partner_operations('all') r where r->>'id' = '00000000-0000-0000-0000-000000000111'), 'F3 operação não paga: updated.value null na lista');
select public.t_chk((select (r->'updated'->>'value')::numeric = 101866.67 from public.partner_operations('all') r where r->>'id' = '00000000-0000-0000-0000-000000000102'), 'F4 valor na lista = valor da função');
-- G) debêntures
select public.t_chk(public.t_s(501) = 15597.09, 'G1 série individual: 10x1050 + 5x(1050/1030x1000) = 15597,09 (pendente fora)');
select public.t_chk(public.t_s(502) = 15750, 'G2 série P.U. único: 15 x 1050');
select public.t_chk(public.t_s(503) = 0 and public.t_s(504) = 0, 'G3 sem integralização paga (sem aportes / só pendente): 0');
select public.t_chk(public.t_s(505) is null, 'G4 cota FIDC: null');
select public.t_chk(public.t_s(506) = 11200, 'G5 indexador período: 10 x 1000 x 1,12');
select public.t_chk(public.t_s(501, '2026-11-15') = 15300, 'G6 em data passada: 15300');
select public.t_chk(public.t_s(501) = (select 10 * 1050 + 5 * 1000 * 1050 / 1030.0)::numeric(14,2) and (select (r->>'integralized')::numeric from public.partner_series_list() r where r->>'id' = '00000000-0000-0000-0000-000000000501') = 15000, 'G7 resgate de 4 não é deduzido (literal); integralized (soma de amount) intacto = 15000');
select public.t_chk(public._series_integralized_value('00000000-0000-0000-0000-000000000999') is null, 'G8 série inexistente: null');
select public.t_chk((select (r->>'integralized_value')::numeric from public.partner_series_list() r where r->>'id' = '00000000-0000-0000-0000-000000000501') = 15597.09 and (select count(*) from public.partner_series_list() r where r ? 'integralized_value') = 6 and (select r->'integralized_value' from public.partner_series_list() r where r->>'id' = '00000000-0000-0000-0000-000000000505') = 'null'::jsonb, 'G9 partner_series_list traz integralized_value (6 séries; cota FIDC = null); allocated e current_pu intactos') ;
select public.t_chk((select (r->>'current_pu')::numeric = 1050 and r->>'allocated' = '0' from public.partner_series_list() r where r->>'id' = '00000000-0000-0000-0000-000000000501'), 'G10 chaves existentes iguais');
\echo ---- RESULTADOS
select case when ok then 'PASSOU ' else 'FALHOU ' end || msg from public.t_r order by n;
select 'total ' || count(*) || ' · falhas ' || count(*) filter (where not ok) from public.t_r;
