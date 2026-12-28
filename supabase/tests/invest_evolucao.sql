-- Teste de 20261213110000_invest_evolucao.sql (Invest, Parte 3, seções 3.1 a 3.3). Roda numa transação desfeita no fim.
-- Simula auth.uid() com 'test.uid', o claim aal com 'test.aal' e "hoje" com 'test.today' (ver _stub_invest.sql e _stub_invest_painel.sql). Não testa o Auth real nem produção.
-- LIÇÃO V2-01: "hoje" é FIXADO em 2026-08-17 e nenhuma data de fixture coincide com ele; nenhuma asserção procura texto no JSON (as_of nunca é confundido com data de fixture): tudo é lido por estrutura (jsonb).
-- Fidelidade: _lot_pu_of, _lot_pu, _position_*, _series_pu e _positions do stub seguem os corpos de produção (Anexo do Maestro); _series_factor e market_indexes são simplificados (ver o stub).
-- Os números "âncora" foram calculados à mão no arquivo (ver comentário de cada bloco) e conferidos também contra as helpers chamadas direto.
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
create function pg_temp.today(p text) returns void language sql as $$ select set_config('test.today', p, true) $$;
create function pg_temp.keys(j jsonb) returns setof text language sql as $$
  select distinct k from (select v from jsonb_path_query(j, 'strict $.**') v where jsonb_typeof(v) = 'object') o, jsonb_object_keys(o.v) k $$;
-- ponto do fundo f na data d (totals_series) e ponto da série (series_data)
create function pg_temp.pt(j jsonb, f uuid, d date, k text) returns numeric language sql as $$
  select (p->>k)::numeric from jsonb_array_elements(j->'totals_series') t, jsonb_array_elements(t->'points') p where t->>'fund_id' = f::text and (p->>'date')::date = d $$;
create function pg_temp.sp(j jsonb, d date, k text) returns jsonb language sql as $$
  select p->k from jsonb_array_elements(j->'series_data'->'points') p where (p->>'date')::date = d $$;
create function pg_temp.spn(j jsonb, d date, k text) returns numeric language sql as $$
  select (p->>k)::numeric from jsonb_array_elements(j->'series_data'->'points') p where (p->>'date')::date = d $$;
create function pg_temp.qty_ok(j jsonb, sid uuid, party uuid) returns boolean language sql as $$
  select coalesce(bool_and(p->'quantity' = 'null'::jsonb or (p->>'quantity')::numeric = public._position_qty(sid, party, (p->>'date')::date)), false) from jsonb_array_elements(j->'series_data'->'points') p $$;
