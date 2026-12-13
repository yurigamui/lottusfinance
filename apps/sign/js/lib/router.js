/* Lottus Sign: roteador por hash. Guarda de rota, retorno à origem (lista branca) e foco/título a cada rota. */
import { mount, spinner, loading, focusH1, setTitle, safeStore, confirm } from './ui.js?v=20261211a';
import { ensureShell, releaseShell, dropShell } from '../views/shell.js?v=20261211a';
import { classify } from './api.js?v=20261211a';

export const WHITELIST = ['#/documentos', '#/documentos/para-assinar', '#/envio/novo', '#/envio/novo/1', '#/envio/novo/2', '#/envio/novo/3', '#/plano', '#/conta/perfil', '#/conta/verificacao', '#/conta/seguranca'];
export const DE_KEY = 'lottus.sign.de';
export const DEFAULT_AFTER = '#/documentos';
export const ONBOARDING = '#/onboarding/1';
/* 1.3: #/onboarding e #/onboarding/x (passo inexistente) caem na view, que corrige o hash por replace */
const ONB_RE = /^#\/onboarding(\/.*)?$/;
/* 2.1/2.2: rota dinâmica do Detalhe do documento (#/documentos/<uuid>). Fora da WHITELIST (exata); o de= a aceita por este formato (2.2, RN13), guardado em minúsculas */
const DOC_RE = /^#\/documentos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOC_ROUTE = { view: 'documentoDetalhe' };

/* view: nome da view; pub: rota pública; gate: false = não redireciona ao onboarding pendente */
const ROUTES = {
  '#/entrar': { view: 'entrar', pub: true, tab: 'entrar' },
  '#/criar': { view: 'entrar', pub: true, tab: 'criar' },
  '#/recuperar': { view: 'recuperar', pub: true },
  '#/nova-senha': { view: 'novasenha', pub: true },
  '#/onboarding/1': { view: 'onboarding', gate: false },
  '#/onboarding/2': { view: 'onboarding', gate: false },
  '#/onboarding/3': { view: 'onboarding', gate: false },
  '#/documentos': { view: 'documentos' },
  '#/documentos/para-assinar': { view: 'paraAssinar' },
  '#/envio/novo': { view: 'envio' },
  '#/envio/novo/1': { view: 'envio' },
  '#/envio/novo/2': { view: 'envio' },
  '#/envio/novo/3': { view: 'envio' },
  '#/plano': { view: 'plano' },
  '#/conta/perfil': { view: 'perfil', gate: false },
  '#/conta/verificacao': { view: 'verificacao', gate: false },
  '#/conta/seguranca': { view: 'seguranca', gate: false },
};

/* hash do Auth (link do e-mail): #access_token=..., #error_code=..., #error=...; nunca é rota (R-6) */
export function isAuthHash(raw) {
  if (!raw || raw.length < 2 || raw.startsWith('#/')) return false;
  const p = new URLSearchParams(raw.slice(1));
  return !!(p.get('access_token') || p.get('error_code') || p.get('error'));
}

/* R-7: só rota da lista branca ou o Detalhe (#/documentos/<uuid>, normalizado em minúsculas); qualquer outro valor leva a #/documentos */
export function safeDe(v) { return WHITELIST.includes(v) ? v : typeof v === 'string' && DOC_RE.test(v) ? v.toLowerCase() : DEFAULT_AFTER; }

const routeOf = (h) => ROUTES[h] || (DOC_RE.test(h) ? DOC_ROUTE : undefined);

