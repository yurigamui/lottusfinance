-- Reverte 20261217200000_partners_conexoes_webhooks.sql: remove gatilhos, RPCs, internas, tabelas e os segredos do Vault.
-- RECUSA reverter se houver webhook cadastrado (credencial do fundo): desativar/excluir com o OK do Yuri antes. Eventos pendentes se perdem junto com as tabelas.
-- Os gatilhos são removidos primeiro (nenhum efeito sobre operations/debenture_subscriptions além de parar de enfileirar). Linhas 'webhook_*' em funder_changes permanecem.
begin;
lock table public.funder_webhooks in access exclusive mode;
do $$ begin
  if to_regclass('public.funder_webhooks') is not null and exists (select 1 from public.funder_webhooks) then
    raise exception 'rollback_bloqueado: existem webhooks em funder_webhooks';
  end if;
end $$;
drop trigger if exists fwh_operation_status on public.operations;
drop trigger if exists fwh_subscription_insert on public.debenture_subscriptions;
drop trigger if exists fwh_subscription_status on public.debenture_subscriptions;
drop function if exists public.partner_webhook_get();
drop function if exists public.partner_webhook_save(text, text[], boolean);
drop function if exists public.partner_webhook_rotate_secret();
drop function if exists public.partner_webhook_test_send();
drop function if exists public.partner_webhook_events_list(integer);
drop function if exists public._fwh_purge();
drop function if exists public._fwh_result(uuid, text, text, integer);
drop function if exists public._fwh_secret(uuid);
drop function if exists public._fwh_due(integer);
drop function if exists public._fwh_trg_operation();
drop function if exists public._fwh_trg_subscription();
drop function if exists public._fwh_enqueue(uuid, text, uuid);
drop function if exists public._fwh_build(uuid, uuid, text, uuid, timestamptz);
drop function if exists public._fwh_public(public.funder_webhooks);
drop function if exists public._fwh_url_check(text);
drop function if exists public._fwh_events();
drop table if exists public.funder_webhook_events;
drop table if exists public.funder_webhooks;
-- segredos órfãos no Vault (nome 'fwh_<id do fundo>'); só se a tabela do Vault existir
do $$ begin
  if to_regclass('vault.secrets') is not null then delete from vault.secrets where name like 'fwh\_%'; end if;
end $$;
commit;
