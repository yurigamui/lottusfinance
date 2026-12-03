/* Lottus Partners — Configurações › Notificações: Rotinas (avisos agendados) e Modelos (e-mails e relatórios) */
(function () {
  'use strict';
  const B = window.BO;
  const { rpc, esc, toast, run, modal, closeModal, confirmAction } = B;
  const { empty } = B.ui;

    const AUD = { cedente: 'Cedentes', sacado: 'Sacados', investidor: 'Investidores', originador: 'Parceiros', usuario: 'Usuários do fundo' };
  const AUD_HELP = { cedente: 'Cada cedente recebe só as parcelas das suas operações.', sacado: 'Cada sacado recebe só as parcelas dele.', investidor: 'Recebem o resumo geral da carteira.', originador: 'Recebem o resumo geral da carteira.', usuario: 'A equipe recebe a lista completa do fundo.' };
  const CONTENT = { vencimentos_semana: 'Vencimentos da semana', vencidos: 'Parcelas vencidas em aberto', resumo_carteira: 'Resumo da carteira' };
  const contentsFor = (aud) => (aud === 'investidor' || aud === 'originador' ? ['resumo_carteira'] : Object.keys(CONTENT));
  const FREQ = { daily: 'Todos os dias', weekly: 'Toda semana', monthly: 'Todo mês' };
  const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const hh = (h) => `${String(h).padStart(2, '0')}h`;
  const when = (r) => `${r.frequency === 'daily' ? 'Todos os dias' : r.frequency === 'weekly' ? `Toda ${DAYS[r.weekday]}` : `Todo dia ${r.month_day}`} às ${hh(r.send_hour)}`;
  const VARS = [['{{nome}}', 'Nome do destinatário'], ['{{fundo}}', 'Nome do fundo'], ['{{periodo}}', 'Período'], ['{{lista}}', 'Lista de parcelas'], ['{{qtd}}', 'Quantidade'], ['{{total}}', 'Valor total']];
  const SAMPLE = { '{{nome}}': 'Empresa Exemplo Ltda', '{{fundo}}': 'Seu Fundo', '{{periodo}}': 'de 03/11 a 10/11', '{{lista}}': '• 05/11/2026 · R$ 10.000,00 · NF 123/1\n• 07/11/2026 · R$ 4.500,00 · NF 124/1', '{{qtd}}': '2', '{{total}}': 'R$ 14.500,00' };
  const fill = (t) => VARS.reduce((s, [k]) => s.split(k).join(SAMPLE[k]), String(t || ''));
  const opts = (obj, cur) => Object.entries(obj).map(([k, l]) => `<option value="${esc(k)}" ${String(cur) === k ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const fail = (e) => toast(B.message(e), true);

  /* Modo de ambientação: pausa todos os e-mails da plataforma (para importar dados de outro sistema sem avisar ninguém) */
  async function pausa(box, adm) {
    const r = await rpc('partner_email_pause_get');
    box.innerHTML = `<div class="card row between" style="gap:12px;flex-wrap:wrap;align-items:center">
      <div><h2 class="u-m0">Modo de ambientação ${r.paused ? '<span class="tag warning">Ligado</span>' : ''}</h2>
        <p class="small muted" style="margin:4px 0 0;max-width:600px">Ligado, o sistema não envia nenhum e-mail (rotinas, cobranças, assinaturas, avisos). Use enquanto traz as informações de outro sistema; os envios que seriam feitos ficam registrados como “pausado”. Vale para toda a plataforma.</p></div>
      ${adm ? `<button class="btn ${r.paused ? '' : 'secondary'}" id="pz-t">${r.paused ? 'Desligar e voltar a enviar e-mails' : 'Ligar modo de ambientação'}</button>` : ''}</div>`;
    const b = box.querySelector('#pz-t');
    if (b) b.onclick = async () => {
      if (!r.paused && (await confirmAction({ title: 'Ligar modo de ambientação', text: 'Nenhum e-mail será enviado até você desligar.', confirmLabel: 'Ligar' })) == null) return;
      try { const x = await run(b, () => rpc('partner_email_pause_set', { p_on: !r.paused }), r.paused ? 'E-mails voltaram a ser enviados' : 'Modo de ambientação ligado'); if (B.emailBanner) B.emailBanner(!r.paused); pausa(box, adm).catch(fail); return x; } catch (_) { /* já avisado */ }
    };
  }
  async function pane(host, adm) {
    host.innerHTML = '<div id="pz"></div><div id="rt" class="u-mt14"></div>';
    await Promise.all([pausa(host.querySelector('#pz'), adm), routines(host.querySelector('#rt'), adm)]);
  }

  /* ---------------- Modelos ---------------- */
  /* anexos: os do catálogo "Relatórios" (CSV) mais os antigos por parcela; PDFs ainda não saem por e-mail */
  const ATT_OLD = [['vencimentos_semana', 'Vencimentos da semana'], ['vencidos', 'Parcelas vencidas']];
  const PERIODS = [['last_30', 'Últimos 30 dias'], ['last_7', 'Últimos 7 dias'], ['month_to_date', 'Mês até hoje'], ['previous_month', 'Mês anterior']];
  const catalog = () => B.REPORT_CATALOG || [];
  const attSplit = (v) => { const [k, p] = String(v || '').split(':'); return [k || '', p || 'last_30']; };
  const attOptions = (cur) => {
    const [ck] = attSplit(cur), o = (k, l, extra) => `<option value="${esc(k)}" ${ck === k ? 'selected' : ''}>${esc(l)}${extra || ''}</option>`;
    return `<option value="">Sem anexo</option><optgroup label="Por parcela (filtrado para quem recebe)">${ATT_OLD.map(([k, l]) => o(k, l)).join('')}${o('carteira', 'Carteira em aberto')}</optgroup>
      <optgroup label="Relatórios (CSV)">${catalog().filter((c) => c.attach && c.attach !== 'carteira').map((c) => o(c.attach, c.title, ' · só equipe do fundo')).join('')}</optgroup>
      <optgroup label="PDF (ainda não disponível por e-mail)">${catalog().filter((c) => !c.attach).map((c) => `<option disabled>${esc(c.title)}</option>`).join('')}</optgroup>`;
  };
  const isInternal = (k) => catalog().some((c) => c.attach === k && c.internal);
  /** Aba Modelos › Relatórios: os mesmos relatórios da janela Relatórios, com o que cada um permite */
  function reportCatalog(box, me) {
    box.innerHTML = `<div class="card stack"><div class="u-g12w row between"><div><h2 class="u-m0">Modelos de relatórios</h2><p class="u-lead small muted">São os relatórios da janela Relatórios. Os de planilha (CSV) podem ir como anexo de um modelo de e-mail, em Modelos › E-mails.</p></div>
      <button class="btn sm" id="genr">Abrir Relatórios</button></div>
      <div class="stack-sm">${catalog().map((c) => `<div class="u-ac list-row"><div class="grow"><b>${esc(c.title)}</b> <span class="tag">${esc(c.group)}</span><div class="small muted">${esc(c.desc)}</div></div>
        <div class="small muted">${c.formats.map(esc).join(' · ')}${c.attach ? (c.internal ? ' · anexo: só equipe do fundo' : ' · anexo') : ' · sem anexo por e-mail'}</div></div>`).join('')}</div></div>`;
    box.querySelector('#genr').onclick = () => B.openReports(me);
  }
  async function templates(box, adm, only) {
    const list = (await rpc('partner_notif_templates')).filter((t) => !only || t.kind === only);
    const KIND = { email: 'E-mail', relatorio: 'Relatório' };
    box.innerHTML = `<div class="card stack">
      <div class="u-g12w row between"><div><h2 class="u-m0">${only === 'relatorio' ? 'Modelos de relatórios' : 'Modelos de e-mails'}</h2><p class="u-lead small muted">Os textos usados pelas Rotinas de envio em Notificações. Use as variáveis para preencher nome, período e lista de parcelas.</p></div>
        ${adm ? '<button class="btn sm" id="newt">Novo modelo</button>' : ''}</div>
      ${list.length ? `<div class="stack-sm">${list.map((t) => `<div class="u-ac list-row"><div class="grow"><b>${esc(t.name)}</b> <span class="tag">${KIND[t.kind] || t.kind}</span><div class="small muted">${esc(t.subject || 'Sem assunto')}</div></div>
        <button class="btn ghost sm" data-ed="${esc(t.id)}">${adm ? 'Editar' : 'Ver'}</button></div>`).join('')}</div>` : empty('Nenhum modelo ainda.')}</div>`;
    const again = () => templates(box, adm, only).catch(fail);
    const nb = box.querySelector('#newt'); if (nb) nb.onclick = () => tplForm(null, adm, again, only);
    box.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => tplForm(list.find((t) => t.id === b.dataset.ed), adm, again)));
  }
  function tplForm(t, adm, done, only) {
    const d = t || { kind: only || 'email', name: '', subject: '', body: 'Olá, {{nome}}.\n' };
    const m = modal({ title: t ? 'Modelo' : 'Novo modelo', subtitle: 'O texto sai igual para todos; as variáveis mudam por destinatário.',
      body: `<form class="stack" id="tf" novalidate>
        <div class="grid-2"><div class="field"><label>Nome</label><input class="input" name="name" maxlength="80" value="${esc(d.name)}" ${adm ? '' : 'disabled'}></div>
          <div class="field" ${only ? 'hidden' : ''}><label>Tipo</label><select class="input" name="kind" ${adm ? '' : 'disabled'}><option value="email" ${d.kind === 'email' ? 'selected' : ''}>E-mail</option><option value="relatorio" ${d.kind === 'relatorio' ? 'selected' : ''}>Relatório</option></select></div></div>
        <div class="field"><label>Assunto</label><input class="input" name="subject" maxlength="200" value="${esc(d.subject)}" ${adm ? '' : 'disabled'}></div>
        <div class="field"><label>Texto</label><textarea class="input" name="body" rows="8" maxlength="6000" ${adm ? '' : 'disabled'}>${esc(d.body)}</textarea>
          ${adm ? `<div class="u-mt6 chips">${VARS.map(([k, l]) => `<button type="button" class="chip" data-var="${esc(k)}" title="${esc(l)}">${esc(k)}</button>`).join('')}</div>` : ''}</div>
        <div class="field"><label>Relatório em anexo <span class="small muted">(planilha CSV, abre no Excel)</span></label>
          <div class="grid-2"><select class="input" name="attachment" aria-label="Relatório em anexo" ${adm ? '' : 'disabled'}>${attOptions(d.attachment)}</select>
          <div id="attp"><select class="input" name="att_period" aria-label="Período do relatório" ${adm ? '' : 'disabled'}>${PERIODS.map(([k, l]) => `<option value="${k}" ${attSplit(d.attachment)[1] === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>
          <div class="help" id="atth"></div></div>
        <div class="note-box small"><b>Prévia</b><div id="pv" style="white-space:pre-wrap;margin-top:6px"></div></div>
        <div class="error-box" id="te" hidden></div></form>`,
      foot: `${t && adm ? '<button class="btn danger ghost" data-act="del">Excluir</button>' : ''}<button class="btn secondary" data-act="cancel">${adm ? 'Cancelar' : 'Fechar'}</button>${adm ? '<button class="btn" data-act="ok">Salvar</button>' : ''}` });
    const f = m.querySelector('#tf'), pv = m.querySelector('#pv');
    const paint = () => { pv.textContent = `${fill(f.subject.value)}\n\n${fill(f.body.value)}`; };
    const attHelp = () => {
      const k = f.attachment.value, h = m.querySelector('#atth'); m.querySelector('#attp').hidden = !isInternal(k);
      h.textContent = !k ? 'Sem anexo.' : isInternal(k) ? 'Relatório de gestão: mostra a carteira inteira, por isso só vai quando a rotina é para o usuário do fundo. O período conta a partir do dia do envio.'
        : 'O anexo já vai filtrado para quem recebe (o sacado vê só as parcelas dele, o cedente só as dele). Sem parcelas, o e-mail não é enviado.';
    };
    f.oninput = () => { paint(); attHelp(); }; f.onchange = attHelp; paint(); attHelp();
    m.querySelectorAll('[data-var]').forEach((b) => (b.onclick = () => {
      const ta = f.body, s = ta.selectionStart ?? ta.value.length;
      ta.value = ta.value.slice(0, s) + b.dataset.var + ta.value.slice(ta.selectionEnd ?? s); ta.focus(); paint();
    }));
    m.querySelector('[data-act=cancel]').onclick = () => closeModal();
    const del = m.querySelector('[data-act=del]');
    if (del) del.onclick = async () => {
      if ((await confirmAction({ title: 'Excluir o modelo', text: 'Rotinas que usam este modelo passam a usar o texto padrão.', confirmLabel: 'Excluir' })) == null) return;
      run(del, () => rpc('partner_notif_template_delete', { p_id: t.id }), 'Modelo excluído').then(() => { closeModal(); done(); }).catch(() => null);
    };
    const ok = m.querySelector('[data-act=ok]');
    if (ok) ok.onclick = () => {
      if (!f.name.value.trim()) { const e = m.querySelector('#te'); e.hidden = false; e.textContent = 'Dê um nome ao modelo.'; return; }
      run(ok, () => rpc('partner_notif_template_save', { p: { id: t && t.id, name: f.name.value, kind: f.kind.value, subject: f.subject.value, body: f.body.value, attachment: f.attachment.value ? (isInternal(f.attachment.value) ? `${f.attachment.value}:${f.att_period.value}` : f.attachment.value) : null } }), 'Modelo salvo')
        .then(() => { closeModal(); done(); }).catch(() => null);
    };
  }

  /* ---------------- Rotinas ---------------- */
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const REM_KIND = { lembrete: 'Lembrete', vencimento: 'Vence hoje', cobranca: 'Cobrança', urgente: 'Aviso final' };
  const REM_HELP = { lembrete: 'Tom amigável: avisa que a parcela vai vencer.', vencimento: 'Avisa que a parcela vence hoje.', cobranca: 'Informa que o pagamento ainda não foi identificado.', urgente: 'Último aviso, pede contato para regularizar.' };
  const kindFor = (d) => (d < 0 ? 'lembrete' : d === 0 ? 'vencimento' : d >= 10 ? 'urgente' : 'cobranca');
  const dueWhen = (d) => (d === 0 ? 'no dia do vencimento' : d < 0 ? `${-d} ${d === -1 ? 'dia' : 'dias'} antes` : `${d} ${d === 1 ? 'dia' : 'dias'} depois`);
  const hoursTxt = (hs) => hs.map(hh).join(' e ');
  const listTxt = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}` : a[0] || '');
  const sumary = (r) => {
    if (r.trigger_kind === 'due') return `Vencimento do título · ${esc(listTxt((r.due_rules || []).map((x) => dueWhen(x.days))))} · às ${esc(hoursTxt([r.send_hour]))} · Sacados`;
    const hs = hoursTxt(r.send_hours || [r.send_hour]);
    const w = r.frequency === 'daily' ? 'Todos os dias' : r.frequency === 'weekly' ? `Toda ${listTxt((r.weekdays || [r.weekday]).map((d) => WD[d]))}` : `Todo dia ${listTxt((r.month_days || [r.month_day]).map(String))}`;
    const rep = r.repeat_every > 1 ? ` · a cada ${r.repeat_every} ${r.frequency === 'weekly' ? 'semanas' : r.frequency === 'monthly' ? 'meses' : 'dias'}` : '';
    return `Data · ${esc(w)} às ${esc(hs)}${rep} · ${esc(AUD[r.audience])} · ${esc(CONTENT[r.content])}`;
  };
  async function routines(box, adm) {
    const [list, tpls] = await Promise.all([rpc('partner_notif_routines'), rpc('partner_notif_templates')]);
    box.innerHTML = `<div class="card stack">
      <div class="u-g12w row between"><div><h2 class="u-m0">Rotinas de envio</h2><p class="u-lead small muted">Avisos e lembretes enviados por e-mail na data e hora que você escolher, ou conforme o vencimento das parcelas (horário de Brasília). Só vai e-mail para quem tem algo a ser avisado.</p></div>
        ${adm ? '<button class="btn sm" id="newr">Nova rotina</button>' : ''}</div>
      ${list.length ? `<div class="stack-sm">${list.map((r) => `<div class="list-row" style="align-items:center;gap:12px;flex-wrap:wrap"><div class="grow" style="flex:1 1 220px;min-width:0"><b>${esc(r.name)}</b> ${r.active ? '' : '<span class="tag">Pausada</span>'}
          <div class="small muted">${sumary(r)}${r.trigger_kind === 'date' && r.last_run_on ? ` · último envio ${esc(B.date(r.last_run_on))} (${esc(r.last_sent || 0)} e-mails)` : ''}</div></div>
          ${adm && r.trigger_kind === 'date' ? `<button class="btn ghost sm" data-send="${esc(r.id)}">Enviar agora</button>` : ''}<button class="btn ghost sm" data-ed="${esc(r.id)}">${adm ? 'Editar' : 'Ver'}</button></div>`).join('')}</div>`
        : empty('Nenhuma rotina criada. Exemplo: toda segunda às 8h, enviar aos sacados os vencimentos da semana; ou 3 dias antes do vencimento, lembrar o sacado.')}</div>`;
    const again = () => routines(box, adm).catch(fail);
    const nb = box.querySelector('#newr'); if (nb) nb.onclick = () => routineForm(null, tpls, adm, again);
    box.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => routineForm(list.find((r) => r.id === b.dataset.ed), tpls, adm, again)));
    box.querySelectorAll('[data-send]').forEach((b) => (b.onclick = async () => {
      const r = list.find((x) => x.id === b.dataset.send);
      if ((await confirmAction({ title: 'Enviar agora', text: `Vamos enviar agora a rotina <b>${esc(r.name)}</b> para ${esc(AUD[r.audience].toLowerCase())}. Cada pessoa recebe só se tiver algo a ser avisado.`, confirmLabel: 'Enviar' })) == null) return;
      run(b, () => rpc('partner_notif_routine_run', { p_id: r.id }), 'Rotina executada').then((x) => { toast(x.sent ? `${x.sent} e-mails enviados` : 'Ninguém tinha o que ser avisado agora.'); again(); }).catch(() => null);
    }));
  }
  function routineForm(r, tpls, adm, done) {
    const d = r || { name: '', trigger_kind: 'date', audience: 'sacado', content: 'vencimentos_semana', frequency: 'weekly', weekday: 1, weekdays: [1], month_day: 1, month_days: [1], send_hour: 8, send_hours: [8], template_id: '', active: true, repeat_every: 1,
      starts_on: null, ends_on: null, due_rules: [{ days: -3, kind: 'lembrete' }, { days: 0, kind: 'vencimento' }] };
    let kind = d.trigger_kind || 'date';
    let hours = (d.send_hours && d.send_hours.length ? d.send_hours : [d.send_hour]).slice(), rules = (d.due_rules && d.due_rules.length ? d.due_rules : [{ days: -3, kind: 'lembrete' }]).map((x) => ({ ...x }));
    const hourSel = (i, v) => `<select class="input" data-h="${i}" aria-label="Horário ${i + 1}" style="max-width:110px">${Array.from({ length: 24 }, (_, k) => `<option value="${k}" ${v === k ? 'selected' : ''}>${hh(k)}</option>`).join('')}</select>`;
    const m = modal({ title: r ? 'Rotina' : 'Nova rotina', subtitle: 'Escolha o gatilho, quem recebe e o que vai no e-mail.', wide: true,
      body: `<form class="stack" id="rf" novalidate ${adm ? '' : 'disabled'}>
        <div class="field"><label>Nome</label><input class="input" name="name" maxlength="80" placeholder="Ex.: Vencimentos da semana aos sacados" value="${esc(d.name)}"></div>
        <div class="field"><label>Gatilho</label>${B.seg('trigger', [['date', 'Data'], ['due', 'Vencimento do título']], kind)}<div class="help" id="th"></div></div>

        <div id="pdate" class="stack">
          <div class="grid-2"><div class="field"><label>Para quem</label><select class="input" name="audience">${opts(AUD, d.audience)}</select><div class="help" id="ah"></div></div>
            <div class="field"><label>O que enviar</label><select class="input" name="content"></select></div></div>
          <div class="grid-2"><div class="field"><label>Repetição</label><select class="input" name="frequency">${opts(FREQ, d.frequency)}</select></div>
            <div class="field"><label>Repetir a cada</label><div class="row" style="gap:8px;align-items:center"><input class="input" name="every" inputmode="numeric" maxlength="2" value="${d.repeat_every || 1}" style="max-width:80px" aria-label="Repetir a cada"><span class="small muted" id="eu">semana(s)</span></div></div></div>
          <div class="field" id="wd"><label>Dias da semana</label><div class="row" style="gap:12px;flex-wrap:wrap">${WD.map((x, i) => `<label class="row" style="gap:6px;align-items:center"><input type="checkbox" name="wd" value="${i}" ${(d.weekdays || [d.weekday]).includes(i) ? 'checked' : ''}>${x}</label>`).join('')}</div></div>
          <div class="field" id="md"><label>Dia(s) do mês</label><input class="input" name="mds" placeholder="Ex.: 1, 15" value="${esc((d.month_days || [d.month_day]).join(', '))}"><div class="help">Separe por vírgula (até 6). Dia 29 a 31 vale o último dia dos meses mais curtos.</div></div>
          <div class="field"><label>Modelo do e-mail</label><select class="input" name="template_id"><option value="">Selecione o modelo</option>${tpls.map((t) => `<option value="${esc(t.id)}" ${d.template_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
            <div class="help">Edite os textos em Modelos › E-mails. Sem escolha, usa o texto padrão da plataforma.</div></div>
        </div>

        <div id="pdue" class="stack">
          <div class="field"><label>Para quem</label><div class="tag">Sacados</div><div class="help">Cada sacado recebe só as parcelas dele que estão em aberto (e que não têm Pix da duplicata).</div></div>
          <div class="field"><label>Quando enviar</label><div id="rl"></div><button class="u-mt6 btn ghost sm" type="button" id="addrl">+ Adicionar momento</button><div class="help" id="rh"></div></div>
        </div>

        <div class="field"><label>Horário de envio</label><div id="hl"></div><button class="u-mt6 btn ghost sm" type="button" id="addh">+ Adicionar horário</button><div class="help">Horário de Brasília. No gatilho Vencimento vale um horário só.</div></div>
        <div class="grid-2"><div class="field"><label>Vale a partir de <span class="small muted">(opcional)</span></label><input class="input" name="from" data-mask="date" value="${esc(B.mask.toBr(d.starts_on || ''))}"></div>
          <div class="field"><label>Vale até <span class="small muted">(opcional)</span></label><input class="input" name="to" data-mask="date" value="${esc(B.mask.toBr(d.ends_on || ''))}"></div></div>
        <label class="switch-row"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}><span class="switch" aria-hidden="true"></span><span><b>Rotina ativa</b></span></label>
        <div class="error-box" id="re" hidden></div></form>`,
      foot: `${r && adm ? '<button class="btn danger ghost" data-act="del">Excluir</button>' : ''}<button class="btn secondary" data-act="cancel">${adm ? 'Cancelar' : 'Fechar'}</button>${adm ? '<button class="btn" data-act="ok">Salvar</button>' : ''}` });
    const f = m.querySelector('#rf'), err = (t) => { const e = m.querySelector('#re'); e.hidden = !t; e.textContent = t || ''; };
    const drawHours = () => {
      const one = kind === 'due';
      if (one) hours = [hours[0]];
      m.querySelector('#hl').innerHTML = hours.map((h, i) => `<div class="row" style="gap:6px;margin-bottom:6px;align-items:center">${hourSel(i, h)}${!one && hours.length > 1 ? `<button class="btn ghost sm" type="button" data-rmh="${i}" aria-label="Remover horário">×</button>` : ''}</div>`).join('');
      m.querySelector('#addh').hidden = one || hours.length >= 6;
      m.querySelectorAll('[data-h]').forEach((x) => (x.onchange = () => { hours[+x.dataset.h] = Number(x.value); }));
      m.querySelectorAll('[data-rmh]').forEach((x) => (x.onclick = () => { hours.splice(+x.dataset.rmh, 1); drawHours(); }));
      if (!adm) m.querySelectorAll('#hl select, #hl button').forEach((x) => (x.disabled = true));
    };
    const drawRules = () => {
      m.querySelector('#rl').innerHTML = rules.map((x, i) => {
        const w = x.days < 0 ? 'before' : x.days === 0 ? 'on' : 'after';
        return `<div class="row" style="gap:6px;margin-bottom:6px;align-items:center;flex-wrap:wrap">
          <select class="input" data-rw="${i}" aria-label="Quando" style="max-width:190px"><option value="before" ${w === 'before' ? 'selected' : ''}>Dias antes</option><option value="on" ${w === 'on' ? 'selected' : ''}>No vencimento</option><option value="after" ${w === 'after' ? 'selected' : ''}>Dias depois</option></select>
          ${w === 'on' ? '' : `<input class="input" data-rn="${i}" inputmode="numeric" maxlength="2" value="${Math.abs(x.days) || 1}" style="max-width:70px" aria-label="Quantos dias">`}
          <select class="input" data-rk="${i}" aria-label="Tipo de e-mail" style="max-width:150px">${Object.entries(REM_KIND).map(([k, l]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${rules.length > 1 ? `<button class="btn ghost sm" type="button" data-rmr="${i}" aria-label="Remover">×</button>` : ''}</div>`;
      }).join('');
      m.querySelector('#addrl').hidden = rules.length >= 12;
      const sign = (i, w, n) => (w === 'on' ? 0 : w === 'before' ? -n : n);
      m.querySelectorAll('[data-rw]').forEach((x) => (x.onchange = () => { const i = +x.dataset.rw, n = Math.abs(rules[i].days) || 1; rules[i].days = sign(i, x.value, n); rules[i].kind = kindFor(rules[i].days); drawRules(); }));
      m.querySelectorAll('[data-rn]').forEach((x) => (x.onchange = () => { const i = +x.dataset.rn, n = Math.min(90, Math.max(1, Number(String(x.value).replace(/\D/g, '')) || 1)), w = rules[i].days < 0 ? 'before' : 'after'; rules[i].days = sign(i, w, n); rules[i].kind = kindFor(rules[i].days); drawRules(); }));
      m.querySelectorAll('[data-rk]').forEach((x) => (x.onchange = () => { rules[+x.dataset.rk].kind = x.value; m.querySelector('#rh').textContent = REM_HELP[x.value]; }));
      m.querySelectorAll('[data-rmr]').forEach((x) => (x.onclick = () => { rules.splice(+x.dataset.rmr, 1); drawRules(); }));
      if (!adm) m.querySelectorAll('#rl select, #rl input, #rl button').forEach((x) => (x.disabled = true));
    };
    const sync = () => {
      kind = f.trigger.value || kind;
      m.querySelector('#pdate').hidden = kind !== 'date'; m.querySelector('#pdue').hidden = kind !== 'due';
      m.querySelector('#th').textContent = kind === 'date' ? 'Envia nos dias e horários escolhidos.' : 'Envia conforme a data de vencimento de cada parcela em aberto.';
      const cs = contentsFor(f.audience.value), cur = cs.includes(f.content.value) ? f.content.value : (cs.includes(d.content) ? d.content : cs[0] || 'resumo_carteira');
      f.content.innerHTML = cs.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(CONTENT[k])}</option>`).join('');
      m.querySelector('#ah').textContent = AUD_HELP[f.audience.value];
      const fr = f.frequency.value; m.querySelector('#wd').hidden = fr !== 'weekly'; m.querySelector('#md').hidden = fr !== 'monthly';
      m.querySelector('#eu').textContent = fr === 'weekly' ? 'semana(s)' : fr === 'monthly' ? 'mês(es)' : 'dia(s)';
      drawHours();
    };
    f.audience.onchange = sync; f.frequency.onchange = sync; f.trigger.addEventListener('change', sync);
    m.querySelector('#addh').onclick = () => { hours.push(Math.min(23, (hours[hours.length - 1] || 8) + 1)); drawHours(); };
    m.querySelector('#addrl').onclick = () => { const used = new Set(rules.map((x) => x.days)); let n = -1; while (used.has(n) && n > -90) n--; rules.push({ days: n, kind: kindFor(n) }); drawRules(); };
    B.formInit && B.formInit(m); B.mask.attach(m);
    drawRules(); sync();
    if (!adm) f.querySelectorAll('input,select').forEach((x) => (x.disabled = true));
    m.querySelector('[data-act=cancel]').onclick = () => closeModal();
    const del = m.querySelector('[data-act=del]');
    if (del) del.onclick = async () => {
      if ((await confirmAction({ title: 'Excluir a rotina', text: 'Ela deixa de enviar. Os e-mails já enviados continuam no histórico.', confirmLabel: 'Excluir' })) == null) return;
      run(del, () => rpc('partner_notif_routine_delete', { p_id: r.id }), 'Rotina excluída').then(() => { closeModal(); done(); }).catch(() => null);
    };
    const ok = m.querySelector('[data-act=ok]');
    if (ok) ok.onclick = () => {
      err('');
      if (!f.name.value.trim()) return err('Dê um nome à rotina.');
      const from = f.from.value.trim() ? B.mask.iso(f.from) : null, to = f.to.value.trim() ? B.mask.iso(f.to) : null;
      if ((f.from.value.trim() && !from) || (f.to.value.trim() && !to)) return err('Confira as datas de validade.');
      if (from && to && to < from) return err('A data final não pode ser antes da inicial.');
      const p = { id: r && r.id, name: f.name.value, trigger_kind: kind, active: f.active.checked, starts_on: from, ends_on: to, send_hour: hours[0], send_hours: [...new Set(hours)].sort((a, b) => a - b) };
      if (kind === 'due') {
        if (new Set(rules.map((x) => x.days)).size !== rules.length) return err('Há dois momentos no mesmo dia. Deixe só um por dia.');
        p.due_rules = rules.map((x) => ({ days: x.days, kind: x.kind }));
      } else {
        const wds = [...f.querySelectorAll('[name=wd]:checked')].map((x) => Number(x.value));
        const mds = String(f.mds.value).split(/[,\s;]+/).filter(Boolean).map(Number);
        if (f.frequency.value === 'weekly' && !wds.length) return err('Marque ao menos um dia da semana.');
        if (f.frequency.value === 'monthly' && (!mds.length || mds.some((x) => !Number.isInteger(x) || x < 1 || x > 31) || mds.length > 6)) return err('Informe de 1 a 6 dias do mês, entre 1 e 31.');
        const every = Number(String(f.every.value).replace(/\D/g, '')) || 1;
        if (every < 1 || every > 12) return err('A repetição vai de 1 a 12.');
        Object.assign(p, { audience: f.audience.value, content: f.content.value, frequency: f.frequency.value, weekdays: wds.length ? wds : [1], month_days: mds.length ? [...new Set(mds)] : [1], repeat_every: every, template_id: f.template_id.value || null });
      }
      run(ok, () => rpc('partner_notif_routine_save', { p }), 'Rotina salva').then(() => { closeModal(); done(); }).catch((e) => err(B.message(e)));
    };
  }

  B.notif = { pane, templates, reportCatalog };
})();
