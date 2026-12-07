# Referência de produção (lida em 07/12/2026): eventos contábeis (corpos reais)
Todas SECURITY DEFINER, `set search_path to ''`.

## partner_acct_event_save(p jsonb) returns jsonb
```sql
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; n int := 0; nb int := 0; sd numeric := 0; sc numeric := 0; v_pct numeric;
begin
  if coalesce(trim(p->>'name'), '') = '' or p->>'kind' not in ('pagamento','recebimento') or jsonb_typeof(p->'lines') <> 'array' then raise exception 'invalid_input'; end if;
  for l in select * from jsonb_array_elements(p->'lines') loop
    n := n + 1; v_pct := coalesce(nullif(l->>'pct','')::numeric, 100);
    if l->>'side' not in ('D','C') or v_pct <= 0 or v_pct > 100 then raise exception 'invalid_input'; end if;
    if nullif(l->>'account_id','') is null then nb := nb + 1;
    elsif not exists (select 1 from public.acct_accounts where id = (l->>'account_id')::uuid and funder_id = m.funder_id and kind = 'analitica' and active) then raise exception 'invalid_account'; end if;
    if l->>'side' = 'D' then sd := sd + v_pct; else sc := sc + v_pct; end if;
  end loop;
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
```
(Observação: na edição o `kind` do evento NÃO é atualizado.)

## partner_acct_events() returns jsonb
```sql
declare m public.funder_members := public._partner();
begin
  perform public._acct_events_seed(m.funder_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'kind', e.kind, 'active', e.active,
      'used', exists (select 1 from public.fund_payments p where p.event_id = e.id),
      'has_bank', exists (select 1 from public.acct_event_lines l where l.event_id = e.id and l.account_id is null),
      'lines', (select jsonb_agg(jsonb_build_object('account_id', l.account_id, 'account', coalesce(a.code || ' · ' || a.name, 'Banco'), 'side', l.side, 'pct', l.pct) order by l.pos, l.id)
                from public.acct_event_lines l left join public.acct_accounts a on a.id = l.account_id where l.event_id = e.id)) order by e.kind, e.name)
    from public.acct_events e where e.funder_id = m.funder_id), '[]'::jsonb);
end
```

## partner_acct_event_delete(p_id uuid) returns jsonb
```sql
declare m public.funder_members := public._partner_admin();
begin
  if exists (select 1 from public.fund_payments where event_id = p_id) then
    update public.acct_events set active = false where id = p_id and funder_id = m.funder_id;
  else
    delete from public.acct_events where id = p_id and funder_id = m.funder_id;
  end if;
  return jsonb_build_object('ok', true);
end
```

## _acct_event_jsonb(p_funder, p_event, p_amount, p_bank) returns jsonb
Linhas por `pos,id`: `s = (D? 1 : -1) * round(amount * pct / 100, 2)`, resíduo na última linha; conta = `coalesce(account_id, _acct_bank(funder, p_bank))`.
