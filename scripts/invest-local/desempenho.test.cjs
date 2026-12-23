#!/usr/bin/env node
// Desempenho: por rota, LCP e CLS aproximados (Chromium, 4G + CPU 4x via CDP), bytes brutos e gzip do JS/CSS carregados,
// e orçamento: JS carregado por rota <= 200 KB gzip (inclui o vendor do Supabase) e soma de todos os .js do app <= 200 KB gzip.
// Medidas são aproximações de laboratório (máquina de CI compartilhada varia); LCP/CLS usam a mediana de N execuções (QA_RUNS, padrão 2).
// Uso: node scripts/invest-local/desempenho.test.cjs   (QA_ONLY filtra rotas; QA_BUDGET_KB muda o orçamento)
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const qa = require('./qa-lib.cjs');

const BUDGET = (Number(process.env.QA_BUDGET_KB) || 200) * 1024;
const RUNS = Number(process.env.QA_RUNS) || 2;
const LCP_MAX = 2500; const CLS_MAX = 0.1; /* limites "bom" do Web Vitals; medidos sob 4G + CPU 4x */
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

(async () => {
  const findings = []; const add = (sev, rota, largura, tipo, detalhe) => findings.push({ sev, rota, largura, tema: 'claro', tipo, detalhe });
  /* orçamento estático: todos os .js e .css servidos */
  const arquivos = []; (function walk(dir) { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(js|css)$/.test(f)) { const b = fs.readFileSync(p); arquivos.push({ f: path.relative(qa.ROOT, p), raw: b.length, gzip: zlib.gzipSync(b).length, vendor: /vendor/.test(p) }); } } })(qa.ROOT);
  const sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
  const js = arquivos.filter((x) => x.f.endsWith('.js'));
  const total = { rawJs: sum(js, 'raw'), gzJs: sum(js, 'gzip'), gzApp: sum(js.filter((x) => !x.vendor), 'gzip'), gzVendor: sum(js.filter((x) => x.vendor), 'gzip'), gzCss: sum(arquivos.filter((x) => x.f.endsWith('.css')), 'gzip') };
  if (total.gzJs > BUDGET) add('alta', 'todas', '-', 'orçamento de JS estourado (soma dos arquivos)', `${kb(total.gzJs)} gzip > ${kb(BUDGET)} (app ${kb(total.gzApp)} + vendor ${kb(total.gzVendor)})`);

  const { origin } = await qa.boot(); const rotas = qa.allRoutes(); const linhas = [];
  const alvos = [{ w: 390, h: 800, nome: '390 px' }, { w: 1280, h: 800, nome: '1280 px' }];
  for (const r of rotas) for (const al of alvos) {
    const lcps = []; const clss = []; let jsMap = null; let cssMap = null; let reqs = 0; let pontos = 0;
    for (let i = 0; i < RUNS; i++) {
      const d = await qa.open({ w: al.w, h: al.h, scheme: 'light', logged: !r.pub });
      const cdp = await d.ctx.newCDPSession(d.page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: Math.round(1.6 * 1024 * 1024 / 8), uploadThroughput: Math.round(750 * 1024 / 8) });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await d.go(r.hash); const ok = await d.settle(30000);
      await d.page.waitForTimeout(600);
      const m = await d.page.evaluate(() => ({ lcp: window.__lcp, cls: window.__cls, fcp: (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0 }));
      lcps.push(m.lcp || m.fcp); clss.push(m.cls); if (!ok) pontos++;
      if (i === 0) {
        jsMap = {}; for (const [k, v] of d.js) jsMap[k] = await v; cssMap = {}; for (const [k, v] of d.css) cssMap[k] = await v; reqs = d.reqs;
      }
      await d.close();
    }
    const jsL = Object.values(jsMap).filter(Boolean); const rawJs = sum(jsL, 'raw'); const gzJs = sum(jsL, 'gzip'); const gzCss = sum(Object.values(cssMap).filter(Boolean), 'gzip');
    const lin = { rota: r.hash, largura: al.nome, lcp: Math.round(med(lcps)), cls: +med(clss).toFixed(3), arquivosJs: jsL.length, rawJs, gzJs, gzCss, reqs, naoAssentou: pontos };
    linhas.push(lin);
    if (pontos) add('media', r.hash, al.nome, 'tela não assentou sob 4G/CPU 4x', `${pontos} de ${RUNS} execuções sem h1 estável em 30 s`);
    if (lin.gzJs > BUDGET) add('alta', r.hash, al.nome, 'JS carregado acima do orçamento', `${kb(gzJs)} gzip (${kb(rawJs)} bruto) > ${kb(BUDGET)}`);
    if (lin.lcp > LCP_MAX) add(lin.lcp > 4000 ? 'alta' : 'media', r.hash, al.nome, 'LCP aproximado acima de 2,5 s (4G + CPU 4x)', `${lin.lcp} ms`);
    if (lin.cls > CLS_MAX) add(lin.cls > 0.25 ? 'alta' : 'media', r.hash, al.nome, 'CLS acima de 0,1', `${lin.cls}`);
  }
  await qa.shutdown();
  qa.saveJson('desempenho.json', { budget: BUDGET, runs: RUNS, total, arquivos, linhas, findings });
  const bySev = {}; for (const f of findings) bySev[f.sev] = (bySev[f.sev] || 0) + 1;
  console.log(`desempenho: JS total ${kb(total.rawJs)} bruto / ${kb(total.gzJs)} gzip (app ${kb(total.gzApp)}, vendor ${kb(total.gzVendor)}); CSS ${kb(total.gzCss)} gzip; orçamento ${kb(BUDGET)}; achados: ${findings.length} ` + JSON.stringify(bySev));
  for (const l of linhas) console.log(`  ${l.rota.padEnd(16)} ${l.largura.padEnd(8)} LCP ${String(l.lcp).padStart(5)} ms  CLS ${l.cls}  JS ${kb(l.rawJs)} bruto / ${kb(l.gzJs)} gzip (${l.arquivosJs} arq.)  reqs ${l.reqs}`);
  for (const f of findings.sort((a, b) => qa.sevOrder[a.sev] - qa.sevOrder[b.sev])) console.log(`  [${f.sev}] ${f.rota} ${f.largura}: ${f.tipo} -> ${f.detalhe}`);
  process.exit(bySev.critica || bySev.alta ? 1 : 0);
})().catch((e) => { console.error('desempenho: erro do harness', e); process.exit(2); });
