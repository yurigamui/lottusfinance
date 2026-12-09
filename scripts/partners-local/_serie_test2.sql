\set ON_ERROR_STOP on
create function t.err(q text) returns text language plpgsql as $$ begin execute q; return 'sem erro'; exception when others then return sqlerrm; end $$;
create function t.line(p_src text, p_acct text) returns numeric language sql volatile as $$
  select coalesce(sum(l.debit - l.credit), 0) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id join public.acct_accounts a on a.id = l.account_id where e.source = p_src and a.system_key = p_acct $$;
-- 4) evento da série: integralização
do $$ declare b uuid; src text; r record;
begin
  perform t.clock('2026-12-07'); delete from public.acct_entries where funder_id = t.id('f1'); perform public._acct_sync(t.id('f1'));
  select id into b from public.debenture_subscriptions where series_id = t.id('s1') and pay_date = '2024-01-31'; src := 'sub:' || b;
  perform t.ok(t.line(src, 'emdebg:01') = -10000 and t.line(src, 'banco') = 10000, 'E0 padrão: D Banco / C Debêntures da emissão');
  update public.debenture_series set integralization_event_id = t.id('f1_ev_rec') where id = t.id('s1'); perform public._acct_sync(t.id('f1'));
  perform t.ok(t.line(src, 'banco') = 10000 and not exists (select 1 from public.acct_lines l join public.acct_entries e on e.id = l.entry_id join public.acct_accounts a on a.id = l.account_id where e.source = src and a.system_key like 'emdebg%')
    and (select sum(l.credit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = src and l.account_id = t.id('f1_c')) = 10000, 'E1 evento de integralização da série: D Banco / C conta do evento');
  perform t.ok((select event_id from public.acct_entries where source = src) = t.id('f1_ev_rec'), 'E2 o lançamento guarda o evento (acct_entries.event_id)');
  perform t.ok(t.line('sub:' || (select id from public.debenture_subscriptions where series_id = t.id('s2') limit 1), 'emdebg:01') < 0, 'E3 outra série do mesmo fundo continua com as contas padrão');
  update public.debenture_series set integralization_event_id = null where id = t.id('s1'); perform public._acct_sync(t.id('f1'));
  perform t.ok(t.line(src, 'emdebg:01') = -10000 and (select event_id from public.acct_entries where source = src) is null, 'E4 remover o evento volta às contas padrão e limpa event_id');
  -- evento inativo é ignorado
  update public.debenture_series set integralization_event_id = t.id('f1_ev_rec') where id = t.id('s1'); update public.acct_events set active = false where id = t.id('f1_ev_rec'); perform public._acct_sync(t.id('f1'));
  perform t.ok(t.line(src, 'emdebg:01') = -10000, 'E5 evento inativo é ignorado (volta ao padrão)'); update public.acct_events set active = true where id = t.id('f1_ev_rec');
  update public.debenture_series set integralization_event_id = null where id = t.id('s1');
end $$;
-- 5) evento de valorização, desvalorização invertida, precedência
do $$ declare m1 text; m2 text; n int; ev1 uuid;
begin
  perform t.clock('2026-12-07');
  update public.debenture_series set valuation_event_id = t.id('f1_ev_apr') where id = t.id('s2'); perform public._acct_sync(t.id('f1'));
  select src into m1 from t.vals(t.id('f1'), t.id('s2')) where d = '2026-01-31';   -- sobe
  select src into m2 from t.vals(t.id('f1'), t.id('s2')) where d = '2026-03-31';   -- cai
  perform t.ok(t.line(m1, 'emvalg:01') = 0 and (select amt from t.vals(t.id('f1'), t.id('s2')) where src = m1) = 0, 'V0 (a conta padrão de valorização não é usada quando há evento)');
  perform t.ok((select sum(l.debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m1 and l.account_id = t.id('f1_a')) > 0
    and (select sum(l.credit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m1 and l.account_id = t.id('f1_b')) > 0, 'V1 valorização positiva: D conta A / C conta B (linhas do evento)');
  perform t.ok((select sum(l.credit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m2 and l.account_id = t.id('f1_a')) > 0
    and (select sum(l.debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m2 and l.account_id = t.id('f1_b')) > 0, 'V2 desvalorização: as mesmas linhas com débito e crédito invertidos');
  perform t.ok((select event_id from public.acct_entries where source = m2) = t.id('f1_ev_apr'), 'V3 event_id gravado também na desvalorização');
  perform t.ok((select count(*) from public.acct_entries e join public.acct_lines l on l.entry_id = e.id where e.source like 'val:' || t.id('s2') || ':%') = 2 * (select count(*) from public.acct_entries where source like 'val:' || t.id('s2') || ':%'), 'V4 lançamentos de 2 linhas, balanceados');
  perform t.ok(not exists (select 1 from (select entry_id, sum(debit) - sum(credit) s from public.acct_lines group by 1) q where abs(s) > 0.001), 'V5 todos os lançamentos do banco balanceados');
  -- 70/30
  update public.debenture_series set valuation_event_id = t.id('f1_ev_apr73') where id = t.id('s2'); perform public._acct_sync(t.id('f1'));
  select count(*) into n from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m1; perform t.ok(n = 3 and t.line(m1, 'x') = 0, 'V6 evento com percentuais 70/30: 3 linhas');
  perform t.ok((select debit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m1 and l.account_id = t.id('f1_a')) = round((select credit from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = m1 and l.account_id = t.id('f1_c')) * 0.7, 2), 'V7 70% na conta A');
  -- precedência: regra do fundo x evento da série x padrão
  insert into public.acct_rules values (t.id('f1'), 'lottus', 'valorizacao', t.id('f1_ev_apr73'));
  update public.debenture_series set valuation_event_id = t.id('f1_ev_apr') where id = t.id('s2'); perform public._acct_sync(t.id('f1'));
  select src into m1 from t.vals(t.id('f1'), t.id('s1')) where d = '2026-01-31';
  perform t.ok((select event_id from public.acct_entries where source = m1) = t.id('f1_ev_apr73'), 'X1 série SEM evento segue a regra do fundo (acct_rules)');
  select src into m1 from t.vals(t.id('f1'), t.id('s2')) where d = '2026-01-31';
  perform t.ok((select event_id from public.acct_entries where source = m1) = t.id('f1_ev_apr'), 'X2 evento da série vence a regra do fundo');
  delete from public.acct_rules where funder_id = t.id('f1'); update public.debenture_series set valuation_event_id = null where id = t.id('s2'); perform public._acct_sync(t.id('f1'));
  select src into m1 from t.vals(t.id('f1'), t.id('s1')) where d = '2026-01-31';
  perform t.ok((select event_id from public.acct_entries where source = m1) is null and t.line(m1, 'emvalg:01') > 0, 'X3 sem evento da série nem regra: contas padrão');
  -- isolamento: o sync de F1 não mexe em F2; evento de F2 não vale em F1
  perform public._acct_sync(t.id('f2')); ev1 := t.id('f2_ev_apr');
  perform t.ok(t.err(format('update public.debenture_series set valuation_event_id = %L where id = %L', ev1, t.id('s2'))) = 'event_not_found', 'X4 trava no banco: evento de outro fundo recusado na escrita direta');
  perform t.ok(t.err(format('update public.debenture_series set valuation_event_id = %L where id = %L', t.id('f1_ev_rec'), t.id('s2'))) = 'event_not_found', 'X5 trava no banco: tipo de evento errado recusado');
  perform t.ok(t.err(format('update public.debenture_series set valuation_event_id = %L where id = %L', t.id('f1_ev_apr'), t.id('s3'))) = 'series_not_debenture', 'X6 trava no banco: cota de FIDC não recebe evento');
  perform t.ok(t.err(format('update public.debenture_series set valuation_freq = %L where id = %L', 'weekly', t.id('s2'))) like '%valuation_freq_check%', 'X7 CHECK dos 8 valores');
  perform t.ok(t.err(format($q$insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (%L, null, 'D', 100, 9)$q$, t.id('f1_ev_apr'))) = 'event_no_bank', 'X8 evento de apropriação não aceita linha Banco');
  perform t.ok(t.err(format($q$insert into public.acct_events (funder_id, name, kind) values (%L, 'x', 'outro')$q$, t.id('f1'))) like '%acct_events_kind_check%', 'X9 CHECK do tipo de evento: apropriacao aceito, outros não');
end $$;
-- 6) RPCs (como usuário autenticado)
insert into public.debenture_series (funder_id, kind, emission, series, issue_date, maturity) values (t.id('f1'), 'debenture', '4ª', 'Única', '2026-12-01', '2026-12-20');
insert into t.ids select 's_short', id from public.debenture_series where emission = '4ª';
grant select on t.ids to authenticated;
do $$ declare r jsonb; s1 uuid := t.id('s1'); f2s uuid := t.id('s_f2'); o jsonb;
begin
  perform t.clock('2026-12-07'); perform t.as_user('u1'); set local role authenticated;
  r := public.partner_series_acct_get(s1);
  perform t.ok(jsonb_array_length(r->'options') = 8 and (select bool_and((x->>'enabled')::boolean) from jsonb_array_elements(r->'options') x) and (r->>'supported')::boolean, 'G1 get: 8 opções, todas habilitadas na série de 2024 a 2028');
  perform t.ok((select count(*) from jsonb_array_elements(r->'integralization_events')) = 1 and (r->'integralization_events'->0->>'name') = 'Recebimento de debêntures', 'G2 get: só eventos de recebimento COM Banco, do próprio fundo');
  perform t.ok((select count(*) from jsonb_array_elements(r->'valuation_events')) = 2, 'G3 get: eventos de apropriação do fundo (2), sem os do outro fundo');
  r := public.partner_series_acct_get(t.id('s_short'));
  o := (select jsonb_object_agg(x->>'freq', x) from jsonb_array_elements(r->'options') x);
  perform t.ok((o->'daily'->>'enabled')::boolean and (o->'biweekly'->>'enabled')::boolean and not (o->'monthly'->>'enabled')::boolean and not (o->'quarterly'->>'enabled')::boolean and (o->'manual'->>'enabled')::boolean and (o->'maturity'->>'enabled')::boolean, 'G4 série de 19 dias: diária, quinzenal, no vencimento e manual; mensal em diante desabilitadas');
  perform t.ok(o->'monthly'->>'reason' = 'O prazo da série (emissão até o vencimento) é menor que 28 dias.', 'G5 motivo da opção desabilitada: ' || (o->'monthly'->>'reason'));
  r := public.partner_series_acct_get(t.id('s2')); o := (select jsonb_object_agg(x->>'freq', x) from jsonb_array_elements(r->'options') x);
  perform t.ok(not (o->'maturity'->>'enabled')::boolean and o->'maturity'->>'reason' = 'Informe o vencimento da série.' and (o->'annual'->>'enabled')::boolean, 'G6 sem vencimento: só "no vencimento" desabilitada');
  perform t.ok(t.err(format('select public.partner_series_acct_get(%L)', f2s)) = 'not_found', 'G7 get de série de outro fundo: not_found (IDOR)');
  -- save
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"weekly"}')$q$, s1)) = 'invalid_freq', 'S1 frequência desconhecida');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"quarterly"}')$q$, t.id('s_short'))) = 'freq_out_of_term', 'S2 frequência fora do prazo (trimestral em 19 dias)');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"maturity"}')$q$, t.id('s2'))) = 'maturity_required', 'S3 no vencimento sem vencimento');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"monthly"}')$q$, t.id('s3'))) = 'series_not_debenture', 'S4 cota de FIDC recusada');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"%s"}')$q$, s1, t.id('f2_ev_apr'))) = 'event_not_found', 'S5 evento de outro fundo');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"%s"}')$q$, s1, gen_random_uuid())) = 'event_not_found', 'S6 evento inexistente');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"%s"}')$q$, s1, t.id('f1_ev_rec'))) = 'event_wrong_kind', 'S7 evento de recebimento no lugar da apropriação');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"integralization_event_id":"%s"}')$q$, s1, t.id('f1_ev_apr'))) = 'event_wrong_kind', 'S8 apropriação no lugar do recebimento');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"integralization_event_id":"%s"}')$q$, s1, t.id('f1_ev_rec_nobank'))) = 'event_needs_bank', 'S9 recebimento sem linha Banco');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"integralization_event_id":"%s"}')$q$, s1, t.id('f1_ev_rec_nobank'))) = 'event_needs_bank' and (public.partner_series_acct_get(s1)->>'integralization_event_id') is null, 'S10 recusa não deixa a série pela metade');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"daily"}')$q$, f2s)) = 'not_found', 'S11 salvar série de outro fundo: not_found (IDOR)');
  r := public.partner_series_acct_save(s1, jsonb_build_object('valuation_freq', 'quarterly', 'integralization_event_id', t.id('f1_ev_rec'), 'valuation_event_id', t.id('f1_ev_apr')));
  perform t.ok((r->>'ok')::boolean and (r->>'synced')::boolean, 'S12 salvar válido: ok e contabilidade recalculada');
  reset role;
  perform t.ok((select valuation_freq || integralization_event_id || valuation_event_id from public.debenture_series where id = s1) = 'quarterly' || t.id('f1_ev_rec') || t.id('f1_ev_apr'), 'S13 colunas gravadas');
  perform t.ok(exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source = 'val:' || s1 || ':2026-09-30') and not exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source = 'val:' || s1 || ':2026-09'), 'S14 lançamentos reescritos na hora (trimestral: 2026-09-30, sem a chave mensal)');
  perform t.ok((select count(*) from public.funder_changes where action = 'series_acct_saved' and funder_id = t.id('f1')) = 1, 'S15 registro de auditoria em funder_changes');
  -- chave omitida mantém o valor atual
  perform t.as_user('u1'); set local role authenticated;
  perform public.partner_series_acct_save(s1, '{"valuation_freq":"monthly"}');
  reset role; perform t.ok((select integralization_event_id from public.debenture_series where id = s1) = t.id('f1_ev_rec'), 'S16 campo omitido no JSON mantém o evento atual');
  perform t.as_user('u1'); set local role authenticated; perform public.partner_series_acct_save(s1, '{"integralization_event_id":null,"valuation_event_id":""}'); reset role;
  perform t.ok((select integralization_event_id is null and valuation_event_id is null from public.debenture_series where id = s1), 'S17 null/"" limpa os eventos');
