/* Lottus Invest: casca interna (seção 2.3). Sidenav, topbar com identidade e menu do avatar, conteúdo e rodapé.
   Persiste entre rotas privadas: montarCasca() só troca o conteúdo de .page quando a casca já está na tela. Tudo por DOM (textContent), nunca HTML em texto.
   O nome do investidor e o fundo entram só por nó de texto. Itens da sidenav só de rotas que existem (Painel, Evolução quando liberada, e Conta). */
import { h, setKids } from './ui.js?v=b11646b22e';
import { icone } from './icones.js?v=b11646b22e';
import { getPerfil } from './estado.js?v=b11646b22e';
import { evolucaoDisponivel, TXE } from './textos-evolucao.js?v=b11646b22e';
import { TXI } from './textos-informe.js?v=b11646b22e';
import { confirmarSaida } from './saida-ui.js?v=b11646b22e';

let C = null; /* { root, shell, nav, orgName, orgSub, avatar, avatarTxt, menu, menuHead, profile, right, sel, page, off, aberto, modal } */

/* primeira letra da primeira e da última palavra (no máximo 2; Array.from preserva acento). Nome vazio: '' (o avatar mostra o ícone) */
export function iniciais(nome) {
  const p = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '';
  const a = Array.from(p[0])[0] || '';
  const b = p.length > 1 ? (Array.from(p[p.length - 1])[0] || '') : '';
  return (a + b).toLocaleUpperCase('pt-BR');
}

export const cascaMontada = (root) => !!(C && C.root === root && C.shell.isConnected && root.contains(C.shell));

const navLink = (id, rotulo, href, ico) => h('a', { class: 'nav-btn', href, 'data-nav': id }, icone(ico), h('span', { class: 'nav-txt' }, rotulo));

function pintarPerfil() {
  const perfil = getPerfil();
  const nome = perfil ? perfil.name : '';
  const unico = perfil && perfil.funds.length === 1 ? perfil.funds[0] : '';
  C.orgName.textContent = nome;
  C.orgSub.textContent = unico;
  const ini = iniciais(nome);
  setKids(C.avatar, ini ? h('span', { 'aria-hidden': 'true' }, ini) : icone('usuario'));
  setKids(C.menuHead, nome ? h('p', { class: 'menu-name' }, nome) : null);
  C.menuHead.hidden = !nome;
}

function menu(abrir, voltarFoco) {
  if (!C) return;
  if (abrir === C.aberto) return;
  C.aberto = abrir;
  C.avatar.setAttribute('aria-expanded', abrir ? 'true' : 'false');
  C.menu.hidden = !abrir;
  if (abrir) { const it = C.menu.querySelector('a,button'); if (it) it.focus(); } else if (voltarFoco) C.avatar.focus();
}

