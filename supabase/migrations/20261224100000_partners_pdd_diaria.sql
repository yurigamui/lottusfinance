-- Partners · PDD passa a movimentar a contabilidade NO DIA (pedido do Yuri em 23/12/2026), não mais no fim do mês.
-- Lança, por operação, em cada dia em que a PDD requerida muda: parcela entra numa faixa maior de atraso (vencimento + "de" da faixa), é paga, é cancelada ou recebe pagamento parcial.
-- Valor = PDD requerida do dia − PDD requerida do dia anterior de mudança (aumento: linhas do evento; redução: lado invertido). Parcela paga/cancelada no dia sai da base nesse mesmo dia.
-- Fonte do lançamento: 'pdd:<operação>:AAAAMMDD' (os 'pdd:...:AAAAMM' mensais deixam de existir e a própria sincronização os apaga).
-- Substitui por patch exato o bloco da PDD em _acct_sync (aborta se os marcadores não ocorrerem exatamente uma vez; ACL conferida) e o texto do catálogo.
do $$
declare
  v_oid oid := to_regprocedure('public._acct_sync(uuid)'); v_cat oid := to_regprocedure('public._acct_rule_catalog()');
  v_def text; v_acl text; v_a int; v_b int; v_n int;
  m_ini text := E'  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = ''lottus'' and split_part(rt.tx_type, '':'', 1) = ''pdd'')';
  m_fim text := E'  analyze pg_temp._valid;';
  v_new text := $q$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and split_part(rt.tx_type, ':', 1) = 'pdd')
     and exists (select 1 from public.pdd_bands pq where pq.funder_id = f and pq.pct > 0) then
    for r in
      with base as (select o.id op, c.legal_name
                      from public.operations o join public.companies c on c.id = o.company_id
                     where o.funder_id = f and o.status::text in ('paid','settled') and o.instrument is distinct from 'fluxo_futuro'),
           inst as (select b.op, oi.installment_id, oi.amount, coalesce(rc.due_date, ii.due_date) due,
                           case when rc.status = 'paid' then (rc.paid_at at time zone 'America/Sao_Paulo')::date
                                when rc.status = 'cancelled' then (coalesce(rc.closed_at, rc.updated_at) at time zone 'America/Sao_Paulo')::date end closed_on
                      from base b
                      join public.operation_items oi on oi.operation_id = b.op
                      join public.invoice_installments ii on ii.id = oi.installment_id
                      left join public.receivable_charges rc on rc.installment_id = oi.installment_id),
           ch as (select i.op, i.due + pb.from_days d from inst i join public.pdd_bands pb on pb.funder_id = f
                  union select i.op, i.closed_on from inst i where i.closed_on is not null
                  union select i.op, rp.paid_on from inst i join public.receivable_partials rp on rp.installment_id = i.installment_id),
           dd as (select distinct op, d from ch where d <= v_today),
           prov as (select dd.op, dd.d, round(sum(greatest(i.amount - coalesce((select sum(rp.applied_principal) from public.receivable_partials rp where rp.installment_id = i.installment_id and rp.paid_on <= dd.d), 0), 0) * pb.pct / 100), 2) c
                      from dd
                      join inst i on i.op = dd.op
                      join public.pdd_bands pb on pb.funder_id = f and dd.d - i.due between pb.from_days and coalesce(pb.to_days, 100000)
                     where i.closed_on is null or i.closed_on > dd.d
                     group by 1, 2),
           cum as (select dd.op, dd.d, coalesce(p.c, 0) c from dd left join prov p on p.op = dd.op and p.d = dd.d)
      select cu.op, b2.legal_name, cu.d, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.d), 0) delta
        from cum cu join base b2 on b2.op = cu.op
    loop
      continue when abs(r.delta) < 0.01 or r.d < v_start;
      v_src := 'pdd:' || r.op || ':' || to_char(r.d, 'YYYYMMDD'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'PDD ' || to_char(r.d, 'DD/MM/YYYY') || ' · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_key(f, 'dc_vencer'), 's', r.delta), jsonb_build_object('a', public._acct_key(f, 'rend_apropriar'), 's', -r.delta)));
    end loop;
  end if;
$q$;
begin
  if v_oid is null or v_cat is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), replace(pg_get_functiondef(oid), E'\r', '') into v_acl, v_def from pg_proc where oid = v_oid;
  if position('to_char(r.d, ''YYYYMMDD'')' in v_def) > 0 then raise notice 'patch já aplicado em _acct_sync'; else
    v_n := (length(v_def) - length(replace(v_def, m_ini, ''))) / length(m_ini);
    if v_n <> 1 then raise exception 'pre_check: início do bloco PDD ocorre % vez(es)', v_n; end if;
    v_a := position(m_ini in v_def);
    v_b := position(m_fim in substr(v_def, v_a));
    if v_b = 0 then raise exception 'pre_check: fim do bloco PDD não encontrado'; end if;
    execute substr(v_def, 1, v_a - 1) || v_new || substr(v_def, v_a + v_b - 1);
    if (select coalesce(proacl::text, '') from pg_proc where oid = v_oid) <> v_acl then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
    if position('to_char(r.d, ''YYYYMMDD'')' in pg_get_functiondef(v_oid)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
  end if;
  select coalesce(proacl::text, ''), replace(pg_get_functiondef(oid), E'\r', '') into v_acl, v_def from pg_proc where oid = v_cat;
  if position('no último dia de cada mês, lança a variação da PDD' in v_def) > 0 then
    execute replace(v_def, 'no último dia de cada mês, lança a variação da PDD', 'no dia em que a PDD de uma operação muda, lança a variação da PDD');
    if (select coalesce(proacl::text, '') from pg_proc where oid = v_cat) <> v_acl then raise exception 'post_check: ACL do catálogo mudou'; end if;
  end if;
end $$;
