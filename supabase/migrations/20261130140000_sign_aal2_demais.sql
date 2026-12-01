-- 20261130140000_sign_aal2_demais.sql
-- Plataforma: Lottus Sign · seção 1.6, ciclo 2 (achado A1): o MFA vale em TODA RPC autenticada do Sign, não só nas 6 da 20261130130000
-- Origem: docs/agente/sign/verificacao-1-6-ciclo-1.md (A1) e auditoria-1-6-ciclo-1.md (A1)
-- Estado: PRONTA, NÃO APLICADA. Testada só no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em produção.
-- Depende de: 20261130130000_sign_aal2.sql (cria _sign_aal_ok) e todas as anteriores.
--
-- O que NÃO reverte:
--   NÃO REVERTE: nada é gravado por esta migração (só funções). Sessões aal1 que já chamaram as RPCs antes não são desfeitas.
--   AVISO DE COMPORTAMENTO: quem tem fator TOTP "verified" e usa token aal1 recebe 'aal2_required' em TODAS as RPCs abaixo. Como o MFA é da CONTA no Supabase Auth
--   (não do Sign), uma plataforma sem a etapa do código (Admin, Partners, Wealth) que chame alguma destas RPCs com token aal1 de quem ligou o MFA no Sign será barrada.
--   Estas RPCs são só do Sign (prefixo sign_*), mas sign_messaging_*, sign_root_* e sign_company_* podem ser chamadas pelo Admin/Partners: conferir antes de aplicar.
--
-- O que faz: as 28 RPCs authenticated abaixo passam a começar por "if not _sign_aal_ok() then raise exception 'aal2_required'". O resto de cada função é idêntico
--   à versão anterior (copiado de pg_get_functiondef). Três funções eram "language sql" (sign_company_requests, sign_contacts_list, sign_otp_delivery) e viraram plpgsql
--   com o mesmo SELECT em "return (...)", para poder levantar o erro.
-- EXCEÇÕES (RPCs authenticated SEM o portão, cada uma justificada; o teste t-seg-db falha se aparecer outra):
--   1. is_staff(): predicado do backoffice, já tem a PRÓPRIA política de MFA (aal2 quando backoffice_settings.require_mfa); sem dado de usuário.
--   2. signature_receipt(uuid): função compartilhada com o Wealth (operações de fundo, _require_company), não é do Sign; o portão quebraria o Wealth, que não tem a etapa do código.
--   3. RPCs por token público (sign_public_*, sign_env_public_*, sign_collection_*, verify_*): o signatário não tem conta nem sessão; o acesso é pelo token do link (anon).
--   4. Funções internas (prefixo _): o esquema as deixa com execute para PUBLIC por padrão. Esta migração REVOGA `_email_funder(jsonb)` de public, anon e authenticated
--      (SECURITY DEFINER que lê funders; era um oráculo de UUID; os chamadores locais são funções DEFINER, que seguem como dono). As funções PURAS (_cnpj_ok, _email_html,
--      _html_escape, _sha256, _sign_mask_phone, _signature_statement) continuam abertas e estão numa lista fechada no teste (PD-9). Conferir em produção quem chama
--      `_email_funder` com papel authenticated antes de aplicar (nenhum chamador no repositório).
--   Continua FORA: a função de borda do certificado (P1.6-02), que não é RPC.
--
-- ORDEM DE APLICAÇÃO: depois da 20261130130000. ORDEM DE REVERSÃO: esta é revertida PRIMEIRO; só depois a 20261130130000 (ver o cabeçalho dela).
-- O QUE NÃO REVERTE (acréscimo): o revoke de _email_funder (a reversão não devolve o execute a authenticated; devolva à mão se algum chamador authenticated aparecer).
-- Como reverter
--   1. ANTES de aplicar, salve as definições atuais FORA do repositório (público): scripts/sign-local/gerar-reversao-1-6b.sh <banco> <arquivo fora do repo>
--   2. Para reverter, execute esse arquivo (devolve as 28 funções, inclusive as 3 que eram sql). Os grants continuam como estão (authenticated).
--
-- Idempotente: create or replace e revoke/grant repetidos não mudam nada na 2ª execução.

