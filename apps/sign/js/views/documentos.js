/* Seção 2.1 (migrada na Parte 2 para sign_env_page): Lista de documentos (#/documentos). Busca, filtro, contagens e total vêm do SERVIDOR; "Mostrar mais" pede a próxima página por cursor.
   Todo texto vindo do envelope entra por DOM (h/setKids/textContent), nunca por HTML em texto. Campos fora da lista branca são descartados na leitura. */
import { h, setKids, icon, ICON, pageHead, emptyState, loading, statusTag, STATUS, safeHashHref, focusEl, focusH1 } from '../lib/ui.js?v=20261203c';
import { statusDe } from '../lib/status.js?v=20261203c';
import { fmtDataBR, fmtMilhar } from '../lib/fmt.js?v=20261203c';
import { onForget } from '../lib/api.js?v=20261203c';
import { cleanName } from './shell.js?v=20261203c';

const PASSO = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDEM = ['enviado', 'aguardando', 'assinado', 'recusado', 'expirado', 'cancelado'];
const SUB = 'Os documentos que você enviou para assinatura.';
const TXT = {
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  geral: 'Não foi possível carregar seus documentos agora. Tente de novo.',
  limite: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  email: 'Confirme seu e-mail para ver seus documentos.',
  negado: 'Você não tem acesso a esta lista.',
};

/* Busca e filtro ficam só em memória do módulo, por usuário (RN9): nunca em storage nem na URL. */
let memo = { uid: '', q: '', status: '', passo: 1 };
let novoId = ''; /* 2.5: envelope recém-enviado, destacado uma vez na próxima montagem da lista */
export function marcarNovo(id) { novoId = typeof id === 'string' ? id : ''; if (novoId) memo = { uid: memo.uid, q: '', status: '', passo: 1 }; }
onForget(() => { memo = { uid: '', q: '', status: '', passo: 1 }; novoId = ''; }); /* C2-2: sessão terminada ou saída zera busca e filtro */

const str = (v) => (typeof v === 'string' ? v : '');
const dataOk = (v) => fmtDataBR(v) !== '—';

/* RN2: lista branca. Qualquer outro campo do payload (inclusive um cpf que viesse por engano) nunca é lido nem guardado. */
function ler(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const sg = Array.isArray(r.signers)
    ? r.signers.filter((s) => s && typeof s === 'object').map((s) => ({ name: cleanName(str(s.name)), email: cleanName(str(s.email)), status: str(s.status) }))
    : null;
  const env = { id: str(r.id), name: cleanName(str(r.name)), status: str(r.status), state: str(r.state), created_at: str(r.created_at), completed_at: str(r.completed_at), expires_at: str(r.expires_at), signers: sg };
  return { env, id: UUID.test(env.id) ? env.id : '', nome: env.name || 'Documento sem nome', st: ORDEM.includes(env.state) ? env.state : statusDe(env, Date.now()) };
}

/* RN5: "k de n assinaram" e até 2 nomes */
function resumo(it) {
  const sg = it.env.signers;
  if (!sg || !sg.length) return { l1: 'Sem signatários', l2: '' };
  const k = sg.filter((s) => s.status === 'signed').length;
  const n = sg.length;
  const nomes = sg.slice(0, 2).map((s) => s.name || s.email || '—');
  return { l1: `${k} de ${n} ${n === 1 ? 'assinou' : 'assinaram'}`, l2: nomes.join(', ') + (n > 2 ? ` e mais ${n - 2}` : '') };
}

function tempo(v, texto) {
  const t = Date.parse(v);
  if (!dataOk(v)) return h('span', null, '—');
  return h('time', { datetime: new Date(t).toISOString() }, texto || fmtDataBR(v));
}

/* segunda linha da data (D2.1-c): só com dado real; Cancelado e Recusado ficam sem ela */
function data2(it) {
  const e = it.env;
  if ((it.st === 'enviado' || it.st === 'aguardando') && dataOk(e.expires_at)) return h('div', { class: 'doc-data2' }, 'Vence em ', tempo(e.expires_at));
  if (it.st === 'expirado' && dataOk(e.expires_at)) return h('div', { class: 'doc-data2' }, 'Venceu em ', tempo(e.expires_at));
  if (it.st === 'assinado' && dataOk(e.completed_at)) return h('div', { class: 'doc-data2' }, 'Concluído em ', tempo(e.completed_at));
  return null;
}

