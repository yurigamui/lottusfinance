-- Dados de teste (hoje simulado = 2026-12-11). Operações do fundo A (f1): cada uma com id fixo terminando em um número.
set test.today = '2026-12-11';
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function public.t_sched(p_rows jsonb) returns jsonb language sql as $$ select jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Mensal'), 'schedule', p_rows) $$;
-- helper para montar o cronograma: linhas (seq, due, opening, interest, installment, closing, status)
create function public.t_row(n int, d date, o numeric, i numeric, p numeric, c numeric, s text) returns jsonb language sql as $$
  select jsonb_build_object('seq', n, 'due_date', d, 'opening', o, 'interest', i, 'installment', p, 'closing', c, 'status', s) $$;
\set F1 '00000000-0000-0000-0000-0000000000f1'
-- 101 nota pré, juros mensais pagos, bullet: 100.000; 10/15 e 11/15 pagas, 12/15 a pagar
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument) values
 (pg_temp.id(101), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),
 (pg_temp.id(102), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),   -- 11/15 NÃO paga (vencida e a pagar)
 (pg_temp.id(103), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),   -- mensal capitalizado
 (pg_temp.id(104), :'F1', 'paid', 100000, 100000, '2026-06-30', 'nota_comercial'),   -- trimestral capitalizado
 (pg_temp.id(105), :'F1', 'paid', 100000, 100000, '2026-06-30', 'nota_comercial'),   -- no vencimento
 (pg_temp.id(106), :'F1', 'paid', 1000, 1000, '2026-12-01', 'nota_comercial'),       -- diário capitalizado
 (pg_temp.id(107), :'F1', 'paid', 12000, 12000, '2026-09-15', 'nota_comercial'),     -- Price
 (pg_temp.id(108), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),   -- só provisão (accrual) + 1 linha futura
 (pg_temp.id(109), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),   -- cronograma vazio
 (pg_temp.id(110), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial'),   -- sem nota (RPC da nota falha)
 (pg_temp.id(111), :'F1', 'approved', 100000, 98000, null, 'nota_comercial'),        -- não paga
 (pg_temp.id(112), :'F1', 'paid', 100000, 100000, '2026-09-15', 'nota_comercial');   -- liquidada
update public.operations set settled_at = '2026-12-01' where id = pg_temp.id(112);
insert into public.stub_note values
 (pg_temp.id(101), public.t_sched(jsonb_build_array(public.t_row(1,'2026-10-15',100000,1000,1000,100000,'paid'), public.t_row(2,'2026-11-15',100000,1000,1000,100000,'paid'),
    public.t_row(3,'2026-12-15',100000,1000,1000,100000,'pending'), public.t_row(4,'2027-01-15',100000,1000,101000,0,'pending')))),
 (pg_temp.id(102), public.t_sched(jsonb_build_array(public.t_row(1,'2026-10-15',100000,1000,1000,100000,'paid'), public.t_row(2,'2026-11-15',100000,1000,1000,100000,'pending'),
    public.t_row(3,'2026-12-15',100000,1000,1000,100000,'pending'), public.t_row(4,'2027-01-15',100000,1000,101000,0,'pending')))),
 (pg_temp.id(103), public.t_sched(jsonb_build_array(public.t_row(1,'2026-10-15',100000,1000,0,101000,'pending'), public.t_row(2,'2026-11-15',101000,1010,0,102010,'pending'),
    public.t_row(3,'2026-12-15',102010,1020.10,0,103030.10,'pending'), public.t_row(4,'2027-01-15',103030.10,1030.30,104060.40,0,'pending')))),
 (pg_temp.id(104), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Trimestral'), 'schedule', jsonb_build_array(
    public.t_row(1,'2026-09-30',100000,3030.10,0,103030.10,'pending'), public.t_row(2,'2026-12-31',103030.10,3122.52,0,106152.62,'pending'), public.t_row(3,'2027-03-31',106152.62,3216.78,109369.40,0,'pending')))),
 (pg_temp.id(105), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'No vencimento'), 'schedule', jsonb_build_array(
    public.t_row(1,'2027-06-30',100000,12000,112000,0,'pending')))),
 (pg_temp.id(106), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Diária'), 'schedule', jsonb_build_array(
    public.t_row(1,'2026-12-10',1000,1,0,1001,'pending'), public.t_row(2,'2026-12-11',1001,1.001,0,1002.001,'pending'), public.t_row(3,'2026-12-12',1002.001,1.002,0,1003.003,'pending')))),
 (pg_temp.id(107), public.t_sched(jsonb_build_array(public.t_row(1,'2026-10-15',12000,120,1020,11100,'paid'), public.t_row(2,'2026-11-15',11100,111,1011,10200,'paid'),
    public.t_row(3,'2026-12-05',10200,102,1002,9300,'pending'), public.t_row(4,'2027-01-15',9300,93,9393,0,'pending')))),
 (pg_temp.id(108), public.t_sched(jsonb_build_array(public.t_row(1,'2026-12-11',100000,1000,0,101000,'accrual'), public.t_row(2,'2027-01-15',100000,1000,101000,0,'pending')))),
 (pg_temp.id(109), public.t_sched('[]'::jsonb)),
 (pg_temp.id(112), public.t_sched(jsonb_build_array(public.t_row(1,'2026-10-15',100000,1000,101000,0,'paid'))));
