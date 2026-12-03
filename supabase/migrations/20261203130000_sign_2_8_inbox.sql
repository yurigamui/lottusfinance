-- 20261203130000_sign_2_8_inbox.sql   (M8, Lottus Sign, secao 2.8 Inbox)
-- Estado: PRONTA, NAO APLICADA. Nada em producao sem OK do Yuri. Testar so em Postgres local ou branch.
-- O que muda (create or replace, mesma assinatura; nunca drop, para manter ACL e owner):
--   1) sign_env_inbox(): acrescenta 'expires_at' (so para status pending; nulo para signed) e desempate s.id na ordem. VOLATILE (como a M7).
--      Nao devolve CPF, e-mail, PDF nem id de envelope. Portoes: _sign_aal_ok primeiro, depois _sign_me.
--   2) sign_my_link(uuid) (fundos): trava a linha do signatario (for update of s), como sign_collection_submit. Antes duas chamadas
--      paralelas devolviam dois tokens (so o ultimo valia) e podia gravar token em linha ja assinada. NAO VERIFICAVEL localmente (T-06).
--   3) Reafirma revoke/grant (so authenticated) e valida por assercao: DEFINER, search_path vazio, VOLATILE, sem execute para anon/public.
-- ORDEM: depois da M7 (20261203120000). Idempotente.
-- Reversao: ver bloco REVERSAO no fim (nao executa).

do $pre$
begin
  if to_regprocedure('public._sign_aal_ok()') is null or to_regprocedure('public._sign_me()') is null
     or to_regprocedure('public.sign_env_inbox()') is null or to_regprocedure('public.sign_env_my_link(uuid)') is null
     or to_regprocedure('public.sign_my_documents()') is null or to_regprocedure('public.sign_my_link(uuid)') is null then
    raise exception 'pre-condicao: aplique a 20261130140000 antes da 20261203130000';
  end if;
  if position('link_issued' in pg_get_functiondef(to_regprocedure('public.sign_env_my_link(uuid)'))) = 0 then
    raise exception 'pre-condicao: aplique a 20261203120000 (M7) antes da 20261203130000';
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.sign_env_inbox() RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO ''
AS $function$
declare v_email text := public._sign_me();
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', e.name, 'from', coalesce(e.owner_name, e.owner_email), 'status', s.status,
      'waiting', e.sequential and exists (select 1 from public.sign_env_signers o where o.envelope_id = e.id and o.sort < s.sort and o.status <> 'signed'),
      'sent_at', coalesce(s.notified_at, e.created_at), 'signed_at', s.signed_at,
      'expires_at', case when s.status = 'pending' then e.expires_at end,
      'code', left(e.sha256, 24))
      order by coalesce(s.signed_at, s.notified_at, e.created_at) desc, s.id)
    from public.sign_env_signers s join public.sign_envelopes e on e.id = s.envelope_id
    where lower(s.email) = v_email and ((e.status = 'open' and e.expires_at >= now()) or s.status = 'signed')), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.sign_my_link(p_signer uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v_email text := public._sign_me(); sg public.fund_collection_signers; v_token text;
begin
  if not public._sign_aal_ok() then raise exception 'aal2_required'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  select s.* into sg from public.fund_collection_signers s join public.fund_collections c on c.id = s.collection_id
   where s.id = p_signer and lower(s.email) = v_email and s.status = 'sent' and c.status = 'open' and not coalesce(s.auto, false)
   for update of s;
  if not found then raise exception 'not_found'; end if;
  v_token := 'col_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update public.fund_collection_signers set token_hash = public._sha256(v_token), attempts = 0 where id = sg.id;
  return jsonb_build_object('token', v_token);
end $function$;

revoke all on function public.sign_env_inbox() from public, anon;
revoke all on function public.sign_env_my_link(uuid) from public, anon;
revoke all on function public.sign_my_documents() from public, anon;
revoke all on function public.sign_my_link(uuid) from public, anon;
grant execute on function public.sign_env_inbox() to authenticated;
grant execute on function public.sign_env_my_link(uuid) to authenticated;
grant execute on function public.sign_my_documents() to authenticated;
grant execute on function public.sign_my_link(uuid) to authenticated;

do $pos$
declare r record;
begin
  for r in select p.oid, p.oid::regprocedure::text as nome, p.provolatile, p.prosecdef, p.proconfig
             from pg_proc p where p.oid in (to_regprocedure('public.sign_env_inbox()'), to_regprocedure('public.sign_env_my_link(uuid)'),
                                            to_regprocedure('public.sign_my_documents()'), to_regprocedure('public.sign_my_link(uuid)')) loop
    if not r.prosecdef or r.provolatile <> 'v' or r.proconfig is distinct from array['search_path=""']
       or has_function_privilege('anon', r.oid, 'execute') or has_function_privilege('public', r.oid, 'execute')
       or not has_function_privilege('authenticated', r.oid, 'execute') then
      raise exception 'pos-condicao falhou em %: DEFINER, VOLATILE, search_path vazio, sem anon/public, com authenticated', r.nome;
    end if;
  end loop;
end $pos$;

-- REVERSAO (nao executa; gerar-reversao-p2.sh produz reversao-p2-m8.sql). Devolve os corpos da M7 / 20261130140000, sem expires_at e sem a trava:
--   sign_env_inbox: mesmo corpo sem a chave 'expires_at' e sem o desempate ", s.id" na ordem.
--   sign_my_link: mesmo corpo sem a linha "for update of s".
--   Os grants nao mudam na reversao. A reversao e segura mesmo depois que o front passar a ler expires_at (a chave deixa de vir).
