#!/usr/bin/env node
// Teste de navegador do detalhe da debênture (#/debenture/<series_id>): rota com parâmetro, link no Painel, resumo, gráfico SVG do P.U., listas, estados
// (carregando, não encontrada, erro, vazio, encerrada, truncada), lista branca, CSP, larguras 320/768/1280 em claro e escuro, sem rolagem horizontal da página.
// Serve apps/invest com os cabeçalhos do _headers e SIMULA o Supabase por interceptação de rota (Auth, invest_me, invest_painel, invest_serie). Nada toca produção.
// Contrato de invest_serie: supabase/migrations/20261223120000_invest_serie_detalhe.sql (NÃO aplicada). Uso: node scripts/invest-local/debenture.test.cjs
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../apps/invest');
const SB_HOST = 'rowhslnnlzfbhmzbylbz.supabase.co';
const UID = '33333333-3333-3333-3333-333333333333';
const EMAIL = 'maria.exemplo@exemplo.com.br';
const FA = { id: 'aaaaaaaa-0000-4000-8000-00000000000a', name: 'Fundo Alfa de Debêntures' };
const S1 = '51000000-0000-4000-8000-000000000001'; const S2 = '52000000-0000-4000-8000-000000000002'; const S3 = '53000000-0000-4000-8000-000000000003';
const AS_OF = '2026-12-10';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
let pass = 0; let fail = 0; const lines = [];
const check = (label, cond, extra) => { if (cond) { pass++; lines.push('  ok    ' + label); } else { fail++; lines.push('  FALHA ' + label + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); } };
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

function rules() {
  const out = []; let cur = null;
  for (const raw of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    if (!/^\s/.test(raw)) { cur = { path: raw.trim(), set: {} }; out.push(cur); continue; }
    const i = raw.indexOf(':'); cur.set[raw.slice(0, i).trim().toLowerCase()] = raw.slice(i + 1).trim();
  }
  return out;
}
function serve() {
  const rs = rules();
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]); let p = path.join(ROOT, url);
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
      const h = {};
      for (const r of rs) { const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'); if (re.test(url)) Object.assign(h, r.set); }
      delete h['strict-transport-security']; if (h['content-security-policy']) h['content-security-policy'] = h['content-security-policy'].replace(/;?\s*upgrade-insecure-requests/, '');
      const buf = fs.readFileSync(p); const gz = /gzip/.test(req.headers['accept-encoding'] || '') && ['.js', '.css', '.html'].includes(path.extname(p));
      res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', ...(gz ? { 'content-encoding': 'gzip' } : {}), ...h }); res.end(gz ? zlib.gzipSync(buf) : buf);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'x', sub: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, aal: 'aal1', amr: [{ method: 'password', timestamp: 1 }], session_id: 's', exp: 4102444800, iat: 1 })}.assinatura-falsa`;
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, email_confirmed_at: '2026-12-09T10:00:00Z', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: '2026-12-09T10:00:00Z', updated_at: '2026-12-09T10:00:00Z' };
const sessao = { access_token: jwt, refresh_token: 'r', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user };
const ERRO = (msg, status = 400) => ({ status, json: { code: 'P0001', message: msg } });

const painel = () => ({ json: { as_of: AS_OF, selected: null, funds: [FA], totals: [{ fund_id: FA.id, fund: FA.name, positions: 2, value: 143750, invested: 142000, gain: 1750, interest_paid: 800 }],
  positions: [{ fund_id: FA.id, fund: FA.name, series_id: S1, series: '1ª · A', kind: 'debenture', quantity: 125, pu: 1150, value: 143750, invested: 142000, gain: 1750, interest_paid: 800, maturity: '2028-06-30' },
    { fund_id: FA.id, fund: FA.name, series_id: 'nao-e-uuid', series: '2ª · X', kind: 'debenture', quantity: 1, pu: 1000, value: 1000, invested: 1000, gain: 0, interest_paid: 0, maturity: null }],
  upcoming: [], notices: [], truncated: { positions: false, upcoming: false }, limits: { positions: 200, upcoming: 50, window_days: 90 } } });