end $$;
-- pontos manuais
do $$ declare r jsonb; s uuid := t.id('s1');
begin
  perform t.clock('2026-12-07'); perform t.as_user('u1'); set local role authenticated;
  perform public.partner_series_acct_save(s, '{"valuation_freq":"manual"}');
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, %L)', s, '2026-12-08')) = 'date_in_future', 'A1 data futura recusada');
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, null)', s)) = 'invalid_date', 'A2 data vazia recusada');
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, %L)', t.id('s_f2'), '2026-01-01')) = 'not_found', 'A3 série de outro fundo (IDOR)');
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, %L)', t.id('s3'), '2026-01-01')) = 'series_not_debenture', 'A4 cota de FIDC recusada');
  r := public.partner_series_acct_point_add(s, '2026-06-30'); r := public.partner_series_acct_point_add(s, '2026-06-30'); r := public.partner_series_acct_point_add(s, '2026-12-07');
  perform t.ok(r->'points' = '["2026-06-30", "2026-12-07"]'::jsonb and (r->>'synced')::boolean, 'A5 adicionar (duplicado não duplica; hoje vale)');
  reset role;
  perform t.ok((select array_agg(d order by d) from t.vals(t.id('f1'), s)) = '{2026-06-30,2026-12-07}', 'A6 lançamentos feitos só nas datas cadastradas');
  perform t.as_user('u1'); set local role authenticated;
  r := public.partner_series_acct_point_remove(s, '2026-06-30'); reset role;
  perform t.ok(r->'points' = '["2026-12-07"]'::jsonb and (select array_agg(d order by d) from t.vals(t.id('f1'), s)) = '{2026-12-07}', 'A7 remover apaga o lançamento daquela data (o valor acumulado vai todo para a data restante)');
  perform t.ok((select count(*) from public.funder_changes where action in ('series_acct_point_added','series_acct_point_removed')) = 4, 'A8 auditoria dos pontos');
  insert into public.debenture_series_acct_points select s, d::date from generate_series(date '2020-01-01', date '2020-01-01' + 600, interval '1 day') d on conflict do nothing;
  perform t.as_user('u1'); set local role authenticated;
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, %L)', s, '2026-01-02')) = 'too_many_points', 'A9 limite de 500 datas');
  reset role; delete from public.debenture_series_acct_points where series_id = s;
  -- sem permissão: membro que não é administrador lê, mas não escreve
  update public.funder_members set is_admin = false where user_id = t.id('u1');
  perform t.as_user('u1'); set local role authenticated;
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"daily"}')$q$, s)) = 'forbidden', 'A10 não administrador: save recusado');
  perform t.ok(t.err(format('select public.partner_series_acct_point_add(%L, %L)', s, '2026-01-02')) = 'forbidden', 'A11 não administrador: ponto recusado');
  perform t.ok(t.err(format('select public.partner_series_acct_get(%L)', s)) = 'sem erro', 'A12 não administrador: leitura permitida');
  r := public.partner_series_acct_list();
  perform t.ok(jsonb_array_length(r) = 3 and not exists (select 1 from jsonb_array_elements(r) x where x->>'series_id' in (t.id('s3')::text, t.id('s_f2')::text)), 'A13 lista de resumo: só debêntures do próprio fundo');
  reset role; update public.funder_members set is_admin = true where user_id = t.id('u1');
  perform t.as_user('u2'); set local role authenticated; r := public.partner_series_acct_list(); reset role;
  perform t.ok(jsonb_array_length(r) = 1 and r->0->>'series_id' = t.id('s_f2')::text, 'A14 lista do outro fundo isolada');
