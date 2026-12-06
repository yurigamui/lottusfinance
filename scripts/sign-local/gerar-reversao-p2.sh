#!/usr/bin/env bash
# Gera os arquivos de REVERSÃO da Parte 2 do Sign (migrações 20261201120000 a 20261201125000, M1 a M6) a partir de um banco ANTES de aplicá-las.
# Rode no banco ANTES de aplicar a Parte 2 (o script recusa se M1 já estiver aplicada). Só LÊ o banco indicado (padrão "sign_antes", porta 54350).
# Os arquivos contêm código das funções do banco: grave FORA do repositório (público). O script recusa um diretório de saída dentro do repositório.
#   Uso: scripts/sign-local/gerar-reversao-p2.sh <banco ANTES de aplicar> <diretório de saída, fora do repositório>
# Saída (um arquivo por migração, mais um "tudo"):
#   reversao-p2-m8.sql  (secao 2.8, 20261203130000) devolve sign_env_inbox (sem expires_at e sem o desempate s.id) e sign_my_link (sem a trava for update of s) ao corpo anterior,
#                       lido do banco de origem (ANTES da Parte 2). Os grants e a volatilidade de sign_env_inbox vem do mesmo banco (alter function ... stable|volatile).
#   reversao-p2-m7.sql  (secao 2.6, 20261203120000) devolve sign_env_remind, sign_env_cancel, sign_env_my_link e _senv_notify, remove _senv_owner_ok, e a volatilidade de sign_env_pdf,
#                       sign_env_inbox, sign_my_documents, sign_contacts_list, sign_me e (ciclo 3) das 6 autenticadas restantes (alter function ... stable, lida do banco de origem)
#   reversao-p2-m6.sql  devolve sign_env_public_decline e sign_env_public_submit
#   reversao-p2-m5.sql  devolve sign_env_create
#   reversao-p2-m4.sql  remove a tabela sign_env_idem, a purga e o agendamento (RECUSA se alguma função ainda citar sign_env_idem: M5 aplicada)
#   reversao-p2-m3.sql  devolve sign_env_list e sign_env_get; remove sign_env_signer_cpf e _senv_cap/_senv_email_norm (RECUSA se a M7 ainda os usar)
#   reversao-p2-m2.sql  remove sign_env_page; recria sign_envelopes_owner_idx; remove sign_envelopes_owner_created_id_idx
#   reversao-p2-m1.sql  remove os 7 helpers (RECUSA se qualquer OUTRA função ainda citar um deles: M2/M3/M5/M6 aplicadas)
#   reversao-p2-tudo.sql  M6, M5, M4, M3, M2, M1 numa só transação (os guardas veem as reversões anteriores da mesma transação)
# ORDEM DE REVERSÃO: M8, M7, M6, M5, M4, M3, M2, M1. Cada arquivo começa com \set ON_ERROR_STOP on e begin; e termina com commit;. Se um guarda recusar, a transação
# aborta e NADA é alterado (também em psql sem ON_ERROR_STOP, porque o commit de uma transação abortada vira rollback).
# O que NÃO reverte: ver o cabeçalho de cada migração (dados já gravados; as chaves de idempotência são perdidas no drop table da M4).
# O arquivo da 20261130140000 (gerar-reversao-1-6b.sh) só pode ser usado DEPOIS de reverter M3 e M5.
set -e
DB="${1:-sign_antes}"
DIR="${2:?uso: gerar-reversao-p2.sh <banco ANTES de aplicar> <diretório de saída, fora do repositório>}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$(realpath -m "$DIR")"
case "$DIR/" in
  "$REPO"/*) echo "recuso gravar dentro do repositório: $DIR" >&2; exit 2 ;;
esac
mkdir -p "$DIR"
PSQL=(psql -X -q -h 127.0.0.1 -p "${PGPORT:-54350}" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tA)
if [ "$("${PSQL[@]}" -c "select to_regprocedure('public._sign_env_item(uuid)') is not null")" = "t" ]; then
  echo "recuso: este banco já tem a M1 aplicada. Gere a reversão ANTES de aplicar a Parte 2 (estado anterior)." >&2; exit 2
fi
def() { "${PSQL[@]}" -c "select pg_get_functiondef('$1'::regprocedure) || ';'" ; }
for f in 'public.sign_env_remind(uuid)' 'public.sign_env_cancel(uuid)' 'public.sign_env_my_link(uuid)' 'public._senv_notify(uuid,boolean)' 'public.sign_env_public_decline(text,text)' 'public.sign_env_public_submit(text,text,boolean)' 'public.sign_env_create(jsonb)' 'public.sign_env_list()' 'public.sign_env_get(uuid)' 'public.sign_env_inbox()' 'public.sign_my_link(uuid)'; do
  [ "$("${PSQL[@]}" -c "select to_regprocedure('$f') is not null")" = "t" ] || { echo "falta $f no banco $DB" >&2; exit 1; }
done
IDX="$("${PSQL[@]}" -c "select replace(indexdef, 'CREATE INDEX ', 'CREATE INDEX IF NOT EXISTS ') || ';' from pg_indexes where schemaname = 'public' and indexname = 'sign_envelopes_owner_idx'")"
[ -n "$IDX" ] || { echo "falta o índice sign_envelopes_owner_idx no banco $DB" >&2; exit 1; }

m8() {
  echo "-- M8 (secao 2.8): devolve sign_env_inbox e sign_my_link à definição anterior e a volatilidade de sign_env_inbox (gerada de $DB). Os grants não mudam."
  def 'public.sign_env_inbox()'; def 'public.sign_my_link(uuid)'
  local v
  v="$("${PSQL[@]}" -c "select case provolatile when 's' then 'STABLE' when 'i' then 'IMMUTABLE' else 'VOLATILE' end from pg_proc where oid = 'public.sign_env_inbox()'::regprocedure")"
  echo "ALTER FUNCTION public.sign_env_inbox() $v;"
}
m7() {
  echo "-- M7 (secao 2.6, ciclo 2): devolve sign_env_remind, sign_env_cancel, sign_env_my_link e _senv_notify à definição anterior e a volatilidade das 5 autenticadas (gerada de $DB)"
  def 'public.sign_env_remind(uuid)'; def 'public.sign_env_cancel(uuid)'; def 'public.sign_env_my_link(uuid)'; def 'public._senv_notify(uuid,boolean)'
  local f v
  for f in 'public.sign_env_pdf(uuid)' 'public.sign_env_inbox()' 'public.sign_my_documents()' 'public.sign_contacts_list()' 'public.sign_me()' 'public.sign_company_docs(uuid)' 'public.sign_company_requests()' 'public.sign_company_doc_open(uuid,text,text)' 'public.sign_otp_delivery()' 'public.sign_messaging_get()' 'public.sign_roots_list()'; do
    v="$("${PSQL[@]}" -c "select case provolatile when 's' then 'STABLE' when 'i' then 'IMMUTABLE' else 'VOLATILE' end from pg_proc where oid = '$f'::regprocedure")"
    echo "ALTER FUNCTION $f $v;"
  done
  echo "drop function if exists public._senv_owner_ok(uuid);  -- helper novo do ciclo 3 (N-3); a remind anterior acima nao o usa"
}
m6() { echo "-- M6: devolve as duas funções públicas à definição anterior (gerada de $DB)"; def 'public.sign_env_public_decline(text,text)'; def 'public.sign_env_public_submit(text,text,boolean)'; echo "-- (sem revoke/grant: os grants públicos nunca foram alterados)"; }
m5() { echo "-- M5: devolve sign_env_create à definição anterior (gerada de $DB)"; def 'public.sign_env_create(jsonb)'; }
m4() {
  echo "-- M4: remove a tabela de idempotência"
  cat <<'SQL'
do $g$ begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> '_sign_env_idem_purge' and p.prosrc like '%sign_env_idem%') then
    raise exception 'recusado: ainda há funções que usam sign_env_idem (M5 aplicada). Reverta a M5 (reversao-p2-m5.sql) antes da M4; nada foi alterado.';
  end if;
end $g$;
do $c$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('lottus-sign-env-idem-purge'); exception when others then null; end;
  end if;
end $c$;
drop function if exists public._sign_env_idem_purge();
drop table if exists public.sign_env_idem;
SQL
}
m3() {
  echo "-- M3: devolve sign_env_list e sign_env_get; remove sign_env_signer_cpf e os helpers do teto (_senv_cap, _senv_email_norm; ciclo 3) (gerada de $DB)"
  def 'public.sign_env_list()'; def 'public.sign_env_get(uuid)'; echo "drop function if exists public.sign_env_signer_cpf(uuid);"
  cat <<'SQL'
do $g$ begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname not in ('_senv_cap', '_senv_email_norm') and p.prosrc ~ '_senv_cap|_senv_email_norm') then
    raise exception 'recusado: ainda ha funcoes que usam _senv_cap/_senv_email_norm (M7 aplicada). Reverta a M7 (reversao-p2-m7.sql) antes da M3; nada foi alterado.';
  end if;
end $g$;
drop function if exists public._senv_cap(uuid, text);
drop function if exists public._senv_email_norm(text);
SQL
}
m2() { echo "-- M2: remove sign_env_page e o índice novo; recria o índice antigo"; echo "drop function if exists public.sign_env_page(integer, timestamptz, uuid, text, text);"; echo "$IDX"; echo "drop index if exists public.sign_envelopes_owner_created_id_idx;"; }
m1() {
  echo "-- M1: remove os 7 helpers (por último: as demais usam estes helpers)"
  cat <<'SQL'
do $g$ begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname not in ('_sign_env_state','_sign_norm_q','_sign_text_safe','_sign_signer_name_ok','_sign_profile_complete','_senv_detail_url','_sign_env_item')
      and p.prosrc ~ '_sign_env_state|_sign_norm_q|_sign_text_safe|_sign_signer_name_ok|_sign_profile_complete|_senv_detail_url|_sign_env_item') then
    raise exception 'recusado: ainda há funções que usam os helpers da M1 (M2, M3, M5 ou M6 aplicadas). Reverta M6, M5, M4, M3 e M2 antes da M1; nada foi alterado.';
  end if;
end $g$;
drop function if exists public._sign_env_item(uuid);
drop function if exists public._sign_signer_name_ok(text);
drop function if exists public._sign_text_safe(text);
drop function if exists public._sign_env_state(text, timestamptz, boolean, boolean);
drop function if exists public._sign_norm_q(text);
drop function if exists public._sign_profile_complete(uuid);
drop function if exists public._senv_detail_url(uuid);
SQL
}
arq() { # $1 = nome, $2.. = seções
  local out="$DIR/reversao-p2-$1.sql"; shift
  { echo '\set ON_ERROR_STOP on'; echo 'begin;'; echo "-- reversão da Parte 2 do Sign (gerada de $DB). ORDEM: M6, M5, M4, M3, M2, M1."; for s in "$@"; do "$s"; done; echo 'commit;'; } > "$out"
}
arq m8 m8; arq m7 m7; arq m6 m6; arq m5 m5; arq m4 m4; arq m3 m3; arq m2 m2; arq m1 m1; arq tudo m8 m7 m6 m5 m4 m3 m2 m1
echo "reversões gravadas em $DIR (reversao-p2-m8.sql ... m1.sql e reversao-p2-tudo.sql)"
