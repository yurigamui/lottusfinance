-- Testes da migração 20261208120000 (série: evento de integralização, evento de valorização e periodicidade). Postgres LOCAL.
\set ON_ERROR_STOP on
-- 1) REGRESSÃO: padrões (sem evento, mensal) = comportamento de produção, em vários relógios (fim de mês, 29/02, virada de ano, 1º do mês)
do $$ declare d text;
begin
  foreach d in array array['2026-12-07','2026-12-31','2027-01-01','2026-06-30','2026-07-01','2025-04-30','2026-03-15','2028-02-28','2028-02-29','2028-03-01','2024-02-29','2024-01-31'] loop
    perform t.ok(t.cmp(t.id('f1'), d), 'R1 regressão mensal idêntica à produção, relógio ' || d);
  end loop;
  perform t.ok(t.cmp(t.id('f2'), '2026-12-07'), 'R2 regressão no fundo F2');
  perform t.clock('2026-12-07'); delete from public.acct_entries where funder_id = t.id('f1'); perform public._acct_sync(t.id('f1'));
  perform t.ok((select count(*) from public.acct_entries where funder_id = t.id('f1') and source ~ '^val:[^:]+:\d{4}-\d{2}$') > 0 and not exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source ~ '^val:[^:]+:\d{4}-\d{2}-\d{2}$'), 'R3 sources mensais continuam val:<série>:<AAAA-MM>');
  perform t.ok(exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source like 'red:%') and exists (select 1 from public.acct_entries where funder_id = t.id('f1') and source like 'sub:%'), 'R4 integralização e resgate seguem lançados');
  perform t.ok((select count(*) from t.vals(t.id('f1'), t.id('s3'))) > 0, 'R5 cota de FIDC segue valorizada mensalmente');
end $$;
-- 2) funções de regra
do $$ begin
  perform t.ok(public._period_fits('daily', '2026-01-01', '2026-01-02') and not public._period_fits('daily', '2026-01-01', '2026-01-01'), 'P1 diária precisa de >= 1 dia');
  perform t.ok(public._period_fits('biweekly', '2026-01-01', '2026-01-16') and not public._period_fits('biweekly', '2026-01-01', '2026-01-15'), 'P2 quinzenal >= 15 dias');
  perform t.ok(public._period_fits('monthly', '2026-01-01', '2026-01-29') and not public._period_fits('monthly', '2026-01-01', '2026-01-28'), 'P3 mensal >= 28 dias');
  perform t.ok(public._period_fits('quarterly', '2026-01-01', '2026-04-01') and not public._period_fits('quarterly', '2026-01-01', '2026-03-31'), 'P4 trimestral >= 90 dias');
  perform t.ok(public._period_fits('semiannual', '2026-01-01', '2026-06-30') and not public._period_fits('semiannual', '2026-01-01', '2026-06-29'), 'P5 semestral >= 180 dias');
  perform t.ok(public._period_fits('annual', '2026-01-01', '2027-01-01') and not public._period_fits('annual', '2026-01-01', '2026-12-31'), 'P6 anual >= 365 dias');
  perform t.ok(public._period_fits('maturity', '2026-01-01', '2026-01-02') and not public._period_fits('maturity', '2026-01-01', null), 'P7 no vencimento exige vencimento');
  perform t.ok(public._period_fits('manual', '2026-01-01', '2026-01-01') and public._period_fits('manual', null, null), 'P8 manual sempre cabe');
  perform t.ok(public._period_fits('annual', '2026-01-01', null) and public._period_fits('daily', null, null), 'P9 sem vencimento: tudo, menos no vencimento');
  perform t.ok(not public._period_fits('weekly', '2026-01-01', '2030-01-01') and not public._period_fits('daily', '2026-02-01', '2026-01-01'), 'P10 valor desconhecido e vencimento antes da emissão não cabem');
