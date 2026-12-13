/* Lottus · Admin — ficha do fundo › Faturamento: perfil de faturamento (e-mails, razão social/CNPJ, endereço de cobrança, contato).
   Espelha as regras de apps/partners/js/faturamento.js (os dois apps são publicados separados); o banco é a barreira (bo_billing_profile_*). */
(function () {
  'use strict';
  const B = window.BO;
  const { sb, esc, toast } = B;
  const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
  const MAXE = 5;
  const RE_MAIL = /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/;
  const BADCH = /[<>\u0000-\u001f]/;
  const NET = 'Não foi possível salvar. Verifique a conexão e tente de novo.';
  const TEXTS = { logradouro: ['Logradouro', 120, true], numero: ['Número', 20, true], complemento: ['Complemento', 60, false], bairro: ['Bairro', 80, true], cidade: ['Cidade', 80, true], contact_name: ['Nome do contato', 80, false], billing_im: ['Inscrição municipal', 30, false] };
  const ORDER = ['emails', 'billing_name', 'billing_doc', 'billing_im', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'contact_name', 'contact_phone'];
  const OWN = {
    invalid_email: 'E-mail inválido. Confira o endereço.', too_many_emails: 'O máximo é 5 e-mails.', invalid_name: 'Informe a razão social (2 a 150 caracteres, sem < ou >).',
    invalid_cnpj: 'CNPJ inválido. Confira os 14 números.', invalid_cep: 'CEP inválido. Use 8 números.', invalid_uf: 'Escolha a UF.', invalid_phone: 'Telefone inválido. Use DDD e número.',
    funder_not_found: 'Fundo não encontrado.', forbidden: 'Seu nível de acesso não permite alterar os dados de faturamento.', insufficient_level: 'Seu nível de acesso não permite alterar os dados de faturamento.',
    unknown_field: 'Não foi possível salvar. Recarregue a página e tente de novo.', invalid_input: 'Não foi possível salvar. Recarregue a página e tente de novo.',
  };
  const FIELD_OF = { invalid_email: 'emails', too_many_emails: 'emails', invalid_name: 'billing_name', invalid_cnpj: 'billing_doc', invalid_cep: 'cep', invalid_uf: 'uf', invalid_phone: 'contact_phone' };
  const CODES = ['required', 'invalid_text', ...Object.keys(OWN)];
  const textErr = (k) => `Texto inválido ou longo demais (máx. ${TEXTS[k][1]} caracteres${k === 'contact_name' ? ', mínimo 2' : ''}, sem < ou >).`;

  const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');
  const fmtCnpj = (d) => digits(d).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2}).*/, '$1.$2.$3/$4-$5');
  const fmtCep = (d) => digits(d).replace(/^(\d{5})(\d{3}).*/, '$1-$2');
  const fmtPhone = (d) => { d = digits(d); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  const MASKS = {
    cnpj: (v) => digits(v).slice(0, 14).replace(/^(\d{2})(\d{0,3})(\d{0,3})(\d{0,4})(\d{0,2}).*/, (m, a, b, c, d, e) => a + (b ? '.' + b : '') + (c ? '.' + c : '') + (d ? '/' + d : '') + (e ? '-' + e : '')),
    cep: (v) => digits(v).slice(0, 8).replace(/^(\d{5})(\d{0,3}).*/, (m, a, b) => a + (b ? '-' + b : '')),
    phone: (v) => { const d = digits(v).slice(0, 11); return d.length <= 2 ? (d ? `(${d}` : '') : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; },
  };
  const cnpjOk = (v) => {
    const d = String(v || '');
    if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
    const dv = (n) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(d[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  };
  const stamp = (v) => { const t = new Date(v); if (isNaN(t)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()} às ${p(t.getHours())}:${p(t.getMinutes())}`; };

  async function call(fn, args) {   // sb.rpc direto: o rpc do core descarta o "hint" (campo que falhou)
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) { const e = new Error(error.message); e.hint = error.hint || ''; throw e; }
    return data;
  }
  const codeOf = (e) => { const raw = (e && e.message) || ''; return CODES.find((c) => new RegExp('(^|[^a-z_])' + c + '($|[^a-z_])').test(raw)) || null; };   /* palavra inteira: "required" não pode casar com mfa_required */;
  function errInfo(e) {
    const c = codeOf(e), hint = (e && e.hint) || '';
    if (c === 'required') return { field: ORDER.includes(hint) ? hint : null, msg: hint === 'emails' ? 'Informe pelo menos um e-mail.' : 'Obrigatório.' };
    if (c === 'invalid_text') return TEXTS[hint] ? { field: hint, msg: textErr(hint) } : { field: null, msg: OWN.unknown_field };
    if (c && FIELD_OF[c]) return { field: FIELD_OF[c], msg: OWN[c] };
    if (c) return { field: null, msg: OWN[c], denied: c === 'forbidden' || c === 'insufficient_level' };
    const m = B.message(e);
    return { field: null, msg: !m || m === ((e && e.message) || '') || /Sem conexão/.test(m) ? NET : m };
  }

  async function pane(host, funderId, me, funder) {
    const token = {}; host._fp = token;
    const alive = () => host._fp === token && host.isConnected;
    const mayEdit = B.ui.can(me, 'approver');   // suposição do SQL (_bo_billing_guard): leitura 'analyst', escrita 'approver'
    let data = null, V = null, baseline = '', busy = false, editing = false;
    const $ = (s) => host.querySelector(s);
    const fromData = (d) => ({ emails: (d.emails || []).length ? d.emails.slice(0, MAXE) : [''], billing_name: d.billing_name || '', billing_doc: fmtCnpj(d.billing_doc), billing_im: d.billing_im || '', cep: fmtCep(d.cep),
      logradouro: d.logradouro || '', numero: d.numero || '', complemento: d.complemento || '', bairro: d.bairro || '', cidade: d.cidade || '', uf: d.uf || '', contact_name: d.contact_name || '', contact_phone: fmtPhone(d.contact_phone) });
    const uniq = (list) => { const o = []; list.forEach((x) => { const t = String(x).trim().toLowerCase(); if (t && !o.includes(t)) o.push(t); }); return o; };
    const canon = (v) => ({ emails: uniq(v.emails), billing_name: v.billing_name.trim(), billing_doc: digits(v.billing_doc), billing_im: v.billing_im.trim(), cep: digits(v.cep), logradouro: v.logradouro.trim(), numero: v.numero.trim(), complemento: v.complemento.trim(),
      bairro: v.bairro.trim(), cidade: v.cidade.trim(), uf: v.uf, contact_name: v.contact_name.trim(), contact_phone: digits(v.contact_phone) });

    function validate(v) {
      const c = canon(v), e = {}, rows = {};
      v.emails.forEach((x, i) => { const t = x.trim().toLowerCase(); if (t && (t.length > 120 || !RE_MAIL.test(t))) rows[i] = OWN.invalid_email; });
      if (Object.keys(rows).length) e.emails = OWN.invalid_email; else if (!c.emails.length) e.emails = 'Informe pelo menos um e-mail.';
      if (!c.billing_name) e.billing_name = 'Obrigatório.'; else if (c.billing_name.length < 2 || c.billing_name.length > 150 || BADCH.test(c.billing_name)) e.billing_name = OWN.invalid_name;
      if (!c.billing_doc) e.billing_doc = 'Obrigatório.'; else if (!cnpjOk(c.billing_doc) || /[^0-9.\-/\s]/.test(v.billing_doc)) e.billing_doc = OWN.invalid_cnpj;
      if (!c.cep) e.cep = 'Obrigatório.'; else if (!/^\d{8}$/.test(c.cep)) e.cep = OWN.invalid_cep;
      if (!c.uf) e.uf = 'Obrigatório.'; else if (!UFS.includes(c.uf)) e.uf = OWN.invalid_uf;
      Object.keys(TEXTS).forEach((k) => { const [, max, req] = TEXTS[k], t = c[k]; if (!t) { if (req) e[k] = 'Obrigatório.'; } else if (t.length > max || BADCH.test(t) || (k === 'contact_name' && t.length < 2)) e[k] = textErr(k); });
      if (c.contact_phone && !/^\d{10,13}$/.test(c.contact_phone)) e.contact_phone = OWN.invalid_phone;
      return { e, rows };
    }

    /* ---------- leitura ---------- */
    const dd = (l, v) => `<dt>${l}</dt><dd>${v ? esc(v) : '<span class="muted">—</span>'}</dd>`;
    function readHtml() {
      const d = fromData(data);
      const addr = [d.logradouro && `${d.logradouro}, ${d.numero}`, d.complemento, d.bairro, d.cidade && `${d.cidade}${d.uf ? ' - ' + d.uf : ''}`, d.cep && `CEP ${d.cep}`].filter(Boolean).join(' · ');
      return `<div class="card stack fp">
        <div class="card-head"><div><h2 class="u-m0">Dados de faturamento <span class="tag ${data.complete ? 'success' : 'warning'}">${data.complete ? 'Completo' : 'Incompleto'}</span></h2>
          <p class="muted small" style="margin:4px 0 0">Usados pela Lottus para emitir notas fiscais e boletos deste fundo. O próprio fundo também edita estes dados no Partners.</p></div>
          ${mayEdit ? '<button type="button" class="btn secondary" id="fp-edit">Editar</button>' : ''}</div>
        ${!data.exists ? '<div class="note-box">O fundo ainda não preencheu os dados de faturamento.</div>' : ''}
        ${data.exists ? `<dl class="lines fp-lines">${dd('E-mails de faturamento', (data.emails || []).join(', '))}${dd('Razão social', d.billing_name)}${dd('CNPJ', d.billing_doc)}${dd('Inscrição municipal', d.billing_im)}${dd('Endereço de cobrança', addr)}${dd('Contato', [d.contact_name, d.contact_phone].filter(Boolean).join(' · '))}</dl>` : ''}
        ${mayEdit ? '' : '<p class="small muted u-m0">Alteração: peça a quem tenha nível de aprovação.</p>'}
        <div class="small muted">${data.updated_at ? `Última alteração em ${esc(stamp(data.updated_at))}.` : ''}</div></div>`;
    }

    /* ---------- edição ---------- */
    const field = (k, label, input, help) => `<div class="field"><label for="fp-${k}">${label}</label>${input}${help ? `<div class="help" id="fp-h-${k}">${help}</div>` : ''}<div class="field-error" id="fp-e-${k}" role="alert"></div></div>`;
    const inp = (k, v, extra) => `<input class="input" id="fp-${k}" data-k="${k}" value="${esc(v)}" ${extra || ''}>`;
    const emailRows = () => V.emails.map((x, i) => `<div class="fp-erow"><div class="fp-ecell"><input class="input" type="email" id="fp-email-${i}" data-email="${i}" value="${esc(x)}" maxlength="120" autocomplete="off" placeholder="financeiro@empresa.com.br"
        aria-label="E-mail de faturamento ${i + 1} de ${V.emails.length}" aria-describedby="fp-ee-${i}"><div class="field-error" id="fp-ee-${i}" role="alert"></div></div>
      <button type="button" class="btn ghost sm" data-rm="${i}" aria-label="Remover e-mail ${i + 1}" ${V.emails.length === 1 && !x.trim() ? 'disabled' : ''}>Remover</button></div>`).join('');
    function formHtml() {
      return `<form class="stack fp" id="fp-form" novalidate aria-label="Dados de faturamento">
        <div><h2 class="u-m0">Dados de faturamento</h2><p class="muted small" style="margin:4px 0 0">Usados pela Lottus para emitir notas fiscais e boletos deste fundo. O próprio fundo também edita estes dados no Partners.</p></div>
        <fieldset class="card stack fp-set"><legend class="fp-legend">E-mails de faturamento</legend>
          <div class="help" id="fp-h-emails">Até 5 e-mails. Letras maiúsculas viram minúsculas e e-mails repetidos são unidos.</div>
          <div class="stack" id="fp-elist">${emailRows()}</div><div class="field-error" id="fp-e-emails" role="alert"></div>
          <div class="row"><button type="button" class="btn secondary sm" id="fp-add">Adicionar e-mail</button><span class="small muted" id="fp-count" aria-live="polite"></span></div></fieldset>
        <div class="card stack"><h2 class="u-m0">Quem será faturado</h2>
          ${field('billing_name', 'Razão social', inp('billing_name', V.billing_name, 'maxlength="150" autocomplete="off"'), 'Exatamente como no CNPJ.')}
          <div class="grid-2">${field('billing_doc', 'CNPJ', inp('billing_doc', V.billing_doc, 'data-mask="cnpj" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00" autocomplete="off"'), 'O CNPJ que aparecerá nas notas fiscais e boletos.')}
            ${field('billing_im', 'Inscrição municipal (opcional)', inp('billing_im', V.billing_im, 'maxlength="30" autocomplete="off"'), 'Se o município exigir na nota fiscal.')}</div></div>
        <div class="card stack"><h2 class="u-m0">Endereço de cobrança</h2>
          <div class="fp-addr">${field('cep', 'CEP', inp('cep', V.cep, 'data-mask="cep" inputmode="numeric" maxlength="9" placeholder="12345-678" autocomplete="off"'))}
            ${field('logradouro', 'Logradouro', inp('logradouro', V.logradouro, 'maxlength="120" autocomplete="off"'))}
            ${field('numero', 'Número', inp('numero', V.numero, 'maxlength="20" autocomplete="off"'))}
            ${field('complemento', 'Complemento (opcional)', inp('complemento', V.complemento, 'maxlength="60" autocomplete="off"'))}
            ${field('bairro', 'Bairro', inp('bairro', V.bairro, 'maxlength="80" autocomplete="off"'))}
            ${field('cidade', 'Cidade', inp('cidade', V.cidade, 'maxlength="80" autocomplete="off"'))}
            ${field('uf', 'UF', `<select class="input" id="fp-uf" data-k="uf" data-nocombo><option value="">Selecione</option>${UFS.map((u) => `<option value="${u}" ${V.uf === u ? 'selected' : ''}>${u}</option>`).join('')}</select>`)}</div></div>
        <div class="card stack"><h2 class="u-m0">Contato (opcional)</h2>
          <div class="grid-2">${field('contact_name', 'Nome do contato', inp('contact_name', V.contact_name, 'maxlength="80" autocomplete="off"'))}
            ${field('contact_phone', 'Telefone do contato', inp('contact_phone', V.contact_phone, 'data-mask="phone" inputmode="tel" maxlength="15" placeholder="(11) 91234-5678" autocomplete="off"'))}</div></div>
        <div class="error-box" id="fp-err" role="alert" hidden></div>
        <div class="save-bar fp-bar"><button type="button" class="btn ghost" id="fp-cancel">Cancelar</button><button type="submit" class="btn" id="fp-save">Salvar</button></div></form>`;
    }

    const setErr = (m) => { const b = $('#fp-err'); if (b) { b.hidden = !m; b.textContent = m || ''; } };
    function mark(k, msg) {
      const e = $('#fp-e-' + k); if (!e) return;
      e.textContent = msg ? `! ${msg}` : '';
      const i = k === 'emails' ? null : $('#fp-' + k);
      if (i) { if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); i.setAttribute('aria-describedby', [$('#fp-h-' + k) && 'fp-h-' + k, 'fp-e-' + k].filter(Boolean).join(' ')); }
    }
    function markRows(rows, listMsg) {
      host.querySelectorAll('[data-email]').forEach((i) => { const m = rows[i.dataset.email], e = $('#fp-ee-' + i.dataset.email); if (e) e.textContent = m ? `! ${m}` : ''; if (m) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
      mark('emails', Object.keys(rows).length ? '' : listMsg);
    }
    function readForm() {
      host.querySelectorAll('[data-k]').forEach((i) => { V[i.dataset.k] = i.value; });
      V.emails = [...host.querySelectorAll('[data-email]')].map((i) => i.value);
    }
    const focusField = (k, rows) => { const t = k === 'emails' ? $('#fp-email-' + (Object.keys(rows || {})[0] || 0)) : $('#fp-' + k); if (t) t.focus(); };
    const count = () => { const c = $('#fp-count'), a = $('#fp-add'), n = V.emails.length; if (c) c.textContent = n >= MAXE ? `${n} de ${MAXE} e-mails · Limite de 5 e-mails` : `${n} de ${MAXE} e-mails`; if (a) { a.disabled = busy || n >= MAXE; if (n >= MAXE) a.setAttribute('aria-describedby', 'fp-count'); else a.removeAttribute('aria-describedby'); } };
    const drawEmails = (fi) => { $('#fp-elist').innerHTML = emailRows(); if (fi != null) { const t = $('#fp-email-' + fi); if (t) t.focus(); } count(); };
    function setBusy(v) {
      busy = v; const f = $('#fp-form'); if (!f) return;
      f.setAttribute('aria-busy', String(v));
      f.querySelectorAll('input, select, button').forEach((x) => { if (v) { x.dataset.wasDis = x.disabled ? '1' : ''; x.disabled = true; } else if (x.dataset.wasDis !== undefined) { x.disabled = x.dataset.wasDis === '1'; delete x.dataset.wasDis; } });
      const sv = $('#fp-save'); if (sv) { sv.classList.toggle('loading', v); sv.textContent = v ? 'Salvando…' : 'Salvar'; }
      if (!v) count();
    }

    function wireForm() {
      const form = $('#fp-form'); count();
      host.querySelectorAll('[data-mask]').forEach((i) => { const m = MASKS[i.dataset.mask]; if (m) i.addEventListener('input', () => { i.value = m(i.value); }); });
      form.addEventListener('input', (ev) => {
        const t = ev.target; readForm(); setErr('');
        if (t.dataset.email != null) { const e = $('#fp-ee-' + t.dataset.email); if (e) e.textContent = ''; t.removeAttribute('aria-invalid'); }
        if (t.dataset.k) { const e = $('#fp-e-' + t.dataset.k); if (e && e.textContent) mark(t.dataset.k, validate(V).e[t.dataset.k] || ''); }
      });
      form.addEventListener('focusout', (ev) => {
        const t = ev.target; if (busy || !t.dataset) return;
        if (t.dataset.email != null) { t.value = t.value.trim().toLowerCase(); readForm(); const x = t.value, bad = x && (x.length > 120 || !RE_MAIL.test(x)); const e = $('#fp-ee-' + t.dataset.email); if (e) e.textContent = bad ? `! ${OWN.invalid_email}` : ''; if (bad) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); return; }
        if (t.dataset.k && t.tagName === 'INPUT') { t.value = t.value.trim(); readForm(); mark(t.dataset.k, validate(V).e[t.dataset.k] || ''); }
      });
      form.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' || ev.target.tagName === 'BUTTON') return;
        ev.preventDefault();
        const t = ev.target;
        if (t.dataset && t.dataset.email != null) { const nx = $('#fp-email-' + (Number(t.dataset.email) + 1)); if (nx) nx.focus(); else if (V.emails.length < MAXE && t.value.trim()) { readForm(); V.emails.push(''); drawEmails(V.emails.length - 1); } }
      });
      form.addEventListener('click', (ev) => {
        const rm = ev.target.closest('[data-rm]');
        if (rm) { readForm(); const i = Number(rm.dataset.rm); if (V.emails.length === 1) { V.emails[0] = ''; drawEmails(0); } else { V.emails.splice(i, 1); drawEmails(i > 0 ? i - 1 : 0); } return; }
        if (ev.target.closest('#fp-add')) { readForm(); if (V.emails.length < MAXE) { V.emails.push(''); drawEmails(V.emails.length - 1); } }
      });
      $('#fp-cancel').onclick = () => { editing = false; render(); const b = $('#fp-edit'); if (b) b.focus(); };
      form.addEventListener('submit', (ev) => { ev.preventDefault(); save(); });
    }

    async function save() {
      if (busy) return;
      setErr(''); readForm();
      const { e, rows } = validate(V);
      markRows(rows, e.emails);
      ORDER.filter((k) => k !== 'emails').forEach((k) => mark(k, e[k] || ''));
      const first = ORDER.find((k) => e[k]);
      if (first) { setErr('Corrija os campos destacados.'); return focusField(first, rows); }
      const c = canon(V), had = V.emails.filter((x) => x.trim()).length, merged = c.emails.length < had;
      setBusy(true);
      let res;
      try { res = await call('bo_billing_profile_save', { p_funder: funderId, p: c }); }
      catch (ex) {
        if (!alive()) return;
        const info = errInfo(ex); setBusy(false);
        if (info.field) { if (info.field === 'emails') markRows({}, info.msg); else mark(info.field, info.msg); setErr('Corrija os campos destacados.'); focusField(info.field, {}); } else setErr(info.msg);
        return;
      }
      if (!alive()) return;
      busy = false; data = res; editing = false; render();
      toast(merged ? 'Dados de faturamento salvos. E-mails repetidos foram unidos.' : 'Dados de faturamento salvos.');
      const b = $('#fp-edit'); if (b) b.focus();
    }

    function render() {
      if (!alive()) return;
      host.setAttribute('aria-busy', 'false');
      if (editing) { V = fromData(data); host.innerHTML = formHtml(); wireForm(); const f = $('#fp-email-0'); if (f) f.focus(); return; }
      host.innerHTML = readHtml();
      const b = $('#fp-edit'); if (b) b.onclick = () => { editing = true; render(); };
    }

    async function load() {
      host.setAttribute('aria-busy', 'true');
      host.innerHTML = '<div class="card stack" aria-busy="true"><h2 class="u-m0">Dados de faturamento</h2><div class="spinner" role="status" aria-label="Carregando os dados de faturamento"></div></div>';
      try {
        const d = await call('bo_billing_profile_get', { p_funder: funderId });
        if (!alive()) return;
        data = d; render();
      } catch (e) {
        if (!alive()) return;
        host.setAttribute('aria-busy', 'false');
        const c = codeOf(e);
        if (c === 'forbidden' || c === 'insufficient_level') { host.innerHTML = '<div class="card stack"><h2 class="u-m0">Dados de faturamento</h2><div class="note-box">Seu nível de acesso não permite ver os dados de faturamento.</div></div>'; return; }
        if (c === 'funder_not_found') { host.innerHTML = '<div class="card stack"><h2 class="u-m0">Dados de faturamento</h2><div class="error-box" role="alert">Fundo não encontrado.</div></div>'; return; }
        host.innerHTML = '<div class="card stack"><h2 class="u-m0">Dados de faturamento</h2><div class="error-box" role="alert">Não foi possível carregar os dados de faturamento.</div><div><button type="button" class="btn secondary" id="fp-retry">Tentar de novo</button></div></div>';
        $('#fp-retry').onclick = load;
      }
    }
    await load();
  }

  B.fatPerfil = { pane, cnpjOk };
})();
