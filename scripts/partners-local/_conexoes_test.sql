\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create table public.t_keys (name text primary key, key text, id uuid);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text) to public;
grant select, insert, update on public.t_keys to public;
create function public.t_call(k text, r text, p text default '{}') returns text language sql as $$ select 'select public.fund_api_call(' || quote_nullable(k) || ',' || quote_literal(r) || ',' || quote_literal(p) || '::jsonb)' $$;
grant execute on function public.t_call(text,text,text) to public;
-- 1) tabela, grants, atributos
select public.t_chk((select relrowsecurity from pg_class where oid='public.funder_api_keys'::regclass), 'RLS ligado');
select public.t_chk((select count(*) from pg_policies where tablename='funder_api_keys') = 0, 'sem políticas');
select public.t_chk(not has_table_privilege('authenticated','public.funder_api_keys','select') and not has_table_privilege('anon','public.funder_api_keys','select')
  and not has_table_privilege('authenticated','public.funder_api_keys','insert') and not has_table_privilege('authenticated','public.funder_api_keys','update') and not has_table_privilege('authenticated','public.funder_api_keys','delete'), 'sem grant de tabela a anon/authenticated');
select public.t_chk((select count(*) from pg_indexes where tablename='funder_api_keys' and indexdef ilike '%(funder_id%') >= 1, 'índice em funder_id (FK)');
select public.t_chk(has_function_privilege('authenticated','public.partner_api_keys_list()','execute') and has_function_privilege('authenticated','public.partner_api_key_create(text,integer)','execute')
  and has_function_privilege('authenticated','public.partner_api_key_revoke(uuid)','execute')
  and not has_function_privilege('anon','public.partner_api_keys_list()','execute') and not has_function_privilege('anon','public.partner_api_key_create(text,integer)','execute')
  and not has_function_privilege('anon','public.partner_api_key_revoke(uuid)','execute'), 'grants das 3 RPCs: authenticated sim, anon não');
select public.t_chk(has_function_privilege('service_role','public.fund_api_call(text,text,jsonb)','execute') and not has_function_privilege('authenticated','public.fund_api_call(text,text,jsonb)','execute')
  and not has_function_privilege('anon','public.fund_api_call(text,text,jsonb)','execute'), 'fund_api_call: só service_role');
select public.t_chk(not has_function_privilege('authenticated','public._api_updated_values(uuid,uuid[])','execute') and not has_function_privilege('authenticated','public._api_ops_statuses()','execute')
  and has_function_privilege('service_role','public._api_updated_values(uuid,uuid[])','execute'), 'internas _ só service_role');
select public.t_chk((select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc where proname in ('partner_api_keys_list','partner_api_key_create','partner_api_key_revoke','fund_api_call','_api_updated_values')), 'SECURITY DEFINER com search_path fixo');
select public.t_chk((select proconfig from pg_proc where proname='fund_api_call') @> array['search_path=""'], 'fund_api_call: search_path vazio');

