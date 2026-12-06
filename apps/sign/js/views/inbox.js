/* Seção 2.8: Inbox, "Documentos para assinar" (#/documentos/para-assinar). Carregada sob demanda pelo app (import()).
   Só LÊ (sign_env_inbox e sign_my_documents, em paralelo) e PEDE o link (sign_env_my_link / sign_my_link). Nada é gravado no navegador.
   Todo texto de terceiro (nome do documento, remetente, fundo, código) entra por DOM (h/setKids/textContent), nunca por HTML em texto.
   Nenhum CPF jamais (RN5). O token existe só na URL de assinar.html (RN7). */
import { h, setKids, icon, ICON, bannerIcon, pageHead, emptyState, loading, focusEl, focusH1 } from '../lib/ui.js?v=20261203d';
import { onForget } from '../lib/api.js?v=20261203d';
import { PASSO, FAIXAS, ROTULO_FAIXA, MSG_INBOX, MSG_LEITURA, lerLista, podeAssinar, urlAssinar, tipoAbrir, tipoLeitura, dataBR, dataHoraBR, isoDe, horaBR, subTexto } from '../lib/inbox.js?v=20261203d';

const ESPERA_NAV_MS = 10000; /* RN7.6: se a navegação não ocorrer, o botão volta */
let limparAtual = null;
onForget(() => { if (limparAtual) limparAtual(); }); /* D2.8-f: sessão encerrada ou saída zera a lista da memória */

