-- Reverte 20261218100000_partners_multifundo.sql: remove partner_my_funders, partner_add_funder e as 2 internas.
-- NÃO remove partner_switch_funder: o front do Partners (seletor de fundo) já a chama e ela pode ter existido em produção antes desta migração.
--   Se a consulta de leitura (documento, seção 9) mostrou que NÃO existia, e o front multi-fundo for retirado, remover à mão: drop function public.partner_switch_funder(uuid);
--   Se existia, recriar o corpo antigo guardado na consulta da seção 9 (create or replace).
-- Não apaga dados: fundos criados por partner_add_funder, vínculos, partner_prefs e linhas 'funder_added' de funder_changes permanecem (auditoria e cadastro reais).
begin;
drop function if exists public.partner_add_funder(jsonb);
drop function if exists public.partner_my_funders();
drop function if exists public._partner_set_pref(uuid, uuid);
drop function if exists public._partner_max_funders();
commit;
