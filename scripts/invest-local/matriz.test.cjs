#!/usr/bin/env node
// Matriz de layout: TODAS as rotas de router.js (tabela ROUTES) x larguras 160..2560 x claro/escuro.
// Mede por rota/largura/tema: rolagem horizontal da página, elementos cortados, violações de CSP, erros de console e de JS,
// atributos [style] inline, regiões aria-live, h1 único, foco no h1, landmark main. Só reporta; não corrige telas.
// Uso: node scripts/invest-local/matriz.test.cjs   (QA_ONLY="painel,conta" filtra rotas; QA_WIDTHS="320,1280"; QA_OUT=pasta)
const qa = require('./qa-lib.cjs');

/* roda no navegador */
function medir() {
  const vw = document.documentElement.clientWidth; const out = {};
  out.vw = vw; out.scrollW = document.documentElement.scrollWidth; out.bodyScrollW = document.body.scrollWidth;
  out.hscroll = Math.max(out.scrollW, out.bodyScrollW) - vw;
  const vis = (el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const nome = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.'); const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30); return s + (t ? ' "' + t + '"' : ''); };
  const scrollAncestor = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll)/.test(o.overflowX) || /(hidden|clip)/.test(o.overflowX)) return p; } return null; };
  const cortados = []; const textoCortado = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.sr-only, .skip-link, svg *') || !vis(el)) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (cs.position === 'fixed' && (r.right <= 0 || r.left >= vw)) continue;
    if ((r.right > vw + 1 || r.left < -1) && !scrollAncestor(el)) cortados.push(nome(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`);
    if (/(hidden|clip)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && !/^(svg|html|body)$/i.test(el.tagName) && el.clientWidth > 2) textoCortado.push(nome(el) + ` [scroll ${el.scrollWidth} > ${el.clientWidth}]`);
    if (/(hidden|clip)/.test(cs.overflowY) && cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 2 && el.children.length === 0 && el.textContent.trim()) textoCortado.push(nome(el) + ` [altura ${el.scrollHeight} > ${el.clientHeight}]`);
  }
  out.cortados = cortados.slice(0, 8); out.nCortados = cortados.length; out.textoCortado = textoCortado.slice(0, 8); out.nTextoCortado = textoCortado.length;
  out.styleInline = [...document.querySelectorAll('[style]')].slice(0, 5).map(nome); out.nStyle = document.querySelectorAll('[style]').length;
  out.live = document.querySelectorAll('[aria-live], [role=status], [role=alert], [role=log]').length;
  out.h1 = [...document.querySelectorAll('h1')].filter(vis).length; out.h1Total = document.querySelectorAll('h1').length;
  const a = document.activeElement; out.focoNoH1 = !!(a && a.tagName === 'H1'); out.focoEm = a ? nome(a).slice(0, 40) : '';
  out.mains = document.querySelectorAll('main, [role=main]').length;
  out.h1Texto = (document.querySelector('h1') || {}).textContent || '';
  out.csp = window.__csp.slice();
  return out;
}

(async () => {
  const { origin } = await qa.boot();
  if (process.argv.includes('--selftest')) { /* prova que o detector enxerga defeitos conhecidos */
    const d = await qa.open({ w: 320 });
    await d.page.setContent('<html><body><h1>a</h1><h1>b</h1><div style="width:600px;height:10px;background:red">largo</div><p style="overflow:hidden;width:50px;white-space:nowrap">texto muito comprido aqui</p></body></html>');
    const m = await d.page.evaluate(medir);
    const ok = m.hscroll > 1 && m.nCortados >= 1 && m.nTextoCortado >= 1 && m.nStyle === 2 && m.h1 === 2;
    console.log('selftest matriz: ' + (ok ? 'ok' : 'FALHA ' + JSON.stringify(m))); await qa.shutdown(); process.exit(ok ? 0 : 1);
  }
  const routes = qa.allRoutes(); const findings = []; let combos = 0; const resumo = {};
  const add = (sev, rota, largura, tema, tipo, detalhe) => findings.push({ sev, rota, largura, tema, tipo, detalhe });
  for (const r of routes) {
    for (const scheme of ['light', 'dark']) {
      const d = await qa.open({ scheme, w: 390, logged: !r.pub });
      await d.go(r.hash); const ok = await d.settle();
      const hashFinal = await d.page.evaluate(() => location.hash);
      if (!ok) add('alta', r.hash, '-', scheme, 'tela não assentou', 'sem h1 ou spinner/esqueleto persistente em 15 s (hash final ' + hashFinal + ')');
      if (hashFinal !== r.hash) resumo[r.hash + ' ' + scheme] = 'redirecionou para ' + hashFinal;
      let lastErr = 0;
      for (const w of qa.WIDTHS) {
        combos++;
        await d.page.setViewportSize({ width: w, height: w < 400 ? 700 : 900 }); await d.page.waitForTimeout(120);
        const m = await d.page.evaluate(medir); const L = w + ' px';
        if (m.hscroll > 1) add(w >= 240 ? 'alta' : 'media', r.hash, L, scheme, 'rolagem horizontal da página', `${m.hscroll}px além da viewport (scrollWidth ${Math.max(m.scrollW, m.bodyScrollW)} / ${m.vw})`);
        if (m.nCortados) add(w >= 240 ? 'alta' : 'media', r.hash, L, scheme, 'elemento fora da viewport (cortado)', `${m.nCortados}: ` + m.cortados.join(' | '));
        if (m.nTextoCortado) add(w >= 240 ? 'media' : 'baixa', r.hash, L, scheme, 'texto possivelmente cortado (overflow oculto)', `${m.nTextoCortado}: ` + m.textoCortado.join(' | '));
        if (m.csp.length) add('critica', r.hash, L, scheme, 'violação de CSP', m.csp.join(' | '));
        if (m.nStyle) add('alta', r.hash, L, scheme, 'atributo [style] inline', `${m.nStyle}: ` + m.styleInline.join(' | '));
        if (w === 390) { /* checagens que não dependem de largura: uma vez por rota/tema */
          if (m.h1 !== 1) add('alta', r.hash, L, scheme, 'h1 visível diferente de 1', `${m.h1} h1 visíveis (${m.h1Total} no total)`);
          if (!m.focoNoH1 && ok) add('media', r.hash, L, scheme, 'foco não está no h1 após a navegação', 'foco em: ' + m.focoEm);
          if (m.mains !== 1) add('media', r.hash, L, scheme, 'landmark main', `${m.mains} elementos main`);
          if (!m.live && ok) add('baixa', r.hash, L, scheme, 'sem região aria-live/status na tela', 'nenhum [aria-live], role=status ou role=alert');
        }
      }
      const csp = await d.page.evaluate(() => window.__csp.slice());
      for (const e of d.consoleErrors) add(/Content Security Policy/i.test(e) ? 'critica' : (/Failed to load resource/.test(e) ? 'media' : 'alta'), r.hash, 'todas', scheme, /Content Security Policy/i.test(e) ? 'violação de CSP (console)' : 'erro de console', e.slice(0, 300));
      for (const e of d.pageErrors) add('critica', r.hash, 'todas', scheme, 'erro de JavaScript', e.slice(0, 300));
      for (const e of d.external) add('critica', r.hash, 'todas', scheme, 'requisição externa bloqueada pelo teste', e);
      for (const e of d.unexpected) add('baixa', r.hash, 'todas', scheme, 'chamada sem simulação no harness', e);
      void csp; await d.close();
    }
  }
  await qa.shutdown();
  /* deduplica (mesma rota/tipo/detalhe em tema ou largura diferente fica agrupada) */
  qa.saveJson('matriz.json', { routes: routes.map((r) => r.hash), widths: qa.WIDTHS, combos, findings, resumo });
  const bySev = {}; for (const f of findings) bySev[f.sev] = (bySev[f.sev] || 0) + 1;
  console.log(`matriz: ${routes.length} rotas x ${qa.WIDTHS.length} larguras x 2 temas = ${combos} combinações; achados: ${findings.length} ` + JSON.stringify(bySev));
  for (const k of Object.keys(resumo)) console.log('  nota: ' + k + ' ' + resumo[k]);
  const seen = new Set();
  for (const f of findings.sort((a, b) => qa.sevOrder[a.sev] - qa.sevOrder[b.sev])) { const key = f.sev + f.rota + f.tipo; if (seen.has(key)) continue; seen.add(key); console.log(`  [${f.sev}] ${f.rota} ${f.largura} ${f.tema}: ${f.tipo} -> ${f.detalhe.slice(0, 160)}`); }
  process.exit(bySev.critica || bySev.alta ? 1 : 0);
})().catch((e) => { console.error('matriz: erro do harness', e); process.exit(2); });