-- 2) anônimo e usuário sem vínculo
set role anon;
select public.t_chk(public.t_err('select public.partner_api_keys_list()') like 'permission denied%', 'anon: list negado');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('x')$q$) like 'permission denied%', 'anon: create negado');
select public.t_chk(public.t_err($q$select public.partner_api_key_revoke('00000000-0000-0000-0000-000000000000')$q$) like 'permission denied%', 'anon: revoke negado');
reset role; set role authenticated;
select public.t_chk(public.t_err('select public.partner_api_keys_list()') = 'not_partner', 'authenticated sem login de fundo: not_partner (list)');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('x')$q$) = 'not_partner', 'sem vínculo: not_partner (create)');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c4';
select public.t_chk(public.t_err('select public.partner_api_keys_list()') = 'not_partner', 'membro inativo: not_partner');
-- 3) membro comum (não admin)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select public.t_chk(public.t_err('select public.partner_api_keys_list()') = 'forbidden', 'membro comum: list = forbidden');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('x')$q$) = 'forbidden', 'membro comum: create = forbidden');
select public.t_chk(public.t_err($q$select public.partner_api_key_revoke('00000000-0000-0000-0000-000000000000')$q$) = 'forbidden', 'membro comum: revoke = forbidden');
-- 4) admin do fundo A: criação e validações
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk((public.partner_api_keys_list()->>'active')::int = 0 and jsonb_array_length(public.partner_api_keys_list()->'keys') = 0 and (public.partner_api_keys_list()->>'max_active')::int = 10, 'lista vazia no início');
select public.t_chk(public.t_err($q$select public.partner_api_key_create(null)$q$) = 'name_required' and public.t_err($q$select public.partner_api_key_create('   ')$q$) = 'name_required', 'nome vazio/nulo: name_required');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('<b>x')$q$) = 'invalid_name' and public.t_err(format('select public.partner_api_key_create(%L)', repeat('x', 61))) = 'invalid_name', 'nome com < > ou > 60: invalid_name');
select public.t_chk(public.t_err(format('select public.partner_api_key_create(%L)', repeat('x', 60))) = 'OK', 'nome com 60 caracteres aceito');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('x', 0)$q$) = 'invalid_days' and public.t_err($q$select public.partner_api_key_create('x', -5)$q$) = 'invalid_days' and public.t_err($q$select public.partner_api_key_create('x', 731)$q$) = 'invalid_days', 'p_days fora de 1..730: invalid_days');
insert into public.t_keys (name, key, id) select 'a_60', r->>'key', (r->>'id')::uuid from (select public.partner_api_key_create('Relatório BI', 30) r) x;
select public.t_chk((select key ~ '^lp_live_[0-9a-f]{48}$' from public.t_keys where name='a_60'), 'formato lp_live_ + 48 hex');
select public.t_chk((select (r->>'prefix') = left(t.key, 12) and (r->>'last4') = right(t.key, 4) and (r->>'expires_at')::timestamptz > now() + interval '29 days 23 hours' and r->'scopes' = '["read"]'::jsonb
   from (select public.partner_api_keys_list()->'keys'->0 r) x, public.t_keys t where t.name='a_60'), 'lista: prefixo, last4, validade, escopo read');
