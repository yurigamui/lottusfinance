\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create table public.t_s (k text primary key, v text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text) to public;
grant select, insert, update on public.t_s to public;
\set A '00000000-0000-0000-0000-0000000000f1'
\set B '00000000-0000-0000-0000-0000000000f2'
-- 1) estrutura e grants
select public.t_chk((select bool_and(relrowsecurity) from pg_class where oid in ('public.funder_webhooks'::regclass,'public.funder_webhook_events'::regclass)), 'RLS ligado nas 2 tabelas');
select public.t_chk((select count(*) from pg_policies where tablename in ('funder_webhooks','funder_webhook_events')) = 0, 'sem políticas');
select public.t_chk(not has_table_privilege('authenticated','public.funder_webhooks','select') and not has_table_privilege('anon','public.funder_webhook_events','select')
  and not has_table_privilege('authenticated','public.funder_webhook_events','insert') and not has_table_privilege('authenticated','public.funder_webhooks','update'), 'sem grant de tabela a anon/authenticated');
select public.t_chk((select count(*) from pg_indexes where tablename='funder_webhooks' and indexdef ilike '%(funder_id)%') >= 1
  and (select count(*) from pg_indexes where tablename='funder_webhook_events' and indexdef ilike '%(webhook_id%') >= 1
  and (select count(*) from pg_indexes where tablename='funder_webhook_events' and indexdef ilike '%(funder_id)%') >= 1
  and (select count(*) from pg_indexes where tablename='funder_webhook_events' and indexdef ilike '%next_attempt_at%') >= 1, 'índices: FKs e fila');
