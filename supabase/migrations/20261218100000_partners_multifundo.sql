-- Partners · MULTI-FUNDO: vários fundos na MESMA conta (login) · NÃO APLICADA em produção: só em branch/local e, em produção, só com OK explícito do Yuri.
-- Desenho, lacunas, impactos e plano de reverificação: docs/agente/partners/multifundo-desenho.md. Reversão: supabase/rollback/20261218_multifundo_reverter.sql.
-- Teste local: bash scripts/partners-local/multifundo-run.sh
--
-- O QUE MUDA (só funções novas; nenhuma tabela nova, nenhuma coluna nova; _partner(), partner_me(), partner_signup() e demais NÃO são alteradas)
--   1) partner_my_funders()            lista os fundos ATIVOS do usuário logado (id, nome, papel, verificação) e diz qual está em uso (o mesmo que _partner() elege).
--   2) partner_switch_funder(p_funder) troca o fundo em uso: valida vínculo ativo em fundo ativo e grava partner_prefs. Fundo alheio ou inexistente = 'forbidden' (mesma resposta).
--   3) partner_add_funder(p jsonb)     cria OUTRO fundo para o usuário logado chamando a MESMA public.partner_signup(p) do cadastro aberto (validações, termos, CNPJ, routing=false,
--                                      membro administrador: tudo dela, nada duplicado). Soma: limite de fundos por conta, trava contra rajada, troca para o novo fundo e auditoria.
--   4) _partner_max_funders()          interna (só service_role): limite de fundos por conta (5). Um só lugar para mudar.
--   5) _partner_set_pref(uuid, uuid)   interna (só service_role): grava a preferência em partner_prefs (update, senão insert), com trava por usuário.
-- REGRA DE OURO: nenhuma função recebe funder_id como "fundo de trabalho". p_funder da troca é só o ALVO da troca e é conferido contra funder_members do auth.uid().
-- SUPOSIÇÕES (confirmar com as consultas de leitura do documento, seção 9):
--   * partner_signup(jsonb) existe e é chamável de dentro de outra função SECURITY DEFINER (usa auth.uid() do JWT, que continua o do chamador).
--   * partner_signup NÃO recusa quem já tem fundo (a conta com 2 fundos em produção sugere que não recusa) e tem limite PRÓPRIO de 3 por usuário (decisões do cadastro aberto):
--     enquanto não mudar, o limite efetivo é 3 e esta função só acrescenta a trava de 5 (ver pergunta de negócio no documento).
--   * partner_prefs(user_id, funder_id) aceita update/insert só com essas duas colunas; funder_members tem created_at; funder_changes aceita (funder_id, member_id, action, details).
--   * partner_switch_funder PODE já existir em produção (o front a chama); aqui é create or replace com a mesma assinatura: comparar o corpo antes (documento, seção 9).
-- Auditoria: só 'funder_added' em funder_changes do NOVO fundo (sem dado pessoal). A troca de fundo não gera linha (evita ruído no histórico do fundo; a última escolha fica em partner_prefs).
-- Sem BEGIN/COMMIT (o runner decide). Idempotente (create or replace; revoke/grant repetíveis).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text; v_old text;
begin
  foreach v_fn in array array['public._partner()', 'public.partner_signup(jsonb)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['funders.id', 'funders.legal_name', 'funders.trade_name', 'funders.kind', 'funders.active', 'funders.routing',
      'funder_members.id', 'funder_members.funder_id', 'funder_members.user_id', 'funder_members.active', 'funder_members.is_admin', 'funder_members.role', 'funder_members.created_at',
      'partner_prefs.user_id', 'partner_prefs.funder_id',
      'funder_changes.funder_id', 'funder_changes.member_id', 'funder_changes.action', 'funder_changes.details'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funder_changes' and column_name = 'member_id' and is_nullable = 'NO') then
    -- aqui gravamos member_id do novo membro, então não bloqueia; só avisa
    raise notice 'funder_changes.member_id é NOT NULL (ok para esta migração)';
  end if;
  foreach v_fn in array array['public.partner_switch_funder(uuid)', 'public.partner_my_funders()', 'public.partner_add_funder(jsonb)'] loop
    if to_regprocedure(v_fn) is not null then
      select pg_get_function_result(to_regprocedure(v_fn)::oid) into v_old;
      raise notice 'ATENÇÃO: % já existe (retorna %). create or replace vai SUBSTITUIR o corpo: compare antes (documento, seção 9).', v_fn, v_old;
    end if;
  end loop;
end $$;

-- 1) Internas ----------------------------------------------------------------------------------------------------------------------------------
create or replace function public._partner_max_funders() returns integer
language sql immutable security definer set search_path to '' as $function$ select 5 $function$;

-- grava o fundo em uso. Trava por usuário: duas abas trocando ao mesmo tempo não geram duas linhas.
create or replace function public._partner_set_pref(p_user uuid, p_funder uuid) returns void
language plpgsql volatile security definer set search_path to '' as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('partner_prefs:' || p_user::text, 0));
  update public.partner_prefs set funder_id = p_funder where user_id = p_user;
  if not found then insert into public.partner_prefs (user_id, funder_id) values (p_user, p_funder); end if;
