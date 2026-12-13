-- Reprodução do que o painel do Invest lê em produção (debêntures), no estado DEPOIS de partners_resgate_juros e partners_pu_sem_lacunas (ambas aplicadas em 09/12/2026).
-- Só para teste local (carregado por scripts/test-db.sh quando PG_ONLY seleciona invest_painel ou invest_evolucao); nunca aplicar no Supabase. Depende de _stub_wealth, _stub_admin_billing e _stub_invest.
-- FIEL (copiado de supabase/migrations/20261211100000_partners_resgate_juros.sql, supabase/migrations/20261210120000_partners_pu_sem_lacunas.sql e do rollback 20261211_resgate_juros_reverter.sql,
--   que guarda os corpos de produção lidos em 09/12/2026 já com o patch de juros aplicado): _positions, _position_qty, _position_value, _lot_pu_of, _series_pu, as colunas e as
--   restrições de debenture_* que a leitura usa (inclui debenture_redemptions_kind_shape: juros nasce 'paid').
-- FIEL AO ANEXO DO MAESTRO (13/12/2026; corpos lidos em produção, só leitura, descritos em ficha-parte-3-evolucao.md): _lot_pu(series, lot_date, lot_unit, asof): indexador 'period' => lot_unit*(1+rate/100);
--   individual_accrual => lot_unit * _series_pu(asof)/_series_pu(lot_date); senão _series_pu(asof). _series_factor percorre os dias do intervalo com generate_series (custo cresce com o intervalo, como em produção).
-- SIMPLIFICADO (o corpo literal de _series_factor e a tabela market_indexes de produção NÃO estão no repositório; lacuna L1/I-012). Aqui: market_indexes(code, on_date, value) com CDI diário (0,0545 % a.d.) e IPCA mensal (0,40 %)
--   em TODOS os dias/meses de 2024 a 2027 (produção tem lacunas e projeções); dias úteis = segunda a sexta (sem feriados); 'pre' = (1+rate)^(du/252); 'cdi_plus' = prod(1+cdi) * (1+rate)^(du/252);
--   'ipca_plus' = prod((1+ipca_mês)^(1/21)) * (1+rate)^(du/252); 'manual' e 'period' = 1. Arredondamentos e convenções de capitalização de produção podem diferir: o custo medido aqui é uma ordem de grandeza, não o p95 real.
--   Séries com linha em debenture_valuations nunca chegam ao _series_factor (o _series_pu real usa a linha). Para medir o custo do índice, as séries de teste de volume ficam SEM linha de valuations.
--   O resultado dos testes de painel (que usam valuations e indexador 'pre' com taxa 0) não muda com esta fidelidade (fator 1).
-- Em produção, quem chama _positions e as helpers é só função definer; aqui elas ficam com o grant padrão de função nova (PUBLIC) porque o stub não replica os grants reais (conferir L5 no banco).
alter table public.funder_parties add column if not exists cnpj text;
alter table public.funders add column if not exists active boolean not null default true;
create or replace function public._today_br() returns date language sql stable as $$ select coalesce(nullif(current_setting('test.today', true), '')::date, (now() at time zone 'America/Sao_Paulo')::date) $$;

create table public.debenture_series (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade,
  kind text not null default 'debenture' check (kind in ('debenture','fidc_quota')), emission text not null, series text not null, total_amount numeric not null default 0,
  unit_price numeric not null default 1000, indexer text not null default 'pre', rate numeric default 0, maturity date, issue_date date, status text not null default 'open',
  early_redemption boolean not null default true, individual_accrual boolean not null default true, pu_updates boolean not null default true, tax_exempt boolean not null default false,
  valuation_freq text not null default 'monthly', created_at timestamptz not null default now(), unique (funder_id, emission, series));
create table public.debenture_subscriptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders,
  series_id uuid not null references public.debenture_series on delete cascade, investor_id uuid not null, status text not null default 'paid',
  amount numeric not null, requested_amount numeric, quantity numeric not null, unit_price numeric not null, pay_date date, created_at timestamptz not null default now(),
  commission_amount numeric default 0, commission_kind text, commission_value numeric, originator_id uuid, created_by uuid);
create table public.debenture_redemptions (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders,
  series_id uuid not null references public.debenture_series, investor_id uuid not null references public.funder_parties, kind text not null default 'resgate',
  quantity numeric not null, unit_price numeric, gross numeric not null, cost numeric not null, gain numeric not null, iof numeric not null default 0, ir numeric not null default 0,
  net numeric not null, detail jsonb, status text not null check (status in ('pending','paid','cancelled')), pay_date date, created_by uuid, created_at timestamptz not null default now(),
  constraint debenture_redemptions_kind_check check (kind in ('resgate', 'juros')),
  constraint debenture_redemptions_kind_shape check (
    (kind = 'resgate' and quantity > 0)
    or (kind = 'juros' and quantity = 0 and cost = 0 and unit_price is null and gross > 0 and gain = gross and status = 'paid' and pay_date is not null)));