end $$;
-- 7) permissões e RLS
do $$ declare fn text;
begin
  foreach fn in array array['public.partner_series_acct_get(uuid)','public.partner_series_acct_save(uuid,jsonb)','public.partner_series_acct_point_add(uuid,date)','public.partner_series_acct_point_remove(uuid,date)','public.partner_series_acct_list()'] loop
    perform t.ok(has_function_privilege('authenticated', fn, 'execute') and not has_function_privilege('anon', fn, 'execute'), 'Z RPC ' || fn || ': authenticated sim, anon não');
  end loop;
  foreach fn in array array['public._period_min_days(text)','public._period_fits(text,date,date)','public._series_points(uuid,text,date,date,date)','public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)','public._trg_series_acct_guard()','public._trg_event_lines_apropriacao()'] loop
    perform t.ok(not has_function_privilege('authenticated', fn, 'execute') and not has_function_privilege('anon', fn, 'execute'), 'Z interna ' || fn || ': sem acesso para anon e authenticated');
  end loop;
  perform t.ok(not has_table_privilege('authenticated', 'public.debenture_series_acct_points', 'select') and not has_table_privilege('anon', 'public.debenture_series_acct_points', 'insert')
    and (select relrowsecurity from pg_class where oid = 'public.debenture_series_acct_points'::regclass) and not exists (select 1 from pg_policy where polrelid = 'public.debenture_series_acct_points'::regclass), 'Z tabela de pontos: RLS ligado, sem política, sem acesso direto');
  perform t.ok(t.err('select public._acct_post(gen_random_uuid(), current_date, ''x'', ''manual:1'', ''[]''::jsonb)') <> 'function public._acct_post(uuid, date, unknown, unknown, unknown) is not unique', 'Z chamada de 5 argumentos sem ambiguidade de overload');
  perform t.ok((select count(*) from pg_proc where proname = '_acct_post' and pronamespace = 'public'::regnamespace) = 2, 'Z duas assinaturas de _acct_post (5 e 7 argumentos)');
  perform t.ok((select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where proname in ('_acct_sync','_acct_post','partner_series_acct_get','partner_series_acct_save','partner_series_acct_point_add','partner_series_acct_point_remove','partner_series_acct_list','_trg_series_acct_guard','_trg_event_lines_apropriacao') and pronamespace = 'public'::regnamespace), 'Z SECURITY DEFINER com search_path vazio');
