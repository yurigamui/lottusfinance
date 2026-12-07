-- Partners · cadastro aberto · partner_me passa a informar funder.routing
-- O que faz: recria public.partner_me() IGUAL à definição de produção (lida em 06/12/2026), acrescentando só 'routing' ao objeto 'funder'.
--   O front mostra "Cadastro em análise pela Lottus" quando routing = false. Ausência da chave = sem banner (compatível com o front antigo).
-- Segurança: SECURITY DEFINER, STABLE, search_path vazio; create or replace preserva a ACL existente (nenhum grant novo).
-- NÃO aplicada em produção: só com OK do Yuri.
-- Reverter: recriar a função sem 'routing', v_f.routing no objeto 'funder' (definição anterior = esta, sem essa chave).
create or replace function public.partner_me()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members%rowtype; v_f public.funders%rowtype;
begin
  -- sem a trava de MFA: a tela precisa saber se o 2º fator é exigido para pedir o código
  select fm.* into m from public.funder_members fm join public.funders f on f.id = fm.funder_id and f.active
  where fm.user_id = auth.uid() and fm.active
  order by (fm.funder_id = (select p.funder_id from public.partner_prefs p where p.user_id = auth.uid())) desc nulls last, fm.created_at limit 1;
  if not found then raise exception 'forbidden'; end if;
  select * into v_f from public.funders where id = m.funder_id;
  return jsonb_build_object('id', m.user_id, 'member_id', m.id, 'name', m.name, 'role', m.role, 'can_sign', m.can_sign,
    'is_admin', m.is_admin, 'approval_limit', m.approval_limit,
    'trio_ready', public._funder_trio_ready(m.funder_id), 'trio_required', true,
    'account', jsonb_build_object('status', v_f.trio_status, 'ask_consent', false, 'ask_phone', false, 'ask_business', false),
    'email', (select email from auth.users where id = m.user_id),
    'funder', jsonb_build_object('id', v_f.id, 'legal_name', v_f.legal_name, 'trade_name', v_f.trade_name, 'cnpj', v_f.cnpj, 'kind', v_f.kind, 'routing', v_f.routing),
    'funders', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'legal_name', f.legal_name, 'trade_name', f.trade_name, 'kind', f.kind, 'role', x.role) order by f.legal_name), '[]'::jsonb)
                from public.funder_members x join public.funders f on f.id = x.funder_id and f.active where x.user_id = auth.uid() and x.active),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'require_mfa', (select require_mfa from public.backoffice_settings where id = 1));
end;
$function$;
