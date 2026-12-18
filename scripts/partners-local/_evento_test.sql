set client_min_messages = notice;
\set F '00000000-0000-0000-0000-00000000000f'
-- estado antes: 7 lançamentos criados pelo comportamento ANTIGO (contas padrão, sem evento)
select public.t_chk((select count(*) from public.acct_entries) = 7, 'ponto de partida: 7 lançamentos antigos sem evento');
-- 1) sem regra nenhuma: nada novo; os antigos permanecem; sync informa o que falta
select public.t_chk((select count(*) from public.acct_entries) = 7 and (select count(*) from public.acct_entries where event_id is null) = 7, 'antigos sem evento são MANTIDOS (histórico não é apagado)');
delete from public.acct_entries;
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'escr:%' or source like 'comop:%') = 0, 'sem evento: custo de escrituração e comissão da operação NÃO são lançados');
select public.t_chk((select count(*) from public.acct_entries where source like 'pay:%') = 0, 'sem evento: NENHUM pagamento lança (operação, comissão, avulso sem evento)');
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"pg_avulso"}]'::jsonb, 'avulso sem evento também é informado (pg_avulso)');
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"escrituracao","label":"Custo de escrituração"}]'::jsonb, 'sync informa "escrituracao" com o rótulo do catálogo');
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"comissao_operacao"}]'::jsonb and (public._acct_sync(:'F') -> 'missing') @> '[{"key":"pg_escrituracao"}]'::jsonb, 'informa também comissão da operação e pagamento de escrituração');
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"pg_comissao_operacao","label":"pg_comissao_operacao"}]'::jsonb, 'tipo fora do catálogo: usa a chave como rótulo');
-- 2) parametrizar o evento da escrituração: passa a lançar e some do "missing"
insert into public.acct_rules values (:'F', 'lottus', 'escrituracao', '00000000-0000-0000-0000-0000000000ee');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'escr:%') = 2 and (select count(*) from public.acct_entries where source like 'escr:%' and event_id = '00000000-0000-0000-0000-0000000000ee') = 2, 'com a regra: 2 lançamentos de escrituração, com o evento');
select public.t_chk(not ((public._acct_sync(:'F') -> 'missing') @> '[{"key":"escrituracao"}]'::jsonb), 'escrituracao sai do "missing"');
select public.t_chk((select count(*) from public.acct_entries where source like 'comop:%') = 0, 'comissão da operação continua sem lançar (sem regra)');
select public.t_chk((select entry_date from public.acct_entries where source = 'escr:00000000-0000-0000-0000-0000000000a1') = date '2025-03-25', 'a data da operação continua valendo (25/03/2025)');
-- 3) evento escolhido no próprio pagamento dispensa a regra
update public.fund_payments set event_id = '00000000-0000-0000-0000-0000000000ee' where id = '00000000-0000-0000-0000-0000000000d1';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000d1') = 1, 'pagamento com evento escolhido na hora lança sem regra');
-- 4) idempotência
select count(*) as antes from public.acct_entries \gset
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries) = :antes, 'idempotente: reexecutar não duplica');
-- 5) _acct_post fora do _acct_sync (sem tabela temporária): sem evento, retorna sem erro e sem lançar
select public._acct_post(:'F', date '2026-12-01', 'teste', 'op:00000000-0000-0000-0000-0000000000ff', '[{"a":"00000000-0000-0000-0000-0000000000e1","s":10},{"a":"00000000-0000-0000-0000-0000000000e2","s":-10}]'::jsonb);
select public.t_chk((select count(*) from public.acct_entries where source = 'op:00000000-0000-0000-0000-0000000000ff') = 0, '_acct_post fora do sync sem evento: não lança e não dá erro');
-- 6) ACL
select public.t_chk(not has_function_privilege('anon','public._acct_sync(uuid)','execute') and not has_function_privilege('authenticated','public._acct_sync(uuid)','execute') and has_function_privilege('service_role','public._acct_sync(uuid)','execute'), 'ACL do _acct_sync inalterada');
