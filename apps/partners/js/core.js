/* Lottus · Backoffice — base: cliente Supabase, formatação, modal, avisos */
(function () {
  'use strict';

  const cfg = window.LOTTUS_CONFIG;
  // Sessão só nesta aba: fechou o navegador, precisa entrar de novo
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, storage: window.sessionStorage, autoRefreshToken: true, detectSessionInUrl: false },
  });

  /* ---------------------------------------------------------------- erros */
  const ERRORS = {
    forbidden: 'Este login não faz parte da equipe Lottus.',
    mfa_required: 'Não foi possível confirmar o seu acesso. Entre de novo.',
    aal2_required: 'Não foi possível confirmar o seu acesso. Entre de novo.',
    insufficient_level: 'Seu nível de acesso não permite esta ação.',
    email_locked: 'A Lottus travou os e-mails deste fundo. Fale com a Lottus para liberar.',
    template_required: 'Escolha o modelo de e-mail: para cedente e usuário do fundo ele é obrigatório no vencimento.',
    audience_not_allowed: 'Investidores e parceiros ainda não entram no gatilho Vencimento do título. Use o gatilho Data.',
    too_many_recipients: 'O máximo é 200 pessoas por rotina. Use “Todos do grupo” ou escolha menos pessoas.',
    invalid_recipient: 'Uma das pessoas escolhidas não existe mais ou não é do grupo. Abra a rotina de novo e escolha outra vez.',
    recipients_not_allowed: 'Investidores e parceiros recebem o resumo geral; não dá para escolher pessoas.',
    attachment_internal_only: 'Este modelo de e-mail leva um relatório de gestão em anexo, que só pode ir para o usuário do fundo. Troque o público da rotina ou o anexo do modelo.',
    moved_to_routines: 'Os lembretes de parcela agora ficam em Notificações › Rotinas de envio.',
    not_found: 'Não encontrado. Atualize a página.',
    signing_url_missing: 'Peça a um administrador do fundo para enviar o primeiro documento (isso define o endereço de assinatura).',
    signer_required: 'O representante precisa de nome, CPF e e-mail.',
    already_signed: 'Este documento já foi assinado.',
    invalid_bank: 'Confira os dados da conta bancária (banco com 3 dígitos, agência, conta e dígito).',
    link_invalid: 'Link inválido ou substituído por um mais recente.',
    too_many_attempts: 'Muitas tentativas. Peça um novo link.',
    not_manual: 'Só séries com indexador Manual são valorizadas à mão.',
    amount_too_low: 'O valor é menor que o P.U. da série. Aumente o valor.',
    file_too_large: 'O PDF é grande demais. Use um arquivo de até 5 MB.',
    invalid_pdf: 'O arquivo não é um PDF válido.',
    already_registered: 'Este CPF/CNPJ já está cadastrado nesta modalidade.',
    in_use: 'Este cadastro já tem movimentações e não pode ser excluído.',
    series_required: 'Escolha a série (lastro) da operação antes de aprovar.',
    series_full: 'A série escolhida não comporta o valor desta operação.',
    series_exists: 'Já existe uma série com essa emissão e número.',
    below_allocated: 'O valor total não pode ficar abaixo do que já está alocado em operações.',
    note_required: 'Escreva o motivo. Ele aparece para o cliente.',
    rate_limited: 'Muitos cadastros em pouco tempo. Tente de novo mais tarde.',
    add_failed: 'Não foi possível concluir agora. Tente de novo em instantes.',
    invalid: 'Confira os valores informados.',
    invalid_status: 'Esta ação não vale para a situação atual. Atualize a página.',
    reference_required: 'Informe o comprovante do pagamento (ex.: id do Pix ou da TED).',
    bank_required: 'A operação não tem conta de crédito.',
    user_not_found: 'Não há login com este e-mail. Use o convite pelo backoffice.',
    cannot_demote_self: 'Você não pode tirar o próprio acesso de administrador.',
    funder_signature_required: 'O parceiro ainda não assinou o aceite desta cessão.',
    documents_missing: 'Faltam documentos assinados',
    wrong_surface_partners: 'Este endereço é dos fundos parceiros. A equipe Lottus entra em admin.lottusfinance.com.br.',
    wrong_surface_admin: 'Este endereço é da equipe Lottus. Fundos parceiros entram em partners.lottusfinance.com.br.',
    contract_not_found: 'O texto integral deste termo não foi guardado (operação anterior à versão atual dos contratos).',
    funder_required: 'Escolha o parceiro (cessionária) da operação antes de aprovar.',
    funder_declined: 'O parceiro recusou esta cessão. Escolha outro parceiro.',
    funder_inactive: 'Este parceiro está inativo.',
    funder_exists: 'Já existe um fundo com este CNPJ.',
    unavailable: 'Não foi possível concluir agora. Tente de novo em instantes.',
    not_authenticated: 'Sua sessão expirou. Entre de novo.',
    above_approval_limit: 'Acima da sua alçada de aprovação',
    credentials_missing: 'Falta preencher a credencial',
    provider_cannot: 'Este banco não faz isso pela integração',
    invalid_pem: 'Certificado ou chave fora do formato PEM',
    invalid_rules: 'Confira as regras de cobrança',
    invalid_url: 'O endereço precisa começar com https://',
    email_required: 'Cadastre um e-mail válido do investidor antes de convidar.',
    email_not_confirmed: 'Confirme o e-mail da conta antes de continuar.',
    too_many_requests: 'Muitas solicitações em aberto.',
    not_auto: 'Esta série é valorizada manualmente.',
    not_redeemable: 'Esta série só permite resgate no vencimento.',
    insufficient_position: 'O investidor não tem essa quantidade de debêntures.',
    invalid_file: 'Arquivo inválido. Envie PDF, PNG ou JPG.',
    too_many_files: 'Limite de 30 arquivos neste cadastro.',
    invalid_provider: 'Escolha um banco da lista.',
    member_elsewhere: 'Esta pessoa é da equipe Lottus e não pode ser cadastrada em um fundo.',
    has_positions: 'A série já tem integralizações: não dá para mudar esta opção.',
    cannot_demote_self: 'Você não pode tirar o seu próprio acesso de administrador.',
    user_not_found: 'Não encontramos este e-mail.',
    screening_blocked: 'O cedente tem sanção vigente ou CNPJ inativo: não abre operação nova',
    not_configured: 'A verificação ainda não está configurada',
    payout_failed: 'O Pix não saiu',
    trio_not_ready: 'Conecte a conta bancária do fundo em Configurações → Banco',
    invalid_keys: 'Confira o Client ID e a Secret Key.',
    trio_not_configured: 'Configure a conta bancária do fundo em Configurações → Banco.',
    trio_error: 'Não deu para concluir agora',
    manual_disabled: 'O pagamento sai pela conta do fundo; não há registro manual.',
    invalid_phone: 'Confira os celulares dos representantes, com DDD.',
    not_pdf: 'Envie o documento em PDF.',
    file_too_large: 'O arquivo passa de 10 MB.',
    consent_required: 'Marque a autorização para abrir a conta.',
    boleto_required: 'Envie o boleto de cada duplicata',
    invalid_digitable_line: 'Confira a linha digitável: 47 números (ou 48, nas contas de consumo).',
    reference_required: 'Informe a identificação do pagamento.',
    pix_key_required: 'Cadastre a chave Pix e a cidade do fundo em Configurações → Banco.',
    items_required: 'Marque pelo menos uma duplicata.',
    invalid_e2e: 'O ID do Pix não está no formato do Banco Central (começa com E e tem 32 caracteres).',
    e2e_reused: 'Este ID do Pix já foi usado em outra operação.',
    e2e_date: 'A data do ID do Pix não bate com esta operação',
    e2e_other_bank: 'Este Pix saiu de outro banco, não do banco cadastrado do fundo.',
    doc_failed: 'Não deu para enviar o documento agora. Tente de novo.',
    buyback_overdue: 'O cedente tem recompra vencida: novas antecipações ficam suspensas até o pagamento.',
    cannot_sign: 'Seu usuário não tem permissão para assinar pelo fundo. Peça a um administrador.',
    already_sent: 'Este documento já foi enviado para assinatura. Edite as partes ou cancele o envio.',
    nfe_invalid: 'Nota fiscal inválida. Confira o XML e tente de novo.',
    nfe_duplicate: 'Esta nota fiscal já foi usada em outra operação.',
    too_many_rules: 'No máximo 12 lembretes.',
    too_many_reminders: 'Limite de lembretes manuais atingido para esta parcela.',
    no_email: 'O sacado não tem e-mail cadastrado.',
    invalid_freq: 'Periodicidade desconhecida. Escolha uma da lista.',
    maturity_required: 'Informe o vencimento da série para usar “No vencimento”.',
    freq_out_of_term: 'Esta periodicidade não cabe no prazo da série (emissão até o vencimento). Escolha outra.',
    series_not_debenture: 'A contabilidade por série vale só para debêntures, não para cota de FIDC.',
    event_not_found: 'Evento contábil não encontrado ou inativo. Atualize a página e escolha outro.',
    event_wrong_kind: 'Este evento é de outro tipo: use Recebimento na integralização e Apropriação na valorização.',
    event_needs_bank: 'O evento de integralização precisa ter uma linha “Banco”.',
    event_has_bank: 'O evento de valorização (Apropriação) não pode ter linha “Banco”.',
    event_no_bank: 'Evento de Apropriação não tem linha “Banco”: escolha uma conta do plano.',
    invalid_event: 'Evento contábil inválido. Atualize a página e escolha outro.',
    event_in_use_needs_bank: 'Este evento de recebimento é usado por uma série na integralização: ele precisa manter a linha “Banco”.',
    event_in_use_by_series: 'Este evento é usado por uma série de debêntures. Troque o evento da série antes de desativar ou excluir.',
    unbalanced: 'Os débitos precisam ser iguais aos créditos, com pelo menos duas linhas.',
    invalid_account: 'Escolha apenas contas analíticas ativas do plano de contas.',
    date_in_future: 'Use uma data até hoje.',
    invalid_date: 'Informe uma data válida.',
    too_many_points: 'Limite de 500 datas por série.',
    /* baixa parcial de parcela */
    installment_paid: 'Esta parcela já tem recebimento (total ou parcial). Desfaça o recebimento antes de alterar ou excluir.',
    last_installment: 'A operação precisa manter pelo menos uma parcela.',
    exceeds_balance: 'O valor recebido é maior que o saldo atualizado da parcela. Confira o valor ou registre o recebimento total.',
    date_order: 'A data precisa ser igual ou depois do último recebimento parcial desta parcela.',
    not_last: 'Só o último recebimento parcial pode ser desfeito. Desfaça antes os mais recentes.',
    /* resgate com pagamento só dos juros */
    interest_exists: 'Já existe um pagamento de juros desta posição nesta data. Escolha outra data ou edite o pagamento que já existe.',
    date_before_last_event: 'A data precisa ser depois do último resgate ou pagamento de juros desta posição. Escolha uma data mais recente.',
    not_last_event: 'Só o último movimento da posição pode ser alterado ou excluído. Exclua antes os movimentos mais recentes.',
    lot_has_interest: 'Esta integralização já teve juros pagos e não pode ser alterada nem excluída. Exclua antes o pagamento de juros.',
    redemption_before_interest: 'Já há pagamento de juros depois desta data. Use uma data posterior ao último pagamento de juros.',
    series_not_supported: 'Pagamento só de juros indisponível nesta série: o rendimento precisa ser calculado por integralização, com P.U. atualizado e indexador que permita o recálculo. Escolha outro tipo de resgate.',
    early_redemption_blocked: 'Esta série não permite resgate antecipado. Escolha uma data a partir do vencimento.',
    pu_missing_on_date: 'O P.U. desta data ainda não foi gravado na série. Escolha outra data ou grave o P.U. antes.',
    series_matured: 'A série já venceu. Para esta data, faça o resgate da posição inteira.',
    no_position: 'Não há debêntures desta posição na data escolhida. Escolha outra data ou outra posição.',
    no_interest_available: 'Ainda não há rendimento para pagar nesta data. Escolha outra data ou outro tipo de resgate.',
    amount_exceeds_available: 'O valor passa do rendimento disponível. Informe um valor menor ou pague todo o rendimento.',
    invalid_amount: 'Informe um valor maior que zero, com até 2 casas decimais.',
    use_interest_update: 'Para mudar um pagamento de juros, edite o próprio pagamento (valor e data): ele não tem quantidade.',
    sub_before_interest: 'Não dá para incluir integralização com data anterior ao último pagamento de juros desta posição. Use uma data posterior.',
    pu_locked_by_interest: 'Há pagamento de juros nesta data ou depois dela: o P.U. dessa data não pode mudar. Exclua antes o pagamento de juros.',
    series_has_interest: 'Esta série já tem pagamento de juros: não dá para mudar o tipo nem o indexador. Exclua antes os pagamentos de juros.',
    interest_no_boletim: 'Pagamento de juros não tem boletim. Consulte os valores no detalhe do pagamento.',
    /* Configurações › Marca (forbidden e invalid_phone têm texto próprio em js/marca.js, porque outras telas já usam estes códigos com outro sentido) */
    invalid_input: 'Confira os valores informados.',
    funding_incomplete: 'Esta operação está em conta corrente do cedente e ainda tem valor a integralizar. Registre as integralizações até zerar o saldo.',
    above_remaining: 'O valor passa do que falta integralizar nesta operação.',
    has_paid_tranches: 'A operação já tem tranches pagas; não dá para usar a integralização parcial.',
    has_fundings: 'Desfaça as integralizações antes de desativar a conta corrente do cedente.',
    tranches_sum: 'A soma das tranches precisa ser igual ao valor líquido da operação. Ajuste os valores e tente de novo.',
    unknown_field: 'Campo desconhecido. Atualize a página e tente de novo.',
    invalid_name: 'O nome deve ter de 2 a 60 caracteres, sem < ou >.',
    invalid_color: 'Cor inválida. Use o formato #RRGGBB.',
    low_contrast_primary: 'Contraste baixo. A cor principal precisa de pelo menos 4,5:1 com o branco.',
    low_contrast_accent: 'Contraste baixo. A cor de destaque precisa de pelo menos 3:1 com o branco.',
    invalid_logo: 'Logo inválida. Envie o arquivo de novo.',
    logo_not_found: 'A logo enviada não foi encontrada. Envie o arquivo de novo.',
    logo_too_large: 'A logo passa de 512 KB.',
    logo_wrong_type: 'A logo precisa ser PNG ou JPEG.',
    invalid_footer: 'Rodapé inválido: até 200 caracteres, sem < ou >.',
    invalid_email: 'E-mail inválido.',
    invalid_website: 'Site inválido. Use um endereço que comece com https://.',
    invalid_from_name: 'Nome do remetente inválido: até 60 caracteres, sem < > ou aspas.',
    /* Configurações › Faturamento (forbidden, invalid_name, invalid_email e invalid_phone têm texto próprio em js/faturamento.js) */
    too_many_emails: 'O máximo é 5 e-mails.',
    invalid_cnpj: 'CNPJ inválido. Confira os 14 números.',
    invalid_cep: 'CEP inválido. Use 8 números.',
    invalid_uf: 'Escolha a UF.',
    invalid_text: 'Texto inválido ou longo demais, sem < ou >.',
    not_partner: 'Seu acesso a este fundo não está ativo. Entre de novo.',
  };
  function message(err) {
    const raw = (err && (err.message || err.error_description || err.msg)) || String(err || '');
    const extra = err && err.detail ? `: ${err.detail}` : '';
    if (ERRORS[raw]) return ERRORS[raw] + extra;
    const key = Object.keys(ERRORS).find((k) => raw.includes(k));
    if (key) return ERRORS[key] + extra;
    if (/Failed to fetch|NetworkError/i.test(raw)) return 'Sem conexão com o servidor.';
    return raw || 'Algo deu errado.';
  }

  /* Indicador global de carregamento: aparece sempre que há consulta ao servidor em andamento (some sozinho ao terminar) */
  let pending = 0, gTimer = null, gEl = null;
  function loadingTick(d) {
    pending = Math.max(0, pending + d);
    if (pending > 0 && !gTimer && !(gEl && gEl.isConnected && !gEl.hidden)) {
      gTimer = setTimeout(() => { // espera 150 ms para não piscar em respostas rápidas
        gTimer = null; if (!pending) return;
        if (!gEl || !gEl.isConnected) { gEl = document.createElement('div'); gEl.id = 'gload'; gEl.setAttribute('role', 'status'); gEl.setAttribute('aria-label', 'Carregando'); gEl.innerHTML = '<span class="gload-bar"></span><span class="spinner"></span>'; document.body.appendChild(gEl); }
        gEl.hidden = false;
      }, 150);
    }
    if (pending === 0) { if (gTimer) { clearTimeout(gTimer); gTimer = null; } if (gEl) gEl.hidden = true; }
  }
  async function rpc(fn, args) {
    loadingTick(1);
    try {
      const { data, error } = await sb.rpc(fn, args || {});
      if (error) { const e = new Error(error.message); e.detail = error.details || null; throw e; }
      return data;
    } finally { loadingTick(-1); }
  }

  /* ---------------------------------------------------------- formatação */
  const esc = (v) =>
    String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /** Só endereços https (ou âncoras internas): nada de javascript: vindo do banco ou de um parceiro */
  const safeUrl = (v) => { const s = String(v == null ? '' : v).trim(); return /^https:\/\//i.test(s) || /^#\//.test(s) ? s : '#'; };
  // Sem atributos onclick no HTML (a política de segurança bloqueia script embutido)
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-reload]')) location.reload();
    if (e.target.closest('a[data-stop]')) e.stopPropagation();
  }, true);
  const brlFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const brl = (v) => (v == null || v === '' ? '—' : brlFmt.format(Number(v)));
  const pct = (v, d = 2) => (v == null ? '—' : (Number(v) * 100).toFixed(d).replace('.', ',') + '%');
  const date = (v) => {
    if (!v) return '—';
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; }
    return new Date(s).toLocaleDateString('pt-BR');
  };
  const dateTime = (v) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const ago = (v) => {
    if (!v) return '';
    const m = Math.round((Date.now() - new Date(v).getTime()) / 60000);
    if (m < 60) return `há ${Math.max(1, m)} min`;
    const h = Math.round(m / 60);
    if (h < 48) return `há ${h} h`;
    return `há ${Math.round(h / 24)} dias`;
  };
  const cnpj = (v) => {
    const s = String(v || '');
    return s.length === 14 ? `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}` : s;
  };
  const cpf = (v) => {
    const s = String(v || '');
    return s.length === 11 ? `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}` : s;
  };
  const yearsSince = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / (365.25 * 86400000)) : null);

  const LABELS = {
    identity: { in_review: ['Em análise', 'warning'], approved: ['Aprovada', 'success'], rejected: ['Recusada', 'danger'], pending: ['Pendente', ''] },
    doc: { in_review: ['Em análise', 'warning'], approved: ['Aprovado', 'success'], rejected: ['Recusado', 'danger'] },
    bank: { pending_validation: ['A validar', 'warning'], validated: ['Validada', 'success'], rejected: ['Recusada', 'danger'] },
    credit: { in_review: ['Em análise', 'warning'], approved: ['Aprovado', 'success'], rejected: ['Recusado', 'danger'] },
    op: {
      requested: ['Pedida', 'brand'], in_review: ['Em análise', 'warning'], approved: ['Aprovada · a pagar', 'warning'],
      paid: ['Paga · em cobrança', 'success'], settled: ['Liquidada', ''], rejected: ['Recusada', 'danger'], cancelled: ['Cancelada', 'danger'],
    },
    charge: { open: ['Em aberto', ''], paid: ['Paga', 'success'], cancelled: ['Cancelada', 'danger'] },
    schedule: { scheduled: ['Agendado', 'brand'], done: ['Feito', 'success'], failed: ['Não feito', 'danger'], cancelled: ['Cancelado', ''] },
    settlement: { awaiting_payment: ['Aguardando Pix', 'warning'], paid: ['Paga', 'success'], expired: ['Expirada', ''], cancelled: ['Cancelada', 'danger'] },
  };
  function tag(group, status) {
    const [label, tone] = (LABELS[group] && LABELS[group][status]) || [status || '—', ''];
    return `<span class="tag ${tone}">${esc(label)}</span>`;
  }
  const check = (ok, yes, no) => `<span class="check ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'} ${esc(ok ? yes : no || yes)}</span>`;

  const DOC_KIND = {
    contract: 'Contrato social', power_of_attorney: 'Procuração', revenue: 'Faturamento 12 meses',
    address: 'Comprovante de endereço', financials: 'Balanço e DRE', other: 'Outro',
  };
  const ACCESS = { admin: 'Administrador', finance: 'Financeiro', viewer: 'Consulta', funder: 'Representante da cessionária' };
  const ROLE = { partner: 'Sócio', attorney: 'Procurador', employee: 'Colaborador' };
  const LEVEL = { analyst: 'Analista', approver: 'Aprovador', admin: 'Administrador' };
  const REVENUE = { ate_50k: 'Até R$ 50 mil', '50k_200k': 'R$ 50–200 mil', '200k_1m': 'R$ 200 mil–1 mi', '1m_5m': 'R$ 1–5 mi', acima_5m: 'Acima de R$ 5 mi' };

  /* --------------------------------------------------------- avisos/modal */
  const TOAST_ICON = {
    ok: '<path d="M5 13l4 4L19 7"/>',
    error: '<path d="M6 18L18 6M6 6l12 12"/>',
  };
  function toast(text, isError) {
    const root = document.getElementById('toast-root');
    const ms = isError ? 7000 : 4000;
    const el = document.createElement('div');
    el.className = `toast ${isError ? 'error' : 'ok'}`;
    el.setAttribute('role', isError ? 'alert' : 'status');
    el.innerHTML = `<div class="toast-body">
        <span class="toast-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${isError ? TOAST_ICON.error : TOAST_ICON.ok}</svg></span>
        <div class="toast-text"><div class="toast-msg">${esc(text)}</div></div>
        <button class="toast-close" aria-label="Fechar">✕</button>
      </div><div class="toast-bar" style="animation-duration:${ms}ms"></div>`;
    const close = () => { if (el.classList.contains('out')) return; el.classList.add('out'); setTimeout(() => el.remove(), 200); };
    el.querySelector('.toast-close').onclick = close;
    const timer = setTimeout(close, ms);
    el.addEventListener('mouseenter', () => { clearTimeout(timer); el.querySelector('.toast-bar').style.animationPlayState = 'paused'; });
    el.addEventListener('mouseleave', () => setTimeout(close, 1500));
    root.prepend(el);
  }

  let lastFocus = null;
  function closeModal() {
    dirty = false;
    document.getElementById('modal-root').innerHTML = '';
    document.removeEventListener('keydown', onEsc);
    if (lastFocus && lastFocus.isConnected) { try { lastFocus.focus(); } catch (_) { /* sem foco */ } }
    lastFocus = null;
  }
  /* janela com algo digitado não fecha por Esc nem por clique no fundo: só por X ou Cancelar */
  let dirty = false;
  function canDismiss() { return !dirty; }
  function onEsc(e) {
    if (e.key === 'Escape' && canDismiss()) return closeModal();
    if (e.key !== 'Tab') return;
    /* mantém o Tab dentro da janela aberta */
    const m = document.querySelector('#modal-root .modal'); if (!m) return;
    const f = [...m.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!m.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /** Abre um modal; devolve o elemento para ligar os eventos. */
  function modal({ title, subtitle, body, foot, wide }) {
    const root = document.getElementById('modal-root');
    if (!root.firstElementChild) lastFocus = document.activeElement;   // devolve o foco ao botão que abriu
    root.innerHTML = `
      <div class="modal-backdrop" data-close>
        <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div class="modal-head">
            <div><h2 id="modal-title">${esc(title)}</h2>${subtitle ? `<div class="muted">${subtitle}</div>` : ''}</div>
            <button class="btn ghost sm" data-close aria-label="Fechar">✕</button>
          </div>
          <div class="modal-body">${body || ''}</div>
          ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
        </div>
      </div>`;
    const el = root.querySelector('.modal');
    dirty = false;
    el.addEventListener('input', (e) => { if (e.target && e.target.matches && e.target.matches('input:not([type=search]), select, textarea') && !e.target.closest('[data-nodirty]')) dirty = true; });
    root.querySelector('.modal-backdrop').addEventListener('click', (e) => {
      if (e.target.hasAttribute('data-close') && (e.target.classList.contains('modal-backdrop') ? canDismiss() : true)) closeModal();
    });
    el.querySelector('.modal-head [data-close]').addEventListener('click', closeModal);
    document.removeEventListener('keydown', onEsc); document.addEventListener('keydown', onEsc);
    setTimeout(() => { if (el.isConnected && !el.contains(document.activeElement)) { const t = el.querySelector('.modal-body input:not([type=hidden]):not([disabled]), .modal-body select, .modal-body textarea') || el.querySelector('.modal-foot .btn:last-child') || el.querySelector('[data-close]'); if (t) t.focus(); } }, 30);
    return el;
  }

  /**
   * Confirmação com motivo opcional/obrigatório.
   * Resolve com o texto (ou '' sem campo), ou null se cancelou.
   */
  function confirmAction({ title, text, confirmLabel, danger, note, noteLabel, noteRequired, notePlaceholder, extra }) {
    return new Promise((resolve) => {
      const el = modal({
        title,
        body: `<div class="stack">
          ${text ? `<p class="u-m0">${text}</p>` : ''}
          ${extra || ''}
          ${note ? `<div class="field"><label for="m-note">${esc(noteLabel || 'Motivo')}</label>
            <textarea id="m-note" class="input" placeholder="${esc(notePlaceholder || '')}"></textarea>
</div>` : ''}
          <div class="error-box" id="m-err" hidden></div>
        </div>`,
        foot: `<button class="btn secondary" data-act="cancel">Cancelar</button>
               <button class="btn ${danger ? 'danger' : ''}" data-act="ok">${esc(confirmLabel || 'Confirmar')}</button>`,
      });
      el.querySelector('[data-act=cancel]').onclick = () => { closeModal(); resolve(null); };
      el.querySelector('[data-act=ok]').onclick = async (ev) => {
        const v = note ? el.querySelector('#m-note').value.trim() : '';
        if (note && noteRequired && !v) {
          const e = el.querySelector('#m-err'); e.hidden = false; e.textContent = 'Escreva o motivo.'; return;
        }
        const values = {};
        el.querySelectorAll('[data-field]').forEach((i) => (values[i.dataset.field] = i.value));
        // Duas abas: o fundo desta aba ainda é o fundo em uso da conta? (multifundo.js; sem gancho, segue como antes)
        if (typeof window.BO.guardFunder === 'function') {
          ev.currentTarget.disabled = true;
          if (!(await window.BO.guardFunder())) { closeModal(); resolve(null); return; }
        }
        closeModal();
        resolve(extra ? { note: v, values } : v);
      };
      const first = el.querySelector('textarea, input');
      if (first) first.focus();
    });
  }

  /** Executa uma ação com aviso de sucesso/erro e trava o botão. */
  async function run(btn, fn, okText) {
    if (btn) btn.disabled = true;
    try {
      const r = await fn();
      if (okText) toast(okText);
      return r;
    } catch (e) {
      toast(message(e), true);
      e.handled = true; // já avisado; o resto da cadeia não roda
      throw e;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ------------------------------------------------------------ arquivos */
  async function signedUrl(bucket, path, download) {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300, download ? { download: true } : undefined);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  }
  async function openFile(bucket, path) {
    try {
      window.open(await signedUrl(bucket, path), '_blank', 'noopener');
    } catch (e) {
      toast('Não conseguimos abrir o arquivo: ' + message(e), true);
    }
  }
  /** QR Code em SVG (biblioteca qrcode-generator, em js/qrcode.js) */
  function qrSvg(text) {
    if (!window.qrcode) return '';
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR Code do Pix"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#2b2321"/></svg>`;
  }

  /** Baixa o arquivo (em vez de abrir), com o nome indicado */
  async function downloadFile(bucket, path, name) {
    try {
      const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300, { download: name || true });
      if (error) throw new Error(error.message);
      const a = document.createElement('a');
      a.href = data.signedUrl; a.rel = 'noopener'; if (name) a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) {
      toast('Não conseguimos baixar o arquivo: ' + message(e), true);
    }
  }
  const isImage = (path, mime) => /^image\//.test(mime || '') || /\.(jpe?g|png|webp|heic)$/i.test(path || '');

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('Não deu para copiar', true); }
  }

  window.addEventListener('unhandledrejection', (ev) => { if (ev.reason && ev.reason.handled) ev.preventDefault(); });

  /* ---------- helpers compartilhados (um só lugar para todas as telas) ---------- */
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const monthStart = () => today().slice(0, 8) + '01';
  const digits = (v) => String(v || '').replace(/\D/g, '');
  const fmtDoc = (d) => { const v = digits(d); return v.length === 11 ? v.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : v.length === 14 ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : v; };
  const kpi = (l, v, sub, bad) => `<div class="card kpi${bad ? ' alert' : ''}"><span class="lbl">${l}</span><span class="big">${v}</span>${sub ? `<span class="small muted">${sub}</span>` : ''}</div>`;
  const pill = (attr, k, l, cur) => `<button type="button" ${attr}="${k}" class="btn ${cur === k ? '' : 'secondary'} sm">${l}</button>`;
  const mini = (l, v, sub, col) => `<div class="mini-card"><div class="small muted">${l}</div><div class="mini-v"${col ? ` style="color:${col}"` : ''}>${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const dline = (l, v) => `<div class="dline"><span class="muted">${l}</span><b>${v}</b></div>`;
  const csvFile = (name, head, rows) => {
    const cell = (v) => { const t = String(v == null ? '' : v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = name.endsWith('.csv') ? name : `${name}-${today()}.csv`; a.click();
  };

  window.BO = {
    sb, rpc, safeUrl, message, esc, brl, pct, date, dateTime, ago, cnpj, cpf, yearsSince, tag, check,
    DOC_KIND, ACCESS, ROLE, LEVEL, REVENUE, toast, modal, closeModal, confirmAction, run,
    signedUrl, openFile, downloadFile, qrSvg, isImage, copy,
    today, monthStart, digits, fmtDoc, kpi, pill, mini, dline, csvFile,
  };
})();
