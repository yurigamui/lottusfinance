-- Partners · Debêntures: evento contábil de integralização, evento de valorização e periodicidade da valorização, por série (D-LOT4-02).
-- APLICADA em produção em 07/12/2026, com OK do Yuri (condições a–d conferidas; os 17 corpos conferidos depois, por md5, contra este arquivo sem comentários).
-- Aplicada SEM os comentários e com um ajuste de permissão depois (partners_serie_revoga_internas): _acct_post_val e _acct_series_sync saíam executáveis por anon/authenticated.
-- Reversão: supabase/rollback/20261208_serie_evento_periodicidade_reverter.sql.
--
-- O que muda
--  1) acct_events.kind aceita também 'apropriacao' (evento de valorização: sem linha "Banco").
--  2) debenture_series ganha integralization_event_id, valuation_event_id (FK acct_events, on delete set null) e valuation_freq (padrão 'monthly').
--     Nova tabela debenture_series_acct_points (datas do modo Manual), RLS ligado, sem política, escrita só por RPC.
--  3) Funções internas: _period_min_days, _period_fits (única regra de "cabe no prazo", reutilizável), _series_points (datas de fechamento).
--  4) _acct_post ganha uma versão de 7 argumentos (p_event, p_bank) com a lógica de antes + evento da série; a de 5 argumentos vira apenas
--     um atalho para ela (sem argumentos opcionais: não há ambiguidade de chamada).
--  5) _acct_sync recriada IDÊNTICA à de produção (lida em 07/12/2026, docs/agente/partners/ref-producao-acct-sync.md), exceto os blocos de
--     integralização (evento da série) e de valorização (periodicidade e evento da série). Com os padrões (sem evento, 'monthly') o resultado é idêntico.
--  6) RPCs de eventos (save aceita 'apropriacao'; 'used' conta série; delete desativa se em uso) e as RPCs da série: partner_series_acct_get, partner_series_acct_save, partner_series_acct_point_add, partner_series_acct_point_remove, partner_series_acct_list.
--
-- Precedência do evento: evento da série > regra acct_rules do fundo > contas padrão. A contabilidade é DERIVADA: trocar o evento ou a periodicidade
-- reescreve os lançamentos recalculados da série (integralização e valorização), não os editados à mão.
--
-- ATENÇÃO desempenho: a periodicidade 'daily' gera ~365 lançamentos/ano/série; em 20 séries x 3 anos a _acct_sync levou ~9 s no teste local (meta 2 s). Ver P-LOT4-10 em docs/agente/partners/pendencias.md.
-- Depende de: 20261202120000 (acct_entries.event_id e _acct_post de 5 argumentos), _acct_event_jsonb, _acct_alloc, _acct_sub, _lot_pu, _partner, _partner_admin, _today_br (todas já em produção).
-- ANTES DE APLICAR (conferir em produção, só leitura):
--  a) o CHECK de acct_events.kind (nome e definição): este script derruba qualquer CHECK que cite a coluna kind e cria acct_events_kind_check;
--  b) partner_acct_event_save/partner_acct_events/partner_acct_event_delete: recriadas aqui a partir da leitura de 07/12/2026 (ref-producao-eventos.md); conferir que ainda são iguais;
--  c) _acct_post de produção = a da migração 20261202120000 (a versão de 7 argumentos parte dela);
--  d) _acct_bank(funder, null) devolve a conta bancária padrão (usada quando o fundo não tem conta bancária cadastrada).

-- 1) tipo de evento "apropriacao" ----------------------------------------------------------------------------------------------------------
alter table public.acct_events drop constraint if exists acct_events_kind_check;
alter table public.acct_events add constraint acct_events_kind_check check (kind in ('pagamento', 'recebimento', 'apropriacao'));
do $$ declare c text;   -- se produção tiver OUTRO CHECK sobre kind (nome diferente), ele continuaria barrando 'apropriacao': falha alto em vez de seguir
begin
  select conname into c from pg_constraint where conrelid = 'public.acct_events'::regclass and contype = 'c' and conname <> 'acct_events_kind_check' and pg_get_constraintdef(oid) ~ '\mkind\M' limit 1;
  if c is not null then raise exception 'Há outro CHECK sobre acct_events.kind (%): derrube-o antes de aplicar', c; end if;
end $$;

-- 2) colunas da série e pontos manuais -----------------------------------------------------------------------------------------------------
alter table public.debenture_series add column if not exists integralization_event_id uuid references public.acct_events(id) on delete set null;
alter table public.debenture_series add column if not exists valuation_event_id uuid references public.acct_events(id) on delete set null;
alter table public.debenture_series add column if not exists valuation_freq text not null default 'monthly';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.debenture_series'::regclass and conname = 'debenture_series_valuation_freq_check') then
    alter table public.debenture_series add constraint debenture_series_valuation_freq_check
      check (valuation_freq in ('daily', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'maturity', 'manual'));
  end if;
end $$;
create index if not exists debenture_series_integ_event_idx on public.debenture_series (integralization_event_id) where integralization_event_id is not null;
create index if not exists debenture_series_val_event_idx on public.debenture_series (valuation_event_id) where valuation_event_id is not null;

create table if not exists public.debenture_series_acct_points (
  series_id uuid not null references public.debenture_series(id) on delete cascade,
  point_date date not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (series_id, point_date)
);
alter table public.debenture_series_acct_points enable row level security;   -- sem política: só as RPCs (SECURITY DEFINER) leem e escrevem
revoke all on public.debenture_series_acct_points from public, anon, authenticated;