end $$;
-- paridade cliente x servidor: a tabela abaixo foi gerada pela função freqFits de apps/partners/js/series.js (120 casos)
do $$ declare n int; bad int;
begin
  select count(*), count(*) filter (where public._period_fits(f, s, e) is distinct from esperado) into n, bad from (values
  ('daily', date '2026-01-01', null::date, true),
  ('daily', date '2026-01-01', date '2025-12-31', false),
  ('daily', date '2026-01-01', date '2026-01-01', false),
  ('daily', date '2026-01-01', date '2026-01-02', true),
  ('daily', date '2026-01-01', date '2026-01-15', true),
  ('daily', date '2026-01-01', date '2026-01-16', true),
  ('daily', date '2026-01-01', date '2026-01-28', true),
  ('daily', date '2026-01-01', date '2026-01-29', true),
  ('daily', date '2026-01-01', date '2026-03-31', true),
  ('daily', date '2026-01-01', date '2026-04-01', true),
  ('daily', date '2026-01-01', date '2026-06-29', true),
  ('daily', date '2026-01-01', date '2026-06-30', true),
  ('daily', date '2026-01-01', date '2026-12-31', true),
  ('daily', date '2026-01-01', date '2027-01-01', true),
  ('daily', date '2026-01-01', date '2027-01-02', true),
  ('biweekly', date '2026-01-01', null::date, true),
  ('biweekly', date '2026-01-01', date '2025-12-31', false),
  ('biweekly', date '2026-01-01', date '2026-01-01', false),
  ('biweekly', date '2026-01-01', date '2026-01-02', false),
  ('biweekly', date '2026-01-01', date '2026-01-15', false),
  ('biweekly', date '2026-01-01', date '2026-01-16', true),
  ('biweekly', date '2026-01-01', date '2026-01-28', true),
  ('biweekly', date '2026-01-01', date '2026-01-29', true),
  ('biweekly', date '2026-01-01', date '2026-03-31', true),
  ('biweekly', date '2026-01-01', date '2026-04-01', true),
  ('biweekly', date '2026-01-01', date '2026-06-29', true),
  ('biweekly', date '2026-01-01', date '2026-06-30', true),
  ('biweekly', date '2026-01-01', date '2026-12-31', true),
  ('biweekly', date '2026-01-01', date '2027-01-01', true),
  ('biweekly', date '2026-01-01', date '2027-01-02', true),
  ('monthly', date '2026-01-01', null::date, true),
  ('monthly', date '2026-01-01', date '2025-12-31', false),
  ('monthly', date '2026-01-01', date '2026-01-01', false),
  ('monthly', date '2026-01-01', date '2026-01-02', false),
  ('monthly', date '2026-01-01', date '2026-01-15', false),
  ('monthly', date '2026-01-01', date '2026-01-16', false),
  ('monthly', date '2026-01-01', date '2026-01-28', false),
  ('monthly', date '2026-01-01', date '2026-01-29', true),
  ('monthly', date '2026-01-01', date '2026-03-31', true),
  ('monthly', date '2026-01-01', date '2026-04-01', true),
  ('monthly', date '2026-01-01', date '2026-06-29', true),
  ('monthly', date '2026-01-01', date '2026-06-30', true),
  ('monthly', date '2026-01-01', date '2026-12-31', true),
  ('monthly', date '2026-01-01', date '2027-01-01', true),
  ('monthly', date '2026-01-01', date '2027-01-02', true),
  ('quarterly', date '2026-01-01', null::date, true),
  ('quarterly', date '2026-01-01', date '2025-12-31', false),
  ('quarterly', date '2026-01-01', date '2026-01-01', false),
  ('quarterly', date '2026-01-01', date '2026-01-02', false),
  ('quarterly', date '2026-01-01', date '2026-01-15', false),
  ('quarterly', date '2026-01-01', date '2026-01-16', false),
  ('quarterly', date '2026-01-01', date '2026-01-28', false),
  ('quarterly', date '2026-01-01', date '2026-01-29', false),
  ('quarterly', date '2026-01-01', date '2026-03-31', false),
  ('quarterly', date '2026-01-01', date '2026-04-01', true),
  ('quarterly', date '2026-01-01', date '2026-06-29', true),
  ('quarterly', date '2026-01-01', date '2026-06-30', true),
  ('quarterly', date '2026-01-01', date '2026-12-31', true),
  ('quarterly', date '2026-01-01', date '2027-01-01', true),
  ('quarterly', date '2026-01-01', date '2027-01-02', true),
  ('semiannual', date '2026-01-01', null::date, true),
  ('semiannual', date '2026-01-01', date '2025-12-31', false),
  ('semiannual', date '2026-01-01', date '2026-01-01', false),
  ('semiannual', date '2026-01-01', date '2026-01-02', false),
  ('semiannual', date '2026-01-01', date '2026-01-15', false),
  ('semiannual', date '2026-01-01', date '2026-01-16', false),
  ('semiannual', date '2026-01-01', date '2026-01-28', false),
  ('semiannual', date '2026-01-01', date '2026-01-29', false),
  ('semiannual', date '2026-01-01', date '2026-03-31', false),
  ('semiannual', date '2026-01-01', date '2026-04-01', false),
  ('semiannual', date '2026-01-01', date '2026-06-29', false),
  ('semiannual', date '2026-01-01', date '2026-06-30', true),
  ('semiannual', date '2026-01-01', date '2026-12-31', true),
  ('semiannual', date '2026-01-01', date '2027-01-01', true),
  ('semiannual', date '2026-01-01', date '2027-01-02', true),
  ('annual', date '2026-01-01', null::date, true),
  ('annual', date '2026-01-01', date '2025-12-31', false),
  ('annual', date '2026-01-01', date '2026-01-01', false),
  ('annual', date '2026-01-01', date '2026-01-02', false),
  ('annual', date '2026-01-01', date '2026-01-15', false),
  ('annual', date '2026-01-01', date '2026-01-16', false),
  ('annual', date '2026-01-01', date '2026-01-28', false),
  ('annual', date '2026-01-01', date '2026-01-29', false),
  ('annual', date '2026-01-01', date '2026-03-31', false),
  ('annual', date '2026-01-01', date '2026-04-01', false),
  ('annual', date '2026-01-01', date '2026-06-29', false),
  ('annual', date '2026-01-01', date '2026-06-30', false),
  ('annual', date '2026-01-01', date '2026-12-31', false),
  ('annual', date '2026-01-01', date '2027-01-01', true),
  ('annual', date '2026-01-01', date '2027-01-02', true),
  ('maturity', date '2026-01-01', null::date, false),
  ('maturity', date '2026-01-01', date '2025-12-31', true),
  ('maturity', date '2026-01-01', date '2026-01-01', true),
  ('maturity', date '2026-01-01', date '2026-01-02', true),
  ('maturity', date '2026-01-01', date '2026-01-15', true),
  ('maturity', date '2026-01-01', date '2026-01-16', true),
  ('maturity', date '2026-01-01', date '2026-01-28', true),
  ('maturity', date '2026-01-01', date '2026-01-29', true),
  ('maturity', date '2026-01-01', date '2026-03-31', true),
  ('maturity', date '2026-01-01', date '2026-04-01', true),
  ('maturity', date '2026-01-01', date '2026-06-29', true),
  ('maturity', date '2026-01-01', date '2026-06-30', true),
  ('maturity', date '2026-01-01', date '2026-12-31', true),
  ('maturity', date '2026-01-01', date '2027-01-01', true),
  ('maturity', date '2026-01-01', date '2027-01-02', true),
  ('manual', date '2026-01-01', null::date, true),
  ('manual', date '2026-01-01', date '2025-12-31', true),
  ('manual', date '2026-01-01', date '2026-01-01', true),
  ('manual', date '2026-01-01', date '2026-01-02', true),
  ('manual', date '2026-01-01', date '2026-01-15', true),
  ('manual', date '2026-01-01', date '2026-01-16', true),
  ('manual', date '2026-01-01', date '2026-01-28', true),
  ('manual', date '2026-01-01', date '2026-01-29', true),
  ('manual', date '2026-01-01', date '2026-03-31', true),
  ('manual', date '2026-01-01', date '2026-04-01', true),
  ('manual', date '2026-01-01', date '2026-06-29', true),
  ('manual', date '2026-01-01', date '2026-06-30', true),
  ('manual', date '2026-01-01', date '2026-12-31', true),
  ('manual', date '2026-01-01', date '2027-01-01', true),
  ('manual', date '2026-01-01', date '2027-01-02', true)
  ) v(f, s, e, esperado);
  perform t.ok(n = 120 and bad = 0, 'P11 _period_fits igual à função da tela em ' || n || ' casos (divergências: ' || bad || ')');