const ptsPu = (n) => Array.from({ length: n }, (_, i) => { const m = 12 - (n - 1 - i); const d = i === n - 1 ? AS_OF : `2026-${String(Math.max(1, m - 1)).padStart(2, '0')}-28`; return { date: d, pu: 1000 + i * 12.345678 }; });
const base = (o = {}) => ({ as_of: AS_OF, series: { series_id: S1, fund: FA.name, emission: '1ª', series: 'A', issue_date: '2026-01-01', maturity: '2028-06-30', issue_pu: 1000 },
  position: { quantity: 125, value: 143750, pu_today: 1150.123456, closed: false }, pu_history: ptsPu(9),
  subscriptions: [{ date: '2026-04-20', amount: 42000, quantity: 40, unit_price: 1050 }, { date: '2026-01-10', amount: 100000, quantity: 100, unit_price: 1000 }],
  redemptions: [{ date: null, status: 'pending', quantity: 5, net: 5700 }, { date: '2026-06-15', status: 'paid', quantity: 10, net: 10950 }], interest: [{ date: '2026-07-01', net: 800 }],
  totals: { invested: 142000, redeemed_net: 10950, interest_net: 800, pending_redemptions: 1 }, truncated: { subscriptions: false, redemptions: false, interest: false }, ...o });
const MODELOS = {
  [S1]: () => ({ json: base() }),
  [S2]: () => ({ json: base({ series: { series_id: S2, fund: FA.name, emission: 'Emissão com nome muito longo que precisa quebrar linha sem cortar ' + 'X'.repeat(60), series: 'Série ' + 'Y'.repeat(50), issue_date: null, maturity: null, issue_pu: 1000 },
    position: { quantity: 0, value: 0, pu_today: 1000, closed: true }, pu_history: [{ date: AS_OF, pu: 1000 }], subscriptions: [], redemptions: [], interest: [], totals: { invested: 0, redeemed_net: 0, interest_net: 0, pending_redemptions: 0 } }) }),
  [S3]: () => ({ json: base({ series: { series_id: S3, fund: FA.name, emission: '3ª', series: 'T', issue_date: '2026-01-01', maturity: '2028-06-30', issue_pu: 1000 },
    pu_history: [], subscriptions: Array.from({ length: 50 }, (_, i) => ({ date: '2026-02-01', amount: 1000 + i, quantity: 1, unit_price: 1000 })), truncated: { subscriptions: true, redemptions: false, interest: false } }) }),
};

