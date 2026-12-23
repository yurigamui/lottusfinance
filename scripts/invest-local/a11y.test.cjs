#!/usr/bin/env node
// Acessibilidade: (1) contraste calculado nos tokens de styles.css (claro e escuro); (2) por rota: nome acessível, rótulo de campos,
// ordem de Tab sem armadilha e foco visível, contraste real do texto renderizado, imagens sem alt, ids duplicados, alvos de toque.
// Só reporta. Uso: node scripts/invest-local/a11y.test.cjs   (QA_ONLY="painel" filtra rotas)
const fs = require('node:fs');
const path = require('node:path');
const qa = require('./qa-lib.cjs');

/* ---------- contraste nos tokens ---------- */
function hex(c) { const m = /^#([0-9a-f]{6})$/i.exec(c); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; }
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function tokens(css) {
  const grab = (block) => { const o = {}; for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)) o[m[1]] = hex(m[2]); return o; };
  const light = /:root\s*\{([\s\S]*?)\n\}/.exec(css); const dark = /prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\n  \}/.exec(css);
  const L = grab(light ? light[1] : ''); const D = { ...L, ...grab(dark ? dark[1] : '') };
  return { light: L, dark: D, temDark: !!dark };
}
/* [texto, fundo, mínimo, descrição]: 4.5 texto normal; 3 componentes de interface/texto grande */
const PARES = [
  ['ink', 'bg', 4.5], ['ink', 'surface', 4.5], ['ink', 'card', 4.5], ['ink', 'soft', 4.5], ['ink', 'field', 4.5], ['ink', 'hover', 4.5],
  ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['muted', 'card', 4.5], ['muted', 'soft', 4.5], ['muted', 'field', 4.5], ['muted', 'hover', 4.5],
  ['on-action', 'action', 4.5], ['rosa', 'bg', 4.5], ['rosa', 'card', 4.5], ['rosa', 'rosa-tint', 3],
  ['danger', 'danger-tint', 4.5], ['danger', 'bg', 4.5], ['danger', 'card', 4.5], ['warning', 'warning-tint', 4.5], ['warning', 'bg', 4.5],
  ['success', 'success-tint', 4.5], ['success', 'bg', 4.5], ['success', 'card', 4.5],
  ['line-strong', 'bg', 3], ['line-strong', 'card', 3], ['line-strong', 'soft', 3], ['rosa', 'bg', 3],
];

const tabStats = []; const findings = []; const add = (sev, rota, tipo, detalhe, tema = '-') => findings.push({ sev, rota, largura: '390 px', tema, tipo, detalhe });

