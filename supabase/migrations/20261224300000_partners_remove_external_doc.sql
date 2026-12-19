-- Remover o registro de um documento "assinado externamente" da operação (admin; fica no histórico).
create or replace function public.partner_op_external_doc_remove(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); d public.operation_external_docs;
begin
  select * into d from public.operation_external_docs where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  delete from public.operation_external_docs where id = p_id;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'op_external_doc_removed', jsonb_build_object('operation_id', d.operation_id, 'kind', d.kind, 'platform', d.platform, 'signed_on', d.signed_on, 'file_name', d.file_name));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.partner_op_external_doc_remove(uuid) from public, anon;
grant execute on function public.partner_op_external_doc_remove(uuid) to authenticated;
