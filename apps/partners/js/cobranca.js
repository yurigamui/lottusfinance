/* Lottus Partners — Cobrança: parcelas a receber do fundo, baixa e lembretes */
(function () {
  'use strict';
  const B = window.BO;
  const { rpc, esc, brl, date, run, closeModal } = B;
  const { head, tabs, onTabs, empty } = B.ui;
  const TABS = [['open', 'Em aberto'], ['overdue', 'Vencidas'], ['next7', 'Próximos 7 dias'], ['paid', 'Pagas'], ['all', 'Tudo']];
  const INSTR = { cessao: 'Cessão', nota_comercial: 'Nota comercial', ccb: 'CCB', confissao_divida: 'Confissão de dívida', fluxo_futuro: 'Fluxo futuro' };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const { today } = B;
  /* Nota comercial e CCB: o devedor é o próprio cedente (o sacado interno é só um código) */
  /* Nota comercial e CCB: parte da parcela que é principal (o resto é juros). Em bullet, só a última parcela tem principal. */
  const prinOf = (x) => (['nota_comercial', 'ccb'].includes(x.instrument) && x.initial != null ? Math.max(0, Math.min(Number(x.amount), Number(x.initial))) : Number(x.amount));
  const sacOf = (x) => (['nota_comercial', 'ccb'].includes(x.instrument) ? x.cedente : x.sacado);

  /* Baixa: parcelas em aberto + créditos do extrato do banco (data da transação; diferença vira juros recebidos ou desconto concedido) */
  /* Conta em que o valor entrou: o lançamento do recebimento sai nela (e não em "Bancos a identificar") */
  const accField = (accounts, nm = 'rc_acc') => (accounts && accounts.length ? `<div class="field" id="${nm === 'rc_acc' ? 'rc-acc' : 'rc-acc2'}"><label>Em qual conta recebeu?</label><select class="input" name="${nm}">${accounts.length > 1 ? '<option value="">Selecione…</option>' : ''}${accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></div>` : '');
  const readAcc = (f, nm = 'rc_acc') => { const e = f.querySelector(`[name=${nm}]`); if (!e) return null; if (!e.value) { B.fieldError(e, 'Informe a conta em que o valor entrou'); return undefined; } return e.value; };
  async function baixa(items, done, ffs = []) {
    const accounts = await rpc('partner_bank_accounts').catch(() => []);
    const total = items.reduce((t, x) => t + Number(x.amount), 0) + ffs.reduce((t, x) => t + Number(x.balance || x.amount || 0), 0);
    const box = B.drawer({ title: 'Registrar recebimento', subtitle: `${items.length ? `${items.length} ${items.length === 1 ? 'parcela' : 'parcelas'}` : ''}${items.length && ffs.length ? ' + ' : ''}${ffs.length ? `${ffs.length} ${ffs.length === 1 ? 'fluxo futuro' : 'fluxos futuros'}` : ''} · ${brl(total)}`,
      body: `<form id="bf" novalidate>
        <div class="fsec" id="bx-vals">${items.map((x, i) => `<div class="bx-item" data-i="${i}">${items.length > 1 ? `<div class="bx-who"><b>${esc(sacOf(x))}</b> <span class="small muted">parcela ${esc(x.parcela)}${x.parcelas_total ? '/' + esc(x.parcelas_total) : ''}</span></div>` : ''}
          <div class="bx-grid">
            <div class="field"><label>Principal</label>${B.affix(`<input class="input" name="pr${i}" data-mask="money" inputmode="decimal" value="${esc(B.mask.fmtMoney(prinOf(x)))}">`, { pre: 'R$' })}</div>
            <div class="field"><label>Juros</label>${B.affix(`<input class="input" name="ju${i}" data-mask="money" inputmode="decimal" value="${esc(B.mask.fmtMoney(Math.round((Number(x.amount) - prinOf(x)) * 100) / 100))}">`, { pre: 'R$' })}</div>
            <div class="field"><label>Multa</label>${B.affix(`<input class="input" name="mu${i}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field"><label>Mora</label>${B.affix(`<input class="input" name="mo${i}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field bx-total"><label>Total</label><div class="bx-ro bx-tot" data-tot="${i}">R$ 0,00</div></div></div></div>`).join('')}
          </div>
        ${ffs.length ? `<div class="fsec" id="bx-ff"><h3>Fluxo futuro</h3>${ffs.map((x, j) => `<div class="bx-item" data-j="${j}"><div class="bx-who"><b>${esc(x.cedente)}</b> <span class="small muted">${esc(x.op_code || 'Fluxo futuro')} · saldo ${brl(x.balance)}</span></div>
          <div class="bx-grid">
            <div class="field"><label>Principal</label>${B.affix(`<input class="input" name="fpr${j}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field"><label>Juros</label>${B.affix(`<input class="input" name="fju${j}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field"><label>Multa</label>${B.affix(`<input class="input" name="fmu${j}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field"><label>Mora</label>${B.affix(`<input class="input" name="fmo${j}" data-mask="money" inputmode="decimal" value="0,00">`, { pre: 'R$' })}</div>
            <div class="field bx-total"><label>Total</label><div class="bx-ro bx-tot" data-ftot="${j}">R$ 0,00</div></div></div></div>`).join('')}<div class="small muted">No fluxo futuro o valor abate primeiro os juros.</div></div>` : ''}
        <div class="note-box small" id="pay-total"${items.length + ffs.length > 1 ? '' : ' hidden'}></div>
        <div class="fsec" id="bx-manual">${accField(accounts)}<h3>Data do recebimento</h3><input class="input" name="paid_on" data-mask="date" value="${esc(B.mask.toBr(today()))}"></div>
        ${items.length === 1 && !ffs.length ? '<details class="adv-box" id="bx-more"><summary>Receber só uma parte</summary>' : ''}
        ${items.length === 1 && !ffs.length ? `<div class="fsec" id="bx-part"><h3>Recebimento parcial</h3>
          <label class="small" style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><input type="checkbox" id="pt-on"> Recebi só uma parte: o saldo continua em aberto</label>
          <div id="pt-box" hidden><div class="small muted" style="margin-bottom:6px">O valor recebido abate primeiro multa, mora e juros; o que sobrar abate o principal. A parcela só fecha quando o saldo zera.</div>
            <div class="grid-2"><div class="field"><label>Valor recebido</label>${B.affix('<input class="input" name="pt_amount" data-mask="money" inputmode="decimal" placeholder="0,00">', { pre: 'R$' })}</div>
            <div class="field"><label>Data do recebimento</label><input class="input" name="pt_on" data-mask="date" value="${esc(B.mask.toBr(today()))}"></div></div>
            ${accField(accounts, 'pt_acc')}
            <div class="note-box small" id="pt-prev" hidden></div></div>
          <div id="pt-hist" class="small" style="margin-top:6px"></div></div>` : ''}
        ${items.length === 1 && !ffs.length ? '</details>' : ''}
        <div class="error-box" id="bf-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok">Registrar recebimento</button>' });
    let payoffTotal = null;
    /* Valores da baixa: principal e juros editáveis; multa e mora calculadas pelo sistema; total = soma */
    const num = (n) => B.mask.parse(bf0().elements[n].value) || 0;
    const bf0 = () => box.querySelector('#bf');
    const calc = {};
    const ffTotal = (j) => Math.round((num('fpr' + j) + num('fju' + j) + num('fmu' + j) + num('fmo' + j)) * 100) / 100;
    const rowTotal = (i) => Math.round((num('pr' + i) + num('ju' + i) + num('mu' + i) + num('mo' + i)) * 100) / 100;
    const refreshVals = () => {
      let sum = 0;
      items.forEach((x, i) => { const t = rowTotal(i); sum += t; const el = box.querySelector(`[data-tot="${i}"]`); if (el) el.textContent = brl(t); });
      ffs.forEach((x, j) => { const t = ffTotal(j); sum += t; const el = box.querySelector(`[data-ftot="${j}"]`); if (el) el.textContent = brl(t); });
      const pt = box.querySelector('#pay-total'); if (pt) pt.innerHTML = `Total a receber: <b>${brl(Math.round(sum * 100) / 100)}</b>`;
      return Math.round(sum * 100) / 100;
    };
    items.forEach((x, i) => ['pr' + i, 'ju' + i, 'mu' + i, 'mo' + i].forEach((n) => { const el = bf0().elements[n]; el.addEventListener('input', refreshVals); el.addEventListener('change', refreshVals); }));
    ffs.forEach((x, j) => ['fpr' + j, 'fju' + j, 'fmu' + j, 'fmo' + j].forEach((n) => { const el = bf0().elements[n]; el.addEventListener('input', (e) => { e.target.dataset.touched = '1'; refreshVals(); }); el.addEventListener('change', refreshVals); }));
    refreshVals();
    /* Fluxo futuro: principal e juros sugeridos pela cotação na data do recebimento (juros primeiro) */
    const loadFfQuotes = () => {
      const d = B.mask.iso(bf0().elements.paid_on);
      if (!ffs.length || !d || d > today()) return;
      ffs.forEach((x, j) => rpc('partner_ff_quote', { p_op: x.operation_id, p_on: d }).then((q) => {
        const set = (n, v) => { const f = bf0().elements[n]; if (!f.dataset.touched) f.value = B.mask.fmtMoney(Math.round(v * 100) / 100); };
        set('fpr' + j, Number(q.principal) || 0); set('fju' + j, Number(q.interest) || 0); refreshVals();
      }).catch(() => { /* sem cotação: informe os valores */ }));
    };
    /* Valor atualizado na data do recebimento: antecipação dá desconto; atraso soma multa e mora até a data */
    let payTimer = null;
    const loadPayoff = () => {
      const d = B.mask.iso(bf0().elements.paid_on);
      if (!d || d > today() || !items.length) return;
      rpc('partner_installments_payoff_at', { p_installments: items.map((x) => x.installment_id), p_asof: d }).then((r) => {
        const by = Object.fromEntries(((r && r.items) || []).map((x) => [x.installment_id, x]));
        items.forEach((x, i) => {
          const c = by[x.installment_id]; if (!c) return;
          const set = (n, v) => { const f = bf0().elements[n]; if (!f.dataset.touched) f.value = B.mask.fmtMoney(Math.round(v * 100) / 100); };
          set('pr' + i, prinOf(x) - (Number(c.discount) || 0)); set('ju' + i, Math.round((Number(x.amount) - prinOf(x)) * 100) / 100); set('mu' + i, Number(c.fine) || 0); set('mo' + i, Number(c.mora) || 0);
        });
        payoffTotal = refreshVals();
      }).catch(() => { /* sem valor atualizado: segue pelo valor das parcelas */ });
    };
    items.forEach((x, i) => ['pr' + i, 'ju' + i, 'mu' + i, 'mo' + i].forEach((n) => bf0().elements[n].addEventListener('input', (e) => { e.target.dataset.touched = '1'; })));
    ['input', 'change'].forEach((ev) => bf0().elements.paid_on.addEventListener(ev, () => { clearTimeout(payTimer); payTimer = setTimeout(() => { loadPayoff(); loadFfQuotes(); }, 250); }));
    loadPayoff(); loadFfQuotes();
    /* Parcial (uma parcela só): saldo atual, histórico, prévia e gravação */
    const one = items.length === 1 ? items[0] : null; let partial = false;
    const ptOn = box.querySelector('#pt-on'), ptBox = box.querySelector('#pt-box'), ptPrev = box.querySelector('#pt-prev'), ptHist = box.querySelector('#pt-hist');
    const bf = box.querySelector('#bf');
    function applyPartialMode() {
      partial = !!(ptOn && ptOn.checked); if (ptBox) ptBox.hidden = !partial;
      const vv = box.querySelector('#bx-vals'); if (vv) vv.hidden = partial; manualEl.hidden = partial; const pt0 = box.querySelector('#pay-total'); if (pt0 && partial) pt0.hidden = true;
      okBtn.textContent = partial ? 'Registrar recebimento parcial' : 'Registrar recebimento';
    }
    async function loadPartials() {
      if (!one) return;
      try {
        const [bal, hist] = await Promise.all([rpc('partner_installments_balance', { p_installments: [one.installment_id] }), rpc('partner_installment_partials', { p_installment: one.installment_id })]);
        const b = ((bal && bal.items) || [])[0]; if (!b) return;
        const h = hist || [];
        if (Number(b.n_partials) > 0) {
          box.querySelector('#bx-more').open = true;
          const vv = box.querySelector('#bx-vals'); if (vv) vv.hidden = true; const mm = box.querySelector('#bx-manual'); if (mm) mm.hidden = true;
          const t = box.querySelector('#pay-total'); if (t) { t.hidden = false; t.innerHTML = `Saldo atualizado hoje: <b>${brl(b.value)}</b> <span class="muted">· já recebido ${brl(b.paid_total)} em ${b.n_partials} ${Number(b.n_partials) === 1 ? 'parcial' : 'parciais'}</span>`; }
          payoffTotal = Number(b.value);
        }
        ptHist.innerHTML = h.length ? `<div class="muted" style="margin-bottom:4px">Recebimentos parciais</div>${h.map((x, i) => `<div style="display:flex;gap:8px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--line, #e5e5e5)"><div style="min-width:0"><b>${brl(x.amount)}</b> <span class="muted">em ${esc(date(x.paid_on))}</span><div class="small muted">encargos ${brl(x.applied_charges)} · principal ${brl(x.applied_principal)}</div></div>${i === h.length - 1 ? `<button type="button" class="btn sm secondary" data-undo="${esc(x.id)}">Desfazer</button>` : ''}</div>`).join('')}` : '';
        ptHist.querySelectorAll('[data-undo]').forEach((u) => (u.onclick = async () => {
          const ok = await B.confirmAction({ title: 'Desfazer recebimento parcial', text: 'O último recebimento parcial será apagado e o saldo volta ao que era antes. Use só se foi lançado por engano.', confirmLabel: 'Desfazer' });
          if (!ok) return;
          try { await run(u, () => rpc('partner_baixa_parcial_undo', { p_partial: u.dataset.undo }), 'Recebimento parcial desfeito'); closeModal(); done(); } catch (e) { const er = box.querySelector('#bf-err'); er.hidden = false; er.textContent = B.message(e); }
        }));
      } catch (e) { /* sem saldo: a baixa segue pelo valor das parcelas */ }
    }
    let ptTimer = null;
    function previewPartial() {
      if (!partial || !ptPrev) return; clearTimeout(ptTimer);
      ptTimer = setTimeout(async () => {
        const amt = B.mask.parse(bf.pt_amount.value) || 0, d = B.mask.iso(bf.pt_on);
        if (!(amt > 0) || !d) { ptPrev.hidden = true; return; }
        try {
          const r = await rpc('partner_baixa_parcial_preview', { p_installment: one.installment_id, p_amount: amt, p_paid_on: d });
          const a = r.after || {}; ptPrev.hidden = false;
          ptPrev.innerHTML = Number(a.value) <= 0.01 ? '<b>Quita a parcela.</b>' : `Saldo depois deste recebimento: <b>${brl(a.value)}</b> <span class="muted">(principal ${brl(a.principal_open)}${Number(a.charges_open) > 0 ? ' + encargos ' + brl(a.charges_open) : ''})</span>`;
        } catch (e) { ptPrev.hidden = false; ptPrev.innerHTML = `<span class="bad">${esc(B.message(e))}</span>`; }
      }, 250);
    }
    if (ptOn) { ptOn.onchange = () => { applyPartialMode(); previewPartial(); }; ['pt_amount', 'pt_on'].forEach((n) => { bf[n].addEventListener('input', previewPartial); bf[n].addEventListener('change', previewPartial); }); loadPartials(); }
    const manualEl = box.querySelector('#bx-manual'), okBtn = box.querySelector('[data-act=ok]');
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    okBtn.onclick = async (ev) => {
      const f = box.querySelector('#bf'), err = box.querySelector('#bf-err');
      err.hidden = true;
      try {
        if (partial) {
          const amt = B.mask.parse(f.pt_amount.value) || 0, d = B.mask.iso(f.pt_on);
          if (!(amt > 0)) { B.fieldError(f.pt_amount, 'Informe o valor recebido'); return; }
          if (!d || d > today()) { B.fieldError(f.pt_on, 'Use uma data até hoje'); return; }
          const pacc = readAcc(f, 'pt_acc'); if (pacc === undefined) return;
          await run(ev.currentTarget, () => rpc('partner_baixa_parcial', { p_op: one.operation_id, p_installment: one.installment_id, p_amount: amt, p_paid_on: d, ...(pacc ? { p_account: pacc } : {}) }), 'Recebimento parcial registrado');
        } else {
          /* parcela com recebimento parcial: o recebimento total usaria o valor cheio; o restante deve ser registrado como parcial até zerar o saldo */
          const bal = items.length ? await rpc('partner_installments_balance', { p_installments: items.map((x) => x.installment_id) }).catch(() => null) : null;
          if (bal && (bal.items || []).some((b) => Number(b.n_partials) > 0)) { err.hidden = false; err.textContent = 'Há parcela com recebimento parcial. Registre o recebimento de uma parcela por vez, marcando "Recebi só uma parte" e informando o valor do saldo: a parcela fecha quando o saldo zera.'; return; }
          const d = B.mask.iso(f.paid_on);
          if (!d || d > today()) { B.fieldError(f.paid_on, 'Use uma data até hoje'); return; }
          const byOp = {}; items.forEach((x, i) => { (byOp[x.operation_id] = byOp[x.operation_id] || []).push({ installment_id: x.installment_id, amount: rowTotal(i) }); });
          if (items.some((x, i) => !(rowTotal(i) > 0))) { err.hidden = false; err.textContent = 'O valor total de cada parcela precisa ser maior que zero.'; return; }
          const acc = readAcc(f); if (acc === undefined) return;
          if (ffs.some((x, j) => !(ffTotal(j) > 0))) { err.hidden = false; err.textContent = 'O valor total de cada fluxo futuro precisa ser maior que zero.'; return; }
          await run(ev.currentTarget, async () => {
            for (const [op, its] of Object.entries(byOp)) await rpc('partner_mark_received_v2', { p_id: op, p_items: its, p_paid_on: d, ...(acc ? { p_account: acc } : {}) });
            for (let j = 0; j < ffs.length; j++) await rpc('partner_ff_receive_manual', { p_op: ffs[j].operation_id, p_paid_on: d, p_principal: num('fpr' + j), p_interest: num('fju' + j), p_fine: num('fmu' + j), p_mora: num('fmo' + j), ...(acc ? { p_account: acc } : {}) });
          }, 'Recebimento registrado');
        }
        closeModal(); done();
      } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  }

  /* Confissão de dívida: reúne parcelas em aberto de um cedente numa nova operação */
  async function confissao(done) {
    const d = await rpc('partner_receivables', { p_view: 'open' });
    const open = d.items.filter((x) => x.status !== 'paid' && x.status !== 'cancelled');
    const byCed = {}; open.forEach((x) => { (byCed[x.cedente] = byCed[x.cedente] || {}); const o = (byCed[x.cedente][x.operation_id] = byCed[x.cedente][x.operation_id] || { id: x.operation_id, doc: x.document, n: 0, sum: 0, first: x.due_date, over: 0 }); o.n++; o.sum += Number(x.amount); if (String(x.due_date) < o.first) o.first = x.due_date; if (x.status === 'overdue') o.over++; });
    const ceds = Object.keys(byCed).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const box = B.drawer({ title: 'Confissão de dívida', subtitle: 'Reúne parcelas em aberto de um cedente numa nova operação. As parcelas originais são baixadas por novação.',
      body: `<form id="cf" novalidate>
        <div class="field"><label>Cedente</label><select class="input" name="ced"><option value="">Selecione…</option>${ceds.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
        <div class="fsec"><h3>Operações incluídas</h3><div id="cf-ops" class="small muted">Escolha o cedente.</div></div>
        <div class="fsec"><h3>Valores</h3><div class="grid-2"><div class="field"><label>Encargos (multa/juros) <span class="small muted">somados</span></label>${B.affix('<input class="input" name="charges" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div>
          <div class="field"><label>Desconto <span class="small muted">subtraído</span></label>${B.affix('<input class="input" name="discount" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div></div></div>
        <div class="fsec"><h3>Pagamento da confissão</h3><div class="grid-2"><div class="field"><label>Nº de parcelas</label><input class="input" name="n" inputmode="numeric" value="6"></div>
          <div class="field"><label>Periodicidade</label><select class="input" name="freq"><option value="monthly">Mensal</option><option value="weekly">Semanal</option></select></div></div>
          <div class="grid-2"><div class="field"><label>1º vencimento</label><input class="input" name="first" data-mask="date" value="${esc(B.mask.toBr(new Date(Date.parse(today() + 'T12:00:00') + 30 * 864e5).toISOString().slice(0, 10)))}"></div>
          <div class="field"><label>Juros ao mês (%)</label><input class="input" name="rate" inputmode="decimal" value="0"></div></div></div>
        <div class="field"><label>Observação <span class="small muted">(opcional)</span></label><input class="input" name="note" maxlength="200" autocomplete="off"></div>
        <div id="cf-prev" class="note-box small" hidden></div><div class="error-box" id="cf-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok">Gerar confissão</button>' });
    B.formInit(box); B.mask.attach(box);
    const f = box.querySelector('#cf'), err = box.querySelector('#cf-err'), prev = box.querySelector('#cf-prev');
    const picked = () => [...box.querySelectorAll('[data-cop]:checked')].map((c) => c.dataset.cop);
    const payload = () => ({ op_ids: picked(), installments: parseInt(f.n.value, 10) || 0, frequency: f.freq.value, first_due: B.mask.iso(f.first) || '', monthly_rate: (parseFloat(String(f.rate.value).replace(',', '.')) || 0) / 100, charges: B.mask.parse(f.charges.value) || 0, discount: B.mask.parse(f.discount.value) || 0, note: f.note.value.trim() });
    let tm; const refresh = () => { clearTimeout(tm); tm = setTimeout(async () => {
      const p = payload(); if (!p.op_ids.length) { prev.hidden = true; return; }
      try { const r = await rpc('partner_confissao_preview', { p }); prev.hidden = false;
        prev.innerHTML = `Saldo em aberto: <b>${brl(r.saldo)}</b> · Valor da confissão: <b>${brl(r.principal)}</b>${(r.schedule || []).length ? `<div style="margin-top:6px">${r.schedule.map((s) => `${s.n}ª · ${esc(date(s.due_date))} · <b>${brl(s.amount)}</b>`).join('<br>')}</div>` : ''}`; } catch (e) { prev.hidden = false; prev.textContent = B.message(e); } }, 300); };
    f.ced.onchange = () => {
      const ops = Object.values(byCed[f.ced.value] || {}).sort((a, b2) => String(a.first).localeCompare(String(b2.first)));
      box.querySelector('#cf-ops').innerHTML = ops.length ? ops.map((o) => `<label style="display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--line)"><input type="checkbox" data-cop="${esc(o.id)}" checked><span class="grow"><b>${esc(o.doc || 'Operação')}</b><span class="small muted"> · ${o.n} parcela(s) em aberto · 1º venc. ${esc(date(o.first))}${o.over ? ` · <span style="color:var(--danger)">${o.over} vencida(s)</span>` : ''}</span></span><b>${brl(o.sum)}</b></label>`).join('') : '<span class="small muted">Escolha o cedente.</span>';
      box.querySelectorAll('[data-cop]').forEach((c) => (c.onchange = refresh)); refresh();
    };
    ['charges', 'discount', 'n', 'freq', 'first', 'rate'].forEach((k) => { f[k].addEventListener('input', refresh); f[k].addEventListener('change', refresh); });
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    box.querySelector('[data-act=ok]').onclick = async (ev) => {
      err.hidden = true; const p = payload(), bad = (t) => { err.hidden = false; err.textContent = t; };
      if (!p.op_ids.length) return bad('Selecione ao menos uma operação.');
      if (p.installments < 1 || p.installments > 120) return bad('Informe o número de parcelas (1 a 120).');
      if (!p.first_due || p.first_due < today()) return bad('O 1º vencimento deve ser hoje ou depois.');
      const ok = await B.confirmAction({ title: 'Gerar confissão de dívida', text: 'As parcelas em aberto das operações selecionadas serão baixadas por novação e a nova operação será criada. Isso não pode ser desfeito por aqui.', confirmLabel: 'Gerar confissão' });
      if (ok == null) return;
      try { await run(ev.currentTarget, () => rpc('partner_confissao_create', { p }), 'Confissão de dívida criada'); closeModal(); done(); } catch (e) { bad(B.message(e)); }
    };
  }

  /* Barras comparativas (substitui textos de resumo): rows = [{ l, segs:[{ v, c, n }], t }] */
  const bars = (rows) => { const mx = Math.max(1, ...rows.map((r) => r.segs.reduce((t, x) => t + Math.max(0, x.v), 0)));
    return `<div class="cmp">${rows.map((r) => `<div class="cmp-row"><div class="cmp-l">${esc(r.l)}</div><div class="cmp-b">${r.segs.map((x) => (x.v > 0 ? `<i class="c-${x.c}" style="width:${(x.v / mx * 100).toFixed(2)}%" title="${esc(x.n || '')}"></i>` : '')).join('')}</div><div class="cmp-t">${r.t}</div></div>`).join('')}
      <div class="cmp-lg">${[...new Map(rows.flatMap((r) => r.segs).filter((x) => x.n && x.v > 0).map((x) => [x.n, x])).values()].map((x) => `<span><i class="c-${x.c}"></i>${esc(x.n)}</span>`).join('')}</div></div>`; };
  B.bars = bars;

  B.baixaParcelas = baixa;

  /* Fluxo futuro: mesma tela dos demais tipos (data, principal, juros, multa e mora; pode ser só uma parte).
     O valor abate primeiro os juros do saldo; multa e mora entram como receita de juros. */
  B.ffReceive = async (ff, done) => {
    const accounts = await rpc('partner_bank_accounts').catch(() => []);
    const box = B.drawer({ title: 'Registrar recebimento', subtitle: `Saldo atualizado hoje: ${brl(ff.balance)}`,
      body: `<form id="fr" novalidate>
        <div class="fsec"><div class="bx-grid">
          <div class="field"><label>Principal</label>${B.affix('<input class="input" name="pr" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div>
          <div class="field"><label>Juros</label>${B.affix('<input class="input" name="ju" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div>
          <div class="field"><label>Multa</label>${B.affix('<input class="input" name="mu" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div>
          <div class="field"><label>Mora</label>${B.affix('<input class="input" name="mo" data-mask="money" inputmode="decimal" value="0,00">', { pre: 'R$' })}</div>
          <div class="field bx-total"><label>Total</label><div class="bx-ro bx-tot" id="fr-tot">R$ 0,00</div></div></div></div>
        <div class="fsec">${accField(accounts)}<h3>Data do recebimento</h3><input class="input" name="paid_on" data-mask="date" value="${esc(B.mask.toBr(today()))}"></div>
        <label class="small" style="display:flex;gap:6px;align-items:center;margin:8px 0"><input type="checkbox" id="fr-part"> Quitação parcial: o saldo continua em aberto</label>
        <div class="note-box small" id="fr-note"></div>
        <div class="error-box" id="fr-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok" disabled>Registrar recebimento</button>' });
    B.mask.attach(box);
    const f = box.querySelector('#fr'), okBtn = box.querySelector('[data-act=ok]'), err = box.querySelector('#fr-err'), note = box.querySelector('#fr-note'), totEl = box.querySelector('#fr-tot');
    const num = (n) => B.mask.parse(f[n].value) || 0, setv = (n, v) => { f[n].value = B.mask.fmtMoney(Math.round(v * 100) / 100); };
    let q = null, tq = null;
    const total = () => Math.round((num('pr') + num('ju') + num('mu') + num('mo')) * 100) / 100;
    const refresh = () => {
      totEl.textContent = brl(total()); err.hidden = true;
      if (!q) { okBtn.disabled = true; return; }
      const part = Math.round((num('pr') + num('ju')) * 100) / 100, rest = Math.round((q.balance - part) * 100) / 100;
      const partOn = box.querySelector('#fr-part').checked;
      note.innerHTML = rest < -0.01 ? '<span class="bad">O valor de principal e juros passa do saldo atualizado.</span>' : Math.abs(rest) <= 0.01 ? '<b>Quita a operação.</b>' : partOn ? `Saldo depois deste recebimento: <b>${brl(rest)}</b>` : `<b>Baixa a operação.</b> O saldo de ${brl(rest)} será lançado como desconto concedido.`;
      note.innerHTML += ' <span class="muted">· No fluxo futuro o valor abate primeiro os juros.</span>';
      okBtn.disabled = !(total() > 0) || rest < -0.01;
    };
    const load = async (full) => {
      const d = B.mask.iso(f.paid_on); if (!d || d > today()) { q = null; refresh(); return; }
      try { q = await rpc('partner_ff_quote', { p_op: ff.operation_id, p_on: d }); } catch (e) { q = null; note.textContent = B.message(e); okBtn.disabled = true; return; }
      if (full) { setv('pr', q.principal); setv('ju', q.interest); setv('mu', 0); setv('mo', 0); }
      refresh();
    };
    /* ao editar principal ou juros, o total entre os dois é mantido e a divisão segue a regra (juros primeiro) */
    const normalize = () => { if (!q) return; const t = Math.round((num('pr') + num('ju')) * 100) / 100, ip = Math.min(t, Number(q.interest)); setv('ju', ip); setv('pr', t - ip); };
    f.paid_on.addEventListener('change', () => load(true)); f.paid_on.addEventListener('blur', () => load(true));
    ['pr', 'ju'].forEach((n) => { f[n].addEventListener('input', refresh); f[n].addEventListener('change', () => { normalize(); refresh(); }); });
    ['mu', 'mo'].forEach((n) => { f[n].addEventListener('input', refresh); f[n].addEventListener('change', refresh); });
    box.querySelector('#fr-part').addEventListener('change', refresh);
    load(true);
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    okBtn.onclick = async (ev) => {
      const d = B.mask.iso(f.paid_on);
      if (!d || d > today()) { B.fieldError(f.paid_on, 'Use uma data até hoje'); return; }
      const acc = readAcc(f); if (acc === undefined) return;
      try { await run(ev.currentTarget, () => rpc('partner_ff_receive_manual', { p_op: ff.operation_id, p_paid_on: d, p_principal: num('pr'), p_interest: num('ju'), p_fine: num('mu'), p_mora: num('mo'), p_partial: box.querySelector('#fr-part').checked, ...(acc ? { p_account: acc } : {}) }), 'Recebimento registrado'); closeModal(); done(); }
      catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  };
  const cf = { cedente: '', sacado: '', instrument: '', series: '', from: '', to: '' };

  B.views.cobranca = async (el, [rawTab], me) => {
    const tab = TABS.some(([k]) => k === rawTab) ? rawTab : 'open';
    const canBaixa = me.can_sign !== false;
    const [d, ffItems] = await Promise.all([rpc('partner_receivables', { p_view: tab }), ['open', 'paid', 'all'].includes(tab) ? rpc('partner_receivables_ff', { p_view: tab }).catch(() => { B.toast('Não foi possível carregar as cobranças de fluxo futuro agora. Os valores a receber acima podem estar incompletos; recarregue a página.', true); return []; }) : Promise.resolve([])]);
    const ffl = Array.isArray(ffItems) ? ffItems : [];
    d.items = (d.items || []).concat(ffl);
    const t = Object.assign({}, d.totals || {});
    if (tab === 'open') { t.open = Number(t.open || 0) + ffl.reduce((n, x) => n + Number(x.amount || 0), 0); t.open_count = Number(t.open_count || 0) + ffl.length; }
    const kpi = (l, v, sub, bad) => `<div class="card kpi${bad && Number(v) > 0 ? ' alert' : ''}"><span class="lbl">${l}</span><span class="big">${brl(v)}</span>${sub ? `<span class="small muted">${sub}</span>` : ''}</div>`;
    el.innerHTML = head('Cobrança', 'Parcelas a receber das operações pagas pelo fundo') + `<div class="kpis">${kpi('A receber', t.open, `${t.open_count} ${t.open_count === 1 ? 'parcela' : 'parcelas'}`)}${kpi('Vencido', t.overdue, `${t.overdue_count} ${t.overdue_count === 1 ? 'parcela' : 'parcelas'}`, true)}${kpi('Vence em 7 dias', t.next7)}${kpi('Recebido em 30 dias', t.received30)}</div>`
      + '<div class="ops-bar" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:12px">' + tabs(TABS, tab) + '<input class="input search" style="flex:0 1 320px;width:auto;min-width:160px" id="q" type="search" placeholder="Buscar sacado, cedente, operação ou CNPJ" aria-label="Buscar"><span id="sel" class="small muted"></span><button class="btn sm" id="bulk" hidden>Registrar recebimento das selecionadas</button>' + '</div><div id="list"></div>';
    const uniq = (k) => [...new Set(d.items.map((x) => (k === 'sacado' ? sacOf(x) : x[k])).filter(Boolean))].sort((a, b2) => String(a).localeCompare(String(b2), 'pt-BR')).map((v) => [v, k === 'instrument' ? (INSTR[v] || v) : v]);
    const FIELDS = [{ k: 'op_code', label: 'Operação', type: 'select', all: 'Todas as operações', options: uniq('op_code') }, { k: 'cedente', label: 'Cedente', type: 'select', all: 'Todos os cedentes', options: uniq('cedente') }, { k: 'sacado', label: 'Sacado', type: 'select', all: 'Todos os sacados', options: uniq('sacado') },
      { k: 'instrument', label: 'Tipo de operação', type: 'select', all: 'Todos os tipos', options: uniq('instrument') }, { k: 'series', label: 'Série', type: 'select', all: 'Todas as séries', options: uniq('series') },
      { k: 'due', label: 'Vencimento', type: 'range', future: true }];
    el.querySelector('#list').insertAdjacentHTML('beforebegin', B.ui.filters.html('cobr', FIELDS, cf));
    onTabs(el, (k) => { location.hash = `#/cobranca/${k}`; });
    const reload = () => B.views.cobranca(el, [tab], me);
    const picked = new Set(); const parc = {};
    const pk = (x) => (x.ff ? 'ff:' + x.operation_id : x.installment_id);
    const paint = () => {
      const q = norm(el.querySelector('#q').value), qd = q.replace(/\D/g, '');
      const rows = d.items.filter((x) => (!q || norm(sacOf(x)).includes(q) || norm(x.cedente).includes(q) || norm(x.op_code).includes(q) || (qd && (String(x.sacado_cnpj).includes(qd) || String(x.cedente_cnpj).includes(qd))))
        && (!cf.op_code || x.op_code === cf.op_code) && (!cf.cedente || x.cedente === cf.cedente) && (!cf.sacado || sacOf(x) === cf.sacado) && (!cf.instrument || x.instrument === cf.instrument) && (!cf.series || x.series === cf.series)
        && (!cf.from || String(x.due_date) >= cf.from) && (!cf.to || String(x.due_date) <= cf.to));
      const openRow = (x) => x.status !== 'paid' && x.status !== 'cancelled';
      const pg = B.ui.pager('cobr:' + tab, rows, { unit: rows.length === 1 ? 'cobrança' : 'cobranças', sig: tab + '|' + q + '|' + JSON.stringify(cf), cols: [...(canBaixa ? [null] : []), (x) => x.due_date, (x) => x.op_code || "", (x) => Number(x.parcela || 0), (x) => sacOf(x), (x) => x.cedente, (x) => Number(x.amount || 0)], sum: rows.reduce((t, x) => t + Number(x.amount || 0), 0) });
      el.querySelector('#list').innerHTML = rows.length ? `<div class="card"><table><thead><tr>${canBaixa ? '<th style="width:32px"></th>' : ''}<th>Vencimento</th><th>Operação</th><th class="num">Parcela</th><th>Sacado</th><th>Cedente</th><th class="num">Valor</th><th></th></tr></thead><tbody>
        ${pg.rows.map((x) => `<tr>${canBaixa ? `<td>${openRow(x) ? `<input type="checkbox" data-pick="${esc(pk(x))}" ${picked.has(pk(x)) ? 'checked' : ''} aria-label="Selecionar">` : ''}</td>` : ''}
          <td>${x.ff ? '<span class="muted">—</span>' : `<b>${esc(date(x.due_date))}</b>`}</td>
          <td style="white-space:nowrap;min-width:92px"><b class="mono">${esc(x.op_code || "—")}</b></td>
          <td class="num" style="white-space:nowrap">${x.ff ? '<span class="muted">—</span>' : `${esc(x.parcela)}${x.parcelas_total ? '<span class="muted">/' + esc(x.parcelas_total) + '</span>' : ''}`}</td>
          <td><b>${esc(sacOf(x))}</b></td>
          <td>${esc(x.cedente)}</td>
          <td class="num"><b>${brl(x.amount)}</b>${parc[x.installment_id] ? `<div class="small muted">Parcial · recebido ${brl(parc[x.installment_id].paid_total)} · saldo ${brl(parc[x.installment_id].value)}</div>` : ''}</td>
          <td class="num">${openRow(x) ? `${canBaixa ? (x.ff ? `<button class="btn sm" data-ffr="${esc(x.operation_id)}">Registrar recebimento</button>` : `<button class="btn sm" data-one="${esc(x.installment_id)}">Registrar recebimento</button>`) : ''}` : ''}</td></tr>`).join('')}
        </tbody></table>${pg.bar}</div>` : `<div class="card">${empty(d.items.length ? 'Nada encontrado com esses filtros.' : 'Nenhuma parcela nesta lista.')}</div>`;
      B.ui.pagerBind(el, 'cobr:' + tab, paint);
      el.querySelectorAll('[data-pick]').forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.dataset.pick) : picked.delete(c.dataset.pick); sync(); }));
      el.querySelectorAll('[data-one]').forEach((b) => (b.onclick = () => baixa(d.items.filter((x) => x.installment_id === b.dataset.one), reload)));
      el.querySelectorAll('[data-ffr]').forEach((b) => (b.onclick = () => { const f = d.items.find((x) => x.ff && x.operation_id === b.dataset.ffr); if (f) B.ffReceive({ operation_id: f.operation_id, installment_id: f.installment_id, balance: f.balance }, reload); }));
      sync();
    };
    const sync = () => {
      const n = picked.size, bk = el.querySelector('#bulk');
      bk.hidden = !n; el.querySelector('#sel').textContent = n ? `${n} selecionada(s)` : '';
    };
    el.querySelector('#bulk').onclick = () => {
      const sel = d.items.filter((x) => picked.has(pk(x))), ffSel = sel.filter((x) => x.ff), inst = sel.filter((x) => !x.ff);
      if (ffSel.length === 1 && !inst.length) { const f = ffSel[0]; B.ffReceive({ operation_id: f.operation_id, installment_id: f.installment_id, balance: f.balance }, reload); return; }
      baixa(inst, reload, ffSel);
    };
    el.querySelector('#q').oninput = paint;
    B.ui.filters.bind(el, 'cobr', FIELDS, cf, paint);
    paint();
    /* parcelas com recebimento parcial: mostra o saldo (até 200 parcelas em aberto por consulta; falha não atrapalha a lista) */
    const ids = d.items.filter((x) => x.status !== 'paid' && x.status !== 'cancelled' && !x.ff).slice(0, 200).map((x) => x.installment_id);
    if (ids.length && tab !== 'paid') rpc('partner_installments_balance', { p_installments: ids }).then((r) => {
      let any = false; ((r && r.items) || []).forEach((b) => { if (Number(b.n_partials) > 0) { parc[b.installment_id] = b; any = true; } });
      if (any && el.isConnected) paint();
    }).catch(() => {});
  };
})();
