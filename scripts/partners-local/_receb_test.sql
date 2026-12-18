\set F '00000000-0000-0000-0000-00000000000f'
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source ~ '^rec[jd]?:') = 0, 'sem regra: nenhum lançamento de recebimento (opt-in)');
insert into public.acct_rules values (:'F', 'lottus', 'recebimento_sacado', '00000000-0000-0000-0000-0000000000ee');
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries where source ~ '^rec:') = 3, 'com regra: 3 baixas (exata, a maior, a menor); a aberta e a do extrato ficam de fora');
select public.t_chk((select entry_date from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c1') = date '2026-12-10', 'baixa na data do recebimento (10/12)');
select public.t_chk(not exists (select 1 from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c4'), 'parcela já conciliada pelo extrato não duplica');
select public.t_chk(not exists (select 1 from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c5'), 'parcela em aberto não lança');
select public.t_chk((select event_id from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c1') = '00000000-0000-0000-0000-0000000000ee', 'usa o evento da regra');
select public.t_chk((select count(*) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'rec:00000000-0000-0000-0000-0000000000c2' and (l.debit = 1000 or l.credit = 1000)) = 2, 'a maior: baixa pelo valor da parcela (1000), não pelo recebido');
select public.t_chk((select count(*) from public.acct_entries where source = 'recj:00000000-0000-0000-0000-0000000000c2') = 1 and (select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'recj:00000000-0000-0000-0000-0000000000c2') = 50, 'a maior: juros/multa de 50 em lançamento próprio');
select public.t_chk((select count(*) from public.acct_entries where source = 'recd:00000000-0000-0000-0000-0000000000c3') = 1 and (select sum(debit) from public.acct_lines l join public.acct_entries e on e.id = l.entry_id where e.source = 'recd:00000000-0000-0000-0000-0000000000c3') = 30, 'a menor: desconto de 30 em lançamento próprio');
select public.t_chk((select count(*) from public.acct_entries where source = 'recj:00000000-0000-0000-0000-0000000000c1' or source = 'recd:00000000-0000-0000-0000-0000000000c1') = 0, 'exata: sem lançamento de diferença');
select count(*) as antes from public.acct_entries \gset
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk((select count(*) from public.acct_entries) = :antes, 'idempotente');
update public.receivable_charges set status = 'open', paid_at = null where id = '00000000-0000-0000-0000-0000000000c1';
select public._acct_sync(:'F') ->> 'ok';
select public.t_chk(not exists (select 1 from public.acct_entries where source = 'rec:00000000-0000-0000-0000-0000000000c1'), 'desfazer a baixa remove o lançamento');
select public.t_chk(position('Receita de DC e a menor' in (public._acct_rule_catalog())::text) > 0 and ((select c from jsonb_array_elements(public._acct_rule_catalog()) c where c->>'key'='recebimento_sacado') ->> 'emitted')::boolean, 'catálogo: recebimento_sacado emite');
select public.t_chk(not has_function_privilege('authenticated','public._acct_sync(uuid)','execute'), '_acct_sync segue sem execução para authenticated');
