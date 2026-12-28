-- Teste da migração 20261211100000_invest_acesso_convite_termos.sql (Invest, Parte 1). Roda numa transação que é desfeita no fim.
-- Simula auth.uid() com o setting 'test.uid' (ver _stub_invest.sql). Não testa o Auth real nem produção.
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
create function pg_temp.as_user(p uuid) returns void language sql as $$ select set_config('test.uid', coalesce(p::text, ''), false) $$;

-- dados
insert into public.funders (id, legal_name, trade_name, active) values
  ('f1000000-0000-0000-0000-000000000001', 'Fundo Um Ltda', 'Fundo Um', true), ('f2000000-0000-0000-0000-000000000002', 'Fundo Dois Ltda', 'Fundo Dois', true);
insert into public.funder_parties (id, funder_id, kind, legal_name, email) values
  ('a0000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Ana', 'ana@ex.com'),
  ('a0000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'investidor', 'Beto', 'beto@ex.com'),
  ('a0000000-0000-0000-0000-000000000003', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Caio', 'caio@ex.com'),
  ('a0000000-0000-0000-0000-000000000004', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Dora', 'dora@ex.com'),
  ('a0000000-0000-0000-0000-000000000005', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Eva', 'eva@ex.com'),
  ('a0000000-0000-0000-0000-000000000006', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Fabio', 'fabio@ex.com'),
  ('a0000000-0000-0000-0000-000000000007', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Gil', 'gil@ex.com');
insert into auth.users (id, email, email_confirmed_at) values
  ('11000000-0000-0000-0000-000000000001', 'Ana@Ex.com', now()),          -- confirmada, caixa diferente
  ('11000000-0000-0000-0000-000000000002', ' beto@ex.com ', now()),       -- confirmada, com espaços
  ('11000000-0000-0000-0000-000000000003', 'caio@ex.com', null),          -- NÃO confirmada
  ('11000000-0000-0000-0000-000000000004', 'outro@ex.com', now()),        -- e-mail diferente
  ('11000000-0000-0000-0000-000000000005', 'ana@ex.com', now()),          -- segunda conta com o e-mail da Ana
  ('11000000-0000-0000-0000-000000000006', 'dora@ex.com', now()),         -- vincula sem token
  ('11000000-0000-0000-0000-000000000007', 'eva@ex.com', now()),          -- convite vencido
  ('11000000-0000-0000-0000-000000000008', 'fabio@ex.com', now()),        -- convite com e-mail do cadastro diferente
  ('11000000-0000-0000-0000-000000000009', 'gil@ex.com', now()),          -- convite legado
  ('11000000-0000-0000-0000-000000000010', 'semvinculo@ex.com', now());   -- conta de outra plataforma
-- tokens: iv_ + 48 hex
create temp table tk as select * from (values
  ('ana',   'iv_' || repeat('a1', 24)), ('beto', 'iv_' || repeat('b2', 24)), ('caio', 'iv_' || repeat('c3', 24)),
  ('dora',  'iv_' || repeat('d4', 24)), ('eva',  'iv_' || repeat('e5', 24)), ('fabio', 'iv_' || repeat('f6', 24)),
  ('gil',   'iv_' || repeat('a7', 24)), ('nada', 'iv_' || repeat('99', 24)), ('usado', 'iv_' || repeat('88', 24))) v(k, tok);
insert into public.invest_invites (party_id, funder_id, email, token_hash, expires_at, claimed_at)
select p.id, p.funder_id, case p.legal_name when 'Fabio' then 'outroemail@ex.com' else p.email end,
  public._sha256((select tok from tk where k = lower(p.legal_name))),
  case p.legal_name when 'Eva' then now() - interval '1 day' when 'Gil' then null else now() + interval '14 days' end, null
from public.funder_parties p;
-- convite já usado (claimed_at) por outra pessoa (Hugo)
insert into public.funder_parties (id, funder_id, kind, legal_name, email) values ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'investidor', 'Hugo', 'hugo@ex.com');
insert into public.invest_invites (party_id, funder_id, email, token_hash, expires_at, claimed_at) values
  ('a0000000-0000-0000-0000-000000000008', 'f1000000-0000-0000-0000-000000000001', 'hugo@ex.com', public._sha256((select tok from tk where k = 'usado')), now() + interval '5 days', now());
-- o Fabio tem e-mail do cadastro diferente do convite (ramo sem token)
update public.funder_parties set email = 'fabio@ex.com' where id = 'a0000000-0000-0000-0000-000000000006';
-- cadastro que NÃO é investidor (cedente) com convite emitido: não pode vincular ao Invest
insert into public.funder_parties (id, funder_id, kind, legal_name, email) values ('a0000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', 'cedente', 'Ivo', 'ivo@ex.com');
insert into auth.users (id, email, email_confirmed_at) values ('11000000-0000-0000-0000-000000000011', 'ivo@ex.com', now());
insert into public.invest_invites (party_id, funder_id, email, token_hash, expires_at, claimed_at) values
  ('a0000000-0000-0000-0000-000000000009', 'f1000000-0000-0000-0000-000000000001', 'ivo@ex.com', public._sha256('iv_' || repeat('77', 24)), now() + interval '5 days', null);

select pg_temp.as_user(null);
-- 1. invest_invite_get: respostas neutras idênticas
select pg_temp.t('invite_get: token válido devolve nome, e-mail e fundo', public.invest_invite_get((select tok from tk where k = 'dora')) = jsonb_build_object('name', 'Dora', 'email', 'dora@ex.com', 'fund', 'Fundo Um'));
select pg_temp.t('invite_get: inexistente = null', public.invest_invite_get((select tok from tk where k = 'nada')) is null);
select pg_temp.t('invite_get: malformado = null', public.invest_invite_get('abc') is null and public.invest_invite_get('iv_' || repeat('zz', 24)) is null and public.invest_invite_get(null) is null and public.invest_invite_get('iv_' || repeat('a1', 25)) is null);
select pg_temp.t('invite_get: expirado = null', public.invest_invite_get((select tok from tk where k = 'eva')) is null);
select pg_temp.t('invite_get: já usado = null', public.invest_invite_get((select tok from tk where k = 'usado')) is null);
select pg_temp.t('invite_get: legado sem validade continua válido', public.invest_invite_get((select tok from tk where k = 'gil')) ->> 'name' = 'Gil');
select pg_temp.t('invite_get: token bem formado mas inexistente não grava consulta (tabela não cresce por anon)', not exists (select 1 from public.invest_invite_hits where token_hash = public._sha256((select tok from tk where k = 'nada'))));
select pg_temp.t('invite_get: 500 tokens inventados não criam linha', (select count(public.invest_invite_get('iv_' || lpad(to_hex(g), 48, '0'))) from generate_series(1, 500) g) = 0 and (select count(*) from public.invest_invite_hits) = 4);
select pg_temp.t('índices: token_hash em invest_invites e uma versão ativa por tipo', to_regclass('public.invest_invites_token_hash_idx') is not null and to_regclass('public.invest_legal_versions_one_active') is not null);
select pg_temp.t('invite_get: malformado não grava consulta', (select count(*) from public.invest_invite_hits) = 4 and not exists (select 1 from public.invest_invite_hits where token_hash = public._sha256('abc')));
do $$ declare i int; r jsonb; begin
  for i in 1..9 loop perform public.invest_invite_get((select tok from tk where k = 'caio')); end loop;   -- 9 consultas; a 10ª ainda vale
  r := public.invest_invite_get((select tok from tk where k = 'caio'));
  perform pg_temp.t('invite_get: 10ª consulta na hora ainda responde', r ->> 'name' = 'Caio');
  perform pg_temp.t('invite_get: 11ª consulta na hora = null', public.invest_invite_get((select tok from tk where k = 'caio')) is null);
end $$;
select pg_temp.t('invite_get: limite é por token (outro token segue válido)', public.invest_invite_get((select tok from tk where k = 'beto')) ->> 'name' = 'Beto');
do $$ declare n int; begin
  insert into public.invest_invite_hits values ('old', now() - interval '3 days', 5);
  n := public._invest_hits_purge();
  perform pg_temp.t('purge apaga janelas > 2 dias e mantém as recentes', n = 1 and exists (select 1 from public.invest_invite_hits where token_hash = public._sha256('iv_' || repeat('c3', 24))));
end $$;

-- 2. invest_claim
select pg_temp.t('claim: sem sessão = forbidden', pg_temp.err($q$select public.invest_claim(null)$q$) = 'forbidden' and pg_temp.err($q$select public.invest_claim('iv_' || repeat('a1', 24))$q$) = 'forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000003');
select pg_temp.t('claim: e-mail não confirmado = erro (com e sem token)', pg_temp.err($q$select public.invest_claim('iv_' || repeat('c3', 24))$q$) = 'email_not_confirmed' and pg_temp.err($q$select public.invest_claim()$q$) = 'email_not_confirmed');
select pg_temp.t('claim: e-mail não confirmado não grava nada', (select count(*) from public.invest_accounts) = 0 and (select claimed_at from public.invest_invites where party_id = 'a0000000-0000-0000-0000-000000000003') is null);
select pg_temp.as_user('11000000-0000-0000-0000-000000000011');
select pg_temp.t('claim: cadastro que não é investidor (cedente) com token = invite_unavailable', pg_temp.err($q$select public.invest_claim('iv_' || repeat('77', 24))$q$) = 'invite_unavailable');
select set_config('t.r', public.invest_claim()::text, false);
select pg_temp.t('claim: cadastro que não é investidor (cedente) sem token não vincula', current_setting('t.r')::jsonb = '{"linked":0,"accounts":0}'::jsonb and (select count(*) from public.invest_accounts) = 0);
select pg_temp.as_user('11000000-0000-0000-0000-000000000004');
select pg_temp.t('claim: e-mail diferente = invite_unavailable e nada gravado', pg_temp.err($q$select public.invest_claim('iv_' || repeat('a1', 24))$q$) = 'invite_unavailable'
  and (select count(*) from public.invest_accounts) = 0 and (select claimed_at from public.invest_invites where party_id = 'a0000000-0000-0000-0000-000000000001') is null);
select pg_temp.t('claim: inexistente, malformado, vencido e usado dão o mesmo erro',
  pg_temp.err($q$select public.invest_claim('iv_' || repeat('99', 24))$q$) = 'invite_unavailable' and pg_temp.err($q$select public.invest_claim('xx')$q$) = 'invite_unavailable'
  and pg_temp.err($q$select public.invest_claim('iv_' || repeat('88', 24))$q$) = 'invite_unavailable');
select pg_temp.as_user('11000000-0000-0000-0000-000000000007');
select pg_temp.t('claim: convite vencido = invite_unavailable', pg_temp.err($q$select public.invest_claim('iv_' || repeat('e5', 24))$q$) = 'invite_unavailable' and (select count(*) from public.invest_accounts) = 0);
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');   -- 'Ana@Ex.com' x 'ana@ex.com'
select set_config('t.r', public.invest_claim('iv_' || repeat('a1', 24))::text, false);   -- chamada separada: o snapshot do SELECT não enxerga o que a função grava
select pg_temp.t('claim: sucesso (caixa diferente) grava 1 linha e claimed_at', current_setting('t.r')::jsonb = '{"linked":1,"accounts":1}'::jsonb
  and (select count(*) from public.invest_accounts) = 1 and (select claimed_at is not null from public.invest_invites where party_id = 'a0000000-0000-0000-0000-000000000001'));
select pg_temp.t('claim: repetir com a mesma conta é idempotente', public.invest_claim('iv_' || repeat('a1', 24)) = '{"linked":0,"accounts":1}'::jsonb and (select count(*) from public.invest_accounts) = 1);
select pg_temp.t('invite_get: convite recém-usado passa a null', public.invest_invite_get('iv_' || repeat('a1', 24)) is null);
select pg_temp.as_user('11000000-0000-0000-0000-000000000005');
select pg_temp.t('claim: outra conta com o mesmo e-mail = invite_unavailable e segue 1 linha', pg_temp.err($q$select public.invest_claim('iv_' || repeat('a1', 24))$q$) = 'invite_unavailable'
  and (select count(*) from public.invest_accounts) = 1 and (select count(*) from public.invest_accounts where user_id = '11000000-0000-0000-0000-000000000005') = 0);
select pg_temp.t('claim sem token: convite já usado por outra conta não vincula e não avisa', public.invest_claim() = '{"linked":0,"accounts":0}'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');   -- ' beto@ex.com ' com espaços
select set_config('t.r', public.invest_claim('iv_' || repeat('b2', 24))::text, false);
select pg_temp.t('claim: e-mail da conta com espaços vincula', current_setting('t.r')::jsonb ->> 'linked' = '1' and (select count(*) from public.invest_accounts) = 2);
select pg_temp.as_user('11000000-0000-0000-0000-000000000006');
select set_config('t.r', public.invest_claim()::text, false);
select pg_temp.t('claim sem token: vincula com convite válido e e-mail confirmado', current_setting('t.r')::jsonb = '{"linked":1,"accounts":1}'::jsonb
  and (select claimed_at is not null from public.invest_invites where party_id = 'a0000000-0000-0000-0000-000000000004'));
select pg_temp.t('claim sem token: repetir não vincula de novo', public.invest_claim() = '{"linked":0,"accounts":1}'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000007');
select pg_temp.t('claim sem token: convite vencido não vincula e não revela', public.invest_claim() = '{"linked":0,"accounts":0}'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000008');
select pg_temp.t('claim sem token: e-mail do convite diferente do cadastro não vincula', public.invest_claim() = '{"linked":0,"accounts":0}'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000009');
select pg_temp.t('claim sem token: convite legado sem validade vincula', public.invest_claim() ->> 'linked' = '1');

-- 4. invest_me e termos
select pg_temp.as_user('11000000-0000-0000-0000-000000000010');
select pg_temp.t('invest_me: sem vínculo = forbidden (conta de outra plataforma)', pg_temp.err($q$select public.invest_me()$q$) = 'forbidden'
  and pg_temp.err($q$select public.invest_legal_pending()$q$) = 'forbidden' and pg_temp.err($q$select public.invest_accept_terms('1', '1')$q$) = 'forbidden');
select pg_temp.as_user(null);
select pg_temp.t('invest_me / termos sem sessão = forbidden', pg_temp.err($q$select public.invest_me()$q$) = 'forbidden' and pg_temp.err($q$select public.invest_accept_terms('1', '1')$q$) = 'forbidden');
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select pg_temp.t('invest_me: retorno atual + pending_legal [] sem versão publicada', public.invest_me() ->> 'email' = 'Ana@Ex.com' and public.invest_me() ->> 'name' = 'Ana'
  and public.invest_me() -> 'pending_legal' = '[]'::jsonb and public.invest_me() ? 'funds');
select pg_temp.t('accept_terms: sem versão publicada = version_unavailable', pg_temp.err($q$select public.invest_accept_terms('1.0', '1.0')$q$) = 'version_unavailable');
insert into public.invest_legal_versions (kind, version, active) values ('terms', 't-teste', true), ('privacy', 'p-teste', true), ('terms', 't-velha', false);
select pg_temp.t('legal_pending lista só versões ativas ainda não aceitas', public.invest_legal_pending() = '[{"kind":"privacy","version":"p-teste"},{"kind":"terms","version":"t-teste"}]'::jsonb
  and public.invest_me() -> 'pending_legal' = public.invest_legal_pending());
select pg_temp.t('accept_terms: versão inativa ou inexistente = version_unavailable e nada gravado', pg_temp.err($q$select public.invest_accept_terms('t-velha', 'p-teste')$q$) = 'version_unavailable'
  and pg_temp.err($q$select public.invest_accept_terms('t-teste', 'nao-existe')$q$) = 'version_unavailable' and pg_temp.err($q$select public.invest_accept_terms(null, null)$q$) = 'version_unavailable'
  and (select count(*) from public.invest_acceptances) = 0);
select set_config('t.r', public.invest_accept_terms('t-teste', 'p-teste')::text, false);
select pg_temp.t('accept_terms: grava e devolve as versões', (current_setting('t.r')::jsonb - 'pending_legal') = '{"terms":"t-teste","privacy":"p-teste"}'::jsonb and (select count(*) from public.invest_acceptances) = 2);
select pg_temp.t('accept_terms: idempotente (2ª vez sem erro e sem duplicar)', public.invest_accept_terms('t-teste', 'p-teste') is not null and (select count(*) from public.invest_acceptances) = 2);
select pg_temp.t('legal_pending some após aceitar; invest_me acompanha', public.invest_legal_pending() = '[]'::jsonb and public.invest_me() -> 'pending_legal' = '[]'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('aceite de um usuário não vale para outro', public.invest_legal_pending() = '[{"kind":"privacy","version":"p-teste"},{"kind":"terms","version":"t-teste"}]'::jsonb);
select pg_temp.t('aceite não grava IP nem outro dado pessoal (só user, tipo, versão, data)', (select array_agg(column_name::text order by column_name) from information_schema.columns where table_schema = 'public' and table_name = 'invest_acceptances')
  = array['accepted_at', 'id', 'kind', 'user_id', 'version']);
select pg_temp.t('guard_delete: aceites e versões não são apagáveis', pg_temp.err($q$delete from public.invest_acceptances$q$) = 'protected_delete' and pg_temp.err($q$delete from public.invest_legal_versions$q$) = 'protected_delete');

-- isolamento entre investidores
insert into public.invest_test_positions values ('a0000000-0000-0000-0000-000000000001', 100), ('a0000000-0000-0000-0000-000000000002', 200);
select pg_temp.as_user('11000000-0000-0000-0000-000000000001');
select pg_temp.t('isolamento: investidor 1 vê só o seu (me e portfolio)', public.invest_portfolio() = '[{"party_id":"a0000000-0000-0000-0000-000000000001","amount":100}]'::jsonb
  and public.invest_me() -> 'funds' = '["Fundo Um"]'::jsonb);
select pg_temp.as_user('11000000-0000-0000-0000-000000000002');
select pg_temp.t('isolamento: investidor 2 vê só o seu (me e portfolio)', public.invest_portfolio() = '[{"party_id":"a0000000-0000-0000-0000-000000000002","amount":200}]'::jsonb
  and public.invest_me() ->> 'name' = 'Beto' and public.invest_me() -> 'funds' = '["Fundo Dois"]'::jsonb);

-- permissões
select pg_temp.t('anon executa SÓ invest_invite_get entre as funções invest_*/_invest_*', (
  select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'invest\_%' or p.proname like '\_invest\_%') and has_function_privilege('anon', p.oid, 'execute')) = array['invest_invite_get']);
select pg_temp.t('authenticated executa as RPCs do investidor e NÃO os helpers internos',
  has_function_privilege('authenticated', 'public.invest_claim(text)', 'execute') and has_function_privilege('authenticated', 'public.invest_me()', 'execute')
  and has_function_privilege('authenticated', 'public.invest_legal_pending()', 'execute') and has_function_privilege('authenticated', 'public.invest_accept_terms(text,text)', 'execute')
  and has_function_privilege('authenticated', 'public.invest_invite_get(text)', 'execute')
  and not has_function_privilege('authenticated', 'public._invest_hits_purge()', 'execute') and not has_function_privilege('authenticated', 'public._invest_pending_legal(uuid)', 'execute'));
select pg_temp.t('_invest_hits_purge: só service_role', has_function_privilege('service_role', 'public._invest_hits_purge()', 'execute') and not has_function_privilege('anon', 'public._invest_hits_purge()', 'execute'));
select pg_temp.t('funções invest_* são SECURITY DEFINER com search_path vazio', (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'invest\_%' or p.proname like '\_invest\_%') and p.proname <> 'invest_portfolio'));
select pg_temp.t('tabelas novas: RLS ligada e sem grant para anon/authenticated', (
  select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('public.invest_invite_hits'::regclass, 'public.invest_legal_versions'::regclass, 'public.invest_acceptances'::regclass))
  and not exists (select 1 from information_schema.role_table_grants g where g.table_schema = 'public' and g.table_name in ('invest_invite_hits', 'invest_legal_versions', 'invest_acceptances') and g.grantee in ('anon', 'authenticated', 'PUBLIC'))
  and not exists (select 1 from pg_policy where polrelid in ('public.invest_invite_hits'::regclass, 'public.invest_legal_versions'::regclass, 'public.invest_acceptances'::regclass)));

-- reaplicar a migração mais uma vez e depois o rollback (tudo dentro da transação)
\set mig :ROOT '/supabase/migrations/20261211100000_invest_acesso_convite_termos.sql'
\set rb :ROOT '/supabase/rollback/20261211_invest_acesso_reverter.sql'
savepoint antes_rollback;
drop function if exists public.invest_accept_terms(text, text);   -- se a migração 2 estiver aplicada, a 1ª não remove os defaults dela
\i :mig
select pg_temp.t('migração reaplicada (3ª vez) sem erro e sem perder dados', (select count(*) from public.invest_acceptances) = 2 and (select count(*) from public.invest_accounts) = 4);
\i :rb
do $$ begin
  if to_regclass('public.invest_acceptances') is not null or to_regclass('public.invest_legal_versions') is not null or to_regclass('public.invest_invite_hits') is not null
     or to_regprocedure('public.invest_accept_terms(text,text)') is not null then raise exception 'rollback não removeu os objetos novos'; end if;
  if not has_function_privilege('anon', 'public.invest_invite_get(text)', 'execute') then raise exception 'rollback perdeu o grant de invest_invite_get'; end if;
  if has_function_privilege('anon', 'public.invest_claim(text)', 'execute') then raise exception 'rollback abriu invest_claim para anon'; end if;
end $$;
rollback to savepoint antes_rollback;
select pg_temp.t('rollback aplica sem erro, remove os objetos novos e mantém as permissões', true);
select pg_temp.t('após desfazer o teste do rollback, a migração continua ativa', to_regprocedure('public.invest_accept_terms(text,text)') is not null);

select format('%s de %s passaram', count(*) filter (where ok), count(*)) as resultado from t_res;
select format('FALHA: %s', name) from t_res where not ok;
rollback;
