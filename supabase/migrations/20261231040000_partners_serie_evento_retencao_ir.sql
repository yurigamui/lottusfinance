-- Partners: evento contábil de retenção de IR por série de debênture.
-- No resgate, o IR retido credita a conta do evento (ex.: IR a recolher) e debita a conta da debênture da série.
-- 1) debenture_series.ir_event_id (evento de PAGAMENTO sem linha de banco), validado por trava.
-- 2) partner_series_acct_get/save leem e gravam o campo.
-- 3) _acct_post: no lançamento "red:", a linha do IR usa a conta creditada do evento da série (se houver).
-- Sem evento na série, vale a conta de sistema de IR retido (comportamento anterior).
do $mig$
declare v_get text; v_save text; v_post text; n int;
begin
  alter table public.debenture_series add column if not exists ir_event_id uuid references public.acct_events(id) on delete set null;
  create index if not exists debenture_series_ir_event_idx on public.debenture_series (ir_event_id) where ir_event_id is not null;

  create or replace function public._trg_series_red_guard() returns trigger language plpgsql security definer set search_path to ''
  as $f$
  declare v uuid;
  begin
    foreach v in array array[new.redemption_event_id, new.ir_event_id] loop
      if v is not null then
        if new.kind is distinct from 'debenture' then raise exception 'series_not_debenture'; end if;
        if not exists (select 1 from public.acct_events ev where ev.id = v and ev.funder_id = new.funder_id and ev.kind = 'pagamento')
           or exists (select 1 from public.acct_event_lines li where li.event_id = v and li.account_id is null) then
          raise exception 'event_not_found';
        end if;
      end if;
    end loop;
    return new;
  end $f$;
  drop trigger if exists series_red_guard on public.debenture_series;
  create trigger series_red_guard before insert or update of redemption_event_id, ir_event_id on public.debenture_series
    for each row execute function public._trg_series_red_guard();

  select pg_get_functiondef('public.partner_series_acct_get(uuid)'::regprocedure) into v_get;
  if v_get like '%ir_event_id%' then raise exception 'pre_check: get já alterado'; end if;
  if position($$'redemption_event_id', s.redemption_event_id,$$ in v_get) = 0 then raise exception 'pre_check: padrão do get não encontrado'; end if;
  v_get := replace(v_get, $$'redemption_event_id', s.redemption_event_id,$$, $$'redemption_event_id', s.redemption_event_id, 'ir_event_id', s.ir_event_id,$$);
  execute v_get;

  select pg_get_functiondef('public.partner_series_acct_save(uuid,jsonb)'::regprocedure) into v_save;
  if v_save like '%ir_event_id%' then raise exception 'pre_check: save já alterado'; end if;
  foreach n in array array[position($$v_red uuid;$$ in v_save), position($$v_red := case when p ? 'redemption_event_id'$$ in v_save), position($$v_ops := case when p ? 'valuation_by_ops'$$ in v_save), position($$redemption_event_id = v_red where id = s.id;$$ in v_save)] loop
    if n = 0 then raise exception 'pre_check: padrão do save não encontrado'; end if;
  end loop;
  v_save := replace(v_save, $$v_red uuid;$$, $$v_red uuid; v_ir uuid;$$);
  v_save := replace(v_save, $$v_red := case when p ? 'redemption_event_id'$$, $$v_ir := case when p ? 'ir_event_id' then nullif(p->>'ir_event_id', '')::uuid else s.ir_event_id end;
    v_red := case when p ? 'redemption_event_id'$$);
  v_save := replace(v_save, $$v_ops := case when p ? 'valuation_by_ops'$$, $$if v_ir is not null then
    select * into ev from public.acct_events where id = v_ir and funder_id = m.funder_id;
    if not found or (not ev.active and v_ir is distinct from s.ir_event_id) then raise exception 'event_not_found'; end if;
    if ev.kind <> 'pagamento' then raise exception 'event_wrong_kind'; end if;
    if exists (select 1 from public.acct_event_lines li where li.event_id = ev.id and li.account_id is null) or not exists (select 1 from public.acct_event_lines li where li.event_id = ev.id) then raise exception 'event_has_bank'; end if;
  end if;
  v_ops := case when p ? 'valuation_by_ops'$$);
  v_save := replace(v_save, $$redemption_event_id = v_red where id = s.id;$$, $$redemption_event_id = v_red, ir_event_id = v_ir where id = s.id;$$);
  execute v_save;

  select pg_get_functiondef(p.oid) into v_post from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_acct_post' and p.pronargs = 7;
  if v_post like '%ir_event_id%' then raise exception 'pre_check: _acct_post já alterado'; end if;
  if position($$v_pref text := split_part(p_source, ':', 1);$$ in v_post) = 0 or position($$  select string_agg(a || ':' || s, ',' order by a, s) into v_sig$$ in v_post) = 0 then raise exception 'pre_check: padrão do _acct_post não encontrado'; end if;
  v_post := replace(v_post, $$v_pref text := split_part(p_source, ':', 1);$$, $$v_pref text := split_part(p_source, ':', 1); v_iracc uuid;$$);
  v_post := replace(v_post, $$  select string_agg(a || ':' || s, ',' order by a, s) into v_sig$$, $$  if v_pref = 'red' then -- red_ir_serie
    select el.account_id into v_iracc from public.debenture_redemptions dr join public.debenture_series ds on ds.id = dr.series_id
      join public.acct_event_lines el on el.event_id = ds.ir_event_id and el.side = 'C' and el.account_id is not null
     where dr.id = nullif(split_part(p_source, ':', 2), '')::uuid and ds.funder_id = p_funder order by el.pos limit 1;
    if v_iracc is not null then
      select jsonb_agg(jsonb_build_object('a', case when acc.system_key = 'ir_retido' then v_iracc::text else t.x->>'a' end, 's', (t.x->>'s')::numeric) order by t.n) into v_lines
        from jsonb_array_elements(v_lines) with ordinality t(x, n) join public.acct_accounts acc on acc.id = (t.x->>'a')::uuid;
    end if;
  end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig$$);
  execute v_post;
end $mig$;
