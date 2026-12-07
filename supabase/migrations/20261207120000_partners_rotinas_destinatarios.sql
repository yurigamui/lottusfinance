-- Partners › Notificações (lote 4, itens 5 e 6): rotinas de vencimento para cedente e usuário do fundo, modelo de e-mail opcional e escolha de pessoas.
--   R1  Gatilho "Vencimento do título" aceita público sacado (como hoje), cedente e usuário do fundo; e, opcionalmente, um modelo de e-mail (template_id).
--       Sacado SEM modelo segue exatamente pelo caminho antigo (_fund_remind + charge_reminders). Cedente e usuário exigem modelo.
--   R2  Com modelo: um e-mail por destinatário por regra (momento) por dia, listando as parcelas dele que vencem em (hoje - dias da regra). Sem parcela, não envia.
--       Variáveis iguais às de _notif_run; {{periodo}} = data de vencimento alvo (DD/MM/AAAA).
--   R3  Pessoas específicas (cedentes e sacados de funder_parties; usuários de funder_members): tabela fund_routine_recipients. Vazio = todos do grupo. Até 200.
--       Vale também para o gatilho Data (rotinas com pessoas escolhidas passam por _notif_run_sel; sem pessoas escolhidas seguem por _notif_run, sem mudança).
--   R4  Controle de reenvio do público não-sacado: fund_routine_sends (unique routine, destinatário, referência, passo). Não usa charge_reminders.
--   R5  Investidor e parceiro (originador) NÃO entram no gatilho Vencimento: a RPC recusa com audience_not_allowed e o CHECK também.
--   R6  RLS ligado sem política (só RPC SECURITY DEFINER escreve), search_path vazio, grant execute explícito, internas sem acesso a anon/authenticated.
--       O modo de ambientação continua valendo porque todo envio passa por _send_email_att (como em _notif_run). attachment_internal_only segue valendo.
-- NÃO recria _notif_run nem _fund_remind (só existem em produção). Altera: run_fund_reminders (agora com p_now para teste; o cron chama sem argumento),
-- _fund_due_rules, partner_notif_routines, partner_notif_routine_save, partner_notif_routine_run, run_notification_routines e o CHECK da rotina.
-- Reversão: supabase/rollback/20261207_rotinas_destinatarios_reverter.sql. Aplicar só com OK do Yuri, depois de 20261204120000 e 20261204140000.

-- ---------------------------------------------------------------------------------------------------- dados
create table if not exists public.fund_routine_recipients (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.fund_notification_routines (id) on delete cascade,
  kind text not null check (kind in ('cedente', 'sacado', 'usuario')),
  party_id uuid references public.funder_parties (id) on delete cascade,
  member_id uuid references public.funder_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (((party_id is not null)::int + (member_id is not null)::int) = 1),
  check ((kind = 'usuario') = (member_id is not null))
);
create unique index if not exists fund_routine_recipients_party_uq on public.fund_routine_recipients (routine_id, party_id) where party_id is not null;
create unique index if not exists fund_routine_recipients_member_uq on public.fund_routine_recipients (routine_id, member_id) where member_id is not null;
create index if not exists fund_routine_recipients_party_ix on public.fund_routine_recipients (party_id) where party_id is not null;
create index if not exists fund_routine_recipients_member_ix on public.fund_routine_recipients (member_id) where member_id is not null;
alter table public.fund_routine_recipients enable row level security;
revoke all on table public.fund_routine_recipients from public, anon, authenticated;

create table if not exists public.fund_routine_sends (
  routine_id uuid not null references public.fund_notification_routines (id) on delete cascade,
  recipient_key text not null,   -- 'p:<id de funder_parties>' ou 'm:<id de funder_members>' (só a chave; nome e e-mail ficam onde já vivem)
  ref_key text not null,         -- data de vencimento alvo (AAAA-MM-DD)
  step int not null,             -- dias da regra (hoje - vencimento)
  sent_at timestamptz not null default now(),
  unique (routine_id, recipient_key, ref_key, step)
);
create index if not exists fund_routine_sends_sent_ix on public.fund_routine_sends (sent_at);
alter table public.fund_routine_sends enable row level security;
revoke all on table public.fund_routine_sends from public, anon, authenticated;

