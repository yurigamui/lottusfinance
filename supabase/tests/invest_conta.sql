-- Teste da migração 20261223130000_invest_conta.sql (invest_conta_aceites). Transação desfeita no fim; auth.uid() e aal simulados (ver _stub_invest.sql).
\set mig :ROOT '/supabase/migrations/20261223130000_invest_conta.sql'
\set rb :ROOT '/supabase/rollback/20261223_invest_conta_reverter.sql'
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
begin execute p_sql; return 'OK'; exception when others then return sqlerrm; end $$;
create function pg_temp.as_user(p uuid, p_aal text default '') returns void language sql as $$ select set_config('test.uid', coalesce(p::text, ''), false), set_config('test.aal', p_aal, false) $$;

insert into public.funders (id, legal_name, trade_name, active) values ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true);
insert into public.funder_parties (id, funder_id, kind, legal_name, email) values
  ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com'),
  ('a0000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Beto', 'beto@ex.com');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),
  ('11000000-0000-0000-0000-000000000003', 'sem@ex.com', now());
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values ('11000000-0000-0000-0000-000000000001', 'verified', 'totp');
insert into public.invest_acceptances (user_id, kind, version, accepted_at) values
  ('11000000-0000-0000-0000-000000000001', 'terms', 't1', '2026-12-01T10:00:00Z'),
  ('11000000-0000-0000-0000-000000000001', 'privacy', 'p1', '2026-12-02T10:00:00Z'),
  ('11000000-0000-0000-0000-000000000002', 'terms', 'tB', '2026-12-03T10:00:00Z');

select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select set_config('t.r', public.invest_conta_aceites()::text, false);
select pg_temp.t('lista só os aceites do próprio usuário, do mais recente ao mais antigo', jsonb_array_length(current_setting('t.r')::jsonb) = 2
  and current_setting('t.r')::jsonb -> 0 ->> 'version' = 'p1' and current_setting('t.r')::jsonb -> 1 ->> 'version' = 't1');
select pg_temp.t('lista branca de chaves: kind, version, accepted_at (sem id nem user_id)', (select array_agg(k order by k) from jsonb_object_keys(current_setting('t.r')::jsonb -> 0) k) = array['accepted_at','kind','version']);
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('fator verificado + aal1 = mfa_required', pg_temp.err($q$select public.invest_conta_aceites()$q$) = 'mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select pg_temp.t('outro usuário (sem fator) vê só o seu', public.invest_conta_aceites() -> 0 ->> 'version' = 'tB' and jsonb_array_length(public.invest_conta_aceites()) = 1);
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal2');
select pg_temp.t('sem vínculo = forbidden', pg_temp.err($q$select public.invest_conta_aceites()$q$) = 'forbidden');
select pg_temp.as_user(null, '');
select pg_temp.t('sem sessão = forbidden', pg_temp.err($q$select public.invest_conta_aceites()$q$) = 'forbidden');
select pg_temp.t('grant explícito só a authenticated, definer, search_path vazio',
  has_function_privilege('authenticated', 'public.invest_conta_aceites()', 'execute') and not has_function_privilege('anon', 'public.invest_conta_aceites()', 'execute')
  and (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.invest_conta_aceites()'::regprocedure));
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select pg_temp.t('funciona sem versões legais ativas (não exige _invest_require_terms)', pg_temp.err($q$select public.invest_conta_aceites()$q$) = 'OK');

savepoint antes;
\i :mig
\i :mig
select pg_temp.t('reaplicar é idempotente', to_regprocedure('public.invest_conta_aceites()') is not null);
\i :rb
select pg_temp.t('rollback remove a função', to_regprocedure('public.invest_conta_aceites()') is null);
rollback to savepoint antes;
select pg_temp.t('migração continua ativa após desfazer o teste do rollback', to_regprocedure('public.invest_conta_aceites()') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
