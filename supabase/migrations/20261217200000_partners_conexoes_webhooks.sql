-- Partners · Conexões › Etapa 2, parte 1: WEBHOOKS DE SAÍDA do fundo · APLICADA em produção em 18/12/2026 com o OK do Yuri (edge function partners-webhooks publicada em 18/12 sem segredo e sem agendador). Função de borda (NÃO publicada): supabase/functions/partners-webhooks.
-- Aplicar só em branch/local e, em produção, só com OK explícito do Yuri. Reversão: supabase/rollback/20261217_conexoes_webhooks_reverter.sql.
-- Teste local: scripts/partners-local/webhooks-run.sh. Documentação: docs/agente/partners/conexoes-webhooks.md. Depende de 20261216100000 (_api_op_start/_api_op_end).
--
-- NÃO é o motor de eventos dos parceiros da Lottus (api_events/_api_emit/bo_api_*): nada disso é lido nem tocado (os corpos só existem em produção; ver "consultas de leitura" na doc).
-- O QUE MUDA
--   1) funder_webhooks (UM por fundo): url https, segredo no Vault (secret_id; o valor nunca fica na tabela), eventos assinados, ativo, falhas consecutivas, auto-desativa após 10 falhas seguidas.
--   2) funder_webhook_events: fila (pending/delivered/failed/skipped), tentativas, próxima tentativa, último HTTP e código de erro curto (nunca o corpo da resposta), retenção de 30 dias (_fwh_purge).
--   3) Gatilhos (só enfileiram; AFTER; nada do comportamento das tabelas muda):
--        operations              AFTER UPDATE OF status  WHEN status mudou para paid/settled   -> operation.paid / operation.settled
--        debenture_subscriptions AFTER INSERT            WHEN status = 'paid'                  -> debenture_series.subscription_paid
--                                AFTER UPDATE OF status  WHEN mudou para 'paid'                -> debenture_series.subscription_paid
--      Minimização do risco: WHEN do gatilho (a função só roda na mudança relevante), 1ª consulta por índice único (funder_id) e saída imediata se o fundo não tem webhook ativo para o evento,
--      bloco EXCEPTION que engole qualquer falha de enfileirar (um erro aqui NUNCA desfaz o pagamento/liquidação), sem ler nada além da linha NEW. O corpo do evento é montado no despacho, não no gatilho.
--      Evento entra com 15 s de atraso: o fluxo de pagamento ajusta paid_at DEPOIS de mudar o status; o atraso (e a montagem no despacho) evita enviar data antiga.
--   4) RPCs Partners (só admin do fundo): partner_webhook_get/save/rotate_secret/test_send/events_list. Segredo ('whsec_' + 48 hex) devolvido UMA vez (criação e rotação).
--   5) Internas só service_role (despachante): _fwh_due(limit), _fwh_secret(id), _fwh_result(id,status,error,http), _fwh_purge(); auxiliares _fwh_url_check, _fwh_build, _fwh_enqueue.
-- DECISÕES / SUPOSIÇÕES
--   * Entrega "pelo menos uma vez": o receptor deduplica por id do evento (cabeçalho Lottus-Event-Id). Uma operação que vá paid -> approved -> paid gera 2 eventos.
--   * Backoff: tentativas 1..6 com espera de 30 s, 2 min, 10 min, 1 h, 6 h; depois status 'failed'. Evento de teste: 1 tentativa.
--   * Rotação troca o segredo na hora (sem período de dois segredos): avisar o receptor antes.
--   * valor_atualizado NÃO vai no evento (exige identidade de membro; para operação paga/liquidada o dado de interesse é o fato, não o cálculo).
--   * Vault: usa vault.create_secret/update_secret e vault.decrypted_secrets (extensão supabase_vault, conferida no bloco 0).
-- Sem BEGIN/COMMIT. Não idempotente na tabela (create table falha se já existir, de propósito).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text;
begin
  if to_regclass('public.funder_webhooks') is not null then raise exception 'pre_check: funder_webhooks já existe (migração já aplicada?)'; end if;
  foreach v_fn in array array['public._partner_admin()', 'public._api_op_start(public.operations)', 'public._api_op_end(uuid)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada (aplicar 20261216100000 antes)', v_fn; end if;
  end loop;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'vault' and p.proname = 'create_secret')
     or not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'vault' and p.proname = 'update_secret')
     or to_regclass('vault.decrypted_secrets') is null then
    raise exception 'pre_check: Vault (vault.create_secret/update_secret/decrypted_secrets) indisponível';
  end if;
  foreach v_col in array array['funders.id', 'funder_members.id', 'funder_changes.funder_id', 'funder_changes.member_id', 'funder_changes.action', 'funder_changes.details',
      'operations.id', 'operations.funder_id', 'operations.company_id', 'operations.instrument', 'operations.status', 'operations.paid_at', 'operations.settled_at',
      'operations.gross_amount', 'operations.net_amount', 'operations.monthly_rate', 'companies.id', 'companies.legal_name', 'companies.cnpj',
      'debenture_series.id', 'debenture_series.funder_id', 'debenture_series.kind', 'debenture_series.emission', 'debenture_series.series',
      'debenture_subscriptions.id', 'debenture_subscriptions.series_id', 'debenture_subscriptions.amount', 'debenture_subscriptions.quantity', 'debenture_subscriptions.unit_price',
      'debenture_subscriptions.pay_date', 'debenture_subscriptions.created_at', 'debenture_subscriptions.status'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
end $$;

-- 1) Tabelas -----------------------------------------------------------------------------------------------------------------------------------
create table public.funder_webhooks (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null unique references public.funders (id) on delete cascade,      -- UNIQUE = 1 webhook por fundo e índice da FK
  url text not null check (char_length(url) between 12 and 500),
  secret_id uuid not null,                                                               -- id em vault.secrets (sem FK: outro schema). O valor nunca é gravado aqui
  secret_last4 text not null check (secret_last4 ~ '^[0-9a-f]{4}$'),
  secret_rotated_at timestamptz,
  events text[] not null check (cardinality(events) >= 1 and events <@ array['operation.paid', 'operation.settled', 'debenture_series.subscription_paid']::text[]),
  active boolean not null default true,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  disabled_reason text check (disabled_reason is null or disabled_reason = 'auto_failures'),
  disabled_at timestamptz,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_status integer,
  last_error text check (last_error is null or last_error ~ '^[a-z0-9_]{1,40}$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
alter table public.funder_webhooks enable row level security;                            -- sem política: ninguém lê nem escreve direto
revoke all on table public.funder_webhooks from public, anon, authenticated;
comment on table public.funder_webhooks is 'Webhook de saída do fundo (Partners > Conexões). Segredo no Vault. Escrita só por partner_webhook_save/rotate_secret e pelo despachante (_fwh_result).';

create table public.funder_webhook_events (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.funder_webhooks (id) on delete cascade,
  funder_id uuid not null references public.funders (id) on delete cascade,
  type text not null check (type in ('operation.paid', 'operation.settled', 'debenture_series.subscription_paid', 'webhook.test')),
  entity_id uuid,                                                                        -- operação ou aporte (sem FK: o evento sobrevive à entidade; o despacho confere)
  is_test boolean not null default false,
  payload jsonb,                                                                         -- envelope montado no 1º despacho e congelado (retentativas idênticas)
  status text not null default 'pending' check (status in ('pending', 'delivered', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  last_http integer,
  last_error text check (last_error is null or last_error ~ '^[a-z0-9_]{1,40}$'),        -- só código curto; nunca corpo de resposta
  created_at timestamptz not null default now(),
  delivered_at timestamptz);
create index funder_webhook_events_webhook_idx on public.funder_webhook_events (webhook_id, created_at desc);
create index funder_webhook_events_funder_idx on public.funder_webhook_events (funder_id);
create index funder_webhook_events_due_idx on public.funder_webhook_events (next_attempt_at) where status = 'pending';
create index funder_webhook_events_created_idx on public.funder_webhook_events (created_at);          -- retenção
alter table public.funder_webhook_events enable row level security;
revoke all on table public.funder_webhook_events from public, anon, authenticated;
comment on table public.funder_webhook_events is 'Fila de eventos de saída. Retenção de 30 dias (_fwh_purge). Sem corpo de resposta do receptor.';

-- 2) Auxiliares internos -----------------------------------------------------------------------------------------------------------------------
create or replace function public._fwh_events() returns text[] language sql immutable set search_path to '' as $function$
  select array['operation.paid', 'operation.settled', 'debenture_series.subscription_paid']::text[];
$function$;

-- Validação SSRF da URL (texto). Devolve NULL se ok, senão o código do erro. A checagem de DNS/IP resolvido é da função de borda (aqui não há DNS).
create or replace function public._fwh_url_check(p_url text) returns text language plpgsql immutable set search_path to '' as $function$
declare v text := p_url; v_rest text; v_auth text; v_host text; v_port text;
begin
  if v is null or char_length(v) > 500 or char_length(v) < 12 or v !~ '^[\x21-\x7e]+$' or position(E'\\' in v) > 0 or position('#' in v) > 0 then return 'invalid_url'; end if;
  if lower(left(v, 8)) <> 'https://' then return 'url_not_https'; end if;
  v_rest := substr(v, 9);
  if v_rest ~ '^[^/?#]*@' then return 'url_credentials'; end if;
  v_auth := substring(v_rest from '^[^/?#]*');
  if v_auth = '' then return 'invalid_url'; end if;
  if v_auth ~ '^\[' or (char_length(v_auth) - char_length(replace(v_auth, ':', ''))) > 1 then return 'url_ip_literal'; end if;   -- IPv6 literal
  v_host := lower(split_part(v_auth, ':', 1));
  if position(':' in v_auth) > 0 then
    v_port := substr(v_auth, position(':' in v_auth) + 1);
    if v_port !~ '^[0-9]*$' then return 'invalid_url'; end if;
    if v_port not in ('', '443') then return 'url_bad_port'; end if;
  end if;
  if v_host ~ '^[0-9.]+$' or v_host ~ '^0x[0-9a-f.]*$' then return 'url_ip_literal'; end if;                                  -- IPv4 (decimal, parcial, hex)
  if char_length(v_host) > 253 or position('.' in v_host) = 0 then return 'url_private_host'; end if;                          -- localhost e nomes de uma etiqueta só
  if v_host !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$' then return 'invalid_url'; end if;
  if v_host ~ '(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|invalid|example|onion|arpa)$'
     or v_host ~ '(^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$' then return 'url_private_host'; end if;
  return null;
end $function$;

-- Envelope do evento (versionado). Dados = mesmos campos pt-BR de /v1/operacoes e /v1/series (menos valor_atualizado). Filtra SEMPRE pelo fundo do webhook.
create or replace function public._fwh_build(p_funder uuid, p_event uuid, p_type text, p_entity uuid, p_created timestamptz) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_data jsonb;
begin
  if p_type in ('operation.paid', 'operation.settled') then
    select jsonb_build_object('id', o.id, 'cedente', c.legal_name, 'cnpj', c.cnpj, 'instrumento', o.instrument::text, 'situacao', o.status::text,
             'data_inicio', public._api_op_start(o), 'data_fim', case when public._api_op_end(o.id) < date '2099-01-01' then public._api_op_end(o.id) end,
             'data_pagamento', (o.paid_at at time zone 'America/Sao_Paulo')::date, 'data_liquidacao', (o.settled_at at time zone 'America/Sao_Paulo')::date,
             'valor_bruto', o.gross_amount, 'valor_liquido', o.net_amount, 'taxa_mensal', o.monthly_rate) into v_data
      from public.operations o left join public.companies c on c.id = o.company_id where o.id = p_entity and o.funder_id = p_funder;
  elsif p_type = 'debenture_series.subscription_paid' then
    select jsonb_build_object('id', b.id, 'serie_id', s.id, 'emissao', s.emission, 'serie', s.series, 'tipo', s.kind::text, 'situacao', b.status::text,
             'valor', b.amount, 'quantidade', b.quantity, 'pu', b.unit_price, 'data_pagamento', coalesce(b.pay_date, (b.created_at at time zone 'America/Sao_Paulo')::date)) into v_data
      from public.debenture_subscriptions b join public.debenture_series s on s.id = b.series_id where b.id = p_entity and s.funder_id = p_funder;
  end if;
  if v_data is null then return null; end if;
  return jsonb_build_object('id', p_event, 'type', p_type, 'version', 'v1', 'created_at', p_created, 'data', v_data);
end $function$;

-- Enfileira para o webhook ativo do fundo que assina o tipo. Chamada só pelos gatilhos.
create or replace function public._fwh_enqueue(p_funder uuid, p_type text, p_entity uuid) returns void language plpgsql volatile security definer set search_path to '' as $function$
begin
  if p_funder is null then return; end if;
  insert into public.funder_webhook_events (webhook_id, funder_id, type, entity_id, next_attempt_at)
  select w.id, w.funder_id, p_type, p_entity, now() + interval '15 seconds'
    from public.funder_webhooks w where w.funder_id = p_funder and w.active and p_type = any (w.events);
end $function$;

-- 3) Gatilhos (só enfileiram) ------------------------------------------------------------------------------------------------------------------
create or replace function public._fwh_trg_operation() returns trigger language plpgsql volatile security definer set search_path to '' as $function$
begin
  begin
    perform public._fwh_enqueue(new.funder_id, case new.status::text when 'paid' then 'operation.paid' else 'operation.settled' end, new.id);
  exception when others then
    raise warning '_fwh_trg_operation: falha ao enfileirar (sqlstate %)', sqlstate;      -- nunca desfaz o pagamento/liquidação
  end;
  return null;
end $function$;

create or replace function public._fwh_trg_subscription() returns trigger language plpgsql volatile security definer set search_path to '' as $function$
begin
  begin
    perform public._fwh_enqueue((select s.funder_id from public.debenture_series s where s.id = new.series_id), 'debenture_series.subscription_paid', new.id);
  exception when others then
    raise warning '_fwh_trg_subscription: falha ao enfileirar (sqlstate %)', sqlstate;
  end;
  return null;
end $function$;

create trigger fwh_operation_status after update of status on public.operations
  for each row when (old.status is distinct from new.status and new.status::text in ('paid', 'settled')) execute function public._fwh_trg_operation();
create trigger fwh_subscription_insert after insert on public.debenture_subscriptions
  for each row when (new.status::text = 'paid') execute function public._fwh_trg_subscription();
create trigger fwh_subscription_status after update of status on public.debenture_subscriptions
  for each row when (old.status is distinct from new.status and new.status::text = 'paid') execute function public._fwh_trg_subscription();

-- 4) RPCs Partners (admin do fundo) ------------------------------------------------------------------------------------------------------------
create or replace function public._fwh_public(w public.funder_webhooks) returns jsonb language sql immutable set search_path to '' as $function$
  select jsonb_build_object('id', w.id, 'url', w.url, 'events', to_jsonb(w.events), 'active', w.active, 'secret_last4', w.secret_last4, 'secret_rotated_at', w.secret_rotated_at,
    'consecutive_failures', w.consecutive_failures, 'disabled_reason', w.disabled_reason, 'disabled_at', w.disabled_at, 'last_success_at', w.last_success_at,
    'last_failure_at', w.last_failure_at, 'last_status', w.last_status, 'last_error', w.last_error, 'created_at', w.created_at, 'updated_at', w.updated_at);
$function$;

create or replace function public.partner_webhook_get() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); w public.funder_webhooks;
begin
  select * into w from public.funder_webhooks where funder_id = m.funder_id;
  return jsonb_build_object('max_failures', 10, 'available_events', to_jsonb(public._fwh_events()), 'configured', found, 'webhook', case when w.id is not null then public._fwh_public(w) end);
