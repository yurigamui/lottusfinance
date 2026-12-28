#!/usr/bin/env node
// Teste das páginas públicas /termos e /privacidade (texto jurídico publicado em 28/12/2026) e dos links que levam a elas.
// Serve apps/invest com os cabeçalhos do _headers (CSP real, sem upgrade-insecure-requests) e URLs "limpas" (/termos -> termos.html, como a hospedagem).
// Nada sai da máquina. Uso: node scripts/invest-local/legal.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const REPO = path.resolve(__dirname, '../..');
const V = 'b46852538b';
const VERSAO = '2026-12-28';
const WIDTHS = [160, 200, 320, 360, 390, 768, 1024, 1280, 1920, 2560];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.txt': 'text/plain' };
const DOCS = [
  { rota: '/termos', arq: 'termos.html', h1: 'Termos de Uso do Lottus Invest (portal de consulta do investidor)', md: 'termos-de-uso.md', outra: '/privacidade' },
  { rota: '/privacidade', arq: 'privacidade.html', h1: 'Política de Privacidade e Aviso LGPD do Lottus Invest', md: 'politica-de-privacidade.md', outra: '/termos' },
];
let pass = 0; let fail = 0; const lines = [];
const check = (l, c, x) => { if (c) { pass++; lines.push('  ok    ' + l); } else { fail++; lines.push('  FALHA ' + l + (x !== undefined ? ' -> ' + JSON.stringify(x) : '')); } };