export function render(ctx) {
  let morto = false; let ocupado = false; let navTimer = 0;
  const S = {
    sign: { fase: 'carregando', itens: [], tipo: '', lendo: false, seq: 0 },
    fundos: { fase: 'carregando', itens: [], tipo: '', lendo: false, seq: 0 },
    visiveis: { agora: PASSO, vez: PASSO, feito: PASSO },
    abrindo: '', res: null,
  };
  const botoes = new Map(); /* id do signatário -> botão "Assinar" (só em memória, para devolver o foco) */

  /* ---- peças fixas (criadas uma vez; o h1 nunca é recriado) ---- */
  const btnAtualizar = h('button', { class: 'btn secondary', id: 'ins-atualizar', type: 'button', disabled: true, onclick: () => atualizar() }, 'Atualizar');
  const head = pageHead('Documentos para assinar', subTexto(0), [btnAtualizar]);
  const sub = head.querySelector('.page-sub');
  sub.hidden = true;
  const status = h('p', { class: 'ins-status', role: 'status', 'aria-live': 'polite' });
  const avisos = h('div', { class: 'ins-avisos' });
  const resBox = h('div', { class: 'ins-res', id: 'ins-res' });
  const corpo = h('div', { class: 'ins-corpo' });
  setKids(ctx.view, h('div', { class: 'ins' }, head, status, avisos, resBox, corpo));
  if (ctx.focoH1) focusH1(ctx.view); /* o h1 do módulo substitui o provisório: o foco acompanha */

  const origemDe = (o) => (o === 'sign' ? S.sign : S.fundos);
  const todos = () => [].concat(S.sign.itens, S.fundos.itens);
  const algumLendo = () => S.sign.lendo || S.fundos.lendo;

  /* ---- leitura (RN1, RN9): as duas fontes partem juntas; cada uma falha sozinha ---- */
  function ler(origem) {
    const f = origemDe(origem); const meu = ++f.seq; f.lendo = true;
    const p = origem === 'sign' ? ctx.api.inboxSign() : ctx.api.inboxFundos();
    return p.then((d) => lerLista(d, origem)).then((itens) => {
      if (morto || meu !== f.seq) return null;
      f.itens = itens; f.fase = 'ok'; f.tipo = ''; f.lendo = false; return 'ok';
    }, (e) => {
      if (morto || meu !== f.seq) return null;
      f.lendo = false; f.itens = []; f.fase = 'erro';
      f.tipo = e && e.code === 'resposta_invalida' ? 'geral' : tipoLeitura(e, ctx.api.classify(e));
      return f.tipo;
    });
  }

  /* depois de uma ou das duas leituras: sessão e MFA saem da tela; senão redesenha. foco 'tentar': h1 (sucesso) ou mensagem (nova falha) */
  function fim(rs, foco) {
    if (morto) return;
    if (rs.includes('sessao')) { ctx.sessionEnded('sessao'); return; }
    if (rs.includes('mfa')) return; /* o roteador leva à etapa do código (api.onMfaRequired) e volta */
    pintar();
    if (foco !== 'tentar') return;
    const falha = rs.some((r) => r && r !== 'ok');
    const alvo = falha ? ctx.view.querySelector('.ins-corpo [role=alert], .ins-avisos button') : null;
    if (alvo) focusEl(alvo); else focusH1(ctx.view);
  }

  /* as duas fontes partem juntas (nenhuma em série); devolve true se alguma resposta valeu (não foi descartada) */
  function carregarTudo(foco) {
    const ps = [ler('sign'), ler('fundos')];
    if (S.sign.fase !== 'carregando' || S.fundos.fase !== 'carregando') pintar(); /* "ocupado" nos botões */
    return Promise.all(ps).then((rs) => {
      if (rs.every((r) => r === null)) return false;
      fim(rs.map((r) => r || ''), foco);
      return true;
    });
  }

  async function atualizar() {
    if (algumLendo() || ocupado || btnAtualizar.disabled) return;
    if (await carregarTudo('') && !morto) status.textContent = 'Atualizado às ' + horaBR(Date.now());
  }

  function tentarDeNovoTudo() { if (!algumLendo()) carregarTudo('tentar'); }

  function tentarFonte(origem) {
    const f = origemDe(origem);
    if (f.lendo || ocupado) return;
    const p = ler(origem);
    pintar();
    p.then((r) => { if (r !== null) fim([r], 'tentar'); });
  }

  /* ---- abrir para assinar (RN7, RN8) ---- */
  function limparRes() { S.res = null; setKids(resBox); }

  function mostrarRes(tipo, it) {
    const m = MSG_INBOX[tipo] || MSG_INBOX.geral;
    S.res = { tipo, id: it ? it.id : '' };
    const acoes = [];
    if (tipo === 'email') acoes.push(h('a', { class: 'btn sm', href: '#/conta/perfil' }, 'Ir para Conta'));
    acoes.push(h('button', { class: 'btn sm secondary', type: 'button', onclick: dispensar }, 'Dispensar'));
    const b = h('div', { class: 'banner danger', role: 'alert', tabindex: '-1' }, icon(bannerIcon('danger'), 'ico'), h('div', { class: 'grow' }, m.texto), acoes);
    setKids(resBox, b);
    focusEl(b);
  }

  function dispensar() {
    const id = S.res ? S.res.id : '';
    limparRes();
    const b = id ? botoes.get(id) : null;
    if (b && b.isConnected) focusEl(b); else focusH1(ctx.view);
  }

  function fimAbrir() { ocupado = false; S.abrindo = ''; clearTimeout(navTimer); }

  async function reler() {
    const rs = await Promise.all([ler('sign'), ler('fundos')]);
    if (morto || rs.every((r) => r === null)) return;
    fim(rs.map((r) => r || ''), '');
  }

  async function abrir(it) {
    if (ocupado || !podeAssinar(it)) return; /* uma ação por vez em toda a tela; clique duplo, Enter e Espaço repetidos são ignorados */
    ocupado = true; S.abrindo = it.id; limparRes(); pintar(); refoco(it.id);
    let url = '';
    try {
      const token = await (it.origem === 'sign' ? ctx.api.envMyLink(it.id) : ctx.api.fundoMyLink(it.id));
      if (morto) return;
      url = urlAssinar(it.origem, token); /* RN7.2: formato inválido não abre nada */
      if (!url) { fimAbrir(); pintar(); mostrarRes('geral', it); return; }
    } catch (e) {
      if (morto) return;
      const t = tipoAbrir(e, ctx.api.classify(e));
      fimAbrir();
      if (t === 'sessao') { ctx.sessionEnded('sessao'); return; }
      pintar();
      if (t === 'mfa') { refoco(it.id); return; } /* nunca reexecuta sozinha: depois do código a pessoa clica de novo */
      mostrarRes(t, it);
      if (MSG_INBOX[t] && MSG_INBOX[t].reler) await reler(); /* RN8: o estado pode ter mudado */
      return;
    }
    navTimer = setTimeout(() => { if (morto) return; fimAbrir(); pintar(); mostrarRes('geral', it); }, ESPERA_NAV_MS);
    location.assign(location.origin + url); /* D2.8-d: mesma aba; o token só existe nesta URL */
    url = '';
  }

  function refoco(id) { const b = botoes.get(id); if (b && b.isConnected) focusEl(b); }

  /* ---- desenho ---- */
  const tempo = (v, hora) => { const t = hora ? dataHoraBR(v) : dataBR(v); return t ? h('time', { datetime: isoDe(v) }, t) : null; };

  function linhaData(it) {
    if (it.faixa === 'feito') {
      const t = tempo(it.signed_at, true);
      return h('div', { class: 'ins-data' }, t ? ['Você assinou em ', t] : 'Você assinou');
    }
    const env = tempo(it.sent_at); const ven = tempo(it.expires_at);
    return h('div', { class: 'ins-data' }, env ? h('div', null, 'Enviado em ', env) : null, ven ? h('div', null, 'Vence em ', ven) : null);
  }

  function item(it) {
    const busy = S.abrindo === it.id;
    const sit = it.sit;
    const origem = it.quem ? h('span', { class: 'ins-origem', dir: 'auto' }, it.origem === 'sign' ? 'Enviado por ' : 'Fundo ', it.quem) : null;
    const cod = it.code ? h('span', { class: 'ins-cod', dir: 'auto' }, 'Código do documento (início): ', it.code) : null;
    let acao = null;
    if (podeAssinar(it)) {
      const b = h('button', {
        class: 'btn brand', type: 'button', 'aria-label': (busy ? 'Abrindo ' : 'Assinar ') + it.nome, 'aria-describedby': 'ins-ajuda',
        'aria-busy': busy ? 'true' : null, 'aria-disabled': ocupado ? 'true' : null,
        onclick: () => abrir(it),
      }, busy ? 'Abrindo…' : 'Assinar');
      botoes.set(it.id, b);
      acao = h('div', { class: 'ins-acao' }, b);
    }
    return h('li', { class: 'ins-item' },
      h('div', { class: 'ins-main' }, h('strong', { class: 'ins-nome', dir: 'auto' }, it.nome), origem, cod),
      h('div', { class: 'ins-sit' }, h('span', { class: sit.cls }, icon(ICON[sit.icon], 'ico'), sit.label), sit.expl ? h('p', { class: 'ins-expl' }, sit.expl) : null),
      linhaData(it), acao);
  }

  function faixa(k, itens) {
    const vis = Math.min(S.visiveis[k], itens.length);
    const resta = itens.length - vis;
    const idh = 'ins-h-' + k;
    const filhos = [h('h2', { class: 'ins-h', id: idh }, `${ROTULO_FAIXA[k]} (${itens.length})`)];
    if (k === 'agora') filhos.push(h('p', { class: 'help', id: 'ins-ajuda' }, 'Ao abrir, o link enviado por e-mail deixa de valer. Use sempre este botão.'));
    filhos.push(h('ul', { class: 'ins-lista card flush' }, itens.slice(0, vis).map(item)));
    if (resta > 0) filhos.push(h('div', { class: 'ins-mais' }, h('button', { class: 'btn secondary', type: 'button', onclick: () => mais(k) }, `Mostrar mais ${Math.min(PASSO, resta)}`)));
    return h('section', { class: 'ins-faixa' + (k === 'feito' ? ' feito' : ''), 'aria-labelledby': idh }, filhos);
  }

  function mais(k) {
    const antes = Math.min(S.visiveis[k], todos().filter((i) => i.faixa === k).length);
    S.visiveis[k] += PASSO;
    pintar();
    const ul = corpo.querySelectorAll('.ins-faixa')[FAIXAS.filter((f) => todos().some((i) => i.faixa === f)).indexOf(k)];
    const li = ul ? ul.querySelectorAll('.ins-item')[antes] : null;
    if (li) { const b = li.querySelector('button'); if (b) focusEl(b); else focusEl(li); }
    const total = todos().filter((i) => i.faixa === k).length;
    status.textContent = `Mostrando ${Math.min(S.visiveis[k], total)} de ${total}`;
  }

  const banner = (kind, texto, role, ...acoes) => h('div', { class: 'banner ' + kind, role: role || null, tabindex: role === 'alert' ? '-1' : null }, icon(bannerIcon(kind), 'ico'), h('div', { class: 'grow' }, texto), ...acoes);

  function pintar() {
    const sg = S.sign; const fd = S.fundos;
    const carregando = sg.fase === 'carregando' || fd.fase === 'carregando';
    const lendo = algumLendo();
    btnAtualizar.disabled = carregando;
    btnAtualizar.setAttribute('aria-disabled', lendo || ocupado ? 'true' : 'false');
    if (lendo && !carregando) btnAtualizar.setAttribute('aria-busy', 'true'); else btnAtualizar.removeAttribute('aria-busy');
    if (!lendo && !ocupado) btnAtualizar.removeAttribute('aria-disabled');
    const itens = todos();
    const nAgora = itens.filter((i) => i.faixa === 'agora').length;
    sub.hidden = carregando || (sg.fase === 'erro' && fd.fase === 'erro');
    sub.textContent = subTexto(nAgora);
    let ativo = '';
    for (const [id, b] of botoes) if (b === document.activeElement) ativo = id;
    botoes.clear();
    setKids(avisos);
    if (carregando) { setKids(corpo, loading('Carregando documentos para assinar')); return; }

    /* aviso por fonte que falhou (RN9), com "Tentar de novo" só dela */
    const ambos = sg.fase === 'erro' && fd.fase === 'erro';
    if (!ambos) {
      const av = [];
      for (const [o, f, txt] of [['sign', sg, MSG_LEITURA.sign], ['fundos', fd, MSG_LEITURA.fundos]]) {
        if (f.fase !== 'erro') continue;
        av.push(banner('warn', txt, 'status', h('button', { class: 'btn sm secondary', type: 'button', 'aria-disabled': f.lendo ? 'true' : null, onclick: () => tentarFonte(o) }, f.lendo ? 'Tentando…' : 'Tentar de novo')));
      }
      setKids(avisos, av);
    }
    if (ambos) {
      if (sg.tipo === 'email' && fd.tipo === 'email') { setKids(corpo, emptyState(MSG_LEITURA.email, null, h('a', { class: 'btn', href: '#/conta/perfil' }, 'Ir para Conta'))); return; }
      if (sg.tipo === 'negado' && fd.tipo === 'negado') { setKids(corpo, emptyState(MSG_LEITURA.negado, null, h('a', { class: 'btn', href: '#/documentos' }, 'Ir para Documentos'))); return; }
      const t = [sg.tipo, fd.tipo].find((x) => x === 'rede') || [sg.tipo, fd.tipo].find((x) => x === 'limite') || 'geral';
      setKids(corpo, banner('danger', MSG_LEITURA[t] || MSG_LEITURA.geral, 'alert', h('button', { class: 'btn sm secondary', type: 'button', 'aria-disabled': lendo ? 'true' : null, onclick: tentarDeNovoTudo }, 'Tentar de novo')));
      return;
    }
    if (!itens.length) {
      if (sg.fase === 'erro' || fd.fase === 'erro') { setKids(corpo); return; } /* o aviso da fonte com falha (com saída) já está na tela */
      setKids(corpo, emptyState('Nenhum documento para assinar', 'Aqui aparecem os documentos enviados para o e-mail da sua conta. Documentos cancelados ou com o prazo vencido não aparecem.', h('a', { class: 'btn', href: '#/documentos' }, 'Ir para Documentos')));
      return;
    }
    const secoes = [];
    for (const k of FAIXAS) { const l = itens.filter((i) => i.faixa === k); if (l.length) secoes.push(faixa(k, l)); } /* faixa vazia não é desenhada */
    setKids(corpo, secoes);
    if (ativo) refoco(ativo);
  }

  pintar();
  carregarTudo('').then(() => { /* primeira leitura: sem foco forçado (o roteador cuida do h1) */ });
  limparAtual = () => { S.sign.itens = []; S.fundos.itens = []; botoes.clear(); if (!morto) setKids(corpo); };
  return () => { morto = true; clearTimeout(navTimer); botoes.clear(); if (limparAtual) limparAtual = null; };
}
