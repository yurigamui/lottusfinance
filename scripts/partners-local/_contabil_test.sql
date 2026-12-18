\set ON_ERROR_STOP off
create table public.t_r (n serial, ok boolean, msg text);
create function public.t_chk(c boolean, m text) returns void language plpgsql security definer as $$ begin insert into public.t_r (ok, msg) values (coalesce(c,false), m); end $$;
create function public.t_err(q text) returns text language plpgsql security invoker as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
grant execute on function public.t_chk(boolean,text), public.t_err(text) to public;
grant select on public.t_r to public; grant select on public.t_pre, public.t_list_pre to public;
create function public.t_uid(u text) returns void language sql as $$ select set_config('test.uid', u, false) $$;
grant execute on function public.t_uid(text) to public;
create function public.t_mk(p_hist text, p_date date default '2026-12-01') returns uuid language plpgsql security invoker as $$
declare v uuid; begin
  v := (public.partner_acct_entry_save(jsonb_build_object('date', p_date, 'history', p_hist, 'lines', jsonb_build_array(
    jsonb_build_object('account_id', '00000000-0000-0000-0000-00000000a002', 'debit', 100), jsonb_build_object('account_id', '00000000-0000-0000-0000-00000000a001', 'credit', 100)))) ->> 'id')::uuid;
  return v; end $$;
grant execute on function public.t_mk(text, date) to public;
\set f1 '''00000000-0000-0000-0000-0000000000f1'''
\set c1 '''00000000-0000-0000-0000-0000000000c1'''
\set c2 '''00000000-0000-0000-0000-0000000000c2'''
\set c3 '''00000000-0000-0000-0000-0000000000c3'''
-- 1) grants e atributos
select public.t_chk(not has_function_privilege('authenticated','public._acct_is_manual(text)','execute') and not has_function_privilege('authenticated','public._acct_entry_refusal(uuid,uuid,date)','execute')
  and not has_function_privilege('authenticated','public._acct_rule_catalog()','execute') and not has_function_privilege('authenticated','public._acct_closed_until(uuid)','execute')
  and has_function_privilege('service_role','public._acct_entry_refusal(uuid,uuid,date)','execute') and not has_function_privilege('anon','public._acct_origin(text)','execute'), 'internas _: só service_role');
select public.t_chk(has_function_privilege('authenticated','public.partner_acct_entry_update(jsonb)','execute') and has_function_privilege('authenticated','public.partner_acct_entries_delete(uuid[],boolean)','execute')
  and has_function_privilege('authenticated','public.partner_acct_entry_delete(uuid)','execute') and has_function_privilege('authenticated','public.partner_acct_rule_catalog()','execute')
  and not has_function_privilege('anon','public.partner_acct_entry_update(jsonb)','execute') and not has_function_privilege('anon','public.partner_acct_entries_delete(uuid[],boolean)','execute')
  and not has_function_privilege('anon','public.partner_acct_entry_delete(uuid)','execute') and not has_function_privilege('anon','public.partner_acct_rule_catalog()','execute'), 'RPCs: authenticated sim, anon não');
select public.t_chk((select bool_and(prosecdef and proconfig::text like '%search_path=%') from pg_proc where proname in ('partner_acct_entry_update','partner_acct_entries_delete','partner_acct_entry_delete','partner_acct_rule_catalog','_acct_entry_refusal','_acct_closed_until')), 'SECURITY DEFINER com search_path fixo');
select public.t_chk((select proconfig::text like '%search_path=%' from pg_proc where proname='_acct_is_manual'), 'helper imutável com search_path fixo');
-- 2) definição de manual
select public.t_chk(public._acct_is_manual(null) and public._acct_is_manual('manual:abc') and not public._acct_is_manual('bank:abc') and not public._acct_is_manual('op:1') and not public._acct_is_manual('xmanual:1') and not public._acct_is_manual('jur:1'), '_acct_is_manual: nulo e manual: sim; bank:, auto e quase-manual não');
select public.t_chk(public._acct_origin(null) = 'manual' and public._acct_origin('bank:1') = 'bank' and public._acct_origin('pay:1') = 'auto', '_acct_origin');
-- 3) nada muda sem regra: repete o cenário e compara com a linha de base de antes da migração
delete from public.acct_entries where source in (select src from public.t_pre);
select public.t_scen();
select public.t_chk((select count(*) from public.t_pre) = 4 and not exists (select 1 from public.t_pre p full join (select source src, sig, event_id ev, history from public.acct_entries where source in (select src from public.t_pre)) n using (src) where p.sig is distinct from n.sig or p.ev is distinct from n.ev or p.history is distinct from n.history),
  'sem regra: _acct_post idêntico ao de antes (op, jur, pay juros, pay resgate)');
