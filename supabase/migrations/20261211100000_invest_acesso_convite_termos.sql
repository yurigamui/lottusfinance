-- Invest · Parte 1 (Acesso) · convite endurecido, vínculo seguro e aceite de termos
-- O que faz (achados A1-A4 e RN14 da "Revisão do Arquiteto", 09/12/2026):
--   1. invest_invite_get: mesmo retorno neutro (null) para token inexistente, malformado, expirado, já usado ou com limite excedido
--      (10 consultas por token por hora, tabela invest_invite_hits; só conta token no formato iv_ + 48 hex). Convite legado com expires_at nulo continua válido.
--   2. invest_claim reescrita: exige sessão e e-mail confirmado (também com token), compara lower(btrim()) nos dois lados, trava o convite (for update),
--      erro único 'invite_unavailable', idempotente para a mesma conta, um convite vincula UMA conta, vínculo + claimed_at na mesma transação.
--   3. Termos: invest_legal_versions, invest_acceptances (RLS ligada, sem grant), invest_legal_pending(), invest_accept_terms(). Nenhuma versão é inserida ([preencher] do jurídico). Nunca grava IP.
--   4. invest_me() mantém o retorno e acrescenta pending_legal.
-- ORDEM: depois das migrações que criam invest_accounts/invest_invites/funder_parties (já existem em produção). Independente das demais.
-- Conferido em 09/12/2026 contra pg_get_functiondef de produção: invest_me devolve {email, name, funds = lista de NOMES}; invest_claim devolve {linked, accounts = contagem}. Formatos mantidos.
--   Conferir também os default privileges de public (Supabase concede a anon/authenticated em tabela nova; os revoke abaixo cobrem).
-- Segurança: SECURITY DEFINER, search_path vazio, nenhuma função recebe id de usuário; revoke de public/anon e grant explícito.
-- APLICADA em produção em 09/12/2026 com OK do Yuri (apply_migration, nome invest_acesso_convite_termos).
-- Reverter: supabase/rollback/20261211_invest_acesso_reverter.sql (volta invest_invite_get/invest_claim/invest_me ao comportamento anterior e remove as tabelas novas;
--   convites já marcados com claimed_at e aceites gravados NÃO são desfeitos, e a remoção das tabelas apaga os aceites: exportar antes).

