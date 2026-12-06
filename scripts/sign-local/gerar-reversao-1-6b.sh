#!/usr/bin/env bash
# Gera o arquivo de reversão da migração 20261130140000_sign_aal2_demais.sql: as definições ATUAIS das 23 funções que ela substitui.
# Rode no banco ANTES de aplicar a migração. Só lê o banco indicado (padrão "sign_antes", porta 54350). O arquivo contém código das funções do banco:
# grave FORA do repositório (público). Ex.:  scripts/sign-local/gerar-reversao-1-6b.sh sign_antes ~/sign-reversao-1-6b.sql
# Nada é gravado em tabela pela migração; não há o que não reverta além de sessões já atendidas.
set -e
DB="${1:-sign_antes}"
OUT="${2:?uso: gerar-reversao-1-6b.sh <banco> <arquivo de saída, fora do repositório>}"
case "$(cd "$(dirname "$OUT")" && pwd)/" in
  "$(cd "$(dirname "$0")/../.." && pwd)"/*) echo "recuso gravar dentro do repositório: $OUT" >&2; exit 2 ;;
esac
psql -X -q -h 127.0.0.1 -p "${PGPORT:-54350}" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tA -c "
  select '\\set ON_ERROR_STOP on';
  select 'begin;';
  select '-- reversão da 20261130140000 (aal2 nas demais RPCs) (gerada de ' || current_database() || ')';
  select pg_get_functiondef(p.oid) || ';' from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('sign_account_save','sign_company_decide','sign_company_doc_open','sign_company_docs','sign_company_link','sign_company_requests','sign_company_unlink','sign_contact_delete','sign_contact_save','sign_contacts_list','sign_env_cancel','sign_env_create','sign_env_get','sign_env_inbox','sign_env_list','sign_env_my_link','sign_env_pdf','sign_env_remind','sign_my_documents','sign_my_link','sign_otp_delivery','sign_plan_request','sign_plan_state') order by p.proname;
  select '-- nada a remover: as 23 funções já existiam';
  select 'commit;';" > "$OUT"
echo "reversão gravada em $OUT ($(grep -c 'CREATE OR REPLACE FUNCTION' "$OUT") funções)"
