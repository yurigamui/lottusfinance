-- Partners · API de leitura com multi-fundo: _api_updated_values elege QUALQUER membro ativo do fundo da chave · APLICADA em produção em 18/12/2026 com o OK do Yuri.
-- Problema (lido em produção, 18/12/2026): _api_updated_values só elegia membro que NÃO tem outro fundo ativo. Com multi-fundo, se todos os membros do fundo têm outro fundo, valor_atualizado saía vazio ({}) SEM aviso.
-- Evidência de que a restrição é desnecessária: a cadeia chamada (_op_updated_value -> _op_note, _note_chain_value, _ff_state, _today_br) NÃO usa _partner()/_partner_admin()/_my_funder_id();
--   o único uso de auth.uid() é em _op_updated_value, que confere se o usuário é membro ATIVO do fundo DA PRÓPRIA OPERAÇÃO (não do "fundo em uso"). O isolamento continua garantido por 2 filtros: o.funder_id = p_funder
--   e essa conferência de membro. Um membro de A e B consultando A só enxerga operações de A.
-- O QUE MUDA: remove só a cláusula "not exists (... m2 ... outro fundo ...)" da eleição do membro. Patch exato (aborta se não ocorrer 1 vez; ACL conferida). Reversão: supabase/rollback/20261218_api_valor_multifundo_reverter.sql.
do $$
declare v_oid oid := to_regprocedure('public._api_updated_values(uuid,uuid[])'); v_def text; v_acl_before text; v_acl_after text; v_n int;
  v_old text := $o$ and not exists (select 1 from public.funder_members m2 where m2.user_id = m.user_id and m2.active and m2.funder_id <> p_funder)$o$;
  v_new text := '';
begin
  if v_oid is null then raise exception 'pre_check: _api_updated_values(uuid,uuid[]) não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl_before, v_def from pg_proc where oid = v_oid;
  v_n := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_n <> 1 then raise exception 'pre_check: trecho da eleição ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, v_old, v_new);
  select coalesce(proacl::text, '') into v_acl_after from pg_proc where oid = v_oid;
  if v_acl_before <> v_acl_after then raise exception 'post_check: ACL mudou (% -> %)', v_acl_before, v_acl_after; end if;
  if position('m2.funder_id <> p_funder' in (select pg_get_functiondef(v_oid))) > 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