-- ---------- tabelas ----------
create table if not exists public.invest_invite_hits (
  token_hash text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (token_hash, window_start)
);
create table if not exists public.invest_legal_versions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('terms', 'privacy')),
  version text not null,
  published_at timestamptz not null default now(),
  active boolean not null default true,
  content_hash text,
  unique (kind, version)
);
create table if not exists public.invest_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  kind text not null check (kind in ('terms', 'privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  unique (user_id, kind, version)
);
create index if not exists invest_acceptances_user_idx on public.invest_acceptances (user_id);

alter table public.invest_invite_hits enable row level security;
alter table public.invest_legal_versions enable row level security;
alter table public.invest_acceptances enable row level security;
revoke all on table public.invest_invite_hits, public.invest_legal_versions, public.invest_acceptances from public, anon, authenticated;

do $$ begin
  if to_regprocedure('public._guard_delete()') is not null then
    drop trigger if exists guard_delete on public.invest_legal_versions;
    create trigger guard_delete before delete on public.invest_legal_versions for each row execute function public._guard_delete();
    drop trigger if exists guard_truncate on public.invest_legal_versions;
    create trigger guard_truncate before truncate on public.invest_legal_versions for each statement execute function public._guard_delete();
    drop trigger if exists guard_delete on public.invest_acceptances;
    create trigger guard_delete before delete on public.invest_acceptances for each row execute function public._guard_delete();
    drop trigger if exists guard_truncate on public.invest_acceptances;
    create trigger guard_truncate before truncate on public.invest_acceptances for each statement execute function public._guard_delete();
  end if;
end $$;

-- ---------- índices ----------
create index if not exists invest_invites_token_hash_idx on public.invest_invites (token_hash);   -- produção só tinha a PK (party_id)
create unique index if not exists invest_legal_versions_one_active on public.invest_legal_versions (kind) where active;   -- uma versão ativa por tipo

-- ---------- 1. convite público ----------
create or replace function public.invest_invite_get(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_hash text; v_hits int; r record;
begin
  if p_token is null or p_token !~ '^iv_[0-9a-f]{48}$' then return null; end if;   -- formato inválido: nada é gravado
  v_hash := public._sha256(p_token);
  -- só conta consulta de token que EXISTE: token inventado não grava nada (a tabela de contagem não cresce por anon).
  if not exists (select 1 from public.invest_invites where token_hash = v_hash) then return null; end if;
  insert into public.invest_invite_hits as h (token_hash, window_start, hits)
    values (v_hash, date_trunc('hour', now()), 1)
    on conflict (token_hash, window_start) do update set hits = h.hits + 1
    returning h.hits into v_hits;
  if v_hits > 10 then return null; end if;
  select i.email, p.legal_name, f.trade_name, f.legal_name as f_legal into r
  from public.invest_invites i
  join public.funder_parties p on p.id = i.party_id
  join public.funders f on f.id = i.funder_id
  where i.token_hash = v_hash and i.claimed_at is null and (i.expires_at is null or i.expires_at > now());
  if not found then return null; end if;
  return jsonb_build_object('name', r.legal_name, 'email', r.email, 'fund', coalesce(r.trade_name, r.f_legal));
end $function$;

create or replace function public._invest_hits_purge()
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare n integer;
begin
  delete from public.invest_invite_hits where window_start < now() - interval '2 days';
  get diagnostics n = row_count;
  return n;
end $function$;

-- ---------- termos: pendências (interna) ----------
create or replace function public._invest_pending_legal(p_user uuid)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('kind', v.kind, 'version', v.version) order by v.kind, v.version), '[]'::jsonb)
  from public.invest_legal_versions v
  where v.active and not exists (select 1 from public.invest_acceptances a where a.user_id = p_user and a.kind = v.kind and a.version = v.version);
$function$;

-- ---------- 2. vínculo ----------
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

-- ---------- 4. perfil ----------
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

-- ---------- 3. termos: RPCs ----------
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

-- (12/12/2026) linha acrescentada só para a reaplicação local após a migração 20261212100000, cujo invest_accept_terms tem defaults (create or replace não os remove). Sem efeito em produção, onde esta migração não é reaplicada.
drop function if exists public.invest_accept_terms(text, text);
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

-- ---------- 5. permissões ----------
revoke all on function public.invest_invite_get(text) from public;
grant execute on function public.invest_invite_get(text) to anon, authenticated;
revoke all on function public.invest_claim(text) from public, anon;
grant execute on function public.invest_claim(text) to authenticated;
revoke all on function public.invest_me() from public, anon;
grant execute on function public.invest_me() to authenticated;
revoke all on function public.invest_legal_pending() from public, anon;
grant execute on function public.invest_legal_pending() to authenticated;
revoke all on function public.invest_accept_terms(text, text) from public, anon;
grant execute on function public.invest_accept_terms(text, text) to authenticated;
revoke all on function public._invest_pending_legal(uuid) from public, anon, authenticated;   -- interna: recebe id de usuário
revoke all on function public._invest_hits_purge() from public, anon, authenticated;
grant execute on function public._invest_hits_purge() to service_role;

-- ---------- limpeza agendada (padrão do repositório: só se o pg_cron existir; 2 execuções = 1 job) ----------
-- Reversão: select cron.unschedule('lottus-invest-hits-purge');
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'lottus-invest-hits-purge') then
      execute $q$select cron.unschedule('lottus-invest-hits-purge')$q$;
    end if;
    execute $q$select cron.schedule('lottus-invest-hits-purge', '17 3 * * *', 'select public._invest_hits_purge()')$q$;
  end if;
end $cron$;