-- fluxo futuro: 201 pré sem pagamento; 202 pré com pagamento parcial; 203 pós (índice indisponível no teste)
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument, monthly_rate, rate_kind, start_date) values
 (pg_temp.id(201), :'F1', 'paid', 50000, 50000, '2026-10-01', 'fluxo_futuro', 1, 'pre', '2026-10-01'),
 (pg_temp.id(202), :'F1', 'paid', 50000, 50000, '2026-10-01', 'fluxo_futuro', 1, 'pre', '2026-10-01'),
 (pg_temp.id(203), :'F1', 'paid', 50000, 50000, '2026-10-01', 'fluxo_futuro', 1, 'pos', '2026-10-01');
insert into public.ff_pay values (pg_temp.id(202), 10000, '2026-11-01');
-- cessão (instrument nulo e 'cessao'), confissão
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument, monthly_rate) values
 (pg_temp.id(301), :'F1', 'paid', 20000, 19000, '2026-11-20', 'cessao', 2.5),
 (pg_temp.id(302), :'F1', 'paid', 20000, 20000, '2026-11-20', 'cessao', 0),
 (pg_temp.id(303), :'F1', 'paid', 30000, 30000, '2026-11-20', 'confissao_divida', 1);
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument, monthly_rate) values
 (pg_temp.id(304), :'F1', 'paid', 20000, 19000, '2026-11-20', 'cessao', 2.5),      -- cessão sem itens
 (pg_temp.id(305), :'F1', 'paid', 7000, 7000, '2026-11-20', null, 0),               -- sem instrumento
 (pg_temp.id(306), :'F1', 'paid', 30000, 30000, '2026-11-20', 'confissao_divida', 0), -- confissão taxa 0
 (pg_temp.id(307), :'F1', 'paid', 20000, 19000, '2026-11-20', 'cessao', 2.5);      -- cessão com prazo já vencido
insert into public.operation_items (operation_id, amount, discount, days) values
 (pg_temp.id(301), 10000, 500, 60), (pg_temp.id(301), 10000, 500, 90), (pg_temp.id(302), 20000, 0, 45), (pg_temp.id(307), 20000, 1000, 10);
insert into public.operation_confissoes (operation_id, principal, saldo, monthly_rate) values (pg_temp.id(303), 30000, 30000, 0.02), (pg_temp.id(306), 30000, 30000, 0);
-- notas com várias tranches: 120 = formato 1 (cadeias independentes, valores de produção de 12/12/2026); 121/122 = formato 2 (cadeia única acumulada; tranche 4 pendente / paga)
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument) values
 (pg_temp.id(120), :'F1', 'paid', 2863111.92, 2863111.92, '2025-10-22 12:00+00', 'nota_comercial'),
 (pg_temp.id(121), :'F1', 'paid', 5500000, 5500000, '2026-06-01 12:00+00', 'nota_comercial'),
 (pg_temp.id(122), :'F1', 'paid', 5500000, 5500000, '2026-06-01 12:00+00', 'nota_comercial');
create function public.t_row2(n int, ts int, d date, o numeric, i numeric, p numeric, c numeric, s text) returns jsonb language sql as $$
  select jsonb_build_object('seq', n, 'tranche_seq', ts, 'due_date', d, 'opening', o, 'interest', i, 'installment', p, 'closing', c, 'status', s) $$;
