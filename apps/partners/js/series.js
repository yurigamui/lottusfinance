/* Lottus Partners — Séries (lastro): debêntures e cotas que lastreiam as operações */
(function () {
  'use strict';
  const B = window.BO;
  const { rpc, esc, brl, date, toast, run, closeModal } = B;
  const { head, empty } = B.ui;

  // "1ª", "3" -> "1ª Emissão · 3ª Série" ; "5ª", "Única" -> "5ª Emissão · Série Única" ; aceita também "1ª · 3"
  const serie = (em, se) => {
    if (se === undefined) { const m = String(em || '').split('·').map((t) => t.trim()); em = m[0]; se = m[1] || ''; }
    const e = String(em || '').trim(), t = String(se || '').trim();
    const ee = /^\d+$/.test(e) ? e + 'ª' : e;
    const ss = /^[úu]nica$/i.test(t) ? 'Série Única' : /^\d+$/.test(t) ? t + 'ª Série' : /^\d+ª$/.test(t) ? t + ' Série' : t;
    return [ee ? ee + ' Emissão' : '', ss].filter(Boolean).join(' · ');
  };
  B.serie = serie;

  const IDX = { period: 'No período', manual: 'Manual', cdi: 'CDI', cdi_plus: 'CDI +', ipca: 'IPCA', ipca_plus: 'IPCA +', pre: 'Pré-fixado' };
  const IDX_FORM = { cdi_plus: 'CDI +', ipca_plus: 'IPCA +', pre: 'Pré-fixado', manual: 'Manual' };
  const SPECIES = { quirografaria: 'Quirografária', real: 'Com garantia real', flutuante: 'Com garantia flutuante', subordinada: 'Subordinada' };
  const EMISSIONS = Array.from({ length: 20 }, (_, i) => `${i + 1}ª`);
  const SERIES = ['Única'].concat(Array.from({ length: 20 }, (_, i) => String(i + 1)));
  const PAY = { maturity: 'No vencimento', monthly: 'Mensal', semiannual: 'Semestral', annual: 'Anual' };
  /* Contabilidade da série: periodicidade do lançamento da valorização (D-LOT4-02). A regra "cabe no prazo" também está no servidor (_period_fits); aqui só habilita as opções. */
  const FREQ = [['daily', 'Diária'], ['biweekly', 'Quinzenal'], ['monthly', 'Mensal'], ['quarterly', 'Trimestral'], ['semiannual', 'Semestral'], ['annual', 'Anual'], ['maturity', 'No vencimento'], ['manual', 'Manual']];
  const FREQ_L = Object.fromEntries(FREQ);
  const FREQ_MIN = { daily: 1, biweekly: 15, monthly: 28, quarterly: 90, semiannual: 180, annual: 365 };
  const freqFits = (fq, start, end) => (fq === 'manual' ? true : fq === 'maturity' ? !!end : !FREQ_MIN[fq] ? false : !end || !start ? true : (Date.parse(end) - Date.parse(start)) / 864e5 >= FREQ_MIN[fq]);
  const fmtRate = (v) => Number(v).toLocaleString('pt-BR');
  const rateLabel = (s) => { const u = s.rate_unit === 'am' ? 'a.m.' : 'a.a.'; return s.indexer === 'manual' ? 'Manual' : s.indexer === 'cdi' ? '100% CDI' : s.indexer === 'period' ? `${fmtRate(s.rate)}% no período` : s.indexer === 'pre' ? `${fmtRate(s.rate)}% ${u}` : `${IDX[s.indexer]} ${fmtRate(s.rate)}% ${u}`; };

  function form(s) {
    s = s || {};
    const sel = (name, list, v) => `<select class="input" name="${name}">${(v && !list.includes(v) ? [v].concat(list) : list).map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`;
    const ro = (name, v) => `<input class="input" name="${name}" value="${esc(v)}" readonly>`;
    return `<form id="sf" novalidate>
      <div class="fsec"><h3>Tipo</h3>${B.seg('kind', [['debenture', 'Debênture privada'], ['fidc_quota', 'Cota de FIDC']], s.kind || 'debenture')}</div>
      <div class="fsec"><h3>Identificação</h3><div class="fgrid">
        <div class="field"><label>Emissão</label>${s.id ? ro('emission', s.emission) : sel('emission', EMISSIONS, '1ª')}</div>
        <div class="field"><label>Série</label>${s.id ? ro('series', s.series) : sel('series', SERIES, 'Única')}</div></div></div>
      <div class="fsec"><h3>Valores</h3><div class="fgrid">
        <div class="field"><label>Valor total</label>${B.affix(`<input class="input" name="total_amount" data-mask="money" data-req="Informe o valor total" placeholder="0,00" value="${s.total_amount != null ? B.mask.fmtMoney(s.total_amount) : ''}">`, { pre: 'R$' })}</div>
        <div class="field"><label>P.U. inicial</label>${B.affix(`<input class="input" name="unit_price" data-mask="money" value="${B.mask.fmtMoney(s.unit_price ?? 1000)}">`, { pre: 'R$' })}</div></div></div>
      <div class="fsec"><h3>Remuneração</h3>
        ${B.seg('indexer', Object.entries(IDX_FORM), s.indexer === 'period' ? 'pre' : s.indexer && IDX_FORM[s.indexer] ? s.indexer : 'cdi_plus')}
        <div class="fgrid"><div class="field" id="rate-f" style="${s.indexer === 'manual' ? 'display:none' : ''}"><label id="rate-l">${s.indexer === 'period' ? 'Rentabilidade no período' : 'Taxa'}</label>${B.affix(`<input class="input" name="rate" data-mask="rate" data-req="Informe a taxa" placeholder="0,00" value="${s.rate != null ? B.mask.fmtMoney(s.rate) : ''}">`, { suf: '%' })}
            <div id="rate-u" style="margin-top:8px">${B.seg('rate_unit', [['aa', 'a.a.'], ['am', 'a.m.'], ['ap', 'a.p.']], s.indexer === 'period' ? 'ap' : s.rate_unit || 'aa').replace('data-v="aa"', 'data-v="aa" title="Ao ano"').replace('data-v="am"', 'data-v="am" title="Ao mês"').replace('data-v="ap"', 'data-v="ap" title="Ao Período"')}</div>
</div>
          <div class="field"><label>Pagamento de juros</label><select class="input" name="interest_payment">${Object.entries(PAY).map(([k, l]) => `<option value="${k}" ${k === (s.interest_payment || 'maturity') ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div></div>
      <div class="fsec"><h3>Prazo e resgate</h3>
        <div class="field"><label>Vencimento</label><input class="input" name="maturity" data-mask="date" value="${esc(B.mask.toBr(s.maturity || ''))}"></div>
        <label class="swrow"><span><b>Permite resgate antecipado</b><span class="small">O debenturista pode pedir resgate antes do vencimento</span></span><input type="checkbox" name="early_redemption" ${s.early_redemption ? 'checked' : ''}></label>
        <div class="field" id="grace-f" style="${s.early_redemption ? '' : 'display:none'}"><label>Carência para resgate</label>${B.affix(`<input class="input" name="grace_days" data-mask="int" value="${s.grace_days ?? 0}">`, { suf: 'dias' })}</div></div>
      <div class="fsec acct-sec" id="acct-sec"><h3>Contabilidade</h3><div id="acct-body" aria-live="polite"><div class="small muted">Carregando…</div></div></div>
      <div class="fsec"><h3>Dados do título</h3><p class="small muted" style="margin:0 0 10px">Preenchem o boletim de integralização e de resgate.</p>
        <div class="field"><label>Descrição</label><input class="input" name="description" maxlength="120" value="${esc(s.description || '')}" placeholder="Ex.: Captação capital de giro 2026" autocomplete="off"></div>
        <div class="fgrid"><div class="field"><label>Data de emissão</label><input class="input" name="issue_date" data-mask="date" value="${esc(B.mask.toBr(s.issue_date || ''))}"></div>
          <div class="field"><label>Espécie</label><select class="input" name="species">${Object.entries(SPECIES).map(([k, l]) => `<option value="${k}" ${k === (s.species || 'quirografaria') ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="fgrid"><div class="field"><label>Conversibilidade</label><select class="input" name="convertible"><option value="0" ${s.convertible ? '' : 'selected'}>Não conversível em ações</option><option value="1" ${s.convertible ? 'selected' : ''}>Conversível em ações</option></select></div>
          <div class="field"><label>Agente fiduciário <span class="small muted">(se houver)</span></label><input class="input" name="fiduciary_agent" maxlength="120" value="${esc(s.fiduciary_agent || '')}" autocomplete="off"></div></div></div>
      <div class="error-box" id="sf-err" hidden></div></form>`;
  }

  /* ---------------- Contabilidade da série: evento de integralização, evento de valorização e periodicidade ---------------- */
  function acctInit(box, s) {
    const f = box.querySelector('#sf'), sec = box.querySelector('#acct-sec'), body = box.querySelector('#acct-body');
    const st = { state: 'loading', err: '', ints: [], vals: [], rets: [], points: [], orig: { int: '', val: '', red: '', freq: 'monthly' }, cur: { int: '', val: '', red: '', ir: '', freq: 'monthly' } };
    const sid = () => (s && s.id) || null;
    const start = () => B.mask.iso(f.issue_date) || (s && s.created_at ? String(s.created_at).slice(0, 10) : today());
    const end = () => B.mask.iso(f.maturity) || '';
    const isDeb = () => f.kind.value === 'debenture';
    const evOpts = (list, sel) => `<option value="">Sem evento</option>${list.map((e) => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.name)}${e.inactive ? ' (inativo)' : ''}</option>`).join('')}`;
    const noEv = (kind) => `<div class="help">Nenhum evento disponível ainda. <a class="linkbtn" href="#/config/contabilidade/eventos" data-ac-link>Criar em Configurações › Contabilidade</a></div>`;

    // Séries indexadas (pré ou pós-fixadas) sem valorização pelas operações lançam todo dia; as por operações, no dia do recebimento dos juros
    function autoFreq() {
      if (st.indexer === 'period') return 'feita só no resgate';
      if (st.cur.ops) return 'no dia do recebimento dos juros das operações';
      return ['pre', 'cdi', 'cdi_plus', 'ipca', 'ipca_plus'].includes(st.indexer) ? 'diária' : '';
    }
    function syncFreq() {
      const sel = body.querySelector('#ac-freq'); if (!sel) return;
      FREQ.forEach(([k, l]) => { const o = sel.querySelector(`option[value=${k}]`); const ok = freqFits(k, start(), end()); o.disabled = !ok; o.textContent = ok ? l : `${l} (indisponível)`; });
      const bad = !freqFits(st.cur.freq, start(), end());
      const auto = autoFreq();
      sel.disabled = !!auto;
      let hp = body.querySelector('#ac-freq-help');
      if (!hp) { hp = document.createElement('div'); hp.className = 'help'; hp.id = 'ac-freq-help'; sel.insertAdjacentElement('afterend', hp); }
      hp.textContent = auto ? `A contabilização desta série é ${auto}. A periodicidade acima não se aplica.` : '';
      B.fieldError(sel, !auto && bad ? `${FREQ_L[st.cur.freq]} não cabe no prazo desta série. Escolha outra periodicidade.` : '');
      drawMan();
    }
    function drawMan() {
      const m = body.querySelector('#ac-man'); if (!m) return;
      m.hidden = st.cur.freq !== 'manual' || !!autoFreq();
      if (m.hidden) return;
      if (!sid()) { m.innerHTML = '<div class="help">Salve a série e abra <b>Editar</b> de novo para cadastrar as datas.</div>'; return; }
      m.innerHTML = `<div class="small"><b>Datas de lançamento</b></div>
        ${st.points.length ? `<ul class="acct-pts">${st.points.map((d) => `<li><span>${esc(date(d))}</span><button type="button" class="btn ghost sm" data-ptdel="${esc(d)}" aria-label="Remover a data ${esc(date(d))}">Remover</button></li>`).join('')}</ul>` : '<div class="help">Nenhuma data cadastrada: nada é lançado até você adicionar uma.</div>'}
        <div class="acct-add"><div class="field"><label for="ac-pdate" class="small muted">Nova data (até hoje)</label><input class="input" id="ac-pdate" data-mask="date" inputmode="numeric" placeholder="dd/mm/aaaa" autocomplete="off"></div><button type="button" class="btn secondary" id="ac-padd">Adicionar data</button></div>
        <div class="help">As datas são salvas na hora e recalculam a contabilidade da série. Cada lançamento traz a valorização acumulada desde a data anterior.</div>`;
      B.mask.attach(m);
      m.querySelectorAll('[data-ptdel]').forEach((b) => (b.onclick = async () => {
        try { const r = await run(b, () => rpc('partner_series_acct_point_remove', { p_series: sid(), p_date: b.dataset.ptdel }), 'Data removida'); st.points = r.points || []; drawMan(); } catch (_) { /* já avisado */ }
      }));
      m.querySelector('#ac-padd').onclick = async (ev) => {
        const inp = m.querySelector('#ac-pdate'), d = B.mask.iso(inp);
        if (!d) { B.fieldError(inp, 'Informe uma data válida'); return; }
        if (d > today()) { B.fieldError(inp, 'Use uma data até hoje'); return; }
        try { const r = await run(ev.currentTarget, () => rpc('partner_series_acct_point_add', { p_series: sid(), p_date: d }), 'Data adicionada'); st.points = r.points || []; drawMan(); } catch (_) { /* já avisado */ }
      };
    }
    function draw() {
      sec.hidden = !isDeb();
      if (!isDeb()) return;
      if (st.state === 'loading') { body.innerHTML = '<div class="small muted">Carregando as opções de contabilidade…</div>'; return; }
      if (st.state === 'error') { body.innerHTML = `<div class="help">Não foi possível carregar as opções de contabilidade${st.err ? ` (${esc(st.err)})` : ''}. Você pode salvar a série sem elas.</div><button type="button" class="btn secondary" id="ac-retry">Tentar de novo</button>`; body.querySelector('#ac-retry').onclick = load; return; }
      if (st.state === 'unsupported') { body.innerHTML = '<div class="help">Disponível só para debêntures. Salve a série como debênture e abra <b>Editar</b> de novo.</div>'; return; }
      body.innerHTML = `<div class="field"><label for="ac-int">Evento de integralização</label><select class="input" id="ac-int" name="acct_int" data-combo-always aria-label="Evento de integralização">${evOpts(st.ints, st.cur.int)}</select>${st.ints.length ? '' : noEv('Recebimento')}</div>
        <div class="field"><label for="ac-val">Evento de valorização</label><select class="input" id="ac-val" name="acct_val" data-combo-always aria-label="Evento de valorização">${evOpts(st.vals, st.cur.val)}</select>${st.vals.length ? '<div class="help">Na desvalorização, as mesmas linhas valem com débito e crédito invertidos.</div>' : noEv('Apropriação')}</div>
        <div class="field"><label for="ac-red">Evento de resgate</label><select class="input" id="ac-red" name="acct_red" data-combo-always aria-label="Evento de resgate">${evOpts(st.rets, st.cur.red)}</select>${st.rets.length ? '<div class="help">Lança o resgate no passivo da série (bruto), com IR e IOF retidos e o líquido a pagar. Sem evento, vale a regra de resgate do fundo.</div>' : noEv('Pagamento')}</div>
        <div class="field"><label for="ac-ir">Evento de retenção de IR</label><select class="input" id="ac-ir" name="acct_ir" data-combo-always aria-label="Evento de retenção de IR">${evOpts(st.rets, st.cur.ir)}</select>${st.rets.length ? '<div class="help">No resgate, o IR retido credita a conta do evento (IR a recolher) e debita a conta da debênture. Sem evento, vale a conta padrão de IR retido.</div>' : noEv('Pagamento')}</div>
        <div class="field"><label for="ac-freq">Periodicidade da valorização</label><select class="input" id="ac-freq" name="valuation_freq" data-nocombo>${FREQ.map(([k, l]) => `<option value="${k}" ${k === st.cur.freq ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field" id="ac-man" hidden></div>
        ${st.indexer === 'period' ? '' : `<div class="field"><label class="check"><input type="checkbox" id="ac-ops" ${st.cur.ops ? 'checked' : ''}> Valorizar pelo rendimento das operações lastro</label>
          <div class="help">Ligado, o P.U. da série (e a despesa de valorização) passa a seguir os juros das operações vinculadas a ela${st.opsCount ? ` (${st.opsCount} hoje)` : ''}, e não a taxa da série. Só use se a escritura prevê esse repasse. Fluxo futuro não entra.</div></div>`}`;
      body.querySelector('#ac-int').onchange = (e) => { st.cur.int = e.target.value; };
      body.querySelector('#ac-val').onchange = (e) => { st.cur.val = e.target.value; };
      body.querySelector('#ac-red').onchange = (e) => { st.cur.red = e.target.value; };
      body.querySelector('#ac-ir').onchange = (e) => { st.cur.ir = e.target.value; };
      const opsEl = body.querySelector('#ac-ops'); if (opsEl) opsEl.onchange = (e) => { st.cur.ops = e.target.checked; syncFreq(); };
      body.querySelector('#ac-freq').onchange = (e) => { st.cur.freq = e.target.value; syncFreq(); };
      body.querySelectorAll('[data-ac-link]').forEach((a) => a.addEventListener('click', () => closeModal()));
      syncFreq();
    }
    async function load() {
      st.state = 'loading'; draw();
      try {
        if (sid()) {
          const r = await rpc('partner_series_acct_get', { p_series: sid() });
          st.ints = r.integralization_events || []; st.vals = r.valuation_events || []; st.rets = r.redemption_events || []; st.points = r.points || [];
          st.orig = { int: r.integralization_event_id || '', val: r.valuation_event_id || '', red: r.redemption_event_id || '', ir: r.ir_event_id || '', freq: r.valuation_freq || 'monthly', ops: !!r.valuation_by_ops }; st.indexer = r.indexer; st.opsCount = r.ops_count || 0;
          st.state = r.supported === false ? 'unsupported' : 'ready';
        } else {
          const ev = await rpc('partner_acct_events');
          st.ints = ev.filter((e) => e.active && e.kind === 'recebimento' && e.has_bank).map((e) => ({ id: e.id, name: e.name }));
          st.vals = ev.filter((e) => e.active && e.kind === 'apropriacao' && !e.has_bank).map((e) => ({ id: e.id, name: e.name }));
          st.rets = ev.filter((e) => e.active && e.kind === 'pagamento' && !e.has_bank).map((e) => ({ id: e.id, name: e.name }));
          st.orig = { int: '', val: '', red: '', ir: '', freq: 'monthly', ops: false }; st.state = 'ready';
        }
        st.cur = { ...st.orig };
      } catch (e) { st.state = 'error'; st.err = B.message(e); }
      draw();
    }
    ['issue_date', 'maturity'].forEach((n) => f[n].addEventListener('input', () => { if (st.state === 'ready' && isDeb()) syncFreq(); }));
    f.kind.addEventListener('change', draw);
    draw(); load();
    return {
      dirty: () => st.state === 'ready' && isDeb() && (st.cur.int !== st.orig.int || st.cur.val !== st.orig.val || st.cur.red !== st.orig.red || st.cur.ir !== st.orig.ir || st.cur.freq !== st.orig.freq || !!st.cur.ops !== !!st.orig.ops),
      payload: () => ({ integralization_event_id: st.cur.int || null, valuation_event_id: st.cur.val || null, redemption_event_id: st.cur.red || null, ir_event_id: st.cur.ir || null, valuation_freq: st.cur.freq, valuation_by_ops: !!st.cur.ops }),
      validate: () => (st.state === 'ready' && isDeb() && !freqFits(st.cur.freq, start(), end()) ? `${FREQ_L[st.cur.freq]} não cabe no prazo desta série. Escolha outra periodicidade em Contabilidade.` : ''),
      commit: () => { st.orig = { ...st.cur }; },
    };
  }

  async function edit(s, reload) {
    const box = B.drawer({ title: s ? serie(s.emission, s.series) : 'Nova série', subtitle: 'Cada operação aprovada fica vinculada a uma série.', body: form(s),
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok">Salvar série</button>' });
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    const ac = acctInit(box, s);
    let savedId = null;   // série já gravada nesta janela (se a contabilidade falhar, um novo clique em Salvar atualiza a mesma série)
    const ix = box.querySelector('[name=indexer]'), rf = box.querySelector('#rate-f');
    const un = box.querySelector('[name=rate_unit]');
    const pick = (name, v) => { const b = box.querySelector(`[data-seg=${name}] [data-v=${v}]`); if (b) b.click(); };
    const syncIdx = () => {
      const per = un.value === 'ap';
      rf.style.display = ix.value === 'manual' ? 'none' : '';
      box.querySelector('#rate-l').textContent = per ? 'Rentabilidade no período' : 'Taxa';
    };
    ix.addEventListener('change', () => { if (un.value === 'ap' && ix.value !== 'pre' && ix.value !== 'manual') pick('rate_unit', 'aa'); syncIdx(); });
    un.addEventListener('change', () => { if (un.value === 'ap' && ix.value !== 'pre') pick('indexer', 'pre'); syncIdx(); });
    const er = box.querySelector('[name=early_redemption]'), gf = box.querySelector('#grace-f');
    er.onchange = () => { gf.style.display = er.checked ? '' : 'none'; };
    box.querySelector('[data-act=ok]').onclick = async (ev) => {
      const f = box.querySelector('#sf'), err = box.querySelector('#sf-err');
      const total = B.mask.parse(f.total_amount.value);
      let bad = false;
      if (!(total > 0)) { B.fieldError(f.total_amount, 'Informe o valor total'); bad = true; }
      if (f.indexer.value !== 'manual' && !(B.mask.parse(f.rate.value) > 0)) { B.fieldError(f.rate, f.rate_unit.value === 'ap' ? 'Informe a rentabilidade no período' : 'Informe a taxa'); bad = true; }
      const acErr = ac.validate();
      if (acErr) { err.hidden = false; err.textContent = acErr; box.querySelector('#acct-sec').scrollIntoView({ block: 'center' }); return; }
      if (bad) { err.hidden = true; return; }
      const p = { id: (s && s.id) || savedId, kind: f.kind.value, emission: f.emission.value, series: f.series.value, total_amount: total,
        unit_price: B.mask.parse(f.unit_price.value) || 1000, indexer: f.indexer.value !== 'manual' && f.rate_unit.value === 'ap' ? 'period' : f.indexer.value, rate: f.indexer.value === 'manual' ? 0 : B.mask.parse(f.rate.value), rate_unit: f.rate_unit.value === 'ap' ? 'aa' : (f.rate_unit.value || 'aa'), interest_payment: f.interest_payment.value,
        issue_date: B.mask.iso(f.issue_date) || null, description: f.description.value.trim(), species: f.species.value, convertible: f.convertible.value === '1', fiduciary_agent: f.fiduciary_agent.value.trim(),
        maturity: B.mask.iso(f.maturity) || null, early_redemption: f.early_redemption.checked, grace_days: f.early_redemption.checked ? parseInt(f.grace_days.value, 10) || 0 : 0 };
      try {
        await run(ev.currentTarget, async () => {
          const r = await rpc('partner_series_save', { p });
          const id = (s && s.id) || savedId || (r && r.id);
          savedId = id || savedId;
          if (id && ac.dirty()) {
            const a = await rpc('partner_series_acct_save', { p_series: id, p: ac.payload() });
            ac.commit();
            if (a && a.synced === false) toast('Série salva. A contabilidade será recalculada ao abrir a Contabilidade.');
          }
        }, 'Série salva');
        closeModal(); reload();
      } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  }

  const { today } = B;
  const qty = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const pu = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 12 });
  const pu8 = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });   // P.U. nas telas de resgate: até 6 casas (só exibição), para caber no cartão
  const pu2 = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });


  /* ---------------- utilidades: CSV e Pix estático ---------------- */
  const csv = (name, head, rows) => B.csvFile(name, head, rows);
  const num = (v) => (v == null ? '' : String(v).replace('.', ','));
  const crc16 = (s) => { let c = 0xFFFF; for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c.toString(16).toUpperCase().padStart(4, '0'); };
  const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const ascii = (t, n) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, n);
  function pixPayload({ key, name, city, amount, txid }) {
    const p = tlv('00', '01') + tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', key)) + tlv('52', '0000') + tlv('53', '986') + (amount ? tlv('54', Number(amount).toFixed(2)) : '')
      + tlv('58', 'BR') + tlv('59', ascii(name, 25) || 'FUNDO') + tlv('60', ascii(city, 15) || 'SAO PAULO') + tlv('62', tlv('05', ascii(txid, 25) || '***')) + '6304';
    return p + crc16(p);
  }
  B.pixPayload = pixPayload;
  async function pixModal(x, me) {
    const accs = await rpc('partner_bank_accounts').catch(() => []);
    const acc = accs.find((a) => a.pix_key);
    if (!acc) { B.modal({ title: 'Pix do fundo', body: '<p class="u-m0">Cadastre uma conta com chave Pix em <b>Configurações → Banco → Outras contas</b> para gerar o QR de cobrança da integralização.</p>', foot: '' }); return; }
    const code = pixPayload({ key: acc.pix_key, name: (me.funder && (me.funder.trade_name || me.funder.legal_name)) || acc.label, city: 'SAO PAULO', amount: Number(x.amount), txid: 'INT' + String(x.id).replace(/-/g, '').slice(0, 20) });
    const box = B.modal({ title: `Pix · ${brl(x.amount)}`, body: `<div class="pix-box"><div class="pix-qr">${B.qrSvg(code)}</div><div class="small"><b>${esc(x.investor)}</b> · ${esc(serie(x.series))}<br>Chave: ${esc(acc.pix_key)} (${esc(acc.label)})</div></div>
      <textarea class="u-mt12 input mono" rows="3" readonly>${esc(code)}</textarea><div class="u-mt8 small muted">Pix estático: a confirmação do pagamento continua manual, depois de conferir o valor na conta.</div>`, foot: '<button class="btn" data-act="copy">Copiar código</button>' });
    box.querySelector('[data-act=copy]').onclick = () => B.copy(code);
  }

  /* Valorização manual: define o P.U. de uma data (vale até a próxima valorização) */
  async function valuate(s, reload) {
    const hist = await rpc('partner_series_valuations', { p_series: s.id });
    let base = Number(s.current_pu), at = null;
    const auto = ['cdi', 'cdi_plus', 'ipca', 'ipca_plus', 'pre'].includes(s.indexer);
    const MODES = (auto ? [['idx', 'Pelo índice']] : []).concat([['pct', 'Por %'], ['amt', 'Por valor (R$ total)'], ['pu', 'Novo P.U.']]);
    const box = B.drawer({ title: `Valorizar ${serie(s.emission, s.series)}`, subtitle: auto ? 'Escolha a data: o P.U. pode ser calculado pelo índice até ela ou informado por você. Vale até a próxima alteração.' : 'Valorize ou desvalorize o P.U. em uma data. Vale até a próxima alteração; cada integralização valoriza a partir da própria data.',
      body: `<form id="vf" novalidate>
        <div class="sumcard" id="curpu"><div><span class="small muted">P.U. na data</span><b>R$ ${pu2(base)}</b></div><div><span class="small muted">${s.pu_date ? 'Última valorização' : 'Origem'}</span><b>${s.pu_date ? date(s.pu_date) : 'P.U. inicial'}</b></div></div>
        <div class="fsec"><h3>Alteração</h3>
          <div class="fgrid"><div class="field"><label>Data da valorização</label><input class="input" name="on_date" data-mask="date" data-req="Informe a data" value="${esc(B.mask.toBr(today()))}"></div></div>
          ${B.seg('mode', MODES, MODES[0][0])}
          <div class="fgrid"><div class="field" id="valw"></div>
            <div class="field"><label>Observação (opcional)</label><input class="input" name="note" maxlength="120" placeholder="Ex.: ajuste conforme laudo do administrador"></div></div>
          <div id="idxpu" hidden></div>
          <div class="sumcard" id="newpu" hidden></div>
          </div>
        ${hist.length ? '<div class="fsec" id="hist"></div>' : ''}
        <div class="error-box" id="vf-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok">Salvar</button>' });
    const f = box.querySelector('#vf'), err = box.querySelector('#vf-err'), np = box.querySelector('#newpu'), vw = box.querySelector('#valw');
    const histBox = box.querySelector('#hist');
    if (histBox) {
      const hf = { from: '', to: '' };
      const drawHist = () => {
        const rows = hist.filter((h) => (!hf.from || h.on_date >= hf.from) && (!hf.to || h.on_date <= hf.to));
        histBox.innerHTML = `<h3>Histórico</h3><div class="row" style="gap:8px;align-items:end;margin-bottom:8px"><div class="field u-m0"><label class="small muted">De</label><input class="input" data-mask="date" inputmode="numeric" placeholder="dd/mm/aaaa" autocomplete="off" id="h-from" value="${esc(hf.from ? B.mask.toBr(hf.from) : '')}"></div><div class="field u-m0"><label class="small muted">Até</label><input class="input" data-mask="date" inputmode="numeric" placeholder="dd/mm/aaaa" autocomplete="off" id="h-to" value="${esc(hf.to ? B.mask.toBr(hf.to) : '')}"></div><button type="button" class="btn ghost sm" id="h-clear">Limpar</button></div>
          ${rows.length ? `<table class="mini"><thead><tr><th>Data</th><th>Tipo</th><th class="num">P.U.</th><th>Observação</th><th></th></tr></thead><tbody>${rows.map((h) => `<tr><td>${date(h.on_date)}</td><td><span class="tag ${/^Automático/.test(h.note || '') ? '' : 'info'}">${/^Automático/.test(h.note || '') ? 'Automática' : 'Manual'}</span></td><td class="num"><b>R$ ${pu2(h.unit_price)}</b></td><td class="small muted">${esc(h.note || '')}</td><td class="num nowrap"><button type="button" class="btn ghost sm" data-hedit="${esc(h.on_date)}">Editar</button> <button type="button" class="btn ghost sm" data-hdel="${esc(h.on_date)}">Excluir</button></td></tr>`).join('')}</tbody></table>` : '<div class="small muted">Nenhuma valorização no período.</div>'}`;
        B.mask.attach(histBox);
        histBox.querySelector('#h-from').onchange = (e) => { hf.from = e.target.value.trim() ? B.mask.iso(e.target) : ''; drawHist(); };
        histBox.querySelector('#h-to').onchange = (e) => { hf.to = e.target.value.trim() ? B.mask.iso(e.target) : ''; drawHist(); };
        histBox.querySelector('#h-clear').onclick = () => { hf.from = ''; hf.to = ''; drawHist(); };
        histBox.querySelectorAll('[data-hedit]').forEach((b) => (b.onclick = () => {
          const h = hist.find((y) => y.on_date === b.dataset.hedit); if (!h) return;
          B.setSeg(box, 'mode', 'pu');
          f.on_date.value = B.mask.toBr(h.on_date); f.on_date.dispatchEvent(new Event('input', { bubbles: true }));
          if (f.val) { f.val.value = String(Number(h.unit_price)).replace('.', ','); f.val.dispatchEvent(new Event('input', { bubbles: true })); }
          f.note.value = h.note || ''; f.on_date.scrollIntoView({ block: 'center' });
        }));
        histBox.querySelectorAll('[data-hdel]').forEach((b) => (b.onclick = async () => {
          const ok = await B.confirmAction({ title: 'Excluir valorização', text: `A valorização de ${date(b.dataset.hdel)} será removida e o P.U. e a contabilização da série são recalculados.`, confirmLabel: 'Excluir' });
          if (ok == null) return;
          try { await run(b, () => rpc('partner_series_valuation_delete', { p_series: s.id, p_date: b.dataset.hdel }), 'Valorização excluída'); closeModal(); reload(); } catch (_) { /* já avisado */ }
        }));
      };
      drawHist();
    }
    const LAB = { pct: ['Variação', { suf: '%' }], amt: ['Valor da variação (R$ total)', { pre: 'R$' }], pu: ['Novo P.U.', { pre: 'R$' }] };
    const drawVal = () => {
      const isIdx = f.mode.value === 'idx';
      box.querySelector('#idxpu').hidden = !isIdx; vw.hidden = isIdx;
      if (isIdx) { np.hidden = true; vw.innerHTML = ''; showIdx(); return; }
      const [l, opt] = LAB[f.mode.value];
      vw.innerHTML = `<label>${l}</label>${B.affix(`<input class="input" name="val" data-mask="${f.mode.value === 'pct' ? 'srate' : f.mode.value === 'amt' ? 'smoney' : 'money'}" data-req="Informe o valor" placeholder="${f.mode.value === 'pu' ? '0,00' : '0,00 (use − para desvalorizar)'}">`, opt)}`;
      B.mask.attach(vw); B.formInit(vw); f.val.addEventListener('input', upd);
      upd();
    };
    const showIdx = () => {};
    const loadAt = async () => {
      const d = B.mask.iso(f.on_date);
      if (!d || d > today()) return;
      try { at = await rpc('partner_series_pu_at', { p_series: s.id, p_date: d }); at.date = d; base = Number(at.pu) || base; box.querySelector('#curpu').firstElementChild.innerHTML = `<span class="small muted">P.U. na data</span><b>R$ ${pu2(base)}</b>`; if (f.mode.value === 'idx') showIdx(); else upd(); } catch (_) { /* mantém o P.U. atual */ }
    };
    f.on_date.addEventListener('input', () => { if (f.on_date.value.length === 10) loadAt(); });
    const qtyDay = () => (at && at.date === B.mask.iso(f.on_date) && Number(at.qty) > 0 ? Number(at.qty) : 0);
    const calc = () => {
      const x = B.mask.parse(f.val ? f.val.value : '') || 0, m = f.mode.value;
      if (m === 'amt') { const q = qtyDay(); if (!(q > 0)) return NaN; return Math.round((base + x / q) * 1e8) / 1e8; }
      const v = m === 'pct' ? base * (1 + x / 100) : x;
      return Math.round(v * 1e8) / 1e8;
    };
    const upd = () => {
      const x = B.mask.parse(f.val ? f.val.value : ''), m = f.mode.value;
      if (!(m === 'pu' ? x > 0 : x !== 0)) { np.hidden = true; return; }
      np.hidden = false;
      if (m === 'amt' && !(qtyDay() > 0)) { np.innerHTML = '<div><span class="small muted">Debêntures na data</span><b>Nenhuma debênture alocada nesta data</b></div>'; return; }
      const v = calc(), diff = v - base;
      const div = m === 'amt' ? `<div><span class="small muted">Debêntures na data</span><b>${qty(qtyDay())}</b></div><div><span class="small muted">Por debênture</span><b>${diff < 0 ? '−' : '+'}R$ ${pu2(Math.abs(diff))}</b></div>` : '';
      np.innerHTML = `${div}<div><span class="small muted">Novo P.U.</span><b>R$ ${pu2(v)}</b></div><div><span class="small muted">${diff < 0 ? 'Desvalorização' : 'Valorização'}</span><b>${diff < 0 ? '−' : '+'}R$ ${pu2(Math.abs(diff))} (${diff < 0 ? '−' : '+'}${(Math.abs(diff) / base * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%)</b></div>`;
    };
    f.mode.addEventListener('change', drawVal);
    drawVal(); loadAt();
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    box.querySelector('[data-act=ok]').onclick = async (ev) => {
      const d = B.mask.iso(f.on_date), isIdx = f.mode.value === 'idx', x = isIdx ? 1 : B.mask.parse(f.val.value);
      let bad = false;
      if (!d || d > today()) { B.fieldError(f.on_date, 'Use uma data até hoje'); bad = true; }
      if (!isIdx && !(f.mode.value === 'pu' ? x > 0 : x !== 0)) { B.fieldError(f.val, 'Informe o valor'); bad = true; }
      if (!isIdx && f.mode.value === 'amt' && !(qtyDay() > 0)) { err.hidden = false; err.textContent = 'Não há debêntures alocadas nesta data para dividir o valor.'; bad = true; }
      if (isIdx && !(at && at.date === d && at.index_pu > 0)) { err.hidden = false; err.textContent = 'Aguarde o cálculo do índice para esta data.'; bad = true; }
      else if (isIdx && at.index_until && at.index_until < d) { err.hidden = false; err.textContent = `O índice só está disponível até ${date(at.index_until)}. Escolha uma data até lá ou informe o valor.`; bad = true; }
      if (bad) return;
      const v = isIdx ? Number(at.index_pu) : calc();
      if (!(v > 0)) { err.hidden = false; err.textContent = 'A desvalorização não pode zerar o P.U.'; return; }
      const down = v < base;
      try { await run(ev.currentTarget, () => (isIdx ? rpc('partner_series_valuate_index', { p_series: s.id, p_date: d, p_note: f.note.value || null }) : rpc('partner_series_valuate', { p_series: s.id, p_date: d, p_pu: v, p_note: f.note.value || '' })), down ? 'Série desvalorizada' : 'Série valorizada'); closeModal(); reload(); } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  }

  async function seriesTab(el, me, host) {
    const [list, acctList] = await Promise.all([rpc('partner_series_list'), rpc('partner_series_acct_list').catch(() => [])]);
    const acctOf = {}; (acctList || []).forEach((a) => { acctOf[a.series_id] = a; });
    const tot = list.filter((s) => s.status === 'open').reduce((a, s) => ({ t: a.t + Number(s.total_amount), u: a.u + Number(s.integralized_value || 0) }), { t: 0, u: 0 });
    const adm = me.is_admin !== false;
    host.innerHTML = (list.length ? `
      <div class="card flush"><div class="table-wrap"><table class="deb">
      <thead><tr><th>Série</th><th>Remuneração</th><th>Vencimento</th><th class="num">P.U. atual</th><th class="num">Emitido</th><th class="num" title="Soma das integralizações pagas mais o rendimento acumulado até hoje">Valor integralizado</th><th></th></tr></thead><tbody>
      ${list.map((s) => { return `<tr><td><b>${esc(serie(s.emission, s.series))}</b>${s.description ? `<div class="small">${esc(s.description)}</div>` : ''}<div class="small muted">${s.kind === 'fidc_quota' ? 'Cota de FIDC' : 'Debênture'} · ${esc(s.operations)} operações${s.status === 'closed' ? ' · encerrada' : ''}</div></td>
        <td>${esc(rateLabel(s))}</td><td>${s.maturity ? date(s.maturity) : '—'}</td>
        <td class="num"><b>R$ ${pu2(s.current_pu)}</b></td>
        <td class="num">${brl(s.total_amount)}</td>
        <td class="num">${s.integralized_value != null ? brl(s.integralized_value) : '—'}</td>
        <td class="num">${adm ? `${s.indexer !== 'period' ? `<button class="btn ghost sm" data-val="${esc(s.id)}">Valorizar</button> ` : ''}<button class="btn ghost sm" data-edit="${esc(s.id)}">Editar</button> <button class="btn ghost sm" data-close="${esc(s.id)}" data-to="${s.status === 'open' ? 1 : 0}">${s.status === 'open' ? 'Encerrar' : 'Reabrir'}</button>` : ''}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><td colspan="4">Total (séries abertas)</td><td class="num">${brl(tot.t)}</td><td class="num">${brl(tot.u)}</td><td></td></tr></tfoot></table></div></div>` : `<div class="card">${empty('Nenhuma série cadastrada. Crie a primeira para vincular as operações ao lastro.')}</div>`);
    const draw = () => seriesTab(el, me, host);
    const n = el.querySelector('#new'); if (n) n.onclick = () => edit(null, draw);
    host.querySelectorAll('[data-val]').forEach((b) => (b.onclick = () => valuate(list.find((x) => x.id === b.dataset.val), draw)));
    el._export = () => csv('series', ['Emissão', 'Série', 'Tipo', 'Indexador', 'Taxa', 'Vencimento', 'Valor emitido', 'Alocado', 'Integralizado', 'Valor integralizado', 'P.U. atual', 'Situação'],
      list.map((s) => [s.emission, s.series, s.kind === 'fidc_quota' ? 'Cota FIDC' : 'Debênture', IDX[s.indexer], num(s.rate), s.maturity || '', num(s.total_amount), num(s.allocated), num(s.integralized), s.integralized_value != null ? num(s.integralized_value) : '', num(s.current_pu), s.status === 'open' ? 'Aberta' : 'Encerrada']));
    host.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => edit(list.find((x) => x.id === b.dataset.edit), draw)));
    host.querySelectorAll('[data-close]').forEach((b) => (b.onclick = async () => {
      if (b.dataset.to === '1' && (await B.confirmAction({ title: 'Encerrar a série', text: 'A série deixa de aceitar novas integralizações. Dá para reabrir depois.', confirmLabel: 'Encerrar série', danger: true })) == null) return;
      try { await run(b, () => rpc('partner_series_close', { p_id: b.dataset.close, p_closed: b.dataset.to === '1' }), 'Série atualizada'); draw(); } catch (e) { /* já avisado */ }
    }));
  }

  /* ---------------- Integralizações ---------------- */
  const NOACC = 'Conta padrão do fundo (ou a do extrato conciliado)';
  const setRcv = async (id, acc) => { if (!acc || !id) return; try { await rpc('partner_set_pay_account', { p_kind: 'integralizacao', p_ref: id, p_account: acc }); } catch (e) { toast('A integralização foi salva, mas a conta não: ' + B.message(e), true); } };
  const SUB = { pending: ['Aguardando pagamento', 'warning'], paid: ['Integralizada', 'success'], cancelled: ['Cancelada', ''] };

  async function newSub(done, pre) {
    pre = pre || {};
    const [inv, ser, origs, accs] = await Promise.all([rpc('partner_parties_list', { p_kind: 'investidor' }), rpc('partner_series_list'), rpc('partner_originators_list').catch(() => []), rpc('partner_bank_accounts').catch(() => [])]);
    const open = ser.filter((s) => s.status === 'open');
    if (!inv.length) { toast('Cadastre o investidor antes de criar a integralização.'); location.hash = '#/cadastros/investidor/novo'; return; }
    if (!open.length) { toast('Crie uma série aberta antes.'); return; }
    const box = B.drawer({ title: 'Nova integralização', subtitle: 'O valor é ajustado para baixo ao múltiplo do P.U.',
      body: `<form id="sb" novalidate>
        <div class="fsec"><h3>Investidor</h3><select class="input" name="investor"><option value="">Selecione…</option>${inv.map((i) => `<option value="${esc(i.id)}">${esc(i.legal_name)}</option>`).join('')}</select>
          <a class="linkbtn" href="#/cadastros/investidor/novo">+ Cadastrar novo investidor</a></div>
        <div class="fsec"><h3>Série</h3><select class="input" name="series">${open.map((s) => `<option value="${esc(s.id)}">${esc(serie(s.emission, s.series))} — P.U. R$ ${pu(s.unit_price)}</option>`).join('')}</select></div>
        <div class="fsec"><h3>Valor</h3>${B.affix('<input class="input" name="amount" data-mask="money" data-req="Informe o valor" placeholder="0,00">', { pre: 'R$' })}</div>
        <div class="sumcard" id="calc" hidden></div><div class="fsec"><h3>Conta que recebe</h3><select class="input" name="rcv_acc"><option value="">${esc(NOACC)}</option>${(accs || []).map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select><div class="help">O banco da integralização na contabilidade. Se houver extrato conciliado, vale o banco do extrato.</div></div>${B.commission.html(origs)}<div class="error-box" id="sb-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok" disabled>Criar integralização</button>' });
    box.querySelector('a.linkbtn').addEventListener('click', () => closeModal());
    const f = box.querySelector('#sb'), calc = box.querySelector('#calc'), err = box.querySelector('#sb-err'), ok = box.querySelector('[data-act=ok]');
    let timer, last = null;
    const refresh = () => {
      clearTimeout(timer); last = null; ok.disabled = true;
      timer = setTimeout(async () => {
        const a = B.mask.parse(f.amount.value);
        if (!(a > 0)) { calc.hidden = true; return; }
        try {
          const c = await rpc('partner_sub_preview', { p_series: f.series.value, p_amount: a });
          last = c; err.hidden = true; calc.hidden = false; ok.disabled = false;
          calc.innerHTML = `<div><span class="small muted">P.U.</span><b>R$ ${pu(c.pu)}</b></div><div><span class="small muted">Quantidade</span><b>${esc(c.quantity)}</b></div><div><span class="small muted">Valor a integralizar</span><b>${brl(c.amount)}</b></div>${c.adjusted ? `<div class="small" style="grid-column:1/-1">Ajustado de ${brl(c.requested)} para o múltiplo do P.U.</div>` : ''}`;
        } catch (e) { calc.hidden = true; err.hidden = false; err.textContent = B.message(e); }
      }, 300);
    };
    f.amount.addEventListener('input', refresh); f.series.addEventListener('change', refresh);
    B.commission.bind(f, origs);
    if (pre.investor_id) f.investor.value = pre.investor_id;
    if (pre.series_id) f.series.value = pre.series_id;
    if (pre.amount) { f.amount.value = B.mask.fmtMoney(pre.amount); refresh(); }
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    ok.onclick = async (ev) => {
      if (!f.investor.value) { B.fieldError(f.investor, 'Escolha o investidor'); return; }
      if (!last) return;
      try { const r = await run(ev.currentTarget, () => rpc('partner_sub_create', { p: { investor_id: f.investor.value, series_id: f.series.value, amount: B.mask.parse(f.amount.value) } }), 'Integralização criada');
        const c = B.commission.read(f); if (c.originator_id && r && r.id) await rpc('partner_sub_set_meta', { p_sub: r.id, p: c });
        if (r && r.id) await setRcv(r.id, f.rcv_acc.value);
        closeModal(); done(r); } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  }

  /* Adicionar ou editar uma integralização (inclusive histórica): quantidade, P.U., data, situação e originador */
  async function subForm(x, done, pre) {
    x = x || {}; pre = pre || {};
    const [inv, ser, origs, accs] = await Promise.all([rpc('partner_parties_list', { p_kind: 'investidor' }), rpc('partner_series_list'), rpc('partner_originators_list').catch(() => []), rpc('partner_bank_accounts').catch(() => [])]);
    const isNew = !x.id;
    if (isNew && !inv.length) { toast('Cadastre o investidor antes.'); location.hash = '#/cadastros/investidor/novo'; return; }
    const box = B.drawer({ title: isNew ? 'Adicionar posição' : 'Editar integralização', subtitle: isNew ? 'Registre uma integralização que já aconteceu ou uma nova. Sem criar cobrança.' : 'As alterações recalculam o valor e a posição.',
      body: `<form id="sf" novalidate>
        ${isNew ? `<div class="fsec"><h3>Investidor</h3><select class="input" name="investor"><option value="">Selecione…</option>${inv.map((i) => `<option value="${esc(i.id)}" ${i.id === pre.investor_id ? 'selected' : ''}>${esc(i.legal_name)}</option>`).join('')}</select><a class="linkbtn" href="#/cadastros/investidor/novo" id="newinv">+ Cadastrar novo investidor</a></div>
          <div class="fsec"><h3>Série</h3><select class="input" name="series">${ser.map((s) => `<option value="${esc(s.id)}" ${s.id === pre.series_id ? 'selected' : ''}>${esc(serie(s.emission, s.series))}</option>`).join('')}</select></div>` : ''}
        <div class="fsec"><h3>Valores</h3><div class="fgrid"><div class="field"><label>Quantidade</label><input class="input" name="qty" inputmode="numeric" value="${esc(x.quantity || '')}" placeholder="0"></div>
          <div class="field"><label>P.U. na integralização</label>${B.affix(`<input class="input" name="pu" data-mask="pu" value="${x.unit_price ? esc(B.mask.fmtMoney(x.unit_price, 12, 2)) : ''}" placeholder="0,00">`, { pre: 'R$' })}</div></div>
          <div class="sumcard" id="tot"><span class="lbl">Valor total</span><span class="big">${brl(x.amount || 0)}</span></div></div>
        <div class="fsec"><h3>Data da integralização</h3><input class="input" name="pay_date" data-mask="date" value="${esc(B.mask.toBr(x.pay_date || today()))}"></div>
        <div class="fsec"><h3>Conta que recebe</h3><select class="input" name="rcv_acc"><option value="">${esc(NOACC)}</option>${(accs || []).map((a) => `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select><div class="help">O banco da integralização na contabilidade. Se houver extrato conciliado, vale o banco do extrato.</div></div>${B.commission.html(origs, x)}<div class="error-box" id="sf-err" hidden></div></form>`,
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok">Salvar</button>' });
    const f = box.querySelector('#sf'), err = box.querySelector('#sf-err');
    B.commission.bind(f, origs);
    const nv = box.querySelector('#newinv'); if (nv) nv.onclick = () => closeModal();
    const tot = () => { const q = Number(String(f.qty.value).replace(/\D/g, '')), p = B.mask.parse(f.pu.value); box.querySelector('#tot .big').textContent = brl(Math.round(q * p * 100) / 100); };
    f.qty.addEventListener('input', tot); f.pu.addEventListener('input', tot);
    if (isNew) { const fillPu = () => { const sr = ser.find((z) => z.id === f.series.value); const base = sr && Number(sr.unit_price); if (base > 0) { f.pu.value = B.mask.fmtMoney(base, 12, 2); tot(); } else { f.pu.value = ''; tot(); } }; f.series.addEventListener('change', fillPu); fillPu(); }
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    box.querySelector('[data-act=ok]').onclick = async (ev) => {
      const q = Number(String(f.qty.value).replace(/\D/g, '')), p = B.mask.parse(f.pu.value);
      if (isNew && !f.investor.value) { B.fieldError(f.investor, 'Escolha o investidor'); return; }
      if (!(q > 0) || !(p > 0)) { err.hidden = false; err.textContent = 'Informe a quantidade e o P.U.'; return; }
      const body = { id: x.id || null, investor_id: isNew ? f.investor.value : undefined, series_id: isNew ? f.series.value : undefined, quantity: q, unit_price: p, status: x.status === 'pending' ? 'pending' : 'paid', pay_date: x.status === 'pending' ? null : B.mask.iso(f.pay_date), ...B.commission.read(f) };
      try { const sv = await run(ev.currentTarget, () => rpc('partner_sub_save', { p: body }), 'Integralização salva'); await setRcv((sv && sv.id) || x.id, f.rcv_acc.value); closeModal(); done && done(); } catch (e) { err.hidden = false; err.textContent = B.message(e); }
    };
  }

  /* Detalhe da posição: todas as integralizações do investidor naquela série */
  /* Detalhe de uma integralização: o que foi pago, quanto vale hoje, boletim e edição */
  function lotDrawer(x, ctx, again) {
    const st = SUB[x.status] || [x.status, ''], cost = x.remaining * Number(x.unit_price || 0), gain = x.status === 'paid' ? x.value - cost : 0;
    const kpi = B.mini;
    const line = B.dline;
    const sent = ctx.bol[x.id];
    const bolTxt = !sent ? 'Não enviado' : sent.status === 'draft' ? 'Rascunho' : (sent.signers || []).every((g) => g.status === 'signed') ? 'Totalmente assinado' : 'Enviado, aguardando assinaturas';
    const box = B.drawer({ title: x.investor, subtitle: `${esc(serie(x.series))} · integralização de ${esc(date(x.pay_date || x.created_at))}`,
      body: `<div class="mini-row">${kpi('Valor inicial', brl(x.amount), `${esc(x.quantity)} debêntures`)}${kpi('Valor atual', brl(x.value), x.curPu ? 'P.U. hoje R$ ' + pu(x.curPu) : '')}${x.status === 'paid' ? kpi('Rendimento', (gain >= 0 ? '+' : '') + brl(gain), cost ? ((gain / cost) * 100).toFixed(2).replace('.', ',') + '%' : '', gain >= 0 ? '#2e7a57' : '#c73053') : ''}</div>
        <div class="u-mt14">${line('Situação', `<span class="tag ${st[1]}">${x.closed && x.status === 'paid' ? 'Resgatada' : st[0]}</span>`)}${line('P.U. adquirido', 'R$ ' + pu(x.unit_price))}${line('Quantidade adquirida', esc(x.quantity))}${x.status === 'paid' ? line('Quantidade em posição', esc(x.remaining)) : ''}${line('Data da integralização', esc(date(x.pay_date || x.created_at)))}${x.originator ? line('Originador', esc(x.originator)) : ''}${x.commission_amount ? line('Comissão', brl(x.commission_amount)) : ''}${line('Boletim', bolTxt)}</div>`,
      foot: `<button class="btn secondary" data-act="close">Fechar</button><button class="btn danger" data-act="del">Excluir</button><button class="btn secondary" data-act="edit">Editar</button>${x.status === 'pending' ? '<button class="btn secondary" data-act="pix">Pix</button><button class="btn" data-act="pay">Registrar pagamento</button>' : ''}${x.status !== 'cancelled' ? '<button class="btn" data-act="bol">Boletim</button>' : ''}` });
    const q = (a) => box.querySelector(`[data-act=${a}]`);
    const item = { document: x.document, investor: x.investor, series: x.series };
    q('close').onclick = () => closeModal();
    q('edit').onclick = () => { closeModal(); subForm(x, again); };
    const bl = q('bol'); if (bl) bl.onclick = () => B.boletimPopup('subscricao', x.id, item, again).catch((e) => toast(B.message(e), true));
    const px = q('pix'); if (px) px.onclick = () => pixModal(x, ctx.me);
    const py = q('pay'); if (py) py.onclick = async () => {
      const ok = await B.confirmAction({ title: 'Registrar recebimento', text: 'Marcar esta integralização como paga? Use depois de conferir o Pix na conta do fundo.', confirmLabel: 'Registrar recebimento' });
      if (ok == null) return;
      try { await run(py, () => rpc('partner_sub_confirm', { p_id: x.id }), 'Pagamento confirmado'); closeModal(); again(); } catch (_) { /* já avisado */ }
    };
    q('del').onclick = async () => {
      const ok = await B.confirmAction({ title: 'Excluir integralização', text: 'A integralização e o boletim ligado a ela são apagados e a posição do investidor é recalculada. Não dá para desfazer.', confirmLabel: 'Excluir', danger: true });
      if (ok == null) return;
      try { await run(q('del'), () => rpc('partner_sub_delete', { p_id: x.id }), 'Integralização excluída'); closeModal(); again(); } catch (_) { /* já avisado */ }
    };
  }


  /* ---------------- Importar posições (CSV) ---------------- */
  function importPositions(done) {
    const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const box = B.drawer({ title: 'Importar posições', subtitle: 'CSV com uma linha por integralização já paga.',
      body: `<div class="fsec"><h3>Arquivo</h3><label class="filebox"><input type="file" id="ip-file" accept=".csv,.txt,text/csv" hidden><span class="btn secondary sm">Escolher CSV</span><span class="fname" id="ip-name">Nenhum arquivo escolhido</span></label>
        <div class="u-mt8 help">Colunas: Data de integralização · Investidor · CPF/CNPJ · Emissão · Série · Quantidade · P.U. (separador ponto e vírgula). O investidor é encontrado pelo CPF/CNPJ e a série pela emissão e número.</div></div>
      <div id="ip-res"></div><div class="error-box" id="ip-err" hidden></div>`,
      foot: '<button class="btn secondary" data-act="cancel">Fechar</button><button class="btn" data-act="ok" disabled>Importar</button>' });
    const res = box.querySelector('#ip-res'), err = box.querySelector('#ip-err'), ok = box.querySelector('[data-act=ok]');
    let rows = [];
    const split = (line, d) => { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === d && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map((x) => x.trim()); };
    const iso = (t) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t) || null; if (m) return `${m[3]}-${m[2]}-${m[1]}`; return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ''; };
    const nm = (t) => { const v = parseFloat(String(t || '').replace(/\./g, '').replace(',', '.')); return isFinite(v) ? v : null; };
    const parse = (txt) => {
      const lines = txt.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) return [];
      const d = lines[0].includes(';') ? ';' : ',', head = split(lines[0], d).map(fold);
      const ix = (re) => head.findIndex((h) => re.test(h));
      const c = { date: ix(/data/), doc: ix(/cpf|cnpj|document/), em: ix(/emiss/), se: ix(/^serie/), q: ix(/quant/), pu: ix(/^p\.?u/) };
      if (c.date < 0 || c.doc < 0 || c.em < 0 || c.se < 0 || c.q < 0) return null;
      return lines.slice(1).map((l) => { const r = split(l, d); return { date: iso(r[c.date]), document: r[c.doc], emission: r[c.em], series: r[c.se], quantity: nm(r[c.q]), unit_price: c.pu >= 0 ? nm(r[c.pu]) : 1000 }; });
    };
    const show = (r) => {
      const bad = r.rows.filter((x) => x.status !== 'ok');
      res.innerHTML = `<div class="fsec"><h3>Conferência</h3><div class="sumcard"><span class="lbl">Prontas para importar</span><span class="big">${r.ok}</span>
        <div class="sub"><span>Já existentes <b>${r.skipped}</b></span><span>Com problema <b>${r.errors}</b></span></div></div>
        ${bad.length ? `<div class="u-mt10 small">${bad.slice(0, 40).map((x) => `<div>Linha ${x.row + 1}: ${esc(x.message)}</div>`).join('')}${bad.length > 40 ? `<div class="muted">… e mais ${bad.length - 40}</div>` : ''}</div>` : ''}</div>`;
      ok.disabled = !r.ok; ok.textContent = r.ok ? `Importar ${r.ok} ${r.ok === 1 ? 'integralização' : 'integralizações'}` : 'Importar';
    };
    box.querySelector('[data-act=cancel]').onclick = () => closeModal();
    box.querySelector('#ip-file').onchange = async (e) => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      err.hidden = true; res.innerHTML = ''; ok.disabled = true; rows = [];
      box.querySelector('#ip-name').textContent = file.name;
      try {
        const buf = await file.arrayBuffer(); let txt;
        try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { txt = new TextDecoder('windows-1252').decode(buf); }
        const p = parse(txt);
        if (!p || !p.length) { err.hidden = false; err.textContent = 'Não reconheci as colunas. Use o modelo: Data de integralização; Investidor; CPF/CNPJ; Emissão; Série; Quantidade; P.U.'; return; }
        if (p.length > 1000) { err.hidden = false; err.textContent = 'Máximo de 1.000 linhas por importação.'; return; }
        rows = p; show(await rpc('partner_subs_import', { p_rows: rows, p_dry: true }));
      } catch (e2) { err.hidden = false; err.textContent = B.message(e2); }
    };
    ok.onclick = async () => {
      try { const r = await run(ok, () => rpc('partner_subs_import', { p_rows: rows, p_dry: false })); toast(`${r.ok} ${r.ok === 1 ? 'integralização importada' : 'integralizações importadas'}${r.skipped ? ` · ${r.skipped} já existiam` : ''}`); closeModal(); done(); } catch (_) { /* já avisado */ }
    };
  }

  /* ---------------- Posições (uma linha por integralização) ---------------- */
  let posView = 'open', posF = { q: '', series: '', from: '', to: '' };
  async function positionsTab(el, me, host) {
    const [subsAll, series, reds, cols] = await Promise.all([rpc('partner_subs_list'), rpc('partner_series_list'), rpc('partner_redemptions_list'), rpc('partner_collections_list').catch(() => [])]);
    const puOf = {}; series.forEach((z) => { puOf[z.id] = Number(z.current_pu); });
    const redQ = {}; reds.filter((r) => r.status === 'paid' && r.kind !== 'juros').forEach((r) => { const k = r.document + '|' + r.series; redQ[k] = (redQ[k] || 0) + Number(r.quantity); });
    const lots = subsAll.map((x) => ({ ...x, quantity: Number(x.quantity || 0) }));
    lots.filter((x) => x.status === 'paid').sort((a, b) => String(a.pay_date || a.created_at).localeCompare(String(b.pay_date || b.created_at))).forEach((x) => { const k = x.document + '|' + x.series, take = Math.min(redQ[k] || 0, x.quantity); redQ[k] = (redQ[k] || 0) - take; x.remaining = x.quantity - take; });
    lots.forEach((x) => { if (x.status === 'pending') x.remaining = x.quantity; if (x.status === 'cancelled') x.remaining = 0; x.curPu = x.cur_pu != null ? Number(x.cur_pu) : puOf[x.series_id]; x.value = x.status === 'pending' ? Number(x.amount) : x.remaining * (x.curPu || Number(x.unit_price)); x.closed = x.status === 'cancelled' || (x.status === 'paid' && x.remaining === 0); });
    const bol = {}; cols.filter((c) => c.kind === 'boletim_subscricao' && c.status !== 'cancelled').forEach((c) => { bol[c.ref_id] = c; });
    const pill = (k, l, n) => `<button type="button" data-view="${k}" class="btn ${posView === k ? '' : 'secondary'} sm">${l} <span style="opacity:.7">${n}</span></button>`;
    const tagOf = (x) => (x.status === 'cancelled' ? ['Cancelada', ''] : x.closed ? ['Resgatada', ''] : x.status === 'pending' ? ['Aguardando pagamento', 'warning'] : ['Integralizada', 'success']);
    const gainOf = (x) => (x.status === 'paid' ? x.value - x.remaining * Number(x.unit_price || 0) : 0);
    const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const seriesNames = [...new Set(lots.map((x) => x.series))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    const dayOf = (x) => String(x.pay_date || x.created_at || '').slice(0, 10);
    const filtered = () => {
      const q = fold(posF.q).trim(), qd = posF.q.replace(/\D/g, '');
      return lots.filter((x) => (!q || fold(x.investor).includes(q) || (qd && String(x.document || '').includes(qd))) && (!posF.series || x.series === posF.series) && (!posF.from || dayOf(x) >= posF.from) && (!posF.to || dayOf(x) <= posF.to));
    };
    const sumOf = (list, fn) => list.reduce((t, x) => t + fn(x), 0);
    const filtering = () => !!(posF.q || posF.series || posF.from || posF.to);
    const nAct = () => (posF.q ? 1 : 0) + (posF.series ? 1 : 0) + (posF.from || posF.to ? 1 : 0);
    host.innerHTML = `<div class="row between" style="gap:8px;margin-bottom:12px;flex-wrap:wrap"><div id="pp-pills" class="row" style="gap:8px"></div>
        <button type="button" class="btn secondary sm" id="pp-filt" aria-expanded="false">Filtros <span class="tag brand" id="pp-badge" hidden></span></button></div>
      <div class="card" id="pp-panel" hidden style="margin-bottom:12px"><div class="fgrid">
        <div class="field"><label>Investidor ou CPF/CNPJ</label><input class="input" name="q" type="search" placeholder="Buscar" value="${esc(posF.q)}"></div>
        <div class="field"><label>Série</label><select class="input" name="series"><option value="">Todas as séries</option>${seriesNames.map((n) => `<option value="${esc(n)}" ${n === posF.series ? 'selected' : ''}>${esc(serie(n))}</option>`).join('')}</select></div>
        <div class="field"><label>Período</label><input class="input" id="pp-per" placeholder="Selecione o período"></div></div>
        <div class="row" style="justify-content:flex-end;margin-top:8px"><button type="button" class="linkbtn" id="pp-clear">Limpar filtros</button></div></div>
      <div id="pp-list"></div>`;
    const panel = host.querySelector('#pp-panel'); panel.hidden = !nAct();
    let shown = lots;
    const draw = () => {
      const base = filtered(), open = base.filter((x) => !x.closed), closed = base.filter((x) => x.closed);
      shown = posView === 'closed' ? closed : posView === 'open' ? open : base;
      host.querySelector('#pp-pills').innerHTML = pill('open', 'Abertas', open.length) + pill('closed', 'Fechadas', closed.length) + pill('all', 'Tudo', base.length);
      const bd = host.querySelector('#pp-badge'); bd.hidden = !nAct(); bd.textContent = nAct();
      const pg = B.ui.pager('pos', shown, { unit: shown.length === 1 ? 'integralização' : 'integralizações', sig: posView + JSON.stringify(posF), cols: [dayOf, (x) => x.investor, (x) => x.series, (x) => Number(x.status === 'paid' ? x.remaining : x.quantity), (x) => Number(x.amount), (x) => Number(x.status === 'cancelled' ? 0 : x.value), gainOf, (x) => tagOf(x)[0]] });
      host.querySelector('#pp-list').innerHTML = shown.length ? `<div class="card flush"><div class="table-wrap"><table class="deb"><thead><tr><th>Integralização</th><th>Investidor</th><th>Série</th><th class="num">Qtd.</th><th class="num">Valor inicial</th><th class="num">Valor atual</th><th class="num">Rendimento</th><th>Situação</th><th></th></tr></thead><tbody>
        ${pg.rows.map((x) => { const t = tagOf(x), g = gainOf(x); return `<tr><td>${esc(date(x.pay_date || x.created_at))}</td><td><b>${esc(x.investor)}</b></td><td>${esc(serie(x.series))}</td><td class="num">${esc(x.status === 'paid' ? x.remaining : x.quantity)}</td><td class="num">${brl(x.amount)}</td><td class="num"><b>${brl(x.status === 'cancelled' ? x.amount : x.value)}</b></td><td class="num" style="color:var(--${g < 0 ? 'danger' : 'success'}, inherit)">${x.status === 'paid' ? brl(g) : '—'}</td><td><span class="tag ${t[1]}">${t[0]}</span></td><td class="num"><button class="btn ghost sm" data-lot="${esc(x.id)}">Ver mais</button></td></tr>`; }).join('')}</tbody>
        <tfoot><tr><td colspan="3">Total${filtering() ? ' (filtrado)' : ''}</td><td class="num">${sumOf(shown, (x) => (x.status === 'paid' ? x.remaining : x.quantity))}</td><td class="num">${brl(sumOf(shown, (x) => Number(x.amount)))}</td><td class="num">${brl(sumOf(shown, (x) => (x.status === 'cancelled' ? 0 : x.value)))}</td><td class="num">${brl(sumOf(shown, gainOf))}</td><td colspan="2"></td></tr></tfoot></table></div>${pg.bar}</div>`
        : `<div class="card">${empty(filtering() ? 'Nenhuma integralização com esses filtros.' : posView === 'closed' ? 'Nenhuma integralização fechada.' : posView === 'open' ? 'Nenhuma integralização aberta. Use "Adicionar posição" para registrar uma.' : 'Nenhuma integralização ainda. Use "Adicionar posição" para registrar uma.')}</div>`;
      B.ui.pagerBind(host, 'pos', draw);
      host.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { posView = b.dataset.view; draw(); }));
      host.querySelectorAll('[data-lot]').forEach((b) => (b.onclick = () => lotDrawer(lots.find((x) => x.id === b.dataset.lot), { me, bol }, again)));
    };
    el._export = () => csv('posicoes', ['Integralização', 'Investidor', 'CPF/CNPJ', 'Série', 'Quantidade', 'P.U. adquirido', 'Valor inicial', 'P.U. atual', 'Valor atual', 'Situação'], shown.map((x) => [x.pay_date || x.created_at.slice(0, 10), x.investor, x.document, serie(x.series), x.status === 'paid' ? x.remaining : x.quantity, num(x.unit_price), num(x.amount), num(x.curPu), num(x.value), tagOf(x)[0]]));
    const again = () => positionsTab(el, me, host);
    let tmr = null;
    const per = B.mask.rangePicker(host.querySelector('#pp-per'), { get: () => ({ from: posF.from, to: posF.to }), set: (f, t2) => { posF.from = f; posF.to = t2; draw(); } });
    host.querySelectorAll('#pp-panel [name]').forEach((inp) => { const h = () => { posF[inp.name] = inp.value; clearTimeout(tmr); tmr = setTimeout(draw, inp.name === 'q' ? 200 : 0); }; inp.addEventListener('input', h); inp.addEventListener('change', h); });
    host.querySelector('#pp-clear').onclick = () => { posF = { q: '', series: '', from: '', to: '' }; host.querySelectorAll('#pp-panel [name]').forEach((i) => { i.value = ''; }); per.refresh(); draw(); };
    host.querySelector('#pp-filt').onclick = (e) => { panel.hidden = !panel.hidden; e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden)); };
    draw();
    const n = el.querySelector('#new'); if (n) n.onclick = () => subForm(null, again);
    const im = el.querySelector('#imp'); if (im) im.onclick = () => importPositions(again);
  }

  /* ---------------- Resgates ---------------- */
  const RST = { pending: ['Efetivado', 'success'], paid: ['Efetivado', 'success'], cancelled: ['Cancelado', ''] };
  const isJ = (x) => !!x && x.kind === 'juros';
  const kindOf = (x) => (isJ(x) ? 'juros' : 'resgate');
  const kindTag = (x) => (isJ(x) ? '<span class="tag brand" title="Pagamento de juros">Juros<span class="sr-only"> (pagamento de juros)</span></span>' : '<span class="tag" title="Resgate">Resgate</span>');
  const dayOfR = (x) => String(x.pay_date || x.created_at || '').slice(0, 10);
  const posKey = (x) => String(x.document || '') + '|' + String(x.series || '');

  /* Mensagem de um motivo/erro do servidor. A regra de resgate antecipado ganha a data de liberação (vem do cartão da posição). */
  const reasonMsg = (e, card, name) => {
    const raw = typeof e === 'string' ? e : (e && e.message) || '';
    if (/early_redemption_blocked|not_redeemable/.test(raw)) {
      const m = card && card.maturity ? ` O resgate fica liberado a partir de ${date(card.maturity)}.` : '';
      return `A série ${name} não permite resgate antecipado.${m} Escolha outra data ou outro tipo.`;
    }
    return B.message(e);
  };

  const MODES = [['qty', 'Quantidade'], ['interest', 'Rendimentos']];
  const MODE_HELP = {
    qty: 'Resgata essa quantidade de debêntures pelo valor da data escolhida.',
    value: 'Informe o valor bruto. O sistema calcula a quantidade de debêntures.',
    interest: 'Paga só o rendimento e mantém as debêntures. O rendimento volta a contar do zero a partir da data do pagamento.',
  };
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  async function newRedemption(done, pre) {
    pre = pre || {};
    const opener = document.activeElement;
    const box = B.drawer({ title: 'Novo resgate', subtitle: 'Resgate ou pagamento de juros das debêntures de um investidor. IR e IOF incidem sobre o rendimento. O resgate vale ao criar; o pagamento ao investidor fica na Tesouraria.',
      body: '<div id="rb"></div>',
      foot: '<button class="btn secondary" data-act="cancel">Cancelar</button><button class="btn" data-act="ok" disabled>Criar resgate</button>' });
    const host = box.querySelector('#rb'), ok = box.querySelector('[data-act=ok]'), cancel = box.querySelector('[data-act=cancel]');
    cancel.onclick = () => closeModal();
    /* foco preso na gaveta e devolvido a quem abriu */
    box.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Tab') return;
      const els = [...box.querySelectorAll(FOCUSABLE)].filter((e) => e.offsetParent !== null);
      if (!els.length) return;
      const a = els[0], z = els[els.length - 1];
      if (ev.shiftKey && (document.activeElement === a || !box.contains(document.activeElement))) { ev.preventDefault(); z.focus(); }
      else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); }
    });
    const rootEl = document.getElementById('modal-root');
    const mo = new MutationObserver(() => { if (!box.isConnected) { mo.disconnect(); if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus(); } });
    mo.observe(rootEl, { childList: true });

    let pos = [], bankAccs = [];
    const loadPos = async () => {
      ok.hidden = false; ok.disabled = true; cancel.textContent = 'Cancelar';
      host.innerHTML = `<div class="small muted" role="status">Carregando posições…</div><div class="rj-skel" aria-hidden="true"></div>`;
      bankAccs = await rpc('partner_bank_accounts').catch(() => []);
      try { pos = await rpc('partner_positions'); } catch (_) {
        host.innerHTML = '<div class="error-box" role="alert">Não foi possível carregar as posições. Tente de novo.</div><div class="u-mt12"><button type="button" class="btn secondary" id="rb-retry">Tentar de novo</button></div>';
        host.querySelector('#rb-retry').onclick = loadPos; host.querySelector('#rb-retry').focus(); return;
      }
      if (!pos.length) {
        host.innerHTML = '<div class="rj-empty"><p class="u-m0"><b>Ainda não há posição para resgatar.</b></p><p class="muted">Quando houver uma integralização efetivada, ela aparece aqui.</p></div>';
        ok.hidden = true; cancel.textContent = 'Fechar'; cancel.focus(); return;
      }
      build();
    };

    function build() {
      host.innerHTML = `<form id="rf" novalidate>
        <div class="error-box" id="rf-err" role="alert" hidden></div>
        <div class="fsec"><h3 id="rf-ph">Posição</h3>
          <select class="input" id="rf-pos" name="pos" aria-labelledby="rf-ph">${pos.map((x, i) => `<option value="${i}">${esc(x.investor)} · ${esc(serie(x.series))} (${qty(x.quantity)} debêntures)</option>`).join('')}</select>
          <div class="sumcard" id="rf-card" aria-busy="true"></div></div>
        <div class="fsec"><h3 id="rf-th">Tipo de resgate</h3>
          <div class="seg" role="radiogroup" aria-labelledby="rf-th" id="rf-seg">${MODES.map(([v, l]) => `<button type="button" role="radio" data-m="${v}" aria-checked="false" tabindex="-1">${l}</button>`).join('')}</div>
          <div class="help" id="rf-help"></div><div class="help rj-why" id="rf-why"></div>
          <div id="rf-fields" class="rj-fields">
            <div class="field" id="g-qty"><label for="rf-qty">Quantidade de debêntures</label><input class="input" id="rf-qty" name="qty" inputmode="decimal" placeholder="0" aria-describedby="rf-qty-err" autocomplete="off"><div class="ferr" id="rf-qty-err" role="alert"></div><div class="u-mt10"><button type="button" class="btn secondary sm" id="rf-qtyall">Tudo</button></div></div>
            <div id="g-int"><label class="switch-row"><input type="checkbox" role="switch" name="all_int" id="rf-allint" checked><span class="switch" aria-hidden="true"></span><span><b>Pagar todo o rendimento disponível</b></span></label>
              <div class="field" id="g-amt" hidden><label for="rf-amt">Valor bruto a pagar (R$)</label>${B.affix('<input class="input" id="rf-amt" name="amount" data-mask="money" placeholder="0,00" aria-describedby="rf-amt-err">', { pre: 'R$' })}<div class="ferr" id="rf-amt-err" role="alert"></div></div></div>
            <div class="field"><label for="rf-date" id="rf-datel">Data do resgate</label><input class="input" id="rf-date" name="on_date" data-mask="date" value="${esc(B.mask.toBr(today()))}"></div>
            <div class="field"><label for="rf-acc">Conta bancária que paga</label><select class="input" id="rf-acc" name="pay_acc"><option value="">Pagar depois, pela Tesouraria</option>${bankAccs.map((a) => `<option value="${esc(a.id)}">${esc(a.label || a.name || 'Conta')}</option>`).join('')}</select><div class="help">Com a conta escolhida, o pagamento ao investidor é registrado agora, na data do resgate, e o banco é movimentado. Sem conta, o pagamento fica pendente na Tesouraria.</div></div>
          </div></div>
        <div class="fsec"><h3>Prévia</h3><div class="sumcard rj-prev" id="rcalc" aria-live="polite"></div></div></form>`;
      B.mask.attach(host);
      const f = host.querySelector('#rf'), card$ = host.querySelector('#rf-card'), prev = host.querySelector('#rcalc'), err = host.querySelector('#rf-err');
      const seg = host.querySelector('#rf-seg'), why = host.querySelector('#rf-why'), help = host.querySelector('#rf-help');
      const qtyEl = f.querySelector('#rf-qty'), amtEl = f.querySelector('#rf-amt'), allInt = f.querySelector('#rf-allint'), dateEl = f.querySelector('#rf-date'), allBtn = f.querySelector('#rf-qtyall');
      let mode = 'qty', card = null, cardKey = '', seq = 0, last = null, timer = null, touched = false, busy = false;
      const curPos = () => pos[Number(f.pos.value)];
      const sName = () => { const p = curPos(); return p ? serie(p.series) : ''; };
      const off = (m) => (m === 'interest' && !!card && card.interest_supported === false && card.reason === 'series_not_supported');
      const fieldErr = (el, msg) => {
        const e = f.querySelector('#' + el.id + '-err'); if (e) e.textContent = msg || '';
        el.classList.toggle('bad', !!msg); if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      };
      const showErr = (msg) => { err.hidden = false; err.textContent = msg; err.scrollIntoView({ block: 'nearest' }); };
      const hideErr = () => { err.hidden = true; err.textContent = ''; };

      const renderCard = (state, e) => {
        const p = curPos();
        card$.setAttribute('aria-busy', String(state === 'loading'));
        if (state === 'error') {
          card$.innerHTML = `<div class="error-box" role="alert">${esc(B.message(e) || 'Não foi possível carregar a posição.')}</div><div><button type="button" class="btn secondary sm" id="rf-cretry">Tentar de novo</button></div>`;
          card$.querySelector('#rf-cretry').onclick = () => { cardKey = ''; schedule(0); };
          return;
        }
        const c = state === 'ok' && card ? card : null, v = (x) => (c ? x : '—');
        const mc = (l, val, sub) => `<div class="mini-card"><dt class="small muted">${l}</dt><dd class="mini-v">${val}</dd>${sub ? `<dd class="small muted">${sub}</dd>` : ''}</div>`;
        card$.innerHTML = `<div class="pc-title"><b>Posição de ${esc(p.investor)} · ${esc(serie(p.series))}</b></div>
          <dl class="mini-row pc">${mc('Quantidade', v(c && qty(c.quantity)), 'debêntures')}${mc('Aplicado', v(c && brl(c.invested)), 'Principal')}${mc('Valor atual', v(c && brl(c.value)), c ? 'em ' + esc(date(c.date)) : 'calculando…')}${mc('Rendimento acumulado', v(c && brl(c.accrued)), 'Disponível para pagar')}</dl>`;
      };

      const updateSeg = () => {
        seg.querySelectorAll('button').forEach((b) => {
          const m = b.dataset.m, on = m === mode, dis = off(m);
          b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
          b.classList.toggle('dis', dis);
          if (dis) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-describedby', 'rf-why'); } else { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-describedby'); }
        });
        why.innerHTML = [off('interest') ? esc(B.message('series_not_supported')) : ''].filter(Boolean).map((t) => `<div>${t}</div>`).join('');
        help.textContent = MODE_HELP[mode];
        f.querySelector('#g-qty').hidden = mode !== 'qty';
        f.querySelector('#g-int').hidden = mode !== 'interest';
        f.querySelector('#g-amt').hidden = mode !== 'interest' || allInt.checked;
        f.querySelector('#rf-datel').textContent = mode === 'interest' ? 'Data do pagamento' : 'Data do resgate';
        ok.textContent = mode === 'interest' ? 'Pagar juros' : 'Criar resgate';
      };
      const setMode = (m, focus) => {
        if (off(m) || m === mode) { if (focus) seg.querySelector(`[data-m="${mode}"]`).focus(); return; }
        mode = m; updateSeg(); if (focus) seg.querySelector(`[data-m="${m}"]`).focus(); schedule(0);
      };
      seg.querySelectorAll('button').forEach((b) => (b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') { why.scrollIntoView({ block: 'nearest' }); return; } setMode(b.dataset.m, false); }));
      seg.addEventListener('keydown', (ev) => {
        const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }; if (!keys[ev.key]) return;
        ev.preventDefault();
        const ms = MODES.map((x) => x[0]); let i = ms.indexOf(mode);
        for (let n = 0; n < ms.length; n++) { i = (i + keys[ev.key] + ms.length) % ms.length; if (!off(ms[i])) { setMode(ms[i], true); return; } }
      });

      const prevSet = (html, busy) => { prev.innerHTML = html; prev.setAttribute('aria-busy', String(!!busy)); };
      const prevIdle = (t) => prevSet(`<div class="small muted">${esc(t)}</div>`);
      const prevNotice = (t, hint) => prevSet(`<div class="rj-notice" role="status"><b>${esc(t)}</b>${hint ? `<div class="small muted">${esc(hint)}</div>` : ''}</div>`);
      const prevError = (msg) => {
        prevSet(`<div class="error-box" role="alert">${esc(msg)}</div><div><button type="button" class="btn secondary sm" id="rf-recalc">Calcular de novo</button></div>`);
        prev.querySelector('#rf-recalc').onclick = () => schedule(0);
      };
      const item = (l, v, cls) => `<div class="${cls || ''}"><span class="small muted">${l}</span><b>${v}</b></div>`;
      const prevResult = (c, puTxt, after, note) => {
        prevSet(`<span class="sr-only">Prévia atualizada. Líquido ao investidor ${esc(brl(c.net))}.</span>
          <div class="pv-grid">${item('P.U.', puTxt)}${item('Valor bruto', brl(c.gross))}${item('Rendimento', brl(c.gain != null ? c.gain : c.gross))}${item('IOF', brl(c.iof))}${item('IR', brl(c.ir))}${item('Líquido ao investidor', brl(c.net), 'pv-net')}</div>
          ${after ? `<div class="pv-after"><div class="small muted"><b>Posição depois do resgate</b></div>
            <div>Quantidade <b>${esc(qty(after.qBefore))} → ${esc(qty(after.qAfter))} debêntures</b>${after.qBefore === after.qAfter ? ' <span class="small muted">(sem alteração)</span>' : ''}</div>
            <div>Valor da posição <b>${esc(brl(after.vBefore))} → ${esc(brl(after.vAfter))}</b></div></div>` : ''}
          ${note ? `<div class="small muted pv-note">${note}</div>` : ''}`);
      };

      async function recalc() {
        const my = ++seq; last = null; ok.disabled = true; hideErr();
        const p = curPos(); if (!p) return;
        const d = B.mask.iso(dateEl);
        if (!d) { prevIdle('Informe a data no formato dd/mm/aaaa para ver a prévia.'); return; }
        prevSet('<div class="small muted" role="status">Calculando…</div>', true);
        const key = `${p.series_id}|${p.investor_id}|${d}`;
        if (key !== cardKey) {
          renderCard('loading');
          try { card = await rpc('partner_position_card', { p_series: p.series_id, p_investor: p.investor_id, p_date: d }); } catch (e) {
            if (my !== seq) return; card = null; cardKey = ''; renderCard('error', e); updateSeg();
            prevIdle('A prévia aparece depois que a posição carregar.'); return;
          }
          if (my !== seq) return;
          cardKey = key; renderCard('ok');
          if (mode === 'interest' && off('interest')) mode = 'qty';
          updateSeg();
        }
        const q = Number(card.quantity), setDis = (b) => { qtyEl.disabled = b; allBtn.disabled = b; allInt.disabled = b; amtEl.disabled = b; };
        if (!(q > 0)) { setDis(true); prevNotice('Esta posição não tem debêntures para resgatar.', 'Escolha outra posição ou outra data.'); return; }
        setDis(false);
        try {
          if (mode === 'interest') {
            if (card.interest_supported === false) { prevNotice(reasonMsg(card.reason, card, sName())); return; }
            if (!(Number(card.accrued) > 0)) { prevNotice(`Esta posição ainda não tem rendimento para pagar. O rendimento acumulado é ${brl(card.accrued)} em ${date(card.date)}.`, 'Escolha outra data ou outro tipo de resgate.'); return; }
            let amt = null; fieldErr(amtEl, '');
            if (!allInt.checked) {
              amt = B.mask.parse(amtEl.value);
              if (!(amt > 0)) { if (touched) fieldErr(amtEl, 'Informe o valor bruto a pagar.'); prevIdle('Informe o valor para ver a prévia.'); return; }
              if (amt > Number(card.accrued)) { fieldErr(amtEl, `O valor passa do rendimento disponível (${brl(card.accrued)}).`); prevIdle('Corrija o valor para ver a prévia.'); return; }
            }
            const c = await rpc('partner_interest_preview', { p_series: p.series_id, p_investor: p.investor_id, p_date: d, p_amount: amt });
            if (my !== seq) return;
            if (!c || c.supported === false) { prevNotice(reasonMsg(c && c.reason, card, sName())); return; }
            last = { kind: 'interest', p, d, amt };
            const b = c.before || {}, a = c.after || {};
            prevResult(c, '—', null, c.exempt ? 'Isento de IR e IOF: pessoa física em série isenta.' : '');
          } else {
            let qv;
            fieldErr(qtyEl, '');
            {
              const raw = String(qtyEl.value).replace(/[^\d,]/g, '').replace(',', '.'); qv = Number(raw);
              if (!raw || !(qv > 0)) { if (touched) fieldErr(qtyEl, 'Informe a quantidade'); prevIdle('Informe a quantidade para ver a prévia.'); return; }
              if (qv > q) { fieldErr(qtyEl, `A quantidade não pode passar de ${qty(q)} debêntures`); prevIdle('Corrija a quantidade para ver a prévia.'); return; }
            }
            const c = await rpc('partner_redemption_preview', { p_series: p.series_id, p_investor: p.investor_id, p_qty: qv, p_date: d });
            if (my !== seq) return;
            last = { kind: 'resgate', p, d, q: qv };
            const rest = Math.max(0, Number((q - qv).toFixed(6)));
            prevResult(c, 'R$ ' + pu8(c.pu), { qBefore: q, qAfter: rest, vBefore: Number(card.value), vAfter: rest === 0 ? 0 : Math.max(0, Number(card.value) - Number(c.gross)) }, rest === 0 ? 'A posição será encerrada.' : '');
          }
          if (!busy) ok.disabled = false;
        } catch (e) {
          if (my !== seq) return;
          if (/no_interest_available/.test(e && e.message || '')) { prevNotice(`Esta posição ainda não tem rendimento para pagar. O rendimento acumulado é ${brl(card && card.accrued)} em ${date(d)}.`, 'Escolha outra data ou outro tipo de resgate.'); return; }
          prevError(reasonMsg(e, card, sName()) || 'Não foi possível calcular o resgate. Confira os dados e tente de novo.');
        }
      }
      function schedule(ms) {
        clearTimeout(timer); last = null; ok.disabled = true; seq++;
        prevSet('<div class="small muted" role="status">Calculando…</div>', true);
        timer = setTimeout(recalc, ms == null ? 300 : ms);
      }
      f.addEventListener('submit', (ev) => ev.preventDefault());
      f.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && ev.target.type !== 'checkbox') { ev.preventDefault(); if (!ok.disabled) ok.click(); } });
      f.pos.addEventListener('change', () => { card = null; cardKey = ''; touched = false; fieldErr(qtyEl, ''); fieldErr(amtEl, ''); renderCard('loading'); updateSeg(); schedule(0); });
      qtyEl.addEventListener('input', () => { touched = true; schedule(); });
      qtyEl.addEventListener('blur', () => { touched = true; if (!qtyEl.value.trim() && mode === 'qty') schedule(0); });
      amtEl.addEventListener('input', () => { touched = true; schedule(); });
      amtEl.addEventListener('blur', () => { touched = true; });
      allInt.addEventListener('change', () => { f.querySelector('#g-amt').hidden = allInt.checked; fieldErr(amtEl, ''); if (!allInt.checked) amtEl.focus(); schedule(0); });
      dateEl.addEventListener('input', () => schedule());
      dateEl.addEventListener('change', () => schedule(0));

      allBtn.onclick = () => { if (!card) return; qtyEl.value = String(Number(card.quantity)).replace('.', ','); touched = true; qtyEl.focus(); schedule(0); };
      ok.onclick = async () => {
        if (!last || ok.disabled || busy) return;
        const l = last; hideErr(); ok.disabled = true; busy = true;
        try {
          if (l.kind === 'interest') {
            const body = { series_id: l.p.series_id, investor_id: l.p.investor_id, date: l.d };
            if (l.amt != null) body.amount = l.amt;
            await rpc('partner_interest_create', { p: body }); toast('Pagamento de juros criado');
          } else {
            const made = await rpc('partner_redemption_create', { p: { series_id: l.p.series_id, investor_id: l.p.investor_id, quantity: l.q, date: l.d } });
            const payAcc = f.pay_acc && f.pay_acc.value;
            if (payAcc && made && made.id) {
              try { await rpc('partner_treasury_pay', { p: { kind: 'resgate', ref_id: made.id, account_id: payAcc, date: l.d, event_id: null } }); toast('Resgate criado e pagamento registrado'); }
              catch (pe) { toast('Resgate criado, mas o pagamento não foi registrado: ' + B.message(pe) + ' Pague pela Tesouraria.', true); }
            } else toast('Resgate criado');
          }
          closeModal(); done();
        } catch (e) { busy = false; showErr(reasonMsg(e, card, sName()) || 'Não foi possível criar o resgate. Nada foi gravado.'); ok.disabled = false; }
      };

      const pi = pos.findIndex((x) => x.series_id === pre.series_id && x.investor_id === pre.investor_id);
      if (pi >= 0) { f.pos.value = String(pi); if (pre.quantity) { qtyEl.value = String(pre.quantity).replace('.', ','); touched = true; } }
      renderCard('loading'); updateSeg(); schedule(0);
      f.pos.focus();
    }
    loadPos();
  }

  function redemptionDrawer(x, again, lockMsg) {
    const j = isJ(x), st = RST[x.status] || [x.status, ''];
    const kpi = B.mini;
    const line = B.dline;
    const when = x.pay_date || x.created_at;
    const box = B.drawer({ title: x.investor, subtitle: `${esc(serie(x.series))} · ${j ? 'pagamento de juros' : 'resgate'} de ${esc(date(when))}`,
      body: `<div id="rd"></div>`,
      foot: `<button class="btn secondary" data-act="close">Fechar</button><button class="btn danger" data-act="del">Excluir</button><button class="btn secondary" data-act="edit">Editar</button>${j ? '' : '<button class="btn" data-act="bol">Boletim</button>'}` });
    const q = (a) => box.querySelector(`[data-act=${a}]`), host = box.querySelector('#rd');
    const view = () => {
      host.innerHTML = (j
        ? `<div class="mini-row">${kpi('Líquido ao investidor', brl(x.net), 'Pagamento de juros')}${kpi('Valor bruto', brl(x.gross), 'Debêntures mantidas')}</div>`
        : `<div class="mini-row">${kpi('Líquido ao investidor', brl(x.net), `${qty(x.quantity)} debêntures`)}${kpi('Valor bruto', brl(x.gross), 'P.U. R$ ' + pu8(x.unit_price))}</div>`)
        + `<div class="u-mt14">${line('Situação', `<span class="tag ${st[1]}">${st[0]}</span>`)}${line('Tipo', kindTag(x))}${line('Data', esc(date(when)))}${line('Custo das debêntures', brl(x.cost || 0))}${line('Rendimento', brl(x.gain))}${line('IOF', brl(x.iof))}${line('Imposto de renda', brl(x.ir))}${line('Líquido', brl(x.net))}${j ? line('Rendimento volta a contar de', esc(date(x.pay_date))) : ''}</div>`
        + (j && Array.isArray(x.lots) && x.lots.length ? `<h3 class="sec-h">Por integralização</h3><div class="table-wrap"><table class="deb"><thead><tr><th class="num">Idade</th><th class="num">Rendimento pago</th><th class="num">IOF</th><th class="num">IR</th></tr></thead><tbody>${x.lots.map((l) => `<tr><td class="num">${esc(Number(l.age_days))} dias</td><td class="num">${brl(l.paid)}</td><td class="num">${brl(l.iof)}</td><td class="num">${brl(l.ir)}</td></tr>`).join('')}</tbody></table></div>` : '')
        + (lockMsg ? `<div class="rj-notice u-mt14" id="rd-lock" role="status">${esc(lockMsg)}</div>` : '');
    };
    view();
    if (lockMsg) { ['del', 'edit'].forEach((a) => { q(a).disabled = true; q(a).setAttribute('aria-describedby', 'rd-lock'); }); }
    q('close').onclick = () => closeModal();
    if (!j) q('bol').onclick = () => B.boletimPopup('resgate', x.id, x, again).catch((e) => toast(B.message(e), true));
    q('edit').onclick = () => {
      host.innerHTML = j
        ? `<form id="ef" novalidate><div class="fgrid"><div class="field"><label for="ef-amt">Valor bruto a pagar (R$)</label>${B.affix(`<input class="input" id="ef-amt" name="amount" data-mask="money" placeholder="0,00" value="${esc(B.mask.fmtMoney(x.gross))}">`, { pre: 'R$' })}</div>
          <div class="field"><label for="ef-date">Data do pagamento</label><input class="input" id="ef-date" name="on_date" data-mask="date" value="${esc(B.mask.toBr(x.pay_date || today()))}"></div></div>
          <div class="small muted u-mt10">IR e IOF são recalculados pela data e pelo valor. O rendimento volta a contar da nova data.</div><div class="error-box u-mt10" id="ef-err" role="alert" hidden></div>
          <div class="u-mt12"><button type="button" class="btn secondary sm" data-x>Cancelar</button> <button type="button" class="btn sm" data-ok>Salvar</button></div></form>`
        : `<form id="ef" novalidate><div class="fgrid"><div class="field"><label>Quantidade</label><input class="input" name="qty" inputmode="decimal" value="${esc(x.quantity)}"></div>
        <div class="field"><label>Data do resgate</label><input class="input" name="on_date" data-mask="date" value="${esc(B.mask.toBr(x.pay_date || today()))}"></div></div>
        <div class="small muted">IR e IOF são recalculados pela data e pela quantidade.</div><div class="error-box" id="ef-err" hidden></div>
        <div class="u-mt12"><button type="button" class="btn secondary sm" data-x>Cancelar</button> <button type="button" class="btn sm" data-ok>Salvar</button></div></form>`;
      B.mask.attach(host);
      const f = host.querySelector('#ef'), err = host.querySelector('#ef-err');
      f.querySelector('[data-x]').onclick = view;
      f.querySelector('[data-ok]').onclick = async (ev) => {
        err.hidden = true; err.textContent = '';
        const d = B.mask.iso(f.on_date);
        if (j) {
          const amt = B.mask.parse(f.amount.value);
          if (!(amt > 0) || !d) { err.hidden = false; err.textContent = 'Informe o valor e a data.'; return; }
          try {
            await run(ev.currentTarget, () => rpc('partner_interest_update', { p: { id: x.id, date: d, amount: amt } }), 'Pagamento de juros salvo');
            closeModal(); again();
          } catch (e) { err.hidden = false; err.textContent = B.message(e); }
          return;
        }
        const qn = Number(String(f.qty.value).replace(/[^\d,.]/g, '').replace(',', '.'));
        if (!(qn > 0) || !d) { err.hidden = false; err.textContent = 'Informe a quantidade e a data.'; return; }
        try {
          await run(ev.currentTarget, async () => {
            await rpc('partner_redemption_update', { p: { id: x.id, quantity: qn, date: d } });
          }, 'Resgate salvo');
          closeModal(); again();
        } catch (e) { err.hidden = false; err.textContent = B.message(e); }
      };
    };
    q('del').onclick = async () => {
      const ok = await B.confirmAction(j
        ? { title: 'Excluir pagamento de juros', text: 'O rendimento volta a contar da data do pagamento anterior. Se o valor já foi pago ao investidor na Tesouraria, confira lá. Não dá para desfazer.', confirmLabel: 'Excluir', danger: true }
        : { title: 'Excluir resgate', text: x.status === 'paid' ? 'Este resgate já foi pago. Ao excluir, as debêntures voltam para a posição do investidor. Não dá para desfazer.' : 'As debêntures continuam na posição do investidor. Não dá para desfazer.', confirmLabel: 'Excluir', danger: true });
      if (ok == null) return;
      try { await run(q('del'), () => rpc('partner_redemption_delete', { p_id: x.id }), j ? 'Pagamento de juros excluído' : 'Resgate excluído'); closeModal(); again(); } catch (_) { /* já avisado */ }
    };
  }

  let redF = { q: '', series: '', from: '', to: '', kind: '' };
  async function redemptionsTab(el, me, host) {
    const list = await rpc('partner_redemptions_list');
    const live = list.filter((x) => x.status !== 'cancelled');
    const fold = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const dayOf = dayOfR;
    const seriesNames = [...new Set(live.map((x) => x.series))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true }));
    const filtered = () => {
      const q = fold(redF.q).trim(), qd = redF.q.replace(/\D/g, '');
      return live.filter((x) => (!q || fold(x.investor).includes(q) || (qd && String(x.document || '').includes(qd))) && (!redF.series || x.series === redF.series) && (!redF.kind || kindOf(x) === redF.kind) && (!redF.from || dayOf(x) >= redF.from) && (!redF.to || dayOf(x) <= redF.to));
    };
    const nAct = () => (redF.q ? 1 : 0) + (redF.series ? 1 : 0) + (redF.kind ? 1 : 0) + (redF.from || redF.to ? 1 : 0);
    /* Só o último movimento da posição (investidor + série) pode ser alterado ou excluído quando há juros no meio: o servidor confere; aqui só se explica o motivo. */
    const lockOf = (x) => {
      const k = posKey(x), xd = dayOf(x);
      const later = live.find((e) => e.id !== x.id && posKey(e) === k && (isJ(x) ? dayOf(e) >= xd : isJ(e) && dayOf(e) > xd));
      if (!later) return '';
      return isJ(x) ? 'Este não é o último movimento desta posição. Para editar ou excluir, exclua antes os movimentos mais recentes (resgates ou pagamentos de juros).' : 'Há pagamento de juros depois deste resgate. Exclua antes o pagamento de juros para editar ou excluir o resgate.';
    };
    host.innerHTML = `<div class="row between" style="gap:8px;margin-bottom:12px;flex-wrap:wrap"><div></div>
        <button type="button" class="btn secondary sm" id="rr-filt" aria-expanded="false">Filtros <span class="tag brand" id="rr-badge" hidden></span></button></div>
      <div class="card" id="rr-panel" hidden style="margin-bottom:12px"><div class="fgrid">
        <div class="field"><label>Investidor ou CPF/CNPJ</label><input class="input" name="q" type="search" placeholder="Buscar" value="${esc(redF.q)}"></div>
        <div class="field"><label>Série</label><select class="input" name="series"><option value="">Todas as séries</option>${seriesNames.map((n) => `<option value="${esc(n)}" ${n === redF.series ? 'selected' : ''}>${esc(serie(n))}</option>`).join('')}</select></div>
        <div class="field"><label>Tipo</label><select class="input" name="kind"><option value="">Todos</option><option value="resgate" ${redF.kind === 'resgate' ? 'selected' : ''}>Resgate</option><option value="juros" ${redF.kind === 'juros' ? 'selected' : ''}>Pagamento de juros</option></select></div>
        <div class="field"><label>Período</label><input class="input" id="rr-per" placeholder="Selecione o período"></div></div>
        <div class="row" style="justify-content:flex-end;margin-top:8px"><button type="button" class="linkbtn" id="rr-clear">Limpar filtros</button></div></div>
      <div id="rr-list"></div>`;
    const panel = host.querySelector('#rr-panel'); panel.hidden = !nAct();
    let shown = live;
    const draw = () => {
      shown = filtered();
      const sm = (k) => shown.reduce((t, x) => t + Number(x[k] || 0), 0);
      const nRes = shown.filter((x) => !isJ(x)).length;
      const bd = host.querySelector('#rr-badge'); bd.hidden = !nAct(); bd.textContent = nAct();
      const pg = B.ui.pager('red', shown, { unit: shown.length === 1 ? 'resgate' : 'resgates', sig: JSON.stringify(redF),
        cols: [dayOf, (x) => x.investor, (x) => kindOf(x), (x) => x.series, (x) => Number(x.quantity), (x) => Number(x.unit_price || 0), (x) => Number(x.gross), (x) => Number(x.iof), (x) => Number(x.ir), (x) => Number(x.net), (x) => (RST[x.status] || [x.status])[0]] });
      host.querySelector('#rr-list').innerHTML = shown.length ? `<div class="card flush"><div class="table-wrap"><table class="deb"><thead><tr><th>Data</th><th>Investidor</th><th>Tipo</th><th>Série</th><th class="num">Qtd.</th><th class="num">P.U.</th><th class="num">Bruto</th><th class="num">IOF</th><th class="num">IR</th><th class="num">Líquido</th><th>Situação</th><th></th></tr></thead><tbody>
        ${pg.rows.map((x) => { const st = RST[x.status] || [x.status, '']; return `<tr><td>${esc(date(x.pay_date || x.created_at))}</td><td><b>${esc(x.investor)}</b></td><td>${kindTag(x)}</td><td>${esc(serie(x.series))}</td><td class="num">${isJ(x) ? '—' : qty(x.quantity)}</td><td class="num">${!isJ(x) && x.unit_price ? 'R$ ' + pu(x.unit_price) : '—'}</td><td class="num">${brl(x.gross)}</td><td class="num">${brl(x.iof)}</td><td class="num">${brl(x.ir)}</td><td class="num"><b>${brl(x.net)}</b></td><td><span class="tag ${st[1]}">${st[0]}</span></td><td class="num"><button class="btn ghost sm" data-rv="${esc(x.id)}">Ver mais</button></td></tr>`; }).join('')}</tbody>
        <tfoot><tr><td colspan="4">Total${nAct() ? ' (filtrado)' : ''}</td><td class="num">${nRes ? qty(sm('quantity')) : '—'}</td><td></td><td class="num">${brl(sm('gross'))}</td><td class="num">${brl(sm('iof'))}</td><td class="num">${brl(sm('ir'))}</td><td class="num">${brl(sm('net'))}</td><td colspan="2"></td></tr></tfoot></table></div>${pg.bar}</div>`
        : `<div class="card">${empty(nAct() ? 'Nenhum resgate com esses filtros.' : 'Nenhum resgate ainda. Crie o primeiro em "Novo resgate".')}</div>`;
      B.ui.pagerBind(host, 'red', draw);
      host.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => { const x = list.find((y) => y.id === b.dataset.rv); redemptionDrawer(x, again, lockOf(x)); }));
    };
    el._export = () => csv('resgates', ['Data', 'Investidor', 'Tipo', 'CPF/CNPJ', 'Série', 'Quantidade', 'P.U.', 'Bruto', 'Rendimento', 'IOF', 'IR', 'Líquido', 'Situação', 'Pago em'],
      shown.map((x) => [x.created_at.slice(0, 10), x.investor, isJ(x) ? 'Juros' : 'Resgate', x.document, serie(x.series), isJ(x) ? 0 : x.quantity, x.unit_price != null ? num(x.unit_price) : '', num(x.gross), num(x.gain), num(x.iof), num(x.ir), num(x.net), (RST[x.status] || [x.status])[0], x.pay_date || '']));
    const again = () => redemptionsTab(el, me, host);
    let tmr = null;
    const per = B.mask.rangePicker(host.querySelector('#rr-per'), { get: () => ({ from: redF.from, to: redF.to }), set: (f, t2) => { redF.from = f; redF.to = t2; draw(); } });
    host.querySelectorAll('#rr-panel [name]').forEach((inp) => { const h = () => { redF[inp.name] = inp.value; clearTimeout(tmr); tmr = setTimeout(draw, inp.name === 'q' ? 200 : 0); }; inp.addEventListener('input', h); inp.addEventListener('change', h); });
    host.querySelector('#rr-clear').onclick = () => { redF = { q: '', series: '', from: '', to: '', kind: '' }; host.querySelectorAll('#rr-panel [name]').forEach((i) => { i.value = ''; }); per.refresh(); draw(); };
    host.querySelector('#rr-filt').onclick = (e) => { panel.hidden = !panel.hidden; e.currentTarget.setAttribute('aria-expanded', String(!panel.hidden)); };
    draw();
    const n = el.querySelector('#new'); if (n) n.onclick = () => newRedemption(again);
  }

  /* ---------------- Oferta no Lottus Invest + interessados ---------------- */
  async function interestsTab(el, me, host, refresh) {
    const all = await rpc('partner_interests_list');
    const list = all.filter((x) => x.status === 'new');
    const done = all.filter((x) => x.status !== 'new').slice(0, 10);
    host.innerHTML = list.length || done.length ? `<div class="card"><table><thead><tr><th>Investidor</th><th>Pedido</th><th>Série</th><th class="num">Valor / quantidade</th><th></th></tr></thead><tbody>
      ${list.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.email || '')}${x.phone ? ' · ' + esc(x.phone) : ''} · ${esc(date(x.created_at))}</div>${x.note ? `<div class="small">“${esc(x.note)}”</div>` : ''}</td><td><span class="tag ${x.kind === 'resgate' ? 'warning' : 'brand'}">${x.kind === 'resgate' ? 'Resgate' : 'Integralização'}</span></td><td>${esc(serie(x.series))}</td>
        <td class="num"><b>${x.kind === 'resgate' ? qty(x.quantity) + ' deb.' : brl(x.amount)}</b></td>
        <td class="num"><button class="btn sm" data-acc="${esc(x.id)}">Aceitar</button> <button class="btn ghost sm" data-dis="${esc(x.id)}">Dispensar</button></td></tr>`).join('')}
      ${done.map((x) => `<tr style="opacity:.6"><td>${esc(x.name)}<div class="small muted">${esc(date(x.created_at))}</div></td><td>${x.kind === 'resgate' ? 'Resgate' : 'Integralização'}</td><td>${esc(serie(x.series))}</td><td class="num">${x.kind === 'resgate' ? qty(x.quantity) + ' deb.' : brl(x.amount)}</td><td class="num small muted">${x.status === 'accepted' ? 'Aceito' : 'Dispensado'}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card">${empty('Nenhuma solicitação. Quando um investidor pedir integralização ou resgate no app Lottus Invest, o pedido aparece aqui.')}</div>`;
    host.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = async () => {
      const x = list.find((y) => y.id === b.dataset.acc);
      try {
        let r = { investor_id: x.investor_id };
        if (!x.investor_id) r = await run(b, () => rpc('partner_interest_accept', { p_id: x.id }));
        const finish = async () => { if (x.investor_id) { try { await rpc('partner_interest_accept', { p_id: x.id }); } catch (_) { /* já aceito */ } } refresh(); };
        if (x.kind === 'resgate') newRedemption(finish, { investor_id: r.investor_id, series_id: x.series_id, quantity: x.quantity });
        else newSub(finish, { investor_id: r.investor_id, series_id: x.series_id, amount: x.amount });
      } catch (_) { /* já avisado */ }
    }));
    host.querySelectorAll('[data-dis]').forEach((b) => (b.onclick = async () => {
      try { await run(b, () => rpc('partner_interest_dismiss', { p_id: b.dataset.dis }), 'Solicitação dispensada'); refresh(); } catch (_) { /* já avisado */ }
    }));
  }

  const TABS = [['posicoes', 'Posições'], ['resgates', 'Resgates'], ['series', 'Séries']];
  const ALIAS = { integralizacoes: 'posicoes', interessados: 'posicoes', solicitacoes: 'posicoes' };
  B.views.debentures = async (el, [rawTab0], me) => {
    let rawTab = rawTab0;
    rawTab = ALIAS[rawTab] || rawTab;
    const tab = TABS.some(([k]) => k === rawTab) ? rawTab : 'posicoes';
    if (rawTab0 !== tab) { location.replace(`#/debentures/${tab}`); return; }
    const adm = me.is_admin !== false;
    const NEW = { posicoes: 'Adicionar posição', resgates: 'Novo resgate' };
    const action = `<div class="u-g8 row"><button class="btn secondary" id="exp">Exportar CSV</button>${tab === 'posicoes' && adm ? '<button class="btn secondary" id="imp">Importar CSV</button>' : ''}${tab === 'series' ? (adm ? '<button class="btn" id="new">Nova série</button>' : '') : NEW[tab] ? `<button class="btn" id="new">${NEW[tab]}</button>` : ''}</div>`;
    el.innerHTML = head('Debêntures', 'Posições, resgates e séries', action) + B.ui.tabs(TABS, tab) + '<div id="tab"></div>';
    B.ui.onTabs(el, (k) => { location.hash = `#/debentures/${k}`; });
    const host = el.querySelector('#tab');
    el.querySelector('#exp').onclick = () => (el._export ? el._export() : toast('Nada para exportar.'));
    if (tab === 'series') await seriesTab(el, me, host); else if (tab === 'resgates') await redemptionsTab(el, me, host); else await positionsTab(el, me, host);
  };
  B.views.series = (el) => { location.hash = '#/debentures/series'; };
})();