-- 3) regra única de periodicidade ------------------------------------------------------------------------------------------------------------
create or replace function public._period_min_days(p_freq text)
 returns int language sql immutable set search_path to ''
as $$ select case p_freq when 'daily' then 1 when 'biweekly' then 15 when 'monthly' then 28 when 'quarterly' then 90 when 'semiannual' then 180 when 'annual' then 365 else null end $$;

-- A periodicidade cabe no prazo (emissão -> vencimento)? 'maturity' exige vencimento; 'manual' sempre; sem vencimento tudo, menos 'maturity'.
create or replace function public._period_fits(p_freq text, p_start date, p_end date)
 returns boolean language sql immutable set search_path to ''
as $$ select case
  when p_freq = 'manual' then true
  when p_freq = 'maturity' then p_end is not null
  when public._period_min_days(p_freq) is null then false
  when p_end is null or p_start is null then true
  else (p_end - p_start) >= public._period_min_days(p_freq) end $$;

-- Datas de fechamento da valorização de uma série entre p_from e p_to (inclusive).
create or replace function public._series_points(p_series uuid, p_freq text, p_from date, p_to date, p_maturity date)
 returns setof date language sql stable set search_path to ''
as $$
  select d from (
    select g::date d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g where p_freq = 'daily'
    union
    select (g + interval '1 month - 1 day')::date from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') g
     where p_freq in ('biweekly', 'monthly')
        or (p_freq = 'quarterly' and extract(month from g) in (3, 6, 9, 12))
        or (p_freq = 'semiannual' and extract(month from g) in (6, 12))
        or (p_freq = 'annual' and extract(month from g) = 12)
    union
    select (g + interval '14 days')::date from generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month') g where p_freq = 'biweekly'
    union
    select p_maturity where p_freq = 'maturity' and p_maturity is not null
    union
    select a.point_date from public.debenture_series_acct_points a where p_freq = 'manual' and a.series_id = p_series
  ) q where d between p_from and p_to order by d $$;

-- 3b) travas no banco (a RPC é a porta normal; estas barram escrita direta) ------------------------------------------------------------------
create or replace function public._trg_series_acct_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.integralization_event_id is not null and not exists (select 1 from public.acct_events ev where ev.id = new.integralization_event_id and ev.funder_id = new.funder_id and ev.kind = 'recebimento') then
    raise exception 'event_not_found';
  end if;
  if new.valuation_event_id is not null and not exists (select 1 from public.acct_events ev where ev.id = new.valuation_event_id and ev.funder_id = new.funder_id and ev.kind = 'apropriacao') then
    raise exception 'event_not_found';
  end if;
  if new.kind is distinct from 'debenture' and (new.integralization_event_id is not null or new.valuation_event_id is not null or new.valuation_freq <> 'monthly') then
    raise exception 'series_not_debenture';
  end if;
  return new;
end $function$;
drop trigger if exists series_acct_guard on public.debenture_series;
create trigger series_acct_guard before insert or update of integralization_event_id, valuation_event_id, valuation_freq on public.debenture_series
  for each row execute function public._trg_series_acct_guard();

create or replace function public._trg_event_lines_apropriacao()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.account_id is null and exists (select 1 from public.acct_events ev where ev.id = new.event_id and ev.kind = 'apropriacao') then raise exception 'event_no_bank'; end if;
  return new;
end $function$;
drop trigger if exists event_lines_apropriacao on public.acct_event_lines;
create trigger event_lines_apropriacao before insert or update on public.acct_event_lines for each row execute function public._trg_event_lines_apropriacao();

