-- 20261130130000_sign_aal2.sql
-- Plataforma: Lottus Sign · seção 1.6 (Segurança da conta), decisão D5: o MFA também vale no servidor
-- Origem: docs/agente/sign/secao-1-6-seguranca-da-conta.md (D5, AC13)
-- Estado: PRONTA, NÃO APLICADA. Testada só no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em produção.
-- Depende de: 20261126120000 a 20261130120000 já aplicadas. Exige a tabela auth.mfa_factors do Supabase Auth (existe em produção; no local é um stub do prelúdio).
--
-- O que NÃO reverte:
--   NÃO REVERTE: nada é gravado por esta migração (só funções). Sessões aal1 que já chamaram as RPCs antes não são desfeitas.
--   AVISO DE COMPORTAMENTO: com a migração aplicada, quem tem fator TOTP "verified" e usa token aal1 recebe 'aal2_required' nas 6 RPCs abaixo
--   (o front leva ao código). Habilitar MFA no painel do Auth (P1.6-04) e a borda do certificado (P1.6-02) continuam pendentes.
--
-- O que faz
--   1. _sign_aal_ok(): true se o JWT tem aal = 'aal2' OU o usuário não tem fator com status 'verified' em auth.mfa_factors. Interna, sem grant.
--   2. sign_me, sign_profile_save, sign_phone_send, sign_phone_verify, sign_cert_challenge e sign_onboarding_done começam por
--      "if not _sign_aal_ok() then raise exception 'aal2_required'". Todo o resto de cada função é idêntico à versão anterior.
--      NÃO cobertas (fora do escopo da spec): sign_account_save, sign_plan_state, sign_env_* (pendência P1.6-05).
--
-- ORDEM DE APLICAÇÃO: depois da 20261130120000 e ANTES da 20261130140000 (esta usa a _sign_aal_ok criada aqui).
-- ORDEM DE REVERSÃO (ao contrário): reverta PRIMEIRO a 20261130140000 e só depois esta. Reverter só esta com a 140000 aplicada faria o `drop function _sign_aal_ok`
--   deixar as 28 RPCs da 140000 falhando com "function public._sign_aal_ok() does not exist" (queda total do Sign, também para quem não tem MFA).
--   O arquivo de reversão gerado por gerar-reversao-1-6.sh RECUSA rodar (exceção no início, nada alterado) enquanto houver RPC fora das 6 que chame _sign_aal_ok.
-- Como reverter
--   1. ANTES de aplicar, salve as definições atuais FORA do repositório (público): scripts/sign-local/gerar-reversao-1-6.sh <banco> <arquivo fora do repo>
--   2. Para reverter, execute esse arquivo (devolve as 6 funções e remove _sign_aal_ok). Os grants continuam como estão (authenticated).
--
-- Idempotente: create or replace e revoke/grant repetidos não mudam nada na 2ª execução.

create or replace function public._sign_aal_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;


