-- Reverte 20261221400000: o estorno volta a apagar o lançamento 'op:' sem reversão. Atenção: apaga a tabela acct_op_reversals (os lançamentos oporig/oprev somem na próxima sincronização).
do $$
declare
  v_oid1 oid := to_regprocedure('public._acct_sync(uuid)'); v_oid2 oid := to_regprocedure('public.partner_operation_undo_payment(uuid)');
  v_def text; v_acl1 text; v_acl2 text; v_acl1b text; v_acl2b text; v_n int;
  s_old text := $q$  for r in select v.id, v.orig_date, v.orig_history, v.rev_history, v.lines, v.reversed_on from public.acct_op_reversals v where v.funder_id = f loop
    continue when r.orig_date < v_start;
    v_src := 'oporig:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.orig_date, r.orig_history, v_src, r.lines);
    continue when r.reversed_on < v_start;
    v_src := 'oprev:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.reversed_on, r.rev_history, v_src, (select jsonb_agg(jsonb_build_object('a', x ->> 'a', 's', -((x ->> 's')::numeric))) from jsonb_array_elements(r.lines) x));
  end loop;
  analyze pg_temp._valid;$q$;
  s_new text := $q$  analyze pg_temp._valid;$q$;
  u_old text := $q$  insert into public.acct_op_reversals (funder_id, operation_id, orig_date, orig_history, rev_history, lines, reversed_on)
  select e.funder_id, p_op, e.entry_date, e.history, 'Estorno do pagamento · ' || regexp_replace(e.history, '^Operação paga · ', ''),
         (select jsonb_agg(jsonb_build_object('a', l.account_id, 's', l.debit - l.credit) order by l.id) from public.acct_lines l where l.entry_id = e.id), public._today_br()
    from public.acct_entries e where e.funder_id = m.funder_id and e.source = 'op:' || p_op and exists (select 1 from public.acct_lines l2 where l2.entry_id = e.id);
  update public.operations set status = 'approved', paid_at = null, payout_reference = null, updated_at = now() where id = p_op;$q$;
  u_new text := $q$  update public.operations set status = 'approved', paid_at = null, payout_reference = null, updated_at = now() where id = p_op;$q$;
begin
  if v_oid1 is null or v_oid2 is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl1, v_def from pg_proc where oid = v_oid1;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_sync ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid2;
  v_n := (length(v_def) - length(replace(v_def, u_old, ''))) / length(u_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do estorno ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, u_old, u_new);
  select coalesce(proacl::text, '') into v_acl1b from pg_proc where oid = v_oid1;
  select coalesce(proacl::text, '') into v_acl2b from pg_proc where oid = v_oid2;
  if v_acl1 <> v_acl1b or v_acl2 <> v_acl2b then raise exception 'post_check: ACL mudou'; end if;
  if position('acct_op_reversals' in pg_get_functiondef(v_oid1)) > 0 or position('acct_op_reversals' in pg_get_functiondef(v_oid2)) > 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
drop table if exists public.acct_op_reversals;
