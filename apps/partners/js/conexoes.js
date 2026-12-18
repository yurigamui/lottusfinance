/* Lottus Partners — Configurações › Conexões (etapa 1): API do fundo (somente leitura) e chaves de API.
   A chave completa só existe na tela de criação: nunca é guardada (storage, variável global) nem escrita em log. */
(function () {
  'use strict';
  const B = window.BO;
  const { sb, esc, toast } = B;
  const NET = 'Não foi possível concluir. Verifique a conexão e tente de novo.';
  const MAXNAME = 60;
  const BADCH = /[<>\u0000-\u001f]/;
  const DAYS = [['', 'Sem prazo'], ['30', '30 dias'], ['90', '90 dias'], ['365', '365 dias']];
  const OWN = {
    forbidden: 'Somente o administrador do fundo gerencia as chaves.',
    not_partner: 'Seu acesso a este fundo não está ativo. Entre de novo.',
    name_required: 'Dê um nome para a chave.',
    invalid_name: `Nome inválido: até ${MAXNAME} caracteres, sem < ou >.`,
    invalid_days: 'Validade inválida. Escolha uma das opções.',
    too_many_keys: 'O fundo já tem 10 chaves ativas. Revogue uma para criar outra.',
    not_found: 'Chave não encontrada. A lista foi atualizada.',
  };
  /* webhooks de saída (partner_webhook_*): textos próprios; os de OWN que se repetem (forbidden, not_found) são sobrescritos aqui */
  const WH = {
    forbidden: 'Somente o administrador do fundo gerencia o webhook.',
    not_found: 'Webhook ainda não configurado. Salve a URL primeiro.',
    invalid_url: 'URL inválida. Use um endereço completo, sem espaços, sem #, por exemplo https://sistema.exemplo.com.br/webhook.',
    url_not_https: 'A URL precisa começar com https://. Endereços http não são aceitos.',
    url_credentials: 'A URL não pode conter usuário e senha (parte antes do @).',
    url_ip_literal: 'Use um nome de domínio, não um número de IP.',
    url_private_host: 'Esse endereço não é público (rede interna, localhost ou domínio de teste). Use o endereço público do seu sistema.',
    url_bad_port: 'Só é aceita a porta padrão (443). Tire o número da porta da URL.',
    no_events: 'Marque ao menos um evento.',
    invalid_events: 'Evento inválido. Recarregue a página e marque de novo.',
    too_many_tests: 'Muitos testes seguidos. Aguarde um minuto e tente de novo.',
  };
  const URLERR = ['invalid_url', 'url_not_https', 'url_credentials', 'url_ip_literal', 'url_private_host', 'url_bad_port'];
  const EVTYPES = { 'operation.paid': ['Operação paga', 'Quando uma operação passa a paga.'], 'operation.settled': ['Operação liquidada', 'Quando uma operação passa a liquidada.'],
    'debenture_series.subscription_paid': ['Integralização paga', 'Quando o aporte em uma série de debêntures é pago.'], 'webhook.test': ['Teste', 'Evento de teste.'] };
  const EVST = { pending: ['Na fila', 'warning'], delivered: ['Entregue', 'success'], failed: ['Falhou', 'danger'], skipped: ['Ignorado', ''] };
  const EVERR = { entity_gone: 'registro não existe mais', webhook_disabled: 'webhook desativado', event_unsubscribed: 'evento não assinado', timeout: 'sem resposta em 8 s', http_error: 'receptor recusou', redirect: 'redirecionamento não aceito', blocked_host: 'endereço bloqueado', dns_error: 'domínio não encontrado', network_error: 'falha de rede', error: 'falha na entrega' };
  const CODES = Object.keys(OWN).concat(Object.keys(WH).filter((c) => !(c in OWN)));
  const VERIFY = [
    "const crypto = require('crypto');",
    '',
    '// rawBody: corpo EXATO recebido (string), antes de qualquer JSON.parse',
    '// header:  valor de Lottus-Signature, no formato "t=1700000000,v1=<hex>"',
    '// secret:  o segredo whsec_… mostrado ao criar o webhook',
    'function verifica(rawBody, header, secret) {',
    "  const p = Object.fromEntries(String(header || '').split(',').map((x) => x.trim().split('=')));",
    '  if (!p.t || !p.v1) return false;',
    '  if (Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false; // recusa se passar de 5 min',
    "  const esperado = crypto.createHmac('sha256', secret).update(p.t + '.' + rawBody).digest('hex');",
    '  const a = Buffer.from(esperado), b = Buffer.from(p.v1);',
    '  return a.length === b.length && crypto.timingSafeEqual(a, b); // comparação em tempo constante',
    '}',
    '// Responda 2xx em até 8 s. Guarde o Lottus-Event-Id: o mesmo evento pode chegar mais de uma vez.',
  ].join('\n');
  const STATUS = { active: ['Ativa', 'success'], revoked: ['Revogada', 'danger'], expired: ['Expirada', 'warning'] };

  /* base da API: mesmo projeto do app; a rota final da função é confirmada na publicação */
  const baseUrl = () => { const u = (window.LOTTUS_CONFIG && window.LOTTUS_CONFIG.supabaseUrl) || ''; return u ? u.replace(/\/+$/, '') + '/functions/v1/partners-api' : '[preencher]'; };
  const curlText = (base) => [
    `curl -s -H "Authorization: Bearer SUA_CHAVE" "${base}/v1/operacoes?limit=50"`,
    `curl -s -H "Authorization: Bearer SUA_CHAVE" "${base}/v1/series"`,
    `curl -s -H "Authorization: Bearer SUA_CHAVE" "${base}/v1/perfil"`,
  ].join('\n');

  const stamp = (v) => { const t = v ? new Date(v) : null; if (!t || isNaN(t)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()}`; };
  const stampT = (v) => { const t = v ? new Date(v) : null; if (!t || isNaN(t)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${stamp(v)} às ${p(t.getHours())}:${p(t.getMinutes())}`; };

  async function call(fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) { const e = new Error(error.message || ''); e.hint = error.hint || ''; throw e; }
    return data;
  }
  const codeOf = (e) => { const raw = (e && e.message) || ''; return CODES.find((c) => new RegExp('(^|[^a-z_])' + c + '($|[^a-z_])').test(raw)) || null; };
  const msgOf = (e) => { const c = codeOf(e); if (c) return OWN[c]; const raw = (e && e.message) || ''; return !raw || /Failed to fetch|NetworkError|Load failed/i.test(raw) ? NET : 'Não foi possível concluir. Tente de novo em instantes.'; };

  /* copia com plano B: seleciona o texto do campo/bloco para o usuário copiar na mão */
  const msgW = (e) => { const c = codeOf(e); if (c && WH[c]) return WH[c]; return msgOf(e); };

  async function copyText(text, sourceEl) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* tenta o plano B */ }
    try {
      if (sourceEl) {
        if (sourceEl.select) sourceEl.select(); else { const r = document.createRange(); r.selectNodeContents(sourceEl); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
        if (document.execCommand && document.execCommand('copy')) return true;
      }
    } catch (_) { /* segue */ }
    return false;
  }

  async function pane(host, adm) {
    const token = {}; host._cx = token;
    const alive = () => host._cx === token && host.isConnected;
    const $ = (s) => host.querySelector(s);
    let data = null;
    const base = baseUrl();

    const apiCard = () => `<section class="card stack" aria-labelledby="cx-api-t">
      <div><h2 class="u-m0" id="cx-api-t" tabindex="-1">API do fundo</h2>
        <p class="u-m4t small muted">A API é somente de leitura. Use-a para enviar os dados do fundo a sistemas de relatórios, sem digitar nada de novo. Ela sempre mostra apenas o seu fundo.</p></div>
      <dl class="cx-dl"><dt>Endereço base</dt><dd><code class="cx-code" id="cx-base">${esc(base)}</code></dd>
        <dt>Recursos</dt><dd><ul class="cx-res"><li><code>/v1/operacoes</code> operações do fundo</li><li><code>/v1/series</code> séries de debêntures</li><li><code>/v1/perfil</code> dados do fundo</li></ul></dd></dl>
      <div class="stack-sm"><div class="row between"><b id="cx-ex-t">Exemplo (substitua SUA_CHAVE)</b><button type="button" class="btn secondary sm" id="cx-copy-ex">Copiar exemplo</button></div>
        <pre class="cx-pre" id="cx-ex" tabindex="0" aria-labelledby="cx-ex-t">${esc(curlText(base))}</pre></div>
      <p class="u-m0 small muted">Use a chave só em servidores. Não a coloque em navegador, planilha compartilhada ou aplicativo de celular.</p></section>`;

    const soonCard = () => `<section class="card stack" aria-labelledby="cx-soon-t"><h2 class="u-m0" id="cx-soon-t">Em breve</h2>
      <ul class="cx-soon"><li><b>Importação</b><span class="small muted">Receber operações de outro sistema no Partners. Depende de decisões ainda não tomadas sobre formato e regras.</span></li></ul></section>`;

    const whCard = () => `<section class="card stack" id="cx-wh" aria-labelledby="cx-wh-t">
      <div><h2 class="u-m0" id="cx-wh-t" tabindex="-1">Webhooks de saída</h2>
        <p class="u-m4t small muted">O Partners avisa o seu sistema, por uma chamada <code>POST</code> em JSON, quando algo muda no fundo. A URL precisa ser pública e usar https.</p></div>
      <details class="cx-how"><summary>Como verificar a assinatura</summary><div class="stack-sm">
        <p class="u-m0 small">Cada chamada leva o cabeçalho <code>Lottus-Signature: t=&lt;hora&gt;,v1=&lt;assinatura&gt;</code>. A assinatura é o HMAC-SHA256, em hexadecimal, de <code>&lt;hora&gt;.&lt;corpo bruto&gt;</code> usando o seu segredo. Recuse chamadas com mais de 5 minutos de diferença e compare em tempo constante.</p>
        <p class="u-m0 small">Outros cabeçalhos: <code>Lottus-Event-Id</code> (identificador único, use para ignorar repetições), <code>Lottus-Event-Type</code>, <code>Lottus-Delivery-Attempt</code> (número da tentativa) e <code>User-Agent: Lottus-Webhooks/1</code>. O corpo traz <code>id</code>, <code>type</code>, <code>version</code> (v1), <code>created_at</code> e <code>data</code>.</p>
        <div class="row between"><b id="cx-vf-t">Exemplo em Node</b><button type="button" class="btn secondary sm" id="cx-copy-vf">Copiar exemplo</button></div>
        <pre class="cx-pre" id="cx-vf" tabindex="0" aria-labelledby="cx-vf-t">${esc(VERIFY)}</pre></div></details>
      <div id="cx-wh-body" aria-live="polite"></div></section>`;

    const keyRow = (k) => {
      const [sl, st] = STATUS[k.status] || [k.status || '—', ''];
      const act = adm && k.status === 'active';
      return `<li class="cx-key"><div class="cx-key-main"><div class="cx-key-h"><b class="cx-key-n">${esc(k.name)}</b><span class="tag ${st}">${esc(sl)}</span></div>
        <div class="cx-key-id"><code>${esc(k.prefix || 'lp_live_')}••••${esc(k.last4 || '')}</code></div>
        <dl class="cx-meta"><div><dt>Criada em</dt><dd>${esc(stamp(k.created_at) || '—')}</dd></div><div><dt>Último uso</dt><dd>${k.last_used_at ? esc(stampT(k.last_used_at)) : 'Nunca usada'}</dd></div>
          <div><dt>Expira em</dt><dd>${k.expires_at ? esc(stamp(k.expires_at)) : 'Sem prazo'}</dd></div></dl></div>
        ${act ? `<button type="button" class="btn ghost sm danger-text cx-rv" data-rv="${esc(k.id)}" aria-label="Revogar a chave ${esc(k.name)} terminada em ${esc(k.last4 || '')}">Revogar</button>` : ''}</li>`;
    };

    function keysBody() {
      const keys = data.keys || [], max = data.max_active || 10, act = data.active || 0, full = act >= max;
      const btn = adm ? `<div class="stack-sm cx-new"><button type="button" class="btn" id="cx-new" ${full ? 'disabled aria-describedby="cx-lim"' : ''}>Nova chave</button>
        ${full ? `<span class="small muted" id="cx-lim">Limite de ${max} chaves ativas. Revogue uma para criar outra.</span>` : ''}</div>` : '';
      return `<div class="row between cx-head"><div><h2 class="u-m0" id="cx-keys-t">Chaves de API</h2><p class="u-m4t small muted" id="cx-count">${act} de ${max} chaves ativas.${adm ? '' : ' Somente o administrador do fundo cria e revoga chaves.'}</p></div>${btn}</div>
        ${keys.length ? `<ul class="cx-keys" aria-labelledby="cx-keys-t">${keys.map(keyRow).join('')}</ul>`
          : `<div class="empty" id="cx-empty">Nenhuma chave criada ainda.${adm ? ' Crie a primeira em “Nova chave”.' : ''}</div>`}`;
    }

    function shell() {
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = `<div class="stack cx">${apiCard()}<section class="card stack" id="cx-keys" aria-labelledby="cx-keys-t" aria-live="polite"></section>${whCard()}${soonCard()}<div class="sr" id="cx-live" role="status" aria-live="polite"></div></div>`;
      $('#cx-copy-ex').onclick = async (ev) => {
        const b = ev.currentTarget;
        const ok = await copyText(curlText(base), $('#cx-ex'));
        toast(ok ? 'Exemplo copiado' : 'Não deu para copiar. O texto foi selecionado: use Ctrl+C.', !ok);
        b.focus();
      };
      $('#cx-copy-vf').onclick = async (ev) => {
        const b = ev.currentTarget;
        const ok = await copyText(VERIFY, $('#cx-vf'));
        toast(ok ? 'Exemplo copiado' : 'Não deu para copiar. O texto foi selecionado: use Ctrl+C.', !ok);
        b.focus();
      };
    }
    const live = (t) => { const l = $('#cx-live'); if (l) { l.textContent = ''; setTimeout(() => { if (l.isConnected) l.textContent = t; }, 30); } };

    function drawKeys() {
      const box = $('#cx-keys'); if (!box) return;
      box.innerHTML = keysBody();
      const nb = $('#cx-new'); if (nb) nb.onclick = () => createDrawer();
      box.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => revoke(b)));
    }

    async function loadKeys(opts = {}) {
      const box = $('#cx-keys'); if (!box) return;
      if (!opts.quiet) box.innerHTML = '<h2 class="u-m0" id="cx-keys-t">Chaves de API</h2><div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando as chaves…</div>';
      try {
        const d = await call('partner_api_keys_list');
        if (!alive()) return;
        if (!d || typeof d !== 'object' || !Array.isArray(d.keys)) throw new Error('unavailable');
        data = d; drawKeys();
      } catch (e) {
        if (!alive()) return;
        const b = $('#cx-keys'); if (!b) return;
        if (codeOf(e) === 'forbidden') {
          b.innerHTML = '<h2 class="u-m0" id="cx-keys-t">Chaves de API</h2><div class="note-box" id="cx-noperm">Somente o administrador do fundo gerencia as chaves. Peça a um administrador se precisar de uma chave.</div>';
          return;
        }
        b.innerHTML = `<h2 class="u-m0" id="cx-keys-t">Chaves de API</h2><div class="error-box" role="alert" id="cx-err">${esc(codeOf(e) ? msgOf(e) : 'Não foi possível carregar as chaves.')}</div><div><button type="button" class="btn secondary" id="cx-retry">Tentar de novo</button></div>`;
        $('#cx-retry').onclick = () => loadKeys();
      }
    }

    /* ---------- revogar ---------- */
    async function revoke(btn) {
      const k = (data.keys || []).find((x) => x.id === btn.dataset.rv); if (!k) return;
      const ok = await B.confirmAction({ title: 'Revogar a chave?', text: `A chave <b>${esc(k.name)}</b> (terminada em ${esc(k.last4 || '')}) deixa de funcionar na hora. Sistemas que a usam vão receber erro. Não dá para desfazer.`, confirmLabel: 'Revogar', danger: true });
      if (ok == null) { if (btn.isConnected) btn.focus(); return; }
      btn.disabled = true;
      try { await call('partner_api_key_revoke', { p_id: k.id }); }
      catch (e) {
        if (!alive()) return;
        toast(msgOf(e), true);
        if (codeOf(e) === 'not_found') await loadKeys({ quiet: true }); else if (btn.isConnected) btn.disabled = false;
        return;
      }
      if (!alive()) return;
      toast('Chave revogada.'); live('Chave revogada.');
      await loadKeys({ quiet: true });
      const f = $('#cx-new') || $('#cx-keys-t'); if (f) { f.tabIndex = f.id === 'cx-keys-t' ? -1 : f.tabIndex; f.focus(); }
    }

    /* ---------- criar ---------- */
    function createDrawer() {
      const el = B.modal({ title: 'Nova chave de API', subtitle: 'A chave é somente de leitura e vale só para este fundo.',
        body: `<form class="stack" id="cx-f" novalidate>
          <div class="field"><label for="cx-name">Nome da chave</label><input class="input" id="cx-name" maxlength="${MAXNAME}" autocomplete="off" placeholder="Ex.: Relatório mensal" aria-describedby="cx-name-h cx-name-e">
            <div class="help small muted" id="cx-name-h">Para você reconhecer onde ela é usada. Até ${MAXNAME} caracteres.</div><div class="ferr" id="cx-name-e" role="alert"></div></div>
          <div class="field"><label for="cx-days">Validade</label><select class="input" id="cx-days">${DAYS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
          <div class="error-box" id="cx-f-err" role="alert" hidden></div></form>`,
        foot: '<button type="button" class="btn secondary" data-act="cancel">Cancelar</button><button type="submit" class="btn" data-act="ok" form="cx-f">Criar chave</button>' });
      const f = el.querySelector('#cx-f'), name = el.querySelector('#cx-name'), ne = el.querySelector('#cx-name-e'), fe = el.querySelector('#cx-f-err'), ok = el.querySelector('[data-act=ok]');
      el.querySelector('[data-act=cancel]').onclick = () => { B.closeModal(); const nb = $('#cx-new'); if (nb) nb.focus(); };
      setTimeout(() => name.focus(), 30);
      let busy = false;
      f.onsubmit = async (ev) => {
        ev.preventDefault(); if (busy) return;
        const n = name.value.trim(); fe.hidden = true;
        const bad = !n ? OWN.name_required : (n.length > MAXNAME || BADCH.test(n)) ? OWN.invalid_name : '';
        ne.textContent = bad ? `! ${bad}` : ''; if (bad) { name.setAttribute('aria-invalid', 'true'); name.focus(); return; } name.removeAttribute('aria-invalid');
        const dv = el.querySelector('#cx-days').value;
        busy = true; ok.disabled = true; ok.textContent = 'Criando…';
        let res;
        try { res = await call('partner_api_key_create', { p_name: n, p_days: dv === '' ? null : Number(dv) }); }
        catch (e) {
          busy = false; if (!el.isConnected) return;
          ok.disabled = false; ok.textContent = 'Criar chave';
          fe.hidden = false; fe.textContent = msgOf(e);
          if (['too_many_keys', 'forbidden'].includes(codeOf(e)) && alive()) loadKeys({ quiet: true });
          return;
        }
        if (!res || typeof res.key !== 'string' || !res.key) { busy = false; ok.disabled = false; ok.textContent = 'Criar chave'; fe.hidden = false; fe.textContent = 'Não foi possível concluir. Tente de novo em instantes.'; if (alive()) loadKeys({ quiet: true }); return; }
        reveal(el, res);
        if (alive()) loadKeys({ quiet: true });
        res = null;
      };
    }

    /* A chave fica só no campo da tela; ao fechar, o modal inteiro é apagado. Fechar (Esc, ✕, fundo) só depois de confirmar que guardou. */
    function reveal(el, res) {
      const nm = esc(res.name || 'Nova chave');
      let confirmed = false;
      el.setAttribute('aria-label', 'Chave criada');
      el.querySelector('.modal-head h2').textContent = 'Chave criada';
      el.querySelector('.modal-head .muted').textContent = 'Guarde agora: a chave não será mostrada de novo.';
      el.querySelector('.modal-body').innerHTML = `<div class="stack">
        <div class="note-box" role="alert">Guarde agora: não será mostrada de novo. Se perder, revogue esta chave e crie outra.</div>
        <div class="field"><label for="cx-key">Chave “${nm}”</label><div class="cx-keybox"><input class="input cx-keyin" id="cx-key" readonly spellcheck="false" autocomplete="off" aria-describedby="cx-key-h">
          <button type="button" class="btn secondary" id="cx-copy-key">Copiar</button></div><div class="help small muted" id="cx-key-h">${res.expires_at ? `Vale até ${esc(stamp(res.expires_at))}.` : 'Sem prazo de validade.'} Use como <code>Authorization: Bearer SUA_CHAVE</code>.</div></div>
        <label class="cx-conf"><input type="checkbox" id="cx-saved"><span>Já copiei e guardei a chave em lugar seguro.</span></label>
        <div class="small" id="cx-cp-msg" role="status" aria-live="polite"></div></div>`;
      const inp = el.querySelector('#cx-key'); inp.value = res.key;
      const foot = el.querySelector('.modal-foot'); foot.innerHTML = '<button type="button" class="btn" id="cx-close" disabled aria-describedby="cx-cp-msg">Fechar</button>';
      const closeBtn = el.querySelector('#cx-close'), saved = el.querySelector('#cx-saved'), msg = el.querySelector('#cx-cp-msg');
      const finish = () => {
        confirmed = true; window.removeEventListener('keydown', onKey, true); document.removeEventListener('click', onClick, true);
        B.closeModal();
        const nb = $('#cx-new'); if (nb) nb.focus(); else { const t = $('#cx-keys-t'); if (t) { t.tabIndex = -1; t.focus(); } }
        toast('Chave criada.');
      };
      const refuse = () => { msg.textContent = 'Confirme que guardou a chave antes de fechar.'; saved.focus(); };
      const onKey = (e) => { if (!el.isConnected) { window.removeEventListener('keydown', onKey, true); return; } if (e.key === 'Escape' && el.isConnected && !confirmed && !saved.checked) { e.stopImmediatePropagation(); e.preventDefault(); refuse(); } };
      const onClick = (e) => {
        if (!el.isConnected) { window.removeEventListener('keydown', onKey, true); document.removeEventListener('click', onClick, true); return; }
        if (saved.checked || e.target.id === 'cx-close') return;
        const t = e.target; if (t.closest && ((t.hasAttribute && t.hasAttribute('data-close') && t.classList.contains('modal-backdrop')) || t.closest('.modal-head [data-close]'))) { e.stopImmediatePropagation(); e.preventDefault(); refuse(); }
      };
      window.addEventListener('keydown', onKey, true); document.addEventListener('click', onClick, true);
      saved.onchange = () => { closeBtn.disabled = !saved.checked; msg.textContent = saved.checked ? 'Pode fechar.' : ''; };
      closeBtn.onclick = () => { if (saved.checked) finish(); else refuse(); };
      el.querySelector('#cx-copy-key').onclick = async (ev) => {
        const b = ev.currentTarget;
        const okc = await copyText(inp.value, inp);
        msg.textContent = okc ? 'Chave copiada.' : 'Não deu para copiar sozinho. A chave está selecionada: use Ctrl+C.';
        if (!okc) { inp.focus(); inp.select(); } else b.focus();
      };
      inp.addEventListener('focus', () => inp.select());
      el.querySelector('#cx-copy-key').focus();
    }

    /* =================== webhooks de saída =================== */
    let wh = null, testId = null, whBusy = false;
    const whBox = () => $('#cx-wh-body');
    const evLabel = (t) => (EVTYPES[t] || [t])[0];
    const fmtErr = (e) => EVERR[e] || e;

    async function loadWh(opts = {}) {
      const box = whBox(); if (!box) return;
      if (!opts.quiet) box.innerHTML = '<div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando o webhook…</div>';
      try {
        const d = await call('partner_webhook_get');
        if (!alive()) return;
        if (!d || typeof d !== 'object' || !('configured' in d)) throw new Error('unavailable');
        wh = d; drawWh();
      } catch (e) {
        if (!alive()) return;
        const b = whBox(); if (!b) return;
        if (codeOf(e) === 'forbidden') { b.innerHTML = '<div class="note-box" id="cx-wh-noperm">Somente o administrador do fundo gerencia o webhook. Peça a um administrador se precisar configurá-lo.</div>'; return; }
        b.innerHTML = `<div class="error-box" role="alert" id="cx-wh-err">${esc(codeOf(e) ? msgW(e) : 'Não foi possível carregar o webhook.')}</div><div><button type="button" class="btn secondary" id="cx-wh-retry">Tentar de novo</button></div>`;
        $('#cx-wh-retry').onclick = () => loadWh();
      }
    }

    function drawWh() {
      const box = whBox(); if (!box) return;
      const w = wh.webhook, cfg = !!(wh.configured && w), avail = Array.isArray(wh.available_events) && wh.available_events.length ? wh.available_events : Object.keys(EVTYPES).filter((k) => k !== 'webhook.test');
      const maxF = wh.max_failures || 10;
      const sel = new Set(cfg ? (w.events || []) : avail);
      const auto = cfg && !w.active && w.disabled_reason === 'auto_failures';
      const dis = adm ? '' : 'disabled';
      let h = '';
      if (auto) {
        h += `<div class="note-box cx-wh-auto" role="alert" id="cx-wh-auto"><div>O webhook foi <b>desativado automaticamente</b>${w.disabled_at ? ` em ${esc(stampT(w.disabled_at))}` : ''} após ${maxF} falhas seguidas${w.last_error ? ` (último erro: ${esc(fmtErr(w.last_error))}${w.last_status ? `, HTTP ${esc(String(w.last_status))}` : ''})` : ''}. Os eventos que estavam na fila foram descartados. Conserte o receptor e reative.</div>
          ${adm ? '<button type="button" class="btn" id="cx-wh-react">Reativar</button>' : ''}</div>`;
      }
      h += `<form class="stack" id="cx-wh-f" novalidate>
        <div class="field"><label for="cx-wh-url">URL do receptor (https)</label><input class="input" id="cx-wh-url" type="url" inputmode="url" maxlength="500" autocomplete="off" spellcheck="false" placeholder="https://sistema.exemplo.com.br/webhook" ${dis} aria-describedby="cx-wh-url-h cx-wh-url-e">
          <div class="help small muted" id="cx-wh-url-h">Endereço público, porta 443, sem usuário e senha.</div><div class="ferr" id="cx-wh-url-e" role="alert"></div></div>
        <fieldset class="cx-evs-f" aria-describedby="cx-wh-ev-e"><legend class="cx-legend">Eventos assinados</legend>
          ${avail.map((k, i) => `<label class="cx-conf cx-ev"><input type="checkbox" name="cx-ev" value="${esc(k)}" id="cx-ev-${i}" ${sel.has(k) ? 'checked' : ''} ${dis}><span>${esc(evLabel(k))}<small class="muted">${esc((EVTYPES[k] || [])[1] || '')}</small></span></label>`).join('')}
          <div class="ferr" id="cx-wh-ev-e" role="alert"></div></fieldset>
        <label class="cx-conf"><input type="checkbox" id="cx-wh-active" ${(cfg ? w.active : true) ? 'checked' : ''} ${dis}><span>Webhook ativo<small class="muted">Desmarcado, nenhum evento é enviado (o teste continua funcionando).</small></span></label>
        <div class="error-box" id="cx-wh-f-err" role="alert" hidden></div>
        ${adm ? `<div class="row"><button type="submit" class="btn" id="cx-wh-save">${cfg ? 'Salvar alterações' : 'Salvar e gerar segredo'}</button></div>` : '<p class="u-m0 small muted">Somente o administrador do fundo altera o webhook.</p>'}</form>`;
      if (cfg) {
        h += `<dl class="cx-meta cx-wh-meta"><div><dt>Situação</dt><dd>${w.active ? '<span class="tag success">Ativo</span>' : '<span class="tag danger">Inativo</span>'}</dd></div>
          <div><dt>Segredo</dt><dd><code>whsec_••••${esc(w.secret_last4 || '')}</code>${w.secret_rotated_at ? ` (girado em ${esc(stamp(w.secret_rotated_at))})` : ''}</dd></div>
          <div><dt>Último sucesso</dt><dd>${w.last_success_at ? esc(stampT(w.last_success_at)) : 'Nenhum ainda'}</dd></div>
          <div><dt>Última falha</dt><dd>${w.last_failure_at ? esc(stampT(w.last_failure_at)) + (w.last_status ? ` · HTTP ${esc(String(w.last_status))}` : w.last_error ? ` · ${esc(fmtErr(w.last_error))}` : '') : 'Nenhuma'}</dd></div>
          ${w.consecutive_failures > 0 ? `<div><dt>Falhas seguidas</dt><dd>${esc(String(w.consecutive_failures))} de ${esc(String(maxF))}</dd></div>` : ''}</dl>
          ${adm ? `<div class="row cx-wh-acts"><button type="button" class="btn secondary" id="cx-wh-test">Enviar evento de teste</button><button type="button" class="btn ghost danger-text" id="cx-wh-rot">Girar segredo</button></div>
          <div class="small" id="cx-wh-test-msg" role="status" aria-live="polite"></div>` : ''}
          <div class="stack-sm" id="cx-wh-evbox"><div class="row between"><h3 class="u-m0" id="cx-wh-ev-t">Últimos eventos</h3><button type="button" class="btn secondary sm" id="cx-wh-ref">Atualizar</button></div>
            <div id="cx-wh-evs" aria-live="polite"></div></div>`;
      } else {
        h += '<p class="u-m0 small muted" id="cx-wh-unc">Nenhum webhook configurado. Ao salvar, o segredo de assinatura é mostrado uma única vez.</p>';
      }
      box.innerHTML = h;
      const url = $('#cx-wh-url'); url.value = cfg ? w.url || '' : '';
      const f = $('#cx-wh-f'); if (adm) f.onsubmit = (ev) => { ev.preventDefault(); saveWh(); };
      const re = $('#cx-wh-react'); if (re) re.onclick = () => reactivate(re);
      if (cfg) {
        const t = $('#cx-wh-test'); if (t) t.onclick = () => testWh(t);
        const r = $('#cx-wh-rot'); if (r) r.onclick = () => rotateWh(r);
        $('#cx-wh-ref').onclick = () => loadEvs();
        loadEvs();
      }
    }

    async function saveWh(forceActive) {
      if (whBusy) return; const w = wh && wh.webhook;
      const url = $('#cx-wh-url'), ue = $('#cx-wh-url-e'), ee = $('#cx-wh-ev-e'), fe = $('#cx-wh-f-err'), btn = $('#cx-wh-save');
      const events = [...host.querySelectorAll('input[name=cx-ev]:checked')].map((i) => i.value);
      const active = forceActive != null ? forceActive : $('#cx-wh-active').checked;
      fe.hidden = true; ue.textContent = ''; ee.textContent = ''; url.removeAttribute('aria-invalid');
      const u = url.value.trim();
      if (!u) { ue.textContent = '! Informe a URL do receptor.'; url.setAttribute('aria-invalid', 'true'); url.focus(); return; }
      if (!events.length) { ee.textContent = `! ${WH.no_events}`; const c = host.querySelector('input[name=cx-ev]'); if (c) c.focus(); return; }
      whBusy = true; btn.disabled = true; btn.textContent = 'Salvando…';
      let res;
      try { res = await call('partner_webhook_save', { p_url: u, p_events: events, p_active: active }); }
      catch (e) {
        whBusy = false; if (!alive() || !btn.isConnected) return;
        btn.disabled = false; btn.textContent = w ? 'Salvar alterações' : 'Salvar e gerar segredo';
        const c = codeOf(e), m = msgW(e);
        if (URLERR.includes(c)) { ue.textContent = `! ${m}`; url.setAttribute('aria-invalid', 'true'); url.focus(); }
        else if (c === 'no_events' || c === 'invalid_events') ee.textContent = `! ${m}`;
        else { fe.hidden = false; fe.textContent = m; if (c === 'forbidden') loadWh({ quiet: true }); }
        return;
      }
      whBusy = false;
      if (!alive()) return;
      if (!res || !res.webhook) { toast('Não foi possível concluir. Tente de novo em instantes.', true); loadWh({ quiet: true }); return; }
      wh = Object.assign({}, wh, { configured: true, webhook: res.webhook }); testId = null;
      drawWh();
      const secret = typeof res.secret === 'string' && res.secret ? res.secret : null;
      if (secret) secretModal(secret, 'Webhook criado', 'Guarde agora o segredo de assinatura: ele não será mostrado de novo.');
      else { toast('Webhook salvo.'); live('Webhook salvo.'); const t = $('#cx-wh-save'); if (t) t.focus(); }
    }

    async function reactivate(btn) {
      if (whBusy || !wh.webhook) return; const w = wh.webhook; whBusy = true; btn.disabled = true; btn.textContent = 'Reativando…';
      try { const res = await call('partner_webhook_save', { p_url: w.url, p_events: w.events, p_active: true }); whBusy = false; if (!alive()) return; wh = Object.assign({}, wh, { webhook: res && res.webhook ? res.webhook : w }); drawWh(); toast('Webhook reativado.'); live('Webhook reativado.'); const t = $('#cx-wh-test'); if (t) t.focus(); }
      catch (e) { whBusy = false; if (!alive() || !btn.isConnected) return; btn.disabled = false; btn.textContent = 'Reativar'; toast(msgW(e), true); }
    }

    async function rotateWh(btn) {
      if (whBusy) return;
      const ok = await B.confirmAction({ title: 'Girar o segredo?', text: 'O segredo atual deixa de valer <b>na hora</b>. Até você colocar o novo no seu sistema, as chamadas vão falhar na verificação. Avise quem cuida do receptor antes. Não dá para desfazer.', confirmLabel: 'Girar segredo', danger: true });
      if (ok == null) { if (btn.isConnected) btn.focus(); return; }
      whBusy = true; btn.disabled = true;
      let res;
      try { res = await call('partner_webhook_rotate_secret'); }
      catch (e) { whBusy = false; if (!alive()) return; toast(msgW(e), true); if (codeOf(e) === 'not_found') loadWh({ quiet: true }); else if (btn.isConnected) btn.disabled = false; return; }
      whBusy = false; if (!alive()) return;
      if (!res || typeof res.secret !== 'string' || !res.secret) { toast('Não foi possível concluir. Tente de novo em instantes.', true); loadWh({ quiet: true }); return; }
      if (wh.webhook) { wh.webhook.secret_last4 = res.secret_last4 || wh.webhook.secret_last4; wh.webhook.secret_rotated_at = new Date().toISOString(); }
      drawWh();
      secretModal(res.secret, 'Novo segredo', 'Guarde agora o novo segredo: ele não será mostrado de novo. O anterior já não vale.');
      res = null;
    }

    async function testWh(btn) {
      if (whBusy) return; const msg = $('#cx-wh-test-msg'); whBusy = true; btn.disabled = true; btn.textContent = 'Enviando…'; msg.textContent = '';
      try {
        const res = await call('partner_webhook_test_send');
        whBusy = false; if (!alive() || !btn.isConnected) return;
        btn.disabled = false; btn.textContent = 'Enviar evento de teste';
        testId = res && res.event_id ? res.event_id : null;
        msg.textContent = 'Evento de teste na fila. A entrega leva até 1 minuto: use Atualizar para ver se o seu sistema respondeu.';
        loadEvs({ quiet: true });
      } catch (e) {
        whBusy = false; if (!alive() || !btn.isConnected) return;
        btn.disabled = false; btn.textContent = 'Enviar evento de teste'; msg.textContent = msgW(e); toast(msgW(e), true);
        if (codeOf(e) === 'not_found') loadWh({ quiet: true });
      }
    }

    function testResult(list) {
      const msg = $('#cx-wh-test-msg'); if (!msg || !testId) return;
      const ev = list.find((x) => x.id === testId); if (!ev) return;
      if (ev.status === 'delivered') msg.textContent = `Teste entregue${ev.last_http ? ` (HTTP ${ev.last_http})` : ''}. Seu sistema respondeu com sucesso.`;
      else if (ev.status === 'failed') msg.textContent = `Teste falhou${ev.last_http ? `: o receptor respondeu HTTP ${ev.last_http}` : ev.last_error ? `: ${fmtErr(ev.last_error)}` : ''}. Confira a URL e o receptor.`;
    }

    const evRow = (x) => {
      const [sl, st] = EVST[x.status] || [x.status || '—', ''];
      const res = x.last_http ? `HTTP ${x.last_http}` : x.last_error ? fmtErr(x.last_error) : x.status === 'delivered' ? 'Entregue' : '—';
      return `<li class="cx-key cx-evrow"><div class="cx-key-main"><div class="cx-key-h"><b class="cx-key-n">${esc(evLabel(x.type))}</b><span class="tag ${st}">${esc(sl)}</span>${x.id === testId ? '<span class="tag brand">Seu teste</span>' : ''}</div>
        <dl class="cx-meta"><div><dt>Criado em</dt><dd>${esc(stampT(x.created_at) || '—')}</dd></div><div><dt>Tentativas</dt><dd>${esc(String(x.attempts || 0))}</dd></div>
          <div><dt>Resultado</dt><dd>${esc(res)}</dd></div>${x.status === 'pending' && x.next_attempt_at ? `<div><dt>Próxima tentativa</dt><dd>${esc(stampT(x.next_attempt_at))}</dd></div>` : ''}</dl></div></li>`;
    };

    async function loadEvs(opts = {}) {
      const box = $('#cx-wh-evs'); if (!box) return;
      const btn = $('#cx-wh-ref');
      if (!opts.quiet) box.innerHTML = '<div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando os eventos…</div>';
      if (btn) btn.disabled = true;
      try {
        const d = await call('partner_webhook_events_list', { p_limit: 50 });
        if (!alive()) return;
        if (!Array.isArray(d)) throw new Error('unavailable');
        const b = $('#cx-wh-evs'); if (!b) return; if (btn && btn.isConnected) btn.disabled = false;
        b.innerHTML = d.length ? `<ul class="cx-keys" aria-labelledby="cx-wh-ev-t">${d.map(evRow).join('')}</ul>` : '<div class="empty" id="cx-wh-empty">Nenhum evento enviado ainda. Use “Enviar evento de teste” para conferir o receptor.</div>';
        testResult(d);
      } catch (e) {
        if (!alive()) return;
        const b = $('#cx-wh-evs'); if (!b) return; const r = $('#cx-wh-ref'); if (r) r.disabled = false;
        b.innerHTML = `<div class="error-box" role="alert" id="cx-wh-evs-err">${esc(codeOf(e) ? msgW(e) : 'Não foi possível carregar os eventos.')} Use Atualizar para tentar de novo.</div>`;
      }
    }

    /* O segredo fica só no campo da tela; ao fechar, o modal inteiro é apagado. Fechar (Esc, ✕, fundo) só depois de confirmar que guardou. */
    function secretModal(secret, title, warn) {
      const el = B.modal({ title, subtitle: 'Guarde agora: o segredo não será mostrado de novo.',
        body: `<div class="stack"><div class="note-box" role="alert">${esc(warn)} Se perder, gire o segredo para gerar outro.</div>
          <div class="field"><label for="cx-wsec">Segredo de assinatura</label><div class="cx-keybox"><input class="input cx-keyin" id="cx-wsec" readonly spellcheck="false" autocomplete="off" aria-describedby="cx-wsec-h"><button type="button" class="btn secondary" id="cx-wcopy">Copiar</button></div>
            <div class="help small muted" id="cx-wsec-h">Use para verificar o cabeçalho <code>Lottus-Signature</code>. Guarde em cofre de segredos, nunca no navegador do seu sistema.</div></div>
          <label class="cx-conf"><input type="checkbox" id="cx-wsaved"><span>Já copiei e guardei o segredo em lugar seguro.</span></label>
          <div class="small" id="cx-wmsg" role="status" aria-live="polite"></div></div>`,
        foot: '<button type="button" class="btn" id="cx-wclose" disabled aria-describedby="cx-wmsg">Fechar</button>' });
      el.setAttribute('aria-label', title);
      const inp = el.querySelector('#cx-wsec'); inp.value = secret;
      const closeBtn = el.querySelector('#cx-wclose'), saved = el.querySelector('#cx-wsaved'), msg = el.querySelector('#cx-wmsg');
      let confirmed = false;
      const finish = () => {
        confirmed = true; window.removeEventListener('keydown', onKey, true); document.removeEventListener('click', onClick, true);
        B.closeModal();
        const f = $('#cx-wh-rot') || $('#cx-wh-test') || $('#cx-wh-t'); if (f) { if (f.id === 'cx-wh-t') f.tabIndex = -1; f.focus(); }
        toast(title === 'Novo segredo' ? 'Segredo girado.' : 'Webhook salvo.'); live(title === 'Novo segredo' ? 'Segredo girado.' : 'Webhook salvo.');
      };
      const refuse = () => { msg.textContent = 'Confirme que guardou o segredo antes de fechar.'; saved.focus(); };
      const onKey = (e) => { if (!el.isConnected) { window.removeEventListener('keydown', onKey, true); return; } if (e.key === 'Escape' && !confirmed && !saved.checked) { e.stopImmediatePropagation(); e.preventDefault(); refuse(); } };
      const onClick = (e) => {
        if (!el.isConnected) { window.removeEventListener('keydown', onKey, true); document.removeEventListener('click', onClick, true); return; }
        if (saved.checked || e.target.id === 'cx-wclose') return;
        const t = e.target; if (t.closest && ((t.hasAttribute && t.hasAttribute('data-close') && t.classList.contains('modal-backdrop')) || t.closest('.modal-head [data-close]'))) { e.stopImmediatePropagation(); e.preventDefault(); refuse(); }
      };
      window.addEventListener('keydown', onKey, true); document.addEventListener('click', onClick, true);
      saved.onchange = () => { closeBtn.disabled = !saved.checked; msg.textContent = saved.checked ? 'Pode fechar.' : ''; };
      closeBtn.onclick = () => { if (saved.checked) finish(); else refuse(); };
      el.querySelector('#cx-wcopy').onclick = async (ev) => {
        const b = ev.currentTarget; const okc = await copyText(inp.value, inp);
        msg.textContent = okc ? 'Segredo copiado.' : 'Não deu para copiar sozinho. O segredo está selecionado: use Ctrl+C.';
        if (!okc) { inp.focus(); inp.select(); } else b.focus();
      };
      inp.addEventListener('focus', () => inp.select());
      el.querySelector('#cx-wcopy').focus();
    }

    shell();
    loadWh();
    await loadKeys();
  }

  B.conexoes = { pane };
})();
