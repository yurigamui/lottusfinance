\set F '00000000-0000-0000-0000-00000000000f'
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%') = 0, 'sem regra: nenhuma apropriação (opt-in)');
insert into public.acct_rules values (:'F', 'lottus', 'apropriacao_operacao', '00000000-0000-0000-0000-0000000000ee');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%') = 2, 'hoje 18/12: outubro e novembro; dezembro só quando terminar');
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'apr:00000000-0000-0000-0000-0000000000a9:202610') = 96, 'outubro: 16 dias apropriados = 96,00');
select public.t_chk((select entry_date from public.acct_entries where source = 'apr:00000000-0000-0000-0000-0000000000a9:202610') = date '2026-10-31', 'lançada no último dia do mês (31/10)');
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'apr:00000000-0000-0000-0000-0000000000a9:202611') = 148, 'novembro: acumulado 244 − 96 = 148,00');
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%' and event_id = '00000000-0000-0000-0000-0000000000ee') = 2, 'usa o evento da regra');
select count(*) as antes from public.acct_entries \gset
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries) = :antes, 'idempotente');
create or replace function public._today_br() returns date language sql as $$ select date '2027-01-05' $$;
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%') = 3, 'em 05/01/2027: entra dezembro (31/12)');
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'apr:00000000-0000-0000-0000-0000000000a9:202612') = 56, 'dezembro: 300 − 244 = 56,00');
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source like 'apr:00000000-0000-0000-0000-0000000000a9:%') = 300, 'a soma fecha EXATAMENTE no rendimento total (300,00)');
select public.t_chk(not exists (select 1 from public.acct_entries where source like 'apr:%' and source !~ '-0000000000a9:'), 'só a operação com itens e rendimento é apropriada');
update public.operations set status = 'approved', paid_at = null where id = '00000000-0000-0000-0000-0000000000a9';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%') = 0, 'operação estornada: as apropriações saem junto');
update public.funders set acct_start = '2026-12-01';
update public.operations set status = 'paid', paid_at = '2026-10-15 15:00+00' where id = '00000000-0000-0000-0000-0000000000a9';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source like 'apr:%') = 1, 'meses antes do início contábil não são lançados');
select public.t_chk(position('Receita de direitos creditórios, proporcional' in (public._acct_rule_catalog())::text) > 0, 'catálogo atualizado');
