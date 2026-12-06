/* Seção 2.2: Detalhe do documento e linha do tempo (#/documentos/<uuid>). SÓ LÊ (sign_env_get). Carregada sob demanda pelo app (import()).
   Todo texto do envelope e dos signatários entra por DOM (h/setKids/textContent), nunca por HTML em texto. Nada do envelope vai a storage, URL, title, data-* ou console. */
import { h, setKids, icon, ICON, bannerIcon, pageHead, emptyState, loading, statusTag, focusEl, focusH1 } from '../lib/ui.js?v=20261203d';
import { fmtDataBR } from '../lib/fmt.js?v=20261203d';
import { lerEnvelope, statusDe, situacaoDe, eventoDe, acoesDoEnvelope, lembreteDe, quandoBR, textoConvite, MOTIVO, AVISO, fmtDataHoraBR, fmtHoraBR, progresso, tipoErro, bannerDe, MSG } from '../lib/detalhe.js?v=20261203d';

const PASSO = 50;
const FRESCO_MS = 30000; /* releitura automática ao voltar à aba: no mínimo 30 s entre leituras (hipótese da spec) */
const T = { titulo: 'Detalhe do documento', voltar: 'Voltar para Documentos', atualizar: 'Atualizar', tentar: 'Tentar de novo', carregando: 'Carregando o documento' };

const iso = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
const valido = (v) => fmtDataBR(v) !== '—';
/* <time> com a data (ou data e hora); inválida vira "—" */
const tempo = (v, hora) => (valido(v) ? h('time', { datetime: iso(v) }, hora ? fmtDataHoraBR(v) : fmtDataBR(v)) : '—');

