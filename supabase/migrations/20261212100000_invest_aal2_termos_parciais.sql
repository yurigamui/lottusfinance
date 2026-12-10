-- Invest · Parte 1 (Acesso) · migração 2: aal2 no servidor, aceite parcial de termos, índice do claim e guarda de termos
-- APLICADA em produção em 10/12/2026 (backup lógico das 5 funções antes; conferido: grants, DEFAULT NULL, índices). Rollback em supabase/rollback/.
-- Origem: docs/agente/invest/auditoria-parte-1-banco.md ("Migração futura proposta") e pendências I-024, I-032, I-034, I-035.
-- O que faz:
--   (A) I-024. _invest_require_aal2(): quem tem QUALQUER fator 'verified' em auth.mfa_factors (sem filtrar o tipo, como _sign_aal_ok do Sign) só chama RPC com JWT aal2; senão 'mfa_required'.
--       Falha fechada: claim 'aal' ausente no JWT vale aal1. Chamada na PRIMEIRA linha de invest_me, invest_legal_pending e invest_accept_terms.
--       NÃO é chamada em invest_claim, de propósito: o vínculo acontece antes do passo do código (primeiro acesso por convite, e-mail confirmado)
--       e a RPC só devolve contagens; bloquear aqui impediria quem já tem fator de vincular um convite novo. Quem não tem vínculo continua sem acesso a dado.
--       Sem sessão (auth.uid() nulo) o helper não levanta nada: cada RPC responde 'forbidden' como antes.
--   (B) I-032. invest_accept_terms(p_terms_version default null, p_privacy_version default null): aceite parcial. Pelo menos um não nulo, senão
--       'version_unavailable'. Cada versão informada deve existir, estar ativa e ser do kind certo (senão 'version_unavailable' e NADA é gravado).
--       Grava só o que veio (on conflict do nothing; idempotente). Retorno: {terms?, privacy?, pending_legal}: as chaves terms/privacy só aparecem
--       para o que foi informado; pending_legal é o que ainda falta. Chamada antiga com as duas versões segue válida (o retorno ganha pending_legal).
--       pending_legal em invest_me/invest_legal_pending continua [{kind, version}] (compatível com o front atual). O front deve enviar só os kinds pendentes.
--   (C) Índice parcial invest_invites (lower(btrim(email))) where claimed_at is null (ramo sem token do claim); remove invest_acceptances_user_idx
--       (redundante: unique (user_id, kind, version) já atende a busca por user_id). invest_claim conta 'linked' pelo row_count real (get diagnostics);
--       o resto do comportamento não muda.
--   (D) I-035. _invest_require_terms(): falha FECHADO. 'forbidden' sem sessão; 'terms_unavailable' se não houver versão ativa para terms OU para privacy
--       em invest_legal_versions; 'terms_pending' quando _invest_pending_legal(auth.uid()) não é vazio.
--       NÃO é aplicada em invest_me, invest_legal_pending, invest_accept_terms nem invest_claim (a tela de aceite precisa delas).
--       Fica pronta para as RPCs de DADO das Partes 2 a 5, que devem começar por: perform public._invest_require_aal2(); perform public._invest_require_terms();
--       Publicar as duas versões ativas é pré-requisito para as RPCs de dado das Partes 2 a 5 funcionarem.
-- O que NÃO muda: tabelas e colunas, políticas/RLS, invest_invite_get, _invest_pending_legal, _invest_hits_purge, o job do pg_cron, formato de retorno de
--   invest_me/invest_legal_pending/invest_claim, e os grants dos RPCs existentes (reafirmados abaixo). Nenhuma função recebe id de usuário.
-- ORDEM: depois de 20261211100000_invest_acesso_convite_termos.sql (já em produção). Idempotente (create or replace / if not exists).
-- Reverter: supabase/rollback/20261212_invest_aal2_termos_parciais_reverter.sql (o front que envia só um kind e trata mfa_required deve voltar antes ou junto).
-- Conferir em produção antes de aplicar: o formato do claim 'aal' do JWT ('aal1'/'aal2') e o valor de auth.mfa_factors.status ('verified').

-- ---------- (C) índices ----------
create index if not exists invest_invites_open_email_idx on public.invest_invites (lower(btrim(email))) where claimed_at is null;
drop index if exists public.invest_acceptances_user_idx;