-- 4) lista: contrato antigo intacto + chaves novas
set role authenticated; select public.t_uid(:c1);
select public.t_chk((select jsonb_agg(x - 'key' order by x->>'description') from public.t_list_pre, jsonb_array_elements(j) x) = (select jsonb_agg(x - 'key' - 'editable' - 'origin' - 'src' - 'ref' order by x->>'description') from jsonb_array_elements(public.partner_acct_entry_list()) x), 'lista: sem as chaves novas é idêntica à de antes');
select public.t_chk((select (x->>'editable')::boolean from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Manual antigo') is true
  and (select (x->>'editable')::boolean from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Conciliação') is false
  and (select bool_and(not (x->>'editable')::boolean) from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'src' in ('op','jur','pay')), 'lista: editable só nos manuais; bank e automáticos travados');
select public.t_chk((select x->>'origin' from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Conciliação') = 'bank'
  and (select x->>'origin' from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Operação paga') = 'auto'
  and (select x->>'ref' from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Operação paga') = '00000000-0000-0000-0000-0000000000b1'
  and (select x->>'kind' from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Conciliação') = 'Lançamento', 'lista: origin, ref e kind inalterado');
reset role;
-- 5) regras novas: juros e pg_juros (com fallback para pg_resgate)
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000f1', 'Evento teste juros', 'pagamento');
insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values ('00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-00000000a005', 'D', 100, 1), ('00000000-0000-0000-0000-0000000000a9', null, 'C', 100, 2);
insert into public.acct_rules values ('00000000-0000-0000-0000-0000000000f1', 'lottus', 'juros', '00000000-0000-0000-0000-0000000000a9');
delete from public.acct_entries where source in (select src from public.t_pre); select public.t_scen();
select public.t_chk((select event_id from public.acct_entries where source = 'jur:00000000-0000-0000-0000-0000000000d1') = '00000000-0000-0000-0000-0000000000a9', 'regra juros aplica ao lançamento jur:');
select public.t_chk((select event_id from public.acct_entries where source like 'op:%') is null and (select event_id from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000e1') is null, 'regra juros não afeta op: nem pagamento');
delete from public.acct_rules; insert into public.acct_rules values ('00000000-0000-0000-0000-0000000000f1', 'lottus', 'pg_resgate', '00000000-0000-0000-0000-0000000000a9');
delete from public.acct_entries where source in (select src from public.t_pre); select public.t_scen();
select public.t_chk((select count(*) from public.acct_entries where source like 'pay:%' and event_id = '00000000-0000-0000-0000-0000000000a9') = 2, 'sem pg_juros: pagamento de juros cai na pg_resgate (comportamento atual)');
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000f1', 'Evento pg_juros', 'pagamento');
insert into public.acct_event_lines (event_id, account_id, side, pct, pos) values ('00000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-00000000a004', 'D', 100, 1), ('00000000-0000-0000-0000-0000000000a8', null, 'C', 100, 2);
insert into public.acct_rules values ('00000000-0000-0000-0000-0000000000f1', 'lottus', 'pg_juros', '00000000-0000-0000-0000-0000000000a8');
delete from public.acct_entries where source in (select src from public.t_pre); select public.t_scen();
select public.t_chk((select event_id from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000e1') = '00000000-0000-0000-0000-0000000000a8'
  and (select event_id from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000e2') = '00000000-0000-0000-0000-0000000000a9', 'com pg_juros: juros usa pg_juros; resgate comum segue na pg_resgate');
delete from public.acct_rules; delete from public.acct_entries where source in (select src from public.t_pre); select public.t_scen();
-- 6) catálogo: coerência com o motor
select public.t_chk((select count(*) from jsonb_array_elements(public._acct_rule_catalog())) = 20 and (select count(distinct x->>'key') from jsonb_array_elements(public._acct_rule_catalog()) x) = 20, 'catálogo: 20 tipos, chaves únicas');
select public.t_chk((select count(*) from jsonb_array_elements(public._acct_rule_catalog()) x where (x->>'emitted')::boolean) = 14 and not exists (select 1 from jsonb_array_elements(public._acct_rule_catalog()) x where not (x->>'emitted')::boolean and (x->>'pending') is null), 'catálogo: 14 emitidos; os 6 não emitidos trazem a pergunta (pending)');
select public.t_chk(not exists (select k from (select (regexp_matches(substring(prosrc from 'v_key := case v_pref(.*?)else null end;'), 'then ''([a-z_]+)''', 'g'))[1] k from pg_proc where proname = '_acct_post' and pronargs = 7) q
   where k not in (select x->>'key' from jsonb_array_elements(public._acct_rule_catalog()) x where (x->>'emitted')::boolean)), 'toda chave que _acct_post usa está no catálogo como emitida');
select public.t_chk((select count(*) from (select (regexp_matches(substring(prosrc from 'v_key := case v_pref(.*?)else null end;'), 'then ''([a-z_]+)''', 'g'))[1] k from pg_proc where proname = '_acct_post' and pronargs = 7) q) = 8, '_acct_post mapeia 8 prefixos (7 antigos + jur)');
select public.t_chk((select bool_and(x->>'key' in ('pg_comissao_integralizacao','pg_comissao_operacao','pg_resgate','pg_escrituracao','pg_avulso','pg_juros')) from jsonb_array_elements(public._acct_rule_catalog()) x where x->>'key' like 'pg\_%'), 'catálogo: pg_* = tipos de fund_payments + pg_juros');
-- 7) anônimo e sem permissão
set role anon;
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete(array[gen_random_uuid()])$q$) like 'permission denied%', 'anon: lote negado');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_update('{}'::jsonb)$q$) like 'permission denied%', 'anon: update negado');
select public.t_chk(public.t_err($q$select public.partner_acct_rule_catalog()$q$) like 'permission denied%', 'anon: catálogo negado');
reset role; set role authenticated;
select public.t_uid(:c2);
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete(array[gen_random_uuid()])$q$) = 'cannot_sign', 'sem can_sign: lote recusado');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_update('{}'::jsonb)$q$) = 'cannot_sign', 'sem can_sign: update recusado');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_delete(gen_random_uuid())$q$) = 'cannot_sign', 'sem can_sign: delete recusado');
select public.t_chk((select jsonb_array_length(public.partner_acct_rule_catalog())) = 20, 'membro sem can_sign lê o catálogo');
select public.t_uid('00000000-0000-0000-0000-0000000000ff');
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete(array[gen_random_uuid()])$q$) = 'forbidden', 'sem vínculo: forbidden');
-- 8) edição
select public.t_uid(:c1);
create temp table k (n text primary key, id uuid);
insert into k select 'm1', public.t_mk('Manual um'); insert into k select 'm2', public.t_mk('Manual dois'); insert into k select 'm3', public.t_mk('Manual três');
insert into k select 'bank', '00000000-0000-0000-0000-000000000a12'; insert into k select 'op', id from public.acct_entries where source like 'op:%'; insert into k select 'legacy', '00000000-0000-0000-0000-000000000a11';
reset role;
insert into public.acct_entries (id, funder_id, entry_date, history, source) values ('00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-0000000000f2', '2026-12-01', 'Do fundo B', 'manual:b');
insert into public.acct_lines (entry_id, account_id, debit, credit) values ('00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-00000000b001', 7, 0), ('00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-00000000b001', 0, 7);
set role authenticated; select public.t_uid(:c1);
grant select on k to public;
select public.partner_acct_entry_update(jsonb_build_object('id', (select id from k where n='m1'), 'date', '2026-11-20', 'history', '  Manual um editado  '));
select public.t_chk(true
  and (select entry_date::text || '|' || history from public.acct_entries where id = (select id from k where n='m1')) = '2026-11-20|Manual um editado', 'update: data e histórico (com trim)');
