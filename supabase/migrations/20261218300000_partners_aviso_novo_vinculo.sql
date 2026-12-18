-- Partners · Multi-fundo: e-mail de aviso a quem é ADICIONADO a um fundo (decisão P4 do Yuri, 18/12/2026) · APLICADA em produção em 18/12/2026 com o OK do Yuri (texto aprovado).
-- Altera SÓ public.partner_save_member (patch exato em 3 pontos; aborta se algum trecho não ocorrer exatamente 1 vez; ACL conferida antes/depois). Reversão: supabase/rollback/20261218_aviso_novo_vinculo_reverter.sql.
-- Contexto lido em produção: partner_save_member exige que a pessoa JÁ tenha conta (auth.users; senão 'user_not_found'), então toda pessoa adicionada já tem conta e hoje não recebe nada.
-- O QUE MUDA: quando o vínculo passa a ficar ATIVO (não existia ou estava inativo) e a pessoa não é quem está salvando, enfileira 1 e-mail pelo mesmo caminho dos demais (public._send_email, Postmark; respeita o
--   modo de ambientação por fundo via meta.funder_id e grava em email_log). Falha no envio NUNCA desfaz o salvamento (bloco EXCEPTION). Editar quem já está ativo NÃO envia. Nada de CPF/telefone no e-mail.
-- TEXTO (rascunho; [preencher] aprovação final do Yuri antes de aplicar): assunto "Você ganhou acesso a um fundo no Lottus Partners · <fundo>"; corpo: quem adicionou, fundo, tipo de acesso, como trocar de fundo, orientação se não esperava.
do $$
declare
  v_oid oid := to_regprocedure('public.partner_save_member(jsonb)');
  v_def text; v_acl_before text; v_acl_after text; v_n int; i int;
  v_old text[] := array[
    $o$v_lim numeric := nullif(p ->> 'approval_limit', '')::numeric;$o$,
    $o$insert into public.funder_members (funder_id, user_id, name, cpf, email, role, can_sign, is_admin, approval_limit, active, invited_by)$o$,
    $o$perform public._funder_change(m, 'member_saved', jsonb_build_object('email', v_email, 'access', v_access, 'approval_limit', v_lim, 'active', v_active));$o$];
  v_new text[] := array[
    $n$v_lim numeric := nullif(p ->> 'approval_limit', '')::numeric; v_was text;$n$,
    $n$v_was := (select case when x.active then 'active' else 'inactive' end from public.funder_members x where x.funder_id = m.funder_id and x.user_id = v_uid);
  insert into public.funder_members (funder_id, user_id, name, cpf, email, role, can_sign, is_admin, approval_limit, active, invited_by)$n$,
    $n$perform public._funder_change(m, 'member_saved', jsonb_build_object('email', v_email, 'access', v_access, 'approval_limit', v_lim, 'active', v_active));
  if v_active and v_was is distinct from 'active' and v_uid <> m.user_id then
    begin
      perform public._send_email(v_email,
        'Você ganhou acesso a um fundo no Lottus Partners · ' || coalesce((select coalesce(f.trade_name, f.legal_name) from public.funders f where f.id = m.funder_id), ''),
        public._email_html('Você foi adicionado a um fundo',
          array['Olá, ' || public._html_escape(split_part(trim(p ->> 'name'), ' ', 1)) || '.',
                public._html_escape(coalesce(m.name, 'Um administrador')) || ' adicionou você ao fundo <b>' || public._html_escape(coalesce((select coalesce(f.trade_name, f.legal_name) from public.funders f where f.id = m.funder_id), '')) || '</b> no Lottus Partners, com acesso de <b>' || case v_access when 'admin' then 'Administrador' when 'approver' then 'Aprovador' else 'Consulta' end || '</b>.',
                'Você já tem conta: entre com o seu e-mail e a sua senha de sempre. Se você participa de mais de um fundo, escolha qual usar no seletor de fundos, no topo da tela.',
                'Se você não esperava este acesso, avise o administrador do fundo.'],
          'Abrir o Lottus Partners', rtrim(coalesce((select partners_url from public.app_settings where id = 1), 'https://partners.lottusfinance.com.br'), '/') || '/#/painel'),
        'Você foi adicionado a um fundo no Lottus Partners. Acesse com o seu e-mail e a sua senha de sempre.',
        'partner_member_added', jsonb_build_object('funder_id', m.funder_id::text));
    exception when others then
      raise warning 'partner_save_member: aviso de novo vínculo não enviado (sqlstate %)', sqlstate;
    end;
  end if;$n$];
begin
  if v_oid is null then raise exception 'pre_check: partner_save_member(jsonb) não encontrada'; end if;
  foreach v_def in array array['public._send_email(text,text,text,text,text,jsonb,text,boolean)', 'public._email_html(text,text[],text,text)', 'public._html_escape(text)'] loop
    if to_regprocedure(v_def) is null then raise exception 'pre_check: % não encontrada', v_def; end if;
  end loop;
  if to_regclass('public.app_settings') is null then raise exception 'pre_check: app_settings não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl_before, v_def from pg_proc where oid = v_oid;
  for i in 1 .. array_length(v_old, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % ocorre % vez(es) em partner_save_member (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = v_oid;
  if v_acl_before <> v_acl_after then raise exception 'post_check: ACL de partner_save_member mudou (% -> %)', v_acl_before, v_acl_after; end if;
  if position('partner_member_added' in (select pg_get_functiondef(v_oid))) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