-- Vencimento: sacado, cedente ou usuário do fundo (investidor e parceiro ficam de fora). O modelo é exigido pela RPC e pelo envio (não pelo CHECK:
-- excluir um modelo põe template_id em nulo e o CHECK não pode impedir isso).
do $$ begin
  alter table public.fund_notification_routines drop constraint if exists fund_notification_routines_due_check;
  alter table public.fund_notification_routines add constraint fund_notification_routines_due_check
    check ((trigger_kind = 'due' and audience in ('sacado', 'cedente', 'usuario') and content = 'lembrete_parcela' and due_rules is not null)
        or (trigger_kind = 'date' and content <> 'lembrete_parcela'));
end $$;

-- ---------------------------------------------------------------------------------------------------- regras do caminho antigo (sacado sem modelo)
-- Regras de vencimento do caminho antigo valendo agora: rotinas ativas, de sacado e SEM modelo (as com modelo ou de outro público têm motor próprio)
create or replace function public._fund_due_rules(p_funder uuid)
returns table(days integer, kind text) language sql stable security definer set search_path = '' as $$
  select (x->>'days')::int, coalesce(nullif(x->>'kind', ''), 'lembrete')
    from public.fund_notification_routines r, jsonb_array_elements(r.due_rules) x
   where r.funder_id = p_funder and r.trigger_kind = 'due' and r.active and r.audience = 'sacado' and r.template_id is null
     and r.send_hour <= extract(hour from (now() at time zone 'America/Sao_Paulo'))::int
     and (r.starts_on is null or r.starts_on <= public._today_br()) and (r.ends_on is null or r.ends_on >= public._today_br());
$$;
revoke all on function public._fund_due_rules(uuid) from public, anon, authenticated;

-- Mesmas regras, para UM sacado (CNPJ da parcela): rotina com pessoas escolhidas só vale para esses sacados. p_now existe para teste.
create or replace function public._fund_due_rules_for(p_funder uuid, p_cnpj text, p_now timestamptz default now())
returns table(days integer, kind text) language sql stable security definer set search_path = '' as $$
  select (x->>'days')::int, coalesce(nullif(x->>'kind', ''), 'lembrete')
    from public.fund_notification_routines r, jsonb_array_elements(r.due_rules) x
   where r.funder_id = p_funder and r.trigger_kind = 'due' and r.active and r.audience = 'sacado' and r.template_id is null
     and r.send_hour <= extract(hour from (p_now at time zone 'America/Sao_Paulo'))::int
     and (r.starts_on is null or r.starts_on <= (p_now at time zone 'America/Sao_Paulo')::date) and (r.ends_on is null or r.ends_on >= (p_now at time zone 'America/Sao_Paulo')::date)
     and (not exists (select 1 from public.fund_routine_recipients rr where rr.routine_id = r.id)
          or exists (select 1 from public.fund_routine_recipients rr join public.funder_parties fp on fp.id = rr.party_id
                      where rr.routine_id = r.id and p_cnpj is not null and fp.cnpj = p_cnpj));