select public.t_chk((select count(*) from public.acct_lines where entry_id = (select id from k where n='m1')) = 2 and (select sum(debit) from public.acct_lines where entry_id = (select id from k where n='m1')) = 100, 'update sem lines: linhas intactas');
select public.partner_acct_entry_update(jsonb_build_object('id', (select id from k where n='m1'), 'lines', jsonb_build_array(
  jsonb_build_object('account_id','00000000-0000-0000-0000-00000000a005','debit', 250.55), jsonb_build_object('account_id','00000000-0000-0000-0000-00000000a001','credit', 200.55), jsonb_build_object('account_id','00000000-0000-0000-0000-00000000a002','credit', 50))));
select public.t_chk((select sum(debit) = 250.55 and sum(credit) = 250.55 and count(*) = 3 from public.acct_lines where entry_id = (select id from k where n='m1'))
  and (select sig is not null from public.acct_entries where id = (select id from k where n='m1')), 'update com lines: troca valor e contas (partida dobrada fecha) e recalcula sig');
select public.t_chk((select details->'before'->>'total' = '100' and details->'after'->>'total' = '250.55' and (details->'after'->>'lines_changed')::boolean from public.funder_changes where action = 'acct_entry_updated' order by id desc limit 1), 'auditoria do update (antes/depois)');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100},{"account_id":"00000000-0000-0000-0000-00000000a001","credit":99}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'unbalanced', 'update: desbalanceado');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100},{"account_id":"00000000-0000-0000-0000-00000000a004","credit":100}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_account', 'update: conta inativa');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100},{"account_id":"00000000-0000-0000-0000-00000000a003","credit":100}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_account', 'update: conta sintética');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100},{"account_id":"00000000-0000-0000-0000-00000000b001","credit":100}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_account', 'update: conta de outro fundo');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100,"credit":100},{"account_id":"00000000-0000-0000-0000-00000000a001","credit":0}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: linha com débito e crédito');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":100}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: uma linha só');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":-5},{"account_id":"00000000-0000-0000-0000-00000000a001","credit":-5}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: valor negativo');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"x","debit":1},{"account_id":"y","credit":1}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: account_id inválido');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","lines":[{"account_id":"00000000-0000-0000-0000-00000000a002","debit":"abc"},{"account_id":"00000000-0000-0000-0000-00000000a001","credit":1}]}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: valor não numérico');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","date":"2999-01-01"}'::jsonb)$q$, (select id from k where n='m1'))) = 'future_date', 'update: data futura');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","date":"31/02/2026"}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: data inválida');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","history":"   "}'::jsonb)$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: histórico vazio');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update(jsonb_build_object('id','%s','history', repeat('x', 201)))$q$, (select id from k where n='m1'))) = 'invalid_input', 'update: histórico > 200');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_update('{"id":"nao-e-uuid"}'::jsonb)$q$) = 'invalid_input' and public.t_err($q$select public.partner_acct_entry_update('[]'::jsonb)$q$) = 'invalid_input' and public.t_err($q$select public.partner_acct_entry_update(null)$q$) = 'invalid_input', 'update: id/payload inválido');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","history":"x"}'::jsonb)$q$, (select id from k where n='bank'))) = 'entry_locked', 'update: bank: travado');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","history":"x"}'::jsonb)$q$, (select id from k where n='op'))) = 'entry_locked', 'update: automático travado');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_update('{"id":"00000000-0000-0000-0000-000000000b11","history":"x"}'::jsonb)$q$) = 'not_found', 'update: lançamento de outro fundo = not_found');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_update('{"id":"00000000-0000-0000-0000-0000000000aa","history":"x"}'::jsonb)$q$) = 'not_found', 'update: inexistente = not_found');
select public.t_chk(public.partner_acct_entry_update(jsonb_build_object('id', (select id from k where n='legacy'), 'history', 'Manual antigo editado'))->>'ok' = 'true', 'update: manual legado (source manual:legacy, sem sig)');
-- 9) exclusão em lote
select public.t_chk((select count(*) from public.funder_changes where action = 'acct_entries_deleted') = 0, 'antes: nenhuma auditoria de exclusão');
create temp table r1 as select public.partner_acct_entries_delete(array[(select id from k where n='m2'), (select id from k where n='m3'), (select id from k where n='m2'), (select id from k where n='bank'), (select id from k where n='op'),
  '00000000-0000-0000-0000-0000000000aa'::uuid, '00000000-0000-0000-0000-000000000b11'::uuid]) j;
