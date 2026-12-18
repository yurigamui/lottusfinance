-- Reverte 20261221200000: volta a data de aprovação ('escr:'/'comop:') e a data do pagamento ('pay:'). Os lançamentos são regerados com as datas antigas na próxima sincronização.
do $$
declare
  v_oid oid := to_regprocedure('public._acct_sync(uuid)'); v_def text; v_n int; i int;
  v_new text[] := array[
    $q$select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date d,$q$,
    $q$where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date >= v_start loop$q$,
    $q$coalesce((select coalesce(o.start_date, o.paid_at, o.approved_at, o.created_at)::date from public.operations o where o.id = p.ref_id and o.funder_id = f and p.kind in ('operacao','comissao_operacao','escrituracao')), coalesce(p.paid_at, p.created_at)::date) d, p.who,$q$,
    $q$    continue when r.d < v_start;
    v_src := 'pay:' || r.id; insert into pg_temp._valid$q$];
  v_old text[] := array[
    $q$select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d,$q$,
    $q$where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop$q$,
    $q$coalesce(p.paid_at, p.created_at)::date d, p.who,$q$,
    $q$    v_src := 'pay:' || r.id; insert into pg_temp._valid$q$];
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid;
  for i in 1 .. array_length(v_new, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_new[i], ''))) / length(v_new[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, v_new[i], v_old[i]);
  end loop;
  execute v_def;
end $$;
