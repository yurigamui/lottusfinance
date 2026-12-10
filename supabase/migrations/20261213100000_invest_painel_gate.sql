-- Invest · Parte 2 (Painel) · seções 2.1 e 2.2: gate das RPCs legadas e RPC de leitura invest_painel
-- APLICADA em produção em 10/12/2026 (verificada: verificacao-2-1-2-2.md; auditada: auditoria-2-1-2-2.md; conferência pós-aplicação de grants). Rollback em supabase/rollback/.
-- ORDEM: depois de 20261212100000_invest_aal2_termos_parciais.sql (já em produção e INALTERADA aqui). Idempotente (create or replace / if not exists / revoke / grant).
-- Origem: docs/agente/invest/ficha-parte-2-painel.md (RN2.1.1 a RN2.1.8, RN2.2.1 a RN2.2.10, Anexo do Maestro) e pendências I-024 (parcial), I-035, I-037.
--
-- O que faz
--   (A) 2.1 Gate (P2-01, decisão de trabalho do Maestro, reversível): REVOGA o execute de public, anon e authenticated em
--         invest_interest(uuid,numeric,text), invest_offers(), invest_redeem_request(uuid,bigint,text) e invest_portfolio().
--       Nenhuma tela da v1 as chama (v1 só consulta; oferta/interesse/resgate são v2 e risco CVM). Corpo das funções NÃO muda (todas definer, search_path vazio);
--       grants originais: só authenticated. service_role não é tocado. invest_portfolio é substituída por invest_painel (contrato novo; o antigo não é mantido).
--   (B) 2.2 invest_painel(p_funder uuid default null): SECURITY DEFINER, STABLE, search_path vazio. Começa por
--         perform public._invest_require_aal2(); perform public._invest_require_terms();   (ordem fixa: mfa_required antes de terms_*)
--       e só depois confere o vínculo. Escopo SÓ por invest_accounts do auth.uid() em fundos ativos (funders.active). p_funder é filtro, nunca autorização:
--       fora do conjunto do usuário (de outro fundo, de fundo inativo ou inexistente) devolve 'forbidden', a mesma resposta nos três casos.
--       Posição vem de public._positions(fundo, investidor) sem recálculo; a RPC PROJETA só chaves permitidas. NUNCA devolve document, email, investor, investor_id,
--       indexer, rate, nem dado de oferta, comissão ou originador (RN2.2.5, P2-05). Séries kind <> 'debenture' (fidc_quota) ficam FORA de posições, totais, próximos e avisos
--       (P2-02 sem decisão do Yuri: para liberar é uma linha, "s.kind = 'debenture'", em 4 pontos marcados com [P2-02]).
--       Resposta: {as_of, funds[], selected, totals[], positions[], upcoming[], notices[], truncated{positions,upcoming}, limits{...}}.
--         funds: todos os fundos ativos do investidor (para o seletor), mesmo com p_funder; o resto respeita p_funder.
--         totals: por fundo (inclui fundo sem posição, com zeros). Soma EXATA (numeric) de TODAS as posições do fundo, mesmo as cortadas pelo limite.
--         positions: no máximo 200 (fundo, valor desc, série); truncated.positions indica corte. Posição já desconta resgates pendentes (regra de _position_qty).
--         upcoming: resgates/juros com status 'pending' e pay_date não nula + vencimento de série com posição aberta em até 90 dias; ordem por data; no máximo 50.
--           type: 'redemption' | 'interest' | 'maturity'; 'net' só nos dois primeiros; overdue = pay_date < hoje (texto neutro é do front/jurídico).
--           Observação: em produção o CHECK debenture_redemptions_kind_shape obriga juros a nascer 'paid'; então juros pendentes não existem hoje (a consulta os cobre se a regra mudar).
--         notices: só códigos e contagens, sem texto (texto é [preencher] do jurídico): 'subscription_pending' (aporte aguardando pagamento) e 'payment_overdue'
--           (resgate/juros pendente com pay_date anterior a hoje). Por fundo.
--         as_of: public._today_br(). Leitura pura (stable, não grava).
--   (C) Dois índices parciais pequenos (pendentes) nas tabelas de Partners, para os filtros novos por investidor; create index if not exists.
--       CONFERIR EM PRODUÇÃO antes de aplicar se já existe índice equivalente (pg_indexes de debenture_subscriptions e debenture_redemptions); se existir, remover (C) da migração aprovada.
--
-- Pré-condições verificadas no início (aborta com mensagem se faltar algo): as 4 RPCs legadas com a assinatura exata, os dois helpers de guarda, _positions(uuid,uuid), _today_br(),
-- colunas funders.active, debenture_series.kind e debenture_redemptions.kind.
-- Efeito para o front atual: nenhum chama as 4 RPCs legadas (conferir com grep em apps/invest antes de aplicar; apps/partners usa portal_investor_view, que NÃO muda).
-- NÃO muda: portal_investor_view e investor_access (RN2.1.7, A6/I-009 segue pendência do Yuri), _positions e demais funções de Partners, tabelas e RLS.
-- Reverter: supabase/rollback/20261213_invest_painel_gate_reverter.sql (devolve execute a authenticated nas 4 RPCs legadas, remove invest_painel e os 2 índices).
-- Teste local: PG_ONLY='invest' bash scripts/test-db.sh   (supabase/tests/invest_painel.sql). Medições em docs/agente/invest/arquitetura-parte-2.md.

