-- partners: conta bancária escolhida na integralização das debêntures e no pagamento das operações.
-- Antes, o banco do lançamento só vinha da conciliação do extrato (ou da conta padrão). Agora, sem conciliação,
-- vale a conta escolhida na tela; com conciliação, continua valendo o banco do extrato.
alter table public.debenture_subscriptions add column if not exists bank_account_id uuid references public.funder_bank_accounts(id) on delete set null;
alter table public.operations add column if not exists pay_account_id uuid references public.funder_bank_accounts(id) on delete set null;

create or replace function public._acct_ref_bank(p_funder uuid, p_kind text, p_ref uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select b.bank_account_id from public.bank_recon_batches b
      where b.funder_id = p_funder and b.items @> jsonb_build_array(jsonb_build_object('kind', p_kind, 'ref', p_ref)) limit 1),
    (select l.bank_account_id from public.bank_statement_lines l
      where l.funder_id = p_funder and l.match_kind = p_kind and l.match_ref = p_ref limit 1),
    case p_kind
      when 'integralizacao' then (select s.bank_account_id from public.debenture_subscriptions s where s.funder_id = p_funder and s.id = p_ref)
      when 'operacao' then (select o.pay_account_id from public.operations o where o.funder_id = p_funder and o.id = p_ref)
    end);
$$;

create or replace function public.partner_set_pay_account(p_kind text, p_ref uuid, p_account uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner(); n int;
begin
  if not coalesce(m.can_sign, false) then raise exception 'cannot_sign'; end if;
  if p_kind not in ('integralizacao', 'operacao') then raise exception 'invalid_input'; end if;
  if p_account is not null and not exists (select 1 from public.funder_bank_accounts where id = p_account and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if p_kind = 'integralizacao' then
    update public.debenture_subscriptions set bank_account_id = p_account where id = p_ref and funder_id = m.funder_id;
  else
    update public.operations set pay_account_id = p_account where id = p_ref and funder_id = m.funder_id;
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not_found'; end if;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'pay_account_set', jsonb_build_object('kind', p_kind, 'ref', p_ref, 'account_id', p_account));
  perform public._acct_sync(m.funder_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.partner_set_pay_account(text, uuid, uuid) from public, anon;
grant execute on function public.partner_set_pay_account(text, uuid, uuid) to authenticated;