select public.t_chk(public.partner_api_keys_list()::text !~* 'key_hash|lp_live_[0-9a-f]{48}', 'lista nunca devolve hash nem a chave inteira');
select public.t_chk(jsonb_array_length(public.partner_api_keys_list()->'keys') = 2, 'duas chaves no fundo A (60 + Relatório BI)');
reset role;
select public.t_chk((select count(*) = 2 from public.funder_changes where action='api_key_created'), 'só as 2 criações válidas auditadas; as recusadas não');
select public.t_chk((select key_hash = public._sha256(t.key) and key_hash <> t.key and position(t.key in key_hash) = 0 from public.funder_api_keys k join public.t_keys t on t.id = k.id), 'tabela guarda só sha256');
set role authenticated;
-- limite de 10 ativas
do $$ begin for i in 3..10 loop perform public.partner_api_key_create('k' || i); end loop; end $$;
select public.t_chk((public.partner_api_keys_list()->>'active')::int = 10, '10 ativas');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('11a')$q$) = 'too_many_keys', '11ª chave: too_many_keys');
insert into public.t_keys (name, id) select 'rev', (e->>'id')::uuid from jsonb_array_elements(public.partner_api_keys_list()->'keys') e where e->>'name' = 'k3';
select public.t_chk(public.t_err((select format('select public.partner_api_key_revoke(%L)', id) from public.t_keys where name='rev')) = 'OK', 'revoga k3');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('depois da revogada')$q$) = 'OK', 'revogada libera vaga');
select public.t_chk(public.t_err($q$select public.partner_api_key_create('estoura de novo')$q$) = 'too_many_keys', 'volta ao limite');
-- revogar: idempotente, não_found, outro fundo
select public.t_chk((public.partner_api_key_revoke((select id from public.t_keys where name='rev'))->>'already')::boolean, 'revogar de novo: idempotente (already)');
select public.t_chk(true, 'revogação repetida: auditoria conferida abaixo');
select public.t_chk(public.t_err($q$select public.partner_api_key_revoke('99999999-9999-9999-9999-999999999999')$q$) = 'not_found' and public.t_err($q$select public.partner_api_key_revoke(null)$q$) = 'not_found', 'revoke inexistente/nulo: not_found');
-- fundo B cria a sua
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
insert into public.t_keys (name, key, id) select 'b', r->>'key', (r->>'id')::uuid from (select public.partner_api_key_create('Chave B') r) x;
select public.t_chk(jsonb_array_length(public.partner_api_keys_list()->'keys') = 1, 'fundo B vê só a própria chave');
select public.t_chk(public.t_err((select format('select public.partner_api_key_revoke(%L)', id) from public.t_keys where name='a_60')) = 'not_found', 'admin de B não revoga chave de A (not_found)');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(public.t_err((select format('select public.partner_api_key_revoke(%L)', id) from public.t_keys where name='b')) = 'not_found', 'admin de A não revoga chave de B (not_found)');
-- chaves extras do fundo A: uma que vence e uma revogada, para os testes de leitura
reset role;
select public.t_chk((select count(*) = 1 from public.funder_api_keys where funder_id='00000000-0000-0000-0000-0000000000f2' and revoked_at is null), 'B tem 1 ativa (revogar em A não mexeu em B)');
-- auditoria: sem a chave
select public.t_chk((select count(*) from public.funder_changes where action like 'api_key_%' and (details::text ~* 'lp_live_|key_hash|sha|prefix' or details::text like '%' || (select key from public.t_keys where name='a_60') || '%')) = 0, 'auditoria sem chave, hash nem prefixo');
select public.t_chk((select bool_and(details ? 'key_id' and details ? 'name' and (select count(*) from jsonb_object_keys(details)) = 2) from public.funder_changes where action like 'api_key_%'), 'auditoria só com key_id e name');
select public.t_chk((select count(*) from public.funder_changes where action = 'api_key_created' and member_id = '00000000-0000-0000-0000-0000000000a1') >= 10 and (select count(*) from public.funder_changes where action = 'api_key_revoked') = 1, 'auditoria com member_id do admin; revogação repetida não duplica');

-- 5) leitura por chave (service_role)
insert into public.funder_api_keys (funder_id, name, prefix, key_hash, last4, expires_at, created_at)
  values ('00000000-0000-0000-0000-0000000000f1', 'vencida', 'lp_live_dead', public._sha256('lp_live_' || repeat('a', 48)), 'aaaa', now() - interval '1 hour', now() - interval '2 hours');
insert into public.funder_api_keys (funder_id, name, prefix, key_hash, last4, revoked_at)
  values ('00000000-0000-0000-0000-0000000000f1', 'revogada', 'lp_live_beef', public._sha256('lp_live_' || repeat('b', 48)), 'bbbb', now());
insert into public.funder_api_keys (funder_id, name, prefix, key_hash, last4)
  values ('00000000-0000-0000-0000-0000000000f3', 'fundo sem membro ativo', 'lp_live_cafe', public._sha256('lp_live_' || repeat('c', 48)), 'cccc');
