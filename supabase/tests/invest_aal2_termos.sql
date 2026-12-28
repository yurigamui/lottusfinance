-- Teste da migração 20261212100000_invest_aal2_termos_parciais.sql (Invest, migração 2). Roda numa transação desfeita no fim.
-- Simula auth.uid() com 'test.uid' e o claim aal com 'test.aal' (vazio = ausente); auth.mfa_factors é stub (ver _stub_invest.sql). Não testa o Auth real.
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
  ('a0000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Beto', 'beto@ex.com'),
  ('a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Caio', 'caio@ex.com'),
  ('a0000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Dora', 'dora@ex.com'),
  ('a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Eva', 'eva@ex.com');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'ana@ex.com', now()),    -- fator TOTP verificado
  ('11000000-0000-0000-0000-000000000002', 'beto@ex.com', now()),   -- sem fator
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', now()),   -- fator não verificado
  ('11000000-0000-0000-0000-000000000004', 'dora@ex.com', now()),   -- fator verificado, ainda sem vínculo (claim)
  ('11000000-0000-0000-0000-000000000005', 'eva@ex.com', now());    -- fator verificado de outro tipo (não totp)
insert into public.invest_accounts (user_id, party_id, funder_id) values
  ('11000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001'),
  ('11000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001');
insert into auth.mfa_factors (user_id, status, factor_type) values
  ('11000000-0000-0000-0000-000000000001', 'verified', 'totp'),
  ('11000000-0000-0000-0000-000000000003', 'unverified', 'totp'),
  ('11000000-0000-0000-0000-000000000004', 'verified', 'totp'),
  ('11000000-0000-0000-0000-000000000005', 'verified', 'phone');
