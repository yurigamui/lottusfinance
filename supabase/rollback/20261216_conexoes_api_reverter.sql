-- Reverte 20261216100000_partners_conexoes_api.sql: remove RPCs, internas e a tabela funder_api_keys.
-- RECUSA reverter se houver chave gravada (credencial do fundo): revogar/excluir pelo sistema com o OK do Yuri antes.
-- Não toca api_partners/api_keys/bo_api_*, _op_updated_value, partner_operations nem partner_series_list. Linhas 'api_key_*' em funder_changes permanecem (auditoria).
begin;
lock table public.funder_api_keys in access exclusive mode;   -- impede criação entre a checagem e o drop
do $$ begin
  if to_regclass('public.funder_api_keys') is not null and exists (select 1 from public.funder_api_keys) then
    raise exception 'rollback_bloqueado: existem chaves em funder_api_keys';
  end if;
end $$;
drop function if exists public.fund_api_call(text, text, jsonb);
drop function if exists public._api_updated_values(uuid, uuid[]);
drop function if exists public._api_op_end(uuid);
drop function if exists public._api_op_start(public.operations);
drop function if exists public._api_ops_statuses();
drop function if exists public.partner_api_key_revoke(uuid);
drop function if exists public.partner_api_key_create(text, integer);
drop function if exists public.partner_api_keys_list();
drop table if exists public.funder_api_keys;
commit;