grant select on r1 to public;
select public.t_chk((select (j->>'deleted')::int from r1) = 2 and (select jsonb_array_length(j->'refused') from r1) = 4, 'lote: apagou 2 manuais (duplicado conta uma vez), recusou 4');
select public.t_chk((select jsonb_object_agg(x->>'reason', 1) from r1, jsonb_array_elements(j->'refused') x) = '{"entry_locked":1,"not_found":1}'::jsonb
  and (select count(*) from r1, jsonb_array_elements(j->'refused') x where x->>'reason' = 'entry_locked') = 2 and (select count(*) from r1, jsonb_array_elements(j->'refused') x where x->>'reason' = 'not_found') = 2, 'lote: motivos (bank/op = entry_locked; inexistente e de outro fundo = not_found)');
select public.t_chk(not exists (select 1 from public.acct_entries where id in (select id from k where n in ('m2','m3'))) and exists (select 1 from public.acct_entries where id in (select id from k where n in ('bank','op'))) and exists (select 1 from public.acct_entries where id = '00000000-0000-0000-0000-000000000b11'), 'lote: só os manuais do fundo sumiram; bank, op e o do outro fundo ficam');
select public.t_chk((select count(*) from public.acct_lines l where not exists (select 1 from public.acct_entries e where e.id = l.entry_id)) = 0, 'lote: sem linhas órfãs');
select public.t_chk((select details->>'count' = '2' and details->>'refused' = '4' and jsonb_array_length(details->'entries') = 2 and details->'entries'->0->'lines'->0 ? 'account_id' from public.funder_changes where action = 'acct_entries_deleted'), 'lote: auditoria com as linhas apagadas');
-- strict: tudo ou nada
select public.t_chk(public.t_err(format($q$select public.partner_acct_entries_delete(array['%s'::uuid,'%s'::uuid], true)$q$, (select id from k where n='m1'), (select id from k where n='bank'))) = 'batch_refused' and exists (select 1 from public.acct_entries where id = (select id from k where n='m1')), 'lote strict: recusa tudo e não apaga o manual');
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete('{}'::uuid[])$q$) = 'empty_ids' and public.t_err($q$select public.partner_acct_entries_delete(null)$q$) = 'empty_ids', 'lote: vazio/nulo = empty_ids');
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete(array(select gen_random_uuid() from generate_series(1, 201)))$q$) = 'too_many_ids', 'lote: 201 ids = too_many_ids');
select public.t_chk(public.t_err($q$select public.partner_acct_entries_delete(array[gen_random_uuid(), null]::uuid[])$q$) = 'invalid_input', 'lote: id nulo = invalid_input');
select public.t_chk((public.partner_acct_entries_delete(array[gen_random_uuid()])->>'deleted') = '0', 'lote só com recusados: deleted 0, sem erro');
select public.t_chk((select count(*) from public.funder_changes where action = 'acct_entries_deleted') = 1, 'lote sem apagados não gera auditoria');
-- exclusão de 1
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_delete('%s')$q$, (select id from k where n='bank'))) = 'entry_locked', 'delete 1: bank: = entry_locked');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_delete('%s')$q$, (select id from k where n='op'))) = 'entry_locked', 'delete 1: automático = entry_locked');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_delete('00000000-0000-0000-0000-000000000b11')$q$) = 'not_found', 'delete 1: outro fundo = not_found');
select public.t_chk(public.t_err($q$select public.partner_acct_entry_delete(null)$q$) = 'invalid_input', 'delete 1: nulo');
select public.partner_acct_entry_delete((select id from k where n='legacy'));
select public.t_chk(not exists (select 1 from public.acct_entries where id = (select id from k where n='legacy')), 'delete 1: manual legado apagado');
-- outro fundo não consegue mexer nos do fundo A
select public.t_uid(:c3);
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","history":"invasão"}'::jsonb)$q$, (select id from k where n='m1'))) = 'not_found', 'isolamento: update do fundo B no lançamento do A = not_found');
select public.t_chk((public.partner_acct_entries_delete(array[(select id from k where n='m1')])->'refused'->0->>'reason') = 'not_found' and exists (select 1 from public.acct_entries where id = (select id from k where n='m1')), 'isolamento: lote do fundo B não apaga do A');
select public.t_uid(:c1);
-- 10) período fechado (coluna opcional)
reset role;
alter table public.funders add column acct_closed_until date;
update public.funders set acct_closed_until = '2026-11-30' where id = :f1;
set role authenticated; select public.t_uid(:c1);
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","history":"x"}'::jsonb)$q$, (select id from k where n='m1'))) = 'period_closed', 'período fechado: edição recusada (lançamento de 20/11)');
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_delete('%s')$q$, (select id from k where n='m1'))) = 'period_closed', 'período fechado: exclusão recusada');
select public.t_chk((public.partner_acct_entries_delete(array[(select id from k where n='m1')])->'refused'->0->>'reason') = 'period_closed', 'período fechado: lote devolve period_closed');
select public.t_chk((select (x->>'editable')::boolean from jsonb_array_elements(public.partner_acct_entry_list()) x where x->>'description' = 'Manual um editado') is false, 'período fechado: editable = false na lista');
reset role; update public.acct_entries set entry_date = '2026-12-05' where id = (select id from k where n='m1'); set role authenticated; select public.t_uid(:c1);
select public.t_chk(public.t_err(format($q$select public.partner_acct_entry_update('{"id":"%s","date":"2026-11-15"}'::jsonb)$q$, (select id from k where n='m1'))) = 'period_closed', 'período fechado: não dá para mover um lançamento aberto para dentro do período fechado');
select public.t_chk(public.partner_acct_entry_update(format('{"id":"%s","date":"2026-12-06"}', (select id from k where n='m1'))::jsonb)->>'ok' = 'true', 'período aberto: edição passa');
reset role; update public.funders set acct_closed_until = null where id = :f1; set role authenticated; select public.t_uid(:c1);
-- 11) lote de 200 (tempo)
reset role;
insert into public.acct_entries (funder_id, entry_date, history, source) select '00000000-0000-0000-0000-0000000000f1', '2026-12-01', 'Lote ' || g, 'manual:lote' || g from generate_series(1, 200) g;
insert into public.acct_lines (entry_id, account_id, debit, credit) select e.id, '00000000-0000-0000-0000-00000000a002'::uuid, 10, 0 from public.acct_entries e where e.source like 'manual:lote%'
  union all select e.id, '00000000-0000-0000-0000-00000000a001'::uuid, 0, 10 from public.acct_entries e where e.source like 'manual:lote%';
set role authenticated; select public.t_uid(:c1);
create temp table tm as select clock_timestamp() t0;
create temp table r2 as select public.partner_acct_entries_delete(array(select id from public.acct_entries where source like 'manual:lote%')) j;
select public.t_chk((select (j->>'deleted')::int from r2) = 200 and (select jsonb_array_length(j->'refused') from r2) = 0, 'lote de 200: apagou 200');
select 'informativo | lote de 200 apagado em ' || round(extract(epoch from clock_timestamp() - (select t0 from tm)) * 1000) || ' ms' ;
reset role;
-- relatório
select case when ok then 'ok   ' else 'FALHOU' end || ' | ' || msg from public.t_r order by n;
select 'TOTAL ' || count(*) || ' testes, ' || count(*) filter (where not ok) || ' falhas' from public.t_r;