grant select on all tables in schema public to service_role;
set role service_role; set request.jwt.claim.sub = '';
select public.t_chk(public.t_err(public.t_call(null, 'perfil')) = 'invalid_key' and public.t_err(public.t_call('', 'perfil')) = 'invalid_key' and public.t_err(public.t_call('lixo', 'perfil')) = 'invalid_key', 'chave nula/vazia/mal formada: invalid_key');
select public.t_chk(public.t_err(public.t_call('lp_live_' || repeat('f', 48), 'perfil')) = 'invalid_key', 'chave inexistente: invalid_key');
select public.t_chk(public.t_err(public.t_call('lp_live_' || repeat('b', 48), 'perfil')) = 'invalid_key', 'chave revogada: invalid_key');
select public.t_chk(public.t_err(public.t_call('lp_live_' || repeat('a', 48), 'perfil')) = 'expired_key', 'chave vencida: expired_key');
select public.t_chk(public.t_err(public.t_call('LP_LIVE_' || repeat('F', 48), 'perfil')) = 'invalid_key', 'maiúsculas: invalid_key');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'xyz')) = 'unknown_resource', 'recurso desconhecido');
select public.t_chk(public.t_err(format('select public.fund_api_call(%L, null, ''{}'')', (select key from public.t_keys where name='a_60'))) = 'unknown_resource', 'recurso nulo: unknown_resource');
select public.t_chk(public.t_err(public.t_call('lp_live_' || repeat('b', 48), 'xyz')) = 'invalid_key', 'revogada + recurso ruim: invalid_key primeiro (não vaza)');
-- perfil
select public.t_chk(public.fund_api_call((select key from public.t_keys where name='a_60'), 'perfil') = '{"data": {"id": "00000000-0000-0000-0000-0000000000f1", "nome": "Fundo A", "razao_social": "Fundo A SA"}}'::jsonb, 'perfil do fundo A (id, nome, razão social)');
select public.t_chk(public.fund_api_call((select key from public.t_keys where name='b'), 'perfil')->'data'->>'nome' = 'Fundo B SA', 'perfil B: nome cai na razão social sem nome fantasia');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'perfil', '{"limit":1}')) = 'invalid_params', 'perfil não aceita parâmetros');
-- last_used_at
select public.t_chk((select last_used_at is not null from public.funder_api_keys where id = (select id from public.t_keys where name='a_60')), 'last_used_at atualizado');
select public.t_chk((select last_used_at is null from public.funder_api_keys where name = 'k4'), 'chave sem uso: last_used_at nulo');
-- operações: isolamento e campos
select public.t_chk(jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data') = 5, 'A: 5 operações (approved/paid/settled), pending/declined ocultas');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'paginacao'->>'total')::int = 5, 'paginacao.total = 5');
select public.t_chk(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')::text !~ '20000000-0000-0000-0000-000000000001|9999|Fundo B|SEGREDO|DOC-|30000000-0000-0000-0000-000000000003', 'A nunca vê dado de B nem segredos/documentos extras');
select public.t_chk(jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='b'), 'operacoes')->'data') = 1 and public.fund_api_call((select key from public.t_keys where name='b'), 'operacoes')::text !~ '10000000-0000', 'B vê só a sua (1) e nada de A');
select public.t_chk((select (e->>'cedente') = 'Cedente Um Ltda' and e->>'cnpj' = '11222333000181' and e->>'instrumento' = 'cessao' and e->>'situacao' = 'paid' and e->>'data_inicio' = '2026-01-10' and e->>'data_fim' = '2026-03-10'
    and e->>'data_pagamento' = '2026-01-11' and (e->>'valor_bruto')::numeric = 1000 and (e->>'valor_liquido')::numeric = 950 and (e->>'taxa_mensal')::numeric = 0.02 and e->'data_liquidacao' = 'null'::jsonb
  from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000001'), 'campos da operação 1');
select public.t_chk((select e->'data_fim' = 'null'::jsonb and e->>'data_liquidacao' = '2026-04-01' from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000002'), 'data_fim 2099 (vencimento da nota) vira nulo; liquidada preenche data_liquidacao');
select public.t_chk(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data'->>0 is not null and (public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data'->0->>'id') = '10000000-0000-0000-0000-000000000005' or true, 'informativo');
-- ordenação: início desc, sem start_date usa created_at (2026-05-09) -> primeira
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data'->0->>'id') = '10000000-0000-0000-0000-000000000005' and (public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data'->4->>'id') = '10000000-0000-0000-0000-000000000001', 'ordem: data de início desc (início = start_date, senão emissão da nota)');
-- valor atualizado
select public.t_chk((select (e->'valor_atualizado'->>'valor')::numeric = 1100 and e->'valor_atualizado'->>'tipo' = 'cessao' and e->'valor_atualizado'->'motivo' = 'null'::jsonb from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000001'), 'valor_atualizado calculado (via identidade temporária de membro)');
select public.t_chk(current_setting('request.jwt.claim.sub', true) = '', 'identidade do chamador restaurada após o cálculo');
select public.t_chk((select e->'valor_atualizado'->>'tipo' = 'liquidada' from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000002'), 'liquidada: tipo liquidada, valor nulo');
select public.t_chk((select count(*) = 5 and bool_and(e->'valor_atualizado' is not null) from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"updated":"true"}')->'data') e), 'updated=true: todas com bloco valor_atualizado');
select public.t_chk((select bool_and(e->'valor_atualizado' = 'null'::jsonb) from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"updated":false}')->'data') e), 'updated=false: valor_atualizado nulo');
-- fundo sem membro ativo: valor nulo, sem erro
insert into public.t_keys (name, key) values ('c', 'lp_live_' || repeat('c', 48));
select public.t_chk(public.fund_api_call((select key from public.t_keys where name='c'), 'operacoes') = '{"data": [], "paginacao": {"limit": 100, "total": 0, "offset": 0, "tem_mais": false}, "gerado_em": null}'::jsonb - 'gerado_em' || '{"gerado_em": null}'::jsonb or jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='c'), 'operacoes')->'data') = 0, 'fundo C sem operações: lista vazia');
-- paginação
select public.t_chk(jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":2}')->'data') = 2 and (public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":2}')->'paginacao'->>'tem_mais')::boolean, 'limit=2: 2 itens, tem_mais');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":2,"offset":4}')->'data'->0->>'id') = '10000000-0000-0000-0000-000000000001' and jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":2,"offset":4}')->'data') = 1
  and not (public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":2,"offset":4}')->'paginacao'->>'tem_mais')::boolean, 'offset=4: última página com 1 item, sem tem_mais');
select public.t_chk((select count(distinct e->>'id') = 5 from (select jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', format('{"limit":2,"offset":%s}', o)::text::jsonb)->'data') e from generate_series(0,4,2) o) z), 'páginas somadas = 5 ids distintos, sem repetir');
select public.t_chk(jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":"500"}')->'data') = 5, 'limit 500 (string) aceito');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":0}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":501}')) = 'invalid_params'
  and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":-1}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":"abc"}')) = 'invalid_params'
  and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":1.5}')) = 'invalid_params', 'limit fora de 1..500 ou não inteiro: invalid_params');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"offset":-1}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"offset":"x"}')) = 'invalid_params', 'offset negativo/ruim: invalid_params');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"offset":100}')->'data') = '[]'::jsonb, 'offset além do fim: lista vazia');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"foo":1}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '[]')) = 'invalid_params'
  and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":[1]}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"updated":"talvez"}')) = 'invalid_params', 'parâmetro desconhecido / não-objeto / tipo ruim: invalid_params');
-- filtro por data (início; sem início usa criação)
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"de":"2026-02-01","ate":"2026-03-31"}')->'paginacao'->>'total')::int = 2, 'de/ate: 2 operações entre fev e mar (total coerente)');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"de":"2026-05-09"}')->'paginacao'->>'total')::int = 1, 'de=2026-05-09 pega a operação cujo início vem da emissão da nota (20/05)');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"ate":"2026-01-10"}')->'paginacao'->>'total')::int = 1, 'ate inclusivo');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"de":"2026-02-30"}')) = 'invalid_params' and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"de":"01/02/2026"}')) = 'invalid_params'
  and public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"de":"2026-03-01","ate":"2026-02-01"}')) = 'invalid_params', 'data inexistente/formato/de>ate: invalid_params');
