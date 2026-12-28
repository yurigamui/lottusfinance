-- Exclusão de conta pelo app (exigência da App Store e do Google Play).
--
-- NÃO APLICADA EM PRODUÇÃO. Precisa do OK do Yuri e da conferência dos prazos de guarda pelo jurídico.
--
--   account_deletion_check()   o que acontece se a pessoa pedir agora (nada muda)
--   delete_my_account()        exclui agora ou, se a empresa que ficaria sem ninguém tem algo em aberto,
--                              registra o pedido e conclui sozinho quando tudo for quitado
--   cancel_account_deletion()  desiste do pedido agendado
--
-- O login é o mesmo do Partners, Sign, Wealth, Invest, One e Admin. Quem usa outra plataforma perde
-- só o que é do app; o login continua. Quem só usa o app perde também o login: o registro em
-- auth.users vira anônimo, sem senha e bloqueado. Ele não é apagado porque operações, aceites e
-- assinaturas apontam para ele, e apagar levaria junto registros que a lei manda guardar.
--
-- Guarda: quem assinou contrato ou operou tem o cadastro e os documentos separados em account_records
-- por 5 anos (seção 9 da Política de Privacidade; art. 10 da Lei 9.613/1998) e depois apagados pela
-- rotina. Operações, contratos e evidências de assinatura não são tocados.

-- ------------------------------------------------------------------ tabelas

create table if not exists public.account_deletions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  status        text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  requested_at  timestamptz not null default now(),
  finished_at   timestamptz,
  login_kept    boolean,
  other_access  text[] not null default '{}',
  records_until date
);
create unique index if not exists account_deletions_one_scheduled on public.account_deletions (user_id) where status = 'scheduled';
comment on table public.account_deletions is 'Pedidos de exclusão de conta do app. Só o identificador, sem dados pessoais.';

create table if not exists public.account_records (
  deletion_id uuid primary key references public.account_deletions (id),
  user_id     uuid not null,
  full_name   text,
  cpf         text,
  email       text,
  phone       text,
  purge_after date not null,
  created_at  timestamptz not null default now()
);
comment on table public.account_records is 'Cadastro de contas excluídas guardado por obrigação legal. Acesso só pelo servidor; a rotina apaga em purge_after.';

create table if not exists public.storage_purge_queue (
  id         bigint generated always as identity primary key,
  bucket     text not null,
  path       text not null,
  attempts   int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  unique (bucket, path)
);
comment on table public.storage_purge_queue is 'Arquivos a apagar pela função account-cleanup (o banco não pode apagar do Storage).';

alter table public.account_deletions enable row level security;
alter table public.account_records enable row level security;
alter table public.storage_purge_queue enable row level security;
revoke all on public.account_deletions, public.account_records, public.storage_purge_queue from anon, authenticated;

-- ------------------------------------------------------------------ regras

/** Tempo de guarda do cadastro depois da exclusão. Um lugar só para mudar. */
create or replace function public._account_records_period() returns interval
language sql immutable set search_path = '' as $$ select interval '5 years' $$;

/** Outras plataformas em que o mesmo login é usado */
create or replace function public._account_other_access(p_uid uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select 'partners' k where exists (select 1 from public.funder_members where user_id = p_uid and active)
    union all select 'admin' where exists (select 1 from public.staff_users where user_id = p_uid and active)
    union all select 'sign' where exists (select 1 from public.sign_accounts where user_id = p_uid)
    union all select 'wealth' where exists (select 1 from public.w_profiles where user_id = p_uid)
    union all select 'invest' where exists (select 1 from public.invest_accounts where user_id = p_uid)
    union all select 'one' where exists (select 1 from public.one_members where user_id = p_uid and active)
  ) x
$$;

/** O que a empresa ainda tem em aberto */
create or replace function public._company_open_items(p_company uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'operations', (select count(*) from public.operations where company_id = p_company and status in ('requested', 'in_review', 'approved', 'paid')),
    'buybacks', (select count(*) from public.buybacks where company_id = p_company and status = 'open'),
    'cases', (select count(*) from public.payment_cases where company_id = p_company and status = 'open'),
    'late_fees', (select count(*) from public.late_fees where company_id = p_company and status = 'open'))
