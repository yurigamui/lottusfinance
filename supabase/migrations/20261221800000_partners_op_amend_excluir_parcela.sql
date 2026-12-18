-- Partners · EXCLUIR PARCELA DE OPERAÇÃO JÁ PAGA (partner_op_amend aceita "removes") · APLICADA em produção em 21/12/2026 com OK do Yuri.
-- Pedido do Yuri (21/12/2026): em todas as partes com parcelas/tranches deve ser possível excluir parcelas.
-- Hoje: partner_op_amend só altera (changes) e inclui (adds) parcelas em aberto. Depois: aceita p->'removes' = [uuid da parcela]. Regras:
--   · a parcela precisa pertencer à operação; não pode ter cobrança paga nem recebimento parcial (installment_paid); não pode ser a última da operação (last_installment);
--   · cobranças em aberto da parcela são marcadas 'cancelled' (closed_reason 'parcela excluída'); boleto já registrado no banco entra na contagem 'reissue' (o front avisa para cancelar no banco);
--   · a parcela sai de operation_items (o histórico fica em operation_amendments, kind 'excluida', e no aditivo);
--   · como changes/adds, NÃO recalcula operations.gross_amount/net_amount (o lançamento contábil da operação não muda; ajuste fica a cargo do aditivo).
-- Altera SÓ partner_op_amend(uuid, jsonb), patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida). Reversão: supabase/rollback/20261221_op_amend_excluir_parcela_reverter.sql. Teste: bash scripts/partners-local/excluir-run.sh
do $$
declare
  v_oid oid := to_regprocedure('public.partner_op_amend(uuid,jsonb)'); v_def text; v_acl text; v_acl2 text; v_n int;
  s_old text := $q$  for a in select * from jsonb_array_elements(coalesce(p->'adds', '[]'::jsonb)) loop$q$;
  s_new text := $q$  for c in select * from jsonb_array_elements(coalesce(p->'removes', '[]'::jsonb)) loop
    v_inst := (c #>> '{}')::uuid;
    select i.* into ii from public.invoice_installments i join public.operation_items oi on oi.installment_id = i.id and oi.operation_id = p_op where i.id = v_inst for update of i;
    if not found then raise exception 'not_found'; end if;
    if exists (select 1 from public.receivable_charges rc where rc.installment_id = v_inst and rc.status = 'paid') or exists (select 1 from public.receivable_partials rp where rp.installment_id = v_inst) then raise exception 'installment_paid'; end if;
    if (select count(*) from public.operation_items where operation_id = p_op) <= 1 then raise exception 'last_installment'; end if;
    select count(*) into v_n from public.receivable_charges rc where rc.installment_id = v_inst and rc.status not in ('paid', 'cancelled') and rc.our_number is not null;
    v_reissue := v_reissue + v_n;
    v_log := v_log || jsonb_build_object('kind', 'excluida', 'installment_id', v_inst, 'number', ii.number, 'due_from', ii.due_date, 'amount_from', ii.amount);
    update public.receivable_charges set status = 'cancelled', closed_at = now(), closed_reason = 'parcela excluída', updated_at = now() where installment_id = v_inst and status not in ('paid', 'cancelled');
    delete from public.operation_items where operation_id = p_op and installment_id = v_inst;
  end loop;
  for a in select * from jsonb_array_elements(coalesce(p->'adds', '[]'::jsonb)) loop$q$;
begin
  if v_oid is null then raise exception 'pre_check: partner_op_amend não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl, v_def from pg_proc where oid = v_oid;
  if position($q$'removes'$q$ in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid;
  if v_acl <> v_acl2 then raise exception 'post_check: ACL mudou'; end if;
  if position($q$'removes'$q$ in v_def) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
