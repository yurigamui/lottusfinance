/* Seção 1.8: Termos de uso e Política de Privacidade. Rotas #/termos e #/privacidade (públicas na guarda; a tela olha a sessão).
   Modo informativo: título, versão (só se publicada) e o acesso ao texto jurídico, que vive FORA do código (config.termsUrl e privacyUrl, https).
   Modo aceite (só em #/termos): há versão pendente e sessão válida; lista o que falta, pede o aceite e grava por invest_accept_terms,
   enviando SÓ os kinds pendentes e a versão que o servidor informou (aceite parcial; config.js não é fonte de versão do aceite).
   mfa_required (sessão aal1 com fator verificado) leva ao passo do código e repete a chamada; terms_pending no aceite recarrega os pendentes.
   Nenhum texto jurídico é escrito aqui. Dado do servidor entra só por nó de texto. Nada é registrado em console; nada novo vai a storage ou URL. */
import { h, mount, setTitle, focusH1, pagina, cartaoI, spinner, link } from '../lib/ui.js?v=24e1922c7f';
import { getTermos, setTermos, limparTermos, limparEstado, setSemAcesso, perfilSemPendencia } from '../lib/estado.js?v=24e1922c7f';
import { limparAceite } from '../lib/aceite.js?v=24e1922c7f';
import { setAviso } from '../lib/aviso.js?v=24e1922c7f';
import { alertBox, busy } from '../lib/campos.js?v=24e1922c7f';
import { abrirModal } from '../lib/modal.js?v=24e1922c7f';
import { safeReturn } from '../lib/router.js?v=24e1922c7f';
import { mostrarCodigo } from './codigo.js?v=24e1922c7f';

const T = {
  titulo: 'Termos e Privacidade',
  carregando: 'Verificando seus termos…',
  naoPublicado: 'Este texto ainda não foi publicado. Ele ficará disponível aqui antes do lançamento.',
  ler: 'Ler o texto completo',
  lerAba: 'Ler o texto completo (abre em nova aba)',
  intro: 'Para continuar, leia os textos abaixo e confirme o aceite.',
  semVersao: 'Não foi possível registrar o aceite agora. Tente novamente mais tarde.', /* só se o servidor informar versão inválida: falha real, nunca por config.js */
  entrarMfa: 'Concluir a verificação',
  indisponivel: 'O texto ainda não está disponível. Tente novamente mais tarde.',
  mudou: 'A versão dos textos mudou. Releia e aceite de novo.',
  rede: 'Não foi possível concluir agora. Verifique sua conexão.',
  servidor: 'O serviço está com problema agora. Tente de novo em instantes.',
  sairTitulo: 'Sair da conta?',
  sairTexto: 'Você precisará entrar de novo para ver seus investimentos.',
};
const DOCS = {
  terms: { titulo: 'Termos de uso', rota: '#/termos', caminho: '/termos', url: 'termsUrl', versao: 'termsVersion' },
  privacy: { titulo: 'Política de Privacidade', rota: '#/privacidade', caminho: '/privacidade', url: 'privacyUrl', versao: 'privacyVersion' },
};
const PAINEL = '#/painel';
/* rotas para onde "Voltar" pode levar (lista branca); qualquer outra origem vira #/entrar */
const ORIGENS = ['#/entrar', '#/criar', '#/convite', '#/recuperar', '#/sem-acesso', '#/conta', '#/painel'];

