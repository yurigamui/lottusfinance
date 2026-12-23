-- Partners: evento contábil de resgate por série de debênture.
-- 1) debenture_series.redemption_event_id (evento de PAGAMENTO sem linha de banco: provisão do resgate).
-- 2) trava de banco valida o evento (tipo e funder).
-- 3) partner_series_acct_get/save passam a ler e gravar o evento (lista "redemption_events").
-- 4) _acct_post: lançamento "red:" usa o evento da série (se houver) como regra e mantém as linhas calculadas
--    (bruto, IR, IOF, líquido), em vez de reaplicar percentuais fixos.
-- Sem evento na série, vale a regra 'resgate' do fundo (comportamento anterior).
do $mig$
declare v_get text; v_save text; v_post text; n int;
begin
  alter table public.debenture_series add column if not exists redemption_event_id uuid references public.acct_events(id) on delete set null;
  create index if not exists debenture_series_red_event_idx on public.debenture_series (redemption_event_id) where redemption_event_id is not null;

  create or replace function public._trg_series_red_guard() returns trigger language plpgsql security definer set search_path to ''
  as $f$
  begin
    if new.redemption_event_id is not null then
      if new.kind is distinct from 'debenture' then raise exception 'series_not_debenture'; end if;
      if not exists (select 1 from public.acct_events ev where ev.id = new.redemption_event_id and ev.funder_id = new.funder_id and ev.kind = 'pagamento')
         or exists (select 1 from public.acct_event_lines li where li.event_id = new.redemption_event_id and li.account_id is null) then
        raise exception 'event_not_found';
      end if;
    end if;
    return new;
  end $f$;
  drop trigger if exists series_red_guard on public.debenture_series;
  create trigger series_red_guard before insert or update of redemption_event_id on public.debenture_series
    for each row execute function public._trg_series_red_guard();

  -- partner_series_acct_get
  select pg_get_functiondef('public.partner_series_acct_get(uuid)'::regprocedure) into v_get;
  if v_get like '%redemption_event_id%' then raise exception 'pre_check: get já alterado'; end if;
  if position($$'valuation_event_id', s.valuation_event_id,$$ in v_get) = 0 or position($$'points', coalesce($$ in v_get) = 0 then raise exception 'pre_check: padrão do get não encontrado'; end if;
  v_get := replace(v_get, $$'valuation_event_id', s.valuation_event_id,$$, $$'valuation_event_id', s.valuation_event_id, 'redemption_event_id', s.redemption_event_id,$$);
  v_get := replace(v_get, $$'points', coalesce($$, $$'redemption_events', coalesce((select jsonb_agg(jsonb_build_object('id', ev.id, 'name', ev.name, 'inactive', not ev.active) order by ev.name) from public.acct_events ev
        where ev.funder_id = m.funder_id and ev.kind = 'pagamento' and ((ev.active and exists (select 1 from public.acct_event_lines li where li.event_id = ev.id) and not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null)) or ev.id = s.redemption_event_id)), '[]'::jsonb),
    'points', coalesce($$);
  execute v_get;

  -- partner_series_acct_save
  select pg_get_functiondef('public.partner_series_acct_save(uuid,jsonb)'::regprocedure) into v_save;
  if v_save like '%redemption_event_id%' then raise exception 'pre_check: save já alterado'; end if;
  foreach n in array array[position($$v_val uuid;$$ in v_save), position($$v_val := case when p ? 'valuation_event_id'$$ in v_save), position($$v_ops := case when p ? 'valuation_by_ops'$$ in v_save), position($$valuation_freq = v_freq, valuation_by_ops = v_ops where id = s.id;$$ in v_save)] loop
    if n = 0 then raise exception 'pre_check: padrão do save não encontrado'; end if;
  end loop;
  v_save := replace(v_save, $$v_val uuid;$$, $$v_val uuid; v_red uuid;$$);
  v_save := replace(v_save, $$v_val := case when p ? 'valuation_event_id'$$, $$v_red := case when p ? 'redemption_event_id' then nullif(p->>'redemption_event_id', '')::uuid else s.redemption_event_id end;
    v_val := case when p ? 'valuation_event_id'$$);
  v_save := replace(v_save, $$v_ops := case when p ? 'valuation_by_ops'$$, $$if v_red is not null then
    select * into ev from public.acct_events where id = v_red and funder_id = m.funder_id;
    if not found or (not ev.active and v_red is distinct from s.redemption_event_id) then raise exception 'event_not_found'; end if;
    if ev.kind <> 'pagamento' then raise exception 'event_wrong_kind'; end if;
    if exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) or not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id) then raise exception 'event_has_bank'; end if;
  end if;
  v_ops := case when p ? 'valuation_by_ops'$$);
  v_save := replace(v_save, $$valuation_freq = v_freq, valuation_by_ops = v_ops where id = s.id;$$, $$valuation_freq = v_freq, valuation_by_ops = v_ops, redemption_event_id = v_red where id = s.id;$$);
  execute v_save;

  -- _acct_post (7 args)
  select pg_get_functiondef(p.oid) into v_post from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_acct_post' and p.pronargs = 7;
  if v_post like '%redemption_event_id%' then raise exception 'pre_check: _acct_post já alterado'; end if;
  if position($$if v_ev is null and v_key is not null then$$ in v_post) = 0 or position($$elsif v_ev is not null and (p_event is not null or$$ in v_post) = 0 then raise exception 'pre_check: padrão do _acct_post não encontrado'; end if;
  v_post := replace(v_post, $$if v_ev is null and v_key is not null then$$, $$if v_ev is null and v_pref = 'red' then
    select ds.redemption_event_id into v_ev from public.debenture_redemptions dr join public.debenture_series ds on ds.id = dr.series_id
      join public.acct_events ev on ev.id = ds.redemption_event_id and ev.active
     where dr.id = nullif(split_part(p_source, ':', 2), '')::uuid and ds.funder_id = p_funder;
  end if;
  if v_ev is null and v_key is not null then$$);
  v_post := replace(v_post, $$elsif v_ev is not null and (p_event is not null or$$, $$elsif v_ev is not null and v_pref <> 'red' and (p_event is not null or$$);
  execute v_post;
end $mig$;
