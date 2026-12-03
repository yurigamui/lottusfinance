-- 20261201122000_sign_p2_env_leitura.sql   (M3 da Parte 2 do Lottus Sign)
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
-- Origem dos corpos: sign_env_get e sign_env_list de 20261130140000_sign_aal2_demais.sql (vigentes), alterados SO no que esta descrito abaixo.
--
-- O que faz:
--   sign_env_list()  redefinida: monta cada item por _sign_env_item(id) (mesma definicao de sign_env_page). Compativel: as chaves antigas ficam, o "status"
--                    legado (open/expired/completed/cancelled) fica igual; acrescenta state, updated_at, cancelled_at, declined_at e, por signatario,
--                    last_remind_at e declined_at. Passa a exigir e-mail confirmado (_sign_me(), erro email_not_confirmed; P2.1-08).
--   sign_env_get(p_id) redefinida: acrescenta no envelope state, updated_at, cancelled_at e declined_at; no signatario troca 'cpf' pelo CPF MASCARADO
--                    (_senv_mask: ***.456.789-**) e acrescenta last_remind_at e declined_at. Mantem decline_reason, hash, ip, user_agent, notified_at, viewed_at,
--                    signed_at e events. Le colunas explicitas (nunca a linha inteira): nao carrega pdf_b64.
--                    Ciclo 2 (B-5): get passa a ter os mesmos portoes das outras RPCs novas: aal2_required, not_authenticated e email_not_confirmed (_sign_me()), nessa ordem;
--                    quem nao e dono continua recebendo not_found (P2-21 resolvida).
--                    MUDANCA DE COMPORTAMENTO: quem lia 'cpf' completo de sign_env_get passa a receber o mascarado. No repositorio nao ha chamador (verificado).
--                    Chamador fora do repositorio em producao: NAO verificado.
--   sign_env_signer_cpf(p_signer) NOVA: devolve o CPF completo so ao DONO do envelope, so quando ele pede. Quem nao e dono (inclusive o proprio signatario)
--                    recebe not_found, igual a "nao existe". E VOLATILE (nao STABLE; ciclo 2, B-4): STABLE ficaria acessivel por GET no PostgREST e cacheavel. Nao grava evento (sign_env_events e a cadeia de evidencia); trilha LGPD de acesso ao CPF = pendencia P2-14.
--
--   Pacote C2 da 2.2 + 2.6 (03/12/2026, editada NO LUGAR: nunca aplicada fora do Postgres local; decisao do Maestro):
--     C2-02 (A-1): events passa a ter so {kind, at, signer} (sem ip nem hash do evento) e o envelope sai sem owner_name e owner_email; o signatario mantem ip, user_agent, hash e decline_reason.
--     C2-04 (A-3): sign_env_get e sign_env_list VOLATILE (a resposta tem e-mail, CPF mascarado e IP; STABLE a expunha por GET no PostgREST).
--     D2.6-d: signers[].is_me = (lower(email) = _sign_me()); _sign_me() e null sem e-mail confirmado, e sign_env_get ja recusa (email_not_confirmed) quem nao tem e-mail confirmado, entao is_me nunca e null na resposta.
--
-- ORDEM DE APLICACAO: depois da M1 e da M2 (o indice novo). Seguem M4 a M6.
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; sem \set/begin/commit na migracao).
-- Como reverter: arquivo gerado ANTES de aplicar por scripts/sign-local/gerar-reversao-p2.sh (reversao-p2-m3.sql): devolve sign_env_list e sign_env_get
--   a definicao anterior (20261130140000) e remove sign_env_signer_cpf. ORDEM DE REVERSAO: M6, M5, M4, M3, M2, M1.
--   O arquivo de reversao da 20261130140000 (gerar-reversao-1-6b.sh) so pode ser usado DEPOIS de reverter M3 e M5, senao desfaz a Parte 2 pela metade.
-- O que NAO reverte: nada e gravado. Quem ja tiver guardado em tela/log o CPF mascarado ou lido por sign_env_signer_cpf nao e afetado.
--
-- Idempotente: create or replace e revoke/grant repetidos nao mudam nada na 2a execucao.