end $function$;

-- 2) partner_my_funders -------------------------------------------------------------------------------------------------------------------------
-- { active: <id do fundo em uso, o mesmo de _partner()>, max: 5, can_add: bool, funders: [ {id, legal_name, trade_name, kind, role, is_admin, in_use, routing, verification} ] }
-- verification: 'approved' (routing=true) ou 'in_review' (routing=false: cadastro em análise pela Lottus). Sem CNPJ, sem e-mail, sem dado de outro membro.
create or replace function public.partner_my_funders() returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_n int; v_list jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'legal_name', f.legal_name, 'trade_name', f.trade_name, 'kind', f.kind,
           'role', x.role, 'is_admin', x.is_admin, 'in_use', f.id = m.funder_id, 'routing', f.routing,
           'verification', case when f.routing then 'approved' else 'in_review' end) order by f.legal_name, f.id), '[]'::jsonb), count(*)
    into v_list, v_n
    from public.funder_members x join public.funders f on f.id = x.funder_id and f.active
   where x.user_id = (select auth.uid()) and x.active;
  return jsonb_build_object('active', m.funder_id, 'max', public._partner_max_funders(), 'can_add', v_n < public._partner_max_funders(), 'funders', v_list);
end $function$;

-- 3) partner_switch_funder ----------------------------------------------------------------------------------------------------------------------
create or replace function public.partner_switch_funder(p_funder uuid) returns jsonb
language plpgsql volatile security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'unauthorized'; end if;
  if p_funder is null then raise exception 'invalid'; end if;
  -- vínculo ativo do PRÓPRIO usuário em fundo ativo; fundo alheio, inexistente ou inativo dão a mesma resposta (sem enumeração)
  if not exists (select 1 from public.funder_members x join public.funders f on f.id = x.funder_id and f.active
                  where x.user_id = v_uid and x.active and x.funder_id = p_funder) then
    raise exception 'forbidden';
  end if;
  perform public._partner_set_pref(v_uid, p_funder);
  return jsonb_build_object('funder_id', p_funder);
end $function$;

-- 4) partner_add_funder -------------------------------------------------------------------------------------------------------------------------
-- p = o MESMO objeto de partner_signup (kind, legal_name, cnpj, ...). Erros próprios: unauthorized, forbidden (sem vínculo ativo: quem não tem fundo usa o cadastro aberto),
-- invalid, funder_limit, rate_limited, add_failed. Os demais (funder_exists, cnpj_invalid, cpf_invalid, terms_required, signup_limit, wrong_surface_partners, email_not_confirmed...) vêm de partner_signup.
create or replace function public.partner_add_funder(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); m public.funder_members; v_before uuid[]; v_new uuid; v_member uuid; v_n int; v_recent int;
begin
  if v_uid is null then raise exception 'unauthorized'; end if;
  m := public._partner();                                    -- exige vínculo ativo em fundo ativo (forbidden)
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 20000 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('partner_add_funder:' || v_uid::text, 0));   -- duplo clique/2 abas: uma por vez
  select count(*) into v_n from public.funder_members x join public.funders f on f.id = x.funder_id and f.active where x.user_id = v_uid and x.active;
  if v_n >= public._partner_max_funders() then raise exception 'funder_limit'; end if;
  select count(*) into v_recent from public.funder_members x where x.user_id = v_uid and x.created_at > now() - interval '24 hours';
  if v_recent >= 3 then raise exception 'rate_limited'; end if;
  v_before := array(select x.funder_id from public.funder_members x where x.user_id = v_uid);
  perform public.partner_signup(p);                          -- única regra de criação (validações, termos, routing=false, administrador)
  select x.funder_id, x.id into v_new, v_member from public.funder_members x
   where x.user_id = v_uid and x.active and x.funder_id <> all (v_before) order by x.created_at desc, x.id limit 1;
  if v_new is null then raise exception 'add_failed'; end if;  -- partner_signup voltou sem criar vínculo novo: desfaz tudo
  perform public._partner_set_pref(v_uid, v_new);            -- o portal abre já no fundo novo (em análise)
  insert into public.funder_changes (funder_id, member_id, action, details) values (v_new, v_member, 'funder_added', jsonb_build_object('via', 'add_funder'));
  return jsonb_build_object('funder_id', v_new, 'verification', 'in_review');
end $function$;

-- 5) Grants ------------------------------------------------------------------------------------------------------------------------------------
revoke all on function public.partner_my_funders() from public, anon;
revoke all on function public.partner_switch_funder(uuid) from public, anon;
revoke all on function public.partner_add_funder(jsonb) from public, anon;
grant execute on function public.partner_my_funders() to authenticated;
grant execute on function public.partner_switch_funder(uuid) to authenticated;
grant execute on function public.partner_add_funder(jsonb) to authenticated;
revoke all on function public._partner_max_funders() from public, anon, authenticated;
revoke all on function public._partner_set_pref(uuid, uuid) from public, anon, authenticated;
grant execute on function public._partner_max_funders() to service_role;
grant execute on function public._partner_set_pref(uuid, uuid) to service_role;
