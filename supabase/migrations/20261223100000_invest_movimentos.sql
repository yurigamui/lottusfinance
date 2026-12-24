-- Invest · Extrato de movimentações: RPC de leitura invest_movimentos
-- APLICADA em produção em 24/12/2026 com OK do Yuri. Rollback em supabase/rollback/20261223_invest_movimentos_reverter.sql. Teste: PG_ONLY='invest' bash scripts/test-db.sh (supabase/tests/invest_movimentos.sql).
-- ORDEM: depois de 20261213110000_invest_evolucao.sql (e das anteriores, todas INALTERADAS aqui). Idempotente (create or replace / revoke / grant).
--
-- invest_movimentos(p_funder uuid, p_series uuid, p_from date, p_to date, p_kind text, p_limit int, p_offset int): SECURITY DEFINER, STABLE, search_path vazio.
--   Começa por perform public._invest_require_aal2(); perform public._invest_require_terms(); (mfa_required antes de terms_*). Escopo SÓ por invest_accounts do auth.uid()
--   em fundo ativo; p_funder e p_series são filtros, nunca autorização (fora do escopo, de outro, inativo ou inexistente: 'forbidden', a mesma resposta). Só debêntures (kind 'debenture', como a Evolução).
--   Linhas: aportes (debenture_subscriptions) e resgates/juros (debenture_redemptions) do próprio investidor, status 'paid' ou 'pending' (cancelados não aparecem).
--   p_kind: null | 'aporte' | 'resgate' | 'juros' (outro valor: 'invalid_kind'). p_from/p_to filtram pay_date (inclusive); linha sem pay_date só aparece sem filtro de data; from > to: 'invalid_period'.
--   p_limit: padrão 25, máximo 100 (acima é reduzido; menor que 1 vira 1). p_offset: padrão 0, máximo 100000 (negativo vira 0).
--   Ordem estável: data decrescente (sem data primeiro), depois tipo, série, id (o id NÃO é devolvido).
--   Resposta: {as_of, total, limit, offset, funds[], series_list[], summary{...do filtro inteiro, não só da página}, rows[]}.
--   Linha: kind, status, date, fund_id, fund, series_id, series, quantity, unit_price, gross, iof, ir, net, amount (aporte: valor aportado; resgate/juros: líquido). Aporte não tem gross/iof/ir/net (null).
--   Resumo (só 'paid', mês e ano não importam): contributions, redemptions_net, interest_net, com contagens; pending_redemptions_net/count e pending_contributions/count.
--   Lista branca de chaves: NUNCA devolve document, email, investor, investor_id, party_id, indexer, rate, comissão, originador, detail ou created_by.
--   Leitura pura (stable, não grava). Sem índice novo (debenture_redemptions já tem (series_id, investor_id)).

