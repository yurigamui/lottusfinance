#!/usr/bin/env node
// Gera apps/invest/termos.html e apps/invest/privacidade.html a partir das minutas em docs/agente/invest/juridico/.
// Determinístico (mesma entrada, mesma saída), sem dependências, com escape de HTML em todo texto. NÃO altera o texto jurídico:
// só retira o banner "MINUTA, NÃO REVISADA..." (decisão do Yuri em docs/agente/invest/decisoes.md).
// Uso:  node scripts/invest-legal-build.mjs            grava os dois HTML
//       node scripts/invest-legal-build.mjs --check    falha se o HTML gravado não bate com o gerado (usado pelas suítes)
//       node scripts/invest-legal-build.mjs --hashes   imprime versão e SHA-256 (content_hash) de cada texto
// Atualizar o texto jurídico = mudar o .md, subir VERSAO abaixo (nova versão e novo aceite), regenerar, gerar nova migração e rodar scripts/invest-release.sh --aplicar.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSAO = '2026-12-28'; // mesma string de invest_legal_versions.version e de config.js
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = [
  { kind: 'terms', md: 'docs/agente/invest/juridico/termos-de-uso.md', out: 'apps/invest/termos.html', rota: '/termos', outra: { rota: '/privacidade', rotulo: 'Política de Privacidade' } },
  { kind: 'privacy', md: 'docs/agente/invest/juridico/politica-de-privacidade.md', out: 'apps/invest/privacidade.html', rota: '/privacidade', outra: { rota: '/termos', rotulo: 'Termos de uso' } },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// inline: escapa primeiro, depois marca **negrito** e `código` (os marcadores não são afetados pelo escape)
const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

// Conteúdo que vai ao ar: o markdown sem o banner de minuta e sem o material interno que a própria minuta declara fora do texto final
// (blocos "Nota ao revisor", linha "Minuta v0.1 · ...", seção "Texto curto do aceite" e bloco "Itens de conformidade a validar pelo advogado").
// Nenhum outro texto é tocado. Este é também o conteúdo que gera o content_hash.
export function conteudo(md) {
  let L = md.replace(/\r\n/g, '\n').split('\n');
  const i = L.findIndex((l) => /^## Texto curto do aceite/.test(l));
  if (i >= 0) L = L.slice(0, i); /* a seção vai até o fim da minuta */
  L = L.filter((l) => !/^>\s*\*\*MINUTA, NÃO REVISADA POR ADVOGADO, NÃO PUBLICAR\*\*\s*$/.test(l)
    && !/^>\s*Nota ao revisor:/.test(l) && !/^>\s*Itens de conformidade a validar pelo advogado/.test(l) && !/^Minuta v0\.1 · /.test(l) && !/^Versionamento: o texto aprovado entra em/.test(l));
  return L.join('\n').replace(/\n---+\s*$/, '').replace(/^\s+/, '').replace(/\s+$/, '').replace(/\n{3,}/g, '\n\n') + '\n';
}
export const hashDe = (md) => createHash('sha256').update(conteudo(md), 'utf8').digest('hex');

function corpo(md) {
  const L = conteudo(md).split('\n');
  const out = []; let i = 0; let titulo = '';
  const celulas = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^# (.+)$/.exec(l))) { titulo = m[1]; i++; continue; }
    if ((m = /^## (.+)$/.exec(l))) { out.push(`<h2>${inline(m[1])}</h2>`); i++; continue; }
    if (/^---+\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>/.test(l)) {
      const b = []; while (i < L.length && /^>/.test(L[i])) { b.push(L[i].replace(/^>\s?/, '')); i++; }
      out.push(`<blockquote><p>${inline(b.join(' '))}</p></blockquote>`); continue;
    }
    if (/^\|/.test(l) && i + 1 < L.length && /^\|\s*-/.test(L[i + 1])) {
      const cab = celulas(l); i += 2; const linhas = [];
      while (i < L.length && /^\|/.test(L[i])) { linhas.push(celulas(L[i])); i++; }
      out.push('<div class="lg-tabela" role="region" aria-label="Tabela: ' + esc(cab.join(', ')) + '" tabindex="0"><table><thead><tr>' + cab.map((c) => `<th scope="col">${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
        linhas.map((r) => '<tr>' + r.map((c, k) => (k === 0 ? `<th scope="row">${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    // parágrafo: linhas seguidas até a próxima em branco ou bloco especial (mantém quebra de linha entre itens "12.1." e "12.2.")
    const p = [];
    while (i < L.length && L[i].trim() && !/^(#|>|\||---)/.test(L[i])) { p.push(L[i]); i++; }
    out.push(`<p>${p.map(inline).join('<br>\n')}</p>`);
  }
  return { titulo, html: out.join('\n') };
}

export function pagina(d, md) {
  const { titulo, html } = corpo(md);
  const nome = d.kind === 'terms' ? 'Termos de uso' : 'Política de Privacidade';
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <meta name="color-scheme" content="light dark" />
  <title>${esc(nome)} | Lottus Invest</title>
  <link rel="icon" type="image/png" href="img/mark-rosa.png">
  <link rel="stylesheet" href="styles.css?v=0000000000">
</head>
<body class="iv-body">
  <!-- GERADO por scripts/invest-legal-build.mjs a partir de ${esc(d.md)}. Não editar à mão: edite o texto e regenere. -->
  <main class="lg-page" id="invest">
    <header class="lg-topo">
      <a class="lg-logo" href="/" aria-label="Lottus Invest, ir para o início"><picture><source media="(prefers-color-scheme: dark)" srcset="img/logo-creme.png"><img src="img/logo-rosa.png" alt="Lottus" width="640" height="168"></picture></a>
      <nav class="lg-nav" aria-label="Navegação">
        <a class="iv-link" href="/">Voltar</a>
        <a class="iv-link" href="${d.outra.rota}">${esc(d.outra.rotulo)}</a>
      </nav>
    </header>
    <article class="card lg-doc">
      <h1>${inline(titulo)}</h1>
      <p class="lg-versao">Versão ${VERSAO}</p>
${html}
    </article>
    <footer class="lg-pe">
      <a class="btn secondary lg" href="/">Voltar ao Lottus Invest</a>
      <a class="iv-link" href="${d.outra.rota}">${esc(d.outra.rotulo)}</a>
    </footer>
  </main>
</body>
</html>
`;
}

const principal = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const args = process.argv.slice(2);
let falhou = false;
for (const d of principal ? DOCS : []) {
  const md = readFileSync(join(ROOT, d.md), 'utf8');
  if (args.includes('--hashes')) { process.stdout.write(`${d.kind}\t${VERSAO}\t${hashDe(md)}` + '\n'); continue; }
  const html = pagina(d, md);
  const alvo = join(ROOT, d.out);
  if (args.includes('--check')) {
    if (!existsSync(alvo)) { console.error('falta ' + d.out); falhou = true; continue; }
    // o ?v= do css é trocado por scripts/invest-release.sh: ignora na comparação
    const norm = (s) => s.replace(/(styles\.css)\?v=[A-Za-z0-9]+/, '$1');
    if (norm(readFileSync(alvo, 'utf8')) !== norm(html)) { console.error(d.out + ' difere do gerado: rode node scripts/invest-legal-build.mjs'); falhou = true; } else process.stdout.write('ok: ' + d.out + '\n');
    continue;
  }
  // preserva o ?v= já aplicado pelo release
  let saida = html;
  if (existsSync(alvo)) { const v = /styles\.css\?v=([A-Za-z0-9]+)/.exec(readFileSync(alvo, 'utf8')); if (v) saida = html.replace('styles.css?v=0000000000', 'styles.css?v=' + v[1]); }
  writeFileSync(alvo, saida);
  process.stdout.write('gerado ' + d.out + '\n');
}
if (principal) process.exit(falhou ? 1 : 0);
