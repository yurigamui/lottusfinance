-- Partners · Contabilidade C4: APROPRIAÇÃO MENSAL DO RENDIMENTO DAS OPERAÇÕES · APLICADA em produção em 21/12/2026 com OK do Yuri.
-- Decisão do Yuri (18/12/2026, C4): reconhecer o rendimento por competência, MENSAL, no último dia do mês, proporcional aos dias corridos de cada operação:
--   D Rendimento a apropriar / C Receita de direitos creditórios. Só vale com regra cadastrada (opt-in).
-- Opt-in por fundo: regra "Apropriação do rendimento de operações" (tx_type 'apropriacao_operacao') com evento ativo (as contas vêm do evento; base = rendimento do mês).
-- Cálculo (por operação paga): rendimento total D = valor de face − líquido pago (é o que o lançamento da operação deixou em Rendimento a apropriar). D é repartido entre as parcelas
--   pelo peso valor × dias (operation_items.amount × days) e cada parcela é apropriada de forma LINEAR desde a data do pagamento até days dias depois.
--   Em cada último dia de mês (já encerrado, ≤ hoje) lança-se o acumulado até a data menos o já lançado; a soma fecha exatamente em D. Mês corrente só entra quando termina.
-- Estorno do pagamento: a operação deixa de existir como paga e as apropriações somem junto (a reversão do lançamento da operação, C2, já zera o restante).
-- NÃO cobre: liquidação antecipada (o rendimento ainda não apropriado de parcela paga antes do vencimento continua em "a apropriar"; ver pendência P-CONT-09).
-- Altera _acct_rule_catalog(), _acct_post(7 args) e _acct_sync(uuid) por patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida). Reversão: supabase/rollback/20261221_contabil_apropriacao_mensal_reverter.sql. Teste: bash scripts/partners-local/apropriacao-run.sh
do $$
declare
  v_o1 oid := to_regprocedure('public._acct_rule_catalog()'); v_o2 oid := to_regprocedure('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'); v_o3 oid := to_regprocedure('public._acct_sync(uuid)');
  v_def text; v_a1 text; v_a2 text; v_a3 text; v_b text; v_n int;
  c_old text := $q$jsonb_build_object('key','apropriacao_operacao','label','Apropriação do rendimento de operações','base','rendimento do período','group','Operações','emitted',false,'default','Não gera lançamento: o Rendimento a apropriar não é reconhecido ao longo do tempo','pending','Reconhecer a receita por competência? Periodicidade e contas.')$q$;
  c_new text := $q$jsonb_build_object('key','apropriacao_operacao','label','Apropriação do rendimento de operações','base','rendimento do mês','group','Operações','emitted',true,'default','Sem esta regra não gera lançamento. Com a regra: no último dia de cada mês, D Rendimento a apropriar / C Receita de direitos creditórios, proporcional aos dias corridos de cada operação paga')$q$;
  p_old text := $q$when 'rec' then 'recebimento_sacado' else null end;$q$;
  p_new text := $q$when 'rec' then 'recebimento_sacado' when 'apr' then 'apropriacao_operacao' else null end;$q$;
  s_old text := $q$  analyze pg_temp._valid;$q$;
  s_new text := $q$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and rt.tx_type = 'apropriacao_operacao') then
    for r in
      with base as (select o.id op, c.legal_name, o.instrument::text ins, coalesce(o.paid_at, o.approved_at, o.created_at)::date d0, o.gross_amount - o.net_amount dd
                      from public.operations o join public.companies c on c.id = o.company_id
                     where o.funder_id = f and o.status::text in ('paid','settled') and o.gross_amount - o.net_amount > 0),
           it as (select b.op, b.d0, oi.days, oi.amount * oi.days w, sum(oi.amount * oi.days) over (partition by b.op) sw
                    from base b join public.operation_items oi on oi.operation_id = b.op where oi.days > 0 and oi.amount > 0),
           mon as (select b.op, (date_trunc('month', g) + interval '1 month - 1 day')::date me
                     from base b, generate_series(date_trunc('month', b.d0), date_trunc('month', v_today::timestamp), interval '1 month') g),
           cum as (select m.op, m.me, round(sum(b.dd * i.w / i.sw * least(1, greatest(0, (m.me - i.d0)::numeric / i.days))), 2) c
                     from mon m join base b on b.op = m.op join it i on i.op = m.op where m.me <= v_today group by 1, 2)
      select cu.op, b2.legal_name, b2.ins, cu.me, cu.c - coalesce(lag(cu.c) over (partition by cu.op order by cu.me), 0) delta
        from cum cu join base b2 on b2.op = cu.op
    loop
      continue when r.delta < 0.01 or r.me < v_start;
      v_src := 'apr:' || r.op || ':' || to_char(r.me, 'YYYYMM'); insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.me, 'Apropriação do rendimento ' || to_char(r.me, 'MM/YYYY') || ' · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', r.delta), jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', -r.delta)));
    end loop;
  end if;
  analyze pg_temp._valid;$q$;
begin
  if v_o1 is null or v_o2 is null or v_o3 is null then raise exception 'pre_check: funções não encontradas'; end if;
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a1, v_def from pg_proc where oid = v_o1;
  if position('Receita de direitos creditórios, proporcional' in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  v_n := (length(v_def) - length(replace(v_def, c_old, ''))) / length(c_old);
  if v_n <> 1 then raise exception 'pre_check: item do catálogo ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, c_old, c_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a2, v_def from pg_proc where oid = v_o2;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_post ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, p_old, p_new);
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a3, v_def from pg_proc where oid = v_o3;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_sync ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o1; if v_b <> v_a1 then raise exception 'post_check: ACL do catálogo mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o2; if v_b <> v_a2 then raise exception 'post_check: ACL do _acct_post mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o3; if v_b <> v_a3 then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
  if position('apropriacao_operacao' in pg_get_functiondef(v_o2)) = 0 or position('apropriacao_operacao' in pg_get_functiondef(v_o3)) = 0 or position('Receita de direitos creditórios, proporcional' in pg_get_functiondef(v_o1)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