-- 4) _acct_post: versão com evento da série ---------------------------------------------------------------------------------------------------
create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb, p_event uuid, p_bank uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_sig text; e public.acct_entries; l jsonb; v_id uuid; v_sum numeric := 0; v_lines jsonb := p_lines; v_key text; v_ev uuid := p_event; v_base numeric; v_pay public.fund_payments; v_pref text := split_part(p_source, ':', 1);
begin
  v_key := case v_pref when 'sub' then 'integralizacao' when 'comsub' then 'comissao_integralizacao' when 'comop' then 'comissao_operacao' when 'escr' then 'escrituracao'
                       when 'val' then 'valorizacao' when 'red' then 'resgate' when 'op' then 'operacao' else null end;
  if v_pref = 'pay' then
    select * into v_pay from public.fund_payments where id = nullif(split_part(p_source, ':', 2), '')::uuid;
    if found then
      if v_pay.kind <> 'avulso' and v_pay.event_id is not null then v_ev := v_pay.event_id;  -- evento escolhido no pagamento
      elsif not (v_pay.kind = 'avulso' and v_pay.event_id is not null) then v_key := 'pg_' || v_pay.kind; end if;
    end if;
  end if;
  if v_ev is null and v_key is not null then
    select r.event_id into v_ev from public.acct_rules r join public.acct_events ev on ev.id = r.event_id and ev.active where r.funder_id = p_funder and r.scope = 'lottus' and r.tx_type = v_key;
  end if;
  -- evento da série (p_event) vale para valor negativo também (desvalorização: mesmas linhas com débito e crédito invertidos)
  if v_ev is not null and (p_event is not null or v_key is distinct from 'valorizacao' or (p_lines->0->>'s')::numeric > 0) then
    select coalesce(sum(greatest((x->>'s')::numeric, 0)), 0) into v_base from jsonb_array_elements(p_lines) x;
    if v_base > 0 then
      v_lines := public._acct_event_jsonb(p_funder, v_ev, v_base, case when v_pref = 'pay' then v_pay.account_id when p_event is not null then p_bank else null end);
      if p_event is not null and v_pref = 'val' and (p_lines->0->>'s')::numeric < 0 then
        select jsonb_agg(jsonb_build_object('a', x.v->>'a', 's', -((x.v->>'s')::numeric)) order by x.n) into v_lines from jsonb_array_elements(v_lines) with ordinality x(v, n);
      end if;
    end if;
  end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig from (select x->>'a' a, to_char(round((x->>'s')::numeric, 2), 'FM999999999990.00') s from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0) q;
  if v_sig is null then return; end if;
  select * into e from public.acct_entries where funder_id = p_funder and source = p_source;
  if found then
    if e.entry_date = p_date and e.sig = v_sig and e.history = p_hist then
      update public.acct_entries set event_id = coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end) where id = e.id and event_id is distinct from coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end);
      return;
    end if;
    delete from public.acct_entries where id = e.id;
  end if;
  for l in select * from jsonb_array_elements(v_lines) loop v_sum := v_sum + round((l->>'s')::numeric, 2); end loop;
  if abs(v_sum) > 0.005 then raise exception 'unbalanced %', p_source; end if;
  insert into public.acct_entries (funder_id, entry_date, history, source, sig, event_id) values (p_funder, p_date, p_hist, p_source, v_sig, coalesce(v_ev, case when v_pref = 'pay' then v_pay.event_id end)) returning id into v_id;
  insert into public.acct_lines (entry_id, account_id, debit, credit)
  select v_id, (x->>'a')::uuid, greatest(round((x->>'s')::numeric, 2), 0), greatest(-round((x->>'s')::numeric, 2), 0) from jsonb_array_elements(v_lines) x where round((x->>'s')::numeric, 2) <> 0;
end $function$;

-- versão de 5 argumentos: atalho para a de 7 (os chamadores antigos continuam como estão)
create or replace function public._acct_post(p_funder uuid, p_date date, p_hist text, p_source text, p_lines jsonb)
 returns void language plpgsql security definer set search_path to ''
as $function$ begin perform public._acct_post(p_funder, p_date, p_hist, p_source, p_lines, null::uuid, null::uuid); end $function$;