$$;

/**
 * Situação de cada empresa da pessoa:
 *   leave    há outro administrador, ou a pessoa não é administradora: só sai
 *   promote  é a única administradora de uma equipe: precisa passar a administração
 *   wait     está sozinha e há algo em aberto: conclui quando for quitado
 *   close    está sozinha e nada em aberto: o acesso da empresa se encerra
 */
create or replace function public._account_deletion_plan(p_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (
    select c.id, coalesce(c.trade_name, c.legal_name) as name, me.access,
           (select count(*) from public.company_members o where o.company_id = c.id and o.user_id <> p_uid) as others,
           exists (select 1 from public.company_members o where o.company_id = c.id and o.user_id <> p_uid and o.access = 'admin') as other_admin,
           public._company_open_items(c.id) as open
    from public.company_members me join public.companies c on c.id = me.company_id
    where me.user_id = p_uid
  ), s as (
    select m.*, (select sum(v::int) from jsonb_each_text(m.open) e(k, v)) as open_total from m
  ), o as (
    select s.*, case when others > 0 and (access <> 'admin' or other_admin) then 'leave'
                     when others > 0 then 'promote'
                     when open_total > 0 then 'wait'
                     else 'close' end as outcome
    from s
  )
  select jsonb_build_object(
    'outcome', case when exists (select 1 from o where outcome = 'promote') then 'blocked'
                    when exists (select 1 from o where outcome = 'wait') then 'scheduled'
                    else 'now' end,
    'companies', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'access', access, 'outcome', outcome,
                                                               'open', case when outcome = 'wait' then open end) order by name) from o), '[]'::jsonb),
    'other_access', to_jsonb(public._account_other_access(p_uid)))
$$;

/** Assinou contrato ou operou: o cadastro precisa ser guardado pelo prazo legal */
create or replace function public._account_has_records(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.signature_evidence where signer_id = p_uid)
      or exists (select 1 from public.operations where requested_by = p_uid or signed_by = p_uid)
      or exists (select 1 from public.company_members m join public.operations o on o.company_id = m.company_id
                 where m.user_id = p_uid and m.access = 'admin')
$$;

/** Senha digitada há pouco: o app pede a senha logo antes de excluir */
create or replace function public._password_just_typed() returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' = 'password' and (a ->> 'timestamp')::numeric > extract(epoch from now() - interval '10 minutes'))
$$;

-- ------------------------------------------------------------------ execução

/** Encerra o acesso da empresa que ficou sem ninguém. Sem contrato nem operação, apaga tudo dela. */
create or replace function public._account_close_company(p_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.operations where company_id = p_company)
     or exists (select 1 from public.signature_evidence where company_id = p_company)
     or exists (select 1 from public.fund_documents where company_id = p_company)
     or exists (select 1 from public.api_partner_companies where company_id = p_company)
     or exists (select 1 from public.referrals where p_company in (referrer_company, referred_company)) then
    update public.scheduled_withdrawals set status = 'cancelled', executed_at = now() where company_id = p_company and status = 'scheduled';
    update public.operation_requests set status = 'cancelled', decided_at = now() where company_id = p_company and status = 'pending';
    update public.company_invites set status = 'revoked', updated_at = now() where company_id = p_company and status = 'pending';
    -- O endereço de recebimento de notas para de funcionar; se a empresa voltar, o app gera outro
    update public.companies set inbound_token = null where id = p_company;
    return;
  end if;

  insert into public.storage_purge_queue (bucket, path)
  select bucket_id, name from storage.objects
  where bucket_id in ('company-docs', 'invoices') and (storage.foldername(name))[1] = p_company::text
  union
  select 'company-docs', path from public.company_documents where company_id = p_company
  union
  select 'invoices', xml_path from public.invoices where company_id = p_company and xml_path is not null
  on conflict do nothing;

  perform set_config('lottus.allow_purge', 'on', true);
  delete from public.companies where id = p_company;
  perform set_config('lottus.allow_purge', 'off', true);
