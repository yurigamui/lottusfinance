select public._acct_sync('00000000-0000-0000-0000-00000000000f');
select public.t_chk((select entry_date from public.acct_entries where source='pay:00000000-0000-0000-0000-0000000000d1')=date '2026-12-18', 'pagamento de escrituração na data do pagamento (18/12), não da operação (25/03/2025)');
select public.t_chk((select entry_date from public.acct_entries where source='pay:00000000-0000-0000-0000-0000000000d2')=date '2026-12-18', 'pagamento de comissão da operação na data do pagamento');
select public.t_chk((select entry_date from public.acct_entries where source='escr:00000000-0000-0000-0000-0000000000a1')=date '2025-03-25', 'escr: (custo) continua na data da operação');
select public.t_chk((select entry_date from public.acct_entries where source='comop:00000000-0000-0000-0000-0000000000a1')=date '2025-03-25', 'comop: continua na data da operação');
select public.t_chk((select entry_date from public.acct_entries where source='pay:00000000-0000-0000-0000-0000000000d3')=date '2026-12-14', 'avulso na data do pagamento');