function regras() {
  const r = []; let cur = null;
  for (const raw of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { cur = { path: raw.trim(), set: {} }; r.push(cur); continue; }
    const i = raw.indexOf(':'); cur.set[raw.slice(0, i).trim().toLowerCase()] = raw.slice(i + 1).trim();
  }
  return r;
}
function cab(rs, url) {
  const out = {};
  for (const r of rs) if (new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(url)) Object.assign(out, r.set);
  delete out['strict-transport-security'];
  if (out['content-security-policy']) out['content-security-policy'] = out['content-security-policy'].replace(/;?\s*upgrade-insecure-requests/, '');
  return out;
}
function serve() {
  const rs = regras();
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      let p = path.join(ROOT, url);
      if (!path.extname(p) && fs.existsSync(p + '.html')) p += '.html'; /* URL limpa, como Cloudflare Pages */
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      if (!fs.existsSync(p)) p = path.join(ROOT, '404.html');
      res.writeHead(p.endsWith('404.html') ? 404 : 200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', ...cab(rs, url) });
      res.end(fs.readFileSync(p));
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

(async () => {
  const srv = await serve(); const ORIGIN = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  const externas = []; const errosConsole = [];

  // ---------- A. gerador determinístico e fiel ao markdown ----------
  const gen = (args) => execSync('node scripts/invest-legal-build.mjs ' + args, { cwd: REPO }).toString();
  let chkOk = true; try { gen('--check'); } catch (e) { chkOk = false; }
  check('A1 HTML gravado = gerado a partir do markdown (--check)', chkOk);
  const h1 = gen('--hashes'); const h2 = gen('--hashes');
  check('A2 determinístico: dois --hashes iguais, versão 2026-12-28, 64 hex', h1 === h2 && h1.trim().split('\n').length === 2 && h1.trim().split('\n').every((l) => new RegExp('^(terms|privacy)\\t' + VERSAO + '\\t[0-9a-f]{64}$').test(l)), h1);
  const mig = fs.readFileSync(path.join(REPO, 'supabase/migrations/20261228100000_invest_legal_versions_publicar.sql'), 'utf8');
  check('A3 a migração traz os mesmos hashes e a mesma versão do gerador', h1.trim().split('\n').every((l) => { const [k, v, h] = l.split('\t'); return mig.includes(`('${k}'`) && mig.includes(`'${v}'`) && mig.includes(h); }));
  const cfg = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
  check('A4 config.js: termsUrl /termos, privacyUrl /privacidade, versões 2026-12-28 (iguais à migração), supportEmail vazio', /termsUrl: '\/termos'/.test(cfg) && /privacyUrl: '\/privacidade'/.test(cfg) && /termsVersion: '2026-12-28'/.test(cfg) && /privacyVersion: '2026-12-28'/.test(cfg) && /supportEmail: ''/.test(cfg));

  for (const d of DOCS) {
    const md = fs.readFileSync(path.join(REPO, 'docs/agente/invest/juridico', d.md), 'utf8');
    const html = fs.readFileSync(path.join(ROOT, d.arq), 'utf8');
    check(`A5 ${d.arq}: sem banner "MINUTA, NÃO REVISADA" no HTML; o markdown-fonte continua intacto`, !/MINUTA, NÃO REVISADA/i.test(html) && /MINUTA, NÃO REVISADA/.test(md));
    const interno = /Nota ao revisor|Versionamento: o texto|Minuta v0\.1|Texto curto do aceite|Itens de conformidade a validar/;
    const nPre = (t) => (t.match(/\[preencher/g) || []).length;
    const mdInt = md.split('\n').filter((l) => interno.test(l) || /^## Texto curto/.test(l)).join('\n');
    const cauda = md.includes('## Texto curto do aceite') ? md.slice(md.indexOf('## Texto curto do aceite')) : '';
    check(`A6 ${d.arq}: sem material interno (notas ao revisor, linha Minuta v0.1, texto curto do aceite, itens de conformidade); o markdown-fonte os mantém`, !interno.test(html) && interno.test(md));
    check(`A6b ${d.arq}: [preencher] visíveis = os do markdown menos os que estavam só no material interno removido`, nPre(html) === nPre(md) - nPre(mdInt + '\n' + cauda.replace(mdInt, '')) && nPre(html) > 5, [nPre(html), nPre(md), nPre(mdInt), nPre(cauda)]);
    check(`A7 ${d.arq}: sem script, estilo inline, atributo on*, iframe nem link externo; lang pt-BR; noindex; um h1; título`, !/<script/i.test(html) && !/\sstyle=/i.test(html) && !/<style/i.test(html) && !/\son[a-z]+=/i.test(html) && !/<iframe/i.test(html) && !/(href|src)="https?:/i.test(html) && /<html lang="pt-BR">/.test(html) && /name="robots" content="noindex, nofollow"/.test(html) && (html.match(/<h1>/g) || []).length === 1 && /<title>[^<]+ \| Lottus Invest<\/title>/.test(html));
    check(`A8 ${d.arq}: css com ?v= igual ao das demais páginas`, html.includes(`styles.css?v=${V}`));
  }
  // escape: o gerador nunca deixa passar HTML do markdown
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'legal-'));
  const mdTmp = path.join(tmp, 'x.md'); fs.writeFileSync(mdTmp, '> **MINUTA, NÃO REVISADA POR ADVOGADO, NÃO PUBLICAR**\n\n# T <img src=x onerror=alert(1)>\n\n## S "<script>alert(1)</script>"\n\n1.1. a & b <b>x</b> `c<d` **<i>e</i>**\n\n| A | B |\n| --- | --- |\n| <u>1</u> | 2 |\n');
  const sa = execSync(`node --input-type=module -e "import { pagina } from './scripts/invest-legal-build.mjs'; import fs from 'node:fs'; process.stdout.write(pagina({kind:'terms',md:'x.md',outra:{rota:'/privacidade',rotulo:'P'}}, fs.readFileSync(process.argv[1],'utf8')));" ${mdTmp}`, { cwd: REPO, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  check('A9 escape: tags e aspas do markdown viram texto (nenhum <img>, <script>, <b>, <i>, <u> do conteúdo)', !/<img src=x|<script|<b>x|<i>e|<u>1/i.test(sa.replace(/<picture>[\s\S]*?<\/picture>/, '')) && sa.includes('&lt;script&gt;') && sa.includes('&lt;img src=x onerror=alert(1)&gt;') && !/MINUTA/.test(sa), sa.slice(0, 400));
  fs.rmSync(tmp, { recursive: true, force: true });
  // o import acima pode ter regerado os arquivos: confirma que continuam idênticos ao gerado
  let chk2 = true; try { gen('--check'); } catch (e) { chk2 = false; }
  check('A10 regerar não muda os arquivos (idempotente)', chk2);

  // ---------- B. páginas no navegador ----------
  for (const sc of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: sc });
    ctx.on('request', (r) => { if (!r.url().startsWith(ORIGIN)) externas.push(r.url()); });
    for (const d of DOCS) {
      const page = await ctx.newPage();
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errosConsole.push(d.rota + ' ' + m.text()); });
      page.on('pageerror', (e) => errosConsole.push(d.rota + ' ' + e.message));
      const r = await page.goto(ORIGIN + d.rota);
      const hd = r.headers();
      if (sc === 'light') {
        check(`B1 ${d.rota}: 200, URL limpa servida pelo arquivo, CSP estrita, noindex, no-store`, r.status() === 200 && /script-src 'self'/.test(hd['content-security-policy']) && !/unsafe-inline/.test(hd['content-security-policy']) && /noindex/.test(hd['x-robots-tag']) && /no-store/.test(hd['cache-control']), hd);
        check(`B2 ${d.rota}: título da aba, lang, h1 único e versão`, (await page.title()) === (d.rota === '/termos' ? 'Termos de uso' : 'Política de Privacidade') + ' | Lottus Invest' && (await page.locator('html').getAttribute('lang')) === 'pt-BR' && (await page.locator('h1').count()) === 1 && (await page.locator('h1').innerText()) === d.h1 && (await page.locator('.lg-versao').innerText()) === 'Versão ' + VERSAO);
        const corpo = await page.locator('main').innerText();
        check(`B3 ${d.rota}: [preencher] visíveis e sem banner de minuta`, /\[preencher/.test(corpo) && !/MINUTA, NÃO REVISADA/i.test(corpo));
        const volta = page.locator('a', { hasText: /^Voltar/ }); const outra = page.locator(`a[href="${d.outra}"]`);
        check(`B4 ${d.rota}: sem beco sem saída (Voltar ao início, link para o outro documento, logo para /), todos same-origin sem target`, (await volta.count()) >= 1 && (await volta.first().getAttribute('href')) === '/' && (await outra.count()) >= 1 && (await page.locator('main a').evaluateAll((as) => as.every((a) => a.getAttribute('href').startsWith('/') && !a.target))));
        const tabs = await page.locator('.lg-tabela').count();
        check(`B5 ${d.rota}: tabelas (${tabs}) rolam por dentro, com região, rótulo e foco por teclado`, d.rota === '/termos' ? tabs === 0 : tabs >= 1 && (await page.locator('.lg-tabela').evaluateAll((e) => e.every((x) => x.getAttribute('role') === 'region' && x.getAttribute('aria-label') && x.tabIndex === 0))));
        await page.keyboard.press('Tab');
        check(`B6 ${d.rota}: primeiro Tab cai num link visível`, await page.evaluate(() => document.activeElement && document.activeElement.tagName === 'A'));
        const impr = await page.evaluate(() => { const m = matchMedia('print'); return m.matches; }); void impr;
        await page.emulateMedia({ media: 'print' });
        check(`B7 ${d.rota}: impressão esconde topo e rodapé e fica sem sombra/borda no documento`, await page.evaluate(() => getComputedStyle(document.querySelector('.lg-topo')).display === 'none' && getComputedStyle(document.querySelector('.lg-pe')).display === 'none' && getComputedStyle(document.querySelector('.lg-doc')).boxShadow === 'none'));
        await page.emulateMedia({ media: 'screen' });
      }
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        const m = await page.evaluate(() => {
          const de = document.documentElement; const bad = [];
          for (const e of document.querySelectorAll('.lg-doc > *, .lg-topo, .lg-pe, .lg-topo *, .lg-pe *')) { if (e.classList.contains('lg-tabela')) continue; const b = e.getBoundingClientRect(); if (b.right > de.clientWidth + 1 || b.left < -1) bad.push(e.tagName + '.' + e.className); }
          return { sobra: de.scrollWidth - de.clientWidth, bad: bad.slice(0, 5), tabOk: [...document.querySelectorAll('.lg-tabela')].every((t) => t.getBoundingClientRect().right <= de.clientWidth + 1) };
        });
        check(`B8 ${sc} ${d.rota} ${w}px: sem rolagem horizontal da página e nada cortado`, m.sobra <= 0 && m.bad.length === 0 && m.tabOk, m);
      }
      if (sc === 'dark') {
        await page.setViewportSize({ width: 390, height: 800 });
        const cores = await page.evaluate(() => { const c = (e) => getComputedStyle(e); return { fundo: c(document.body).backgroundColor, tinta: c(document.querySelector('.lg-doc h1')).color }; });
        check(`B9 ${d.rota} escuro: fundo escuro e texto claro (tokens do styles.css)`, cores.fundo === 'rgb(23, 18, 16)' && cores.tinta === 'rgb(245, 242, 235)', cores);
      }
      await page.close();
    }
    await ctx.close();
  }

  // ---------- C. fluxo: link do app abre a página em nova aba com rel seguro ----------
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
    ctx.on('request', (r) => { if (!r.url().startsWith(ORIGIN) && !/supabase\.co/.test(r.url())) externas.push(r.url()); });
    await ctx.route(/supabase\.co/, (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{}', headers: { 'access-control-allow-origin': '*' } }));
    for (const d of DOCS) {
      const page = await ctx.newPage();
      await page.goto(ORIGIN + '/#' + d.rota);
      await page.locator('a[target=_blank]').waitFor();
      const lk = page.locator('a[target=_blank]');
      check(`C1 app #${d.rota}: "Ler o texto completo" aponta ${d.rota}, nova aba, noopener noreferrer; versão ${VERSAO} visível; sem aviso de "não publicado"`, (await lk.count()) === 1 && (await lk.getAttribute('href')) === d.rota && /noopener/.test(await lk.getAttribute('rel')) && /noreferrer/.test(await lk.getAttribute('rel')) && (await page.locator('main').innerText()).includes('Versão ' + VERSAO) && !/ainda não foi publicado/.test(await page.locator('main').innerText()), await page.locator('main').innerText());
      const [nova] = await Promise.all([ctx.waitForEvent('page'), lk.click()]);
      await nova.waitForLoadState();
      check(`C2 a nova aba abre a página de ${d.rota} (h1 do documento) e o opener é nulo`, (await nova.locator('h1').innerText()) === d.h1 && (await nova.evaluate(() => window.opener)) === null);
      await nova.close(); await page.close();
    }
    await ctx.close();
  }
  check('D1 nenhuma requisição externa e nenhum erro/aviso de console (CSP incluída)', externas.length === 0 && errosConsole.length === 0, { externas, errosConsole });

  // ---------- E. arquivos ----------
  const hs = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  check('E1 _headers: /termos e /privacidade (e .html) sem cache; CSP segue sem origem extra', ['/termos', '/termos.html', '/privacidade', '/privacidade.html'].every((r) => new RegExp('\\n' + r.replace('.', '\\.') + '\\n  Cache-Control: no-store').test(hs)) && !/unsafe-inline/.test(hs));
  check('E2 robots.txt segue Disallow: / (coerente com noindex)', /Disallow: \//.test(fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8')));
  let chk = ''; try { chk = execSync('node scripts/check.mjs', { cwd: REPO }).toString(); } catch (e) { chk = String(e.stdout || e.message); }
  check('E3 node scripts/check.mjs: 0 erro(s)', /0 erro\(s\)/.test(chk), chk.trim().split('\n').slice(-3));

  await browser.close(); srv.close();
  console.info(lines.join('\n'));
  console.info(`\n${pass} de ${pass + fail} passaram` + (fail ? `, ${fail} FALHARAM` : ''));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
