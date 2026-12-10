-- Reverte 20261211100000_invest_acesso_convite_termos.sql.
-- ATENÇÃO: apaga invest_acceptances (aceites de termos) e invest_invite_hits: exportar antes se já houver dados.
-- convites com claimed_at gravado e vínculos em invest_accounts NÃO são desfeitos.
-- As funções voltam aos corpos de PRODUÇÃO lidos por pg_get_functiondef em 09/12/2026 (antes de aplicar, salvar de novo e conferir se algo mudou).
do $c$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'lottus-invest-hits-purge') then
      execute $q$select cron.unschedule('lottus-invest-hits-purge')$q$;
    end if;
  end if;
end $c$;
drop index if exists public.invest_invites_token_hash_idx;
drop function if exists public.invest_accept_terms(text, text);
drop function if exists public.invest_legal_pending();
drop function if exists public._invest_pending_legal(uuid);
drop function if exists public._invest_hits_purge();
drop table if exists public.invest_acceptances;
drop table if exists public.invest_legal_versions;
drop table if exists public.invest_invite_hits;

create or replace function public.invest_invite_get(p_token text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v public.invest_invites; i public.funder_parties;
begin
  select * into v from public.invest_invites where token_hash = public._sha256(coalesce(p_token, '')) and (expires_at is null or expires_at > now());
  if not found then return null; end if;
  select * into i from public.funder_parties where id = v.party_id;
  return jsonb_build_object('name', i.legal_name, 'email', v.email, 'fund', (select coalesce(trade_name, legal_name) from public.funders where id = v.funder_id));
end $function$;

create or replace function public.invest_claim(p_token text default null::text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_email text; v_conf boolean; v_n int := 0; v_k int; v public.invest_invites;
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  select lower(email), email_confirmed_at is not null into v_email, v_conf from auth.users where id = auth.uid();
  if v_email is null then raise exception 'forbidden'; end if;
  if p_token is not null then
    select * into v from public.invest_invites where token_hash = public._sha256(p_token) and (expires_at is null or expires_at > now()) and lower(email) = v_email;
    if found then
      insert into public.invest_accounts (user_id, party_id, funder_id) values (auth.uid(), v.party_id, v.funder_id) on conflict do nothing;
      get diagnostics v_k = row_count; v_n := v_n + v_k;
      update public.invest_invites set claimed_at = now() where party_id = v.party_id;
    end if;
  end if;
  if v_conf then
    insert into public.invest_accounts (user_id, party_id, funder_id)
    select auth.uid(), p.id, p.funder_id from public.funder_parties p join public.invest_invites i on i.party_id = p.id
    where p.kind = 'investidor' and lower(trim(p.email)) = v_email and lower(i.email) = v_email
    on conflict do nothing;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
  end if;
  return jsonb_build_object('linked', v_n, 'accounts', (select count(*) from public.invest_accounts where user_id = auth.uid()));
end $function$;

create or replace function public.invest_me()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if;
  return jsonb_build_object('email', (select email from auth.users where id = auth.uid()),
    'name', (select p.legal_name from public.invest_accounts a join public.funder_parties p on p.id = a.party_id where a.user_id = auth.uid() order by a.created_at limit 1),
    'funds', (select coalesce(jsonb_agg(distinct coalesce(f.trade_name, f.legal_name)), '[]'::jsonb) from public.invest_accounts a join public.funders f on f.id = a.funder_id where a.user_id = auth.uid()));
end $function$;
revoke all on function public.invest_invite_get(text) from public;
grant execute on function public.invest_invite_get(text) to anon, authenticated;
revoke all on function public.invest_claim(text), public.invest_me() from public, anon;
grant execute on function public.invest_claim(text), public.invest_me() to authenticated;
