-- Partners · Tesouraria: (1) estornar tranche paga; (2) quando a última tranche é paga, a operação passa sozinha para "Ativo".
-- (2) usa partner_register_payment (cria as cobranças, registra o pagamento 'manual' e põe a operação em 'paid', como no pagamento único),
--     com a data da última tranche. Se a Trio estiver obrigatória, não completa sozinho (mesmo bloqueio do pagamento manual).
-- (1) partner_payment_reopen ganha o tipo 'tranche': se a operação já estava paga, desfaz o pagamento (partner_operation_undo_payment, que
--     recusa se houver recebimentos ou conciliação) e volta a tranche para "a pagar"; paid_at da operação passa a ser a da primeira tranche paga.
-- Patch por troca exata: aborta se a âncora não aparecer exatamente uma vez.
do $$
declare v_def text; v_new text;
begin
  -- partner_treasury_pay
  v_def := pg_get_functiondef('public.partner_treasury_pay(jsonb)'::regprocedure);
  if v_def like '%v_rem int;%' then raise notice 'treasury_pay já aplicado'; else
    if (length(v_def) - length(replace(v_def, 'v_ev uuid := nullif(p->>''event_id'','''')::uuid;', ''))) <> length('v_ev uuid := nullif(p->>''event_id'','''')::uuid;') then raise exception 'âncora 1 não é única'; end if;
    v_new := replace(v_def, 'v_ev uuid := nullif(p->>''event_id'','''')::uuid;', 'v_ev uuid := nullif(p->>''event_id'','''')::uuid; v_rem int;');
    if (length(v_new) - length(replace(v_new, 'return jsonb_build_object(''ok'', true, ''remaining'', (select count(*) from public.operation_tranches where operation_id = t.operation_id and status = ''pending''));', ''))) <> length('return jsonb_build_object(''ok'', true, ''remaining'', (select count(*) from public.operation_tranches where operation_id = t.operation_id and status = ''pending''));') then raise exception 'âncora 2 não é única'; end if;
    v_new := replace(v_new, 'return jsonb_build_object(''ok'', true, ''remaining'', (select count(*) from public.operation_tranches where operation_id = t.operation_id and status = ''pending''));',
      'v_rem := (select count(*) from public.operation_tranches where operation_id = t.operation_id and status = ''pending'');
    if v_rem = 0 and exists (select 1 from public.operations where id = t.operation_id and status::text = ''approved'') and not (public._trio_required() and public._funder_trio_ready(m.funder_id)) then
      perform public.partner_register_payment(t.operation_id, jsonb_build_object(''reference'', ''TRANCHES-'' || to_char(v_date, ''YYYYMMDD''), ''kind'', ''other'', ''other_account'', true, ''date'', to_char(v_date, ''YYYY-MM-DD'')));
    end if;
    return jsonb_build_object(''ok'', true, ''remaining'', v_rem);');
    execute v_new;
  end if;
  -- partner_payment_reopen
  v_def := pg_get_functiondef('public.partner_payment_reopen(text,uuid)'::regprocedure);
  if v_def like '%p_kind = ''tranche''%' then raise notice 'reopen já aplicado'; else
    if (length(v_def) - length(replace(v_def, 'v_id uuid;', ''))) <> length('v_id uuid;') then raise exception 'âncora 3 não é única'; end if;
    v_new := replace(v_def, 'v_id uuid;', 'v_id uuid; tr public.operation_tranches;');
    if (length(v_new) - length(replace(v_new, 'if p_kind = ''avulso'' then', ''))) <> length('if p_kind = ''avulso'' then') then raise exception 'âncora 4 não é única'; end if;
    v_new := replace(v_new, 'if p_kind = ''avulso'' then',
      'if p_kind = ''tranche'' then
    select * into tr from public.operation_tranches where id = p_ref and funder_id = m.funder_id for update;
    if not found then raise exception ''not_found''; end if;
    if tr.status <> ''paid'' then raise exception ''invalid_status''; end if;
    if exists (select 1 from public.operations where id = tr.operation_id and status::text = ''paid'') then perform public.partner_operation_undo_payment(tr.operation_id); end if;
    update public.operation_tranches set status = ''pending'', paid_at = null, paid_by = null, account_id = null where id = p_ref;
    update public.operations set paid_at = (select min(x.paid_at) from public.operation_tranches x where x.operation_id = tr.operation_id and x.status = ''paid'')::timestamptz where id = tr.operation_id and status::text = ''approved'';
    update public.bank_statement_lines set status = ''pending'', match_kind = null, match_ref = null where funder_id = m.funder_id and match_kind = ''pagamento'' and match_ref = p_ref;
    insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, ''op_tranche_reopened'', jsonb_build_object(''operation_id'', tr.operation_id, ''tranche'', tr.seq, ''amount'', tr.amount));
    return jsonb_build_object(''ok'', true);
  end if;
  if p_kind = ''avulso'' then');
    execute v_new;
  end if;
end $$;
