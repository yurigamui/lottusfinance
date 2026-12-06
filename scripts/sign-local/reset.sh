#!/usr/bin/env bash
# Recria o(s) banco(s) LOCAL(is) do Sign: prelúdio (auth/roles/stubs) + esquema real + [migração candidata] + seed fictício.
# Uso: reset.sh [antes|depois|ambos|antes15|antes13|antes12|antes16|antes16b|antes2|antes26|antes28]  (Parte 2: "antes2" = até 20261130140000; "depois" = tudo, com M1 a M6 de 20261201*)
#   SIGN_SO_ATE aceita 1.4 1.5 1.3 1.2 1.6a 1.6b 1.6c 2.0a..2.0f (2.0a = M1 ... 2.0f = M6) 2.6 (M7) 2.8 (M8): aplica até esse rótulo, inclusive  (1.6: MIG30A = nome por lista de permissão; MIG30B = _sign_aal_ok)   (padrão: ambos)
#   antes  -> banco "sign_antes": esquema atual, SEM a migração da 1.4 (prova a diferença nos testes)
#   depois -> banco "sign":       esquema atual + migrações 20261126130000 (1.4), 20261127120000 (1.5), 20261128120000 (1.3 + ciclo 2 da 1.5) e 20261129120000 (ciclo 2 da 1.3), nessa ordem
#   antes15 -> banco "sign_antes": esquema atual + 1.4 + 1.5 (SEM a 1.3): o ANTES da seção 1.3 e do pacote C2-15
#   antes13 -> banco "sign_antes": esquema atual + 1.4 + 1.5 + 1.3 (SEM a 20261129120000, ciclo 2 da 1.3): o ANTES do pacote C2-13
#   Com SIGN_SO_ATE=1.3 o "depois" recebe até 20261128120000 (sem o ciclo 2 da 1.3). Com SIGN_SO_ATE=1.4 o "depois" recebe só a migração da 1.4 (prova a 1.5 sobre a 1.4); com SIGN_SO_ATE=1.5, 1.4 e 1.5 (prova a 1.3 sobre a 1.5).
# Precisa de: Postgres em 127.0.0.1:54350 (ver README) e do esquema em $SIGN_SCHEMA (fora do repositório, que é público).
# Nada é aplicado em produção: este script só fala com 127.0.0.1.
set -e
cd "$(dirname "$0")"
: "${SIGN_SCHEMA:?defina SIGN_SCHEMA com o caminho do esquema exportado (ver README)}"
MODO="${1:-ambos}"
BD_DEPOIS="${SIGN_DB:-sign}"          # SIGN_DB=sign_dev: banco isolado de quem testa (não mexe no "sign" de outros)
BD_ANTES="${SIGN_DB_ANTES:-sign_antes}"
MIG="../../supabase/migrations/20261126130000_sign_perfil_fonte_unica.sql"
MIG15="../../supabase/migrations/20261127120000_sign_verificacao_identidade.sql"
MIG13="../../supabase/migrations/20261128120000_sign_onboarding_e_ciclo2_1_5.sql"
MIG29="../../supabase/migrations/20261129120000_sign_ciclo2_1_3.sql"
MIG30A="../../supabase/migrations/20261130120000_sign_ciclo2_1_2.sql"
MIG30B="../../supabase/migrations/20261130130000_sign_aal2.sql"
MIG30C="../../supabase/migrations/20261130140000_sign_aal2_demais.sql"
P2M1="../../supabase/migrations/20261201120000_sign_p2_helpers.sql"
P2M2="../../supabase/migrations/20261201121000_sign_p2_env_page.sql"
P2M3="../../supabase/migrations/20261201122000_sign_p2_env_leitura.sql"
P2M4="../../supabase/migrations/20261201123000_sign_p2_idem_tabela.sql"
P2M5="../../supabase/migrations/20261201124000_sign_p2_env_create.sql"
P2M6="../../supabase/migrations/20261201125000_sign_p2_links_email.sql"
P2M7="../../supabase/migrations/20261203120000_sign_2_6_acoes.sql"
P2M8="../../supabase/migrations/20261203130000_sign_2_8_inbox.sql"
export PGOPTIONS="-c check_function_bodies=off -c client_min_messages=warning"
PS="psql -X -q -h 127.0.0.1 -p ${PGPORT:-54350} -U postgres -v ON_ERROR_STOP=1"
build() { # $1 = nome do banco, $2 = com migração (1) ou sem (0)
  $PS -d postgres -c "drop database if exists $1 with (force)" -c "create database $1"
  $PS -d "$1" -f prelude.sql
  $PS -d "$1" -f "$SIGN_SCHEMA"
  if [ "$2" = "1" ]; then
    # Migrações em ordem. SIGN_SO_ATE=<rótulo> aplica até a migração com esse rótulo (inclusive); vazio = todas (inclui a Parte 2, M1 a M6).
    local ROTULOS=(1.4 1.5 1.3 1.2 1.6a 1.6b 1.6c 2.0a 2.0b 2.0c 2.0d 2.0e 2.0f 2.6 2.8)
    local ARQS=("$MIG" "$MIG15" "$MIG13" "$MIG29" "$MIG30A" "$MIG30B" "$MIG30C" "$P2M1" "$P2M2" "$P2M3" "$P2M4" "$P2M5" "$P2M6" "$P2M7" "$P2M8")
    local i
    for i in "${!ARQS[@]}"; do
      $PS -d "$1" -f "${ARQS[$i]}"
      if [ -n "${SIGN_SO_ATE:-}" ] && [ "${SIGN_SO_ATE}" = "${ROTULOS[$i]}" ]; then break; fi
    done
  fi
  $PS -d "$1" -f seed.sql >/dev/null
  $PS -d "$1" -tAc "select '$1 pronto: ' || (select count(*) from public.sign_envelopes) || ' envelope(s), ' || (select count(*) from public.sign_env_signers) || ' signatário(s), ' || (select count(*) from public.profiles) || ' perfil(is)'"
}
case "$MODO" in
  antes)  build "$BD_ANTES" 0 ;;
  depois) build "$BD_DEPOIS" 1 ;;
  antes15) SIGN_SO_ATE=1.5 build "$BD_ANTES" 1 ;;
  antes13) SIGN_SO_ATE=1.3 build "$BD_ANTES" 1 ;;
  antes12) SIGN_SO_ATE=1.2 build "$BD_ANTES" 1 ;;   # até 20261129 (sem o ciclo 2 da 1.2 nem o aal2)
  antes28) SIGN_SO_ATE=2.6 build "$BD_ANTES" 1 ;;   # secao 2.8: o ANTES = até a M7 (sem a M8)
  antes26) SIGN_SO_ATE=2.0f build "$BD_ANTES" 1 ;;   # secao 2.6: o ANTES = até a M6 (sem a M7)
  antes2) SIGN_SO_ATE=1.6c build "$BD_ANTES" 1 ;;   # Parte 2 (2.0): o ANTES = até 20261130140000 (tudo da Parte 1, sem M1 a M6)
  antes16b) SIGN_SO_ATE=1.6b build "$BD_ANTES" 1 ;;   # até 20261130130000 (as 6 RPCs com portão; sem a 20261130140000)
  antes16) SIGN_SO_ATE=1.6a build "$BD_ANTES" 1 ;;   # até 20261130120000 (sem o aal2)
  ambos)  build "$BD_ANTES" 0; build "$BD_DEPOIS" 1 ;;
  *) echo "uso: reset.sh [antes|depois|ambos|antes15|antes13|antes12|antes16|antes16b|antes2|antes26|antes28]" >&2; exit 2 ;;
esac
