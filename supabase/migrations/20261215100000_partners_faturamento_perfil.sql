-- Partners · Faturamento › Etapa A: perfil de faturamento do fundo (dados) · APLICADA em produção em 13/12/2026 com o OK do Yuri. Aplicar só em branch/local e, em produção, só com OK explícito do Yuri.
-- Reversão: supabase/rollback/20261215_faturamento_perfil_reverter.sql. Teste local: scripts/partners-local/faturamento-run.sh.
--
-- PROBLEMA
--   A Lottus fatura o fundo (motor existente: bill_invoices, platform_fees, funder_billing) e vai enviar NF e boleto por e-mail, mas não há onde o fundo
--   informar e-mails de cobrança, razão social/CNPJ a faturar e endereço de cobrança. funders.legal_name/cnpj/address/email servem a OUTROS fins
--   (cadastro do fundo, cobrança de sacados) e NÃO são reutilizados nem alterados aqui. funder_billing não tem e-mail/endereço e não é alterada.
-- O QUE MUDA (só coleta e guarda; emissão/envio é Etapa B)
--   1) Tabela public.funder_billing_profile, 1:1 com funders (PK = funder_id). RLS ligado, SEM política e sem grant de tabela.
--   2) Internas (service_role): _billing_emails_ok(text[]), _billing_profile_clean(jsonb) = ÚNICO validador/normalizador (usado pelas duas saves),
--      _billing_profile_of(uuid) = leitura única (perfil + complete + missing), _bo_billing_guard(boolean) = ÚNICO ponto da guarda do Admin.
--      CNPJ: reutiliza public._cnpj_ok(text) que já existe em produção (conferir; o bloco 0 aborta se faltar).
--   3) RPCs Partners: partner_billing_profile_get() (qualquer membro ativo) e partner_billing_profile_save(p jsonb) (só admin do fundo, _partner_admin()).
--   4) RPCs Admin: bo_billing_profile_get(p_funder) e bo_billing_profile_save(p_funder, p). Guarda: public._staff(nível) (padrão das bo_*): leitura 'analyst', escrita 'approver'.
--      SUPOSIÇÃO: os níveis exatos das bo_inv_* NÃO estão no repositório; ajustar SÓ em _bo_billing_guard se a produção usar outros.
--   5) Auditoria em funder_changes ('billing_profile_saved'): só NOMES dos campos alterados (sem e-mail/CNPJ/telefone no log).
-- CONTRATO DO payload da save (substituição completa; chave ausente/vazia = vazio):
--   emails (array de texto, 1..5, normalizados em minúsculas, duplicatas removidas ANTES de contar), billing_name, billing_doc (aceita máscara; grava 14 dígitos),
--   cep (aceita máscara; 8 dígitos), logradouro, numero, complemento, bairro, cidade, uf (maiúscula; 27 UFs), contact_name, contact_phone (10..13 dígitos), billing_im.
--   Erros (códigos estáveis): invalid_input, unknown_field, required (hint = campo), invalid_email, too_many_emails, invalid_name, invalid_cnpj, invalid_cep, invalid_uf,
--   invalid_text (hint = campo; tamanho/caracteres < > ou controle), invalid_phone; guardas: not_partner, forbidden, funder_not_found (bo_), e os de _staff().
-- COMO A ETAPA B VAI USAR (NÃO implementado aqui)
--   Ao gerar/enviar a fatura (bo_inv_generate/bo_inv_send ou job), a Etapa B lê _billing_profile_of(funder_id) e preenche bill_invoices.customer_name <- billing_name,
--   customer_doc <- billing_doc, customer_email <- emails (hoje a coluna é um único texto: decidir na Etapa B entre emails[1] e array_to_string(emails, ',')); o endereço
--   vai para a NFS-e (tomador) e o contato/IM para o corpo do e-mail. Fatura de fundo sem perfil complete=true deve ficar bloqueada/avisada. Nenhuma alteração em bill_invoices agora.
-- Sem BEGIN/COMMIT. Não idempotente na tabela (create table falha se já existir, de propósito).

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.funders') is null or to_regclass('public.funder_members') is null or to_regclass('public.funder_changes') is null then
    raise exception 'pre_check: funders, funder_members ou funder_changes não encontradas';
  end if;
  if to_regclass('public.funder_billing_profile') is not null then raise exception 'pre_check: funder_billing_profile já existe (migração já aplicada?)'; end if;
  if to_regprocedure('public._partner()') is null or to_regprocedure('public._partner_admin()') is null then
    raise exception 'pre_check: _partner() ou _partner_admin() não encontradas';
  end if;
  if to_regprocedure('public._cnpj_ok(text)') is null then raise exception 'pre_check: _cnpj_ok(text) não encontrada (validador de CNPJ)'; end if;
  if to_regprocedure('public._staff(text)') is null then raise exception 'pre_check: _staff(text) não encontrada (guarda do Admin)'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'funder_changes' and column_name = 'member_id' and is_nullable = 'NO') then
    raise exception 'pre_check: funder_changes.member_id é NOT NULL (a save do Admin grava member_id nulo): ajustar a migração';
  end if;
  if to_regclass('public.staff_users') is null or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'staff_users' and column_name = 'user_id') then
    raise exception 'pre_check: staff_users.user_id não encontrada (tipo de retorno de _staff)';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'funder_changes' and column_name in ('funder_id', 'member_id', 'action', 'details')) <> 4 then
    raise exception 'pre_check: funder_changes sem as colunas funder_id, member_id, action, details';
  end if;