-- 5) _acct_sync e funções de valorização --------------------------------------------------------------------------------------------
-- Valorização de debêntures (usa as temporárias _al e _valid do chamador). p_series nulo = todas as séries do fundo.
-- Só pontos fechados (<= hoje); diária: até ontem e no máximo 1.095 pontos (anteriores se acumulam no primeiro ponto) e nunca depois do vencimento.
create or replace function public._acct_post_val(p_funder uuid, p_series uuid, p_start date, p_today date, p_bank uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
 set jit to 'off'   -- o custo estimado alto da consulta dispara JIT (~1,2 s) sem ganho
 set work_mem to '64MB'   -- a diária tem ~150 mil linhas intermediárias: sem isso ordena/agrega em disco
as $function$
declare r record; v_rule boolean;
begin
  drop table if exists pg_temp._vp;
  create temp table _vp on commit drop as
  with lots as (select b.id, b.series_id, b.quantity q, b.unit_price up, b.amount, coalesce(b.pay_date, b.created_at::date) d from public.debenture_subscriptions b
                 where b.funder_id = p_funder and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) <= p_today and (p_series is null or b.series_id = p_series)),
  ser as (select s.id, case when s.kind = 'debenture' then s.valuation_freq else 'monthly' end fq, s.maturity,
                 (select ev.id from public.acct_events ev where ev.id = s.valuation_event_id and ev.active and ev.kind = 'apropriacao' and s.kind = 'debenture') vev
            from public.debenture_series s where s.id in (select l.series_id from lots l)),
  sched as materialized (select s.id sid, p.e from ser s,
                 lateral (select (select min(l.d) from lots l where l.series_id = s.id) mind, case when s.fq = 'daily' then least(p_today - 1, coalesce(s.maturity, p_today - 1)) else p_today end pto) w,
                 lateral public._series_points(s.id, s.fq, case when s.fq = 'daily' then greatest(w.mind, w.pto - 1094) else w.mind end, w.pto, s.maturity) p(e)),
  pts as (select l.*, sc.e from lots l join sched sc on sc.sid = l.series_id and sc.e >= l.d),
  acc as (select p.id, p.e, sum(al.qty) q, sum(al.val) v from pts p join pg_temp._al al on al.sub_id = p.id and al.red_date <= p.e group by p.id, p.e),
  cc as (select p.id, p.series_id, p.e, round(greatest(p.q - coalesce(a.q, 0), 0) * coalesce(public._lot_pu(p.series_id, p.d, p.up, p.e), p.up), 2) - p.amount + coalesce(a.v, 0) c
           from pts p left join acc a on a.id = p.id and a.e = p.e),
  -- mensal: variação de cada integralização (lag por integralização, idêntico ao de antes). Demais periodicidades não precisam do lag por integralização:
  -- só o acumulado por série e ponto (agregação por hash, sem ordenar as ~centenas de milhares de linhas de integralização x dia)
  ag as (select q.series_id sid, q.e, 'monthly'::text fq, sr.vev, sum(q.x) xs, sum(q.c) cs
           from (select cc.id, cc.series_id, cc.e, cc.c, cc.c - coalesce(lag(cc.c) over (partition by cc.id order by cc.e), 0) x from cc
                  where cc.series_id in (select id from ser where fq = 'monthly')) q
           join ser sr on sr.id = q.series_id
          group by q.series_id, q.e, sr.vev
         union all
         select cc.series_id, cc.e, sr.fq, sr.vev, null::numeric, sum(cc.c)
           from cc join ser sr on sr.id = cc.series_id and sr.fq <> 'monthly'
          group by cc.series_id, cc.e, sr.fq, sr.vev),
  sa as (select z.sid, a.deb, a.val from (select l.series_id sid, (array_agg(l.id order by l.id))[1] lot from lots l group by l.series_id) z cross join lateral public._acct_sub(p_funder, z.lot) a)
  -- mensal: soma das variações de cada integralização (idêntico ao de antes); demais: diferença do acumulado arredondado (a soma dos lançamentos fecha com o acumulado)
  select y.sid, y.e, y.fq, y.vev, round(y.x, 2) x, sa.deb, sa.val,
         'val:' || y.sid || ':' || case when y.fq = 'monthly' then to_char(y.e, 'YYYY-MM') else to_char(y.e, 'YYYY-MM-DD') end src,
         'Valorização de debêntures · ' || case when y.fq = 'monthly' then to_char(y.e, 'YYYY-MM') else to_char(y.e, 'DD/MM/YYYY') end hist
    from (select ag.sid, ag.e, ag.fq, ag.vev, case when ag.fq = 'monthly' then ag.xs else round(ag.cs, 2) - coalesce(lag(round(ag.cs, 2)) over (partition by ag.sid order by ag.e), 0) end x from ag) y
    join sa on sa.sid is not distinct from y.sid
   where round(y.x, 2) <> 0 and y.e >= p_start;
  insert into pg_temp._valid (src) select src from pg_temp._vp on conflict do nothing;
  -- já lançado e igual (sem evento e sem regra do fundo): não chama _acct_post de novo
  select exists (select 1 from public.acct_rules rr join public.acct_events ev on ev.id = rr.event_id and ev.active where rr.funder_id = p_funder and rr.scope = 'lottus' and rr.tx_type = 'valorizacao') into v_rule;
  if not v_rule then
    create index on pg_temp._vp (src); analyze pg_temp._vp;
    delete from pg_temp._vp v where v.vev is null and exists (select 1 from public.acct_entries e
     where e.funder_id = p_funder and e.source = v.src and e.entry_date = v.e and e.history = v.hist and e.event_id is null
       and e.sig = (select string_agg(q.a || ':' || q.s, ',' order by q.a, q.s) from (values (v.val::text, to_char(v.x, 'FM999999999990.00')), (v.deb::text, to_char(-v.x, 'FM999999999990.00'))) q(a, s)));
  end if;
  for r in select * from pg_temp._vp order by e, src loop
    perform public._acct_post(p_funder, r.e, r.hist, r.src, jsonb_build_array(jsonb_build_object('a', r.val, 's', r.x), jsonb_build_object('a', r.deb, 's', -r.x)), r.vev, p_bank);
  end loop;
end $function$;

-- Sincronização incremental de UMA série: integralizações (evento) e valorização, sem refazer o fundo inteiro. Remove só os val: antigos da série.
create or replace function public._acct_series_sync(p_funder uuid, p_series uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
 set jit to 'off'   -- o custo estimado alto da consulta dispara JIT (~1,2 s) sem ganho
as $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; x record; v_bankid uuid; a_bank uuid; n int := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('acct_sync:' || f::text, 0));
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  select id, public._acct_bank(f, id) into v_bankid, a_bank from public.funder_bank_accounts where funder_id = f order by created_at limit 1;
  a_bank := coalesce(a_bank, public._acct_key(f, 'banco_default'));
  drop table if exists pg_temp._al;
  create temp table _al on commit drop as select * from public._acct_alloc(f);
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;
  for r in select b.id, b.amount, coalesce(b.pay_date, b.created_at::date) d, i.legal_name,
                  (select ds.integralization_event_id from public.debenture_series ds join public.acct_events ev on ev.id = ds.integralization_event_id and ev.active and ev.kind = 'recebimento' and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) where ds.id = b.series_id and ds.kind = 'debenture') iev
             from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id
            where b.funder_id = f and b.series_id = p_series and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) >= v_start loop
    select s.deb into x from public._acct_sub(f, r.id) s;
    perform public._acct_post(f, r.d, 'Integralização de debêntures · ' || r.legal_name, 'sub:' || r.id, jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)), r.iev, v_bankid);
  end loop;
  perform public._acct_post_val(f, p_series, v_start, v_today, v_bankid);
  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source like 'val:' || p_series::text || ':%' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;

