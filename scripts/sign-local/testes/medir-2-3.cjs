// Seções 2.3 a 2.5, AC22: tempo de leitura + SHA-256 e de base64 (1 MB e 10 MB), tarefas longas, memória de pico no envio, tempo do envio de ponta a ponta no local
// (Supabase FALSO em memória: sem rede, sem banco) e a tela com 10 signatários em CPU 4x. Chromium local; nada em produção. Uso: node medir-2-3.cjs
const { open } = require('./drv.cjs');
const { logged, VER } = require('./lib.cjs');
const pdf = (n) => { const b = Buffer.alloc(n, 0x61); Buffer.from('%PDF-1.4\n').copy(b, 0); Buffer.from('\n%%EOF\n').copy(b, n - 7); return b; };
const med = (a) => [...a].sort((x, y) => x - y)[(a.length - 1) >> 1];
const f = (x) => x.toFixed(0);
(async () => {
  for (const mb of (process.env.SO_TELA ? [] : [1, 10])) {
    const rs = [], b64 = [], longas = [], envio = [], pico = [], base = [];
    for (let i = 0; i < 5; i++) {
      const d = await open({ width: 1280, cfg: { envioTimeoutMs: 60000 } }); const p = d.page;
      d.fake.state.mode = { env: 0, me: {} }; await logged(d);
      await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await p.waitForSelector('#env-file', { state: 'attached' });
      const m = await p.evaluate(async ([v, mbs]) => {
        const env = await import('/js/lib/envio.js?v=' + v);
        const buf = new Uint8Array(mbs * 1048576); buf.fill(97); buf.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0);
        const file = new File([buf], 'm.pdf', { type: 'application/pdf' });
        const tarefas = []; const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) tarefas.push(e.duration); }); po.observe({ entryTypes: ['longtask'] });
        const t0 = performance.now(); const r = await env.lerPdf(file); const t1 = performance.now();
        const b = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(performance.now()); fr.readAsDataURL(new Blob([r.bytes])); });
        await new Promise((r2) => setTimeout(r2, 150)); po.disconnect();
        return { ler: t1 - t0, b64: b - t1, longas: tarefas };
      }, [VER, mb]);
      rs.push(m.ler); b64.push(m.b64); longas.push(Math.max(0, ...m.longas));
      // envio de ponta a ponta pela tela, com memória de pico (heap do JS por CDP, 20 ms)
      await p.goto(d.origin + '/#/envio/novo/1'); await p.waitForSelector('#env-file', { state: 'attached' });
      const c = await d.ctx.newCDPSession(p); await c.send('Runtime.enable');
      const heap = async () => (await c.send('Runtime.getHeapUsage')).usedSize;
      await c.send('HeapProfiler.collectGarbage'); const h0 = await heap(); base.push(h0);
      await p.setInputFiles('#env-file', { name: 'm.pdf', mimeType: 'application/pdf', buffer: pdf(mb * 1048576) }); await p.waitForSelector('.env-card .env-fname');
      await p.click('.env-form button[type=submit]'); await p.waitForSelector('.env-sig');
      await p.fill('#env-n-' + await p.$eval('.env-sig input[id^=env-n-]', (e) => e.id.replace('env-n-', '')), 'Maria Souza');
      const k = await p.$eval('.env-sig input[id^=env-n-]', (e) => e.id.replace('env-n-', ''));
      await p.fill('#env-e-' + k, 'm@exemplo.com.br'); await p.fill('#env-c-' + k, '11144477735');
      await p.click('.env-form button[type=submit]'); await p.waitForSelector('#env-enviar:not([disabled])'); await p.check('#env-aceite');
      let maxh = 0; let go = true; (async () => { while (go) { try { maxh = Math.max(maxh, await heap()); } catch (e) { /* página trocada */ } await new Promise((r) => setTimeout(r, 15)); } })();
      const t0 = Date.now(); await p.click('#env-enviar'); await p.waitForFunction(() => location.hash === '#/documentos', null, { timeout: 60000 }); envio.push(Date.now() - t0);
      go = false; pico.push(maxh - h0);
      await d.close();
    }
    console.info(`${mb} MB: leitura + SHA-256 mediana ${f(med(rs))} ms [${f(Math.min(...rs))}..${f(Math.max(...rs))}] (meta <= 1000 ms); base64 (FileReader) mediana ${f(med(b64))} ms (meta <= 1500 ms); maior tarefa longa ${f(Math.max(...longas))} ms (meta <= 200 ms)`);
    console.info(`${mb} MB: envio ponta a ponta no local (clique até a lista; Supabase falso em memória, sem rede) mediana ${f(med(envio))} ms [${f(Math.min(...envio))}..${f(Math.max(...envio))}]; pico de heap do JS acima do início: mediana ${(med(pico) / 1048576).toFixed(0)} MB [${(Math.min(...pico) / 1048576).toFixed(0)}..${(Math.max(...pico) / 1048576).toFixed(0)}] (inclui bytes + base64 + corpo; memória nativa de Blob e do corpo NÃO entra)`);
  }
  // tela com 10 signatários, CPU 4x
  const d = await open({ width: 390 }); const p = d.page; d.fake.state.mode = { env: 0, me: {} }; await logged(d);
  await p.evaluate(() => { location.hash = '#/envio/novo/1'; }); await p.waitForSelector('#env-file', { state: 'attached' });
  await p.setInputFiles('#env-file', { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdf(5000) }); await p.waitForSelector('.env-card');
  await p.click('.env-form button[type=submit]'); await p.waitForSelector('.env-sig');
  for (let i = 0; i < 9; i++) await p.click('#env-add');
  const ids = await p.$$eval('.env-sig input[id^=env-n-]', (a) => a.map((x) => x.id.replace('env-n-', '')));
  const cpfs = ['11144477735', '52998224725', '39053344705'];
  for (let i = 0; i < 10; i++) { await p.fill('#env-n-' + ids[i], 'Signatário Número ' + (i + 1)); await p.fill('#env-e-' + ids[i], 'p' + i + '@exemplo.com.br'); await p.fill('#env-c-' + ids[i], cpfs[i % 3]); }
  const cdp = await d.ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const troca = [], dig = [];
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => { location.hash = '#/envio/novo/3'; }); await p.waitForSelector('#env-enviar', { timeout: 8000 }).catch(async (e) => { console.error(await p.evaluate(() => location.hash + ' | ' + document.querySelector('#view').innerText.slice(0, 400))); throw e; });
    const t = await p.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const obs = new MutationObserver(() => { if (document.querySelectorAll('.env-sig').length === 10) { obs.disconnect(); ok(performance.now() - t0); } }); obs.observe(document.body, { childList: true, subtree: true }); location.hash = '#/envio/novo/2'; }));
    troca.push(t); await p.waitForSelector('.env-sig');
    const l = await p.evaluate(async (id) => { const tarefas = []; const po = new PerformanceObserver((x) => { for (const e of x.getEntries()) tarefas.push(e.duration); }); po.observe({ entryTypes: ['longtask'] }); const el = document.getElementById(id); el.focus(); return { id, tarefas, po: 1 }; }, 'env-n-' + ids[9]);
    await p.keyboard.type('x'.repeat(60), { delay: 0 });
    dig.push(await p.evaluate(() => document.activeElement.value.length)); await p.fill('#env-n-' + ids[9], 'Signatário Número 10');
  }
  console.info(`passo 2 com 10 signatários, CPU 4x: troca de passo (hashchange até as 10 linhas) mediana ${f(med(troca))} ms [${f(Math.min(...troca))}..${f(Math.max(...troca))}] (meta <= 100 ms de script); digitar 60 caracteres no campo do 10º: o mesmo campo seguiu focado e recebeu os ${med(dig)} caracteres`);
  await d.close();
})().catch((e) => { console.error(e); process.exit(2); });
