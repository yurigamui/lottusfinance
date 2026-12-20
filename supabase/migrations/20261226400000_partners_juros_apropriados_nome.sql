-- Contas "Juros Recebidos <sigla>" passam a "Juros Apropriados <sigla>" (reconhecimento é por competência, mensal).
update public.acct_accounts set name = replace(name, 'Juros Recebidos', 'Juros Apropriados') where system_key like 'rec_dc:%' and name like 'Juros Recebidos%';
-- _acct_seed_tipos: trocar o texto 'Juros Recebidos ' por 'Juros Apropriados ' na definição (já aplicado em produção).
