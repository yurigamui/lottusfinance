/* Lottus Partners — Configurações › Faturamento (Etapa A): para onde a Lottus envia notas fiscais e boletos do fundo.
   Só coleta e guarda o perfil (e-mails, razão social/CNPJ, endereço de cobrança, contato). Sem consulta externa de CEP/CNPJ. */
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
  const LABEL = { emails: 'E-mails', billing_name: 'Razão social', billing_doc: 'CNPJ', cep: 'CEP', logradouro: 'Logradouro', numero: 'Número', bairro: 'Bairro', cidade: 'Cidade', uf: 'UF' };
  /* ordem visual = ordem do Tab = ordem do primeiro erro */
  const ORDER = ['emails', 'billing_name', 'billing_doc', 'billing_im', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'contact_name', 'contact_phone'];

  /* códigos do banco; forbidden/invalid_name/... têm sentido próprio em outras telas, então os textos ficam aqui */
  const OWN = {
    forbidden: 'Só administradores do fundo alteram os dados de faturamento.',
    not_partner: 'Seu acesso a este fundo não está ativo. Entre de novo.',
    invalid_email: 'E-mail inválido. Confira o endereço.',
    too_many_emails: 'O máximo é 5 e-mails.',
    invalid_name: 'Informe a razão social (2 a 150 caracteres, sem < ou >).',
    invalid_cnpj: 'CNPJ inválido. Confira os 14 números.',
    invalid_cep: 'CEP inválido. Use 8 números.',
    invalid_uf: 'Escolha a UF.',
    invalid_phone: 'Telefone inválido. Use DDD e número.',
    unknown_field: 'Não foi possível salvar. Recarregue a página e tente de novo.',
    invalid_input: 'Não foi possível salvar. Recarregue a página e tente de novo.',
  };
  const FIELD_OF = { invalid_email: 'emails', too_many_emails: 'emails', invalid_name: 'billing_name', invalid_cnpj: 'billing_doc', invalid_cep: 'cep', invalid_uf: 'uf', invalid_phone: 'contact_phone' };
  const CODES = ['required', 'invalid_text', ...Object.keys(OWN)];
  const textErr = (k) => `Texto inválido ou longo demais (máx. ${TEXTS[k][1]} caracteres${k === 'contact_name' ? ', mínimo 2' : ''}, sem < ou >).`;

  const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');
  const fmtCnpj = (d) => digits(d).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2}).*/, '$1.$2.$3/$4-$5');
  const fmtCep = (d) => digits(d).replace(/^(\d{5})(\d{3}).*/, '$1-$2');
  const fmtPhone = (d) => { d = digits(d); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  const cnpjOk = (v) => {
    const d = String(v || '');
    if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
    const dv = (n) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(d[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  };
  const stamp = (v) => { const t = new Date(v); if (isNaN(t)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()} às ${p(t.getHours())}:${p(t.getMinutes())}`; };

  /* sb.rpc direto: o rpc do core descarta o "hint" (campo do erro), que aqui diz qual campo falhou */
  async function call(fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) { const e = new Error(error.message); e.hint = error.hint || ''; e.detail = error.details || null; throw e; }
    return data;
  }
  const codeOf = (e) => { const raw = (e && e.message) || ''; return CODES.find((c) => new RegExp('(^|[^a-z_])' + c + '($|[^a-z_])').test(raw)) || null; };   /* palavra inteira: "required" não pode casar com mfa_required */;
  const generic = (e) => { const m = B.message(e); return !m || m === ((e && e.message) || '') || /Sem conexão/.test(m) ? NET : m; };
  function errInfo(e) {
    const c = codeOf(e), hint = (e && e.hint) || '';
    if (c === 'required') return { field: ORDER.includes(hint) || hint === 'billing_doc' ? hint : null, msg: hint === 'emails' ? 'Informe pelo menos um e-mail.' : 'Obrigatório.' };
    if (c === 'invalid_text') return TEXTS[hint] ? { field: hint, msg: textErr(hint) } : { field: null, msg: OWN.unknown_field };
    if (c && FIELD_OF[c]) return { field: FIELD_OF[c], msg: OWN[c] };
    if (c) return { field: null, msg: OWN[c] };
    return { field: null, msg: generic(e) };
  }

  async function pane(host, adm) {
    const token = {}; host._fat = token;
    const alive = () => host._fat === token && host.isConnected;
    let data = null, V = null, baseline = '', busy = false, srv = {}, merged = false;
    B.faturamento.dirty = () => alive() && !!V && !!data && !!data.can_edit && dirty();

    const can = () => !!(data && data.can_edit);
    const dis = () => (can() ? '' : 'disabled');
    const fromData = (d) => ({ emails: (d.emails || []).length ? d.emails.slice(0, MAXE) : [''], billing_name: d.billing_name || '', billing_doc: fmtCnpj(d.billing_doc), billing_im: d.billing_im || '', cep: fmtCep(d.cep),
      logradouro: d.logradouro || '', numero: d.numero || '', complemento: d.complemento || '', bairro: d.bairro || '', cidade: d.cidade || '', uf: d.uf || '', contact_name: d.contact_name || '', contact_phone: fmtPhone(d.contact_phone) });
    const uniq = (list) => { const o = []; list.forEach((x) => { const t = String(x).trim().toLowerCase(); if (t && !o.includes(t)) o.push(t); }); return o; };
    /* o que será gravado (substituição completa); o mesmo objeto serve para saber se há alteração */
    const canon = (v) => ({ emails: uniq(v.emails), billing_name: v.billing_name.trim(), billing_doc: digits(v.billing_doc), billing_im: v.billing_im.trim(), cep: digits(v.cep), logradouro: v.logradouro.trim(), numero: v.numero.trim(), complemento: v.complemento.trim(),
      bairro: v.bairro.trim(), cidade: v.cidade.trim(), uf: v.uf, contact_name: v.contact_name.trim(), contact_phone: digits(v.contact_phone) });
    const dirty = () => JSON.stringify(canon(V)) !== baseline;

    /* ---------- validação (espelha o banco; o banco continua sendo a barreira) ---------- */
    function validate(v) {
      const c = canon(v), e = {}, rows = {};
      v.emails.forEach((x, i) => { const t = x.trim().toLowerCase(); if (t && (t.length > 120 || !RE_MAIL.test(t))) rows[i] = 'E-mail inválido. Confira o endereço.'; });
      if (Object.keys(rows).length) e.emails = OWN.invalid_email; else if (!c.emails.length) e.emails = 'Informe pelo menos um e-mail.';
      if (!c.billing_name) e.billing_name = 'Obrigatório.'; else if (c.billing_name.length < 2 || c.billing_name.length > 150 || BADCH.test(c.billing_name)) e.billing_name = OWN.invalid_name;
      if (!c.billing_doc) e.billing_doc = 'Obrigatório.'; else if (!cnpjOk(c.billing_doc) || /[^0-9.\-/\s]/.test(v.billing_doc)) e.billing_doc = OWN.invalid_cnpj;
      if (!c.cep) e.cep = 'Obrigatório.'; else if (!/^\d{8}$/.test(c.cep)) e.cep = OWN.invalid_cep;
      if (!c.uf) e.uf = 'Obrigatório.'; else if (!UFS.includes(c.uf)) e.uf = OWN.invalid_uf;
      Object.keys(TEXTS).forEach((k) => {
        const [, max, req] = TEXTS[k], t = c[k];
        if (!t) { if (req) e[k] = 'Obrigatório.'; } else if (t.length > max || BADCH.test(t) || (k === 'contact_name' && t.length < 2)) e[k] = textErr(k);
      });
      if (c.contact_phone && !/^\d{10,13}$/.test(c.contact_phone)) e.contact_phone = OWN.invalid_phone;
      return { e, rows };
    }

    /* ---------- HTML ---------- */
    const field = (k, label, input, help) => `<div class="field"><label for="fat-${k}">${label}</label>${input}${help ? `<div class="help" id="fat-h-${k}">${help}</div>` : ''}<div class="ferr" id="fat-e-${k}" role="alert"></div></div>`;
    const inp = (k, v, extra) => `<input class="input" id="fat-${k}" data-k="${k}" value="${esc(v)}" ${extra || ''} ${dis()}>`;
    const emailRows = () => V.emails.map((x, i) => `<div class="fat-erow"><div class="fat-ecell"><input class="input" type="email" id="fat-email-${i}" data-email="${i}" value="${esc(x)}" maxlength="120" autocomplete="email" placeholder="financeiro@empresa.com.br"
        aria-label="E-mail de faturamento ${i + 1} de ${V.emails.length}" aria-describedby="fat-ee-${i}" ${dis()}><div class="ferr" id="fat-ee-${i}" role="alert"></div></div>
      ${can() ? `<button type="button" class="btn ghost sm fat-rm" data-rm="${i}" aria-label="Remover e-mail ${i + 1}" ${V.emails.length === 1 && !x.trim() ? 'disabled' : ''}>Remover</button>` : ''}</div>`).join('');
    const emailsCard = () => `<fieldset class="card stack fat-set" id="fat-emails"><legend class="fat-legend">E-mails de faturamento</legend>
      <div class="help" id="fat-h-emails">Até 5 e-mails. Letras maiúsculas viram minúsculas e e-mails repetidos são unidos.</div>
      <div class="stack fat-elist" id="fat-elist">${emailRows()}</div>
      <div class="ferr" id="fat-e-emails" role="alert"></div>
      <div class="row u-g8">${can() ? '<button type="button" class="btn secondary sm" id="fat-add">Adicionar e-mail</button>' : ''}<span class="small muted" id="fat-count" aria-live="polite"></span></div></fieldset>`;

    function formHtml() {
      const miss = (data.missing || []).map((k) => LABEL[k] || k);
      const note = !data.exists ? (can() ? '<div class="note-box">Ainda não há dados de faturamento. Preencha para a Lottus enviar notas fiscais e boletos.</div>' : '<div class="note-box">Só administradores do fundo alteram os dados de faturamento. O faturamento ainda não foi preenchido. Peça a um administrador do fundo.</div>')
        : !can() ? '<div class="note-box">Só administradores do fundo alteram os dados de faturamento.</div>'
        : (data.complete === false && miss.length ? `<div class="note-box">Faltam dados para completar o faturamento: ${esc(miss.join(', '))}.</div>` : '');
      return `<div class="stack fat">
        <div><h2 class="u-m0" id="fat-title" tabindex="-1">Faturamento</h2><p class="u-m4t small muted">Para onde a Lottus envia as notas fiscais e os boletos do seu fundo.</p></div>
        <p class="small muted u-m0">Pedimos estes dados para emitir as notas fiscais e os boletos da Lottus em nome do seu fundo. Enviaremos notas fiscais e boletos para estes e-mails.</p>
        <div id="fat-note">${note}</div>
        <form class="stack" id="fat-form" novalidate aria-label="Dados de faturamento">
          ${emailsCard()}
          <div class="card stack"><h2 class="u-m0">Quem será faturado</h2>
            ${field('billing_name', 'Razão social', inp('billing_name', V.billing_name, 'maxlength="150" autocomplete="organization"'), 'Exatamente como no CNPJ.')}
            <div class="grid-2">
              ${field('billing_doc', 'CNPJ', inp('billing_doc', V.billing_doc, 'data-mask="cnpj" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00" autocomplete="off"'), 'O CNPJ que aparecerá nas notas fiscais e boletos.')}
              ${field('billing_im', 'Inscrição municipal (opcional)', inp('billing_im', V.billing_im, 'maxlength="30" autocomplete="off"'), 'Se o seu município exigir na nota fiscal.')}</div></div>
          <div class="card stack"><h2 class="u-m0">Endereço de cobrança</h2>
            <div class="fat-addr">
              ${field('cep', 'CEP', inp('cep', V.cep, 'data-mask="cep" inputmode="numeric" maxlength="9" placeholder="12345-678" autocomplete="postal-code"'))}
              ${field('logradouro', 'Logradouro', inp('logradouro', V.logradouro, 'maxlength="120" autocomplete="address-line1"'))}
              ${field('numero', 'Número', inp('numero', V.numero, 'maxlength="20" autocomplete="off"'))}
              ${field('complemento', 'Complemento (opcional)', inp('complemento', V.complemento, 'maxlength="60" autocomplete="address-line2"'))}
              ${field('bairro', 'Bairro', inp('bairro', V.bairro, 'maxlength="80" autocomplete="off"'))}
              ${field('cidade', 'Cidade', inp('cidade', V.cidade, 'maxlength="80" autocomplete="address-level2"'))}
              ${field('uf', 'UF', `<select class="input" id="fat-uf" data-k="uf" data-nocombo autocomplete="address-level1" ${dis()}><option value="">Selecione</option>${UFS.map((u) => `<option value="${u}" ${V.uf === u ? 'selected' : ''}>${u}</option>`).join('')}</select>`)}</div></div>
          <div class="card stack"><h2 class="u-m0">Contato (opcional)</h2>
            <div class="grid-2">
              ${field('contact_name', 'Nome do contato', inp('contact_name', V.contact_name, 'maxlength="80" autocomplete="name"'), 'Quem a Lottus procura se houver dúvida sobre uma cobrança.')}
              ${field('contact_phone', 'Telefone do contato', inp('contact_phone', V.contact_phone, 'data-mask="phone" inputmode="tel" maxlength="15" placeholder="(11) 91234-5678" autocomplete="tel-national"'))}</div></div>
          <div class="error-box" id="fat-err" role="alert" hidden></div>
          ${can() ? `<div class="save-bar fat-bar"><span class="small muted fat-dirty" id="fat-dirty" aria-live="polite"></span>
            <button type="button" class="btn ghost" id="fat-discard" hidden>Descartar alterações</button><button type="submit" class="btn brand" id="fat-save" aria-describedby="fat-dirty" disabled>Salvar</button></div>` : ''}
          <div class="small muted" id="fat-upd">${data.updated_at ? `Atualizado em ${esc(stamp(data.updated_at))}` : ''}</div>
          <div class="sr" id="fat-live" role="status" aria-live="polite"></div>
        </form></div>`;
    }

    /* ---------- leitura, erros e estado dos botões ---------- */
    const $ = (s) => host.querySelector(s);
    function readForm() {
      host.querySelectorAll('[data-k]').forEach((i) => { V[i.dataset.k] = i.value; });
      V.emails = [...host.querySelectorAll('[data-email]')].map((i) => i.value);
    }
    const setErr = (msg) => { const b = $('#fat-err'); if (!b) return; b.hidden = !msg; b.textContent = msg || ''; };
    function mark(k, msg) {
      const input = k === 'emails' ? null : $('#fat-' + k), e = $('#fat-e-' + k); if (!e) return;
      e.textContent = msg ? `! ${msg}` : '';
      if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); input.setAttribute('aria-describedby', [$('#fat-h-' + k) && 'fat-h-' + k, 'fat-e-' + k].filter(Boolean).join(' ')); }
    }
    function markRows(rows, listMsg) {
      host.querySelectorAll('[data-email]').forEach((i) => {
        const m = rows[i.dataset.email], e = $('#fat-ee-' + i.dataset.email);
        if (e) e.textContent = m ? `! ${m}` : '';
        if (m) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      });
      mark('emails', Object.keys(rows).length ? '' : listMsg);
    }
    function showAll() {   // valida tudo, marca cada campo, devolve a chave do primeiro erro
      readForm();
      const { e, rows } = validate(V);
      markRows(rows, e.emails);
      ORDER.filter((k) => k !== 'emails').forEach((k) => mark(k, e[k] || ''));
      return { first: ORDER.find((k) => e[k]), rows, count: Object.keys(e).length };
    }
    function focusField(k, rows) {
      if (k === 'emails') { const i = Object.keys(rows || {})[0]; const t = $('#fat-email-' + (i == null ? 0 : i)); if (t) t.focus(); } else { const t = $('#fat-' + k); if (t) t.focus(); }
    }
    function refresh() {
      if (!alive() || !$('#fat-form')) return;
      const d = dirty();
      const sv = $('#fat-save'); if (sv) { sv.disabled = busy; sv.setAttribute('aria-disabled', String(busy || !d)); }   // aria-disabled (não disabled): o foco pode ficar no botão depois de salvar
      const ds = $('#fat-discard'); if (ds) { ds.hidden = !d; ds.disabled = busy; }
      const dt = $('#fat-dirty'); if (dt) dt.textContent = d ? 'Você tem alterações não salvas.' : (can() ? 'Nada para salvar.' : '');
      const n = V.emails.length, add = $('#fat-add');
      const cnt = $('#fat-count'); if (cnt) cnt.textContent = n >= MAXE ? `${n} de ${MAXE} e-mails · Limite de 5 e-mails` : `${n} de ${MAXE} e-mails`;
      if (add) { add.disabled = busy || n >= MAXE; if (n >= MAXE) add.setAttribute('aria-describedby', 'fat-count'); else add.removeAttribute('aria-describedby'); }
    }
    function setBusy(v) {
      busy = v;
      const f = $('#fat-form'); if (!f) return;
      f.setAttribute('aria-busy', String(v)); host.setAttribute('aria-busy', String(v));
      f.querySelectorAll('input, select, button:not(#fat-save)').forEach((x) => { if (v) { x.dataset.wasDis = x.disabled ? '1' : ''; x.disabled = true; } else if (x.dataset.wasDis !== undefined) { x.disabled = x.dataset.wasDis === '1'; delete x.dataset.wasDis; } });
      const sv = $('#fat-save'); if (sv) { sv.classList.toggle('loading', v); sv.textContent = v ? 'Salvando…' : 'Salvar'; }
      refresh();
    }
    const live = (t) => { const l = $('#fat-live'); if (l) { l.textContent = ''; setTimeout(() => { if (l.isConnected) l.textContent = t; }, 30); } };

    function drawEmails(focusIdx) {
      $('#fat-elist').innerHTML = emailRows();
      if (focusIdx != null) { const t = $('#fat-email-' + focusIdx); if (t) t.focus(); }
      refresh();
    }

    function wire() {
      const form = $('#fat-form');
      if (B.mask) B.mask.attach(form);
      const ph = $('#fat-contact_phone'); if (ph) ph.setAttribute('autocomplete', 'tel-national');   // a máscara de telefone zera o autocomplete
      refresh();
      if (!can()) return;
      form.addEventListener('input', (ev) => {
        const t = ev.target; if (!t.dataset) return;
        readForm();
        if (t.dataset.email != null) { const i = $('#fat-ee-' + t.dataset.email); if (i && i.textContent) { i.textContent = ''; t.removeAttribute('aria-invalid'); } }
        if (t.dataset.k) { const e = $('#fat-e-' + t.dataset.k); if (e && e.textContent) mark(t.dataset.k, validate(V).e[t.dataset.k] || ''); }
        if (srv && Object.keys(srv).length) { srv = {}; setErr(''); }
        refresh();
      });
      form.addEventListener('change', (ev) => { if (ev.target.dataset && ev.target.dataset.k === 'uf') { readForm(); mark('uf', validate(V).e.uf || ''); refresh(); } });
      form.addEventListener('focusout', (ev) => {   // sair do campo: apara os espaços, e-mail em minúsculas e mostra o erro daquele campo
        const t = ev.target; if (!t.dataset || busy) return;
        if (t.dataset.email != null) { t.value = t.value.trim().toLowerCase(); readForm(); const x = V.emails[t.dataset.email].trim().toLowerCase(); const bad = x && (x.length > 120 || !RE_MAIL.test(x)); const e = $('#fat-ee-' + t.dataset.email); if (e) e.textContent = bad ? '! E-mail inválido. Confira o endereço.' : ''; if (bad) t.setAttribute('aria-invalid', 'true'); else t.removeAttribute('aria-invalid'); refresh(); return; }
        if (t.dataset.k && t.tagName === 'INPUT') { t.value = t.value.trim(); readForm(); mark(t.dataset.k, validate(V).e[t.dataset.k] || ''); refresh(); }
      });
      form.addEventListener('keydown', (ev) => {   // Enter só envia no botão Salvar
        if (ev.key !== 'Enter' || ev.target.tagName === 'BUTTON' || ev.target.tagName === 'TEXTAREA') return;
        ev.preventDefault();
        const t = ev.target;
        if (t.dataset && t.dataset.email != null) {
          const i = Number(t.dataset.email), nx = $('#fat-email-' + (i + 1));
          if (nx) nx.focus(); else if (V.emails.length < MAXE && t.value.trim()) addEmail();
        }
      });
      form.addEventListener('click', (ev) => {
        const rm = ev.target.closest('[data-rm]'); if (rm) return removeEmail(Number(rm.dataset.rm));
        if (ev.target.closest('#fat-add')) addEmail();
      });
      form.addEventListener('submit', (ev) => { ev.preventDefault(); save(); });
      $('#fat-discard').onclick = () => { srv = {}; start(data); };
    }
    function addEmail() {
      readForm();
      if (busy || V.emails.length >= MAXE) return;
      V.emails.push(''); drawEmails(V.emails.length - 1);
    }
    function removeEmail(i) {
      readForm();
      if (busy) return;
      if (V.emails.length === 1) { V.emails[0] = ''; drawEmails(0); live('E-mail removido. 1 de 5.'); return; }
      V.emails.splice(i, 1);
      drawEmails(i > 0 ? i - 1 : 0);
      live(`E-mail removido. ${V.emails.length} de ${MAXE}.`);
    }

    function start(d) {
      data = d; V = fromData(d); baseline = JSON.stringify(canon(V));
      host.setAttribute('aria-busy', 'false');
      host.innerHTML = formHtml();
      wire();
    }

    /* ---------- gravar ---------- */
    async function save() {
      if (busy || !can() || !dirty()) return;
      setErr('');
      const r = showAll();
      if (r.count) {
        setErr('Corrija os campos destacados.');
        return focusField(r.first, r.rows);
      }
      const c = canon(V), had = V.emails.filter((x) => x.trim()).length;
      merged = c.emails.length < had;
      setBusy(true);
      let res;
      try { res = await call('partner_billing_profile_save', { p: { ...c, emails: c.emails } }); }
      catch (e) {
        if (!alive()) return;
        const info = errInfo(e);
        setBusy(false);
        if (info.field) { if (info.field === 'emails') markRows({}, info.msg); else mark(info.field, info.msg); setErr('Corrija os campos destacados.'); focusField(info.field, {}); }
        else { setErr(info.msg); }
        toast(info.msg, true);
        return;
      }
      if (!alive()) return;
      const wasMerged = merged;
      busy = false;
      start({ ...res, can_edit: true });
      toast(wasMerged ? 'Dados de faturamento salvos. E-mails repetidos foram unidos.' : 'Dados de faturamento salvos.');
      live('Dados de faturamento salvos.');
      if (res.complete && B.billingBanner) B.billingBanner(false);
      const sv = $('#fat-save'); if (sv) sv.focus();
    }

    /* ---------- carregar ---------- */
    async function load(focusFirst) {
      host.setAttribute('aria-busy', 'true');
      host.innerHTML = '<div class="card stack fat-skel" aria-busy="true"><h2 class="u-m0" id="fat-title" tabindex="-1">Faturamento</h2><div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando os dados de faturamento…</div><div class="rj-skel" aria-hidden="true"></div></div>';
      try {
        const d = await call('partner_billing_profile_get');
        if (!alive()) return;
        if (!d || typeof d !== 'object') throw new Error('unavailable');
        start(d);
        if (focusFirst !== false) { const f = (!d.exists && d.can_edit) ? $('#fat-email-0') : $('#fat-title'); if (f) f.focus(); }
        if (d.complete && B.billingBanner) B.billingBanner(false);
      } catch (e) {
        if (!alive()) return;
        host.setAttribute('aria-busy', 'false');
        host.innerHTML = '<div class="card stack"><h2 class="u-m0" id="fat-title" tabindex="-1">Faturamento</h2><div class="error-box" role="alert">Não foi possível carregar os dados de faturamento.</div><div><button type="button" class="btn secondary" id="fat-retry">Tentar de novo</button></div></div>';
        $('#fat-retry').onclick = () => load();
      }
    }
    await load();
  }

  B.faturamento = { pane, dirty: () => false, cnpjOk };
})();
