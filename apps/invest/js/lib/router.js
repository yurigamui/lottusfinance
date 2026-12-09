/* Lottus Invest: roteador por hash. Guarda de rota, normalização do token do convite e foco/título a cada tela. */
import { mount, spinner, focusH1 } from './ui.js?v=20261209b';
import { isInviteToken } from './fmt.js?v=20261209b';
import { setToken, clearToken } from './token.js?v=20261209b';

/* view: nome da view; pub: rota pública. Rotas das seções 1.2 a 1.8 ainda são "em breve". */
const ROUTES = {
  '#/convite': { view: 'convite', pub: true },
  '#/entrar': { view: 'emBreve', pub: true },
  '#/criar': { view: 'emBreve', pub: true },
  '#/recuperar': { view: 'emBreve', pub: true },
  '#/nova-senha': { view: 'emBreve', pub: true },
  '#/termos': { view: 'emBreve', pub: true },
  '#/privacidade': { view: 'emBreve', pub: true },
  '#/sem-acesso': { view: 'emBreve', pub: true }, /* a seção 1.7 decide se passa a exigir sessão */
  '#/conta': { view: 'emBreve', pub: false },
};
export const DEFAULT_ROUTE = '#/entrar';

/* hash do Auth (link do e-mail): #access_token=..., #error_code=..., #error=...; nunca é rota */
export function isAuthHash(raw) {
  if (!raw || raw.length < 2 || raw.startsWith('#/')) return false;
  const p = new URLSearchParams(raw.slice(1));
  return !!(p.get('access_token') || p.get('error_code') || p.get('error'));
}

const base = () => location.pathname + location.search;
const replaceHash = (hash) => history.replaceState(null, '', base() + hash);

export function createRouter({ root, api, views }) {
  let seq = 0;
  let cleanup = null;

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

  function currentHash() {
    const raw = (location.hash || '').split('?')[0];
    if (raw === '' || raw === '#' || raw === '#/') return DEFAULT_ROUTE;
    return raw.startsWith('#/') ? raw : null;
  }

  async function handle() {
    if (isAuthHash(location.hash)) { replaceHash(DEFAULT_ROUTE); } /* o hash do Auth é apagado da barra e nunca é rota */
    takeInviteToken();
    let hash = currentHash();
    if (hash === null) hash = DEFAULT_ROUTE;
    if (location.hash !== hash) replaceHash(hash); /* raiz e hash solto nunca deixam tela em branco */
    const my = ++seq;
    const r = ROUTES[hash];
    if (r && !r.pub) {
      const sess = await api.getSession();
      if (my !== seq) return;
      if (!sess) { replaceHash(DEFAULT_ROUTE); return handle(); } /* guarda de rota: privada sem sessão volta à entrada */
    }
    if (cleanup) { try { cleanup(); } catch (e) { /* limpeza best effort */ } cleanup = null; }
    const view = views[r ? r.view : 'naoEncontrada'];
    mount(root, spinner());
    const ctx = { root, route: hash, api, go };
    cleanup = view.render(ctx) || null;
    if (!view.ownFocus) focusH1(root);
  }

  function go(hash) { if (location.hash === hash) handle(); else location.hash = hash; }

  function start() {
    window.addEventListener('hashchange', handle);
    handle();
  }

  return { start, go };
}