select public.t_chk((select bool_and(has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where proname like 'partner_webhook%'), '5 RPCs partner_webhook_*: authenticated sim, anon não');
select public.t_chk((select count(*) from pg_proc where proname like 'partner_webhook%') = 5, 'são 5 RPCs');
select public.t_chk((select bool_and(not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')) from pg_proc p where proname like '\_fwh\_%'), 'internas _fwh_*: nem authenticated nem anon');
select public.t_chk((select bool_and(has_function_privilege('service_role', p.oid, 'execute')) from pg_proc p where proname in ('_fwh_due','_fwh_result','_fwh_secret','_fwh_purge')), 'despachante: service_role executa');
select public.t_chk((select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc where proname like 'partner_webhook%' or proname in ('_fwh_due','_fwh_result','_fwh_secret','_fwh_purge','_fwh_enqueue','_fwh_build','_fwh_trg_operation','_fwh_trg_subscription')), 'SECURITY DEFINER com search_path fixo');
select public.t_chk((select count(*) from pg_trigger where tgname in ('fwh_operation_status','fwh_subscription_insert','fwh_subscription_status') and not tgisinternal) = 3, '3 gatilhos criados');
select public.t_chk((select bool_and((tgtype & 2) = 0) from pg_trigger where tgname like 'fwh\_%'), 'gatilhos são AFTER (não BEFORE)');
select public.t_chk((select count(*) from pg_trigger where tgname = 't_preexistente') = 1, 'gatilho preexistente de operations intacto');
-- 2) acesso
set role anon;
select public.t_chk(public.t_err('select public.partner_webhook_get()') like 'permission denied%' and public.t_err($q$select public.partner_webhook_save('https://a.com.br',array['operation.paid'])$q$) like 'permission denied%'
  and public.t_err('select public.partner_webhook_rotate_secret()') like 'permission denied%' and public.t_err('select public.partner_webhook_test_send()') like 'permission denied%' and public.t_err('select public.partner_webhook_events_list()') like 'permission denied%', 'anon: 5 RPCs negadas');
select public.t_chk(public.t_err('select public._fwh_due(5)') like 'permission denied%' and public.t_err($q$select public._fwh_secret('00000000-0000-0000-0000-000000000000')$q$) like 'permission denied%', 'anon: internas negadas');
reset role; set role authenticated;
select public.t_chk(public.t_err('select public._fwh_due(5)') like 'permission denied%' and public.t_err('select public._fwh_purge()') like 'permission denied%' and public.t_err($q$select public._fwh_result('00000000-0000-0000-0000-000000000000','delivered')$q$) like 'permission denied%', 'authenticated: internas negadas');
select public.t_chk(public.t_err('select public.partner_webhook_get()') = 'not_partner', 'sem vínculo: not_partner');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c4';
select public.t_chk(public.t_err('select public.partner_webhook_get()') = 'not_partner', 'membro inativo: not_partner');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c2';
select public.t_chk(public.t_err('select public.partner_webhook_get()') = 'forbidden' and public.t_err($q$select public.partner_webhook_save('https://a.com.br',array['operation.paid'])$q$) = 'forbidden'
  and public.t_err('select public.partner_webhook_rotate_secret()') = 'forbidden' and public.t_err('select public.partner_webhook_test_send()') = 'forbidden' and public.t_err('select public.partner_webhook_events_list()') = 'forbidden', 'membro comum: forbidden nas 5');
-- 3) validação de URL (SSRF)
reset role;
create table public.t_url (u text, esperado text);
insert into public.t_url values
 ('https://hooks.exemplo.com.br/lottus', null), ('https://hooks.exemplo.com.br', null), ('https://a.io:443/x?y=1', null), ('https://HOOKS.Exemplo.com/x', null), ('https://a-b.c-d.com/path@x', null), ('https://xn--bcher-kva.example.com/', null), ('https://a.com:/x', null),
 ('http://hooks.exemplo.com/x', 'url_not_https'), ('ftp://hooks.exemplo.com/x', 'url_not_https'), ('hooks.exemplo.com/x', 'url_not_https'), ('//hooks.exemplo.com/x', 'url_not_https'),
 ('https://user:pw@hooks.exemplo.com/x', 'url_credentials'), ('https://user@hooks.exemplo.com/x', 'url_credentials'), ('https://hooks.exemplo.com@evil.com/x', 'url_credentials'), ('https://@a.com/x', 'url_credentials'),
 ('https://127.0.0.1/x', 'url_ip_literal'), ('https://10.0.0.5/x', 'url_ip_literal'), ('https://192.168.1.1:443/x', 'url_ip_literal'), ('https://169.254.169.254/latest/meta-data', 'url_ip_literal'), ('https://2130706433/x', 'url_ip_literal'),
 ('https://0x7f.0.0.1/x', 'url_ip_literal'), ('https://0x7f000001/x', 'url_ip_literal'), ('https://127.1/x', 'url_ip_literal'), ('https://[::1]/x', 'url_ip_literal'), ('https://[2001:db8::1]:443/x', 'url_ip_literal'), ('https://::1/x', 'url_ip_literal'), ('https://1.2.3.4./x', 'url_ip_literal'),
 ('https://localhost/x', 'url_private_host'), ('https://intranet/x', 'url_private_host'), ('https://app.localhost/x', 'url_private_host'), ('https://srv.internal/x', 'url_private_host'), ('https://x.local/x', 'url_private_host'), ('https://meu.lan/x', 'url_private_host'),
 ('https://127.0.0.1.nip.io/x', 'url_private_host'), ('https://a.sslip.io/x', 'url_private_host'), ('https://a.test/x', 'url_private_host'),
 ('https://a.com:8443/x', 'url_bad_port'), ('https://a.com:80/x', 'url_bad_port'), ('https://a.com:0443/x', 'url_bad_port'), ('https://a.com:abc/x', 'invalid_url'),
 ('https://a.com/x#frag', 'invalid_url'), ('https://a.com/x y', 'invalid_url'), ('https://a.com/x\y', 'invalid_url'), ('https://a.com/ação', 'invalid_url'), ('https://', 'invalid_url'), ('https:///x', 'invalid_url'), ('https://.com/x', 'invalid_url'), ('https://a..com/x', 'invalid_url'), ('https://-a.com/x', 'invalid_url'), ('https://a.1com/x', 'invalid_url'), ('', 'invalid_url'),
 (E'https://a.com/x\n', 'invalid_url');
select public.t_chk(public._fwh_url_check(u) is not distinct from esperado, 'url ' || replace(quote_literal(u), E'\n', '\n') || ' => ' || coalesce(esperado, 'ok') || ' (obtido ' || coalesce(public._fwh_url_check(u), 'ok') || ')') from public.t_url;
select public.t_chk(public._fwh_url_check(null) = 'invalid_url' and public._fwh_url_check('https://a.com/' || repeat('x', 500)) = 'invalid_url' and public._fwh_url_check('https://a.com/' || repeat('x', 400)) is null, 'URL nula e tamanho (500)');
-- 4) salvar / get / segredo
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(public.partner_webhook_get()->>'configured' = 'false' and public.partner_webhook_get()->'webhook' = 'null'::jsonb and (public.partner_webhook_get()->>'max_failures')::int = 10, 'get sem webhook: configured=false');
select public.t_chk(public.t_err($q$select public.partner_webhook_save('http://a.com.br/x', array['operation.paid'])$q$) = 'url_not_https' and public.t_err($q$select public.partner_webhook_save('https://127.0.0.1/x', array['operation.paid'])$q$) = 'url_ip_literal'
  and public.t_err($q$select public.partner_webhook_save(null, array['operation.paid'])$q$) = 'invalid_url', 'save recusa URL ruim');
select public.t_chk(public.t_err($q$select public.partner_webhook_save('https://a.com.br/x', null)$q$) = 'no_events' and public.t_err($q$select public.partner_webhook_save('https://a.com.br/x', array[]::text[])$q$) = 'no_events'
  and public.t_err($q$select public.partner_webhook_save('https://a.com.br/x', array['operation.paid','foo'])$q$) = 'invalid_events' and public.t_err($q$select public.partner_webhook_save('https://a.com.br/x', array['webhook.test'])$q$) = 'invalid_events'
  and public.t_err($q$select public.partner_webhook_save('https://a.com.br/x', array['operation.paid',null])$q$) = 'invalid_events', 'save recusa eventos vazios/desconhecidos/webhook.test');
reset role;
select public.t_chk((select count(*) from public.funder_webhooks) = 0 and (select count(*) from vault.decrypted_secrets where name like 'fwh\_%') = 0, 'recusas não gravam nada (nem no Vault)');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
insert into public.t_s select 'res', public.partner_webhook_save('https://hooks.exemplo.com.br/lottus', array['operation.paid','operation.settled','operation.paid','debenture_series.subscription_paid'])::text;
select public.t_chk((v::jsonb->>'created')::boolean and (v::jsonb->>'secret') ~ '^whsec_[0-9a-f]{48}$' and jsonb_array_length(v::jsonb->'webhook'->'events') = 3 and (v::jsonb->'webhook'->>'active')::boolean, 'criação: segredo whsec_+48 hex mostrado, eventos sem duplicata, ativo') from public.t_s where k='res';
insert into public.t_s select 'secret1', v::jsonb->>'secret' from public.t_s where k='res';
select public.t_chk(position((select v from public.t_s where k='secret1') in public.partner_webhook_get()::text) = 0 and public.partner_webhook_get()::text !~ 'secret_id', 'get nunca devolve o segredo nem secret_id');
select public.t_chk(public.partner_webhook_get()->'webhook'->>'secret_last4' = right((select v from public.t_s where k='secret1'), 4) and public.partner_webhook_get()->>'configured' = 'true', 'get: configured e últimos 4');
reset role;
select public.t_chk((select count(*) = 1 and bool_and(decrypted_secret = (select v from public.t_s where k='secret1')) from vault.decrypted_secrets where name = 'fwh_' || :'A'), 'segredo está no Vault');
select public.t_chk((select count(*) = 0 from public.funder_webhooks w where w::text like '%' || (select v from public.t_s where k='secret1') || '%'), 'segredo não está na tabela funder_webhooks');
select public.t_chk((select count(*) = 1 from public.funder_changes where action = 'webhook_saved' and details::text !~ 'whsec_|https'), 'auditoria webhook_saved sem segredo nem URL');
select public.t_chk(public._fwh_secret((select id from public.funder_webhooks)) = (select v from public.t_s where k='secret1'), '_fwh_secret devolve o do Vault');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
insert into public.t_s select 'res2', public.partner_webhook_save('https://novo.exemplo.com.br/h', array['operation.paid'])::text;
select public.t_chk(not (v::jsonb->>'created')::boolean and v::jsonb->'secret' = 'null'::jsonb and v::jsonb->'webhook'->>'url' = 'https://novo.exemplo.com.br/h' and jsonb_array_length(v::jsonb->'webhook'->'events') = 1, 'salvar de novo: atualiza, sem novo segredo') from public.t_s where k='res2';
select public.t_chk(public.t_err('select count(*) from public.funder_webhooks') like 'permission denied%' and public.t_err('select count(*) from public.funder_webhook_events') like 'permission denied%', 'authenticated não lê as tabelas direto');
reset role;
select public.t_chk((select count(*) = 1 from public.funder_webhooks), 'segue 1 webhook por fundo (unique)');
-- 5) fundo B isolado
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select public.t_chk(public.partner_webhook_get()->>'configured' = 'false', 'fundo B não vê o webhook de A');
insert into public.t_s select 'resB', public.partner_webhook_save('https://b.exemplo.com.br/h', array['operation.paid','operation.settled'])::text;
select public.t_chk(public.partner_webhook_get()->'webhook'->>'url' = 'https://b.exemplo.com.br/h', 'fundo B tem o seu');
reset role;
select public.t_chk((select count(distinct secret_id) = 2 from public.funder_webhooks), 'segredos distintos por fundo');
-- 6) rotação
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
insert into public.t_s select 'rot', public.partner_webhook_rotate_secret()::text;
select public.t_chk((v::jsonb->>'secret') ~ '^whsec_[0-9a-f]{48}$' and (v::jsonb->>'secret') <> (select v from public.t_s where k='secret1'), 'rotação gera segredo novo') from public.t_s where k='rot';
reset role;
select public.t_chk(public._fwh_secret((select id from public.funder_webhooks where funder_id = :'A')) = (select v::jsonb->>'secret' from public.t_s where k='rot'), 'Vault passa a ter o novo segredo');
select public.t_chk(public._fwh_secret((select id from public.funder_webhooks where funder_id = :'B')) = (select v::jsonb->>'secret' from public.t_s where k='resB'), 'rotação de A não mexeu no segredo de B') ;
select public.t_chk((select count(*) from vault.decrypted_secrets where name like 'fwh\_%') = 2, 'rotação não cria segredo órfão');
select public.t_chk((select count(*) = 1 from public.funder_changes where action='webhook_secret_rotated' and details::text !~ 'whsec_'), 'auditoria da rotação sem segredo');
-- volta a assinar os 3 eventos em A
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.partner_webhook_save('https://novo.exemplo.com.br/h', array['operation.paid','operation.settled','debenture_series.subscription_paid']);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select public.t_chk(public.t_err('select public.partner_webhook_rotate_secret()') = 'OK', 'B rotaciona o seu');
reset role;
-- 7) gatilhos: enfileirar
create table public.t_before as select count(*) n from public.funder_webhook_events;
update public.operations set status = 'paid' where id = '10000000-0000-0000-0000-000000000003';        -- approved -> paid (A)
select public.t_chk((select count(*) = 1 and bool_and(type='operation.paid' and status='pending' and entity_id='10000000-0000-0000-0000-000000000003' and next_attempt_at > now() + interval '10 seconds' and next_attempt_at < now() + interval '20 seconds') from public.funder_webhook_events where funder_id = :'A'), 'approved->paid enfileira operation.paid com 15 s de atraso');
update public.operations set status = 'settled', settled_at = now() where id = '10000000-0000-0000-0000-000000000001';
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where type='operation.settled' and entity_id='10000000-0000-0000-0000-000000000001'), 'paid->settled enfileira operation.settled');
update public.operations set gross_amount = gross_amount + 1 where id = '10000000-0000-0000-0000-000000000003';
update public.operations set status = 'paid' where id = '10000000-0000-0000-0000-000000000003';             -- paid->paid
update public.operations set status = 'declined' where id = '10000000-0000-0000-0000-000000000006';       -- pending->declined
update public.operations set status = 'approved' where id = '10000000-0000-0000-0000-000000000006';
select public.t_chk((select count(*) = 2 from public.funder_webhook_events where funder_id = :'A'), 'outra coluna, paid->paid e mudança para não-paid/settled NÃO enfileiram');
update public.operations set status = 'approved' where id = '10000000-0000-0000-0000-000000000003';
update public.operations set status = 'paid' where id = '10000000-0000-0000-0000-000000000003';
select public.t_chk((select count(*) = 2 from public.funder_webhook_events where funder_id = :'A' and entity_id='10000000-0000-0000-0000-000000000003'), 'ida e volta (paid->approved->paid) gera novo evento: 2 no total para a operação') ;
-- fundo sem webhook / fundo B assina só operation.paid e operation.settled
update public.operations set status = 'settled' where id = '40000000-0000-0000-0000-000000000001';     -- fundo D, sem webhook
select public.t_chk((select count(*) = 0 from public.funder_webhook_events where entity_id = '40000000-0000-0000-0000-000000000001'), 'fundo sem webhook: nada enfileirado');
update public.operations set status = 'settled' where id = '20000000-0000-0000-0000-000000000001';     -- fundo B
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where funder_id = :'B' and entity_id = '20000000-0000-0000-0000-000000000001') and (select count(*) = 0 from public.funder_webhook_events where funder_id = :'A' and entity_id = '20000000-0000-0000-0000-000000000001'), 'evento do fundo B só na fila do B');
-- aportes
insert into public.debenture_subscriptions (id, series_id, amount, quantity, unit_price, status) values ('60000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001', 5000, 5, 1000, 'pending');
select public.t_chk((select count(*) = 0 from public.funder_webhook_events where type = 'debenture_series.subscription_paid'), 'aporte pending: nada');
update public.debenture_subscriptions set status = 'paid', pay_date = '2026-08-05' where id = '60000000-0000-0000-0000-000000000001';
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where type = 'debenture_series.subscription_paid' and entity_id='60000000-0000-0000-0000-000000000001' and funder_id = :'A'), 'aporte pending->paid enfileira');
update public.debenture_subscriptions set amount = 5001 where id = '60000000-0000-0000-0000-000000000001';
insert into public.debenture_subscriptions (id, series_id, amount, quantity, unit_price, status) values ('60000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000001', 100, 1, 100, 'paid');
select public.t_chk((select count(*) = 2 from public.funder_webhook_events where type = 'debenture_series.subscription_paid'), 'insert já paid enfileira; update de outra coluna não');
insert into public.debenture_subscriptions (id, series_id, amount, quantity, unit_price, status) values ('60000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000003', 100, 1, 100, 'paid');   -- série do fundo B (B não assina aporte)
select public.t_chk((select count(*) = 2 from public.funder_webhook_events where type = 'debenture_series.subscription_paid'), 'fundo B não assina aporte: nada enfileirado');
-- inativo não enfileira; assinatura retirada não enfileira
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select public.partner_webhook_save('https://b.exemplo.com.br/h', array['operation.settled'], false);
reset role;
update public.operations set status = 'approved' where id = '20000000-0000-0000-0000-000000000001';
update public.operations set status = 'settled' where id = '20000000-0000-0000-0000-000000000001';
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where funder_id = :'B' and type='operation.settled' and entity_id = '20000000-0000-0000-0000-000000000001'), 'webhook inativo (B) não recebe novos eventos');
select public.t_chk((select count(*) = 0 from public.funder_webhook_events where funder_id = :'B' and status = 'pending'), 'desativar pausou (skipped) os pendentes do B');
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where funder_id = :'B' and status = 'skipped' and last_error = 'webhook_disabled'), 'skipped com webhook_disabled');
-- falha ao enfileirar nunca derruba a mudança de status
alter table public.funder_webhook_events add constraint t_quebra check (false) not valid;
select public.t_err($q$update public.operations set status = 'paid' where id = '10000000-0000-0000-0000-000000000004'$q$) as r \gset
select public.t_chk(:'r' = 'OK', 'gatilho: se enfileirar falha, a atualização da operação passa (erro engolido)');
select public.t_chk((select status = 'paid' from public.operations where id = '10000000-0000-0000-0000-000000000004'), 'status foi gravado apesar da falha');
alter table public.funder_webhook_events drop constraint t_quebra;
select public.t_err($q$update public.operations set status = 'approved' where id = '10000000-0000-0000-0000-000000000004'$q$);
update public.operations set status = 'paid' where id = '10000000-0000-0000-0000-000000000004';
select public.t_chk((select count(*) = 1 from public.funder_webhook_events where entity_id = '10000000-0000-0000-0000-000000000004'), 'sem a trava, volta a enfileirar (1 evento da op 4)');
-- 8) despachante
select public.t_chk(jsonb_array_length(public._fwh_due(50)) = 0, '_fwh_due: nada vencido antes dos 15 s');
update public.operations set paid_at = '2026-08-20 15:00+00' where id = '10000000-0000-0000-0000-000000000003';      -- ajuste do pagamento depois do status (fluxo real)
update public.funder_webhook_events set next_attempt_at = now() - interval '1 second' where status = 'pending';
set role service_role;
insert into public.t_s select 'due', public._fwh_due(100)::text;
reset role;
select public.t_chk(jsonb_array_length(v::jsonb) = (select count(*) from public.funder_webhook_events where status='pending'), '_fwh_due devolve todos os vencidos') from public.t_s where k='due';
select public.t_chk((select (e->'payload'->'data'->>'data_pagamento') = '2026-08-20' and e->'payload'->>'version' = 'v1' and e->>'url' = 'https://novo.exemplo.com.br/h' and (e->>'attempts')::int = 1
   from jsonb_array_elements((select v::jsonb from public.t_s where k='due')) e where e->'payload'->'data'->>'id' = '10000000-0000-0000-0000-000000000003' and e->>'type' = 'operation.paid' limit 1), 'envelope montado no despacho (paid_at ajustado entra), versão, URL, tentativa 1');