end $$;

/** Tira o login do ar: anônimo, sem senha, sem sessão e bloqueado. O e-mail fica livre para um novo cadastro. */
create or replace function public._account_close_login(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where user_id = p_uid;
  delete from auth.identities where user_id = p_uid;
  delete from auth.one_time_tokens where user_id = p_uid;
  delete from auth.mfa_factors where user_id = p_uid;
  update auth.users set
    email = 'excluido-' || p_uid || '@conta-excluida.invalid', encrypted_password = '', email_confirmed_at = null,
    phone = null, phone_confirmed_at = null, email_change = '', phone_change = '',
    confirmation_token = '', recovery_token = '', email_change_token_new = '', email_change_token_current = '',
    phone_change_token = '', reauthentication_token = '',
    raw_user_meta_data = '{}'::jsonb, raw_app_meta_data = '{}'::jsonb,
    banned_until = now() + interval '100 years', deleted_at = now(), updated_at = now()
  where id = p_uid;
end $$;

/**
 * Trava convites, empresas e equipes da pessoa: ninguém entra, sai nem muda de acesso enquanto o plano é conferido.
 * Os convites vêm primeiro, na mesma ordem de accept_invite: aceitar e excluir juntos acontece um depois do outro.
 */
create or replace function public._account_lock_companies(p_uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.company_invites
  where status = 'pending' and (company_id in (select company_id from public.company_members where user_id = p_uid)
                                or email = (select lower(email) from auth.users where id = p_uid))
  order by id for update;
  -- "no key": set_member_access e remove_member gravam no histórico, que referencia a empresa; com "for update" daria deadlock
  perform 1 from public.companies where id in (select company_id from public.company_members where user_id = p_uid) order by id for no key update;
  perform 1 from public.company_members where company_id in (select company_id from public.company_members where user_id = p_uid)
  order by company_id, user_id for update;
end $$;

/**
 * Tira o nome e o e-mail da pessoa do histórico e dos avisos das empresas por onde ela passou. Fica o
 * identificador: enquanto durar a guarda legal, account_records diz de quem é.
 */
create or replace function public._account_scrub_history(p_uid uuid, p_name text, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare c uuid; k text;
begin
  -- Entrada e saída da própria pessoa
  update public.activity_log set details = details || jsonb_build_object('name', 'Conta excluída', 'user_id', p_uid)
  where actor_id = p_uid and action in ('member_joined', 'member_left') and details ? 'name';

  for c in select company_id from public.company_members where user_id = p_uid
           union select company_id from public.activity_log where actor_id = p_uid
           union select company_id from public.company_invites where accepted_by = p_uid or email = lower(p_email) loop
    update public.activity_log set details = details || jsonb_build_object('email', 'conta excluída')
    where company_id = c and lower(details ->> 'email') = lower(p_email);

    -- O resto só tem o nome. Se outra pessoa que está ou esteve na empresa tem o mesmo nome, não dá para saber de quem é
    continue when exists (
      select 1 from public.profiles o where o.full_name = p_name and o.id <> p_uid
        and (exists (select 1 from public.company_members m where m.company_id = c and m.user_id = o.id)
          or exists (select 1 from public.activity_log l where l.company_id = c and l.actor_id = o.id)
          or exists (select 1 from public.company_invites i where i.company_id = c and i.accepted_by = o.id)));
    foreach k in array array['name', 'member', 'requested_by'] loop
      update public.activity_log set details = details || jsonb_build_object(k, 'Conta excluída', 'user_id', p_uid)
      where company_id = c and details ->> k in (p_name, p_email) and action not in ('member_joined', 'member_left');
    end loop;
    update public.notifications set body = 'Conta excluída' || substr(body, length(p_name) + 1)
    where company_id = c and kind = 'request_pending' and starts_with(body, p_name || ' pediu ');
  end loop;
end $$;

/** Faz a exclusão e diz se fez. Quem chama já conferiu o plano, com as empresas travadas. */
create or replace function public._account_delete(p_request uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r        public.account_deletions%rowtype;
  p        public.profiles%rowtype;
  u        auth.users%rowtype;
  m        record;
  v_other  text[];
  v_keep   boolean;
  v_until  date;
  v_alone  boolean;
begin
  select * into r from public.account_deletions where id = p_request and status = 'scheduled' for update;
  if not found then return false; end if;
  select * into p from public.profiles where id = r.user_id;
  select * into u from auth.users where id = r.user_id;
  v_other := public._account_other_access(r.user_id);
  v_keep  := public._account_has_records(r.user_id);
  if v_keep then v_until := (now() + public._account_records_period())::date; end if;

  -- Pedidos e saques da própria pessoa
  update public.scheduled_withdrawals set status = 'cancelled', executed_at = now() where created_by = r.user_id and status = 'scheduled';
  update public.operation_requests set status = 'cancelled', decided_at = now() where requested_by = r.user_id and status = 'pending';

  -- Histórico: quem mantém o login em outra plataforma mantém o nome
  if cardinality(v_other) = 0 then perform public._account_scrub_history(r.user_id, p.full_name, u.email); end if;

  -- Empresas. O nome no histórico vem de _display_name, então some junto com o cadastro
  for m in select company_id, access from public.company_members where user_id = r.user_id order by company_id loop
    v_alone := not exists (select 1 from public.company_members o where o.company_id = m.company_id and o.user_id <> r.user_id);
    if v_alone then
      -- Espera quem estiver entrando neste instante (cadastro, API) e confere de novo
      perform 1 from public.companies where id = m.company_id for update;
      v_alone := not exists (select 1 from public.company_members o where o.company_id = m.company_id and o.user_id <> r.user_id);
    end if;
    if not v_alone and m.access = 'admin'
       and not exists (select 1 from public.company_members o where o.company_id = m.company_id and o.user_id <> r.user_id and o.access = 'admin') then
      raise exception 'last_admin';
    end if;
    insert into public.activity_log (company_id, actor_id, action, details)
    values (m.company_id, r.user_id, 'member_left', jsonb_build_object('via', 'account_deleted'));
    delete from public.company_members where company_id = m.company_id and user_id = r.user_id;
    if v_alone then perform public._account_close_company(m.company_id); end if;
  end loop;
  delete from public.onboarding where user_id = r.user_id;
  delete from public.api_signers where user_id = r.user_id;
  delete from public.company_invites where accepted_by = r.user_id or email = lower(u.email);

  -- A pessoa pode ter entrado em outra empresa, por outro aparelho, enquanto a exclusão rodava
  perform 1 from auth.users where id = r.user_id for update;
  if exists (select 1 from public.company_members where user_id = r.user_id) then raise exception 'try_again'; end if;

  -- Aparelhos (com o token de push), as sessões deles e os avisos
  delete from auth.sessions where id in (select session_id from public.user_devices where user_id = r.user_id);
  delete from public.user_devices where user_id = r.user_id;
  delete from public.notifications where user_id = r.user_id;

  -- Documento e selfie: guardados pelo prazo legal, ou apagados já. O Wealth usa a mesma verificação.
  if not v_keep and not ('wealth' = any(v_other)) then
    insert into public.storage_purge_queue (bucket, path)
    select 'kyc', name from storage.objects where bucket_id = 'kyc' and (storage.foldername(name))[1] = r.user_id::text
    on conflict do nothing;
    perform set_config('lottus.allow_purge', 'on', true);
    delete from public.identity_verifications where user_id = r.user_id;
    -- O aceite da biometria não é de nenhuma empresa: sai junto com as fotos
    delete from public.consents where user_id = r.user_id and company_id is null;
    perform set_config('lottus.allow_purge', 'off', true);
  end if;

  if cardinality(v_other) > 0 then
    -- Nome e CPF continuam: são o cadastro da pessoa nas outras plataformas
    update public.profiles set active_company_id = null, updated_at = now() where id = r.user_id;
    v_until := null;
  else
    if v_keep then
      insert into public.account_records (deletion_id, user_id, full_name, cpf, email, phone, purge_after)
      values (r.id, r.user_id, p.full_name, p.cpf, coalesce(p.email, u.email), coalesce(p.phone, u.phone), v_until);
    else
      update public.email_log set recipient = 'conta-excluida' where recipient = lower(u.email);
    end if;
    delete from public.profiles where id = r.user_id;
    perform public._account_close_login(r.user_id);
  end if;

  update public.account_deletions
  set status = 'done', finished_at = now(), login_kept = cardinality(v_other) > 0, other_access = v_other, records_until = v_until
  where id = r.id;
  perform public._call_function('account-cleanup', '{}'::jsonb);
  return true;
end $$;

-- ------------------------------------------------------------------ app

create or replace function public.account_deletion_check() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  return public._account_deletion_plan(auth.uid()) || jsonb_build_object(
    'keeps_records', public._account_has_records(auth.uid()),
    'records_years', extract(year from public._account_records_period())::int,
    'requested_at', (select requested_at from public.account_deletions where user_id = auth.uid() and status = 'scheduled'));
end $$;

create or replace function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_plan jsonb;
  v_id   uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not public._password_just_typed() then raise exception 'reauth_required'; end if;

  -- Trava a pessoa e as empresas: dois administradores saindo juntos não deixam a equipe sem administrador
  -- "no key": o histórico e os convites referenciam a pessoa; com "for update" daria deadlock com outra ação dela
  perform 1 from auth.users where id = v_uid and deleted_at is null for no key update;
  if not found then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform public._account_lock_companies(v_uid);

  v_plan := public._account_deletion_plan(v_uid);
  if v_plan ->> 'outcome' = 'blocked' then raise exception 'last_admin'; end if;

  insert into public.account_deletions (user_id) values (v_uid)
  on conflict (user_id) where status = 'scheduled' do update set user_id = excluded.user_id
  returning id into v_id;
  if v_plan ->> 'outcome' = 'now' then perform public._account_delete(v_id); end if;

  return jsonb_build_object(
    'status', (select status from public.account_deletions where id = v_id),
    'login_kept', (select login_kept from public.account_deletions where id = v_id));
end $$;

create or replace function public.cancel_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  update public.account_deletions set status = 'cancelled', finished_at = now() where user_id = auth.uid() and status = 'scheduled';
end $$;

-- ------------------------------------------------------------------ rotina e arquivos

/** Todo dia: conclui os pedidos agendados que já podem sair e apaga os cadastros com prazo vencido */
create or replace function public._account_deletion_routine() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; v_email text; v_name text; v_mail uuid; v_done int := 0; v_purged int := 0;
begin
  for r in select id, user_id from public.account_deletions where status = 'scheduled' order by requested_at loop
    begin
      perform public._account_lock_companies(r.user_id);
      continue when public._account_deletion_plan(r.user_id) ->> 'outcome' <> 'now';
      select u.email, split_part(coalesce(p.full_name, ''), ' ', 1) into v_email, v_name
      from auth.users u left join public.profiles p on p.id = u.id where u.id = r.user_id;
      -- Desistiu enquanto a rotina esperava a trava
      continue when not public._account_delete(r.id);
      v_done := v_done + 1;
      -- A Apple pede a confirmação quando a exclusão não é na hora. Respeita a pausa geral de e-mails.
      if v_email is not null then
        begin
          v_mail := public._send_email(
            v_email, 'Sua conta no app Lottus foi excluída',
            public._email_html('Sua conta no app foi excluída.', array[
              'Olá, ' || public._html_escape(v_name) || '.',
              'Você pediu a exclusão da sua conta no app Lottus. Não há mais nada em aberto na empresa e a exclusão foi concluída.',
              'Contratos, operações e assinaturas continuam guardados pelo prazo da lei, como explica a nossa Política de Privacidade.'], null, null),
            'Sua conta no app Lottus foi excluída. Contratos, operações e assinaturas continuam guardados pelo prazo da lei.',
            'account_deleted', '{}'::jsonb);
          update public.email_log set recipient = 'conta-excluida' where id = v_mail;
        exception when others then raise warning 'lottus: conta % excluída, mas a confirmação não saiu: %', r.id, sqlerrm;
        end;
      end if;
    exception when others then raise warning 'lottus: exclusão de conta % não concluída: %', r.id, sqlerrm;
    end;
  end loop;

  for r in select deletion_id, user_id, email, created_at from public.account_records where purge_after <= current_date loop
    begin
      insert into public.storage_purge_queue (bucket, path)
      select 'kyc', name from storage.objects where bucket_id = 'kyc' and (storage.foldername(name))[1] = r.user_id::text
      on conflict do nothing;
      perform set_config('lottus.allow_purge', 'on', true);
      delete from public.identity_verifications where user_id = r.user_id;
      perform set_config('lottus.allow_purge', 'off', true);
      -- O mesmo e-mail pode ter voltado com uma conta nova: só os registros de antes da exclusão
      update public.email_log set recipient = 'conta-excluida' where recipient = lower(r.email) and created_at <= r.created_at;
      delete from public.account_records where deletion_id = r.deletion_id;
      v_purged := v_purged + 1;
    exception when others then raise warning 'lottus: guarda vencida % não apagada: %', r.deletion_id, sqlerrm;
    end;
  end loop;

  if exists (select 1 from public.storage_purge_queue where attempts >= 20) then
    raise warning 'lottus: há arquivos de contas excluídas que falharam 20 vezes ou mais; ver storage_purge_queue.last_error';
  end if;
  if exists (select 1 from public.storage_purge_queue) then perform public._call_function('account-cleanup', '{}'::jsonb); end if;
  return jsonb_build_object('done', v_done, 'purged', v_purged);
end $$;

/** Sem limite de tentativas: arquivo de conta excluída não pode ficar esquecido. Os que mais falharam vão para o fim. */
create or replace function public._storage_purge_next(p_limit int default 100) returns table (id bigint, bucket text, path text)
language sql security definer set search_path = '' as $$
  update public.storage_purge_queue q set attempts = q.attempts + 1
  where q.id in (select x.id from public.storage_purge_queue x order by x.attempts, x.id limit p_limit for update skip locked)
  returning q.id, q.bucket, q.path
$$;

/** Sem erro, sai da fila; com erro, fica para a próxima rodada */
create or replace function public._storage_purge_done(p_ids bigint[], p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_error is null then delete from public.storage_purge_queue where id = any(p_ids);
  else update public.storage_purge_queue set last_error = left(p_error, 300) where id = any(p_ids); end if;
end $$;

-- Quem excluiu a conta aparece como "Conta excluída" nos históricos, não com o endereço anônimo
create or replace function public._display_name(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select full_name from public.profiles where id = p_uid),
    (select case when deleted_at is not null then 'Conta excluída' else email end from auth.users where id = p_uid),
    'Alguém')
$$;

-- ------------------------------------------------------------------ permissões

revoke all on function public.account_deletion_check(), public.delete_my_account(), public.cancel_account_deletion() from public, anon;
grant execute on function public.account_deletion_check(), public.delete_my_account(), public.cancel_account_deletion() to authenticated;

do $$
declare f text;
begin
  foreach f in array array['_account_records_period()', '_account_other_access(uuid)', '_company_open_items(uuid)', '_account_deletion_plan(uuid)',
    '_account_has_records(uuid)', '_password_just_typed()', '_account_close_company(uuid)', '_account_close_login(uuid)', '_account_lock_companies(uuid)',
    '_account_scrub_history(uuid, text, text)', '_account_delete(uuid)',
    '_account_deletion_routine()', '_storage_purge_next(int)', '_storage_purge_done(bigint[], text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

select cron.schedule('lottus-account-deletions', '15 9 * * *', 'select public._account_deletion_routine()');