end $function$;

create or replace function public.partner_webhook_save(p_url text, p_events text[], p_active boolean default true) returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); w public.funder_webhooks; v_url text := btrim(coalesce(p_url, '')); v_err text; v_ev text[]; v_secret text; v_sid uuid; v_active boolean := coalesce(p_active, true);
begin
  v_err := public._fwh_url_check(v_url);
  if v_err is not null then raise exception '%', v_err; end if;
  if p_events is null or cardinality(p_events) = 0 then raise exception 'no_events'; end if;
  if exists (select 1 from unnest(p_events) x where x is null or not (x = any (public._fwh_events()))) then raise exception 'invalid_events'; end if;
  select array_agg(distinct x order by x) into v_ev from unnest(p_events) x;
  perform 1 from public.funders where id = m.funder_id for update;                      -- serializa o salvar do mesmo fundo
  select * into w from public.funder_webhooks where funder_id = m.funder_id for update;
  if not found then
    v_secret := 'whsec_' || substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 48);
    v_sid := vault.create_secret(v_secret, 'fwh_' || m.funder_id::text, 'Webhook de saída do fundo');
    insert into public.funder_webhooks (funder_id, url, secret_id, secret_last4, events, active, created_by)
    values (m.funder_id, v_url, v_sid, right(v_secret, 4), v_ev, v_active, auth.uid()) returning * into w;
  else
    update public.funder_webhooks set url = v_url, events = v_ev, active = v_active, updated_at = now(),
           consecutive_failures = case when v_active and not w.active then 0 else w.consecutive_failures end,
           disabled_reason = case when v_active then null else w.disabled_reason end, disabled_at = case when v_active then null else w.disabled_at end
     where id = w.id returning * into w;
    update public.funder_webhook_events e set status = 'skipped', last_error = 'event_unsubscribed' where e.webhook_id = w.id and e.status = 'pending' and not e.is_test and not (e.type = any (w.events));
    if not v_active then
      update public.funder_webhook_events e set status = 'skipped', last_error = 'webhook_disabled' where e.webhook_id = w.id and e.status = 'pending' and not e.is_test;
    end if;
  end if;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'webhook_saved', jsonb_build_object('webhook_id', w.id, 'events', to_jsonb(w.events), 'active', w.active, 'created', v_secret is not null));
  return jsonb_build_object('ok', true, 'created', v_secret is not null, 'secret', v_secret, 'webhook', public._fwh_public(w));
