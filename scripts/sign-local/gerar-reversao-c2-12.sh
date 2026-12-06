#!/usr/bin/env bash
# Gera o arquivo de reversão da migração 20261130120000_sign_ciclo2_1_2.sql: as definições ATUAIS (pg_get_functiondef) das 2 funções que ela
# substitui (_sign_name_ok, _sign_profile_apply). Nada é criado ou removido por ela.
# Rode no banco ANTES de aplicar a migração. Só lê o banco indicado (padrão "sign_antes", porta 54350). O arquivo contém código das funções do banco:
# grave FORA do repositório (público). Ex.:  scripts/sign-local/gerar-reversao-c2-12.sh sign_antes ~/sign-reversao-c2-12.sql
# NÃO reverte (ver o topo da migração): nomes já gravados e onboarding_done já marcado.
set -e
DB="${1:-sign_antes}"
OUT="${2:?uso: gerar-reversao-c2-12.sh <banco> <arquivo de saída, fora do repositório>}"
case "$(cd "$(dirname "$OUT")" && pwd)/" in
  "$(cd "$(dirname "$0")/../.." && pwd)"/*) echo "recuso gravar dentro do repositório: $OUT" >&2; exit 2 ;;
esac
psql -X -q -h 127.0.0.1 -p "${PGPORT:-54350}" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tA -c "
  select '\\set ON_ERROR_STOP on';
  select 'begin;';
  select '-- reversão do ciclo 2 da 1.2 (gerada de ' || current_database() || ')';
  select pg_get_functiondef(p.oid) || ';' from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('_sign_name_ok','_sign_profile_apply') order by p.proname;
  select '-- nada a remover: as duas funções já existiam';
  select 'commit;';" > "$OUT"
echo "reversão gravada em $OUT ($(grep -c 'CREATE OR REPLACE FUNCTION' "$OUT") funções)"
