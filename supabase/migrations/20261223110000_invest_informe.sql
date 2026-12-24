-- Invest · Informe de rendimentos (ano-calendário): RPC de leitura invest_informe(p_year, p_funder)
-- APLICADA em produção em 24/12/2026 com OK do Yuri. Rollback em supabase/rollback/20261223_invest_informe_reverter.sql. Teste: PG_ONLY='invest' bash scripts/test-db.sh (supabase/tests/invest_informe.sql).
-- ORDEM: depois de 20261213110000_invest_evolucao.sql (mesmas pré-condições). Idempotente (create or replace / revoke / grant).
--
-- O que faz
--   invest_informe(p_year int, p_funder uuid default null): SECURITY DEFINER, STABLE, search_path vazio. Começa por
--     perform public._invest_require_aal2(); perform public._invest_require_terms();
--   Escopo SÓ por invest_accounts do auth.uid() em fundos ativos. p_funder é filtro, nunca autorização (fora do conjunto do usuário: 'forbidden'). p_year fora de 2020..ano corrente (data de _today_br()): 'invalid_year'.
--   Por série de debênture (fidc_quota fora, como na Evolução) com aporte pago do investidor, e por fundo e no total, no ano-calendário (1/1 a 31/12; no ano corrente até hoje, period.partial = true):
--     balance_prev = saldo em 31/12 do ano anterior; balance_end = saldo em 31/12 do ano (ou hoje); ambos round(_position_value(série, cadastro, data), 2), convenção p_asof = data (só aportes e resgates 'paid' com pay_date <= data).
--     contributions (+count) = aportes 'paid' com pay_date no período.
--     redemptions_* = resgates (kind 'resgate') 'paid' com pay_date no período: gross, cost, gain, iof, ir, net (colunas de debenture_redemptions, como registradas; nenhuma alíquota é calculada aqui).
--     interest_* = juros pagos (kind 'juros') 'paid' com pay_date no período: gross, iof, ir, net.
--     undated_paid = aportes e resgates 'paid' sem pay_date (não entram em nada acima; contados para não sumir em silêncio).
--   Mais de um cadastro (party_id) do mesmo usuário no fundo: valores e movimentos SOMAM por série. Série sem saldo nem movimento nos dois pontos do ano não aparece.
--   Resposta: {as_of, year, selected, period{from,to,prev_date,partial}, funds[], series[], fund_totals[], totals{}, truncated{series}, limits{series}}.
--   Lista branca de chaves: NUNCA devolve document, email, investor, investor_id, indexer, rate, CNPJ, comissão, originador. Leitura pura (stable).
--   Proteção de recurso: statement_timeout de 5 s na função e trava por usuário (pg_try_advisory_xact_lock): a chamada concorrente recebe 'busy'.
--   O documento NÃO tem valor fiscal oficial (pendência I-003); alíquotas, IR retido e códigos de declaração não são inventados: só as colunas que existem.
-- NÃO muda nenhuma outra função, tabela, política ou grant.