select public.t_chk((select e->'payload'->>'id' = e->>'id' and (e->'payload'->>'created_at') is not null and e->'payload'->>'type' = e->>'type' and (select count(*) from jsonb_object_keys(e->'payload')) = 5
   from jsonb_array_elements((select v::jsonb from public.t_s where k='due')) e limit 1), 'envelope: id, type, version, created_at, data');
select public.t_chk((select e->'payload'->'data' ?& array['id','cedente','cnpj','instrumento','situacao','data_inicio','data_fim','data_pagamento','data_liquidacao','valor_bruto','valor_liquido','taxa_mensal']
   and not (e->'payload'->'data' ? 'valor_atualizado') from jsonb_array_elements((select v::jsonb from public.t_s where k='due')) e where e->>'type' like 'operation.%' limit 1), 'data de operação com os campos pt-BR da API de leitura');
select public.t_chk((select e->'payload'->'data' ?& array['id','serie_id','emissao','serie','tipo','situacao','valor','quantidade','pu','data_pagamento'] and e->'payload'->'data'->>'data_pagamento' = '2026-08-05'
   from jsonb_array_elements((select v::jsonb from public.t_s where k='due')) e where e->>'type' = 'debenture_series.subscription_paid' and e->'payload'->'data'->>'id' = '60000000-0000-0000-0000-000000000001'), 'data de aporte');
