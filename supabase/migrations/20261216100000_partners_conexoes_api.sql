-- Partners · Conexões › Etapa 1: "API do fundo" (chaves de API de LEITURA para o fundo exportar dados a sistemas externos) · APLICADA em produção em 14/12/2026 com o OK do Yuri.
-- Aplicar só em branch/local e, em produção, só com OK explícito do Yuri. Reversão: supabase/rollback/20261216_conexoes_api_reverter.sql.
-- Teste local: scripts/partners-local/conexoes-run.sh. Documentação: docs/agente/partners/conexoes-api.md. Função de borda (NÃO publicada): supabase/functions/partners-api.
--
-- NÃO É api_partners/api_keys/bo_api_* (API dos parceiros da Lottus): nada disso é tocado. Chave bancária e webhook_token do fundo também não.
-- O QUE MUDA
--   1) Tabela public.funder_api_keys (hash-only, prefixo + últimos 4 para identificar, escopo 'read', validade opcional, revogação, janela simples de limite de uso). RLS ligado, sem política, sem grant.
--   2) RPCs Partners (só admin do fundo, _partner_admin()): partner_api_keys_list(), partner_api_key_create(p_name, p_days), partner_api_key_revoke(p_id).
--      A chave completa ('lp_live_' + 48 hex) é devolvida UMA vez, na criação. Máx. 10 chaves ativas por fundo (revogadas e vencidas não contam).
--      Auditoria em funder_changes ('api_key_created', 'api_key_revoked'): só id e nome da chave (nunca a chave, o hash ou o prefixo).
--   3) public.fund_api_call(p_key, p_resource, p_params): SÓ service_role (função de borda partners-api). Autentica pelo hash, aplica limite de uso (120/min por chave),
--      atualiza last_used_at e devolve jsonb de UM recurso do fundo DONO da chave: 'operacoes', 'series' ou 'perfil'. Nunca devolve hash, chave bancária, token ou outro fundo.
-- DECISÕES / SUPOSIÇÕES (ver também a doc)
--   * VALOR ATUALIZADO das operações: _op_updated_value(op) exige auth.uid() membro ativo do fundo e (nota comercial) chama partner_operation_note -> _partner(). Para reutilizar a MESMA
--     lógica sem tocar nelas, a função interna _api_updated_values(funder, ids) assume, SÓ dentro da transação e só durante o cálculo, a identidade de um membro ativo que pertença SÓ ao fundo dono da chave (porque _partner() ordena por partner_prefs; membro em 2 fundos é ignorado; sem membro elegível o valor sai nulo)
--     (set_config local de request.jwt.claim.sub, restaurado ao fim). Para trocar por "sempre null" basta recriar essa única função. Se _partner() em produção ainda exigir aal2, o valor sai
--     null com motivo 'erro' (degradação segura, nada quebra). Parâmetro updated=false desliga o cálculo.
--   * Operações expostas: status approved, paid e settled (conservador: não expõe pedidos ainda em análise/recusados). Ajustar só em _api_ops_statuses().
--   * Notificação/auditoria: grava direto em funder_changes (mesmas colunas usadas pela migração 20261215100000), sem depender da assinatura de _funder_change.
-- Sem BEGIN/COMMIT. Não idempotente na tabela (create table falha se já existir, de propósito).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
declare v_fn text; v_col text;
begin
  if to_regclass('public.funder_api_keys') is not null then raise exception 'pre_check: funder_api_keys já existe (migração já aplicada?)'; end if;
  foreach v_fn in array array['public._partner()', 'public._partner_admin()', 'public._sha256(text)', 'public._today_br()', 'public._op_updated_value(uuid,date)',
      'public._series_integralized_value(uuid,date)', 'public._series_pu(uuid,date)'] loop
    if to_regprocedure(v_fn) is null then raise exception 'pre_check: função % não encontrada', v_fn; end if;
  end loop;
  foreach v_col in array array['funders.id', 'funders.trade_name', 'funders.legal_name', 'funder_members.id', 'funder_members.funder_id', 'funder_members.user_id', 'funder_members.active', 'funder_members.is_admin',
      'operation_note_terms.operation_id', 'operation_note_terms.issue_date', 'operation_note_terms.maturity_date', 'operation_items.operation_id', 'operation_items.installment_id', 'invoice_installments.id', 'invoice_installments.due_date',
      'funder_changes.funder_id', 'funder_changes.member_id', 'funder_changes.action', 'funder_changes.details',
      'operations.id', 'operations.funder_id', 'operations.company_id', 'operations.instrument', 'operations.status', 'operations.start_date', 'operations.paid_at', 'operations.paid_at', 'operations.settled_at',
      'operations.gross_amount', 'operations.net_amount', 'operations.monthly_rate', 'operations.created_at', 'companies.id', 'companies.legal_name', 'companies.cnpj',
      'debenture_series.id', 'debenture_series.funder_id', 'debenture_series.kind', 'debenture_series.emission', 'debenture_series.series', 'debenture_series.indexer', 'debenture_series.rate',
      'debenture_series.rate_unit', 'debenture_series.maturity', 'debenture_series.status', 'debenture_series.issue_date', 'debenture_series.total_amount', 'debenture_series.unit_price', 'debenture_series.created_at',
      'debenture_subscriptions.series_id', 'debenture_subscriptions.amount', 'debenture_subscriptions.status'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(v_col, '.', 1) and column_name = split_part(v_col, '.', 2)) then
      raise exception 'pre_check: coluna % não encontrada', v_col;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funder_changes' and column_name = 'member_id' and is_nullable = 'NO') then
    raise exception 'pre_check: funder_changes.member_id é NOT NULL';
  end if;
