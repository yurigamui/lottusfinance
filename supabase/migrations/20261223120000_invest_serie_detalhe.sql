-- Invest · Detalhe da debênture (rota #/debenture/<series_id>): RPC de leitura invest_serie(p_series uuid)
-- APLICADA em produção em 24/12/2026 com OK do Yuri. Rollback em supabase/rollback/20261223_invest_serie_detalhe_reverter.sql. Teste local: PG_ONLY='invest' bash scripts/test-db.sh (supabase/tests/invest_serie.sql).
-- ORDEM: depois de 20261213110000_invest_evolucao.sql (já aplicada) e das migrações do Invest anteriores (INALTERADAS aqui). Idempotente (create or replace / revoke / grant).
--
-- O que faz
--   invest_serie(p_series uuid): SECURITY DEFINER, STABLE, search_path vazio. Começa por
--       perform public._invest_require_aal2(); perform public._invest_require_terms();   (mfa_required antes de terms_*)
--   e só depois confere o vínculo. Escopo SÓ por invest_accounts do auth.uid() em fundo ativo: a série precisa ser debenture (kind 'debenture'; cotas fora, P2-02), do mesmo fundo do vínculo
--   e o cadastro (party_id) do usuário precisa ter ao menos um aporte 'paid' nela. Qualquer outro caso (série de outro, inexistente, fundo inativo, sem aporte dele, p_series nulo)
--   devolve a MESMA resposta: exceção 'forbidden'.
--   Resposta (lista branca de chaves; NUNCA document, email, investor, indexer, rate, comissão, originador, documento ou dado de terceiros; taxa/indexador seguem fora, I-050 e P2-05):
--     as_of, series{series_id, fund, emission, series, issue_date, maturity, issue_pu},
--     position{quantity, value, pu_today, closed}  (soma dos cadastros do usuário na série; mesma regra do Painel: p_asof nulo, já desconta resgate pendente; value = round(soma, 2)),
--     pu_history[{date, pu}]  (P.U. da série, _series_pu: início da série, fins de mês dos últimos 24 meses e hoje; no máximo 26 pontos; só datas >= início da série),
--     subscriptions[{date, amount, quantity, unit_price}]  (aportes 'paid' dele; até 50, mais recentes primeiro), totals{invested, redeemed_net, interest_net, pending_redemptions},
--     redemptions[{date, status, quantity, net}]  (kind resgate, status pending|paid; até 50, mais recentes primeiro; date null enquanto pendente sem data),
--     interest[{date, net}]  (kind juros, paid; até 50), truncated{subscriptions, redemptions, interest}.
--     Cronograma de juros/amortização: NÃO existe tabela de cronograma no banco hoje; a chave não é devolvida (registrado em docs/agente/invest/pendencias.md).
--   Leitura pura. Não usa _positions (que devolve document/email/investor/rate/indexer): só as helpers de valor (_position_qty, _position_value, _series_pu, _today_br).
-- NÃO muda: invest_painel, invest_evolucao, RPCs da Parte 1, helpers de Partners, tabelas e RLS. Nenhum índice novo (debenture_redemptions já tem (series_id, investor_id)).

do $pre$
declare v_fn text;
begin
  foreach v_fn in array array['public._invest_require_aal2()', 'public._invest_require_terms()', 'public._position_value(uuid,uuid,date)', 'public._position_qty(uuid,uuid,date,uuid)', 'public._series_pu(uuid,date)', 'public._today_br()'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  if (select count(*) from information_schema.columns where table_schema = 'public' and (
        (table_name = 'debenture_series' and column_name in ('kind', 'emission', 'series', 'funder_id', 'issue_date', 'maturity', 'unit_price', 'created_at'))
     or (table_name = 'debenture_subscriptions' and column_name in ('series_id', 'investor_id', 'status', 'amount', 'quantity', 'unit_price', 'pay_date'))
     or (table_name = 'debenture_redemptions' and column_name in ('series_id', 'investor_id', 'kind', 'status', 'quantity', 'cost', 'net', 'pay_date')))) <> 23 then
    raise exception 'pre_check: coluna esperada ausente em debenture_series, debenture_subscriptions ou debenture_redemptions';
  end if;
end $pre$;

create or replace function public.invest_serie(p_series uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
 set statement_timeout to '5s'
as $function$
declare
  c_max_list constant int := 50;
  v_uid uuid := auth.uid();
  v_today date; v_cur date; v_start date; v_win date;
  v_ser record; v_parties uuid[];
  v_qty numeric; v_val numeric; v_hist jsonb; v_subs jsonb; v_reds jsonb; v_ints jsonb;
  v_n_subs int; v_n_reds int; v_n_ints int; v_inv numeric; v_red_net numeric; v_int_net numeric; v_pend int;
begin
  perform public._invest_require_aal2();
  perform public._invest_require_terms();
  if p_series is null then raise exception 'forbidden'; end if;
  -- vínculo: só invest_accounts do auth.uid(), fundo ativo, série debênture do mesmo fundo, com aporte pago do próprio cadastro; qualquer falha é a mesma resposta
  select array_agg(distinct ia.party_id) into v_parties
  from public.invest_accounts ia
  join public.funders f on f.id = ia.funder_id and f.active is true
  join public.debenture_series s on s.id = p_series and s.funder_id = ia.funder_id and s.kind = 'debenture'
  where ia.user_id = v_uid
    and exists (select 1 from public.debenture_subscriptions b where b.series_id = s.id and b.investor_id = ia.party_id and b.status = 'paid');
  if v_parties is null then raise exception 'forbidden'; end if;

  v_today := public._today_br();
  select s.id, coalesce(f.trade_name, f.legal_name) as fund, s.emission, s.series, s.issue_date, s.maturity, s.unit_price, coalesce(s.issue_date, s.created_at::date) as started
    into v_ser from public.debenture_series s join public.funders f on f.id = s.funder_id where s.id = p_series;
  v_start := v_ser.started;
  v_cur := v_today - (extract(day from v_today)::int - 1);
  v_win := (v_cur - make_interval(months => 24))::date;

  select coalesce(sum(public._position_qty(p_series, x)), 0), coalesce(sum(public._position_value(p_series, x)), 0) into v_qty, v_val from unnest(v_parties) x;

  -- P.U. da série: início (se dentro da janela), fins de mês dos últimos 24 meses e hoje (ordem crescente, sem repetir data)
  select coalesce(jsonb_agg(jsonb_build_object('date', d.d, 'pu', public._series_pu(p_series, d.d)) order by d.d), '[]'::jsonb) into v_hist
  from (select distinct dd as d from (
          select (v_cur - make_interval(months => i))::date - 1 as dd from generate_series(0, 23) i
          union all select v_start where v_start >= v_win
          union all select v_today) u
        where dd >= v_start and dd <= v_today) d;

  select coalesce(jsonb_agg(jsonb_build_object('date', t.pay_date, 'amount', t.amount, 'quantity', t.quantity, 'unit_price', t.unit_price) order by t.rn), '[]'::jsonb),
         (select count(*) from public.debenture_subscriptions b where b.series_id = p_series and b.investor_id = any(v_parties) and b.status = 'paid'),
         (select coalesce(sum(b.amount), 0) from public.debenture_subscriptions b where b.series_id = p_series and b.investor_id = any(v_parties) and b.status = 'paid')
    into v_subs, v_n_subs, v_inv
  from (select b.pay_date, b.amount, b.quantity, b.unit_price, row_number() over (order by b.pay_date desc nulls last, b.created_at desc) rn
        from public.debenture_subscriptions b where b.series_id = p_series and b.investor_id = any(v_parties) and b.status = 'paid') t where t.rn <= c_max_list;

  select coalesce(jsonb_agg(jsonb_build_object('date', t.pay_date, 'status', t.status, 'quantity', t.quantity, 'net', t.net) order by t.rn), '[]'::jsonb),
         (select count(*) from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'resgate' and r.status in ('pending', 'paid')),
         (select coalesce(sum(r.net), 0) from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'resgate' and r.status = 'paid'),
         (select count(*)::int from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'resgate' and r.status = 'pending')
    into v_reds, v_n_reds, v_red_net, v_pend
  from (select r.pay_date, r.status, r.quantity, r.net, row_number() over (order by r.pay_date desc nulls first, r.id) rn
        from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'resgate' and r.status in ('pending', 'paid')) t where t.rn <= c_max_list;

  select coalesce(jsonb_agg(jsonb_build_object('date', t.pay_date, 'net', t.net) order by t.rn), '[]'::jsonb),
         (select count(*) from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'juros' and r.status = 'paid'),
         (select coalesce(sum(r.net), 0) from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'juros' and r.status = 'paid')
    into v_ints, v_n_ints, v_int_net
  from (select r.pay_date, r.net, row_number() over (order by r.pay_date desc, r.id) rn
        from public.debenture_redemptions r where r.series_id = p_series and r.investor_id = any(v_parties) and r.kind = 'juros' and r.status = 'paid') t where t.rn <= c_max_list;

  return jsonb_build_object(
    'as_of', v_today,
    'series', jsonb_build_object('series_id', v_ser.id, 'fund', v_ser.fund, 'emission', v_ser.emission, 'series', v_ser.series, 'issue_date', v_ser.issue_date, 'maturity', v_ser.maturity, 'issue_pu', v_ser.unit_price),
    'position', jsonb_build_object('quantity', v_qty, 'value', round(v_val, 2), 'pu_today', public._series_pu(p_series, v_today), 'closed', v_qty = 0),
    'pu_history', v_hist,
    'subscriptions', v_subs, 'redemptions', v_reds, 'interest', v_ints,
    'totals', jsonb_build_object('invested', v_inv, 'redeemed_net', v_red_net, 'interest_net', v_int_net, 'pending_redemptions', v_pend),
    'truncated', jsonb_build_object('subscriptions', v_n_subs > c_max_list, 'redemptions', v_n_reds > c_max_list, 'interest', v_n_ints > c_max_list));
end $function$;

comment on function public.invest_serie(uuid) is 'Invest: detalhe de uma debênture do investidor (posição, P.U. e histórico, aportes, resgates, juros). aal2 + termos em dia, escopo por invest_accounts/auth.uid(), lista branca de chaves, forbidden uniforme.';

revoke all on function public.invest_serie(uuid) from public, anon;
grant execute on function public.invest_serie(uuid) to authenticated;
