-- Partners: o resgate de debêntures passa a lançar a baixa do principal na mesma conta em que a
-- integralização e a valorização da série lançam (a do evento da série), em vez da conta de sistema
-- "Debêntures · Nª Emissão · Série" (serdeb) e da despesa de valorização de sistema (serval).
-- Só atua quando a série tem evento de resgate; a sincronização contábil regenera os lançamentos.
do $m$
declare d text; k text := E'  select string_agg(a || '':'' || s, '','' order by a, s) into v_sig from (select x->>''a'' a';
  novo text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = '_acct_post' and p.pronargs = 7;
  if position('red_conta_serie' in d) > 0 then return; end if;
  if position(k in d) = 0 then raise exception 'ancora_nao_encontrada'; end if;
  novo := E'  if v_pref = ''red'' and v_ev is not null then -- red_conta_serie\n'
    || E'    select jsonb_agg(jsonb_build_object(''a'', coalesce(m.na::text, t.x->>''a''), ''s'', (t.x->>''s'')::numeric) order by t.n) into v_lines\n'
    || E'      from jsonb_array_elements(v_lines) with ordinality t(x, n)\n'
    || E'      left join lateral (select case\n'
    || E'          when acc.system_key like ''serdeb:%'' then (select el.account_id from public.acct_event_lines el where el.event_id = v_ev and el.side = ''D'' and el.account_id is not null order by el.pos limit 1)\n'
    || E'          when acc.system_key like ''serval:%'' then (select el.account_id from public.acct_event_lines el join public.debenture_series ds2 on ds2.valuation_event_id = el.event_id\n'
    || E'              where ds2.id = (select dr.series_id from public.debenture_redemptions dr where dr.id = nullif(split_part(p_source, '':'', 2), '''')::uuid) and el.side = ''D'' and el.account_id is not null order by el.pos limit 1) end na\n'
    || E'        from public.acct_accounts acc where acc.id = (t.x->>''a'')::uuid) m on true;\n'
    || E'  end if;\n';
  d := replace(d, k, novo || k);
  execute d;
end $m$;
