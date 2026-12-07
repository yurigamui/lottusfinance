/* Lottus Partners — Modelos de contrato (Configurações › Modelos). A central de documentos e a importação de assinados passaram para o Lottus Sign. */
(function () {
  'use strict';
  const B = window.BO;
  const { rpc, esc, run, closeModal, date, confirmAction } = B;
  const { empty } = B.ui;
  const KIND = { contrato_mae: 'Contrato-mãe', termo_cessao: 'Termo de cessão', nota_comercial: 'Nota comercial', ccb: 'CCB', boletim_subscricao: 'Boletim de subscrição', boletim_resgate: 'Boletim de resgate' };
  const VARS = ['cedente_razao', 'cedente_cnpj', 'representante_nome', 'representante_cpf', 'cessionaria_razao', 'cessionaria_cnpj', 'cessionaria_endereco', 'sacado_razao', 'sacado_cnpj',
    'operacao_numero', 'valor_face', 'valor_liquido', 'taxa_mensal', 'numero_parcelas', 'parcelas_tabela', 'serie', 'primeiro_vencimento', 'ultimo_vencimento', 'multa_mora', 'juros_mora', 'foro', 'data_extenso',
    'fundo_razao', 'fundo_cnpj', 'investidor_nome', 'investidor_documento', 'investidor_endereco', 'quantidade', 'pu', 'valor_total', 'valor_bruto', 'iof', 'ir', 'valor_liquido', 'data_resgate'];

  /* Botões de formatação: [id, rótulo, descrição, ação] */
  const FMT = [['b', 'Negrito', 'Negrito (Ctrl+B)', ['i', '**']], ['i', 'Itálico', 'Itálico (Ctrl+I)', ['i', '*']], ['u', 'Sublinhado', 'Sublinhado', ['i', '__']], null,
    ['h1', 'Título', 'Título grande, centralizado', ['l', 'h1']], ['h2', 'Subtítulo', 'Subtítulo', ['l', 'h2']], ['ul', 'Lista', 'Lista com marcadores', ['l', 'ul']], ['ol', 'Lista numerada', 'Lista numerada', ['l', 'ol']], null,
    ['c', 'Centralizar', 'Centralizar o parágrafo', ['l', 'c']], ['r', 'Direita', 'Alinhar à direita', ['l', 'r']], ['j', 'Justificar', 'Justificar o parágrafo', ['l', 'j']], ['l', 'Esquerda', 'Alinhar à esquerda', ['l', 'l']]];

  function editor(t, canEdit, reload) {
    const DM = window.DocMark;
    const bar = canEdit && DM ? `<div class="dm-bar" role="toolbar" aria-label="Formatação do texto">${FMT.map((f) => (f ? `<button type="button" class="btn secondary sm" data-fmt="${f[0]}" aria-label="${f[1]}" title="${f[2]}">${f[1]}</button>` : '<span class="dm-sep" aria-hidden="true"></span>')).join('')}</div><div class="note-box small" id="fmt-note" role="status" hidden>Este modelo agora usa formatação. Documentos já gerados não mudam.</div>` : '';
    const box = B.drawer({ title: KIND[t.kind], subtitle: `Versão ${t.version} · as variáveis entre {{ }} são preenchidas com os dados de cada operação`,
      body: `<form id="tf"><div class="fsec"><h3>Título</h3><input class="input" name="title" value="${esc(t.title)}" ${canEdit ? '' : 'readonly'}></div>
        <div class="fsec"><h3>Texto</h3>${canEdit ? `<div class="chips">${VARS.map((v) => `<button type="button" class="chip" data-var="${v}">${v}</button>`).join('')}</div>` : ''}${bar}
          <textarea class="input doc-edit" name="body" ${canEdit ? '' : 'readonly'}>${esc(t.body)}</textarea></div>
        <div class="fsec" id="prev" style="display:none"><h3>Prévia com dados de exemplo</h3><div class="doc-text" id="prev-t" aria-live="polite"></div></div>
        <div class="note-box small">Modelo-base. Peça para a assessoria jurídica do fundo revisar antes de usar com clientes.</div></form>`,
      foot: `<button class="btn secondary" data-act="preview" type="button" aria-expanded="false">Prévia</button>${canEdit ? '<button class="btn secondary" data-act="reset" type="button">Restaurar padrão</button><button class="btn" data-act="ok">Salvar modelo</button>' : ''}` });
    const f = box.querySelector('#tf'), ta = f.body, sec = box.querySelector('#prev'), pt = box.querySelector('#prev-t'), pbtn = box.querySelector('[data-act=preview]');
    box.querySelectorAll('[data-var]').forEach((c) => (c.onclick = () => { const s = ta.selectionStart, e = ta.selectionEnd, ins = `{{${c.dataset.var}}}`; ta.value = ta.value.slice(0, s) + ins + ta.value.slice(e); ta.focus(); ta.selectionStart = ta.selectionEnd = s + ins.length; ta.dispatchEvent(new Event('input')); }));

    /* Prévia: o servidor preenche as variáveis; o navegador desenha a formatação. Ao digitar, atualiza sozinha (com pausa). */
    let seq = 0, timer = 0;
    const draw = async (btn) => {
      const my = ++seq;
      try {
        const txt = btn ? await run(btn, () => rpc('partner_template_preview', { p_body: ta.value })) : await rpc('partner_template_preview', { p_body: ta.value });
        if (my !== seq) return;
        if (DM) DM.render(pt, txt); else pt.textContent = txt;
      } catch (e) { if (my === seq) pt.textContent = 'Não foi possível montar a prévia agora. ' + B.message(e); }
    };
    pbtn.onclick = async (ev) => {
      if (sec.style.display !== 'none') { sec.style.display = 'none'; pbtn.setAttribute('aria-expanded', 'false'); return; }
      sec.style.display = ''; pbtn.setAttribute('aria-expanded', 'true');
      await draw(ev.currentTarget); sec.scrollIntoView({ behavior: 'smooth' });
    };
    ta.addEventListener('input', () => { if (sec.style.display === 'none') return; clearTimeout(timer); timer = setTimeout(() => draw(null), 700); });
    if (!canEdit) return;

    let usedFmt = DM ? DM.isFmt(ta.value) : false;
    const note = box.querySelector('#fmt-note');
    /* Troca só o trecho que mudou, via execCommand, para o desfazer (Ctrl+Z) do navegador continuar funcionando */
    const apply = (r) => {
      const old = ta.value; if (r.value === old) { ta.setSelectionRange(r.s, r.e); return; }
      let p = 0; while (p < old.length && p < r.value.length && old[p] === r.value[p]) p++;
      let q = 0; while (q < old.length - p && q < r.value.length - p && old[old.length - 1 - q] === r.value[r.value.length - 1 - q]) q++;
      ta.focus(); ta.setSelectionRange(p, old.length - q);
      let ok = false; try { ok = document.execCommand('insertText', false, r.value.slice(p, r.value.length - q)); } catch (_) { ok = false; }
      if (!ok || ta.value !== r.value) { ta.value = r.value; ta.dispatchEvent(new Event('input')); }
      ta.setSelectionRange(r.s, r.e);
    };
    const fmt = (kind) => {
      let v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
      const was = DM.isFmt(v);
      if (!was) { const off = DM.MARK.length + 1; v = DM.ensure(v); s += off; e += off; }
      const a = FMT.find((x) => x && x[0] === kind)[3];
      const res = a[0] === 'i' ? DM.toggleInline(v, s, e, a[1]) : DM.setLine(v, s, e, kind);
      /* sem efeito (nada selecionado e sem palavra sob o cursor): não converte o modelo antigo, só avisa */
      if (res.value === v) { B.toast('Selecione o texto (ou clique numa palavra) para aplicar.'); ta.focus(); return; }
      if (!was && note) note.hidden = false;
      usedFmt = true;
      apply(res);
      ta.focus();
    };
    box.querySelectorAll('[data-fmt]').forEach((b) => (b.onclick = () => fmt(b.dataset.fmt)));
    ta.addEventListener('keydown', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey) return;
      const k = ev.key.toLowerCase();
      if (k === 'b' || k === 'i') { ev.preventDefault(); fmt(k); }
    });

    box.querySelector('[data-act=ok]').onclick = async (ev) => {
      /* o marcador só é acrescentado quando a formatação foi usada: modelos antigos podem ter "# " e "|" da linguagem própria do PDF */
      const body = usedFmt && DM && !DM.isFmt(ta.value) ? DM.ensure(ta.value) : ta.value;
      try { await run(ev.currentTarget, () => rpc('partner_template_save', { p_kind: t.kind, p_title: f.title.value, p_body: body }), 'Modelo salvo'); closeModal(); reload(); } catch (_) { /* já avisado */ }
    };
    box.querySelector('[data-act=reset]').onclick = async (ev) => {
      const ok = await confirmAction({ title: 'Restaurar o modelo padrão', text: 'O texto atual será substituído pelo modelo-base. Documentos já gerados não mudam.', confirmLabel: 'Restaurar' });
      if (ok == null) return;
      try { await run(ev.currentTarget, () => rpc('partner_template_reset', { p_kind: t.kind }), 'Modelo restaurado'); closeModal(); reload(); } catch (_) { /* já avisado */ }
    };
  }


  /* ---------------- Coletas: contrato próprio em PDF ---------------- */
  const signerRow = (s = {}) => `<div class="rep rep-card"><button type="button" class="btn ghost sm rm" data-rm aria-label="Remover">✕</button>
    <div class="field"><label>Nome</label><input class="input" data-r="name" value="${esc(s.name || '')}"></div>
    <div class="fgrid"><div class="field"><label>CPF</label><input class="input" data-r="cpf" data-mask="cpf"></div><div class="field"><label>Celular (opcional)</label><input class="input" data-r="phone" data-mask="phone"></div></div>
    <div class="field"><label>E-mail</label><input class="input" type="email" data-r="email"></div></div>`;
  const readB64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(file); });

  function newCollection(done, preOp) {
    const box = B.drawer({ title: 'Nova coleta de assinaturas', subtitle: 'Envie um PDF seu para assinatura eletrônica.',
      body: `<form id="cf" novalidate>
        <div class="fsec"><h3>Nome da coleta</h3><div><input class="input" name="name" maxlength="120" data-req="Informe o nome da coleta" placeholder="Ex.: Aditivo ao contrato de mútuo – Acme"><div class="u-mt8 help">Aparece como título do e-mail enviado aos signatários.</div></div></div>
        <div class="fsec"><h3>Documento</h3><label class="filebox"><input type="file" name="file" accept="application/pdf,.pdf" hidden><span class="btn secondary sm">Escolher PDF</span><span class="fname" id="fname">Nenhum arquivo escolhido · até 5 MB</span></label></div>
        <div class="fsec"><h3>Operação (opcional)</h3><select class="input" name="op"><option value="">Sem vínculo</option></select><div class="u-mt8 help">Vinculado, o contrato aparece nos Documentos da operação, junto com o contrato-mãe e o termo.</div></div>
        <div class="fsec"><h3>Mensagem (opcional)</h3><textarea class="input" name="message" rows="3" maxlength="500" placeholder="Texto curto que vai junto no e-mail"></textarea></div>
        <div class="fsec"><h3>Quem vai assinar</h3><div id="sg" class="u-grid12">${signerRow()}</div><button type="button" class="linkbtn" id="addsg">+ Adicionar signatário</button></div>
        <div class="error-box" id="cf-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn secondary" data-act="draft">Salvar rascunho</button><button class="btn" data-act="ok">Enviar para assinatura</button>' });
    const f = box.querySelector('#cf'), sg = box.querySelector('#sg'), err = box.querySelector('#cf-err');
    rpc('partner_operations', { p_tab: 'all' }).then((ops) => {
      const money = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      f.op.insertAdjacentHTML('beforeend', (ops || []).filter((o) => o.mine !== false).map((o) => `<option value="${esc(o.id)}">${esc(o.legal_name || 'Operação')} · ${money(o.gross)}${o.created_at ? ' · ' + esc(date(o.created_at)) : ''}</option>`).join(''));
      if (preOp) f.op.value = preOp;
    }).catch(() => { /* sem lista de operações */ });
    f.file.addEventListener('change', () => { const x = f.file.files[0]; box.querySelector('#fname').textContent = x ? `${x.name} · ${(x.size / 1048576).toFixed(1).replace('.', ',')} MB` : 'Nenhum arquivo escolhido · até 5 MB'; });
    const bind = () => sg.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { if (sg.children.length > 1) b.closest('.rep').remove(); }));
    bind();
    box.querySelector('#addsg').onclick = () => { sg.insertAdjacentHTML('beforeend', signerRow()); B.mask.attach(sg); bind(); };
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    const submit = (draft) => async (ev) => {
      const signers = [...sg.querySelectorAll('.rep')].map((r) => Object.fromEntries([...r.querySelectorAll('[data-r]')].map((i) => [i.dataset.r, i.value.trim()])));
      const file = f.file.files[0];
      err.hidden = false;
      if (!f.name.value.trim()) { err.textContent = 'Informe o nome da coleta.'; return; }
      if (!file) { err.textContent = 'Escolha o PDF.'; return; }
      if (file.size > 5 * 1024 * 1024) { err.textContent = B.message('file_too_large'); return; }
      if (signers.some((s) => !s.name || s.cpf.replace(/\D/g, '').length !== 11 || !/^\S+@\S+\.\S+$/.test(s.email || ''))) { err.textContent = 'Cada signatário precisa de nome, CPF e e-mail válidos.'; return; }
      err.hidden = true;
      try {
        const pdf_b64 = await readB64(file);
        const r = await run(ev.currentTarget, () => rpc('partner_collection_create', { p: { name: f.name.value.trim(), filename: file.name, message: f.message.value.trim(), pdf_b64, signers, draft, base: ((window.LOTTUS_CONFIG || {}).signUrl || (window.LOTTUS_CONFIG || {}).partnersUrl) } }), draft ? 'Rascunho salvo' : 'Coleta enviada');
        rpc('partner_signers_register', { p: signers }).catch(() => null);
        if (f.op.value && r && r.id) { try { await rpc('partner_collection_link', { p_id: r.id, p_op: f.op.value }); } catch (_) { B.toast('Contrato criado, mas não consegui vincular à operação. Vincule pela tela da operação.', true); } }
        closeModal(); done(r);
      } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
    box.querySelector('[data-act=ok]').onclick = submit(false);
    box.querySelector('[data-act=draft]').onclick = submit(true);
  }

  /* Modelos de contrato: usados em Configurações › Modelos */
  B.newCollection = newCollection;
  B.contractTemplates = async (host, canEdit) => {
    const reload = () => B.contractTemplates(host, canEdit);
    const head = '<div class="u-g12w row between"><div><h2 class="u-m0">Modelos de contratos</h2><p class="u-lead small muted">Textos usados nos documentos enviados para assinatura. As variáveis entre {{ }} são preenchidas com os dados de cada operação.</p></div></div>';
    host.innerHTML = `<div class="card stack">${head}<div class="small muted" role="status">Carregando os modelos…</div></div>`;
    let list;
    try { list = await rpc('partner_templates_list'); } catch (e) {
      host.innerHTML = `<div class="card stack">${head}<div class="error-box" role="alert">Não foi possível carregar os modelos. ${esc(B.message(e))}</div><div class="u-mt8"><button class="btn secondary" type="button" data-retry>Tentar de novo</button></div></div>`;
      host.querySelector('[data-retry]').onclick = reload; return;
    }
    list = list || [];
    host.innerHTML = list.length ? `<div class="card stack">${head}<div class="stack-sm">${list.map((t) => `<div class="u-ac list-row"><div class="grow"><b>${esc(t.title)}</b><div class="small muted">${esc(KIND[t.kind] || t.kind)} · versão ${esc(t.version)}</div></div><button class="btn secondary sm tpl-btn" type="button" data-k="${esc(t.kind)}" aria-label="${canEdit ? 'Editar' : 'Ver'} o modelo ${esc(t.title)}">${canEdit ? 'Editar' : 'Ver'}</button></div>`).join('')}</div></div>`
      : `<div class="card stack">${head}${empty('Nenhum modelo de contrato cadastrado ainda. Quando o fundo tiver modelos, eles aparecem aqui para edição.')}</div>`;
    host.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => editor(list.find((t) => t.kind === b.dataset.k), canEdit, reload)));
  };
})();
