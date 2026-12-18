-- Linha de base ANTES da migração: _acct_post sem regras e a lista de lançamentos. O teste repete depois e exige resultado idêntico.
insert into public.acct_accounts (id, funder_id, code, name) values ('00000000-0000-0000-0000-00000000a005', '00000000-0000-0000-0000-0000000000f1', '5.1.02', 'Despesa 2');
insert into public.debenture_redemptions (id, kind) values ('00000000-0000-0000-0000-0000000000d1', 'juros'), ('00000000-0000-0000-0000-0000000000d2', 'resgate');
insert into public.fund_payments (id, funder_id, kind, ref_id) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', 'resgate', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000f1', 'resgate', '00000000-0000-0000-0000-0000000000d2');
create function public.t_scen() returns void language plpgsql as $$
declare f uuid := '00000000-0000-0000-0000-0000000000f1'; l jsonb := jsonb_build_array(jsonb_build_object('a', '00000000-0000-0000-0000-00000000a002', 's', 100), jsonb_build_object('a', '00000000-0000-0000-0000-00000000a001', 's', -100));
begin
  perform public._acct_post(f, '2026-12-01', 'Operação paga', 'op:00000000-0000-0000-0000-0000000000b1', l);
  perform public._acct_post(f, '2026-12-02', 'Juros pagos', 'jur:00000000-0000-0000-0000-0000000000d1', l);
  perform public._acct_post(f, '2026-12-03', 'Pagamento de juros', 'pay:00000000-0000-0000-0000-0000000000e1', l);
  perform public._acct_post(f, '2026-12-04', 'Pagamento de resgate', 'pay:00000000-0000-0000-0000-0000000000e2', l);
end $$;
select public.t_scen();
create table public.t_pre as select source src, sig, event_id ev, history from public.acct_entries;
-- lançamentos para a lista: manual, bank e os 4 automáticos acima
insert into public.acct_entries (id, funder_id, entry_date, history, source, sig) values
  ('00000000-0000-0000-0000-000000000a11', '00000000-0000-0000-0000-0000000000f1', '2026-11-01', 'Manual antigo', 'manual:legacy', null),
  ('00000000-0000-0000-0000-000000000a12', '00000000-0000-0000-0000-0000000000f1', '2026-11-02', 'Conciliação', 'bank:xyz', null);
insert into public.acct_lines (entry_id, account_id, debit, credit) values
  ('00000000-0000-0000-0000-000000000a11', '00000000-0000-0000-0000-00000000a002', 10, 0), ('00000000-0000-0000-0000-000000000a11', '00000000-0000-0000-0000-00000000a001', 0, 10),
  ('00000000-0000-0000-0000-000000000a12', '00000000-0000-0000-0000-00000000a002', 5, 0), ('00000000-0000-0000-0000-000000000a12', '00000000-0000-0000-0000-00000000a001', 0, 5);
select set_config('test.uid', '00000000-0000-0000-0000-0000000000c1', false);
create table public.t_list_pre as select public.partner_acct_entry_list() j;
