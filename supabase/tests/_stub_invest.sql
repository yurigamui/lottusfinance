-- Reprodução mínima do que o Invest usa em produção (lida em 09/12/2026). Só para teste local; nunca aplicar no Supabase.
-- Depende de _stub_wealth.sql (auth.users, roles, _guard_delete) e _stub_admin_billing.sql (funders).
alter table auth.users add column if not exists email text;
alter table auth.users add column if not exists email_confirmed_at timestamptz;
-- auth.uid() simulado: lê o setting 'test.uid' (vazio = sem sessão), como o Supabase lê o JWT.
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function public._sha256(p text) returns text language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;
alter table public.funders add column if not exists trade_name text;
create table if not exists public.funder_parties (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders(id),
  kind text, legal_name text, email text);
create table if not exists public.invest_accounts (user_id uuid not null, party_id uuid not null, funder_id uuid not null,
  created_at timestamptz not null default now(), primary key (user_id, party_id));
create table if not exists public.invest_invites (party_id uuid primary key, funder_id uuid not null, email text not null,
  sent_at timestamptz not null default now(), created_by uuid, token_hash text, expires_at timestamptz, claimed_at timestamptz);
alter table public.invest_accounts enable row level security;
alter table public.invest_invites enable row level security;
-- Funções de produção, versão ANTERIOR à migração (corpos reconstruídos dos achados A1-A4; os reais não estão no repositório).
create or replace function public.invest_invite_get(p_token text) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare r record;
begin
  select i.email, p.legal_name, f.trade_name into r from public.invest_invites i
    join public.funder_parties p on p.id = i.party_id join public.funders f on f.id = i.funder_id
    where i.token_hash = public._sha256(p_token) and (i.expires_at is null or i.expires_at > now());
  if not found then return null; end if;
  return jsonb_build_object('name', r.legal_name, 'email', r.email, 'fund', r.trade_name);
end $f$;
create or replace function public.invest_claim(p_token text default null) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare v_email text; n int := 0;
begin
  select email into v_email from auth.users where id = auth.uid();
  insert into public.invest_accounts (user_id, party_id, funder_id)
    select auth.uid(), i.party_id, i.funder_id from public.invest_invites i
    where i.email = v_email and (p_token is null or i.token_hash = public._sha256(p_token)) on conflict do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('linked', n, 'accounts', n);
end $f$;
create or replace function public.invest_me() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if;
  return jsonb_build_object('email', (select email from auth.users where id = auth.uid()), 'name', null, 'funds', '[]'::jsonb);
end $f$;
-- Posição: stub mínimo para o teste de isolamento (a real lê integralizações/séries; aqui só importa o filtro por vínculo).
create table if not exists public.invest_test_positions (party_id uuid, amount numeric);
create or replace function public.invest_portfolio() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('party_id', t.party_id, 'amount', t.amount)), '[]'::jsonb)
    from public.invest_test_positions t where t.party_id in (select party_id from public.invest_accounts where user_id = auth.uid()));
end $f$;
revoke all on function public.invest_invite_get(text), public.invest_claim(text), public.invest_me(), public.invest_portfolio() from public;
grant execute on function public.invest_invite_get(text) to anon, authenticated;
grant execute on function public.invest_claim(text), public.invest_me(), public.invest_portfolio() to authenticated;
-- Migração 2 (aal2): auth.jwt() simulado lê o setting 'test.aal' (vazio = claim ausente) e auth.mfa_factors reproduz as colunas usadas.
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select case when coalesce(current_setting('test.aal', true), '') = '' then '{}'::jsonb else jsonb_build_object('aal', current_setting('test.aal', true)) end $$;
create table if not exists auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null, factor_type text not null);

-- Parte 2 (gate): as 3 RPCs legadas de oferta/interesse/resgate. Estado de produção ANTES da migração 20261213100000 (lido em 10/12/2026): definer, search_path vazio, execute só para authenticated.
-- Os CORPOS reais gravam em invest_interests e não estão no repositório; aqui só a assinatura, o atributo e o grant importam (o teste prova a revogação, não o corpo).
create or replace function public.invest_interest(p_series uuid, p_amount numeric, p_note text) returns jsonb language plpgsql security definer set search_path to '' as $f$
begin if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if; return jsonb_build_object('ok', true); end $f$;
create or replace function public.invest_offers() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if; return '[]'::jsonb; end $f$;
create or replace function public.invest_redeem_request(p_series uuid, p_quantity bigint, p_note text) returns jsonb language plpgsql security definer set search_path to '' as $f$
begin if not exists (select 1 from public.invest_accounts where user_id = auth.uid()) then raise exception 'forbidden'; end if; return jsonb_build_object('ok', true); end $f$;
revoke all on function public.invest_interest(uuid, numeric, text), public.invest_offers(), public.invest_redeem_request(uuid, bigint, text) from public;
grant execute on function public.invest_interest(uuid, numeric, text), public.invest_offers(), public.invest_redeem_request(uuid, bigint, text) to authenticated;
