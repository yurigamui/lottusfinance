/* Seção 2.1: Lista de documentos (#/documentos). Lê só sign_env_list; busca, filtro e "Mostrar mais" são locais (cliente).
   Todo texto vindo do envelope entra por DOM (h/setKids/textContent), nunca por HTML em texto. Campos fora da lista branca são descartados na leitura. */
import { h, setKids, icon, ICON, pageHead, emptyState, loading, statusTag, STATUS, safeHashHref, focusEl, focusH1 } from '../lib/ui.js?v=20261201c';
import { statusDe } from '../lib/status.js?v=20261201c';
import { fmtDataBR, fmtMilhar } from '../lib/fmt.js?v=20261201c';
import { cleanName } from './shell.js?v=20261201c';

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

const str = (v) => (typeof v === 'string' ? v : '');
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const dataOk = (v) => fmtDataBR(v) !== '—';

/* RN2: lista branca. Qualquer outro campo do payload (inclusive um cpf que viesse por engano) nunca é lido nem guardado. */
function ler(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const sg = Array.isArray(r.signers)
    ? r.signers.filter((s) => s && typeof s === 'object').map((s) => ({ name: cleanName(str(s.name)), email: cleanName(str(s.email)), status: str(s.status) }))
    : null;
  const env = { id: str(r.id), name: cleanName(str(r.name)), status: str(r.status), created_at: str(r.created_at), completed_at: str(r.completed_at), expires_at: str(r.expires_at), signers: sg };
  const hay = [norm(env.name)].concat((sg || []).map((s) => norm(s.name) + '\n' + norm(s.email))).join('\n');
  return { env, id: UUID.test(env.id) ? env.id : '', nome: env.name || 'Documento sem nome', hay, st: null };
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
  render(ctx) {
    const uid = ctx.session && ctx.session.user ? ctx.session.user.id : '';
    if (memo.uid !== uid) memo = { uid, q: '', status: '', passo: 1 }; /* outro usuário recomeça do zero */
    let morto = false; let seq = 0; let emVoo = false; let timer = null;
    const S = { fase: 'carregando', items: [], filtrados: [], mostrados: 0 };

    /* ---- peças fixas (criadas uma vez; o h1 nunca é recriado) ---- */
    const novo = h('a', { class: 'btn', href: '#/envio/novo' }, 'Novo envio');
    const head = pageHead('Documentos', SUB, [novo]);
    const sub = head.querySelector('.page-sub');
    const busca = h('input', { class: 'input', id: 'doc-busca', type: 'text', maxlength: '100', autocomplete: 'off', spellcheck: 'false', placeholder: 'Nome do documento ou do signatário', value: memo.q });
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
    const maisBtn = h('button', { class: 'btn secondary', type: 'button', onclick: () => mostrarMais() });
    mais.append(maisBtn);
    setKids(ctx.view, h('div', { class: 'doc' }, head, filtros, contador, corpo, lista, mais));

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
      const nome = (cls) => h('div', { class: cls, dir: 'auto', title: it.nome }, it.nome);
      const sig = h('div', { class: 'doc-sigs' }, h('div', { class: 'doc-sig1' }, r.l1), r.l2 ? h('div', { class: 'doc-sig2', dir: 'auto' }, r.l2) : null);
      const tr = h('tr', { class: 'doc-row' + (href ? ' link' : '') },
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
      const card = href ? h('a', { class: 'list-row dup doc-card', href }, main, side) : h('div', { class: 'list-row dup doc-card' }, main, side);
      return { tr, card, link };
    }

    function desenhar(de, ate) {
      const novas = [];
      const fr = document.createDocumentFragment(); const fc = document.createDocumentFragment();
      for (let i = de; i < ate; i++) { const l = linhas(S.filtrados[i]); novas.push(l); fr.append(l.tr); fc.append(l.card); }
      tbody.append(fr); cards.append(fc);
      S.mostrados = ate;
      return novas;
    }

    function mostrarMais() {
      if (S.fase !== 'ok' || S.mostrados >= S.filtrados.length) return;
      const de = S.mostrados;
      const novas = desenhar(de, Math.min(S.filtrados.length, de + PASSO));
      memo.passo = Math.ceil(S.mostrados / PASSO);
      rotular();
      const l = novas[0];
      const vis = (el) => el && el.getClientRects().length > 0;
      const alvo = [l.link, l.card.tagName === 'A' ? l.card : null].find(vis) || [l.tr, l.card].find(vis);
      if (alvo) focusEl(alvo); /* o foco vai para a primeira linha nova */
    }

    function rotular() {
      const f = S.filtrados.length;
      contador.textContent = S.fase !== 'ok' ? '' : f === 0 ? 'Nenhum documento encontrado' : `Mostrando ${fmtMilhar(S.mostrados)} de ${fmtMilhar(f)}`;
      const resta = f - S.mostrados;
      mais.hidden = !(S.fase === 'ok' && resta > 0);
      if (resta > 0) maisBtn.textContent = `Mostrar mais ${Math.min(PASSO, resta)}`;
    }

    /* ---- estados ---- */
    function pintarFase() {
      const f = S.fase;
      const total = S.items.length;
      sub.textContent = f === 'ok' ? `${fmtMilhar(total)} ${total === 1 ? 'documento' : 'documentos'}` : SUB;
      novo.hidden = f === 'vazio'; /* no vazio total o botão do estado vazio faz o papel */
      filtros.hidden = f === 'vazio' || f === 'semperm';
      busca.disabled = selStatus.disabled = f !== 'ok';
      setKids(lista); mais.hidden = true; contador.textContent = '';
      if (f === 'carregando') setKids(corpo, loading('Carregando documentos'));
      else if (f === 'vazio') setKids(corpo, emptyState('Você ainda não enviou documentos.', 'Envie um PDF, escolha quem assina e acompanhe tudo por aqui.', h('a', { class: 'btn', href: '#/envio/novo' }, 'Novo envio')));
      else if (f === 'semperm') setKids(corpo, emptyState(S.semperm, null, h('a', { class: 'btn', href: '#/conta/perfil' }, 'Ir para Conta')));
      else if (f === 'erro') {
        const retry = h('button', { class: 'btn secondary sm', type: 'button', onclick: () => carregar(true) }, 'Tentar de novo');
        S.alerta = h('div', { class: 'banner danger', role: 'alert', tabindex: '-1' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, S.erro), retry);
        setKids(corpo, S.alerta);
      } else aplicar(false);
    }

    /* busca + filtro (RN6): E entre os dois; a ordem é a do servidor (RN7) */
    function aplicar(reinicia) {
      if (reinicia) memo.passo = 1;
      const agora = Date.now();
      const cont = {};
      for (const it of S.items) { it.st = statusDe(it.env, agora); if (it.st) cont[it.st] = (cont[it.st] || 0) + 1; }
      for (const k of ORDEM) opts.get(k).textContent = `${STATUS[k].label} (${fmtMilhar(cont[k] || 0)})`;
      if (!ORDEM.includes(memo.status)) memo.status = '';
      selStatus.value = memo.status;
      const q = norm(memo.q);
      S.filtrados = S.items.filter((it) => (!memo.status || it.st === memo.status) && (!q || it.hay.includes(q)));
      if (!S.filtrados.length) {
        setKids(lista); S.mostrados = 0; rotular();
        setKids(corpo, emptyState('Nenhum documento encontrado', 'Tente outra busca ou outro status.', h('button', { class: 'btn', type: 'button', onclick: limpar }, 'Limpar filtros')));
        return;
      }
      setKids(corpo);
      montarLista();
      desenhar(0, Math.min(S.filtrados.length, Math.max(1, memo.passo) * PASSO));
      rotular();
    }

    function limpar() {
      memo.q = ''; memo.status = ''; memo.passo = 1;
      busca.value = '';
      aplicar(false);
      focusEl(busca);
    }

    busca.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { memo.q = busca.value; if (S.fase === 'ok') aplicar(true); }, 150);
    });
    selStatus.addEventListener('change', () => { memo.status = selStatus.value; if (S.fase === 'ok') aplicar(true); });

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

    function carregar(retry) {
      if (emVoo) return;
      emVoo = true;
      const meu = ++seq;
      S.fase = 'carregando'; pintarFase();
      ctx.api.envList().then((dados) => {
        emVoo = false;
        if (morto || meu !== seq) return;
        S.items = dados.map(ler);
        S.fase = S.items.length ? 'ok' : 'vazio';
        pintarFase();
        if (retry) focusH1(ctx.view);
      }, (e) => {
        emVoo = false;
        if (morto || meu !== seq) return;
        falhou(e, retry);
      });
    }

    carregar(false);
    return () => { morto = true; clearTimeout(timer); };
  },
};