let browser; let ORIGIN;
async function open({ w = 390, scheme = 'light', serie, painelFn } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, colorScheme: scheme });
  const d = { ctx, serie: [], errors: [], reqs: [] };
  await ctx.addInitScript((x) => { if (!localStorage.getItem('__s')) { localStorage.setItem('__s', '1'); localStorage.setItem('lottus.invest.auth', x); } }, JSON.stringify(sessao));
  await ctx.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith(ORIGIN) || new URL(u).host === SB_HOST) return r.fallback(); d.errors.push('externa: ' + u); return r.abort(); });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const ans = (route, r) => { if (r.abort) return route.abort('failed'); return route.fulfill({ status: r.status || 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json === undefined ? null : r.json) }); };
  await ctx.route((u) => u.host === SB_HOST, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch (e) { body = {}; }
    if (u.pathname === '/rest/v1/rpc/invest_serie') { d.serie.push(body); const f = (serie || MODELOS)[body.p_series]; return ans(route, f ? f(d.serie.length) : ERRO('forbidden')); }
    if (u.pathname === '/rest/v1/rpc/invest_painel') return ans(route, (painelFn || painel)());
    if (u.pathname === '/rest/v1/rpc/invest_me') return ans(route, { json: { name: 'Maria Exemplo', funds: [FA.name], pending_legal: [] } });
    if (u.pathname === '/auth/v1/user') return ans(route, { json: user });
    if (u.pathname === '/auth/v1/token') return ans(route, { json: sessao });
    d.errors.push('Supabase inesperado: ' + u.pathname); return ans(route, { status: 404, json: {} });
  });
  const page = await ctx.newPage(); d.page = page;
  page.on('pageerror', (e) => d.errors.push('JS: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) d.errors.push('console: ' + m.text()); });
  page.on('request', (r) => d.reqs.push(r.url()));
  d.go = (hash) => page.goto(ORIGIN + '/' + hash);
  d.pronto = () => page.waitForFunction(() => { const r = document.querySelector('#invest'); return r && r.querySelector('h1') && !r.querySelector('.skel') && !r.querySelector('[aria-busy="true"]') && !r.querySelector('.spinner'); }, null, { timeout: 8000, polling: 40 });
  d.text = () => page.innerText('#invest');
  d.close = () => ctx.close();
  return d;
}
const semRolagem = (p) => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
async function section(name, fn) { lines.push('# ' + name); try { await fn(); } catch (e) { fail++; lines.push('  FALHA ' + name + ' (exceção): ' + String(e.message).split('\n').slice(0, 8).join(' / ')); } }

(async () => {
  const srv = await serve(); ORIGIN = 'http://127.0.0.1:' + srv.address().port; browser = await chromium.launch();
  try {
    await section('1 Painel: link da posição leva ao detalhe', async () => {
      const d = await open({ w: 1280 }); await d.go('#/painel'); await d.pronto();
      const links = await d.page.$$eval('#invest .pos-link', (a) => a.map((x) => x.getAttribute('href')));
      check('1.1 série com UUID vira link para #/debenture/<id> (tabela)', links.includes('#/debenture/' + S1), links);
      check('1.2 série com id inválido fica sem link', !links.some((l) => /nao-e-uuid/.test(l)));
      await d.page.click('#invest .pos-tabela .pos-link');
      await d.page.waitForFunction(() => /^#\/debenture\//.test(location.hash)); await d.page.waitForFunction(() => (document.querySelector('#invest h1') || {}).textContent === '1ª · A'); await d.pronto();
      check('1.3 clique abre o detalhe (h1 = emissão · série)', (await d.page.innerText('#invest h1')) === '1ª · A');
      check('1.4 uma chamada invest_serie com p_series = id da linha', d.serie.length === 1 && d.serie[0].p_series === S1 && Object.keys(d.serie[0]).length === 1, d.serie);
      check('1.5 sidenav mantém "Painel" ativo', await d.page.$eval('#invest .sidenav a[aria-current="page"], #invest nav a[aria-current="page"]', (a) => /Painel/.test(a.textContent)).catch(() => false));
      await d.page.click('#invest .dbt-voltar'); await d.page.waitForFunction(() => location.hash === '#/painel' && (document.querySelector('#invest h1') || {}).textContent === 'Painel'); await d.pronto();
      check('1.6 "Voltar ao Painel" volta ao Painel', (await d.page.innerText('#invest h1')) === 'Painel');
      const d2 = await open({ w: 390 }); await d2.go('#/painel'); await d2.pronto();
      check('1.7 cartão do celular também tem o link', await d2.page.$$eval('#invest .pos-card .pos-link', (a) => a.length) === 1);
      check('1.8 sem erros', d.errors.length === 0 && d2.errors.length === 0, [...d.errors, ...d2.errors]); await d.close(); await d2.close();
    });

    await section('2 Detalhe: conteúdo, gráfico e listas', async () => {
      const d = await open({ w: 1280 }); await d.go('#/debenture/' + S1); await d.pronto();
      const t = norm(await d.text());
      check('2.1 resumo: valor atual, quantidade, P.U. do dia e vencimento', /R\$ 143\.750,00/.test(t) && /Quantidade 125/.test(t) && /P\.U\. do dia R\$ 1\.150,123456/.test(t) && /Vencimento 30\/06\/2028/.test(t), t.slice(0, 400));
      check('2.2 aplicado, resgatado líquido, juros líquidos', /Total aplicado R\$ 142\.000,00/.test(t) && /Resgatado \(valor líquido\) R\$ 10\.950,00/.test(t) && /Juros recebidos \(valor líquido\) R\$ 800,00/.test(t));
      check('2.3 aviso de resgate pendente', /Há 1 resgate pendente/.test(t));
      check('2.4 subtítulo com fundo e data da posição', /Fundo Alfa de Debêntures · Posição em 10\/12\/2026/.test(norm(await d.page.innerText('#invest .page-sub'))));
      const g = await d.page.evaluate(() => { const s = document.querySelector('.dbt-svg'); return s ? { role: s.getAttribute('role'), aria: s.getAttribute('aria-label'), desc: (s.querySelector('desc') || {}).textContent, marcas: s.querySelectorAll('circle').length, caminho: s.querySelectorAll('path.dbt-ln').length, w: s.getBoundingClientRect().width, textos: [...s.querySelectorAll('text')].map((x) => x.textContent) } : null; });
      check('2.5 gráfico SVG com role img, rótulo, descrição e 9 marcadores', g && g.role === 'img' && g.aria && /9 pontos/.test(g.desc) && g.marcas === 9 && g.caminho === 1, g);
      check('2.6 eixo com datas (mês/ano) e valores em R$', g && g.textos.some((x) => /^[a-z]{3}\/\d{2}$/.test(x)) && g.textos.some((x) => /^R\$/.test(x.replace(/\u00a0/g, ' '))), g && g.textos);
      const leit = norm(await d.page.innerText('.dbt-leitura'));
      check('2.7 leitura do último ponto (10/12/2026)', /P\.U\. em 10\/12\/2026: R\$ 1\.098,/.test(leit), leit);
      await d.page.locator('.dbt-svg').scrollIntoViewIfNeeded(); const box = await d.page.locator('.dbt-svg').boundingBox();
      await d.page.mouse.move(box.x + 100, box.y + 100); await d.page.waitForTimeout(150);
      const leit2 = norm(await d.page.innerText('.dbt-leitura'));
      check('2.8 passar o mouse troca o ponto lido', leit2 !== leit && /^P\.U\. em \d\d\/\d\d\/2026/.test(leit2), leit2);
      await d.page.locator('.dbt-det summary').click();
      check('2.9 tabela equivalente do gráfico tem 9 linhas', await d.page.$$eval('.dbt-det tbody tr', (r) => r.length) === 9);
      check('2.10 aportes: 2 linhas, mais recente primeiro', await d.page.$$eval('[aria-labelledby="h-dbt-ap"] tbody tr', (r) => r.length) === 2 && /20\/04\/2026/.test(await d.page.$eval('[aria-labelledby="h-dbt-ap"] tbody tr', (r) => r.textContent)));
      const rg = await d.page.$$eval('[aria-labelledby="h-dbt-rg"] tbody tr', (r) => r.map((x) => x.textContent.replace(/\u00a0/g, ' ')));
      check('2.11 resgates: pendente sem data (com texto acessível) e pago', rg.length === 2 && /Sem data/.test(rg[0]) && /Pendente/.test(rg[0]) && /Pago/.test(rg[1]) && /R\$ 10\.950,00/.test(rg[1]), rg);
      check('2.12 juros: 1 linha', await d.page.$$eval('[aria-labelledby="h-dbt-jr"] tbody tr', (r) => r.length) === 1);
      const proib = /(taxa|indexador|comiss|originador|CDI|IPCA|CNPJ|@)/i;
      check('2.13 nada de taxa, indexador, comissão, originador, documento ou e-mail na tela', !proib.test(t.replace(/Posição em/, '')), t.match(proib));
      check('2.14 zero violações de CSP, zero requisição externa, zero erros', (await d.page.evaluate(() => window.__csp.length)) === 0 && d.errors.length === 0 && d.reqs.every((u) => u.startsWith(ORIGIN) || u.includes(SB_HOST)), d.errors);
      check('2.15 sem style inline', await d.page.$$eval('[style]', (e) => e.length) === 0);
      await d.close();
    });

    await section('3 Estados', async () => {
      let d = await open({}); await d.go('#/debenture/' + S2); await d.pronto();
      let t = norm(await d.text());
      check('3.1 série encerrada: aviso, zero, listas vazias com texto e gráfico de ponto único', /não tem mais cotas/.test(t) && /Nenhum aporte pago/.test(t) && /Nenhum resgate/.test(t) && /Nenhum pagamento de juros/.test(t) && await d.page.$$eval('.dbt-svg circle', (c) => c.length) === 1, t.slice(0, 300));
      const r = await semRolagem(d.page);
      check('3.2 nomes longos e datas ausentes sem rolagem horizontal da página (390)', r.sw <= r.vw, r); await d.close();
      d = await open({}); await d.go('#/debenture/' + S3); await d.pronto(); t = norm(await d.text());
      check('3.3 sem histórico de P.U.: mensagem e sem gráfico; 50 aportes com aviso de corte', /Ainda não há histórico/.test(t) && await d.page.$$eval('.dbt-svg', (s) => s.length) === 0 && /Mostrando os 50 mais recentes/.test(t) && await d.page.$$eval('[aria-labelledby="h-dbt-ap"] tbody tr', (r) => r.length) === 50);
      await d.close();
      d = await open({}); await d.go('#/debenture/99999999-0000-4000-8000-000000000009'); await d.pronto(); t = norm(await d.text());
      check('3.4 forbidden do servidor: "Debênture não encontrada", sem dado e com volta ao Painel', /Debênture não encontrada/.test(t) && /Não encontramos esta debênture/.test(t) && await d.page.$$eval('.dbt-voltar', (a) => a.length) === 1);
      await d.close();
      d = await open({}); await d.go('#/debenture/nao-e-uuid'); await d.page.waitForSelector('#invest h1'); await d.page.waitForTimeout(400);
      check('3.5 hash fora do formato (não UUID): "Página não encontrada" e nenhuma chamada ao servidor', /Página não encontrada/.test(norm(await d.text())) && d.serie.length === 0);
      await d.go('#/debenture'); await d.page.waitForSelector('#invest h1'); await d.page.waitForTimeout(300);
      check('3.6 #/debenture sem parâmetro também é "Página não encontrada"', /Página não encontrada/.test(norm(await d.text())) && d.serie.length === 0); await d.close();
      d = await open({ serie: { [S1]: (n) => (n === 1 ? { abort: true } : { json: base() }) } }); await d.go('#/debenture/' + S1);
      await d.page.waitForSelector('#invest [role="alert"]'); t = norm(await d.text());
      check('3.7 falha de rede: mensagem em alerta e "Tentar de novo"', /Não foi possível carregar agora/.test(t) && /Tentar de novo/.test(t));
      await d.page.click('#invest [role="alert"] button'); await d.pronto();
      check('3.8 "Tentar de novo" recarrega e mostra o detalhe', (await d.page.innerText('#invest h1')) === '1ª · A' && d.serie.length === 2); await d.close();
      d = await open({ serie: { [S1]: () => ({ json: { as_of: 'x' } }) } }); await d.go('#/debenture/' + S1); await d.page.waitForSelector('#invest [role="alert"]');
      check('3.9 resposta fora do formato: erro, nada quebra', /Não foi possível/.test(norm(await d.text())) && d.errors.length === 0, d.errors); await d.close();
      d = await open({ serie: { [S1]: () => ERRO('terms_pending') } }); await d.go('#/debenture/' + S1);
      await d.page.waitForFunction(() => location.hash === '#/termos', null, { timeout: 8000 }).catch(() => {});
      check('3.10 terms_pending leva à tela de termos', (await d.page.evaluate(() => location.hash)) === '#/termos'); await d.close();
      d = await open({ serie: { [S1]: () => ({ json: { ...base(), pu_history: null, interest: null } }) } }); await d.go('#/debenture/' + S1);
      await d.page.waitForSelector('#invest h1'); await d.page.waitForTimeout(500);
      check('3.11 partes inválidas falham sozinhas (a resposta toda é recusada: erro único, sem tela quebrada)', await d.page.$$eval('#invest [role="alert"]', (a) => a.length) >= 1 && d.errors.length === 0, d.errors); await d.close();
    });

    await section('4 Larguras e temas', async () => {
      for (const scheme of ['light', 'dark']) {
        for (const w of [320, 768, 1280]) {
          const d = await open({ w, scheme }); await d.go('#/debenture/' + S1); await d.pronto(); await d.page.waitForTimeout(250);
          const r = await semRolagem(d.page);
          check(`4.${scheme}.${w} sem rolagem horizontal da página`, r.sw <= r.vw, r);
          const gw = await d.page.$eval('.dbt-svg', (s) => ({ w: s.getBoundingClientRect().width, pw: s.parentElement.getBoundingClientRect().width }));
          check(`4.${scheme}.${w} gráfico cabe no cartão`, gw.w <= gw.pw + 1 && gw.w > 100, gw);
          const fora = await d.page.evaluate(() => { const s = document.querySelector('.dbt-svg'); const [, , vw, vh] = s.getAttribute('viewBox').split(' ').map(Number); return [...s.querySelectorAll('text')].filter((t) => { const b = t.getBBox(); return b.x < -0.5 || b.x + b.width > vw + 0.5 || b.y < -0.5 || b.y + b.height > vh + 0.5; }).map((t) => t.textContent); });
          check(`4.${scheme}.${w} rótulos do gráfico dentro do SVG`, fora.length === 0, fora);
          const cor = await d.page.evaluate(() => { const l = getComputedStyle(document.querySelector('.dbt-ln')); return l.stroke; });
          check(`4.${scheme}.${w} linha usa o token --ink (claro/escuro)`, scheme === 'dark' ? /rgb\(2[0-9]{2}/.test(cor) : /rgb\((4|3)\d?,/.test(cor) || /rgb\(43/.test(cor), cor);
          if (w === 320) { await d.page.setViewportSize({ width: 320, height: 800 }); }
          await d.page.screenshot({ path: path.join(require('node:os').tmpdir(), `debenture-${scheme}-${w}.png`), fullPage: true });
          check(`4.${scheme}.${w} sem erros e sem CSP`, d.errors.length === 0 && (await d.page.evaluate(() => window.__csp.length)) === 0, d.errors); await d.close();
        }
      }
      const d = await open({ w: 1280 }); await d.go('#/debenture/' + S1); await d.pronto();
      await d.page.setViewportSize({ width: 600, height: 800 }); await d.page.waitForTimeout(300);
      const gw = await d.page.$eval('.dbt-svg', (s) => ({ w: Math.round(s.getBoundingClientRect().width), a: Number(s.getAttribute('width')) }));
      check('4.resize: o gráfico é redesenhado na nova largura', Math.abs(gw.w - gw.a) <= 1 && gw.w < 600, gw); await d.close();
    });

    await section('5 Teclado e navegação', async () => {
      const d = await open({ w: 1280 }); await d.go('#/painel'); await d.pronto();
      await d.page.focus('#invest .pos-tabela .pos-link'); await d.page.keyboard.press('Enter');
      await d.page.waitForFunction(() => /^#\/debenture\//.test(location.hash)); await d.page.waitForFunction(() => (document.querySelector('#invest h1') || {}).textContent === '1ª · A'); await d.pronto();
      const _ae = await d.page.evaluate(() => document.activeElement && (document.activeElement.tagName + '.' + document.activeElement.className + ' ' + location.hash + ' ' + (document.querySelector('#invest h1')||{}).textContent)); check('5.1 Enter no link abre o detalhe e o foco vai ao h1', _ae.startsWith('H1'), _ae);
      await d.page.goBack(); await d.pronto();
      check('5.2 botão Voltar do navegador retorna ao Painel', (await d.page.innerText('#invest h1')) === 'Painel');
      const t = await d.page.evaluate(() => document.title); check('5.3 título da página do Painel intacto', /Painel/.test(t), t);
      await d.page.goForward(); await d.page.waitForFunction(() => /^1ª · A/.test(document.title)).catch(() => {}); await d.pronto();
      check('5.4 título do detalhe usa emissão · série', /^1ª · A/.test(await d.page.evaluate(() => document.title)));
      await d.close();
    });

    await section('6 UX ciclo 1: barra inferior, tabelas em cartões, foco', async () => {
      for (const w of [160, 240, 280, 320, 390, 640]) {
        const d = await open({ w }); await d.go('#/debenture/' + S1); await d.pronto(); await d.page.waitForTimeout(200);
        const r = await d.page.evaluate(() => {
          const sn = document.querySelector('.sidenav').getBoundingClientRect(); const bt = [...document.querySelectorAll('.nav-btn')].map((b) => b.getBoundingClientRect());
          const vis = [...document.querySelectorAll('.nav-btn .nav-txt')].map((t) => { const b = t.getBoundingClientRect(); return b.width > 2 && b.height > 2; });
          const ult = document.querySelector('.shell-foot, .content').getBoundingClientRect();
          return { vh: window.innerHeight, sw: document.documentElement.scrollWidth, vw: window.innerWidth, snTop: Math.round(sn.top), snBottom: Math.round(sn.bottom), n: bt.length, minH: Math.min(...bt.map((b) => b.height)), minW: Math.min(...bt.map((b) => b.width)), rotulos: vis.every(Boolean), nenhum: vis.some(Boolean), pos: getComputedStyle(document.querySelector('.sidenav')).position, pb: parseFloat(getComputedStyle(document.querySelector('.shell')).paddingBottom) };
        });
        check(`6.${w} barra de 5 itens fixa embaixo, sem rolagem horizontal`, r.n === 5 && r.pos === 'fixed' && r.snBottom === r.vh && r.sw <= r.vw, r);
        check(`6.${w} alvos de toque da barra: altura >= 44` + (w < 320 ? ' (largura pode ser menor que 44 só abaixo de 320 px)' : ' e largura >= 44'), r.minH >= 44 && (w < 320 || r.minW >= 44), r);
        check(`6.${w} rótulo visível ${w >= 280 ? 'em todos' : 'em nenhum (só ícone, texto para leitor de tela)'}`, w >= 280 ? r.rotulos : !r.nenhum, r);
        check(`6.${w} o conteúdo tem folga embaixo para a barra`, r.pb >= 60, r);
        if (w >= 241) {
          const c = await d.page.evaluate(() => { const t = document.querySelector('.tbl-cartoes'); const tr = t.querySelector('tbody tr'); const td = tr.querySelector('td'); return { rowDisplay: getComputedStyle(tr).display, role: t.getAttribute('role'), rows: t.querySelectorAll('[role=row]').length, label: td.getAttribute('data-label'), thHidden: getComputedStyle(t.querySelector('thead')).position === 'absolute', sw: document.documentElement.scrollWidth, vw: window.innerWidth, valorNoVp: [...document.querySelectorAll('.tbl-cartoes td:last-child')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth + 1; }) }; });
          check(`6.${w} tabelas viram cartões (linhas em grade), com papel de tabela, rótulo por célula e Valor visível`, c.rowDisplay === 'grid' && c.role === 'table' && c.rows > 1 && !!c.label && c.thHidden && c.valorNoVp && c.sw <= c.vw, c);
        }
        await d.close();
      }
      let d = await open({ w: 1280 }); await d.go('#/debenture/' + S1); await d.pronto();
      const g = await d.page.evaluate(() => ({ nav: getComputedStyle(document.querySelector('.sidenav')).position, w: document.querySelector('.sidenav').getBoundingClientRect().width, row: getComputedStyle(document.querySelector('.tbl-cartoes tbody tr')).display }));
      check('6.1280 telas largas: sidenav lateral de 84 px (não fixa) e tabela como tabela', g.nav !== 'fixed' && Math.round(g.w) === 84 && g.row === 'table-row', g); await d.close();
      // foco visível: skip link e campo de data
      d = await open({ w: 390 }); await d.go('#/debenture/' + S1); await d.pronto();
      await d.page.focus('#skip');
      const sk = await d.page.evaluate(() => { const a = document.activeElement; return { id: a.id, sombra: getComputedStyle(a).boxShadow }; });
      check('6.foco: o skip link ganha anel visível (--focus-forte)', sk.id === 'skip' && sk.sombra !== 'none', sk); await d.close();
    });
  } finally { await browser.close(); srv.close(); }
  console.log(lines.join('\n')); console.log(`\n${pass} ok, ${fail} falha(s)`); process.exit(fail ? 1 : 0);
})();
