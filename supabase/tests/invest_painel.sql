-- Teste de 20261213100000_invest_painel_gate.sql (Invest, Parte 2, seções 2.1 e 2.2). Roda numa transação desfeita no fim.
-- Simula auth.uid() com 'test.uid', o claim aal com 'test.aal' e "hoje" com 'test.today' (ver _stub_invest.sql e _stub_invest_painel.sql). Não testa o Auth real nem produção.
-- _positions e as helpers são cópia fiel dos corpos de produção, EXCETO _lot_pu (simplificada; ver cabeçalho do stub). Privilégios são provados com SET ROLE (authenticated/anon).
begin;
-- Estes testes montam as próprias versões de termos: desativa as de produção publicadas pela migração 20261228100000 (desfeito pelo rollback do teste).
update public.invest_legal_versions set active = false where version = '2026-12-28';
create temp table t_res (n serial, name text, ok boolean);
create function pg_temp.t(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  insert into t_res (name, ok) values (p_name, coalesce(p_ok, false));
  if coalesce(p_ok, false) then raise notice 'ok: %', p_name; else raise notice 'FALHA: %', p_name; end if;
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'OK'; exception when others then return sqlstate || ':' || sqlerrm; end $$;
create function pg_temp.err_as(p_role text, p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute format('set local role %I', p_role);
  begin execute p_sql; r := 'OK'; exception when others then r := sqlstate || ':' || sqlerrm; end;
  reset role;
  return r;
end $$;
create function pg_temp.as_user(p uuid, p_aal text default 'aal2') returns void language sql as $$
  select set_config('test.uid', coalesce(p::text, ''), true), set_config('test.aal', p_aal, true) $$;
create function pg_temp.tot(j jsonb, f uuid, k text) returns numeric language sql as $$ select (e->>k)::numeric from jsonb_array_elements(j->'totals') e where e->>'fund_id' = f::text $$;
create function pg_temp.keys(j jsonb) returns setof text language sql as $$
  select distinct k from (select v from jsonb_path_query(j, 'strict $.**') v where jsonb_typeof(v) = 'object') o, jsonb_object_keys(o.v) k $$;
select set_config('test.today', '2026-12-10', true);

-- ---------- fixture ----------
insert into public.funders (id, legal_name, trade_name, active) values
  ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true),
  ('f2000000-0000-0000-0000-000000000002', 'Fundo Dois Ltda', 'Fundo Dois', true),
  ('f3000000-0000-0000-0000-000000000003', 'Fundo Inativo Ltda', 'Fundo Inativo', false);
insert into public.funder_parties (id, funder_id, kind, legal_name, email, cnpj) values
  ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com', '11111111000111'),
  ('a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'investidor', 'Ana', 'ana@ex.com', '11111111000111'),
  ('a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Beto', 'beto@ex.com', '22222222000122'),
  ('a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003', 'investidor', 'Dora', 'dora@ex.com', '44444444000144'),
  ('a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ze', 'ze@ex.com', '55555555000155'),
  ('a0000000-0000-0000-0000-000000000006', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Eva', 'eva@ex.com', '66666666000166'),
  ('a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Pedro', 'pedro@ex.com', '77777777000177'),
  ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Quinn', 'quinn@ex.com', '88888888000188');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),    -- Ana: fator verificado, 2 fundos
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),   -- Beto: sem fator, mesmo fundo da Ana
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),   -- Caio: sem vínculo, termos aceitos
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),   -- Dora: vínculo só com fundo inativo
  ('11000000-0000-0000-0000-000000000005', 'ze@ex.com', now()),     -- Zé: 205 séries (truncamento)
  ('11000000-0000-0000-0000-000000000006', 'eva@ex.com', now()),    -- Eva: fator verificado, termos aceitos
  ('11000000-0000-0000-0000-000000000007', 'pedro@ex.com', now()),  -- Pedro: sem fator, termos pendentes
  ('11000000-0000-0000-0000-000000000008', 'quinn@ex.com', now()),  -- Quinn: fator verificado, termos pendentes
  ('11000000-0000-0000-0000-000000000009', 'rita@ex.com', now());   -- Rita: sem vínculo, termos pendentes
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003'),
  ('11000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000006', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values
  ('11000000-0000-0000-0000-000000000001', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000006', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000008', 'verified', 'totp');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v1', true), ('privacy', 'v1', true);
insert into public.invest_acceptances (user_id, kind, version)
  select u, k, 'v1' from unnest(array['11000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002','11000000-0000-0000-0000-000000000003','11000000-0000-0000-0000-000000000004',
    '11000000-0000-0000-0000-000000000005','11000000-0000-0000-0000-000000000006']::uuid[]) u cross join (values ('terms'), ('privacy')) k(k);

insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, maturity, issue_date) values
  ('51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'A', 1000, '2027-06-30', '2026-01-01'),
  ('52000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'B', 1000, '2026-12-31', '2026-01-01'),
  ('53000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'fidc_quota', '2ª', 'Cotas', 1000, '2026-12-20', '2026-01-01'),
  ('54000000-0000-0000-0000-000000000004', 'f2000000-0000-0000-0000-000000000002', 'debenture',  '1ª', 'A', 1000, '2028-01-01', '2026-01-01'),
  ('55000000-0000-0000-0000-000000000005', 'f3000000-0000-0000-0000-000000000003', 'debenture',  '1ª', 'A', 1000, '2027-01-01', '2026-01-01');
insert into public.debenture_valuations (series_id, on_date, unit_price) values
  ('51000000-0000-0000-0000-000000000001', '2026-01-05', 1000), ('51000000-0000-0000-0000-000000000001', '2026-12-01', 1100),
  ('54000000-0000-0000-0000-000000000004', '2026-01-05', 1000), ('54000000-0000-0000-0000-000000000004', '2026-12-09', 1050);
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',      100000, 100, 1000, '2026-01-05'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'paid',       50000,  50, 1000, '2026-01-05'),
  ('f1000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'paid',       10000,  10, 1000, '2026-01-05'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'pending',     5000,   5, 1000, null),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'cancelled',   3000,   3, 1000, null),
  ('f2000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000002', 'paid',       20000,  20, 1000, '2026-01-05'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'paid',       30000,  30, 1000, '2026-01-05'),
  ('f3000000-0000-0000-0000-000000000003', '55000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000004', 'paid',       10000,  10, 1000, '2026-01-05');
-- resgates e juros (formato de produção: kind_shape obriga juros a nascer 'paid')
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 10, 1100, 11000, 10000, 1000, 0, 150, 10850, 'paid',      '2026-12-05'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  5, 1100,  5500,  5000,  500, 0,  75,  5425, 'pending',   '2026-12-20'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  2, 1100,  2200,  2000,  200, 0,  30,  2170, 'cancelled', '2026-12-15'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'juros',    0, null,   500,     0,  500, 0,  50,   450, 'paid',      '2026-11-30'),
  ('f2000000-0000-0000-0000-000000000002', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000002', 'resgate',  1, 1050,  1050,  1000,   50, 0,  10,  1040, 'pending',   '2026-12-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'resgate',  2, 1100,  2200,  2000,  200, 0,  30,  2170, 'pending',   '2026-12-12');

-- ================= A. guardas, na ordem (RN2.1.3 / RN2.1.4) =================
select pg_temp.as_user(null);
select pg_temp.t('A1 sem sessão: forbidden', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('A2 fator verificado + aal1: mfa_required, sem dado', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', '');
select pg_temp.t('A3 claim aal ausente = aal1 (falha fechada)', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select pg_temp.t('A4 fator verificado + aal2: painel', pg_temp.err($q$select public.invest_painel()$q$) = 'OK');
select pg_temp.as_user('11000000-0000-0000-0000-000000000006', 'aal1');
select pg_temp.t('A5 Eva (fator, termos em dia) com aal1: mfa_required', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal1');
select pg_temp.t('A6 ordem: fator + aal1 + termos pendentes responde mfa_required (aal2 antes de termos)', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal2');
select pg_temp.t('A7 aal2 mas termos pendentes: terms_pending', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000007', 'aal1');
select pg_temp.t('A8 sem fator, vinculado, termos pendentes: terms_pending', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000009', 'aal1');
select pg_temp.t('A9 sem vínculo e termos pendentes: terms_pending (guardas vêm antes do vínculo; nenhum dado)', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select pg_temp.t('A10 sem vínculo e termos em dia: forbidden', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal1');
select pg_temp.t('A11 só vínculo com fundo inativo: forbidden (fundo inativo não vê dado)', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_painel('f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
savepoint s_term;
update public.invest_legal_versions set active = false where kind = 'privacy';
select pg_temp.t('A12 sem versão ativa de privacidade: terms_unavailable', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:terms_unavailable');
rollback to savepoint s_term;
savepoint s_term2;
update public.invest_legal_versions set active = false where kind = 'terms';
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v2', true);
select pg_temp.t('A13 versão nova publicada depois do aceite: terms_pending', pg_temp.err($q$select public.invest_painel()$q$) = 'P0001:terms_pending');
rollback to savepoint s_term2;
select pg_temp.t('A14 depois de desfazer, Beto volta a ler', pg_temp.err($q$select public.invest_painel()$q$) = 'OK');

-- ================= B. p_funder: filtro, nunca autorização (RN2.2.3) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select pg_temp.t('B1 p_funder de fundo inativo, de fundo inexistente e nulo-uuid: a mesma resposta (SQLSTATE e texto)',
  pg_temp.err($q$select public.invest_painel('f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_painel('99999999-9999-9999-9999-999999999999')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_painel('00000000-0000-0000-0000-000000000000')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('B2 Beto com p_funder do fundo da Ana (existe, mas não é dele): igual a inexistente',
  pg_temp.err($q$select public.invest_painel('f2000000-0000-0000-0000-000000000002')$q$) = pg_temp.err($q$select public.invest_painel('99999999-9999-9999-9999-999999999999')$q$)
  and pg_temp.err($q$select public.invest_painel('f2000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden');

-- ================= C. conteúdo: Ana (2 fundos), Beto (mesmo fundo), isolamento, somas =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select public.invest_painel() as ana \gset
select public.invest_painel('f1000000-0000-0000-0000-000000000001') as ana1 \gset
select public.invest_painel('f2000000-0000-0000-0000-000000000002') as ana2 \gset
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select public.invest_painel() as beto \gset
select public.invest_painel('f1000000-0000-0000-0000-000000000001') as beto1 \gset

select pg_temp.t('C1 as_of = _today_br() e funds lista os 2 fundos ativos da Ana (inclusive com p_funder)',
  :'ana'::jsonb ->> 'as_of' = '2026-12-10' and jsonb_array_length(:'ana'::jsonb -> 'funds') = 2 and jsonb_array_length(:'ana1'::jsonb -> 'funds') = 2
  and :'ana1'::jsonb ->> 'selected' = 'f1000000-0000-0000-0000-000000000001' and (:'ana'::jsonb -> 'selected') = 'null'::jsonb);
select pg_temp.t('C2 totais exatos do fundo 1 (soma de séries, posição já desconta resgate pendente; juros pago em interest_paid)',
  pg_temp.tot(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'value') = 143500 and pg_temp.tot(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'invested') = 135000
  and pg_temp.tot(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'gain') = 8500 and pg_temp.tot(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'interest_paid') = 500
  and pg_temp.tot(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'positions') = 2);
select pg_temp.t('C3 totais exatos do fundo 2', pg_temp.tot(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002', 'value') = 19950
  and pg_temp.tot(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002', 'invested') = 19000 and pg_temp.tot(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002', 'gain') = 950);
select pg_temp.t('C4 soma dos value/invested das posições de cada fundo = totals (3 séries visíveis, 1 resgate pago, 1 pendente, 1 juros, 1 aporte pendente)', (
  select bool_and(s.v = pg_temp.tot(:'ana'::jsonb, s.f, 'value') and s.i = pg_temp.tot(:'ana'::jsonb, s.f, 'invested') and s.g = pg_temp.tot(:'ana'::jsonb, s.f, 'gain'))
  from (select (e->>'fund_id')::uuid f, sum((e->>'value')::numeric) v, sum((e->>'invested')::numeric) i, sum((e->>'gain')::numeric) g from jsonb_array_elements(:'ana'::jsonb -> 'positions') e group by 1) s)
  and jsonb_array_length(:'ana'::jsonb -> 'positions') = 3);
select pg_temp.t('C5 série 1ª · A: quantidade 85, P.U. 1100, valor 93500, investido 85000, rendimento 8500, juros pagos 500, vencimento', (
  select e->>'series' = '1ª · A' and (e->>'quantity')::numeric = 85 and (e->>'pu')::numeric = 1100 and (e->>'value')::numeric = 93500 and (e->>'invested')::numeric = 85000
     and (e->>'gain')::numeric = 8500 and (e->>'interest_paid')::numeric = 500 and e->>'maturity' = '2027-06-30' and e->>'kind' = 'debenture'
  from jsonb_array_elements(:'ana1'::jsonb -> 'positions') e where e->>'series_id' = '51000000-0000-0000-0000-000000000001'));
select pg_temp.t('C6 o cálculo vem de _positions: mesmo hash (série, quantidade, P.U., valor, investido, rendimento, juros, vencimento) para o par fundo/investidor, sem as cotas', (
  select md5(string_agg(concat_ws('|', e->>'series_id', (e->>'quantity')::numeric, (e->>'pu')::numeric, (e->>'value')::numeric, (e->>'invested')::numeric, (e->>'gain')::numeric, (e->>'interest_paid')::numeric, e->>'maturity'), ';' order by e->>'series_id'))
  from jsonb_array_elements(:'ana1'::jsonb -> 'positions') e)
  = (select md5(string_agg(concat_ws('|', x->>'series_id', (x->>'quantity')::numeric, (x->>'pu')::numeric, (x->>'value')::numeric, (x->>'invested')::numeric, (x->>'gain')::numeric, (x->>'interest_paid')::numeric, x->>'maturity'), ';' order by x->>'series_id'))
     from jsonb_array_elements(public._positions('f1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001')) x
     join public.debenture_series s on s.id = (x->>'series_id')::uuid where s.kind = 'debenture'));
select pg_temp.t('C7 cotas (fidc_quota) fora de posições, totais, próximos e avisos (P2-02 sem decisão); _positions as devolve, então o filtro é da RPC', (
  select count(*) from jsonb_array_elements(public._positions('f1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001')) x where x->>'series_id' = '53000000-0000-0000-0000-000000000003') = 1
  and not (:'ana'::text like '%53000000-0000-0000-0000-000000000003%') and not (:'ana'::text like '%Cotas%'));
select pg_temp.t('C8 posição zerada some da lista (quantidade 0) e o fundo sem posição vem com zeros em totals', (
  select count(*) from jsonb_array_elements(:'beto'::jsonb -> 'totals') e where (e->>'positions')::int = 1) = 1
  and pg_temp.tot(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'value') = 30800);
select pg_temp.t('C9 isolamento: Beto vê só a série 1ª · A com 28 (30 menos 2 pendentes), não vê nada da Ana, e p_funder do próprio fundo só filtra', (
  select jsonb_array_length(:'beto'::jsonb -> 'positions') = 1 and (e->>'quantity')::numeric = 28 and (e->>'value')::numeric = 30800
  from jsonb_array_elements(:'beto'::jsonb -> 'positions') e) and :'beto'::jsonb -> 'positions' = :'beto1'::jsonb -> 'positions'
  and jsonb_array_length(:'beto'::jsonb -> 'funds') = 1 and pg_temp.tot(:'beto'::jsonb, 'f2000000-0000-0000-0000-000000000002', 'value') is null);
select pg_temp.t('C10 nada do Beto aparece para a Ana (resgate pendente dele de 12/12 e valor)', not (:'ana'::text like '%"date": "2026-12-12"%') and not (:'ana'::text like '%30800%'));
select pg_temp.t('C11 p_funder filtra: fundo 2 devolve só o fundo 2 em totals, posições, próximos e avisos',
  jsonb_array_length(:'ana2'::jsonb -> 'totals') = 1 and jsonb_array_length(:'ana2'::jsonb -> 'positions') = 1 and (:'ana2'::jsonb -> 'positions' -> 0 ->> 'series_id') = '54000000-0000-0000-0000-000000000004'
  and not (:'ana2'::text like '%51000000-0000-0000-0000-000000000001%'));

-- próximos
select pg_temp.t('C12 próximos da Ana: resgate pendente vencido (01/12, S4), resgate pendente (20/12, S1) e vencimento da 1ª · B (31/12), nessa ordem; pago, cancelado, juros pago, cotas e vencimento fora de 90 dias ficam de fora', (
  select jsonb_array_length(:'ana'::jsonb -> 'upcoming') = 3
     and (:'ana'::jsonb -> 'upcoming' -> 0 ->> 'date') = '2026-12-01' and (:'ana'::jsonb -> 'upcoming' -> 0 ->> 'type') = 'redemption' and (:'ana'::jsonb -> 'upcoming' -> 0 ->> 'overdue') = 'true' and (:'ana'::jsonb -> 'upcoming' -> 0 ->> 'net')::numeric = 1040
     and (:'ana'::jsonb -> 'upcoming' -> 1 ->> 'date') = '2026-12-20' and (:'ana'::jsonb -> 'upcoming' -> 1 ->> 'overdue') = 'false' and (:'ana'::jsonb -> 'upcoming' -> 1 ->> 'net')::numeric = 5425
     and (:'ana'::jsonb -> 'upcoming' -> 2 ->> 'date') = '2026-12-31' and (:'ana'::jsonb -> 'upcoming' -> 2 ->> 'type') = 'maturity' and (:'ana'::jsonb -> 'upcoming' -> 2 -> 'net') = 'null'::jsonb));
select pg_temp.t('C13 próximos de outro investidor nunca aparecem (Beto tem 1 resgate pendente e 1 vencimento próprio; nenhum item do Beto na Ana e vice-versa)', (
  select jsonb_array_length(:'beto'::jsonb -> 'upcoming') = 1 and (:'beto'::jsonb -> 'upcoming' -> 0 ->> 'date') = '2026-12-12' and (:'beto'::jsonb -> 'upcoming' -> 0 ->> 'net')::numeric = 2170));
select pg_temp.t('C14 juros pendente não existe em produção: o CHECK de forma (kind_shape) o recusa', pg_temp.err($q$insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, net, status, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'juros', 0, null, 100, 0, 100, 90, 'pending', '2026-12-20')$q$) like '23514:%debenture_redemptions_kind_shape%');
-- avisos
select pg_temp.t('C15 avisos da Ana: aporte pendente (fundo 1, 1) e pagamento vencido (fundo 2, 1, desde 01/12); cancelado e pago não geram; só códigos e contagens', (
  select jsonb_array_length(:'ana'::jsonb -> 'notices') = 2
     and (:'ana'::jsonb -> 'notices' -> 0 ->> 'code') = 'payment_overdue' and (:'ana'::jsonb -> 'notices' -> 0 ->> 'fund_id') = 'f2000000-0000-0000-0000-000000000002'
     and (:'ana'::jsonb -> 'notices' -> 0 ->> 'count') = '1' and (:'ana'::jsonb -> 'notices' -> 0 ->> 'since') = '2026-12-01'
     and (:'ana'::jsonb -> 'notices' -> 1 ->> 'code') = 'subscription_pending' and (:'ana'::jsonb -> 'notices' -> 1 ->> 'fund_id') = 'f1000000-0000-0000-0000-000000000001' and (:'ana'::jsonb -> 'notices' -> 1 ->> 'count') = '1'));
select pg_temp.t('C16 sem condição, sem aviso: Beto não tem aporte pendente nem pagamento vencido; a Ana filtrada pelo fundo 1 vê só o aporte pendente', jsonb_array_length(:'beto'::jsonb -> 'notices') = 0
  and jsonb_array_length(:'ana1'::jsonb -> 'notices') = 1 and (:'ana1'::jsonb -> 'notices' -> 0 ->> 'code') = 'subscription_pending');
select pg_temp.t('C17 aporte pendente fora de valor e de investido (S2 mantém 50000)', (
  select (e->>'value')::numeric = 50000 and (e->>'invested')::numeric = 50000 and (e->>'quantity')::numeric = 50
  from jsonb_array_elements(:'ana1'::jsonb -> 'positions') e where e->>'series_id' = '52000000-0000-0000-0000-000000000002'));

-- ================= D. varredura de chaves e valores proibidos (RN2.2.5) =================
select pg_temp.t('D1 nenhuma chave proibida em nenhuma das respostas (document, cnpj, cpf, email, investor, investor_id, indexer, rate, commission, originator, legal_name, detail, accrued, last_interest_date)', (
  select count(*) = 0 from (select pg_temp.keys(:'ana'::jsonb) k union all select pg_temp.keys(:'beto'::jsonb)) z
  where z.k ~* '(document|cnpj|cpf|email|investor|indexer|^rate$|commission|originator|legal_name|detail|accrued|last_interest|offer|interest_rate|token|password|party)'));
select pg_temp.t('D2 as chaves devolvidas são exatamente a lista branca do contrato', (
  select coalesce(array_agg(k order by k), '{}') = array['as_of','code','count','date','fund','fund_id','funds','gain','id','interest_paid','invested','kind','limits','maturity','name','net','notices','overdue',
    'positions','pu','quantity','selected','series','series_id','since','totals','truncated','type','upcoming','value','window_days']
  from (select pg_temp.keys(:'ana'::jsonb) k) z));
select pg_temp.t('D3 nenhum valor sensível na resposta: CNPJ, e-mails, nome do investidor', not (:'ana'::text ~* '(11111111000111|22222222000122|@ex\.com|"Ana"|"Beto")') and not (:'beto'::text ~* '(11111111000111|22222222000122|@ex\.com|"Ana"|"Beto")'));
select pg_temp.t('D4 positions tem só as chaves esperadas por linha', (
  select bool_and((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['fund','fund_id','gain','interest_paid','invested','kind','maturity','pu','quantity','series','series_id','value'])
  from jsonb_array_elements(:'ana'::jsonb -> 'positions') e));

-- ================= E. truncamento (RN2.2.7) e desempenho de volume =================
insert into public.debenture_series (funder_id, kind, emission, series, unit_price, maturity, issue_date)
  select 'f1000000-0000-0000-0000-000000000001', 'debenture', 'Z', lpad(i::text, 3, '0'), 1000, null, '2026-01-01' from generate_series(1, 205) i;
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date)
  select s.funder_id, s.id, 'a0000000-0000-0000-0000-000000000005', 'paid', 1000, 1, 1000, '2026-01-05' from public.debenture_series s where s.emission = 'Z';
select pg_temp.as_user('11000000-0000-0000-0000-000000000005');
select public.invest_painel() as ze \gset
select pg_temp.t('E1 205 séries: positions limitado a 200, truncated.positions = true, totais seguem exatos (205 séries, 205000), ordem estável (última é Z · 200)',
  jsonb_array_length(:'ze'::jsonb -> 'positions') = 200 and (:'ze'::jsonb #>> '{truncated,positions}') = 'true' and (:'ze'::jsonb #>> '{truncated,upcoming}') = 'false'
  and pg_temp.tot(:'ze'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'positions') = 205 and pg_temp.tot(:'ze'::jsonb, 'f1000000-0000-0000-0000-000000000001', 'value') = 205000
  and (:'ze'::jsonb -> 'positions' -> 199 ->> 'series') = 'Z · 200' and (:'ze'::jsonb #>> '{limits,positions}') = '200');
select pg_temp.t('E2 sem corte, truncated é false (Ana)', (:'ana'::jsonb #>> '{truncated,positions}') = 'false');

-- ================= F. privilégios e propriedades (RN2.1.1, RN2.1.2, RN2.1.5, RN2.1.6, RN2.2.1) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('F1 authenticated não executa as 4 RPCs legadas (execução real com SET ROLE)',
  pg_temp.err_as('authenticated', $q$select public.invest_interest(null, 1, null)$q$) like '42501:%'
  and pg_temp.err_as('authenticated', $q$select public.invest_offers()$q$) like '42501:%'
  and pg_temp.err_as('authenticated', $q$select public.invest_redeem_request(null, 1, null)$q$) like '42501:%'
  and pg_temp.err_as('authenticated', $q$select public.invest_portfolio()$q$) like '42501:%');
select pg_temp.t('F2 anon não executa nenhuma delas nem invest_painel', pg_temp.err_as('anon', $q$select public.invest_interest(null, 1, null)$q$) like '42501:%'
  and pg_temp.err_as('anon', $q$select public.invest_offers()$q$) like '42501:%' and pg_temp.err_as('anon', $q$select public.invest_redeem_request(null, 1, null)$q$) like '42501:%'
  and pg_temp.err_as('anon', $q$select public.invest_portfolio()$q$) like '42501:%' and pg_temp.err_as('anon', $q$select public.invest_painel()$q$) like '42501:%');
select pg_temp.t('F3 authenticated executa invest_painel de verdade (SET ROLE) e lê só o que é dele', pg_temp.err_as('authenticated', $q$select public.invest_painel()$q$) = 'OK');
select pg_temp.t('F4 PUBLIC sem execute nas 5 funções (ACL explícita, sem entrada de PUBLIC)', (
  select count(*) = 5 and bool_and(p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
  from pg_proc p where p.oid in ('public.invest_interest(uuid,numeric,text)'::regprocedure, 'public.invest_offers()'::regprocedure, 'public.invest_redeem_request(uuid,bigint,text)'::regprocedure,
    'public.invest_portfolio()'::regprocedure, 'public.invest_painel(uuid)'::regprocedure)));
select pg_temp.t('F5 anon executa SÓ invest_invite_get entre as invest_*/_invest_*', (
  select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'invest\_%' or p.proname like '\_invest\_%')
    and has_function_privilege('anon', p.oid, 'execute')) = array['invest_invite_get']);
select pg_temp.t('F6 authenticated executa invest_painel e as RPCs da Parte 1; as 4 legadas e os helpers não', has_function_privilege('authenticated', 'public.invest_painel(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.invest_me()', 'execute') and not has_function_privilege('authenticated', 'public.invest_portfolio()', 'execute')
  and not has_function_privilege('authenticated', 'public._invest_require_aal2()', 'execute') and not has_function_privilege('authenticated', 'public._invest_require_terms()', 'execute'));
select pg_temp.t('F7 invest_painel: SECURITY DEFINER, STABLE, search_path vazio, um parâmetro opcional p_funder', (
  select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'] and pg_get_function_arguments(p.oid) = 'p_funder uuid DEFAULT NULL::uuid' and p.pronargdefaults = 1 and p.prorettype = 'jsonb'::regtype
  from pg_proc p where p.oid = 'public.invest_painel(uuid)'::regprocedure));
select pg_temp.t('F8 as duas guardas são as 2 primeiras instruções, nessa ordem', (
  select p.prosrc ~ 'begin\s+perform public\._invest_require_aal2\(\);\s+perform public\._invest_require_terms\(\);' from pg_proc p where p.oid = 'public.invest_painel(uuid)'::regprocedure));
select pg_temp.t('F9 nenhuma RPC invest_* recebe usuário ou cadastro; o único id de cliente é p_funder de invest_painel (filtro conferido no servidor)', (
  select coalesce(bool_and(case when p.oid in ('public.invest_painel(uuid)'::regprocedure, to_regprocedure('public.invest_evolucao(uuid,text,uuid)'), to_regprocedure('public.invest_movimentos(uuid,uuid,date,date,text,int,int)'), to_regprocedure('public.invest_informe(int,uuid)')) then true else coalesce(array_to_string(p.proargnames, ','), '') !~* '(user|party|uid|funder|investor|account)' end), false)
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'invest\_%' and p.proname <> 'invest_invite_get')
  and (select coalesce(array_to_string(proargnames, ','), '') from pg_proc where oid = 'public.invest_painel(uuid)'::regprocedure) = 'p_funder');
select pg_temp.t('F10 leitura sem efeito colateral: o corpo não tem insert/update/delete e a função é stable (o servidor recusa escrita)', (
  select p.prosrc !~* '\m(insert|update|delete|truncate)\M' from pg_proc p where p.oid = 'public.invest_painel(uuid)'::regprocedure));
select pg_temp.t('F11 índices parciais dos pendentes existem e são parciais', (
  select count(*) = 2 from pg_indexes where schemaname = 'public' and indexname in ('debenture_redemptions_pending_investor_idx', 'debenture_subscriptions_pending_investor_idx') and indexdef like '%WHERE%pending%'));

-- ================= G. idempotência e rollback (tudo na transação) =================
\set mig :ROOT '/supabase/migrations/20261213100000_invest_painel_gate.sql'
\set rb :ROOT '/supabase/rollback/20261213_invest_painel_gate_reverter.sql'
savepoint antes_rollback;
\i :mig
\i :mig
select pg_temp.t('G1 migração reaplicada 2 vezes sem erro; resposta e privilégios iguais', (public.invest_painel() -> 'positions') is not null
  and not has_function_privilege('authenticated', 'public.invest_portfolio()', 'execute') and has_function_privilege('authenticated', 'public.invest_painel(uuid)', 'execute'));
\i :rb
\i :rb
do $$ begin
  if to_regprocedure('public.invest_painel(uuid)') is not null then raise exception 'rollback não removeu invest_painel'; end if;
  if to_regclass('public.debenture_redemptions_pending_investor_idx') is not null or to_regclass('public.debenture_subscriptions_pending_investor_idx') is not null then raise exception 'rollback não removeu os índices'; end if;
  if not (has_function_privilege('authenticated', 'public.invest_interest(uuid,numeric,text)', 'execute') and has_function_privilege('authenticated', 'public.invest_offers()', 'execute')
      and has_function_privilege('authenticated', 'public.invest_redeem_request(uuid,bigint,text)', 'execute') and has_function_privilege('authenticated', 'public.invest_portfolio()', 'execute')) then
    raise exception 'rollback não devolveu execute a authenticated'; end if;
  if has_function_privilege('anon', 'public.invest_interest(uuid,numeric,text)', 'execute') or has_function_privilege('anon', 'public.invest_offers()', 'execute')
     or has_function_privilege('anon', 'public.invest_redeem_request(uuid,bigint,text)', 'execute') or has_function_privilege('anon', 'public.invest_portfolio()', 'execute') then
    raise exception 'rollback abriu função para anon'; end if;
end $$;
\i :mig
do $$ begin
  if has_function_privilege('authenticated', 'public.invest_interest(uuid,numeric,text)', 'execute') or to_regprocedure('public.invest_painel(uuid)') is null then raise exception 'reaplicar após o rollback falhou'; end if;
end $$;
rollback to savepoint antes_rollback;
select pg_temp.t('G2 rollback (duas vezes) remove invest_painel e índices, devolve execute só a authenticated nas 4 legadas; reaplicar restaura o gate', true);
select pg_temp.t('G3 após desfazer o teste do rollback, a migração continua ativa', to_regprocedure('public.invest_painel(uuid)') is not null and not has_function_privilege('authenticated', 'public.invest_portfolio()', 'execute'));

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
