# Referência de produção (lida em 07/12/2026): `public._acct_sync(p_funder uuid)` e série de debêntures

Só leitura; não é migração. Base do lote 4 (evento contábil e periodicidade de valorização por série).

## Fatos de produção
- Tabela `debenture_series` (id, funder_id, kind, emission, series, total_amount, unit_price, indexer, rate, interest_payment, maturity, early_redemption, grace_days, status, created_at, pu_updates, tax_exempt, offer_visible, offer_min, offer_summary, characteristics, individual_accrual, rate_unit, issue_date, description, species, convertible, fiduciary_agent, deliberation). Trigger `_trg_acct_series` chama `_acct_series(funder, series)`, que cria as contas sintéticas por emissão: `2.1.02.<ee>` "Debêntures · Nª Emissão" (credora, system_key `emdebg:<ee>`) e `5.1.02.<ee>` "Despesa de valorização · Nª Emissão" (devedora, `emvalg:<ee>`).
- `_series_autovalue(p_series, p_backfill)` / `_series_autovalue_all()` preenchem o P.U. diário pelo índice quando `pu_updates` (não é indexador manual/period, série aberta). Cron `lottus-series-autovalue` às 09:45 UTC. O P.U. é gravado diariamente; **a periodicidade pedida pelo Yuri vale para o LANÇAMENTO CONTÁBIL da valorização** (hoje sempre fim de mês), não para o P.U.
- Contas de cada integralização vêm de `_acct_sub(f, sub_id)` → registro com `deb` (conta Debêntures) e `val` (conta Despesa de valorização).
- A contabilidade é DERIVADA: `_acct_sync(funder)` reconstrói tudo (idempotente por `source`), e no fim apaga `acct_entries` com source não válido (exceto `bank:` e `manual:`). `partner_acct_post` (wrapper) chama isso ao abrir a tela de Contabilidade.
- `_acct_post(funder, data, histórico, source, linhas jsonb)` está no repositório (migração 20261202120000): troca as linhas pelas do evento da regra `acct_rules` do prefixo do `source` (`sub`→`integralizacao`, `val`→`valorizacao`, etc.) quando houver evento ativo; para `val` só se a primeira linha tem `s > 0`.
- `_acct_event_jsonb(funder, event_id, valor_base, conta_banco)` monta as linhas de um evento.

