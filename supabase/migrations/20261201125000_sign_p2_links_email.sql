-- 20261201125000_sign_p2_links_email.sql   (M6 da Parte 2 do Lottus Sign)
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
-- Origem dos corpos: definicoes vigentes de sign_env_public_decline e sign_env_public_submit no esquema exportado de producao (leitura de 24/11/2026; nenhuma
--   migracao do repositorio as redefine). Copiadas SEM alteracao, exceto o literal do link (P2-R1):
--     'https://sign.lottusfinance.com.br/app.html#/doc/' || e.id   ->   public._senv_detail_url(e.id)      (1 ocorrencia em decline e 1 em submit; o e-mail de conclusao usa verificar.html)
--   O link de conclusao (verificar.html?c=...) NAO muda. O e-mail passa a abrir #/documentos/<id> (rota da 2.2). Sem sessao o roteador manda a #/entrar e,
--   depois do login, a pessoa cai em #/documentos (a 2.2 resolve; P2.1-03).
--   ANTES de aplicar em qualquer ambiente, compare com pg_get_functiondef do ambiente (o export e de 24/11): se as definicoes vivas divergirem, regere esta migracao.
--
-- GRANTS: NAO ha revoke nem grant aqui, de proposito. Estas duas funcoes tem grant para public, anon e authenticated (o link de assinatura e publico, sem conta);
--   o create or replace preserva os grants e um revoke quebraria a assinatura. O teste confere has_function_privilege igual antes e depois.
-- Risco de ordem com a Parte 3 (T-04 reescreve submit e get): a Parte 3 deve PARTIR do corpo desta migracao (pendencia P2-18). Teste de guarda: nenhuma funcao com
--   prosrc contendo app.html#/doc.
--
-- CICLO 2 DA 2.6 (auditoria M-1, editada NO LUGAR porque a M6 nao foi aplicada fora do Postgres local): as duas funcoes passam a travar ENVELOPE e depois SIGNATARIO,
--   a mesma ordem de sign_env_remind, sign_env_cancel e sign_env_my_link (antes: signatario e depois envelope = deadlock 40P01 contra elas, reproduzido com a RPC real).
--   Mesmos erros, mesmos grants, mesma regra. Se algum ambiente aplicou a versao anterior da M6, a ordem antiga fica la (risco P2.6-C2-6).
-- CICLO 3 DA 2.6 (N-01, editada NO LUGAR): sign_env_public_submit, quando o convite ao proximo do envio sequencial e barrado pelo teto de e-mails (email_limit), grava o evento
--   'invite_deferred' no proximo signatario (a assinatura continua valendo). Reversao: a mesma de antes (reversao-p2-m6.sql devolve as definicoes anteriores).
-- ORDEM DE APLICACAO: depois da M1 (usa _senv_detail_url). E a ultima da Parte 2 (M1 a M6).
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; sem \set/begin/commit na migracao).
-- Como reverter: arquivo gerado ANTES de aplicar por scripts/sign-local/gerar-reversao-p2.sh (reversao-p2-m6.sql): devolve as duas definicoes anteriores.
--   ORDEM DE REVERSAO: M6 primeiro (M6, M5, M4, M3, M2, M1).
-- O que NAO reverte: e-mails ja enviados com o link novo continuam com ele (e a rota #/documentos/<id> deve existir ate la). Nada e gravado nem apagado.
--
-- Idempotente: create or replace repetido nao muda nada na 2a execucao.

do $pre$
begin
  if to_regprocedure('public._senv_detail_url(uuid)') is null
     or to_regprocedure('public.sign_env_public_decline(text, text)') is null or to_regprocedure('public.sign_env_public_submit(text, text, boolean)') is null
  then
    raise exception 'pre-condicao: aplique a 20261201120000 (M1, helpers) antes da 20261201125000';
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.sign_env_public_decline(p_token text, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_env uuid;
begin
  -- ORDEM DE TRAVAS (ciclo 2 da 2.6, auditoria M-1): ENVELOPE primeiro, depois o signatario (a mesma de remind, cancel e my_link). A busca pelo token e SEM trava;
  -- depois de travar o envelope o signatario e relido com for update e o token e conferido de novo (se foi girado ou apagado enquanto esperava: link_invalid).
  select envelope_id into v_env from public.sign_env_signers where token_hash = public._sha256(coalesce(p_token, ''));
  if not found then raise exception 'link_invalid'; end if;
  select * into e from public.sign_envelopes where id = v_env for update;
  select * into s from public.sign_env_signers where envelope_id = v_env and token_hash = public._sha256(coalesce(p_token, '')) for update;
  if not found then raise exception 'link_invalid'; end if;
  if e.status <> 'open' or s.status <> 'pending' then raise exception 'link_invalid'; end if;
  update public.sign_env_signers set status = 'declined', decline_reason = nullif(left(trim(coalesce(p_reason, '')), 500), ''), token_hash = null where id = s.id;
  update public.sign_envelopes set status = 'cancelled', cancelled_at = now() where id = e.id;
  update public.sign_env_signers set token_hash = null where envelope_id = e.id and status = 'pending';
  perform public._senv_event(e.id, s.id, 'declined', jsonb_build_object('reason', left(coalesce(p_reason, ''), 500)));
  perform public._send_email(e.owner_email, s.name || ' recusou “' || e.name || '”',
    public._email_html('Documento recusado', array['<b>' || public._senv_esc(s.name) || '</b> recusou a assinatura de <b>' || public._senv_esc(e.name) || '</b>.'
      || case when nullif(trim(coalesce(p_reason, '')), '') is not null then ' Motivo: “' || public._senv_esc(left(p_reason, 500)) || '”.' else '' end, 'O envio foi cancelado para os demais signatários.'], 'Ver detalhes', public._senv_detail_url(e.id)),
    s.name || ' recusou "' || e.name || '".', 'sign_declined', jsonb_build_object('envelope', e.id));
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_public_submit(p_token text, p_cpf text, p_accept boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip text; v_ctx jsonb; v_at timestamptz := clock_timestamp(); v_ctx_h text; v_next uuid; v_done boolean; v_env uuid; v_def boolean := false;
begin
  -- ORDEM DE TRAVAS (auditoria M-1): envelope primeiro, depois o signatario; ver sign_env_public_decline.
  select envelope_id into v_env from public.sign_env_signers where token_hash = public._sha256(coalesce(p_token, ''));
  if not found then raise exception 'link_invalid'; end if;
  select * into e from public.sign_envelopes where id = v_env for update;
  select * into s from public.sign_env_signers where envelope_id = v_env and token_hash = public._sha256(coalesce(p_token, '')) for update;
  if not found then raise exception 'link_invalid'; end if;
  if s.status = 'signed' then raise exception 'already_signed'; end if;
  if e.status <> 'open' or s.status <> 'pending' then raise exception 'link_invalid'; end if;
  if e.expires_at < now() then raise exception 'expired'; end if;
  if e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed') then raise exception 'not_your_turn'; end if;
  if s.attempts >= 5 then raise exception 'too_many_attempts'; end if;
  if not coalesce(p_accept, false) then raise exception 'invalid_input'; end if;
  if regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g') <> s.cpf then
    update public.sign_env_signers set attempts = attempts + 1 where id = s.id;
    perform public._senv_event(e.id, s.id, 'cpf_mismatch', '{}'::jsonb);
    return jsonb_build_object('ok', false, 'error', 'cpf_mismatch', 'remaining', greatest(4 - s.attempts, 0));
  end if;
  v_ip := coalesce(v_h->>'cf-connecting-ip', split_part(v_h->>'x-forwarded-for', ',', 1), v_h->>'x-real-ip');
  v_ctx := jsonb_build_object('statement', 'Li o documento "' || e.name || '" (código ' || e.sha256 || ') e declaro que concordo com o seu conteúdo e o assino eletronicamente.',
    'method', 'link_email_cpf', 'link_sent_at', s.notified_at, 'email', s.email,
    'network', jsonb_strip_nulls(jsonb_build_object('ip', v_ip, 'country', v_h->>'cf-ipcountry', 'user_agent', left(v_h->>'user-agent', 300), 'accept_language', left(v_h->>'accept-language', 100))));
  v_ctx_h := public._sha256(v_ctx::text);
  update public.sign_env_signers set status = 'signed', signed_at = v_at, evidence = v_ctx, token_hash = null,
    signed_hash = public._sha256(e.sha256 || '|' || s.cpf || '|' || to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || v_ctx_h) where id = s.id;
  perform public._senv_event(e.id, s.id, 'signed', jsonb_build_object('context_hash', v_ctx_h));
  v_done := not exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.status <> 'signed');
  if v_done then
    update public.sign_envelopes set status = 'completed', completed_at = v_at where id = e.id;
    perform public._senv_event(e.id, null, 'completed', '{}'::jsonb);
    perform public._send_email(r.email, 'Documento assinado por todos: ' || e.name,
      public._email_html('Todas as assinaturas foram coletadas', array['O documento <b>' || public._senv_esc(e.name) || '</b> foi assinado por todos os participantes.',
        'Para baixar o PDF com o certificado de assinaturas, informe o código do documento e o seu CPF na página de verificação.', 'Código do documento: <b>' || left(e.sha256, 24) || '</b>'],
        'Verificar e baixar', 'https://sign.lottusfinance.com.br/verificar.html?c=' || left(e.sha256, 24)),
      'O documento "' || e.name || '" foi assinado por todos. Baixe em https://sign.lottusfinance.com.br/verificar.html?c=' || left(e.sha256, 24), 'sign_completed', jsonb_build_object('envelope', e.id))
    from (select email from public.sign_env_signers where envelope_id = e.id union select e.owner_email) r;
  else
    if e.sequential then
      select id into v_next from public.sign_env_signers where envelope_id = e.id and status = 'pending' order by sort limit 1;
      -- o convite ao proximo e consequencia da assinatura de OUTRA pessoa: se o teto tecnico de e-mails (M7, _senv_notify) disser email_limit, a assinatura NAO pode falhar
      -- por isso; o proximo fica sem convite (notified_at nulo) e o caso e a pendencia P2.6-C2-5. Qualquer outro erro continua subindo.
      -- CICLO 3 (N-01): o convite engolido NAO some em silencio: grava o evento invite_deferred (sem e-mail e sem dado do destinatario), a tela mostra "convite ainda nao enviado" com o
      -- motivo e o dono pode reenviar (sign_env_remind trata o signatario da vez com notified_at nulo como convite). A assinatura ja registrada nunca e descartada.
      if v_next is not null then
        begin perform public._senv_notify(v_next); exception when raise_exception then if sqlerrm <> 'email_limit' then raise; end if; v_def := true; end;
        if v_def then perform public._senv_event(e.id, v_next, 'invite_deferred', '{}'::jsonb); end if;
      end if;
    end if;
    perform public._send_email(e.owner_email, s.name || ' assinou “' || e.name || '”',
      public._email_html('Nova assinatura recebida', array['<b>' || public._senv_esc(s.name) || '</b> assinou <b>' || public._senv_esc(e.name) || '</b>.'], 'Acompanhar', public._senv_detail_url(e.id)),
      s.name || ' assinou "' || e.name || '".', 'sign_progress', jsonb_build_object('envelope', e.id));
  end if;
  return jsonb_build_object('ok', true, 'signed_at', v_at, 'complete', v_done);
end $function$;
