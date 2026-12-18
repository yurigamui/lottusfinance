\set O '00000000-0000-0000-0000-0000000000a1'
create function public.t_err(sql text) returns text language plpgsql as $$ begin execute sql; return 'sem erro'; exception when others then return sqlerrm; end $$;
select public.t_chk(public.t_err($$select public.partner_op_amend('00000000-0000-0000-0000-0000000000a1','{"removes":["00000000-0000-0000-0000-0000000000b3"]}')$$) = 'installment_paid', 'parcela com cobrança paga não pode ser excluída');
select public.t_chk(public.t_err($$select public.partner_op_amend('00000000-0000-0000-0000-0000000000a1','{"removes":["00000000-0000-0000-0000-0000000000b9"]}')$$) = 'not_found', 'parcela de outra operação: não encontrada');
insert into public.receivable_partials (installment_id) values ('00000000-0000-0000-0000-0000000000b1');
select public.t_chk(public.t_err($$select public.partner_op_amend('00000000-0000-0000-0000-0000000000a1','{"removes":["00000000-0000-0000-0000-0000000000b1"]}')$$) = 'installment_paid', 'parcela com recebimento parcial não pode ser excluída');
select public.t_chk((select count(*) from public.operation_items where operation_id = :'O') = 4, 'recusas não removem nada');
select public.t_chk((public.partner_op_amend(:'O','{"removes":["00000000-0000-0000-0000-0000000000b2"]}')) ->> 'reissue' = '1', 'excluir parcela com boleto registrado: conta 1 para cancelar no banco');
select public.t_chk((select count(*) from public.operation_items where operation_id = :'O') = 3 and not exists (select 1 from public.operation_items where installment_id = '00000000-0000-0000-0000-0000000000b2'), 'parcela saiu da operação');
select public.t_chk((select status from public.receivable_charges where installment_id = '00000000-0000-0000-0000-0000000000b2') = 'cancelled', 'cobrança em aberto cancelada');
select public.t_chk((select status from public.receivable_charges where installment_id = '00000000-0000-0000-0000-0000000000b3') = 'paid', 'cobrança paga de outra parcela intacta');
select public.t_chk((public.partner_op_amend(:'O','{"removes":["00000000-0000-0000-0000-0000000000b4"],"adds":[{"due_date":"2027-05-10","amount":10}]}')) -> 'log' @> '[{"kind":"excluida"}]', 'log registra "excluida"');
delete from public.operation_items where installment_id in ('00000000-0000-0000-0000-0000000000b1');
select public.t_chk(public.t_err($$select public.partner_op_amend('00000000-0000-0000-0000-0000000000a1','{"removes":["00000000-0000-0000-0000-0000000000b3"]}')$$) in ('installment_paid','last_installment'), 'não deixa a operação sem parcelas');
select public.t_chk(has_function_privilege('authenticated','public.partner_op_amend(uuid,jsonb)','execute') and not has_function_privilege('anon','public.partner_op_amend(uuid,jsonb)','execute'), 'ACL preservada');
