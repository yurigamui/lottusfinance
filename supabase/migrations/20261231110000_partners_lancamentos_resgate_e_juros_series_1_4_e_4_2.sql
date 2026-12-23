-- Lançamentos contábeis de resgate e de pagamento de juros das séries 1ª Emissão - 4ª Série e 4ª Emissão - 2ª Série.
-- JÁ APLICADA no banco de produção (aplicação direta por SQL). Este arquivo registra o que foi feito.
-- 1) Para cada série: eventos "Resgate | <série>" (D conta do passivo da série / C Resgates a pagar) e
--    "Retenção de IR | <série>" (D conta do passivo da série / C IR retido a recolher), copiados dos eventos da 2ª Emissão,
--    e ligados em debenture_series.redemption_event_id / ir_event_id. A conta D é a conta C do evento de integralização da série.
-- 2) _acct_post: lançamentos 'jur:' (pagamento de juros) deixam de exigir regra 'juros' (as linhas já vêm completas) e passam a
--    usar a conta do passivo da série definida no evento de resgate (mesmo tratamento do 'red:').
do $$
declare f uuid; d text; n text; x record; ev_r uuid; ev_i uuid; acc uuid; tpl_r uuid; tpl_i uuid;
begin
  select e.funder_id, e.id into f, tpl_r from public.acct_events e where e.name = 'Resgate | 2ª Emissão - Série Única' limit 1;
  select e.id into tpl_i from public.acct_events e where e.funder_id = f and e.name = 'Retenção de IR | 2ª Emissão - Série Única';
  for x in select s.id sid, s.emission || ' Emissão - ' || case when s.series ~ '^[0-9]+$' then s.series || 'ª Série' else s.series end nm, s.integralization_event_id ii
             from public.debenture_series s where s.funder_id = f and s.redemption_event_id is null and (s.emission, s.series) in (('1ª', '4'), ('4ª', '2')) loop
    select el.account_id into acc from public.acct_event_lines el where el.event_id = x.ii and el.side = 'C' and el.account_id is not null order by el.pos limit 1;
    if acc is null then raise exception 'sem conta da série %', x.sid; end if;
    insert into public.acct_events select (jsonb_populate_record(null::public.acct_events, to_jsonb(e) || jsonb_build_object('id', gen_random_uuid(), 'name', 'Resgate | ' || x.nm))).* from public.acct_events e where e.id = tpl_r returning id into ev_r;
    insert into public.acct_event_lines (event_id, pos, side, account_id, pct, base) select ev_r, l.pos, l.side, case when l.side = 'D' then acc else l.account_id end, l.pct, l.base from public.acct_event_lines l where l.event_id = tpl_r;
    insert into public.acct_events select (jsonb_populate_record(null::public.acct_events, to_jsonb(e) || jsonb_build_object('id', gen_random_uuid(), 'name', 'Retenção de IR | ' || x.nm))).* from public.acct_events e where e.id = tpl_i returning id into ev_i;
    insert into public.acct_event_lines (event_id, pos, side, account_id, pct, base) select ev_i, l.pos, l.side, case when l.side = 'D' then acc else l.account_id end, l.pct, l.base from public.acct_event_lines l where l.event_id = tpl_i;
    update public.debenture_series set redemption_event_id = ev_r, ir_event_id = ev_i where id = x.sid;
  end loop;

  select pg_get_functiondef('public._acct_post(uuid,date,text,text,jsonb,uuid,uuid)'::regprocedure) into d;
  n := replace(d, $q$v_pref not in ('recj', 'recd') then$q$, $q$v_pref not in ('recj', 'recd', 'jur') then$q$);
  if n = d then raise exception 'patch 1 nao aplicou'; end if;
  d := n;
  n := replace(d, $q$  if v_pref = 'red' and v_ev is not null then -- red_conta_serie$q$, $q$  if v_pref = 'jur' and v_ev is null then
    select ds.redemption_event_id into v_ev from public.debenture_redemptions dr join public.debenture_series ds on ds.id = dr.series_id
      join public.acct_events ev on ev.id = ds.redemption_event_id and ev.active
     where dr.id = nullif(split_part(p_source, ':', 2), '')::uuid and ds.funder_id = p_funder;
  end if;
  if v_pref in ('red', 'jur') and v_ev is not null then -- red_conta_serie$q$);
  if n = d then raise exception 'patch 2 nao aplicou'; end if;
  d := n;
  n := replace(d, $q$  select string_agg(a || ':' || s, ',' order by a, s) into v_sig$q$, $q$  if v_pref = 'jur' then v_ev := null; end if;
  select string_agg(a || ':' || s, ',' order by a, s) into v_sig$q$);
  if n = d then raise exception 'patch 3 nao aplicou'; end if;
  execute n;
end $$;