create function pg_temp.tf(j jsonb, f uuid) returns jsonb language sql as $$ select t from jsonb_array_elements(j->'totals_series') t where t->>'fund_id' = f::text $$;
create function pg_temp.dates(j jsonb) returns date[] language sql as $$ select coalesce(array_agg((p->>'date')::date order by (p->>'date')::date), '{}') from jsonb_array_elements(j) p $$;
-- "hoje" fixado: nenhuma data de fixture é 2026-08-17
select pg_temp.today('2026-08-17');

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
  ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Quinn', 'quinn@ex.com', '88888888000188'),
  ('a0000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Gil', 'gil@ex.com', '99999999000199'),
  ('a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110'),   -- Hana: 2 cadastros no mesmo fundo
  ('a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110'),
  ('a0000000-0000-0000-0000-00000000000c', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ivo', 'ivo@ex.com', '12121212000112');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),    -- Ana: fator verificado, 2 fundos
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),   -- Beto: sem fator, mesmo fundo da Ana
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),   -- Caio: sem vínculo, termos aceitos
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),   -- Dora: vínculo só com fundo inativo
  ('11000000-0000-0000-0000-000000000005', 'ze@ex.com', now()),     -- Zé: 60 séries / 420 aportes (limites)
  ('11000000-0000-0000-0000-000000000006', 'eva@ex.com', now()),    -- Eva: fator verificado; série indexada sem linhas de P.U.
  ('11000000-0000-0000-0000-000000000007', 'pedro@ex.com', now()),  -- Pedro: sem fator, termos pendentes
  ('11000000-0000-0000-0000-000000000008', 'quinn@ex.com', now()),  -- Quinn: fator verificado, termos pendentes
  ('11000000-0000-0000-0000-000000000009', 'rita@ex.com', now()),   -- Rita: sem vínculo, termos pendentes
  ('11000000-0000-0000-0000-00000000000a', 'gil@ex.com', now()),    -- Gil: vinculado, só aporte pendente
  ('11000000-0000-0000-0000-00000000000b', 'hana@ex.com', now()),   -- Hana: 2 cadastros (party_id) no fundo 1 com a série S1 em comum
  ('11000000-0000-0000-0000-00000000000c', 'ivo@ex.com', now());    -- Ivo: aportes e resgates pagos exatamente na data de um ponto
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003'),
  ('11000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000006', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000c', 'a0000000-0000-0000-0000-00000000000c', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values
  ('11000000-0000-0000-0000-000000000001', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000006', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000008', 'verified', 'totp');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v1', true), ('privacy', 'v1', true);
insert into public.invest_acceptances (user_id, kind, version)
  select u, k, 'v1' from unnest(array['11000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002','11000000-0000-0000-0000-000000000003','11000000-0000-0000-0000-000000000004',
    '11000000-0000-0000-0000-000000000005','11000000-0000-0000-0000-000000000006','11000000-0000-0000-0000-00000000000a','11000000-0000-0000-0000-00000000000b','11000000-0000-0000-0000-00000000000c']::uuid[]) u cross join (values ('terms'), ('privacy')) k(k);

-- séries (indexador 'pre', taxa 0; o P.U. vem das linhas de debenture_valuations, exceto S8 que usa o índice)
insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, indexer, rate, maturity, issue_date) values
  ('51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('52000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'B', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('53000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'fidc_quota', '2ª', 'Cotas', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('54000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'C', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('55000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'F', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('56000000-0000-0000-0000-000000000006', 'f2000000-0000-0000-0000-000000000002', 'debenture',  '2ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('57000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('58000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '3ª', 'A', 1000, 'cdi_plus', 3, '2028-06-30', '2026-01-01'),
  ('59000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'D', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('5a000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'E', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('5b000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'G', 1000, 'pre', 0, '2028-06-30', '2026-01-01');
insert into public.debenture_valuations (series_id, on_date, unit_price) values
  ('51000000-0000-0000-0000-000000000001', '2026-01-05', 1000), ('51000000-0000-0000-0000-000000000001', '2026-03-01', 1050), ('51000000-0000-0000-0000-000000000001', '2026-06-01', 1100), ('51000000-0000-0000-0000-000000000001', '2026-08-01', 1150),
  ('52000000-0000-0000-0000-000000000002', '2026-01-05', 1000), ('52000000-0000-0000-0000-000000000002', '2026-05-01', 1100), ('52000000-0000-0000-0000-000000000002', '2026-07-01', 1200),
  ('53000000-0000-0000-0000-000000000003', '2026-01-05', 1000),
  ('54000000-0000-0000-0000-000000000004', '2026-01-05', 1000), ('54000000-0000-0000-0000-000000000004', '2026-04-01', 1100),
  ('56000000-0000-0000-0000-000000000006', '2026-01-05', 1000), ('56000000-0000-0000-0000-000000000006', '2026-07-01', 1030),
  ('57000000-0000-0000-0000-000000000007', '2026-01-05', 1000),
  ('59000000-0000-0000-0000-000000000009', '2026-01-05', 1000), ('59000000-0000-0000-0000-000000000009', '2026-07-01', 1200),
  ('5a000000-0000-0000-0000-00000000000a', '2026-01-05', 1000),
  ('5b000000-0000-0000-0000-00000000000b', '2026-01-05', 1000);
-- aportes (unit_price = P.U. na data de pagamento, para o valor de cada lote ser quantidade x P.U. da data). O pendente e o cancelado TÊM pay_date (junho e julho): só o status os deixa fora de fluxos e pontos.
insert into public.debenture_subscriptions (id, funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date) values
  ('b1000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',      100000, 100, 1000, '2026-01-10'),
  ('b1000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',       42000,  40, 1050, '2026-04-20'),
  ('b1000000-0000-0000-0000-00000000000c', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'cancelled',  3000,   3, 1000, '2026-06-12'),
  ('b2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'paid',       50000,  50, 1000, '2026-03-05'),
  ('b2000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'pending',     5000,   5, 1000, '2026-07-10'),
  ('b3000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'paid',       10000,  10, 1000, '2026-01-10'),
  ('b4000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'paid',       20000,  20, 1000, '2026-02-10'),
  ('b5000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001', '55000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000001', 'pending',     1000,   1, 1000, null),
  ('b9000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001', 'paid',       40000,  40, 1000, '2026-03-05'),
  ('b6000000-0000-0000-0000-000000000006', 'f2000000-0000-0000-0000-000000000002', '56000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000002', 'paid',       20000,  20, 1000, '2026-02-01'),
  ('b1000000-0000-0000-0000-0000000000b1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'paid',       30000,  30, 1000, '2026-02-15'),
  ('ba000000-0000-0000-0000-0000000000ba', 'f1000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000003', 'paid',        5000,   5, 1000, '2026-03-01'),
  ('b7000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', '57000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000004', 'paid',       10000,  10, 1000, '2026-01-10'),
  ('b8000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', '58000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000006', 'paid',       10000,  10, 1000, '2026-03-10'),
  ('bf000000-0000-0000-0000-0000000000f1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000009', 'pending',     2000,   2, 1000, null),
  -- Hana: dois cadastros (a..0a e a..0b) com a S1 em comum; o cadastro a..0a também tem a S9
  ('bc000000-0000-0000-0000-0000000000a1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'paid',       10500,  10, 1050, '2026-05-20'),
  ('bc000000-0000-0000-0000-0000000000b1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', 'paid',       22000,  20, 1100, '2026-06-10'),
  ('bc000000-0000-0000-0000-0000000000a9', 'f1000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a', 'paid',        5000,   5, 1000, '2026-05-25'),
  -- Ivo (série S11, P.U. 1000): pagos EXATAMENTE na data de um ponto (31/05 fim de mês; 01/07 primeiro dia do mês; 17/08 = hoje)
  ('bd000000-0000-0000-0000-0000000000c1', 'f1000000-0000-0000-0000-000000000001', '5b000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000c', 'paid',       10000,  10, 1000, '2026-05-31'),
  ('bd000000-0000-0000-0000-0000000000c2', 'f1000000-0000-0000-0000-000000000001', '5b000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000c', 'paid',        2000,   2, 1000, '2026-07-01'),
  ('bd000000-0000-0000-0000-0000000000c3', 'f1000000-0000-0000-0000-000000000001', '5b000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000c', 'paid',        4000,   4, 1000, '2026-08-17');
-- resgates e juros (formato de produção: kind_shape obriga juros a nascer 'paid')
insert into public.debenture_redemptions (id, funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date) values
  ('c4000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'resgate', 20, 1100, 22000, 20000, 2000, 0, 0, 22000, 'paid',      '2026-05-20'),
  ('c2000000-0000-0000-0000-0000000000c2', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'juros',    0, null,   500,     0,  500, 0,  50,   450, 'paid',      '2026-05-31'),
  ('c2000000-0000-0000-0000-0000000000c3', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'resgate', 10, 1100, 11000, 10000, 1000, 0, 150, 10850, 'paid',      '2026-06-10'),
  ('c1000000-0000-0000-0000-0000000000c5', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  5, 1150,  5750,  5250,  500, 0,  75,  5675, 'pending',   '2026-08-25'),
  ('c1000000-0000-0000-0000-0000000000c6', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  2, 1100,  2200,  2000,  200, 0,  30,  2170, 'cancelled', '2026-07-15'),
  ('c1000000-0000-0000-0000-0000000000b2', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'resgate',  2, 1150,  2300,  2000,  300, 0,  45,  2255, 'pending',   '2026-08-20'),
  -- Ivo: resgates pagos no fim do mês (30/06) e hoje (17/08)
  ('c5000000-0000-0000-0000-0000000000d1', 'f1000000-0000-0000-0000-000000000001', '5b000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000c', 'resgate',  3, 1000,  3100,  3000,  100, 0,  0,  3100, 'paid',      '2026-06-30'),
  ('c5000000-0000-0000-0000-0000000000d2', 'f1000000-0000-0000-0000-000000000001', '5b000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000c', 'resgate',  1, 1000,  1050,  1000,   50, 0,  0,  1050, 'paid',      '2026-08-17');
-- lote do juros pago da S2 (base do rendimento passa a ser o P.U. de 31/05: 1100)
insert into public.debenture_redemption_lots (redemption_id, funder_id, sub_id, qty_at, pu_before, accrued, gain_paid, age_days, base_unit_after) values
  ('c2000000-0000-0000-0000-0000000000c2', 'f1000000-0000-0000-0000-000000000001', 'b2000000-0000-0000-0000-000000000002', 50, 1100, 500, 500, 87, 1100);
-- Zé: 60 séries x 7 aportes = 420 aportes pagos, desde 2024 (para os limites)
insert into public.debenture_series (funder_id, kind, emission, series, unit_price, indexer, rate, issue_date)
  select 'f1000000-0000-0000-0000-000000000001', 'debenture', 'Z', lpad(i::text, 3, '0'), 1000, 'pre', 0, '2024-01-01' from generate_series(1, 60) i;
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date)
  select s.funder_id, s.id, 'a0000000-0000-0000-0000-000000000005', 'paid', 1000, 1, 1000, '2024-01-10'::date + (((substr(s.series, 1, 3))::int * 13 + k * 97) % 950)
  from public.debenture_series s cross join generate_series(1, 7) k where s.emission = 'Z';

-- ================= A. guardas, na ordem (RN3.1.1) =================
select pg_temp.as_user(null);
select pg_temp.t('A1 sem sessão: forbidden', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('A2 fator verificado + aal1: mfa_required, sem dado', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', '');
select pg_temp.t('A3 claim aal ausente = aal1 (falha fechada)', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select pg_temp.t('A4 fator verificado + aal2: lê', pg_temp.err($q$select public.invest_evolucao()$q$) = 'OK');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal1');
select pg_temp.t('A5 ordem: fator + aal1 + termos pendentes responde mfa_required (aal2 antes de termos)', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal2');
select pg_temp.t('A6 aal2 mas termos pendentes: terms_pending', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000007', 'aal1');
select pg_temp.t('A7 sem fator, vinculado, termos pendentes: terms_pending', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000009', 'aal1');
select pg_temp.t('A8 sem vínculo e termos pendentes: terms_pending (guardas antes do vínculo; nenhum dado)', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select pg_temp.t('A9 sem vínculo e termos em dia: forbidden, inclusive com p_period inválido (nenhum dado e nenhuma pista)', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '1y', null)$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal1');
select pg_temp.t('A10 só vínculo com fundo inativo: forbidden', pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao('f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '57000000-0000-0000-0000-000000000007')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
savepoint s_term;
update public.invest_legal_versions set active = false where kind = 'privacy';
select coalesce((pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:terms_unavailable'), false) as r_a11 \gset
rollback to savepoint s_term;
select pg_temp.t('A11 sem versão ativa de privacidade: terms_unavailable', :'r_a11'::boolean);
savepoint s_term2;
update public.invest_legal_versions set active = false where kind = 'terms';
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v2', true);
select coalesce((pg_temp.err($q$select public.invest_evolucao()$q$) = 'P0001:terms_pending'), false) as r_a12 \gset
rollback to savepoint s_term2;
select pg_temp.t('A12 versão nova publicada depois do aceite: terms_pending', :'r_a12'::boolean);
select pg_temp.t('A13 depois de desfazer, Beto volta a ler', pg_temp.err($q$select public.invest_evolucao()$q$) = 'OK');

-- ================= B. p_funder, p_series e p_period: filtros, nunca autorização (RN3.1.2) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select pg_temp.t('B1 p_funder inativo, inexistente e nulo-uuid: a mesma resposta (SQLSTATE e texto)',
  pg_temp.err($q$select public.invest_evolucao('f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao('99999999-9999-9999-9999-999999999999')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao('00000000-0000-0000-0000-000000000000')$q$) = 'P0001:forbidden');
select pg_temp.t('B2 p_series de fundo inativo, inexistente, de outro investidor (S10 só do Beto), só com aporte pendente (S5), cotas (S3) e do fundo 2 com p_funder = fundo 1: todas forbidden, idênticas',
  pg_temp.err($q$select public.invest_evolucao(null, '12m', '57000000-0000-0000-0000-000000000007')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '99999999-9999-9999-9999-999999999999')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '5a000000-0000-0000-0000-00000000000a')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '55000000-0000-0000-0000-000000000005')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '53000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao('f1000000-0000-0000-0000-000000000001', '12m', '56000000-0000-0000-0000-000000000006')$q$) = 'P0001:forbidden');
select pg_temp.t('B3 p_series válida da Ana (própria, fundo 1) responde OK, com ou sem p_funder do mesmo fundo',
  pg_temp.err($q$select public.invest_evolucao(null, '12m', '52000000-0000-0000-0000-000000000002')$q$) = 'OK'
  and pg_temp.err($q$select public.invest_evolucao('f1000000-0000-0000-0000-000000000001', '12m', '52000000-0000-0000-0000-000000000002')$q$) = 'OK');
select pg_temp.t('B4 p_period fora da lista: invalid_period (sem dado); lista válida passa; nulo explícito também é inválido',
  pg_temp.err($q$select public.invest_evolucao(null, '1y')$q$) = 'P0001:invalid_period' and pg_temp.err($q$select public.invest_evolucao(null, '12M')$q$) = 'P0001:invalid_period'
  and pg_temp.err($q$select public.invest_evolucao(null, '')$q$) = 'P0001:invalid_period' and pg_temp.err($q$select public.invest_evolucao(null, '12m; select 1')$q$) = 'P0001:invalid_period'
  and pg_temp.err($q$select public.invest_evolucao(null, null)$q$) = 'P0001:invalid_period'
  and pg_temp.err($q$select public.invest_evolucao(null, '6m')$q$) = 'OK' and pg_temp.err($q$select public.invest_evolucao(null, '12m')$q$) = 'OK'
  and pg_temp.err($q$select public.invest_evolucao(null, '24m')$q$) = 'OK' and pg_temp.err($q$select public.invest_evolucao(null, 'all')$q$) = 'OK');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('B5 Beto com p_funder do fundo 2 da Ana (existe, mas não é dele) e p_series da Ana (S2, S4): igual a inexistente',
  pg_temp.err($q$select public.invest_evolucao('f2000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '52000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '56000000-0000-0000-0000-000000000006')$q$) = 'P0001:forbidden');

-- ================= C. conteúdo da Ana (hoje = 2026-08-17): eixo, valor, aplicado, fluxos =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select public.invest_evolucao() as ana \gset
select public.invest_evolucao('f1000000-0000-0000-0000-000000000001') as ana1 \gset
select public.invest_evolucao('f2000000-0000-0000-0000-000000000002') as ana2 \gset
select public.invest_evolucao(null, '6m') as ana6 \gset
select public.invest_evolucao(null, '24m') as ana24 \gset
select public.invest_evolucao(null, 'all') as anaall \gset
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select public.invest_evolucao() as beto \gset
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');

select pg_temp.t('C1 as_of = _today_br() fixado; funds lista os 2 fundos ativos (também com p_funder); selected/selected_series refletem os filtros; período 12m = 12 pontos de 2025-09-01 a hoje, passo mensal',
  :'ana'::jsonb ->> 'as_of' = '2026-08-17' and jsonb_array_length(:'ana'::jsonb -> 'funds') = 2 and jsonb_array_length(:'ana1'::jsonb -> 'funds') = 2
  and :'ana1'::jsonb ->> 'selected' = 'f1000000-0000-0000-0000-000000000001' and (:'ana'::jsonb -> 'selected') = 'null'::jsonb and (:'ana'::jsonb -> 'selected_series') = 'null'::jsonb
  and (:'ana'::jsonb #>> '{period,key}') = '12m' and (:'ana'::jsonb #>> '{period,from}') = '2025-09-01' and (:'ana'::jsonb #>> '{period,to}') = '2026-08-17'
  and (:'ana'::jsonb #>> '{period,step}') = 'month' and (:'ana'::jsonb #>> '{period,points}') = '12' and (:'ana'::jsonb #>> '{truncated,points}') = 'false');
-- Âncoras do fundo 1 (Ana). Quantidade x P.U. de cada série: S1 100 (jan) +40 (abr) a 1000/1050/1100/1150; S2 50 (mar; 40 após resgate de 10 em 10/06; base do juros de 31/05 = 1100) a 1000/1100/1200;
-- S4 20 (fev) a 1000/1100, resgate total em 20/05; S9 40 (mar) a 1000/1200. Cotas (S3) e aportes pendente/cancelado fora.
select pg_temp.t('C2 fundo 1 da Ana: 8 pontos (primeiro mês-fim com posição = 2026-01-31; último = hoje, não o fim do mês), value e invested conferem com a conta à mão', (
  select count(*) = 8 and bool_and(coalesce(p.value = e.v and p.invested = e.i, false)) from (select (x->>'date')::date d, (x->>'value')::numeric value, (x->>'invested')::numeric invested
      from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') x) p
  join (values ('2026-01-31'::date, 100000, 100000), ('2026-02-28', 120000, 120000), ('2026-03-31', 215000, 210000), ('2026-04-30', 259000, 252000), ('2026-05-31', 242000, 232000),
               ('2026-06-30', 238000, 222000), ('2026-07-31', 250000, 222000), ('2026-08-17', 257000, 222000)) e(d, v, i) using (d))
  and jsonb_array_length(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = 8
  and (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'first_date') = '2026-01-31');
select pg_temp.t('C3 value de cada ponto = soma dos round(_position_value(série, investidor, d), 2) calculados direto (as 4 séries pagas de debênture do fundo 1; cotas fora)', (
  select count(*) = 8 and bool_and((p->>'value')::numeric = (select sum(round(public._position_value(s.id, 'a0000000-0000-0000-0000-000000000001', (p->>'date')::date), 2))
        from public.debenture_series s where s.funder_id = 'f1000000-0000-0000-0000-000000000001' and s.kind = 'debenture'
          and exists (select 1 from public.debenture_subscriptions b where b.series_id = s.id and b.investor_id = 'a0000000-0000-0000-0000-000000000001' and b.status = 'paid')))
  from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') p));
select pg_temp.t('C4 invested de cada ponto = aportes pagos até a data menos custo dos resgates pagos até a data (conta independente por tabela; pendente e cancelado fora; juros não altera)', (
  select count(*) = 8 and bool_and((p->>'invested')::numeric =
      (select coalesce(sum(b.amount), 0) from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id where b.investor_id = 'a0000000-0000-0000-0000-000000000001' and s.kind = 'debenture'
          and s.funder_id = 'f1000000-0000-0000-0000-000000000001' and b.status = 'paid' and b.pay_date <= (p->>'date')::date)
    - (select coalesce(sum(r.cost), 0) from public.debenture_redemptions r join public.debenture_series s on s.id = r.series_id where r.investor_id = 'a0000000-0000-0000-0000-000000000001' and s.kind = 'debenture'
          and s.funder_id = 'f1000000-0000-0000-0000-000000000001' and r.status = 'paid' and r.pay_date <= (p->>'date')::date))
  from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') p));
select pg_temp.t('C5 fundo 2 da Ana: p_funder devolve só ele; 7 pontos desde 2026-02-28, 20000 até junho e 20600 depois (P.U. 1030 em julho); aplicado 20000',
  jsonb_array_length(:'ana2'::jsonb -> 'totals_series') = 1 and (:'ana2'::jsonb -> 'totals_series' -> 0 ->> 'fund_id') = 'f2000000-0000-0000-0000-000000000002'
  and pg_temp.dates(:'ana2'::jsonb -> 'totals_series' -> 0 -> 'points') = array['2026-02-28','2026-03-31','2026-04-30','2026-05-31','2026-06-30','2026-07-31','2026-08-17']::date[]
  and pg_temp.pt(:'ana2'::jsonb, 'f2000000-0000-0000-0000-000000000002', '2026-06-30', 'value') = 20000 and pg_temp.pt(:'ana2'::jsonb, 'f2000000-0000-0000-0000-000000000002', '2026-07-31', 'value') = 20600
  and pg_temp.pt(:'ana2'::jsonb, 'f2000000-0000-0000-0000-000000000002', '2026-08-17', 'invested') = 20000
  and pg_temp.pt(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002', '2026-08-17', 'value') = 20600 and jsonb_array_length(:'ana'::jsonb -> 'totals_series') = 2);
select pg_temp.t('C6 sem p_funder cada fundo vem num bloco próprio, sem somar entre fundos (ordem por nome do fundo)',
  (:'ana'::jsonb -> 'totals_series' -> 0 ->> 'fund') = 'Fundo Dois' and (:'ana'::jsonb -> 'totals_series' -> 1 ->> 'fund') = 'Fundo Um');
select pg_temp.t('C7 períodos: 6m = 6 pontos desde 2026-03-01 (fundo 1 com 6 pontos), 24m = 24 em janela (2024-09-01) e só 8 pontos com posição, all = desde o mês do primeiro aporte (2026-01-01) com 8 pontos; nada truncado', (
  (:'ana6'::jsonb #>> '{period,points}') = '6' and (:'ana6'::jsonb #>> '{period,from}') = '2026-03-01'
  and pg_temp.dates(pg_temp.tf(:'ana6'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = array['2026-03-31','2026-04-30','2026-05-31','2026-06-30','2026-07-31','2026-08-17']::date[]
  and (:'ana24'::jsonb #>> '{period,points}') = '24' and (:'ana24'::jsonb #>> '{period,from}') = '2024-09-01' and jsonb_array_length(pg_temp.tf(:'ana24'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = 8
  and (:'anaall'::jsonb #>> '{period,from}') = '2026-01-01' and (:'anaall'::jsonb #>> '{period,points}') = '8' and jsonb_array_length(pg_temp.tf(:'anaall'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = 8
  and (:'ana6'::jsonb #>> '{truncated,points}') = 'false' and (:'ana24'::jsonb #>> '{truncated,points}') = 'false' and (:'anaall'::jsonb #>> '{truncated,points}') = 'false'));
select pg_temp.t('C8 o 6m começa no meio da história: o aplicado do primeiro ponto já inclui o que veio antes da janela (210000 em 2026-03-31, igual ao do 12m)',
  pg_temp.pt(:'ana6'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-03-31', 'invested') = 210000 and pg_temp.pt(:'ana6'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-03-31', 'value') = 215000);
-- fluxos
select pg_temp.t('C9 fluxos do fundo 1 por mês (jan a ago): só pagos, no mês da pay_date, zeros explícitos em julho e agosto; resgate líquido = net; juros líquido = net; contagens', (
  select count(*) = 8 and bool_and(coalesce((f->>'contributions')::numeric = e.c and (f->>'contributions_count')::int = e.cn and (f->>'redemptions_net')::numeric = e.r and (f->>'redemptions_count')::int = e.rn
        and (f->>'interest_net')::numeric = e.j and (f->>'interest_count')::int = e.jn, false))
  from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows') f
  join (values ('2026-01-01'::date, 100000, 1, 0, 0, 0, 0), ('2026-02-01', 20000, 1, 0, 0, 0, 0), ('2026-03-01', 90000, 2, 0, 0, 0, 0), ('2026-04-01', 42000, 1, 0, 0, 0, 0),
               ('2026-05-01', 0, 0, 22000, 1, 450, 1), ('2026-06-01', 0, 0, 10850, 1, 0, 0), ('2026-07-01', 0, 0, 0, 0, 0, 0), ('2026-08-01', 0, 0, 0, 0, 0, 0)) e(m, c, cn, r, rn, j, jn)
    on (f->>'month')::date = e.m));
select pg_temp.t('C10 a soma dos meses = period_totals (ao centavo): 252000 em 5 aportes, 32850 em 2 resgates, 450 em 1 juros', (
  select (t->'period_totals'->>'contributions')::numeric = 252000 and (t->'period_totals'->>'contributions_count')::int = 5 and (t->'period_totals'->>'redemptions_net')::numeric = 32850
     and (t->'period_totals'->>'redemptions_count')::int = 2 and (t->'period_totals'->>'interest_net')::numeric = 450 and (t->'period_totals'->>'interest_count')::int = 1
     and (t->'period_totals'->>'contributions')::numeric = (select sum((f->>'contributions')::numeric) from jsonb_array_elements(t->'flows') f)
     and (t->'period_totals'->>'redemptions_net')::numeric = (select sum((f->>'redemptions_net')::numeric) from jsonb_array_elements(t->'flows') f)
     and (t->'period_totals'->>'interest_net')::numeric = (select sum((f->>'interest_net')::numeric) from jsonb_array_elements(t->'flows') f)
  from (select pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') t) z));
select pg_temp.t('C11 consistência 3.1 x 3.2: invested(mês) - invested(mês anterior) = aportes do mês - custo dos resgates do mês (juros não altera), em todos os meses a partir do 2º ponto', (
  select count(*) = 7 and bool_and(p.inv - p.prev = f.c - (select coalesce(sum(r.cost), 0) from public.debenture_redemptions r where r.investor_id = 'a0000000-0000-0000-0000-000000000001' and r.status = 'paid'
        and r.kind = 'resgate' and r.pay_date >= f.m and r.pay_date <= p.d))
  from (select (x->>'date')::date d, (x->>'invested')::numeric inv, lag((x->>'invested')::numeric) over (order by (x->>'date')::date) prev
        from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') x) p
  join (select (f->>'month')::date m, (f->>'contributions')::numeric c from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows') f) f
    on date_trunc('month', p.d)::date = f.m where p.prev is not null));
select pg_temp.t('C12 sem movimento: o mês sem fluxo traz zeros (não ausência) e o fundo 2 tem 7 meses de fluxo, só com o aporte de fevereiro', (
  select count(*) = 7 and sum((f->>'contributions')::numeric) = 20000 and count(*) filter (where (f->>'contributions')::numeric = 0 and (f->>'redemptions_net')::numeric = 0 and (f->>'interest_net')::numeric = 0) = 6
  from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002') -> 'flows') f));
select pg_temp.t('C13 pending_redemptions: 1 no fundo 1 (resgate pendente da S1; o cancelado e o pago não contam), 0 no fundo 2; undated_paid zerado',
  (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'pending_redemptions') = '1' and (pg_temp.tf(:'ana'::jsonb, 'f2000000-0000-0000-0000-000000000002') ->> 'pending_redemptions') = '0'
  and (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{undated_paid,contributions}') = '0' and (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{undated_paid,redemptions}') = '0');

-- ================= D. isolamento entre investidores (RN3.2.6) =================
-- Beto (mesmo fundo, mesma S1): valores e datas próprios. S1 30 (fev) + S10 5 (mar): 30000, 36500, 36500, 36500, 38000, 38000, 39500; aplicado 30000 depois 35000.
select pg_temp.t('D1 Beto: pontos próprios (7 pontos desde 2026-02-28) e nada da Ana', (
  select count(*) = 7 and bool_and(coalesce(p.value = e.v and p.invested = e.i, false)) from (select (x->>'date')::date d, (x->>'value')::numeric value, (x->>'invested')::numeric invested
      from jsonb_array_elements(pg_temp.tf(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') x) p
  join (values ('2026-02-28'::date, 30000, 30000), ('2026-03-31', 36500, 35000), ('2026-04-30', 36500, 35000), ('2026-05-31', 36500, 35000), ('2026-06-30', 38000, 35000), ('2026-07-31', 38000, 35000),
               ('2026-08-17', 39500, 35000)) e(d, v, i) using (d))
  and jsonb_array_length(:'beto'::jsonb -> 'funds') = 1 and jsonb_array_length(:'beto'::jsonb -> 'totals_series') = 1
  and (pg_temp.tf(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'first_date') = '2026-02-28');
select pg_temp.t('D2 fluxos do Beto: só os dele (fev 30000, mar 5000), sem o resgate, o juros nem os aportes da Ana', (
  select (t->'period_totals'->>'contributions')::numeric = 35000 and (t->'period_totals'->>'contributions_count')::int = 2 and (t->'period_totals'->>'redemptions_net')::numeric = 0
     and (t->'period_totals'->>'interest_net')::numeric = 0 and (t->>'pending_redemptions') = '1'
  from (select pg_temp.tf(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001') t) z));
select pg_temp.t('D3 séries do Beto (S1 e S10) e da Ana (S1, S2, S4, S6, S9) nas listas; nenhuma série de um aparece para o outro, e os valores da Ana nunca saem no Beto', (
  select array_agg(e->>'series_id' order by e->>'series_id') = array['51000000-0000-0000-0000-000000000001','5a000000-0000-0000-0000-00000000000a'] from jsonb_array_elements(:'beto'::jsonb -> 'series_list') e)
  and (select array_agg(e->>'series_id' order by e->>'series_id') = array['51000000-0000-0000-0000-000000000001','52000000-0000-0000-0000-000000000002','54000000-0000-0000-0000-000000000004',
         '56000000-0000-0000-0000-000000000006','59000000-0000-0000-0000-000000000009'] from jsonb_array_elements(:'ana'::jsonb -> 'series_list') e)
  and (select count(*) = 0 from jsonb_array_elements(:'beto'::jsonb -> 'totals_series' -> 0 -> 'points') p where (p->>'value')::numeric in (100000, 120000, 215000, 259000, 242000, 238000, 250000, 257000))
  and (select count(*) = 0 from jsonb_array_elements(:'ana'::jsonb -> 'totals_series') t, jsonb_array_elements(t -> 'points') p where (p->>'value')::numeric in (30000, 36500, 38000, 39500)));

-- ================= E. consistência com o Painel no último ponto (RN3.1.8, P3-05) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select public.invest_painel('f1000000-0000-0000-0000-000000000001') as pan1 \gset
select pg_temp.t('E1 com resgate pendente (S1, 5 unidades a P.U. 1150): último ponto - total do Painel = 5750 exatos e pending_redemptions > 0 (a diferença é explicada pelo servidor)',
  pg_temp.pt(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') - (select (e->>'value')::numeric from jsonb_array_elements(:'pan1'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001') = 5750
  and (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'pending_redemptions')::int > 0);
select pg_temp.t('E4 "aplicado" não é o do Painel quando há resgate pendente: o Painel desconta também o custo do pendente (5250); a Evolução só o do pago. Diferença = custo do resgate pendente, exata',
  pg_temp.pt(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'invested') - (select (e->>'invested')::numeric from jsonb_array_elements(:'pan1'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001') = 5250);
savepoint s_pend;
update public.debenture_redemptions set status = 'cancelled' where status = 'pending';
select public.invest_painel('f1000000-0000-0000-0000-000000000001') as pan1b \gset
select public.invest_evolucao('f1000000-0000-0000-0000-000000000001') as ana1b \gset
select coalesce((pg_temp.pt(:'ana1b'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = (select (e->>'value')::numeric from jsonb_array_elements(:'pan1b'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001')
  and pg_temp.pt(:'ana1b'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 257000 and (pg_temp.tf(:'ana1b'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'pending_redemptions') = '0'), false) as r_e2 \gset
rollback to savepoint s_pend;
select pg_temp.t('E2 sem resgate pendente: último ponto = totals.value do Painel, ao centavo (257000), e pending_redemptions = 0', :'r_e2'::boolean);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select public.invest_painel() as panb \gset
select pg_temp.t('E3 Beto (resgate pendente de 2 unidades a 1150): diferença para o Painel = 2300; o Painel conta o aporte do Beto como a Evolução',
  pg_temp.pt(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') - (select (e->>'value')::numeric from jsonb_array_elements(:'panb'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001') = 2300);
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');

-- ================= F. série por série (3.3) =================
select public.invest_evolucao(null, '12m', '51000000-0000-0000-0000-000000000001') as s1 \gset
select public.invest_evolucao(null, '12m', '52000000-0000-0000-0000-000000000002') as s2 \gset
select public.invest_evolucao(null, '12m', '54000000-0000-0000-0000-000000000004') as s4 \gset
select public.invest_evolucao(null, '12m', '59000000-0000-0000-0000-000000000009') as s9 \gset
select pg_temp.t('F1 a soma dos value das séries em cada data = value do fundo (4 chamadas por série; ausente conta 0), em todos os 8 pontos', (
  select count(*) = 8 and bool_and(coalesce((p->>'value')::numeric = coalesce(pg_temp.spn(:'s1'::jsonb, (p->>'date')::date, 'value'), 0) + coalesce(pg_temp.spn(:'s2'::jsonb, (p->>'date')::date, 'value'), 0)
      + coalesce(pg_temp.spn(:'s4'::jsonb, (p->>'date')::date, 'value'), 0) + coalesce(pg_temp.spn(:'s9'::jsonb, (p->>'date')::date, 'value'), 0), false))
  from jsonb_array_elements(pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') p));
select pg_temp.t('F2 série com p_series: totals_series vazio, selected_series devolvido, series_data com os pontos desta série e o eixo do fundo (8 pontos)',
  (:'s2'::jsonb -> 'totals_series') = '[]'::jsonb and (:'s2'::jsonb ->> 'selected_series') = '52000000-0000-0000-0000-000000000002' and (:'s2'::jsonb #>> '{series_data,series_id}') = '52000000-0000-0000-0000-000000000002'
  and (:'s2'::jsonb #>> '{series_data,series}') = '1ª · B' and jsonb_array_length(:'s2'::jsonb -> 'series_data' -> 'points') = 8 and (:'s2'::jsonb #>> '{series_data,status}') = 'open');
select pg_temp.t('F3 ausente x zero: S2 antes do primeiro aporte (jan, fev) = null em value, quantity e invested; S4 depois do resgate total = 0 (real) em value, quantity e investido líquido', (
  pg_temp.sp(:'s2'::jsonb, '2026-01-31', 'value') = 'null'::jsonb and pg_temp.sp(:'s2'::jsonb, '2026-02-28', 'quantity') = 'null'::jsonb and pg_temp.sp(:'s2'::jsonb, '2026-02-28', 'invested') = 'null'::jsonb
  and pg_temp.sp(:'s4'::jsonb, '2026-01-31', 'value') = 'null'::jsonb and pg_temp.spn(:'s4'::jsonb, '2026-04-30', 'value') = 22000
  and pg_temp.spn(:'s4'::jsonb, '2026-05-31', 'value') = 0 and pg_temp.spn(:'s4'::jsonb, '2026-05-31', 'quantity') = 0 and pg_temp.spn(:'s4'::jsonb, '2026-05-31', 'invested') = 0
  and pg_temp.spn(:'s4'::jsonb, '2026-08-17', 'value') = 0 and pg_temp.sp(:'s4'::jsonb, '2026-08-17', 'value') <> 'null'::jsonb));
select pg_temp.t('F4 S2: valor 50000, 50000, 55000 (base do juros), 44000, 48000, 48000; quantidade 50, 50, 50, 40, 40, 40; aplicado 50000 até maio e 40000 depois do resgate', (
  select count(*) = 6 and bool_and(coalesce((p->>'value')::numeric = e.v and (p->>'quantity')::numeric = e.q and (p->>'invested')::numeric = e.i, false))
  from jsonb_array_elements(:'s2'::jsonb -> 'series_data' -> 'points') p
  join (values ('2026-03-31'::date, 50000, 50, 50000), ('2026-04-30', 50000, 50, 50000), ('2026-05-31', 55000, 50, 50000), ('2026-06-30', 44000, 40, 40000), ('2026-07-31', 48000, 40, 40000), ('2026-08-17', 48000, 40, 40000)) e(d, v, q, i)
    on (p->>'date')::date = e.d));
select pg_temp.t('F5 quantity de cada ponto = _position_qty(série, investidor, d) direto, nas 4 séries; S1 tem 140 em 2026-04-30',
  pg_temp.qty_ok(:'s1'::jsonb, '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001') and pg_temp.qty_ok(:'s2'::jsonb, '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001')
  and pg_temp.qty_ok(:'s4'::jsonb, '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001') and pg_temp.qty_ok(:'s9'::jsonb, '59000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-000000000001')
  and pg_temp.spn(:'s1'::jsonb, '2026-04-30', 'quantity') = 140);
select pg_temp.t('F6 fluxos e totais da série: S2 tem aporte de março (50000), juros de maio (450) e resgate de junho (10850); pending_redemptions por série (S1 = 1; S2 = 0)', (
  select (:'s2'::jsonb #>> '{series_data,period_totals,contributions}')::numeric = 50000 and (:'s2'::jsonb #>> '{series_data,period_totals,interest_net}')::numeric = 450
     and (:'s2'::jsonb #>> '{series_data,period_totals,redemptions_net}')::numeric = 10850 and (:'s2'::jsonb #>> '{series_data,period_totals,contributions_count}') = '1'
     and (:'s2'::jsonb #>> '{series_data,pending_redemptions}') = '0' and (:'s1'::jsonb #>> '{series_data,pending_redemptions}') = '1'
     and jsonb_array_length(:'s2'::jsonb -> 'series_data' -> 'flows') = 8));
select pg_temp.t('F7 lista do seletor da Ana (fundo 1 com p_series): 4 séries, fidc_quota, pendente-só e série de outro investidor fora; abertas por valor decrescente (S1 161000, S2 48000, S9 48000 empate pelo nome B < D), encerrada por último (S4, 0)', (
  select array_agg(e->>'series' order by o) = array['1ª · A', '1ª · B', '1ª · D', '1ª · C'] and array_agg(e->>'status' order by o) = array['open', 'open', 'open', 'closed']
     and array_agg((e->>'value')::numeric order by o) = array[161000, 48000, 48000, 0]::numeric[] and count(*) = 4
  from jsonb_array_elements(:'s2'::jsonb -> 'series_list') with ordinality t(e, o)));
select pg_temp.t('F8 sem p_series a lista traz as séries de todos os fundos da Ana (fundo, depois valor): fundo Dois primeiro; as 5 séries; "encerrada" = quantidade zero hoje e sem resgate pendente', (
  select array_agg(e->>'series' order by o) = array['2ª · A', '1ª · A', '1ª · B', '1ª · D', '1ª · C'] and array_agg(e->>'fund' order by o) = array['Fundo Dois', 'Fundo Um', 'Fundo Um', 'Fundo Um', 'Fundo Um']
  from jsonb_array_elements(:'ana'::jsonb -> 'series_list') with ordinality t(e, o)));
savepoint s_pend4;
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '54000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000001', 'resgate', 1, 1100, 1100, 1000, 100, 0, 0, 1100, 'pending', '2026-08-30');
select coalesce(((
  select (select e->>'status' from jsonb_array_elements(x -> 'series_list') e where e->>'series_id' = '54000000-0000-0000-0000-000000000004') = 'open'
     and (select e->>'status' from jsonb_array_elements((select public.invest_evolucao('f1000000-0000-0000-0000-000000000001', '12m', '54000000-0000-0000-0000-000000000004')) -> 'series_list') e where e->>'series_id' = '54000000-0000-0000-0000-000000000004') = 'open'
     and ((select public.invest_evolucao('f1000000-0000-0000-0000-000000000001', '12m', '54000000-0000-0000-0000-000000000004')) #>> '{series_data,pending_redemptions}') = '1'
  from (select public.invest_evolucao() x) z)), false) as r_f9 \gset
rollback to savepoint s_pend4;
select pg_temp.t('F9 série com quantidade zero hoje mas com resgate pendente ainda não é encerrada (P2-04): S4 com resgate pendente vira open', :'r_f9'::boolean);
savepoint s_close;
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'resgate', 40, 1200, 48000, 40000, 8000, 0, 0, 48000, 'paid', '2026-08-10');
select coalesce(((
  select (select e->>'status' from jsonb_array_elements(x -> 'series_list') e where e->>'series_id' = '52000000-0000-0000-0000-000000000002') = 'closed'
     and (select array_agg(e->>'series' order by o) from jsonb_array_elements(x -> 'series_list') with ordinality t(e, o) where e->>'fund' = 'Fundo Um') = array['1ª · A', '1ª · D', '1ª · B', '1ª · C']
     and pg_temp.pt(x, 'f1000000-0000-0000-0000-000000000001', '2026-07-31', 'value') = 250000 and pg_temp.pt(x, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 209000
  from (select public.invest_evolucao('f1000000-0000-0000-0000-000000000001') x) z)), false) as r_f10 \gset
rollback to savepoint s_close;
select pg_temp.t('F10 resgate total pago da S2 em 10/08: S2 vira closed e vai para o fim da lista, com ponto real 0 em hoje; o ponto de julho continua 48000', :'r_f10'::boolean);

-- ================= G. caso sem posição, aporte pendente, série indexada, defesas =================
select pg_temp.as_user('11000000-0000-0000-0000-00000000000a', 'aal1');
select public.invest_evolucao() as gil \gset
select pg_temp.t('G1 vinculado só com aporte pendente: estado vazio (period.points = 0, from = null, to = hoje), o fundo vem com pontos vazios e zeros, lista vazia, nada truncado, sem erro; também com 6m, 24m e all', (
  (:'gil'::jsonb #>> '{period,points}') = '0' and (:'gil'::jsonb -> 'period' -> 'from') = 'null'::jsonb and (:'gil'::jsonb #>> '{period,to}') = '2026-08-17'
  and (select bool_and((public.invest_evolucao(null, k) #>> '{period,points}') = '0' and (public.invest_evolucao(null, k) -> 'period' -> 'from') = 'null'::jsonb) from unnest(array['6m','24m','all']) k) and
  jsonb_array_length(:'gil'::jsonb -> 'totals_series') = 1 and jsonb_array_length(:'gil'::jsonb -> 'totals_series' -> 0 -> 'points') = 0 and (:'gil'::jsonb -> 'totals_series' -> 0 -> 'first_date') = 'null'::jsonb
  and (:'gil'::jsonb -> 'series_list') = '[]'::jsonb and (:'gil'::jsonb -> 'totals_series' -> 0 -> 'flows') = '[]'::jsonb
  and (:'gil'::jsonb #>> '{totals_series,0,period_totals,contributions}')::numeric = 0 and (:'gil'::jsonb #>> '{truncated,points}') = 'false' and (:'gil'::jsonb #>> '{truncated,series}') = 'false'
  and pg_temp.err($q$select public.invest_evolucao(null, 'all')$q$) = 'OK' and pg_temp.err($q$select public.invest_evolucao(null, '12m', '51000000-0000-0000-0000-000000000001')$q$) = 'P0001:forbidden'));
-- Eva: série S8 cdi_plus SEM linhas de P.U.: o valor vem do índice (caso da lacuna de P.U.; _series_factor do stub)
select pg_temp.as_user('11000000-0000-0000-0000-000000000006', 'aal2');
select public.invest_evolucao() as eva \gset
select pg_temp.t('G2 série indexada sem linhas de valuations: cada ponto = round(_position_value) direto, o valor cresce mês a mês e é maior que o principal (10000) depois da data do aporte', (
  select count(*) = 6 and bool_and((p->>'value')::numeric = round(public._position_value('58000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000006', (p->>'date')::date), 2))
     and bool_and((p->>'value')::numeric > 10000) and (select bool_and(v > lag_v) from (select (x->>'value')::numeric v, lag((x->>'value')::numeric) over (order by x->>'date') lag_v
        from jsonb_array_elements(:'eva'::jsonb -> 'totals_series' -> 0 -> 'points') x) q where lag_v is not null)
  from jsonb_array_elements(:'eva'::jsonb -> 'totals_series' -> 0 -> 'points') p));
-- defesas: aporte e resgate 'paid' sem pay_date (hoje 0 em produção) não somem em silêncio e não entram nos pontos
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
savepoint s_undated;
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'paid', 1000, 1, 1000, null);
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'resgate', 1, 1200, 1200, 1000, 200, 0, 0, 1200, 'paid', null);
select public.invest_evolucao() as anau \gset
select coalesce(((pg_temp.tf(:'anau'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{undated_paid,contributions}') = '1' and (pg_temp.tf(:'anau'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{undated_paid,redemptions}') = '1'
  and (pg_temp.tf(:'anau'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points')
  and (pg_temp.tf(:'anau'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows') = (pg_temp.tf(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows')), false) as r_g3 \gset
rollback to savepoint s_undated;
select pg_temp.t('G3 aporte pago e resgate pago sem pay_date: contados em undated_paid (1 e 1), fora de pontos e fluxos (pontos e totais idênticos aos de antes)', :'r_g3'::boolean);
savepoint s_inactive;
update public.funders set active = false where id = 'f2000000-0000-0000-0000-000000000002';
select coalesce((jsonb_array_length((public.invest_evolucao()) -> 'funds') = 1 and jsonb_array_length((public.invest_evolucao()) -> 'totals_series') = 1
  and pg_temp.err($q$select public.invest_evolucao('f2000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '56000000-0000-0000-0000-000000000006')$q$) = 'P0001:forbidden'), false) as r_g4 \gset
rollback to savepoint s_inactive;
select pg_temp.t('G4 fundo desativado depois do vínculo: some de funds e de totals_series, p_funder dele e p_series dele viram forbidden', :'r_g4'::boolean);

-- ================= H. virada de mês e de ano (RN3.1.4) =================
select pg_temp.today('2026-02-28');
select pg_temp.t('H1 hoje = último dia do mês (2026-02-28): o último ponto é hoje e não há ponto duplicado; fundo 1 com 2 pontos (31/01 e 28/02)',
  pg_temp.dates(pg_temp.tf(public.invest_evolucao(null, '6m'), 'f1000000-0000-0000-0000-000000000001') -> 'points') = array['2026-01-31','2026-02-28']::date[]);
select pg_temp.today('2027-01-01');
select public.invest_evolucao(null, '6m') as ano \gset
select pg_temp.t('H2 virada de ano (hoje = 2027-01-01): 6 meses de 2026-08-01, pontos 31/12 e o do dia 01/01 (mês corrente parcial), sem pular nem duplicar; fluxo de janeiro/27 existe e é zero', (
  (:'ano'::jsonb #>> '{period,from}') = '2026-08-01' and (:'ano'::jsonb #>> '{period,points}') = '6'
  and pg_temp.dates(pg_temp.tf(:'ano'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') = array['2026-08-31','2026-09-30','2026-10-31','2026-11-30','2026-12-31','2027-01-01']::date[]
  and (select (f->>'contributions')::numeric = 0 from jsonb_array_elements(pg_temp.tf(:'ano'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows') f where (f->>'month')::date = '2027-01-01')));
select pg_temp.today('2026-12-31');
select pg_temp.t('H3 hoje = 2026-12-31: último ponto 2026-12-31 e janela de 12 meses de 2026-01-01',
  (public.invest_evolucao(null, '12m') #>> '{period,from}') = '2026-01-01' and (pg_temp.dates(pg_temp.tf(public.invest_evolucao(null, '12m'), 'f1000000-0000-0000-0000-000000000001') -> 'points'))[12] = '2026-12-31');
select pg_temp.today('2026-08-17');

-- ================= I. limites e controle de custo (RN3.1.12, RN3.1.13) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000005', 'aal1');
select public.invest_evolucao(null, 'all') as ze_all \gset
select public.invest_evolucao(null, '6m') as ze_6 \gset
select public.invest_evolucao(null, '12m', (select id from public.debenture_series where emission = 'Z' and series = '001')) as ze_s \gset
select pg_temp.t('I1 Zé (60 séries, 420 aportes) com all: pontos = min(61, custo/aportes), truncado do mais antigo para o mais novo (from = primeiro dia de hoje - (n-1) meses), último ponto = hoje', (
  select (:'ze_all'::jsonb #>> '{truncated,points}') = 'true'
     and (:'ze_all'::jsonb #>> '{period,points}')::int = least(61, greatest(1, (:'ze_all'::jsonb #>> '{limits,cost}')::int / 420))
     and (:'ze_all'::jsonb #>> '{period,points}')::int * 420 <= (:'ze_all'::jsonb #>> '{limits,cost}')::int
     and (:'ze_all'::jsonb #>> '{period,from}')::date = (date '2026-08-01' - make_interval(months => (:'ze_all'::jsonb #>> '{period,points}')::int - 1))::date
     and (pg_temp.dates(:'ze_all'::jsonb -> 'totals_series' -> 0 -> 'points'))[(:'ze_all'::jsonb #>> '{period,points}')::int] = '2026-08-17'
     and jsonb_array_length(:'ze_all'::jsonb -> 'totals_series' -> 0 -> 'points') = (:'ze_all'::jsonb #>> '{period,points}')::int));
select pg_temp.t('I2 truncamento por pontos: o último ponto continua exato (soma de TODAS as 60 séries, 420000), e a lista de séries é limitada a 50 com truncated.series = true; limits devolvidos', (
  pg_temp.pt(:'ze_all'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 420000
  and pg_temp.pt(:'ze_all'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = (select sum(round(public._position_value(s.id, 'a0000000-0000-0000-0000-000000000005', '2026-08-17'), 2)) from public.debenture_series s where s.emission = 'Z')
  and jsonb_array_length(:'ze_all'::jsonb -> 'series_list') = 50 and (:'ze_all'::jsonb #>> '{truncated,series}') = 'true'
  and (:'ze_all'::jsonb #>> '{limits,points}') = '61' and (:'ze_all'::jsonb #>> '{limits,series}') = '50' and (:'ze_all'::jsonb #>> '{limits,cost}')::int > 0));
select pg_temp.t('I3 6m cabe no custo quando 6 x 420 <= limite e é cortado quando não cabe (o corte nunca passa do limite)', (
  case when 6 * 420 <= (:'ze_6'::jsonb #>> '{limits,cost}')::int then (:'ze_6'::jsonb #>> '{truncated,points}') = 'false' and (:'ze_6'::jsonb #>> '{period,points}') = '6'
       else (:'ze_6'::jsonb #>> '{truncated,points}') = 'true' and (:'ze_6'::jsonb #>> '{period,points}')::int * 420 <= (:'ze_6'::jsonb #>> '{limits,cost}')::int end));
select pg_temp.t('I4 uma série por chamada de um investidor com 60 séries: custo só dos 7 aportes dela, sem corte de pontos em 12m; série_list continua limitada a 50 e totals_series vazio', (
  (:'ze_s'::jsonb #>> '{truncated,points}') = 'false' and (:'ze_s'::jsonb #>> '{period,points}') = '12' and (:'ze_s'::jsonb -> 'totals_series') = '[]'::jsonb and jsonb_array_length(:'ze_s'::jsonb -> 'series_list') = 50));
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');

-- ================= J. varredura de chaves e valores proibidos (RN3.1.11) =================
select pg_temp.t('J1 nenhuma chave proibida em nenhuma resposta (document, cnpj, cpf, email, investor, investor_id, indexer, rate, commission, originator, legal_name, detail, accrued, offer, party, token, password)', (
  select count(*) = 0 from (select pg_temp.keys(:'ana'::jsonb) k union all select pg_temp.keys(:'beto'::jsonb) union all select pg_temp.keys(:'s2'::jsonb) union all select pg_temp.keys(:'eva'::jsonb)
    union all select pg_temp.keys(:'ze_all'::jsonb) union all select pg_temp.keys(:'gil'::jsonb) union all select pg_temp.keys(:'anaall'::jsonb)) z
  where z.k ~* '(document|cnpj|cpf|email|investor|indexer|^rate$|commission|originator|legal_name|detail|accrued|last_interest|offer|interest_rate|token|password|party)'));
select pg_temp.t('J2 o conjunto de chaves de toda a resposta (chamada geral + chamada por série) é exatamente a lista branca do contrato', (
  select (select coalesce(array_agg(k order by k), '{}') from (select pg_temp.keys(:'ana'::jsonb) k union select pg_temp.keys(:'s2'::jsonb)) z)
       = (select array_agg(x order by x) from unnest(array['as_of','contributions','contributions_count','cost','date','first_date','flows','from','fund','fund_id','funds','id','interest_count','interest_net','invested','key',
           'limits','month','name','pending_redemptions','period','period_totals','points','quantity','redemptions','redemptions_count','redemptions_net','selected','selected_series','series','series_data','series_id',
           'series_list','status','step','to','totals_series','truncated','undated_paid','value']) x)));
select pg_temp.t('J3 chaves exatas: total do fundo, ponto do fundo, ponto da série, fluxo, lista e raiz (conjuntos fechados, sem chave a mais)', (
  select (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb) k) = array['as_of','funds','limits','period','selected','selected_series','series_data','series_list','totals_series','truncated']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'totals_series' -> 0) k) = array['first_date','flows','fund','fund_id','pending_redemptions','period_totals','points','undated_paid']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'totals_series' -> 0 -> 'points' -> 0) k) = array['date','invested','value']
     and (select array_agg(k order by k) from jsonb_object_keys(:'s2'::jsonb -> 'series_data' -> 'points' -> 0) k) = array['date','invested','quantity','value']
     and (select array_agg(k order by k) from jsonb_object_keys(:'s2'::jsonb -> 'series_data') k) = array['first_date','flows','fund','fund_id','pending_redemptions','period_totals','points','series','series_id','status','undated_paid']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'totals_series' -> 0 -> 'flows' -> 0) k) = array['contributions','contributions_count','interest_count','interest_net','month','redemptions_count','redemptions_net']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'series_list' -> 0) k) = array['fund','fund_id','series','series_id','status','value']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'period') k) = array['from','key','points','step','to']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'truncated') k) = array['points','series']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'limits') k) = array['cost','points','series']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'funds' -> 0) k) = array['id','name']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'totals_series' -> 0 -> 'undated_paid') k) = array['contributions','redemptions']
     and (select array_agg(k order by k) from jsonb_object_keys(:'ana'::jsonb -> 'totals_series' -> 0 -> 'period_totals') k) = array['contributions','contributions_count','interest_count','interest_net','redemptions_count','redemptions_net']));
select pg_temp.t('J4 nenhum valor sensível: CNPJ, e-mails e nomes dos investidores (Ana, Beto, Eva, Zé, Gil) nunca saem; nome de série e de fundo sim', (
  select bool_and(not (j::text ~* '(11111111000111|22222222000122|66666666000166|55555555000155|99999999000199|@ex\.com|"(Ana|Beto|Eva|Ze|Gil)")')) from (values (:'ana'::jsonb), (:'beto'::jsonb), (:'s2'::jsonb), (:'eva'::jsonb), (:'ze_all'::jsonb), (:'gil'::jsonb)) x(j)));
select pg_temp.t('J5 cotas (fidc_quota) fora de totais, pontos, lista e fluxos (a série de cotas tem aporte pago em janeiro: 10000 que não entra em invested nem em contributions)',
  not exists (select 1 from jsonb_array_elements(:'ana'::jsonb -> 'series_list') e where e->>'series_id' = '53000000-0000-0000-0000-000000000003')
  and pg_temp.pt(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-01-31', 'invested') = 100000);

-- ================= M. dois cadastros (party_id) do mesmo usuário no mesmo fundo, série em comum (A1 da verificação) =================
-- Hana: cadastro A (S1 10 un em 20/05, S9 5 un em 25/05) e cadastro B (S1 20 un em 10/06). Somam por série e por fundo; cada série sai uma só vez.
select pg_temp.as_user('11000000-0000-0000-0000-00000000000b', 'aal1');
select public.invest_evolucao() as hana \gset
select public.invest_evolucao(null, '12m', '51000000-0000-0000-0000-000000000001') as hana_s1 \gset
select public.invest_evolucao(null, '12m', '59000000-0000-0000-0000-000000000009') as hana_s9 \gset
select public.invest_painel() as hana_pan \gset
select pg_temp.t('M1 sem erro 21000: a chamada geral e as chamadas por série respondem OK com os 2 cadastros', pg_temp.err($q$select public.invest_evolucao()$q$) = 'OK'
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '51000000-0000-0000-0000-000000000001')$q$) = 'OK' and pg_temp.err($q$select public.invest_evolucao('f1000000-0000-0000-0000-000000000001', 'all')$q$) = 'OK');
select pg_temp.t('M2 um só bloco de fundo e pontos somados dos 2 cadastros: valor 15500, 38000, 39000, 40500; aplicado 15500, 37500, 37500, 37500 (conta à mão)', (
  select count(*) = 4 and bool_and(coalesce(p.value = e.v and p.invested = e.i, false)) from (select (x->>'date')::date d, (x->>'value')::numeric value, (x->>'invested')::numeric invested
      from jsonb_array_elements(pg_temp.tf(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') x) p
  join (values ('2026-05-31'::date, 15500, 15500), ('2026-06-30', 38000, 37500), ('2026-07-31', 39000, 37500), ('2026-08-17', 40500, 37500)) e(d, v, i) using (d))
  and jsonb_array_length(:'hana'::jsonb -> 'totals_series') = 1 and (pg_temp.tf(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001') ->> 'first_date') = '2026-05-31');
select pg_temp.t('M3 value de cada ponto = soma das helpers diretas dos DOIS cadastros nas 2 séries', (
  select count(*) = 4 and bool_and((p->>'value')::numeric = (select sum(round(public._position_value(sid, party, (p->>'date')::date), 2))
      from (values ('51000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-00000000000a'::uuid), ('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b'),
                   ('59000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000a')) v(sid, party)))
  from jsonb_array_elements(pg_temp.tf(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') p));
select pg_temp.t('M4 series_list sem duplicar: S1 (34500) e S9 (6000), abertas, nessa ordem; só 2 linhas', (
  select array_agg(e->>'series_id' order by o) = array['51000000-0000-0000-0000-000000000001', '59000000-0000-0000-0000-000000000009'] and array_agg((e->>'value')::numeric order by o) = array[34500, 6000]::numeric[]
     and array_agg(e->>'status' order by o) = array['open', 'open'] and count(*) = 2
  from jsonb_array_elements(:'hana'::jsonb -> 'series_list') with ordinality t(e, o))
  and jsonb_array_length(:'hana_s1'::jsonb -> 'series_list') = 2 and jsonb_array_length(:'hana_s9'::jsonb -> 'series_list') = 2);
select pg_temp.t('M5 series_data da S1 soma os 2 cadastros: valor 10500, 33000, 33000, 34500; quantidade 10, 30, 30, 30; aplicado 10500, 32500, 32500, 32500; uma só série, totals_series vazio', (
  select count(*) = 4 and bool_and(coalesce((p->>'value')::numeric = e.v and (p->>'quantity')::numeric = e.q and (p->>'invested')::numeric = e.i, false))
  from jsonb_array_elements(:'hana_s1'::jsonb -> 'series_data' -> 'points') p
  join (values ('2026-05-31'::date, 10500, 10, 10500), ('2026-06-30', 33000, 30, 32500), ('2026-07-31', 33000, 30, 32500), ('2026-08-17', 34500, 30, 32500)) e(d, v, q, i) on (p->>'date')::date = e.d)
  and (:'hana_s1'::jsonb -> 'totals_series') = '[]'::jsonb and (:'hana_s1'::jsonb #>> '{series_data,status}') = 'open');
select pg_temp.t('M6 S9 (só o cadastro A): valor 5000, 5000, 6000, 6000; quantidade 5', (
  select count(*) = 4 and bool_and(coalesce((p->>'value')::numeric = e.v and (p->>'quantity')::numeric = 5, false))
  from jsonb_array_elements(:'hana_s9'::jsonb -> 'series_data' -> 'points') p
  join (values ('2026-05-31'::date, 5000), ('2026-06-30', 5000), ('2026-07-31', 6000), ('2026-08-17', 6000)) e(d, v) on (p->>'date')::date = e.d));
select pg_temp.t('M7 fluxos somam os cadastros: maio 15500 (2 aportes), junho 22000 (1), julho e agosto zero; total 37500 em 3; pending_redemptions 0', (
  select (t->'period_totals'->>'contributions')::numeric = 37500 and (t->'period_totals'->>'contributions_count') = '3' and (t->>'pending_redemptions') = '0'
     and (select (f->>'contributions')::numeric = 15500 and (f->>'contributions_count') = '2' from jsonb_array_elements(t->'flows') f where f->>'month' = '2026-05-01')
     and (select (f->>'contributions')::numeric = 22000 from jsonb_array_elements(t->'flows') f where f->>'month' = '2026-06-01')
     and (select count(*) = 2 from jsonb_array_elements(t->'flows') f where (f->>'contributions')::numeric = 0)
  from (select pg_temp.tf(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001') t) z));
select pg_temp.t('M8 igual ao Painel: último ponto = totals.value do Painel para a Hana (40500), que também soma os 2 cadastros',
  pg_temp.pt(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = (select (e->>'value')::numeric from jsonb_array_elements(:'hana_pan'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001')
  and pg_temp.pt(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 40500);
select pg_temp.t('M9 isolamento: nada da Ana, do Beto ou do Ivo na Hana (séries S2, S4, S10, S11 fora; valores deles fora), e nada da Hana nos totais da Ana e do Beto', (
  select not exists (select 1 from jsonb_array_elements(:'hana'::jsonb -> 'series_list') e where e->>'series_id' in ('52000000-0000-0000-0000-000000000002','54000000-0000-0000-0000-000000000004','5a000000-0000-0000-0000-00000000000a','5b000000-0000-0000-0000-00000000000b'))
  and not exists (select 1 from jsonb_array_elements(pg_temp.tf(:'hana'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') p where (p->>'value')::numeric in (100000, 120000, 215000, 36500, 38000 + 1, 12000)))
  and pg_temp.err($q$select public.invest_evolucao(null, '12m', '5b000000-0000-0000-0000-00000000000b')$q$) = 'P0001:forbidden'
  and pg_temp.pt(:'ana'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 257000 and pg_temp.pt(:'beto'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = 39500);

-- ================= N. fronteira de data: aporte e resgate pagos EXATAMENTE na data de um ponto (M1 da verificação) =================
-- Ivo (S11, P.U. 1000): aporte 10 un em 31/05 (fim de mês), resgate de 3 un em 30/06 (fim de mês, custo 3000), aporte 2 un em 01/07 (1º dia do mês), aporte 4 un e resgate 1 un em 17/08 (hoje).
select pg_temp.as_user('11000000-0000-0000-0000-00000000000c', 'aal1');
select public.invest_evolucao() as ivo \gset
select public.invest_evolucao(null, '12m', '5b000000-0000-0000-0000-00000000000b') as ivo_s \gset
select public.invest_painel() as ivo_pan \gset
select pg_temp.t('N1 pontos com aporte e resgate pagos NA data do ponto entram no próprio ponto (pay_date <= data): valor e aplicado 10000, 7000, 9000, 12000', (
  select count(*) = 4 and bool_and(coalesce(p.value = e.v and p.invested = e.i, false)) from (select (x->>'date')::date d, (x->>'value')::numeric value, (x->>'invested')::numeric invested
      from jsonb_array_elements(pg_temp.tf(:'ivo'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'points') x) p
  join (values ('2026-05-31'::date, 10000, 10000), ('2026-06-30', 7000, 7000), ('2026-07-31', 9000, 9000), ('2026-08-17', 12000, 12000)) e(d, v, i) using (d)));
select pg_temp.t('N2 fluxos na fronteira: aporte de 31/05 em maio, resgate de 30/06 em junho, aporte de 01/07 em julho (1º dia), aporte e resgate de hoje em agosto', (
  select count(*) = 4 and bool_and(coalesce((f->>'contributions')::numeric = e.c and (f->>'contributions_count')::int = e.cn and (f->>'redemptions_net')::numeric = e.r and (f->>'redemptions_count')::int = e.rn, false))
  from jsonb_array_elements(pg_temp.tf(:'ivo'::jsonb, 'f1000000-0000-0000-0000-000000000001') -> 'flows') f
  join (values ('2026-05-01'::date, 10000, 1, 0, 0), ('2026-06-01', 0, 0, 3100, 1), ('2026-07-01', 2000, 1, 0, 0), ('2026-08-01', 4000, 1, 1050, 1)) e(m, c, cn, r, rn) on (f->>'month')::date = e.m)
  and (pg_temp.tf(:'ivo'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{period_totals,contributions}')::numeric = 16000
  and (pg_temp.tf(:'ivo'::jsonb, 'f1000000-0000-0000-0000-000000000001') #>> '{period_totals,redemptions_net}')::numeric = 4150);
select pg_temp.t('N3 a série do Ivo na fronteira: quantidade 10, 7, 9, 12 e aplicado 10000, 7000, 9000, 12000; último ponto = Painel (12000)', (
  select count(*) = 4 and bool_and(coalesce((p->>'quantity')::numeric = e.q and (p->>'invested')::numeric = e.i and (p->>'value')::numeric = e.q * 1000, false))
  from jsonb_array_elements(:'ivo_s'::jsonb -> 'series_data' -> 'points') p
  join (values ('2026-05-31'::date, 10, 10000), ('2026-06-30', 7, 7000), ('2026-07-31', 9, 9000), ('2026-08-17', 12, 12000)) e(d, q, i) on (p->>'date')::date = e.d)
  and pg_temp.pt(:'ivo'::jsonb, 'f1000000-0000-0000-0000-000000000001', '2026-08-17', 'value') = (select (e->>'value')::numeric from jsonb_array_elements(:'ivo_pan'::jsonb -> 'totals') e where e->>'fund_id' = 'f1000000-0000-0000-0000-000000000001'));

-- ================= O. trava por usuário e timeout (auditoria A1) =================
-- Otto (vinculado, sem aporte, termos aceitos; usuário NOVO porque o lock de transação de quem já chamou nesta transação só cai no fim dela). Outra sessão (dblink) segura o advisory lock de
-- sessão do Otto; a chamada dele recebe 'busy', a de outro usuário não.
insert into public.funder_parties (id, funder_id, kind, legal_name, email, cnpj) values ('a0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Otto', 'otto@ex.com', '13131313000113');
insert into auth.users (id, email, email_confirmed_at) values ('11000000-0000-0000-0000-00000000000d', 'otto@ex.com', now());
insert into public.invest_accounts (user_id, party_id, funder_id) values ('11000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001');
insert into public.invest_acceptances (user_id, kind, version) values ('11000000-0000-0000-0000-00000000000d', 'terms', 'v1'), ('11000000-0000-0000-0000-00000000000d', 'privacy', 'v1');
create extension if not exists dblink;
select dblink_connect('lk', format('host=%s port=%s dbname=postgres user=postgres', split_part(current_setting('unix_socket_directories'), ',', 1), current_setting('port')));
select x from dblink('lk', $q$select pg_advisory_lock(hashtextextended('invest_evolucao:11000000-0000-0000-0000-00000000000d', 0))::text$q$) as t(x text);
select pg_temp.as_user('11000000-0000-0000-0000-00000000000d');
select pg_temp.err($q$select public.invest_evolucao()$q$) as o_ana, pg_temp.err($q$select public.invest_evolucao(null, '12m', '52000000-0000-0000-0000-000000000002')$q$) as o_ana_s,
       pg_temp.err($q$select public.invest_evolucao(null, '1y')$q$) as o_ana_bad, pg_temp.err($q$select public.invest_evolucao('99999999-9999-9999-9999-999999999999')$q$) as o_ana_forb \gset
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.err($q$select public.invest_evolucao()$q$) as o_beto \gset
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal2');
select pg_temp.err($q$select public.invest_evolucao()$q$) as o_quinn \gset
select x from dblink('lk', $q$select pg_advisory_unlock(hashtextextended('invest_evolucao:11000000-0000-0000-0000-00000000000d', 0))::text$q$) as t(x text);
select pg_temp.as_user('11000000-0000-0000-0000-00000000000d');
select pg_temp.err($q$select public.invest_evolucao()$q$) as o_ana2 \gset
select dblink_disconnect('lk');
select pg_temp.t('O1 usuário com chamada em andamento (lock de outra sessão): a chamada geral e a por série (mesmo de série alheia) recebem busy, sem dado', :'o_ana' = 'P0001:busy' and :'o_ana_s' = 'P0001:busy');
select pg_temp.t('O2 a trava é por usuário e vem depois dos gates: outro usuário (Beto) lê; parâmetro inválido e fundo alheio seguem respondendo invalid_period e forbidden; termos pendentes seguem terms_pending',
  :'o_beto' = 'OK' and :'o_ana_bad' = 'P0001:invalid_period' and :'o_ana_forb' = 'P0001:forbidden' and :'o_quinn' = 'P0001:terms_pending');
select pg_temp.t('O3 liberado o lock, o Otto volta a ler (a trava é de transação, não fica presa)', :'o_ana2' = 'OK');

-- ================= K. privilégios e propriedades =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('K1 anon não executa invest_evolucao; authenticated executa de verdade (SET ROLE) e lê só o que é dele',
  pg_temp.err_as('anon', $q$select public.invest_evolucao()$q$) like '42501:%' and pg_temp.err_as('authenticated', $q$select public.invest_evolucao()$q$) = 'OK');
select pg_temp.t('K2 PUBLIC sem execute (ACL explícita sem entrada de PUBLIC); só authenticated entre os papéis de cliente; service_role não precisa', (
  select p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
    and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')
  from pg_proc p where p.oid = 'public.invest_evolucao(uuid,text,uuid)'::regprocedure));
select pg_temp.t('K3 anon continua executando SÓ invest_invite_get entre as invest_*/_invest_*; os helpers seguem sem authenticated', (
  select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'invest\_%' or p.proname like '\_invest\_%')
    and has_function_privilege('anon', p.oid, 'execute')) = array['invest_invite_get']
  and not has_function_privilege('authenticated', 'public._invest_require_aal2()', 'execute') and not has_function_privilege('authenticated', 'public._invest_require_terms()', 'execute'));
select pg_temp.t('K4 SECURITY DEFINER, STABLE, search_path vazio, jsonb, 3 parâmetros opcionais exatos (p_funder, p_period, p_series), sem parâmetro de usuário, pessoa ou data livre', (
  select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""'] and p.prorettype = 'jsonb'::regtype and p.pronargdefaults = 3 and p.proargnames = array['p_funder', 'p_period', 'p_series']
    and pg_get_function_arguments(p.oid) = 'p_funder uuid DEFAULT NULL::uuid, p_period text DEFAULT ''12m''::text, p_series uuid DEFAULT NULL::uuid'
  from pg_proc p where p.oid = 'public.invest_evolucao(uuid,text,uuid)'::regprocedure));
select pg_temp.t('K5 as duas guardas são as 2 primeiras instruções, nessa ordem (texto da função)', (
  select p.prosrc ~ 'begin\s+perform public\._invest_require_aal2\(\);\s+perform public\._invest_require_terms\(\);' from pg_proc p where p.oid = 'public.invest_evolucao(uuid,text,uuid)'::regprocedure));
select pg_temp.t('K6 nenhuma outra RPC invest_* (fora invest_painel e invest_evolucao) tem parâmetro de usuário, pessoa, fundo ou data; só estas duas têm p_funder, e só invest_evolucao tem p_series', (
  select coalesce(bool_and(case when p.proname in ('invest_painel', 'invest_evolucao', 'invest_movimentos', 'invest_informe') then true else coalesce(array_to_string(p.proargnames, ','), '') !~* '(user|party|uid|funder|investor|account|date)' end), false)
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'invest\_%' and p.proname <> 'invest_invite_get')
  and (select count(*) = 4 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'invest\_%' and coalesce(array_to_string(p.proargnames, ','), '') ~ 'p_funder'));
select pg_temp.t('K7 leitura pura: o corpo não tem insert/update/delete/truncate e usa _position_value/_position_qty, nunca _positions (que devolve document, e-mail, nome, taxa e indexador)', (
  select p.prosrc !~* '\m(insert|update|delete|truncate)\M' and p.prosrc ~ '_position_value' and p.prosrc ~ '_position_qty' and p.prosrc !~ '_positions' and p.prosrc !~* '(document|cnpj|email|indexer|commission)'
  from pg_proc p where p.oid = 'public.invest_evolucao(uuid,text,uuid)'::regprocedure));
select pg_temp.t('K8 a migração não cria índice (decisão do Maestro; auditoria A4): nada com "investor_series" e o índice de resgates por (series_id, investor_id) segue valendo', (
  select count(*) = 0 from pg_indexes where schemaname = 'public' and indexname like '%investor\_series%')
  and (select count(*) = 1 from pg_indexes where schemaname = 'public' and tablename = 'debenture_redemptions' and indexdef like '%(series_id, investor_id)%'));
select pg_temp.t('K9 statement_timeout de 5 s fixado na função (auditoria A1)', (
  select p.proconfig @> array['statement_timeout=5s'] and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = 'public.invest_evolucao(uuid,text,uuid)'::regprocedure));

-- ================= L. idempotência e rollback (tudo na transação; resultados guardados com \gset porque o rollback do savepoint desfaz o insert em t_res) =================
\set mig :ROOT '/supabase/migrations/20261213110000_invest_evolucao.sql'
\set rb :ROOT '/supabase/rollback/20261213_invest_evolucao_reverter.sql'
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
savepoint antes_rollback;
\i :mig
\i :mig
select coalesce((public.invest_evolucao() -> 'totals_series') = (:'ana'::jsonb -> 'totals_series')
  and has_function_privilege('authenticated', 'public.invest_evolucao(uuid,text,uuid)', 'execute') and not has_function_privilege('anon', 'public.invest_evolucao(uuid,text,uuid)', 'execute'), false) as r_l1 \gset
\i :rb
\i :rb
select coalesce(to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is null
  and to_regprocedure('public.invest_painel(uuid)') is not null and has_function_privilege('authenticated', 'public.invest_painel(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.invest_portfolio()', 'execute')
  and to_regprocedure('public._invest_require_aal2()') is not null and to_regprocedure('public._position_value(uuid,uuid,date)') is not null
  and (select count(*) from pg_indexes where schemaname = 'public' and indexname like '%investor\_series%') = 0, false) as r_l2 \gset
\i :mig
select coalesce(to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is not null and not has_function_privilege('anon', 'public.invest_evolucao(uuid,text,uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.invest_evolucao(uuid,text,uuid)', 'execute')
  and (public.invest_evolucao() -> 'totals_series') = (:'ana'::jsonb -> 'totals_series'), false) as r_l2b \gset
rollback to savepoint antes_rollback;
select pg_temp.t('L1 migração reaplicada 2 vezes sem erro; resposta e privilégios iguais aos de antes', :'r_l1'::boolean);
select pg_temp.t('L2 rollback (2 vezes) remove SÓ invest_evolucao: Painel, gate, helpers intactos, nenhum índice sobrando', :'r_l2'::boolean);
select pg_temp.t('L2b reaplicar depois do rollback restaura a função, os grants e a mesma resposta', :'r_l2b'::boolean);
select pg_temp.t('L3 após desfazer o teste do rollback, a migração continua ativa', to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