do $pre$
declare v_fn text;
begin
  foreach v_fn in array array['public._invest_require_aal2()', 'public._invest_require_terms()', 'public._today_br()'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  if (select count(*) from information_schema.columns where table_schema = 'public' and (
        (table_name = 'debenture_subscriptions' and column_name in ('series_id', 'investor_id', 'status', 'amount', 'quantity', 'unit_price', 'pay_date'))
     or (table_name = 'debenture_redemptions' and column_name in ('series_id', 'investor_id', 'kind', 'status', 'quantity', 'unit_price', 'gross', 'iof', 'ir', 'net', 'pay_date')))) <> 18 then
    raise exception 'pre_check: coluna esperada ausente em debenture_subscriptions ou debenture_redemptions';
  end if;
end $pre$;

create or replace function public.invest_movimentos(p_funder uuid default null, p_series uuid default null, p_from date default null, p_to date default null,
                                                    p_kind text default null, p_limit int default 25, p_offset int default 0)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
set statement_timeout to '5s'
as $function$
declare
  v_uid uuid := auth.uid();
  v_limit int := least(100, greatest(1, coalesce(p_limit, 25)));
  v_offset int := least(100000, greatest(0, coalesce(p_offset, 0)));
  v_funds jsonb; v_list jsonb; v_rows jsonb; v_sum jsonb; v_total int;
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
  if p_kind is not null and p_kind not in ('aporte', 'resgate', 'juros') then raise exception 'invalid_kind'; end if;
  if p_from is not null and p_to is not null and p_from > p_to then raise exception 'invalid_period'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', t.funder_id, 'name', t.fund) order by t.fund, t.funder_id), '[]'::jsonb) into v_funds
  from (select distinct ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund
        from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) t;

  with
  sc as (  -- séries do escopo: debêntures dos cadastros do usuário em fundos ativos
    select ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund, ia.party_id, s.id as series_id, s.emission || ' · ' || s.series as series
    from public.invest_accounts ia
    join public.funders f on f.id = ia.funder_id and f.active is true
    join public.debenture_series s on s.funder_id = ia.funder_id and s.kind = 'debenture'
    where ia.user_id = v_uid and (p_funder is null or ia.funder_id = p_funder)),
  allm as (  -- todas as linhas do escopo (sem filtro de série, período e tipo), para o seletor de séries
    select c.funder_id, c.fund, c.series_id, c.series from sc c
      where exists (select 1 from public.debenture_subscriptions b where b.series_id = c.series_id and b.investor_id = c.party_id and b.status in ('paid', 'pending'))
         or exists (select 1 from public.debenture_redemptions r where r.series_id = c.series_id and r.investor_id = c.party_id and r.status in ('paid', 'pending'))),
  sl as (select distinct a.funder_id, a.fund, a.series_id, a.series from allm a),
  m as (
    select 'aporte'::text as kind, b.status, b.pay_date as d, c.funder_id, c.fund, c.series_id, c.series, b.quantity, b.unit_price,
           null::numeric as gross, null::numeric as iof, null::numeric as ir, null::numeric as net, b.amount as amount, b.id as rid
    from sc c join public.debenture_subscriptions b on b.series_id = c.series_id and b.investor_id = c.party_id
    where b.status in ('paid', 'pending')
    union all
    select r.kind, r.status, r.pay_date, c.funder_id, c.fund, c.series_id, c.series, r.quantity, r.unit_price, r.gross, r.iof, r.ir, r.net, r.net, r.id
    from sc c join public.debenture_redemptions r on r.series_id = c.series_id and r.investor_id = c.party_id
    where r.status in ('paid', 'pending')),
  f as (select * from m where (p_series is null or m.series_id = p_series) and (p_kind is null or m.kind = p_kind)
          and (p_from is null or m.d >= p_from) and (p_to is null or m.d <= p_to)),
  pg as (select f.* from f order by f.d desc nulls first, f.kind, f.series, f.rid limit v_limit offset v_offset)
  select (select count(*)::int from f),
         (select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'status', p.status, 'date', p.d, 'fund_id', p.funder_id, 'fund', p.fund, 'series_id', p.series_id, 'series', p.series,
                  'quantity', p.quantity, 'unit_price', p.unit_price, 'gross', p.gross, 'iof', p.iof, 'ir', p.ir, 'net', p.net, 'amount', p.amount)
                  order by p.d desc nulls first, p.kind, p.series, p.rid), '[]'::jsonb) from pg p),
         (select jsonb_build_object(
            'contributions', coalesce(sum(f.amount) filter (where f.kind = 'aporte' and f.status = 'paid'), 0), 'contributions_count', count(*) filter (where f.kind = 'aporte' and f.status = 'paid'),
            'redemptions_net', coalesce(sum(f.net) filter (where f.kind = 'resgate' and f.status = 'paid'), 0), 'redemptions_count', count(*) filter (where f.kind = 'resgate' and f.status = 'paid'),
            'interest_net', coalesce(sum(f.net) filter (where f.kind = 'juros' and f.status = 'paid'), 0), 'interest_count', count(*) filter (where f.kind = 'juros' and f.status = 'paid'),
            'pending_redemptions_net', coalesce(sum(f.net) filter (where f.kind <> 'aporte' and f.status = 'pending'), 0), 'pending_redemptions_count', count(*) filter (where f.kind <> 'aporte' and f.status = 'pending'),
            'pending_contributions', coalesce(sum(f.amount) filter (where f.kind = 'aporte' and f.status = 'pending'), 0), 'pending_contributions_count', count(*) filter (where f.kind = 'aporte' and f.status = 'pending'))
          from f),
         (select coalesce(jsonb_agg(jsonb_build_object('series_id', s.series_id, 'fund_id', s.funder_id, 'fund', s.fund, 'series', s.series) order by s.fund, s.series, s.series_id), '[]'::jsonb) from sl s)
    into v_total, v_rows, v_sum, v_list;

  -- série pedida fora do escopo (de outro, inexistente, inativa, sem movimento dele): a mesma resposta 'forbidden'
  if p_series is not null and not exists (select 1 from jsonb_to_recordset(v_list) as x(series_id uuid) where x.series_id = p_series) then
    raise exception 'forbidden';
  end if;

  return jsonb_build_object('as_of', public._today_br(), 'total', v_total, 'limit', v_limit, 'offset', v_offset,
    'funds', v_funds, 'series_list', v_list, 'summary', v_sum, 'rows', v_rows);
end $function$;

comment on function public.invest_movimentos(uuid, uuid, date, date, text, int, int) is 'Invest: extrato de movimentações (aportes, resgates, juros) por fundo/série/período/tipo, paginado. aal2 + termos em dia, escopo por invest_accounts/auth.uid(); filtros só filtram. Lista branca de chaves.';

revoke all on function public.invest_movimentos(uuid, uuid, date, date, text, int, int) from public, anon;
grant execute on function public.invest_movimentos(uuid, uuid, date, date, text, int, int) to authenticated;
