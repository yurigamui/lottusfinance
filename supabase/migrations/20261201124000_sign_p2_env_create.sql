-- 20261201124000_sign_p2_env_create.sql   (M5 da Parte 2 do Lottus Sign)
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
-- Origem do corpo: sign_env_create de 20261130140000_sign_aal2_demais.sql (vigente), alterado SO no que esta descrito abaixo. Assinatura (p jsonb) returns jsonb igual.
--
-- O que muda em sign_env_create:
--   1. TRAVA POR USUARIO: pg_advisory_xact_lock(hashtextextended('sign_env_create:' || uid, 0)) logo depois do portao e da checagem de e-mail. Serializa o limite
--      diario (30 por 24 h), a cota do plano e a idempotencia. Sem ela, chamadas paralelas furam o limite (o count(*) e a cota rodam sem trava; mesmo padrao do A15-M1).
--   2. IDEMPOTENCIA (P2-02): chave OPCIONAL dentro do jsonb, p->>'idem' (uuid; nao e parametro, para nao criar overload nem mudar a assinatura no PostgREST).
--      Chave repetida do mesmo dono em ate 24 h devolve o MESMO envelope ({id, sha256, replayed: true}) sem consumir cota nem reenviar e-mails; com PDF diferente da
--      primeira vez da erro idem_mismatch; formato invalido da erro invalid_idem. O replay vem ANTES de daily_limit e plan_limit. A chave e por dono.
--      O retorno ganha a chave 'replayed' (false na criacao).
--   3. ON-1: exige perfil completo (_sign_profile_complete) DEPOIS de identity_required. Erro novo: profile_incomplete (a tela leva a #/conta/perfil).
--      MUDANCA DE COMPORTAMENTO: quem hoje envia com perfil incompleto passa a ser recusado. Veja a Verificacao 0 (secao 2 do desenho) antes de aplicar.
--   4. PD-10: nome de signatario por _sign_signer_name_ok (3 a 140, ao menos uma letra, sem caractere invisivel/de controle/marca; NAO exige 2 palavras) e
--      papel (role) por _sign_text_safe. Mesmo erro invalid_signer, agora com DETAIL = posicao (1..10) do signatario. duplicate_signer tambem leva a posicao.
--      O nome gravado do signatario e normalizado (NFC, espacos colapsados). Extensao 4b do desenho: o nome do DOCUMENTO tambem passa por _sign_text_safe (invalid_name).
--   Tudo o mais e identico: mensagens de erro, limites, validacao do PDF, inserts, eventos e notificacoes.
--   O portao _sign_aal_ok continua sendo o primeiro comando.
--
-- ORDEM DE APLICACAO: depois de M1 e M4 (usa _sign_text_safe, _sign_signer_name_ok, _sign_profile_complete e a tabela sign_env_idem). Segue M6.
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; sem \set/begin/commit na migracao).
-- Como reverter: arquivo gerado ANTES de aplicar por scripts/sign-local/gerar-reversao-p2.sh (reversao-p2-m5.sql): devolve a definicao anterior (20261130140000).
--   ORDEM DE REVERSAO: M6, M5, M4, M3, M2, M1 (M5 antes de M4 e M1). O arquivo da 20261130140000 (gerar-reversao-1-6b.sh) so depois de reverter M3 e M5.
-- O que NAO reverte: envelopes criados e chaves gravadas enquanto a M5 vigorou; nomes de signatarios ja gravados em NFC; o efeito do ON-1 sobre quem foi barrado nao e desfeito
--   (so deixa de barrar). Nada e apagado.
--
-- Idempotente: create or replace e revoke/grant repetidos nao mudam nada na 2a execucao.

do $pre$
begin
  if to_regprocedure('public._sign_text_safe(text)') is null or to_regprocedure('public._sign_signer_name_ok(text)') is null
     or to_regprocedure('public._sign_profile_complete(uuid)') is null or to_regclass('public.sign_env_idem') is null
     or to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_quota_check(uuid)') is null
  then
    raise exception 'pre-condicao: aplique a 20261201120000 (M1) e a 20261201123000 (M4) antes da 20261201124000';
  end if;
end $pre$;