end $$;
-- 3) cada periodicidade, com relógio simulado (F3: um lote de R$ 1.000 em 20/12/2025; P.U. = 1000 * 1,0004^dias)
create function t.setfreq(p_freq text, p_today text) returns void language plpgsql as $$
begin
  update public.debenture_series set valuation_freq = p_freq where id = t.id('s3a');
  perform t.clock(p_today); perform public._acct_sync(t.id('f3'));
end $$;
-- datas esperadas por fórmula independente (filtro dia a dia)
create function t.expect(p_freq text, p_from date, p_to date, p_mat date) returns setof date language sql as $$
  select d::date from generate_series(p_from, p_to, interval '1 day') d
   where case p_freq when 'daily' then true
     when 'biweekly' then extract(day from d) = 15 or d::date = (date_trunc('month', d) + interval '1 month - 1 day')::date
     when 'monthly' then d::date = (date_trunc('month', d) + interval '1 month - 1 day')::date
     when 'quarterly' then d::date = (date_trunc('month', d) + interval '1 month - 1 day')::date and extract(month from d) in (3,6,9,12)
     when 'semiannual' then d::date = (date_trunc('month', d) + interval '1 month - 1 day')::date and extract(month from d) in (6,12)
     when 'annual' then d::date = (date_trunc('month', d) + interval '1 month - 1 day')::date and extract(month from d) = 12
     when 'maturity' then d::date = p_mat else false end $$;
