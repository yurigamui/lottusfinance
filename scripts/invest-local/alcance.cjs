// Módulos de apps/invest alcançáveis sem custo extra de descoberta: os pré-carregados em index.html mais as telas carregadas por import()
// dinâmico em js/app.js, seguindo os imports estáticos de cada um. Usado pelas suítes que conferem "todo módulo é carregado".
const fs = require('node:fs');
const path = require('node:path');
function alcancaveis(root) {
  const lerHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const inicio = [...lerHtml.matchAll(/modulepreload" href="(js\/[^"?]+)/g)].map((m) => m[1]);
  for (const m of app.matchAll(/import\('\.\/([^'?]+\.js)(?:\?v=[^']*)?'\)/g)) inicio.push('js/' + m[1]);
  const vistos = new Set(); const fila = [...inicio];
  while (fila.length) {
    const f = fila.pop(); if (vistos.has(f)) continue; vistos.add(f);
    const abs = path.join(root, f); if (!fs.existsSync(abs)) continue;
    const src = fs.readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\s*\()\s*'(\.[^']+\.js)(?:\?v=[^']*)?'/g)) fila.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));
  }
  return [...vistos];
}
module.exports = { alcancaveis };