end $function$;

create or replace function public.partner_webhook_rotate_secret() returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); w public.funder_webhooks; v_secret text;
begin
  select * into w from public.funder_webhooks where funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  v_secret := 'whsec_' || substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 48);
  perform vault.update_secret(w.secret_id, v_secret);
  update public.funder_webhooks set secret_last4 = right(v_secret, 4), secret_rotated_at = now(), updated_at = now() where id = w.id;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'webhook_secret_rotated', jsonb_build_object('webhook_id', w.id));
  return jsonb_build_object('ok', true, 'secret', v_secret, 'secret_last4', right(v_secret, 4));
end $function$;

create or replace function public.partner_webhook_test_send() returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); w public.funder_webhooks; v_id uuid := gen_random_uuid(); v_at timestamptz := now();
begin
  select * into w from public.funder_webhooks where funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if (select count(*) from public.funder_webhook_events e where e.webhook_id = w.id and e.is_test and e.created_at > v_at - interval '1 minute') >= 3 then raise exception 'too_many_tests'; end if;
  insert into public.funder_webhook_events (id, webhook_id, funder_id, type, is_test, payload, next_attempt_at, created_at)
  values (v_id, w.id, w.funder_id, 'webhook.test', true,
          jsonb_build_object('id', v_id, 'type', 'webhook.test', 'version', 'v1', 'created_at', v_at, 'data', jsonb_build_object('teste', true, 'mensagem', 'Evento de teste da Lottus Partners')), v_at, v_at);
  return jsonb_build_object('ok', true, 'event_id', v_id);