create function t.got() returns date[] language sql volatile as $$ select coalesce(array_agg(d order by d), '{}') from t.vals(t.id('f3'), t.id('s3a')) $$;
create function t.cum(p_to date) returns numeric language sql volatile as $$ select round(1 * public._lot_pu(t.id('s3a'), date '2025-12-20', 1000, p_to), 2) - 1000 $$;
do $$ declare fq text; d text; exp date[]; got date[]; r record; tot numeric; lastpt date;
begin
  foreach fq in array array['daily','biweekly','monthly','quarterly','semiannual','annual'] loop
    foreach d in array array['2026-03-15','2026-06-30','2027-01-01','2026-02-28'] loop
      -- 'annual' etc. com vencimento 2026-12-31 e emissão 2025-12-01 (396 dias): todas cabem
      perform t.setfreq(fq, d);
      got := t.got(); exp := array(select * from t.expect(fq, date '2025-12-21', case when fq = 'daily' then least(d::date - 1, date '2026-12-31') else d::date end, null) order by 1);   -- diária: até ontem e nunca depois do vencimento
      perform t.ok(exp = got, 'F ' || fq || ' relógio ' || d || ': ' || coalesce(array_length(got, 1), 0) || ' lançamentos nas datas esperadas (esperados ' || coalesce(array_length(exp, 1), 0) || ')');
      lastpt := got[array_length(got, 1)];
      if lastpt is not null then
        select coalesce(sum(amt), 0) into tot from t.vals(t.id('f3'), t.id('s3a'));
        perform t.ok(abs(tot - t.cum(lastpt)) <= 0.011, 'F ' || fq || ' ' || d || ': soma lançada ' || tot || ' = acumulado ' || t.cum(lastpt) || ' (sem perder centavos)');
      end if;
    end loop;
  end loop;
  -- chaves: AAAA-MM-DD nas demais; histórico em dd/mm/aaaa
  perform t.setfreq('quarterly', '2026-07-15');
  perform t.ok(exists (select 1 from public.acct_entries where funder_id = t.id('f3') and source = 'val:' || t.id('s3a') || ':2026-03-31' and history = 'Valorização de debêntures · 31/03/2026'), 'F chave val:<série>:2026-03-31 e histórico em dd/mm/aaaa');
  -- 29/02 e virada de ano
  perform t.setfreq('biweekly', '2028-02-29'); perform t.ok(t.got() @> array[date '2028-02-15', date '2028-02-29'], 'F quinzenal em 29/02/2028 lança dia 15 e 29');
  perform t.setfreq('biweekly', '2028-02-28'); perform t.ok(not (t.got() @> array[date '2028-02-29']) and t.got() @> array[date '2028-02-15'], 'F quinzenal em 28/02/2028: o 29 ainda não fechou');
  perform t.setfreq('annual', '2026-12-30'); perform t.ok(t.got() = '{2025-12-31}', 'F anual em 30/12/2026: só 31/12/2025');
  perform t.setfreq('annual', '2026-12-31'); perform t.ok(t.got() = '{2025-12-31,2026-12-31}', 'F anual em 31/12/2026 fecha o ano');
  perform t.setfreq('annual', '2027-01-01'); perform t.ok(t.got() = '{2025-12-31,2026-12-31}', 'F anual na virada de ano');
