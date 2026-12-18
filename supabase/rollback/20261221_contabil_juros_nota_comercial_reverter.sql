-- Reverte 20261221900000: remove a provisão mensal dos juros de nota comercial/CCB e restaura o catálogo e a apropriação linear.
do $$
declare
  v_o1 oid := to_regprocedure('public._acct_rule_catalog()'); v_o2 oid := to_regprocedure('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'); v_o3 oid := to_regprocedure('public._acct_sync(uuid)');
  v_def text; v_a1 text; v_a2 text; v_a3 text; v_b text; v_n int; i int;
  c_new text := $q$jsonb_build_object('key','juros_nota_comercial','label','Juros de nota comercial','base','juros do período','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Como contabilizar os juros da nota comercial (provisão e pagamento)?')$q$;
  c_old text := $q$jsonb_build_object('key','juros_nota_comercial','label','Juros de nota comercial e CCB','base','juros do mês','group','Operações','emitted',true,'default','Sem esta regra não gera lançamento. Com a regra: no último dia de cada mês, juros pelo método dos juros efetivos (taxa mensal da operação, dias/30) sobre as parcelas da nota comercial e da CCB; substitui a apropriação linear dessas operações. O recebimento da parcela baixa os direitos creditórios (sem lançamento de baixa de juros à parte)')$q$;
  p_new text := $q$when 'apr' then 'apropriacao_operacao' else null end;$q$;
  p_old text := $q$when 'apr' then 'apropriacao_operacao' when 'jnc' then 'juros_nota_comercial' else null end;$q$;
  s_new text[] := array[
    $q$                     where o.funder_id = f and o.status::text in ('paid','settled') and o.gross_amount - o.net_amount > 0),$q$,
    $q$  analyze pg_temp._valid;$q$];
  s_old text[] := array[
    $q$                     where o.funder_id = f and o.status::text in ('paid','settled') and o.gross_amount - o.net_amount > 0
                       and not (o.instrument::text in ('nota_comercial','ccb') and exists (select 1 from public.acct_rules rn join public.acct_events en on en.id = rn.event_id and en.active where rn.funder_id = f and rn.scope = 'lottus' and rn.tx_type = 'juros_nota_comercial'))),$q$,
    $q$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and rt.tx_type = 'juros_nota_comercial') then
    for r in
      with base as (select o.id op, c.legal_name, coalesce(o.start_date, o.paid_at::date, o.approved_at::date, o.created_at::date) ds, coalesce(o.monthly_rate, 0) rt
                      from public.operations o join public.companies c on c.id = o.company_id
                     where o.funder_id = f and o.status::text in ('paid','settled') and o.instrument::text in ('nota_comercial','ccb')),
           it as (select b.op, b.ds, b.rt, oi.days, oi.amount, oi.discount from base b join public.operation_items oi on oi.operation_id = b.op where oi.days > 0 and oi.discount > 0),
           mon as (select b.op, (date_trunc('month', g) + interval '1 month - 1 day')::date me
                     from base b, generate_series(date_trunc('month', b.ds), date_trunc('month', v_today::timestamp), interval '1 month') g),
           cum as (select m.op, m.me, round(sum(case when m.me >= i.ds + i.days then i.discount
                                                     else least(i.discount, greatest(0, (i.amount - i.discount) * (power(1 + i.rt, (m.me - i.ds)::numeric / 30.0) - 1))) end), 2) c
                     from mon m join it i on i.op = m.op where m.me <= v_today group by 1, 2)
      select cu.op, b2.legal_name, cu.me, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.me), 0) delta
        from cum cu join base b2 on b2.op = cu.op
    loop
      continue when r.delta < 0.01 or r.me < v_start;
      v_src := 'jnc:' || r.op || ':' || to_char(r.me, 'YYYYMM'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.me, 'Juros ' || to_char(r.me, 'MM/YYYY') || ' · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_key(f, 'rend_apropriar'), 's', r.delta), jsonb_build_object('a', public._acct_key(f, 'rec_dc'), 's', -r.delta)));
    end loop;
  end if;
  analyze pg_temp._valid;$q$];
begin
  if v_o1 is null or v_o2 is null or v_o3 is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a1, v_def from pg_proc where oid = v_o1;
  if position('Juros de nota comercial e CCB' in v_def) = 0 then raise exception 'pre_check: patch não está aplicado'; end if;
  v_n := (length(v_def) - length(replace(v_def, c_old, ''))) / length(c_old);
  if v_n <> 1 then raise exception 'pre_check: item do catálogo ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, c_old, c_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a2, v_def from pg_proc where oid = v_o2;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_post ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a3, v_def from pg_proc where oid = v_o3;
  for i in 1 .. 2 loop
    v_n := (length(v_def) - length(replace(v_def, s_old[i], ''))) / length(s_old[i]);
    if v_n <> 1 then raise exception 'pre_check: trecho % do _acct_sync ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, s_old[i], s_new[i]);
  end loop;
  execute v_def;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o1; if v_b <> v_a1 then raise exception 'post_check: ACL do catálogo mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o2; if v_b <> v_a2 then raise exception 'post_check: ACL do _acct_post mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o3; if v_b <> v_a3 then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
  if position('juros_nota_comercial' in pg_get_functiondef(v_o2)) > 0 or position('juros_nota_comercial' in pg_get_functiondef(v_o3)) > 0 or position('Juros de nota comercial e CCB' in pg_get_functiondef(v_o1)) > 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