export const documentos = {
  shell: true,
  title: 'Documentos',
  sessaoKind: 'sessao', /* C2-1: a lista não guarda dado digitado */
  render(ctx) {
    const uid = ctx.session && ctx.session.user ? ctx.session.user.id : '';
    if (memo.uid !== uid) memo = { uid, q: '', status: '', passo: 1 }; /* outro usuário recomeça do zero */
    let morto = false; let seq = 0; let emVoo = false; let timer = null;
    const S = { fase: 'carregando', items: [], total: 0, counts: {}, soma: 0, next: null, mostrados: 0, busy: false };
    const destaque = novoId; novoId = '';

    /* ---- peças fixas (criadas uma vez; o h1 nunca é recriado) ---- */
    const novo = h('a', { class: 'btn', href: '#/envio/novo' }, 'Novo envio');
    const head = pageHead('Documentos', SUB, [novo]);
    const sub = head.querySelector('.page-sub');
    const busca = h('input', { class: 'input', id: 'doc-busca', type: 'text', maxlength: '100', autocomplete: 'off', spellcheck: 'false', placeholder: 'Documento ou signatário', value: memo.q });
    const selStatus = h('select', { class: 'input', id: 'doc-status' });
    const opts = new Map();
    const opcao = (v, t) => { const o = h('option', { value: v }, t); opts.set(v, o); selStatus.append(o); };
    opcao('', 'Todos os status');
    for (const k of ORDEM) opcao(k, STATUS[k].label + ' (0)');
    const filtros = h('div', { class: 'doc-filtros' },
      h('div', { class: 'field doc-f-busca' }, h('label', { for: 'doc-busca' }, 'Buscar'), busca),
      h('div', { class: 'field doc-f-status' }, h('label', { for: 'doc-status' }, 'Status'), selStatus));
    const contador = h('p', { class: 'doc-contador', role: 'status' });
    const corpo = h('div', { class: 'doc-corpo' });
    const lista = h('div', { class: 'doc-lista' });
    const mais = h('div', { class: 'doc-mais' });
    const erroMais = h('div', { class: 'doc-erro-mais' });
    const maisBtn = h('button', { class: 'btn secondary', type: 'button', onclick: () => mostrarMais() });
    mais.append(maisBtn);
    setKids(ctx.view, h('div', { class: 'doc' }, head, filtros, contador, corpo, lista, mais, erroMais));

    /* ---- tabela e lista do celular (marcação dupla, RN10) ---- */
    let tbody = null; let cards = null;
    function montarLista() {
      tbody = h('tbody');
      cards = h('div', { class: 'doc-lista-sm show-sm' });
      const th = (t) => h('th', { scope: 'col' }, t);
      const tabela = h('table', { class: 'doc-tabela hide-sm', 'aria-label': 'Lista de documentos' },
        h('thead', null, h('tr', null, th('Documento'), th('Signatários'), th('Status'), th('Criado em'), th('Ação'))), tbody);
      setKids(lista, h('div', { class: 'card flush hide-sm' }, h('div', { class: 'table-wrap' }, tabela)), h('div', { class: 'card flush show-sm' }, cards));
    }

    function linhas(it) {
      const href = it.id ? safeHashHref('#/documentos/' + it.id) : '';
      const r = resumo(it);
      const nome = (cls) => h('div', { class: cls, dir: 'auto', title: it.nome }, it.nome, destaque && it.id === destaque ? h('span', { class: 'sr-only' }, ' (recém-enviado)') : null);
      const sig = h('div', { class: 'doc-sigs' }, h('div', { class: 'doc-sig1' }, r.l1), r.l2 ? h('div', { class: 'doc-sig2', dir: 'auto' }, r.l2) : null);
      const tr = h('tr', { class: 'doc-row' + (href ? ' link' : '') + (destaque && it.id === destaque ? ' doc-novo' : '') },
        h('td', { class: 'doc-c-nome' }, nome('doc-nome')),
        h('td', { class: 'doc-c-sig' }, sig),
        h('td', { class: 'doc-c-st' }, statusTag(it.st)),
        h('td', { class: 'doc-c-data' }, h('div', null, tempo(it.env.created_at)), data2(it)),
        h('td', { class: 'doc-c-acao' }, href ? h('a', { class: 'btn secondary sm', href, 'aria-label': 'Abrir ' + it.nome }, 'Abrir') : null));
      let link = null;
      if (href) {
        link = tr.querySelector('a');
        tr.addEventListener('click', (e) => {
          if (e.target.closest('a, button')) return;
          const sel = window.getSelection && window.getSelection();
          if (sel && String(sel).length) return; /* seleção de texto não abre */
          ctx.go(href);
        });
      }
      const miolo = [nome('doc-nome doc-nome-sm'), h('div', { class: 'doc-sigs' }, h('div', { class: 'doc-sig1' }, r.l1), r.l2 ? h('div', { class: 'doc-sig2', dir: 'auto' }, r.l2) : null),
        h('div', { class: 'doc-card-data' }, 'Criado em ', tempo(it.env.created_at)), data2(it)];
      const main = h('div', { class: 'doc-card-main' }, miolo);
      const side = h('div', { class: 'doc-card-st' }, statusTag(it.st));
      const nv = destaque && it.id === destaque ? ' doc-novo' : '';
      const card = href ? h('a', { class: 'list-row dup doc-card' + nv, href }, main, side) : h('div', { class: 'list-row dup doc-card' + nv }, main, side);
      return { tr, card, link };
    }

    function desenhar(de, ate) {
      const novas = [];
      const fr = document.createDocumentFragment(); const fc = document.createDocumentFragment();
      for (let i = de; i < ate; i++) { const l = linhas(S.items[i]); novas.push(l); fr.append(l.tr); fc.append(l.card); }
      tbody.append(fr); cards.append(fc);
      S.mostrados = ate;
      return novas;
    }

    /* "Mostrar mais": próxima página por cursor; created_at volta ao servidor como string opaca */
    async function mostrarMais() {
      if (S.fase !== 'ok' || !S.next || S.busy) return;
      S.busy = true; maisBtn.setAttribute('aria-busy', 'true'); maisBtn.disabled = true; setKids(erroMais);
      const meu = seq;
      try {
        const d = await ctx.api.envPage({ limit: PASSO, after: S.next, status: memo.status, q: memo.q.trim() });
        if (morto || meu !== seq) return;
        const de = S.items.length;
        S.items.push(...d.items.map(ler)); S.next = d.next && d.next.created_at ? d.next : null;
        const novas = desenhar(de, S.items.length);
        memo.passo = Math.ceil(S.items.length / PASSO);
        S.busy = false; rotular();
        const l = novas[0];
        if (l) {
          const vis = (el) => el && el.getClientRects().length > 0;
          const alvo = [l.link, l.card.tagName === 'A' ? l.card : null].find(vis) || [l.tr, l.card].find(vis);
          if (alvo) focusEl(alvo); /* o foco vai para a primeira linha nova */
        }
      } catch (e) {
        if (morto || meu !== seq) return;
        S.busy = false; rotular();
        const k = ctx.api.classify(e);
        if (k === 'sessao') { ctx.sessionEnded('sessao'); return; }
        if (k === 'mfa') return;
        const b = h('div', { class: 'banner danger', role: 'alert', tabindex: '-1' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, k === 'rede' ? TXT.rede : k === 'limite' ? TXT.limite : TXT.geral));
        setKids(erroMais, b); focusEl(b);
      }
    }

    function rotular() {
      const f = S.total;
      contador.textContent = S.fase !== 'ok' ? '' : f === 0 ? 'Nenhum documento encontrado' : `Mostrando ${fmtMilhar(S.mostrados)} de ${fmtMilhar(Math.max(f, S.mostrados))}`;
      const resta = Math.max(f, S.mostrados) - S.mostrados;
      mais.hidden = !(S.fase === 'ok' && S.next);
      maisBtn.disabled = S.busy; if (!S.busy) maisBtn.removeAttribute('aria-busy');
      if (S.next) maisBtn.textContent = `Mostrar mais ${Math.min(PASSO, Math.max(resta, 1))}`;
    }

    /* ---- estados ---- */
    function pintarFase() {
      const f = S.fase;
      sub.textContent = f === 'ok' ? `${fmtMilhar(S.soma)} ${S.soma === 1 ? 'documento' : 'documentos'}` : SUB;
      novo.hidden = f === 'vazio'; /* no vazio total o botão do estado vazio faz o papel */
      filtros.hidden = f === 'vazio' || f === 'semperm';
      busca.disabled = selStatus.disabled = f !== 'ok';
      setKids(lista); mais.hidden = true; contador.textContent = ''; setKids(erroMais);
      if (f === 'carregando') setKids(corpo, loading('Carregando documentos'));
      else if (f === 'vazio') setKids(corpo, emptyState('Você ainda não enviou documentos.', 'Envie um PDF, escolha quem assina e acompanhe tudo por aqui.', h('a', { class: 'btn', href: '#/envio/novo' }, 'Novo envio')));
      else if (f === 'semperm') setKids(corpo, emptyState(S.semperm, null, h('a', { class: 'btn', href: '#/conta/perfil' }, 'Ir para Conta')));
      else if (f === 'erro') {
        const retry = h('button', { class: 'btn secondary sm', type: 'button', onclick: () => carregar(true) }, 'Tentar de novo');
        S.alerta = h('div', { class: 'banner danger', role: 'alert', tabindex: '-1' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, S.erro), retry);
        setKids(corpo, S.alerta);
      } else mostrarLista();
    }

    /* contagens do servidor (do total do dono, sem busca) e lista da página já carregada */
    function mostrarLista() {
      for (const k of ORDEM) opts.get(k).textContent = `${STATUS[k].label} (${fmtMilhar(S.counts[k] || 0)})`;
      if (!ORDEM.includes(memo.status)) memo.status = '';
      selStatus.value = memo.status;
      if (!S.items.length) {
        setKids(lista); S.mostrados = 0; rotular();
        setKids(corpo, emptyState('Nenhum documento encontrado', 'Tente outra busca ou outro status.', h('button', { class: 'btn', type: 'button', onclick: limpar }, 'Limpar filtros')));
        return;
      }
      setKids(corpo);
      montarLista();
      desenhar(0, S.items.length);
      rotular();
    }

    function limpar() {
      memo.q = ''; memo.status = ''; memo.passo = 1;
      busca.value = '';
      carregar(false, true).then(() => focusEl(busca));
    }

    let pend = false; /* C2-05: digitação ainda não aplicada (o temporizador de 200 ms não disparou) */
    busca.addEventListener('input', () => {
      clearTimeout(timer); pend = true;
      timer = setTimeout(() => { pend = false; memo.q = busca.value; memo.passo = 1; if (S.fase === 'ok') carregar(false, true); }, 200);
    });
    selStatus.addEventListener('change', () => { memo.status = selStatus.value; memo.passo = 1; if (S.fase === 'ok') carregar(false, true); });

    /* ---- leitura (RN1, RN14) ---- */
    function falhou(e, retry) {
      const k = ctx.api.classify(e);
      if (k === 'sessao') { ctx.sessionEnded('sessao'); return; } /* RN12: a lista não mostra nada e sai */
      if (k === 'mfa') return; /* o roteador leva à etapa do código (api.onMfaRequired) */
      if (k === 'naoconfirmado' || (e && (e.status === 403 || e.code === '42501'))) {
        S.fase = 'semperm'; S.semperm = k === 'naoconfirmado' ? TXT.email : TXT.negado; pintarFase(); return;
      }
      S.fase = 'erro'; S.erro = k === 'rede' ? TXT.rede : k === 'limite' ? TXT.limite : TXT.geral;
      pintarFase();
      if (retry && S.alerta) focusEl(S.alerta); /* nova falha depois de "Tentar de novo": o foco vai à mensagem */
    }

    /* filtrando=true: refaz a 1ª página mantendo a lista na tela (busca e status são do servidor) */
    async function carregar(retry, filtrando) {
      if (emVoo && !filtrando) return;
      emVoo = true;
      const meu = ++seq;
      if (!filtrando) { S.fase = 'carregando'; pintarFase(); } else lista.setAttribute('aria-busy', 'true');
      try {
        let d = await ctx.api.envPage({ limit: PASSO, status: memo.status, q: memo.q.trim() });
        if (morto || meu !== seq) return;
        let itens = d.items.map(ler); let next = d.next && d.next.created_at ? d.next : null;
        while (!filtrando && next && memo.passo > 1 && itens.length < memo.passo * PASSO) { /* volta do Detalhe: reabre as páginas que estavam abertas */
          const d2 = await ctx.api.envPage({ limit: PASSO, after: next, status: memo.status, q: memo.q.trim() });
          if (morto || meu !== seq) return;
          itens = itens.concat(d2.items.map(ler)); next = d2.next && d2.next.created_at ? d2.next : null;
        }
        emVoo = false; lista.removeAttribute('aria-busy');
        const c = d.counts && typeof d.counts === 'object' ? d.counts : {};
        S.counts = c; S.soma = ORDEM.reduce((a, k) => a + (Number(c[k]) || 0), 0);
        S.total = Number.isFinite(d.total) ? d.total : itens.length; S.items = itens; S.next = next;
        S.fase = S.soma || itens.length ? 'ok' : 'vazio';
        pintarFase();
        if (retry) focusH1(ctx.view);
      } catch (e) {
        if (morto || meu !== seq) return;
        emVoo = false; lista.removeAttribute('aria-busy');
        falhou(e, retry);
      }
    }

    carregar(false);
    return () => { morto = true; clearTimeout(timer); if (pend) { memo.q = busca.value; memo.passo = 1; pend = false; } }; /* C2-05: sair da rota com o debounce pendente grava o que foi digitado (a volta mostra o campo e a lista filtrada) */
  },
};