create or replace function public._acct_sync(p_funder uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare f uuid := p_funder; v_start date; v_today date := public._today_br(); r record; v_src text; n int := 0; x record; v_lines jsonb; v_sum numeric; v_bankid uuid;
  a_bank uuid; a_dc uuid; a_rend uuid; a_deb uuid; a_ir uuid; a_iof uuid; a_com uuid; a_forn uuid; a_resg uuid; d_com uuid; d_esc uuid; d_rend uuid; d_div uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('acct_sync:' || f::text, 0));   -- um sync por fundo por vez
  perform public._acct_seed(f); perform public._acct_seed_tipos(f);
  select coalesce(acct_start, treasury_since::date) into v_start from public.funders where id = f;
  a_bank := public._acct_key(f, 'banco_default'); a_dc := public._acct_key(f, 'dc_vencer'); a_rend := public._acct_key(f, 'rend_apropriar'); a_deb := public._acct_key(f, 'deb_pagar');
  a_ir := public._acct_key(f, 'ir_retido'); a_iof := public._acct_key(f, 'iof_retido'); a_com := public._acct_key(f, 'comissoes_pagar'); a_forn := public._acct_key(f, 'fornecedores'); a_resg := public._acct_key(f, 'resgates_pagar');
  d_com := public._acct_key(f, 'desp_comissao'); d_esc := public._acct_key(f, 'desp_escrit'); d_rend := public._acct_key(f, 'desp_rend_deb'); d_div := public._acct_key(f, 'desp_diversa');
  select id, public._acct_bank(f, id) into v_bankid, a_bank from public.funder_bank_accounts where funder_id = f order by created_at limit 1;
  a_bank := coalesce(a_bank, public._acct_key(f, 'banco_default'));

  drop table if exists pg_temp._al;
  create temp table _al on commit drop as select * from public._acct_alloc(f);
  drop table if exists pg_temp._valid;
  create temp table _valid (src text primary key) on commit drop;   -- fontes válidas (anti-join no fim, em vez de array)

  -- integralizações pagas: D Banco / C Debêntures da integralização; comissão do originador
  for r in select b.id, b.amount, b.commission_amount, coalesce(b.pay_date, b.created_at::date) d, i.legal_name,
                   (select ds.integralization_event_id from public.debenture_series ds join public.acct_events ev on ev.id = ds.integralization_event_id and ev.active and ev.kind = 'recebimento' and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) where ds.id = b.series_id and ds.kind = 'debenture') iev
              from public.debenture_subscriptions b join public.funder_parties i on i.id = b.investor_id
            where b.funder_id = f and b.status = 'paid' and coalesce(b.pay_date, b.created_at::date) >= v_start loop
    select s.deb into x from public._acct_sub(f, r.id) s;
    v_src := 'sub:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Integralização de debêntures · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)), r.iev, v_bankid);
    if coalesce(r.commission_amount, 0) > 0 then
      v_src := 'comsub:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Comissão de originação · integralização', v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
  end loop;

  -- valorização: periodicidade e evento de cada série (função própria; mensal sem evento = comportamento de antes)
  perform public._acct_post_val(f, null, v_start, v_today, v_bankid);

  -- resgates: baixa das integralizações (FIFO), tributos retidos e valor líquido a pagar ao investidor
  for r in select x2.id, x2.cost, x2.gain, x2.gross, x2.iof, x2.ir, x2.pay_date d, i.legal_name from public.debenture_redemptions x2 join public.funder_parties i on i.id = x2.investor_id
            where x2.funder_id = f and x2.status = 'paid' and x2.pay_date >= v_start loop
    v_src := 'red:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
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
    v_src := 'op:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    perform public._acct_post(f, r.d, 'Operação paga · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', public._acct_ikey(f, 'dc_vencer', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', r.gross_amount), jsonb_build_object('a', a_bank, 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument::text from public.operations o3 where o3.id = r.id)), 's', -(r.gross_amount - r.net_amount))));
  end loop;
  for r in select o.id, o.commission_amount, o.escrituracao_amount, coalesce(o.approved_at, o.created_at)::date d, c.legal_name, o.originator_id, o.escriturador_id
             from public.operations o join public.companies c on c.id = o.company_id
            where o.funder_id = f and o.status::text in ('approved','paid','settled') and coalesce(o.approved_at, o.created_at)::date >= v_start loop
    if coalesce(r.commission_amount, 0) > 0 and r.originator_id is not null then
      v_src := 'comop:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Comissão de originação · operação ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_com, 's', r.commission_amount), jsonb_build_object('a', a_com, 's', -r.commission_amount)));
    end if;
    if coalesce(r.escrituracao_amount, 0) > 0 and r.escriturador_id is not null then
      v_src := 'escr:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
      perform public._acct_post(f, r.d, 'Custo de escrituração · ' || r.legal_name, v_src, jsonb_build_array(jsonb_build_object('a', d_esc, 's', r.escrituracao_amount), jsonb_build_object('a', a_forn, 's', -r.escrituracao_amount)));
    end if;
  end loop;

  -- pagamentos da Tesouraria
  for r in select p.id, p.kind, p.amount, p.account_id, coalesce(p.paid_at, p.created_at)::date d, p.who, p.label, p.expense_account_id, p.direction, p.event_id from public.fund_payments p
            where p.funder_id = f and p.status = 'paid' and coalesce(p.paid_at, p.created_at)::date >= v_start loop
    v_src := 'pay:' || r.id; insert into pg_temp._valid (src) values (v_src) on conflict do nothing;
    if r.kind = 'avulso' and r.event_id is not null then
      perform public._acct_post(f, r.d, coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, ''), v_src, public._acct_event_jsonb(f, r.event_id, r.amount, r.account_id));
    else
      perform public._acct_post(f, r.d, case when r.kind = 'avulso' then coalesce(r.label, 'Movimentação') || ' · ' || coalesce(r.who, '') else 'Pagamento · ' || coalesce(r.who, r.kind) end, v_src, jsonb_build_array(
        jsonb_build_object('a', case r.kind when 'avulso' then coalesce(r.expense_account_id, case when r.direction = 'in' then public._acct_key(f, 'a_classificar') else d_div end) when 'resgate' then a_resg when 'escrituracao' then a_forn else a_com end, 's', case when r.direction = 'in' then -r.amount else r.amount end),
        jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', case when r.direction = 'in' then r.amount else -r.amount end)));
    end if;
  end loop;

  analyze pg_temp._valid;
  delete from public.acct_entries e where e.funder_id = f and e.source is not null and e.source !~ '^(bank|manual):' and not exists (select 1 from pg_temp._valid v where v.src = e.source);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n, 'since', v_start);
end $function$;


-- 6) RPCs ------------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.partner_series_acct_get(p_series uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner(); s public.debenture_series; v_start date; v_today date := public._today_br();
begin
  select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  v_start := coalesce(s.issue_date, s.created_at::date);
  return jsonb_build_object(
    'series_id', s.id, 'kind', s.kind, 'supported', s.kind = 'debenture',
    'valuation_freq', s.valuation_freq, 'integralization_event_id', s.integralization_event_id, 'valuation_event_id', s.valuation_event_id,
    'start', v_start, 'maturity', s.maturity, 'today', v_today,
    'integralization_events', coalesce((select jsonb_agg(jsonb_build_object('id', ev.id, 'name', ev.name, 'inactive', not ev.active) order by ev.name) from public.acct_events ev
        where ev.funder_id = m.funder_id and ev.kind = 'recebimento' and ((ev.active and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null)) or ev.id = s.integralization_event_id)), '[]'::jsonb),
    'valuation_events', coalesce((select jsonb_agg(jsonb_build_object('id', ev.id, 'name', ev.name, 'inactive', not ev.active) order by ev.name) from public.acct_events ev
        where ev.funder_id = m.funder_id and ev.kind = 'apropriacao' and ((ev.active and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id) and not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null)) or ev.id = s.valuation_event_id)), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(a.point_date order by a.point_date) from public.debenture_series_acct_points a where a.series_id = s.id), '[]'::jsonb),
    'options', (select jsonb_agg(jsonb_build_object('freq', o.f, 'enabled', public._period_fits(o.f, v_start, s.maturity),
        'reason', case when public._period_fits(o.f, v_start, s.maturity) then null
                       when o.f = 'maturity' then 'Informe o vencimento da série.'
                       else 'O prazo da série (emissão até o vencimento) é menor que ' || public._period_min_days(o.f) || case when public._period_min_days(o.f) = 1 then ' dia.' else ' dias.' end end) order by o.n)
        from unnest(array['daily', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'maturity', 'manual']) with ordinality o(f, n)));