end $$;

-- 1) Tabela ------------------------------------------------------------------------------------------------------------------------------------
create table public.funder_api_keys (
  id uuid primary key default gen_random_uuid(),
  funder_id uuid not null references public.funders (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60 and name !~ '[<>\u0001-\u001f]'),
  prefix text not null check (prefix ~ '^lp_live_[0-9a-f]{4}$'),          -- 'lp_live_' + 4 primeiros hex: só para o admin reconhecer a chave
  key_hash text not null unique check (key_hash <> ''),                    -- sha256 da chave inteira; a chave nunca é guardada. UNIQUE = índice da autenticação
  last4 text not null check (last4 ~ '^[0-9a-f]{4}$'),
  scopes text[] not null default array['read']::text[] check (cardinality(scopes) >= 1 and scopes <@ array['read']::text[]),
  expires_at timestamptz,
  created_by uuid,                                                          -- auth.uid() do admin; sem FK (não é filtro)
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  win_start timestamptz,                                                    -- janela do limite de uso (1 minuto)
  win_count integer not null default 0,
  constraint funder_api_keys_exp_chk check (expires_at is null or expires_at > created_at));
create index funder_api_keys_funder_idx on public.funder_api_keys (funder_id, created_at desc);
alter table public.funder_api_keys enable row level security;               -- sem política: ninguém lê nem escreve direto
revoke all on table public.funder_api_keys from public, anon, authenticated;
comment on table public.funder_api_keys is 'Chaves de API de leitura do fundo (Partners > Conexões). Só hash. Escrita só por partner_api_key_create/revoke; leitura por chave só por fund_api_call (service_role).';

-- 2) RPCs Partners (admin do fundo) -------------------------------------------------------------------------------------------------------------
create or replace function public.partner_api_keys_list() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin();
begin
  return jsonb_build_object('max_active', 10,
    'active', (select count(*) from public.funder_api_keys k where k.funder_id = m.funder_id and k.revoked_at is null and (k.expires_at is null or k.expires_at > now())),
    'keys', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'prefix', k.prefix, 'last4', k.last4, 'scopes', to_jsonb(k.scopes), 'created_at', k.created_at,
                 'last_used_at', k.last_used_at, 'expires_at', k.expires_at, 'revoked_at', k.revoked_at,
                 'status', case when k.revoked_at is not null then 'revoked' when k.expires_at is not null and k.expires_at <= now() then 'expired' else 'active' end) order by k.created_at desc, k.id)
               from public.funder_api_keys k where k.funder_id = m.funder_id), '[]'::jsonb));
end $function$;

