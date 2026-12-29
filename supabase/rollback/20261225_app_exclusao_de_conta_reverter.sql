-- Reverte 20261225000000_app_exclusao_de_conta.sql. Contas já excluídas não voltam.
-- As tabelas account_deletions, account_records e storage_purge_queue ficam: guardam o cadastro que a lei manda manter.
begin;
select cron.unschedule(jobname) from cron.job where jobname = 'lottus-account-deletions';
drop function if exists public.account_deletion_check(), public.delete_my_account(), public.cancel_account_deletion(),
  public._account_deletion_routine(), public._account_delete(uuid), public._account_close_login(uuid), public._account_close_company(uuid),
  public._account_lock_companies(uuid), public._account_scrub_history(uuid, text, text),
  public._password_just_typed(), public._account_has_records(uuid), public._account_deletion_plan(uuid), public._company_open_items(uuid),
  public._account_other_access(uuid), public._account_records_period(), public._storage_purge_next(int), public._storage_purge_done(bigint[], text);
create or replace function public._display_name(p_uid uuid) returns text
language sql stable security definer set search_path to '' as $function$
  select coalesce(
    (select full_name from public.profiles where id = p_uid),
    (select email from auth.users where id = p_uid),
    'Alguém'
  );
$function$;
commit;