end $function$;

create or replace function public.partner_series_acct_save(p_series uuid, p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner_admin(); s public.debenture_series; v_freq text; v_int uuid; v_val uuid; ev public.acct_events; v_synced boolean := true; v_res jsonb;
begin
  select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if s.kind <> 'debenture' then raise exception 'series_not_debenture'; end if;
  v_freq := case when p ? 'valuation_freq' then p->>'valuation_freq' else s.valuation_freq end;
  begin
    v_int := case when p ? 'integralization_event_id' then nullif(p->>'integralization_event_id', '')::uuid else s.integralization_event_id end;
    v_val := case when p ? 'valuation_event_id' then nullif(p->>'valuation_event_id', '')::uuid else s.valuation_event_id end;
  exception when invalid_text_representation then raise exception 'invalid_event';
  end;
  if v_freq is null or v_freq not in ('daily', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'maturity', 'manual') then raise exception 'invalid_freq'; end if;
  -- o prazo só é conferido quando a periodicidade MUDA (quem só troca o evento não é bloqueado por prazo editado depois)
  if v_freq is distinct from s.valuation_freq then
    if v_freq = 'maturity' and s.maturity is null then raise exception 'maturity_required'; end if;
    if not public._period_fits(v_freq, coalesce(s.issue_date, s.created_at::date), s.maturity) then raise exception 'freq_out_of_term'; end if;
  end if;
  if v_int is not null then
    select * into ev from public.acct_events where id = v_int and funder_id = m.funder_id;
    if not found or (not ev.active and v_int is distinct from s.integralization_event_id) then raise exception 'event_not_found'; end if;
    if ev.kind <> 'recebimento' then raise exception 'event_wrong_kind'; end if;
    if not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) then raise exception 'event_needs_bank'; end if;
  end if;
  if v_val is not null then
    select * into ev from public.acct_events where id = v_val and funder_id = m.funder_id;
    if not found or (not ev.active and v_val is distinct from s.valuation_event_id) then raise exception 'event_not_found'; end if;
    if ev.kind <> 'apropriacao' then raise exception 'event_wrong_kind'; end if;
    if exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) or not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id) then raise exception 'event_has_bank'; end if;
  end if;
  update public.debenture_series set integralization_event_id = v_int, valuation_event_id = v_val, valuation_freq = v_freq where id = s.id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'series_acct_saved',
    jsonb_build_object('series_id', s.id, 'valuation_freq', v_freq, 'integralization_event_id', v_int, 'valuation_event_id', v_val, 'before', jsonb_build_object('valuation_freq', s.valuation_freq, 'integralization_event_id', s.integralization_event_id, 'valuation_event_id', s.valuation_event_id)));
  begin v_res := public._acct_series_sync(m.funder_id, s.id);   -- derivada e incremental (só esta série); se falhar, é refeita ao abrir a Contabilidade
  exception when query_canceled then v_synced := false; raise warning 'series_acct sync cancelado por tempo (sqlstate %): %', sqlstate, sqlerrm;
            when others then v_synced := false; raise warning 'series_acct sync falhou (sqlstate %): %', sqlstate, sqlerrm; end;
  return jsonb_build_object('ok', true, 'synced', v_synced, 'removed', v_res->'removed', 'since', v_res->'since');
