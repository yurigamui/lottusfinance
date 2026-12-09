-- grants como em produção: RPCs públicas só para authenticated; internas sem execute para anon/authenticated
do $$ declare r record; begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    if r.proname like 'partner\_%' then execute format('grant execute on function %s to authenticated', r.sig); end if;
  end loop; end $$;
create table public._mae_snap as
  select p.proname, p.prosrc, p.proacl::text acl, p.proconfig::text cfg from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('_op_doc_item','_op_sig_state','_op_docs','_operation_documents','partner_operation_docs','partner_op_mark_signed');