insert into public.invest_invites (party_id, funder_id, email, token_hash, expires_at, claimed_at) values
  ('a0000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'dora@ex.com', public._sha256('iv_' || repeat('d4', 24)), now() + interval '5 days', null);

-- A. aal2
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal1');
select pg_temp.t('aal2: fator verificado + aal1 = mfa_required em invest_me, legal_pending e accept_terms', pg_temp.err($q$select public.invest_me()$q$) = 'mfa_required'
  and pg_temp.err($q$select public.invest_legal_pending()$q$) = 'mfa_required' and pg_temp.err($q$select public.invest_accept_terms('x', 'y')$q$) = 'mfa_required'
  and pg_temp.err($q$select public.invest_accept_terms()$q$) = 'mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', '');
select pg_temp.t('aal2: claim aal ausente = aal1 (falha fechada) com fator verificado', pg_temp.err($q$select public.invest_me()$q$) = 'mfa_required' and pg_temp.err($q$select public.invest_legal_pending()$q$) = 'mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'lixo');
select pg_temp.t('aal2: valor desconhecido no claim = não aal2', pg_temp.err($q$select public.invest_me()$q$) = 'mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001', 'aal2');
select pg_temp.t('aal2: fator verificado + aal2 funciona (invest_me, legal_pending; accept_terms só falha por versão, não por mfa)', public.invest_me() ->> 'name' = 'Ana' and public.invest_legal_pending() = '[]'::jsonb
  and pg_temp.err($q$select public.invest_accept_terms('x')$q$) = 'version_unavailable');
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select pg_temp.t('aal2: sem fator + aal1 funciona', public.invest_me() ->> 'name' = 'Beto' and public.invest_legal_pending() = '[]'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', '');
select pg_temp.t('aal2: sem fator + aal ausente funciona', public.invest_me() ->> 'name' = 'Beto');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select pg_temp.t('aal2: fator unverified + aal1 funciona', public.invest_me() ->> 'name' = 'Caio' and public.invest_legal_pending() = '[]'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000005', 'aal1');
select pg_temp.t('aal2: fator verificado de outro tipo (phone) + aal1 = mfa_required', pg_temp.err($q$select public.invest_me()$q$) = 'mfa_required');
select pg_temp.as_user('11000000-0000-0000-0000-000000000005', 'aal2');
select pg_temp.t('aal2: fator verificado de outro tipo + aal2 funciona', public.invest_me() ->> 'name' = 'Eva');
select pg_temp.as_user(null, '');
select pg_temp.t('aal2: sem sessão continua forbidden (não mfa_required)', pg_temp.err($q$select public.invest_me()$q$) = 'forbidden' and pg_temp.err($q$select public.invest_accept_terms('1','1')$q$) = 'forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000004', 'aal1');
select set_config('t.r', public.invest_claim()::text, false);
select pg_temp.t('aal2: invest_claim NÃO depende de aal2 (fator verificado + aal1 vincula)', current_setting('t.r')::jsonb = '{"linked":1,"accounts":1}'::jsonb);
select pg_temp.t('aal2: depois do vínculo, invest_me exige o código', pg_temp.err($q$select public.invest_me()$q$) = 'mfa_required');

-- B. aceite parcial
insert into public.invest_legal_versions (kind, version, active) values ('terms', 't2', true), ('privacy', 'p2', true), ('terms', 't1', false), ('privacy', 'p1', false);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
select pg_temp.t('parcial: dois nulos = version_unavailable', pg_temp.err($q$select public.invest_accept_terms()$q$) = 'version_unavailable' and pg_temp.err($q$select public.invest_accept_terms(null, null)$q$) = 'version_unavailable');
select pg_temp.t('parcial: versão inativa, inexistente ou kind trocado = version_unavailable e nada gravado',
  pg_temp.err($q$select public.invest_accept_terms('t1')$q$) = 'version_unavailable' and pg_temp.err($q$select public.invest_accept_terms(null, 'p1')$q$) = 'version_unavailable'
  and pg_temp.err($q$select public.invest_accept_terms('nao-existe')$q$) = 'version_unavailable' and pg_temp.err($q$select public.invest_accept_terms('p2')$q$) = 'version_unavailable'
  and pg_temp.err($q$select public.invest_accept_terms(null, 't2')$q$) = 'version_unavailable' and pg_temp.err($q$select public.invest_accept_terms('t2', 'p1')$q$) = 'version_unavailable'
  and (select count(*) from public.invest_acceptances) = 0);
select set_config('t.r', public.invest_accept_terms('t2')::text, false);
select pg_temp.t('parcial: só terms grava só terms e devolve o que falta', current_setting('t.r')::jsonb = '{"terms":"t2","pending_legal":[{"kind":"privacy","version":"p2"}]}'::jsonb
  and (select count(*) from public.invest_acceptances where kind = 'terms') = 1 and (select count(*) from public.invest_acceptances where kind = 'privacy') = 0);
select pg_temp.t('parcial: legal_pending e invest_me refletem o que resta', public.invest_legal_pending() = '[{"kind":"privacy","version":"p2"}]'::jsonb and public.invest_me() -> 'pending_legal' = public.invest_legal_pending());
select set_config('t.r', public.invest_accept_terms(null, 'p2')::text, false);
select pg_temp.t('parcial: só privacy completa e pending_legal vazio', current_setting('t.r')::jsonb = '{"privacy":"p2","pending_legal":[]}'::jsonb and (select count(*) from public.invest_acceptances) = 2);
select pg_temp.t('parcial: repetir é idempotente', public.invest_accept_terms('t2', 'p2') ->> 'terms' = 't2' and (select count(*) from public.invest_acceptances) = 2);
select pg_temp.as_user('11000000-0000-0000-0000-000000000003', 'aal1');
select set_config('t.r', public.invest_accept_terms('t2', 'p2')::text, false);
select pg_temp.t('parcial: chamada antiga com as duas versões continua funcionando', (current_setting('t.r')::jsonb - 'pending_legal') = '{"terms":"t2","privacy":"p2"}'::jsonb
  and current_setting('t.r')::jsonb -> 'pending_legal' = '[]'::jsonb and (select count(*) from public.invest_acceptances where user_id = '11000000-0000-0000-0000-000000000003') = 2);
-- D. _invest_require_terms
select pg_temp.as_user('11000000-0000-0000-0000-000000000002', 'aal1');
update public.invest_legal_versions set active = false where kind = 'privacy' and version = 'p2';
select pg_temp.t('require_terms: sem versão ativa de privacy = terms_unavailable (fecha)', pg_temp.err($q$select public._invest_require_terms()$q$) = 'terms_unavailable');
update public.invest_legal_versions set active = true where kind = 'privacy' and version = 'p2';
update public.invest_legal_versions set active = false where kind = 'terms' and version = 't2';
select pg_temp.t('require_terms: sem versão ativa de terms = terms_unavailable (fecha)', pg_temp.err($q$select public._invest_require_terms()$q$) = 'terms_unavailable');
update public.invest_legal_versions set active = true where kind = 'terms' and version = 't2';
select pg_temp.t('require_terms: passa com tudo aceito', pg_temp.err($q$select public._invest_require_terms()$q$) = 'OK');
update public.invest_legal_versions set active = false where kind = 'terms' and version = 't2';
insert into public.invest_legal_versions (kind, version, active) values ('terms', 't3', true);
select pg_temp.t('require_terms: versão ativa nova não aceita = terms_pending', pg_temp.err($q$select public._invest_require_terms()$q$) = 'terms_pending'
  and public.invest_legal_pending() = '[{"kind":"terms","version":"t3"}]'::jsonb);
select pg_temp.t('require_terms: invest_me, legal_pending e accept_terms NÃO são bloqueadas por termos pendentes', public.invest_me() ->> 'name' = 'Beto' and public.invest_accept_terms('t3') ->> 'terms' = 't3'
  and pg_temp.err($q$select public.invest_claim()$q$) = 'OK');
select pg_temp.t('require_terms: passa depois do aceite', pg_temp.err($q$select public._invest_require_terms()$q$) = 'OK');
select pg_temp.as_user(null, '');
select pg_temp.t('require_terms: sem sessão = forbidden', pg_temp.err($q$select public._invest_require_terms()$q$) = 'forbidden');

-- C. índices e claim
select pg_temp.t('índice parcial do claim existe e invest_acceptances_user_idx foi removido', to_regclass('public.invest_invites_open_email_idx') is not null and to_regclass('public.invest_acceptances_user_idx') is null
  and (select indexdef from pg_indexes where indexname = 'invest_invites_open_email_idx') like '%lower(btrim(email))%claimed_at IS NULL%');
do $$ declare p text; usa boolean := false; begin
  set local enable_seqscan = off;   -- a tabela de teste é minúscula: força o planner a mostrar que o índice atende ao predicado do claim
  for p in execute 'explain select inv.party_id from public.invest_invites inv where lower(btrim(inv.email)) = ''dora@ex.com'' and inv.claimed_at is null' loop
    if p like '%invest_invites_open_email_idx%' then usa := true; end if;
  end loop;
  perform pg_temp.t('EXPLAIN: ramo sem token do claim usa invest_invites_open_email_idx (seqscan desligado)', usa);
end $$;

-- permissões
select pg_temp.t('helpers: não executáveis por anon nem authenticated', not has_function_privilege('anon', 'public._invest_require_aal2()', 'execute') and not has_function_privilege('authenticated', 'public._invest_require_aal2()', 'execute')
  and not has_function_privilege('anon', 'public._invest_require_terms()', 'execute') and not has_function_privilege('authenticated', 'public._invest_require_terms()', 'execute'));
select pg_temp.t('anon executa SÓ invest_invite_get', (select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'invest\_%' or p.proname like '\_invest\_%') and has_function_privilege('anon', p.oid, 'execute')) = array['invest_invite_get']);
select pg_temp.t('authenticated mantém as 4 RPCs do investidor', has_function_privilege('authenticated', 'public.invest_claim(text)', 'execute') and has_function_privilege('authenticated', 'public.invest_me()', 'execute')
  and has_function_privilege('authenticated', 'public.invest_legal_pending()', 'execute') and has_function_privilege('authenticated', 'public.invest_accept_terms(text,text)', 'execute')
  and not has_function_privilege('anon', 'public.invest_accept_terms(text,text)', 'execute'));
select pg_temp.t('helpers e RPCs: SECURITY DEFINER com search_path vazio', (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname in ('_invest_require_aal2', '_invest_require_terms', 'invest_me', 'invest_legal_pending', 'invest_accept_terms', 'invest_claim')));

-- reaplicar 3 vezes, rollback e reaplicar
\set mig :ROOT '/supabase/migrations/20261212100000_invest_aal2_termos_parciais.sql'
\set rb :ROOT '/supabase/rollback/20261212_invest_aal2_termos_parciais_reverter.sql'
savepoint antes;
\i :mig
\i :mig
do $$ begin
  if (select count(*) from public.invest_acceptances) <> 5 or (select count(*) from public.invest_accounts) <> 5 then raise exception 'reaplicar perdeu dados'; end if;
end $$;
-- Parte 2: invest_painel chama os helpers e a trava do rollback da migração 2 aborta enquanto ela existir; o rollback do gate (idempotente) vem antes, como manda a ordem de reversão.
\set rbp :ROOT '/supabase/rollback/20261213_invest_painel_gate_reverter.sql'
-- Parte 3: invest_evolucao também chama os helpers; o rollback dela (idempotente) vem antes do rollback do gate.
\set rbe :ROOT '/supabase/rollback/20261213_invest_evolucao_reverter.sql'
\i :rbe
-- Conta: invest_conta_aceites também chama os helpers; o rollback dela (idempotente) vem antes.
\set rbc :ROOT '/supabase/rollback/20261223_invest_conta_reverter.sql'
\i :rbc
-- Movimentações: invest_movimentos também chama os helpers; o rollback dela (idempotente) vem antes.
\set rbm :ROOT '/supabase/rollback/20261223_invest_movimentos_reverter.sql'
\i :rbm
-- Informe: invest_informe também chama os helpers; o rollback dela (idempotente) vem antes.
\set rbi :ROOT '/supabase/rollback/20261223_invest_informe_reverter.sql'
\i :rbi
-- Detalhe da debênture: invest_serie também chama os helpers; o rollback dela (idempotente) vem antes.
\set rbs :ROOT '/supabase/rollback/20261223_invest_serie_detalhe_reverter.sql'
\i :rbs
\i :rbp
\i :rb
do $$ begin
  if to_regprocedure('public._invest_require_aal2()') is not null or to_regprocedure('public._invest_require_terms()') is not null or to_regclass('public.invest_invites_open_email_idx') is not null then raise exception 'rollback não removeu os helpers/índice'; end if;
  if to_regclass('public.invest_acceptances_user_idx') is null then raise exception 'rollback não recriou invest_acceptances_user_idx'; end if;
  if has_function_privilege('anon', 'public.invest_me()', 'execute') or has_function_privilege('anon', 'public.invest_accept_terms(text,text)', 'execute') or not has_function_privilege('authenticated', 'public.invest_accept_terms(text,text)', 'execute') then raise exception 'rollback alterou grants'; end if;
  if pg_get_function_arguments('public.invest_accept_terms(text,text)'::regprocedure) <> 'p_terms_version text, p_privacy_version text' then raise exception 'rollback não removeu os defaults'; end if;
  perform set_config('test.uid', '11000000-0000-0000-0000-000000000001', true); perform set_config('test.aal', 'aal1', true);
  if public.invest_me() ->> 'name' <> 'Ana' then raise exception 'rollback: invest_me deveria voltar a não checar aal2'; end if;
  if pg_temp.err($q$select public.invest_accept_terms('t3')$q$) not like '%does not exist%' then raise exception 'rollback: accept_terms deveria voltar a exigir as duas versões'; end if;
end $$;
\i :mig
do $$ begin
  perform set_config('test.uid', '11000000-0000-0000-0000-000000000001', true); perform set_config('test.aal', 'aal1', true);
  if to_regprocedure('public._invest_require_aal2()') is null or to_regclass('public.invest_acceptances_user_idx') is not null then raise exception 'reaplicar após rollback falhou'; end if;
  if pg_temp.err($q$select public.invest_me()$q$) <> 'mfa_required' then raise exception 'após reaplicar, aal2 deveria valer'; end if;
end $$;
rollback to savepoint antes;
select pg_temp.t('migração reaplicada 3 vezes sem erro e sem perder dados', true);
select pg_temp.t('rollback remove helpers/índice, recria o índice antigo, mantém grants, devolve corpos e assinatura anteriores', true);
select pg_temp.t('reaplicação após o rollback restaura aal2', true);
select pg_temp.t('após desfazer o teste do rollback, a migração continua ativa', to_regprocedure('public._invest_require_aal2()') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