end $function$;

create or replace function public.partner_series_acct_point_add(p_series uuid, p_date date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner_admin(); s public.debenture_series; v_synced boolean := true; v_res jsonb;
begin
  select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if s.kind <> 'debenture' then raise exception 'series_not_debenture'; end if;
  if p_date is null or p_date < date '2000-01-01' then raise exception 'invalid_date'; end if;
  if p_date > public._today_br() then raise exception 'date_in_future'; end if;
  if (select count(*) from public.debenture_series_acct_points a where a.series_id = s.id) >= 500 then raise exception 'too_many_points'; end if;
  insert into public.debenture_series_acct_points (series_id, point_date, created_by) values (s.id, p_date, auth.uid()) on conflict (series_id, point_date) do nothing;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'series_acct_point_added', jsonb_build_object('series_id', s.id, 'date', p_date));
  begin v_res := public._acct_series_sync(m.funder_id, s.id);   -- derivada e incremental (só esta série); se falhar, é refeita ao abrir a Contabilidade
  exception when query_canceled then v_synced := false; raise warning 'series_acct sync cancelado por tempo (sqlstate %): %', sqlstate, sqlerrm;
            when others then v_synced := false; raise warning 'series_acct sync falhou (sqlstate %): %', sqlstate, sqlerrm; end;
  return jsonb_build_object('ok', true, 'synced', v_synced, 'removed', v_res->'removed', 'points', coalesce((select jsonb_agg(a.point_date order by a.point_date) from public.debenture_series_acct_points a where a.series_id = s.id), '[]'::jsonb));
end $function$;

create or replace function public.partner_series_acct_point_remove(p_series uuid, p_date date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner_admin(); s public.debenture_series; v_synced boolean := true; v_res jsonb;
begin
  select * into s from public.debenture_series where id = p_series and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  delete from public.debenture_series_acct_points where series_id = s.id and point_date = p_date;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'series_acct_point_removed', jsonb_build_object('series_id', s.id, 'date', p_date));
  begin v_res := public._acct_series_sync(m.funder_id, s.id);   -- derivada e incremental (só esta série); se falhar, é refeita ao abrir a Contabilidade
  exception when query_canceled then v_synced := false; raise warning 'series_acct sync cancelado por tempo (sqlstate %): %', sqlstate, sqlerrm;
            when others then v_synced := false; raise warning 'series_acct sync falhou (sqlstate %): %', sqlstate, sqlerrm; end;
  return jsonb_build_object('ok', true, 'synced', v_synced, 'removed', v_res->'removed', 'points', coalesce((select jsonb_agg(a.point_date order by a.point_date) from public.debenture_series_acct_points a where a.series_id = s.id), '[]'::jsonb));
end $function$;

-- resumo para a etiqueta da tabela de séries (partner_series_list não é alterada)
create or replace function public.partner_series_acct_list()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('series_id', s.id, 'valuation_freq', s.valuation_freq,
      'integralization_event', ei.name, 'valuation_event', ev.name)) from public.debenture_series s
      left join public.acct_events ei on ei.id = s.integralization_event_id left join public.acct_events ev on ev.id = s.valuation_event_id
     where s.funder_id = m.funder_id and s.kind = 'debenture'), '[]'::jsonb);
end $function$;

