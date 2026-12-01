#!/usr/bin/env bash
# Gera o arquivo de reversão da migração 20261130130000_sign_aal2.sql: as definições ATUAIS das 6 funções que ela substitui, mais o drop de _sign_aal_ok.
# Rode no banco ANTES de aplicar a migração.
# Rode no banco ANTES de aplicar a migração. Só lê o banco indicado (padrão "sign_antes", porta 54350). O arquivo contém código das funções do banco:
# grave FORA do repositório (público). Ex.:  scripts/sign-local/gerar-reversao-1-6.sh sign_antes ~/sign-reversao-1-6.sql
# Nada é gravado em tabela pela migração; não há o que não reverta além de sessões já atendidas.
set -e
DB="${1:-sign_antes}"
OUT="${2:?uso: gerar-reversao-1-6.sh <banco> <arquivo de saída, fora do repositório>}"
case "$(cd "$(dirname "$OUT")" && pwd)/" in
  "$(cd "$(dirname "$0")/../.." && pwd)"/*) echo "recuso gravar dentro do repositório: $OUT" >&2; exit 2 ;;
esac
psql -X -q -h 127.0.0.1 -p "${PGPORT:-54350}" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tA -c "
  select '\\set ON_ERROR_STOP on';
  select 'begin;';
  select '-- reversão da 20261130130000 (gerada de ' || current_database() || '). ORDEM: reverta a 20261130140000 ANTES deste arquivo.';
  select \$g\$do \$\$ begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> '_sign_aal_ok'
      and p.proname not in ('sign_me','sign_profile_save','sign_phone_send','sign_phone_verify','sign_cert_challenge','sign_onboarding_done') and p.prosrc like '%_sign_aal_ok%') then
    raise exception 'recusado: ainda há RPCs que chamam _sign_aal_ok (20261130140000 aplicada). Reverta a 20261130140000 antes da 20261130130000; nada foi alterado.';
  end if; end \$\$;\$g\$;
  select pg_get_functiondef(p.oid) || ';' from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('sign_me','sign_profile_save','sign_phone_send','sign_phone_verify','sign_cert_challenge','sign_onboarding_done') order by p.proname;
  select 'drop function if exists public._sign_aal_ok();';
  select 'commit;';" > "$OUT"
echo "reversão gravada em $OUT ($(grep -c 'CREATE OR REPLACE FUNCTION' "$OUT") funções)"
