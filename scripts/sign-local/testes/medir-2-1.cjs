// Seção 2.1, AC15: JS gzip (contra o commit anterior), payload, tempo de tela e filtro (Chromium, com CPU 4x mais lenta). Supabase FALSO local; nada em produção.
// Uso: ANTES=<pasta com apps/sign do commit anterior> SIGN_GZIP=1 node medir-2-1.cjs     (SIGN_GZIP faz o servidor local comprimir como o Cloudflare Pages)
const { open, APP } = require('./drv.cjs');
const { logged } = require('./lib.cjs');
const { geraEnvs } = require('./fake-sign.cjs');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const gz = (b) => zlib.gzipSync(b, { level: 9 }).length;
const LAZY = new Set(['views/seguranca.js', 'views/codigo.js', 'views/envio.js', 'views/envio-sig.js', 'lib/envio.js']); /* carregados por import(): seguranca e codigo (1.6) e o assistente de envio (2.3 a 2.5) */
function jsDe(app) {
  const base = path.join(app, 'js'); const out = {};
  const files = ['app.js', ...fs.readdirSync(path.join(base, 'lib')).map((f) => 'lib/' + f), ...fs.readdirSync(path.join(base, 'views')).map((f) => 'views/' + f)];
  for (const f of files) out[f] = gz(fs.readFileSync(path.join(base, f)));
  return out;
}
const soma = (o, lazy) => Object.entries(o).filter(([f]) => LAZY.has(f) === lazy).reduce((s, [, v]) => s + v, 0);
const kb = (n) => (n / 1024).toFixed(2) + ' kB';
(async () => {
  const novo = jsDe(APP);
  if (process.env.ANTES) {
    const ant = jsDe(path.join(process.env.ANTES, 'apps/sign'));
    console.info(`JS gzip -9 (entrada, sem lazy): antes ${kb(soma(ant, false))} -> agora ${kb(soma(novo, false))} (+${kb(soma(novo, false) - soma(ant, false))}); lazy (seguranca, codigo, envio) ${kb(soma(ant, true))} -> ${kb(soma(novo, true))}; total ${kb(soma(ant, false) + soma(ant, true))} -> ${kb(soma(novo, false) + soma(novo, true))}`);
    for (const f of Object.keys(novo)) { const d = novo[f] - (ant[f] || 0); if (d) console.info(`  ${f}: ${kb(ant[f] || 0)} -> ${kb(novo[f])} (${d > 0 ? '+' : ''}${kb(d)})`); }
    const css = (a) => gz(fs.readFileSync(path.join(a, 'styles.css')));
    console.info(`CSS gzip -9: ${kb(css(path.join(process.env.ANTES, 'apps/sign')))} -> ${kb(css(APP))}`);
  } else console.info('JS gzip -9 (entrada) agora: ' + kb(soma(novo, false)) + ' (defina ANTES para comparar)');
  for (const n of [200, 1000]) { const j = JSON.stringify(geraEnvs(n)); console.info(`payload do fake com ${n} envelopes de 3 signatários: ${(Buffer.byteLength(j) / 1024).toFixed(0)} kB bruto, ${(gz(j) / 1024).toFixed(0)} kB gzip (o do banco real está em t-docs-db.cjs)`); }
  const mediana = (a) => [...a].sort((x, y) => x - y)[(a.length - 1) >> 1];
  for (const n of [200, 1000]) {
    for (const cpu of [1, 4]) {
      const cold = [], rota = [], filtro = [], scriptMs = [];
      for (let i = 0; i < 5; i++) {
        const d = await open({ width: 390 }); const p = d.page;
        d.fake.state.mode = { env: n };
        await logged(d); await p.waitForSelector('.doc-tabela tbody tr', { state: 'attached' });
        const c = await d.ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: cpu });
        // desenho ao voltar à rota: do hashchange até as primeiras linhas; scriptMs = tempo de tarefas longas somadas
        await p.evaluate(() => { location.hash = '#/plano'; }); await p.waitForFunction(() => document.querySelector('#view h1').textContent === 'Plano e uso');
        const t = await p.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const obs = new MutationObserver(() => { if (document.querySelector('.doc-tabela tbody tr')) { obs.disconnect(); ok(performance.now() - t0); } }); obs.observe(document.body, { childList: true, subtree: true }); location.hash = '#/documentos'; }));
        rota.push(t);
        await p.waitForFunction(() => document.querySelector('.doc-tabela tbody tr'));
        // filtro: do input até o contador mudar (desconta os 150 ms do atraso)
        const f = await p.evaluate(() => new Promise((ok) => { const inp = document.getElementById('doc-busca'); const cont = document.querySelector('.doc-contador'); const antes = cont.textContent; const t0 = performance.now(); inp.value = 'signatario a7'; inp.dispatchEvent(new Event('input', { bubbles: true })); const tick = () => { if (cont.textContent !== antes) ok(performance.now() - t0 - 200); else requestAnimationFrame(tick); }; tick(); }));
        filtro.push(f);
        await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await d.close();
      }
      console.info(`${n} envelopes, CPU ${cpu}x: tela (hashchange até as primeiras linhas, inclui a chamada ao fake local) mediana ${mediana(rota).toFixed(0)} ms [${Math.min(...rota).toFixed(0)}..${Math.max(...rota).toFixed(0)}]; filtro/busca (sem o atraso de 200 ms) mediana ${mediana(filtro).toFixed(0)} ms [${Math.min(...filtro).toFixed(0)}..${Math.max(...filtro).toFixed(0)}]`);
    }
  }
  // carga a frio de #/documentos com 200 envelopes, gzip, sem limite de rede (localhost)
  const cold = [];
  for (let i = 0; i < 5; i++) {
    const d = await open({ width: 390 }); const p = d.page; d.fake.state.mode = { env: 200 };
    await logged(d);
    await p.addInitScript(() => { const mo = () => new MutationObserver((l, o) => { if (document.querySelector('.doc-tabela tbody tr')) { window.__rows = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); mo(); });
    await p.goto(d.origin + '/?c=' + i + '#/documentos'); await p.waitForFunction(() => window.__rows, null, { timeout: 15000 });
    cold.push(await p.evaluate(() => window.__rows)); await d.close();
  }
  console.info(`carga a frio de #/documentos com 200 envelopes (sessão já aberta, ${process.env.SIGN_GZIP ? 'com gzip' : 'SEM gzip'}, localhost): mediana ${mediana(cold).toFixed(0)} ms [${Math.min(...cold).toFixed(0)}..${Math.max(...cold).toFixed(0)}] até as primeiras linhas`);
})().catch((e) => { console.error(e); process.exit(2); });