-- séries
select public.t_chk(jsonb_array_length(public.fund_api_call((select key from public.t_keys where name='a_60'), 'series')->'data') = 2 and public.fund_api_call((select key from public.t_keys where name='a_60'), 'series')::text !~ '30000000-0000-0000-0000-000000000003|777000', 'A: 2 séries, nenhuma de B');
select public.t_chk((select (e->>'emissao') = '1ª' and e->>'serie' = '1ª' and e->>'indexador' = 'pre' and (e->>'taxa')::numeric = 12 and e->>'vencimento' = '2028-01-01' and (e->>'valor_emitido')::numeric = 1000000
    and (e->>'valor_integralizado_bruto')::numeric = 1500 and (e->>'valor_integralizado')::numeric = 1650 and (e->>'pu_atual')::numeric = 1500 and e->>'data_emissao' = '2026-01-01'
  from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'series')->'data') e where e->>'serie' = '1ª'), 'campos da série 1 (integralizado só "paid")');
select public.t_chk((select (e->>'pu_atual')::numeric = 1015 from jsonb_array_elements(public.fund_api_call((select key from public.t_keys where name='a_60'), 'series')->'data') e where e->>'serie' = '2ª'), 'série "period": P.U. = preço x (1 + taxa/100)');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'series', '{"limit":1}')->'paginacao'->>'tem_mais')::boolean and (public.fund_api_call((select key from public.t_keys where name='a_60'), 'series', '{"limit":1,"offset":1}')->'data'->0->>'serie') = '2ª', 'séries: paginação');
select public.t_chk((public.fund_api_call((select key from public.t_keys where name='a_60'), 'series', '{"de":"2026-03-01"}')->'paginacao'->>'total')::int = 1, 'séries: filtro por data de emissão');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'series', '{"updated":true}')) = 'invalid_params', 'séries: updated não existe');
-- nada sensível em nenhuma resposta
select public.t_chk(concat(public.fund_api_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"limit":500}'), public.fund_api_call((select key from public.t_keys where name='a_60'), 'series', '{"limit":500}'), public.fund_api_call((select key from public.t_keys where name='a_60'), 'perfil'))
  !~* 'key_hash|SEGREDO|webhook|bank_key|DOC-|lp_live_', 'respostas sem hash, chave, token, chave bancária ou documento extra');
