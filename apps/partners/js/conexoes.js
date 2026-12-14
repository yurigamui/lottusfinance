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
  const CODES = Object.keys(OWN);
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
      <ul class="cx-soon"><li><b>Importação</b><span class="small muted">Receber operações de outro sistema no Partners.</span></li>
        <li><b>Webhooks de saída</b><span class="small muted">Avisar outro sistema quando algo mudar no fundo.</span></li></ul></section>`;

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
      host.innerHTML = `<div class="stack cx">${apiCard()}<section class="card stack" id="cx-keys" aria-labelledby="cx-keys-t" aria-live="polite"></section>${soonCard()}<div class="sr" id="cx-live" role="status" aria-live="polite"></div></div>`;
      $('#cx-copy-ex').onclick = async (ev) => {
        const b = ev.currentTarget;
        const ok = await copyText(curlText(base), $('#cx-ex'));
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

    shell();
    await loadKeys();
  }

  B.conexoes = { pane };
})();
