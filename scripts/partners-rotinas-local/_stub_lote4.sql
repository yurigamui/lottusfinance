-- Stubs do lote 4 (rotinas com destinatários): reproduzem, em Postgres local, o que a produção tem e o repositório não (ver docs/agente/partners/ref-producao-notificacoes.md).
create schema if not exists auth;
create table auth.users (id uuid primary key, email text);
alter table public.funders add column trade_name text;
alter table public.funder_members add column user_id uuid, add column name text, add column active boolean not null default true;
create table public.funder_parties (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders on delete cascade, kind text not null, legal_name text, cnpj text, email text, representatives jsonb);
alter table public.fund_notification_templates add column name text, add column subject text, add column body text, add column kind text not null default 'email';
create table public.app_settings (id int primary key, notice_from text);
insert into public.app_settings values (1, 'Lottus <aviso@exemplo.test>');
alter table public.receivable_charges add column provider text, add column public_token text;
create table public.buybacks (installment_id uuid, status text);
create table public.charge_reminders (installment_id uuid not null, step int not null, email text, email_log_id uuid, unique (installment_id, step));
create table public.remind_log (installment_id uuid, step int, kind text, at timestamptz default now());
-- lembrete antigo do sacado: grava o passo em charge_reminders e registra a chamada (o texto real vive em produção)
create function public._fund_remind(p_installment uuid, p_step int, p_log_step int default null, p_kind text default null) returns boolean language plpgsql as $$
begin insert into public.remind_log (installment_id, step, kind) values (p_installment, p_step, p_kind); insert into public.charge_reminders (installment_id, step, email) values (p_installment, p_step, 'x@x') on conflict do nothing; return true; end $$;
create function public._html_escape(p text) returns text language sql immutable as $$ select replace(replace(replace(replace(replace(coalesce(p,''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;') $$;
create function public._brl(p numeric) returns text language sql immutable as $$ select 'R$ ' || replace(replace(replace(to_char(coalesce(p,0), 'FM999,999,990.00'), ',', '#'), '.', ','), '#', '.') $$;
create function public._email_html(p_title text, p_paras text[]) returns text language sql immutable as $$ select '<h1>' || p_title || '</h1><p>' || array_to_string(p_paras, '</p><p>') || '</p>' $$;
create table public.email_pause (paused boolean not null);
insert into public.email_pause values (false);
create table public.sent_log (id bigserial primary key, to_email text, subject text, html text, txt text, kind text, meta jsonb, att jsonb, status text, at timestamptz default now());
-- porta única de envio: modo de ambientação grava "paused"; e-mail 'falha@exemplo.test' simula erro do provedor quando test.fail = 'on'
create function public._send_email_att(p_to text, p_subject text, p_html text, p_text text, p_kind text, p_meta jsonb, p_from text, p_x boolean, p_att jsonb) returns bigint language plpgsql as $$
declare v bigint;
begin
  if current_setting('test.fail', true) = 'on' and p_to = 'falha@exemplo.test' then raise exception 'provedor fora do ar'; end if;
  insert into public.sent_log (to_email, subject, html, txt, kind, meta, att, status) values (p_to, p_subject, p_html, p_text, p_kind, p_meta, p_att, case when (select paused from public.email_pause) then 'paused' else 'sent' end) returning id into v;
  return v;
end $$;
create function public._notif_seed(p_funder uuid) returns void language plpgsql as $$
begin
  insert into public.fund_notification_templates (funder_id, name, subject, body)
  select p_funder, n, n || ' · {{fundo}}', 'Olá, {{nome}}' || E'\n' || '{{periodo}}: {{qtd}} parcelas, {{total}}' || E'\n' || '{{lista}}'
    from (values ('Vencimentos da semana'), ('Parcelas vencidas'), ('Resumo da carteira')) v(n)
   where not exists (select 1 from public.fund_notification_templates x where x.funder_id = p_funder and x.name = v.n);
end $$;
