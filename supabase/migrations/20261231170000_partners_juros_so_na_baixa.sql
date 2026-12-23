-- JÁ APLICADA no banco de produção. Nova periodicidade de reconhecimento de juros: 'receipt' (só na baixa da cobrança).
-- Sem apropriação mensal: os juros previstos ficam em "(-) Encargos" e, na baixa de cada cobrança, a receita é o valor recebido e os encargos
-- da parcela são baixados por inteiro. Constraint e partner_op_interest_set aceitam o novo valor; _acct_post_op_interest ignora a apropriação
-- (aprj/aprk) e zera a parte apropriada na baixa (aprb) quando a operação está em 'receipt'. CONTE-01 foi ligada em 'receipt'.
alter table public.operations drop constraint if exists operations_interest_recognition_chk;
alter table public.operations add constraint operations_interest_recognition_chk check (interest_recognition is null or interest_recognition in ('receipt', 'daily', 'monthly', 'quarterly', 'semiannual', 'annual'));
