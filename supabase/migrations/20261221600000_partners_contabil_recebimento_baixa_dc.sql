-- Partners · Contabilidade C3: BAIXA DOS DIREITOS CREDITÓRIOS NA DATA DO RECEBIMENTO · APLICADA em produção em 21/12/2026 com OK do Yuri.
-- Decisão do Yuri (18/12/2026, C3): ao receber a parcela, baixar os direitos creditórios na data do recebimento: D Banco / C Direitos creditórios a vencer pelo valor da parcela;
--   diferença a maior (juros/multa) em Receita de DC (rec_dc) e a menor (desconto) em Descontos concedidos — as MESMAS contas que a baixa pelo extrato já usa.
-- Opt-in por fundo: só vale com a regra "Recebimento do sacado (liquidação)" (tx_type 'recebimento_sacado') com evento ativo (o evento define Banco e Direitos creditórios a vencer sobre o valor da parcela).
-- Cobre recebimentos que NÃO passaram pela baixa do extrato (que já lança 'bank:baixa:'): baixa manual, boleto/Pix pago, liquidação. Parcela já conciliada em lote do extrato é ignorada (sem duplicar).
-- Não cobre: recebimento PARCIAL (P-PARC-02) e recompra (ver pendência).
-- Também atualiza o catálogo: 'recebimento_sacado' passa a emitir e 'estorno_operacao' descreve a reversão datada (C2).
-- Altera _acct_rule_catalog(), _acct_post(7 args) e _acct_sync(uuid) por patch exato (aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida). Reversão: supabase/rollback/20261221_contabil_recebimento_baixa_dc_reverter.sql. Teste: bash scripts/partners-local/recebimento-run.sh
do $$
declare
  v_o1 oid := to_regprocedure('public._acct_rule_catalog()'); v_o2 oid := to_regprocedure('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'); v_o3 oid := to_regprocedure('public._acct_sync(uuid)');
  v_def text; v_a1 text; v_a2 text; v_a3 text; v_b text; v_n int; i int;
  c_old text[] := array[
    $q$jsonb_build_object('key','estorno_operacao','label','Estorno de operação','base','valor de face','group','Operações','emitted',false,'default','Não gera lançamento: ao estornar, o lançamento da operação simplesmente some','pending','O estorno deve aparecer como lançamento de reversão (com data) em vez de sumir?')$q$,
    $q$jsonb_build_object('key','recebimento_sacado','label','Recebimento do sacado (liquidação)','base','valor recebido','group','Operações','emitted',false,'default','Não gera lançamento hoje','pending','Quais contas na liquidação do título (baixa dos direitos creditórios, banco, rendimento)? Vale também para recompra?')$q$];
  c_new text[] := array[
    $q$jsonb_build_object('key','estorno_operacao','label','Estorno de operação','base','valor de face','group','Operações','emitted',false,'default','Automático, sem regra: o lançamento original é mantido e a reversão é lançada na data do estorno')$q$,
    $q$jsonb_build_object('key','recebimento_sacado','label','Recebimento do sacado (liquidação)','base','valor da parcela','group','Operações','emitted',true,'default','Sem esta regra não gera lançamento. Com a regra: D Banco / C Direitos creditórios a vencer pelo valor da parcela, na data do recebimento; diferença a maior em Receita de DC e a menor em Descontos concedidos. Parcela baixada pelo extrato não duplica')$q$];
  p_old text := $q$when 'jur' then 'juros' else null end;$q$;
  p_new text := $q$when 'jur' then 'juros' when 'rec' then 'recebimento_sacado' else null end;$q$;
  s_old text := $q$  analyze pg_temp._valid;$q$;
  s_new text := $q$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and rt.tx_type = 'recebimento_sacado') then
    for r in select rc.id, (rc.paid_at at time zone 'America/Sao_Paulo')::date d, oi.amount face, coalesce(rc.paid_amount, oi.amount) got, o.instrument::text ins, c.legal_name
               from public.receivable_charges rc
               join public.operation_items oi on oi.installment_id = rc.installment_id and oi.operation_id = rc.operation_id
               join public.operations o on o.id = rc.operation_id and o.funder_id = f
               join public.companies c on c.id = o.company_id
              where rc.funder_id = f and rc.status = 'paid' and rc.paid_at is not null and (rc.paid_at at time zone 'America/Sao_Paulo')::date >= v_start
                and not exists (select 1 from public.bank_recon_batches b where b.funder_id = f and b.items @> jsonb_build_array(jsonb_build_object('kind', 'parcela', 'ref', rc.installment_id))) loop
      v_src := 'rec:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Recebimento · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_bank(f, null), 's', r.face), jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', -r.face)));
      if round(r.got - r.face, 2) > 0 then
        v_src := 'recj:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
        perform public._acct_post(f, r.d, 'Juros/multa no recebimento · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_bank(f, null), 's', round(r.got - r.face, 2)), jsonb_build_object('a', public._acct_ikey(f, 'rec_dc', r.ins), 's', -round(r.got - r.face, 2))));
      elsif round(r.face - r.got, 2) > 0 then
        declare a_desc uuid;
        begin
          begin a_desc := public._acct_key(f, 'desc_concedidos'); exception when others then a_desc := null; end;
          if a_desc is not null then
            v_src := 'recd:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
            perform public._acct_post(f, r.d, 'Desconto no recebimento · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', a_desc, 's', round(r.face - r.got, 2)), jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', r.ins), 's', -round(r.face - r.got, 2))));
          end if;
        end;
      end if;
    end loop;
  end if;
  analyze pg_temp._valid;$q$;
begin
  if v_o1 is null or v_o2 is null or v_o3 is null then raise exception 'pre_check: funções não encontradas'; end if;
  -- catálogo
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a1, v_def from pg_proc where oid = v_o1;
  if position('Receita de DC e a menor' in v_def) > 0 then raise exception 'pre_check: patch já aplicado'; end if;
  for i in 1 .. 2 loop
    v_n := (length(v_def) - length(replace(v_def, c_old[i], ''))) / length(c_old[i]);
    if v_n <> 1 then raise exception 'pre_check: item % do catálogo ocorre % vez(es) (esperado 1)', i, v_n; end if;
    v_def := replace(v_def, c_old[i], c_new[i]);
  end loop;
  execute v_def;
  -- _acct_post
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a2, v_def from pg_proc where oid = v_o2;
  v_n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_post ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, p_old, p_new);
  -- _acct_sync
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_a3, v_def from pg_proc where oid = v_o3;
  v_n := (length(v_def) - length(replace(v_def, s_old, ''))) / length(s_old);
  if v_n <> 1 then raise exception 'pre_check: trecho do _acct_sync ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_old, s_new);
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o1; if v_b <> v_a1 then raise exception 'post_check: ACL do catálogo mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o2; if v_b <> v_a2 then raise exception 'post_check: ACL do _acct_post mudou'; end if;
  select coalesce(proacl::text, '') into v_b from pg_proc where oid = v_o3; if v_b <> v_a3 then raise exception 'post_check: ACL do _acct_sync mudou'; end if;
  if position('recebimento_sacado' in pg_get_functiondef(v_o2)) = 0 or position('recebimento_sacado' in pg_get_functiondef(v_o3)) = 0 or position('Receita de DC e a menor' in pg_get_functiondef(v_o1)) = 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
