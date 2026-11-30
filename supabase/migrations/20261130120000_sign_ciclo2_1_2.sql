-- 20261130120000_sign_ciclo2_1_2.sql
-- Plataforma: Lottus Sign · ciclo 2 da seção 1.2 (pacote C2-12, item de banco: AC-R2 / A12-M2)
-- Origem: docs/agente/sign/secao-1-6-seguranca-da-conta.md (AC-R2, AC14) e docs/agente/sign/verificacao-1-2-ciclo-1.md
-- Estado: PRONTA, NÃO APLICADA. Testada só no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em produção.
-- Depende de: 20261126120000 a 20261129120000 já aplicadas.
--
-- O que NÃO reverte:
--   NÃO REVERTE: dados já gravados. Perfis com nome aceito antes continuam como estão em profiles.full_name; a migração NÃO altera nenhum dado.
--   NÃO REVERTE: onboarding_done=true já gravado (por nome que a nova regra recusaria) fica true; nada é desmarcado.
--   NÃO REVERTE: dados já purgados do outbox na 1.2 / C2-13.
--   Perfis que passariam a falhar (decisão do Yuri; consulta de leitura, não executada aqui):
--     -- select p.id, p.full_name from public.profiles p where nullif(p.full_name, '') is not null and not public._sign_name_ok(p.full_name);
--
-- O que faz
--   Troca a lista de proibição do nome por LISTA DE PERMISSÃO, numa só regra (_sign_name_ok) usada por _sign_profile_apply (gravação),
--   sign_me.profile_complete e sign_onboarding_done (estas duas já chamam _sign_name_ok desde a 20261129120000, por isso não são redefinidas aqui):
--     1. normaliza em NFC (marcas combinantes decompostas viram letra acentuada);
--     2. rejeita qualquer caractere das faixas: U+0001-001F, 007F-00A0, 00AD, 034F, 0300-036F, 061C, 115F-1160, 1680, 180B-180F,
--        2000-200F, 2028-202F, 205F-206F, 2800, 3000, 3164, FE00-FE0F, FEFF, FFA0 (controles, espaços especiais, invisíveis, marcas);
--     3. separa palavras só pelo espaço comum (U+0020), colapsa repetidos e apara;
--     4. exige 3 a 140 caracteres, 2 ou mais palavras e pelo menos 1 [[:alpha:]] em CADA palavra.
--   Todos os invisíveis aparecem aqui só como escapes \uXXXX (nunca literais). _sign_name_norm NÃO muda.
--   _sign_profile_apply passa a gravar o nome já em NFC (só gravações novas).
--   Limitação aceita: nomes com marcas combinantes que não existem pré-compostas (alguns alfabetos não latinos) ficam fora.
--   Locale do Postgres LOCAL de teste: C.UTF-8 (UTF8); [[:alpha:]] reconhece é, ç e 中 nele. Locale de produção: NÃO testado.
--
-- Verificação 0, antes de aplicar em QUALQUER ambiente (só leitura):
--   select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = '_sign_name_ok';   -- 1 linha: a 20261129120000 está aplicada
--   select datcollate, datctype, pg_encoding_to_char(encoding) from pg_database where datname = current_database();   -- deve ser UTF8
--
-- Como reverter (_sign_name_ok e _sign_profile_apply voltam à definição anterior; o resto da lista acima NÃO reverte)
--   1. ANTES de aplicar, salve as definições atuais FORA do repositório (público):
--        scripts/sign-local/gerar-reversao-c2-12.sh <banco> <arquivo fora do repo>
--   2. Para reverter, execute esse arquivo. Os grants continuam como estão.
--
-- Idempotente: create or replace e revoke/grant repetidos não mudam nada na 2ª execução.

-- Regra única do nome (lista de permissão). Interna: sem grant a ninguém além do dono.
create or replace function public._sign_name_ok(p text)
returns boolean language sql immutable set search_path = ''
as $$
  select case
    when p is null then false
    when normalize(p, nfc) ~ '[\u0001-\u001F\u007F-\u00A0\u00AD\u034F\u0300-\u036F\u061C\u115F-\u1160\u1680\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0]' then false
    else coalesce(
      char_length(btrim(regexp_replace(normalize(p, nfc), ' +', ' ', 'g'))) between 3 and 140
      and btrim(regexp_replace(normalize(p, nfc), ' +', ' ', 'g')) ~ '^[^ ]*[[:alpha:]][^ ]*( [^ ]*[[:alpha:]][^ ]*)+$', false)
  end
$$;

-- Gravação: a regra é a mesma. Resto idêntico à 20261126120000 (o nome gravado passa por NFC).
create or replace function public._sign_profile_apply(p_uid uuid, p_email text, p_name text, p_cpf text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_name text; v_cpf text; v_cur public.profiles; v_cur_cpf text; v_has boolean; i public.sign_identity;
begin
  if p_uid is null then raise exception 'email_not_confirmed'; end if;
  if p_name is not null then
    if not public._sign_name_ok(p_name) then raise exception 'invalid_name'; end if;
    v_name := public._sign_name_norm(normalize(p_name, nfc));
  end if;
  select * into v_cur from public.profiles where id = p_uid for update;
  v_has := found;
  v_cur_cpf := nullif(regexp_replace(coalesce(v_cur.cpf, ''), '\D', '', 'g'), '');
  if p_cpf is not null then
    v_cpf := regexp_replace(p_cpf, '\D', '', 'g');
    if v_cur_cpf is not null and v_cpf = '' then
      v_cpf := null;                                   -- salvar só o nome: o CPF atual continua
    elsif not public._cpf_ok(v_cpf) then
      raise exception 'invalid_cpf';
    elsif v_cur_cpf is not null then
      if v_cpf <> v_cur_cpf then raise exception 'cpf_locked'; end if;
      v_cpf := null;                                   -- igual ao atual: nada a gravar
    elsif public._sign_cpf_locked(p_uid) then
      select * into i from public.sign_identity where user_id = p_uid;
      if not (i.cert_verified_at is not null and i.cert_chain_ok and i.cert_cpf is not null and i.cert_cpf = v_cpf) then raise exception 'cpf_locked'; end if;
    end if;
  end if;
  if v_name is null and v_cpf is null then return; end if;
  if v_cpf is not null and exists (select 1 from public.profiles o where o.id <> p_uid and regexp_replace(coalesce(o.cpf, ''), '\D', '', 'g') = v_cpf) then raise exception 'cpf_in_use'; end if;
  if not v_has and v_cpf is null then raise exception 'invalid_cpf'; end if;
  insert into public.profiles (id, full_name, cpf, email) values (p_uid, v_name, v_cpf, p_email)
    on conflict (id) do update set
      full_name = coalesce(excluded.full_name, public.profiles.full_name),
      cpf = case when nullif(public.profiles.cpf, '') is null then coalesce(excluded.cpf, public.profiles.cpf) else public.profiles.cpf end,
      updated_at = now()
    where public.profiles.full_name is distinct from coalesce(excluded.full_name, public.profiles.full_name)
       or (nullif(public.profiles.cpf, '') is null and excluded.cpf is not null);
exception when unique_violation then raise exception 'cpf_in_use';
end $$;

revoke all on function public._sign_name_ok(text) from public, anon, authenticated;
revoke all on function public._sign_profile_apply(uuid, text, text, text) from public, anon, authenticated;
