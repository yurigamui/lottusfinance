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

  /* Modo de ambientação: pausa os e-mails só deste fundo (para importar dados de outro sistema sem avisar ninguém) */
  async function pausa(box, adm) {
    const r = await rpc('partner_email_pause_get');
    box.innerHTML = `<div class="card row between" style="gap:12px;flex-wrap:wrap;align-items:center">
      <div><h2 class="u-m0">Modo de ambientação ${r.paused ? '<span class="tag warning">Ligado</span>' : ''}</h2>
        <p class="small muted" style="margin:4px 0 0;max-width:600px">Ligado, nenhum e-mail deste fundo é enviado: rotinas, cobranças, recompras, assinaturas e avisos. O que seria enviado nesse período não sai depois. Vale só para este fundo.${r.locked ? ' <b>A Lottus travou os envios deste fundo. Fale com a Lottus para liberar.</b>' : r.platform ? ' <b>No momento a Lottus está com os envios pausados para todos os fundos: nada sai, mesmo com este modo desligado.</b>' : ''}</p></div>
      ${adm && !r.locked ? `<button class="btn rt-btn ${r.paused ? '' : 'secondary'}" id="pz-t">${r.paused ? 'Desligar para este fundo' : 'Ligar modo de ambientação'}</button>` : ''}</div>`;
    const b = box.querySelector('#pz-t');
    if (b) b.onclick = async () => {
      if (!r.paused && (await confirmAction({ title: 'Ligar modo de ambientação', text: 'Nenhum e-mail deste fundo será enviado até você desligar.', confirmLabel: 'Ligar' })) == null) return;
      try { const x = await run(b, () => rpc('partner_email_pause_set', { p_on: !r.paused }), r.paused ? 'Modo de ambientação desligado para este fundo' : 'Modo de ambientação ligado'); if (B.emailBanner) B.emailBanner(!r.paused); pausa(box, adm).catch(fail); return x; } catch (_) { /* já avisado */ }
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
  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  /* públicos: no vencimento só sacado, cedente e usuário do fundo (investidor e parceiro: em breve); só estes três aceitam escolher pessoas */
  const AUD_DUE = ['sacado', 'cedente', 'usuario'];
  const PICKABLE = ['cedente', 'sacado', 'usuario'];
  const MAX_PICK = 200;
  const AUD_TO = { cedente: 'aos cedentes', sacado: 'aos sacados', investidor: 'aos investidores', originador: 'aos parceiros', usuario: 'aos usuários do fundo' };
  const AUD_ONE = { cedente: 'cedente', sacado: 'sacado', investidor: 'investidor', originador: 'parceiro', usuario: 'usuário do fundo' };
  const AUD_PL = { cedente: 'cedentes', sacado: 'sacados', investidor: 'investidores', originador: 'parceiros', usuario: 'usuários do fundo' };
  const AUD_DUE_HELP = { sacado: 'Cada sacado recebe só as parcelas dele em aberto. Sem modelo, vai o lembrete padrão de sempre.', cedente: 'Cada cedente recebe só as parcelas das suas operações. Precisa de um modelo de e-mail.', usuario: 'A equipe recebe as parcelas do fundo inteiro. Precisa de um modelo de e-mail.' };
  const fmtDoc = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : String(v || ''); };
  const nPick = (r) => (r.recipients || []).length;
  /** Quem recebe, em frase: "aos cedentes" ou "a 3 cedentes escolhidos" */
  const whoTxt = (aud, n) => (n > 0 ? `a ${n} ${n === 1 ? AUD_ONE[aud] : AUD_PL[aud]} ${n === 1 ? 'escolhido' : 'escolhidos'}` : AUD_TO[aud] || 'aos destinatários');
  /** Quando, em frase (usa os mesmos dados da lista e do formulário) */
  const whenTxt = (r) => {
    if (r.trigger_kind === 'due') return `${cap(listTxt([...(r.due_rules || [])].sort((a, b) => a.days - b.days).map((x) => dueWhen(x.days))))}, às ${hoursTxt([r.send_hour])}`;
    const hs = hoursTxt(r.send_hours || [r.send_hour]);
    const w = r.frequency === 'daily' ? 'Todos os dias' : r.frequency === 'weekly' ? `Toda ${listTxt((r.weekdays || [r.weekday]).map((d) => WD[d]))}` : `Todo dia ${listTxt((r.month_days || [r.month_day]).map(String))}`;
    const rep = r.repeat_every > 1 ? `, a cada ${r.repeat_every} ${r.frequency === 'weekly' ? 'semanas' : r.frequency === 'monthly' ? 'meses' : 'dias'}` : '';
    return `${w} às ${hs}${rep}`;
  };
  const whatTxt = (r, tplName) => (r.trigger_kind === 'due'
    ? (tplName ? `o modelo “${tplName}”` : r.audience === 'sacado' ? 'o lembrete padrão de parcela' : 'ainda sem modelo (escolha um)')
    : `${(CONTENT[r.content] || '').toLowerCase()}${tplName ? ` com o modelo “${tplName}”` : ''}`);
  /** Frase-resumo: "Todo dia às 8h, enviar aos cedentes: parcelas vencidas em aberto." */
  const phrase = (r, tplName) => {
    const val = r.starts_on || r.ends_on ? ` Vale${r.starts_on ? ` a partir de ${r.starts_on}` : ''}${r.ends_on ? ` até ${r.ends_on}` : ''}.` : '';
    return `${whenTxt(r)}, enviar ${whoTxt(r.audience, nPick(r))}: ${whatTxt(r, tplName)}.${val}`;
  };
  const tplNameOf = (tpls, id) => { const t = (tpls || []).find((x) => x.id === id); return t ? t.name : ''; };
  const brDate = (iso) => (iso && B.mask ? B.mask.toBr(iso) : iso || '');
  const phraseOf = (r, tpls) => phrase({ ...r, starts_on: brDate(r.starts_on), ends_on: brDate(r.ends_on) }, tplNameOf(tpls, r.template_id));
  /** Corpo do salvar a partir de uma rotina já gravada (usado pelo interruptor "Ativa" da lista) */
  const payloadOf = (r, over) => ({ id: r.id, name: r.name, trigger_kind: r.trigger_kind, audience: r.audience, content: r.content, frequency: r.frequency, weekdays: r.weekdays, month_days: r.month_days,
    send_hour: r.send_hour, send_hours: r.send_hours, repeat_every: r.repeat_every, template_id: r.template_id || null, starts_on: r.starts_on, ends_on: r.ends_on, active: r.active,
    due_rules: (r.due_rules || []).map((x) => ({ days: x.days, kind: x.kind })), recipients: (r.recipients || []).map((x) => ({ party_id: x.party_id || null, member_id: x.member_id || null })), ...over });

  async function routines(box, adm) {
    box.innerHTML = `<div class="card stack" aria-busy="true"><h2 class="u-m0">Rotinas de envio</h2><div class="rt-skel" role="status"><span class="spinner" aria-hidden="true"></span> Carregando as rotinas…</div></div>`;
    let list, tpls;
    try { [list, tpls] = await Promise.all([rpc('partner_notif_routines'), rpc('partner_notif_templates')]); } catch (e) {
      box.innerHTML = `<div class="card stack"><h2 class="u-m0">Rotinas de envio</h2><div class="error-box" role="alert">Não foi possível carregar as rotinas. ${esc(B.message(e))}</div><div><button class="btn secondary rt-btn" id="rt-retry">Tentar de novo</button></div></div>`;
      box.querySelector('#rt-retry').onclick = () => routines(box, adm).catch(fail);
      return;
    }
    const row = (r) => {
      const n = nPick(r), due = r.trigger_kind === 'due', legacy = due && r.audience === 'sacado' && !r.template_id;
      const noTpl = due && !r.template_id && r.audience !== 'sacado';
      const last = r.last_run_on ? `Último envio ${esc(B.date(r.last_run_on))} · ${esc(r.last_sent || 0)} ${Number(r.last_sent) === 1 ? 'e-mail' : 'e-mails'}` : legacy ? 'Segue o calendário de vencimento das parcelas.' : 'Ainda sem envios.';
      return `<div class="rt-row ${r.active ? '' : 'off'}"><div class="rt-main"><div class="rt-name"><b>${esc(r.name)}</b></div>
        <div class="rt-pills"><span class="tag ${due ? 'brand' : ''}">${due ? 'Vencimento do título' : 'Data'}</span><span class="tag">${esc(AUD[r.audience])} · ${n ? `${n} ${n === 1 ? 'escolhido' : 'escolhidos'}` : 'todos'}</span>${r.active ? '' : '<span class="tag warning">Pausada</span>'}${noTpl ? '<span class="tag danger">Sem modelo: não envia</span>' : ''}</div>
        <div class="small muted rt-ph">${esc(phraseOf(r, tpls))}</div><div class="small muted">${last}</div></div>
        <div class="rt-side"><label class="switch-row rt-act"><input type="checkbox" data-tg="${esc(r.id)}" ${r.active ? 'checked' : ''} ${adm ? '' : 'disabled'} aria-label="Rotina ${esc(r.name)} ativa"><span class="switch" aria-hidden="true"></span><span><b>Ativa</b></span></label>
        <div class="rt-btns">${adm && !due ? `<button class="btn ghost rt-btn" data-send="${esc(r.id)}">Enviar agora</button>` : ''}<button class="btn ghost rt-btn" data-ed="${esc(r.id)}">${adm ? 'Editar' : 'Ver'}</button></div></div></div>`;
    };
    box.innerHTML = `<div class="card stack">
      <div class="u-g12w row between"><div><h2 class="u-m0">Rotinas de envio</h2><p class="u-lead small muted">Avisos e lembretes enviados por e-mail na data e hora que você escolher, ou conforme o vencimento das parcelas (horário de Brasília). Só vai e-mail para quem tem algo a ser avisado.</p></div>
        ${adm ? '<button class="btn rt-btn" id="newr">Nova rotina</button>' : ''}</div>
      ${adm ? '' : '<div class="help">Você pode ver as rotinas, mas só administradores do fundo criam, editam e pausam.</div>'}
      ${list.length ? `<div class="rt-list">${list.map(row).join('')}</div>`
        : empty(adm ? 'Nenhuma rotina criada. Exemplo: toda segunda às 8h, enviar aos sacados os vencimentos da semana; ou 3 dias antes do vencimento, avisar o cedente. Use “Nova rotina”.' : 'Nenhuma rotina criada. Peça a um administrador do fundo para criar.')}</div>`;
    const again = () => routines(box, adm).catch(fail);
    const nb = box.querySelector('#newr'); if (nb) nb.onclick = () => routineForm(null, tpls, adm, again);
    box.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => routineForm(list.find((r) => r.id === b.dataset.ed), tpls, adm, again)));
    box.querySelectorAll('[data-tg]').forEach((c) => (c.onchange = () => {
      const r = list.find((x) => x.id === c.dataset.tg), on = c.checked;
      c.disabled = true;
      run(null, () => rpc('partner_notif_routine_save', { p: payloadOf(r, { active: on }) }), on ? 'Rotina ativada' : 'Rotina pausada').then(again).catch(() => { c.checked = !on; c.disabled = false; });
    }));
    box.querySelectorAll('[data-send]').forEach((b) => (b.onclick = async () => {
      const r = list.find((x) => x.id === b.dataset.send);
      if ((await confirmAction({ title: 'Enviar agora', text: `Vamos enviar agora a rotina <b>${esc(r.name)}</b> ${esc(whoTxt(r.audience, nPick(r)))}. Cada pessoa recebe só se tiver algo a ser avisado.`, confirmLabel: 'Enviar' })) == null) return;
      run(b, () => rpc('partner_notif_routine_run', { p_id: r.id }), 'Rotina executada').then((x) => { toast(x.sent ? `${x.sent} e-mails enviados` : 'Ninguém tinha o que ser avisado agora.'); again(); }).catch(() => { b.disabled = false; });
    }));
  }

  function routineForm(r, tpls, adm, done) {
    const d = r || { name: '', trigger_kind: 'date', audience: 'sacado', content: 'vencimentos_semana', frequency: 'weekly', weekday: 1, weekdays: [1], month_day: 1, month_days: [1], send_hour: 8, send_hours: [8], template_id: '', active: true, repeat_every: 1,
      starts_on: null, ends_on: null, due_rules: [{ days: -3, kind: 'lembrete' }, { days: 0, kind: 'vencimento' }], recipients: [] };
    let kind = d.trigger_kind || 'date';
    let hours = (d.send_hours && d.send_hours.length ? d.send_hours : [d.send_hour]).slice(), rules = (d.due_rules && d.due_rules.length ? d.due_rules : [{ days: -3, kind: 'lembrete' }]).map((x) => ({ ...x }));
    /* pessoas escolhidas (só o id e o nome para exibir; o dado vive no cadastro) */
    let picked = (d.recipients || []).map((x) => ({ id: x.party_id || x.member_id, name: x.name || '—' }));
    let mode = picked.length ? 'pick' : 'all', lastAud = null, tplSel = d.template_id || '';
    const hourSel = (i, v) => `<select class="input rt-hour" data-nocombo data-h="${i}" aria-label="Horário ${i + 1}">${Array.from({ length: 24 }, (_, k) => `<option value="${k}" ${v === k ? 'selected' : ''}>${hh(k)}</option>`).join('')}</select>`;
    const tplList = tpls.filter((t) => t.kind !== 'relatorio' || t.id === d.template_id);
    const blk = (n, title, inner) => `<section class="rt-blk" aria-labelledby="rt-h${n}"><h3 class="rt-h" id="rt-h${n}"><span class="rt-n" aria-hidden="true">${n}</span>${title}</h3><div class="stack">${inner}</div></section>`;
    const m = modal({ title: r ? (adm ? 'Editar rotina' : 'Rotina') : 'Nova rotina', subtitle: 'Quando, quem recebe, o que enviar e ativar.',
      body: `<form class="rt-form" id="rf" novalidate>
        <div class="field"><label for="rt-name">Nome da rotina</label><input class="input" id="rt-name" name="name" maxlength="80" placeholder="Ex.: Vencimentos da semana aos sacados" value="${esc(d.name)}"></div>
        ${blk(1, 'Quando', `
          <div class="field"><label id="rt-trl">Gatilho</label>${B.seg('trigger', [['date', 'Data'], ['due', 'Vencimento do título']], kind)}<div class="help" id="th"></div></div>
          <div id="pdate" class="stack">
            <div class="grid-2"><div class="field"><label for="rt-freq">Repetição</label><select class="input" id="rt-freq" name="frequency" data-nocombo>${opts(FREQ, d.frequency)}</select></div>
              <div class="field"><label for="rt-every">Repetir a cada</label><div class="rt-inline"><input class="input rt-num" id="rt-every" name="every" inputmode="numeric" maxlength="2" value="${d.repeat_every || 1}"><span class="small muted" id="eu">semana(s)</span></div></div></div>
            <div class="field" id="wd" role="group" aria-label="Dias da semana"><label>Dias da semana</label><div class="rt-days">${WD.map((x, i) => `<label class="rt-day"><input type="checkbox" name="wd" value="${i}" ${(d.weekdays || [d.weekday]).includes(i) ? 'checked' : ''}><span>${x}</span></label>`).join('')}</div></div>
            <div class="field" id="md"><label for="rt-mds">Dia(s) do mês</label><input class="input" id="rt-mds" name="mds" placeholder="Ex.: 1, 15" value="${esc((d.month_days || [d.month_day]).join(', '))}"><div class="help">Separe por vírgula (até 6). Dia 29 a 31 vale o último dia dos meses mais curtos.</div></div>
          </div>
          <div id="pdue" class="stack"><div class="field"><label>Momentos de envio</label><div id="rl"></div><button class="btn ghost rt-btn rt-add" type="button" id="addrl">+ Adicionar momento</button><div class="help" id="rh">Cada momento é um e-mail por destinatário, com as parcelas dele que vencem naquele dia.</div></div></div>
          <div class="field"><label>Horário de envio</label><div id="hl"></div><button class="btn ghost rt-btn rt-add" type="button" id="addh">+ Adicionar horário</button><div class="help">Horário de Brasília. No gatilho Vencimento vale um horário só.</div></div>
          <div class="grid-2"><div class="field"><label for="rt-from">Vale a partir de <span class="small muted">(opcional)</span></label><input class="input" id="rt-from" name="from" data-mask="date" value="${esc(B.mask.toBr(d.starts_on || ''))}"></div>
            <div class="field"><label for="rt-to">Vale até <span class="small muted">(opcional)</span></label><input class="input" id="rt-to" name="to" data-mask="date" value="${esc(B.mask.toBr(d.ends_on || ''))}"></div></div>`)}
        ${blk(2, 'Quem recebe', `
          <div class="field"><label for="rt-aud">Grupo</label><select class="input" id="rt-aud" name="audience" data-nocombo></select><div class="help" id="ah"></div></div>
          <div id="pk" class="stack">
            <div class="field"><label id="rt-mdl">Quem dentro do grupo</label>${B.seg('rmode', [['all', 'Todos do grupo'], ['pick', 'Só pessoas escolhidas']], mode)}</div>
            <div id="pkb" class="stack">
              <div class="field rt-search"><label for="rt-q">Buscar pessoa</label><input class="input" id="rt-q" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="rt-qr" aria-autocomplete="list" placeholder="Digite o nome ou o CNPJ">
                <div class="rt-res" id="rt-qr" role="listbox" aria-label="Resultados da busca" hidden></div></div>
              <div class="rt-chips" id="chips" aria-label="Pessoas escolhidas"></div><div class="small muted" id="pkc" role="status" aria-live="polite"></div>
            </div>
          </div>
          <div class="help" id="pkn" hidden>Investidores e parceiros recebem o resumo geral da carteira; não dá para escolher pessoas.</div>`)}
        ${blk(3, 'O que enviar', `
          <div class="field" id="cwrap"><label for="rt-content">Conteúdo</label><select class="input" id="rt-content" name="content" data-nocombo></select></div>
          <div class="field"><label for="rt-tpl" id="tpll">Modelo do e-mail</label><select class="input" id="rt-tpl" name="template_id" data-combo-always aria-label="Modelo do e-mail"></select><div class="help" id="tplh"></div></div>
          <div class="rt-note" id="attn"></div>`)}
        ${blk(4, 'Ativar', `<label class="switch-row rt-act"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}><span class="switch" aria-hidden="true"></span><span><b>Rotina ativa</b><small>Pausada, a rotina fica salva e não envia nada.</small></span></label>`)}
        <div class="error-box" id="re" role="alert" hidden></div></form>`,
      foot: `<div class="rt-sum" id="rsum" role="status" aria-live="polite"></div><div class="rt-fb">${r && adm ? '<button class="btn danger ghost rt-btn" data-act="del">Excluir</button>' : ''}<span class="rt-sp"></span><button class="btn secondary rt-btn" data-act="cancel">${adm ? 'Cancelar' : 'Fechar'}</button>${adm ? '<button class="btn rt-btn" data-act="ok">Salvar</button>' : ''}</div>` });
    m.classList.add('rt'); m.parentElement.classList.add('rt-bd');
    const f = m.querySelector('#rf'), err = (t) => { const e = m.querySelector('#re'); e.hidden = !t; e.textContent = t || ''; if (t) e.scrollIntoView({ block: 'nearest' }); };
    const aud = () => f.audience.value;
    const tplById = (id) => tpls.find((x) => x.id === id);
    const attKey = () => { const t = tplById(f.template_id.value); return t && t.attachment ? attSplit(t.attachment)[0] : ''; };

    /* ----- horários e momentos ----- */
    const drawHours = () => {
      const one = kind === 'due';
      if (one) hours = [hours[0]];
      m.querySelector('#hl').innerHTML = hours.map((h, i) => `<div class="rt-inline rt-line">${hourSel(i, h)}${!one && hours.length > 1 ? `<button class="btn ghost rt-btn rt-x" type="button" data-rmh="${i}" aria-label="Remover horário ${i + 1}">×</button>` : ''}</div>`).join('');
      m.querySelector('#addh').hidden = one || hours.length >= 6;
      m.querySelectorAll('[data-h]').forEach((x) => (x.onchange = () => { hours[+x.dataset.h] = Number(x.value); paint(); }));
      m.querySelectorAll('[data-rmh]').forEach((x) => (x.onclick = () => { hours.splice(+x.dataset.rmh, 1); drawHours(); paint(); }));
      if (!adm) m.querySelectorAll('#hl select, #hl button').forEach((x) => (x.disabled = true));
    };
    const drawRules = () => {
      m.querySelector('#rl').innerHTML = rules.map((x, i) => {
        const w = x.days < 0 ? 'before' : x.days === 0 ? 'on' : 'after';
        return `<div class="rt-inline rt-line">
          <select class="input rt-w" data-nocombo data-rw="${i}" aria-label="Quando (momento ${i + 1})"><option value="before" ${w === 'before' ? 'selected' : ''}>Dias antes</option><option value="on" ${w === 'on' ? 'selected' : ''}>No vencimento</option><option value="after" ${w === 'after' ? 'selected' : ''}>Dias depois</option></select>
          ${w === 'on' ? '' : `<input class="input rt-num" data-rn="${i}" inputmode="numeric" maxlength="2" value="${Math.abs(x.days) || 1}" aria-label="Quantos dias (momento ${i + 1})">`}
          <select class="input rt-k" data-nocombo data-rk="${i}" aria-label="Tipo de e-mail (momento ${i + 1})">${Object.entries(REM_KIND).map(([k, l]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${rules.length > 1 ? `<button class="btn ghost rt-btn rt-x" type="button" data-rmr="${i}" aria-label="Remover momento ${i + 1}">×</button>` : ''}</div>`;
      }).join('');
      m.querySelector('#addrl').hidden = rules.length >= 12;
      const sign = (w, n) => (w === 'on' ? 0 : w === 'before' ? -n : n);
      m.querySelectorAll('[data-rw]').forEach((x) => (x.onchange = () => { const i = +x.dataset.rw, n = Math.abs(rules[i].days) || 1; rules[i].days = sign(x.value, n); rules[i].kind = kindFor(rules[i].days); drawRules(); paint(); }));
      m.querySelectorAll('[data-rn]').forEach((x) => (x.onchange = () => { const i = +x.dataset.rn, n = Math.min(90, Math.max(1, Number(String(x.value).replace(/\D/g, '')) || 1)), w = rules[i].days < 0 ? 'before' : 'after'; rules[i].days = sign(w, n); rules[i].kind = kindFor(rules[i].days); drawRules(); paint(); }));
      m.querySelectorAll('[data-rk]').forEach((x) => (x.onchange = () => { rules[+x.dataset.rk].kind = x.value; m.querySelector('#rh').textContent = REM_HELP[x.value]; }));
      m.querySelectorAll('[data-rmr]').forEach((x) => (x.onclick = () => { rules.splice(+x.dataset.rmr, 1); drawRules(); paint(); }));
      if (!adm) m.querySelectorAll('#rl select, #rl input, #rl button').forEach((x) => (x.disabled = true));
    };

    /* ----- pessoas escolhidas: busca + chips removíveis ----- */
    const q = m.querySelector('#rt-q'), res = m.querySelector('#rt-qr');
    let tok = 0, timer = null, found = [], act = -1, open = false;
    const drawChips = () => {
      m.querySelector('#chips').innerHTML = picked.map((x, i) => `<span class="rt-chip"><span class="rt-chip-t">${esc(x.name)}</span>${adm ? `<button type="button" class="rt-chip-x" data-rmp="${i}" aria-label="Remover ${esc(x.name)}">×</button>` : ''}</span>`).join('');
      m.querySelector('#pkc').textContent = picked.length ? `${picked.length} de ${MAX_PICK} ${picked.length === 1 ? AUD_ONE[aud()] || 'pessoa' : AUD_PL[aud()] || 'pessoas'} ${picked.length === 1 ? 'escolhido' : 'escolhidos'}.` : 'Ninguém escolhido ainda. Busque acima e clique para adicionar.';
      m.querySelectorAll('[data-rmp]').forEach((b) => (b.onclick = () => { picked.splice(+b.dataset.rmp, 1); drawChips(); drawRes(); paint(); }));
    };
    const setOpen = (v) => { open = v; res.hidden = !v; q.setAttribute('aria-expanded', String(v)); };
    const drawRes = (state, msg) => {
      if (!open) return;
      if (state === 'loading') { res.innerHTML = '<div class="rt-opt-note" role="status">Buscando…</div>'; return; }
      if (state === 'error') { res.innerHTML = `<div class="rt-opt-note bad" role="alert">Não foi possível buscar. ${esc(msg || '')} <button type="button" class="btn ghost rt-btn" data-retry>Tentar de novo</button></div>`; res.querySelector('[data-retry]').onclick = () => search(q.value); return; }
      if (!found.length) { res.innerHTML = `<div class="rt-opt-note">${q.value.trim() ? 'Nenhum cadastro encontrado com esse nome ou CNPJ.' : `Nenhum ${esc(AUD_ONE[aud()] || 'cadastro')} cadastrado ainda.`}</div>`; return; }
      const ids = new Set(picked.map((x) => x.id));
      res.innerHTML = found.map((x, i) => `<button type="button" role="option" id="rt-o${i}" class="rt-opt ${i === act ? 'on' : ''}" data-i="${i}" aria-selected="${ids.has(x.id)}" ${ids.has(x.id) ? 'aria-disabled="true"' : ''}><span class="rt-opt-n">${esc(x.name)}</span><span class="rt-opt-d small muted">${esc(aud() === 'usuario' ? x.doc || '' : fmtDoc(x.doc))}</span><span class="rt-opt-a">${ids.has(x.id) ? 'Adicionado' : 'Adicionar'}</span></button>`).join('');
      res.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => add(+b.dataset.i)));
      if (act >= 0) q.setAttribute('aria-activedescendant', `rt-o${act}`); else q.removeAttribute('aria-activedescendant');
    };
    const add = (i) => {
      const x = found[i]; if (!x || picked.some((p) => p.id === x.id)) return;
      if (picked.length >= MAX_PICK) { err(`O máximo é ${MAX_PICK} pessoas por rotina. Use “Todos do grupo” ou remova alguém.`); return; }
      err(''); picked.push({ id: x.id, name: x.name }); drawChips(); drawRes(); paint(); q.focus();
    };
    async function search(text) {
      const my = ++tok, k = aud();
      if (!PICKABLE.includes(k)) return;
      drawRes('loading');
      try { const rows = await rpc('partner_notif_recipients', { p_kind: k, p_q: String(text || '').trim() || null }); if (my !== tok) return; found = rows || []; act = found.length ? 0 : -1; drawRes(); } catch (e) { if (my !== tok) return; drawRes('error', B.message(e)); }
    }
    q.addEventListener('focus', () => { setOpen(true); search(q.value); });
    q.addEventListener('input', () => { setOpen(true); clearTimeout(timer); timer = setTimeout(() => search(q.value), 250); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) { setOpen(true); search(q.value); return; } act = Math.min(found.length - 1, act + 1); drawRes(); const o = res.querySelector('.on'); if (o) o.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); drawRes(); const o = res.querySelector('.on'); if (o) o.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (open && found[act]) add(act); }
      else if (e.key === 'Escape') { if (open) { e.stopPropagation(); setOpen(false); } }
    });
    m.addEventListener('focusout', (e) => { if (open && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.rt-search'))) setTimeout(() => { if (!m.querySelector('.rt-search').contains(document.activeElement)) setOpen(false); }, 120); });
    m.addEventListener('mousedown', (e) => { if (open && !e.target.closest('.rt-search')) setOpen(false); });

    /* ----- resumo ao vivo ----- */
    const current = () => {
      const from = f.from.value.trim(), to = f.to.value.trim();
      const wds = [...f.querySelectorAll('[name=wd]:checked')].map((x) => Number(x.value)), mds = String(f.mds.value).split(/[,\s;]+/).filter(Boolean).map(Number).filter((x) => x >= 1 && x <= 31);
      return { trigger_kind: kind, audience: aud(), content: f.content.value, frequency: f.frequency.value, weekdays: wds.length ? wds : [1], month_days: mds.length ? mds : [1], send_hour: hours[0], send_hours: [...new Set(hours)].sort((a, b) => a - b),
        repeat_every: Number(String(f.every.value).replace(/\D/g, '')) || 1, due_rules: rules, starts_on: from, ends_on: to, recipients: mode === 'pick' && PICKABLE.includes(aud()) ? picked : [] };
    };
    const paint = () => { m.querySelector('#rsum').textContent = phrase(current(), (tplById(f.template_id.value) || {}).name || ''); };

    /* ----- visibilidade conforme gatilho e grupo ----- */
    const fillAudience = () => {
      const keep = f.audience.value || d.audience, list = kind === 'due' ? AUD_DUE : Object.keys(AUD), cur = list.includes(keep) ? keep : 'sacado';
      f.audience.innerHTML = list.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(AUD[k])}</option>`).join('');
    };
    const fillTemplates = () => {
      const cur = tplSel, due = kind === 'due', needs = due && aud() !== 'sacado';
      const first = needs ? 'Selecione o modelo (obrigatório)' : due ? 'Texto padrão de lembrete (como hoje)' : 'Selecione o modelo';
      f.template_id.innerHTML = `<option value="">${first}</option>${tplList.map((t) => `<option value="${esc(t.id)}" ${cur === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`;
      m.querySelector('#tplh').textContent = needs ? 'Obrigatório para este grupo. Edite os textos em Modelos › E-mails.' : due ? 'Sem escolha, o sacado recebe o lembrete padrão de sempre. Com modelo, o e-mail lista as parcelas dele do dia. Edite os textos em Modelos › E-mails.' : 'Edite os textos em Modelos › E-mails. Sem escolha, usa o texto padrão da plataforma.';
    };
    const attNote = () => {
      const k = attKey(), box = m.querySelector('#attn'), t = tplById(f.template_id.value);
      const label = k ? ([...ATT_OLD, ['carteira', 'Carteira em aberto']].find((x) => x[0] === k) || [k, (catalog().find((c) => c.attach === k) || {}).title || k])[1] : '';
      box.classList.toggle('bad', !!(k && isInternal(k) && aud() !== 'usuario'));
      box.textContent = !t ? 'Anexo: o modelo escolhido define o anexo. Sem modelo, não há anexo.' : !k ? 'Anexo: este modelo não tem anexo.'
        : isInternal(k) ? (aud() === 'usuario' ? `Anexo: ${label} (relatório de gestão, só equipe do fundo).` : `Este modelo leva o relatório “${label}”, que só pode ir para usuários do fundo. Troque o modelo ou o grupo.`)
          : `Anexo: ${label}, já filtrado para quem recebe.`;
    };
    const sync = () => {
      kind = f.trigger.value || kind;
      m.querySelector('#pdate').hidden = kind !== 'date'; m.querySelector('#pdue').hidden = kind !== 'due'; m.querySelector('#cwrap').hidden = kind !== 'date';
      m.querySelector('#th').textContent = kind === 'date' ? 'Envia nos dias e horários escolhidos.' : 'Envia conforme a data de vencimento de cada parcela em aberto.';
      fillAudience();
      if (lastAud && lastAud !== aud()) { picked = []; mode = 'all'; B.setSeg(m, 'rmode', 'all'); }   // outro grupo: as pessoas escolhidas deixam de valer
      lastAud = aud();
      const cs = contentsFor(aud()), cur = cs.includes(f.content.value) ? f.content.value : (cs.includes(d.content) ? d.content : cs[0] || 'resumo_carteira');
      f.content.innerHTML = cs.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(CONTENT[k])}</option>`).join('');
      m.querySelector('#ah').textContent = kind === 'due' ? `${AUD_DUE_HELP[aud()]} Investidores e parceiros: em breve neste gatilho.` : AUD_HELP[aud()];
      const can = PICKABLE.includes(aud());
      m.querySelector('#pk').hidden = !can; m.querySelector('#pkn').hidden = can;
      const all = m.querySelector('[data-seg=rmode] [data-v=all]'); if (all) all.textContent = `Todos os ${AUD_PL[aud()] || 'do grupo'}`;
      m.querySelector('#pkb').hidden = !(can && mode === 'pick');
      const fr = f.frequency.value; m.querySelector('#wd').hidden = fr !== 'weekly'; m.querySelector('#md').hidden = fr !== 'monthly';
      m.querySelector('#eu').textContent = fr === 'weekly' ? 'semana(s)' : fr === 'monthly' ? 'mês(es)' : 'dia(s)';
      fillTemplates(); drawHours(); drawChips(); attNote(); paint();
    };
    f.audience.onchange = () => { setOpen(false); sync(); };
    f.frequency.onchange = sync; f.trigger.addEventListener('change', sync);
    f.rmode.addEventListener('change', () => { mode = f.rmode.value; m.querySelector('#pkb').hidden = mode !== 'pick'; if (mode === 'pick') setTimeout(() => q.focus(), 0); paint(); });
    f.template_id.addEventListener('change', () => { tplSel = f.template_id.value; attNote(); paint(); });
    f.addEventListener('input', paint); f.addEventListener('change', paint);
    m.querySelector('#addh').onclick = () => { hours.push(Math.min(23, (hours[hours.length - 1] || 8) + 1)); drawHours(); paint(); };
    m.querySelector('#addrl').onclick = () => { const used = new Set(rules.map((x) => x.days)); let n = -1; while (used.has(n) && n > -90) n--; rules.push({ days: n, kind: kindFor(n) }); drawRules(); paint(); };
    B.formInit && B.formInit(m); B.mask.attach(m);
    drawRules(); sync();
    if (!adm) { f.querySelectorAll('input,select,button.rt-chip-x,.seg button').forEach((x) => (x.disabled = true)); m.querySelector('#pkb .rt-search').hidden = true; }
    m.querySelector('[data-act=cancel]').onclick = () => closeModal();
    const del = m.querySelector('[data-act=del]');
    if (del) del.onclick = async () => {
      if ((await confirmAction({ title: 'Excluir a rotina', text: 'Ela deixa de enviar. Os e-mails já enviados continuam no histórico.', confirmLabel: 'Excluir', danger: true })) == null) return;
      run(del, () => rpc('partner_notif_routine_delete', { p_id: r.id }), 'Rotina excluída').then(() => { closeModal(); done(); }).catch(() => { del.disabled = false; });
    };
    const ok = m.querySelector('[data-act=ok]');
    if (ok) ok.onclick = () => {
      err('');
      if (!f.name.value.trim()) { f.name.focus(); return err('Dê um nome à rotina.'); }
      const from = f.from.value.trim() ? B.mask.iso(f.from) : null, to = f.to.value.trim() ? B.mask.iso(f.to) : null;
      if ((f.from.value.trim() && !from) || (f.to.value.trim() && !to)) return err('Confira as datas de validade.');
      if (from && to && to < from) return err('A data final não pode ser antes da inicial.');
      const pick = mode === 'pick' && PICKABLE.includes(aud());
      if (pick && !picked.length) return err(`Escolha ao menos uma pessoa ou volte para “Todos os ${AUD_PL[aud()]}”.`);
      if (picked.length > MAX_PICK) return err(`O máximo é ${MAX_PICK} pessoas por rotina.`);
      const k = attKey();
      if (f.template_id.value && k && isInternal(k) && aud() !== 'usuario') return err('Este modelo leva um relatório de gestão em anexo, que só pode ir para usuários do fundo. Troque o modelo ou o grupo.');
      const p = { id: r && r.id, name: f.name.value, trigger_kind: kind, audience: aud(), active: f.active.checked, starts_on: from, ends_on: to, send_hour: hours[0], send_hours: [...new Set(hours)].sort((a, b) => a - b),
        template_id: f.template_id.value || null, recipients: pick ? picked.map((x) => (aud() === 'usuario' ? { member_id: x.id } : { party_id: x.id })) : [] };
      if (kind === 'due') {
        if (new Set(rules.map((x) => x.days)).size !== rules.length) return err('Há dois momentos no mesmo dia. Deixe só um por dia.');
        if (aud() !== 'sacado' && !p.template_id) return err('Escolha o modelo de e-mail: para cedente e usuário do fundo ele é obrigatório.');
        p.due_rules = rules.map((x) => ({ days: x.days, kind: x.kind }));
      } else {
        const wds = [...f.querySelectorAll('[name=wd]:checked')].map((x) => Number(x.value));
        const mds = String(f.mds.value).split(/[,\s;]+/).filter(Boolean).map(Number);
        if (f.frequency.value === 'weekly' && !wds.length) return err('Marque ao menos um dia da semana.');
        if (f.frequency.value === 'monthly' && (!mds.length || mds.some((x) => !Number.isInteger(x) || x < 1 || x > 31) || mds.length > 6)) return err('Informe de 1 a 6 dias do mês, entre 1 e 31.');
        const every = Number(String(f.every.value).replace(/\D/g, '')) || 1;
        if (every < 1 || every > 12) return err('A repetição vai de 1 a 12.');
        Object.assign(p, { content: f.content.value, frequency: f.frequency.value, weekdays: wds.length ? wds : [1], month_days: mds.length ? [...new Set(mds)] : [1], repeat_every: every });
      }
      run(ok, () => rpc('partner_notif_routine_save', { p }), 'Rotina salva').then(() => { closeModal(); done(); }).catch((e) => { ok.disabled = false; err(B.message(e)); });
    };
  }

  B.notif = { pane, templates, reportCatalog };
})();
