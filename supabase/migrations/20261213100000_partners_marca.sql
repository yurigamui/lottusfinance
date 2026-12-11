-- Partners · Configurações › Marca (Etapa A: banco de dados e Storage) · APLICADA em produção em 11/12/2026 com OK do Yuri. Aplicar só em branch/local e, em produção, só com OK explícito do Yuri.
-- Reversão: supabase/rollback/20261213_marca_reverter.sql. Mapa de vínculos: docs/agente/partners/mapa-de-vinculos.md (seção Marca).
--
-- PROBLEMA
--   Cada fundo (funder) do Partners usa a identidade fixa da Lottus (logo, cor #c73053, rodapé) nas telas e nos e-mails. Não existe onde o fundo guardar a própria marca.
-- O QUE MUDA (spec aprovada pelo Yuri)
--   1) Tabela public.funder_brand (1 linha por fundo, 1:1 com funders). Sem linha = padrões Lottus (a marca vazia nunca quebra nada).
--   2) RLS ligado, SEM política e sem grant de tabela: leitura e escrita só por RPC SECURITY DEFINER.
--   3) RPCs: partners_brand_get (qualquer membro do fundo), partners_brand_save e partners_brand_reset (só admin do fundo, via _partner_admin()).
--      Internas (service_role): _brand_of(funder_id) = marca efetiva com padrões, _brand_lum / _brand_contrast (validação de contraste).
--   4) Storage: bucket NOVO e público 'partner-brand' (só logos PNG/JPEG, até 512 KB), caminho <funder_id>/<uuid>.<ext>; escrita só do admin do fundo dono da pasta.
--      Decisão e justificativa (Q5: o logo precisa abrir em e-mail para sempre): ver bloco 5.
--   5) Auditoria em funder_changes ('brand_saved', 'brand_reset'), no padrão de partner_acct_rules_save.
-- FORA DESTA MIGRAÇÃO: front, e overload de _email_html que receba a marca por parâmetro (a atual é IMMUTABLE e fixa: não pode ler tabela). Ver ref-producao-email-html.md.
-- PREMISSAS A CONFERIR ANTES DE APLICAR (só leitura): ver "consultas de conferência" no relatório do arquiteto; o bloco 0 aborta se o básico não existir.
-- Sem BEGIN/COMMIT. Não idempotente na tabela (create table falha se já existir, de propósito); bucket e policies usam guardas.

-- 0) Conferência -------------------------------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.funders') is null or to_regclass('public.funder_members') is null or to_regclass('public.funder_changes') is null then
    raise exception 'pre_check: funders, funder_members ou funder_changes não encontradas';
  end if;
  if to_regclass('public.funder_brand') is not null then raise exception 'pre_check: funder_brand já existe (migração já aplicada?)'; end if;
  if to_regprocedure('public._partner()') is null or to_regprocedure('public._partner_admin()') is null then
    raise exception 'pre_check: _partner() ou _partner_admin() não encontradas';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then raise exception 'pre_check: Storage não encontrado'; end if;
end $$;

