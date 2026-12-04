-- REVERSÃO das migrações 20261204120000_partners_rotinas_gatilho.sql e 20261204140000_partners_anexos_relatorios.sql
-- Definições copiadas de produção ANTES da aplicação (lidas com pg_get_functiondef em 2026-12-03). Usar só com OK do Yuri.
-- Observações: as colunas novas de fund_notification_routines e as rotinas de vencimento criadas ficam (não atrapalham); para apagar as rotinas de vencimento:
--   delete from public.fund_notification_routines where trigger_kind = 'due';   -- e os fundos voltam a ser regidos por funders.reminders_on + fund_reminder_rules
-- Os lembretes já enviados continuam registrados em charge_reminders (não há reenvio).

-- 1) anexos: volta a função original (a nova _notif_attachment passa a se chamar _notif_attachment_base)
drop function if exists public._notif_attachment(uuid, text, text, text);
alter function public._notif_attachment_base(uuid, text, text, text) rename to _notif_attachment;
drop function if exists public._report_attach(uuid, text, text);
drop function if exists public._treasury_flat(uuid);
drop function if exists public._csv_q(text);
drop function if exists public._csv_n(numeric);
drop function if exists public._csv_d(date);

-- 2) cron dos lembretes volta ao horário antigo
select cron.alter_job(jobid, schedule := '30 12 * * *') from cron.job where jobname = 'lottus-fund-reminders';

-- 3) funções antigas
drop function if exists public.run_notification_routines(timestamptz);
create or replace function public.run_notification_routines()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := public._today_br(); v_hour int := extract(hour from (now() at time zone 'America/Sao_Paulo'))::int; n int := 0;
begin
  for r in select id from public.fund_notification_routines
           where active and send_hour <= v_hour and last_run_on is distinct from v_today
             and (frequency = 'daily' or (frequency = 'weekly' and weekday = extract(dow from v_today)::int) or (frequency = 'monthly' and month_day = extract(day from v_today)::int)) loop
    n := n + public._notif_run(r.id);
  end loop;
  return n;
end $$;
revoke all on function public.run_notification_routines() from public, anon, authenticated;

create or replace function public.run_fund_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := public._today_br(); n int := 0;
begin
  for r in select oi.installment_id, f.id as funder_id, (v_today - coalesce(rc.due_date, ii.due_date)) as step
           from public.operation_items oi
           join public.operations o on o.id = oi.operation_id and o.status = 'paid'
           join public.funders f on f.id = o.funder_id and f.reminders_on
           join public.invoice_installments ii on ii.id = oi.installment_id
           left join public.receivable_charges rc on rc.installment_id = ii.id
           where coalesce(rc.status,'open') = 'open' and (rc.id is null or rc.provider not in ('pix','trio') or rc.public_token is null)
             and exists (select 1 from public._fund_reminder_rules(f.id) x where x.days = (v_today - coalesce(rc.due_date, ii.due_date))) loop
    continue when exists (select 1 from public.charge_reminders where installment_id = r.installment_id and step = r.step);
    continue when exists (select 1 from public.buybacks where installment_id = r.installment_id and status = 'paid');
    if public._fund_remind(r.installment_id, r.step, null, (select x.kind from public._fund_reminder_rules(r.funder_id) x where x.days = r.step limit 1)) then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.run_fund_reminders() from public, anon, authenticated;

create or replace function public.partner_notif_routine_run(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); n int;
begin
  if not exists (select 1 from public.fund_notification_routines where id = p_id and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  n := public._notif_run(p_id);
  return jsonb_build_object('sent', n);
end $$;

create or replace function public.partner_notif_routines()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'audience', r.audience, 'content', r.content, 'frequency', r.frequency, 'weekday', r.weekday,
      'month_day', r.month_day, 'send_hour', r.send_hour, 'template_id', r.template_id, 'active', r.active, 'last_run_on', r.last_run_on, 'last_sent', r.last_sent) order by r.created_at)
    from public.fund_notification_routines r where r.funder_id = m.funder_id), '[]'::jsonb);