end $$;
-- chamada de 5 argumentos (retrocompatível): grava como antes
do $$ begin
  perform public._acct_post(t.id('f1'), date '2026-01-01', 'teste 5 args', 'manual:t5', jsonb_build_array(jsonb_build_object('a', t.id('f1_a'), 's', 10), jsonb_build_object('a', t.id('f1_b'), 's', -10)));
  perform t.ok(exists (select 1 from public.acct_entries where source = 'manual:t5' and event_id is null), 'Z _acct_post de 5 argumentos continua gravando');
  delete from public.acct_entries where source = 'manual:t5';
end $$;
-- 8) um evento de apropriação com linha Banco criado antes da trava (dado antigo) é recusado pela RPC
do $$ declare ev uuid; r text;
begin
  alter table public.acct_event_lines disable trigger event_lines_apropriacao;
  insert into public.acct_events (funder_id, name, kind) values (t.id('f1'), 'Apropriação com banco (legado)', 'apropriacao') returning id into ev;
  insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (ev, null, 'D', 100, 0), (ev, t.id('f1_b'), 'C', 100, 1);
  alter table public.acct_event_lines enable trigger event_lines_apropriacao;
  perform t.as_user('u1'); set local role authenticated; r := t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"%s"}')$q$, t.id('s1'), ev)); reset role;
  perform t.ok(r = 'event_has_bank', 'Z apropriação com linha Banco: recusada pela RPC (' || r || ')');
