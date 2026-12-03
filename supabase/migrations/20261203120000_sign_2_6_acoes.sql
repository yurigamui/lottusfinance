-- 20261203120000_sign_2_6_acoes.sql   (M7, Lottus Sign, secao 2.6: Lembrar, cancelar e copiar link; ciclo 2, editada NO LUGAR porque nunca foi aplicada fora do Postgres local)
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
-- O que muda (create or replace, sem alterar grants: todas ja existem) e alter function (volatilidade):
--   1) sign_env_remind(uuid): o signatario era lido ANTES de travar o envelope (for update). Duas chamadas paralelas liam last_remind_at antigo, as duas
--      passavam da regra das 6 horas e enviavam dois e-mails. Agora o envelope e travado primeiro e o signatario e relido (com for update) depois da trava.
--      Mesmas mensagens de erro e mesma regra (6 h por signatario, no servidor).
--   2) _senv_notify(uuid, boolean): (a) num LEMBRETE, notified_at deixa de ser sobrescrito (guarda quando o convite foi enviado; e usado como "ja foi convidado" e
--      na lista de quem recebe o e-mail de cancelamento); so o convite (p_reminder = false) grava now(). (b) AUDITORIA M-2: TETO TECNICO de e-mails em 24 h, por destinatario e por
--      dono (constantes c_dest e c_dono no topo da funcao, o UNICO lugar; erro 'email_limit' com DETAIL 'dest' ou 'owner'; o teste e antes de gravar qualquer coisa). Os valores
--      (20 e 300) sao CONSERVADORES e provisorios: o definitivo e o opt-out/descadastro sao decisao do Yuri e do DPO (pendencia P2.6-C2-3). Conta os eventos 'sent' e
--      'reminder_sent' (a cadeia de evidencia) dos ultimos 24 h: por e-mail do signatario (todos os donos) e por dono (todos os envelopes dele). O e-mail de cancelamento e o aviso
--      ao dono nao entram na conta. A assinatura nunca falha por isso (M6 trata email_limit no convite ao proximo signatario).
--   3) sign_env_my_link(uuid): (B-1) depois de travar o envelope, RELE o signatario com for update (antes o status podia estar defasado: token gravado em linha ja assinada);
--      (B-3) grava o evento 'link_issued' na cadeia (sem o token) e NAO zera mais attempts (so o lembrete do dono zera, como ja fazia; ver decisoes.md).
--   4) sign_env_cancel(uuid): (B-2) cancela tambem o envelope aberto ja vencido (P2-09), mas NAO envia e-mail de "cancelado" sobre um prazo que ja acabou.
--   5) B-5 (A-3 completo nas autenticadas): sign_env_pdf, sign_env_inbox, sign_my_documents, sign_contacts_list e sign_me passam de STABLE a VOLATILE (alter function; o corpo, o retorno e os
--      grants nao mudam) para o PostgREST nao aceitar GET nelas (dados pessoais em URL e cache). As anonimas com token na URL (sign_public_get, sign_collection_get, verify_*) ficam para a Parte 3.
--   CICLO 3 (N-01, auditoria N-1/N-2/N-3, verificacao N-02/N-04; editada NO LUGAR, nunca aplicada fora do Postgres local):
--   6) N-01 (alto, sequencial travado): sign_env_remind passa a decidir "e a vez dele" pela ORDEM SEQUENCIAL REAL (nao por notified_at). Se e a vez e notified_at e nulo (o convite
--      foi barrado pelo teto quando o anterior assinou), o lembrete funciona como REENVIAR CONVITE: respeita o teto, grava notified_at e o evento 'sent', e da a partir dai a regra
--      das 6 h para o proximo lembrete (last_remind_at = agora). A assinatura do anterior e o convite ja criado nunca sao descartados.
--   7) AUDITORIA N-2: o teto passou a contar SO os e-mails do MESMO dono ao destinatario (forma canonica _senv_email_norm: caixa, espacos, +tag, pontos e googlemail do Gmail), em
--      _senv_cap (M3, unico lugar dos valores). Um terceiro nao bloqueia os envios de outro dono e o DETAIL do erro nao serve de oraculo de saturacao a ninguem.
--   8) AUDITORIA N-1: _senv_notify trava o DONO (pg_advisory_xact_lock) ANTES de contar, depois das travas de envelope e de signatario (ordem unica em todas as RPCs: envelope,
--      signatario, dono; sem deadlock). So a trava do dono: como a conta e por dono, ela ja serializa tambem a do destinatario (uma trava por destinatario seria redundante e criaria
--      ordem entre varios destinatarios no create). O estouro de +4 a +9 do ciclo 2 some (teste de banco com muitas conexoes).
--   9) AUDITORIA N-3: sign_env_remind revalida conta suspensa (account_suspended) e identidade (identity_required) como sign_env_create (_senv_owner_ok, helper novo abaixo).
--      sign_env_cancel CONTINUA possivel para o dono suspenso ou sem identidade (decisao: parar uma assinatura em andamento protege os signatarios e nao e envio novo), mas
--      nesses casos NAO envia e-mail a terceiros (como no cancelamento de envelope vencido).
--  10) N-02: sign_env_my_link volta a zerar attempts: quem pede e o PROPRIO signatario autenticado com e-mail confirmado (o titular); sem isso o dono que e signatario e erra o CPF
--      5 vezes fica preso (a tela nao oferece Lembrar a si mesmo). O evento link_issued continua na cadeia. Risco: quem controla a conta do signatario (sessao e MFA) ganha 5 tentativas
--      por link; ja controlaria a caixa de e-mail dele. Registrado em decisoes.md.
--  11) N-04/N-6/N-8: VOLATILE tambem em sign_company_docs, sign_company_requests, sign_company_doc_open, sign_otp_delivery, sign_messaging_get e sign_roots_list (autenticadas, so
--      volatilidade). Ficam STABLE de proposito: signature_receipt (funcao do Wealth/Partners, nao testavel aqui), is_staff (politica do Admin) e as anonimas com token na URL
--      (sign_public_get, sign_collection_get, verify_*: Parte 3).
-- ORDEM: depois da M3 (_senv_cap), da M6 (20261201125000) e da 20261130140000 (_sign_aal_ok, e as funcoes do item 5).
-- Como reverter: scripts/sign-local/gerar-reversao-p2.sh (gerado ANTES de aplicar) cria reversao-p2-m7.sql com as definicoes anteriores e a volatilidade anterior.
-- O que NAO reverte: lembretes e eventos ja gravados (link_issued fica na cadeia; o front antigo o mostraria como "Evento registrado"). Nada e gravado nem apagado pela migracao.
-- Idempotente: create or replace e alter function repetidos nao mudam nada.

