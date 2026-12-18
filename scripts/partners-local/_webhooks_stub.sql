-- Complemento do _conexoes_stub.sql para testar 20261217200000_partners_conexoes_webhooks.sql localmente (NÃO é produção).
-- Vault: tabela comum com a mesma interface usada (create_secret/update_secret/decrypted_secrets).
create schema vault;
create table vault.decrypted_secrets (id uuid primary key default gen_random_uuid(), name text unique, decrypted_secret text, description text);
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null) returns uuid language sql as
  $$ insert into vault.decrypted_secrets (name, decrypted_secret, description) values (new_name, new_secret, new_description) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null, new_key_id uuid default null) returns void language sql as
  $$ update vault.decrypted_secrets s set decrypted_secret = coalesce(new_secret, s.decrypted_secret) where s.id = secret_id $$;
alter table public.debenture_subscriptions add column quantity numeric default 1, add column unit_price numeric default 1000, add column pay_date date, add column created_at timestamptz default now();
-- trigger preexistente em operations (como em produção há outros): só para provar convivência
create function public._t_noop() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger t_preexistente before update on public.operations for each row execute function public._t_noop();
