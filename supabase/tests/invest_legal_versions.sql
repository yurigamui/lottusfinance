-- Teste da migração 20261228100000_invest_legal_versions_publicar.sql. Transação desfeita no fim.
-- Roda DEPOIS de todas as migrações (a versão '2026-12-28' já foi inserida por ela; este teste parte desse estado e o desfaz).
begin;
create temp table t_res (n serial, name text, ok boolean);
create function pg_temp.t(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  insert into t_res (name, ok) values (p_name, coalesce(p_ok, false));
  if coalesce(p_ok, false) then raise notice 'ok: %', p_name; else raise notice 'FALHA: %', p_name; end if;
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'OK'; exception when others then return sqlerrm; end $$;
create function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('test.uid', coalesce(p::text, ''), false), set_config('test.aal', '', false) $$;

select pg_temp.t('L1 as duas versões 2026-12-28 existem, ativas, com hash de 64 hex',
  (select count(*) from public.invest_legal_versions where version = '2026-12-28' and active and content_hash ~ '^[0-9a-f]{64}$' and kind in ('terms', 'privacy')) = 2);
select pg_temp.t('L2 só uma versão ativa por tipo', (select count(*) from public.invest_legal_versions where active) = 2);

-- idempotência: reaplicar não duplica nem falha
\set ON_ERROR_STOP on
\set mig :ROOT '/supabase/migrations/20261228100000_invest_legal_versions_publicar.sql'
\i :mig
select pg_temp.t('L3 reaplicar a migração não duplica (2 linhas)', (select count(*) from public.invest_legal_versions where version = '2026-12-28') = 2);

-- efeito nas guardas
insert into public.funders (id, legal_name, trade_name, active) values ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true);
insert into public.funder_parties (id, funder_id, kind, legal_name, email) values ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com');
insert into auth.users (id, email, email_confirmed_at) values ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now());
insert into public.invest_accounts (user_id, party_id, funder_id) values ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select pg_temp.t('L4 sem aceite: _invest_require_terms falha com terms_pending (não mais terms_unavailable)', pg_temp.err('select public._invest_require_terms()') = 'terms_pending');
select pg_temp.t('L5 invest_legal_pending lista as duas versões 2026-12-28',
  (select count(*) from jsonb_array_elements(public.invest_legal_pending()) e where e->>'version' = '2026-12-28') = 2);
select pg_temp.t('L6 aceitando as duas versões, _invest_require_terms passa',
  pg_temp.err($q$select public.invest_accept_terms('2026-12-28', '2026-12-28')$q$) = 'OK' and pg_temp.err('select public._invest_require_terms()') = 'OK');
select pg_temp.t('L7 aceite parcial de versão inexistente é recusado', pg_temp.err($q$select public.invest_accept_terms('2099-01-01', null)$q$) <> 'OK');

-- rollback: desativa e volta a falhar fechado
\set rb :ROOT '/supabase/rollback/20261228_invest_legal_versions_publicar_reverter.sql'
\i :rb
select pg_temp.t('L8 rollback desativa as duas e _invest_require_terms volta a terms_unavailable', pg_temp.err('select public._invest_require_terms()') = 'terms_unavailable' and (select count(*) from public.invest_legal_versions where active) = 0);

select count(*) filter (where not ok) as falhas, count(*) as total from t_res \gset
\echo Resultado: :total testes, :falhas falhas
do $$ begin if (select count(*) from t_res where not ok) > 0 then raise exception 'testes com falha'; end if; end $$;
rollback;