-- 6b) eventos contábeis: as três RPCs de produção (lidas em 07/12/2026, docs/agente/partners/ref-producao-eventos.md), IDÊNTICAS exceto:
--  event_save aceita kind 'apropriacao' (exige nenhuma linha Banco: event_no_bank; na edição o kind continua não sendo atualizado);
--  partner_acct_events: 'used' também conta uso por série; partner_acct_event_delete: pagamento = desativa (como hoje); série = recusa (event_in_use_by_series).
--  event_save: recusa retirar o Banco de recebimento usado por série (event_in_use_needs_bank) e desativar evento usado por série (event_in_use_by_series).
create or replace function public.partner_acct_event_save(p jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; n int := 0; nb int := 0; sd numeric := 0; sc numeric := 0; v_pct numeric; v_kind text;
begin
  if coalesce(trim(p->>'name'), '') = '' or p->>'kind' not in ('pagamento','recebimento','apropriacao') or jsonb_typeof(p->'lines') <> 'array' then raise exception 'invalid_input'; end if;
  for l in select * from jsonb_array_elements(p->'lines') loop
    n := n + 1; v_pct := coalesce(nullif(l->>'pct','')::numeric, 100);
    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 then raise exception 'invalid_input'; end if;
    if nullif(l->>'account_id','') is null then nb := nb + 1;
    elsif not exists (select 1 from public.acct_accounts where id = (l->>'account_id')::uuid and funder_id = m.funder_id and kind = 'analitica' and active) then raise exception 'invalid_account'; end if;
    if l->>'side' = 'D' then sd := sd + v_pct; else sc := sc + v_pct; end if;
  end loop;
  v_kind := case when v_id is null then p->>'kind' else (select e.kind from public.acct_events e where e.id = v_id and e.funder_id = m.funder_id) end;
  if v_kind is null then if v_id is null then raise exception 'invalid_input'; else raise exception 'not_found'; end if; end if;
  if v_kind = 'apropriacao' and nb > 0 then raise exception 'event_no_bank'; end if;
  if v_id is not null then
    if v_kind = 'recebimento' and nb = 0 and exists (select 1 from public.debenture_series s where s.integralization_event_id = v_id) then raise exception 'event_in_use_needs_bank'; end if;
    if coalesce((p->>'active')::boolean, true) is false and exists (select 1 from public.debenture_series s where s.integralization_event_id = v_id or s.valuation_event_id = v_id) then raise exception 'event_in_use_by_series'; end if;
  end if;
  if n < 2 or nb > 1 or abs(sd - sc) > 0.0001 or sd = 0 then raise exception 'unbalanced'; end if;
  if v_id is null then
    insert into public.acct_events (funder_id, name, kind) values (m.funder_id, trim(p->>'name'), p->>'kind') returning id into v_id;
  else
    update public.acct_events set name = trim(p->>'name'), account_id = null, active = coalesce((p->>'active')::boolean, active) where id = v_id and funder_id = m.funder_id;
    if not found then raise exception 'not_found'; end if;
    delete from public.acct_event_lines where event_id = v_id;
  end if;
  insert into public.acct_event_lines (event_id, account_id, side, pct, pos)
  select v_id, nullif(x.v->>'account_id','')::uuid, x.v->>'side', coalesce(nullif(x.v->>'pct','')::numeric, 100), x.i
  from jsonb_array_elements(p->'lines') with ordinality as x(v, i);
  return jsonb_build_object('id', v_id);
exception when unique_violation then raise exception 'duplicate_code';
end
$function$;

create or replace function public.partner_acct_events()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner();
begin
  perform public._acct_events_seed(m.funder_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'active', e.active,
      'used', exists (select 1 from public.fund_payments p where p.event_id = e.id) or exists (select 1 from public.debenture_series s where s.integralization_event_id = e.id or s.valuation_event_id = e.id),
      'has_bank', exists (select 1 from public.acct_event_lines l where l.event_id = e.id and l.account_id is null),
      'lines', (select jsonb_agg(jsonb_build_object('account_id', l.account_id, 'account', coalesce(a.code || ' · ' || a.name, 'Banco'), 'side', l.side, 'pct', l.pct) order by l.pos, l.id)
                from public.acct_event_lines l left join public.acct_accounts a on a.id = l.account_id where l.event_id = e.id)) order by e.kind, e.name)
    from public.acct_events e where e.funder_id = m.funder_id), '[]'::jsonb);
end
$function$;

create or replace function public.partner_acct_event_delete(p_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare m public.funder_members := public._partner_admin(); v_series boolean;
begin
  v_series := exists (select 1 from public.debenture_series s where s.funder_id = m.funder_id and (s.integralization_event_id = p_id or s.valuation_event_id = p_id));
  if v_series then raise exception 'event_in_use_by_series'; end if;   -- troque o evento da série antes
  if exists (select 1 from public.fund_payments where event_id = p_id) then
    update public.acct_events set active = false where id = p_id and funder_id = m.funder_id;   -- usado em pagamento: desativa (como em produção)
    return jsonb_build_object('ok', true, 'deactivated', true, 'in_use_by_series', false);
  end if;
  delete from public.acct_events where id = p_id and funder_id = m.funder_id;
  return jsonb_build_object('ok', true, 'deactivated', false, 'in_use_by_series', false);
end
$function$;
revoke execute on function public.partner_acct_event_save(jsonb), public.partner_acct_events(), public.partner_acct_event_delete(uuid) from public, anon;
grant execute on function public.partner_acct_event_save(jsonb), public.partner_acct_events(), public.partner_acct_event_delete(uuid) to authenticated;

-- 7) permissões ---------------------------------------------------------------------------------------------------------------------------------------
revoke execute on function public._period_min_days(text), public._period_fits(text, date, date), public._series_points(uuid, text, date, date, date),
  public._trg_series_acct_guard(), public._trg_event_lines_apropriacao(), public._acct_post(uuid, date, text, text, jsonb, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.partner_series_acct_get(uuid), public.partner_series_acct_save(uuid, jsonb), public.partner_series_acct_point_add(uuid, date),
  public.partner_series_acct_point_remove(uuid, date), public.partner_series_acct_list() from public, anon;
grant execute on function public.partner_series_acct_get(uuid), public.partner_series_acct_save(uuid, jsonb), public.partner_series_acct_point_add(uuid, date),
  public.partner_series_acct_point_remove(uuid, date), public.partner_series_acct_list() to authenticated;
-- _acct_post (5 argumentos) e _acct_sync mantêm o ACL que já têm (create or replace não o altera); conferir com \df+ antes de aplicar.
revoke execute on function public._acct_post_val(uuid, uuid, date, date, uuid), public._acct_series_sync(uuid, uuid) from public, anon, authenticated;   -- ajuste pós-aplicação (estavam abertas por padrão)