create index on public.debenture_redemptions (series_id, investor_id);   -- único índice de debenture_redemptions conhecido (ficha, L3)
create table public.debenture_redemption_lots (id uuid primary key default gen_random_uuid(), redemption_id uuid not null references public.debenture_redemptions (id) on delete cascade,
  funder_id uuid not null references public.funders (id), sub_id uuid not null references public.debenture_subscriptions (id) on delete restrict,
  qty_at numeric not null, pu_before numeric(24,12) not null, accrued numeric(14,2) not null, gain_paid numeric(14,2) not null, iof numeric(14,2) not null default 0,
  ir numeric(14,2) not null default 0, age_days int not null, base_unit_after numeric(24,12) not null, created_at timestamptz not null default now(), unique (redemption_id, sub_id));
create table public.debenture_valuations (id uuid primary key default gen_random_uuid(), series_id uuid not null references public.debenture_series on delete cascade,
  on_date date not null, unit_price numeric not null, unique (series_id, on_date));

create function public._series_start(p_series uuid) returns date language sql stable as $$ select coalesce(issue_date, created_at::date) from public.debenture_series where id = p_series $$;
create table public.market_indexes (code text not null, on_date date not null, value numeric not null, primary key (code, on_date));   -- SIMPLIFICADO (ver cabeçalho)
insert into public.market_indexes (code, on_date, value)
  select 'cdi', d::date, 0.0545 from generate_series('2024-01-01'::date, '2027-12-31'::date, interval '1 day') d
  union all select 'ipca', d::date, 0.40 from generate_series('2024-01-01'::date, '2027-12-01'::date, interval '1 month') d;
create function public._series_factor(s public.debenture_series, d1 date, d2 date) returns numeric language sql stable as $$   -- SIMPLIFICADO (ver cabeçalho)
  select case when d2 <= d1 or s.indexer not in ('pre', 'cdi_plus', 'ipca_plus') then 1::numeric
    else coalesce(case s.indexer
        when 'cdi_plus' then (select exp(sum(ln(1 + m.value / 100))) from generate_series(1, d2 - d1) i join public.market_indexes m on m.code = 'cdi' and m.on_date = d1 + i where extract(isodow from d1 + i) < 6)
        when 'ipca_plus' then (select exp(sum(ln(1 + m.value / 100) / 21)) from generate_series(1, d2 - d1) i join public.market_indexes m on m.code = 'ipca' and m.on_date = date_trunc('month', d1 + i)::date where extract(isodow from d1 + i) < 6)
        else 1::numeric end, 1::numeric)
      * power(1 + coalesce(s.rate, 0) / 100, (select count(*) from generate_series(1, d2 - d1) i where extract(isodow from d1 + i) < 6) / 252.0) end $$;

-- _series_pu: corpo REAL (partners_pu_sem_lacunas)
create or replace function public._series_pu(p_series uuid, p_date date)
 returns numeric language sql stable security definer set search_path to ''
as $function$
  select case when s.pu_updates then coalesce((select v.unit_price from public.debenture_valuations v where v.series_id = s.id and v.on_date <= p_date order by v.on_date desc limit 1),
            case when s.indexer in ('cdi', 'cdi_plus', 'ipca', 'ipca_plus', 'pre') and p_date > public._series_start(s.id)
                 then round(s.unit_price * public._series_factor(s, public._series_start(s.id), p_date), 8) end,
            s.unit_price) else s.unit_price end
  from public.debenture_series s where s.id = p_series;
$function$;
-- _lot_pu: corpo conforme o Anexo do Maestro (ver cabeçalho)
create or replace function public._lot_pu(p_series uuid, p_lot_date date, p_lot_up numeric, p_asof date) returns numeric language sql stable security definer set search_path to '' as $function$
  select case when s.indexer = 'period' then p_lot_up * (1 + coalesce(s.rate, 0) / 100)
              when s.individual_accrual then p_lot_up * public._series_pu(s.id, p_asof) / nullif(public._series_pu(s.id, p_lot_date), 0)
              else public._series_pu(s.id, p_asof) end
    from public.debenture_series s where s.id = p_series;
