\set ON_ERROR_STOP 0
insert into public.funder_members values ('aaaaaaaa-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000001');
insert into public.debenture_series values ('d0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','open',1000),('d0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','open',100);
insert into public.operations values
 ('a0000000-0000-0000-0000-000000000001','11111111-0000-0000-0000-000000000001','paid',500,'d0000000-0000-0000-0000-000000000001'),
 ('a0000000-0000-0000-0000-000000000002','11111111-0000-0000-0000-000000000001','settled',500,'d0000000-0000-0000-0000-000000000001'),
 ('a0000000-0000-0000-0000-000000000003','11111111-0000-0000-0000-000000000001','rejected',900,null),
 ('a0000000-0000-0000-0000-000000000004','11111111-0000-0000-0000-000000000001','paid',500,null),
 ('a0000000-0000-0000-0000-000000000005','99999999-0000-0000-0000-000000000009','paid',5,null);
create temp table r(n text, ok boolean);
create function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
-- antes da migração: paga é recusada
insert into r select 'antes: paga recusada (invalid_status)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002')$$) = 'invalid_status';
\i /home/user/lottusfinance/supabase/migrations/20261219200000_partners_lastro_troca_livre.sql
insert into r select 'paga troca de série (cabe: 100 livre? não: 500>100 => series_full)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000002')$$) = 'series_full';
insert into r select 'paga troca para série com folga', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-000000000001')$$) = 'ok';
insert into r select 'liquidada troca para série sem folga (não ocupa a série)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000002')$$) = 'ok';
insert into r select 'liquidada: série gravada', (select series_id from public.operations where id='a0000000-0000-0000-0000-000000000002') = 'd0000000-0000-0000-0000-000000000002';
insert into r select 'recusada com 900 troca (não ocupa)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000003','d0000000-0000-0000-0000-000000000002')$$) = 'ok';
insert into r select 'paga limpa o lastro (null)', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004',null)$$) = 'ok';
insert into r select 'paga: lastro limpo', (select series_id from public.operations where id='a0000000-0000-0000-0000-000000000004') is null;
insert into r select 'operação de outro fundo = not_found', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000005','d0000000-0000-0000-0000-000000000001')$$) = 'not_found';
insert into r select 'série inexistente = not_found', pg_temp.try($$select public.partner_set_operation_series('a0000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-0000000000ff')$$) = 'not_found';
insert into r select 'auditoria guarda série anterior e situação', exists (select 1 from public.funder_changes where details ? 'previous_series_id' and details->>'status' = 'paid');
insert into r select 'ACL preservada (authenticated sim, anon não)', has_function_privilege('authenticated','public.partner_set_operation_series(uuid,uuid)','execute') and not has_function_privilege('anon','public.partner_set_operation_series(uuid,uuid)','execute');
select (case when ok then 'ok   ' else 'FALHA' end)||' '||n from r;
select 'falhas: '||count(*) filter (where not ok)||' de '||count(*) from r;
