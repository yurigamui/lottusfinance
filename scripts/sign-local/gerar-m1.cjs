#!/usr/bin/env node
// Gera supabase/migrations/20261201120000_sign_p2_helpers.sql a partir do modelo scripts/sign-local/modelos/20261201120000_sign_p2_helpers.sql.modelo.
// A classe de caracteres proibidos de _sign_text_safe NÃO é digitada nem colada: este gerador a LÊ da definição vigente de _sign_name_ok
// (20261130120000_sign_ciclo2_1_2.sql, 777 faixas do Unicode 15.1, só escapes \uXXXX) e a insere no marcador @@CLASSE_PROIBIDA@@.
// Fonte única da lista = _sign_name_ok. O teste t-p2-db.cjs prova a equivalência (varredura de todos os pontos de código).
// Uso: node scripts/sign-local/gerar-m1.cjs            (grava a migração)
//      node scripts/sign-local/gerar-m1.cjs --check    (sai com 1 se o arquivo gravado difere do que seria gerado)
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const FONTE = path.join(ROOT, 'supabase/migrations/20261130120000_sign_ciclo2_1_2.sql');
const MODELO = path.join(__dirname, 'modelos/20261201120000_sign_p2_helpers.sql.modelo');
const SAIDA = path.join(ROOT, 'supabase/migrations/20261201120000_sign_p2_helpers.sql');

function classeDe(src) {
  const m = src.match(/when normalize\(p, nfc\) ~ '(\[[^'\n]*\])' then false/);
  if (!m) throw new Error('não achei a classe de _sign_name_ok em ' + FONTE);
  return m[1];
}
function gera() {
  const classe = classeDe(fs.readFileSync(FONTE, 'utf8'));
  if (!/^\[(\\u[0-9A-F]{4}(-\\u[0-9A-F]{4})?|\\U[0-9A-F]{8}(-\\U[0-9A-F]{8})?)+\]$/.test(classe)) throw new Error('a classe tem algo além de escapes \\uXXXX / \\UXXXXXXXX');
  const faixas = (classe.match(/\\[uU][0-9A-F]+(-\\[uU][0-9A-F]+)?/g) || []).length;
  const modelo = fs.readFileSync(MODELO, 'utf8');
  if (!modelo.includes('@@CLASSE_PROIBIDA@@') || !modelo.includes('@@FAIXAS@@')) throw new Error('modelo sem marcador');
  return modelo.split('@@CLASSE_PROIBIDA@@').join(classe).split('@@FAIXAS@@').join(String(faixas));
}
const out = gera();
if (process.argv.includes('--check')) {
  const atual = fs.existsSync(SAIDA) ? fs.readFileSync(SAIDA, 'utf8') : '';
  if (atual !== out) { console.error('A migração gravada difere do gerado. Rode: node scripts/sign-local/gerar-m1.cjs'); process.exit(1); }
  console.info('ok: a migração gravada é idêntica ao gerado');
} else { fs.writeFileSync(SAIDA, out); console.info('gravada ' + path.relative(ROOT, SAIDA) + ' (' + out.length + ' bytes)'); }