insert into public.stub_note values (pg_temp.id(120), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Mensal'),
  'tranches', jsonb_build_array(jsonb_build_object('seq', 1, 'release_date', '2025-10-22', 'amount', 1073666.97, 'status', 'paid'), jsonb_build_object('seq', 2, 'release_date', '2025-12-26', 'amount', 1789444.95, 'status', 'paid')),
  'schedule', jsonb_build_array(
    public.t_row2(1, 1, '2025-11-22', 1073666.97, 20936.51, 0, 1094603.48, 'accrual'),
    public.t_row2(2, 1, '2025-12-22', 1094603.48, 21344.00, 0, 1115947.48, 'accrual'),
    public.t_row2(3, 1, '2026-01-22', 1115947.48, 21761.75, 64042.26, 1073666.97, 'pending'),
    public.t_row2(4, 2, '2026-01-22', 1789444.95, 31374.36, 0, 1820819.31, 'accrual'),
    public.t_row2(5, 1, '2026-02-22', 1073666.97, 20936.51, 0, 1094603.48, 'accrual'),
    public.t_row2(6, 2, '2026-02-22', 1820819.31, 31924.00, 0, 1852743.31, 'accrual')))),
 (pg_temp.id(121), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Mensal'),
  'tranches', jsonb_build_array(jsonb_build_object('seq', 1, 'release_date', '2026-06-01', 'amount', 2000000, 'status', 'paid'), jsonb_build_object('seq', 2, 'release_date', '2026-07-01', 'amount', 2000000, 'status', 'paid'),
     jsonb_build_object('seq', 3, 'release_date', '2026-08-01', 'amount', 1000000, 'status', 'paid'), jsonb_build_object('seq', 4, 'release_date', '2026-11-18', 'amount', 500000, 'status', 'pending')),
  'schedule', jsonb_build_array(
    public.t_row2(1, 1, '2026-06-01', 0, 0, 0, 2000000, 'accrual'), public.t_row2(2, 2, '2026-07-01', 2000000, 19500, 0, 4019500, 'accrual'),
    public.t_row2(3, 3, '2026-08-01', 4019500, 39190, 0, 5058690, 'accrual'), public.t_row2(4, 4, '2026-11-18', 5058690, 49321, 0, 5608011, 'accrual'),
    public.t_row2(5, null, '2027-01-18', 5608011, 54678, 0, 5662689, 'accrual')))),
 (pg_temp.id(122), jsonb_build_object('terms', jsonb_build_object('interest_freq', 'Mensal'),
  'tranches', jsonb_build_array(jsonb_build_object('seq', 1, 'release_date', '2026-06-01', 'amount', 2000000, 'status', 'paid'), jsonb_build_object('seq', 2, 'release_date', '2026-07-01', 'amount', 2000000, 'status', 'paid'),
     jsonb_build_object('seq', 3, 'release_date', '2026-08-01', 'amount', 1000000, 'status', 'paid'), jsonb_build_object('seq', 4, 'release_date', '2026-11-18', 'amount', 500000, 'status', 'paid')),
  'schedule', jsonb_build_array(
    public.t_row2(1, 1, '2026-06-01', 0, 0, 0, 2000000, 'accrual'), public.t_row2(2, 2, '2026-07-01', 2000000, 19500, 0, 4019500, 'accrual'),
    public.t_row2(3, 3, '2026-08-01', 4019500, 39190, 0, 5058690, 'accrual'), public.t_row2(4, 4, '2026-11-18', 5058690, 49321, 0, 5608011, 'accrual'),
    public.t_row2(5, null, '2027-01-18', 5608011, 54678, 0, 5662689, 'accrual'))));
-- outro fundo (f2)
insert into public.operations (id, funder_id, status, gross_amount, net_amount, paid_at, instrument) values (pg_temp.id(901), '00000000-0000-0000-0000-0000000000f2', 'paid', 5000, 5000, '2026-11-01', 'nota_comercial');
insert into public.stub_note values (pg_temp.id(901), public.t_sched(jsonb_build_array(public.t_row(1,'2026-12-01',5000,50,5050,0,'pending'))));
-- paid_at ao meio-dia UTC (= mesmo dia em Brasília); meia-noite UTC cairia no dia anterior no fuso America/Sao_Paulo
update public.operations set paid_at = paid_at + interval '12 hours' where paid_at is not null;
-- séries
insert into public.debenture_series (id, funder_id, kind, emission, series, unit_price, indexer, rate, individual_accrual) values
 (pg_temp.id(501), :'F1', 'debenture', '1', 'A', 1000, 'pre', 0, true),      -- rendimento por aporte
 (pg_temp.id(502), :'F1', 'debenture', '1', 'B', 1000, 'pre', 0, false),     -- P.U. único
 (pg_temp.id(503), :'F1', 'debenture', '1', 'C', 1000, 'pre', 0, true),      -- sem aportes
 (pg_temp.id(504), :'F1', 'debenture', '1', 'D', 1000, 'pre', 0, true),      -- só aporte pendente
 (pg_temp.id(505), :'F1', 'fidc_quota', '1', 'E', 1000, 'manual', 0, false), -- cota FIDC
 (pg_temp.id(506), :'F1', 'debenture', '1', 'F', 1000, 'period', 12, true);  -- período (fator fixo)
insert into public.debenture_valuations values (pg_temp.id(501), '2026-10-01', 1000), (pg_temp.id(501), '2026-11-01', 1030), (pg_temp.id(501), '2026-12-11', 1050),
  (pg_temp.id(502), '2026-12-11', 1050), (pg_temp.id(505), '2026-12-11', 1100);
insert into public.debenture_subscriptions (series_id, amount, quantity, unit_price, status, pay_date) values
 (pg_temp.id(501), 10000, 10, 1000, 'paid', '2026-10-01'), (pg_temp.id(501), 5000, 5, 1000, 'paid', '2026-11-01'), (pg_temp.id(501), 3000, 3, 1000, 'pending', null),
 (pg_temp.id(502), 10000, 10, 1000, 'paid', '2026-10-01'), (pg_temp.id(502), 5000, 5, 1000, 'paid', '2026-11-01'),
 (pg_temp.id(504), 3000, 3, 1000, 'pending', null),
 (pg_temp.id(505), 4000, 4, 1000, 'paid', '2026-10-01'),
 (pg_temp.id(506), 10000, 10, 1000, 'paid', '2026-10-01');
-- resgate paga de 4 debêntures da série A (não deve mudar o valor integralizado: leitura literal)
insert into public.debenture_redemptions (series_id, quantity, status, pay_date) values (pg_temp.id(501), 4, 'paid', '2026-12-01');