end $$;

create or replace function public.partner_notif_routine_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; v_tpl uuid := nullif(p->>'template_id','')::uuid;
begin
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'name_required'; end if;
  if p->>'audience' in ('investidor','originador') and p->>'content' <> 'resumo_carteira' then raise exception 'content_not_allowed'; end if;
  if v_tpl is not null and not exists (select 1 from public.fund_notification_templates where id = v_tpl and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if v_id is null then
    insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, weekday, month_day, send_hour, template_id, active)
    values (m.funder_id, trim(p->>'name'), p->>'audience', p->>'content', coalesce(p->>'frequency','weekly'), coalesce((p->>'weekday')::int, 1), coalesce((p->>'month_day')::int, 1),
            coalesce((p->>'send_hour')::int, 8), v_tpl, coalesce((p->>'active')::boolean, true));
  else
    update public.fund_notification_routines set name = trim(p->>'name'), audience = p->>'audience', content = p->>'content', frequency = coalesce(p->>'frequency', frequency),
      weekday = coalesce((p->>'weekday')::int, weekday), month_day = coalesce((p->>'month_day')::int, month_day), send_hour = coalesce((p->>'send_hour')::int, send_hour),
      template_id = v_tpl, active = coalesce((p->>'active')::boolean, active)
     where id = v_id and funder_id = m.funder_id;
    if not found then raise exception 'not_found'; end if;
  end if;
  return public.partner_notif_routines();
end $$;

create or replace function public.partner_reminder_rules_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); r jsonb; n int := 0;
begin
  update public.funders set reminders_on = coalesce((p->>'enabled')::boolean, reminders_on) where id = m.funder_id;
  if p ? 'rules' then
    if jsonb_array_length(p->'rules') > 12 then raise exception 'too_many_rules'; end if;
    delete from public.fund_reminder_rules where funder_id = m.funder_id;
    for r in select * from jsonb_array_elements(p->'rules') loop
      insert into public.fund_reminder_rules (funder_id, days, kind)
      values (m.funder_id, (r->>'days')::int, coalesce(nullif(r->>'kind',''),'lembrete'))
      on conflict (funder_id, days) do update set kind = excluded.kind, active = true;
      n := n + 1;
    end loop;
    if n = 0 then
      insert into public.fund_reminder_rules (funder_id, days, kind, active) values (m.funder_id, 0, 'vencimento', false);
    end if;
  end if;
  return public.partner_reminder_rules();
end $$;
-- (grants originais: execute para authenticated; sem anon)

-- 4) a restrição de conteúdo antiga aceitava só ('vencimentos_semana','vencidos','resumo_carteira'): só reverter depois de apagar rotinas 'lembrete_parcela'
-- alter table public.fund_notification_routines drop constraint fund_notification_routines_content_check;
-- alter table public.fund_notification_routines add constraint fund_notification_routines_content_check check (content in ('vencimentos_semana','vencidos','resumo_carteira'));

-- 5) restrição do anexo do modelo: só depois de limpar anexos novos (update public.fund_notification_templates set attachment = null where attachment not in ('vencimentos_semana','vencidos','carteira');)
-- alter table public.fund_notification_templates drop constraint fund_notification_templates_attachment_check;
-- alter table public.fund_notification_templates add constraint fund_notification_templates_attachment_check check (attachment is null or attachment = any (array['vencimentos_semana','vencidos','carteira']));

-- 6) contratos (migração 20261203150000, aplicada em 04/12/2026): voltar a _render para a versão anterior de produção
-- create or replace function public._render(p_body text, p_data jsonb)
-- returns text language plpgsql immutable set search_path = '' as $$
-- declare k text; v text; out text := p_body;
-- begin
--   for k, v in select key, value from jsonb_each_text(p_data) loop
--     out := replace(out, '{{' || k || '}}', coalesce(v, '[a preencher]'));
--   end loop;
--   return regexp_replace(out, '\{\{[a-z_]+\}\}', '[a preencher]', 'g');
-- end $$;
