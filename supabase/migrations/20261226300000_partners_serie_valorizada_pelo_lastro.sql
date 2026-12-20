-- Série de debênture valorizada pelo rendimento das operações lastro (opção por série, desligada por padrão).
-- O P.U. (e, por consequência, a despesa de valorização e o valor do investidor) passa a seguir o índice abaixo.
-- Índice = encadeamento mensal (e até a data consultada) de: juros acumulados das operações da série no período /
--   (valor líquido emprestado, ponderado pelos dias do período, + juros acumulados até o início do período).
-- Juros acumulados por parcela = mesma fórmula dos juros efetivos (taxa mensal da operação, 30 dias, limitado ao desconto).
-- Fluxo futuro não entra (os juros dele só existem no recebimento). Recebimentos de principal não reduzem a base (v1).
alter table public.debenture_series add column if not exists valuation_by_ops boolean not null default false;

create or replace function public._series_ops_cum(p_series uuid, p_date date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(round(sum(case when p_date >= ds + oi.days then oi.discount
              else least(oi.discount, greatest(0, (oi.amount - oi.discount) * (power(1 + coalesce(o.monthly_rate, 0), (p_date - ds)::numeric / 30.0) - 1))) end), 2), 0)
    from (select o.*, coalesce(o.start_date, o.paid_at::date, o.approved_at::date, o.created_at::date) ds from public.operations o) o
    join public.operation_items oi on oi.operation_id = o.id
   where o.series_id = p_series and o.status::text in ('paid','settled') and o.instrument::text <> 'fluxo_futuro'
     and oi.days > 0 and oi.discount > 0 and o.ds < p_date;
$$;
revoke all on function public._series_ops_cum(uuid, date) from public, anon, authenticated;

create or replace function public._series_ops_index(p_series uuid, p_date date) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare v_first date; t0 date; t1 date; v_idx numeric := 1; v_base numeric; v_c0 numeric := 0; v_c1 numeric; v_days int;
begin
  select min(coalesce(o.start_date, o.paid_at::date, o.approved_at::date, o.created_at::date)) into v_first
    from public.operations o where o.series_id = p_series and o.status::text in ('paid','settled') and o.instrument::text <> 'fluxo_futuro';
  if v_first is null or p_date <= v_first then return 1; end if;
  t0 := v_first;
  while t0 < p_date loop
    t1 := least(p_date, (date_trunc('month', t0::timestamp) + interval '1 month - 1 day')::date);
    if t1 <= t0 then t1 := least(p_date, t0 + 1); end if;
    v_days := t1 - t0;
    v_c1 := public._series_ops_cum(p_series, t1);
    select coalesce(sum(o.net_amount * greatest(0, least(1, (t1 - ds)::numeric / v_days))), 0) into v_base
      from (select o.*, coalesce(o.start_date, o.paid_at::date, o.approved_at::date, o.created_at::date) ds from public.operations o) o
     where o.series_id = p_series and o.status::text in ('paid','settled') and o.instrument::text <> 'fluxo_futuro' and o.ds < t1;
    v_base := v_base + v_c0;
    if v_base > 0 and v_c1 > v_c0 then v_idx := round(v_idx * (1 + (v_c1 - v_c0) / v_base), 12); end if;
    v_c0 := v_c1; t0 := t1;
  end loop;
  return v_idx;
end $$;
revoke all on function public._series_ops_index(uuid, date) from public, anon, authenticated;

create or replace function public._series_pu(p_series uuid, p_date date) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when s.pu_updates then coalesce((select v.unit_price from public.debenture_valuations v where v.series_id = s.id and v.on_date <= p_date order by v.on_date desc limit 1),
            case when s.valuation_by_ops then round(s.unit_price * public._series_ops_index(s.id, p_date), 8)
                 when s.indexer in ('cdi', 'cdi_plus', 'ipca', 'ipca_plus', 'pre') and p_date > public._series_start(s.id)
                 then round(s.unit_price * public._series_factor(s, public._series_start(s.id), p_date), 8) end,
            s.unit_price) else s.unit_price end
  from public.debenture_series s where s.id = p_series;
$$;

do $$
declare d text; acl_a text; acl_b text; i int; n int; fn text; sig text[] := array['public.partner_series_acct_get(uuid)','public.partner_series_acct_save(uuid,jsonb)','public.partner_series_list()'];
  pairs text[][];
begin
  foreach fn in array sig loop
    d := pg_get_functiondef(fn::regprocedure);
    select proacl::text into acl_a from pg_proc where oid = fn::regprocedure;
    if fn like '%acct_get%' then pairs := array[['''valuation_freq'', s.valuation_freq, ''integralization_event_id''', '''valuation_by_ops'', s.valuation_by_ops, ''indexer'', s.indexer, ''ops_count'', (select count(*) from public.operations o where o.series_id = s.id), ''valuation_freq'', s.valuation_freq, ''integralization_event_id''']];
    elsif fn like '%acct_save%' then pairs := array[
      ['v_synced boolean := true;', 'v_synced boolean := true; v_ops boolean;'],
      ['update public.debenture_series set integralization_event_id = v_int, valuation_event_id = v_val, valuation_freq = v_freq where id = s.id;',
       'v_ops := case when p ? ''valuation_by_ops'' then coalesce((p->>''valuation_by_ops'')::boolean, false) else s.valuation_by_ops end; if v_ops and s.indexer = ''period'' then raise exception ''ops_indexer_period''; end if; update public.debenture_series set integralization_event_id = v_int, valuation_event_id = v_val, valuation_freq = v_freq, valuation_by_ops = v_ops where id = s.id; if v_ops is distinct from s.valuation_by_ops then insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, ''series_valuation_by_ops'', jsonb_build_object(''series_id'', s.id, ''valuation_by_ops'', v_ops, ''before'', s.valuation_by_ops)); perform public._series_autovalue(s.id, true); end if;']];
    else pairs := array[['''pu_updates'', s.pu_updates,', '''pu_updates'', s.pu_updates, ''valuation_by_ops'', s.valuation_by_ops,']];
    end if;
    for i in 1 .. array_length(pairs, 1) loop
      n := (length(d) - length(replace(d, pairs[i][1], ''))) / length(pairs[i][1]);
      if n <> 1 then raise exception 'ancora % de % ocorre % vezes', i, fn, n; end if;
      d := replace(d, pairs[i][1], pairs[i][2]);
    end loop;
    execute d;
    select proacl::text into acl_b from pg_proc where oid = fn::regprocedure;
    if acl_a is distinct from acl_b then raise exception 'ACL mudou em %', fn; end if;
  end loop;
end $$;

-- Preenchimento diário do P.U. (rotina "Automático") também para séries valorizadas pelo lastro.
do $$
declare d text; acl_a text; acl_b text; i int; n int; fn text; pairs text[][];
begin
  foreach fn in array array['public._series_fill(uuid,date,date)','public._series_autovalue(uuid,boolean)','public._series_autovalue_all()'] loop
    d := pg_get_functiondef(fn::regprocedure);
    select proacl::text into acl_a from pg_proc where oid = fn::regprocedure;
    if fn like '%_series_fill%' then pairs := array[
      ['if not found or s.indexer not in (''cdi'', ''cdi_plus'', ''ipca'', ''ipca_plus'', ''pre'') then return 0; end if;', 'if not found or (s.indexer not in (''cdi'', ''cdi_plus'', ''ipca'', ''ipca_plus'', ''pre'') and not s.valuation_by_ops) then return 0; end if;'],
      ['if s.indexer in (''cdi'', ''cdi_plus'') then v_end', 'if s.indexer in (''cdi'', ''cdi_plus'') and not s.valuation_by_ops then v_end'],
      ['round(s.unit_price * public._series_factor(s, v_start, d), 8), ''Automático · '' || s.indexer)', 'case when s.valuation_by_ops then round(s.unit_price * public._series_ops_index(p_series, d), 8) else round(s.unit_price * public._series_factor(s, v_start, d), 8) end, ''Automático · '' || case when s.valuation_by_ops then ''lastro'' else s.indexer end)']];
    elsif fn like '%autovalue(uuid%' then pairs := array[['s.indexer in (''manual'', ''period'') or s.status', '(s.indexer in (''manual'', ''period'') and not s.valuation_by_ops) or s.status']];
    else pairs := array[['indexer <> ''manual'' and pu_updates', '(indexer <> ''manual'' or valuation_by_ops) and pu_updates']];
    end if;
    for i in 1 .. array_length(pairs, 1) loop
      n := (length(d) - length(replace(d, pairs[i][1], ''))) / length(pairs[i][1]);
      if n <> 1 then raise exception 'ancora % de % ocorre % vezes', i, fn, n; end if;
      d := replace(d, pairs[i][1], pairs[i][2]);
    end loop;
    execute d;
    select proacl::text into acl_b from pg_proc where oid = fn::regprocedure;
    if acl_a is distinct from acl_b then raise exception 'ACL mudou em %', fn; end if;
  end loop;
end $$;
