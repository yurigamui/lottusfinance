\set ON_ERROR_STOP on
create or replace function public.t(p_name text, p_ok boolean) returns void language plpgsql as $$ begin if not p_ok then raise exception 'FALHOU: %', p_name; end if; raise notice 'ok  %', p_name; end $$;
-- migração de dados
select public.t('fundo A virou rotina de vencimento com as regras dele', (select due_rules from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000001' and trigger_kind='due') = '[{"days":-2,"kind":"lembrete"},{"days":3,"kind":"cobranca"}]'::jsonb);
select public.t('fundo B (padrão) virou rotina com os 4 passos padrão', (select jsonb_array_length(due_rules) from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000002' and trigger_kind='due') = 4);
select public.t('fundo C (lembretes desligados) não ganhou rotina', not exists (select 1 from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000003'));
select public.t('fundo D (sem lembretes) não ganhou rotina', not exists (select 1 from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000004'));
select public.t('rotina antiga continua de data', (select trigger_kind from public.fund_notification_routines where name='Antiga') = 'date');
-- horário: regras de vencimento só valem a partir do horário da rotina (9h de Brasília)
-- (relógio real: testamos o filtro de horário pela coluna)
update public.fund_notification_routines set send_hour = 0 where trigger_kind='due';
select public.t('send_hour 0: regras valem', (select count(*) from public._fund_due_rules('aaaaaaaa-0000-0000-0000-000000000001')) = 2);
update public.fund_notification_routines set send_hour = 23 where trigger_kind='due' and funder_id='aaaaaaaa-0000-0000-0000-000000000001';
select public.t('send_hour 23 (ainda não chegou) ou já passou: coerente com o relógio', (select count(*) from public._fund_due_rules('aaaaaaaa-0000-0000-0000-000000000001')) = case when extract(hour from now() at time zone 'America/Sao_Paulo') >= 23 then 2 else 0 end);
update public.fund_notification_routines set active = false where trigger_kind='due' and funder_id='aaaaaaaa-0000-0000-0000-000000000002';
select public.t('rotina pausada não gera regras', (select count(*) from public._fund_due_rules('aaaaaaaa-0000-0000-0000-000000000002')) = 0);
update public.fund_notification_routines set active = true, ends_on = public._today_br() - 1 where trigger_kind='due' and funder_id='aaaaaaaa-0000-0000-0000-000000000002';
select public.t('rotina vencida (ends_on) não gera regras', (select count(*) from public._fund_due_rules('aaaaaaaa-0000-0000-0000-000000000002')) = 0);
-- salvar pela RPC (como administrador do fundo A)
set test.member = 'bbbbbbbb-0000-0000-0000-000000000001';
set role authenticated;
select public.partner_notif_routine_save('{"name":"Seg e qui 9h e 15h","audience":"sacado","content":"vencimentos_semana","frequency":"weekly","weekdays":[1,4],"send_hours":[9,15]}'::jsonb) is not null;
select public.t('salvou rotina de data com vários dias e horários', (select weekdays = '{1,4}' and send_hours = '{9,15}' and weekday = 1 and send_hour = 9 from public.fund_notification_routines where name='Seg e qui 9h e 15h'));
select public.partner_notif_routine_save('{"name":"Venc","trigger_kind":"due","send_hour":10,"due_rules":[{"days":-5,"kind":"lembrete"},{"days":0,"kind":"vencimento"},{"days":7,"kind":"urgente"}]}'::jsonb) is not null;
select public.t('salvou rotina de vencimento (sacado fixo)', (select audience='sacado' and content='lembrete_parcela' and jsonb_array_length(due_rules)=3 and send_hour=10 from public.fund_notification_routines where name='Venc'));
do $$ begin begin perform public.partner_notif_routine_save('{"name":"x","trigger_kind":"due","due_rules":[{"days":1},{"days":1}]}'::jsonb); raise exception 'deveria falhar'; exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end; raise notice 'ok  dias repetidos rejeitados'; end $$;
do $$ begin begin perform public.partner_notif_routine_save('{"name":"x","audience":"investidor","content":"vencidos","frequency":"daily"}'::jsonb); raise exception 'deveria falhar'; exception when others then if sqlerrm <> 'content_not_allowed' then raise; end if; end; raise notice 'ok  investidor só resumo'; end $$;
do $$ begin begin perform public.partner_notif_routine_save('{"name":"x","audience":"sacado","content":"vencidos","frequency":"weekly","weekdays":[9]}'::jsonb); raise exception 'deveria falhar'; exception when others then if sqlerrm <> 'invalid_input' then raise; end if; end; raise notice 'ok  dia da semana inválido rejeitado'; end $$;
do $$ begin begin perform public.partner_notif_routine_run((select id from public.fund_notification_routines where name='Venc')); raise exception 'deveria falhar'; exception when others then if sqlerrm <> 'use_schedule' then raise; end if; end; raise notice 'ok  enviar agora bloqueado em rotina de vencimento'; end $$;
do $$ begin begin perform public.partner_reminder_rules_save('{"enabled":true}'::jsonb); raise exception 'deveria falhar'; exception when others then if sqlerrm <> 'moved_to_routines' then raise; end if; end; raise notice 'ok  API antiga de lembretes avisa que mudou'; end $$;
do $$ begin begin perform public._fund_due_rules('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'deveria falhar'; exception when insufficient_privilege then null; end; raise notice 'ok  função interna sem execute para authenticated'; end $$;
reset role;
-- motor das rotinas de data com relógio simulado (horário de Brasília = UTC-3)
truncate public.run_log;
update public.fund_notification_routines set last_run_on = null, last_slot = null, active = false;
update public.fund_notification_routines set active = true where name = 'Seg e qui 9h e 15h';
-- 2026-12-07 é segunda-feira
select public.t('segunda 08:07 BRT: antes do 1º horário, não envia', public.run_notification_routines('2026-12-07 11:07:00+00') = 0);
select public.t('segunda 09:07 BRT: envia (slot 09)', public.run_notification_routines('2026-12-07 12:07:00+00') = 1);
select public.t('segunda 09:40 BRT: mesmo slot, não repete', public.run_notification_routines('2026-12-07 12:40:00+00') = 0);
select public.t('segunda 15:07 BRT: 2º horário envia', public.run_notification_routines('2026-12-07 18:07:00+00') = 1);
select public.t('terça 15:07: dia fora da lista, não envia', public.run_notification_routines('2026-12-08 18:07:00+00') = 0);
select public.t('quinta 20:07 BRT: catch-up do slot 15 envia 1 vez', public.run_notification_routines('2026-12-10 23:07:00+00') = 1);
select public.t('cron atrasado no mesmo dia não duplica', public.run_notification_routines('2026-12-10 23:50:00+00') = 0);
-- repetição a cada 2 semanas a partir de uma segunda
update public.fund_notification_routines set repeat_every = 2, starts_on = '2026-12-07', last_slot = null where name = 'Seg e qui 9h e 15h';
select public.t('semana 1 (início) envia', public.run_notification_routines('2026-12-07 12:07:00+00') = 1);
select public.t('semana 2 (pula) não envia', public.run_notification_routines('2026-12-14 12:07:00+00') = 0);
select public.t('semana 3 envia', public.run_notification_routines('2026-12-21 12:07:00+00') = 1);
-- mensal: dia 31 cai no último dia dos meses curtos
insert into public.fund_notification_routines (name, funder_id, audience, content, frequency, send_hour, month_day, active, month_days, send_hours) values ('Mensal 31','aaaaaaaa-0000-0000-0000-000000000001','usuario','vencidos','monthly',8,28,true,'{31}','{8}');
select public.t('mensal dia 31 em fevereiro envia no dia 28', public.run_notification_routines('2027-02-28 12:07:00+00') = 1);
-- rotinas de vencimento nunca passam pelo motor de data
select public.t('rotina de vencimento não é executada pelo motor de data', (select count(*) from public.run_log l join public.fund_notification_routines r on r.id = l.routine_id where r.trigger_kind='due') = 0);
-- seed de fundo novo
insert into public.funders (id, reminders_on, legal_name) values ('aaaaaaaa-0000-0000-0000-000000000005', true, 'E');
select public._notif_seed_due('aaaaaaaa-0000-0000-0000-000000000005'); select public._notif_seed_due('aaaaaaaa-0000-0000-0000-000000000005');
select public.t('fundo novo ganha a rotina padrão uma única vez', (select count(*) from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000005' and trigger_kind='due') = 1);
delete from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000005';
select public._notif_seed_due('aaaaaaaa-0000-0000-0000-000000000005');
select public.t('excluída a rotina, não é recriada', not exists (select 1 from public.fund_notification_routines where funder_id='aaaaaaaa-0000-0000-0000-000000000005'));