do $pre$
begin
  if to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._senv_notify(uuid, boolean)') is null or to_regprocedure('public.sign_env_remind(uuid)') is null
     or to_regprocedure('public.sign_env_cancel(uuid)') is null or to_regprocedure('public.sign_env_my_link(uuid)') is null or to_regprocedure('public.sign_env_pdf(uuid)') is null
     or to_regprocedure('public.sign_env_inbox()') is null or to_regprocedure('public.sign_my_documents()') is null or to_regprocedure('public.sign_contacts_list()') is null
     or to_regprocedure('public.sign_me()') is null or to_regprocedure('public.sign_company_docs(uuid)') is null or to_regprocedure('public.sign_company_requests()') is null
     or to_regprocedure('public.sign_company_doc_open(uuid, text, text)') is null or to_regprocedure('public.sign_otp_delivery()') is null
     or to_regprocedure('public.sign_messaging_get()') is null or to_regprocedure('public.sign_roots_list()') is null then
    raise exception 'pre-condicao: aplique a 20261130140000 antes da 20261203120000';
  end if;
  if to_regprocedure('public._senv_cap(uuid, text)') is null or to_regprocedure('public._senv_email_norm(text)') is null then
    raise exception 'pre-condicao: aplique a 20261201122000 (M3: _senv_cap) antes da 20261203120000';
  end if;
end $pre$;