-- 1) Tabela ------------------------------------------------------------------------------------------------------------------------------------
-- Campos opcionais ficam nulos = "usar o padrão Lottus". A chave primária (funder_id) já é o índice da FK e do filtro das RPCs.
-- updated_by guarda auth.uid() só para auditoria (sem FK para auth.users, não é filtro; a trilha completa está em funder_changes).
create table public.funder_brand (
  funder_id uuid primary key references public.funders (id) on delete cascade,
  display_name text check (display_name is null or (char_length(display_name) between 2 and 60 and display_name !~ '[<>\u0001-\u001f]')),
  logo_light_path text check (logo_light_path is null or logo_light_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$'),
  logo_dark_path  text check (logo_dark_path  is null or logo_dark_path  ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$'),
  logo_mark_path  text check (logo_mark_path  is null or logo_mark_path  ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$'),
  color_primary text not null default '#c73053' check (color_primary ~ '^#[0-9a-f]{6}$'),
  color_accent  text not null default '#2b2321' check (color_accent  ~ '^#[0-9a-f]{6}$'),
  color_primary_dark text check (color_primary_dark is null or color_primary_dark ~ '^#[0-9a-f]{6}$'),   -- nulo = derivada da primária (ver _brand_of)
  footer_text text check (footer_text is null or (char_length(footer_text) <= 200 and footer_text !~ '[<>\u0001-\u0008\u000b-\u001f]')),
  contact_email text check (contact_email is null or (char_length(contact_email) <= 120 and contact_email ~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$')),
  contact_phone text check (contact_phone is null or contact_phone ~ '^[0-9]{10,13}$'),
  website text check (website is null or (char_length(website) <= 200 and website ~ '^https://[^\s<>"'']+\.[^\s<>"'']+$')),
  email_from_name text check (email_from_name is null or (char_length(email_from_name) <= 60 and email_from_name !~ '[<>"\u0001-\u001f]')),
  show_powered_by boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid);
alter table public.funder_brand enable row level security;   -- sem política: ninguém lê nem escreve direto
revoke all on table public.funder_brand from public, anon, authenticated;
comment on table public.funder_brand is 'Marca do fundo no Partners (1:1 com funders). Sem linha = padrões Lottus. Escrita só por partners_brand_save/_reset.';

-- 2) Internas (service_role) --------------------------------------------------------------------------------------------------------------------
-- luminância relativa WCAG de #rrggbb
create or replace function public._brand_lum(p_hex text) returns numeric language sql immutable set search_path to '' as $function$
  select 0.2126 * c[1] + 0.7152 * c[2] + 0.0722 * c[3]
    from (select array_agg(case when v <= 0.03928 then v / 12.92 else power((v + 0.055) / 1.055, 2.4) end order by i) c
            from (select i, get_byte(decode(substr(p_hex, 2 + 2 * i, 2), 'hex'), 0) / 255.0 v from generate_series(0, 2) i) t) u;
$function$;

create or replace function public._brand_contrast(p_a text, p_b text) returns numeric language sql immutable set search_path to '' as $function$
  select (greatest(public._brand_lum(p_a), public._brand_lum(p_b)) + 0.05) / (least(public._brand_lum(p_a), public._brand_lum(p_b)) + 0.05);
$function$;

-- marca efetiva do fundo, com os padrões Lottus preenchidos. Devolve CAMINHOS de logo (a URL pública é montada por quem usa: <SUPABASE_URL>/storage/v1/object/public/partner-brand/<caminho>).
-- color_primary_dark efetiva = a salva ou a primária misturada 35% com branco (aprox. clareada para fundo escuro).
create or replace function public._brand_of(p_funder uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare b public.funder_brand; v_dark text;
begin
  select * into b from public.funder_brand where funder_id = p_funder;
  if not found then
    return jsonb_build_object('is_default', true, 'display_name', null, 'logo_light_path', null, 'logo_dark_path', null, 'logo_mark_path', null,
      'color_primary', '#c73053', 'color_accent', '#2b2321', 'color_primary_dark', '#d9778f', 'dark_custom', false, 'footer_text', null, 'contact_email', null, 'contact_phone', null,
      'website', null, 'email_from_name', null, 'show_powered_by', true, 'updated_at', null);
  end if;
  v_dark := coalesce(b.color_primary_dark, '#' || (select string_agg(lpad(to_hex(round(get_byte(decode(substr(b.color_primary, 2 + 2 * i, 2), 'hex'), 0) * 0.65 + 255 * 0.35)::int), 2, '0'), '' order by i) from generate_series(0, 2) i));
  return jsonb_build_object('is_default', false, 'display_name', b.display_name, 'logo_light_path', b.logo_light_path, 'logo_dark_path', b.logo_dark_path, 'logo_mark_path', b.logo_mark_path,
    'color_primary', b.color_primary, 'color_accent', b.color_accent, 'color_primary_dark', v_dark, 'dark_custom', b.color_primary_dark is not null, 'footer_text', b.footer_text, 'contact_email', b.contact_email,
    'contact_phone', b.contact_phone, 'website', b.website, 'email_from_name', b.email_from_name, 'show_powered_by', b.show_powered_by, 'updated_at', b.updated_at);
end $function$;

revoke execute on function public._brand_lum(text), public._brand_contrast(text, text), public._brand_of(uuid) from public, anon, authenticated;
grant execute on function public._brand_lum(text), public._brand_contrast(text, text), public._brand_of(uuid) to service_role;

-- 3) RPCs ---------------------------------------------------------------------------------------------------------------------------------------
-- 3a) leitura: qualquer membro ativo do fundo. can_edit diz à tela se mostra o formulário ou só a visualização.
create or replace function public.partners_brand_get() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members := public._partner(); v_admin boolean := true;
begin
  begin perform public._partner_admin(); exception when others then v_admin := false; end;
  return public._brand_of(m.funder_id) || jsonb_build_object('can_edit', v_admin, 'funder_id', m.funder_id);
end $function$;

-- 3b) grava (substituição completa: o front manda o formulário inteiro; chave ausente ou vazia = padrão). Só admin. Erros por código:
--     invalid_input, unknown_field, invalid_name, invalid_color, low_contrast_primary (< 4,5:1 contra branco), low_contrast_accent (< 3:1 contra branco), low_contrast_dark (cor escura personalizada < 4,5:1 contra #171210), invalid_logo,
--     logo_not_found, logo_too_large (> 512 KB), logo_wrong_type, invalid_footer, invalid_email, invalid_phone, invalid_website (só https), invalid_from_name.
create or replace function public.partners_brand_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin();
  v_known text[] := array['display_name','logo_light_path','logo_dark_path','logo_mark_path','color_primary','color_accent','color_primary_dark','footer_text','contact_email','contact_phone','website','email_from_name','show_powered_by'];
  k text; v_name text; v_cp text; v_ca text; v_cd text; v_foot text; v_mail text; v_tel text; v_web text; v_from text; v_pb boolean; v_paths text[] := array[null, null, null]; v_cols text[] := array['logo_light_path','logo_dark_path','logo_mark_path'];
  i int; v_o record; old jsonb; v_changed text[];
  v_re_path text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_input'; end if;
  for k in select jsonb_object_keys(p) loop if not (k = any (v_known)) then raise exception 'unknown_field'; end if; end loop;
  v_name := nullif(btrim(p->>'display_name'), '');
  if v_name is not null and (char_length(v_name) not between 2 and 60 or v_name ~ '[<>\u0001-\u001f]') then raise exception 'invalid_name'; end if;
  v_cp := lower(coalesce(nullif(btrim(p->>'color_primary'), ''), '#c73053'));
  v_ca := lower(coalesce(nullif(btrim(p->>'color_accent'), ''), '#2b2321'));
  v_cd := lower(nullif(btrim(p->>'color_primary_dark'), ''));
  if v_cp !~ '^#[0-9a-f]{6}$' or v_ca !~ '^#[0-9a-f]{6}$' or (v_cd is not null and v_cd !~ '^#[0-9a-f]{6}$') then raise exception 'invalid_color'; end if;
  if public._brand_contrast(v_cp, '#ffffff') < 4.5 then raise exception 'low_contrast_primary'; end if;
  if public._brand_contrast(v_ca, '#ffffff') < 3 then raise exception 'low_contrast_accent'; end if;
  if v_cd is not null and public._brand_contrast(v_cd, '#171210') < 4.5 then raise exception 'low_contrast_dark'; end if;   -- cor do tema escuro personalizada: ≥4,5:1 contra o fundo escuro #171210
  v_foot := nullif(btrim(p->>'footer_text'), '');
  if v_foot is not null and (char_length(v_foot) > 200 or v_foot ~ '[<>\u0001-\u0008\u000b-\u001f]') then raise exception 'invalid_footer'; end if;
  v_mail := lower(nullif(btrim(p->>'contact_email'), ''));
  if v_mail is not null and (char_length(v_mail) > 120 or v_mail !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$') then raise exception 'invalid_email'; end if;
  v_tel := nullif(regexp_replace(coalesce(p->>'contact_phone', ''), '\D', '', 'g'), '');
  if v_tel is not null and v_tel !~ '^[0-9]{10,13}$' then raise exception 'invalid_phone'; end if;
  v_web := nullif(btrim(p->>'website'), '');
  if v_web is not null and (char_length(v_web) > 200 or v_web !~ '^https://[^\s<>"'']+\.[^\s<>"'']+$') then raise exception 'invalid_website'; end if;
  v_from := nullif(btrim(p->>'email_from_name'), '');
  if v_from is not null and (char_length(v_from) > 60 or v_from ~ '[<>"\u0001-\u001f]') then raise exception 'invalid_from_name'; end if;
  begin v_pb := coalesce((p->>'show_powered_by')::boolean, true); exception when others then raise exception 'invalid_input'; end;
  -- logos: o caminho tem de ser da pasta deste fundo e o arquivo tem de existir no bucket, PNG/JPEG e até 512 KB (o bucket já barra, aqui é a garantia no servidor)
  v_re_path := '^' || m.funder_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$';
  for i in 1..3 loop
    v_paths[i] := nullif(btrim(p->>v_cols[i]), '');
    if v_paths[i] is not null then
      if v_paths[i] !~ v_re_path then raise exception 'invalid_logo'; end if;
      select o.metadata into v_o from storage.objects o where o.bucket_id = 'partner-brand' and o.name = v_paths[i];
      if not found then raise exception 'logo_not_found'; end if;
      if coalesce((v_o.metadata->>'size')::bigint, 0) > (case when i = 3 then 131072 else 524288 end) then raise exception 'logo_too_large'; end if;   -- emblema (3º slot) ≤128 KB
      if coalesce(v_o.metadata->>'mimetype', '') not in ('image/png', 'image/jpeg') then raise exception 'logo_wrong_type'; end if;
    end if;
  end loop;

  old := public._brand_of(m.funder_id);
  insert into public.funder_brand as fb (funder_id, display_name, logo_light_path, logo_dark_path, logo_mark_path, color_primary, color_accent, color_primary_dark, footer_text,
      contact_email, contact_phone, website, email_from_name, show_powered_by, updated_at, updated_by)
  values (m.funder_id, v_name, v_paths[1], v_paths[2], v_paths[3], v_cp, v_ca, v_cd, v_foot, v_mail, v_tel, v_web, v_from, v_pb, now(), auth.uid())
  on conflict (funder_id) do update set display_name = excluded.display_name, logo_light_path = excluded.logo_light_path, logo_dark_path = excluded.logo_dark_path,
      logo_mark_path = excluded.logo_mark_path, color_primary = excluded.color_primary, color_accent = excluded.color_accent, color_primary_dark = excluded.color_primary_dark,
      footer_text = excluded.footer_text, contact_email = excluded.contact_email, contact_phone = excluded.contact_phone, website = excluded.website,
      email_from_name = excluded.email_from_name, show_powered_by = excluded.show_powered_by, updated_at = now(), updated_by = auth.uid();
  -- só os NOMES dos campos que mudaram vão para a auditoria (sem copiar telefone/e-mail para o log)
  select coalesce(array_agg(key order by key), '{}') into v_changed from jsonb_each(public._brand_of(m.funder_id)) n(key, value)
   where key not in ('updated_at', 'is_default') and n.value is distinct from old->key;
  insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'brand_saved', jsonb_build_object('fields', to_jsonb(v_changed)));
  return public._brand_of(m.funder_id) || jsonb_build_object('ok', true);
end $function$;

-- 3c) volta aos padrões Lottus (apaga a linha). Os arquivos de logo ficam no bucket: o front os remove pela API do Storage (policy de delete do admin).
create or replace function public.partners_brand_reset() returns jsonb language plpgsql security definer set search_path to '' as $function$
declare m public.funder_members := public._partner_admin(); b public.funder_brand;
begin
  delete from public.funder_brand where funder_id = m.funder_id returning * into b;
  if found then
    insert into public.funder_changes (funder_id, member_id, action, details) values (m.funder_id, m.id, 'brand_reset', jsonb_build_object('had_logos', b.logo_light_path is not null or b.logo_dark_path is not null or b.logo_mark_path is not null));
  end if;
  return public._brand_of(m.funder_id) || jsonb_build_object('ok', true, 'removed_paths', to_jsonb(array_remove(array[b.logo_light_path, b.logo_dark_path, b.logo_mark_path], null)));
end $function$;

revoke execute on function public.partners_brand_get(), public.partners_brand_save(jsonb), public.partners_brand_reset() from public, anon;
grant execute on function public.partners_brand_get(), public.partners_brand_save(jsonb), public.partners_brand_reset() to authenticated;

-- 4) Ajuda para as policies do Storage: "o chamador é admin do fundo dono desta pasta?" (boolean; não vaza dado). Chama _partner_admin(), então segue a mesma regra de admin das RPCs.
create or replace function public.partners_brand_can_write(p_path text) returns boolean language plpgsql stable security definer set search_path to '' as $function$
declare m public.funder_members;
begin
  m := public._partner_admin();
  return p_path ~ ('^' || m.funder_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$');
exception when others then
  return false;
end $function$;
revoke execute on function public.partners_brand_can_write(text) from public, anon;
grant execute on function public.partners_brand_can_write(text) to authenticated;

-- 5) Storage -------------------------------------------------------------------------------------------------------------------------------------
-- DECISÃO RECOMENDADA: bucket novo e público 'partner-brand' (NÃO reutilizar 'brand').
--   Por quê (Q5): o logo é referenciado por URL dentro de e-mails já enviados e precisa abrir para sempre, sem login e sem expirar. URL assinada expira; só bucket público serve.
--   Por que novo: 'brand' está vazio, sem policies e é do mundo Wealth (w_group_brand); misturar cria dono ambíguo, limite de 2 MB (aqui 512 KB) e tipos permitidos diferentes.
--   Segurança: público só para LEITURA por URL exata; o caminho tem um uuid imprevisível; sem política de listagem para anon. Só logos (PNG/JPEG; SVG fica de fora de propósito: pode carregar script).
--   Imutável: cada upload usa um uuid novo (sem upsert), então um e-mail antigo mantém o logo que tinha. A marca nova aponta para o arquivo novo.
--   Escrita: só admin do fundo dono da pasta <funder_id>/ (policies abaixo). O servidor revalida existência, tipo e tamanho em partners_brand_save.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-brand', 'partner-brand', true, 524288, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'partner_brand_insert') then
    create policy partner_brand_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'partner-brand' and (select public.partners_brand_can_write(name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'partner_brand_delete') then
    create policy partner_brand_delete on storage.objects for delete to authenticated
      using (bucket_id = 'partner-brand' and (select public.partners_brand_can_write(name)));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'partner_brand_select') then
    create policy partner_brand_select on storage.objects for select to authenticated
      using (bucket_id = 'partner-brand' and (select public.partners_brand_can_write(name)));   -- o admin lista/baixa os próprios arquivos; o público lê pela URL do bucket público
  end if;
end $$;
-- Sem policy de update: não há upsert nem substituição (cada logo é um arquivo novo).