-- ---------- pré-condições ----------
do $pre$
declare v_fn text;
begin
  foreach v_fn in array array['public.invest_interest(uuid,numeric,text)', 'public.invest_offers()', 'public.invest_redeem_request(uuid,bigint,text)', 'public.invest_portfolio()',
      'public._invest_require_aal2()', 'public._invest_require_terms()', 'public._positions(uuid,uuid)', 'public._today_br()'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funders' and column_name = 'active')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'debenture_series' and column_name = 'kind')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'debenture_redemptions' and column_name = 'kind') then
    raise exception 'pre_check: coluna esperada ausente (funders.active, debenture_series.kind ou debenture_redemptions.kind)';
  end if;
end $pre$;

-- ---------- (A) 2.1 gate: RPCs legadas sem acesso de cliente ----------
revoke all on function public.invest_interest(uuid, numeric, text) from public, anon, authenticated;
revoke all on function public.invest_offers() from public, anon, authenticated;
revoke all on function public.invest_redeem_request(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.invest_portfolio() from public, anon, authenticated;

-- ---------- (C) índices parciais (pendentes) ----------
create index if not exists debenture_redemptions_pending_investor_idx on public.debenture_redemptions (investor_id, pay_date) where status = 'pending';
create index if not exists debenture_subscriptions_pending_investor_idx on public.debenture_subscriptions (investor_id) where status = 'pending';

-- ---------- (B) 2.2 invest_painel ----------
create or replace function public.invest_painel(p_funder uuid default null)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  c_max_positions constant int := 200;   -- RN2.2.7 (hipótese da ficha; medido localmente)
  c_max_upcoming  constant int := 50;
  c_window_days   constant int := 90;    -- RN2.6.1 (hipótese)
  v_uid uuid := auth.uid();
  v_today date;
  v_scope jsonb;      -- contas do usuário em fundos ativos, já filtradas por p_funder: [{party_id, funder_id, fund}]
  v_funds jsonb;
  v_all jsonb := '[]'::jsonb;
  v_rows jsonb;       -- posições projetadas (só chaves permitidas), ordenadas
  v_totals jsonb; v_pos jsonb; v_up jsonb; v_up_all int; v_notices jsonb;
  a record;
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
  v_today := public._today_br();

  select coalesce(jsonb_agg(jsonb_build_object('id', t.funder_id, 'name', t.fund) order by t.fund, t.funder_id), '[]'::jsonb) into v_funds
  from (select distinct ia.funder_id, coalesce(f.trade_name, f.legal_name) as fund
        from public.invest_accounts ia join public.funders f on f.id = ia.funder_id where ia.user_id = v_uid and f.active is true) t;

  select coalesce(jsonb_agg(jsonb_build_object('party_id', ia.party_id, 'funder_id', ia.funder_id, 'fund', coalesce(f.trade_name, f.legal_name))), '[]'::jsonb) into v_scope
  from public.invest_accounts ia join public.funders f on f.id = ia.funder_id
  where ia.user_id = v_uid and f.active is true and (p_funder is null or ia.funder_id = p_funder);

  -- _positions é chamada uma vez por vínculo; a saída bruta (com document, email, investor, rate, indexer) NUNCA sai desta função: só a projeção abaixo
  for a in select * from jsonb_to_recordset(v_scope) as x(party_id uuid, funder_id uuid, fund text) loop
    v_all := v_all || coalesce((select jsonb_agg(jsonb_build_object('fund_id', a.funder_id, 'fund', a.fund, 'p', e))
                                from jsonb_array_elements(public._positions(a.funder_id, a.party_id)) e), '[]'::jsonb);
  end loop;

  -- projeção: lista branca de chaves; kind vem de debenture_series
  select coalesce(jsonb_agg(jsonb_build_object(
      'fund_id', r.fund_id, 'fund', r.fund, 'series_id', r.sid, 'series', r.series, 'kind', r.kind,
      'quantity', r.qty, 'pu', r.pu, 'value', r.val, 'invested', r.inv, 'gain', r.gain, 'interest_paid', r.ip, 'maturity', r.mat)
      order by r.fund, r.val desc, r.series, r.sid), '[]'::jsonb) into v_rows
  from (select (e->>'fund_id')::uuid as fund_id, e->>'fund' as fund, s.id as sid, e->'p'->>'series' as series, s.kind,
               (e->'p'->>'quantity')::numeric as qty, (e->'p'->>'pu')::numeric as pu, (e->'p'->>'value')::numeric as val,
               (e->'p'->>'invested')::numeric as inv, (e->'p'->>'gain')::numeric as gain,
               coalesce((e->'p'->>'interest_paid')::numeric, 0) as ip, (e->'p'->>'maturity')::date as mat
        from jsonb_array_elements(v_all) e
        join public.debenture_series s on s.id = (e->'p'->>'series_id')::uuid
        where s.kind = 'debenture') r;   -- [P2-02] cotas (fidc_quota) fora até o Yuri decidir

  -- totais por fundo: soma exata de TODAS as posições (inclusive as cortadas pelo limite); fundo sem posição vem com zeros
  select coalesce(jsonb_agg(jsonb_build_object('fund_id', f.funder_id, 'fund', f.fund, 'positions', coalesce(t.n, 0),
      'value', coalesce(t.val, 0), 'invested', coalesce(t.inv, 0), 'gain', coalesce(t.gain, 0), 'interest_paid', coalesce(t.ip, 0))
      order by f.fund, f.funder_id), '[]'::jsonb) into v_totals
  from (select distinct sc.funder_id, sc.fund from jsonb_to_recordset(v_scope) as sc(party_id uuid, funder_id uuid, fund text)) f
  left join (select (e->>'fund_id')::uuid as fid, count(*) as n, sum((e->>'value')::numeric) as val, sum((e->>'invested')::numeric) as inv,
                    sum((e->>'gain')::numeric) as gain, sum((e->>'interest_paid')::numeric) as ip
             from jsonb_array_elements(v_rows) e group by 1) t on t.fid = f.funder_id;

  select coalesce(jsonb_agg(e order by o), '[]'::jsonb) into v_pos from jsonb_array_elements(v_rows) with ordinality t(e, o) where o <= c_max_positions;

  -- próximos: resgates/juros pendentes do próprio investidor + vencimentos de série com posição aberta na janela
  select count(*) into v_up_all from (
    select 1 from jsonb_to_recordset(v_scope) as sc(party_id uuid, funder_id uuid, fund text)
      join public.debenture_redemptions r on r.investor_id = sc.party_id and r.funder_id = sc.funder_id
      join public.debenture_series s on s.id = r.series_id
     where r.status = 'pending' and r.pay_date is not null and s.kind = 'debenture'   -- [P2-02]
    union all
    select 1 from jsonb_array_elements(v_rows) e
     where e->>'maturity' is not null and (e->>'maturity')::date between v_today and v_today + c_window_days) z;
  select coalesce(jsonb_agg(jsonb_build_object('date', u.d, 'type', u.typ, 'fund_id', u.fund_id, 'fund', u.fund, 'series_id', u.sid, 'series', u.series,
      'net', u.net, 'overdue', u.overdue) order by u.d, u.typ, u.series, u.sid), '[]'::jsonb) into v_up
  from (select * from (
          select r.pay_date as d, case r.kind when 'juros' then 'interest' else 'redemption' end as typ, sc.funder_id as fund_id, sc.fund, s.id as sid,
                 s.emission || ' · ' || s.series as series, r.net as net, r.pay_date < v_today as overdue
            from jsonb_to_recordset(v_scope) as sc(party_id uuid, funder_id uuid, fund text)
            join public.debenture_redemptions r on r.investor_id = sc.party_id and r.funder_id = sc.funder_id
            join public.debenture_series s on s.id = r.series_id
           where r.status = 'pending' and r.pay_date is not null and s.kind = 'debenture'   -- [P2-02]
          union all
          select (e->>'maturity')::date, 'maturity', (e->>'fund_id')::uuid, e->>'fund', (e->>'series_id')::uuid, e->>'series', null::numeric, false
            from jsonb_array_elements(v_rows) e
           where e->>'maturity' is not null and (e->>'maturity')::date between v_today and v_today + c_window_days
        ) w order by d, typ, series, sid limit c_max_upcoming) u;

  -- avisos derivados (só código e contagem; sem texto, sem oferta)
  select coalesce(jsonb_agg(n order by n->>'fund', n->>'code'), '[]'::jsonb) into v_notices from (
    select jsonb_build_object('code', 'subscription_pending', 'fund_id', sc.funder_id, 'fund', sc.fund, 'count', count(*),
             'since', min((b.created_at at time zone 'America/Sao_Paulo')::date)) as n
      from jsonb_to_recordset(v_scope) as sc(party_id uuid, funder_id uuid, fund text)
      join public.debenture_subscriptions b on b.investor_id = sc.party_id and b.funder_id = sc.funder_id
      join public.debenture_series s on s.id = b.series_id
     where b.status = 'pending' and s.kind = 'debenture'   -- [P2-02]
     group by sc.funder_id, sc.fund
    union all
    select jsonb_build_object('code', 'payment_overdue', 'fund_id', sc.funder_id, 'fund', sc.fund, 'count', count(*), 'since', min(r.pay_date))
      from jsonb_to_recordset(v_scope) as sc(party_id uuid, funder_id uuid, fund text)
      join public.debenture_redemptions r on r.investor_id = sc.party_id and r.funder_id = sc.funder_id
      join public.debenture_series s on s.id = r.series_id
     where r.status = 'pending' and r.pay_date is not null and r.pay_date < v_today and s.kind = 'debenture'   -- [P2-02]
     group by sc.funder_id, sc.fund) x;

  return jsonb_build_object(
    'as_of', v_today, 'selected', p_funder, 'funds', v_funds, 'totals', v_totals, 'positions', v_pos, 'upcoming', v_up, 'notices', v_notices,
    'truncated', jsonb_build_object('positions', jsonb_array_length(v_rows) > c_max_positions, 'upcoming', v_up_all > c_max_upcoming),
    'limits', jsonb_build_object('positions', c_max_positions, 'upcoming', c_max_upcoming, 'window_days', c_window_days));
end $function$;

comment on function public.invest_painel(uuid) is 'Invest Parte 2: leitura do painel. aal2 + termos em dia, escopo por invest_accounts/auth.uid(); p_funder só filtra. Projeta lista branca de chaves de _positions.';

-- ---------- permissões (explícitas) ----------
revoke all on function public.invest_painel(uuid) from public, anon;
grant execute on function public.invest_painel(uuid) to authenticated;