select public.t_chk((select v !~ 'investor|investidor|bank_key|SEGREDO|webhook_token|DOC-|secret|whsec' from public.t_s where k='due'), 'payload sem investidor, chave bancária, token nem segredo');
select public.t_chk((select v::jsonb is not null and v !~ '20000000-0000-0000-0000-000000000001|30000000-0000-0000-0000-000000000003|60000000-0000-0000-0000-000000000003' from public.t_s where k='due') and (select not exists (select 1 from jsonb_array_elements(v::jsonb) e where e->'payload'->'data'->>'valor_bruto' = '9999') from public.t_s where k='due'), 'nenhuma operação/série/aporte do fundo B nos eventos do A (o B não tinha pendentes)');
select public.t_chk(public._fwh_build(:'B', gen_random_uuid(), 'operation.paid', '10000000-0000-0000-0000-000000000001', now()) is null and public._fwh_build(:'A', gen_random_uuid(), 'operation.paid', '20000000-0000-0000-0000-000000000001', now()) is null
  and public._fwh_build(:'B', gen_random_uuid(), 'debenture_series.subscription_paid', '60000000-0000-0000-0000-000000000001', now()) is null, '_fwh_build recusa entidade de outro fundo');
select public.t_chk(jsonb_array_length(public._fwh_due(100)) = 0, 'segunda chamada: nada (concessão de 2 min)');
select public.t_chk((select count(*) = 0 from public.funder_webhook_events where status='pending' and next_attempt_at < now() + interval '1 minute'), 'concessão empurrou next_attempt_at');
select public.t_chk((select count(*) filter (where attempts = 1) = count(*) from public.funder_webhook_events where status='pending'), 'attempts = 1 em todos os reservados');
-- evento forjado com entidade de outro fundo -> entity_gone
reset role;
insert into public.funder_webhook_events (id, webhook_id, funder_id, type, entity_id, next_attempt_at) select '70000000-0000-0000-0000-000000000001', id, funder_id, 'operation.paid', '20000000-0000-0000-0000-000000000001', now() - interval '1 second' from public.funder_webhooks where funder_id = :'A';
select public._fwh_due(10) as dd \gset
select public.t_chk(:'dd'::jsonb = '[]'::jsonb and (select status = 'failed' and last_error = 'entity_gone' from public.funder_webhook_events where id = '70000000-0000-0000-0000-000000000001'), 'entidade de outro fundo/inexistente: failed entity_gone, nunca despachada');
-- 9) resultados
select public.t_chk(public.t_err($q$select public._fwh_result('00000000-0000-0000-0000-000000000000','xx')$q$) = 'invalid_status', '_fwh_result: status inválido');
select public.t_chk((public._fwh_result('00000000-0000-0000-0000-000000000000','delivered')->>'ignored')::boolean, '_fwh_result: id inexistente ignorado');
insert into public.t_s select 'ev', id::text from public.funder_webhook_events where status = 'pending' and entity_id = '10000000-0000-0000-0000-000000000003' and type='operation.paid' order by created_at limit 1;
select public._fwh_result((select v::uuid from public.t_s where k='ev'), 'retry', 'http_500', 500);
select public.t_chk((select status = 'pending' and last_http = 500 and last_error = 'http_500' and next_attempt_at between now() + interval '25 seconds' and now() + interval '35 seconds' from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='ev')), 'retry 1: espera ~30 s, guarda HTTP e código');
select public.t_chk((select consecutive_failures = 1 and last_status = 500 and active from public.funder_webhooks where funder_id = :'A'), 'falhas consecutivas = 1');
-- percorre o backoff
do $$ declare i int; v uuid := (select v::uuid from public.t_s where k='ev'); w interval[]; begin
  for i in 2..5 loop
    update public.funder_webhook_events set next_attempt_at = now() - interval '1 second' where id = v;
    perform public._fwh_due(100);
    perform public._fwh_result(v, 'retry', 'timeout', null);
    insert into public.t_s values ('wait' || i, (select extract(epoch from next_attempt_at - now())::int::text from public.funder_webhook_events where id = v));
  end loop;
