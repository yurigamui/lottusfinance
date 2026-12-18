-- Partners · MULTI-FUNDO: vários fundos na MESMA conta (login) · NÃO APLICADA em produção: só em branch/local e, em produção, só com OK explícito do Yuri.
-- Desenho, lacunas, impactos e plano de reverificação: docs/agente/partners/multifundo-desenho.md. Reversão: supabase/rollback/20261218_multifundo_reverter.sql.
-- Teste local: bash scripts/partners-local/multifundo-run.sh
--
-- O QUE MUDA (só funções novas; nenhuma tabela/coluna nova; _partner(), partner_me(), partner_signup() e partner_switch_funder() NÃO são alteradas nem recriadas)
--   1) partner_my_funders()            lista os fundos ATIVOS do usuário logado (id, nome, papel, verificação) e diz qual está em uso (o mesmo que _partner() elege).
--   2) partner_add_funder(p jsonb)     CASCA FINA sobre a public.partner_signup(p) real (que já aceita quem tem fundo: exige e-mail confirmado, não-staff, valida kind/CNPJ/CPF/campos,
--                                      'funder_exists', cria funders routing=false, membro admin, funder_billing(origin 'self', signup_by), grava partner_prefs e funder_changes 'signup').
--                                      Soma só: trava de rajada, trava por usuário (duplo clique), auditoria 'funder_added' e exige vínculo ativo atual. O TETO de fundos é o do
--                                      partner_signup (3, count(funder_billing.signup_by = usuário)): o erro é o dele, 'signup_limit'. O teto sobe para 5 pela migração 20261218200000 (separada; aplicar junto).
--   3) _partner_max_funders()          interna (só service_role): 5, ESPELHO do teto do partner_signup, só para o can_add/max da lista. Se o teto do partner_signup mudar, mudar aqui.
-- partner_switch_funder(uuid) JÁ EXISTE em produção (valida vínculo ativo em fundo ativo, upsert em partner_prefs, retorna {ok:true}, 'forbidden'): NÃO é recriada; o bloco 0 exige que exista.
-- REGRA DE OURO: nenhuma função recebe funder_id como "fundo de trabalho".
-- Auditoria: 'funder_added' em funder_changes do NOVO fundo (sem dado pessoal), além do 'signup' que o partner_signup já grava. A troca de fundo não gera linha.
-- Sem BEGIN/COMMIT (o runner decide). Idempotente (create or replace; revoke/grant repetíveis).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text; v_old text;
begin
  foreach v_fn in array array['public._partner()', 'public.partner_signup(jsonb)', 'public.partner_switch_funder(uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['funders.id', 'funders.legal_name', 'funders.trade_name', 'funders.kind', 'funders.active', 'funders.routing',
      'funder_members.id', 'funder_members.funder_id', 'funder_members.user_id', 'funder_members.active', 'funder_members.is_admin', 'funder_members.role', 'funder_members.created_at',
      'partner_prefs.user_id', 'partner_prefs.funder_id', 'funder_billing.funder_id', 'funder_billing.signup_by',
      'funder_changes.funder_id', 'funder_changes.member_id', 'funder_changes.action', 'funder_changes.details'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funder_changes' and column_name = 'member_id' and is_nullable = 'NO') then
    -- aqui gravamos member_id do novo membro, então não bloqueia; só avisa
    raise notice 'funder_changes.member_id é NOT NULL (ok para esta migração)';
  end if;
  foreach v_fn in array array['public.partner_my_funders()', 'public.partner_add_funder(jsonb)'] loop
    if to_regprocedure(v_fn) is not null then
      select pg_get_function_result(to_regprocedure(v_fn)::oid) into v_old;
      raise notice 'ATENÇÃO: % já existe (retorna %). create or replace vai SUBSTITUIR o corpo.', v_fn, v_old;
    end if;
  end loop;
end $$;

-- 1) Interna -----------------------------------------------------------------------------------------------------------------------------------
create or replace function public._partner_max_funders() returns integer
language sql immutable security definer set search_path to '' as $function$ select 5 $function$;   -- espelho do teto de partner_signup (5 após 20261218200000)

-- 2) partner_my_funders -------------------------------------------------------------------------------------------------------------------------
-- { active: <fundo em uso, o mesmo de _partner()>, max: 5, can_add: bool, funders: [ {id, legal_name, trade_name, kind, role, is_admin, in_use, routing, verification} ] }
-- can_add: cadastros feitos por este usuário (funder_billing.signup_by) abaixo do teto. verification: 'approved' (routing=true) ou 'in_review'. Sem CNPJ.
create or replace function public.partner_my_funders() returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_n int; v_list jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'legal_name', f.legal_name, 'trade_name', f.trade_name, 'kind', f.kind,
           'role', x.role, 'is_admin', x.is_admin, 'in_use', f.id = m.funder_id, 'routing', f.routing,
           'verification', case when f.routing then 'approved' else 'in_review' end) order by f.legal_name, f.id), '[]'::jsonb)
    into v_list
    from public.funder_members x join public.funders f on f.id = x.funder_id and f.active
   where x.user_id = (select auth.uid()) and x.active;
  select count(*) into v_n from public.funder_billing b where b.signup_by = (select auth.uid());
  return jsonb_build_object('active', m.funder_id, 'max', public._partner_max_funders(), 'can_add', v_n < public._partner_max_funders(), 'funders', v_list);
end $function$;

-- 3) partner_add_funder -------------------------------------------------------------------------------------------------------------------------
-- p = o MESMO objeto de partner_signup. Erros próprios: unauthorized, forbidden (sem vínculo ativo: quem não tem fundo usa o cadastro aberto), invalid, rate_limited, add_failed.
-- Os demais (signup_limit, funder_exists, cnpj_invalid, cpf_invalid, terms_required, wrong_surface_partners, email_not_confirmed...) vêm de partner_signup.
-- partner_signup já grava partner_prefs do novo fundo: o portal abre nele.
create or replace function public.partner_add_funder(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_new uuid; v_member uuid; v_recent int;
begin
  if v_uid is null then raise exception 'unauthorized'; end if;
  perform public._partner();                                 -- exige vínculo ativo em fundo ativo (forbidden)
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 20000 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('partner_add_funder:' || v_uid::text, 0));   -- duplo clique/2 abas: uma por vez
  select count(*) into v_recent from public.funder_members x where x.user_id = v_uid and x.created_at > now() - interval '24 hours';
  if v_recent >= 2 then raise exception 'rate_limited'; end if;
  v_new := public.partner_signup(p);                         -- única regra de criação (inclui o teto 'signup_limit')
  select x.id into v_member from public.funder_members x where x.funder_id = v_new and x.user_id = v_uid and x.active;
  if v_member is null then raise exception 'add_failed'; end if;   -- não criou vínculo: desfaz tudo
  insert into public.funder_changes (funder_id, member_id, action, details) values (v_new, v_member, 'funder_added', jsonb_build_object('via', 'add_funder'));
  return jsonb_build_object('funder_id', v_new, 'verification', 'in_review');
end $function$;

-- 4) Grants ------------------------------------------------------------------------------------------------------------------------------------
revoke all on function public.partner_my_funders() from public, anon;
revoke all on function public.partner_add_funder(jsonb) from public, anon;
grant execute on function public.partner_my_funders() to authenticated;
grant execute on function public.partner_add_funder(jsonb) to authenticated;
revoke all on function public._partner_max_funders() from public, anon, authenticated;
grant execute on function public._partner_max_funders() to service_role;
