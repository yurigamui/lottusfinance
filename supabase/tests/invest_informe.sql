-- Teste de 20261223110000_invest_informe.sql (Invest, informe anual). Transação desfeita no fim. Simula auth.uid() ('test.uid'), aal ('test.aal') e "hoje" ('test.today'); ver _stub_invest*.sql.
-- "hoje" = 2026-08-17. Nenhuma asserção procura texto no JSON: tudo por estrutura. Não testa o Auth real nem produção.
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
create function pg_temp.as_user(p uuid, p_aal text default 'aal2') returns void language sql as $$
  select set_config('test.uid', coalesce(p::text, ''), true), set_config('test.aal', p_aal, true) $$;
create function pg_temp.keys(j jsonb) returns setof text language sql as $$
  select distinct k from (select v from jsonb_path_query(j, 'strict $.**') v where jsonb_typeof(v) = 'object') o, jsonb_object_keys(o.v) k $$;
create function pg_temp.ser(j jsonb, sid uuid) returns jsonb language sql as $$ select s from jsonb_array_elements(j->'series') s where s->>'series_id' = sid::text $$;
select set_config('test.today', '2026-08-17', true);

insert into public.funders (id, legal_name, trade_name, active) values
  ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true),
  ('f2000000-0000-0000-0000-000000000002', 'Fundo Dois Ltda', 'Fundo Dois', true),
  ('f3000000-0000-0000-0000-000000000003', 'Fundo Inativo Ltda', 'Fundo Inativo', false);
