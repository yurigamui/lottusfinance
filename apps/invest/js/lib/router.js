/* Lottus Invest: roteador por hash. Guarda de rota real, retorno à origem (só em memória, lista branca), normalização do token do convite,
   tratamento do hash do Auth (simples e duplo), evento storage entre abas e foco/título a cada tela. */
import { mount, spinner, focusH1, h } from './ui.js?v=b11646b22e';
import { isInviteToken } from './fmt.js?v=b11646b22e';
import { setToken, clearToken } from './token.js?v=b11646b22e';
import { setAviso, avisoDoHash, limparAviso, temAviso } from './aviso.js?v=b11646b22e';
import { setTokens, limparTokens } from './recuperacao.js?v=b11646b22e';
import { AUTH_KEY } from './api.js?v=b11646b22e';
import { limparEstado, getPerfil, setPerfil, setSemAcesso, setTermos } from './estado.js?v=b11646b22e';
import { cascaMontada, destruirCasca } from './casca.js?v=b11646b22e';
import { limparTudo } from './saida.js?v=b11646b22e';
import { evolucaoDisponivel } from './textos-evolucao.js?v=b11646b22e';

/* view: nome da view; pub: rota pública; casca: rota dentro da casca interna (sidenav + topbar), com a guarda de me() (seção 2.3). */
const ROUTES = {
  '#/convite': { view: 'convite', pub: true },
  '#/entrar': { view: 'entrar', pub: true },
  '#/criar': { view: 'criar', pub: true },
  '#/vincular': { view: 'vincular', pub: false }, /* seção 1.4 */
  '#/painel': { view: 'painel', pub: false, casca: true }, /* seções 2.3 a 2.7 */
  '#/debenture': { view: 'debenture', pub: false, casca: true }, /* detalhe da debênture; só entra por #/debenture/<uuid> (rotaDe) */
  '#/evolucao': { view: 'evolucao', pub: false, casca: true }, /* Parte 3: só abre com o rótulo E-T01 aprovado (evolucaoDisponivel) */
  '#/movimentacoes': { view: 'movimentacoes', pub: false, casca: true }, /* extrato de aportes, resgates e juros */
  '#/informe': { view: 'informe', pub: false, casca: true }, /* informe anual por fundo e série */
  '#/recuperar': { view: 'recuperar', pub: true }, /* seção 1.5 */
  '#/nova-senha': { view: 'novaSenha', pub: true }, /* seção 1.5 */
  '#/termos': { view: 'termos', pub: true }, /* seção 1.8: informativa, ou aceite quando há versão pendente */
  '#/privacidade': { view: 'termos', pub: true }, /* seção 1.8 */
  '#/sem-acesso': { view: 'semAcesso', pub: true }, /* seção 1.7: pública na guarda; a tela olha a sessão (sem sessão = "precisa de convite") */
  '#/conta': { view: 'conta', pub: false, casca: true }, /* seção 1.6, dentro da casca desde a 2.3 */
};
const LEGAIS = ['#/termos', '#/privacidade'];
/* Rota com parâmetro: #/debenture/<series_id> (UUID minúsculo). O hash completo segue como rota; a tabela usa a chave '#/debenture'. Hash com outro formato não é rota (tela "não encontrada"). */
const DEBENTURE_RE = /^#\/debenture\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const rotaDe = (hash) => (DEBENTURE_RE.test(hash) ? ROUTES['#/debenture'] : hash === '#/debenture' ? undefined : ROUTES[hash]);
export const DEFAULT_ROUTE = '#/entrar';
export const AFTER_LOGIN = '#/vincular';

/* Retorno à origem: só rota interna privada conhecida (lista branca). URL externa, javascript:, data: e qualquer outra coisa viram null.
   #/vincular é o destino padrão, não "origem". */