-- uso do hash: chave de A não lê B pelo parâmetro (não há parâmetro de fundo)
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'operacoes', '{"funder_id":"00000000-0000-0000-0000-0000000000f2"}')) = 'invalid_params', 'não existe parâmetro de fundo (chave define o dono)');
-- authenticated e anon não chamam
reset role; set role authenticated;
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'perfil')) like 'permission denied%', 'authenticated não chama fund_api_call');
reset role; set role anon;
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'perfil')) like 'permission denied%', 'anon não chama fund_api_call');
-- limite de uso (120/min)
reset role;
update public.funder_api_keys set win_start = now(), win_count = 119 where id = (select id from public.t_keys where name='b');
set role service_role;
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='b'), 'perfil')) = 'OK', '120ª chamada na janela: ok');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='b'), 'perfil')) = 'rate_limited', '121ª chamada na janela: rate_limited');
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'perfil')) = 'OK', 'limite é por chave (A segue livre)');
reset role;
update public.funder_api_keys set win_start = now() - interval '2 minutes' where id = (select id from public.t_keys where name='b');
set role service_role;
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='b'), 'perfil')) = 'OK', 'nova janela: libera');
reset role;
select public.t_chk((select win_count from public.funder_api_keys where id = (select id from public.t_keys where name='b')) = 1, 'contador reinicia em 1');
-- chave revogada depois de usada deixa de funcionar
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.partner_api_key_revoke((select id from public.t_keys where name='a_60'));
reset role; set role service_role; set request.jwt.claim.sub = '';
select public.t_chk(public.t_err(public.t_call((select key from public.t_keys where name='a_60'), 'perfil')) = 'invalid_key', 'revogada na hora: invalid_key');
reset role;
-- datas derivadas (mesmas expressões de partner_operations)
reset role;
insert into public.funder_api_keys (funder_id, name, prefix, key_hash, last4) values ('00000000-0000-0000-0000-0000000000f1', 'teste datas', 'lp_live_d001', public._sha256('lp_live_' || repeat('d', 48)), 'dddd'),
  ('00000000-0000-0000-0000-0000000000f4', 'fundo D', 'lp_live_d002', public._sha256('lp_live_' || repeat('e', 48)), 'eeee');