$$;
revoke all on function public._fund_due_rules_for(uuid, text, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------- envio com modelo e/ou pessoas escolhidas
-- Rotina de vencimento com modelo (qualquer público: sacado, cedente, usuário do fundo) ou rotina de data com pessoas escolhidas.
-- Variáveis, escape, anexo e e-mail seguem _notif_run (referência: docs/agente/partners/ref-producao-notificacoes.md).
-- Premissas marcadas como pendência P-LOT4-02: valor da parcela = operation_items.amount; parcela com recompra paga fica de fora;
-- na rotina de DATA os recortes por conteúdo são: vencidos = antes de hoje, vencimentos da semana = hoje a hoje+7, resumo = tudo em aberto.
create or replace function public._notif_run_sel(p_id uuid, p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r public.fund_notification_routines; t public.fund_notification_templates; g record;
  v_today date := (p_now at time zone 'America/Sao_Paulo')::date; v_due boolean; v_from text; v_fund text; v_period text;
  v_subj text; v_body text; v_paras text[]; v_att jsonb; v_sent int := 0; v_ref text;
begin
  select * into r from public.fund_notification_routines where id = p_id;
  if not found or r.audience not in ('cedente', 'sacado', 'usuario') then return 0; end if;
  v_due := r.trigger_kind = 'due';
  if r.template_id is not null then
    select * into t from public.fund_notification_templates where id = r.template_id and funder_id = r.funder_id;
  end if;
  if t.id is null and not v_due then
    perform public._notif_seed(r.funder_id);
    select * into t from public.fund_notification_templates where funder_id = r.funder_id
       and name = case r.content when 'vencidos' then 'Parcelas vencidas' when 'resumo_carteira' then 'Resumo da carteira' else 'Vencimentos da semana' end limit 1;
  end if;
  if t.id is null then return 0; end if;   -- vencimento sem modelo (modelo excluído): não envia
  v_from := (select notice_from from public.app_settings where id = 1);
  v_fund := (select coalesce(trade_name, legal_name) from public.funders where id = r.funder_id);
  for g in
    with rcp as (
      select 'p:' || fp.id::text as rkey, coalesce(nullif(fp.legal_name, ''), fp.cnpj) as nm,
             lower(coalesce(nullif(fp.email, ''), fp.representatives->0->>'email')) as em, fp.cnpj as doc
        from public.funder_parties fp
       where r.audience <> 'usuario' and fp.funder_id = r.funder_id and fp.kind = r.audience
         and (not exists (select 1 from public.fund_routine_recipients rr where rr.routine_id = r.id)
              or fp.id in (select rr.party_id from public.fund_routine_recipients rr where rr.routine_id = r.id))
      union all
      select 'm:' || fm.id::text, 'equipe', lower(u.email), null::text
        from public.funder_members fm join auth.users u on u.id = fm.user_id
       where r.audience = 'usuario' and fm.funder_id = r.funder_id and fm.active
         and (not exists (select 1 from public.fund_routine_recipients rr where rr.routine_id = r.id)
              or fm.id in (select rr.member_id from public.fund_routine_recipients rr where rr.routine_id = r.id))
    ), rcp2 as (
      select * from rcp where em ~ '^\S+@\S+\.\S+$' order by em, 1 limit 500
    ), par as (
      select coalesce(rc2.due_date, ii.due_date) as due, oi.amount as amt, i.number as nf, ii.number as parc, i.recipient_cnpj as scnpj,
             i.recipient_name as sname, c.cnpj as ccnpj, ii.id as iid
        from public.operations o
        join public.operation_items oi on oi.operation_id = o.id
        join public.companies c on c.id = o.company_id
        join public.invoice_installments ii on ii.id = oi.installment_id
        join public.invoices i on i.id = ii.invoice_id
        left join public.receivable_charges rc2 on rc2.installment_id = ii.id
       where o.funder_id = r.funder_id and o.status = 'paid' and coalesce(rc2.status, 'open') = 'open'
         and not exists (select 1 from public.buybacks b where b.installment_id = ii.id and b.status = 'paid')
         and (not v_due or coalesce(rc2.due_date, ii.due_date) between v_today - 90 and v_today + 90)   -- mesma janela de run_fund_reminders
    ), hit as (
      select (x->>'days')::int as step, par.* from par join lateral jsonb_array_elements(coalesce(r.due_rules, '[]'::jsonb)) x on par.due = v_today - (x->>'days')::int where v_due
      union all
      select null::int, par.* from par
       where not v_due and case r.content when 'vencidos' then par.due < v_today when 'vencimentos_semana' then par.due between v_today and v_today + 7 else true end
    )
    select rcp2.rkey, rcp2.nm, rcp2.em, rcp2.doc, hit.step, count(*)::int as qtd, sum(hit.amt) as tot,
           string_agg('• ' || to_char(hit.due, 'DD/MM/YYYY') || ' · ' || public._brl(hit.amt) || ' · '
             || case when hit.nf ~ '^(NO|CC|CE)-[0-9a-f]{8}$' then 'Título' else 'NF ' || public._html_escape(hit.nf) || '/' || public._html_escape(hit.parc) end
             || case when r.audience in ('usuario', 'cedente') then ' · ' || public._html_escape(coalesce(hit.sname, '')) else '' end,
             '<br>' order by hit.due, hit.amt, hit.iid) as lista
      from rcp2
      join hit on case r.audience when 'usuario' then true when 'sacado' then hit.scnpj = rcp2.doc else hit.ccnpj = rcp2.doc end
     group by rcp2.rkey, rcp2.nm, rcp2.em, rcp2.doc, hit.step
     order by rcp2.rkey, hit.step
  loop
    begin   -- um destinatário com erro não impede os outros; o registro de reenvio entra na mesma sub-transação do envio (se o envio falha, tenta de novo na próxima hora)
      if v_due then
        v_ref := to_char(v_today - g.step, 'YYYY-MM-DD');
        insert into public.fund_routine_sends (routine_id, recipient_key, ref_key, step) values (r.id, g.rkey, v_ref, g.step) on conflict do nothing;
        if not found then continue; end if;
        v_period := to_char(v_today - g.step, 'DD/MM/YYYY');
      else
        v_period := case when r.content = 'vencidos' then 'até hoje' else 'de ' || to_char(v_today, 'DD/MM') || ' a ' || to_char(v_today + 7, 'DD/MM') end;
      end if;
      v_subj := replace(replace(replace(coalesce(t.subject, ''), '{{fundo}}', coalesce(v_fund, '')), '{{nome}}', replace(g.nm, '{{', '{ {')), '{{periodo}}', v_period);   -- {{periodo}} no assunto: acréscimo (a _notif_run só troca fundo e nome)
      v_body := public._html_escape(coalesce(t.body, ''));
      v_body := replace(replace(replace(replace(replace(replace(v_body, '{{nome}}', public._html_escape(replace(g.nm, '{{', '{ {'))), '{{fundo}}', public._html_escape(coalesce(v_fund, ''))),
                  '{{periodo}}', v_period), '{{qtd}}', g.qtd::text), '{{total}}', public._brl(g.tot)), '{{lista}}', g.lista);
      v_paras := regexp_split_to_array(trim(both E'\n' from v_body), E'\n+');
      v_att := public._notif_attachment(r.funder_id, t.attachment, r.audience, g.doc);
      perform public._send_email_att(g.em, v_subj, public._email_html(public._html_escape(v_subj), v_paras), regexp_replace(v_body, '<br>', E'\n', 'g'),
        'notificacao_fundo', jsonb_build_object('routine_id', r.id::text), v_from, false, v_att);
      v_sent := v_sent + 1;
    exception when others then
      raise warning 'rotina % (destinatário %) falhou: %', r.id, g.rkey, sqlerrm;
    end;
  end loop;
  if v_due then
    -- vencimento roda de hora em hora: o contador do dia soma os envios (e só mexe quando houve envio)
    if v_sent > 0 then
      update public.fund_notification_routines set last_sent = case when last_run_on = v_today then coalesce(last_sent, 0) else 0 end + v_sent, last_run_on = v_today where id = r.id;
    end if;
  else
    update public.fund_notification_routines set last_run_on = v_today, last_sent = v_sent where id = r.id;
  end if;
  return v_sent;
end $$;
revoke all on function public._notif_run_sel(uuid, timestamptz) from public, anon, authenticated;

-- Rotina de data: com pessoas escolhidas passa por _notif_run_sel; sem pessoas escolhidas, exatamente como antes (_notif_run)
create or replace function public._notif_send(p_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.fund_routine_recipients where routine_id = p_id) then return public._notif_run_sel(p_id); end if;
  return public._notif_run(p_id);
end $$;
revoke all on function public._notif_send(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------- RPCs da tela
create or replace function public.partner_notif_routines()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner();
begin
  perform public._notif_seed_due(m.funder_id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'audience', r.audience, 'content', r.content, 'frequency', r.frequency, 'weekday', r.weekday,
      'month_day', r.month_day, 'send_hour', r.send_hour, 'template_id', r.template_id, 'active', r.active, 'last_run_on', r.last_run_on, 'last_sent', r.last_sent,
      'trigger_kind', r.trigger_kind, 'weekdays', coalesce(r.weekdays, array[r.weekday]), 'send_hours', coalesce(r.send_hours, array[r.send_hour]), 'month_days', coalesce(r.month_days, array[r.month_day]),
      'repeat_every', r.repeat_every, 'starts_on', r.starts_on, 'ends_on', r.ends_on, 'due_rules', coalesce(r.due_rules, '[]'::jsonb),
      'recipients', coalesce((select jsonb_agg(jsonb_build_object('kind', rr.kind, 'party_id', rr.party_id, 'member_id', rr.member_id,
                                'name', coalesce(nullif(fp.legal_name, ''), fp.cnpj, nullif(fm.name, ''), 'Usuário')) order by coalesce(fp.legal_name, fm.name))
                                from public.fund_routine_recipients rr
                                left join public.funder_parties fp on fp.id = rr.party_id
                                left join public.funder_members fm on fm.id = rr.member_id
                               where rr.routine_id = r.id), '[]'::jsonb)) order by r.created_at)
    from public.fund_notification_routines r where r.funder_id = m.funder_id), '[]'::jsonb);
