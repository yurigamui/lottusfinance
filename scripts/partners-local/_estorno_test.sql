set t.hoje = '2026-12-18';
select public._acct_sync('00000000-0000-0000-0000-00000000000f');
select public.t_chk((select count(*) from public.acct_entries where source like 'op:%')=2, 'antes: 2 lançamentos op');
select public.t_chk((select count(*) from public.acct_op_reversals)=0, 'antes: nenhuma foto');
select public.partner_operation_undo_payment('00000000-0000-0000-0000-0000000000a1');
select public.t_chk(not exists(select 1 from public.acct_entries where source='op:00000000-0000-0000-0000-0000000000a1'), 'op: da operação estornada saiu');
select public.t_chk((select count(*) from public.acct_entries where source like 'oporig:%')=1 and (select entry_date from public.acct_entries where source like 'oporig:%')='2026-12-10', 'original mantido na data original (10/12)');
select public.t_chk((select entry_date from public.acct_entries where source like 'oprev:%')='2026-12-18', 'reversão na data do estorno (18/12)');
select public.t_chk((select history from public.acct_entries where source like 'oprev:%')='Estorno do pagamento · Cedente X', 'histórico da reversão');
select public.t_chk((select sum(debit)-sum(credit) from public.acct_lines l join public.acct_entries e on e.id=l.entry_id where e.source ~ '^op(orig|rev):')=0, 'original + reversão zeram o saldo');
select public.t_chk((select count(*) from public.acct_lines l join public.acct_entries e on e.id=l.entry_id where e.source like 'oprev:%' and l.account_id='00000000-0000-0000-0000-0000000000d1' and l.credit=1000)=1, 'reversão credita a conta debitada no original');
select public.t_chk((select count(*) from public.acct_entries where source='op:00000000-0000-0000-0000-0000000000a2')=1, 'outra operação intacta');
-- sincronizar de novo não duplica nem apaga
select public._acct_sync('00000000-0000-0000-0000-00000000000f');
select public.t_chk((select count(*) from public.acct_entries where source ~ '^op(orig|rev):')=2, 'sync repetido mantém os 2 lançamentos');
-- paga de novo em outra data, estorna de novo em outra data
update public.operations set status='paid', paid_at='2026-12-12 12:00+00' where id='00000000-0000-0000-0000-0000000000a1';
select public._acct_sync('00000000-0000-0000-0000-00000000000f');
select public.t_chk(exists(select 1 from public.acct_entries where source='op:00000000-0000-0000-0000-0000000000a1' and entry_date='2026-12-12'), 'novo pagamento gera op: novo (12/12)');
set t.hoje = '2026-12-20';
select public.partner_operation_undo_payment('00000000-0000-0000-0000-0000000000a1');
select public.t_chk((select count(*) from public.acct_entries where source ~ '^op(orig|rev):')=4, 'segundo estorno: 4 lançamentos (2 originais + 2 reversões)');
select public.t_chk((select sum(debit)-sum(credit) from public.acct_lines l join public.acct_entries e on e.id=l.entry_id where e.source ~ '^op(orig|rev):')=0, 'saldo zero após 2 estornos');
-- estorno sem lançamento prévio (sem evento): não cria foto
delete from public.acct_entries where source='op:00000000-0000-0000-0000-0000000000a2';
select public.partner_operation_undo_payment('00000000-0000-0000-0000-0000000000a2');
select public.t_chk((select count(*) from public.acct_op_reversals where operation_id='00000000-0000-0000-0000-0000000000a2')=0, 'sem lançamento prévio, sem foto');
-- período anterior ao início contábil não é lançado
update public.funders set acct_start='2026-12-19';
select public._acct_sync('00000000-0000-0000-0000-00000000000f');
select public.t_chk((select count(*) from public.acct_entries where source ~ '^op(orig|rev):')=0, 'antes do início contábil: nada lançado');
-- segurança
select public.t_chk(not exists(select 1 from information_schema.role_table_grants where table_name='acct_op_reversals' and grantee in ('anon','authenticated','PUBLIC')), 'tabela sem grants');
select public.t_chk((select relrowsecurity from pg_class where relname='acct_op_reversals'), 'RLS ligado');
select public.t_chk(not has_function_privilege('authenticated','public._acct_sync(uuid)','execute'), '_acct_sync não executável por authenticated');
select public.t_chk(has_function_privilege('authenticated','public.partner_operation_undo_payment(uuid)','execute') and not has_function_privilege('anon','public.partner_operation_undo_payment(uuid)','execute'), 'ACL do estorno preservada');
