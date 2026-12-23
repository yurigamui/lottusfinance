#!/usr/bin/env bash
# Rotina de release do Lottus Invest (apps/invest). NÃO publica nada e NÃO toca no Supabase.
# Uso:
#   bash scripts/invest-release.sh              simulação: mostra a versão (?v=) nova e o que mudaria; roda check, smoke e suítes
#   bash scripts/invest-release.sh --aplicar    grava a versão nova (?v=) em apps/invest e nas suítes (const V) e gera a lista com hash
#   bash scripts/invest-release.sh --sem-testes só a parte do ?v= e da lista (útil durante o desenvolvimento)
#   bash scripts/invest-release.sh --db         acrescenta os testes de banco (PG_ONLY=invest scripts/test-db.sh; precisa de PostgreSQL local)
# A versão é o hash do conteúdo de todos os .js/.css/.html de apps/invest (ignorando o próprio ?v=):
# mudou qualquer arquivo, muda a versão; nada mudou, a versão é a mesma (idempotente).
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
APLICAR=0; TESTES=1; DB=0
for a in "$@"; do case "$a" in
  --aplicar) APLICAR=1;; --sem-testes) TESTES=0;; --db) DB=1;;
  *) echo "Opção desconhecida: $a"; exit 2;; esac; done

echo "== 1. Versão para cache (?v=) =="
APLICAR="$APLICAR" node - <<'JS' || { echo "FALHA ao calcular a versão"; exit 1; }
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.join(process.cwd(), 'apps/invest');
const MANIFESTO = path.join(process.cwd(), 'docs/agente/invest/release-manifesto.txt');
const aplicar = process.env.APLICAR === '1';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const texto = walk(APP).filter((f) => /\.(js|css|html)$/.test(f)).sort();
const norm = (s) => s.replace(/(\.(?:js|css))\?v=[A-Za-z0-9]+/g, '$1');
const h = crypto.createHash('sha256');
for (const f of texto) h.update(path.relative(APP, f) + '\0' + norm(fs.readFileSync(f, 'utf8')) + '\0');
const V = h.digest('hex').slice(0, 10);
let mudou = 0;
for (const f of texto) {
  const a = fs.readFileSync(f, 'utf8');
  const b = a.replace(/(\.(?:js|css))\?v=[A-Za-z0-9]+/g, '$1?v=' + V);
  if (a !== b) { mudou++; console.log((aplicar ? 'atualiza ' : 'mudaria  ') + path.relative(process.cwd(), f)); if (aplicar) fs.writeFileSync(f, b); }
}
// as suítes de front guardam a versão em "const V = '...'"
const suites = fs.readdirSync('scripts/invest-local').filter((n) => n.endsWith('.test.cjs')).map((n) => path.join('scripts/invest-local', n));
for (const f of suites) {
  const a = fs.readFileSync(f, 'utf8');
  const b = a.replace(/(const V = ')[A-Za-z0-9]+(')/g, '$1' + V + '$2');
  if (a !== b) { mudou++; console.log((aplicar ? 'atualiza ' : 'mudaria  ') + f); if (aplicar) fs.writeFileSync(f, b); }
}
console.log('versão: ' + V + (mudou ? '' : ' (nada a mudar)'));
if (aplicar) {
  const linhas = walk(APP).filter((f) => !/\/(\.DS_Store)$/.test(f)).sort().map((f) => {
    const c = fs.readFileSync(f);
    return crypto.createHash('sha256').update(c).digest('hex') + '  ' + path.relative(process.cwd(), f);
  });
  fs.writeFileSync(MANIFESTO, '# Lista de arquivos de apps/invest com SHA-256 (gerada por scripts/invest-release.sh --aplicar)\n# versão do ?v=: ' + V + '\n' + linhas.join('\n') + '\n');
  console.log('lista gravada em docs/agente/invest/release-manifesto.txt (' + linhas.length + ' arquivos)');
}
JS

# Conferências sem node: config sem segredo e sem placeholder indevido
echo "== 2. Conferências estáticas =="
FALHAS=0
if grep -rnE "sb_secret_|eyJhbGciOi|service_role[^a-z]{1,3}[:=]" apps/invest --include=*.js --include=*.html >/dev/null 2>&1; then echo "ERRO: possível segredo em apps/invest"; FALHAS=1; else echo "ok: nenhum segredo em apps/invest"; fi
if grep -rn "<script>" apps/invest --include=*.html | grep -v "src=" >/dev/null 2>&1; then echo "ERRO: script inline"; FALHAS=1; else echo "ok: sem script inline"; fi
if grep -rnE "https?://(cdn|unpkg|cdnjs|fonts\.googleapis|fonts\.gstatic)" apps/invest --include=*.html --include=*.css --include=*.js >/dev/null 2>&1; then echo "ERRO: CDN ou fonte externa"; FALHAS=1; else echo "ok: sem CDN"; fi
CSP="$(grep -m1 'Content-Security-Policy' apps/invest/_headers)"
for ext in $(echo "$CSP" | grep -oE "https?://[^ ;]+|wss?://[^ ;]+" | sort -u); do
  [ "$ext" = "https://rowhslnnlzfbhmzbylbz.supabase.co" ] || { echo "ERRO: destino extra na CSP: $ext"; FALHAS=1; }
done
[ "$FALHAS" = 0 ] && echo "ok: CSP só aponta para o projeto Supabase"
[ -f apps/invest/404.html ] || { echo "ERRO: falta apps/invest/404.html"; FALHAS=1; }
[ -f apps/invest/robots.txt ] || { echo "ERRO: falta apps/invest/robots.txt"; FALHAS=1; }

if [ "$TESTES" = 1 ]; then
  echo "== 3. check =="; node scripts/check.mjs || FALHAS=1
  echo "== 4. smoke =="; node scripts/smoke.mjs invest || FALHAS=1
  echo "== 5. suítes de front =="
  for t in scripts/invest-local/*.test.cjs; do
    echo "-- $t"; node "$t" > "${TMPDIR:-/tmp}/invest-suite.log" 2>&1 && echo "ok" || { echo "FALHOU (últimas linhas):"; tail -15 "${TMPDIR:-/tmp}/invest-suite.log"; FALHAS=1; }
  done
  if [ "$DB" = 1 ]; then echo "== 6. banco local =="; PG_ONLY='invest' bash scripts/test-db.sh || FALHAS=1; fi
fi

echo
if [ "$FALHAS" = 0 ]; then echo "RELEASE PREPARADO (nada foi publicado). Siga docs/agente/invest/release-checklist.md."; else echo "RELEASE BLOQUEADO: corrija as falhas acima."; fi
exit "$FALHAS"
