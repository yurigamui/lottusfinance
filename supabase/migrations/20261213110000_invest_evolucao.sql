-- Invest · Parte 3 (Evolução) · seções 3.1 a 3.3: RPC de leitura invest_evolucao
-- NÃO APLICADA em produção (criada em 13/12/2026; precisa de verificação independente e do OK do Yuri). Rollback em supabase/rollback/20261213_invest_evolucao_reverter.sql.
-- ORDEM: depois de 20261213100000_invest_painel_gate.sql e 20261212100000_invest_aal2_termos_parciais.sql (as duas JÁ APLICADAS e INALTERADAS aqui). Idempotente (create or replace / if not exists / revoke / grant).
-- Origem: docs/agente/invest/ficha-parte-3-evolucao.md (RN3.1.1 a RN3.3.7, Anexo do Maestro). Nota de construção e medições: docs/agente/invest/arquitetura-parte-3.md.
--
-- O que faz
--   (A) invest_evolucao(p_funder uuid default null, p_period text default '12m', p_series uuid default null): SECURITY DEFINER, STABLE, search_path vazio. Começa por
--         perform public._invest_require_aal2(); perform public._invest_require_terms();   (ordem fixa: mfa_required antes de terms_*)
--       e só depois confere o vínculo. Escopo SÓ por invest_accounts do auth.uid() em fundos ativos (funders.active). p_funder e p_series são filtros, nunca autorização: fora do conjunto do
--       usuário (de outro, de fundo inativo, inexistente, ou série sem aporte pago dele) devolve 'forbidden', a mesma resposta em todos os casos. p_period fora de 6m/12m/24m/all devolve 'invalid_period'.
--       NÃO usa _positions (que devolve document/email/investor/rate/indexer): chama só as helpers de valor por data (_position_value, _position_qty) e lê as tabelas debenture_* do próprio investidor.
--   Eixo: mensal. Cada ponto é o último dia do mês (calendário, sem fuso a aplicar: a data de referência é _today_br(), São Paulo); o ÚLTIMO ponto é as_of = _today_br() (não o fim do mês).
--       6m/12m/24m = 6/12/24 pontos terminando no mês corrente; all = desde o mês do primeiro aporte pago. O ponto do fundo só existe a partir do primeiro mês-fim em que há aporte pago com pay_date <= data
--       (antes disso o fundo não tem ponto; uma série sem aporte ainda tem value/quantity/invested = null, ausente; zero é zero real, ex.: depois de resgate total).
--   value    = soma por série de round(_position_value(série, investidor, d), 2) (mesma regra de arredondamento de _positions/Painel); convenção fechada: p_asof = d, só resgates 'paid' com pay_date <= d (P3-05).
--   invested = aportes 'paid' com pay_date <= d menos o cost dos resgates (kind 'resgate') 'paid' com pay_date <= d. Juros (cost 0) não alteram. Pendente e cancelado fora. Definição P3-01, hipótese.
--   flows    = por mês (primeiro dia) aportes (amount), resgates líquidos (net, kind resgate) e juros líquidos (net, kind juros), todos 'paid' pela pay_date, com contagens e ZEROS explícitos; period_totals soma exata
--       dos meses devolvidos; undated_paid conta aportes e resgates 'paid' sem pay_date (hoje 0 em produção; defesa, não somem em silêncio).
--   pending_redemptions = resgates (kind 'resgate') com status 'pending' do investidor: explicam a diferença entre o último ponto e o total do Painel (que usa p_asof nulo e já desconta o pendente).
--   series_list = séries do escopo para o seletor (inclui as hoje encerradas; fidc_quota fora, P2-02): fundo, abertas antes das encerradas, valor atual decrescente, nome. status 'open'|'closed' (closed =
--       quantidade zero hoje e sem resgate pendente, P2-04). Pontos por série SÓ com p_series (uma série por chamada); com p_series a chamada devolve series_data e totals_series vem vazio (o front reutiliza os totais já recebidos).
--   Limites (hipóteses medidas em docs/agente/invest/arquitetura-parte-3.md): no máximo 61 pontos; custo = pontos x aportes pagos do escopo <= 3000 (acima disso o período é reduzido do mais antigo para o mais novo e
--       truncated.points = true); no máximo 50 séries na lista (truncated.series; os totais continuam somando TODAS as séries).
--   Sem aporte pago datado no escopo: period.points = 0 e period.from = null (estado vazio); totals_series traz o fundo com pontos e fluxos vazios e zeros.
--   Resposta: {as_of, selected, selected_series, period{key,from,to,step,points}, funds[], totals_series[], series_list[], series_data, truncated{points,series}, limits{points,series,cost}}.
--       Lista branca de chaves: NUNCA devolve document, email, investor, investor_id, indexer, rate, comissão, originador ou dado de oferta.
--       Diferenças conhecidas com o Painel no último ponto além do resgate pendente: aporte/resgate 'paid' com pay_date futuro (o Painel os conta, a Evolução só até as_of). Ver arquitetura-parte-3.md.
--   Leitura pura (stable, não grava).
--   (B) NENHUM índice novo (decisão do Maestro após a auditoria 3.1 a 3.3: sem ganho com 118 aportes; reavaliar com pg_stat_user_indexes quando houver volume). debenture_redemptions já tem (series_id, investor_id).
--   (C) Proteção de recurso (auditoria A1): `set statement_timeout to '5s'` na função e trava por usuário (pg_try_advisory_xact_lock): uma chamada por vez por usuário; a concorrente recebe 'busy' (depois
--       das guardas, do vínculo e da validação dos parâmetros). MEDIDO: o SET de função NÃO interrompe a consulta que já está em andamento (com 1 ms a chamada terminou normalmente em ~390 ms); o teto efetivo é o statement_timeout do papel, a trava por usuário e o limite de custo.
--   (D) Mais de um cadastro (party_id) do mesmo usuário no mesmo fundo (PK de invest_accounts é (user_id, party_id)): os valores, aplicados, fluxos e contagens SOMAM os cadastros por série e por fundo;
--       series_list e series_data trazem cada série uma única vez (igual ao invest_painel, que soma os cadastros nos totais).
--
-- Pré-condições verificadas no início (aborta com mensagem se faltar algo).
-- NÃO muda: invest_painel, as RPCs da Parte 1, _positions, _position_*, _lot_pu*, _series_pu e demais funções de Partners, tabelas e RLS.
-- Reverter: supabase/rollback/20261213_invest_evolucao_reverter.sql (remove invest_evolucao). ANTES de reverter a migração 20261212100000 (a trava dela aborta enquanto invest_evolucao existir).
-- Teste local: PG_ONLY='invest' bash scripts/test-db.sh   (supabase/tests/invest_evolucao.sql).

