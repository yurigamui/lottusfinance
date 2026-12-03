-- Partners › Notificações: os lembretes de parcela ao sacado passam a ser rotinas com gatilho.
--   Gatilho "Data": vários dias da semana ou do mês, vários horários, repetição a cada N semanas/meses/dias, período de validade.
--   Gatilho "Vencimento do título": regras {days, kind} (0 = no dia, negativo = antes, positivo = depois), horário de envio.
-- O motor de lembretes (run_fund_reminders) passa a ler as regras das rotinas; o controle de reenvio continua em charge_reminders
-- (installment_id, step), então não sai e-mail em dobro na virada. Horário sempre de Brasília.

alter table public.fund_notification_routines
  add column if not exists trigger_kind text not null default 'date',
  add column if not exists weekdays int[],
  add column if not exists send_hours int[],
  add column if not exists month_days int[],
  add column if not exists repeat_every int not null default 1,
  add column if not exists starts_on date,
  add column if not exists ends_on date,
  add column if not exists due_rules jsonb,
  add column if not exists last_slot text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fund_notification_routines_trigger_kind_check') then
    alter table public.fund_notification_routines add constraint fund_notification_routines_trigger_kind_check check (trigger_kind in ('date', 'due'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fund_notification_routines_repeat_check') then
    alter table public.fund_notification_routines add constraint fund_notification_routines_repeat_check check (repeat_every between 1 and 12);
  end if;
  alter table public.fund_notification_routines drop constraint if exists fund_notification_routines_content_check;
  alter table public.fund_notification_routines add constraint fund_notification_routines_content_check check (content in ('vencimentos_semana', 'vencidos', 'resumo_carteira', 'lembrete_parcela'));
  if not exists (select 1 from pg_constraint where conname = 'fund_notification_routines_due_check') then
    alter table public.fund_notification_routines add constraint fund_notification_routines_due_check
      check ((trigger_kind = 'due' and audience = 'sacado' and content = 'lembrete_parcela' and due_rules is not null) or (trigger_kind = 'date' and content <> 'lembrete_parcela'));
  end if;
end $$;

-- Regras de vencimento valendo agora (rotinas ativas, dentro da validade e já no horário de envio)
create or replace function public._fund_due_rules(p_funder uuid)
returns table(days integer, kind text) language sql stable security definer set search_path = '' as $$
  select (x->>'days')::int, coalesce(nullif(x->>'kind', ''), 'lembrete')
    from public.fund_notification_routines r, jsonb_array_elements(r.due_rules) x
   where r.funder_id = p_funder and r.trigger_kind = 'due' and r.active
     and r.send_hour <= extract(hour from (now() at time zone 'America/Sao_Paulo'))::int
     and (r.starts_on is null or r.starts_on <= public._today_br()) and (r.ends_on is null or r.ends_on >= public._today_br());
$$;
revoke all on function public._fund_due_rules(uuid) from public, anon, authenticated;

-- Horário (slot) já vencido hoje para uma lista de horas; salvar ou "enviar agora" marca esse slot, para o cron não reenviar no mesmo horário
create or replace function public._notif_slot(p_hours int[])
returns text language sql stable set search_path = '' as $$
  select to_char(public._today_br(), 'YYYY-MM-DD') || '-' || lpad(max(h)::text, 2, '0') from unnest(p_hours) h where h <= extract(hour from now() at time zone 'America/Sao_Paulo')::int
$$;
revoke all on function public._notif_slot(int[]) from public, anon, authenticated;

-- Fundo novo (ou nunca personalizado) com lembretes ligados ganha a rotina padrão uma única vez (a regra inativa "dia 0" evita recriar)
create or replace function public._notif_seed_due(p_funder uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.funders where id = p_funder and reminders_on)
     and not exists (select 1 from public.fund_notification_routines where funder_id = p_funder and trigger_kind = 'due')
     and not exists (select 1 from public.fund_reminder_rules where funder_id = p_funder) then
    insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, send_hour, active, trigger_kind, due_rules)
    values (p_funder, 'Lembretes de parcela ao sacado', 'sacado', 'lembrete_parcela', 'daily', 9, true, 'due',
      '[{"days":-3,"kind":"lembrete"},{"days":0,"kind":"vencimento"},{"days":1,"kind":"cobranca"},{"days":5,"kind":"cobranca"}]'::jsonb);
    insert into public.fund_reminder_rules (funder_id, days, kind, active) values (p_funder, 0, 'vencimento', false) on conflict do nothing;
  end if;
end $$;
revoke all on function public._notif_seed_due(uuid) from public, anon, authenticated;

-- Migra as regras de lembrete de cada fundo com lembretes ligados para uma rotina de vencimento (9h de Brasília, como o cron antigo das 12:30 UTC)
insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, send_hour, active, trigger_kind, due_rules)
select f.id, 'Lembretes de parcela ao sacado', 'sacado', 'lembrete_parcela', 'daily', 9, true, 'due',
       (select jsonb_agg(jsonb_build_object('days', x.days, 'kind', x.kind) order by x.days) from public._fund_reminder_rules(f.id) x)
  from public.funders f
 where f.reminders_on
   and not exists (select 1 from public.fund_notification_routines r where r.funder_id = f.id and r.trigger_kind = 'due')
   and exists (select 1 from public._fund_reminder_rules(f.id));