end $$;
select public.t_chk((select (select v::int from public.t_s where k='wait2') between 110 and 125 and (select v::int from public.t_s where k='wait3') between 590 and 605 and (select v::int from public.t_s where k='wait4') between 3590 and 3605 and (select v::int from public.t_s where k='wait5') between 21590 and 21605), 'backoff: 2 min, 10 min, 1 h, 6 h');
select public.t_chk((select attempts = 5 and status = 'pending' and last_error = 'timeout' and last_http is null from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='ev')), '5 tentativas feitas, ainda pendente');
update public.funder_webhook_events set next_attempt_at = now() - interval '1 second' where id = (select v::uuid from public.t_s where k='ev');
select public._fwh_due(100);
select public._fwh_result((select v::uuid from public.t_s where k='ev'), 'retry', 'http_502', 502);
select public.t_chk((select attempts = 6 and status = 'failed' and last_http = 502 from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='ev')), '6ª tentativa falha: failed definitivo');
select public.t_chk((public._fwh_result((select v::uuid from public.t_s where k='ev'), 'delivered', null, 200)->>'ignored')::boolean, 'resultado em evento já final é ignorado (idempotente)');
select public.t_chk((select consecutive_failures = 6 and active from public.funder_webhooks where funder_id = :'A'), '6 falhas seguidas, ainda ativo');
-- entrega com sucesso zera
insert into public.t_s select 'ev2', id::text from public.funder_webhook_events where status = 'pending' and funder_id = :'A' order by created_at, id limit 1;
select public._fwh_result((select v::uuid from public.t_s where k='ev2'), 'delivered', 'ignorado', 204);
select public.t_chk((select status = 'delivered' and delivered_at is not null and last_http = 204 and last_error is null from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='ev2')), 'delivered: grava HTTP e hora');
select public.t_chk((select consecutive_failures = 0 and last_success_at is not null and last_error is null from public.funder_webhooks where funder_id = :'A'), 'sucesso zera falhas consecutivas');
-- sanitização do erro
insert into public.t_s select 'ev3', id::text from public.funder_webhook_events where status = 'pending' and funder_id = :'A' order by created_at, id limit 1;
select public._fwh_result((select v::uuid from public.t_s where k='ev3'), 'failed', '{"erro":"<html>CORPO DA RESPOSTA com senha=123</html>"} ' || repeat('x', 100), 99999);
select public.t_chk((select status = 'failed' and last_error ~ '^[a-z0-9_]{1,40}$' and char_length(last_error) <= 40 and last_http is null from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='ev3')), 'erro sanitizado (código curto, sem corpo), HTTP fora de faixa descartado; failed = sem retentativa');
-- auto-desativação (10 falhas seguidas)
update public.funder_webhooks set consecutive_failures = 0 where funder_id = :'A';
insert into public.funder_webhook_events (webhook_id, funder_id, type, entity_id, next_attempt_at) select id, funder_id, 'operation.paid', '10000000-0000-0000-0000-000000000004', now() - interval '1 second' from public.funder_webhooks, generate_series(1, 12) where funder_id = :'A';
do $$ declare r jsonb; e jsonb; n int := 0; begin
  for e in select * from jsonb_array_elements(public._fwh_due(100)) loop
    n := n + 1; r := public._fwh_result((e->>'id')::uuid, 'retry', 'network', null);
    insert into public.t_s values ('r' || n, r::text);
    exit when (r->>'webhook_disabled')::boolean;
  end loop;
  insert into public.t_s values ('n_ate_desativar', n::text);