-- ---------- pré-condições ----------
do $pre$
declare v_fn text;
begin
  foreach v_fn in array array['public._invest_require_aal2()', 'public._invest_require_terms()', 'public._position_value(uuid,uuid,date)', 'public._position_qty(uuid,uuid,date,uuid)', 'public._today_br()'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  if (select count(*) from information_schema.columns where table_schema = 'public' and (
        (table_name = 'funders' and column_name in ('active', 'trade_name', 'legal_name'))
     or (table_name = 'debenture_series' and column_name in ('kind', 'emission', 'series', 'funder_id'))
     or (table_name = 'debenture_subscriptions' and column_name in ('series_id', 'investor_id', 'status', 'amount', 'pay_date'))
     or (table_name = 'debenture_redemptions' and column_name in ('series_id', 'investor_id', 'kind', 'status', 'cost', 'net', 'pay_date')))) <> 19 then
    raise exception 'pre_check: coluna esperada ausente em funders, debenture_series, debenture_subscriptions ou debenture_redemptions';
  end if;
end $pre$;

-- ---------- (A) invest_evolucao ----------
create or replace function public.invest_evolucao(p_funder uuid default null, p_period text default '12m', p_series uuid default null)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
set statement_timeout to '5s'
as $function$
declare
  c_max_points constant int := 61;     -- RN3.1.4 (hipótese da ficha)
  c_max_series constant int := 50;     -- RN3.1.12
  c_max_cost   constant int := 3000;   -- RN3.1.13: pontos x aportes pagos do escopo (medido: ~0,3 ms por unidade com linhas de P.U.; ver arquitetura-parte-3.md)
  v_uid uuid := auth.uid();
  v_today date; v_cur date; v_start date; v_eff date; v_first date; v_pfund uuid;
  v_months int; v_allowed int; v_aportes int;
  v_trunc_points boolean := false;
  v_funds jsonb; v_sers jsonb; v_totals jsonb; v_detail jsonb; v_list jsonb; v_list_n int;
begin
  perform public._invest_require_aal2();
  perform public._invest_require_terms();
  -- vínculo: só invest_accounts do auth.uid() em fundo ativo; qualquer falha é a mesma resposta ('forbidden')
  if not exists (select 1 from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) then
    raise exception 'forbidden';
  end if;
  if p_funder is not null and not exists (select 1 from public.invest_accounts ia join public.funders f on f.id = ia.funder_id
                                          where ia.user_id = v_uid and ia.funder_id = p_funder and f.active is true) then
    raise exception 'forbidden';
  end if;
  if p_period is null or p_period not in ('6m', '12m', '24m', 'all') then
    raise exception 'invalid_period';
  end if;
  -- uma chamada por vez por usuário (auditoria A1); a concorrente falha rápido e o front tenta de novo
  if not pg_try_advisory_xact_lock(hashtextextended('invest_evolucao:' || v_uid::text, 0)) then
    raise exception 'busy';
  end if;
  v_today := public._today_br();
  v_cur := v_today - (extract(day from v_today)::int - 1);   -- primeiro dia do mês corrente (aritmética de data pura, sem fuso)

  select coalesce(jsonb_agg(jsonb_build_object('id', t.funder_id, 'name', t.fund) order by t.fund, t.funder_id), '[]'::jsonb) into v_funds
  from (select distinct ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund
        from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) t;

  -- séries do escopo: debêntures (fidc_quota fora, [P2-02]) em que o investidor tem ao menos um aporte pago, mesmo as hoje zeradas
  select coalesce(jsonb_agg(jsonb_build_object('fund_id', x.funder_id, 'fund', x.fund, 'party_id', x.party_id, 'series_id', x.sid, 'series', x.name, 'first_paid', x.fp)
                            order by x.fund, x.name, x.sid), '[]'::jsonb) into v_sers
  from (select ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund, ia.party_id, s.id as sid, s.emission || ' · ' || s.series as name, min(b.pay_date) as fp
        from public.invest_accounts ia
        join public.funders f on f.id = ia.funder_id and f.active is true
        join public.debenture_series s on s.funder_id = ia.funder_id and s.kind = 'debenture'   -- [P2-02]
        join public.debenture_subscriptions b on b.series_id = s.id and b.investor_id = ia.party_id and b.status = 'paid'
        where ia.user_id = v_uid and (p_funder is null or ia.funder_id = p_funder)
        group by ia.funder_id, f.trade_name, f.legal_name, ia.party_id, s.id, s.emission, s.series) x;

  if p_series is not null then
    select x.fund_id into v_pfund from jsonb_to_recordset(v_sers) as x(fund_id uuid, series_id uuid) where x.series_id = p_series;
    if v_pfund is null then raise exception 'forbidden'; end if;   -- de outro, inexistente, inativa, sem aporte pago dele ou fora de p_funder
  end if;

  select min(x.first_paid) into v_first from jsonb_to_recordset(v_sers) as x(fund_id uuid, first_paid date) where v_pfund is null or x.fund_id = v_pfund;
  select count(*) into v_aportes
  from jsonb_to_recordset(v_sers) as x(fund_id uuid, party_id uuid, series_id uuid)
  join public.debenture_subscriptions b on b.series_id = x.series_id and b.investor_id = x.party_id
  where b.status = 'paid' and b.pay_date is not null and (v_pfund is null or x.fund_id = v_pfund) and (p_series is null or x.series_id = p_series);

  -- eixo: primeiro dia do primeiro mês; controle de custo reduz o período do mais antigo para o mais novo
  if v_first is null or v_first > v_today then
    v_start := null; v_months := 0;   -- sem aporte pago datado até hoje: estado vazio (period.points = 0, from = null)
  else
  v_start := case p_period when '6m' then (v_cur - make_interval(months => 5))::date when '12m' then (v_cur - make_interval(months => 11))::date
                           when '24m' then (v_cur - make_interval(months => 23))::date
                           else least(coalesce(v_first - (extract(day from v_first)::int - 1), v_cur), v_cur) end;
  v_eff := greatest(v_start, least(coalesce(v_first - (extract(day from v_first)::int - 1), v_cur), v_cur));   -- meses com história dentro do período
  v_months := (extract(year from v_cur)::int - extract(year from v_eff)::int) * 12 + extract(month from v_cur)::int - extract(month from v_eff)::int + 1;
  v_allowed := least(c_max_points, greatest(1, c_max_cost / greatest(v_aportes, 1)));
  if v_months > v_allowed then
    v_start := (v_cur - make_interval(months => v_allowed - 1))::date;
    v_trunc_points := true;
  end if;
  v_months := (extract(year from v_cur)::int - extract(year from v_start)::int) * 12 + extract(month from v_cur)::int - extract(month from v_start)::int + 1;
  end if;

  with
  sc as (select c.* from jsonb_to_recordset(v_sers) as c(fund_id uuid, fund text, party_id uuid, series_id uuid, series text, first_paid date) where v_pfund is null or c.fund_id = v_pfund),
  scc as (select sc.*, case when p_series is null then sc.fund_id else sc.series_id end as grp from sc where p_series is null or sc.series_id = p_series),
  ax as (select (v_start + make_interval(months => i))::date as m0, least((v_start + make_interval(months => i + 1))::date - 1, v_today) as d from generate_series(0, v_months - 1) i),
  -- única chamada cara: valor por série e por data (uma vez; só a partir do primeiro aporte da série)
  vv as materialized (
    select c.series_id, c.party_id, c.grp, a.d, round(public._position_value(c.series_id, c.party_id, a.d), 2) as v
    from scc c join ax a on c.first_paid is not null and a.d >= c.first_paid),
  fu as (select ff.funder_id as fund_id, ff.fund, (select min(s.first_paid) from sc s where s.fund_id = ff.funder_id) as first_paid
         from (select distinct ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund
               from public.invest_accounts ia join public.funders f on f.id = ia.funder_id
               where ia.user_id = v_uid and f.active is true and (p_funder is null or ia.funder_id = p_funder) and (v_pfund is null or ia.funder_id = v_pfund)) ff),
  -- uma linha por fundo (sem p_series) ou por série (com p_series), mesmo que o usuário tenha mais de um cadastro (party_id) no fundo
  un as (select fu.fund_id, fu.fund, fu.first_paid, fu.fund_id as grp, null::uuid as series_id, null::text as series, null::date as s_first from fu where p_series is null
         union all
         select c.fund_id, c.fund, (select f2.first_paid from fu f2 where f2.fund_id = c.fund_id), c.series_id, c.series_id, c.series, min(c.first_paid)
           from scc c where p_series is not null group by c.fund_id, c.fund, c.series_id, c.series),
  lp as (select c.fund_id, c.fund, c.series_id, c.series,
           case when c.first_paid is null or c.first_paid > v_today then 0::numeric
                else coalesce((select vv.v from vv where vv.series_id = c.series_id and vv.party_id = c.party_id and vv.d = v_today), round(public._position_value(c.series_id, c.party_id, v_today), 2)) end as cur,
           public._position_qty(c.series_id, c.party_id, v_today) as qty,
           exists (select 1 from public.debenture_redemptions r where r.series_id = c.series_id and r.investor_id = c.party_id and r.kind = 'resgate' and r.status = 'pending') as pend
         from sc c),
  ls as (select l.fund_id, l.fund, l.series_id, l.series, sum(l.cur) as cur, (sum(l.qty) = 0 and not bool_or(l.pend)) as closed
         from lp l group by l.fund_id, l.fund, l.series_id, l.series),
  lsr as (select l.*, row_number() over (order by l.fund, l.closed, l.cur desc, l.series, l.series_id) as rn from ls l),
  pt as (
    select un.grp, a.m0, a.d,
           case when p_series is null then coalesce(vs.s, 0) else vs.s end as value,
           case when p_series is not null and un.s_first is not null and a.d >= un.s_first
                then (select sum(public._position_qty(c2.series_id, c2.party_id, a.d)) from scc c2 where c2.series_id = un.series_id) end as quantity,
           case when p_series is not null and (un.s_first is null or a.d < un.s_first) then null
                else (select coalesce(sum(b.amount), 0) from public.debenture_subscriptions b join scc on scc.series_id = b.series_id and scc.party_id = b.investor_id
                       where scc.grp = un.grp and b.status = 'paid' and b.pay_date <= a.d)
                   - (select coalesce(sum(r.cost), 0) from public.debenture_redemptions r join scc on scc.series_id = r.series_id and scc.party_id = r.investor_id
                       where scc.grp = un.grp and r.kind = 'resgate' and r.status = 'paid' and r.pay_date <= a.d) end as invested
    from un join ax a on un.first_paid is not null and a.d >= un.first_paid
    left join lateral (select sum(vv.v) as s from vv where vv.grp = un.grp and vv.d = a.d) vs on true),
  fl as (
    select un.grp, a.m0, c.amt, c.n, r.rnet, r.rn, r.jnet, r.jn
    from un join ax a on un.first_paid is not null and a.d >= un.first_paid
    cross join lateral (select coalesce(sum(b.amount), 0) as amt, count(*) as n from public.debenture_subscriptions b join scc on scc.series_id = b.series_id and scc.party_id = b.investor_id
                         where scc.grp = un.grp and b.status = 'paid' and b.pay_date >= a.m0 and b.pay_date <= a.d) c
    cross join lateral (select coalesce(sum(x.net) filter (where x.kind = 'resgate'), 0) as rnet, count(*) filter (where x.kind = 'resgate') as rn,
                               coalesce(sum(x.net) filter (where x.kind = 'juros'), 0) as jnet, count(*) filter (where x.kind = 'juros') as jn
                        from public.debenture_redemptions x join scc on scc.series_id = x.series_id and scc.party_id = x.investor_id
                         where scc.grp = un.grp and x.status = 'paid' and x.pay_date >= a.m0 and x.pay_date <= a.d) r),
  uj as (
    select un.fund, un.grp,
      jsonb_build_object('fund_id', un.fund_id, 'fund', un.fund)
      || case when p_series is null then '{}'::jsonb
              else jsonb_build_object('series_id', un.series_id, 'series', un.series, 'status', (select case when l.closed then 'closed' else 'open' end from ls l where l.series_id = un.series_id)) end
      || jsonb_build_object(
           'first_date', (select min(p.d) from pt p where p.grp = un.grp),
           'pending_redemptions', (select count(*) from public.debenture_redemptions r join scc on scc.series_id = r.series_id and scc.party_id = r.investor_id
                                    where scc.grp = un.grp and r.kind = 'resgate' and r.status = 'pending'),
           'points', (select coalesce(jsonb_agg(case when p_series is null then jsonb_build_object('date', p.d, 'value', p.value, 'invested', p.invested)
                                                     else jsonb_build_object('date', p.d, 'value', p.value, 'quantity', p.quantity, 'invested', p.invested) end order by p.d), '[]'::jsonb)
                      from pt p where p.grp = un.grp),
           'flows', (select coalesce(jsonb_agg(jsonb_build_object('month', f.m0, 'contributions', f.amt, 'contributions_count', f.n, 'redemptions_net', f.rnet, 'redemptions_count', f.rn,
                                                                   'interest_net', f.jnet, 'interest_count', f.jn) order by f.m0), '[]'::jsonb) from fl f where f.grp = un.grp),
           'period_totals', (select jsonb_build_object('contributions', coalesce(sum(f.amt), 0), 'contributions_count', coalesce(sum(f.n), 0), 'redemptions_net', coalesce(sum(f.rnet), 0),
                                                       'redemptions_count', coalesce(sum(f.rn), 0), 'interest_net', coalesce(sum(f.jnet), 0), 'interest_count', coalesce(sum(f.jn), 0))
                             from fl f where f.grp = un.grp),
           'undated_paid', jsonb_build_object(
              'contributions', (select count(*) from public.debenture_subscriptions b join scc on scc.series_id = b.series_id and scc.party_id = b.investor_id
                                 where scc.grp = un.grp and b.status = 'paid' and b.pay_date is null),
              'redemptions', (select count(*) from public.debenture_redemptions r join scc on scc.series_id = r.series_id and scc.party_id = r.investor_id
                               where scc.grp = un.grp and r.status = 'paid' and r.pay_date is null))) as j
    from un)
  select (select coalesce(jsonb_agg(u.j order by u.fund, u.grp), '[]'::jsonb) from uj u where p_series is null),
         (select u.j from uj u where p_series is not null),
         (select coalesce(jsonb_agg(jsonb_build_object('series_id', l.series_id, 'fund_id', l.fund_id, 'fund', l.fund, 'series', l.series,
                                                       'status', case when l.closed then 'closed' else 'open' end, 'value', l.cur) order by l.rn), '[]'::jsonb) from lsr l where l.rn <= c_max_series),
         (select count(*)::int from lsr)
    into v_totals, v_detail, v_list, v_list_n;

  return jsonb_build_object(
    'as_of', v_today, 'selected', p_funder, 'selected_series', p_series,
    'period', jsonb_build_object('key', p_period, 'from', v_start, 'to', v_today, 'step', 'month', 'points', v_months),
    'funds', v_funds, 'totals_series', v_totals, 'series_list', v_list, 'series_data', v_detail,
    'truncated', jsonb_build_object('points', v_trunc_points, 'series', v_list_n > c_max_series),
    'limits', jsonb_build_object('points', c_max_points, 'series', c_max_series, 'cost', c_max_cost));
end $function$;

comment on function public.invest_evolucao(uuid, text, uuid) is 'Invest Parte 3: evolução mensal (valor, aplicado, fluxos) por fundo e por série. aal2 + termos em dia, escopo por invest_accounts/auth.uid(); p_funder/p_series só filtram. Lista branca de chaves.';

-- ---------- permissões (explícitas) ----------
revoke all on function public.invest_evolucao(uuid, text, uuid) from public, anon;
grant execute on function public.invest_evolucao(uuid, text, uuid) to authenticated;
