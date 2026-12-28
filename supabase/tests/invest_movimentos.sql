-- Teste de 20261223100000_invest_movimentos.sql (Invest, extrato de movimentações). Roda numa transação desfeita no fim.
-- Simula auth.uid() com 'test.uid', o claim aal com 'test.aal' e "hoje" com 'test.today' (ver _stub_invest.sql e _stub_invest_painel.sql). Não testa o Auth real nem produção.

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
  ('a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003', 'investidor', 'Dora', 'dora@ex.com', '44444444000144');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),   -- Ana: fator verificado, 2 fundos
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),  -- Beto: sem fator, mesmo fundo
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),  -- Caio: sem vínculo
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),  -- Dora: só fundo inativo
  ('11000000-0000-0000-0000-000000000008', 'quinn@ex.com', now()); -- Quinn: fator, termos pendentes
insert into public.funder_parties (id, funder_id, kind, legal_name, email, cnpj) values
  ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Quinn', 'quinn@ex.com', '88888888000188');
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'f3000000-0000-0000-0000-000000000003'),
  ('11000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values
  ('11000000-0000-0000-0000-000000000001', 'verified', 'totp'), ('11000000-0000-0000-0000-000000000008', 'verified', 'totp');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 'v1', true), ('privacy', 'v1', true);
insert into public.invest_acceptances (user_id, kind, version)
  select u, k, 'v1' from unnest(array['11000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000002','11000000-0000-0000-0000-000000000003','11000000-0000-0000-0000-000000000004']::uuid[]) u cross join (values ('terms'), ('privacy')) k(k);
insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, indexer, rate, maturity, issue_date) values
  ('51000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('52000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'debenture',  '1ª', 'B', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('53000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'fidc_quota', '2ª', 'Cotas', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('56000000-0000-0000-0000-000000000006', 'f2000000-0000-0000-0000-000000000002', 'debenture',  '2ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01'),
  ('57000000-0000-0000-0000-000000000007', 'f3000000-0000-0000-0000-000000000003', 'debenture',  '1ª', 'A', 1000, 'pre', 0, '2028-06-30', '2026-01-01');
-- Ana: S1 (3 aportes: 2 pagos, 1 cancelado), S2 (1 aporte pago, 1 pendente sem data), Cotas (fora), F2 S6 (1 aporte). Beto: S1 aporte (não pode vazar para a Ana).
insert into public.debenture_subscriptions (funder_id, series_id, investor_id, status, amount, quantity, unit_price, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',      100000, 100, 1000, '2026-01-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'paid',       42000,  40, 1050, '2026-04-20'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'cancelled',   3000,   3, 1000, '2026-06-12'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'paid',       50000,  50, 1000, '2026-03-05'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'pending',     5000,   5, 1000, null),
  ('f1000000-0000-0000-0000-000000000001', '53000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'paid',       10000,  10, 1000, '2026-01-10'),
  ('f2000000-0000-0000-0000-000000000002', '56000000-0000-0000-0000-000000000006', 'a0000000-0000-0000-0000-000000000002', 'paid',       20000,  20, 1000, '2026-02-01'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'paid',       30000,  30, 1000, '2026-02-15'),
  ('f3000000-0000-0000-0000-000000000003', '57000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000004', 'paid',       10000,  10, 1000, '2026-01-10');
insert into public.debenture_redemptions (funder_id, series_id, investor_id, kind, quantity, unit_price, gross, cost, gain, iof, ir, net, status, pay_date) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate', 20, 1100, 22000, 20000, 2000, 0,  0, 22000, 'paid',      '2026-05-20'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'juros',    0, null,   500,     0,  500, 0, 50,   450, 'paid',      '2026-05-31'),
  ('f1000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'resgate', 10, 1100, 11000, 10000, 1000, 0, 150, 10850, 'paid',      '2026-06-10'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  5, 1150,  5750,  5250,  500, 0,  75,  5675, 'pending',   '2026-08-25'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'resgate',  2, 1100,  2200,  2000,  200, 0,  30,  2170, 'cancelled', '2026-07-15'),
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', 'resgate',  2, 1150,  2300,  2000,  300, 0,  45,  2255, 'pending',   '2026-08-20');
-- Ana, linhas visíveis (paid/pending, debêntures): S1 aporte 01/10 e 04/20, S1 resgate 05/20, S1 resgate pendente 08/25, S2 aporte 03/05, S2 aporte pendente (sem data), S2 juros 05/31, S2 resgate 06/10, S6 aporte 02/01 = 9

-- ================= A. guardas =================
select pg_temp.as_user(null);
select pg_temp.t('A1 sem sessão: forbidden', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('A2 fator verificado + aal1: mfa_required', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal1');
select pg_temp.t('A3 ordem: aal1 + termos pendentes responde mfa_required', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000008', 'aal2');
select pg_temp.t('A4 aal2, termos pendentes: terms_pending', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:terms_pending');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal2');
select pg_temp.t('A5 sem vínculo: forbidden', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal2');
select pg_temp.t('A6 só fundo inativo: forbidden', pg_temp.err($q$select public.invest_movimentos()$q$) = 'P0001:forbidden');

-- ================= B. conteúdo (Ana) =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select public.invest_movimentos() as j \gset
select pg_temp.t('B1 total 9: só paid/pending, só debêntures, só dela', (:'j'::jsonb->>'total')::int = 9 and jsonb_array_length(:'j'::jsonb->'rows') = 9);
select pg_temp.t('B2 ordem: sem data primeiro, depois data decrescente', (:'j'::jsonb#>>'{rows,0,date}') is null and (:'j'::jsonb#>>'{rows,1,date}') = '2026-08-25' and (:'j'::jsonb#>>'{rows,8,date}') = '2026-01-10');
select pg_temp.t('B3 resumo (filtro inteiro): aportes 212000 (100000+42000+50000+20000), resgates 38525 (22000+10850... = 32850), juros 450',
  (:'j'::jsonb#>>'{summary,contributions}')::numeric = 212000 and (:'j'::jsonb#>>'{summary,redemptions_net}')::numeric = 32850 and (:'j'::jsonb#>>'{summary,interest_net}')::numeric = 450
  and (:'j'::jsonb#>>'{summary,pending_redemptions_net}')::numeric = 5675 and (:'j'::jsonb#>>'{summary,pending_contributions}')::numeric = 5000);
select pg_temp.t('B4 lista branca de chaves (nada de documento, e-mail, party, indexador, taxa)',
  (select count(*) from pg_temp.keys(:'j'::jsonb) k where k in ('document','cnpj','email','investor','investor_id','party_id','indexer','rate','commission_amount','originator_id','detail','created_by','rid')) = 0);
select pg_temp.t('B5 funds e series_list: 2 fundos, 3 séries (S1, S2, S6; sem cotas)', jsonb_array_length(:'j'::jsonb->'funds') = 2 and jsonb_array_length(:'j'::jsonb->'series_list') = 3);
select pg_temp.t('B6 aporte tem gross/net nulos; resgate tem net e valor líquido em amount',
  (select bool_and((r->'gross' = 'null'::jsonb) = (r->>'kind' = 'aporte')) from jsonb_array_elements(:'j'::jsonb->'rows') r)
  and (select bool_and(case when r->>'kind' = 'aporte' then true else (r->>'amount')::numeric = (r->>'net')::numeric end) from jsonb_array_elements(:'j'::jsonb->'rows') r));

-- ================= C. filtros e paginação =================
select pg_temp.t('C1 p_kind resgate: 2 pagos + 1 pendente = 3', (public.invest_movimentos(p_kind => 'resgate')->>'total')::int = 3);
select pg_temp.t('C2 p_kind juros: 1', (public.invest_movimentos(p_kind => 'juros')->>'total')::int = 1);
select pg_temp.t('C3 p_kind inválido: invalid_kind', pg_temp.err($q$select public.invest_movimentos(p_kind => 'x')$q$) = 'P0001:invalid_kind');
select pg_temp.t('C4 de/até inclusivos: 2026-05-20 a 2026-05-31 = resgate S1 + juros S2', (public.invest_movimentos(p_from => '2026-05-20', p_to => '2026-05-31')->>'total')::int = 2);
select pg_temp.t('C5 filtro de data exclui linha sem data', (public.invest_movimentos(p_from => '2026-01-01')->>'total')::int = 8);
select pg_temp.t('C6 from > to: invalid_period', pg_temp.err($q$select public.invest_movimentos(p_from => '2026-06-01', p_to => '2026-05-01')$q$) = 'P0001:invalid_period');
select pg_temp.t('C7 p_funder do fundo 2: 1 linha; fundo de outro/inativo/inexistente: forbidden',
  (public.invest_movimentos(p_funder => 'f2000000-0000-0000-0000-000000000002')->>'total')::int = 1
  and pg_temp.err($q$select public.invest_movimentos(p_funder => 'f3000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_movimentos(p_funder => 'f9000000-0000-0000-0000-000000000009')$q$) = 'P0001:forbidden');
select pg_temp.t('C8 p_series própria: S1 = 4 linhas; série da Cotas, de outro fundo inativo e inexistente: forbidden',
  (public.invest_movimentos(p_series => '51000000-0000-0000-0000-000000000001')->>'total')::int = 4
  and pg_temp.err($q$select public.invest_movimentos(p_series => '53000000-0000-0000-0000-000000000003')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_movimentos(p_series => '57000000-0000-0000-0000-000000000007')$q$) = 'P0001:forbidden'
  and pg_temp.err($q$select public.invest_movimentos(p_series => '5f000000-0000-0000-0000-00000000000f')$q$) = 'P0001:forbidden');
select pg_temp.t('C9 paginação: limite 4 + offset 4 + offset 8 cobrem as 9 linhas sem repetir, resumo igual em toda página',
  (select count(*) = 9 from (select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 0)->'rows') r
        union all select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 4)->'rows') r
        union all select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 8)->'rows') r) u)
  and (select count(distinct r) = 9 from (select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 0)->'rows') r
        union all select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 4)->'rows') r
        union all select r from jsonb_array_elements(public.invest_movimentos(p_limit => 4, p_offset => 8)->'rows') r) u)
  and public.invest_movimentos(p_limit => 4, p_offset => 4)->'summary' = :'j'::jsonb->'summary');
select pg_temp.t('C10 limites: p_limit 9999 vira 100; 0 vira 1; offset negativo vira 0; offset além do total: rows vazias e total correto',
  (public.invest_movimentos(p_limit => 9999)->>'limit')::int = 100 and (public.invest_movimentos(p_limit => 0)->>'limit')::int = 1
  and (public.invest_movimentos(p_offset => -5)->>'offset')::int = 0
  and jsonb_array_length(public.invest_movimentos(p_offset => 50)->'rows') = 0 and (public.invest_movimentos(p_offset => 50)->>'total')::int = 9);
select pg_temp.t('C11 filtro sem resultado (resgate em janeiro): total 0, rows vazias, resumo zerado', (public.invest_movimentos(p_kind => 'resgate', p_to => '2026-01-31')->>'total')::int = 0
  and (public.invest_movimentos(p_kind => 'resgate', p_to => '2026-01-31')#>>'{summary,redemptions_net}')::numeric = 0);

-- ================= D. isolamento =================
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal2');
select pg_temp.t('D1 Beto vê só o dele (1 aporte pago + 1 resgate pendente) e não usa série de Ana',
  (public.invest_movimentos()->>'total')::int = 2 and (public.invest_movimentos()#>>'{summary,contributions}')::numeric = 30000
  and (public.invest_movimentos()#>>'{summary,pending_redemptions_net}')::numeric = 2255);

-- ================= E. permissões e idempotência =================
select pg_temp.t('E1 anon sem execute; authenticated com execute',
  not has_function_privilege('anon', 'public.invest_movimentos(uuid,uuid,date,date,text,int,int)', 'execute')
  and has_function_privilege('authenticated', 'public.invest_movimentos(uuid,uuid,date,date,text,int,int)', 'execute'));
select pg_temp.t('E2 definer, search_path vazio, stable',
  (select p.prosecdef and p.provolatile = 's' and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=""') from pg_proc p where p.oid = 'public.invest_movimentos(uuid,uuid,date,date,text,int,int)'::regprocedure));
\set mig :ROOT '/supabase/migrations/20261223100000_invest_movimentos.sql'
\set rb :ROOT '/supabase/rollback/20261223_invest_movimentos_reverter.sql'
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
savepoint antes_rollback;
\i :mig
\i :mig
select coalesce(public.invest_movimentos()->'rows' = :'j'::jsonb->'rows', false) as r_a \gset
\i :rb
\i :rb
select to_regprocedure('public.invest_movimentos(uuid,uuid,date,date,text,int,int)') is null and to_regprocedure('public.invest_evolucao(uuid,text,uuid)') is not null as r_b \gset
rollback to savepoint antes_rollback;
select pg_temp.t('E3 migração reaplicada 2 vezes: mesma resposta', :'r_a'::boolean);
select pg_temp.t('E4 rollback remove só invest_movimentos (Evolução intacta)', :'r_b'::boolean);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
