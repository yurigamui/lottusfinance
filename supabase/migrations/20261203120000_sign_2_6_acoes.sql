-- 20261203120000_sign_2_6_acoes.sql   (M7, Lottus Sign, secao 2.6: Lembrar, cancelar e copiar link)
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
-- O que muda (2 funcoes, create or replace, sem alterar grants; as duas ja existem):
--   1) sign_env_remind(uuid): o signatario era lido ANTES de travar o envelope (for update). Duas chamadas paralelas liam last_remind_at antigo, as duas
--      passavam da regra das 6 horas e enviavam dois e-mails. Agora o envelope e travado primeiro e o signatario e relido (com for update) depois da trava.
--      Mesmas mensagens de erro e mesma regra (6 h por signatario, no servidor).
--   2) _senv_notify(uuid, boolean): num LEMBRETE, notified_at deixa de ser sobrescrito (ele guarda quando o convite foi enviado, e e usado como "ja foi
--      convidado" e na lista de quem recebe o e-mail de cancelamento). So o convite (p_reminder = false) grava now(). Resto do corpo igual (copia da definicao vigente).
-- sign_env_my_link e sign_env_cancel NAO mudam: o comportamento real foi conferido em banco local (ver nota-construcao-2-6.md).
-- ORDEM: depois da M6 (20261201125000) e da 20261130140000 (_sign_aal_ok).
-- Como reverter: scripts/sign-local/gerar-reversao-p2.sh (gerado ANTES de aplicar) cria reversao-p2-m7.sql com as duas definicoes anteriores.
-- O que NAO reverte: lembretes ja enviados. Nada e gravado nem apagado pela migracao.
-- Idempotente: create or replace repetido nao muda nada.

do $pre$
begin
  if to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._senv_notify(uuid, boolean)') is null or to_regprocedure('public.sign_env_remind(uuid)') is null then
    raise exception 'pre-condicao: aplique a 20261130140000 antes da 20261203120000';
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.sign_env_remind(p_signer uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_env uuid;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  select s2.envelope_id into v_env from public.sign_env_signers s2 join public.sign_envelopes e2 on e2.id = s2.envelope_id where s2.id = p_signer and e2.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  select * into e from public.sign_envelopes where id = v_env for update;
  select * into s from public.sign_env_signers where id = p_signer for update;
  if e.status <> 'open' or s.status <> 'pending' or e.expires_at < now() then raise exception 'not_open'; end if;
  if s.notified_at is null then raise exception 'not_your_turn'; end if;
  if s.last_remind_at is not null and s.last_remind_at > now() - interval '6 hours' then raise exception 'too_soon'; end if;
  perform public._senv_notify(s.id, true);
end $function$;

CREATE OR REPLACE FUNCTION public._senv_notify(p_signer uuid, p_reminder boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare s public.sign_env_signers; e public.sign_envelopes; v_tok text; v_url text; v_who text; v_paras text[];
begin
  select * into s from public.sign_env_signers where id = p_signer;
  select * into e from public.sign_envelopes where id = s.envelope_id;
  if s.status <> 'pending' or e.status <> 'open' then return; end if;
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