do $pre$
begin
  if to_regprocedure('public._sign_env_item(uuid)') is null or to_regprocedure('public._sign_env_state(text, timestamptz, boolean, boolean)') is null
     or to_regprocedure('public._senv_mask(text)') is null or to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_me()') is null
  then
    raise exception 'pre-condicao: aplique a 20261201120000 (M1, helpers) antes da 20261201122000';
  end if;
end $pre$;

create or replace function public.sign_env_list()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $f$
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  return coalesce((select jsonb_agg(public._sign_env_item(e.id) order by e.created_at desc, e.id desc)
                     from public.sign_envelopes e where e.owner = auth.uid()), '[]'::jsonb);
end $f$;

create or replace function public.sign_env_get(p_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $f$
declare e record; v_dec boolean; v_sig boolean;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  select x.id, x.name, x.message, x.filename, x.sha256, x.sequential, x.status, x.created_at, x.completed_at, x.cancelled_at, x.expires_at
    into e from public.sign_envelopes x where x.id = p_id and x.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  select coalesce(bool_or(s.status = 'declined'), false), coalesce(bool_or(s.status = 'signed'), false) into v_dec, v_sig
    from public.sign_env_signers s where s.envelope_id = e.id;
  return jsonb_build_object('id', e.id, 'name', e.name, 'message', e.message, 'filename', e.filename, 'sha256', e.sha256, 'sequential', e.sequential,
    'status', case when e.status = 'open' and e.expires_at < now() then 'expired' else e.status end,
    'state', public._sign_env_state(e.status, e.expires_at, v_dec, v_sig),
    'created_at', e.created_at,
    'updated_at', coalesce((select v.at from public.sign_env_events v where v.envelope_id = e.id and v.kind <> 'cpf_mismatch' order by v.id desc limit 1), e.created_at),
    'completed_at', e.completed_at, 'cancelled_at', e.cancelled_at,
    'declined_at', case when v_dec then (select min(v.at) from public.sign_env_events v where v.envelope_id = e.id and v.kind = 'declined') end,
    'expires_at', e.expires_at,
    'signers', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'cpf', public._senv_mask(s.cpf), 'role', s.role, 'status', s.status, 'notified_at', s.notified_at, 'viewed_at', s.viewed_at, 'signed_at', s.signed_at,
        'last_remind_at', s.last_remind_at, 'is_me', (lower(s.email) = public._sign_me()),
        'declined_at', case when s.status = 'declined' then (select v.at from public.sign_env_events v where v.envelope_id = e.id and v.signer_id = s.id and v.kind = 'declined' order by v.id desc limit 1) end,
        'hash', s.signed_hash, 'decline_reason', s.decline_reason, 'ip', s.evidence #>> '{network,ip}', 'user_agent', s.evidence #>> '{network,user_agent}') order by s.sort), '[]'::jsonb) from public.sign_env_signers s where s.envelope_id = e.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('kind', v.kind, 'at', v.at, 'signer', (select n.name from public.sign_env_signers n where n.id = v.signer_id)) order by v.id), '[]'::jsonb) from public.sign_env_events v where v.envelope_id = e.id));
end $f$;

create or replace function public.sign_env_signer_cpf(p_signer uuid)
returns text
language plpgsql volatile security definer
set search_path = ''
as $f$
declare v text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if public._sign_me() is null then raise exception 'email_not_confirmed'; end if;
  select s.cpf into v from public.sign_env_signers s join public.sign_envelopes e on e.id = s.envelope_id
   where s.id = p_signer and e.owner = auth.uid();
  if not found then raise exception 'not_found'; end if;
  return v;
end $f$;

revoke all on function public.sign_env_list(), public.sign_env_get(uuid), public.sign_env_signer_cpf(uuid) from public, anon;
grant execute on function public.sign_env_list(), public.sign_env_get(uuid), public.sign_env_signer_cpf(uuid) to authenticated;