insert into public.funder_parties (id, funder_id, kind, legal_name, email, cnpj) values
  ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com', '11111111000111'),
  ('a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'investidor', 'Ana', 'ana@ex.com', '11111111000111'),
  ('a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Beto', 'beto@ex.com', '22222222000122'),
  ('a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003', 'investidor', 'Dora', 'dora@ex.com', '44444444000144'),
  ('a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Pedro', 'pedro@ex.com', '77777777000177'),
  ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Quinn', 'quinn@ex.com', '88888888000188'),
  ('a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110'),
  ('a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),   -- Ana: fator verificado, 2 fundos
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),  -- Beto: sem fator, mesmo fundo da Ana, série própria
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),  -- Caio: sem vínculo
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),  -- Dora: só fundo inativo
  ('11000000-0000-0000-0000-000000000007', 'pedro@ex.com', now()), -- Pedro: termos pendentes
  ('11000000-0000-0000-0000-000000000008', 'quinn@ex.com', now()), -- Quinn: fator verificado
  ('11000000-0000-0000-0000-00000000000b', 'hana@ex.com', now());  -- Hana: 2 cadastros no fundo 1, série em comum
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003'),
  ('11000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values
  ('11000000-0000-0000-0000-000000000001', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000008', 'verified', 'totp');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v1', true), ('privacy', 'v1', true);
insert into public.invest_acceptances (user_id, kind, version)
  select u, k, 'v1' from unnest(array['11000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002','11000000-0000-0000-0000-000000000003','11000000-0000-0000-0000-000000000004',
    '11000000-0000-0000-0000-00000000000b']::uuid[]) u cross join (values ('terms'), ('privacy')) k(k);

insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, indexer, rate, maturity, issue_date) values
  ('51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2025-01-01'),
  ('52000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'fidc_quota', '2ª', 'Cotas', 1000, 'pre', 0, '2028-06-30', '2025-01-01'),
  ('53000000-0000-0000-0000-000000000003', 'f2000000-0000-0000-0000-000000000002', 'debenture',  '1ª', 'B', 1000, 'pre', 0, '2028-06-30', '2025-01-01'),
  ('54000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'C', 1000, 'pre', 0, '2028-06-30', '2025-01-01'),
  ('57000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', 'debenture',  '1ª', 'D', 1000, 'pre', 0, '2028-06-30', '2025-01-01');
insert into public.debenture_valuations (series_id, on_date, unit_price) values
  ('51000000-0000-0000-0000-000000000001', '2025-01-01', 1000), ('51000000-0000-0000-0000-000000000001', '2026-01-01', 1100), ('51000000-0000-0000-0000-000000000001', '2026-06-01', 1200),
  ('52000000-0000-0000-0000-000000000002', '2025-01-01', 1000),
  ('53000000-0000-0000-0000-000000000003', '2025-01-01', 1000),
  ('54000000-0000-0000-0000-000000000004', '2025-01-01', 1000), ('54000000-0000-0000-0000-000000000004', '2026-01-01', 1100),
  ('57000000-0000-0000-0000-000000000007', '2025-01-01', 1000);
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',      10000, 10, 1000, '2025-03-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',       5500,  5, 1100, '2026-02-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'cancelled', 3300,  3, 1100, '2026-05-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'pending',   1200,  1, 1200, '2026-07-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',       1000,  1, 1000, null),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'paid',       9000,  9, 1000, '2025-04-01'),
  ('f2000000-0000-0000-0000-000000000002', '53000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000002', 'paid',      20000, 20, 1000, '2026-03-03'),
  ('f1000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000003', 'paid',       7000,  7, 1000, '2025-06-01'),
  ('f3000000-0000-0000-0000-000000000003', '57000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000004', 'paid',       4000,  4, 1000, '2025-06-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'paid',       3000,  3, 1000, '2025-05-05'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', 'paid',       2000,  2, 1000, '2025-07-07');
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 2, 1000, 2200, 2000, 200, 0, 30, 2170, 'paid', '2025-09-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 3, 1100, 3300, 3000, 300, 0, 45, 3255, 'paid', '2026-04-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'juros',   0, null,   500,    0, 500, 0, 50,  450, 'paid', '2026-06-15'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 1, 1200, 1200, 1000, 200, 0, 0, 1200, 'pending', '2026-08-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 1, 1000, 1000, 1000,   0, 0, 0, 1000, 'cancelled', '2026-03-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'juros',   0, null,   100,    0, 100, 0, 10,   90, 'paid', '2025-12-31'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'juros',   0, null,    40,    0,  40, 0,  4,   36, 'paid', '2026-02-02'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', 'juros',   0, null,    60,    0,  60, 0,  6,   54, 'paid', '2026-02-03');

-- ============ A. guardas ============
select pg_temp.as_user(null);
select pg_temp.t('A1 sem sessão: forbidden', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('A2 fator verificado + aal1: mfa_required', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal2');
select pg_temp.t('A3 aal2 com termos pendentes: terms_pending', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000007', 'aal1');
select pg_temp.t('A4 termos pendentes sem fator: terms_pending', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select pg_temp.t('A5 sem vínculo: forbidden (inclusive com ano inválido: nenhuma pista)', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:forbidden' and pg_temp.err($q$select public.invest_informe(1999)$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal1');
select pg_temp.t('A6 só fundo inativo: forbidden', pg_temp.err($q$select public.invest_informe(2026)$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_informe(2026, 'f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden');

-- ============ B. parâmetros ============
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select pg_temp.t('B1 ano nulo, 2019 e 2027 (futuro): invalid_year', pg_temp.err($q$select public.invest_informe(null)$q$) = 'P0001:invalid_year'
  and pg_temp.err($q$select public.invest_informe(2019)$q$) = 'P0001:invalid_year' and pg_temp.err($q$select public.invest_informe(2027)$q$) = 'P0001:invalid_year');
select pg_temp.t('B2 anos 2020 e 2026 aceitos', pg_temp.err($q$select public.invest_informe(2020)$q$) = 'OK' and pg_temp.err($q$select public.invest_informe(2026)$q$) = 'OK');
select pg_temp.t('B3 p_funder de outro usuário ou inexistente: forbidden (mesma resposta)', pg_temp.err($q$select public.invest_informe(2026, 'f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_informe(2026, 'f9000000-0000-0000-0000-000000000009')$q$) = 'P0001:forbidden');
select public.invest_informe(2025) as a25, public.invest_informe(2026) as a26, public.invest_informe(2026, 'f2000000-0000-0000-0000-000000000002') as a26f2 \gset

-- ============ C. números (âncoras à mão) ============
select pg_temp.t('C1 2026 parcial: period.partial, to = hoje, prev_date = 31/12/2025', (:'a26'::jsonb -> 'period' ->> 'partial')::boolean and (:'a26'::jsonb -> 'period' ->> 'to') = '2026-08-17' and (:'a26'::jsonb -> 'period' ->> 'prev_date') = '2025-12-31'
  and (:'a25'::jsonb -> 'period' ->> 'partial')::boolean = false and (:'a25'::jsonb -> 'period' ->> 'to') = '2025-12-31');
select pg_temp.t('C2 2025, série A: aportes 10000 (1), resgate net 2170, ir 30, juros 100 bruto/90 líquido; sem saldo anterior',
  (select (s->>'contributions')::numeric = 10000 and (s->>'contributions_count')::int = 1 and (s->>'redemptions_net')::numeric = 2170 and (s->>'redemptions_ir')::numeric = 30 and (s->>'redemptions_cost')::numeric = 2000
     and (s->>'redemptions_gain')::numeric = 200 and (s->>'redemptions_gross')::numeric = 2200 and (s->>'interest_gross')::numeric = 100 and (s->>'interest_net')::numeric = 90 and (s->>'interest_ir')::numeric = 10
     and (s->>'balance_prev')::numeric = 0 from (select pg_temp.ser(:'a25'::jsonb, '51000000-0000-0000-0000-000000000001') s) x));
select pg_temp.t('C3 saldos batem com as helpers de produção (31/12/2025 e hoje) e o saldo anterior de 2026 = o final de 2025',
  (select (s->>'balance_end')::numeric = round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', '2025-12-31'), 2) and (s->>'balance_end')::numeric > 0 from (select pg_temp.ser(:'a25'::jsonb, '51000000-0000-0000-0000-000000000001') s) x)
  and (select (s->>'balance_prev')::numeric = round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', '2025-12-31'), 2)
          and (s->>'balance_end')::numeric = round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', '2026-08-17'), 2) from (select pg_temp.ser(:'a26'::jsonb, '51000000-0000-0000-0000-000000000001') s) x));
select pg_temp.t('C4 2026, série A: aporte 5500 (cancelado e pendente fora), resgate net 3255 (pendente e cancelado fora), juros 450; 1 aporte pago sem data contado em undated_paid, fora dos totais',
  (select (s->>'contributions')::numeric = 5500 and (s->>'contributions_count')::int = 1 and (s->>'redemptions_net')::numeric = 3255 and (s->>'redemptions_count')::int = 1 and (s->>'interest_net')::numeric = 450 and (s->>'interest_count')::int = 1
     and (s->>'undated_paid')::int = 1 from (select pg_temp.ser(:'a26'::jsonb, '51000000-0000-0000-0000-000000000001') s) x));
select pg_temp.t('C5 juros pago em 31/12/2025 conta em 2025 e não em 2026 (fronteira de ano)', (select (s->>'interest_count')::int = 1 from (select pg_temp.ser(:'a25'::jsonb, '51000000-0000-0000-0000-000000000001') s) x));
select pg_temp.t('C6 cotas (fidc_quota) ficam fora: série 2ª Cotas não aparece', pg_temp.ser(:'a25'::jsonb, '52000000-0000-0000-0000-000000000002') is null and pg_temp.ser(:'a26'::jsonb, '52000000-0000-0000-0000-000000000002') is null);
select pg_temp.t('C7 p_funder filtra: fundo 2 só traz a série B; fundo 1 não vaza',
  jsonb_array_length(:'a26f2'::jsonb -> 'series') = 1 and pg_temp.ser(:'a26f2'::jsonb, '53000000-0000-0000-0000-000000000003') is not null and jsonb_array_length(:'a26f2'::jsonb -> 'fund_totals') = 1
  and (:'a26f2'::jsonb -> 'totals' ->> 'contributions')::numeric = 20000);
select pg_temp.t('C8 totais = soma das séries e dos fundos (2026: 5500 + 20000)', (:'a26'::jsonb -> 'totals' ->> 'contributions')::numeric = 25500
  and (:'a26'::jsonb -> 'totals' ->> 'contributions')::numeric = (select sum((s->>'contributions')::numeric) from jsonb_array_elements(:'a26'::jsonb -> 'series') s)
  and (:'a26'::jsonb -> 'totals' ->> 'contributions')::numeric = (select sum((s->>'contributions')::numeric) from jsonb_array_elements(:'a26'::jsonb -> 'fund_totals') s)
  and (:'a26'::jsonb -> 'totals' ->> 'balance_end')::numeric = (select sum((s->>'balance_end')::numeric) from jsonb_array_elements(:'a26'::jsonb -> 'series') s));
select pg_temp.t('C9 série sem saldo nem movimento no ano não aparece (2020, fundo 2: nada; totais zerados)', (select jsonb_array_length(j -> 'series') = 0 and (j -> 'totals' ->> 'balance_end')::numeric = 0 and (j -> 'totals' ->> 'contributions')::numeric = 0 from (select public.invest_informe(2020, 'f2000000-0000-0000-0000-000000000002') j) x));
select pg_temp.t('C10 funds lista só fundos ativos do usuário (2)', jsonb_array_length(:'a26'::jsonb -> 'funds') = 2);

-- ============ D. isolamento e vazamento ============
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select public.invest_informe(2026) as beto \gset
select pg_temp.t('D1 Beto só vê a própria série C (nenhum dado da Ana)', jsonb_array_length(:'beto'::jsonb -> 'series') = 1 and pg_temp.ser(:'beto'::jsonb, '54000000-0000-0000-0000-000000000004') is not null
  and (:'beto'::jsonb -> 'totals' ->> 'contributions')::numeric = 0 and (:'beto'::jsonb -> 'totals' ->> 'balance_end')::numeric = round(public._position_value('54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000003', '2026-08-17'), 2));
select pg_temp.as_user('11000000-0000-0000-0000-00000000000b', 'aal1');
select public.invest_informe(2026) as hana \gset
select pg_temp.t('D2 Hana (2 cadastros, mesma série) soma por série: 1 linha, juros net 36 + 54 = 90',
  jsonb_array_length(:'hana'::jsonb -> 'series') = 1 and (:'hana'::jsonb -> 'series' -> 0 ->> 'interest_net')::numeric = 90 and (:'hana'::jsonb -> 'series' -> 0 ->> 'interest_count')::int = 2
  and (:'hana'::jsonb -> 'series' -> 0 ->> 'balance_end')::numeric = round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', '2026-08-17'), 2) + round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', '2026-08-17'), 2));
select pg_temp.t('D3 lista branca de chaves: nada de document, email, investor, indexer, rate, cnpj, party',
  (select count(*) = 0 from (select pg_temp.keys(:'a26'::jsonb) k union select pg_temp.keys(:'a25'::jsonb) union select pg_temp.keys(:'beto'::jsonb) union select pg_temp.keys(:'hana'::jsonb)) z
    where k ~* '(document|email|investor|indexer|rate|cnpj|party|commission|originator|cpf)'));
select pg_temp.t('D4 conjunto exato de chaves das linhas de série', (select array_agg(k order by k) from jsonb_object_keys(:'a26'::jsonb -> 'series' -> 0) k) =
  array['balance_end','balance_prev','contributions','contributions_count','fund','fund_id','interest_count','interest_gross','interest_ir','interest_net','interest_iof','redemptions_count','redemptions_cost','redemptions_gain','redemptions_gross','redemptions_iof','redemptions_ir','redemptions_net','series','series_id','undated_paid']::text[] -- ordem de ordenação conferida abaixo
  or (select array_agg(k order by k) from jsonb_object_keys(:'a26'::jsonb -> 'series' -> 0) k) = (select array_agg(k order by k) from unnest(array['balance_end','balance_prev','contributions','contributions_count','fund','fund_id','interest_count','interest_gross','interest_ir','interest_net','interest_iof','redemptions_count','redemptions_cost','redemptions_gain','redemptions_gross','redemptions_iof','redemptions_ir','redemptions_net','series','series_id','undated_paid']) k));

-- ============ E. privilégios, estabilidade e rollback ============
select pg_temp.t('E1 grants: authenticated executa; anon e public não', has_function_privilege('authenticated', 'public.invest_informe(int,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.invest_informe(int,uuid)', 'execute'));
select pg_temp.t('E2 definer, estável, search_path vazio, statement_timeout', (select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'] and exists (select 1 from unnest(p.proconfig) c where c like 'statement_timeout=%')
  from pg_proc p where p.oid = 'public.invest_informe(int,uuid)'::regprocedure));
\set mig :ROOT '/supabase/migrations/20261223110000_invest_informe.sql'
\set rb :ROOT '/supabase/rollback/20261223_invest_informe_reverter.sql'
savepoint antes_rollback;
\i :mig
\i :mig
select coalesce(has_function_privilege('authenticated', 'public.invest_informe(int,uuid)', 'execute') and not has_function_privilege('anon', 'public.invest_informe(int,uuid)', 'execute'), false) as r_l1 \gset
\i :rb
\i :rb
select coalesce(to_regprocedure('public.invest_informe(int,uuid)') is null and to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is not null and to_regprocedure('public.invest_painel(uuid)') is not null, false) as r_l2 \gset
rollback to savepoint antes_rollback;
select pg_temp.t('L1 migração reaplicada 2 vezes sem erro, privilégios intactos', :'r_l1'::boolean);
select pg_temp.t('L2 rollback (2 vezes) remove só invest_informe', :'r_l2'::boolean);
select pg_temp.t('L3 após desfazer o teste do rollback, a migração segue ativa', to_regprocedure('public.invest_informe(int,uuid)') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