function construir(ctx) {
  const root = ctx.root;
  const orgName = h('p', { class: 'org-name' }); const orgSub = h('p', { class: 'org-sub' });
  const avatar = h('button', { class: 'avatar', id: 'avatar', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'menu-perfil', 'aria-label': 'Menu da conta' });
  const menuHead = h('div', { class: 'menu-head' });
  const itemConta = h('a', { class: 'menu-item', href: '#/conta' }, 'Conta');
  const itemSair = h('button', { class: 'menu-item danger', type: 'button' }, icone('logout'), 'Sair');
  const menuEl = h('div', { class: 'menu', id: 'menu-perfil', hidden: true }, menuHead, itemConta, itemSair);
  const profile = h('div', { class: 'profile' }, avatar, menuEl);
  const right = h('div', { class: 'topbar-right' }, profile);
  const page = h('div', { class: 'page' });
  const nav = { painel: navLink('painel', 'Painel', '#/painel', 'painel'), ...(evolucaoDisponivel() ? { evolucao: navLink('evolucao', TXE.titulo, '#/evolucao', 'evolucao') } : {}), movimentacoes: navLink('movimentacoes', 'Extrato', '#/movimentacoes', 'movimentacoes'), informe: navLink('informe', TXI.nav, '#/informe', 'documentos'), conta: navLink('conta', 'Conta', '#/conta', 'usuario') };
  const shell = h('div', { class: 'shell iv-page' },
    h('aside', { class: 'sidenav' },
      /* a marca leva ao Painel com o mouse e o toque; fora da ordem do Tab (o item "Painel" já faz o mesmo) */
      h('a', { class: 'sidenav-mark', href: '#/painel', tabindex: '-1', 'aria-label': 'Lottus Invest, ir ao Painel' },
        h('picture', null, h('source', { media: '(prefers-color-scheme: dark)', srcset: 'img/mark-creme.png' }), h('img', { src: 'img/mark-rosa.png', alt: '', width: '40', height: '38' }))),
      h('nav', { class: 'sidenav-items', 'aria-label': 'Menu principal' }, ...Object.values(nav))),
    h('div', { class: 'frame' }, h('div', { class: 'surface' },
      h('header', { class: 'topbar' }, h('div', { class: 'org' }, orgName, orgSub), right),
      h('div', { class: 'content' }, page),
      h('footer', { class: 'shell-foot' }, h('span', null, 'Lottus Invest'), h('a', { class: 'iv-link', href: '#/termos' }, 'Termos e Privacidade')))));
  C = { root, shell, nav, orgName, orgSub, avatar, menu: menuEl, menuHead, profile, right, sel: null, page, off: [], aberto: false, modal: null };

  avatar.addEventListener('click', () => menu(!C.aberto, false));
  itemConta.addEventListener('click', () => menu(false, false)); /* mesma rota: o hash não muda e o menu ficaria aberto */
  itemSair.addEventListener('click', () => {
    menu(false, false);
    if (C.modal) C.modal.fechar();
    C.modal = confirmarSaida(ctx, avatar, { onCancelar: () => { if (C) C.modal = null; } });
  });
  /* Esc fecha e devolve o foco ao avatar; clique ou Tab para fora fecham sem mexer no foco */
  const onKey = (ev) => { if (ev.key === 'Escape' && C && C.aberto) { ev.preventDefault(); menu(false, true); } };
  const onClick = (ev) => { if (C && C.aberto && !C.profile.contains(ev.target)) menu(false, false); };
  const onFocus = (ev) => { if (C && C.aberto && !C.profile.contains(ev.target)) menu(false, false); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', onClick, true);
  document.addEventListener('focusin', onFocus);
  C.off = [() => document.removeEventListener('keydown', onKey), () => document.removeEventListener('click', onClick, true), () => document.removeEventListener('focusin', onFocus)];
  root.replaceChildren(shell);
}

/* Monta (ou reaproveita) a casca e devolve o .page vazio. ativo: 'painel' | 'evolucao' | 'conta'. */
export function montarCasca(ctx, ativo) {
  if (!cascaMontada(ctx.root)) { destruirCasca(); construir(ctx); } else { menu(false, false); limparSeletor(); }
  for (const [id, a] of Object.entries(C.nav)) { if (id === ativo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  pintarPerfil();
  C.page.replaceChildren();
  reservarSeletor(ativo);
  return C.page;
}

/* depois de um invest_me tardio (a primeira leitura falhou): atualiza nome, fundo e iniciais */
export function atualizarPerfil() { if (C) pintarPerfil(); }

/* Seletor de fundo (só em #/painel e só com mais de um fundo). Primeira opção: todos os fundos. onChange(id | null) */
export function seletorFundos({ funds, selecionado, onChange, todos, rotulo }) {
  if (!C) return null;
  limparSeletor();
  const sel = h('select', { class: 'input input-sel', id: 'sel-fundo', name: 'sel-fundo' },
    h('option', { value: '' }, todos), ...funds.map((f) => h('option', { value: f.id }, f.name)));
  sel.value = selecionado || '';
  sel.addEventListener('change', () => onChange(sel.value || null));
  C.sel = h('div', { class: 'fundo-sel' }, h('label', { for: 'sel-fundo' }, rotulo), sel);
  C.right.insertBefore(C.sel, C.profile);
  return sel;
}
/* Reserva o espaço do seletor antes dos dados chegarem (evita o salto de layout): só nas telas com seletor e com mais de um fundo.
   O seletor real (ou limparSeletor) troca o reservado; fica aria-hidden e fora do Tab. */
const COM_SELETOR = ['painel', 'evolucao', 'movimentacoes', 'informe'];
function reservarSeletor(ativo) {
  const perfil = getPerfil();
  if (!C || !COM_SELETOR.includes(ativo) || !perfil || !Array.isArray(perfil.funds) || perfil.funds.length < 2) return;
  C.sel = h('div', { class: 'fundo-sel fundo-sel-res', 'aria-hidden': 'true' });
  C.right.insertBefore(C.sel, C.profile);
}
export const temSeletor = () => !!(C && C.sel && !C.sel.classList.contains('fundo-sel-res'));
/* mantém o select igual ao conteúdo mostrado (ex.: depois do retry com todos os fundos) */
export function sincronizarSeletor(id) { const s = C && C.sel && C.sel.querySelector('select'); if (s) s.value = id || ''; }
export function limparSeletor() { if (C && C.sel) { C.sel.remove(); C.sel = null; } }

/* sair, 401 e rota fora da casca: remove os ouvintes do documento, fecha o menu e o modal de saída, esquece os nós */
export function destruirCasca() {
  if (!C) return;
  const c = C;
  if (c.modal) c.modal.fechar();
  c.off.forEach((f) => f());
  C = null;
}