end $$;
revoke all on function public.partner_notif_routines() from public, anon;
grant execute on function public.partner_notif_routines() to authenticated;

-- Busca de pessoas para a rotina (cedentes e sacados do cadastro do fundo; usuários do fundo). Só administrador do fundo; até 50 por busca.
create or replace function public.partner_notif_recipients(p_kind text, p_q text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); v_q text := nullif(trim(coalesce(p_q, '')), ''); v_like text; v_dig text;
begin
  if coalesce(p_kind, '') not in ('cedente', 'sacado', 'usuario') then raise exception 'invalid_input'; end if;
  if length(coalesce(v_q, '')) > 80 then raise exception 'invalid_input'; end if;
  v_like := '%' || replace(replace(replace(coalesce(v_q, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_dig := regexp_replace(coalesce(v_q, ''), '\D', '', 'g');
  if p_kind = 'usuario' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.nm, 'doc', x.em) order by x.nm, x.id)
      from (select fm.id, coalesce(nullif(fm.name, ''), u.email) as nm, u.email as em
              from public.funder_members fm join auth.users u on u.id = fm.user_id
             where fm.funder_id = m.funder_id and fm.active and (v_q is null or fm.name ilike v_like or u.email ilike v_like)
             order by 2, 1 limit 50) x), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.nm, 'doc', x.cnpj) order by x.nm, x.id)
    from (select fp.id, coalesce(nullif(fp.legal_name, ''), fp.cnpj) as nm, fp.cnpj
            from public.funder_parties fp
           where fp.funder_id = m.funder_id and fp.kind = p_kind
             and (v_q is null or fp.legal_name ilike v_like or (v_dig <> '' and fp.cnpj like '%' || v_dig || '%'))
           order by 2, 1 limit 50) x), '[]'::jsonb);
