-- Teste de 20261223120000_invest_serie_detalhe.sql (Invest, detalhe da debênture). Roda numa transação desfeita no fim.
-- Simula auth.uid() com 'test.uid', o claim aal com 'test.aal' e "hoje" com 'test.today' (ver _stub_invest.sql e _stub_invest_painel.sql). Não testa o Auth real nem produção.
-- "Hoje" fixado em 2026-08-17. Valores calculados à mão (indexador 'pre', taxa 0; o P.U. vem de debenture_valuations).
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
create function pg_temp.keys(j jsonb) returns setof text language sql as $$
  select distinct k from (select v from jsonb_path_query(j, 'strict $.**') v where jsonb_typeof(v) = 'object') o, jsonb_object_keys(o.v) k $$;
select set_config('test.today', '2026-08-17', true);

insert into public.funders (id, legal_name, trade_name, active) values
  ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true),
  ('f3000000-0000-0000-0000-000000000003', 'Fundo Inativo Ltda', 'Fundo Inativo', false);
insert into public.funder_parties (id, funder_id, kind, legal_name, email, cnpj) values
  ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com', '11111111000111'),
  ('a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Beto', 'beto@ex.com', '22222222000122'),
  ('a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003', 'investidor', 'Dora', 'dora@ex.com', '44444444000144'),
  ('a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110'),
  ('a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hana', 'hana@ex.com', '10101010000110'),
  ('a0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Gil', 'gil@ex.com', '99999999000199');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),
  ('11000000-0000-0000-0000-00000000000b', 'hana@ex.com', now()),
  ('11000000-0000-0000-0000-00000000000d', 'gil@ex.com', now()),
  ('11000000-0000-0000-0000-000000000009', 'rita@ex.com', now());
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-00000000000d', 'a0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000009', 'a0000000-0000-0000-0000-00000000000d', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values ('11000000-0000-0000-0000-000000000001', 'verified', 'totp');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v1', true), ('privacy', 'v1', true);
insert into public.invest_acceptances (user_id, kind, version)
  select u, k, 'v1' from unnest(array['11000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002','11000000-0000-0000-0000-000000000003','11000000-0000-0000-0000-000000000004',
    '11000000-0000-0000-0000-00000000000b','11000000-0000-0000-0000-00000000000d']::uuid[]) u cross join (values ('terms'), ('privacy')) k(k);
-- Rita (…09) tem vínculo mas NÃO aceitou os termos.

insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, indexer, rate, maturity, issue_date) values
  ('51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'A', 1000, 'pre', 7.5, '2028-06-30', '2026-01-01'),
  ('52000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'B', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('53000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'fidc_quota', '2ª', 'Cotas', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('57000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01');
insert into public.debenture_valuations (series_id, on_date, unit_price) values
  ('51000000-0000-0000-0000-000000000001', '2026-01-05', 1000), ('51000000-0000-0000-0000-000000000001', '2026-03-01', 1050), ('51000000-0000-0000-0000-000000000001', '2026-06-01', 1100), ('51000000-0000-0000-0000-000000000001', '2026-08-01', 1150),
  ('52000000-0000-0000-0000-000000000002', '2026-01-05', 1000), ('53000000-0000-0000-0000-000000000003', '2026-01-05', 1000), ('57000000-0000-0000-0000-000000000007', '2026-01-05', 1000);
insert into public.debenture_subscriptions (id, funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date, commission_amount, originator_id) values
  ('b1000000-0000-0000-0000-00000000000a', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',      100000, 100, 1000, '2026-01-10', 999, 'a0000000-0000-0000-0000-000000000003'),
  ('b1000000-0000-0000-0000-00000000000b', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',       42000,  40, 1050, '2026-04-20', 0, null),
  ('b1000000-0000-0000-0000-00000000000c', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'cancelled',  3000,   3, 1000, '2026-06-12', 0, null),
  ('b1000000-0000-0000-0000-0000000000b1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'paid',       30000,  30, 1000, '2026-02-15', 0, null),
  ('b2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'paid',       50000,  50, 1000, '2026-03-05', 0, null),
  ('b3000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'paid',       10000,  10, 1000, '2026-01-10', 0, null),
  ('b7000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', '57000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000004', 'paid',       10000,  10, 1000, '2026-01-10', 0, null),
  ('bc000000-0000-0000-0000-0000000000a1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'paid',       10500,  10, 1050, '2026-05-20', 0, null),
  ('bc000000-0000-0000-0000-0000000000b1', 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', 'paid',       22000,  20, 1100, '2026-06-10', 0, null),
  ('bd000000-0000-0000-0000-0000000000d1', 'f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000d', 'pending',     2000,   2, 1000, null, 0, null);
-- Ana, S1: resgate pago (10 cotas, líquido 10950), resgate pendente (5 cotas, líquido 5700) e juros pagos (800)
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, net, status, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 10, 1100, 11000, 10000, 1000, 10950, 'paid', '2026-06-15'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 5, 1150, 5750, 5000, 750, 5700, 'pending', null),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 1, 1100, 1100, 1000, 100, 1090, 'cancelled', '2026-06-20'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'juros', 0, null, 800, 0, 800, 800, 'paid', '2026-07-01'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'juros', 0, null, 300, 0, 300, 300, 'paid', '2026-07-01');

-- A. guardas, na ordem
select pg_temp.as_user(null);
select pg_temp.t('A1 sem sessão: forbidden', pg_temp.err($q$select public.invest_serie('51000000-0000-0000-0000-000000000001')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('A2 fator verificado + aal1: mfa_required', pg_temp.err($q$select public.invest_serie('51000000-0000-0000-0000-000000000001')$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000009', 'aal1');
select pg_temp.t('A3 vinculado com termos pendentes: terms_pending', pg_temp.err($q$select public.invest_serie('51000000-0000-0000-0000-000000000001')$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select pg_temp.t('A4 aal2 + termos em dia: lê', pg_temp.err($q$select public.invest_serie('51000000-0000-0000-0000-000000000001')$q$) = 'OK');

-- B. forbidden uniforme (mesma resposta, nenhuma pista)
select pg_temp.t('B1 p_series nulo', pg_temp.err($q$select public.invest_serie(null)$q$) = 'P0001:forbidden');
select pg_temp.t('B2 série inexistente', pg_temp.err($q$select public.invest_serie('99999999-0000-0000-0000-000000000009')$q$) = 'P0001:forbidden');
select pg_temp.t('B3 série de outro investidor (Beto, S2) pedida pela Ana', pg_temp.err($q$select public.invest_serie('52000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden');
select pg_temp.t('B4 cota (fidc_quota) com aporte pago dela: fora', pg_temp.err($q$select public.invest_serie('53000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal1');
select pg_temp.t('B5 fundo inativo', pg_temp.err($q$select public.invest_serie('57000000-0000-0000-0000-000000000007')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select pg_temp.t('B6 sem vínculo (termos em dia)', pg_temp.err($q$select public.invest_serie('51000000-0000-0000-0000-000000000001')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-00000000000d', 'aal1');
select pg_temp.t('B7 só aporte pendente na série (sem aporte pago): forbidden', pg_temp.err($q$select public.invest_serie('52000000-0000-0000-0000-000000000002')$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select pg_temp.t('B8 Beto não vê a S1 da Ana pelo vínculo dela, mas vê a dele (S1 e S2)', pg_temp.err($q$select public.invest_serie('52000000-0000-0000-0000-000000000002')$q$) = 'OK');

-- C. conteúdo (Ana, S1)
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select public.invest_serie('51000000-0000-0000-0000-000000000001') as ana \gset
select pg_temp.t('C1 série: fundo, emissão, série, vencimento, início',
  :'ana'::jsonb #>> '{series,fund}' = 'Fundo Um' and :'ana'::jsonb #>> '{series,emission}' = '1ª' and :'ana'::jsonb #>> '{series,series}' = 'A'
  and (:'ana'::jsonb #>> '{series,maturity}')::date = '2028-06-30' and (:'ana'::jsonb #>> '{series,issue_date}')::date = '2026-01-01' and (:'ana'::jsonb ->> 'as_of')::date = '2026-08-17');
select pg_temp.t('C2 posição: 125 cotas (140 aportadas - 10 resgatadas - 5 pendentes), valor 143750,00, P.U. do dia 1150',
  (:'ana'::jsonb #>> '{position,quantity}')::numeric = 125 and (:'ana'::jsonb #>> '{position,value}')::numeric = 143750 and (:'ana'::jsonb #>> '{position,pu_today}')::numeric = 1150
  and (:'ana'::jsonb #>> '{position,closed}') = 'false');
select pg_temp.t('C3 igual às helpers chamadas direto',
  (:'ana'::jsonb #>> '{position,quantity}')::numeric = public._position_qty('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001')
  and (:'ana'::jsonb #>> '{position,value}')::numeric = round(public._position_value('51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001'), 2));
select pg_temp.t('C4 histórico de P.U.: crescente, sem repetir data, começa no início da série, termina hoje, P.U. conferem',
  (select count(*) = 9 and min((e->>'date')::date) = '2026-01-01' and max((e->>'date')::date) = '2026-08-17' and count(distinct e->>'date') = 9 from jsonb_array_elements(:'ana'::jsonb -> 'pu_history') e)
  and (select (e->>'pu')::numeric from jsonb_array_elements(:'ana'::jsonb -> 'pu_history') e where e->>'date' = '2026-07-31') = 1100
  and (select (e->>'pu')::numeric from jsonb_array_elements(:'ana'::jsonb -> 'pu_history') e where e->>'date' = '2026-02-28') = 1000
  and (select (e->>'pu')::numeric from jsonb_array_elements(:'ana'::jsonb -> 'pu_history') e where e->>'date' = '2026-08-17') = 1150
  and (select bool_and((e->>'date')::date > lag_d) from (select e, lag((e->>'date')::date, 1, '1900-01-01') over (order by (e->>'date')::date) lag_d from jsonb_array_elements(:'ana'::jsonb -> 'pu_history') e) z));
select pg_temp.t('C5 aportes: só os pagos dela (2; o cancelado e o de outro investidor ficam fora), mais recente primeiro',
  jsonb_array_length(:'ana'::jsonb -> 'subscriptions') = 2 and (:'ana'::jsonb #>> '{subscriptions,0,date}')::date = '2026-04-20' and (:'ana'::jsonb #>> '{subscriptions,0,amount}')::numeric = 42000);
select pg_temp.t('C6 resgates: pago e pendente (o cancelado fora); juros separados',
  jsonb_array_length(:'ana'::jsonb -> 'redemptions') = 2 and (select count(*) from jsonb_array_elements(:'ana'::jsonb -> 'redemptions') e where e->>'status' = 'pending' and e->>'date' is null and (e->>'net')::numeric = 5700) = 1
  and (select count(*) from jsonb_array_elements(:'ana'::jsonb -> 'redemptions') e where e->>'status' = 'paid' and (e->>'net')::numeric = 10950) = 1
  and jsonb_array_length(:'ana'::jsonb -> 'interest') = 1 and (:'ana'::jsonb #>> '{interest,0,net}')::numeric = 800);
select pg_temp.t('C7 totais: aplicado 142000, resgatado líquido 10950, juros 800, 1 pendente; nada truncado',
  (:'ana'::jsonb #>> '{totals,invested}')::numeric = 142000 and (:'ana'::jsonb #>> '{totals,redeemed_net}')::numeric = 10950 and (:'ana'::jsonb #>> '{totals,interest_net}')::numeric = 800
  and (:'ana'::jsonb #>> '{totals,pending_redemptions}')::int = 1 and not (:'ana'::jsonb #>> '{truncated,subscriptions}')::boolean and not (:'ana'::jsonb #>> '{truncated,redemptions}')::boolean);
select pg_temp.t('C8 lista branca: nenhuma chave fora do conjunto permitido (sem taxa, indexador, comissão, originador, documento, e-mail, investidor)',
  not exists (select 1 from pg_temp.keys(:'ana'::jsonb) k where k not in ('as_of', 'series', 'series_id', 'fund', 'emission', 'issue_date', 'maturity', 'issue_pu', 'position', 'quantity', 'value', 'pu_today', 'closed',
    'pu_history', 'date', 'pu', 'subscriptions', 'amount', 'unit_price', 'totals', 'invested', 'redeemed_net', 'interest_net', 'pending_redemptions', 'redemptions', 'status', 'net', 'interest', 'truncated')));
select pg_temp.t('C9 nenhum valor sensível no texto (CNPJ, e-mails, 7.5 da taxa, comissão 999)',
  :'ana' !~ '(11111111000111|ex\.com|"rate"|indexer|commission|originator|"document"|"email"|"investor")' and (:'ana'::jsonb #>> '{series,issue_pu}')::numeric = 1000);

-- D. dois cadastros do mesmo usuário na mesma série somam
select pg_temp.as_user('11000000-0000-0000-0000-00000000000b', 'aal1');
select public.invest_serie('51000000-0000-0000-0000-000000000001') as hana \gset
select pg_temp.t('D1 Hana (2 cadastros): 30 cotas, valor 34500, 2 aportes, aplicado 32500',
  (:'hana'::jsonb #>> '{position,quantity}')::numeric = 30 and (:'hana'::jsonb #>> '{position,value}')::numeric = 34500 and jsonb_array_length(:'hana'::jsonb -> 'subscriptions') = 2 and (:'hana'::jsonb #>> '{totals,invested}')::numeric = 32500);
select pg_temp.t('D2 os resgates e juros da Ana não aparecem para a Hana', jsonb_array_length(:'hana'::jsonb -> 'redemptions') = 0 and jsonb_array_length(:'hana'::jsonb -> 'interest') = 0);

-- E. posição zerada ainda abre (série encerrada para ele)
savepoint s_zero;
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, net, status, pay_date)
  values ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'resgate', 10, 1150, 11500, 10500, 1000, 11400, 'paid', '2026-08-10');
select pg_temp.as_user('11000000-0000-0000-0000-00000000000b', 'aal1');
select public.invest_serie('51000000-0000-0000-0000-000000000001') as hana0 \gset
select coalesce((:'hana0'::jsonb #>> '{position,quantity}')::numeric = 20, false) as r_e1 \gset
rollback to savepoint s_zero;
select pg_temp.t('E1 resgate de parte reduz a quantidade (30 - 10 = 20)', :'r_e1'::boolean);
savepoint s_zero2;
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, net, status, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'resgate', 10, 1150, 11500, 10500, 1000, 11400, 'paid', '2026-08-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000b', 'resgate', 20, 1150, 23000, 22000, 1000, 22800, 'paid', '2026-08-11');
select public.invest_serie('51000000-0000-0000-0000-000000000001') as hana00 \gset
select coalesce((:'hana00'::jsonb #>> '{position,quantity}')::numeric = 0 and (:'hana00'::jsonb #>> '{position,closed}') = 'true' and (:'hana00'::jsonb #>> '{position,value}')::numeric = 0, false) as r_e2 \gset
rollback to savepoint s_zero2;
select pg_temp.t('E2 posição zerada: abre com quantidade 0, valor 0 e closed = true', :'r_e2'::boolean);

-- F. limite das listas
savepoint s_lim;
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date)
  select 'f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid', 1000, 1, 1000, '2026-02-01'::date + k from generate_series(1, 60) k;
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select public.invest_serie('51000000-0000-0000-0000-000000000001') as lim \gset
select coalesce(jsonb_array_length(:'lim'::jsonb -> 'subscriptions') = 50 and (:'lim'::jsonb #>> '{truncated,subscriptions}')::boolean and (:'lim'::jsonb #>> '{totals,invested}')::numeric = 202000, false) as r_f1 \gset
rollback to savepoint s_lim;
select pg_temp.t('F1 62 aportes: devolve 50, truncated.subscriptions = true e o total soma TODOS (202000)', :'r_f1'::boolean);

-- G. privilégios
select pg_temp.t('G1 anon não executa; authenticated executa; public não',
  not has_function_privilege('anon', 'public.invest_serie(uuid)', 'execute') and has_function_privilege('authenticated', 'public.invest_serie(uuid)', 'execute'));
select pg_temp.t('G2 função definer com search_path vazio',
  (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.invest_serie(uuid)'::regprocedure));

-- H. idempotência e rollback
\set mig :ROOT '/supabase/migrations/20261223120000_invest_serie_detalhe.sql'
\set rb :ROOT '/supabase/rollback/20261223_invest_serie_detalhe_reverter.sql'
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
savepoint antes_rollback;
\i :mig
\i :mig
select coalesce((public.invest_serie('51000000-0000-0000-0000-000000000001') - 'as_of') = (:'ana'::jsonb - 'as_of') and has_function_privilege('authenticated', 'public.invest_serie(uuid)', 'execute') and not has_function_privilege('anon', 'public.invest_serie(uuid)', 'execute'), false) as r_h1 \gset
\i :rb
\i :rb
select coalesce(to_regprocedure('public.invest_serie(uuid)') is null and to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is not null and to_regprocedure('public.invest_painel(uuid)') is not null, false) as r_h2 \gset
rollback to savepoint antes_rollback;
select pg_temp.t('H1 migração reaplicada 2 vezes: mesma resposta e privilégios', :'r_h1'::boolean);
select pg_temp.t('H2 rollback (2 vezes) remove só invest_serie; Painel e Evolução intactos', :'r_h2'::boolean);
select pg_temp.t('H3 depois de desfazer o teste do rollback, a função continua ativa', to_regprocedure('public.invest_serie(uuid)') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