end $function$;

create or replace function public.partner_webhook_events_list(p_limit integer default 50) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); w uuid; v_lim int := least(greatest(coalesce(p_limit, 50), 1), 50);
begin
  select id into w from public.funder_webhooks where funder_id = m.funder_id;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'type', x.type, 'is_test', x.is_test, 'status', x.status, 'attempts', x.attempts, 'created_at', x.created_at,
                    'delivered_at', x.delivered_at, 'next_attempt_at', case when x.status = 'pending' then x.next_attempt_at end, 'last_http', x.last_http, 'last_error', x.last_error) order by x.created_at desc, x.id)
                   from (select * from public.funder_webhook_events e where e.webhook_id = w order by e.created_at desc, e.id limit v_lim) x), '[]'::jsonb);
end $function$;

-- 5) Despachante (service_role) ----------------------------------------------------------------------------------------------------------------
-- Reserva eventos vencidos (SKIP LOCKED, concessão de 2 min), conta a tentativa, monta o envelope se faltar e devolve [{id, webhook_id, url, type, attempts, payload}].
create or replace function public._fwh_due(p_limit integer default 20) returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare r record; v_out jsonb := '[]'::jsonb; v_pl jsonb; v_lim int := least(greatest(coalesce(p_limit, 20), 1), 100);
begin
  for r in
    with c as (select e.id from public.funder_webhook_events e join public.funder_webhooks w on w.id = e.webhook_id
                where e.status = 'pending' and e.next_attempt_at <= now() and (w.active or e.is_test)
                order by e.next_attempt_at, e.id limit v_lim for update of e skip locked)
    update public.funder_webhook_events e set attempts = e.attempts + 1, next_attempt_at = now() + interval '2 minutes'
      from c where e.id = c.id returning e.id, e.webhook_id, e.funder_id, e.type, e.entity_id, e.payload, e.attempts, e.created_at
  loop
    v_pl := coalesce(r.payload, public._fwh_build(r.funder_id, r.id, r.type, r.entity_id, r.created_at));
    if v_pl is null then
      update public.funder_webhook_events set status = 'failed', last_error = 'entity_gone' where id = r.id;
      continue;
    end if;
    if r.payload is null then update public.funder_webhook_events set payload = v_pl where id = r.id; end if;
    v_out := v_out || jsonb_build_object('id', r.id, 'webhook_id', r.webhook_id, 'url', (select w.url from public.funder_webhooks w where w.id = r.webhook_id), 'type', r.type, 'attempts', r.attempts, 'payload', v_pl);
  end loop;
  return v_out;
