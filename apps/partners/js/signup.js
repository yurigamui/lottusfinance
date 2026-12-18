/* Lottus Partners — cadastro aberto de fundos e securitizadoras
   4A conta (criar, confira seu e-mail) · 4B dados do fundo · 4C entrada (roteamento, acesso inativo).
   O servidor é a autoridade: aqui só se valida para orientar a pessoa. Nada é guardado no navegador (nem CPF, nem e-mail). */
(function () {
  'use strict';
  const B = window.BO;
  const esc = B.esc;

  /* ---------- pendências de conteúdo (nada inventado) ---------- */
  const CONTACT = '[preencher]';        // canal de contato da Lottus
  const BUSINESS_URL = '';              // endereço do Lottus Business: [preencher]; vazio = mostra aviso em vez de link
  const TERMS_TEXT = '[preencher]';     // Termos de Uso e Política de Privacidade (texto jurídico, vem do jurídico)

  /* ---------- chaves de `p` em partner_signup (um só lugar; confirmar com o corpo da função em produção) ---------- */
  const K = {
    kind: 'kind', legal_name: 'legal_name', trade_name: 'trade_name', cnpj: 'cnpj', email: 'email', phone: 'phone', address: 'address',
    administrator_name: 'administrator_name', administrator_cnpj: 'administrator_cnpj', manager_name: 'manager_name', custodian_name: 'custodian_name',
    pl_declared: 'pl_declared',
    rep_name: 'rep_name', rep_cpf: 'rep_cpf', rep_phone: 'rep_phone', rep_role: 'rep_role',
    terms: 'terms',
  };

  const TEXT = {
    unknown: 'Não foi possível concluir agora. Tente de novo em instantes.',
    network: 'Sem conexão com o servidor.',
    rate: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
    weakPassword: 'Use pelo menos 10 caracteres, com letras e números.',
    sessionExpired: 'Sua sessão expirou. Entre de novo.',
    linkExpired: 'Este link expirou ou já foi usado. Entre com seu e-mail e senha; se o e-mail ainda não foi confirmado, pediremos outro.',
    inReview: 'Cadastro em análise pela Lottus. Você já pode configurar o fundo; as operações só chegam depois da aprovação.',
    emailNotConfirmed: 'Confirme o e-mail da conta para continuar.',
    invalid: 'Confira os dados informados e tente de novo.',
    cnpjInvalid: 'CNPJ inválido. Confira os 14 caracteres.',
    cpfInvalid: 'CPF inválido. Confira os 11 dígitos.',
    termsRequired: 'Aceite os Termos de Uso e a Política de Privacidade para continuar.',
    funderExists: 'Não foi possível cadastrar com este CNPJ. Se o fundo já usa o Lottus Partners, peça um convite ao administrador do fundo. Em caso de dúvida, fale com a Lottus.',
    signupLimit: `Esta conta já atingiu o limite de cadastros. Fale com a Lottus pelo canal ${CONTACT}.`,
    rateLimited: 'Muitos cadastros em pouco tempo. Tente de novo mais tarde.',
    addForbidden: 'Seu acesso não permite adicionar um fundo agora. Atualize a página ou fale com a Lottus.',
    wrongSurface: 'Este endereço é dos fundos parceiros. A equipe Lottus entra em admin.lottusfinance.com.br.',
    inactive: 'Seu acesso a este fundo não está ativo. Fale com o administrador do fundo ou com a Lottus.',
  };

  /* ---------- validadores (puros; o servidor decide de verdade) ---------- */
  const alnum = (v) => String(v == null ? '' : v).replace(/[^0-9a-zA-Z]/g, '').toUpperCase();
  const digitsOf = (v) => String(v == null ? '' : v).replace(/\D/g, '');
  const W1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const W2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const dv11 = (chars, w) => { let s = 0; for (let i = 0; i < w.length; i++) s += (chars.charCodeAt(i) - 48) * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const validate = {
    /** CPF: 11 dígitos, 2 dígitos verificadores, sem repetidos */
    cpf(v) {
      const d = digitsOf(v);
      if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
      for (const n of [9, 10]) {
        let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
        if (((s * 10) % 11) % 10 !== Number(d[n])) return false;
      }
      return true;
    },
    /** CNPJ numérico ou alfanumérico (12 primeiras posições 0-9 e A-Z, valor = código - 48; 2 últimos dígitos) */
    cnpj(v) {
      const c = alnum(v);
      if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
      const d1 = dv11(c, W1);
      const d2 = dv11(c.slice(0, 12) + d1, W2);
      return c.slice(12) === `${d1}${d2}`;
    },
    /** calcula os 2 dígitos verificadores de uma base de 12 caracteres (usado nos testes) */
    cnpjDv(base12) { const b = alnum(base12).slice(0, 12); const d1 = dv11(b, W1); return `${d1}${dv11(b + d1, W2)}`; },
  };
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const passwordOk = (a) => a.length >= 10 && /[a-zA-Z]/.test(a) && /\d/.test(a);
  B.validate = validate;

  /* ---------- classificação de erros ---------- */
  function classify(e) {
    const raw = String((e && (e.message || e.error_description || e.msg)) || e || '');
    if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) return 'network';
    for (const k of ['funder_exists', 'signup_limit', 'wrong_surface_partners', 'email_not_confirmed', 'cnpj_invalid', 'cpf_invalid', 'terms_required', 'rate_limited', 'add_failed', 'forbidden']) if (raw.includes(k)) return k;
    if (/unauthorized|not_authenticated|JWT|session_not_found|not authenticated/i.test(raw)) return 'unauthorized';
    if (/(^|[^a-z_])invalid($|[^a-z_])/.test(raw)) return 'invalid';
    return 'unknown';
  }
  const authKind = (e) => {
    const raw = String((e && e.message) || ''), code = (e && e.code) || '', st = e && e.status;
    if (st === 429 || /rate_limit/.test(code) || /rate limit|too many|security purposes/i.test(raw)) return 'rate';
    if (code === 'weak_password' || /password/i.test(raw) && !/already/i.test(raw)) return 'weak';
    if (code === 'user_already_exists' || /already (been )?registered|already exists/i.test(raw)) return 'exists';
    if (st === 0 || /Failed to fetch|NetworkError|Load failed|fetch/i.test(raw)) return 'network';
    return 'unknown';
  };

  /* ---------- peças de tela ---------- */
  const A = () => B.auth;
  const ico = (n) => A().icon(n);
  const errSlot = (id) => `<div class="ferr" id="${id}-err" hidden></div>`;
  const describe = (el) => [el.dataset.help, `${el.id}-err`].filter(Boolean).join(' ');
  function setErr(el, msg) {
    const slot = document.getElementById(`${el.id}-err`);
    if (!slot) return;
    slot.hidden = !msg; slot.textContent = msg || '';
    if (msg) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', describe(el)); }
    else { el.removeAttribute('aria-invalid'); if (el.dataset.help) el.setAttribute('aria-describedby', el.dataset.help); else el.removeAttribute('aria-describedby'); }
  }
  const summaryBox = (slot, text, kind) => { slot.innerHTML = text ? `<div class="${kind === 'info' ? 'note-box' : 'error-box'}" role="alert">${esc(text)}</div>` : ''; };
  function spinnerShell(title) {
    A().app.innerHTML = A().shell(`<div class="auth-card"><div class="auth-head"><span class="auth-badge">${ico('lock')}</span>
      <h1 class="auth-title">${esc(title)}</h1><p class="muted">Só um instante.</p></div><div class="spinner" role="status" aria-label="Carregando"></div></div>`);
  }
  const focusTitle = () => { const h = document.querySelector('.auth-title'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } };
  function businessDialog() {
    const el = B.modal({ title: 'Sou cedente', body: `<p class="u-m0">Cedentes usam o Lottus Business, e não o Lottus Partners. Endereço de acesso: ${BUSINESS_URL ? esc(BUSINESS_URL) : '[preencher]'}.</p>`, foot: '<button class="btn" type="button" data-act="ok">Entendi</button>' });
    el.querySelector('[data-act=ok]').onclick = () => B.closeModal();
  }
  const businessLink = () => (BUSINESS_URL
    ? `<a class="link-btn" href="${esc(B.safeUrl(BUSINESS_URL))}" rel="noopener noreferrer">Sou cedente (Lottus Business)</a>`
    : '<button class="link-btn" type="button" id="biz">Sou cedente (Lottus Business)</button>');
  const wireBusiness = (root) => { const b = root.querySelector('#biz'); if (b) b.onclick = businessDialog; };
  const goLogin = () => { A().renderLogin(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); };

  /* ================================================================ 4A · A1 Criar conta */
  function renderCreate() {
    const a = A();
    a.app.innerHTML = a.shell(`
      <form class="auth-card" id="signup-a1" novalidate>
        <div class="auth-head"><h1 class="auth-title">Criar conta</h1></div>
        <div class="field"><label for="su-email">E-mail</label>
          <div class="input-ico">${ico('mail')}<input id="su-email" class="input" type="email" autocomplete="email" placeholder="voce@seufundo.com.br" required /></div>${errSlot('su-email')}</div>
        <div class="field"><label for="su-pw">Senha</label>
          <div class="input-ico">${ico('lock')}<input id="su-pw" class="input" type="password" autocomplete="new-password" minlength="10" data-help="su-pw-help" required />
            <button class="pw-toggle" type="button" id="su-toggle" aria-label="Mostrar senha" aria-pressed="false">${ico('eye')}</button></div>
          <div class="help" id="su-pw-help">Pelo menos 10 caracteres, com letras e números.</div>${errSlot('su-pw')}</div>
        <div class="field"><label for="su-pw2">Repita a senha</label>
          <div class="input-ico">${ico('lock')}<input id="su-pw2" class="input" type="password" autocomplete="new-password" required /></div>${errSlot('su-pw2')}</div>
        <div class="error-slot"></div>
        <button class="btn block lg" type="submit">Criar conta ${ico('arrow')}</button>
        <button class="link-btn" type="button" id="su-have">Já tenho conta</button>
        ${businessLink()}
      </form>`);
    const f = document.getElementById('signup-a1');
    const slot = f.querySelector('.error-slot');
    f.querySelectorAll('[data-help]').forEach((el) => el.setAttribute('aria-describedby', el.dataset.help));
    wireBusiness(f);
    f['su-email'].focus();
    f.querySelector('#su-have').onclick = goLogin;
    const tg = f.querySelector('#su-toggle');
    tg.onclick = () => {
      const show = f['su-pw'].type === 'password';
      f['su-pw'].type = show ? 'text' : 'password'; f['su-pw2'].type = show ? 'text' : 'password';
      tg.setAttribute('aria-pressed', String(show)); tg.setAttribute('aria-label', show ? 'Esconder senha' : 'Mostrar senha');
    };
    const checks = {
      'su-email': () => (EMAIL_RE.test(f['su-email'].value.trim()) ? '' : 'E-mail inválido.'),
      'su-pw': () => (passwordOk(f['su-pw'].value) ? '' : TEXT.weakPassword),
      'su-pw2': () => (f['su-pw2'].value && f['su-pw2'].value === f['su-pw'].value ? '' : 'As duas senhas não são iguais.'),
    };
    Object.keys(checks).forEach((id) => {
      const el = f[id];
      el.addEventListener('blur', () => { if (el.value) setErr(el, checks[id]()); });
      el.addEventListener('input', () => { if (el.getAttribute('aria-invalid') && !checks[id]()) setErr(el, ''); });
    });
    let busy = false;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      if (busy) return;
      summaryBox(slot, '');
      let first = null;
      Object.keys(checks).forEach((id) => { const m = checks[id](); setErr(f[id], m); if (m && !first) first = f[id]; });
      if (first) { summaryBox(slot, 'Confira os campos destacados.'); first.focus(); return; }
      busy = true;
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.classList.add('loading');
      const email = f['su-email'].value.trim();
      let res;
      try { res = await B.sb.auth.signUp({ email, password: f['su-pw'].value, options: { emailRedirectTo: a.redirectUrl() } }); }
      catch (e) { res = { error: e }; }
      if (res.error) {
        const k = authKind(res.error);
        if (k !== 'exists') {
          busy = false; btn.disabled = false; btn.classList.remove('loading');
          if (k === 'weak') { setErr(f['su-pw'], TEXT.weakPassword); f['su-pw'].focus(); return; }
          summaryBox(slot, k === 'rate' ? TEXT.rate : k === 'network' ? TEXT.network : TEXT.unknown);
          return;
        }
      }
      if (res.data && res.data.session) { a.afterPassword(); return; }   // confirmação desligada no Auth: segue pelo roteamento
      renderCheckEmail(email);   // e-mail novo, já existente ou ofuscado: mesma tela, mesmo texto
    };
  }

  /* ================================================================ 4A · A2 Confira seu e-mail */
  function renderCheckEmail(email) {
    const a = A();
    a.app.innerHTML = a.shell(`
      <div class="auth-card" id="signup-a2">
        <div class="auth-head"><span class="auth-badge">${ico('mail')}</span><h1 class="auth-title">Confira seu e-mail</h1>
          <p class="muted">Se <b class="su-email">${esc(email)}</b> puder criar uma conta, enviamos um link para confirmar. Confira também o spam. Se já tiver conta, entre ou use Esqueci minha senha.</p></div>
        <div class="error-slot"></div>
        <button class="btn secondary block lg" type="button" id="su-resend" disabled>Reenviar e-mail <span id="su-count" aria-hidden="true"></span></button>
        <p class="sr-only" id="su-status" role="status"></p>
        <button class="btn block lg" type="button" id="su-back">Voltar para entrar</button>
        <button class="link-btn" type="button" id="su-other">Usar outro e-mail</button>
      </div>`);
    const root = document.getElementById('signup-a2');
    const btn = root.querySelector('#su-resend'), cnt = root.querySelector('#su-count'), status = root.querySelector('#su-status'), slot = root.querySelector('.error-slot');
    root.querySelector('#su-back').onclick = (() => A().signOut());
    root.querySelector('#su-other').onclick = () => { if (location.hash === '#/criar-conta') renderCreate(); else location.hash = '#/criar-conta'; };
    let timer = null;
    const start = () => {
      let left = 60;
      btn.disabled = true; cnt.textContent = `(${left} s)`;
      status.textContent = 'Você poderá reenviar o e-mail em 60 segundos.';
      clearInterval(timer);
      timer = setInterval(() => {
        if (!btn.isConnected) { clearInterval(timer); return; }
        left -= 1;
        if (left <= 0) { clearInterval(timer); btn.disabled = false; cnt.textContent = ''; status.textContent = 'Você já pode reenviar o e-mail.'; }
        else cnt.textContent = `(${left} s)`;
      }, 1000);
    };
    start();
    let busy = false;
    btn.onclick = async () => {
      if (busy || btn.disabled) return;
      busy = true; btn.disabled = true; summaryBox(slot, '');
      let res;
      try { res = await B.sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: a.redirectUrl() } }); }
      catch (e) { res = { error: e }; }
      busy = false;
      const k = res.error ? authKind(res.error) : '';
      if (k === 'rate' || k === 'network') { summaryBox(slot, k === 'rate' ? TEXT.rate : TEXT.network); btn.disabled = false; return; }
      B.toast('Se for possível, enviamos outro e-mail.');   // igual para qualquer e-mail: sem pista de que a conta existe
      start();
    };
    focusTitle();
  }

  /* ================================================================ 4C · roteamento sem acesso ao painel */
  function renderOpening() { spinnerShell('Abrindo seu acesso…'); }

  async function route() {
    const a = A();
    spinnerShell('Abrindo seu acesso…');
    let st;
    try { st = await B.rpc('partner_signup_state'); }
    catch (e) {
      if (classify(e) === 'unauthorized') { await a.signOut(TEXT.sessionExpired); return; }
      renderRetry(); return;
    }
    if (!st || typeof st !== 'object') { renderRetry(); return; }
    if (st.staff) { await a.signOut(TEXT.wrongSurface); return; }                  // equipe Lottus nunca vê o cadastro
    if (st.email_confirmed === false) { renderCheckEmail(st.email || ''); return; }
    if (st.has_funder) { renderInactive(); return; }
    renderCompany(st);
  }

  function renderRetry() {
    const a = A();
    a.app.innerHTML = a.shell(`<div class="auth-card"><div class="auth-head"><span class="auth-badge">${ico('lock')}</span><h1 class="auth-title">Não foi possível abrir agora</h1>
      <p class="muted">${esc(TEXT.unknown)}</p></div>
      <button class="btn block lg" type="button" id="su-retry">Tentar de novo</button>
      <button class="btn secondary block lg" type="button" id="su-out">Sair</button></div>`);
    document.getElementById('su-retry').onclick = () => a.afterPassword();
    document.getElementById('su-out').onclick = () => a.signOut();
    focusTitle();
  }

  function renderInactive() {
    const a = A();
    a.app.innerHTML = a.shell(`<div class="auth-card"><div class="auth-head"><span class="auth-badge">${ico('lock')}</span><h1 class="auth-title">Acesso não está ativo</h1>
      <p class="muted">${esc(TEXT.inactive)}</p></div>
      <button class="btn block lg" type="button" id="su-out">Sair</button></div>`);
    document.getElementById('su-out').onclick = () => a.signOut();
    focusTitle();
  }

  /* ================================================================ 4B · B1 Cadastre seu fundo */
  const num = (v) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v));
  /** Cartão do plano: só com o que o servidor devolve. Qualquer formato desconhecido esconde o cartão. */
  function planCard(st) {
    const tiers = Array.isArray(st.tiers) ? st.tiers : [];
    if (!tiers.length) return '';
    const rows = [];
    for (const t of tiers) {
      if (!t || typeof t !== 'object') return '';
      const upto = num(t.up_to), monthly = num(t.monthly), rate = num(t.rate_aa), min = num(t.min);
      if (monthly !== null) rows.push(`<li>Até ${esc(B.brl(upto))} de patrimônio: <b>${esc(B.brl(monthly))}</b> por mês</li>`);
      else if (rate !== null) rows.push(`<li>Acima da faixa anterior: <b>${esc(String(Math.round(rate * 1000000) / 10000).replace('.', ','))}% ao ano</b> sobre o patrimônio${min !== null ? `, mínimo de ${esc(B.brl(min))} por mês` : ''}</li>`);
      else return '';
    }
    const free = num(st.free_pl_limit), grace = num(st.grace_days);
    return `<section class="su-plan" aria-labelledby="su-plan-h"><h2 id="su-plan-h">Plano</h2><ul>
      ${free !== null && free > 0 ? `<li>Até ${esc(B.brl(free))} de patrimônio: <b>sem cobrança</b></li>` : ''}${rows.join('')}
      ${grace !== null && grace > 0 ? `<li>Carência de ${esc(String(grace))} dias</li>` : ''}</ul></section>`;
  }

  const fld = ({ id, label, req = true, type = 'text', mask = '', attrs = '', help = '', value = '', full = false, pre = '' }) => {
    let input = `<input id="${id}" name="${id}" class="input" type="${type}"${mask ? ` data-mask="${mask}"` : ''}${help ? ` data-help="${id}-help"` : ''} ${attrs} value="${esc(value)}">`;
    if (pre) input = B.affix(input, { pre });
    return `<div class="field${full ? ' full' : ''}" data-for="${id}"><label for="${id}">${esc(label)}${req ? '' : ' <span class="opt">(opcional)</span>'}</label>${input}${help ? `<div class="help" id="${id}-help">${help}</div>` : ''}${errSlot(id)}</div>`;
  };

  /** Formulário do fundo. Sem `opts`: cadastro inicial (tela cheia, partner_signup).
   *  opts = { mode: 'add', container, name, onDone(res), onCancel() }: dentro do portal, para um fundo ADICIONAL (partner_add_funder).
   *  Campos, máscaras e validações são os mesmos nos dois modos. */
  function renderCompany(st, opts) {
    const a = A();
    const add = !!(opts && opts.mode === 'add');
    const MSG = {
      legal: 'Informe a razão social (mínimo 3 caracteres).', email: 'E-mail inválido.', phone: 'Informe o telefone com DDD.',
      addr: 'Informe o endereço completo (mínimo 10 caracteres).', rep: 'Informe o nome completo (mínimo 5 caracteres).',
      fidc: 'Informe o administrador, o CNPJ do administrador e o gestor.', kind: 'Escolha o tipo de cadastro.', value: 'Valor inválido.',
    };
    const formHtml = `
      <form class="auth-card wide" id="signup-b1" novalidate>
        <div class="auth-head"><h1 class="auth-title">${add ? 'Adicionar fundo' : 'Cadastre seu fundo'}</h1>
          ${add ? '<p class="muted">Cadastre outro fundo ou securitizadora na sua conta. Seus outros fundos não mudam.</p>'
            : `<p class="muted">Conta: <b class="su-email">${esc(st.email || '')}</b> · <button class="link-btn inline" type="button" id="su-out">Sair</button></p>`}</div>
        ${add ? '' : planCard(st)}
        <fieldset class="su-group" id="c-kind-set" aria-describedby="c-kind-err"><legend>Tipo de cadastro</legend>
          <label class="su-opt"><input type="radio" name="kind" value="fidc"> <span>Fundo (FIDC)</span></label>
          <label class="su-opt"><input type="radio" name="kind" value="securitizadora"> <span>Securitizadora</span></label>
          ${errSlot('c-kind')}</fieldset>
        <div class="fgrid">
          ${fld({ id: 'c-legal', label: 'Razão social', attrs: 'autocomplete="organization" maxlength="200"', full: true })}
          ${fld({ id: 'c-trade', label: 'Nome fantasia', req: false, attrs: 'autocomplete="off" maxlength="200"' })}
          ${fld({ id: 'c-cnpj', label: 'CNPJ', mask: 'cnpj', attrs: 'autocomplete="off" placeholder="00.000.000/0000-00"' })}
          ${fld({ id: 'c-email', label: 'E-mail do fundo', type: 'email', attrs: 'autocomplete="email" maxlength="200"' })}
          ${fld({ id: 'c-phone', label: 'Telefone', type: 'tel', mask: 'phone', attrs: 'autocomplete="tel-national" placeholder="(00) 00000-0000"' })}
          ${fld({ id: 'c-addr', label: 'Endereço da sede', attrs: 'autocomplete="street-address" maxlength="300"', full: true, help: 'Rua, número, sala, bairro, cidade, UF e CEP.' })}
        </div>
        <div class="fgrid" id="c-fidc" hidden>
          ${fld({ id: 'c-adm', label: 'Administrador', attrs: 'autocomplete="off" maxlength="200"' })}
          ${fld({ id: 'c-admcnpj', label: 'CNPJ do administrador', mask: 'cnpj', attrs: 'autocomplete="off" placeholder="00.000.000/0000-00"' })}
          ${fld({ id: 'c-mgr', label: 'Gestor', attrs: 'autocomplete="off" maxlength="200"' })}
          ${fld({ id: 'c-cust', label: 'Custodiante', req: false, attrs: 'autocomplete="off" maxlength="200"' })}
        </div>
        <div class="fgrid">
          ${fld({ id: 'c-pl', label: 'Patrimônio líquido declarado', req: false, mask: 'money', pre: 'R$', attrs: 'autocomplete="off" placeholder="0,00"' })}
        </div>
        <h2 class="su-sec">Representante do fundo</h2>
        <div class="fgrid">
          ${fld({ id: 'c-rep', label: 'Nome completo', attrs: 'autocomplete="name" maxlength="200"', value: (add ? opts.name : st.name) || '' })}
          ${fld({ id: 'c-cpf', label: 'CPF', mask: 'cpf', attrs: 'autocomplete="off" placeholder="000.000.000-00"' })}
          ${fld({ id: 'c-rphone', label: 'Telefone', type: 'tel', mask: 'phone', attrs: 'autocomplete="tel-national" placeholder="(00) 00000-0000"' })}
          ${fld({ id: 'c-role', label: 'Cargo', req: false, attrs: 'autocomplete="organization-title" maxlength="120"' })}
        </div>
        <div class="su-terms">
          <label class="su-opt"><input type="checkbox" id="c-terms" data-help="c-terms-help"> <span>Li e aceito os Termos de Uso e a Política de Privacidade</span></label>
          <div class="help" id="c-terms-help">Versão ${esc(st.terms_version || '[preencher]')} · <button class="link-btn inline" type="button" id="c-readterms">Ler os termos</button></div>
          ${errSlot('c-terms')}
        </div>
        <p class="note-box">Depois do cadastro, a Lottus analisa o fundo antes de enviar operações.</p>
        <div class="error-slot"></div>
        <button class="btn block lg" type="submit">${add ? 'Enviar fundo para análise' : 'Enviar cadastro'} ${ico('arrow')}</button>
        ${add ? '<button class="btn secondary block lg" type="button" id="su-cancel">Cancelar</button>' : ''}
      </form>`;
    if (add) opts.container.innerHTML = `<div class="su-add">${formHtml}</div>`;
    else a.app.innerHTML = a.shell(formHtml);
    const f = document.getElementById('signup-b1');
    B.mask.attach(f);
    f.querySelectorAll('[data-help]').forEach((el) => el.setAttribute('aria-describedby', el.dataset.help));
    const slot = f.querySelector('.error-slot');
    if (add) f.querySelector('#su-cancel').onclick = () => opts.onCancel();
    else f.querySelector('#su-out').onclick = () => a.signOut();
    f.querySelector('#c-readterms').onclick = () => {
      const el = B.modal({ title: 'Termos de Uso e Política de Privacidade', subtitle: `Versão ${esc(st.terms_version || '[preencher]')}`, body: `<p class="u-m0">${esc(TERMS_TEXT)}</p>`, foot: '<button class="btn" type="button" data-act="ok">Fechar</button>' });
      el.querySelector('[data-act=ok]').onclick = () => B.closeModal();
    };
    const kindSet = f.querySelector('#c-kind-set');
    const kindOf = () => { const r = f.querySelector('input[name=kind]:checked'); return r ? r.value : ''; };
    const setKindErr = (m) => { const s = document.getElementById('c-kind-err'); s.hidden = !m; s.textContent = m || ''; if (m) kindSet.setAttribute('aria-invalid', 'true'); else kindSet.removeAttribute('aria-invalid'); };
    f.querySelectorAll('input[name=kind]').forEach((r) => r.addEventListener('change', () => { f.querySelector('#c-fidc').hidden = kindOf() !== 'fidc'; setKindErr(''); }));
    const v = (id) => f[id].value.trim();
    const txt = (id, min, m) => () => (v(id).length >= min ? '' : m);
    const fidcOnly = (fn) => () => (kindOf() === 'fidc' ? fn() : '');
    const checks = {
      'c-legal': txt('c-legal', 3, MSG.legal),
      'c-cnpj': () => (validate.cnpj(f['c-cnpj'].value) ? '' : TEXT.cnpjInvalid),
      'c-email': () => (EMAIL_RE.test(v('c-email')) ? '' : MSG.email),
      'c-phone': () => (digitsOf(f['c-phone'].value).length >= 10 ? '' : MSG.phone),
      'c-addr': txt('c-addr', 10, MSG.addr),
      'c-adm': fidcOnly(() => (v('c-adm') ? '' : MSG.fidc)),
      'c-admcnpj': fidcOnly(() => (!f['c-admcnpj'].value.trim() ? MSG.fidc : validate.cnpj(f['c-admcnpj'].value) ? '' : TEXT.cnpjInvalid)),
      'c-mgr': fidcOnly(() => (v('c-mgr') ? '' : MSG.fidc)),
      'c-pl': () => { if (!v('c-pl')) return ''; const n = B.mask.parse(f['c-pl'].value); return isFinite(n) && n >= 0 ? '' : MSG.value; },
      'c-rep': txt('c-rep', 5, MSG.rep),
      'c-cpf': () => (validate.cpf(f['c-cpf'].value) ? '' : TEXT.cpfInvalid),
      'c-rphone': () => (digitsOf(f['c-rphone'].value).length >= 10 ? '' : MSG.phone),
    };
    Object.keys(checks).forEach((id) => {
      const el = f[id];
      el.addEventListener('blur', () => { if (el.value.trim() || el.dataset.touched) setErr(el, checks[id]()); el.dataset.touched = '1'; });
      el.addEventListener('input', () => { if (el.getAttribute('aria-invalid') && !checks[id]()) setErr(el, ''); });
    });
    f['c-terms'].addEventListener('change', () => { if (f['c-terms'].checked) { const s = document.getElementById('c-terms-err'); s.hidden = true; f['c-terms'].removeAttribute('aria-invalid'); } });
    const termsErr = (m) => { const s = document.getElementById('c-terms-err'); s.hidden = !m; s.textContent = m || ''; if (m) f['c-terms'].setAttribute('aria-invalid', 'true'); else f['c-terms'].removeAttribute('aria-invalid'); };

    /** Só as chaves do tipo escolhido; opcionais vazios ficam de fora; CPF e telefones só dígitos; CNPJ com 14 caracteres maiúsculos */
    function payload() {
      const kind = kindOf();
      const p = {
        [K.kind]: kind, [K.legal_name]: v('c-legal'), [K.cnpj]: alnum(f['c-cnpj'].value), [K.email]: v('c-email').toLowerCase(),
        [K.phone]: digitsOf(f['c-phone'].value), [K.address]: v('c-addr'),
        [K.rep_name]: v('c-rep'), [K.rep_cpf]: digitsOf(f['c-cpf'].value), [K.rep_phone]: digitsOf(f['c-rphone'].value),
        [K.terms]: true,
      };
      if (v('c-trade')) p[K.trade_name] = v('c-trade');
      if (v('c-role')) p[K.rep_role] = v('c-role');
      if (v('c-pl')) p[K.pl_declared] = B.mask.parse(f['c-pl'].value);
      if (kind === 'fidc') {
        p[K.administrator_name] = v('c-adm'); p[K.administrator_cnpj] = alnum(f['c-admcnpj'].value); p[K.manager_name] = v('c-mgr');
        if (v('c-cust')) p[K.custodian_name] = v('c-cust');
      }
      return p;
    }

    const fieldOrder = ['c-legal', 'c-trade', 'c-cnpj', 'c-email', 'c-phone', 'c-addr', 'c-adm', 'c-admcnpj', 'c-mgr', 'c-cust', 'c-pl', 'c-rep', 'c-cpf', 'c-rphone', 'c-role'];
    let busy = false;
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      if (busy) return;
      summaryBox(slot, '');
      let first = null;
      const mark = (el, m) => { if (m && !first) first = el; };
      if (!kindOf()) { setKindErr(MSG.kind); mark(f.querySelector('input[name=kind]'), MSG.kind); }
      fieldOrder.forEach((id) => { if (!checks[id]) return; const m = checks[id](); setErr(f[id], m); mark(f[id], m); });
      if (!f['c-terms'].checked) { termsErr(TEXT.termsRequired); mark(f['c-terms'], 1); }
      if (first) { summaryBox(slot, 'Confira os campos destacados.'); first.focus(); return; }
      busy = true;
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.classList.add('loading');
      const release = () => { busy = false; btn.disabled = false; btn.classList.remove('loading'); };
      const enterIfCreated = async () => { try { await B.rpc('partner_me'); return true; } catch (e) { return false; } };
      let res = null;
      try {
        res = add ? await B.rpc('partner_add_funder', { p: payload() }) : await B.rpc('partner_signup', { p: payload() });
      } catch (e) {
        const k = classify(e);
        // Resposta perdida ou fundo já criado por este envio: se o painel já abre, a pessoa entra (não duplica)
        if (!add && (k === 'network' || k === 'funder_exists') && await enterIfCreated()) { B.toast('Cadastro enviado'); a.afterPassword(); return; }
        release();
        if (k === 'unauthorized') { await a.signOut(TEXT.sessionExpired); return; }
        if (k === 'wrong_surface_partners') { await a.signOut(TEXT.wrongSurface); return; }
        if (k === 'email_not_confirmed') { if (add) { summaryBox(slot, TEXT.emailNotConfirmed); return; } a.afterPassword(); return; }
        if (k === 'funder_exists') { setErr(f['c-cnpj'], TEXT.funderExists); f['c-cnpj'].focus(); return; }
        if (k === 'cnpj_invalid') { setErr(f['c-cnpj'], TEXT.cnpjInvalid); f['c-cnpj'].focus(); return; }
        if (k === 'cpf_invalid') { setErr(f['c-cpf'], TEXT.cpfInvalid); f['c-cpf'].focus(); return; }
        if (k === 'terms_required') { termsErr(TEXT.termsRequired); f['c-terms'].focus(); return; }
        summaryBox(slot, k === 'signup_limit' ? TEXT.signupLimit : k === 'rate_limited' ? TEXT.rateLimited : k === 'forbidden' && add ? TEXT.addForbidden : k === 'network' ? TEXT.network : k === 'invalid' ? TEXT.invalid : TEXT.unknown);
        return;
      }
      if (add) { opts.onDone(res); return; }
      B.toast('Cadastro enviado');
      a.afterPassword();
    };
    focusTitle();
  }

  B.signup = { renderCreate, renderCheckEmail, renderOpening, route, renderCompany, renderInactive, TEXT, classify, planCard, KEYS: K };
})();