$function$;
-- _lot_pu_of: corpo REAL (partners_resgate_juros)
create or replace function public._lot_pu_of(p_sub uuid, p_asof date) returns numeric language sql stable security definer set search_path to '' as $function$
  select public._lot_pu(b.series_id, coalesce(j.pay_date, coalesce(b.pay_date, b.created_at::date)), coalesce(j.base_unit_after, b.unit_price), p_asof)
    from public.debenture_subscriptions b
    left join lateral (select x.pay_date, l.base_unit_after from public.debenture_redemption_lots l join public.debenture_redemptions x on x.id = l.redemption_id
                        where l.sub_id = b.id and x.kind = 'juros' and x.status = 'paid' and x.pay_date is not null and x.pay_date <= p_asof
                        order by x.pay_date desc limit 1) j on true
   where b.id = p_sub;
$function$;
-- _position_qty: corpo REAL (produção + patch kind = 'resgate')
create or replace function public._position_qty(p_series uuid, p_investor uuid, p_asof date DEFAULT NULL::date, p_exclude uuid DEFAULT NULL::uuid)
 returns numeric language sql stable security definer set search_path to ''
as $function$
  select coalesce((select sum(quantity) from public.debenture_subscriptions where series_id = p_series and investor_id = p_investor and status = 'paid' and (p_asof is null or pay_date <= p_asof)), 0)
       - coalesce((select sum(quantity) from public.debenture_redemptions where kind = 'resgate' and series_id = p_series and investor_id = p_investor and id is distinct from p_exclude
            and ((p_asof is null and status in ('pending','paid')) or (p_asof is not null and status = 'paid' and pay_date <= p_asof))), 0);
$function$;
-- _position_value: corpo REAL (produção + patch de juros)
create or replace function public._position_value(p_series uuid, p_investor uuid, p_asof date DEFAULT NULL::date)
 returns numeric language plpgsql stable security definer set search_path to ''
as $function$
declare v_asof date := coalesce(p_asof, public._today_br()); red numeric; cum numeric := 0; rem numeric; v numeric := 0; lot record;
begin
  select coalesce(sum(quantity), 0) into red from public.debenture_redemptions
   where kind = 'resgate' and series_id = p_series and investor_id = p_investor and ((p_asof is null and status in ('pending','paid')) or (p_asof is not null and status = 'paid' and pay_date <= p_asof));
  for lot in select coalesce(pay_date, created_at::date) as d, quantity as q, unit_price as up, id as sid from public.debenture_subscriptions
              where series_id = p_series and investor_id = p_investor and status = 'paid' and (p_asof is null or pay_date <= p_asof)
              order by coalesce(pay_date, created_at::date), created_at loop
    cum := cum + lot.q; rem := least(lot.q, greatest(0, cum - red));
    if rem > 0 then v := v + rem * public._lot_pu_of(lot.sid, v_asof); end if;
  end loop;
  return v;
end $function$;
-- _positions: corpo REAL (produção + patch de juros: interest_paid, last_interest_date, accrued). Devolve document (CNPJ), email, investor, indexer e rate: a RPC do painel NÃO pode repassá-los.
create or replace function public._positions(p_funder uuid, p_investor uuid DEFAULT NULL::uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select coalesce(jsonb_agg(x order by x->>'investor', x->>'series'), '[]'::jsonb) from (
    select jsonb_build_object('investor_id', i.id, 'investor', i.legal_name, 'document', i.cnpj, 'email', i.email, 'series_id', s.id, 'series', s.emission || ' · ' || s.series, 'quantity', q.qty,
        'pu', round(q.val / q.qty, 12), 'value', round(q.val, 2),
        'invested', q.cost, 'gain', round(q.val, 2) - q.cost, 'indexer', s.indexer, 'rate', s.rate, 'maturity', s.maturity,
        'interest_paid', q.ip, 'last_interest_date', q.lid, 'accrued', greatest(round(q.val, 2) - q.cost, 0)) x
    from public.funder_parties i join public.debenture_series s on s.funder_id = i.funder_id
    cross join lateral (select public._position_qty(s.id, i.id) qty, public._position_value(s.id, i.id) val,
        (select coalesce(sum(jx.gross), 0) from public.debenture_redemptions jx where jx.series_id = s.id and jx.investor_id = i.id and jx.kind = 'juros' and jx.status = 'paid') ip,
        (select max(jx.pay_date) from public.debenture_redemptions jx where jx.series_id = s.id and jx.investor_id = i.id and jx.kind = 'juros' and jx.status = 'paid') lid,
        coalesce((select sum(amount) from public.debenture_subscriptions where series_id = s.id and investor_id = i.id and status = 'paid'), 0)
        - coalesce((select sum(cost) from public.debenture_redemptions where series_id = s.id and investor_id = i.id and status in ('pending','paid')), 0) cost) q
    where i.funder_id = p_funder and i.kind = 'investidor' and (p_investor is null or i.id = p_investor) and q.qty > 0) t;
$function$;