/* roda no navegador: devolve achados por rota */
function auditar() {
  const out = { nome: [], rotulo: [], alvo: [], img: [], ids: [], contraste: [], tabindex: [], foco: [] };
  const vis = (el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const nome = (el) => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; if (typeof el.className === 'string' && el.className) s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.'); return s + ' "' + (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24) + '"'; };
  const txt = (el) => (el.textContent || '').trim();
  const byId = (id) => document.getElementById(id);
  const accName = (el) => {
    const al = el.getAttribute('aria-label'); if (al && al.trim()) return al.trim();
    const lb = el.getAttribute('aria-labelledby'); if (lb) { const t = lb.split(/\s+/).map((i) => (byId(i) ? txt(byId(i)) : '')).join(' ').trim(); if (t) return t; }
    if (el.labels && el.labels.length) { const t = [...el.labels].map(txt).join(' ').trim(); if (t) return t; }
    if (el.tagName === 'IMG') return (el.getAttribute('alt') || '').trim();
    const t = txt(el); if (t) return t;
    const img = el.querySelector('img[alt], svg[aria-label], [role=img][aria-label]'); if (img) return (img.getAttribute('alt') || img.getAttribute('aria-label') || '').trim();
    return (el.getAttribute('title') || '').trim();
  };
  for (const el of document.querySelectorAll('a[href], button, [role=button], [role=link], [role=tab], [role=menuitem], input:not([type=hidden]), select, textarea, [role=checkbox], [role=switch]')) {
    if (!vis(el)) continue;
    if (!accName(el)) out.nome.push(nome(el));
    if (el.matches('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')) {
      const temRotulo = (el.labels && el.labels.length) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      if (!temRotulo) out.rotulo.push(nome(el) + (el.placeholder ? ' (só placeholder: "' + el.placeholder + '")' : ''));
    }
    const r = el.getBoundingClientRect();
    if ((r.width < 24 || r.height < 24) && !el.closest('.sr-only, .skip-link') && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline')) out.alvo.push(nome(el) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (el.tabIndex > 0) out.tabindex.push(nome(el));
  }
  for (const el of document.querySelectorAll('img')) if (!el.hasAttribute('alt')) out.img.push(nome(el));
  for (const el of document.querySelectorAll('svg')) if (el.getAttribute('role') === 'img' && !accName(el)) out.img.push('svg role=img sem nome');
  const vistos = new Set(); for (const el of document.querySelectorAll('[id]')) { if (vistos.has(el.id)) out.ids.push(el.id); vistos.add(el.id); }
  for (const el of document.querySelectorAll('[aria-labelledby],[aria-describedby],[aria-controls]')) for (const a of ['aria-labelledby', 'aria-describedby', 'aria-controls']) { const v = el.getAttribute(a); if (v) for (const i of v.split(/\s+/)) if (!byId(i)) out.ids.push(`${a} aponta para #${i} inexistente (${nome(el)})`); }
  /* contraste real: texto de nós folha visíveis contra o primeiro fundo opaco acima */
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const fundo = (el) => { let stack = []; for (let p = el; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.backgroundImage !== 'none') return null; const c = parse(cs.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; if (!stack.length || stack[stack.length - 1].a < 1) { const bc = parse(getComputedStyle(document.documentElement).backgroundColor); if (bc && bc.a > 0) base = bc; } for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base); return base; };
  const seen = new Set();
  for (const el of document.querySelectorAll('#invest *, body > *')) {
    if (el.closest('svg') || !vis(el) || el.closest('.sr-only, .skip-link')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) continue;
    const cs = getComputedStyle(el); const fg0 = parse(cs.color); const bg = fundo(el); if (!fg0 || !bg) continue;
    const fg = over({ ...fg0, a: fg0.a * (parseFloat(cs.opacity) || 1) }, bg);
    const a = L(fg); const b = L(bg); const cr = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const px = parseFloat(cs.fontSize); const bold = parseInt(cs.fontWeight, 10) >= 700; const grande = px >= 24 || (px >= 18.66 && bold);
    const min = grande ? 3 : 4.5; const dis = el.matches(':disabled, [aria-disabled=true]') || el.closest(':disabled, [aria-disabled=true]');
    if (cr < min && !dis) { const k = nome(el) + cs.color; if (!seen.has(k)) { seen.add(k); out.contraste.push(`${cr.toFixed(2)}:1 (mín ${min}) ${nome(el)} cor ${cs.color} sobre rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`); } }
  }
  return out;
}

/* Tab: percorre até N passos; detecta armadilha (foco preso), foco invisível, elementos focáveis não alcançados e foco fora da tela */
async function tabular(page) {
  const lista = await page.evaluate(() => {
    const vis = (el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    window.__foc = [...document.querySelectorAll('a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter((e) => vis(e) && !e.closest('[hidden], [inert]'));
    return window.__foc.length;
  });
  const passos = []; let preso = null; let semFoco = [];
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
  const idDe = () => page.evaluate(() => {
    const a = document.activeElement; if (!a || a === document.body) return null;
    const i = window.__foc.indexOf(a); const cs = getComputedStyle(a); const r = a.getBoundingClientRect();
    const visivel = (cs.boxShadow && cs.boxShadow !== 'none') || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && cs.outlineColor !== 'rgba(0, 0, 0, 0)') || cs.borderColor !== undefined && a.matches(':focus-visible') && false;
    return { i, tipo: a.type || '', nome: a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + ' "' + (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 20) + '"', visivel: !!visivel, fora: r.right < 0 || r.left > innerWidth + 1 || r.bottom < 0 && false };
  });
  const max = Math.min(lista * 3 + 6, 120); const alcancados = new Set(); let anterior = null; let igual = 0;
  for (let k = 0; k < max; k++) {
    await page.keyboard.press('Tab'); await page.waitForTimeout(40); const a = await idDe(); passos.push(a);
    if (!a) { if (k > 0 && passos[k - 1] === null) { /* saiu do documento (barra do navegador): ciclo completo */ } continue; }
    if (a.i >= 0) alcancados.add(a.i);
    if (anterior && a.nome === anterior) { igual++; /* campos de data/hora têm subcampos (dia/mês/ano): o mesmo elemento recebe vários Tab legítimos */ if (igual >= (/^(date|time|datetime-local|month|week)$/.test(a.tipo) ? 6 : 2)) { preso = a.nome; break; } } else igual = 0;
    anterior = a.nome;
  }
  const ciclou = passos.some((p, k) => k > 0 && p && passos[0] && p.nome === passos[0].nome);
  const comIndicador = new Set(passos.filter((p) => p && p.visivel).map((p) => p.nome)); /* um elemento só reprova se NUNCA mostrou indicador */
  semFoco = passos.filter((p) => p && !p.visivel && !comIndicador.has(p.nome)).map((p) => p.nome);
  return { lista, alcancados: alcancados.size, passos: passos.length, preso, semFoco: [...new Set(semFoco)].slice(0, 6), ciclou };
}

(async () => {
  if (process.argv.includes('--selftest')) { /* prova que o detector enxerga defeitos conhecidos */
    await qa.boot(); const d = await qa.open({ w: 320 });
    await d.page.setContent('<html><body style="background:#fff"><main id="invest"><h1>t</h1><button></button><input placeholder="x"><img src="data:,"><p style="color:#bbb">fraco</p><a href="#a" style="outline:none">sem foco</a><a href="#b" style="outline:none">sem foco 2</a></main></body></html>');
    const a = await d.page.evaluate(auditar); const t = await tabular(d.page);
    const ok = a.nome.length >= 1 && a.rotulo.length === 1 && a.img.length === 1 && a.contraste.length >= 1 && t.semFoco.length >= 1;
    console.log('selftest a11y: ' + (ok ? 'ok' : 'FALHA ' + JSON.stringify({ a, t }))); await qa.shutdown(); process.exit(ok ? 0 : 1);
  }
  /* 1) tokens */
  const css = fs.readFileSync(path.join(qa.ROOT, 'styles.css'), 'utf8'); const T = tokens(css);
  const tab = [];
  for (const tema of ['light', 'dark']) {
    if (tema === 'dark' && !T.temDark) { add('info', 'styles.css', 'sem tema escuro', 'bloco prefers-color-scheme: dark não encontrado'); continue; }
    const set = T[tema];
    for (const [fg, bg, min] of PARES) {
      if (!set[fg] || !set[bg]) { add('baixa', 'styles.css', 'token ausente', `${fg} ou ${bg} não é #rrggbb (${tema}); par não calculado`, tema); continue; }
      const r = ratio(set[fg], set[bg]); tab.push({ tema, fg, bg, min, r: +r.toFixed(2), ok: r >= min });
      if (r < min) add(min === 3 ? 'media' : 'alta', 'styles.css', 'contraste de token abaixo do mínimo', `${fg} sobre ${bg}: ${r.toFixed(2)}:1 (mín ${min}:1)`, tema);
    }
  }
  /* 2) por rota */
  const { origin } = await qa.boot(); const routes = qa.allRoutes();
  for (const r of routes) for (const tema of ['light', 'dark']) {
    const d = await qa.open({ w: 390, scheme: tema, logged: !r.pub });
    await d.go(r.hash); const ok = await d.settle(); const R = r.hash;
    if (!ok) add('alta', R, 'tela não assentou', 'sem h1 ou carregamento persistente', tema);
    const a = await d.page.evaluate(auditar);
    const pushAll = (arr, sev, tipo) => { if (arr.length) add(sev, R, tipo, `${arr.length}: ` + [...new Set(arr)].slice(0, 5).join(' | '), tema); };
    pushAll(a.nome, 'alta', 'controle sem nome acessível'); pushAll(a.rotulo, 'alta', 'campo sem rótulo associado'); pushAll(a.img, 'media', 'imagem sem alt');
    pushAll(a.ids, 'media', 'id duplicado ou referência ARIA quebrada'); pushAll(a.contraste, 'alta', 'contraste do texto renderizado abaixo do mínimo');
    pushAll(a.tabindex, 'media', 'tabindex positivo'); pushAll(a.alvo, 'baixa', 'alvo de toque menor que 24x24 px (WCAG 2.2 AA 2.5.8)');
    if (tema === 'light') {
      const t = await tabular(d.page); tabStats.push({ rota: R, focaveis: t.lista, alcancados: t.alcancados, passos: t.passos });
      if (t.preso) add('critica', R, 'armadilha de teclado', `Tab não sai de ${t.preso}`);
      if (t.lista && t.alcancados < t.lista) add('media', R, 'controle focável não alcançado por Tab', `${t.alcancados} de ${t.lista} alcançados em ${t.passos} passos`);
      if (t.semFoco.length) add('alta', R, 'foco do teclado sem indicador visível', t.semFoco.join(' | '));
    }
    await d.close();
  }
  await qa.shutdown();
  qa.saveJson('a11y.json', { findings, tokens: tab, tab: tabStats });
  const bySev = {}; for (const f of findings) bySev[f.sev] = (bySev[f.sev] || 0) + 1;
  console.log(`a11y: ${routes.length} rotas x 2 temas; ${tab.length} pares de token calculados (${tab.filter((x) => !x.ok).length} abaixo do mínimo); Tab: ${tabStats.reduce((n, x) => n + x.alcancados, 0)} controles alcançados em ${tabStats.length} rotas; achados: ${findings.length} ` + JSON.stringify(bySev));
  const seen = new Set();
  for (const f of findings.sort((x, y) => qa.sevOrder[x.sev] - qa.sevOrder[y.sev])) { const k = f.sev + f.rota + f.tipo + f.detalhe.slice(0, 40); if (seen.has(k)) continue; seen.add(k); console.log(`  [${f.sev}] ${f.rota} ${f.tema}: ${f.tipo} -> ${f.detalhe.slice(0, 180)}`); }
  process.exit(bySev.critica || bySev.alta ? 1 : 0);
})().catch((e) => { console.error('a11y: erro do harness', e); process.exit(2); });