end $$;
revoke all on function public.partner_notif_recipients(text, text) from public, anon;
grant execute on function public.partner_notif_recipients(text, text) to authenticated;

create or replace function public.partner_notif_routine_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); v_id uuid := nullif(p->>'id','')::uuid; v_tpl uuid := nullif(p->>'template_id','')::uuid;
  v_kind text := coalesce(nullif(p->>'trigger_kind',''), 'date'); v_aud text; v_content text; v_freq text := coalesce(nullif(p->>'frequency',''), 'weekly');
  v_wd int[]; v_hours int[]; v_md int[]; v_rep int := coalesce((p->>'repeat_every')::int, 1); v_start date := nullif(p->>'starts_on','')::date; v_end date := nullif(p->>'ends_on','')::date;
  v_slot text; v_rules jsonb; v_due_hour int := coalesce((p->>'send_hour')::int, 9); x jsonb; v_days int[] := '{}'; v_active boolean := coalesce((p->>'active')::boolean, true);
  v_rid uuid; v_has boolean := p->'recipients' is not null and jsonb_typeof(p->'recipients') <> 'null'; v_pids uuid[] := '{}'; v_mids uuid[] := '{}'; v_pid uuid; v_mid uuid;
begin
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'name_required'; end if;
  if v_kind not in ('date','due') then raise exception 'invalid_input'; end if;
  if v_rep < 1 or v_rep > 12 or (v_start is not null and v_end is not null and v_end < v_start) then raise exception 'invalid_input'; end if;
  if v_tpl is not null and not exists (select 1 from public.fund_notification_templates where id = v_tpl and funder_id = m.funder_id) then raise exception 'not_found'; end if;
  if v_kind = 'due' then
    v_aud := coalesce(nullif(p->>'audience',''), 'sacado'); v_content := 'lembrete_parcela'; v_freq := 'daily';
    if v_aud in ('investidor','originador') then raise exception 'audience_not_allowed'; end if;   -- ainda não há regra do que seria o "título" do investidor
    if v_aud not in ('sacado','cedente','usuario') then raise exception 'invalid_input'; end if;
    if v_aud <> 'sacado' and v_tpl is null and v_active then raise exception 'template_required'; end if;   -- rotina pausada pode ficar sem modelo (ex.: modelo excluído)   -- sacado sem modelo usa os textos de sempre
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
  -- pessoas escolhidas: só do próprio fundo, do tipo do público; até 200; investidor e parceiro não têm escolha
  if v_has then
    if jsonb_typeof(p->'recipients') <> 'array' then raise exception 'invalid_input'; end if;
    if jsonb_array_length(p->'recipients') > 200 then raise exception 'too_many_recipients'; end if;
    if jsonb_array_length(p->'recipients') > 0 and v_aud in ('investidor','originador') then raise exception 'recipients_not_allowed'; end if;
    for x in select * from jsonb_array_elements(p->'recipients') loop
      v_pid := nullif(x->>'party_id','')::uuid; v_mid := nullif(x->>'member_id','')::uuid;
      if v_aud = 'usuario' then
        if v_mid is null or v_pid is not null or not exists (select 1 from public.funder_members fm where fm.id = v_mid and fm.funder_id = m.funder_id) then raise exception 'invalid_recipient'; end if;
        v_mids := v_mids || v_mid;
      else
        if v_pid is null or v_mid is not null or not exists (select 1 from public.funder_parties fp where fp.id = v_pid and fp.funder_id = m.funder_id and fp.kind = v_aud) then raise exception 'invalid_recipient'; end if;
        v_pids := v_pids || v_pid;
      end if;
    end loop;
    v_pids := array(select distinct u from unnest(v_pids) u); v_mids := array(select distinct u from unnest(v_mids) u);
  end if;
  v_slot := public._notif_slot(v_hours);   -- o que já passou hoje não dispara ao salvar
  -- relatório de gestão como anexo mostra a carteira inteira: só para a equipe do fundo
  if v_tpl is not null and v_aud <> 'usuario' and exists (select 1 from public.fund_notification_templates t where t.id = v_tpl
       and split_part(coalesce(t.attachment, ''), ':', 1) in ('operacoes', 'extrato_duplicatas', 'lancamentos', 'tesouraria', 'agenda')) then
    raise exception 'attachment_internal_only';
  end if;
  if v_id is null then
    insert into public.fund_notification_routines (funder_id, name, audience, content, frequency, weekday, month_day, send_hour, template_id, active, trigger_kind, weekdays, send_hours, month_days, repeat_every, starts_on, ends_on, due_rules, last_slot)
    values (m.funder_id, trim(p->>'name'), v_aud, v_content, v_freq, coalesce(v_wd[1], 1), least(coalesce(v_md[1], 1), 28), v_due_hour, v_tpl, v_active, v_kind, v_wd, v_hours, v_md, v_rep, v_start, v_end, v_rules, v_slot)
    returning id into v_rid;
  else
    update public.fund_notification_routines set name = trim(p->>'name'), audience = v_aud, content = v_content, frequency = v_freq, weekday = coalesce(v_wd[1], weekday), month_day = least(coalesce(v_md[1], month_day), 28),
      send_hour = v_due_hour, template_id = v_tpl, active = v_active, trigger_kind = v_kind, weekdays = v_wd, send_hours = v_hours, month_days = v_md, repeat_every = v_rep, starts_on = v_start, ends_on = v_end, due_rules = v_rules,
      last_slot = v_slot
     where id = v_id and funder_id = m.funder_id;
    if not found then raise exception 'not_found'; end if;
    v_rid := v_id;
  end if;
  if v_has then
    delete from public.fund_routine_recipients where routine_id = v_rid;
    insert into public.fund_routine_recipients (routine_id, kind, party_id) select v_rid, v_aud, u from unnest(v_pids) u;
    insert into public.fund_routine_recipients (routine_id, kind, member_id) select v_rid, 'usuario', u from unnest(v_mids) u;
  else
    delete from public.fund_routine_recipients where routine_id = v_rid and kind <> v_aud;   -- trocou o público sem mandar pessoas: as antigas não valem mais
  end if;
  return public.partner_notif_routines();