-- N-3: a conta pode enviar e-mail? Devolve o erro de sign_env_create (account_suspended ou identity_required) ou nulo. Interna, so service_role.
CREATE OR REPLACE FUNCTION public._senv_owner_ok(p_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select case
    when exists (select 1 from public.sign_accounts a where a.user_id = p_uid and a.status = 'suspended') then 'account_suspended'
    when not exists (select 1 from public.sign_identity i where i.user_id = p_uid and (i.phone_verified_at is not null or (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_not_after > now()))) then 'identity_required'
  end;
$function$;
REVOKE ALL ON FUNCTION public._senv_owner_ok(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._senv_owner_ok(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sign_env_remind(p_signer uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_env uuid; v_err text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select s2.envelope_id into v_env from public.sign_env_signers s2 join public.sign_envelopes e2 on e2.id = s2.envelope_id where s2.id = p_signer and e2.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  select * into e from public.sign_envelopes where id = v_env for update;
  select * into s from public.sign_env_signers where id = p_signer for update;
  if e.status <> 'open' or s.status <> 'pending' or e.expires_at < now() then raise exception 'not_open'; end if;
  v_err := public._senv_owner_ok(e.owner); -- N-3: como sign_env_create (conta suspensa, identidade)
  if v_err is not null then raise exception '%', v_err; end if;
  -- N-01: "e a vez dele" pela ORDEM SEQUENCIAL REAL, nao por notified_at
  if e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed') then raise exception 'not_your_turn'; end if;
  if s.notified_at is null then
    -- convite que nunca saiu (barrado pelo teto quando o anterior assinou): este lembrete e o REENVIO DO CONVITE. Respeita o teto (email_limit sobe) e grava notified_at e o evento 'sent'.
    perform public._senv_notify(s.id, false);
    update public.sign_env_signers set last_remind_at = now() where id = s.id; -- a regra das 6 h vale a partir do convite
    return;
  end if;
  if s.last_remind_at is not null and s.last_remind_at > now() - interval '6 hours' then raise exception 'too_soon'; end if;
  perform public._senv_notify(s.id, true);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_cancel(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare e public.sign_envelopes; v_vencido boolean; v_mudo boolean;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select * into e from public.sign_envelopes where id = p_id and owner = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if e.status <> 'open' then raise exception 'not_open'; end if;
  v_vencido := e.expires_at < now();
  v_mudo := v_vencido or public._senv_owner_ok(e.owner) is not null; -- N-3: dono suspenso ou sem identidade ainda pode CANCELAR (protege os signatarios), mas sem e-mail a terceiros
  update public.sign_envelopes set status = 'cancelled', cancelled_at = now() where id = e.id;
  update public.sign_env_signers set token_hash = null where envelope_id = e.id and status = 'pending';
  perform public._senv_event(e.id, null, 'cancelled', '{}'::jsonb);
  if v_mudo then return; end if; -- B-2 (vencido) e N-3 (conta suspensa/sem identidade): prazo ja vencido: cancela (o historico fica certo), mas nao avisa ninguem ("voce nao precisa mais assinar" sobre um prazo encerrado)
  perform public._send_email(s.email, 'Documento cancelado: ' || e.name,
    public._email_html('Documento cancelado', array['<b>' || public._senv_esc(coalesce(e.owner_name, e.owner_email)) || '</b> cancelou o envio de <b>' || public._senv_esc(e.name) || '</b>. Você não precisa mais assinar.']),
    'O envio de "' || e.name || '" foi cancelado. Você não precisa mais assinar.', 'sign_cancelled', jsonb_build_object('envelope', e.id))
  from public.sign_env_signers s where s.envelope_id = e.id and s.status = 'pending' and s.notified_at is not null;
end $function$;

CREATE OR REPLACE FUNCTION public.sign_env_my_link(p_signer uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v_email text := public._sign_me(); s public.sign_env_signers; e public.sign_envelopes; v_tok text; v_env uuid;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  select envelope_id into v_env from public.sign_env_signers where id = p_signer and lower(email) = v_email;
  if not found then raise exception 'not_found'; end if;
  select * into e from public.sign_envelopes where id = v_env for update;
  select * into s from public.sign_env_signers where id = p_signer and lower(email) = v_email for update; -- B-1: relido DEPOIS da trava do envelope (ordem envelope, signatario)
  if not found then raise exception 'not_found'; end if;
  if e.status <> 'open' or e.expires_at < now() or s.status <> 'pending' then raise exception 'not_open'; end if;
  if e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed') then raise exception 'not_your_turn'; end if;
  v_tok := 'env_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.sign_env_signers set token_hash = public._sha256(v_tok), attempts = 0 where id = s.id; -- N-02: quem pede e o proprio signatario autenticado (titular): zera attempts (saida do bloqueio por 5 CPFs errados)
  perform public._senv_event(e.id, s.id, 'link_issued', '{}'::jsonb); -- B-3: rastro na cadeia (o token nunca vai ao evento)
  return jsonb_build_object('token', v_tok);
end $function$;

CREATE OR REPLACE FUNCTION public._senv_notify(p_signer uuid, p_reminder boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_tok text; v_url text; v_who text; v_paras text[]; v_cap record;
begin
  select * into s from public.sign_env_signers where id = p_signer;
  select * into e from public.sign_envelopes where id = s.envelope_id;
  if s.status <> 'pending' or e.status <> 'open' then return; end if;
  -- N-1: trava do DONO (depois das travas de envelope e signatario de quem chama), ate o fim da transacao: serializa a conta do teto. Ordem unica: envelope, signatario, dono.
  perform pg_advisory_xact_lock(hashtextextended('sign_cap_owner:' || e.owner::text, 0));
  -- M-2/N-2: teto tecnico de e-mails em 24 h (valores em _senv_cap, M3; provisorios, decisao do Yuri/DPO, P2.6-C2-3), SO do mesmo dono. DETAIL: 'dest' ou 'owner'.
  select * into v_cap from public._senv_cap(e.owner, s.email);
  if v_cap.block is not null then raise exception 'email_limit' using detail = v_cap.block; end if;
  v_tok := 'env_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.sign_env_signers set token_hash = public._sha256(v_tok), attempts = 0,
    notified_at = case when p_reminder then coalesce(notified_at, now()) else now() end,
    last_remind_at = case when p_reminder then now() else last_remind_at end where id = s.id;
  v_url := 'https://sign.lottusfinance.com.br/assinar.html?t=' || v_tok;
  v_who := public._senv_esc(coalesce(e.owner_name, e.owner_email));
  v_paras := array['Olá, ' || public._senv_esc(split_part(s.name, ' ', 1)) || '.',
    '<b>' || v_who || '</b> enviou o documento <b>' || public._senv_esc(e.name) || '</b> para a sua assinatura eletrônica.'];
  if e.message is not null and length(trim(e.message)) > 0 then v_paras := v_paras || ('Mensagem: “' || public._senv_esc(e.message) || '”'); end if;
  v_paras := v_paras || ('Para assinar, abra o documento, leia e confirme o seu CPF. O link vale até ' || to_char(e.expires_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.');
  perform public._send_email(s.email,
    case when p_reminder then 'Lembrete: ' else '' end || coalesce(e.owner_name, 'Alguém') || ' enviou “' || e.name || '” para você assinar',
    public._email_html(case when p_reminder then 'Lembrete: documento aguardando a sua assinatura' else 'Você recebeu um documento para assinar' end, v_paras, 'Abrir e assinar', v_url),
    'Olá, ' || split_part(s.name, ' ', 1) || E'.\n' || coalesce(e.owner_name, e.owner_email) || ' enviou "' || e.name || E'" para a sua assinatura.\nAssine em: ' || v_url,
    'sign_request', jsonb_build_object('envelope', e.id, 'signer', s.id));
  perform public._senv_event(e.id, s.id, case when p_reminder then 'reminder_sent' else 'sent' end, jsonb_build_object('email', s.email));
end $function$;

-- B-5: so a volatilidade (corpo, retorno e grants intactos)
ALTER FUNCTION public.sign_env_pdf(uuid) VOLATILE;
ALTER FUNCTION public.sign_env_inbox() VOLATILE;
ALTER FUNCTION public.sign_my_documents() VOLATILE;
ALTER FUNCTION public.sign_contacts_list() VOLATILE;
ALTER FUNCTION public.sign_me() VOLATILE;
-- N-04: as autenticadas restantes com dado pessoal (so volatilidade; corpo, retorno e grants intactos)
ALTER FUNCTION public.sign_company_docs(uuid) VOLATILE;
ALTER FUNCTION public.sign_company_requests() VOLATILE;
ALTER FUNCTION public.sign_company_doc_open(uuid, text, text) VOLATILE;
ALTER FUNCTION public.sign_otp_delivery() VOLATILE;
ALTER FUNCTION public.sign_messaging_get() VOLATILE;
ALTER FUNCTION public.sign_roots_list() VOLATILE;