end $$;
select public.t_chk((select v::int = 10 from public.t_s where k='n_ate_desativar'), 'desativa exatamente na 10ª falha consecutiva');
select public.t_chk((select not active and disabled_reason = 'auto_failures' and disabled_at is not null and consecutive_failures >= 10 from public.funder_webhooks where funder_id = :'A'), 'webhook desativado por auto_failures');
select public.t_chk((select count(*) = 0 from public.funder_webhook_events where funder_id = :'A' and status = 'pending' and not is_test), 'pendentes passam a skipped ao desativar');
select public.t_chk(jsonb_array_length(public._fwh_due(100)) = 0, '_fwh_due ignora webhook inativo');
-- reativar zera
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk((public.partner_webhook_get()->'webhook'->>'disabled_reason') = 'auto_failures', 'get mostra o motivo da desativação');
select public.partner_webhook_save('https://novo.exemplo.com.br/h', array['operation.paid','operation.settled','debenture_series.subscription_paid'], true);
select public.t_chk((public.partner_webhook_get()->'webhook'->>'active')::boolean and (public.partner_webhook_get()->'webhook'->>'consecutive_failures')::int = 0 and public.partner_webhook_get()->'webhook'->'disabled_reason' = 'null'::jsonb, 'reativar zera contador e motivo');
-- 10) teste de envio e lista
insert into public.t_s select 'tst', public.partner_webhook_test_send()::text;
select public.t_chk((v::jsonb->>'ok')::boolean, 'test_send ok') from public.t_s where k='tst';
reset role;
select public.t_chk((select is_test and type = 'webhook.test' and status = 'pending' and payload->'data'->>'teste' = 'true' and payload->>'id' = id::text from public.funder_webhook_events where id = (select (v::jsonb->>'event_id')::uuid from public.t_s where k='tst')), 'evento de teste: payload pronto, pendente');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.partner_webhook_test_send(); select public.partner_webhook_test_send();
select public.t_chk(public.t_err('select public.partner_webhook_test_send()') = 'too_many_tests', '4º teste em 1 minuto: too_many_tests');
reset role;
-- teste com webhook inativo ainda despacha; falha única (sem retentativa)
update public.funder_webhooks set active = false where funder_id = :'A';
update public.funder_webhook_events set next_attempt_at = now() - interval '1 second' where is_test and status = 'pending';
select public.t_chk((select count(*) = 3 from jsonb_array_elements(public._fwh_due(100)) e where e->>'type' = 'webhook.test'), 'testes são despachados mesmo com webhook inativo');
insert into public.t_s select 'tid', id::text from public.funder_webhook_events where is_test order by created_at limit 1;
select public._fwh_result((select v::uuid from public.t_s where k='tid'), 'retry', 'timeout', null);
select public.t_chk((select status = 'failed' from public.funder_webhook_events where id = (select v::uuid from public.t_s where k='tid')), 'teste: 1 tentativa só (falha vira failed)');
update public.funder_webhooks set active = true, consecutive_failures = 0 where funder_id = :'A';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(jsonb_array_length(public.partner_webhook_events_list()) > 3, 'events_list devolve linhas');
select public.t_chk(public.partner_webhook_events_list()::text !~ 'payload|cedente|valor_bruto|whsec|https', 'events_list sem payload nem URL nem segredo');
select public.t_chk((select bool_and(k <@ array['id','type','is_test','status','attempts','created_at','delivered_at','next_attempt_at','last_http','last_error']) from (select array(select jsonb_object_keys(e)) k from jsonb_array_elements(public.partner_webhook_events_list()) e) z), 'events_list: só os campos previstos');
select public.t_chk((select (public.partner_webhook_events_list()->0->>'created_at') >= (public.partner_webhook_events_list()->1->>'created_at')), 'events_list: mais recente primeiro');
select public.t_chk(jsonb_array_length(public.partner_webhook_events_list(1)) = 1 and jsonb_array_length(public.partner_webhook_events_list(500)) <= 50 and jsonb_array_length(public.partner_webhook_events_list(null)) <= 50, 'events_list: limite 1..50');
reset role;
-- mais de 50 eventos: só 50
insert into public.funder_webhook_events (webhook_id, funder_id, type, entity_id, status) select id, funder_id, 'operation.paid', gen_random_uuid(), 'skipped' from public.funder_webhooks, generate_series(1, 70) where funder_id = :'A';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select public.t_chk(jsonb_array_length(public.partner_webhook_events_list()) = 50, 'events_list: no máximo 50');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c3';
select public.t_chk(public.partner_webhook_events_list()::text !~ '10000000-0000' and jsonb_array_length(public.partner_webhook_events_list()) <= 3, 'fundo B só vê os seus eventos');
reset role;
-- 11) retenção
update public.funder_webhook_events set created_at = now() - interval '31 days' where id in (select id from public.funder_webhook_events where funder_id = :'A' order by id limit 20);
select public.t_chk(public._fwh_purge() = 20, '_fwh_purge apaga os com mais de 30 dias');
update public.funder_webhook_events set created_at = now() - interval '29 days' where id in (select id from public.funder_webhook_events where funder_id = :'A' order by id limit 5);
select public.t_chk(public._fwh_purge() = 0, 'com 29 dias não apaga');
-- 12) lista de eventos é a única leitura; trigger não altera dados das tabelas de negócio
select case when ok then 'ok   ' else 'FALHOU' end || ' | ' || msg from public.t_r where msg <> 'informativo' order by n;
select 'TOTAL ' || count(*) filter (where msg <> 'informativo') || ' testes, ' || count(*) filter (where not ok and msg <> 'informativo') || ' falhas' from public.t_r;