exception when invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then raise exception 'invalid_input';
end $$;
revoke all on function public.partner_notif_routine_save(jsonb) from public, anon;
grant execute on function public.partner_notif_routine_save(jsonb) to authenticated;

-- "Enviar agora" só vale para rotinas de data; passa por _notif_send (pessoas escolhidas ou não)
create or replace function public.partner_notif_routine_run(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.funder_members := public._partner_admin(); n int; v_kind text;
begin
  select trigger_kind into v_kind from public.fund_notification_routines where id = p_id and funder_id = m.funder_id;
  if not found then raise exception 'not_found'; end if;
  if v_kind = 'due' then raise exception 'use_schedule'; end if;
  n := public._notif_send(p_id);
  update public.fund_notification_routines set last_slot = public._notif_slot(coalesce(send_hours, array[send_hour])) where id = p_id;
  return jsonb_build_object('sent', n);
end $$;
revoke all on function public.partner_notif_routine_run(uuid) from public, anon;
grant execute on function public.partner_notif_routine_run(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------- motores (cron)
-- Rotinas de data: igual à anterior, trocando _notif_run por _notif_send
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
      v_n := v_n + public._notif_send(r.id);
      update public.fund_notification_routines set last_slot = v_slot where id = r.id;
    exception when others then raise warning 'rotina % falhou: %', r.id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;
revoke all on function public.run_notification_routines(timestamptz) from public, anon, authenticated;

-- Lembretes de vencimento. Parte 1 (sacado sem modelo): igual à anterior, agora respeitando as pessoas escolhidas; reenvio barrado por charge_reminders.
-- Parte 2 (com modelo, ou cedente/usuário do fundo): _notif_run_sel, reenvio barrado por fund_routine_sends.
-- O cron chama run_fund_reminders() sem argumento; p_now existe para teste.
drop function if exists public.run_fund_reminders();
create or replace function public.run_fund_reminders(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := (p_now at time zone 'America/Sao_Paulo')::date; v_hour int := extract(hour from (p_now at time zone 'America/Sao_Paulo'))::int; n int := 0;
begin
  for r in select oi.installment_id, f.id as funder_id, i.recipient_cnpj, (v_today - coalesce(rc.due_date, ii.due_date)) as step
           from public.operation_items oi
           join public.operations o on o.id = oi.operation_id and o.status = 'paid'
           join public.funders f on f.id = o.funder_id
           join public.invoice_installments ii on ii.id = oi.installment_id
           join public.invoices i on i.id = ii.invoice_id
           left join public.receivable_charges rc on rc.installment_id = ii.id
           where coalesce(rc.due_date, ii.due_date) between v_today - 90 and v_today + 90   -- janela máxima das regras
             and coalesce(rc.status,'open') = 'open' and (rc.id is null or rc.provider not in ('pix','trio') or rc.public_token is null)
             and exists (select 1 from public._fund_due_rules_for(f.id, i.recipient_cnpj, p_now) x where x.days = (v_today - coalesce(rc.due_date, ii.due_date))) loop
    continue when exists (select 1 from public.charge_reminders where installment_id = r.installment_id and step = r.step);
    continue when exists (select 1 from public.buybacks where installment_id = r.installment_id and status = 'paid');
    begin
      if public._fund_remind(r.installment_id, r.step, null, (select x.kind from public._fund_due_rules_for(r.funder_id, r.recipient_cnpj, p_now) x where x.days = r.step limit 1)) then n := n + 1; end if;
    exception when others then raise warning 'lembrete da parcela % falhou: %', r.installment_id, sqlerrm;
    end;
  end loop;
  for r in select id from public.fund_notification_routines
            where trigger_kind = 'due' and active and (audience <> 'sacado' or template_id is not null) and send_hour <= v_hour
              and (starts_on is null or starts_on <= v_today) and (ends_on is null or ends_on >= v_today) loop
    begin
      n := n + public._notif_run_sel(r.id, p_now);
    exception when others then raise warning 'rotina % falhou: %', r.id, sqlerrm;
    end;
  end loop;
  delete from public.fund_routine_sends where sent_at < p_now - interval '180 days';   -- o controle só importa no mesmo dia; guarda 180 dias para conferência
  return n;
end $$;
revoke all on function public.run_fund_reminders(timestamptz) from public, anon, authenticated;