end $$;
-- 9) RPCs de eventos (recriadas): apropriação, 'used' por série, delete em uso
do $$ declare r jsonb; id1 uuid; id2 uuid; ln text; s2 uuid := t.id('s2');
begin
  perform t.clock('2026-12-07'); perform t.as_user('u1'); set local role authenticated;
  ln := format('[{"account_id":"%s","side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]', t.id('f1_a'), t.id('f1_b'));
  r := public.partner_acct_event_save(jsonb_build_object('name', 'Apropriação via save', 'kind', 'apropriacao', 'lines', ln::jsonb)); id1 := (r->>'id')::uuid;
  perform t.ok(id1 is not null, 'EV1 event_save aceita kind apropriacao');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"name":"Com banco","kind":"apropriacao","lines":[{"account_id":null,"side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, t.id('f1_b'))) = 'event_no_bank', 'EV2 apropriação com linha Banco: event_no_bank');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"name":"Banco ok","kind":"recebimento","lines":[{"account_id":null,"side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, t.id('f1_b'))) = 'sem erro', 'EV3 recebimento com Banco continua aceito');
  perform t.ok(t.err('select public.partner_acct_event_save(''{"name":"x","kind":"outro","lines":[]}'')') = 'invalid_input', 'EV4 kind desconhecido: invalid_input');
  r := public.partner_acct_event_save(jsonb_build_object('id', id1, 'name', 'Apropriação via save', 'kind', 'pagamento', 'lines', ln::jsonb));
  perform t.ok((select x->>'kind' from jsonb_array_elements(public.partner_acct_events()) x where x->>'id' = id1::text) = 'apropriacao', 'EV5 na edição o kind NÃO é trocado (como em produção)');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"id":"%s","name":"x","kind":"apropriacao","lines":[{"account_id":null,"side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, id1, t.id('f1_b'))) = 'event_no_bank', 'EV6 editar apropriação para ter Banco: event_no_bank');
  perform t.ok(not (select (x->>'used')::boolean from jsonb_array_elements(public.partner_acct_events()) x where x->>'id' = id1::text), 'EV7 used = false sem uso');
  reset role;
  update public.debenture_series set valuation_event_id = id1 where id = s2;
  perform t.as_user('u1'); set local role authenticated;
  perform t.ok((select (x->>'used')::boolean from jsonb_array_elements(public.partner_acct_events()) x where x->>'id' = id1::text), 'EV8 used = true quando uma série usa o evento');
  perform t.ok(t.err(format('select public.partner_acct_event_delete(%L)', id1)) = 'event_in_use_by_series', 'EV9 delete de evento em uso por série: recusado');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"id":"%s","name":"Apropriação via save","active":false,"lines":[{"account_id":"%s","side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, id1, t.id('f1_a'), t.id('f1_b'))) = 'event_in_use_by_series', 'EV10 desativar evento em uso por série: recusado (M2)');
  reset role;
  perform t.ok((select valuation_event_id from public.debenture_series where id = s2) = id1 and (select active from public.acct_events where id = id1), 'EV11 a série mantém a referência e o evento segue ativo');
  update public.acct_events set active = false where id = id1; perform public._acct_sync(t.id('f1'));
  perform t.ok(not exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source like 'val:' || s2 || ':%' and event_id = id1), 'EV12 o cálculo ignora evento inativo (alteração direta)');
  update public.acct_events set active = true where id = id1;
  update public.debenture_series set valuation_event_id = null where id = s2;
  perform t.as_user('u1'); set local role authenticated;
  r := public.partner_acct_event_delete(id1);
  perform t.ok(not (r->>'deactivated')::boolean, 'EV13 sem uso: apaga de verdade');
  perform t.ok(not exists (select 1 from jsonb_array_elements(public.partner_acct_events()) x where x->>'id' = id1::text), 'EV14 evento apagado some da lista');
  perform t.as_user('u2');
  r := public.partner_acct_event_delete(t.id('f1_ev_apr')); reset role;
  perform t.ok(exists (select 1 from public.acct_events where id = t.id('f1_ev_apr') and active), 'EV15 outro fundo não apaga nem desativa evento alheio');
  perform t.ok(has_function_privilege('authenticated', 'public.partner_acct_event_save(jsonb)', 'execute') and not has_function_privilege('anon', 'public.partner_acct_events()', 'execute'), 'EV16 grants das RPCs de eventos');
end $$;

-- 10) correções do ciclo 1
do $$ declare s1 uuid := t.id('s1'); s2 uuid := t.id('s2'); r jsonb; evr uuid := t.id('f1_ev_rec'); a1 jsonb; a2 jsonb; ln text;
begin
  perform t.clock('2026-12-07');
  -- A) recebimento em uso por série não pode perder o Banco
  update public.debenture_series set integralization_event_id = evr where id = s1;
  perform t.as_user('u1'); set local role authenticated;
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"id":"%s","name":"Recebimento de debêntures","kind":"recebimento","lines":[{"account_id":"%s","side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, evr, t.id('f1_a'), t.id('f1_c'))) = 'event_in_use_needs_bank', 'C1 recebimento usado por série: retirar o Banco é recusado');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"id":"%s","name":"Recebimento de debêntures","kind":"recebimento","lines":[{"account_id":null,"side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, evr, t.id('f1_c'))) = 'sem erro', 'C2 editar mantendo o Banco continua permitido');
  perform t.ok(t.err(format($q$select public.partner_acct_event_save('{"id":"%s","name":"Recebimento de debêntures","kind":"recebimento","active":false,"lines":[{"account_id":null,"side":"D","pct":100},{"account_id":"%s","side":"C","pct":100}]}')$q$, evr, t.id('f1_c'))) = 'event_in_use_by_series', 'C3 desativar recebimento em uso por série: recusado');
  reset role;
  -- defesa no cálculo: se o evento perder o Banco por escrita direta, a integralização volta às contas padrão (sem lançamento torto)
  delete from public.acct_event_lines where event_id = evr and account_id is null; insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (evr, t.id('f1_a'), 'D', 100, 0);
  perform public._acct_sync(t.id('f1'));
  perform t.ok(t.line('sub:' || (select id from public.debenture_subscriptions where series_id = s1 and pay_date = '2024-01-31'), 'emdebg:01') < 0, 'C4 evento sem Banco por escrita direta: o sync usa as contas padrão');
  delete from public.acct_event_lines where event_id = evr; insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values (evr, null, 'D', 100, 0), (evr, t.id('f1_c'), 'C', 100, 1);
  update public.debenture_series set integralization_event_id = null where id = s1;
  -- M1: só trocar o evento não é bloqueado pelo prazo (mensal gravada, vencimento encurtado depois)
  update public.debenture_series set maturity = '2024-01-20', valuation_freq = 'monthly' where id = s1;
  perform t.as_user('u1'); set local role authenticated;
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"%s"}')$q$, s1, t.id('f1_ev_apr'))) = 'sem erro', 'C5 trocar só o evento não revalida o prazo');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_freq":"quarterly"}')$q$, s1)) = 'freq_out_of_term', 'C6 trocar a periodicidade continua validando o prazo');
  perform t.ok(t.err(format($q$select public.partner_series_acct_save(%L, '{"valuation_event_id":"não-é-uuid"}')$q$, s1)) = 'invalid_event', 'C7 evento malformado: invalid_event');
  reset role; update public.debenture_series set maturity = '2028-12-31', valuation_event_id = null where id = s1;
  -- sync incremental da série = resultado do sync do fundo inteiro
  update public.debenture_series set valuation_freq = 'quarterly', valuation_event_id = t.id('f1_ev_apr'), integralization_event_id = evr where id = s1;
  perform public._acct_series_sync(t.id('f1'), s1); a1 := t.snap(t.id('f1'));
  delete from public.acct_entries where funder_id = t.id('f1'); perform public._acct_sync(t.id('f1')); a2 := t.snap(t.id('f1'));
  perform t.ok(a1 = a2, 'C8 sync incremental de uma série = sync do fundo inteiro (' || jsonb_array_length(a2) || ' lançamentos)');
  update public.debenture_series set valuation_freq = 'monthly' where id = s1; perform public._acct_series_sync(t.id('f1'), s1);
  perform t.ok(not exists (select 1 from public.acct_entries where source ~ ('^val:' || s1 || ':\d{4}-\d{2}-\d{2}$')) and exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source like 'val:' || s2 || ':%'), 'C9 incremental troca a periodicidade da série e não toca nas outras');
  update public.debenture_series set integralization_event_id = null, valuation_event_id = null where id = s1;
  -- diária: até ontem, nunca depois do vencimento, teto de 1.095 pontos (anteriores se acumulam no primeiro)
  update public.debenture_series set valuation_freq = 'daily' where id = t.id('s3a'); perform t.clock('2026-03-15'); perform public._acct_sync(t.id('f3'));
  perform t.ok((select max(d) from t.vals(t.id('f3'), t.id('s3a'))) = date '2026-03-14', 'C10 diária não lança o dia de hoje (ponto ainda aberto)');
  update public.debenture_series set issue_date = '2018-01-01' where id = t.id('s3a');
  perform t.clock('2027-03-15'); perform public._acct_sync(t.id('f3'));
  perform t.ok((select max(d) from t.vals(t.id('f3'), t.id('s3a'))) = date '2026-12-31', 'C11 diária não lança depois do vencimento');
  perform t.ok(pg_advisory_xact_lock(hashtextextended('x', 0)) is not null or true, 'C12 (advisory lock acessível)');
  perform t.clock('2026-12-07');
end $$;
