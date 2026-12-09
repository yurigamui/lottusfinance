-- Partners · registrar pagamento: (1) data do ID do Pix confere com a data da operação (start_date), não só com a aprovação;
-- (2) fim da notificação automática de cessão ao sacado (ficam só as rotinas de Configurações › Notificações e o envio manual do Admin).
-- NÃO APLICADA. Reversão: supabase/rollback/20261209_pix_data_e_aviso_cessao_reverter.sql

-- (1) mesma função de produção; muda só a referência de data do _e2e_check
create or replace function public.partner_register_payment(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare m public.funder_members := public._partner(); o public.operations%rowtype; f public.funders%rowtype; r record;
  v_nokey boolean := false; v_tx text; v_tok text; v_url text; v_ref text := upper(trim(coalesce(p ->> 'reference', ''))); chk jsonb;
begin
  if not m.can_sign then raise exception 'forbidden'; end if;
  if public._trio_required() and public._funder_trio_ready(m.funder_id) then raise exception 'manual_disabled'; end if;
  select * into o from public.operations where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if o.status <> 'approved' then raise exception 'invalid_status'; end if;
  if v_ref = '' then raise exception 'reference_required'; end if;
  if v_ref like 'E%' and length(v_ref) = 32 then
    -- referência: o que vier primeiro entre a aprovação e a data da operação (operação lançada com data retroativa)
    chk := public._e2e_check(v_ref, m.funder_id,
             least(o.approved_at, coalesce((o.start_date::timestamp) at time zone 'America/Sao_Paulo', o.approved_at)));
    if not (chk ->> 'valid')::boolean then raise exception 'invalid_e2e'; end if;
    if (chk ->> 'reused')::boolean then raise exception 'e2e_reused'; end if;
    if not (chk ->> 'date_ok')::boolean then raise exception 'e2e_date' using detail = to_char((chk ->> 'paid_at')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'); end if;
    if (chk ->> 'bank_match') = 'false' and not coalesce((p ->> 'other_account')::boolean, false) then
      raise exception 'e2e_other_bank' using detail = chk ->> 'payer_ispb';
    end if;
  elsif coalesce(p ->> 'kind', '') <> 'other' then
    raise exception 'invalid_e2e';
  end if;
  select * into f from public.funders where id = m.funder_id;
  if coalesce(trim(f.pix_key), '') = '' or coalesce(trim(f.pix_city), '') = '' then v_nokey := true; end if;
  select rtrim(functions_url, '/') into v_url from public.app_settings where id = 1;
  for r in select oi.installment_id, oi.amount, ii.due_date from public.operation_items oi
           join public.invoice_installments ii on ii.id = oi.installment_id where oi.operation_id = p_id and not v_nokey loop
    v_tx := 'LT' || upper(left(replace(r.installment_id::text, '-', ''), 23));
    v_tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.receivable_charges (operation_id, installment_id, funder_id, provider, provider_id, our_number, pix_copy_paste,
                                           public_token, pdf_url, amount, due_date, attempts, registered_at, updated_at)
    values (p_id, r.installment_id, m.funder_id, 'pix', v_tx, v_tx,
            public._pix_payload(f.pix_key, coalesce(nullif(f.pix_merchant_name, ''), f.trade_name, f.legal_name), f.pix_city, r.amount, v_tx),
            v_tok, case when v_url is not null then v_url || '/pix-charge?t=' || v_tok end, r.amount, r.due_date, 1, now(), now())
    on conflict (installment_id) do update set provider = 'pix', provider_id = excluded.provider_id, our_number = excluded.our_number,
      pix_copy_paste = excluded.pix_copy_paste, public_token = coalesce(public.receivable_charges.public_token, excluded.public_token),
      pdf_url = coalesce(public.receivable_charges.pdf_url, excluded.pdf_url), funder_id = excluded.funder_id,
      registered_at = coalesce(public.receivable_charges.registered_at, now()), error = null, updated_at = now()
    where public.receivable_charges.status = 'open';
  end loop;
  perform public.payout_save(p_id, jsonb_build_object('provider', 'manual', 'status', 'done', 'reference', v_ref));
  if nullif(p ->> 'date', '') is not null then
    if (p ->> 'date')::date > public._today_br() then raise exception 'invalid_date'; end if;
    update public.operations set paid_at = ((p ->> 'date')::date)::timestamp at time zone 'UTC' + interval '12 hours' where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'check', chk);
end;
$function$;

-- (2) sem notificação automática de cessão: gatilho desligado e rotina diária removida
alter table public.operations disable trigger operation_notify_debtors;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'lottus-debtor-notices') then perform cron.unschedule('lottus-debtor-notices'); end if;
end $$;
