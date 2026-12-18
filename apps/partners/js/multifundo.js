/* Lottus Partners — vários fundos na mesma conta
   Seletor de fundo no topo (sempre visível), rota #/adicionar-fundo e proteção contra duas abas.
   O servidor é a autoridade: partner_my_funders (lista), partner_switch_funder (troca), partner_add_funder (novo fundo).
   Nada de fundo é guardado no navegador, além de um aviso de uma linha entre o recarregamento e a próxima tela. */
(function () {
  'use strict';
  const B = window.BO;
  const esc = B.esc;
  const FLASH = 'lottus.partners.flash';
  const SIGNAL = 'lottus.partners.funder-signal';
  const CHANNEL = 'lottus-partners-funder';
  const TAB = Math.random().toString(36).slice(2);
  const CONTACT = '[preencher]';   // canal de contato da Lottus (mesmo pendente do cadastro)

  const TEXT = {
    list: 'Seus fundos e securitizadoras',
    loading: 'Carregando seus fundos…',
    loadError: 'Não foi possível atualizar a lista.',
    addLabel: 'Adicionar fundo',
    limit: (max) => `Limite de ${max} fundos cadastrados por conta. Fale com a Lottus pelo canal ${CONTACT}.`,
    forbidden: 'Você não tem acesso a este fundo.',
    switched: 'Fundo enviado para análise da Lottus.',
    stale: (name) => `O fundo em uso foi trocado em outra aba. Esta aba ainda mostra ${name}. Atualize para continuar no fundo ativo.`,
    staleAction: 'O fundo em uso mudou em outra aba. Atualize esta página antes de continuar.',
  };

  let me = null, data = null, loadFailed = false, stale = false, checking = null, last = 0, bound = false, chan = null;
  const initial = (f) => esc(String((f && (f.trade_name || f.legal_name)) || 'P').trim()[0] || 'P').toUpperCase();
  const roleOf = (f) => (f.is_admin ? 'Administrador' : f.role || 'Representante');
  const maxOf = () => (data && Number(data.max)) || 5;

  /* ---------- cabeçalho: seletor sempre visível ---------- */
  function orgHtml(m) {
    me = m;
    const n = (data && data.funders ? data.funders : m.funders || []).length || 1;
    return `<div class="org-wrap"><button class="org org-btn" id="org-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="org-menu" aria-label="Fundo em uso: ${esc(m.funder.legal_name)}. Trocar de fundo ou adicionar fundo">
        <div class="org-mark">${initial(m.funder)}</div>
        <div><div class="org-name">${esc(m.funder.legal_name)} <span class="org-caret" aria-hidden="true">▾</span></div><div class="org-sub" id="crumb">Lottus Partners${n > 1 ? ` · ${n} fundos` : ''}</div></div></button>
      <div class="menu org-menu" id="org-menu" role="group" aria-label="${esc(TEXT.list)}" hidden>
        <div class="menu-head"><div class="menu-sub">${esc(TEXT.list)}</div></div>
        <div id="org-list"></div><div id="org-status" class="org-status" role="status"></div>
        <div id="org-foot" class="org-foot"></div></div></div>`;
  }

  const verif = (f) => (f.verification === 'approved' || f.routing === true ? '<span class="org-tag ok">Aprovado</span>' : f.verification === 'in_review' || f.routing === false ? '<span class="org-tag wait">Em análise</span>' : '');

  function paintList() {
    const list = document.getElementById('org-list'), foot = document.getElementById('org-foot'), st = document.getElementById('org-status');
    if (!list || !me) return;
    const funders = data && Array.isArray(data.funders) ? data.funders : (me.funders || []);
    list.innerHTML = funders.map((f) => {
      const inUse = f.id === me.funder.id;   // "em uso" = o que ESTA aba mostra; a outra aba é tratada pelo aviso
      return `<button class="menu-item org-item ${inUse ? 'on' : ''}" type="button" data-fund="${esc(f.id)}"${inUse ? ' aria-current="true"' : ''}>
        <span class="org-dot" aria-hidden="true">${initial(f)}</span>
        <span class="org-item-t"><span class="org-item-n">${esc(f.legal_name)}</span><small>${esc(roleOf(f))}${inUse ? ' · Em uso' : ''}</small></span>${verif(f)}</button>`;
    }).join('');
    const canAdd = !data || data.can_add !== false;
    foot.innerHTML = `<button class="menu-item org-add" id="org-add" type="button"${canAdd ? '' : ' disabled aria-disabled="true" aria-describedby="org-add-note"'}>
        <span class="org-dot plus" aria-hidden="true">+</span><span>${esc(TEXT.addLabel)}</span></button>
      ${canAdd ? '' : `<p class="org-note" id="org-add-note">${esc(TEXT.limit(maxOf()))}</p>`}`;
    st.innerHTML = loadFailed ? `${esc(TEXT.loadError)} <button class="link-btn inline" type="button" id="org-retry">Tentar de novo</button>` : (!data ? esc(TEXT.loading) : '');
    wireList();
  }

  function closeMenu(focusBtn) {
    const om = document.getElementById('org-menu'), ob = document.getElementById('org-btn');
    if (!om || om.hidden) return;
    om.hidden = true; ob.setAttribute('aria-expanded', 'false');
    if (focusBtn) ob.focus();
  }

  function wireList() {
    const om = document.getElementById('org-menu');
    om.querySelectorAll('[data-fund]').forEach((b) => (b.onclick = () => choose(b.dataset.fund)));
    const add = document.getElementById('org-add');
    if (add) add.onclick = () => { if (add.disabled) return; closeMenu(); location.hash = '#/adicionar-fundo'; };
    const retry = document.getElementById('org-retry');
    if (retry) retry.onclick = () => load(true);
  }

  async function choose(id) {
    const om = document.getElementById('org-menu');
    if (!id || id === me.funder.id) { closeMenu(true); return; }
    const items = om.querySelectorAll('button');
    items.forEach((b) => { b.disabled = true; });
    const st = document.getElementById('org-status'); st.textContent = 'Trocando de fundo…';
    try {
      await B.rpc('partner_switch_funder', { p_funder: id });
    } catch (e) {
      items.forEach((b) => { b.disabled = false; });
      const msg = /forbidden/.test(String((e && e.message) || '')) ? TEXT.forbidden : B.message(e);
      st.textContent = '';
      B.toast(msg, true);
      load(true);   // a lista pode estar velha (acesso retirado)
      return;
    }
    signal(id);
    reloadAt();
  }

  /** Recarrega o portal no painel, sem estado do fundo anterior (a página inteira recomeça) */
  function reloadAt() {
    try { history.replaceState(null, '', location.pathname + location.search + '#/painel'); } catch (_) { location.hash = '#/painel'; }
    location.reload();
  }

  /* ---------- lista no servidor ---------- */
  async function load(force) {
    if (checking && !force) return checking;
    checking = (async () => {
      try {
        const r = await B.rpc('partner_my_funders');
        if (!r || typeof r !== 'object' || !Array.isArray(r.funders)) throw new Error('invalid');
        data = r; loadFailed = false;
        paintList();
        if (r.active && me && me.funder && r.active !== me.funder.id) showStale();
        return true;
      } catch (e) { loadFailed = true; paintList(); return false; }
      finally { last = Date.now(); checking = null; }
    })();
    return checking;
  }

  /* ---------- duas abas ---------- */
  function showStale() {
    stale = true;
    if (document.getElementById('funder-stale')) return;
    const view = document.getElementById('view');
    if (!view || !me) return;
    const b = document.createElement('div');
    b.id = 'funder-stale'; b.className = 'routing-banner stale-banner'; b.setAttribute('role', 'alert');
    b.innerHTML = `<span>${esc(TEXT.stale(me.funder.legal_name))}</span><button type="button" class="btn sm" id="funder-stale-go">Atualizar</button>`;
    view.parentNode.insertBefore(b, view);
    b.querySelector('button').onclick = reloadAt;
  }
  function signal(funder) {
    try { if (chan) chan.postMessage({ tab: TAB, funder }); } catch (_) { /* sem BroadcastChannel */ }
    try { localStorage.setItem(SIGNAL, JSON.stringify({ tab: TAB, funder, t: Date.now() })); localStorage.removeItem(SIGNAL); } catch (_) { /* sem armazenamento: vale a rechecagem ao voltar o foco */ }
  }
  async function onSignal(msg) {
    if (!msg || msg.tab === TAB || !me || !document.getElementById('org-btn')) return;
    const ok = await load(true);
    if (!ok && msg.funder && msg.funder !== me.funder.id) showStale();   // não deu para conferir: confia no aviso
  }
  function recheck() {
    if (!me || !document.getElementById('org-btn') || document.hidden) return;
    if (Date.now() - last < 2000) return;
    load(false);
  }
  /** Antes de ação destrutiva (confirmAction): o fundo desta aba ainda é o ativo do usuário? */
  async function guard() {
    if (!me || !me.partner || !document.getElementById('org-btn')) return true;
    if (!stale) await load(true);   // falha de rede não bloqueia: o servidor continua sendo a autoridade
    if (stale) { B.toast(TEXT.staleAction, true); return false; }
    return true;
  }

  /* ---------- início ---------- */
  function init(m) {
    me = m; data = null; loadFailed = false; stale = false; last = 0;
    try { const t = sessionStorage.getItem(FLASH); if (t) { sessionStorage.removeItem(FLASH); B.toast(t); } } catch (_) { /* ok */ }
    const ob = document.getElementById('org-btn'), om = document.getElementById('org-menu');
    if (!ob || !om) return;
    paintList();
    ob.onclick = (e) => {
      e.stopPropagation();
      om.hidden = !om.hidden; ob.setAttribute('aria-expanded', String(!om.hidden));
      if (!om.hidden) load(true);
    };
    ob.onkeydown = (e) => { if (e.key === 'Escape') { closeMenu(true); return; } if (e.key === 'ArrowDown') { e.preventDefault(); if (om.hidden) ob.click(); const f = om.querySelector('button:not([disabled])'); if (f) f.focus(); } };
    om.onkeydown = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeMenu(true); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const its = [...om.querySelectorAll('button:not([disabled])')], i = its.indexOf(document.activeElement);
      if (!its.length) return;
      e.preventDefault(); its[(i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length].focus();
    };
    if (!bound) {
      bound = true;
      document.addEventListener('click', (e) => { const o = document.getElementById('org-menu'); if (o && !o.hidden && !o.contains(e.target)) closeMenu(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
      window.addEventListener('focus', recheck);
      window.addEventListener('storage', (e) => { if (e.key === SIGNAL && e.newValue) { try { onSignal(JSON.parse(e.newValue)); } catch (_) { /* ignora */ } } });
      try { chan = new BroadcastChannel(CHANNEL); chan.onmessage = (e) => onSignal(e.data); } catch (_) { chan = null; }
    }
    load(true);
  }

  /* ---------- rota #/adicionar-fundo ---------- */
  B.views['adicionar-fundo'] = async (el, _p, m) => {
    const back = '<a class="btn secondary" href="#/painel">Voltar ao painel</a>';
    const fail = (text) => {
      el.innerHTML = `<div class="card su-add-card"><h1 class="u-m0">Adicionar fundo</h1><div class="error-box u-mt12" role="alert">${esc(text)}</div>
        <div class="u-mt12 su-add-actions"><button class="btn" type="button" id="add-retry">Tentar de novo</button>${back}</div></div>`;
      el.querySelector('#add-retry').onclick = () => B.views['adicionar-fundo'](el, _p, m).catch(() => {});
      const h = el.querySelector('h1'); h.setAttribute('tabindex', '-1'); h.focus();
    };
    let list, st;
    try { [list, st] = await Promise.all([B.rpc('partner_my_funders'), B.rpc('partner_signup_state')]); }
    catch (e) { fail(/Failed to fetch|NetworkError|Load failed/i.test(String((e && e.message) || '')) ? 'Sem conexão com o servidor.' : 'Não foi possível abrir agora. Tente de novo em instantes.'); return; }
    if (!list || !st || typeof st !== 'object') { fail('Não foi possível abrir agora. Tente de novo em instantes.'); return; }
    if (list.can_add === false) {
      el.innerHTML = `<div class="card su-add-card"><h1 class="u-m0" id="add-h">Adicionar fundo</h1>
        <p class="u-mt12" role="status">${esc(TEXT.limit(Number(list.max) || 5))}</p><div class="u-mt12 su-add-actions">${back}</div></div>`;
      const h = el.querySelector('#add-h'); h.setAttribute('tabindex', '-1'); h.focus();
      return;
    }
    B.signup.renderCompany(st, {
      mode: 'add', container: el, name: m.name || st.name || '',
      onCancel: () => { location.hash = '#/painel'; },
      onDone: async (res) => {
        const id = res && res.funder_id;
        try { sessionStorage.setItem(FLASH, TEXT.switched); } catch (_) { /* sem armazenamento: só não mostra o aviso */ }
        if (id) { try { await B.rpc('partner_switch_funder', { p_funder: id }); } catch (_) { /* a criação já grava o fundo em uso */ } }
        signal(id || null);
        reloadAt();
      },
    });
  };

  B.guardFunder = guard;
  B.multifundo = { orgHtml, init, TEXT };
})();