-- sentinela (dia 0 inativo): quem excluir a rotina padrão não a vê ressuscitar (só vale para fundos que ainda não têm regras próprias)
insert into public.fund_reminder_rules (funder_id, days, kind, active)
select r.funder_id, 0, 'vencimento', false from public.fund_notification_routines r
 where r.trigger_kind = 'due' and not exists (select 1 from public.fund_reminder_rules x where x.funder_id = r.funder_id)
on conflict do nothing;

-- Lista de rotinas (com os campos novos)
create or replace function public.partner_notif_routines()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner();
begin
  perform public._notif_seed_due(m.funder_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'audience', r.audience, 'content', r.content, 'frequency', r.frequency, 'weekday', r.weekday,
      'month_day', r.month_day, 'send_hour', r.send_hour, 'template_id', r.template_id, 'active', r.active, 'last_run_on', r.last_run_on, 'last_sent', r.last_sent,
      'trigger_kind', r.trigger_kind, 'weekdays', coalesce(r.weekdays, array[r.weekday]), 'send_hours', coalesce(r.send_hours, array[r.send_hour]), 'month_days', coalesce(r.month_days, array[r.month_day]),
      'repeat_every', r.repeat_every, 'starts_on', r.starts_on, 'ends_on', r.ends_on, 'due_rules', coalesce(r.due_rules, '[]'::jsonb)) order by r.created_at)
    from public.fund_notification_routines r where r.funder_id = m.funder_id), '[]'::jsonb);
end $$;
revoke all on function public.partner_notif_routines() from public, anon;
grant execute on function public.partner_notif_routines() to authenticated;

create or replace function public.partner_notif_routine_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; v_tpl uuid := nullif(p->>'template_id','')::uuid;
  v_kind text := coalesce(nullif(p->>'trigger_kind',''), 'date'); v_aud text; v_content text; v_freq text := coalesce(nullif(p->>'frequency',''), 'weekly');
  v_wd int[]; v_hours int[]; v_md int[]; v_rep int := coalesce((p->>'repeat_every')::int, 1); v_start date := nullif(p->>'starts_on','')::date; v_end date := nullif(p->>'ends_on','')::date;
  v_slot text; v_rules jsonb; v_due_hour int := coalesce((p->>'send_hour')::int, 9); x jsonb; v_days int[] := '{}'; v_active boolean := coalesce((p->>'active')::boolean, true);
