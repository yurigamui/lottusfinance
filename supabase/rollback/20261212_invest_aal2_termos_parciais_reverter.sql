-- Reverte 20261212100000_invest_aal2_termos_parciais.sql: devolve invest_claim, invest_me, invest_legal_pending e invest_accept_terms aos corpos de
-- 20261211100000_invest_acesso_convite_termos.sql, remove os helpers e o índice novo e recria invest_acceptances_user_idx.
-- ATENÇÃO: depois do rollback invest_accept_terms volta a exigir as DUAS versões e o aal2 deixa de ser checado no servidor (I-024 reaberta).
-- O front que envia só um kind e trata mfa_required/terms_pending deve voltar antes ou junto. Aceites já gravados não são desfeitos.
-- Ordem: reverter as RPCs de dados das Partes 2 a 5 (que chamam os helpers) antes de remover os helpers.
-- Trava: aborta se alguma função fora das 6 conhecidas ainda chama os helpers (as RPCs das Partes 2 a 5 devem ser revertidas antes).
do $g$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prosrc like '%\_invest\_require\_%'
    and p.proname not in ('invest_me', 'invest_legal_pending', 'invest_accept_terms', 'invest_claim', '_invest_require_aal2', '_invest_require_terms');
  if v is not null then raise exception 'rollback abortado: funcoes ainda dependem de _invest_require_*: %. Reverta-as antes.', v; end if;
end $g$;
create index if not exists invest_acceptances_user_idx on public.invest_acceptances (user_id);
drop index if exists public.invest_invites_open_email_idx;

-- invest_accept_terms: a versão nova tem defaults; create or replace não os remove, então recriar.
drop function if exists public.invest_accept_terms(text, text);

create or replace function public.invest_claim(p_token text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); u record; v_email text; i public.invest_invites%rowtype; r record; v_linked int := 0; v_accounts int;
begin
  if v_uid is null then raise exception 'forbidden'; end if;
  select au.email, au.email_confirmed_at into u from auth.users au where au.id = v_uid;
  if not found or u.email_confirmed_at is null then raise exception 'email_not_confirmed'; end if;
  v_email := lower(btrim(u.email));

  if p_token is not null then
    if p_token !~ '^iv_[0-9a-f]{48}$' then raise exception 'invite_unavailable'; end if;
    select * into i from public.invest_invites where token_hash = public._sha256(p_token) for update;
    if not found then raise exception 'invite_unavailable'; end if;
    if exists (select 1 from public.invest_accounts a where a.user_id = v_uid and a.party_id = i.party_id) then
      null;   -- mesma conta repetindo: idempotente
    else
      if i.claimed_at is not null or (i.expires_at is not null and i.expires_at <= now()) or lower(btrim(i.email)) is distinct from v_email
         or not exists (select 1 from public.funder_parties fp where fp.id = i.party_id and fp.kind = 'investidor') then
        raise exception 'invite_unavailable';   -- usado por outra conta, vencido, e-mail diferente ou cadastro que não é investidor: mesma resposta
      end if;
      insert into public.invest_accounts (user_id, party_id, funder_id) values (v_uid, i.party_id, i.funder_id) on conflict do nothing;
      update public.invest_invites set claimed_at = now() where party_id = i.party_id;
      v_linked := 1;
    end if;
  else
    -- sem token: só convite emitido, válido e não usado, para o e-mail confirmado desta conta (sem revelar se existe)
    for r in
      select inv.party_id, inv.funder_id from public.invest_invites inv
      join public.funder_parties p on p.id = inv.party_id
      where p.kind = 'investidor' and lower(btrim(inv.email)) = v_email and lower(btrim(p.email)) = v_email
        and inv.claimed_at is null and (inv.expires_at is null or inv.expires_at > now())
      for update of inv
    loop
      insert into public.invest_accounts (user_id, party_id, funder_id) values (v_uid, r.party_id, r.funder_id) on conflict do nothing;
      update public.invest_invites set claimed_at = now() where party_id = r.party_id;
      v_linked := v_linked + 1;
    end loop;
  end if;
  select count(*) into v_accounts from public.invest_accounts where user_id = v_uid;
  return jsonb_build_object('linked', v_linked, 'accounts', v_accounts);
end $function$;

create or replace function public.invest_me()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'email', (select email from auth.users where id = v_uid),
    'name', (select p.legal_name from public.invest_accounts a join public.funder_parties p on p.id = a.party_id where a.user_id = v_uid order by a.created_at limit 1),
    'funds', (select coalesce(jsonb_agg(distinct coalesce(f.trade_name, f.legal_name)), '[]'::jsonb)
              from public.invest_accounts a join public.funders f on f.id = a.funder_id where a.user_id = v_uid),
    'pending_legal', public._invest_pending_legal(v_uid));
end $function$;

create or replace function public.invest_legal_pending()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  return public._invest_pending_legal(v_uid);
end $function$;

create or replace function public.invest_accept_terms(p_terms_version text, p_privacy_version text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.invest_legal_versions where kind = 'terms' and version = p_terms_version and active)
     or not exists (select 1 from public.invest_legal_versions where kind = 'privacy' and version = p_privacy_version and active) then
    raise exception 'version_unavailable';
  end if;
  insert into public.invest_acceptances (user_id, kind, version) values (v_uid, 'terms', p_terms_version), (v_uid, 'privacy', p_privacy_version)
    on conflict (user_id, kind, version) do nothing;
  return jsonb_build_object('terms', p_terms_version, 'privacy', p_privacy_version);
end $function$;

drop function if exists public._invest_require_terms();
drop function if exists public._invest_require_aal2();

revoke all on function public.invest_claim(text) from public, anon;
grant execute on function public.invest_claim(text) to authenticated;
revoke all on function public.invest_me() from public, anon;
grant execute on function public.invest_me() to authenticated;
revoke all on function public.invest_legal_pending() from public, anon;
grant execute on function public.invest_legal_pending() to authenticated;
revoke all on function public.invest_accept_terms(text, text) from public, anon;
grant execute on function public.invest_accept_terms(text, text) to authenticated;