export function render(ctx) {
  const id = String(ctx.route || '').slice('#/documentos/'.length).toLowerCase();
  let morto = false; let emVoo = false; let lidoEm = 0;
  let fase = 'carregando'; /* carregando | ok | erro | naoencontrado | negado | email */
  let env = null; let tipo = ''; let avisoRel = false; let visiveis = PASSO; let lidoTxt = '';
  let ocupado = false; let res = null; let mod = null; let tm = 0; let pre0 = 0; let seq = 0; let falhasMod = 0; /* 2.6: uma ação por vez; resultado persistente; módulo de ações (lazy) */
  const abertos = new Set(); /* signatários com "Detalhes técnicos" abertos (ids do servidor, só em memória) */

  const back = { href: '#/documentos', label: T.voltar };
  const head = pageHead(T.titulo, ' ', null, back);
  const h1 = head.querySelector('h1'); const sub = head.querySelector('.page-sub');
  h1.setAttribute('dir', 'auto');
  const btn = h('button', { class: 'btn secondary sm', type: 'button', disabled: true, onclick: () => ler('atualizar') }, T.atualizar);
  const fresco = h('span', { class: 'det-fresco' });
  const barra = h('div', { class: 'det-barra' }, btn, fresco);
  const anuncio = h('div', { class: 'sr-only', role: 'status' });
  const aviso = h('div', { class: 'det-aviso' });
  const corpo = h('div', { class: 'det-corpo' });
  setKids(ctx.view, h('div', { class: 'doc det' }, head, barra, anuncio, aviso, corpo));

  /* ---------------- peças ---------------- */
  const banner = (kind, texto, role, ...acoes) => h('div', { class: 'banner ' + kind, role: role || null }, icon(bannerIcon(kind), 'ico'), h('div', { class: 'grow', dir: 'auto' }, texto), ...acoes);
  const kv = (rot, ...v) => [h('dt', null, rot), h('dd', { dir: 'auto' }, ...v)];

  function resumo() {
    const e = env; const st = statusDe(e, Date.now());
    const linhas = [kv('Arquivo', e.filename || '—'), kv('Mensagem', e.message.trim() ? h('span', { class: 'det-msg' }, e.message.trim()) : 'Sem mensagem'), kv('Ordem', e.sequential ? 'Em sequência' : 'Todos ao mesmo tempo')];
    const dia = (rot, v) => (valido(v) ? linhas.push(kv(rot, tempo(v))) : null);
    dia('Criado em', e.created_at);
    if (st === 'enviado' || st === 'aguardando') dia('Vence em', e.expires_at);
    if (st === 'expirado') dia('Venceu em', e.expires_at);
    if (st === 'assinado') dia('Concluído em', e.completed_at);
    if (st === 'cancelado') dia('Cancelado em', e.cancelled_at);
    if (st === 'recusado') dia('Recusado em', e.declined_at);
    if (valido(e.updated_at)) linhas.push(kv('Última atividade', tempo(e.updated_at, true)));
    if (e.sha256) linhas.push(kv('Código do documento (SHA-256)', h('code', { class: 'det-sha' }, e.sha256)));
    return h('section', { class: 'card det-card det-res', 'aria-labelledby': 'det-h-res' }, h('div', { class: 'card-head' }, h('h2', { id: 'det-h-res' }, 'Resumo')), h('dl', { class: 'kv' }, linhas.flat()));
  }

  function lembrarSig(s, i, st) {
    const l = lembreteDe(env, st, i, Date.now());
    if (s.is_me) return s.status === 'pending' && (st === 'enviado' || st === 'aguardando') ? h('div', { class: 'help det-ac-sig' }, MOTIVO.eVoce) : null;
    if (!l.mostra) return null;
    if (l.convite) { /* N-01: estado explícito, nunca "Aguardando a vez" enganoso: o convite que não saiu e o botão para reenviar (desativado até liberar o limite) */
      const offc = !l.disponivel || ocupado;
      return h('div', { class: 'banner warn det-convite' }, icon(bannerIcon('warn'), 'ico'),
        h('div', { class: 'grow', dir: 'auto' }, textoConvite(s, env, Date.now()),
          h('div', { class: 'det-convite-ac' }, h('button', { class: 'btn secondary sm', type: 'button', 'data-acao': 'lembrar-signatario', 'data-k': 's' + i + '-lembrar', 'aria-label': 'Reenviar convite para ' + (s.name || s.email || 'signatário'), 'aria-disabled': offc ? 'true' : null, 'aria-busy': ocupado ? 'true' : null,
            onclick: (e) => { e.preventDefault(); if (!offc) abrirAcao('lembrar-signatario', i); } }, 'Reenviar convite'))));
    }
    const off = !l.disponivel || ocupado; const jid = 'det-lem-' + i;
    const aj = !l.disponivel ? `Poderá lembrar de novo ${quandoBR(l.proximo, Date.now()) || 'mais tarde'}.` : ocupado ? MOTIVO.ocupado : '';
    return h('div', { class: 'det-ac-sig' },
      h('button', { class: 'btn secondary sm', type: 'button', 'data-acao': 'lembrar-signatario', 'data-k': 's' + i + '-lembrar', 'aria-label': 'Lembrar ' + (s.name || s.email || 'signatário'), 'aria-disabled': off ? 'true' : null, 'aria-busy': ocupado ? 'true' : null, 'aria-describedby': aj ? jid : null,
        onclick: (e) => { e.preventDefault(); if (!off) abrirAcao('lembrar-signatario', i); } }, 'Lembrar'),
      aj ? h('span', { class: 'help', id: jid }, aj) : null);
  }

  function signatario(s, i, st) {
    const sit = situacaoDe(s, env, st);
    const datas = [['Convite enviado em', s.notified_at], ['Abriu em', s.viewed_at], ['Assinou em', s.signed_at], ['Recusou em', s.declined_at], ['Último lembrete em', s.last_remind_at]].filter(([, v]) => valido(v));
    const tec = [['Endereço IP', s.ip], ['Navegador', s.user_agent], ['Código da assinatura', s.hash]].filter(([, v]) => v);
    let det = null;
    if (tec.length) {
      det = h('details', { class: 'det-tec', ontoggle: (ev) => { if (!s.id) return; if (ev.target.open) abertos.add(s.id); else abertos.delete(s.id); } },
        h('summary', { 'data-k': 's' + i }, 'Detalhes técnicos'), h('dl', { class: 'kv' }, tec.map(([r, v]) => kv(r, h('span', { class: 'det-lit' }, v))).flat()));
      if (s.id && abertos.has(s.id)) det.open = true;
    }
    return h('li', { class: 'det-sig' },
      h('div', { class: 'det-sig-topo' }, h('strong', { class: 'det-sig-nome', dir: 'auto' }, env.sequential ? `${i + 1}º · ` : null, s.name || s.email || 'Signatário sem nome', s.is_me ? h('span', { class: 'help det-voce' }, ' (você)') : null),
        h('span', { class: sit.cls }, icon(ICON[sit.icon], 'ico'), sit.label)),
      sit.frase ? h('div', { class: 'det-frase' }, sit.frase) : null,
      s.name && s.email ? h('div', { class: 'det-lin', dir: 'auto' }, s.email) : null,
      s.role ? h('div', { class: 'det-lin', dir: 'auto' }, s.role) : null,
      h('div', { class: 'det-lin' }, s.cpf ? 'CPF ' + s.cpf : 'CPF não exibido'),
      datas.length ? h('dl', { class: 'det-datas' }, datas.map(([r, v]) => [h('dt', null, r), h('dd', null, tempo(v, true))]).flat()) : null,
      lembrarSig(s, i, st),
      s.status === 'declined' ? h('div', { class: 'det-motivo' }, h('div', { class: 'det-motivo-rot' }, 'Motivo informado por quem recusou'), s.decline_reason.trim() ? h('div', { class: 'det-lit', dir: 'auto' }, s.decline_reason) : h('div', { class: 'help' }, 'Não informou motivo.')) : null,
      det);
  }

  function signatarios(st) {
    return h('section', { class: 'card det-card det-sigs', 'aria-labelledby': 'det-h-sig' }, h('div', { class: 'card-head' }, h('h2', { id: 'det-h-sig' }, 'Signatários')),
      env.signers.length ? h('ul', { class: 'det-lista' }, env.signers.map((s, i) => signatario(s, i, st))) : h('p', { class: 'help' }, 'Sem signatários'));
  }

  function linha() {
    const recusa = env.signers.some((s) => s.status === 'declined') || env.events.some((e) => e.kind === 'declined');
    const total = env.events.length;
    const ini = Math.max(0, total - visiveis);
    const lista = env.events.slice(ini);
    const ocultos = ini;
    const itens = lista.map((ev, i) => {
      const d = eventoDe(ev, recusa);
      return h('li', { class: 'det-ev', 'data-k': 'e' + (ini + i) }, h('span', { class: 'det-ev-ico' }, icon(ICON[d.icon], 'ico')), h('div', { class: 'det-ev-txt' }, h('div', { dir: 'auto' }, d.texto), h('div', { class: 'help' }, tempo(ev.at, true))));
    });
    for (const li of itens) li.tabIndex = -1;
    return h('section', { class: 'card det-card det-tl', 'aria-labelledby': 'det-h-tl' },
      h('div', { class: 'card-head' }, h('h2', { id: 'det-h-tl' }, 'Linha do tempo'), total > PASSO ? h('span', { class: 'help' }, `Mostrando ${lista.length} de ${total}`) : null),
      ocultos > 0 ? h('button', { class: 'btn secondary sm det-mais', type: 'button', 'data-k': 'mais', onclick: maisEventos }, `Mostrar eventos anteriores (${ocultos})`) : null,
      total ? h('ol', { class: 'det-ol' }, itens) : h('p', { class: 'help' }, 'Ainda não há eventos registrados.'));
  }

  function regiao() {
    if (!res) return h('div', { class: 'det-res-acao', id: 'det-res-acao' });
    const fn = res.acao && res.acao.fn;
    const ac = res.acao ? (res.acao.href ? h('a', { class: 'btn secondary sm', href: res.acao.href }, res.acao.rotulo) : h('button', { class: 'btn secondary sm', type: 'button', onclick: () => { res = null; pinta(); fn(); } }, res.acao.rotulo)) : null;
    const orig = res.origem;
    return h('div', { class: 'det-res-acao', id: 'det-res-acao' }, banner(res.kind, res.texto, res.kind === 'danger' ? 'alert' : 'status', ac, h('button', { class: 'btn secondary sm', type: 'button', 'data-k': 'dispensar', onclick: () => { res = null; pinta(); if (orig) host.foco(orig); } }, 'Dispensar')));
  }

  function acoes(st) {
    const agora = Date.now();
    const itens = acoesDoEnvelope(env, st, agora).filter((a) => a.visivel).map((a) => {
      const dl = a.id.startsWith('baixar'); const off = dl || !a.disponivel || ocupado; const jid = 'det-ac-j-' + a.id;
      const aj = dl ? MOTIVO.download : !a.disponivel ? a.motivo : ocupado ? MOTIVO.ocupado : AVISO[a.id];
      return h('div', { class: 'det-ac-item' },
        h('button', { class: 'btn ' + (a.id === 'cancelar' ? 'danger' : 'secondary'), type: 'button', 'data-acao': a.id, 'data-k': 'a-' + a.id, 'aria-disabled': off ? 'true' : null, 'aria-busy': ocupado && !dl ? 'true' : null, 'aria-describedby': jid,
          onclick: (e) => { e.preventDefault(); if (!off) abrirAcao(a.id); } }, a.rotulo),
        h('p', { class: 'help', id: jid }, aj));
    });
    return h('section', { class: 'card det-card det-ac', 'aria-labelledby': 'det-h-ac' }, h('div', { class: 'card-head' }, h('h2', { id: 'det-h-ac' }, 'Ações')), regiao(), h('div', { class: 'det-botoes' }, itens));
  }

  /* 2.6: módulo de ações (lazy): no 1º clique ou ocioso depois do 1º ok. Com o módulo já carregado, o diálogo abre no mesmo gesto (o ClipboardItem do Safari precisa disso). */
  const carregaMod = () => import('./detalhe-acoes.js?v=20261203d' + (falhasMod ? '&r=' + falhasMod : '')).then((m) => { mod = m; return m; }, (e) => { falhasMod += 1; throw e; });
  async function abrirAcao(acao, i) {
    if (morto || ocupado) return;
    if (!mod) {
      try { await carregaMod(); } catch (e) { if (!morto) { res = { kind: 'danger', texto: MSG.moduloAcao, origem: acao === 'lembrar-signatario' ? 's' + i + '-lembrar' : 'a-' + acao, acao: { rotulo: T.tentar, fn: () => abrirAcao(acao, i) } }; pinta(); } return; }
      if (morto) return;
    }
    mod.abrir(host, acao, i);
  }
  const host = {
    api: ctx.api, id, env: () => env, sessionEnded: () => ctx.sessionEnded(),
    ocupado(b) { ocupado = b; if (b) res = null; btn.disabled = b || fase === 'carregando'; pinta(); },
    reler: () => ler('acao'), res(o) { res = o; pinta(); },
    foco(k) { if (!morto) focusEl(corpo.querySelector(`[data-k="${k}"]`)); }, focoH1() { if (!morto) focusH1(ctx.view); },
  };

  function maisEventos() {
    const antes = Math.max(0, env.events.length - visiveis);
    visiveis += PASSO;
    const novoIni = Math.max(0, env.events.length - visiveis);
    pinta();
    anuncio.textContent = `Mostrando ${Math.min(visiveis, env.events.length)} de ${env.events.length} eventos`;
    const alvo = corpo.querySelector(`[data-k="e${novoIni}"]`) || corpo.querySelector('.det-ol li');
    if (alvo && antes > 0) focusEl(alvo);
  }

  const erroNode = () => Object.assign(banner('danger', MSG[tipo] || MSG.geral, 'alert', h('button', { class: 'btn secondary sm', type: 'button', onclick: () => ler('tentar') }, T.tentar)), { tabIndex: -1, id: 'det-erro' });

  /* ---------------- pintura ---------------- */
  function pinta() {
    /* mantém rolagem, foco e a posição na linha do tempo ao trocar o conteúdo (releitura silenciosa) */
    const sc = ctx.view.closest('.content') || document.scrollingElement; const y = sc.scrollTop; const foco = document.activeElement && corpo.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    const irDoc = h('a', { class: 'btn', href: '#/documentos' }, 'Ir para Documentos');
    if (fase === 'carregando') { setKids(h1, T.titulo); setKids(sub, ' '); setKids(corpo, loading(T.carregando)); setKids(aviso); setKids(fresco); }
    else if (fase === 'erro') { setKids(h1, T.titulo); setKids(sub, ' '); setKids(aviso); setKids(corpo, erroNode()); }
    else if (fase === 'naoencontrado') { setKids(h1, T.titulo); setKids(sub, ' '); setKids(aviso); setKids(corpo, emptyState('Documento não encontrado', 'Ele pode ter sido removido ou pertencer a outra conta. Se você abriu um link de e-mail, confira se entrou com a conta certa.', irDoc)); }
    else if (fase === 'email') { setKids(h1, T.titulo); setKids(sub, ' '); setKids(aviso); setKids(corpo, emptyState('Confirme seu e-mail para ver este documento.', null, h('a', { class: 'btn', href: '#/conta/perfil' }, 'Ir para Conta'))); }
    else if (fase === 'negado') { setKids(h1, T.titulo); setKids(sub, ' '); setKids(aviso); setKids(corpo, emptyState('Você não tem acesso a este documento.', null, irDoc)); }
    else {
      const st = statusDe(env, Date.now());
      const b = bannerDe(st, env, fmtDataBR);
      setKids(h1, env.name || 'Documento sem nome');
      setKids(sub, statusTag(st), ' ', progresso(env.signers), valido(env.created_at) ? ' · Criado em ' : null, valido(env.created_at) ? tempo(env.created_at) : null);
      setKids(aviso, avisoRel ? banner('warn', `Não foi possível atualizar agora. Mostrando as informações das ${lidoTxt}.`, 'status', h('button', { class: 'btn secondary sm', type: 'button', onclick: () => ler('atualizar') }, T.tentar)) : null);
      setKids(corpo, b ? banner(b.kind, b.texto) : null, h('div', { class: 'det-grid' },
        h('div', { class: 'det-col' }, resumo(), signatarios(st), acoes(st)), h('div', { class: 'det-col' }, linha())));
      /* ordem em telas estreitas (Resumo, Signatários, Linha do tempo, Ações): o CSS usa display: contents + order */
    }
    const bt = fase === 'carregando';
    btn.disabled = bt || ocupado;
    setKids(fresco, fase === 'ok' ? ['Informações lidas às ', h('time', { datetime: new Date(lidoEm).toISOString() }, lidoTxt)] : null);
    clearTimeout(tm); tm = 0;
    if (fase === 'ok') { /* RN-A6: reabilita o "Lembrar" quando o intervalo de 6 h passa, sem rede */
      const ag = Date.now(); const stt = statusDe(env, ag); const ps = env.signers.map((x, k) => lembreteDe(env, stt, k, ag).proximo).filter((v) => v > ag);
      if (ps.length) tm = setTimeout(() => { tm = 0; if (!morto && fase === 'ok') pinta(); }, Math.min(Math.min(...ps) - ag + 250, 2147000000));
    }
    if (fase === 'ok') {
      sc.scrollTop = y;
      if (foco) { const r = corpo.querySelector(`[data-k="${foco}"]`); if (r) r.focus({ preventScroll: true }); }
    }
  }

  /* ---------------- leitura ---------------- */
  /* modo: inicial | tentar | atualizar | auto | acao (releitura no fim de uma ação: nunca é descartada por outra leitura em voo). Devolve { ok, naoencontrado }. */
  async function ler(modo) {
    const acao = modo === 'acao';
    if (morto || (!acao && (emVoo || ocupado))) return { ok: false };
    const meu = ++seq;
    emVoo = true;
    const silenciosa = fase === 'ok' && (modo === 'atualizar' || modo === 'auto' || acao);
    if (silenciosa) btn.setAttribute('aria-busy', 'true');
    else { fase = 'carregando'; pinta(); }
    let dados = null; let falha = null;
    try { dados = lerEnvelope(await ctx.api.envGet(id)); } catch (e) { falha = e; }
    if (meu !== seq) return { ok: false }; /* uma leitura mais nova assumiu */
    emVoo = false;
    btn.removeAttribute('aria-busy');
    if (morto) return { ok: false }; /* saiu da rota enquanto lia: nada é pintado */
    if (falha) {
      const k = tipoErro(falha);
      if (k === 'sessao') { ctx.sessionEnded(); return { ok: false }; }
      if (k === 'mfa') return { ok: false }; /* o roteador leva à etapa do código e depois de volta ao Detalhe */
      if (silenciosa && !(acao && k === 'naoencontrado')) { avisoRel = true; pinta(); return { ok: false }; }
      if (k === 'naoconfirmado') fase = 'email'; else if (k === 'naoencontrado') fase = 'naoencontrado'; else if (k === 'negado') fase = 'negado'; else { fase = 'erro'; tipo = k === 'rede' || k === 'limite' ? k : 'geral'; }
      pinta();
      if (fase === 'erro' && modo === 'tentar') focusEl(corpo.querySelector('#det-erro'));
      return { ok: false, naoencontrado: k === 'naoencontrado' };
    }
    const antes = fase;
    env = dados; fase = 'ok'; avisoRel = false; lidoEm = Date.now(); lidoTxt = fmtHoraBR(lidoEm);
    pinta();
    if (modo === 'atualizar' || modo === 'auto') { if (modo === 'atualizar') { anuncio.textContent = ''; setTimeout(() => { if (!morto) anuncio.textContent = `Atualizado às ${lidoTxt}`; }, 40); } }
    if (modo === 'tentar' || (antes !== 'ok' && modo === 'atualizar')) focusH1(ctx.view);
    if (!mod && !pre0) pre0 = setTimeout(() => { carregaMod().catch(() => {}); }, 1200); /* ocioso: o módulo de ações já está pronto no 1º clique */
    return { ok: true };
  }

  /* RN11: ao voltar à aba, relê no máximo a cada 30 s e nunca duas ao mesmo tempo */
  const aba = () => { if (document.visibilityState !== 'visible' || fase !== 'ok' || emVoo) return; if (!ocupado && Date.now() - lidoEm > FRESCO_MS) ler('auto'); else pinta(); }; /* sem leitura nova, reavalia o intervalo dos lembretes (RN-A6) */
  document.addEventListener('visibilitychange', aba);

  if (!ctx.first) focusH1(ctx.view); /* o roteador focou o h1 antes de o módulo chegar; no 1º carregamento o foco fica livre (Tab começa em "Ir para o conteúdo") */
  ler('inicial');
  return () => { morto = true; clearTimeout(tm); clearTimeout(pre0); document.removeEventListener('visibilitychange', aba); if (mod) mod.fechar(); };
}