do $pre$
declare v_fn text;
begin
  foreach v_fn in array array['public._invest_require_aal2()', 'public._invest_require_terms()', 'public._position_value(uuid,uuid,date)', 'public._today_br()'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  if (select count(*) from information_schema.columns where table_schema = 'public' and (
        (table_name = 'funders' and column_name in ('active', 'trade_name', 'legal_name'))
     or (table_name = 'debenture_series' and column_name in ('kind', 'emission', 'series', 'funder_id'))
     or (table_name = 'debenture_subscriptions' and column_name in ('series_id', 'investor_id', 'status', 'amount', 'pay_date'))
     or (table_name = 'debenture_redemptions' and column_name in ('series_id', 'investor_id', 'kind', 'status', 'gross', 'cost', 'gain', 'iof', 'ir', 'net', 'pay_date')))) <> 23 then
    raise exception 'pre_check: coluna esperada ausente em funders, debenture_series, debenture_subscriptions ou debenture_redemptions';
  end if;
end $pre$;

create or replace function public.invest_informe(p_year int, p_funder uuid default null)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
set statement_timeout to '5s'
as $function$
declare
  c_max_series constant int := 100;
  v_uid uuid := auth.uid();
  v_today date; v_y0 date; v_ye date; v_end date; v_prev date;
  v_funds jsonb; v_series jsonb; v_fund_tot jsonb; v_tot jsonb; v_n int;
begin
  perform public._invest_require_aal2();
  perform public._invest_require_terms();
  if not exists (select 1 from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) then
    raise exception 'forbidden';
  end if;
  if p_funder is not null and not exists (select 1 from public.invest_accounts ia join public.funders f on f.id = ia.funder_id
                                          where ia.user_id = v_uid and ia.funder_id = p_funder and f.active is true) then
    raise exception 'forbidden';
  end if;
  v_today := public._today_br();
  if p_year is null or p_year < 2020 or p_year > extract(year from v_today)::int then
    raise exception 'invalid_year';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('invest_informe:' || v_uid::text, 0)) then
    raise exception 'busy';
  end if;
  v_y0 := make_date(p_year, 1, 1); v_ye := make_date(p_year, 12, 31); v_end := least(v_ye, v_today); v_prev := make_date(p_year - 1, 12, 31);

  select coalesce(jsonb_agg(jsonb_build_object('id', t.funder_id, 'name', t.fund) order by t.fund, t.funder_id), '[]'::jsonb) into v_funds
  from (select distinct ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund
        from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) t;

  with
  sc as (
    select ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund, ia.party_id, s.id as sid, s.emission || ' · ' || s.series as name, min(b.pay_date) as fp
    from public.invest_accounts ia
    join public.funders f on f.id = ia.funder_id and f.active is true
    join public.debenture_series s on s.funder_id = ia.funder_id and s.kind = 'debenture'
    join public.debenture_subscriptions b on b.series_id = s.id and b.investor_id = ia.party_id and b.status = 'paid'
    where ia.user_id = v_uid and (p_funder is null or ia.funder_id = p_funder)
    group by ia.funder_id, f.trade_name, f.legal_name, ia.party_id, s.id, s.emission, s.series),
  px as (
    select sc.funder_id, sc.fund, sc.sid, sc.name,
           case when sc.fp is not null and sc.fp <= v_prev then round(public._position_value(sc.sid, sc.party_id, v_prev), 2) else 0 end as bp,
           case when sc.fp is not null and sc.fp <= v_end  then round(public._position_value(sc.sid, sc.party_id, v_end), 2) else 0 end as be,
           c.amt, c.n as cn, r.n as rn, r.gross as rg, r.cost as rc, r.gain as rgain, r.iof as riof, r.ir as rir, r.net as rnet,
           j.n as jn, j.gross as jg, j.iof as jiof, j.ir as jir, j.net as jnet, u.n as un
    from sc
    cross join lateral (select coalesce(sum(b.amount), 0) as amt, count(*) as n from public.debenture_subscriptions b
                         where b.series_id = sc.sid and b.investor_id = sc.party_id and b.status = 'paid' and b.pay_date >= v_y0 and b.pay_date <= v_end) c
    cross join lateral (select count(*) as n, coalesce(sum(x.gross), 0) as gross, coalesce(sum(x.cost), 0) as cost, coalesce(sum(x.gain), 0) as gain,
                               coalesce(sum(x.iof), 0) as iof, coalesce(sum(x.ir), 0) as ir, coalesce(sum(x.net), 0) as net
                          from public.debenture_redemptions x where x.series_id = sc.sid and x.investor_id = sc.party_id and x.kind = 'resgate' and x.status = 'paid'
                           and x.pay_date >= v_y0 and x.pay_date <= v_end) r
    cross join lateral (select count(*) as n, coalesce(sum(x.gross), 0) as gross, coalesce(sum(x.iof), 0) as iof, coalesce(sum(x.ir), 0) as ir, coalesce(sum(x.net), 0) as net
                          from public.debenture_redemptions x where x.series_id = sc.sid and x.investor_id = sc.party_id and x.kind = 'juros' and x.status = 'paid'
                           and x.pay_date >= v_y0 and x.pay_date <= v_end) j
    cross join lateral (select (select count(*) from public.debenture_subscriptions b where b.series_id = sc.sid and b.investor_id = sc.party_id and b.status = 'paid' and b.pay_date is null)
                             + (select count(*) from public.debenture_redemptions x where x.series_id = sc.sid and x.investor_id = sc.party_id and x.status = 'paid' and x.pay_date is null) as n) u),
  ser as (
    select px.funder_id, px.fund, px.sid, px.name, sum(px.bp) as bp, sum(px.be) as be, sum(px.amt) as amt, sum(px.cn) as cn,
           sum(px.rn) as rn, sum(px.rg) as rg, sum(px.rc) as rc, sum(px.rgain) as rgain, sum(px.riof) as riof, sum(px.rir) as rir, sum(px.rnet) as rnet,
           sum(px.jn) as jn, sum(px.jg) as jg, sum(px.jiof) as jiof, sum(px.jir) as jir, sum(px.jnet) as jnet, sum(px.un) as un
    from px group by px.funder_id, px.fund, px.sid, px.name
    having sum(px.bp) <> 0 or sum(px.be) <> 0 or sum(px.cn) > 0 or sum(px.rn) > 0 or sum(px.jn) > 0 or sum(px.un) > 0),
  fr as (select s.*, row_number() over (order by s.fund, s.name, s.sid) as rk from ser s)
  select
    (select coalesce(jsonb_agg(jsonb_build_object('fund_id', f.funder_id, 'fund', f.fund, 'series_id', f.sid, 'series', f.name,
        'balance_prev', f.bp, 'balance_end', f.be, 'contributions', f.amt, 'contributions_count', f.cn,
        'redemptions_count', f.rn, 'redemptions_gross', f.rg, 'redemptions_cost', f.rc, 'redemptions_gain', f.rgain, 'redemptions_iof', f.riof, 'redemptions_ir', f.rir, 'redemptions_net', f.rnet,
        'interest_count', f.jn, 'interest_gross', f.jg, 'interest_iof', f.jiof, 'interest_ir', f.jir, 'interest_net', f.jnet, 'undated_paid', f.un) order by f.rk), '[]'::jsonb)
       from fr f where f.rk <= c_max_series),
    (select coalesce(jsonb_agg(jsonb_build_object('fund_id', g.funder_id, 'fund', g.fund,
        'balance_prev', g.bp, 'balance_end', g.be, 'contributions', g.amt, 'contributions_count', g.cn,
        'redemptions_count', g.rn, 'redemptions_gross', g.rg, 'redemptions_cost', g.rc, 'redemptions_gain', g.rgain, 'redemptions_iof', g.riof, 'redemptions_ir', g.rir, 'redemptions_net', g.rnet,
        'interest_count', g.jn, 'interest_gross', g.jg, 'interest_iof', g.jiof, 'interest_ir', g.jir, 'interest_net', g.jnet, 'undated_paid', g.un) order by g.fund, g.funder_id), '[]'::jsonb)
       from (select s.funder_id, s.fund, sum(s.bp) bp, sum(s.be) be, sum(s.amt) amt, sum(s.cn) cn, sum(s.rn) rn, sum(s.rg) rg, sum(s.rc) rc, sum(s.rgain) rgain, sum(s.riof) riof, sum(s.rir) rir, sum(s.rnet) rnet,
                    sum(s.jn) jn, sum(s.jg) jg, sum(s.jiof) jiof, sum(s.jir) jir, sum(s.jnet) jnet, sum(s.un) un from ser s group by s.funder_id, s.fund) g),
    (select jsonb_build_object('balance_prev', coalesce(sum(s.bp), 0), 'balance_end', coalesce(sum(s.be), 0), 'contributions', coalesce(sum(s.amt), 0), 'contributions_count', coalesce(sum(s.cn), 0),
        'redemptions_count', coalesce(sum(s.rn), 0), 'redemptions_gross', coalesce(sum(s.rg), 0), 'redemptions_cost', coalesce(sum(s.rc), 0), 'redemptions_gain', coalesce(sum(s.rgain), 0),
        'redemptions_iof', coalesce(sum(s.riof), 0), 'redemptions_ir', coalesce(sum(s.rir), 0), 'redemptions_net', coalesce(sum(s.rnet), 0),
        'interest_count', coalesce(sum(s.jn), 0), 'interest_gross', coalesce(sum(s.jg), 0), 'interest_iof', coalesce(sum(s.jiof), 0), 'interest_ir', coalesce(sum(s.jir), 0), 'interest_net', coalesce(sum(s.jnet), 0),
        'undated_paid', coalesce(sum(s.un), 0)) from ser s),
    (select count(*)::int from ser)
  into v_series, v_fund_tot, v_tot, v_n;

  return jsonb_build_object(
    'as_of', v_today, 'year', p_year, 'selected', p_funder,
    'period', jsonb_build_object('from', v_y0, 'to', v_end, 'prev_date', v_prev, 'partial', v_ye > v_today),
    'funds', v_funds, 'series', v_series, 'fund_totals', v_fund_tot, 'totals', v_tot,
    'truncated', jsonb_build_object('series', v_n > c_max_series), 'limits', jsonb_build_object('series', c_max_series));
end $function$;

comment on function public.invest_informe(int, uuid) is 'Invest: informe anual por fundo e série (saldos em 31/12, aportes, resgates, juros). aal2 + termos em dia, escopo por invest_accounts/auth.uid(); p_funder só filtra. Sem valor fiscal oficial. Lista branca de chaves.';

revoke all on function public.invest_informe(int, uuid) from public, anon;
grant execute on function public.invest_informe(int, uuid) to authenticated;
