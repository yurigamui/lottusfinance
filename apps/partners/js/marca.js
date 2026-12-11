/* Lottus Partners — Configurações › Marca (Etapa A): identidade do fundo (logos, cores, rodapé, contatos) com prévia local.
   Nada aqui altera PDFs, e-mails ou o tema do app (Etapas B e C). A prévia não grava e não usa rede. */
(function () {
  'use strict';
  const B = window.BO;
  const { sb, rpc, esc, toast } = B;
  const cfg = window.LOTTUS_CONFIG;
  const BUCKET = 'partner-brand';
  const SLOTS = [
    { k: 'light', col: 'logo_light_path', label: 'Logo clara', dark: false, max: 524288, maxLabel: '512 KB', minW: 200, noun: 'A logo', help: 'PNG ou JPEG, até 512 KB. Para fundo claro.' },
    { k: 'dark', col: 'logo_dark_path', label: 'Logo escura', dark: true, max: 524288, maxLabel: '512 KB', minW: 200, noun: 'A logo', help: 'PNG ou JPEG, até 512 KB. Para fundo escuro.' },
    { k: 'mark', col: 'logo_mark_path', label: 'Emblema', dark: true, max: 131072, maxLabel: '128 KB', minW: 64, noun: 'O emblema', help: 'PNG ou JPEG, até 128 KB. Símbolo quadrado, sem o nome.' },
  ];
  const DEF = { primary: '#c73053', accent: '#2b2321' };
  const MAX_W = 800, MAX_SIDE = 2000;
  const HEX = /^#[0-9a-f]{6}$/;
  const RE_MAIL = /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/;
  const RE_WEB = /^https:\/\/[^\s<>"']+\.[^\s<>"']+$/;
  const RE_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg)$/;

  /* mesmos códigos do banco; forbidden e invalid_phone têm sentido próprio nas outras telas, então o texto fica aqui */
  const OWN = { forbidden: 'Só administradores do fundo alteram a marca.', invalid_phone: 'Telefone inválido.', low_contrast_dark: 'Contraste baixo na cor do tema escuro. Ela precisa de pelo menos 4,5:1 com o fundo escuro.' };
  const FIELD_OF = { invalid_name: 'display_name', invalid_color: 'color_primary', low_contrast_primary: 'color_primary', low_contrast_accent: 'color_accent', low_contrast_dark: 'color_primary_dark', invalid_footer: 'footer_text', invalid_email: 'contact_email', invalid_phone: 'contact_phone', invalid_website: 'website', invalid_from_name: 'email_from_name' };
  const codeOf = (e) => { const raw = (e && e.message) || ''; return Object.keys({ ...OWN, ...FIELD_OF }).concat(['logo_too_large', 'logo_wrong_type', 'logo_not_found', 'invalid_logo']).find((c) => raw.includes(c)) || null; };
  const msgOf = (e) => { const c = codeOf(e); return c && OWN[c] ? OWN[c] : B.message(e); };

  /* ---------- cores e contraste (WCAG), o mesmo cálculo do banco ---------- */
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (h) => 0.2126 * lin(parseInt(h.slice(1, 3), 16)) + 0.7152 * lin(parseInt(h.slice(3, 5), 16)) + 0.0722 * lin(parseInt(h.slice(5, 7), 16));
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const fmtC = (n) => (Math.floor(n * 10) / 10).toFixed(1).replace('.', ',');
  const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  const hx = (n) => n.toString(16).padStart(2, '0');
  /* primária misturada 35% com branco (igual ao _brand_of, em inteiros para arredondar igual) */
  const autoDark = (h) => '#' + [0, 1, 2].map((i) => hx(Math.floor((ch(h, i) * 65 + 8925 + 50) / 100))).join('');
  const tintOf = (h) => '#' + [0, 1, 2].map((i) => hx(Math.round(ch(h, i) * 0.12 + 255 * 0.88))).join('');
  const ratio = { primary: 4.5, accent: 3, dark: 4.5 };
  const seal = (hex, kind) => {
    if (!HEX.test(hex)) return '';
    const c = contrast(hex, kind === 'dark' ? '#171210' : '#ffffff');
    return c >= ratio[kind] ? `<span aria-hidden="true">✓</span> Contraste ${fmtC(c)}:1 · adequado` : `<span aria-hidden="true">!</span> Contraste baixo (${fmtC(c)}:1)`;
  };
  const sealOk = (hex, kind) => HEX.test(hex) && contrast(hex, kind === 'dark' ? '#171210' : '#ffffff') >= ratio[kind];

  const fmtPhone = (d) => { d = String(d || ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
  const fmtSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const urlOf = (path) => (RE_PATH.test(String(path || '')) ? `${cfg.supabaseUrl}/storage/v1/object/public/${BUCKET}/${path}` : null);
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  /* ---------- arquivo de logo: tipo pelos bytes, peso, largura mínima, redução ---------- */
  async function sniff(file) {
    const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return 'png';
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    return null;
  }
  const decode = (file) => new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(u); reject(new Error('decode')); };
    im.src = u;
  });
  const toBlob = (cv, type) => new Promise((resolve) => cv.toBlob(resolve, type, 0.9));
  /** Valida e prepara o arquivo. Devolve { blob, ext, type, w, h, size } ou lança Error com a mensagem para o usuário. */
  async function prepare(file, slot) {
    const typeErr = () => new Error(`${slot.noun} precisa ser PNG ou JPEG.`), bigErr = () => new Error(`${slot.noun} passa de ${slot.maxLabel}.`);
    const ext = await sniff(file);                       // a extensão e o tipo informado pelo navegador não valem: só os bytes
    if (!ext) throw typeErr();
    if (file.size > slot.max) throw bigErr();
    let im; try { im = await decode(file); } catch (_) { throw new Error('Não foi possível ler a imagem. Use outro arquivo PNG ou JPEG.'); }
    const w = im.naturalWidth, h = im.naturalHeight;
    if (w < slot.minW) throw new Error(`${slot.noun} é pequen${slot.k === 'mark' ? 'o' : 'a'} demais (mínimo ${slot.minW} px de largura).`);
    if (w > MAX_SIDE || h > MAX_SIDE) throw new Error(`${slot.noun} passa de ${MAX_SIDE} x ${MAX_SIDE} px.`);
    const type = ext === 'png' ? 'image/png' : 'image/jpeg';
    if (w <= MAX_W) return { blob: file, ext, type, w, h, size: file.size };
    const nw = MAX_W, nh = Math.max(1, Math.round((h * MAX_W) / w)), cv = document.createElement('canvas');
    cv.width = nw; cv.height = nh;
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, nw, nh);
    const blob = await toBlob(cv, type);
    if (!blob) throw new Error('Não foi possível reduzir a imagem. Use outro arquivo.');
    if (blob.size > slot.max) throw bigErr();
    return { blob, ext, type, w: nw, h: nh, size: blob.size };
  }

  /* ---------- tela ---------- */
  async function pane(host, funder) {
    const token = {}; host._mk = token;
    const alive = () => host._mk === token && host.isConnected;
    let data = null, st = null, S = null, tab = 'login', busy = false;
    let fid = funder && funder.id;
    const pendingUrls = () => SLOTS.forEach((s) => { if (S && S[s.k].pending) URL.revokeObjectURL(S[s.k].pending.url); });

    const stateFrom = (d) => {
      const prim = HEX.test(d.color_primary) ? d.color_primary : DEF.primary;
      const dk = HEX.test(d.color_primary_dark || '') ? d.color_primary_dark : '';
      return { display_name: d.display_name || '', color_primary: prim, color_accent: HEX.test(d.color_accent) ? d.color_accent : DEF.accent,
        dark_mode: d.is_default || !dk || (d.dark_custom === undefined ? dk === autoDark(prim) : !d.dark_custom) ? 'auto' : 'custom', color_primary_dark: dk || autoDark(prim),
        footer_text: d.footer_text || '', contact_email: d.contact_email || '', contact_phone: fmtPhone(d.contact_phone), website: d.website || '',
        email_from_name: d.email_from_name || '', show_powered_by: d.show_powered_by !== false };
    };
    const slotsFrom = (d) => Object.fromEntries(SLOTS.map((s) => [s.k, { path: RE_PATH.test(d[s.col] || '') ? d[s.col] : null, pending: null, removed: false, err: '', dim: '' }]));

    /* o que será gravado (substituição completa; vazio = padrão) */
    const canon = (s, logos) => {
      const o = {};
      const put = (k, v) => { if (v !== '' && v != null) o[k] = v; };
      put('display_name', s.display_name.trim());
      SLOTS.forEach((sl) => put(sl.col, logos[sl.k]));
      put('color_primary', s.color_primary.trim().toLowerCase()); put('color_accent', s.color_accent.trim().toLowerCase());
      if (s.dark_mode === 'custom') put('color_primary_dark', s.color_primary_dark.trim().toLowerCase());
      put('footer_text', s.footer_text.trim()); put('contact_email', s.contact_email.trim().toLowerCase());
      put('contact_phone', s.contact_phone.replace(/\D/g, '')); put('website', s.website.trim()); put('email_from_name', s.email_from_name.trim());
      o.show_powered_by = !!s.show_powered_by;
      return o;
    };
    const logosNow = () => Object.fromEntries(SLOTS.map((s) => { const x = S[s.k]; return [s.k, x.pending ? 'novo:' + x.pending.id : x.removed ? null : x.path]; }));
    const logosSaved = () => Object.fromEntries(SLOTS.map((s) => [s.k, S[s.k].path]));
    let baseline = '';
    const dirty = () => JSON.stringify(canon(st, logosNow())) !== baseline;

    /* ---------- validação (espelha o banco; o banco continua sendo a barreira) ---------- */
    function validate(s) {
      const e = {};
      const nm = s.display_name.trim();
      if (nm && (nm.length < 2 || nm.length > 60 || /[<>\u0000-\u001f]/.test(nm))) e.display_name = 'O nome deve ter de 2 a 60 caracteres, sem < ou >.';
      const cp = s.color_primary.trim().toLowerCase(), ca = s.color_accent.trim().toLowerCase(), cd = s.color_primary_dark.trim().toLowerCase();
      if (!HEX.test(cp)) e.color_primary = 'Cor inválida. Use o formato #RRGGBB.';
      else if (contrast(cp, '#ffffff') < 4.5) e.color_primary = `Contraste baixo (${fmtC(contrast(cp, '#ffffff'))}:1). A cor principal precisa de pelo menos 4,5:1 com o branco.`;
      if (!HEX.test(ca)) e.color_accent = 'Cor inválida. Use o formato #RRGGBB.';
      else if (contrast(ca, '#ffffff') < 3) e.color_accent = `Contraste baixo (${fmtC(contrast(ca, '#ffffff'))}:1). A cor de destaque precisa de pelo menos 3:1 com o branco.`;
      if (s.dark_mode === 'custom') {
        if (!HEX.test(cd)) e.color_primary_dark = 'Cor inválida. Use o formato #RRGGBB.';
        else if (contrast(cd, '#171210') < 4.5) e.color_primary_dark = `Contraste baixo (${fmtC(contrast(cd, '#171210'))}:1). A cor escura precisa de pelo menos 4,5:1 com o fundo escuro.`;
      }
      const ft = s.footer_text.trim();
      if (ft.length > 200 || /[<>]/.test(ft)) e.footer_text = 'O rodapé aceita até 200 caracteres, sem < ou >.';
      const em = s.contact_email.trim();
      if (em && (em.length > 120 || !RE_MAIL.test(em))) e.contact_email = 'E-mail inválido.';
      const dg = s.contact_phone.replace(/\D/g, '');
      if (s.contact_phone.trim() && !/^[0-9]{10,13}$/.test(dg)) e.contact_phone = 'Telefone inválido.';
      const wb = s.website.trim();
      if (wb && (wb.length > 200 || !RE_WEB.test(wb))) e.website = 'Site inválido. Use um endereço que comece com https://.';
      const fr = s.email_from_name.trim();
      if (fr && (fr.length > 60 || /[<>"\u0000-\u001f]/.test(fr))) e.email_from_name = 'O nome do remetente aceita até 60 caracteres, sem < > ou aspas.';
      return e;
    }

    /* ---------- peças de HTML ---------- */
    const can = () => !!(data && data.can_edit);
    const dis = () => (can() ? '' : 'disabled');
    const field = (id, label, input, help) => `<div class="field"><label for="mk-${id}">${label}</label>${input}${help ? `<div class="help" id="mk-h-${id}">${help}</div>` : ''}<div class="ferr" id="mk-e-${id}" role="alert"></div></div>`;
    const text = (id, v, extra) => `<input class="input" id="mk-${id}" data-k="${id}" value="${esc(v)}" ${extra || ''} ${dis()} aria-describedby="mk-e-${id}">`;
    const colorField = (id, label, v) => field(id, label, `<div class="mk-color"><input type="color" id="mk-${id}-pick" data-pick="${id}" value="${HEX.test(v) ? v : '#000000'}" aria-label="${label}: seletor de cor" ${dis()}>
      <input class="input" id="mk-${id}" data-k="${id}" value="${esc(v)}" maxlength="7" spellcheck="false" autocomplete="off" placeholder="#RRGGBB" ${dis()} aria-describedby="mk-e-${id}"><span class="mk-seal" id="mk-s-${id}"></span></div>`);
    function slotHtml(sl) {
      const x = S[sl.k], url = x.pending ? x.pending.url : x.removed ? null : urlOf(x.path), has = !!url;
      const meta = x.pending ? `${fmtSize(x.pending.size)} · ${x.pending.w} x ${x.pending.h} px` : has ? x.dim : '';
      return `<div class="mk-logo" data-slot="${sl.k}">
        <div class="mk-thumb ${sl.dark ? 'dark' : ''}">${has ? `<img src="${esc(url)}" alt="${esc(sl.label)} atual" data-thumb="${sl.k}">` : ''}</div>
        <div class="mk-logo-body"><b id="mk-lb-${sl.k}">${sl.label}</b>
          <span class="small muted">${has ? esc(meta) || 'Logo enviada.' : 'Nenhuma logo enviada. Será usada a logo Lottus.'}</span>
          <span class="help" id="mk-h-${sl.k}">${sl.help}</span>
          <div class="row u-g8"><button type="button" class="btn secondary sm" data-up="${sl.k}" aria-describedby="mk-lb-${sl.k} mk-h-${sl.k} mk-e-${sl.k}" ${dis()}>${has ? 'Trocar' : 'Enviar'}<span class="sr"> ${sl.label.toLowerCase()}</span></button>
            ${has ? `<button type="button" class="btn ghost sm" data-rm="${sl.k}" ${dis()}>Remover<span class="sr"> ${sl.label.toLowerCase()}</span></button>` : ''}</div>
          <input type="file" hidden accept="image/png,image/jpeg" data-file="${sl.k}" tabindex="-1" aria-hidden="true">
          <div class="ferr" id="mk-e-${sl.k}" role="alert">${esc(x.err)}</div></div></div>`;
    }

    function formHtml() {
      return `
      <div class="stack">
        <div id="mk-note"></div>
        <form class="stack" id="mk-form" novalidate aria-label="Marca do fundo">
          <div class="card stack"><h2 class="u-m0">Identidade</h2>
            ${field('display_name', 'Nome de exibição', text('display_name', st.display_name, 'maxlength="60" autocomplete="off"'), 'Como o fundo aparece nos documentos. Se ficar vazio, vale o nome do cadastro.')}
            <div>${SLOTS.map(slotHtml).join('')}</div></div>
          <div class="card stack"><h2 class="u-m0">Cores</h2>
            ${colorField('color_primary', 'Cor principal', st.color_primary)}
            ${colorField('color_accent', 'Cor de destaque', st.color_accent)}
            <div class="field"><span class="small muted" id="mk-dk-l"><b>Cor principal no fundo escuro</b></span>
              <div role="group" aria-labelledby="mk-dk-l">${B.seg('dark_mode', [['auto', 'Automática'], ['custom', 'Personalizar']], st.dark_mode)}</div>
              <div id="mk-dk-wrap" ${st.dark_mode === 'custom' ? '' : 'hidden'}>${colorField('color_primary_dark', 'Cor escura personalizada', st.color_primary_dark)}</div>
              <div class="help" id="mk-dk-auto" ${st.dark_mode === 'custom' ? 'hidden' : ''}>Automática: a cor principal clareada. Ela é usada sobre fundo escuro.</div></div></div>
          <div class="card stack"><h2 class="u-m0">Contato e rodapé</h2>
            ${field('footer_text', 'Rodapé', `<textarea class="input" id="mk-footer_text" data-k="footer_text" maxlength="200" rows="3" ${dis()} aria-describedby="mk-h-footer_text mk-e-footer_text">${esc(st.footer_text)}</textarea>`, '<span id="mk-cnt">0</span>/200 caracteres')}
            <div class="grid-2">
              ${field('contact_email', 'E-mail de contato', text('contact_email', st.contact_email, 'type="email" maxlength="120" autocomplete="off"'))}
              ${field('contact_phone', 'Telefone', text('contact_phone', st.contact_phone, 'type="tel" inputmode="tel" maxlength="20" placeholder="(11) 91234-5678" autocomplete="off"'))}</div>
            ${field('website', 'Site', text('website', st.website, 'type="url" maxlength="200" placeholder="https://" autocomplete="off"'))}
            ${field('email_from_name', 'Nome do remetente', text('email_from_name', st.email_from_name, 'maxlength="60" autocomplete="off"'), 'Aparece como remetente nos e-mails enviados.')}</div>
          <div class="card stack"><h2 class="u-m0">Assinatura Lottus</h2>
            <label class="switch-row"><input type="checkbox" id="mk-show_powered_by" data-k="show_powered_by" ${st.show_powered_by ? 'checked' : ''} ${dis()}><span class="switch" aria-hidden="true"></span><span><b>Mostrar Operado por Lottus Partners</b></span></label></div>
          <div class="error-box" id="mk-err" role="alert" hidden></div>
          ${can() ? `<div class="mk-bar"><button type="button" class="btn danger" id="mk-reset">Restaurar padrão Lottus</button><span class="mk-spacer"></span>
            <button type="button" class="btn secondary" id="mk-discard" hidden>Descartar alterações</button><button type="submit" class="btn brand" id="mk-save" disabled>Salvar</button></div>` : ''}
        </form></div>`;
    }

    const TABS = [['login', 'Login'], ['relatorio', 'Relatório'], ['email', 'E-mail'], ['portal', 'Portal']];
    function render() {
      if (!alive()) return;
      host.innerHTML = `<div class="stack"><div><h2 class="u-m0">Marca</h2><p class="u-m4t small muted">${can() ? 'A logo e as cores do seu fundo nos relatórios, documentos e e-mails.' : 'Só administradores do fundo alteram a marca.'}</p></div>
        <div class="mk">${formHtml()}
          <aside class="mk-prev card stack" aria-label="Prévia da marca"><div class="row between"><b>Prévia (não salva)</b><span class="small muted">Dados de exemplo</span></div>
            <div class="tabs" role="tablist" aria-label="Telas da prévia">${TABS.map(([k, l]) => `<button type="button" role="tab" id="mk-t-${k}" data-ptab="${k}" aria-controls="mk-panel" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>
            <div id="mk-panel" role="tabpanel" aria-labelledby="mk-t-${tab}" tabindex="0"><div class="mk-stage" id="mk-stage" aria-hidden="true"></div></div></aside></div></div>`;
      B.formInit(host);
      if (!can()) host.querySelectorAll('[data-seg] button').forEach((b) => { b.disabled = true; });
      wire(); sync();
    }

    /* ---------- prévia ---------- */
    function stage() {
      const el = host.querySelector('#mk-stage'); if (!el) return;
      const ok = (h, d) => (HEX.test(h.trim().toLowerCase()) ? h.trim().toLowerCase() : d);
      const prim = ok(st.color_primary, DEF.primary), acc = ok(st.color_accent, DEF.accent);
      const dark = st.dark_mode === 'custom' ? ok(st.color_primary_dark, autoDark(prim)) : autoDark(prim);
      el.style.setProperty('--rosa', prim); el.style.setProperty('--rosa-tint', tintOf(prim)); el.style.setProperty('--mk-accent', acc); el.style.setProperty('--mk-dark', dark);
      const src = (k, fallback) => { const x = S[k]; return x.pending ? x.pending.url : x.removed ? fallback : urlOf(x.path) || fallback; };
      const light = src('light', 'img/logo-rosa.png'), darkLogo = src('dark', 'img/logo-creme.png'), mark = src('mark', 'img/mark-rosa.png');
      const name = st.display_name.trim() || 'Fundo Exemplo', foot = st.footer_text.trim(), from = st.email_from_name.trim() || name;
      const contact = [st.contact_email.trim(), st.contact_phone.trim(), st.website.trim()].filter(Boolean).map(esc).join(' · ');
      const powered = st.show_powered_by ? '<div class="small" style="color:#6b605a">Operado por Lottus Partners</div>' : '';
      const footer = (foot || contact) ? `<div class="mk-foot">${esc(foot)}${foot && contact ? '\n' : ''}${contact}</div>` : '';
      const img = (u) => `<img class="mk-logo-img" src="${esc(u)}" alt="">`;
      const views = {
        login: `<span class="mk-ex">Exemplo</span>${img(light)}<h4>Acesse sua conta</h4><div class="mk-fake">E-mail</div><div class="mk-fake">Senha</div><div class="mk-btn">Entrar</div><div class="mk-link">Esqueci minha senha</div>${powered}`,
        relatorio: `<span class="mk-ex">Exemplo</span><div class="mk-band">${img(light)}<h4 style="margin-top:8px">Relatório da carteira · ${esc(name)}</h4></div>
          <div class="row between"><span>Carteira a receber</span><b>R$ 1.250.000,00</b></div><div class="row between"><span>Vencidos</span><b>R$ 18.400,00</b></div><div class="mk-tag">Posição em 30/11/2026</div>${footer}${powered}`,
        email: `<span class="mk-ex">Exemplo</span><div class="small"><b>De:</b> ${esc(from)}<br><b>Assunto:</b> Vencimentos da semana</div><div class="mk-mail">${img(light)}<h4>Olá, Empresa Exemplo</h4><div>Você tem 2 parcelas vencendo nesta semana.</div><div class="mk-btn">Ver parcelas</div>${footer}${powered}</div>`,
        portal: `<span class="mk-ex">Exemplo</span><div class="mk-side">${img(darkLogo)}<div class="row u-g8">${img(mark).replace('class="mk-logo-img"', 'class="mk-logo-img" style="max-width:36px;max-height:36px"')}<b>${esc(name)}</b></div><div class="mk-link">Operações</div><div>Painel</div><div>Configurações</div></div>
          <div><span class="mk-tag">3 para aprovar</span></div><div class="mk-btn">Aprovar</div>${powered}`,
      };
      el.innerHTML = views[tab];
    }

    /* ---------- leitura do formulário, validação e estado dos botões ---------- */
    function readForm() {
      host.querySelectorAll('[data-k]').forEach((i) => { st[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; });
      const dm = host.querySelector('[name=dark_mode]'); if (dm) st.dark_mode = dm.value;
    }
    function sync() {
      if (!alive() || !host.querySelector('#mk-form')) return;
      const errs = validate(st);
      ['display_name', 'color_primary', 'color_accent', 'color_primary_dark', 'footer_text', 'contact_email', 'contact_phone', 'website', 'email_from_name'].forEach((k) => {
        const i = host.querySelector('#mk-' + k), e = host.querySelector('#mk-e-' + k); if (!i || !e) return;
        const msg = errs[k] || (S._server && S._server[k]) || '';
        e.textContent = msg;
        if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
        const h = host.querySelector('#mk-h-' + k); i.setAttribute('aria-describedby', [h && h.id, e.id].filter(Boolean).join(' '));
      });
      const sp = (k, kind) => { const s = host.querySelector('#mk-s-' + k); if (!s) return; s.innerHTML = seal(st[k].trim().toLowerCase(), kind); s.classList.toggle('bad', !!st[k] && !sealOk(st[k].trim().toLowerCase(), kind)); };
      sp('color_primary', 'primary'); sp('color_accent', 'accent'); if (st.dark_mode === 'custom') sp('color_primary_dark', 'dark');
      const cnt = host.querySelector('#mk-cnt'); if (cnt) cnt.textContent = st.footer_text.length;
      const wrap = host.querySelector('#mk-dk-wrap'); if (wrap) wrap.hidden = st.dark_mode !== 'custom';
      const au = host.querySelector('#mk-dk-auto'); if (au) au.hidden = st.dark_mode === 'custom';
      const d = dirty(), bad = Object.keys(errs).length > 0;
      const sv = host.querySelector('#mk-save'); if (sv) sv.disabled = busy || !d || bad;
      const ds = host.querySelector('#mk-discard'); if (ds) { ds.hidden = !d; ds.disabled = busy; }
      const rs = host.querySelector('#mk-reset'); if (rs) rs.disabled = busy || !!data.is_default;
      const note = host.querySelector('#mk-note');
      if (note && !note.dataset.keep) note.innerHTML = data.is_default ? '<div class="note-box">Ainda não há marca do fundo. Os documentos usam a marca Lottus.</div>' : '';
      stage();
    }
    const setErr = (msg) => { const b = host.querySelector('#mk-err'); if (!b) return; b.hidden = !msg; b.textContent = msg || ''; };
    const setBusy = (v) => { busy = v; const f = host.querySelector('#mk-form'); if (f) f.setAttribute('aria-busy', String(v)); const sv = host.querySelector('#mk-save'); if (sv) sv.classList.toggle('loading', v); sync(); };

    function paintSlot(k) {
      const sl = SLOTS.find((s) => s.k === k), box = host.querySelector(`[data-slot="${k}"]`); if (!box) return;
      box.outerHTML = slotHtml(sl);
      const th = host.querySelector(`[data-thumb="${k}"]`);
      if (th && !S[k].pending) th.addEventListener('load', () => { S[k].dim = `${th.naturalWidth} x ${th.naturalHeight} px`; const m = host.querySelector(`[data-slot="${k}"] .mk-logo-body > .small`); if (m && !S[k].pending) m.textContent = S[k].dim; });
    }

    function wire() {
      const form = host.querySelector('#mk-form');
      SLOTS.forEach((s) => { const th = host.querySelector(`[data-thumb="${s.k}"]`); if (th) th.addEventListener('load', () => { S[s.k].dim = `${th.naturalWidth} x ${th.naturalHeight} px`; const m = host.querySelector(`[data-slot="${s.k}"] .mk-logo-body > .small`); if (m && !S[s.k].pending) m.textContent = S[s.k].dim; }); });
      const touch = () => { if (S._server) S._server = null; readForm(); sync(); };
      form.addEventListener('input', (e) => {
        const p = e.target.dataset && e.target.dataset.pick;
        if (p) { const t = host.querySelector('#mk-' + p); t.value = e.target.value; }
        const k = e.target.dataset && e.target.dataset.k;
        if (k && /^color_/.test(k) && HEX.test(e.target.value.trim().toLowerCase())) { const pk = host.querySelector(`#mk-${k}-pick`); if (pk) pk.value = e.target.value.trim().toLowerCase(); }
        if (e.target.name === 'dark_mode' || e.target.dataset.k || p) touch();
      });
      form.addEventListener('change', (e) => { if (e.target.dataset && e.target.dataset.k) touch(); });
      host.querySelectorAll('[data-seg] button').forEach((b) => b.addEventListener('click', () => { st.dark_mode = host.querySelector('[name=dark_mode]').value; if (st.dark_mode === 'custom' && !HEX.test(st.color_primary_dark)) st.color_primary_dark = autoDark(HEX.test(st.color_primary) ? st.color_primary : DEF.primary); const i = host.querySelector('#mk-color_primary_dark'); if (i && st.dark_mode === 'custom') { i.value = st.color_primary_dark; const pk = host.querySelector('#mk-color_primary_dark-pick'); if (pk) pk.value = st.color_primary_dark; } sync(); }));
      form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
      const ds = host.querySelector('#mk-discard'); if (ds) ds.onclick = () => { pendingUrls(); start(data); const n = host.querySelector('#mk-note'); if (n) delete n.dataset.keep; };
      const rs = host.querySelector('#mk-reset'); if (rs) rs.onclick = reset;
      form.addEventListener('click', (e) => {
        const up = e.target.closest('[data-up]'), rm = e.target.closest('[data-rm]');
        if (up) host.querySelector(`[data-file="${up.dataset.up}"]`).click();
        if (rm) { const k = rm.dataset.rm; if (S[k].pending) URL.revokeObjectURL(S[k].pending.url); S[k].pending = null; S[k].removed = true; S[k].err = ''; paintSlot(k); const b = host.querySelector(`[data-up="${k}"]`); if (b) b.focus(); sync(); }
      });
      form.addEventListener('change', async (e) => {
        const k = e.target.dataset && e.target.dataset.file; if (!k) return;
        const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
        const sl = SLOTS.find((s) => s.k === k);
        try {
          const r = await prepare(file, sl);
          if (!alive()) return;
          if (S[k].pending) URL.revokeObjectURL(S[k].pending.url);
          S[k].pending = { ...r, url: URL.createObjectURL(r.blob), id: uuid() }; S[k].removed = false; S[k].err = '';
        } catch (ex) { S[k].err = ex.message; }       // recusado: a marca anterior não muda
        if (!alive()) return;
        paintSlot(k); const b = host.querySelector(`[data-up="${k}"]`); if (b) b.focus(); sync();
      });
      /* abas da prévia: setas, Home e End */
      const tl = host.querySelector('[role=tablist]');
      const pick = (k, focus) => { tab = k; tl.querySelectorAll('[role=tab]').forEach((b) => { const on = b.dataset.ptab === k; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }); host.querySelector('#mk-panel').setAttribute('aria-labelledby', 'mk-t-' + k); stage(); };
      tl.addEventListener('click', (e) => { const b = e.target.closest('[data-ptab]'); if (b) pick(b.dataset.ptab, false); });
      tl.addEventListener('keydown', (e) => {
        const ks = TABS.map(([k]) => k), i = ks.indexOf(tab);
        const n = e.key === 'ArrowRight' ? (i + 1) % ks.length : e.key === 'ArrowLeft' ? (i + ks.length - 1) % ks.length : e.key === 'Home' ? 0 : e.key === 'End' ? ks.length - 1 : -1;
        if (n >= 0) { e.preventDefault(); pick(ks[n], true); }
      });
    }

    /* ---------- gravar (R11: sobe, grava e só então apaga os antigos) ---------- */
    const removeFiles = async (paths) => { if (!paths.length) return; try { const r = await sb.storage.from(BUCKET).remove(paths); if (r && r.error) console.warn('marca: arquivos antigos não removidos (P-MARCA-07)', paths); } catch (_) { console.warn('marca: arquivos antigos não removidos (P-MARCA-07)', paths); } /* arquivo órfão não quebra a marca */ };
    async function save() {
      if (busy || !can()) return;
      readForm();
      if (Object.keys(validate(st)).length) return sync();
      setErr(''); setBusy(true);
      const up = {}, uploaded = [], failed = [];
      for (const sl of SLOTS) {
        const x = S[sl.k]; if (!x.pending) continue;
        try {
          if (!fid) throw new Error('sem fundo');
          const path = `${fid}/${uuid()}.${x.pending.ext}`;
          const { error } = await sb.storage.from(BUCKET).upload(path, x.pending.blob, { contentType: x.pending.type, upsert: false });
          if (error) throw error;
          up[sl.k] = path; uploaded.push(path);
        } catch (_) { failed.push(sl); x.err = `Não foi possível enviar. ${sl.label} não foi alterada.`; paintSlot(sl.k); }
      }
      const logos = Object.fromEntries(SLOTS.map((sl) => { const x = S[sl.k]; return [sl.k, up[sl.k] || (x.pending ? x.path : x.removed ? null : x.path)]; }));
      const p = canon(st, logos);
      if (failed.length && JSON.stringify(p) === JSON.stringify(canon(stateFrom(data), logosSaved()))) {   // só havia envios, e todos falharam
        const m = `Não foi possível enviar ${failed.length > 1 ? 'os arquivos' : 'o arquivo'}. A marca não foi alterada.`;
        setErr(m); toast(m, true); setBusy(false); return;
      }
      let res;
      try { res = await rpc('partners_brand_save', { p }); }
      catch (e) {
        await removeFiles(uploaded);                       // não ficam arquivos soltos
        SLOTS.forEach((sl) => { if (up[sl.k]) paintSlot(sl.k); });
        const c = codeOf(e), m = msgOf(e);
        if (c && FIELD_OF[c]) { S._server = { [FIELD_OF[c]]: m }; }
        if (c === 'logo_too_large' || c === 'logo_wrong_type' || c === 'logo_not_found' || c === 'invalid_logo') SLOTS.forEach((sl) => { if (S[sl.k].pending) { S[sl.k].err = m; paintSlot(sl.k); } });
        setErr(m); toast(m, true); setBusy(false); return;
      }
      const old = SLOTS.map((sl) => data[sl.col]).filter((pa, i) => pa && pa !== res[SLOTS[i].col]);
      pendingUrls();
      data = { ...res, can_edit: true, funder_id: data.funder_id };
      await removeFiles(old);
      busy = false;
      start(data);
      if (failed.length) {
        const n = host.querySelector('#mk-note'); n.dataset.keep = '1';
        n.innerHTML = `<div class="note-box" role="status">Parte da marca foi salva. Falhou: ${failed.map((s) => s.label.toLowerCase()).join(', ')}.</div>`;
        toast('Parte da marca foi salva.', true);
      } else toast('Marca atualizada.');
    }

    async function reset() {
      if (busy || !can() || data.is_default) return;
      const ok = await B.confirmAction({ title: 'Restaurar padrão Lottus', text: 'Restaurar a marca Lottus? A logo e as cores do fundo serão removidas.', confirmLabel: 'Restaurar', danger: true });
      if (ok == null) return;
      setErr(''); setBusy(true);
      try {
        const res = await rpc('partners_brand_reset');
        pendingUrls();
        const gone = Array.isArray(res.removed_paths) ? res.removed_paths.filter((x) => RE_PATH.test(x)) : [];
        data = { ...res, can_edit: true, funder_id: data.funder_id };
        await removeFiles(gone);
        busy = false; start(data); toast('Marca restaurada para o padrão Lottus.');
      } catch (e) { const m = msgOf(e); setErr(m); toast(m, true); setBusy(false); }
    }

    function start(d) {
      data = d; st = stateFrom(d); S = slotsFrom(d); S._server = null;
      baseline = JSON.stringify(canon(st, logosSaved()));
      render();
    }

    /* ---------- carregar ---------- */
    async function load() {
      host.innerHTML = '<div class="card stack" aria-busy="true"><h2 class="u-m0">Marca</h2><div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando a marca…</div><div class="rj-skel" aria-hidden="true"></div></div>';
      try {
        const d = await rpc('partners_brand_get');
        if (!alive()) return;
        if (d && d.funder_id) fid = d.funder_id;
        data = { ...d, funder_id: fid };
        start(data);
      } catch (e) {
        if (!alive()) return;
        host.innerHTML = '<div class="card stack"><h2 class="u-m0">Marca</h2><div class="error-box" role="alert">Não foi possível carregar a marca.</div><div><button type="button" class="btn secondary" id="mk-retry">Tentar de novo</button></div></div>';
        host.querySelector('#mk-retry').onclick = load;
      }
    }
    await load();
  }

  B.marca = { pane };
})();