end $$;
-- no vencimento: antes nada, depois tudo em uma data só; manual: só as datas cadastradas
do $$ declare tot numeric;
begin
  perform t.setfreq('maturity', '2026-12-30'); perform t.ok(cardinality(t.got()) = 0 and not exists (select 1 from public.acct_entries where funder_id = t.id('f3') and source like 'val:%'), 'M1 no vencimento: antes da data nada é lançado');
  perform t.setfreq('maturity', '2026-12-31'); perform t.ok(t.got() = '{2026-12-31}', 'M2 no vencimento: lança no dia do vencimento');
  perform t.setfreq('maturity', '2027-05-10'); select sum(amt) into tot from t.vals(t.id('f3'), t.id('s3a'));
  perform t.ok(t.got() = '{2026-12-31}' and abs(tot - t.cum(date '2026-12-31')) <= 0.011, 'M3 depois do vencimento: um lançamento só, na data do vencimento, com tudo');
  delete from public.debenture_series_acct_points; perform t.setfreq('manual', '2026-06-01'); perform t.ok(cardinality(t.got()) = 0, 'N1 manual sem datas: nada lançado');
  insert into public.debenture_series_acct_points (series_id, point_date) values (t.id('s3a'), '2026-02-10'), (t.id('s3a'), '2026-05-20'), (t.id('s3a'), '2026-09-01'), (t.id('s3a'), '2025-12-10');
  perform t.setfreq('manual', '2026-06-01');
  select sum(amt) into tot from t.vals(t.id('f3'), t.id('s3a'));
  perform t.ok(t.got() = '{2026-02-10,2026-05-20}' and abs(tot - t.cum(date '2026-05-20')) <= 0.011, 'N2 manual: só as datas cadastradas já fechadas (a futura e a anterior ao lote ficam de fora)');
  perform t.setfreq('manual', '2026-09-01'); perform t.ok(t.got() = '{2026-02-10,2026-05-20,2026-09-01}', 'N3 manual: a data cadastrada entra quando chega');
end $$;
-- idempotência e troca de periodicidade
do $$ declare a jsonb; ids1 uuid[]; ids2 uuid[]; n0 int;
begin
  perform t.setfreq('daily', '2026-03-15'); select array_agg(id order by id) into ids1 from public.acct_entries where funder_id = t.id('f3');
  perform public._acct_sync(t.id('f3')); select array_agg(id order by id) into ids2 from public.acct_entries where funder_id = t.id('f3');
  perform t.ok(ids1 = ids2 and cardinality(ids1) > 80, 'I1 rodar duas vezes não recria nem duplica (mesmos ids, ' || cardinality(ids1) || ' lançamentos)');
  perform t.setfreq('quarterly', '2026-03-15');
  perform t.ok((select count(*) from public.acct_entries where funder_id = t.id('f3') and source like 'val:%') = 1 and not exists (select 1 from public.acct_entries where funder_id = t.id('f3') and source ~ ':2026-03-1[0-4]$'), 'I2 trocar para trimestral remove os sources diários antigos');
  perform t.setfreq('monthly', '2026-03-15');
  perform t.ok((select array_agg(source order by source) from public.acct_entries where funder_id = t.id('f3') and source like 'val:%') = array['val:' || t.id('s3a') || ':2025-12', 'val:' || t.id('s3a') || ':2026-01', 'val:' || t.id('s3a') || ':2026-02'], 'I3 trocar para mensal volta às chaves AAAA-MM');
  perform t.ok(exists (select 1 from public.acct_entries where funder_id = t.id('f3') and source like 'sub:%') and exists (select 1 from public.acct_entries where funder_id = t.id('f3') and source like 'comsub:%') is not true, 'I4 integralização não é tocada pela troca');
end $$;
