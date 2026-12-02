-- 20261201123000_sign_p2_idem_tabela.sql   (M4 da Parte 2 do Lottus Sign)
-- Plataforma: Lottus Sign, Parte 2 (Envio e acompanhamento), etapa 2.0 (banco). Desenho: docs/agente/sign/parte-2-arquitetura-migracao.md
-- Estado: PRONTA, NAO APLICADA. Testada so no Postgres local do Sign (scripts/sign-local). NADA foi aplicado em producao (e nao deve ser sem OK do Yuri).
--
-- O que faz (aditiva; nenhuma RPC muda aqui):
--   Tabela sign_env_idem (owner, idem) -> envelope_id: chave de idempotencia do sign_env_create (M5), por DONO. Guarda ids, data e payload_hash (ciclo 2, M-2 da auditoria):
--   sha256 de uma impressao digital canonica de TODO o payload relevante (sha256 do PDF, nome do documento, mensagem, signatarios normalizados e ordenados,
--   sequential, expires_days). O replay so vale se a impressao digital for igual; senao idem_mismatch. Nada de PDF nem de dado legivel de pessoa (so o hash).
--   RLS ligada e SEM policy: so as RPCs DEFINER escrevem e leem. Sem grant a anon/authenticated (o Supabase concede por default privileges, entao o revoke e explicito).
--   _sign_env_idem_purge(): apaga chaves com mais de 48 h (rede de seguranca). A regra de 24 h NAO depende dele: sign_env_create apaga, por dono, as de mais de 24 h.
--   Agenda a purga diaria no pg_cron (lottus-sign-env-idem-purge, 03:17) SE a extensao existir; sem pg_cron nada acontece (mesmo padrao da purga do outbox).
--
-- ORDEM DE APLICACAO: independe de M1 a M3 (so das pre-condicoes abaixo), mas DEVE vir antes da M5 (sign_env_create a usa). Ordem recomendada: M1, M2, M3, M4, M5, M6.
-- Aplicar com:  psql -v ON_ERROR_STOP=1 --single-transaction -f <arquivo>   (com backup antes; sem \set/begin/commit na migracao).
-- Como reverter: arquivo gerado ANTES de aplicar por scripts/sign-local/gerar-reversao-p2.sh (reversao-p2-m4.sql): cron.unschedule condicional, drop table e
--   drop function. O arquivo RECUSA rodar (nada e alterado) enquanto alguma funcao ainda citar sign_env_idem (M5 aplicada). ORDEM DE REVERSAO: M6, M5, M4, M3, M2, M1.
-- O que NAO reverte: as chaves de idempotencia gravadas sao PERDIDAS no drop table (vivem no maximo 24 h; perde-se so a protecao contra reenvio das ultimas 24 h).
--
-- Idempotente: 2a execucao nao muda nada (o agendamento e refeito com o mesmo nome).

do $pre$
begin
  if to_regclass('public.sign_envelopes') is null or to_regclass('auth.users') is null then
    raise exception 'pre-condicao: tabelas public.sign_envelopes e auth.users nao existem; aplique as migracoes anteriores';
  end if;
end $pre$;

create table if not exists public.sign_env_idem (
  owner uuid not null references auth.users(id),
  idem uuid not null,
  envelope_id uuid not null references public.sign_envelopes(id),
  payload_hash text not null,
  created_at timestamptz not null default now(),
  primary key (owner, idem)
);
create index if not exists sign_env_idem_env_idx on public.sign_env_idem (envelope_id);       -- FK
create index if not exists sign_env_idem_created_idx on public.sign_env_idem (created_at);    -- purga
alter table public.sign_env_idem enable row level security;                                   -- sem policy: so via RPC DEFINER
revoke all on public.sign_env_idem from public, anon, authenticated;

create or replace function public._sign_env_idem_purge()
returns integer language plpgsql security definer set search_path = ''
as $f$
declare n integer;
begin
  delete from public.sign_env_idem where created_at < now() - interval '48 hours';
  get diagnostics n = row_count;
  return n;
end $f$;
revoke all on function public._sign_env_idem_purge() from public, anon, authenticated;
grant execute on function public._sign_env_idem_purge() to service_role;

do $c$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('lottus-sign-env-idem-purge'); exception when others then null; end;
    execute $q$select cron.schedule('lottus-sign-env-idem-purge', '17 3 * * *', 'select public._sign_env_idem_purge()')$q$;
  end if;
end $c$;