CREATE OR REPLACE FUNCTION public.sign_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := public._sign_me(); v_uid uuid := auth.uid(); i public.sign_identity; p public.profiles; u auth.users; c public.sign_messaging_config;
  v_cert boolean; v_valid boolean;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  select * into i from public.sign_identity where user_id = v_uid;
  select * into p from public.profiles where id = v_uid;
  select * into u from auth.users where id = v_uid;
  select * into c from public.sign_messaging_config where id = 1;
  v_cert := i.cert_verified_at is not null and i.cert_chain_ok;           -- há certificado vinculado
  v_valid := v_cert and i.cert_not_after is not null and i.cert_not_after > now();  -- e ele ainda vale (RN9)
  return jsonb_build_object('email', v_email,
    'name', nullif(p.full_name, ''),
    'cpf', nullif(p.cpf, ''),
    'name_hint', nullif(left(public._sign_name_norm(u.raw_user_meta_data ->> 'name'), 140), ''),
    'phone', coalesce(i.phone, nullif(p.phone, '')),
    'phone_verified', i.phone_verified_at is not null, 'phone_verified_at', i.phone_verified_at,
    'contact_kind', case when i.phone_verified_at is null then null when i.phone_channel = 'email' then 'email' else 'phone' end,
    'cert', case when v_valid then jsonb_build_object('subject', public._sign_mask_cpf_text(i.cert_subject), 'issuer', i.cert_issuer, 'cpf', i.cert_cpf, 'cnpj', i.cert_cnpj, 'not_after', i.cert_not_after, 'verified_at', i.cert_verified_at, 'serial', i.cert_serial) end,
    'otp_retry_after', case when i.otp_locked_until > now() then greatest(1, ceil(extract(epoch from (i.otp_locked_until - now())))::integer) end,
    'cert_expired', (v_cert and not v_valid),
    'cert_expired_at', case when v_cert and not v_valid then i.cert_not_after end,
    'verified', (i.phone_verified_at is not null or v_valid),
    'onboarding_done', coalesce(i.onboarding_done, false),
    'channels', jsonb_build_object('email', true, 'sms', false, 'whatsapp', coalesce(c.whatsapp_enabled, false)),
    'cert_pending', (i.cert_verified_at is not null and not i.cert_chain_ok), 'companies', public._sign_companies_json(v_uid),
    'cpf_locked', public._sign_cpf_locked(v_uid),
    'profile_complete', (public._sign_name_ok(p.full_name) and public._cpf_ok(p.cpf)));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_profile_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); v_bad jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  -- o uid vem só do token; qualquer id/user_id no payload é ignorado
  v_bad := public._sign_cpf_guarded_apply(v_uid, v_email, coalesce(p ->> 'name', ''), coalesce(p ->> 'cpf', ''));
  if v_bad is not null then return v_bad; end if;
  return public.sign_me();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_phone_send(p_phone text, p_channel text DEFAULT 'email'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); v_ch text := lower(btrim(coalesce(p_channel, 'email')));
  v_ph text := public._sign_phone_norm(p_phone); v_dest text; cfg public.sign_messaging_config; i public.sign_identity;
  v_code text; v_oid uuid := gen_random_uuid(); v_n integer; v_at timestamptz; v_ob bigint;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  if v_ch not in ('email', 'whatsapp') then raise exception 'invalid_channel'; end if;
  select * into cfg from public.sign_messaging_config where id = 1;
  if v_ch = 'whatsapp' then
    if not coalesce(cfg.whatsapp_enabled, false) then return jsonb_build_object('ok', false, 'error', 'channel_unavailable'); end if;
    if v_ph is null or v_ph !~ '^55[1-9][0-9][2-9][0-9]{7,8}$' then raise exception 'invalid_input'; end if;
  end if;
  v_dest := case when v_ch = 'email' then v_email else v_ph end;
  -- uma linha de identidade por usuário; trava a linha para os limites valerem sob chamadas simultâneas
  insert into public.sign_identity (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into i from public.sign_identity where user_id = v_uid for update;
  if i.otp_locked_until is not null and i.otp_locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'otp_locked', 'retry_after', greatest(1, ceil(extract(epoch from (i.otp_locked_until - now())))::integer));
  end if;
  if v_ch = 'whatsapp' and exists (select 1 from public.sign_identity x where x.phone = v_ph and x.phone_verified_at is not null and x.user_id <> v_uid) then
    return jsonb_build_object('ok', false, 'error', 'phone_in_use');
  end if;
  select count(*) into v_n from public.sign_otps where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_n >= 3 then
    select created_at into v_at from public.sign_otps where user_id = v_uid and created_at > now() - interval '1 hour' order by created_at desc offset 2 limit 1;
    return jsonb_build_object('ok', false, 'error', 'too_many', 'retry_after', greatest(1, ceil(extract(epoch from (v_at + interval '1 hour' - now())))::integer));
  end if;
  select max(created_at) into v_at from public.sign_otps where user_id = v_uid and created_at > now() - interval '30 seconds';
  if v_at is not null then
    return jsonb_build_object('ok', false, 'error', 'too_soon', 'retry_after', greatest(1, ceil(extract(epoch from (v_at + interval '30 seconds' - now())))::integer));
  end if;
  -- V6-03: nada em sign_identity (phone, phone_verified_at, phone_channel) muda aqui; só vale o novo contato depois de confirmado
  update public.sign_otps set consumed_at = now() where user_id = v_uid and consumed_at is null;
  v_code := lpad((abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into public.sign_otps (id, user_id, purpose, channel, destination, code_hash, expires_at)
    values (v_oid, v_uid, 'phone_verify', v_ch, v_dest, encode(extensions.digest(v_code || ':' || v_uid::text || ':' || v_oid::text, 'sha256'), 'hex'), now() + interval '10 minutes');
  insert into public.sign_outbox (user_id, channel, destination, template, params)
    values (v_uid, v_ch, v_dest, 'otp', jsonb_build_object('code', v_code, 'minutes', 10, 'otp_id', v_oid)) returning id into v_ob;
  perform public._call_function('sign-messenger', jsonb_build_object('outbox_id', v_ob));
  -- no 3º envio da hora, informa quando o limite libera (o mais antigo dos 3 sai da janela)
  if v_n + 1 >= 3 then
    select created_at into v_at from public.sign_otps where user_id = v_uid and created_at > now() - interval '1 hour' order by created_at desc offset 2 limit 1;
  else v_at := null; end if;
  return jsonb_build_object('ok', true, 'channel', v_ch, 'to', case when v_ch = 'email' then public._sign_mask_email(v_dest) else public._sign_mask_phone(v_dest) end,
    'expires_in', 600, 'resend_after', 30, 'sends_left', 3 - (v_n + 1),
    'limit_retry_after', case when v_at is not null then greatest(1, ceil(extract(epoch from (v_at + interval '1 hour' - now())))::integer) end);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_phone_verify(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); o public.sign_otps; i public.sign_identity;
  v_code text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g'); v_att integer;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  if length(v_code) <> 6 then raise exception 'invalid_input'; end if;
  perform 1 from public.profiles where id = v_uid for update;            -- 1º: profiles
  select * into i from public.sign_identity where user_id = v_uid for update;   -- 2º: sign_identity
  if i.otp_locked_until is not null and i.otp_locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'otp_locked', 'retry_after', greatest(1, ceil(extract(epoch from (i.otp_locked_until - now())))::integer));
  end if;
  select * into o from public.sign_otps where user_id = v_uid and purpose = 'phone_verify' and consumed_at is null order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'otp_not_found'); end if;
  if o.expires_at < now() or o.attempts >= 5 then return jsonb_build_object('ok', false, 'error', 'otp_expired'); end if;
  if o.code_hash <> encode(extensions.digest(v_code || ':' || v_uid::text || ':' || o.id::text, 'sha256'), 'hex') then
    -- S-05: a tentativa é gravada e a função RETORNA (sem exceção), por isso a gravação não é desfeita
    v_att := o.attempts + 1;
    update public.sign_otps set attempts = v_att where id = o.id;
    if v_att >= 5 then
      insert into public.sign_identity (user_id, otp_locked_until) values (v_uid, now() + interval '30 minutes')
        on conflict (user_id) do update set otp_locked_until = excluded.otp_locked_until, updated_at = now();
      return jsonb_build_object('ok', false, 'error', 'otp_locked', 'remaining', 0, 'retry_after', 1800);
    end if;
    return jsonb_build_object('ok', false, 'error', 'otp_invalid', 'remaining', 5 - v_att);
  end if;
  update public.sign_otps set consumed_at = now() where id = o.id;
  -- V6-03: só agora o NOVO contato vira o verificado (phone, phone_verified_at e phone_channel do novo contato)
  if o.channel = 'email' then
    insert into public.sign_identity (user_id, phone_verified_at, phone_channel) values (v_uid, now(), 'email')
      on conflict (user_id) do update set phone_verified_at = now(), phone_channel = 'email', otp_locked_until = null, updated_at = now();
  else
    insert into public.sign_identity (user_id, phone, phone_verified_at, phone_channel) values (v_uid, o.destination, now(), o.channel)
      on conflict (user_id) do update set phone = excluded.phone, phone_verified_at = now(), phone_channel = excluded.phone_channel, otp_locked_until = null, updated_at = now();
    update public.profiles set phone = o.destination, updated_at = now() where id = v_uid;
  end if;
  return public.sign_me() || jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_cert_challenge()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_n text := encode(extensions.gen_random_bytes(24), 'hex'); v_cnt integer; v_at timestamptz;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and nullif(cpf, '') is not null) then return jsonb_build_object('ok', false, 'error', 'cpf_required'); end if;
  perform pg_advisory_xact_lock(hashtextextended('sign_cert_challenge:' || v_uid::text, 0));
  delete from public.sign_cert_challenges where user_id = v_uid and created_at < now() - interval '1 hour';   -- o histórico da hora fica (serve ao limite)
  select count(*) into v_cnt from public.sign_cert_challenges where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_cnt >= 10 then
    select created_at into v_at from public.sign_cert_challenges where user_id = v_uid and created_at > now() - interval '1 hour' order by created_at desc offset 9 limit 1;
    return jsonb_build_object('ok', false, 'error', 'too_many', 'retry_after', greatest(1, ceil(extract(epoch from (v_at + interval '1 hour' - now())))::integer));
  end if;
  insert into public.sign_cert_challenges (nonce, user_id, expires_at) values (v_n, v_uid, now() + interval '5 minutes');
  return jsonb_build_object('ok', true, 'nonce', v_n, 'text', 'Lottus Sign - vínculo de certificado digital. Código: ' || v_n, 'expires_in', 300,
    'roots_loaded', exists (select 1 from public.sign_trusted_roots where active));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_onboarding_done()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); p public.profiles; i public.sign_identity; v_perfil boolean; v_ident boolean;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  select * into p from public.profiles where id = v_uid;
  select * into i from public.sign_identity where user_id = v_uid;
  v_perfil := coalesce(public._sign_name_ok(p.full_name) and public._cpf_ok(p.cpf), false);
  v_ident := coalesce(i.phone_verified_at is not null or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after is not null and i.cert_not_after > now()), false);
  if not v_perfil or not v_ident then raise exception 'onboarding_incomplete'; end if;
  insert into public.sign_identity (user_id, onboarding_done) values (v_uid, true)
    on conflict (user_id) do update set onboarding_done = true, updated_at = now();
  return public.sign_me();
end $function$;

revoke all on function public._sign_aal_ok() from public, anon, authenticated;
revoke all on function public.sign_me() from public, anon;
revoke all on function public.sign_profile_save(jsonb) from public, anon;
revoke all on function public.sign_phone_send(text, text) from public, anon;
revoke all on function public.sign_phone_verify(text) from public, anon;
revoke all on function public.sign_cert_challenge() from public, anon;
revoke all on function public.sign_onboarding_done() from public, anon;
grant execute on function public.sign_me() to authenticated;
grant execute on function public.sign_profile_save(jsonb) to authenticated;
grant execute on function public.sign_phone_send(text, text) to authenticated;
grant execute on function public.sign_phone_verify(text) to authenticated;
grant execute on function public.sign_cert_challenge() to authenticated;
grant execute on function public.sign_onboarding_done() to authenticated;