create or replace function public.partner_api_key_create(p_name text, p_days integer default null) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); v_name text := btrim(coalesce(p_name, '')); v_key text; v_id uuid; v_exp timestamptz; v_at timestamptz := now();
begin
  if v_name = '' then raise exception 'name_required'; end if;
  if char_length(v_name) > 60 or v_name ~ '[<>\u0001-\u001f]' then raise exception 'invalid_name'; end if;
  if p_days is not null and (p_days < 1 or p_days > 730) then raise exception 'invalid_days'; end if;
  perform 1 from public.funders where id = m.funder_id for update;          -- serializa criações do mesmo fundo (limite de 10 sem corrida)
  if (select count(*) from public.funder_api_keys k where k.funder_id = m.funder_id and k.revoked_at is null and (k.expires_at is null or k.expires_at > v_at)) >= 10 then
    raise exception 'too_many_keys';
  end if;
  v_key := 'lp_live_' || substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 48);
  v_exp := case when p_days is not null then v_at + make_interval(days => p_days) end;
  insert into public.funder_api_keys (funder_id, name, prefix, key_hash, last4, expires_at, created_by, created_at)
  values (m.funder_id, v_name, left(v_key, 12), public._sha256(v_key), right(v_key, 4), v_exp, auth.uid(), v_at) returning id into v_id;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'api_key_created', jsonb_build_object('key_id', v_id, 'name', v_name));
  return jsonb_build_object('ok', true, 'id', v_id, 'name', v_name, 'key', v_key, 'prefix', left(v_key, 12), 'last4', right(v_key, 4), 'expires_at', v_exp, 'created_at', v_at, 'scopes', jsonb_build_array('read'));
end $function$;

create or replace function public.partner_api_key_revoke(p_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); k public.funder_api_keys;
begin
  select * into k from public.funder_api_keys where id = p_id and funder_id = m.funder_id for update;
  if not found then raise exception 'not_found'; end if;
  if k.revoked_at is not null then return jsonb_build_object('ok', true, 'id', k.id, 'revoked_at', k.revoked_at, 'already', true); end if;   -- idempotente, sem nova auditoria
  update public.funder_api_keys set revoked_at = now() where id = k.id returning revoked_at into k.revoked_at;
  insert into public.funder_changes (funder_id, member_id, action, details)
  values (m.funder_id, m.id, 'api_key_revoked', jsonb_build_object('key_id', k.id, 'name', k.name));
  return jsonb_build_object('ok', true, 'id', k.id, 'revoked_at', k.revoked_at, 'already', false);
end $function$;

revoke execute on function public.partner_api_keys_list(), public.partner_api_key_create(text, integer), public.partner_api_key_revoke(uuid) from public, anon;
grant execute on function public.partner_api_keys_list(), public.partner_api_key_create(text, integer), public.partner_api_key_revoke(uuid) to authenticated;

-- 3) Leitura por chave (service_role) -----------------------------------------------------------------------------------------------------------
-- Situações das operações expostas (ÚNICO ponto a ajustar).
create or replace function public._api_ops_statuses() returns text[] language sql immutable set search_path to '' as $function$
  select array['approved', 'paid', 'settled']::text[];
$function$;

-- Datas da operação: MESMAS expressões de partner_operations (produção, lidas em 14/12/2026). Início = start_date, senão emissão da nota, senão data do pagamento. Fim = vencimento da nota, senão maior vencimento das parcelas.
create or replace function public._api_op_start(o public.operations) returns date language sql stable security definer set search_path to '' as $function$
  select coalesce(o.start_date, (select t.issue_date from public.operation_note_terms t where t.operation_id = o.id), o.paid_at::date);
$function$;
create or replace function public._api_op_end(p_op uuid) returns date language sql stable security definer set search_path to '' as $function$
  select coalesce((select t.maturity_date from public.operation_note_terms t where t.operation_id = p_op),
                  (select max(ii.due_date) from public.operation_items oi join public.invoice_installments ii on ii.id = oi.installment_id where oi.operation_id = p_op));
$function$;

-- Valor atualizado de várias operações do fundo (reusa _op_updated_value sem duplicar a lógica). Ver "DECISÕES" no topo: assume, só nesta transação, um membro ativo do fundo.
-- Devolve jsonb { "<op id>": {value, as_of, kind, freq, reason} | null }. Troque o corpo por 'select ''{}''::jsonb' para desligar.
create or replace function public._api_updated_values(p_funder uuid, p_ops uuid[]) returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare v_uid uuid; v_old text; v_res jsonb;
begin
  if p_ops is null or cardinality(p_ops) = 0 then return '{}'::jsonb; end if;
  select m.user_id into v_uid from public.funder_members m where m.funder_id = p_funder and m.active and m.user_id is not null 
     and not exists (select 1 from public.funder_members m2 where m2.user_id = m.user_id and m2.active and m2.funder_id <> p_funder)   -- só quem pertence apenas a este fundo: _partner() (que ordena por preferência) resolve para ele
   order by m.is_admin desc, m.id limit 1;
  if v_uid is null then return '{}'::jsonb; end if;
  v_old := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  begin
    select coalesce(jsonb_object_agg(o.id::text, public._op_updated_value(o.id)), '{}'::jsonb) into v_res from public.operations o where o.funder_id = p_funder and o.id = any (p_ops);
  exception when others then
    v_res := '{}'::jsonb;
  end;
  perform set_config('request.jwt.claim.sub', coalesce(v_old, ''), true);
  return v_res;