begin
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'name_required'; end if;
  if v_kind not in ('date','due') then raise exception 'invalid_input'; end if;
  if v_rep < 1 or v_rep > 12 or (v_start is not null and v_end is not null and v_end < v_start) then raise exception 'invalid_input'; end if;
  if v_tpl is not null and not exists (select 1 from public.fund_notification_templates where id = v_tpl and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if v_kind = 'due' then
    v_aud := 'sacado'; v_content := 'lembrete_parcela'; v_freq := 'daily'; v_tpl := null;
    if v_due_hour < 0 or v_due_hour > 23 then raise exception 'invalid_input'; end if;
    if coalesce(jsonb_typeof(p->'due_rules'), '') <> 'array' then raise exception 'invalid_input'; end if;
    if jsonb_array_length(p->'due_rules') not between 1 and 12 then raise exception 'invalid_input'; end if;
    for x in select * from jsonb_array_elements(p->'due_rules') loop
      if coalesce((x->>'days')::int, 999) not between -90 and 90 or coalesce(nullif(x->>'kind',''),'lembrete') not in ('lembrete','vencimento','cobranca','urgente') or (x->>'days')::int = any(v_days) then raise exception 'invalid_input'; end if;
      v_days := v_days || (x->>'days')::int;
    end loop;
    select jsonb_agg(jsonb_build_object('days', (e->>'days')::int, 'kind', coalesce(nullif(e->>'kind',''),'lembrete')) order by (e->>'days')::int) into v_rules from jsonb_array_elements(p->'due_rules') e;
    v_wd := null; v_hours := null; v_md := null;
  else
    v_aud := p->>'audience'; v_content := p->>'content';
    if coalesce(v_aud, '') not in ('cedente','sacado','investidor','originador','usuario') or coalesce(v_content, '') not in ('vencimentos_semana','vencidos','resumo_carteira') then raise exception 'invalid_input'; end if;
    if v_freq not in ('daily','weekly','monthly') then raise exception 'invalid_input'; end if;
    -- investidores e parceiros só recebem o resumo geral da carteira (não veem parcelas de terceiros)
    if v_aud in ('investidor','originador') and v_content <> 'resumo_carteira' then raise exception 'content_not_allowed'; end if;
    v_hours := array(select distinct h from (select jsonb_array_elements_text(coalesce(p->'send_hours', jsonb_build_array(coalesce(p->>'send_hour', '8')))) ::int h) q order by h);
    v_wd := array(select distinct d from (select jsonb_array_elements_text(coalesce(p->'weekdays', jsonb_build_array(coalesce(p->>'weekday', '1')))) ::int d) q order by d);
    v_md := array(select distinct d from (select jsonb_array_elements_text(coalesce(p->'month_days', jsonb_build_array(coalesce(p->>'month_day', '1')))) ::int d) q order by d);
    if coalesce(array_length(v_hours,1),0) not between 1 and 6 or v_hours[1] < 0 or v_hours[array_length(v_hours,1)] > 23 then raise exception 'invalid_input'; end if;
    if coalesce(array_length(v_wd,1),0) not between 1 and 7 or v_wd[1] < 0 or v_wd[array_length(v_wd,1)] > 6 then raise exception 'invalid_input'; end if;
    if coalesce(array_length(v_md,1),0) not between 1 and 6 or v_md[1] < 1 or v_md[array_length(v_md,1)] > 31 then raise exception 'invalid_input'; end if;
    v_due_hour := v_hours[1]; v_rules := null;
  end if;
  v_slot := public._notif_slot(v_hours);   -- o que já passou hoje não dispara ao salvar
  -- relatório de gestão como anexo mostra a carteira inteira: só para a equipe do fundo
  if v_tpl is not null and v_aud <> 'usuario' and exists (select 1 from public.fund_notification_templates t where t.id = v_tpl
       and split_part(coalesce(t.attachment, ''), ':', 1) in ('operacoes', 'extrato_duplicatas', 'lancamentos', 'tesouraria', 'agenda')) then
    raise exception 'attachment_internal_only';
  end if;
  if v_id is null then
    insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, weekday, month_day, send_hour, template_id, active, trigger_kind, weekdays, send_hours, month_days, repeat_every, starts_on, ends_on, due_rules, last_slot)
    values (m.funder_id, trim(p->>'name'), v_aud, v_content, v_freq, coalesce(v_wd[1], 1), least(coalesce(v_md[1], 1), 28), v_due_hour, v_tpl, v_active, v_kind, v_wd, v_hours, v_md, v_rep, v_start, v_end, v_rules, v_slot);
  else
    update public.fund_notification_routines set name = trim(p->>'name'), audience = v_aud, content = v_content, frequency = v_freq, weekday = coalesce(v_wd[1], weekday), month_day = least(coalesce(v_md[1], month_day), 28),
      send_hour = v_due_hour, template_id = v_tpl, active = v_active, trigger_kind = v_kind, weekdays = v_wd, send_hours = v_hours, month_days = v_md, repeat_every = v_rep, starts_on = v_start, ends_on = v_end, due_rules = v_rules,
      last_slot = v_slot
     where id = v_id and funder_id = m.funder_id;
    if not found then raise exception 'not_found'; end if;
  end if;
  return public.partner_notif_routines();
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then raise exception 'invalid_input';
end $$;
revoke all on function public.partner_notif_routine_save(jsonb) from public, anon;
grant execute on function public.partner_notif_routine_save(jsonb) to authenticated;

-- "Enviar agora" só vale para rotinas de data; as de vencimento seguem o calendário das parcelas
create or replace function public.partner_notif_routine_run(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); n int; v_kind text;
begin
  select trigger_kind into v_kind from public.fund_notification_routines where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  if v_kind = 'due' then raise exception 'use_schedule'; end if;
  n := public._notif_run(p_id);
  update public.fund_notification_routines set last_slot = public._notif_slot(coalesce(send_hours, array[send_hour])) where id = p_id;
  return jsonb_build_object('sent', n);
end $$;
revoke all on function public.partner_notif_routine_run(uuid) from public, anon;
grant execute on function public.partner_notif_routine_run(uuid) to authenticated;

