/* Lottus Sign: entrada. Cria o cliente, trata o link do e-mail (hash) ANTES do roteador e inicia as rotas. */
import { createRouter, ONBOARDING, DEFAULT_AFTER, isAuthHash } from './lib/router.js?v=20261203d';
import * as api from './lib/api.js?v=20261203d';
import { entrar } from './views/entrar.js?v=20261203d';
import { naoencontrada, privadas } from './views/construcao.js?v=20261203d';
import { documentos } from './views/documentos.js?v=20261203d';
import { perfil } from './views/perfil.js?v=20261203d';
import { verificacao } from './views/verificacao.js?v=20261203d';
import { onboarding } from './views/onboarding.js?v=20261203d';
import { recuperar, novasenha, marcarRec, verificando } from './views/senha.js?v=20261203d';
import { h, setKids, icon, ICON, pageHead, abasConta, loading } from './lib/ui.js?v=20261203d';

/* 1.6: a tela de Segurança (e o MFA) só é baixada ao abrir a rota (import() preguiçoso) */
const seguranca = {
  shell: true,
  title: 'Segurança · Conta',
  render(ctx) {
    let morto = false; let limpar = null;
    /* o título e as abas aparecem já (h1 existe e recebe o foco do roteador); o conteúdo vem com o módulo */
    setKids(ctx.view, pageHead('Conta', 'Seus dados, verificação e segurança.'), abasConta(ctx.route), loading());
    const carregar = () => {
      import('./views/seguranca.js?v=20261203d').then((m) => { if (!morto) { ctx.focoH1 = ctx.view.contains(document.activeElement); limpar = m.render(ctx); } }).catch(() => {
        if (morto) return;
        setKids(ctx.view, h('div', { class: 'banner danger', role: 'alert' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, 'Não foi possível carregar esta tela. Verifique sua conexão.'), h('button', { class: 'btn secondary sm', type: 'button', onclick: carregar }, 'Tentar de novo')));
      });
    };
    carregar();
    return () => { morto = true; if (limpar) limpar(); };
  },
};

/* 2.3 a 2.5: o assistente de Novo envio (3 passos) só é baixado ao abrir a rota. sessaoKind: com dados no assistente o aviso de sessão é o do envio (C2-1). */
let envMod = null;
const envio = {
  shell: true,
  title: (ctx) => { const m = /(\d)$/.exec(ctx.route); return m ? `Novo envio: passo ${m[1]} de 3` : 'Novo envio'; },
  get sessaoKind() { return envMod && envMod.temEstado() ? 'sessaoEnvio' : 'sessao'; },
  render(ctx) {
    let morto = false; let limpar = null;
    setKids(ctx.view, loading());
    const carregar = () => {
      import('./views/envio.js?v=20261203d').then((m) => { envMod = m; if (!morto) limpar = m.render(ctx); }).catch(() => {
        if (morto) return;
        setKids(ctx.view, pageHead('Novo envio', null, null, { href: '#/documentos', label: 'Voltar para Documentos' }), h('div', { class: 'banner danger', role: 'alert' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, 'Não foi possível carregar esta tela. Verifique sua conexão.'), h('button', { class: 'btn secondary sm', type: 'button', onclick: carregar }, 'Tentar de novo')));
      });
    };
    carregar();
    return () => { morto = true; if (limpar) limpar(); };
  },
};

/* 2.2: o Detalhe do documento (#/documentos/<uuid>) só é baixado ao abrir a rota (import() preguiçoso). Sem rascunho: aviso de sessão simples. */
const documentoDetalhe = {
  shell: true,
  title: 'Detalhe do documento', /* D2.2-j: genérico; o nome do documento nunca vai ao título da aba */
  sessaoKind: 'sessao',
  render(ctx) {
    let morto = false; let limpar = null;
    setKids(ctx.view, loading());
    const carregar = () => {
      import('./views/detalhe.js?v=20261203d').then((m) => { if (!morto) limpar = m.render(ctx); }).catch(() => {
        if (morto) return;
        setKids(ctx.view, pageHead('Detalhe do documento', null, null, { href: '#/documentos', label: 'Voltar para Documentos' }), h('div', { class: 'banner danger', role: 'alert' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, 'Não foi possível abrir esta tela agora. Tente de novo.'), h('button', { class: 'btn secondary sm', type: 'button', onclick: carregar }, 'Tentar de novo')));
      });
    };
    carregar();
    return () => { morto = true; if (limpar) limpar(); };
  },
};

