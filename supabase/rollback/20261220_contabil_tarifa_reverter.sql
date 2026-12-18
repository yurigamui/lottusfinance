-- Reverte 20261220100000: remove o bloco da tarifa do _acct_sync e restaura as linhas do catálogo (tarifa pendente + fatura da Lottus).
-- Os lançamentos 'fee:' já gravados são apagados na próxima sincronização (o _acct_sync remove automáticos sem origem válida). Nenhum outro lançamento é tocado.
do $$
declare v_oid1 oid := to_regprocedure('public._acct_sync(uuid)'); v_oid2 oid := to_regprocedure('public._acct_rule_catalog()'); v_def text; v_n int;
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
  c_last text := $o$'Como contabilizar os juros da nota comercial (provisão e pagamento)?')$o$;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid1;
  v_n := (length(v_def) - length(replace(v_def, s_block, ''))) / length(s_block);
  if v_n <> 1 then raise exception 'pre_check: bloco da tarifa ocorre % vez(es) no _acct_sync (esperado 1)', v_n; end if;
  execute replace(v_def, s_block, '');
  select pg_get_functiondef(oid) into v_def from pg_proc where oid = v_oid2;
  v_n := (length(v_def) - length(replace(v_def, c_new1, ''))) / length(c_new1);
  if v_n <> 1 then raise exception 'pre_check: linha da tarifa ocorre % vez(es) no catálogo (esperado 1)', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, c_last, ''))) / length(c_last);
  if v_n <> 1 then raise exception 'pre_check: âncora do fim do catálogo ocorre % vez(es) (esperado 1)', v_n; end if;
  execute replace(replace(v_def, c_new1, c_old1), c_last, c_last || c_old2);
end $$;