-- ---------- (A) exigir aal2 de quem tem fator verificado ----------
create or replace function public._invest_require_aal2()
 returns void
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v_aal text;
begin
  if v_uid is null then return; end if;   -- sem sessão: a RPC chamadora responde 'forbidden'
  v_aal := coalesce(nullif(auth.jwt() ->> 'aal', ''), 'aal1');   -- falha fechada: ausente = aal1
  if v_aal = 'aal2' then return; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified') then
    raise exception 'mfa_required';
  end if;
end $function$;

-- ---------- (D) exigir termos em dia (para as RPCs de dado das Partes 2 a 5) ----------
create or replace function public._invest_require_terms()
 returns void
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.invest_legal_versions where kind = 'terms' and active)
     or not exists (select 1 from public.invest_legal_versions where kind = 'privacy' and active) then raise exception 'terms_unavailable'; end if;
  if public._invest_pending_legal(v_uid) <> '[]'::jsonb then raise exception 'terms_pending'; end if;
end $function$;

-- ---------- (C) claim: linked pelo row_count real ----------
create or replace function public.invest_claim(p_token text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); u record; v_email text; i public.invest_invites%rowtype; r record; v_linked int := 0; v_k int; v_accounts int;
begin
  -- sem _invest_require_aal2() de propósito: ver cabeçalho (o vínculo acontece antes do passo do código).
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
      get diagnostics v_k = row_count;
      update public.invest_invites set claimed_at = now() where party_id = i.party_id;
      v_linked := v_linked + v_k;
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
      get diagnostics v_k = row_count;
      update public.invest_invites set claimed_at = now() where party_id = r.party_id;
      v_linked := v_linked + v_k;
    end loop;
  end if;
  select count(*) into v_accounts from public.invest_accounts where user_id = v_uid;
  return jsonb_build_object('linked', v_linked, 'accounts', v_accounts);
end $function$;

-- ---------- (A) perfil e pendências com aal2 ----------
create or replace function public.invest_me()
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  perform public._invest_require_aal2();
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
  perform public._invest_require_aal2();
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  return public._invest_pending_legal(v_uid);
end $function$;

-- ---------- (A)(B) aceite parcial com aal2 ----------
create or replace function public.invest_accept_terms(p_terms_version text default null, p_privacy_version text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_uid uuid := auth.uid();
begin
  perform public._invest_require_aal2();
  if v_uid is null or not exists (select 1 from public.invest_accounts where user_id = v_uid) then raise exception 'forbidden'; end if;
  if p_terms_version is null and p_privacy_version is null then raise exception 'version_unavailable'; end if;
  if (p_terms_version is not null and not exists (select 1 from public.invest_legal_versions where kind = 'terms' and version = p_terms_version and active))
     or (p_privacy_version is not null and not exists (select 1 from public.invest_legal_versions where kind = 'privacy' and version = p_privacy_version and active)) then
    raise exception 'version_unavailable';   -- nada é gravado se qualquer versão informada for inválida
  end if;
  if p_terms_version is not null then
    insert into public.invest_acceptances (user_id, kind, version) values (v_uid, 'terms', p_terms_version) on conflict (user_id, kind, version) do nothing;
  end if;
  if p_privacy_version is not null then
    insert into public.invest_acceptances (user_id, kind, version) values (v_uid, 'privacy', p_privacy_version) on conflict (user_id, kind, version) do nothing;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('terms', p_terms_version, 'privacy', p_privacy_version)) || jsonb_build_object('pending_legal', public._invest_pending_legal(v_uid));
end $function$;

-- ---------- permissões (explícitas) ----------
revoke all on function public.invest_claim(text) from public, anon;
grant execute on function public.invest_claim(text) to authenticated;
revoke all on function public.invest_me() from public, anon;
grant execute on function public.invest_me() to authenticated;
revoke all on function public.invest_legal_pending() from public, anon;
grant execute on function public.invest_legal_pending() to authenticated;
revoke all on function public.invest_accept_terms(text, text) from public, anon;
grant execute on function public.invest_accept_terms(text, text) to authenticated;
revoke all on function public._invest_require_aal2() from public, anon, authenticated;   -- interna: só é chamada de dentro das RPCs (definer)
revoke all on function public._invest_require_terms() from public, anon, authenticated;