/* texto vindo de config ou do servidor, nunca com o placeholder, curto, sem espaços nas pontas */
const visivel = (v) => (typeof v === 'string' && v.trim() && !/preencher/i.test(v) ? v.trim().slice(0, 40) : '');
/* link externo: só https com host, sem usuário e senha; relativo, javascript:, data: e http: viram '' */
export function urlHttps(u) {
  if (typeof u !== 'string' || /preencher/i.test(u) || u.length > 2048) return '';
  const t = u.trim();
  if (!/^https:\/\/[^/\s]/i.test(t)) return ''; /* rejeita https:///x e vazio depois do esquema */
  try {
    const x = new URL(t);
    /* domínio com ponto (localhost, nome sem ponto e IP numérico não valem) */
    const hostOk = /^(?!\d+(\.\d+)+$)[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(x.hostname);
    return x.protocol === 'https:' && hostOk && !x.username && !x.password ? x.href : '';
  } catch (e) { return ''; }
}
/* Texto jurídico próprio do Invest: só o caminho exato da página estática (/termos, /privacidade), mesma origem. Qualquer outro relativo continua rejeitado. */
const urlDe = (cfg, kind) => {
  if (!DOCS[kind]) return '';
  const u = cfg && cfg[DOCS[kind].url];
  if (typeof u === 'string' && u.trim() === DOCS[kind].caminho) return DOCS[kind].caminho;
  return urlHttps(u);
};
const botaoLer = (url, cls) => h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': T.lerAba }, T.ler);

export const termos = {
  ownFocus: true,
  render(ctx) {
    let dead = false; let modal = null; let ocupado = false; let enviando = false; let voo = false; let codigo = null;
    const cfg = ctx.cfg || {};
    const kindAqui = ctx.route === '#/privacidade' ? 'privacy' : 'terms';

    const show = (card, titulo) => {
      if (dead) return;
      setTitle(titulo || T.titulo);
      mount(ctx.root, pagina(card));
      focusH1(ctx.root);
    };
    const erroBox = (servidor, retry) => h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, servidor ? T.servidor : T.rede),
      retry ? h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo') : null));

    /* "Voltar": com aceite pendente na aba, de #/privacidade volta ao aceite; senão à rota de origem da lista branca; senão #/entrar */
    function voltarHref() {
      const st = getTermos();
      if (kindAqui === 'privacy' && st && st.pendentes.length) return '#/termos';
      const o = ctx.origem ? ctx.origem() : null;
      return ORIGENS.includes(o) ? o : '#/entrar';
    }

    /* ---------- modo informativo ---------- */
    function informativo(aviso, mfa) {
      const d = DOCS[kindAqui]; const outra = DOCS[kindAqui === 'terms' ? 'privacy' : 'terms'];
      const url = urlDe(cfg, kindAqui); const ver = visivel(cfg[d.versao]);
      show(cartaoI('documentos', d.titulo,
        aviso || null,
        ver ? h('p', { class: 'iv-lead' }, 'Versão ' + ver) : null,
        url ? null : h('p', { class: 'iv-lead', role: 'status' }, T.naoPublicado),
        h('div', { class: 'iv-actions' },
          url ? botaoLer(url, 'btn lg block') : null,
          mfa ? link('btn lg block', '#/entrar', T.entrarMfa) : null,
          link('btn secondary lg block', outra.rota, 'Ver ' + (kindAqui === 'terms' ? 'Política de Privacidade' : 'Termos de uso'))),
        h('div', { class: 'iv-links' }, link('iv-link', voltarHref(), 'Voltar'))), d.titulo); /* título da aba por documento */
    }

    /* ---------- modo aceite ---------- */
    function aceite(mensagem, autoEnviar) {
      const st = getTermos();
      const pend = st.pendentes;
      /* versões enviadas: a última de cada kind PENDENTE, como o servidor informou; o kind que não está pendente não é enviado */
      const ultima = (k) => { const x = pend.filter((p) => p.kind === k).pop(); return x ? visivel(x.version) && x.version.trim() : ''; };
      const vT = ultima('terms'); const vP = ultima('privacy');
      const todosLegiveis = pend.every((p) => !!urlDe(cfg, p.kind));
      const versoesOk = pend.length > 0 && pend.every((p) => DOCS[p.kind] && typeof p.version === 'string' && p.version.trim() !== '');
      const podeEnviar = todosLegiveis && versoesOk;

      const lista = h('ul', { class: 'iv-docs' }, ...pend.map((p) => {
        const d = DOCS[p.kind]; const url = urlDe(cfg, p.kind);
        return h('li', null,
          h('strong', null, d ? d.titulo : visivel(p.kind) || 'Documento'),
          h('span', { class: 'iv-lead' }, 'Versão ' + (visivel(p.version) || '—')),
          url ? botaoLer(url, 'iv-link') : h('span', { class: 'iv-lead' }, 'Texto ainda não disponível.'));
      }));

      const cb = h('input', { type: 'checkbox', id: 'aceite', name: 'aceite', disabled: !podeEnviar });
      const nomes = []; const vers = [];
      if (vT) { nomes.push('os Termos de uso'); vers.push(vT); }
      if (vP) { nomes.push('a Política de Privacidade'); vers.push(vP); }
      const caixa = h('div', { class: 'iv-check' }, cb, h('label', { for: 'aceite' }, `Li e aceito ${nomes.join(' e ') || 'os textos acima'} (${vers.length > 1 ? 'versões' : 'versão'} ${vers.join(' e ') || '—'}).`));
      const msgs = h('div', { class: 'iv-msg', role: 'alert' });
      const flash = h('div', { class: 'iv-msg', role: 'status' });
      if (mensagem === 'mudou') flash.append(alertBox('warn', h('span', null, T.mudou)));
      const btn = h('button', { class: 'btn lg block', type: 'button', disabled: true }, 'Aceitar e continuar');
      const bSair = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Sair');
      const sync = () => { btn.disabled = !(cb.checked && podeEnviar); };
      cb.addEventListener('change', sync);

      const erro = (servidor, retry) => { msgs.replaceChildren(alertBox('err', h('span', null, servidor ? T.servidor : T.rede), h('button', { class: 'btn secondary', type: 'button', onclick: retry }, 'Tentar de novo'))); };

      async function enviar() {
        if (enviando || dead) return;
        enviando = true; msgs.replaceChildren(); flash.replaceChildren(); busy(btn, true, 'Aceitando…');
        const r = await ctx.api.acceptTerms({ terms: vT || undefined, privacy: vP || undefined });
        enviando = false; busy(btn, false, 'Aceitar e continuar');
        if (dead) return;
        if (r.kind === 'ok') {
          const destino = safeReturn(st.destino) || PAINEL;
          limparAceite();
          if (r.pending.length) { setTermos(r.pending, destino); aceite('mudou'); return; } /* o servidor ainda tem versão pendente (nova publicação): sem outra chamada */
          perfilSemPendencia();
          limparTermos();
          ctx.replace(destino);
          return;
        }
        if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
        if (r.kind === 'forbidden') { setSemAcesso('padrao', ''); ctx.replace('#/sem-acesso'); return; }
        if (r.kind === 'mfa_required') { pedirCodigo(() => aceite('', true)); return; } /* depois do aal2 repete o aceite já marcado */
        if (r.kind === 'version_unavailable' || r.kind === 'terms_pending') { recarregar(true); return; }
        erro(r.servidor, enviar);
      }
      btn.addEventListener('click', enviar);
      bSair.addEventListener('click', () => {
        if (ocupado || modal || enviando) return;
        modal = abrirModal({
          host: ctx.root, gatilho: bSair, titulo: T.sairTitulo, texto: T.sairTexto, rotuloOk: 'Sair',
          onCancelar: () => { modal = null; },
          onOk: async () => { if (ocupado) return; ocupado = true; modal.ocupado(true, 'Saindo…'); await ctx.sair({ limpar: true }); },
        });
      });

      show(cartaoI('documentos', T.titulo,
        h('p', { class: 'iv-lead' }, T.intro),
        lista,
        podeEnviar ? null : h('div', { class: 'iv-msg', role: 'alert' }, alertBox('warn', h('span', null, todosLegiveis ? T.semVersao : T.indisponivel))),
        h('div', { class: 'field' }, caixa),
        flash, msgs,
        h('div', { class: 'iv-actions' }, btn, bSair),
        h('div', { class: 'iv-links' }, link('iv-link', DOCS.privacy.rota, 'Ver Política de Privacidade'))));
      if (autoEnviar && podeEnviar) { cb.checked = true; sync(); enviar(); }
    }

    /* passo do código pedido pelo servidor (aal2): ao concluir, repete a chamada que falhou */
    function pedirCodigo(repetir) {
      if (codigo) codigo.stop();
      codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) repetir(); } });
    }

    /* uma chamada a invest_legal_pending por vez; ok com pendentes = aceite; vazio = segue (depois de "versão mudou") ou informativo */
    async function recarregar(depoisDeMudar) {
      if (voo || dead) return;
      voo = true;
      show(cartaoI('documentos', T.titulo, h('p', { class: 'iv-lead', role: 'status' }, T.carregando), spinner()));
      const r = await ctx.api.legalPending();
      voo = false;
      if (dead) return;
      if (r.kind === 'sessao') { limparEstado(); if (!depoisDeMudar) { informativo(); return; } setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; } /* página pública: sessão recusada no F5 vira informativa; no meio do aceite, volta à entrada */
      if (r.kind === 'forbidden') { limparTermos(); informativo(); return; } /* conta sem vínculo: sem nada a aceitar aqui */
      if (r.kind === 'mfa_required') { pedirCodigo(() => recarregar(depoisDeMudar)); return; } /* depois do aal2 repete invest_legal_pending */
      if (r.kind !== 'ok') {
        const retry = () => recarregar(depoisDeMudar);
        if (depoisDeMudar) { show(cartaoI('documentos', T.titulo, h('p', { class: 'iv-lead' }, T.intro), erroBox(r.servidor, retry), h('div', { class: 'iv-actions' }, sairSimples()))); return; }
        informativo(erroBox(r.servidor, retry));
        return;
      }
      const destino = (getTermos() && getTermos().destino) || PAINEL;
      if (r.pending.length) { setTermos(r.pending, destino); aceite(depoisDeMudar ? 'mudou' : ''); return; }
      limparTermos(); limparAceite();
      if (depoisDeMudar) { ctx.replace(safeReturn(destino) || PAINEL); return; }
      informativo();
    }
    /* "Sair" quando a recarga falhou: mesmo modal da 1.6 */
    function sairSimples() {
      const b = h('button', { class: 'btn secondary lg block', type: 'button' }, 'Sair');
      b.addEventListener('click', () => {
        if (ocupado || modal) return;
        modal = abrirModal({
          host: ctx.root, gatilho: b, titulo: T.sairTitulo, texto: T.sairTexto, rotuloOk: 'Sair',
          onCancelar: () => { modal = null; },
          onOk: async () => { if (ocupado) return; ocupado = true; modal.ocupado(true, 'Saindo…'); await ctx.sair({ limpar: true }); },
        });
      });
      return b;
    }

    (async () => {
      if (kindAqui === 'privacy') { informativo(); return; } /* a Política é sempre informativa; o aceite vive em #/termos */
      const s = await ctx.api.getSession();
      if (dead) return;
      if (!s) { limparEstado(); informativo(); return; } /* sem sessão: nada pendente a mostrar; estado velho não sobrevive */
      /* só a sessão completa (senha e, se houver, o código de duas etapas) chega ao aceite: 'mfa' cai no informativo com saída para concluir a verificação */
      const nivel = await ctx.api.acesso();
      if (dead) return;
      if (nivel === 'nenhum') { limparEstado(); informativo(); return; }
      if (nivel === 'mfa') { limparTermos(); informativo(null, true); return; }
      const st = getTermos();
      if (st && st.pendentes.length) { aceite(''); return; }
      recarregar(false);
    })();

    return () => { dead = true; if (codigo) { codigo.stop(); codigo = null; } if (modal) { modal.fechar(); modal = null; } };
  },
};
