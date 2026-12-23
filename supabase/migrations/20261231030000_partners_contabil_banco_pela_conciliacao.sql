-- Contabilidade: integralização, operação e tranche passam a lançar no banco da linha do extrato
-- em que foram conciliadas (antes: sempre na primeira conta cadastrada, e tranche pela conta gravada).
create or replace function public._acct_ref_bank(p_funder uuid, p_kind text, p_ref uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select b.bank_account_id from public.bank_recon_batches b
      where b.funder_id = p_funder and b.items @> jsonb_build_array(jsonb_build_object('kind', p_kind, 'ref', p_ref)) limit 1),
    (select l.bank_account_id from public.bank_statement_lines l
      where l.funder_id = p_funder and l.match_kind = p_kind and l.match_ref = p_ref limit 1));
$$;
revoke all on function public._acct_ref_bank(uuid, text, uuid) from public, anon, authenticated;

do $$
declare d text; n text; c int;
begin
  select pg_get_functiondef('public._acct_sync(uuid)'::regprocedure) into d;
  if position('_acct_ref_bank' in d) > 0 then return; end if;
  n := d;
  -- integralização
  n := replace(n, $a$jsonb_build_array(jsonb_build_object('a', a_bank, 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)), r.iev, v_bankid);$a$,
    $b$jsonb_build_array(jsonb_build_object('a', coalesce(public._acct_bank(f, public._acct_ref_bank(f, 'integralizacao', r.id)), a_bank), 's', r.amount), jsonb_build_object('a', x.deb, 's', -r.amount)), r.iev, coalesce(public._acct_ref_bank(f, 'integralizacao', r.id), v_bankid));$b$);
  -- operação paga sem tranche
  n := replace(n, $a$jsonb_build_object('a', a_bank, 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument$a$,
    $b$jsonb_build_object('a', coalesce(public._acct_bank(f, public._acct_ref_bank(f, 'operacao', r.id)), a_bank), 's', -r.net_amount), jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', (select o3.instrument$b$);
  -- tranche
  n := replace(n, $a$jsonb_build_object('a', public._acct_bank(f, r.account_id), 's', -r.amount),
        jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', 0)));
    end;$a$,
    $b$jsonb_build_object('a', public._acct_bank(f, coalesce(public._acct_ref_bank(f, 'tranche', r.id), r.account_id)), 's', -r.amount),
        jsonb_build_object('a', public._acct_ikey(f, 'rend_apropriar', r.ins), 's', 0)));
    end;$b$);
  c := (length(n) - length(replace(n, '_acct_ref_bank', ''))) / length('_acct_ref_bank');
  if c <> 4 then raise exception 'patch incompleto (% de 4)', c; end if;
  execute n;
end $$;