end $function$;

create or replace function public._fwh_secret(p_webhook uuid) returns text language sql stable security definer set search_path to '' as $function$
  select d.decrypted_secret from public.funder_webhooks w join vault.decrypted_secrets d on d.id = w.secret_id where w.id = p_webhook;
$function$;

-- Resultado de uma tentativa. p_status: 'delivered' | 'retry' (falha que vale repetir) | 'failed' (falha definitiva). p_error: código curto (sanitizado); nunca corpo.
create or replace function public._fwh_result(p_id uuid, p_status text, p_error text default null, p_http integer default null) returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare e public.funder_webhook_events; v_err text; v_http int := case when p_http between 100 and 599 then p_http end; w public.funder_webhooks;
  c_max_attempts constant int := 6; c_max_failures constant int := 10; v_wait interval[] := array['30 seconds', '2 minutes', '10 minutes', '1 hour', '6 hours']::interval[];
begin
  if p_status not in ('delivered', 'retry', 'failed') then raise exception 'invalid_status'; end if;
  v_err := nullif(left(regexp_replace(lower(coalesce(p_error, '')), '[^a-z0-9_]', '_', 'g'), 40), '');
  select * into e from public.funder_webhook_events where id = p_id for update;
  if not found or e.status <> 'pending' then return jsonb_build_object('ok', false, 'ignored', true); end if;
  if p_status = 'delivered' then
    update public.funder_webhook_events set status = 'delivered', delivered_at = now(), last_http = v_http, last_error = null where id = e.id;
    update public.funder_webhooks set consecutive_failures = 0, last_success_at = now(), last_status = v_http, last_error = null where id = e.webhook_id;
    return jsonb_build_object('ok', true, 'status', 'delivered');
  end if;
  v_err := coalesce(v_err, 'error');
  if p_status = 'failed' or e.is_test or e.attempts >= c_max_attempts then
    update public.funder_webhook_events set status = 'failed', last_http = v_http, last_error = v_err where id = e.id;
  else
    update public.funder_webhook_events set next_attempt_at = now() + v_wait[least(e.attempts, 5)], last_http = v_http, last_error = v_err where id = e.id;
  end if;
  update public.funder_webhooks set consecutive_failures = consecutive_failures + 1, last_failure_at = now(), last_status = v_http, last_error = v_err
   where id = e.webhook_id returning * into w;
  if w.active and w.consecutive_failures >= c_max_failures then
    update public.funder_webhooks set active = false, disabled_reason = 'auto_failures', disabled_at = now(), updated_at = now() where id = w.id;
    update public.funder_webhook_events x set status = 'skipped', last_error = 'webhook_disabled' where x.webhook_id = w.id and x.status = 'pending' and not x.is_test;
    return jsonb_build_object('ok', true, 'status', 'failed', 'webhook_disabled', true);
  end if;
  return jsonb_build_object('ok', true, 'status', case when p_status = 'failed' or e.is_test or e.attempts >= c_max_attempts then 'failed' else 'retry' end);
