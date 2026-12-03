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
--   5. (ciclo 2, M-2) IMPRESSAO DIGITAL do payload: sign_env_idem.payload_hash = sha256 de {sha256 do PDF, nome do documento, mensagem, signatarios normalizados (nome NFC,
--      e-mail minusculo, CPF so digitos, papel), sequential, expires_days}; signatarios na ordem dada se sequential, senao ordenados por e-mail. Replay so se igual; senao idem_mismatch.
--   6. (ciclo 2, B-1/B-2) TAMANHOS antes de regex/decode/hash: nome do documento (140), mensagem bruta (10.000, erro novo invalid_message), pdf_b64 bruto (15.000.000, invalid_pdf),
--      por signatario nome (400), e-mail (320), papel (200), CPF (40) = invalid_signer com detail. Valem tambem no replay: a validacao do PDF e dos signatarios agora vem ANTES da
--      chave e dos limites (daily_limit/plan_limit passam a vir depois de invalid_pdf/invalid_signer/invalid_signers; o resto da ordem e igual).
--   7. (ciclo 2, B-6) expires_days e sequential invalidos: invalid_expires e invalid_sequential, sem repetir o valor digitado (antes: 22P02 com o valor no texto).
--      expires_days aceita inteiro (numero ou texto de ate 9 digitos), fora de 1..90 continua sendo ajustado; sequential aceita booleano ou "true"/"false".
--   9. (pacote C2 da 2.2, 03/12/2026, C2-03) o filename e normalizado no servidor (remove, nao recusa) em vez de so trim; o cliente e o servidor deixam de divergir em TAB/NBSP/quebra de linha.
--      Ciclo 2 da 2.6 (auditoria B-6): NBSP e demais espacos Unicode viram espaco comum e as marcas combinantes sao preservadas (nao usa mais _sign_text_safe).
--      Editada NO LUGAR (nunca aplicada fora do Postgres local; decisao do Maestro, registrada em decisoes.md). Mesmo risco de idem_mismatch descrito no item 8 para bancos locais antigos.
--   8. (ciclo 2 da 2.3-2.5, C2b-4, auditoria B-1) a impressao digital passa a incluir o filename COMO SERA GRAVADO (trim, vazio vira 'documento.pdf', corte em 200 caracteres):
--      mesma idem e mesmo corpo com filename diferente da idem_mismatch (antes devolvia o envelope antigo com replayed:true). Editada NO LUGAR porque a M5 nao foi aplicada
--      fora do Postgres local. RISCO: linhas de sign_env_idem criadas por uma versao ANTERIOR desta M5 (so em banco local que a tenha aplicado) tem payload_hash sem o
--      filename e dariam idem_mismatch no replay por ate 24 h (o front troca a chave e pode criar 1 envelope a mais nessa janela). Em banco novo nao ha efeito.
--  10. (ciclo 3 da 2.6, N-03) o filename PRESERVA U+200C (ZWNJ) e U+200D (ZWJ) quando estao ENTRE dois caracteres visiveis (persa, emoji de familia, conjuntos indianos); os que
--      ficam no inicio, no fim, ao lado de espaco ou de outro ZW sao removidos, como os demais invisiveis perigosos (U+200B, bidi, BOM...). Tambem saem os preenchimentos Hangul
--      invisiveis U+115F, U+3164 e U+FFA0 (spoofing visual do nome). Nao removidos de proposito: U+1160 e U+2800 (uso legitimo em Hangul antigo e em braille).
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
  v_b64 text; v_raw bytea; v_id uuid; v_sig jsonb; x jsonb; i int := 0;
  v_seq boolean := false; v_days int := 30; v_ed jsonb; v_sq jsonb;
  v_emails text[] := '{}'; v_em text; v_first uuid; v_sid uuid;
  v_idem uuid; v_prev public.sign_env_idem; v_sha text; v_role text; v_msg text; v_arr jsonb := '[]'::jsonb; v_fp text; v_fn text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_uid is null or v_email is null then raise exception 'email_not_confirmed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sign_env_create:' || v_uid::text, 0));
  -- TAMANHOS ANTES DE QUALQUER CUSTO (ciclo 2, B-1/B-2): nada de regex, decode ou hash sobre entrada sem teto
  if char_length(v_name) < 1 or char_length(v_name) > 140 or not public._sign_text_safe(v_name) then raise exception 'invalid_name'; end if;
  if char_length(coalesce(p->>'message', '')) > 10000 then raise exception 'invalid_message'; end if;
  if length(coalesce(p->>'pdf_b64', '')) > 15000000 then raise exception 'invalid_pdf'; end if;
  if not exists (select 1 from public.sign_identity i where i.user_id = v_uid and (i.phone_verified_at is not null or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after > now()))) then raise exception 'identity_required'; end if;
  if not public._sign_profile_complete(v_uid) then raise exception 'profile_incomplete'; end if;
  -- parametros opcionais (ciclo 2, B-6): erro tratado, sem repetir o valor digitado
  v_sq := p->'sequential';
  if v_sq is not null and jsonb_typeof(v_sq) <> 'null' then
    if jsonb_typeof(v_sq) = 'boolean' then v_seq := (v_sq #>> '{}')::boolean;
    elsif jsonb_typeof(v_sq) = 'string' and lower(v_sq #>> '{}') in ('true', 'false') then v_seq := (v_sq #>> '{}')::boolean;
    else raise exception 'invalid_sequential'; end if;
  end if;
  v_ed := p->'expires_days';
  if v_ed is not null and jsonb_typeof(v_ed) <> 'null' then
    if jsonb_typeof(v_ed) in ('number', 'string') and (v_ed #>> '{}') ~ '^-?[0-9]{1,9}$' then v_days := least(greatest((v_ed #>> '{}')::int, 1), 90);
    else raise exception 'invalid_expires'; end if;
  end if;
  v_b64 := regexp_replace(coalesce(p->>'pdf_b64', ''), '\s', '', 'g');
  if length(v_b64) < 100 or length(v_b64) > 14500000 then raise exception 'invalid_pdf'; end if;
  begin v_raw := decode(v_b64, 'base64'); exception when others then raise exception 'invalid_pdf'; end;
  if length(v_raw) > 10485760 or convert_from(substring(v_raw from 1 for 5), 'LATIN1') <> '%PDF-' then raise exception 'invalid_pdf'; end if;
  v_sha := encode(sha256(v_raw), 'hex');
  v_sig := coalesce(p->'signers', '[]'::jsonb);
  if jsonb_typeof(v_sig) <> 'array' or jsonb_array_length(v_sig) < 1 or jsonb_array_length(v_sig) > 10 then raise exception 'invalid_signers'; end if;
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1;
    if jsonb_typeof(x) <> 'object' or char_length(coalesce(x->>'name', '')) > 400 or char_length(coalesce(x->>'email', '')) > 320
       or char_length(coalesce(x->>'role', '')) > 200 or char_length(coalesce(x->>'cpf', '')) > 40
      then raise exception 'invalid_signer' using detail = i::text; end if;
    v_em := lower(trim(coalesce(x->>'email', '')));
    v_role := nullif(left(trim(coalesce(x->>'role', '')), 60), '');
    if not public._sign_signer_name_ok(x->>'name') or v_em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or not public._cpf_ok(x->>'cpf')
       or (v_role is not null and not public._sign_text_safe(v_role))
      then raise exception 'invalid_signer' using detail = i::text; end if;
    if v_em = any (v_emails) then raise exception 'duplicate_signer' using detail = i::text; end if;
    v_emails := v_emails || v_em;
    v_arr := v_arr || jsonb_build_array(jsonb_build_object('name', public._sign_name_norm(normalize(x->>'name', nfc)), 'email', v_em,
      'cpf', regexp_replace(x->>'cpf', '\D', '', 'g'), 'role', v_role));
  end loop;
  v_msg := nullif(left(trim(coalesce(p->>'message', '')), 1000), '');
  -- impressao digital canonica de TODO o payload relevante (ciclo 2, M-2): sequencial mantem a ordem; senao os signatarios entram ordenados por e-mail
  if not v_seq then v_arr := (select jsonb_agg(s order by s->>'email') from jsonb_array_elements(v_arr) s); end if;
  -- C2-03 (A-2 e B-07) e ciclo 2 da 2.6 (auditoria B-6): o nome do arquivo e normalizado NO SERVIDOR antes de entrar na impressao digital e na tabela: NFC; espacos Unicode (Zs: NBSP,
  -- U+2000 a U+200A, U+202F, U+205F, U+3000, U+1680) viram o espaco comum; REMOVE (nao recusa) controle (Cc: TAB, LF, CR), formatacao invisivel (Cf: U+202E e demais bidi, largura zero, BOM,
  -- tags), separadores de linha e paragrafo, uso privado e nao-caracteres. MARCAS COMBINANTES SAO PRESERVADAS (hindi, tailandes, hebraico, arabe e acentos nao compostos). Ja NAO usa
  -- _sign_text_safe (essa classe, identica a _sign_name_ok, e para NOMES de pessoas e tambem remove marcas). btrim de espacos; vazio vira 'documento.pdf'; corte em 200. Entrada limitada a 1000 antes.
  v_fn := left(coalesce(nullif(btrim(regexp_replace(regexp_replace(regexp_replace(normalize(left(coalesce(p->>'filename', ''), 1000), nfc),
    '[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]', ' ', 'g'),
    '[\u0001-\u001F\u007F-\u009F\u00AD\u0600-\u0605\u061C\u06DD\u070F\u08E2\u115F\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\u3164\uE000-\uF8FF\uFDD0-\uFDEF\uFEFF\uFFA0\uFFF9-\uFFFB\uFFFE\uFFFF\U000110BD\U000110CD\U00013430-\U0001343F\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E007F\U000F0000-\U0010FFFF]', '', 'g'),
    '(?<![^\s\u200C\u200D])[\u200C\u200D]|[\u200C\u200D](?![^\s\u200C\u200D])', '', 'g'), ' '), ''), 'documento.pdf'), 200); -- C2b-4: o nome do arquivo COMO SERA GRAVADO entra na impressao digital
  v_fp := encode(sha256(convert_to(jsonb_build_object('pdf', v_sha, 'name', v_name, 'filename', v_fn, 'message', v_msg, 'sequential', v_seq, 'expires_days', v_days, 'signers', v_arr)::text, 'UTF8')), 'hex');
  if nullif(p->>'idem', '') is not null then
    if char_length(p->>'idem') > 64 or (p->>'idem') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_idem'; end if;
    v_idem := (p->>'idem')::uuid;
    delete from public.sign_env_idem where owner = v_uid and created_at < now() - interval '24 hours';
    select * into v_prev from public.sign_env_idem where owner = v_uid and idem = v_idem;
    if found then
      if v_prev.payload_hash is distinct from v_fp then raise exception 'idem_mismatch'; end if;
      return jsonb_build_object('id', v_prev.envelope_id, 'sha256', v_sha, 'replayed', true);
    end if;
  end if;
  if (select count(*) from public.sign_envelopes where owner = v_uid and created_at > now() - interval '24 hours') >= 30 then raise exception 'daily_limit'; end if;
  perform public._sign_quota_check(v_uid);
  insert into public.sign_envelopes (owner, owner_name, owner_email, name, message, filename, pdf_b64, pdf_bytes, sha256, sequential, expires_at)
  values (v_uid, public._senv_owner_name(v_uid), v_email, v_name, v_msg,
    v_fn, v_b64, length(v_raw), v_sha, v_seq, now() + make_interval(days => v_days))
  returning id into v_id;
  perform public._senv_event(v_id, null, 'created', jsonb_build_object('by', v_email, 'sequential', v_seq));
  i := 0;
  for x in select * from jsonb_array_elements(v_sig) loop
    i := i + 1;
    insert into public.sign_env_signers (envelope_id, name, email, cpf, role, sort)
    values (v_id, public._sign_name_norm(normalize(x->>'name', nfc)), lower(trim(x->>'email')), regexp_replace(x->>'cpf', '\D', '', 'g'), nullif(left(trim(coalesce(x->>'role', '')), 60), ''), i)
    returning id into v_sid;
    if v_first is null then v_first := v_sid; end if;
    if not v_seq then perform public._senv_notify(v_sid); end if;
  end loop;
  if v_seq then perform public._senv_notify(v_first); end if;
  if v_idem is not null then insert into public.sign_env_idem (owner, idem, envelope_id, payload_hash) values (v_uid, v_idem, v_id, v_fp); end if;
  return jsonb_build_object('id', v_id, 'sha256', v_sha, 'replayed', false);
end $f$;

revoke all on function public.sign_env_create(jsonb) from public, anon;
grant execute on function public.sign_env_create(jsonb) to authenticated;
