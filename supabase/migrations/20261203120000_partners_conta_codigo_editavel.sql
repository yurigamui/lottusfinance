-- Plano de contas: o código da conta pode ser alterado a qualquer momento (inclusive contas de sistema e de banco).
-- Os lançamentos usam o id da conta, então renomear o código não afeta o histórico. Tipo (sintética/analítica) segue travado nas contas de sistema.
create or replace function public.partner_acct_account_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; v_code text := trim(p->>'code'); v_kind text := p->>'kind'; a public.acct_accounts;
begin
  if v_code !~ '^[0-9]+(\.[0-9]+)*$' or coalesce(trim(p->>'name'), '') = '' or v_kind not in ('sintetica','analitica') or coalesce(p->>'nature','') not in ('D','C') then raise exception 'invalid_input'; end if;
  if v_id is null then
    insert into public.acct_accounts (funder_id, code, name, kind, nature) values (m.funder_id, v_code, trim(p->>'name'), v_kind, p->>'nature') returning id into v_id;
  else
    select * into a from public.acct_accounts where id = v_id and funder_id = m.funder_id for update;
    if not found then raise exception 'not_found'; end if;
    if (a.system_key is not null or a.bank_account_id is not null) and a.kind <> v_kind then raise exception 'system_account'; end if;
    if v_kind = 'sintetica' and exists (select 1 from public.acct_lines where account_id = v_id) then raise exception 'has_entries'; end if;
    update public.acct_accounts set code = v_code, name = trim(p->>'name'), kind = v_kind, nature = p->>'nature', active = coalesce((p->>'active')::boolean, active) where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
exception when unique_violation then raise exception 'duplicate_code';
end $$;
revoke all on function public.partner_acct_account_save(jsonb) from public, anon;
grant execute on function public.partner_acct_account_save(jsonb) to authenticated;
