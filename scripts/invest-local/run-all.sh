#!/usr/bin/env bash
# Roda todas as suítes do Invest (testes por seção + infraestrutura de QA) e imprime o resumo.
# Uso: bash scripts/invest-local/run-all.sh            (tudo)
#      QA_SO=qa bash scripts/invest-local/run-all.sh   (só matriz, a11y e desempenho)
#      QA_SO=secoes bash ...                           (só os testes por seção *.test.cjs existentes)
# Saída detalhada de cada suíte em $QA_OUT (padrão: pasta temporária); o relatório em Markdown vem de qa-relatorio.cjs.
set -u
cd "$(dirname "$0")/../.."
export QA_OUT="${QA_OUT:-${TMPDIR:-/tmp}/invest-qa}"
mkdir -p "$QA_OUT"
resumo=()
falhou=0
rodar() { # nome arquivo
  local t0=$SECONDS
  if node "scripts/invest-local/$2" >"$QA_OUT/$1.log" 2>&1; then st="ok"; else st="FALHOU (código $?)"; falhou=1; fi
  resumo+=("$(printf '%-14s %-18s %4ss  %s' "$1" "$st" "$((SECONDS - t0))" "$(grep -m1 -E '^(matriz|a11y|desempenho):|passou|ok:|FALHA' "$QA_OUT/$1.log" | cut -c1-110)")")
}
if [ "${QA_SO:-}" != "qa" ]; then
  for f in scripts/invest-local/*.test.cjs; do
    b=$(basename "$f" .test.cjs)
    case "$b" in matriz|a11y|desempenho) continue;; esac
    rodar "secao-$b" "$(basename "$f")"
  done
fi
if [ "${QA_SO:-}" != "secoes" ]; then
  rodar matriz matriz.test.cjs
  rodar a11y a11y.test.cjs
  rodar desempenho desempenho.test.cjs
  node scripts/invest-local/qa-relatorio.cjs >"$QA_OUT/relatorio.log" 2>&1 && resumo+=("relatorio      gerado em $QA_OUT/relatorio-qa-matriz.md")
fi
echo
echo "==== Resumo Invest (logs em $QA_OUT) ===="
printf '%s\n' "${resumo[@]}"
[ "$falhou" = 0 ] && echo "Resultado: todas as suítes saíram com código 0." || echo "Resultado: há suíte com falha (veja o log da suíte)."
exit "$falhou"
