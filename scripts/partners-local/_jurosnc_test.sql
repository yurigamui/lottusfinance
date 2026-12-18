\set F '00000000-0000-0000-0000-00000000000f'
\set N '00000000-0000-0000-0000-0000000000a8'
select sum(discount) as totdesc from public.operation_items where operation_id = :'N' \gset
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'jnc:%') = 0, 'sem regra de juros: nada lançado pela C5');
insert into public.acct_rules values (:'F', 'lottus', 'apropriacao_operacao', '00000000-0000-0000-0000-0000000000ee');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:' || :'N' || '%') = 2, 'só C4: a nota é apropriada linearmente (out e nov)');
insert into public.acct_rules values (:'F', 'lottus', 'juros_nota_comercial', '00000000-0000-0000-0000-0000000000ee');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:' || :'N' || '%') = 0, 'com a regra de juros: C4 deixa de apropriar a nota (sem duplicar)');
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:00000000-0000-0000-0000-0000000000a9%') = 2, 'C4 segue valendo para as demais operações');
select public.t_chk((select count(*) from public.acct_entries where source like 'jnc:' || :'N' || '%') = 2, 'hoje 18/12: outubro e novembro; dezembro só quando terminar');
select public.t_chk((select entry_date from public.acct_entries where source = 'jnc:' || :'N' || ':202610') = date '2026-10-31', 'lançada no último dia do mês');
-- juros de outubro (16 dias) calculado de forma independente: soma de pv0 * (1,02^(16/30) - 1)
select round(sum((i.amount - i.discount) * (power(1.02, 16 / 30.0) - 1)), 2) as jout from public.operation_items i where operation_id = :'N' \gset
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'jnc:' || :'N' || ':202610') = :jout, 'outubro = juros efetivos de 16 dias (' || :'jout' || ')');
create or replace function public._today_br() returns date language sql as $$ select date '2027-02-01' $$;
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source like 'jnc:' || :'N' || ':%') = :totdesc, 'a soma fecha EXATAMENTE no total de descontos (' || :'totdesc' || ')');
select public.t_chk((select count(*) from public.acct_entries where source like 'jnc:' || :'N' || ':%') = 4, 'out, nov, dez e jan (vencimentos até 13/01)');
select count(*) as antes from public.acct_entries \gset
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries) = :antes, 'idempotente');
select public.t_chk(position('Juros de nota comercial e CCB' in (public._acct_rule_catalog())::text) > 0, 'catálogo atualizado');
