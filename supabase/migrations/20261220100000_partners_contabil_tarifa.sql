-- Partners · Contabilidade: C1 TARIFA DE PAGAMENTO gera lançamento SÓ COM REGRA (opt-in) + C6 tira a "Fatura da Lottus" do catálogo · APLICADA em produção em 21/12/2026 com OK do Yuri ("Aplique tudo").
-- Decisões do Yuri (18/12/2026): C1 "Sim, só com regra"; C6 "Não entra". Reversão: supabase/rollback/20261220_contabil_tarifa_reverter.sql. Teste local: bash scripts/partners-local/tarifa-run.sh
-- Altera SÓ 2 funções (patch exato; aborta se o trecho não ocorrer exatamente 1 vez; ACL conferida antes/depois): public._acct_sync(uuid) e public._acct_rule_catalog().
-- COMO FUNCIONA: se o fundo tem a regra 'tarifa_pagamento' (escopo lottus, evento ATIVO), cada tarifa > 0 de fund_payment_fees vira o lançamento 'fee:<kind>:<ref_id>', datado no PAGAMENTO
--   (fund_payments paid, ou operations.paid_at quando kind='operacao'; sem pagamento efetivado não lança), com as linhas do evento escolhido sobre o valor da tarifa; a conta do banco é a do pagamento (account_id).
--   Sem regra: NADA muda (nenhum lançamento novo). Se a regra for removida, o próprio _acct_sync apaga os 'fee:' (como faz com os demais automáticos). 'fee:' é automático (não editável à mão).
--   Linha padrão usada só como base de valor: D Despesas diversas / C Banco (as linhas reais vêm do evento da regra).
-- NÃO FAZ (pendência P-CONT-03): casar com a linha do extrato. Se a mesma tarifa também for conciliada no extrato como lançamento próprio (bank:), haverá DUPLICIDADE; até a regra de casamento ser decidida, ligue a regra só se não concilia a tarifa pelo extrato.
do $$
declare
  v_oid1 oid := to_regprocedure('public._acct_sync(uuid)'); v_oid2 oid := to_regprocedure('public._acct_rule_catalog()');
  v_def text; v_acl1 text; v_acl2 text; v_acl1b text; v_acl2b text; v_n int;
  s_anchor text := $o$  analyze pg_temp._valid;$o$;
  s_block text := $n$  if exists (select 1 from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and rt.tx_type = 'tarifa_pagamento') then
    for r in select ff.kind, ff.ref_id, ff.fee, ff.account_id, ff.who,
                    coalesce((select coalesce(p.paid_at, p.created_at)::date from public.fund_payments p where p.funder_id = f and p.kind = ff.kind and p.ref_id = ff.ref_id and p.status = 'paid' order by p.paid_at nulls last limit 1),
                             (select o.paid_at::date from public.operations o where ff.kind = 'operacao' and o.id = ff.ref_id and o.funder_id = f and o.paid_at is not null)) d,
                    (select rt.event_id from public.acct_rules rt join public.acct_events et on et.id = rt.event_id and et.active where rt.funder_id = f and rt.scope = 'lottus' and rt.tx_type = 'tarifa_pagamento' limit 1) ev
               from public.fund_payment_fees ff where ff.funder_id = f and ff.fee > 0 loop
      continue when r.d is null or r.d < v_start;
      v_src := 'fee:' || r.kind || ':' || r.ref_id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Tarifa de pagamento · ' || coalesce(r.who, r.kind), v_src,
        jsonb_build_array(jsonb_build_object('a', d_div, 's', r.fee), jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', -r.fee)), r.ev, r.account_id);
    end loop;
  end if;
$n$;
  c_old1 text := $o$jsonb_build_object('key','tarifa_pagamento','label','Tarifa de pagamento (Pix/TED)','base','tarifa informada no pagamento','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','Qual conta de despesa bancária? A tarifa entra por este lançamento ou pelo extrato (para não duplicar)?')$o$;
  c_new1 text := $n$jsonb_build_object('key','tarifa_pagamento','label','Tarifa de pagamento (Pix/TED)','base','tarifa informada no pagamento','group','Tesouraria','emitted',true,'default','Sem esta regra não gera lançamento. Com a regra: as linhas do evento escolhido sobre a tarifa (a conta do banco vem do pagamento). Se a tarifa também for conciliada no extrato, haverá duplicidade')$n$;
  c_old2 text := $o$,
    jsonb_build_object('key','fatura_lottus','label','Fatura da Lottus ao fundo','base','valor da fatura','group','Tesouraria','emitted',false,'default','Não gera lançamento hoje','pending','A fatura da Lottus entra na contabilidade do fundo? Conta de despesa e momento (emissão ou pagamento).')$o$;
begin
  if v_oid1 is null or v_oid2 is null then raise exception 'pre_check: _acct_sync/_acct_rule_catalog não encontradas'; end if;
  foreach v_def in array array['public.fund_payment_fees', 'public.fund_payments', 'public.acct_rules', 'public.acct_events', 'public.operations'] loop
    if to_regclass(v_def) is null then raise exception 'pre_check: tabela % não encontrada', v_def; end if;
  end loop;
  -- _acct_sync
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl1, v_def from pg_proc where oid = v_oid1;
  v_n := (length(v_def) - length(replace(v_def, s_anchor, ''))) / length(s_anchor);
  if v_n <> 1 then raise exception 'pre_check: âncora do _acct_sync ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(v_def, s_anchor, s_block || s_anchor);
  -- catálogo
  select coalesce(proacl::text, ''), pg_get_functiondef(oid) into v_acl2, v_def from pg_proc where oid = v_oid2;
  v_n := (length(v_def) - length(replace(v_def, c_old1, ''))) / length(c_old1);
  if v_n <> 1 then raise exception 'pre_check: linha da tarifa no catálogo ocorre % vez(es) (esperado 1)', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, c_old2, ''))) / length(c_old2);
  if v_n <> 1 then raise exception 'pre_check: linha da fatura no catálogo ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(replace(v_def, c_old1, c_new1), c_old2, '');
  select coalesce(proacl::text, '') into v_acl1b from pg_proc where oid = v_oid1;
  select coalesce(proacl::text, '') into v_acl2b from pg_proc where oid = v_oid2;
  if v_acl1 <> v_acl1b or v_acl2 <> v_acl2b then raise exception 'post_check: ACL mudou'; end if;
  if position('tarifa_pagamento' in pg_get_functiondef(v_oid1)) = 0 or position('fatura_lottus' in pg_get_functiondef(v_oid2)) > 0 then raise exception 'post_check: patch não aplicado'; end if;
end $$;