end $function$;

create or replace function public.fund_api_call(p_key text, p_resource text, p_params jsonb default '{}'::jsonb) returns jsonb language plpgsql volatile security definer set search_path to '' as $function$
declare
  k public.funder_api_keys; v_hash text; p jsonb := coalesce(p_params, '{}'::jsonb); x text; v_val text;
  v_limit int := 100; v_offset int := 0; v_de date; v_ate date; v_upd boolean := true; v_total bigint; v_data jsonb; v_cnt int; v_upds jsonb; v_ids uuid[]; v_res text := lower(coalesce(p_resource, ''));
  v_max_per_min constant int := 120;
begin
  -- autenticação: formato, hash, revogada, vencida
  if p_key is null or p_key !~ '^lp_live_[0-9a-f]{48}$' then raise exception 'invalid_key'; end if;
  v_hash := public._sha256(p_key);
  select * into k from public.funder_api_keys where key_hash = v_hash for update;
  if not found or k.revoked_at is not null or not ('read' = any (k.scopes)) then raise exception 'invalid_key'; end if;
  if k.expires_at is not null and k.expires_at <= now() then raise exception 'expired_key'; end if;
  -- limite de uso: janela fixa de 1 minuto por chave (a exceção desfaz a atualização; o contador fica em no máximo o limite)
  v_cnt := case when k.win_start is null or k.win_start <= now() - interval '1 minute' then 1 else k.win_count + 1 end;
  if v_cnt > v_max_per_min then raise exception 'rate_limited'; end if;
  update public.funder_api_keys set last_used_at = now(), win_count = v_cnt, win_start = case when v_cnt = 1 then now() else k.win_start end where id = k.id;
  -- recurso e parâmetros
  if v_res not in ('operacoes', 'series', 'perfil') then raise exception 'unknown_resource'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'invalid_params'; end if;
  for x in select jsonb_object_keys(p) loop
    if v_res = 'perfil' or x not in ('limit', 'offset', 'de', 'ate', 'updated') or (x = 'updated' and v_res <> 'operacoes') then raise exception 'invalid_params'; end if;
    if jsonb_typeof(p->x) not in ('string', 'number', 'boolean') then raise exception 'invalid_params'; end if;
  end loop;
  if p ? 'limit' then
    v_val := p->>'limit'; if v_val !~ '^[0-9]{1,4}$' or v_val::int not between 1 and 500 then raise exception 'invalid_params'; end if; v_limit := v_val::int;
  end if;
  if p ? 'offset' then
    v_val := p->>'offset'; if v_val !~ '^[0-9]{1,7}$' then raise exception 'invalid_params'; end if; v_offset := v_val::int;
  end if;
  foreach x in array array['de', 'ate'] loop
    if p ? x then
      v_val := p->>x;
      if v_val !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_params'; end if;
      begin
        if x = 'de' then v_de := v_val::date; else v_ate := v_val::date; end if;
      exception when others then raise exception 'invalid_params';
      end;
    end if;
  end loop;
  if v_de is not null and v_ate is not null and v_de > v_ate then raise exception 'invalid_params'; end if;
  if p ? 'updated' then
    v_val := lower(p->>'updated');
    if v_val in ('true', '1') then v_upd := true; elsif v_val in ('false', '0') then v_upd := false; else raise exception 'invalid_params'; end if;
  end if;

  if v_res = 'perfil' then
    return jsonb_build_object('data', (select jsonb_build_object('id', f.id, 'nome', coalesce(f.trade_name, f.legal_name), 'razao_social', f.legal_name) from public.funders f where f.id = k.funder_id));
  end if;

  if v_res = 'operacoes' then
    select count(*) into v_total from public.operations o
     where o.funder_id = k.funder_id and o.status::text = any (public._api_ops_statuses())
       and (v_de is null or public._api_op_start(o) >= v_de)
       and (v_ate is null or public._api_op_start(o) <= v_ate);
    v_ids := array(select o.id from public.operations o
       where o.funder_id = k.funder_id and o.status::text = any (public._api_ops_statuses())
         and (v_de is null or public._api_op_start(o) >= v_de)
         and (v_ate is null or public._api_op_start(o) <= v_ate)
       order by public._api_op_start(o) desc nulls last, o.id limit v_limit offset v_offset);
    v_upds := case when v_upd then public._api_updated_values(k.funder_id, v_ids) else '{}'::jsonb end;
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', o.id, 'cedente', c.legal_name, 'cnpj', c.cnpj, 'instrumento', o.instrument::text, 'situacao', o.status::text,
             'data_inicio', public._api_op_start(o), 'data_fim', case when public._api_op_end(o.id) < date '2099-01-01' then public._api_op_end(o.id) end,
             'data_pagamento', (o.paid_at at time zone 'America/Sao_Paulo')::date, 'data_liquidacao', (o.settled_at at time zone 'America/Sao_Paulo')::date,
             'valor_bruto', o.gross_amount, 'valor_liquido', o.net_amount, 'taxa_mensal', o.monthly_rate,
             'valor_atualizado', case when v_upds ? o.id::text and jsonb_typeof(v_upds->o.id::text) = 'object'
                                      then jsonb_build_object('valor', v_upds->o.id::text->'value', 'data_base', v_upds->o.id::text->'as_of', 'tipo', v_upds->o.id::text->'kind', 'motivo', v_upds->o.id::text->'reason') end
           ) order by pg.ord), '[]'::jsonb) into v_data
      from unnest(v_ids) with ordinality pg(id, ord) join public.operations o on o.id = pg.id left join public.companies c on c.id = o.company_id;
  else  -- series
    select count(*) into v_total from public.debenture_series s
     where s.funder_id = k.funder_id
       and (v_de is null or coalesce(s.issue_date, (s.created_at at time zone 'America/Sao_Paulo')::date) >= v_de)
       and (v_ate is null or coalesce(s.issue_date, (s.created_at at time zone 'America/Sao_Paulo')::date) <= v_ate);
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'emissao', s.emission, 'serie', s.series, 'tipo', s.kind::text, 'situacao', s.status::text, 'indexador', s.indexer::text, 'taxa', s.rate, 'unidade_taxa', s.rate_unit::text,
             'data_emissao', s.issue_date, 'vencimento', s.maturity, 'valor_emitido', s.total_amount, 'pu_inicial', s.unit_price,
             'valor_integralizado_bruto', (select coalesce(sum(b.amount), 0) from public.debenture_subscriptions b where b.series_id = s.id and b.status::text = 'paid'),
             'valor_integralizado', public._series_integralized_value(s.id),
             'pu_atual', case when s.indexer::text = 'period' then s.unit_price * (1 + s.rate / 100) else public._series_pu(s.id, public._today_br()) end
           ) order by s.sort_key, s.id), '[]'::jsonb) into v_data
      from (select s0.*, coalesce(s0.issue_date, (s0.created_at at time zone 'America/Sao_Paulo')::date) as sort_key from public.debenture_series s0
             where s0.funder_id = k.funder_id
               and (v_de is null or coalesce(s0.issue_date, (s0.created_at at time zone 'America/Sao_Paulo')::date) >= v_de)
               and (v_ate is null or coalesce(s0.issue_date, (s0.created_at at time zone 'America/Sao_Paulo')::date) <= v_ate)
             order by coalesce(s0.issue_date, (s0.created_at at time zone 'America/Sao_Paulo')::date), s0.id limit v_limit offset v_offset) s;
  end if;
  return jsonb_build_object('data', v_data, 'paginacao', jsonb_build_object('limit', v_limit, 'offset', v_offset, 'total', v_total, 'tem_mais', v_offset + jsonb_array_length(v_data) < v_total),
                            'gerado_em', now());
end $function$;

revoke execute on function public._api_ops_statuses(), public._api_op_start(public.operations), public._api_op_end(uuid), public._api_updated_values(uuid, uuid[]), public.fund_api_call(text, text, jsonb) from public, anon, authenticated;
grant execute on function public._api_ops_statuses(), public._api_op_start(public.operations), public._api_op_end(uuid), public._api_updated_values(uuid, uuid[]), public.fund_api_call(text, text, jsonb) to service_role;