export function safeReturn(raw) {
  if (typeof raw !== 'string' || raw.length > 120) return null;
  const hash = raw.split('?')[0];
  if (DEBENTURE_RE.test(hash)) return hash;
  if (!/^#\/[a-z0-9-]+$/.test(hash)) return null;
  const r = rotaDe(hash);
  return r && !r.pub && hash !== AFTER_LOGIN ? hash : null;
}

/* parâmetros do Auth (link do e-mail): access_token, refresh_token, error_code ou error */
const isAuthParams = (str) => {
  if (!str) return false;
  const p = new URLSearchParams(str);
  return !!(p.get('access_token') || p.get('refresh_token') || p.get('error_code') || p.get('error'));
};

/* hash do Auth sozinho (#access_token=...): nunca é rota */
export function isAuthHash(raw) {
  if (!raw || raw.length < 2 || raw.startsWith('#/')) return false;
  return isAuthParams(raw.slice(1));
}

const base = () => location.pathname + location.search;
const replaceHash = (hash) => history.replaceState(null, '', base() + hash);

export function createRouter({ root, api, views, cfg }) {
  let seq = 0;
  let cleanup = null;
  let returnTo = null; /* só em memória */
  let lastHash = null; let origem = null; /* rota de onde o usuário veio, só em memória; entre #/termos e #/privacidade a origem se mantém (Voltar da 1.8) */
  let hadSession = false; /* esta aba já viu uma sessão válida (para dizer "sua sessão terminou") */

  /* #/convite/<token>: lê o token, guarda na aba e troca a barra por #/convite ANTES de qualquer chamada de rede.
     Token fora do formato é descartado (a tela mostrará "Convite indisponível" sem chamar a RPC). */
  function takeInviteToken() {
    const m = /^#\/convite\/([^?#]*)/.exec(location.hash || '');
    if (!m) return;
    let tok = '';
    try { tok = decodeURIComponent(m[1]); } catch (e) { tok = ''; }
    if (isInviteToken(tok)) setToken(tok); else clearToken();
    replaceHash('#/convite');
  }

  /* Link do e-mail do Auth, em duas formas: "#access_token=...&type=signup" e "#/entrar#access_token=...&type=signup" (o emailRedirectTo já tem #/entrar).
     Lê type e erro, ANTES de apagar; o aviso fica em memória e aparece uma vez em #/entrar. O fragmento sai da barra e do histórico (replaceState).
     Os tokens só são guardados (em memória) quando type=recovery; nos demais hashes não são guardados, registrados nem usados, e nenhuma sessão nasce do hash (o usuário entra com e-mail e senha; detectSessionInUrl é false).
     Fragmento qualquer depois de uma rota (#/criar#x) também é apagado, sem aviso. */
  function takeAuthHash() {
    const raw = location.hash || '';
    let route = null; let frag = null;
    if (raw.startsWith('#/')) {
      const i = raw.indexOf('#', 1);
      if (i > 0) { route = raw.slice(0, i); frag = raw.slice(i + 1); }
    } else if (isAuthHash(raw)) { frag = raw.slice(1); }
    if (frag === null) return;
    if (!isAuthParams(frag)) { replaceHash(route || DEFAULT_ROUTE); return; } /* fragmento comum: só some da barra */
    const k = avisoDoHash('#' + frag);
    /* Seção 1.5: SÓ type=recovery leva os tokens adiante, em memória (nunca storage, URL ou log), a #/nova-senha. Sem os dois tokens, a tela mostra "Link inválido ou vencido". */
    if (k === 'recuperacao') {
      const p = new URLSearchParams(frag);
      limparTokens(); setTokens(p.get('access_token'), p.get('refresh_token'));
      replaceHash('#/nova-senha');
      return;
    }
    /* erro do Auth com a rota do link de recuperação (#/nova-senha#error=...): fica na rota, que mostra "Link inválido ou vencido" */
    if (k === 'link_vencido' && route === '#/nova-senha') { limparTokens(); replaceHash('#/nova-senha'); return; }
    setAviso(k);
    replaceHash(DEFAULT_ROUTE);
  }

  function currentHash() {
    const raw = (location.hash || '').split('?')[0];
    if (raw === '' || raw === '#' || raw === '#/') return DEFAULT_ROUTE;
    return raw.startsWith('#/') ? raw : null;
  }

  /* depois do login (e do código): a sessão é desta aba; segue ao vínculo trocando a entrada do histórico (Voltar não volta ao login) */
  function afterLogin() {
    hadSession = true; limparAviso();
    replaceHash(AFTER_LOGIN);
    handle();
  }

  /* sair: encerra a sessão só neste navegador. keepReturn guarda a rota pedida (sessão inválida, não saída do usuário). */
  async function sair(opts) {
    hadSession = false; limparEstado();
    if (opts && opts.keepReturn) returnTo = safeReturn(location.hash || '') || returnTo; /* sessão inválida: depois do login volta à rota em que estava */
    else returnTo = null;
    await api.signOutLocal(); /* primeiro o Auth (precisa da sessão guardada para revogá-la), depois a limpeza dos storages */
    if (opts && opts.limpar) limparTudo(); /* saída pedida na Conta: aceite, token do convite e storages do Invest (menos os contadores de reenvio) */
    lastHash = null; origem = null;
    destruirCasca(); /* ouvintes do documento, menu e modal de saída */
    if (opts && opts.aviso) setAviso(opts.aviso);
    replaceHash(DEFAULT_ROUTE);
    handle();
  }

  async function handle() {
    takeAuthHash();
    takeInviteToken();
    let hash = currentHash();
    if (hash === null) hash = DEFAULT_ROUTE;
    if (hash === '#/evolucao' && !evolucaoDisponivel()) hash = '#/painel'; /* rota ainda não liberada: cai no Painel */
    if (location.hash !== hash) replaceHash(hash); /* raiz e hash solto nunca deixam tela em branco */
    if (hash !== '#/nova-senha') limparTokens(); /* tokens do link de recuperação: só vivem enquanto a rota de nova senha está aberta */
    const my = ++seq;
    const r = rotaDe(hash);
    const privada = !!(r && !r.pub);
    const emCasca = !!(r && r.casca);
    const reuso = emCasca && cascaMontada(root); /* Painel <-> Conta: a casca (sidenav e topbar) fica; só o conteúdo troca */
    const pgBusy = reuso ? root.querySelector('.page') : null; if (pgBusy) pgBusy.setAttribute('aria-busy', 'true'); /* casca reaproveitada: o conteúdo antigo fica ocupado até a tela nova chegar */
    let acesso = 'nenhum';
    let tinha = false;
    /* guarda de rota: privada e a entrada olham a sessão; sem nada guardado não há requisição nenhuma */
    if ((privada || hash === DEFAULT_ROUTE) && api.temSessaoGuardada()) {
      tinha = true;
      if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
      if (!reuso) mount(root, h('div', { class: 'iv-check-session' }, spinner(), h('p', { class: 'iv-lead iv-center', role: 'status' }, 'Verificando sua sessão…')));
      acesso = await api.acesso();
      if (my !== seq) return;
    }
    if (acesso === 'ok') hadSession = true; else if (tinha || privada) limparEstado();
    if (hash === DEFAULT_ROUTE && acesso === 'ok') { limparAviso(); replaceHash(AFTER_LOGIN); return handle(); } /* sessão válida: direto ao vínculo */
    if (acesso === 'nenhum' && (tinha || (privada && hadSession)) && !temAviso()) { setAviso('sessao'); hadSession = false; } /* a sessão existia (guardada ou vista nesta aba) e acabou */
    if (privada && acesso !== 'ok') {
      returnTo = safeReturn(hash) || returnTo;
      replaceHash(DEFAULT_ROUTE);
      return handle();
    }
    /* Guarda da casca (seção 2.3, I-035): rota da casca só abre com invest_me ok e sem termos pendentes. Sem perfil verificado em memória, lê invest_me AQUI,
       antes de qualquer casca ou dado na tela (a barreira real é do servidor; isto é conforto). Falha de rede/5xx não bloqueia: a tela mostra o erro com "Tentar de novo". */
    let gate = null; let perfilErro = null;
    if (emCasca) {
      const p = getPerfil();
      if (!p || p.pendente) {
        const g = await api.me();
        if (my !== seq) return;
        if (g.kind === 'sessao') { setAviso('sessao'); return sair({ keepReturn: true }); }
        if (g.kind === 'forbidden') { setSemAcesso('padrao'); return replace('#/sem-acesso'); }
        if (g.kind === 'terms_pending') { setTermos([], hash); return replace('#/termos'); }
        if (g.kind === 'mfa_required') gate = 'mfa'; /* passo do código; no sucesso a rota é refeita */
        else if (g.kind === 'ok') {
          setPerfil(g.me);
          if (g.me.pending.length) { setTermos([], hash); return replace('#/termos'); } /* digitar #/painel não pula o aceite */
        } else perfilErro = g;
      }
    }
    if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
    const carregarView = views[gate === 'mfa' ? 'codigoPasso' : r ? r.view : 'naoEncontrada']; /* views carregam sob demanda (import dinâmico): menos requisições no caminho crítico */
    if (!emCasca || gate === 'mfa') destruirCasca();
    if (!(emCasca && gate !== 'mfa' && reuso && cascaMontada(root))) mount(root, spinner());
    let view = carregarView(); /* já carregada: devolve a tela na hora (mesma temporização de antes); senão, uma promessa do import dinâmico */
    if (view && typeof view.then === 'function') {
      try { view = await view; } catch (e) {
        if (my !== seq) return;
        mount(root, h('div', { class: 'iv-center' }, h('h1', { class: 'auth-title', tabindex: '-1' }, 'Não foi possível carregar a página'),
          h('p', { class: 'iv-lead', role: 'alert' }, 'Verifique sua conexão e tente de novo.'),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => handle() }, 'Tentar de novo')));
        focusH1(root); return;
      }
    }
    if (my !== seq) return; /* outra navegação começou enquanto a tela carregava */
    if (lastHash !== hash) { if (!(LEGAIS.includes(lastHash) && LEGAIS.includes(hash))) origem = lastHash; lastHash = hash; }
    const ctx = { root, route: hash, origem: () => origem, perfilErro, api, go, replace, cfg, mfa: acesso === 'mfa', afterLogin, sair, getReturn: () => returnTo, takeReturn: () => { const x = returnTo; returnTo = null; return x; } };
    if (pgBusy) pgBusy.removeAttribute('aria-busy');
    cleanup = view.render(ctx) || null;
    if (!view.ownFocus) focusH1(root);
  }

  /* troca a entrada atual do histórico (telas de passagem: Voltar não volta a elas) */
  function replace(hash) { replaceHash(hash); handle(); }

  function go(hash) { if (location.hash === hash) handle(); else location.hash = hash; }

  /* outra aba entrou ou saiu (o Auth guarda a sessão em localStorage): reflete aqui sem recarregar */
  function onStorage(e) {
    if (e.key !== null && e.key !== AUTH_KEY) return;
    const removed = e.key === null || e.newValue === null;
    const hash = currentHash();
    const r = rotaDe(hash);
    if (removed) {
      if (!hadSession) return;
      hadSession = false; limparEstado();
      if (r && !r.pub) { setAviso('sessao'); replaceHash(DEFAULT_ROUTE); handle(); } /* esta aba estava na área logada */
      return;
    }
    if (hash === DEFAULT_ROUTE) handle(); /* outra aba entrou: a entrada vê a sessão e segue ao vínculo */
  }

  function start() {
    window.addEventListener('hashchange', handle);
    window.addEventListener('storage', onStorage);
    /* página restaurada do cache de ida e volta: confere a sessão de novo */
    window.addEventListener('pageshow', (e) => { if (e.persisted) handle(); });
    handle();
  }

  return { start, go };
}