CREATE OR REPLACE FUNCTION public.sign_account_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.sign_accounts; v_uid uuid := auth.uid(); v_email text := public._sign_me();
  v_name text := nullif(public._sign_name_norm(p ->> 'name'), ''); v_doc text := regexp_replace(coalesce(p ->> 'doc', ''), '\D', '', 'g'); v_bad jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  if v_doc <> '' and not ((length(v_doc) = 11 and public._cpf_ok(v_doc)) or (length(v_doc) = 14 and public._cnpj_ok(v_doc))) then raise exception 'doc_invalid'; end if;
  a := public._sign_account(v_uid);
  v_bad := public._sign_cpf_guarded_apply(v_uid, v_email, v_name, case when length(v_doc) = 11 then v_doc end);
  if v_bad is not null then return v_bad; end if;
  if v_name is not null then
    update public.crm_leads l set name = pr.full_name, updated_at = now()
      from public.profiles pr where pr.id = v_uid and l.sign_account_id = a.id and nullif(pr.full_name, '') is not null and l.name is distinct from pr.full_name;
  end if;
  return public.sign_plan_state();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_company_decide(p_id uuid, p_approve boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.sign_company_links;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into l from public.sign_company_links where id = p_id and status = 'pending';
  if not found then raise exception 'not_found'; end if;
  if l.company_id is null or not exists (select 1 from public.company_members m where m.company_id = l.company_id and m.user_id = auth.uid() and m.access = 'admin') then raise exception 'forbidden'; end if;
  update public.sign_company_links set status = case when p_approve then 'verified' else 'rejected' end, method = case when p_approve then 'approved' end, decided_at = now(), decided_by = auth.uid() where id = p_id;
  return public.sign_company_requests();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_company_doc_open(p_link uuid, p_src text, p_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.sign_company_links; d public.fund_documents; c public.fund_collections; e public.signature_evidence;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into l from public.sign_company_links where id = p_link and user_id = auth.uid() and status = 'verified';
  if not found or l.company_id is null then raise exception 'forbidden'; end if;
  if p_src = 'doc' then
    select * into d from public.fund_documents where id = p_id::uuid and company_id = l.company_id;
    if not found then raise exception 'not_found'; end if;
    return jsonb_build_object('type', 'text', 'title', d.title, 'body', d.body, 'sha', d.sha256, 'status', d.status, 'signed_at', d.signed_at);
  elsif p_src = 'col' then
    select c.* into c from public.fund_collections c join public.operations o on o.id = c.operation_id where c.id = p_id::uuid and o.company_id = l.company_id;
    if not found then raise exception 'not_found'; end if;
    return jsonb_build_object('type', 'pdf', 'title', coalesce(c.name, c.filename), 'filename', c.filename, 'pdf_b64', c.pdf_b64, 'sha', c.pdf_sha256, 'status', c.status);
  elsif p_src = 'ev' then
    select * into e from public.signature_evidence where id = p_id::bigint and company_id = l.company_id;
    if not found then raise exception 'not_found'; end if;
    return jsonb_build_object('type', 'evidence', 'title', coalesce(e.document ->> 'title', e.kind), 'sha', e.document_hash, 'signer', e.signer_name, 'signed_at', e.signed_at, 'record_hash', e.record_hash, 'ip', e.ip);
  end if;
  raise exception 'not_found';
end $function$;

CREATE OR REPLACE FUNCTION public.sign_company_docs(p_link uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.sign_company_links; v_cnpj text; r jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into l from public.sign_company_links where id = p_link and user_id = auth.uid() and status = 'verified';
  if not found or l.company_id is null then raise exception 'forbidden'; end if;
  select coalesce(jsonb_agg(x order by (x ->> 'at') desc), '[]'::jsonb) into r from (
    select jsonb_build_object('src', 'doc', 'id', d.id, 'title', d.title, 'kind', d.kind, 'status', d.status, 'at', coalesce(d.signed_at, d.sent_at, d.created_at), 'sha', d.sha256, 'signer', d.signer ->> 'name') x
      from public.fund_documents d where d.company_id = l.company_id
    union all
    select jsonb_build_object('src', 'col', 'id', c.id, 'title', coalesce(c.name, c.filename), 'kind', coalesce(c.kind, 'collection'), 'status', c.status, 'at', c.created_at, 'sha', c.pdf_sha256,
        'signers', (select count(*) from public.fund_collection_signers s where s.collection_id = c.id), 'signed', (select count(*) from public.fund_collection_signers s where s.collection_id = c.id and s.status = 'signed'))
      from public.fund_collections c join public.operations o on o.id = c.operation_id where o.company_id = l.company_id
    union all
    select jsonb_build_object('src', 'ev', 'id', e.id, 'title', coalesce(e.document ->> 'title', e.document ->> 'name', e.kind), 'kind', e.kind, 'status', 'signed', 'at', e.signed_at, 'sha', e.document_hash, 'signer', e.signer_name)
      from public.signature_evidence e where e.company_id = l.company_id
  ) q;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.sign_company_link(p_cnpj text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); i public.sign_identity; r jsonb;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  select * into i from public.sign_identity where user_id = v_uid;
  if i.phone_verified_at is null and not (i.cert_verified_at is not null and i.cert_chain_ok) then raise exception 'identity_required'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and coalesce(cpf, '') <> '') then raise exception 'profile_required'; end if;
  r := public._sign_link_try(v_uid, p_cnpj);
  return r || jsonb_build_object('me', public.sign_me());
end $function$;

CREATE OR REPLACE FUNCTION public.sign_company_requests()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  return (
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'cnpj', l.cnpj, 'company', coalesce(c.legal_name, c.trade_name), 'name', pr.full_name, 'email', pr.email, 'cpf', pr.cpf, 'requested_at', l.requested_at) order by l.requested_at), '[]'::jsonb)
  from public.sign_company_links l
  join public.companies c on c.id = l.company_id
  join public.company_members m on m.company_id = c.id and m.user_id = auth.uid() and m.access = 'admin'
  left join public.profiles pr on pr.id = l.user_id
  where l.status = 'pending' and public._sign_me() is not null
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.sign_company_unlink(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  delete from public.sign_company_links where id = p_id and user_id = auth.uid();
  return public.sign_me();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_contact_delete(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  delete from public.sign_contacts where id = p_id and user_id = auth.uid();
  return public.sign_contacts_list();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_contact_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_name text := trim(coalesce(p ->> 'name', '')); v_mail text := lower(trim(coalesce(p ->> 'email', ''))); v_cpf text := regexp_replace(coalesce(p ->> 'cpf', ''), '\D', '', 'g'); v_ph text := regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g');
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  if v_name = '' or length(v_name) > 140 then raise exception 'invalid_name'; end if;
  if v_mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_mail) > 160 then raise exception 'invalid_email'; end if;
  if v_cpf <> '' and not public._cpf_ok(v_cpf) then raise exception 'invalid_cpf'; end if;
  if nullif(p ->> 'id', '') is not null then
    update public.sign_contacts set name = v_name, email = v_mail, cpf = nullif(v_cpf, ''), phone = nullif(v_ph, '') where id = (p ->> 'id')::uuid and user_id = v_uid;
  else
    insert into public.sign_contacts (user_id, name, email, cpf, phone) values (v_uid, v_name, v_mail, nullif(v_cpf, ''), nullif(v_ph, ''))
      on conflict (user_id, email) do update set name = excluded.name, cpf = excluded.cpf, phone = excluded.phone;
  end if;
  return public.sign_contacts_list();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_contacts_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  return (
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email, 'cpf', cpf, 'phone', phone) order by lower(name)), '[]'::jsonb) from public.sign_contacts where user_id = auth.uid() and public._sign_me() is not null
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.sign_env_cancel(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.sign_envelopes;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into e from public.sign_envelopes where id = p_id and owner = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if e.status <> 'open' then raise exception 'not_open'; end if;
  update public.sign_envelopes set status = 'cancelled', cancelled_at = now() where id = e.id;
  update public.sign_env_signers set token_hash = null where envelope_id = e.id and status = 'pending';
  perform public._senv_event(e.id, null, 'cancelled', '{}'::jsonb);
  perform public._send_email(s.email, 'Documento cancelado: ' || e.name,
    public._email_html('Documento cancelado', array['<b>' || public._senv_esc(coalesce(e.owner_name, e.owner_email)) || '</b> cancelou o envio de <b>' || public._senv_esc(e.name) || '</b>. Você não precisa mais assinar.']),
    'O envio de "' || e.name || '" foi cancelado. Você não precisa mais assinar.', 'sign_cancelled', jsonb_build_object('envelope', e.id))
  from public.sign_env_signers s where s.envelope_id = e.id and s.status = 'pending' and s.notified_at is not null;
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_create(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_email text := public._sign_me(); v_name text := trim(coalesce(p->>'name', ''));
  v_b64 text := regexp_replace(coalesce(p->>'pdf_b64', ''), '\s', '', 'g'); v_raw bytea; v_id uuid; v_sig jsonb; x jsonb; i int := 0;
  v_seq boolean := coalesce((p->>'sequential')::boolean, false); v_days int := least(greatest(coalesce((p->>'expires_days')::int, 30), 1), 90);
  v_emails text[] := '{}'; v_em text; v_first uuid; v_sid uuid;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 140 then raise exception 'invalid_name'; end if;
  if not exists (select 1 from public.sign_identity i where i.user_id = v_uid and (i.phone_verified_at is not null or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after > now()))) then raise exception 'identity_required'; end if;
  if (select count(*) from public.sign_envelopes where owner = v_uid and created_at > now() - interval '24 hours') >= 30 then raise exception 'daily_limit'; end if;
  perform public._sign_quota_check(v_uid);
  if length(v_b64) < 100 or length(v_b64) > 14500000 then raise exception 'invalid_pdf'; end if;
  begin v_raw := decode(v_b64, 'base64'); exception when others then raise exception 'invalid_pdf'; end;
  if length(v_raw) > 10485760 or convert_from(substring(v_raw from 1 for 5), 'LATIN1') <> '%PDF-' then raise exception 'invalid_pdf'; end if;
  v_sig := coalesce(p->'signers', '[]'::jsonb);
  if jsonb_typeof(v_sig) <> 'array' or jsonb_array_length(v_sig) < 1 or jsonb_array_length(v_sig) > 10 then raise exception 'invalid_signers'; end if;
  for x in select * from jsonb_array_elements(v_sig) loop
    v_em := lower(trim(coalesce(x->>'email', '')));
    if char_length(trim(coalesce(x->>'name', ''))) < 3 or v_em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or not public._cpf_ok(x->>'cpf') then raise exception 'invalid_signer'; end if;
    if v_em = any (v_emails) then raise exception 'duplicate_signer'; end if;
    v_emails := v_emails || v_em;
  end loop;
  insert into public.sign_envelopes (owner, owner_name, owner_email, name, message, filename, pdf_b64, pdf_bytes, sha256, sequential, expires_at)
  values (v_uid, public._senv_owner_name(v_uid), v_email, v_name, nullif(left(trim(coalesce(p->>'message', '')), 1000), ''),
    left(coalesce(nullif(trim(p->>'filename'), ''), 'documento.pdf'), 200), v_b64, length(v_raw), encode(sha256(v_raw), 'hex'), v_seq, now() + make_interval(days => v_days))
  returning id into v_id;
  perform public._senv_event(v_id, null, 'created', jsonb_build_object('by', v_email, 'sequential', v_seq));
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1;
    insert into public.sign_env_signers (envelope_id, name, email, cpf, role, sort)
    values (v_id, trim(x->>'name'), lower(trim(x->>'email')), regexp_replace(x->>'cpf', '\D', '', 'g'), nullif(left(trim(coalesce(x->>'role', '')), 60), ''), i)
    returning id into v_sid;
    if v_first is null then v_first := v_sid; end if;
    if not v_seq then perform public._senv_notify(v_sid); end if;
  end loop;
  if v_seq then perform public._senv_notify(v_first); end if;
  return jsonb_build_object('id', v_id, 'sha256', encode(sha256(v_raw), 'hex'));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e public.sign_envelopes;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into e from public.sign_envelopes where id = p_id and owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('id', e.id, 'name', e.name, 'message', e.message, 'filename', e.filename, 'sha256', e.sha256, 'sequential', e.sequential, 'owner_name', e.owner_name, 'owner_email', e.owner_email,
    'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end, 'created_at', e.created_at, 'completed_at', e.completed_at, 'expires_at', e.expires_at,
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'cpf', s.cpf, 'role', s.role, 'status', s.status, 'notified_at', s.notified_at, 'viewed_at', s.viewed_at, 'signed_at', s.signed_at,
        'hash', s.signed_hash, 'decline_reason', s.decline_reason, 'ip', s.evidence #>> '{network,ip}', 'user_agent', s.evidence #>> '{network,user_agent}') order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('kind', v.kind, 'at', v.at, 'ip', v.ip, 'signer', (select n.name from public.sign_env_signers n where n.id = v.signer_id), 'hash', v.hash) order by v.id), '[]'::jsonb) from public.sign_env_events v where v.envelope_id = e.id));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := public._sign_me();
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', e.name, 'from', coalesce(e.owner_name, e.owner_email), 'status', s.status,
      'waiting', e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed'),
      'sent_at', coalesce(s.notified_at, e.created_at), 'signed_at', s.signed_at, 'code', left(e.sha256, 24)) order by coalesce(s.signed_at, s.notified_at, e.created_at) desc)
    from public.sign_env_signers s join public.sign_envelopes e on e.id = s.envelope_id
    where lower(s.email) = v_email and ((e.status = 'open' and e.expires_at >= now()) or s.status = 'signed')), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end,
      'created_at', e.created_at, 'completed_at', e.completed_at, 'expires_at', e.expires_at, 'sequential', e.sequential, 'code', left(e.sha256, 24),
      'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'status', s.status, 'signed_at', s.signed_at) order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id))
      order by e.created_at desc)
    from public.sign_envelopes e where e.owner = auth.uid()), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_my_link(p_signer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := public._sign_me(); s public.sign_env_signers; e public.sign_envelopes; v_tok text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  select * into s from public.sign_env_signers where id = p_signer and lower(email) = v_email;
  if not found then raise exception 'not_found'; end if;
  select * into e from public.sign_envelopes where id = s.envelope_id for update;
  if e.status <> 'open' or e.expires_at < now() or s.status <> 'pending' then raise exception 'not_open'; end if;
  if e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed') then raise exception 'not_your_turn'; end if;
  v_tok := 'env_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.sign_env_signers set token_hash = public._sha256(v_tok), attempts = 0 where id = s.id;
  return jsonb_build_object('token', v_tok);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_pdf(p_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select pdf_b64 into v from public.sign_envelopes where id = p_id and owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_remind(p_signer uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select s2.* into s from public.sign_env_signers s2 join public.sign_envelopes e2 on e2.id = s2.envelope_id where s2.id = p_signer and e2.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  select * into e from public.sign_envelopes where id = s.envelope_id for update;
  if e.status <> 'open' or s.status <> 'pending' or e.expires_at < now() then raise exception 'not_open'; end if;
  if s.notified_at is null then raise exception 'not_your_turn'; end if;
  if s.last_remind_at is not null and s.last_remind_at > now() - interval '6 hours' then raise exception 'too_soon'; end if;
  perform public._senv_notify(s.id, true);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_messaging_get()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.sign_messaging_config;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into c from public.sign_messaging_config where id = 1;
  return jsonb_build_object('whatsapp_enabled', c.whatsapp_enabled, 'whatsapp_phone_number_id', c.whatsapp_phone_number_id, 'whatsapp_template', c.whatsapp_template, 'whatsapp_lang', c.whatsapp_lang,
    'whatsapp_api_version', c.whatsapp_api_version, 'has_token', c.whatsapp_secret_id is not null, 'key_hint', c.whatsapp_key_hint, 'sms_enabled', c.sms_enabled, 'sms_provider', c.sms_provider);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_messaging_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.sign_messaging_config; v_tok text := nullif(trim(coalesce(p ->> 'whatsapp_token', '')), ''); v_sid uuid;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into c from public.sign_messaging_config where id = 1;
  v_sid := c.whatsapp_secret_id;
  if v_tok is not null then
    if v_sid is null then v_sid := vault.create_secret(v_tok, 'sign_whatsapp_token_' || substr(md5(random()::text), 1, 8), 'Token da API do WhatsApp (Lottus Sign)');
    else perform vault.update_secret(v_sid, v_tok); end if;
  end if;
  if coalesce((p ->> 'whatsapp_enabled')::boolean, false) and (v_sid is null or coalesce(nullif(trim(p ->> 'whatsapp_phone_number_id'), ''), c.whatsapp_phone_number_id) is null) then raise exception 'whatsapp_incomplete'; end if;
  update public.sign_messaging_config set
    whatsapp_enabled = coalesce((p ->> 'whatsapp_enabled')::boolean, whatsapp_enabled),
    whatsapp_phone_number_id = coalesce(nullif(trim(p ->> 'whatsapp_phone_number_id'), ''), whatsapp_phone_number_id),
    whatsapp_template = coalesce(nullif(trim(p ->> 'whatsapp_template'), ''), whatsapp_template),
    whatsapp_lang = coalesce(nullif(trim(p ->> 'whatsapp_lang'), ''), whatsapp_lang),
    whatsapp_api_version = coalesce(nullif(trim(p ->> 'whatsapp_api_version'), ''), whatsapp_api_version),
    whatsapp_secret_id = v_sid, whatsapp_key_hint = case when v_tok is not null then right(v_tok, 4) else whatsapp_key_hint end,
    sms_enabled = coalesce((p ->> 'sms_enabled')::boolean, sms_enabled), updated_at = now() where id = 1;
  return public.sign_messaging_get();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_my_documents()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := public._sign_me();
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', c.name, 'fund', coalesce(f.trade_name, f.legal_name), 'status', s.status,
        'sent_at', coalesce(s.sent_at, c.created_at), 'signed_at', s.signed_at, 'code', left(c.pdf_sha256, 16)) order by coalesce(s.signed_at, s.sent_at, c.created_at) desc)
    from public.fund_collection_signers s
    join public.fund_collections c on c.id = s.collection_id
    join public.funders f on f.id = c.funder_id
    where lower(s.email) = v_email and not coalesce(s.auto, false) and (c.status = 'open' or s.status = 'signed')
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_my_link(p_signer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text := public._sign_me(); sg public.fund_collection_signers; v_token text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  select s.* into sg from public.fund_collection_signers s join public.fund_collections c on c.id = s.collection_id
   where s.id = p_signer and lower(s.email) = v_email and s.status = 'sent' and c.status = 'open' and not coalesce(s.auto, false);
  if not found then raise exception 'not_found'; end if;
  v_token := 'col_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.fund_collection_signers set token_hash = public._sha256(v_token), attempts = 0 where id = p_signer;
  return jsonb_build_object('token', v_token);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_otp_delivery()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  return (
  select coalesce((select jsonb_build_object('status', o.status, 'channel', o.channel) from public.sign_outbox o where o.user_id = auth.uid() order by o.id desc limit 1), jsonb_build_object('status', 'none'))
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.sign_plan_request(p_plan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.sign_accounts; l public.crm_leads; v_uid uuid := auth.uid(); pl public.sign_plans;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  select * into pl from public.sign_plans where code = p_plan and active; if not found then raise exception 'invalid_plan'; end if;
  a := public._sign_account(v_uid);
  if a.plan = p_plan then raise exception 'same_plan'; end if;
  update public.sign_accounts set plan_requested = p_plan, requested_at = now(), updated_at = now() where id = a.id;
  select * into l from public.crm_leads where sign_account_id = a.id;
  if found then
    update public.crm_leads set attention = true, updated_at = now() where id = l.id;
    perform public._crm_log(l.id, 'system', 'Pediu o plano ' || pl.name, 'Cliente');
  end if;
  return public.sign_plan_state();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_plan_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.sign_accounts; v_uid uuid := auth.uid(); m date := public._sign_month(null); pr public.profiles;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  a := public._sign_account(v_uid);
  select * into pr from public.profiles where id = v_uid;
  return jsonb_build_object(
    'account', jsonb_build_object('id', a.id, 'name', nullif(pr.full_name, ''), 'doc', nullif(pr.cpf, ''), 'plan', a.plan, 'cycle', a.cycle, 'plan_requested', a.plan_requested, 'requested_at', a.requested_at, 'status', a.status, 'custom_price', a.custom_price),
    'usage', public._sign_calc(a, m),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'price_month', price_month, 'docs_included', docs_included, 'extra_doc_price', extra_doc_price) order by sort), '[]'::jsonb) from public.sign_plans where active),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('month', d, 'used', public._sign_used(v_uid, d)) order by d desc), '[]'::jsonb) from (select (m - make_interval(months => g))::date d from generate_series(0, 5) g) q));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_root_add(p_name text, p_pem text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_b64 text; v_der bytea;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_pem !~ '-----BEGIN CERTIFICATE-----' then raise exception 'invalid_pem'; end if;
  v_b64 := regexp_replace(regexp_replace(p_pem, '-----(BEGIN|END) CERTIFICATE-----', '', 'g'), '\s', '', 'g');
  v_der := decode(v_b64, 'base64');
  insert into public.sign_trusted_roots (name, pem, sha256, added_by) values (left(trim(p_name), 120), trim(p_pem), encode(extensions.digest(v_der, 'sha256'), 'hex'), auth.uid()) on conflict (sha256) do nothing;
  return public.sign_roots_list();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_root_toggle(p_id uuid, p_active boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if not public.is_staff() then raise exception 'forbidden'; end if;
  update public.sign_trusted_roots set active = p_active where id = p_id;
  return public.sign_roots_list();
end $function$;

CREATE OR REPLACE FUNCTION public.sign_roots_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sha256', sha256, 'active', active, 'created_at', created_at) order by name), '[]'::jsonb) from public.sign_trusted_roots);
end $function$;

revoke all on function public.sign_account_save(jsonb) from public, anon;
revoke all on function public.sign_company_decide(uuid,boolean) from public, anon;
revoke all on function public.sign_company_doc_open(uuid,text,text) from public, anon;
revoke all on function public.sign_company_docs(uuid) from public, anon;
revoke all on function public.sign_company_link(text) from public, anon;
revoke all on function public.sign_company_requests() from public, anon;
revoke all on function public.sign_company_unlink(uuid) from public, anon;
revoke all on function public.sign_contact_delete(uuid) from public, anon;
revoke all on function public.sign_contact_save(jsonb) from public, anon;
revoke all on function public.sign_contacts_list() from public, anon;
revoke all on function public.sign_env_cancel(uuid) from public, anon;
revoke all on function public.sign_env_create(jsonb) from public, anon;
revoke all on function public.sign_env_get(uuid) from public, anon;
revoke all on function public.sign_env_inbox() from public, anon;
revoke all on function public.sign_env_list() from public, anon;
revoke all on function public.sign_env_my_link(uuid) from public, anon;
revoke all on function public.sign_env_pdf(uuid) from public, anon;
revoke all on function public.sign_env_remind(uuid) from public, anon;
revoke all on function public.sign_messaging_get() from public, anon;
revoke all on function public.sign_messaging_save(jsonb) from public, anon;
revoke all on function public.sign_my_documents() from public, anon;
revoke all on function public.sign_my_link(uuid) from public, anon;
revoke all on function public.sign_otp_delivery() from public, anon;
revoke all on function public.sign_plan_request(text) from public, anon;
revoke all on function public.sign_plan_state() from public, anon;
revoke all on function public.sign_root_add(text,text) from public, anon;
revoke all on function public.sign_root_toggle(uuid,boolean) from public, anon;
revoke all on function public.sign_roots_list() from public, anon;
grant execute on function public.sign_account_save(jsonb) to authenticated;
grant execute on function public.sign_company_decide(uuid,boolean) to authenticated;
grant execute on function public.sign_company_doc_open(uuid,text,text) to authenticated;
grant execute on function public.sign_company_docs(uuid) to authenticated;
grant execute on function public.sign_company_link(text) to authenticated;
grant execute on function public.sign_company_requests() to authenticated;
grant execute on function public.sign_company_unlink(uuid) to authenticated;
grant execute on function public.sign_contact_delete(uuid) to authenticated;
grant execute on function public.sign_contact_save(jsonb) to authenticated;
grant execute on function public.sign_contacts_list() to authenticated;
grant execute on function public.sign_env_cancel(uuid) to authenticated;
grant execute on function public.sign_env_create(jsonb) to authenticated;
grant execute on function public.sign_env_get(uuid) to authenticated;
grant execute on function public.sign_env_inbox() to authenticated;
grant execute on function public.sign_env_list() to authenticated;
grant execute on function public.sign_env_my_link(uuid) to authenticated;
grant execute on function public.sign_env_pdf(uuid) to authenticated;
grant execute on function public.sign_env_remind(uuid) to authenticated;
grant execute on function public.sign_messaging_get() to authenticated;
grant execute on function public.sign_messaging_save(jsonb) to authenticated;
grant execute on function public.sign_my_documents() to authenticated;
grant execute on function public.sign_my_link(uuid) to authenticated;
grant execute on function public.sign_otp_delivery() to authenticated;
grant execute on function public.sign_plan_request(text) to authenticated;
grant execute on function public.sign_plan_state() to authenticated;
grant execute on function public.sign_root_add(text,text) to authenticated;
grant execute on function public.sign_root_toggle(uuid,boolean) to authenticated;
grant execute on function public.sign_roots_list() to authenticated;

-- B1 (ciclo 3): funções internas que não podem ser chamadas pelo cliente
revoke all on function public._email_funder(jsonb) from public, anon, authenticated;