create or replace function public.sign_env_create(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $f$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); v_name text := trim(coalesce(p->>'name', ''));
  v_b64 text := regexp_replace(coalesce(p->>'pdf_b64', ''), '\s', '', 'g'); v_raw bytea; v_id uuid; v_sig jsonb; x jsonb; i int := 0;
  v_seq boolean := coalesce((p->>'sequential')::boolean, false); v_days int := least(greatest(coalesce((p->>'expires_days')::int, 30), 1), 90);
  v_emails text[] := '{}'; v_em text; v_first uuid; v_sid uuid;
  v_idem uuid; v_prev public.sign_env_idem; v_sha text; v_role text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sign_env_create:' || v_uid::text, 0));
  if char_length(v_name) < 1 or char_length(v_name) > 140 or not public._sign_text_safe(v_name) then raise exception 'invalid_name'; end if;
  if not exists (select 1 from public.sign_identity i where i.user_id = v_uid and (i.phone_verified_at is not null or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after > now()))) then raise exception 'identity_required'; end if;
  if not public._sign_profile_complete(v_uid) then raise exception 'profile_incomplete'; end if;
  if nullif(p->>'idem', '') is not null then
    if (p->>'idem') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_idem'; end if;
    v_idem := (p->>'idem')::uuid;
    delete from public.sign_env_idem where owner = v_uid and created_at < now() - interval '24 hours';
    select * into v_prev from public.sign_env_idem where owner = v_uid and idem = v_idem;
    if found then
      begin v_sha := encode(sha256(decode(v_b64, 'base64')), 'hex'); exception when others then raise exception 'invalid_pdf'; end;
      if v_sha is distinct from (select e0.sha256 from public.sign_envelopes e0 where e0.id = v_prev.envelope_id) then raise exception 'idem_mismatch'; end if;
      return jsonb_build_object('id', v_prev.envelope_id, 'sha256', v_sha, 'replayed', true);
    end if;
  end if;
  if (select count(*) from public.sign_envelopes where owner = v_uid and created_at > now() - interval '24 hours') >= 30 then raise exception 'daily_limit'; end if;
  perform public._sign_quota_check(v_uid);
  if length(v_b64) < 100 or length(v_b64) > 14500000 then raise exception 'invalid_pdf'; end if;
  begin v_raw := decode(v_b64, 'base64'); exception when others then raise exception 'invalid_pdf'; end;
  if length(v_raw) > 10485760 or convert_from(substring(v_raw from 1 for 5), 'LATIN1') <> '%PDF-' then raise exception 'invalid_pdf'; end if;
  v_sig := coalesce(p->'signers', '[]'::jsonb);
  if jsonb_typeof(v_sig) <> 'array' or jsonb_array_length(v_sig) < 1 or jsonb_array_length(v_sig) > 10 then raise exception 'invalid_signers'; end if;
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1;
    v_em := lower(trim(coalesce(x->>'email', '')));
    v_role := nullif(left(trim(coalesce(x->>'role', '')), 60), '');
    if not public._sign_signer_name_ok(x->>'name') or v_em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or not public._cpf_ok(x->>'cpf')
       or (v_role is not null and not public._sign_text_safe(v_role))
      then raise exception 'invalid_signer' using detail = i::text; end if;
    if v_em = any (v_emails) then raise exception 'duplicate_signer' using detail = i::text; end if;
    v_emails := v_emails || v_em;
  end loop;
  i := 0;
  insert into public.sign_envelopes (owner, owner_name, owner_email, name, message, filename, pdf_b64, pdf_bytes, sha256, sequential, expires_at)
  values (v_uid, public._senv_owner_name(v_uid), v_email, v_name, nullif(left(trim(coalesce(p->>'message', '')), 1000), ''),
    left(coalesce(nullif(trim(p->>'filename'), ''), 'documento.pdf'), 200), v_b64, length(v_raw), encode(sha256(v_raw), 'hex'), v_seq, now() + make_interval(days => v_days))
  returning id into v_id;
  perform public._senv_event(v_id, null, 'created', jsonb_build_object('by', v_email, 'sequential', v_seq));
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1;
    insert into public.sign_env_signers (envelope_id, name, email, cpf, role, sort)
    values (v_id, public._sign_name_norm(normalize(x->>'name', nfc)), lower(trim(x->>'email')), regexp_replace(x->>'cpf', '\D', '', 'g'), nullif(left(trim(coalesce(x->>'role', '')), 60), ''), i)
    returning id into v_sid;
    if v_first is null then v_first := v_sid; end if;
    if not v_seq then perform public._senv_notify(v_sid); end if;
  end loop;
  if v_seq then perform public._senv_notify(v_first); end if;
  if v_idem is not null then insert into public.sign_env_idem (owner, idem, envelope_id) values (v_uid, v_idem, v_id); end if;
  return jsonb_build_object('id', v_id, 'sha256', encode(sha256(v_raw), 'hex'), 'replayed', false);
end $f$;

revoke all on function public.sign_env_create(jsonb) from public, anon;
grant execute on function public.sign_env_create(jsonb) to authenticated;