end $function$;

-- Retenção: apaga eventos com mais de 30 dias (em lotes de 1000). A função de borda chama a cada execução.
create or replace function public._fwh_purge() returns integer language plpgsql volatile security definer set search_path to '' as $function$
declare n int;
begin
  delete from public.funder_webhook_events where id in (select id from public.funder_webhook_events where created_at < now() - interval '30 days' order by created_at limit 1000);
  get diagnostics n = row_count;
  return n;
end $function$;

-- 6) Grants ------------------------------------------------------------------------------------------------------------------------------------
revoke execute on function public.partner_webhook_get(), public.partner_webhook_save(text, text[], boolean), public.partner_webhook_rotate_secret(), public.partner_webhook_test_send(), public.partner_webhook_events_list(integer) from public, anon;
grant execute on function public.partner_webhook_get(), public.partner_webhook_save(text, text[], boolean), public.partner_webhook_rotate_secret(), public.partner_webhook_test_send(), public.partner_webhook_events_list(integer) to authenticated;
revoke execute on function public._fwh_events(), public._fwh_url_check(text), public._fwh_build(uuid, uuid, text, uuid, timestamptz), public._fwh_enqueue(uuid, text, uuid), public._fwh_public(public.funder_webhooks),
  public._fwh_due(integer), public._fwh_secret(uuid), public._fwh_result(uuid, text, text, integer), public._fwh_purge(), public._fwh_trg_operation(), public._fwh_trg_subscription() from public, anon, authenticated;
grant execute on function public._fwh_events(), public._fwh_url_check(text), public._fwh_build(uuid, uuid, text, uuid, timestamptz), public._fwh_enqueue(uuid, text, uuid), public._fwh_public(public.funder_webhooks),
  public._fwh_due(integer), public._fwh_secret(uuid), public._fwh_result(uuid, text, text, integer), public._fwh_purge() to service_role;
