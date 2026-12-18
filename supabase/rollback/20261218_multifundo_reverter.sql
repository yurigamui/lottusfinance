-- Reverte 20261218100000_partners_multifundo.sql: remove partner_my_funders, partner_add_funder e _partner_max_funders.
-- partner_switch_funder, _partner(), partner_me() e partner_signup() não foram tocadas por esta migração e não são tocadas aqui.
-- Não apaga dados: fundos criados, vínculos, partner_prefs e linhas 'funder_added' de funder_changes permanecem.
begin;
drop function if exists public.partner_add_funder(jsonb);
drop function if exists public.partner_my_funders();
drop function if exists public._partner_max_funders();
commit;
