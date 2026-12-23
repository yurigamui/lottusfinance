#!/usr/bin/env node
// Gera o relatório em Markdown a partir dos JSON de matriz, a11y e desempenho (pasta QA_OUT).
// Saída: $QA_OUT/relatorio-qa-matriz.md (ou o caminho passado como argumento).
const fs = require('node:fs');
const path = require('node:path');
const qa = require('./qa-lib.cjs');
const ler = (n) => { try { return JSON.parse(fs.readFileSync(path.join(qa.OUT, n), 'utf8')); } catch (e) { return null; } };
const M = ler('matriz.json'); const A = ler('a11y.json'); const P = ler('desempenho.json');
const SEV = ['critica', 'alta', 'media', 'baixa', 'info'];
const NOME = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa', info: 'Informativa' };
const todos = [...(M ? M.findings.map((f) => ({ ...f, suite: 'matriz' })) : []), ...(A ? A.findings.map((f) => ({ ...f, suite: 'a11y' })) : []), ...(P ? P.findings.map((f) => ({ ...f, suite: 'desempenho' })) : [])];
/* agrupa por severidade+suíte+rota+tipo+detalhe; junta larguras e temas */
const grupos = new Map();
for (const f of todos) {
  const k = [f.sev, f.suite, f.rota, f.tipo, f.detalhe.replace(/\d+px além/, 'Npx além')].join('|');
  const g = grupos.get(k) || { ...f, larguras: new Set(), temas: new Set() }; g.larguras.add(f.largura); g.temas.add(f.tema); grupos.set(k, g);
}
const out = [];
out.push('# Relatório de QA do Invest: matriz, acessibilidade e desempenho', '');
out.push(`Gerado em ${new Date().toISOString().slice(0, 10)} por scripts/invest-local (matriz.test.cjs, a11y.test.cjs, desempenho.test.cjs). Só reporta; nenhuma tela foi alterada.`, '');
out.push('Ambiente: Chromium (Playwright) contra apps/invest servido com os cabeçalhos reais de `_headers` (CSP) e Supabase simulado; nada tocou produção. Dados simulados são comuns (2 fundos, 3 posições, 12 meses); não cobrem texto extremo, listas longas, erros de rede nem vazio.', '');
out.push('## Resumo', '');
out.push('| Severidade | Achados (agrupados) |', '|---|---|');
for (const s of SEV) out.push(`| ${NOME[s]} | ${[...grupos.values()].filter((g) => g.sev === s).length} |`);
out.push('');
if (M) out.push(`- Matriz: ${M.routes.length} rotas (${M.routes.join(', ')}) x ${M.widths.length} larguras (${M.widths.join('/')}) x claro/escuro = ${M.combos} combinações.`);
if (A) out.push(`- Acessibilidade: ${A.tokens.length} pares de contraste de token calculados (${A.tokens.filter((x) => !x.ok).length} abaixo do mínimo); Tab percorrido em ${A.tab.length} rotas (${A.tab.reduce((n, x) => n + x.alcancados, 0)} controles alcançados de ${A.tab.reduce((n, x) => n + x.focaveis, 0)}).`);
if (P) out.push(`- Desempenho: JS total ${(P.total.rawJs / 1024).toFixed(1)} KB bruto / ${(P.total.gzJs / 1024).toFixed(1)} KB gzip (app ${(P.total.gzApp / 1024).toFixed(1)}, vendor ${(P.total.gzVendor / 1024).toFixed(1)}); CSS ${(P.total.gzCss / 1024).toFixed(1)} KB gzip; orçamento ${(P.budget / 1024).toFixed(0)} KB gzip; ${P.runs} execuções por rota (mediana).`);
out.push('');
out.push('## Achados por severidade', '');
for (const s of SEV) {
  const l = [...grupos.values()].filter((g) => g.sev === s); out.push(`### ${NOME[s]} (${l.length})`, '');
  if (!l.length) { out.push('Nenhum.', ''); continue; }
  out.push('| Suíte | Rota | Largura | Tema | Achado | Detalhe |', '|---|---|---|---|---|---|');
  for (const g of l) out.push(`| ${g.suite} | \`${g.rota}\` | ${[...g.larguras].join(', ')} | ${[...g.temas].join(', ')} | ${g.tipo} | ${g.detalhe.replace(/\|/g, '/').slice(0, 220)} |`);
  out.push('');
}
if (P) {
  out.push('## Desempenho por rota (4G + CPU 4x, mediana)', '', '| Rota | Largura | LCP (ms) | CLS | JS bruto | JS gzip | Arquivos JS | Requisições |', '|---|---|---|---|---|---|---|---|');
  for (const l of P.linhas) out.push(`| \`${l.rota}\` | ${l.largura} | ${l.lcp} | ${l.cls} | ${(l.rawJs / 1024).toFixed(1)} KB | ${(l.gzJs / 1024).toFixed(1)} KB | ${l.arquivosJs} | ${l.reqs} |`);
  out.push('', 'Maiores arquivos JS (gzip):', '');
  for (const a of P.arquivos.filter((x) => x.f.endsWith('.js')).sort((x, y) => y.gzip - x.gzip).slice(0, 8)) out.push(`- \`${a.f}\`: ${(a.raw / 1024).toFixed(1)} KB bruto, ${(a.gzip / 1024).toFixed(1)} KB gzip`);
  out.push('');
}
if (A) { out.push('## Contraste calculado nos tokens (abaixo do mínimo ou margem menor que 0,3)', '', '| Tema | Texto | Fundo | Razão | Mínimo |', '|---|---|---|---|---|'); for (const t of A.tokens.filter((x) => !x.ok || x.r - x.min < 0.3)) out.push(`| ${t.tema} | ${t.fg} | ${t.bg} | ${t.r} | ${t.min} |`); out.push(''); }
out.push('## O que NÃO foi testado', '',
  '- Fluxos com erro de rede, 401/5xx, listas longas, nomes extremos e estado vazio nas telas de dados (as suítes por seção cobrem parte; esta matriz usa dados comuns).',
  '- Leitor de tela real (NVDA, VoiceOver, TalkBack); a checagem de nome acessível é uma aproximação do cálculo do navegador.',
  '- Contraste de texto sobre imagem/gradiente (ignorado) e de estados hover/disabled; contraste renderizado é checado só no estado inicial de cada rota.',
  '- LCP/CLS reais de campo; os valores são de laboratório com 4G + CPU 4x emulados, sem navegador móvel, e variam com a carga da máquina.',
  '- Navegadores além do Chromium (Safari/Firefox), zoom de 200 a 400 %, modo de alto contraste do sistema, `prefers-reduced-motion`.',
  '- Rotas que dependem de dado específico da URL (ex.: `#/debenture` com id real) são abertas sem parâmetro, mostrando o estado de entrada padrão.', '');
const dest = process.argv[2] || path.join(qa.OUT, 'relatorio-qa-matriz.md');
fs.writeFileSync(dest, out.join('\n')); console.log('relatório: ' + dest);