export function createRouter({ root, api, views, cfg }) {
  const session = safeStore('sessionStorage');
  /* 2.2 (RN13): o destino do retorno pós-login é só o marcador de rota (lista branca ou Detalhe em minúsculas), nunca dado do envelope */
  const guardarDe = (h) => { if (h && (WHITELIST.includes(h) || DOC_RE.test(h))) session.set(DE_KEY, h.toLowerCase()); };
  let seq = 0;
  let cleanup = null;
  let current = null; // { view, key }
  let flash = null;
  let held = false; // B-1: enquanto o hash do Auth é processado, o roteador espera
  let guard = null; // { dirty(): boolean, keep(): void } da tela com alterações não salvas (1.4)
  let confirming = false;
  let reverting = false; // V-02: o hashchange causado por desfazer a navegação é ignorado
  let entrada = false; // 1.3: o próximo ctx leva entrada=true quando o router manda ao onboarding (login, gate, link do e-mail)
  let ending = false; // 2.1 (RN12): sessionEnded é idempotente; shell e view podem pedir ao mesmo tempo e só o primeiro pedido vale
  let sgN = 0; // número da visita, gravado em history.state para saber se o usuário foi para trás ou para frente
  const navIdx = () => (window.navigation && window.navigation.currentEntry ? window.navigation.currentEntry.index : -1); // Navigation API quando existe
  const stamp = () => { if (!current) return; current.sg = ++sgN; current.idx = navIdx(); try { history.replaceState({ sg: current.sg }, '', location.href); } catch (e) { /* sem history.state */ } };

  /* B-1: hash que não começa com #/ (ex.: o do Auth) nunca é rota; devolve null */
  function currentHash() {
    const raw = (location.hash || '').split('?')[0];
    if (raw === '' || raw === '#' || raw === '#/') return '#/entrar';
    return raw.startsWith('#/') ? raw : null;
  }

  function go(hash, replace) {
    if (currentHash() === hash && (location.hash || '') === hash) { handle(); return; }
    if (replace) location.replace(location.pathname + location.search + hash);
    else location.hash = hash;
  }

  const toOnboarding = () => { entrada = true; go(ONBOARDING, true); };
  const dirty = () => !!(guard && guard.dirty());
  const setGuard = (g) => { guard = g || null; };

  /* "Descartar alterações?": true se não há alteração ou se o usuário escolheu descartar */
  async function canLeave() {
    if (!dirty()) return true;
    if (confirming) return false;
    confirming = true;
    const ok = await confirm('Descartar alterações?', 'As alterações não salvas serão perdidas.', 'Descartar', true, 'Continuar editando');
    confirming = false;
    if (ok) guard = null;
    return ok;
  }

  /* tira da tela tudo que é da área logada (A10-MA/MB): view, shell e dados do usuário anterior */
  function reset() {
    if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
    guard = null;
    dropShell();
    current = null;
    mount(root, spinner());
  }

  /* M-1: a sessão terminou durante o uso (outra aba, token vencido, 401). Guarda o destino e o rascunho (só em memória) e volta à entrada. */
  /* kind 'sessao' (telas sem rascunho, como a lista): "Sua sessão terminou. Entre de novo para continuar."; 'sessaoEnvio' (assistente de envio com dados);
     sem argumento vale view.sessaoKind da tela atual e, sem ela, 'sessaoDados' (telas com rascunho: perfil e onboarding). Idempotente. */
  async function sessionEnded(kind) {
    if (ending) return;
    ending = true;
    const h = currentHash();
    guardarDe(h);
    if (dirty() && guard.keep) { try { guard.keep(); } catch (e) { /* sem rascunho */ } }
    const k = kind || (current && current.view && current.view.sessaoKind) || 'sessaoDados';
    flash = k === 'sessao' || k === 'sessaoEnvio' ? k : 'sessaoDados';
    reset();
    await api.dropSession();
    go('#/entrar', true);
  }

  async function afterLogin() {
    const me = await api.me();
    if (!me.onboarding_done) { toOnboarding(); return; }
    const de = session.get(DE_KEY);
    session.del(DE_KEY);
    go(safeDe(de), true);
  }

  async function handle() {
    if (reverting) { reverting = false; if (current && currentHash() === current.key) return; } /* o hashchange do desfazer só é engolido se a URL já voltou para a tela atual (V-09) */
    const hash = currentHash();
    if (held) return;
    if (hash === null) { if (!isAuthHash(location.hash)) go('#/entrar', true); return; } /* A10-B2: hash solto nunca deixa tela em branco */
    /* 1.4: tela com alterações não salvas. Desfaz a navegação (replaceState não dispara hashchange) e pergunta. */
    if (guard && current && hash !== current.key && dirty()) {
      /* V-02/V-09: desfaz a navegação andando o histórico (foi para trás -> forward; empurrou ou foi para frente -> back).
         Com o modal já aberto (Voltar duplo) só desfaz de novo; no fim a URL é conferida e corrigida se ainda estiver errada. */
      const idx = navIdx();
      const stt = history.state;
      const voltou = idx >= 0 && current.idx >= 0 ? idx < current.idx : !!(stt && typeof stt.sg === 'number' && stt.sg < current.sg);
      reverting = true;
      setTimeout(() => { if (voltou) history.forward(); else history.back(); }, 0); /* fora do evento de hashchange, para o navegador aceitar */
      setTimeout(() => { reverting = false; }, 600);
      if (confirming) return;
      const target = hash;
      const ficou = !(await canLeave());
      if (ficou) setTimeout(() => { if (current && currentHash() !== current.key) history.replaceState(history.state, '', location.pathname + location.search + current.key); }, 700);
      else go(target, true);
      return;
    }
    const my = ++seq;
    const r = routeOf(hash) || (ONB_RE.test(hash) ? ROUTES[ONBOARDING] : undefined);
    const stale = () => my !== seq;
    const sess = await api.getSession();
    if (stale()) return;
    if (sess) { ending = false; api.idemAlheia(sess.user ? sess.user.id : ''); } /* sessão viva de novo: um próximo fim de sessão volta a valer; chave de envio de outra conta é apagada (C2b-1) */

    if (r && r.pub && sess && (hash === '#/entrar' || hash === '#/criar') && flash !== 'mfa') {
      try { await afterLogin(); return; } catch (e) { if (stale()) return; if (classify(e) === 'mfa') flash = 'mfa'; /* 1.6: sessão aal1 com MFA ativo: a tela abre na etapa do código */ }
    }
    /* 1.6 (D5): sessão aal1 de quem tem MFA ativo nunca monta a área logada: volta para a etapa do código */
    if (r && !r.pub && sess) {
      const lv = await api.mfaLevel();
      if (stale()) return;
      if (!lv.error && lv.next === 'aal2' && lv.current !== 'aal2') { reset(); flash = 'mfa'; guardarDe(hash); go('#/entrar', true); return; }
    }
    if (r && !r.pub && !sess) {
      guardarDe(hash);
      flash = current === null && (DOC_RE.test(hash) || hash === '#/documentos/para-assinar') ? 'entrarDoc' : 'sessao'; /* 2.2 (RN14): quem chega pelo link do e-mail sem sessão não "perdeu a sessão" */
      go('#/entrar', true);
      return;
    }
    if (r && !r.pub && sess && r.gate !== false) {
      try {
        const me = await api.me();
        if (stale()) return;
        if (!me.onboarding_done) { toOnboarding(); return; }
      } catch (e) {
        if (stale()) return;
        if (e.code === 'email_not_confirmed') { await api.signOut(); flash = 'sessao'; go('#/entrar', true); return; }
        if (classify(e) === 'sessao') { await sessionEnded('sessao'); return; } /* 2.1 (A10-B3): sessão morta encerra antes de montar o shell */
      }
    }

    const name = r ? r.view : (sess ? 'naoencontradaApp' : 'naoencontrada');
    const view = views[name];
    const uid = sess && sess.user ? sess.user.id : '';
    if (current && current.uid && current.uid !== uid) guard = null; /* outro usuário: a tela anterior não segura a navegação */
    const ctx = { root, route: hash, tab: r && r.tab, hasSession: !!sess, session: sess, flash: null, api, cfg, go, setFlash, afterLogin, safeDe, setGuard, canLeave, sessionEnded, entrada, first: current === null };
    entrada = false;
    if (name === 'entrar') { ctx.flash = flash; flash = null; }
    if (view.shell) {
      /* rota privada: o shell permanece; só #view troca */
      if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
      const first = current === null;
      ctx.view = ensureShell(ctx, { minimal: view.minimal, ownMe: view.ownMeError });
      mount(ctx.view, loading());
      setTitle(typeof view.title === 'function' ? view.title(ctx) : view.title);
      guard = null;
      cleanup = view.render(ctx) || null;
      current = { view, key: hash, uid };
      stamp();
      if (!first) focusH1(ctx.view); /* no 1º carregamento o foco fica livre: o Tab começa em "Ir para o conteúdo" */
      return;
    }
    releaseShell();
    if (current && current.view === view && view.update) {
      current.key = hash;
      view.update(ctx);
      stamp(); /* AL-09: o onboarding troca de passo por update; cada visita leva o carimbo do histórico, como no caminho do render */
      return;
    }
    if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
    mount(root, spinner());
    setTitle(typeof view.title === 'function' ? view.title(ctx) : view.title);
    guard = null;
    cleanup = view.render(ctx) || null;
    current = { view, key: hash, uid };
    stamp();
    if (!view.ownFocus) focusH1(root);
  }

  function setFlash(kind) { flash = kind; }

  /* B-1: o app segura o roteador enquanto trata o hash do Auth e libera depois */
  function hold() { held = true; }
  function release() { held = false; handle(); }

  function start() {
    /* 1.6: qualquer RPC que volte aal2_required (MFA ligado em outro aparelho) leva à etapa do código */
    api.onMfaRequired(() => {
      const r = routeOf(currentHash());
      if (r && !r.pub) { guardarDe(currentHash()); flash = 'mfa'; reset(); go('#/entrar', true); } /* em rota pública a própria tela já trata (sem deixar o aviso pendente para a próxima visita) */
    });
    window.addEventListener('hashchange', handle);
    /* AC15 e M-1: saída vinda de outra aba (o Supabase guarda a sessão em localStorage) */
    window.addEventListener('storage', (e) => {
      if (!(e.key && /^sb-.*-auth-token$/.test(e.key) && e.newValue === null)) return;
      const r = routeOf(currentHash());
      if (r && !r.pub) sessionEnded(); else go('#/entrar', true);
    });
    api.onSignedOut((voluntary) => {
      const r = routeOf(currentHash());
      if (r && r.pub) return;
      if (voluntary) go('#/entrar', true); else sessionEnded();
    });
    /* 1.4: formulário sujo + fechar ou recarregar a aba: pergunta do navegador */
    window.addEventListener('beforeunload', (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });
    /* A10-MB: página restaurada do cache de ida e volta (bfcache). Não mostra dado da área logada sem conferir a sessão. */
    window.addEventListener('pageshow', async (e) => {
      if (!e.persisted) return;
      const r = routeOf(currentHash());
      if (!r || r.pub) return;
      root.hidden = true;
      try {
        const sess = await api.getSession();
        const uid = sess && sess.user ? sess.user.id : '';
        if (!sess) { flash = 'sessao'; reset(); go('#/entrar', true); } else if (current && current.uid !== uid) { reset(); handle(); } else handle();
      } finally { root.hidden = false; }
    });
    handle();
  }

  return { start, go, setFlash, afterLogin, hold, release, reset, markEntry: () => { entrada = true; } };
}