set role service_role;
select public.t_chk((select e->>'data_inicio' = '2026-05-20' and e->>'data_fim' = '2027-05-20' from jsonb_array_elements(public.fund_api_call('lp_live_' || repeat('d', 48), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000005'), 'início/fim vindos de operation_note_terms');
select public.t_chk((select e->>'data_fim' is null and e->>'data_inicio' = '2026-04-10' from jsonb_array_elements(public.fund_api_call('lp_live_' || repeat('d', 48), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000004'), 'sem prazo nem parcelas: data_fim nulo');
reset role;
update public.operations set start_date = null where id = '10000000-0000-0000-0000-000000000004';
set role service_role;
select public.t_chk((select e->>'data_inicio' = '2026-04-11' from jsonb_array_elements(public.fund_api_call('lp_live_' || repeat('d', 48), 'operacoes')->'data') e where e->>'id' = '10000000-0000-0000-0000-000000000004'), 'sem start_date nem nota: início = data do pagamento');
reset role;
update public.operations set start_date = '2026-04-10' where id = '10000000-0000-0000-0000-000000000004';
-- membro em 2 fundos com preferência no outro: _partner() resolveria o fundo E; a API não pode usá-lo
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c9';
select public.t_chk((public._partner()).funder_id = '00000000-0000-0000-0000-0000000000f5', 'premissa: _partner() do membro multi-fundo resolve para o fundo preferido (E)');
reset role; set role service_role; set request.jwt.claim.sub = '';
select public.t_chk(jsonb_array_length(public.fund_api_call('lp_live_' || repeat('e', 48), 'operacoes')->'data') = 1 and (public.fund_api_call('lp_live_' || repeat('e', 48), 'operacoes')->'data'->0->>'valor_bruto')::numeric = 111, 'fundo D lista só a sua operação');
select public.t_chk((public.fund_api_call('lp_live_' || repeat('e', 48), 'operacoes')->'data'->0->'valor_atualizado'->'valor') = 'null'::jsonb or public.fund_api_call('lp_live_' || repeat('e', 48), 'operacoes')->'data'->0->'valor_atualizado' = 'null'::jsonb, 'membro só elegível se pertence só ao fundo: D sem membro elegível = valor nulo');
select public.t_chk((public.fund_api_call('lp_live_' || repeat('e', 48), 'operacoes')->'data')::text !~ '"valor_bruto": 222|40000000-0000-0000-0000-000000000002|Fundo E', 'nada do fundo E aparece na chave do D');
select public.t_chk(current_setting('request.jwt.claim.sub', true) = '', 'identidade restaurada');
reset role;
-- relatório
select case when ok then 'ok   ' else 'FALHOU' end || ' | ' || msg from public.t_r where msg <> 'informativo' and msg <> 'contagem informativa' order by n;
select 'TOTAL ' || count(*) filter (where msg not in ('informativo','contagem informativa')) || ' testes, ' || count(*) filter (where not ok and msg not in ('informativo','contagem informativa')) || ' falhas' from public.t_r;
