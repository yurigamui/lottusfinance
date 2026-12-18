-- Partners · Contabilidade: lançamentos de OPERAÇÃO (custo de escrituração, comissão da operação e PAGAMENTOS ligados à operação) passam a ser datados no DIA DA OPERAÇÃO · APLICADA em produção em 21/12/2026 com OK do Yuri ("Aplique tudo").
-- Pedido do Yuri (18/12/2026): "O custo de escrituração deve ser lançado no dia da operação, e não no dia atual" e "Os lançamentos em Pagamentos devem ser lançados no dia da operação, não no dia atual".
-- Hoje: 'escr:' e 'comop:' usam a data de APROVAÇÃO (= hoje, quando a operação é aprovada hoje com data antiga) e 'pay:' usa a data em que o pagamento foi registrado.
-- Depois: data da operação = coalesce(operations.start_date, paid_at, approved_at, created_at). Vale para 'escr:', 'comop:' e para 'pay:' dos tipos operacao, comissao_operacao e escrituracao (ref_id = operação).
--   'pay:' de pagamento avulso, resgate e comissão de integralização continuam datados no pagamento. 'op:' (operação paga ao cedente) NÃO muda (já usa paid_at, igual à data da operação nos dados atuais).
--   Lançamento anterior ao início da contabilidade do fundo (acct_start) não é gerado. Os lançamentos já existentes são REGERADOS com a nova data na próxima sincronização (o _acct_sync troca data/assinatura).
-- Altera SÓ public._acct_sync(uuid) por patch exato (aborta se algum trecho não ocorrer exatamente 1 vez; ACL conferida antes/depois). Independe da migração 20261220100000 (trechos diferentes).
-- Reversão: supabase/rollback/20261221_contabil_data_operacao_reverter.sql. Teste local: bash scripts/partners-local/dataoperacao-run.sh
do $$
declare
  v_oid oid := to_regprocedure('public._acct_sync(uuid)'); v_def text; v_acl text; v_aclb text; v_n int; i int;
  v_old text[] := array[
    $q$select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d,$q$,
    $q$where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop$q$,
    $q$coalesce(p.paid_at, p.created_at)::date d, p.who,$q$,
    $q$    v_src := 'pay:' || r.id; insert into pg_temp._valid$q$];
  v_new text[] := array[
    $q$select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date d,$q$,
    $q$where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date >= v_start loop$q$,
    $q$coalesce((select coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date from public.operations o where o.id = p.ref_id and o.funder_id = f and p.kind in ('operacao','comissao_operacao','escrituracao')), coalesce(p.paid_at, p.created_at)::date) d, p.who,$q$,
    $q$    continue when r.d < v_start;
    v_src := 'pay:' || r.id; insert into pg_temp._valid$q$];
begin
  if v_oid is null then raise exception 'pre_check: _acct_sync não encontrada'; end if;
  if to_regclass('public.operations') is null then raise exception 'pre_check: operations não encontrada'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl, v_def from pg_proc where oid = v_oid;
  for i in 1 .. array_length(v_old, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % ocorre % vez(es) no _acct_sync (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, v_old[i], v_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_aclb from pg_proc where oid = v_oid;
  if v_acl <> v_aclb then raise exception 'post_check: ACL mudou'; end if;
  if position('o.start_date, o.paid_at, o.approved_at' in pg_get_functiondef(v_oid)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