/* 2.8: a Inbox ("Documentos para assinar") só é baixada ao abrir a rota (import() preguiçoso). Sem rascunho: aviso de sessão simples. */
const paraAssinar = {
  shell: true,
  title: 'Documentos para assinar', /* sem dado de usuário no título */
  sessaoKind: 'sessao',
  render(ctx) {
    let morto = false; let limpar = null;
    setKids(ctx.view, pageHead('Documentos para assinar', null), loading('Carregando documentos para assinar'));
    const carregar = () => {
      import('./views/inbox.js?v=20261203d').then((m) => { if (!morto) { ctx.focoH1 = ctx.view.contains(document.activeElement); limpar = m.render(ctx); } }).catch(() => {
        if (morto) return;
        setKids(ctx.view, pageHead('Documentos para assinar', null), h('div', { class: 'banner danger', role: 'alert' }, icon(ICON.alerta, 'ico'), h('div', { class: 'grow' }, 'Não foi possível abrir esta tela agora. Tente de novo.'), h('button', { class: 'btn secondary sm', type: 'button', onclick: carregar }, 'Tentar de novo')));
      });
    };
    carregar();
    return () => { morto = true; if (limpar) limpar(); };
  },
};

/* R-6: o hash do link do e-mail (#access_token=... ou #error_code=...) nunca é rota. Lê uma vez e apaga. */
function takeAuthHash() {
  const raw = location.hash || '';
  if (!isAuthHash(raw)) return null;
  const p = new URLSearchParams(raw.slice(1));
  const out = { token: p.get('access_token'), refresh: p.get('refresh_token'), type: p.get('type'), error: p.get('error_code') || p.get('error') };
  history.replaceState(null, '', location.pathname + location.search);
  return out;
}

function setHash(h) { history.replaceState(null, '', location.pathname + location.search + h); }

/* B-1: roda no carregamento e em hashchange. Segura o roteador (síncrono) até decidir o destino. */
async function processAuthHash(router) {
  const info = takeAuthHash();
  if (!info) return;
  router.hold();
  try {
    if (info.error || !info.token) {
      /* 1.2: o Auth não diz o tipo no erro; link vencido ou usado vai à tela de nova senha, que mostra "Peça um novo" com saída */
      marcarRec('fail'); setHash('#/nova-senha');
    } else {
      if (info.type === 'recovery') verificando(document.getElementById('sign')); /* enquanto a sessão do link abre */
      const before = await api.getSession();
      const res = await api.setSessionFrom(info.token, info.refresh || '');
      /* A10-MA: o link trouxe outro usuário: nada do anterior (nome, e-mail, iniciais, tela) fica no DOM */
      if (!res.error && before && before.user && res.data && res.data.user && res.data.user.id !== before.user.id) router.reset();
      const quem = !res.error && res.data && res.data.user ? String(res.data.user.email || '') : '';
      const trocou = !!quem; /* auditoria 1.6 M1: QUALQUER link que abre sessão avisa de quem é a conta (com ou sem sessão anterior, recuperação ou confirmação) */
      if (res.error) {
        /* B-2: a sessão não abriu; nunca dizer "E-mail confirmado". Recuperação cai no mesmo aviso de link vencido. */
        if (info.type === 'recovery') { marcarRec('fail'); setHash('#/nova-senha'); } else { router.setFlash('invalido'); setHash('#/entrar'); }
      } else if (info.type === 'recovery') {
        if (trocou) marcarRec('troca'); /* AC-R1: a Nova senha mostra a conta aberta pelo link, com aviso neutro */
        marcarRec('ok'); /* marcador sem segredo: a tela de nova senha só abre com ele e com a sessão do link */
        setHash('#/nova-senha');
      } else {
        if (trocou) api.setNotice({ text: `Você entrou como ${quem}. Não é você?`, sair: true }); /* banner no shell, com "Sair" (logout local) */
        let feito = false;
        try { feito = !!(await api.me()).onboarding_done; } catch (e) { feito = false; }
        if (!feito) router.markEntry(); /* 1.3: vindo do link do e-mail, abre no primeiro passo pendente */
        setHash(feito ? DEFAULT_AFTER : ONBOARDING);
      }
    }
  } finally {
    router.release();
  }
}

async function main() {
  const cfg = window.LOTTUS_CONFIG || {};
  api.initApi(cfg);
  const root = document.getElementById('sign');
  const router = createRouter({ root, api, cfg, views: { entrar, recuperar, novasenha, naoencontrada, ...privadas, documentoDetalhe, paraAssinar, envio, documentos, onboarding, perfil, verificacao, seguranca } });
  /* o listener do hash do Auth vem antes do roteador (B-1) */
  window.addEventListener('hashchange', () => { processAuthHash(router); });
  const pending = processAuthHash(router);
  router.start();
  await pending;
}
main();
