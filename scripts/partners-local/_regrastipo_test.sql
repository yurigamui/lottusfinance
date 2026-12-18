\set F '00000000-0000-0000-0000-00000000000f'
\set A1 '00000000-0000-0000-0000-0000000000a1'
select public._acct_sync(:'F') ->> 'ok';
-- 1) pagamento da operação com bases (bruto / líquido / deságio) por tipo
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-00000000e0e0', :'F', 'Pgto op cessão', 'pagamento');
insert into public.acct_event_lines (event_id, account_id, side, pct, pos, base) values
 ('00000000-0000-0000-0000-00000000e0e0', md5('dc_vencercessao')::uuid, 'D', 100, 1, 'bruto'),
 ('00000000-0000-0000-0000-00000000e0e0', null, 'C', 100, 2, 'liquido'),
 ('00000000-0000-0000-0000-00000000e0e0', md5('rend_apropriarcessao')::uuid, 'C', 100, 3, 'desagio');
select public.t_chk((select count(*) from public.acct_entries where source = 'op:' || :'A1') = 0, 'sem evento do pagamento: a operação não lança');
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"operacao"}]'::jsonb, 'e aparece em "faltam eventos" (operacao)');
insert into public.acct_rules values (:'F', 'lottus', 'operacao:cessao', '00000000-0000-0000-0000-00000000e0e0');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source = 'op:' || :'A1') = 1, 'regra operacao:cessao: o pagamento da operação lança');
select public.t_chk((select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'op:' || :'A1') = 1000, 'D bruto = 1000');
select public.t_chk((select count(*) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'op:' || :'A1' and l.account_id = '00000000-0000-0000-0000-0000000000b0' and l.credit = 900) = 1, 'C banco = líquido 900');
select public.t_chk((select count(*) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'op:' || :'A1' and l.account_id = md5('rend_apropriarcessao')::uuid and l.credit = 100) = 1, 'C rendimento a apropriar = deságio 100');
select public.t_chk(not exists (select 1 from public.acct_entries where source = 'op:00000000-0000-0000-0000-0000000000a8'), 'regra da cessão NÃO vale para a nota comercial (a8 segue sem lançar)');
-- 2) precedência: regra do tipo vale mais que a padrão
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-00000000e1e1', :'F', 'Escrit genérica', 'pagamento'), ('00000000-0000-0000-0000-00000000e2e2', :'F', 'Escrit cessão', 'pagamento');
insert into public.acct_rules values (:'F', 'lottus', 'escrituracao', '00000000-0000-0000-0000-00000000e1e1'), (:'F', 'lottus', 'escrituracao:cessao', '00000000-0000-0000-0000-00000000e2e2');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select event_id from public.acct_entries where source = 'escr:' || :'A1') = '00000000-0000-0000-0000-00000000e2e2', 'escrituração da cessão usa a regra do TIPO, não a padrão');
delete from public.acct_rules where tx_type = 'escrituracao:cessao';
delete from public.acct_entries where source = 'escr:' || :'A1';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select event_id from public.acct_entries where source = 'escr:' || :'A1') = '00000000-0000-0000-0000-00000000e1e1', 'sem regra do tipo, vale a padrão');
-- 3) recebimento de principal / juros por tipo
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-00000000e3e3', :'F', 'Rec principal cessão', 'recebimento'), ('00000000-0000-0000-0000-00000000e4e4', :'F', 'Rec juros cessão', 'recebimento');
insert into public.acct_rules values (:'F', 'lottus', 'recebimento_sacado:cessao', '00000000-0000-0000-0000-00000000e3e3');
-- cobranças do stub: c1 exata, c2 paga a maior (juros), c3 paga a menor (desconto)
update public.operations set status='paid', paid_at='2026-12-10 15:00+00' where id = :'A1';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select event_id from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c1') = '00000000-0000-0000-0000-00000000e3e3', 'recebimento de principal da cessão usa o evento do tipo');
select public.t_chk((select count(*) from public.acct_entries where source = 'recj:00000000-0000-0000-0000-0000000000c2') = 1 and (select event_id from public.acct_entries where source = 'recj:00000000-0000-0000-0000-0000000000c2') is null, 'juros recebidos SEM evento seguem lançando com as contas padrão');
insert into public.acct_rules values (:'F', 'lottus', 'recebimento_juros:cessao', '00000000-0000-0000-0000-00000000e4e4');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select event_id from public.acct_entries where source = 'recj:00000000-0000-0000-0000-0000000000c2') = '00000000-0000-0000-0000-00000000e4e4', 'com regra recebimento_juros:cessao, os juros usam o evento');
select public.t_chk(not ((public._acct_sync(:'F') -> 'missing') @> '[{"key":"recebimento_juros"}]'::jsonb), 'juros sem regra nunca aparecem em "faltam eventos"');
-- 4) evento com bases que não fecha: não lança e avisa
insert into public.acct_events (id, funder_id, name, kind) values ('00000000-0000-0000-0000-00000000e5e5', :'F', 'Pgto errado', 'pagamento');
insert into public.acct_event_lines (event_id, account_id, side, pct, pos, base) values ('00000000-0000-0000-0000-00000000e5e5', md5('dc_vencercessao')::uuid, 'D', 100, 1, 'bruto'), ('00000000-0000-0000-0000-00000000e5e5', null, 'C', 100, 2, 'liquido');
update public.acct_rules set event_id = '00000000-0000-0000-0000-00000000e5e5' where tx_type = 'operacao:cessao';
delete from public.acct_entries where source = 'op:' || :'A1';
select public.t_chk((public._acct_sync(:'F') -> 'missing') @> '[{"key":"operacao"}]'::jsonb and not exists (select 1 from public.acct_entries where source = 'op:' || :'A1'), 'evento com bases que não fecha: não lança, avisa, não trava a sincronização');
update public.acct_rules set event_id = '00000000-0000-0000-0000-00000000e0e0' where tx_type = 'operacao:cessao';
-- 5) salvar evento: bases aceitas sem equilíbrio de percentuais; sem bases continua exigindo
select public.t_chk((select (public.partner_acct_event_save('{"name":"Base ok","kind":"pagamento","lines":[{"side":"D","account_id":"00000000-0000-0000-0000-0000000000d1","base":"bruto"},{"side":"C","account_id":null,"base":"liquido"},{"side":"C","account_id":"00000000-0000-0000-0000-0000000000e1","base":"desagio"}]}'::jsonb)) ->> 'id') is not null, 'salvar evento com bases (D 100% x C 200%) é aceito');
create function public.t_err(sql text) returns text language plpgsql as $$ begin execute sql; return 'sem erro'; exception when others then return sqlerrm; end $$;
select public.t_chk(public.t_err($$select public.partner_acct_event_save('{"name":"Sem base","kind":"pagamento","lines":[{"side":"D","account_id":"00000000-0000-0000-0000-0000000000d1"},{"side":"C","account_id":null},{"side":"C","account_id":"00000000-0000-0000-0000-0000000000e1"}]}'::jsonb)$$) = 'unbalanced', 'sem bases, percentuais desbalanceados seguem recusados');
select public.t_chk(public.t_err($$select public.partner_acct_event_save('{"name":"Base ruim","kind":"pagamento","lines":[{"side":"D","account_id":"00000000-0000-0000-0000-0000000000d1","base":"xx"},{"side":"C","account_id":null}]}'::jsonb)$$) = 'invalid_input', 'base inválida é recusada');
select public.t_chk(exists (select 1 from jsonb_array_elements(public.partner_acct_events()) e, jsonb_array_elements(e -> 'lines') l where l ->> 'base' = 'bruto'), 'a lista de eventos devolve a base das linhas');
-- 6) semear eventos e regras padrão por tipo
select public.partner_acct_rules_seed() ->> 'created' as criadas \gset
select public.t_chk(:criadas::int = 22, 'seed: cria as regras que faltam, sem as 3+ já existentes (criadas=' || :criadas || ')');
select public.t_chk((select count(*) from public.acct_rules where tx_type like 'operacao:%') = 5 and (select event_id from public.acct_rules where tx_type = 'operacao:cessao') = '00000000-0000-0000-0000-00000000e0e0', 'seed não troca regra existente (operacao:cessao mantida)');
select public.t_chk((select count(*) from public.acct_rules where tx_type = 'juros_nota_comercial:nota_comercial') = 1 and (select count(*) from public.acct_rules where tx_type = 'juros_nota_comercial:cessao') = 0, 'juros efetivos só para nota comercial e CCB');
select public.t_chk((select count(*) from public.acct_rules where tx_type = 'apropriacao_operacao:ccb') = 0 and (select count(*) from public.acct_rules where tx_type = 'apropriacao_operacao:cessao') = 1, 'provisão linear só para os demais tipos');
select public.t_chk((select (public.partner_acct_rules_seed() ->> 'created')::int) = 0, 'segunda execução: nada novo (idempotente)');
select public.t_chk(public.t_err($$select public.partner_acct_rules_seed('xx')$$) = 'invalid_input', 'tipo de operação inválido é recusado');
select public.t_chk((select count(*) from public.acct_event_lines l join public.acct_events e on e.id = l.event_id where e.name like 'Pagamento da operação%' and l.base is not null) = 12, 'eventos de pagamento semeados têm 3 linhas com base (4 tipos)');
select public.t_chk(not has_function_privilege('anon', 'public.partner_acct_rules_seed(text)', 'execute') and has_function_privilege('authenticated', 'public.partner_acct_rules_seed(text)', 'execute'), 'ACL do seed: só authenticated');
select public.t_chk(not has_function_privilege('authenticated', 'public._acct_sync(uuid)', 'execute'), '_acct_sync segue sem execução para authenticated');