## Corpo de `_acct_sync` (produção)
```sql
CREATE OR REPLACE FUNCTION public._acct_sync(p_funder uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_valid text[] := '{}'; v_src text; n int := 0; x record; v_lines jsonb; v_sum numeric;
  a_bank uuid; a_dc uuid; a_rend uuid; a_deb uuid; a_ir uuid; a_iof uuid; a_com uuid; a_forn uuid; a_resg uuid; d_com uuid; d_esc uuid; d_rend uuid; d_div uuid;
begin
  perform public._acct_seed(f); perform public._acct_seed_tipos(f);
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  a_bank := public._acct_key(f, 'banco_default'); a_dc := public._acct_key(f, 'dc_vencer'); a_rend := public._acct_key(f, 'rend_apropriar'); a_deb := public._acct_key(f, 'deb_pagar');
  a_ir := public._acct_key(f, 'ir_retido'); a_iof := public._acct_key(f, 'iof_retido'); a_com := public._acct_key(f, 'comissoes_pagar'); a_forn := public._acct_key(f, 'fornecedores'); a_resg := public._acct_key(f, 'resgates_pagar');
  d_com := public._acct_key(f, 'desp_comissao'); d_esc := public._acct_key(f, 'desp_escrit'); d_rend := public._acct_key(f, 'desp_rend_deb'); d_div := public._acct_key(f, 'desp_diversa');
  select public._acct_bank(f, id) into a_bank from public.funder_bank_accounts where funder_id = f order by created_at limit 1;
  a_bank := coalesce(a_bank, public._acct_key(f, 'banco_default'));

  drop table if exists pg_temp._al;
  create temp table _al on commit drop as select * from public._acct_alloc(f);

  -- integralizações pagas: D Banco / C Debêntures da integralização; comissão do originador
  for r in select b.id, b.amount, b.commission_amount, coalesce(b.pay_date, b.created_at::date) d, i.legal_name from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id
            where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) >= v_start loop
    select s.deb into x from public._acct_sub(f, r.id) s;
    v_src := 'sub:' || r.id; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.d, 'Integralização de debêntures · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)));
    if coalesce(r.commission_amount, 0) > 0 then
      v_src := 'comsub:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Comissão de originação · integralização', v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
  end loop;

  -- valorização: por integralização, mês a mês e até hoje (D Despesa de valorização / C Debêntures)
  for r in
    with lots as (select b.id, b.series_id, b.quantity q, b.unit_price up, b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b
                   where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= v_today),
    pts as (select l.*, least((date_trunc('month', g) + interval '1 month - 1 day')::date, v_today) e from lots l, lateral generate_series(date_trunc('month', l.d::timestamp), date_trunc('month', v_today::timestamp), interval '1 month') g),
    cc as (select p.id, p.e, round(greatest(p.q - coalesce(a.q, 0), 0) * coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up), 2) - p.amount + coalesce(a.v, 0) c
             from pts p left join lateral (select sum(al.qty) q, sum(al.val) v from pg_temp._al al where al.sub_id = p.id and al.red_date <= p.e) a on true)
    select q.sid, q.e, to_char(q.e, 'YYYY-MM') ym, sum(q.x) x, (array_agg(q.id))[1] id from (select cc.id, (select bb.series_id from public.debenture_subscriptions bb where bb.id = cc.id) sid, cc.e, cc.c - coalesce(lag(cc.c) over (partition by cc.id order by cc.e), 0) x from cc) q where q.e = (date_trunc('month', q.e) + interval '1 month - 1 day')::date group by q.sid, q.e
  loop
    continue when round(r.x, 2) = 0 or r.e < v_start;
    select s.deb, s.val into x from public._acct_sub(f, r.id) s;
    v_src := 'val:' || r.sid || ':' || r.ym; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.e, 'Valorização de debêntures · ' || r.ym, v_src, jsonb_build_array(jsonb_build_object('a', x.val, 's', round(r.x, 2)), jsonb_build_object('a', x.deb, 's', -round(r.x, 2))));
  end loop;

  -- resgates: baixa das integralizações (FIFO), tributos retidos e valor líquido a pagar ao investidor
  for r in select x2.id, x2.cost, x2.gain, x2.gross, x2.iof, x2.ir, x2.pay_date d, i.legal_name from public.debenture_redemptions x2 join public.funder_parties i on i.id = x2.investor_id
            where x2.funder_id = f and x2.status = 'paid' and x2.pay_date >= v_start loop
    v_src := 'red:' || r.id; v_valid := v_valid || v_src;
    select coalesce(jsonb_agg(jsonb_build_object('a', (select s.deb from public._acct_sub(f, al.sub_id) s), 's', al.val)), '[]'::jsonb), coalesce(sum(al.val), 0) into v_lines, v_sum
      from pg_temp._al al where al.red_id = r.id and al.val <> 0;
    if jsonb_array_length(v_lines) = 0 then
      v_lines := jsonb_build_array(jsonb_build_object('a', a_deb, 's', r.cost)); v_sum := r.cost;
    end if;
    perform public._acct_post(f, r.d, 'Resgate de debêntures · ' || r.legal_name, v_src, v_lines || (select coalesce(jsonb_agg(jsonb_build_object('a', q.va, 's', q.dd) order by q.rn), jsonb_build_array(jsonb_build_object('a', d_rend, 's', r.gross - v_sum))) from (select z.va, z.rn, round(r.gross * z.cv / nullif(v_sum, 0) - z.cv, 2) - coalesce(round(r.gross * lag(z.cv) over (order by z.rn) / nullif(v_sum, 0) - lag(z.cv) over (order by z.rn), 2), 0) dd from (select s2.va, row_number() over (order by s2.va) rn, sum(s2.sv) over (order by s2.va) cv from (select (select s.val from public._acct_sub(f, al.sub_id) s) va, sum(al.val) sv from pg_temp._al al where al.red_id = r.id and al.val <> 0 group by 1) s2) z) q where q.dd is not null) || jsonb_build_array(
      jsonb_build_object('a', a_ir, 's', -r.ir), jsonb_build_object('a', a_iof, 's', -r.iof), jsonb_build_object('a', a_resg, 's', -(r.gross - r.ir - r.iof))));
  end loop;

  -- operações pagas ao cedente
  for r in select o.id, o.gross_amount, o.net_amount, coalesce(o.paid_at, o.approved_at, o.created_at)::date d, c.legal_name
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('paid','settled') and coalesce(o.paid_at, o.approved_at, o.created_at)::date >= v_start loop
    v_src := 'op:' || r.id; v_valid := v_valid || v_src;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', r.gross_amount), jsonb_build_object('a', a_bank, 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', -(r.gross_amount - r.net_amount))));
  end loop;
  for r in select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d, c.legal_name, o.originator_id, o.escriturador_id
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop
    if coalesce(r.commission_amount, 0) > 0 and r.originator_id is not null then
      v_src := 'comop:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Comissão de originação · operação ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
    if coalesce(r.escrituracao_amount, 0) > 0 and r.escriturador_id is not null then
      v_src := 'escr:' || r.id; v_valid := v_valid || v_src;
      perform public._acct_post(f, r.d, 'Custo de escrituração · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_esc, 's', r.escrituracao_amount), jsonb_build_object('a', a_forn, 's', -r.escrituracao_amount)));
    end if;
  end loop;

  -- pagamentos da Tesouraria
  for r in select p.id, p.kind, p.amount, p.account_id, coalesce(p.paid_at, p.created_at)::date d, p.who, p.label, p.expense_account_id, p.direction, p.event_id from public.fund_payments p
            where p.funder_id = f and p.status = 'paid' and coalesce(p.paid_at, p.created_at)::date >= v_start loop
    v_src := 'pay:' || r.id; v_valid := v_valid || v_src;
    if r.kind = 'avulso' and r.event_id is not null then
      perform public._acct_post(f, r.d, coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, ''), v_src, public._acct_event_jsonb(f, r.event_id, r.amount, r.account_id));
    else
      perform public._acct_post(f, r.d, case when r.kind = 'avulso' then coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, '') else 'Pagamento · ' || coalesce(r.who, r.kind) end, v_src, jsonb_build_array(
        jsonb_build_object('a', case r.kind when 'avulso' then coalesce(r.expense_account_id, case when r.direction = 'in' then public._acct_key(f, 'a_classificar') else d_div end) when 'resgate' then a_resg when 'escrituracao' then a_forn else a_com end, 's', case when r.direction = 'in' then -r.amount else r.amount end),
        jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', case when r.direction = 'in' then r.amount else -r.amount end)));
    end if;
  end loop;

  delete from public.acct_entries where funder_id = f and source is not null and source !~ '^(bank|manual):' and not (source = any(v_valid));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;
```
Observação: os lançamentos `val:` são mensais, por série e mês (`val:<series_id>:<AAAA-MM>`, data = último dia do mês ou hoje). Um fundo com N séries e 12 meses gera 12N lançamentos/ano hoje.
