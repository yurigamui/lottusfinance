set client_min_messages = notice;
\set F '00000000-0000-0000-0000-00000000000f'
select public._acct_sync(:'F') is not null;
select public.t_chk((select entry_date from public.acct_entries where source = 'escr:00000000-0000-0000-0000-0000000000a1') = date '2025-03-25', 'escrituração datada na data da operação (25/03/2025), não na aprovação');
select public.t_chk((select entry_date from public.acct_entries where source = 'comop:00000000-0000-0000-0000-0000000000a1') = date '2025-03-25', 'comissão da operação na data da operação');
select public.t_chk((select entry_date from public.acct_entries where source = 'escr:00000000-0000-0000-0000-0000000000a2') = date '2025-06-10', 'sem start_date: usa a data do pagamento da operação (paid_at)');
select public.t_chk((select entry_date from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000d1') = date '2025-03-25', 'pagamento de escrituração datado na data da operação');
select public.t_chk((select entry_date from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000d2') = date '2025-03-25', 'pagamento de comissão da operação datado na data da operação');
select public.t_chk((select entry_date from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000d3') = date '2026-12-14', 'pagamento avulso continua na data do pagamento');
select public.t_chk((select entry_date from public.acct_entries where source = 'pay:00000000-0000-0000-0000-0000000000d4') = date '2026-12-16', 'comissão de integralização continua na data do pagamento');
select public.t_chk((select count(*) from public.acct_entries where source like '%a3') = 0, 'operação anterior ao início da contabilidade (2024 < 2025-01-01): não lança');
select public.t_chk((select count(*) from public.acct_entries) = 7, 'total de lançamentos = 7 (nenhum duplicado)');
select public._acct_sync(:'F') is not null;
select public.t_chk((select count(*) from public.acct_entries) = 7, 'idempotente: reexecutar não duplica');
select public.t_chk(has_function_privilege('service_role','public._acct_sync(uuid)','execute') and not has_function_privilege('authenticated','public._acct_sync(uuid)','execute') and not has_function_privilege('anon','public._acct_sync(uuid)','execute'), 'ACL do _acct_sync inalterada');