-- Motor das rotinas de data (cron de hora em hora, :07). p_now existe para teste; no cron vale o relógio.
drop function if exists public.run_notification_routines();
create or replace function public.run_notification_routines(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_local timestamp := p_now at time zone 'America/Sao_Paulo'; v_today date := v_local::date; v_hour int := extract(hour from v_local)::int;
  v_dow int := extract(dow from v_local)::int; v_dom int := extract(day from v_local)::int; v_last int := extract(day from (date_trunc('month', v_local) + interval '1 month - 1 day'))::int;
  v_h int; v_slot text; v_days int[]; v_base date; v_n int := 0; v_ok boolean;
begin
  for r in select * from public.fund_notification_routines where active and trigger_kind = 'date' loop
    continue when (r.starts_on is not null and r.starts_on > v_today) or (r.ends_on is not null and r.ends_on < v_today);
    select max(h) into v_h from unnest(coalesce(r.send_hours, array[r.send_hour])) h where h <= v_hour;
    continue when v_h is null;
    v_slot := to_char(v_today, 'YYYY-MM-DD') || '-' || lpad(v_h::text, 2, '0');
    if r.send_hours is null then continue when r.last_run_on is not distinct from v_today; else continue when r.last_slot is not distinct from v_slot; end if;
    if r.frequency = 'daily' then v_ok := true;
    elsif r.frequency = 'weekly' then v_ok := v_dow = any(coalesce(r.weekdays, array[r.weekday]));
    else
      v_days := coalesce(r.month_days, array[r.month_day]);
      v_ok := v_dom = any(v_days) or (v_dom = v_last and exists (select 1 from unnest(v_days) d where d > v_last));
    end if;
    continue when not v_ok;
    if r.repeat_every > 1 then
      v_base := coalesce(r.starts_on, (r.created_at at time zone 'America/Sao_Paulo')::date);
      if r.frequency = 'daily' then continue when (v_today - v_base) % r.repeat_every <> 0;
      elsif r.frequency = 'weekly' then continue when ((date_trunc('week', v_today::timestamp)::date - date_trunc('week', v_base::timestamp)::date) / 7) % r.repeat_every <> 0;
      else continue when ((extract(year from v_today)::int * 12 + extract(month from v_today)::int) - (extract(year from v_base)::int * 12 + extract(month from v_base)::int)) % r.repeat_every <> 0;
      end if;
    end if;
    begin   -- uma rotina com erro não pode impedir as outras
      v_n := v_n + public._notif_run(r.id);
      update public.fund_notification_routines set last_slot = v_slot where id = r.id;
    exception when others then raise warning 'rotina % falhou: %', r.id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;
revoke all on function public.run_notification_routines(timestamptz) from public, anon, authenticated;

-- Lembretes de parcela: mesmas regras de antes, agora lidas das rotinas de vencimento (o controle de reenvio segue em charge_reminders)
create or replace function public.run_fund_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := public._today_br(); n int := 0;
begin
  for r in select oi.installment_id, f.id as funder_id, (v_today - coalesce(rc.due_date, ii.due_date)) as step
           from public.operation_items oi
           join public.operations o on o.id = oi.operation_id and o.status = 'paid'
           join public.funders f on f.id = o.funder_id
           join public.invoice_installments ii on ii.id = oi.installment_id
           left join public.receivable_charges rc on rc.installment_id = ii.id
           where coalesce(rc.due_date, ii.due_date) between v_today - 90 and v_today + 90   -- janela máxima das regras
             and coalesce(rc.status,'open') = 'open' and (rc.id is null or rc.provider not in ('pix','trio') or rc.public_token is null)
             and exists (select 1 from public._fund_due_rules(f.id) x where x.days = (v_today - coalesce(rc.due_date, ii.due_date))) loop
    continue when exists (select 1 from public.charge_reminders where installment_id = r.installment_id and step = r.step);
    continue when exists (select 1 from public.buybacks where installment_id = r.installment_id and status = 'paid');
    begin
      if public._fund_remind(r.installment_id, r.step, null, (select x.kind from public._fund_due_rules(r.funder_id) x where x.days = r.step limit 1)) then n := n + 1; end if;
    exception when others then raise warning 'lembrete da parcela % falhou: %', r.installment_id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.run_fund_reminders() from public, anon, authenticated;

-- A tela antiga de lembretes saiu; a escrita antiga não pode mais mudar o que não vale (evita "salvou mas não fez nada")
create or replace function public.partner_reminder_rules_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._partner_admin();
  raise exception 'moved_to_routines';
end $$;
revoke all on function public.partner_reminder_rules_save(jsonb) from public, anon;
grant execute on function public.partner_reminder_rules_save(jsonb) to authenticated;

-- Lembretes rodam de hora em hora (:30); cada rotina escolhe o seu horário (padrão 9h de Brasília) e o reenvio é barrado por charge_reminders
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$ select cron.alter_job(jobid, schedule := '30 * * * *') from cron.job where jobname = 'lottus-fund-reminders' $q$;
  end if;
end $$;
