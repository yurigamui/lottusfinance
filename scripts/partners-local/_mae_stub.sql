-- Reprodução mínima do banco de produção para testar a migração 20261209130000 (contrato-mãe opcional). Postgres LOCAL descartável.
-- _op_try_approve e _operation_documents_missing são STUBS fiéis ao contrato de produção: aprova quando _operation_documents_missing vem vazio.
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;

create table public.funders (id uuid primary key default gen_random_uuid(), active boolean not null default true, legal_name text not null default 'Fundo', trade_name text, kind text not null default 'fidc', cnpj text not null default '0', require_signature boolean not null default false);
create table public.funder_members (id uuid primary key default gen_random_uuid(), funder_id uuid not null references public.funders, user_id uuid not null, name text not null default 'Membro', cpf text not null default '0', role text not null default 'admin', can_sign boolean not null default true, active boolean not null default true);
create table public.companies (id uuid primary key default gen_random_uuid(), legal_name text not null, cnpj text not null);
create table public.operations (id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies, funder_id uuid references public.funders, instrument text, source text not null default 'manual', schedule_id uuid,
  status text not null default 'requested', gross_amount numeric not null default 1000, funder_declined_at timestamptz, funder_signed_at timestamptz, funder_signed_by uuid, funder_ready_at timestamptz, signed_by uuid, created_at timestamptz not null default now(), updated_at timestamptz);
create table public.funder_parties (id uuid primary key default gen_random_uuid(), funder_id uuid not null, kind text not null, cnpj text, representatives jsonb);
create table public.fund_collections (id uuid primary key default gen_random_uuid(), kind text not null, ref_id uuid, status text not null default 'open', created_at timestamptz not null default now());
create table public.fund_collection_signers (id bigserial primary key, collection_id uuid not null, status text not null, signed_at timestamptz);
create table public.fund_documents (id uuid primary key default gen_random_uuid(), company_id uuid, operation_id uuid, kind text, status text, signer jsonb, created_at timestamptz not null default now());
create table public.operation_requests (id uuid primary key default gen_random_uuid(), operation_id uuid);
create table public.signature_evidence (id bigserial primary key, kind text not null, ref_id text, company_id uuid, signed_at timestamptz not null default now(), document jsonb not null default '{}');
create table public.operation_external_docs (id bigserial primary key, operation_id uuid, funder_id uuid, kind text, platform text, signed_on date, file_path text, file_name text, evidence_id bigint, registered_by uuid);
create table public.funder_changes (id bigserial primary key, funder_id uuid, member_id uuid, action text, details jsonb);

create function public._today_br() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function public._partner() returns public.funder_members language plpgsql stable security definer set search_path = '' as $$
declare m public.funder_members; begin
  select * into m from public.funder_members where user_id = auth.uid() and active limit 1;
  if not found then raise exception 'forbidden'; end if; return m; end $$;
create function public._partner_check_limit(m public.funder_members, a numeric) returns void language sql as $$ select 1 $$;
create function public._col_done(p uuid) returns boolean language sql stable as $$ select false $$;
create function public._op_refs(p uuid) returns text[] language sql stable as $$ select array[p::text] $$;
create function public._op_ids(p uuid) returns uuid[] language sql stable as $$ select array[p] $$;
create function public._operation_document(p uuid) returns jsonb language sql stable as $$ select jsonb_build_object('operation_id', p) $$;
-- item genérico (legado): obrigatório; ok se há evidência do tipo para a referência/empresa
create function public._doc_item(p_key text, p_label text, p_kind text, p_refs text[], p_company uuid, p_until timestamptz) returns jsonb language sql stable as $$
  select jsonb_build_object('key', p_key, 'label', p_label, 'required', true, 'ok',
    exists (select 1 from public.signature_evidence e where e.kind = p_kind and ((p_refs is not null and e.ref_id = any(p_refs)) or (p_refs is null and e.company_id = p_company))), 'signed_at', null, 'signer', null, 'version', null) $$;
create function public._external_evidence(p_kind text, p_ref text, p_company uuid, p_uid uuid, p_name text, p_cpf text, p_plat text, p_date date, p_label text, p_path text, p_fname text) returns bigint language plpgsql as $$
declare i bigint; begin
  insert into public.signature_evidence (kind, ref_id, company_id, signed_at, document) values (p_kind, p_ref, p_company, p_date, jsonb_build_object('external', 'true', 'path', p_path)) returning id into i; return i; end $$;
create function public._record_signature_full(u uuid, k text, ref text, c uuid, d jsonb, n text, cpf text, r1 text, r2 text) returns void language sql as $$
  insert into public.signature_evidence (kind, ref_id, company_id, document) values (k, ref, c, d) $$;
-- stub: itens obrigatórios e não atendidos
create function public._operation_documents_missing(p_op uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(public._operation_documents(p_op)) x where (x->>'required')::boolean and not (x->>'ok')::boolean); end $$;
create function public._op_try_approve(p_op uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_array_length(public._operation_documents_missing(p_op)) = 0 then update public.operations set status = 'approved' where id = p_op; return true; end if;
  return false; end $$;
-- marcador: a função já existe em produção; o corpo real vem do estado anterior (rollback) ou da migração
create function public._op_docs(p_op uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$ begin return '{}'::jsonb; end $$;