end $$;

-- 1) Tabela ------------------------------------------------------------------------------------------------------------------------------------
-- A PK (funder_id) é o índice da FK e do filtro das RPCs. updated_by = auth.uid() só para auditoria (sem FK para auth.users, não é filtro).
create or replace function public._billing_emails_ok(p text[]) returns boolean language sql immutable set search_path to '' as $function$
  select p is not null
     and cardinality(p) between 1 and 5
     and not exists (select 1 from unnest(p) e where e is null or char_length(e) > 120 or e <> lower(btrim(e)) or e !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$')
     and (select count(distinct e) from unnest(p) e) = cardinality(p);
$function$;

create table public.funder_billing_profile (
  funder_id uuid primary key references public.funders (id) on delete cascade,
  emails text[] not null check (public._billing_emails_ok(emails)),
  billing_name text not null check (char_length(billing_name) between 2 and 150 and billing_name !~ '[<>\u0001-\u001f]'),
  billing_doc text not null check (billing_doc ~ '^[0-9]{14}$'),
  cep text not null check (cep ~ '^[0-9]{8}$'),
  logradouro text not null check (char_length(logradouro) between 1 and 120 and logradouro !~ '[<>\u0001-\u001f]'),
  numero text not null check (char_length(numero) between 1 and 20 and numero !~ '[<>\u0001-\u001f]'),
  complemento text check (complemento is null or (char_length(complemento) <= 60 and complemento !~ '[<>\u0001-\u001f]')),
  bairro text not null check (char_length(bairro) between 1 and 80 and bairro !~ '[<>\u0001-\u001f]'),
  cidade text not null check (char_length(cidade) between 1 and 80 and cidade !~ '[<>\u0001-\u001f]'),
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  contact_name text check (contact_name is null or (char_length(contact_name) between 2 and 80 and contact_name !~ '[<>\u0001-\u001f]')),
  contact_phone text check (contact_phone is null or contact_phone ~ '^[0-9]{10,13}$'),
  billing_im text check (billing_im is null or (char_length(billing_im) <= 30 and billing_im !~ '[<>\u0001-\u001f]')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid);
alter table public.funder_billing_profile enable row level security;   -- sem política: ninguém lê nem escreve direto
revoke all on table public.funder_billing_profile from public, anon, authenticated;
comment on table public.funder_billing_profile is 'Perfil de faturamento do fundo (1:1 com funders): e-mails, razão social/CNPJ a faturar, endereço de cobrança. Escrita só por partner_billing_profile_save / bo_billing_profile_save. Etapa B preenche bill_invoices a partir daqui.';

-- 2) Internas (service_role) --------------------------------------------------------------------------------------------------------------------
-- Validador/normalizador ÚNICO. Devolve jsonb com todas as chaves já normalizadas; levanta o código de erro estável.
create or replace function public._billing_profile_clean(p jsonb) returns jsonb language plpgsql stable set search_path to '' as $function$
declare
  v_known text[] := array['emails','billing_name','billing_doc','cep','logradouro','numero','complemento','bairro','cidade','uf','contact_name','contact_phone','billing_im'];
  v_ufs text[] := array['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
  k text; e jsonb; v_em text[] := '{}'; v_e text; v_name text; v_doc text; v_cep text; v_uf text; v_tel text; v_im text;
  v_txt jsonb := '{}'; f text; v_val text; v_max int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_input'; end if;
  for k in select jsonb_object_keys(p) loop if not (k = any (v_known)) then raise exception 'unknown_field'; end if; end loop;
  -- e-mails: array de texto; vazios descartados; minúsculas; duplicatas removidas antes de contar
  -- tipos: texto = string, emails = array de strings (null = vazio); qualquer outro tipo => invalid_input (hint = campo)
  foreach f in array array['billing_name','billing_doc','cep','logradouro','numero','complemento','bairro','cidade','uf','contact_name','contact_phone','billing_im'] loop
    if p ? f and jsonb_typeof(p->f) not in ('string', 'null') then raise exception 'invalid_input' using hint = f; end if;
  end loop;
  if p ? 'emails' and jsonb_typeof(p->'emails') not in ('array', 'null') then raise exception 'invalid_input' using hint = 'emails'; end if;
  if jsonb_typeof(p->'emails') = 'array' then
    for e in select * from jsonb_array_elements(p->'emails') loop
      if jsonb_typeof(e) <> 'string' then raise exception 'invalid_input' using hint = 'emails'; end if;
      v_e := lower(btrim(e #>> '{}'));
      if v_e = '' then continue; end if;
      if char_length(v_e) > 120 or v_e !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$' then raise exception 'invalid_email'; end if;
      if not (v_e = any (v_em)) then v_em := array_append(v_em, v_e); end if;
    end loop;
  end if;
  if cardinality(v_em) = 0 then raise exception 'required' using hint = 'emails'; end if;
  if cardinality(v_em) > 5 then raise exception 'too_many_emails'; end if;
  -- razão social
  v_name := nullif(btrim(p->>'billing_name'), '');
  if v_name is null then raise exception 'required' using hint = 'billing_name'; end if;
  if char_length(v_name) not between 2 and 150 or v_name ~ '[<>\u0001-\u001f]' then raise exception 'invalid_name'; end if;
  -- CNPJ
  if coalesce(p->>'billing_doc', '') !~ '^[0-9./ -]*$' then raise exception 'invalid_cnpj'; end if;   -- só dígitos, pontuação padrão (. / -) e espaços
  v_doc := nullif(regexp_replace(coalesce(p->>'billing_doc', ''), '\D', '', 'g'), '');
  if v_doc is null then raise exception 'required' using hint = 'billing_doc'; end if;
  if v_doc !~ '^[0-9]{14}$' or not public._cnpj_ok(v_doc) then raise exception 'invalid_cnpj'; end if;
  -- CEP
  if coalesce(p->>'cep', '') !~ '^[0-9 -]*$' then raise exception 'invalid_cep'; end if;
  v_cep := nullif(regexp_replace(coalesce(p->>'cep', ''), '\D', '', 'g'), '');
  if v_cep is null then raise exception 'required' using hint = 'cep'; end if;
  if v_cep !~ '^[0-9]{8}$' then raise exception 'invalid_cep'; end if;
  -- UF
  v_uf := upper(nullif(btrim(p->>'uf'), ''));
  if v_uf is null then raise exception 'required' using hint = 'uf'; end if;
  if not (v_uf = any (v_ufs)) then raise exception 'invalid_uf'; end if;
  -- textos do endereço e contato
  foreach f in array array['logradouro','numero','complemento','bairro','cidade','contact_name','billing_im'] loop
    v_val := nullif(btrim(p->>f), '');
    v_max := case f when 'logradouro' then 120 when 'numero' then 20 when 'complemento' then 60 when 'bairro' then 80 when 'cidade' then 80 when 'contact_name' then 80 else 30 end;
    if v_val is null and f in ('logradouro','numero','bairro','cidade') then raise exception 'required' using hint = f; end if;
    if v_val is not null and (char_length(v_val) > v_max or v_val ~ '[<>\u0001-\u001f]' or (f = 'contact_name' and char_length(v_val) < 2)) then raise exception 'invalid_text' using hint = f; end if;
    v_txt := v_txt || jsonb_build_object(f, v_val);
  end loop;
  -- telefone (opcional)
  if coalesce(p->>'contact_phone', '') !~ '^[0-9 ()+-]*$' then raise exception 'invalid_phone'; end if;
  v_tel := nullif(regexp_replace(coalesce(p->>'contact_phone', ''), '\D', '', 'g'), '');
  if v_tel is not null and v_tel !~ '^[0-9]{10,13}$' then raise exception 'invalid_phone'; end if;
  return v_txt || jsonb_build_object('emails', to_jsonb(v_em), 'billing_name', v_name, 'billing_doc', v_doc, 'cep', v_cep, 'uf', v_uf, 'contact_phone', v_tel);
end $function$;

-- Perfil do fundo + complete + missing. Sem linha: campos vazios, complete=false, missing = todos os obrigatórios.
create or replace function public._billing_profile_of(p_funder uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare b public.funder_billing_profile; j jsonb; v_miss text[] := '{}'; f text;
begin
  select * into b from public.funder_billing_profile where funder_id = p_funder;
  j := jsonb_build_object('funder_id', p_funder, 'exists', b.funder_id is not null, 'emails', to_jsonb(coalesce(b.emails, '{}'::text[])),
    'billing_name', b.billing_name, 'billing_doc', b.billing_doc, 'cep', b.cep, 'logradouro', b.logradouro, 'numero', b.numero, 'complemento', b.complemento,
    'bairro', b.bairro, 'cidade', b.cidade, 'uf', b.uf, 'contact_name', b.contact_name, 'contact_phone', b.contact_phone, 'billing_im', b.billing_im, 'updated_at', b.updated_at);
  if cardinality(coalesce(b.emails, '{}'::text[])) = 0 then v_miss := array_append(v_miss, 'emails'); end if;
  foreach f in array array['billing_name','billing_doc','cep','logradouro','numero','bairro','cidade','uf'] loop
    if nullif(btrim(j->>f), '') is null then v_miss := array_append(v_miss, f); end if;
  end loop;
  return j || jsonb_build_object('complete', cardinality(v_miss) = 0, 'missing', to_jsonb(v_miss));
end $function$;

-- Guarda do Admin: ÚNICO ponto a ajustar. Níveis (suposição, padrão das bo_*): leitura 'analyst', escrita 'approver'. _staff(nível) levanta se não autorizado.
create or replace function public._bo_billing_guard(p_write boolean) returns public.staff_users language plpgsql stable security definer set search_path to '' as $function$
begin
  return public._staff(case when p_write then 'approver' else 'analyst' end);
end $function$;

-- Gravação comum (upsert + auditoria). p_member nulo = chamada do Admin.
create or replace function public._billing_profile_write(p_funder uuid, p_member uuid, p jsonb, p_source text, p_staff uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare c jsonb := public._billing_profile_clean(p); old jsonb; v_changed text[];
begin
  old := public._billing_profile_of(p_funder);
  insert into public.funder_billing_profile as b (funder_id, emails, billing_name, billing_doc, cep, logradouro, numero, complemento, bairro, cidade, uf, contact_name, contact_phone, billing_im, updated_at, updated_by)
  values (p_funder, array(select jsonb_array_elements_text(c->'emails')), c->>'billing_name', c->>'billing_doc', c->>'cep', c->>'logradouro', c->>'numero', c->>'complemento', c->>'bairro', c->>'cidade',
          c->>'uf', c->>'contact_name', c->>'contact_phone', c->>'billing_im', now(), auth.uid())
  on conflict (funder_id) do update set emails = excluded.emails, billing_name = excluded.billing_name, billing_doc = excluded.billing_doc, cep = excluded.cep, logradouro = excluded.logradouro,
      numero = excluded.numero, complemento = excluded.complemento, bairro = excluded.bairro, cidade = excluded.cidade, uf = excluded.uf, contact_name = excluded.contact_name,
      contact_phone = excluded.contact_phone, billing_im = excluded.billing_im, updated_at = now(), updated_by = auth.uid();
  select coalesce(array_agg(key order by key), '{}') into v_changed from jsonb_each(public._billing_profile_of(p_funder)) n(key, value)
   where key not in ('updated_at', 'exists', 'complete', 'missing', 'funder_id') and n.value is distinct from old->key;
  -- B2: sem campo alterado não há linha de auditoria (o upsert segue e só atualiza updated_at/updated_by: decisão mais simples).
  -- B1: save do Admin registra staff_id (uuid opaco = staff_users.user_id), sem dado pessoal.
  if cardinality(v_changed) > 0 then
    insert into public.funder_changes (funder_id, member_id, action, details)
    values (p_funder, p_member, 'billing_profile_saved', jsonb_build_object('fields', to_jsonb(v_changed), 'source', p_source) || case when p_staff is not null then jsonb_build_object('staff_id', p_staff) else '{}'::jsonb end);
  end if;
  return public._billing_profile_of(p_funder) || jsonb_build_object('ok', true);
end $function$;

revoke execute on function public._billing_emails_ok(text[]), public._billing_profile_clean(jsonb), public._billing_profile_of(uuid), public._bo_billing_guard(boolean),
  public._billing_profile_write(uuid, uuid, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public._billing_emails_ok(text[]), public._billing_profile_clean(jsonb), public._billing_profile_of(uuid), public._bo_billing_guard(boolean),
  public._billing_profile_write(uuid, uuid, jsonb, text, uuid) to service_role;

-- 3) RPCs Partners ------------------------------------------------------------------------------------------------------------------------------
create or replace function public.partner_billing_profile_get() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_admin boolean := true;
begin
  begin perform public._partner_admin(); exception when others then if sqlerrm <> 'forbidden' then raise; end if; v_admin := false; end;
  return public._billing_profile_of(m.funder_id) || jsonb_build_object('can_edit', v_admin);
end $function$;

create or replace function public.partner_billing_profile_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin();
begin
  return public._billing_profile_write(m.funder_id, m.id, p, 'partners');
end $function$;

-- 4) RPCs Admin ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.bo_billing_profile_get(p_funder uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  perform public._bo_billing_guard(false);
  if p_funder is null or not exists (select 1 from public.funders where id = p_funder) then raise exception 'funder_not_found'; end if;
  return public._billing_profile_of(p_funder);
end $function$;

create or replace function public.bo_billing_profile_save(p_funder uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare s public.staff_users;
begin
  s := public._bo_billing_guard(true);
  if p_funder is null or not exists (select 1 from public.funders where id = p_funder) then raise exception 'funder_not_found'; end if;
  return public._billing_profile_write(p_funder, null, p, 'admin', s.user_id);
end $function$;

revoke execute on function public.partner_billing_profile_get(), public.partner_billing_profile_save(jsonb), public.bo_billing_profile_get(uuid), public.bo_billing_profile_save(uuid, jsonb) from public, anon;
grant execute on function public.partner_billing_profile_get(), public.partner_billing_profile_save(jsonb), public.bo_billing_profile_get(uuid), public.bo_billing_profile_save(uuid, jsonb) to authenticated;
