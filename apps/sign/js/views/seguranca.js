/* Seção 1.6: Conta > Segurança (#/conta/seguranca). Esta sessão, Senha, Verificação em duas etapas (TOTP) e Outros aparelhos.
   Carregada por import() só ao abrir a rota. Tudo por DOM e textContent. Senha, segredo TOTP, QR e códigos NUNCA vão a storage, URL nem console
   e saem do DOM (valor do campo, textContent, img) depois do uso. */
import { h, icon, ICON, setKids, pageHead, abasConta, toast, focusEl, modal, confirm } from '../lib/ui.js?v=20261203c';
import { classify } from '../lib/api.js?v=20261203c';
import { alertBox, busy } from './entrar.js?v=20261203c';
import { pwField, novasSenhas, setErr } from './campo-senha.js?v=20261203c';
import { campoCodigo, codigoOk, TXT as CODIGO } from './codigo.js?v=20261203c';

const T = {
  atualErrada: 'Senha atual incorreta.',
  atualVazia: 'Informe a senha atual.',
  igual: 'A nova senha precisa ser diferente da atual.',
  fraca: 'Essa senha é fraca ou já apareceu em vazamentos. Escolha outra.',
  rede: 'Sem conexão. Verifique a internet e tente de novo.',
  geral: 'Não foi possível concluir agora. Tente de novo.',
  limite: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
  carregar: 'Não foi possível carregar.',
  falhaOutros: 'Senha alterada, mas não conseguimos sair dos outros aparelhos. Use Sair de todos os outros aparelhos abaixo.',
  okOutros: 'Pedido concluído: os outros aparelhos serão desconectados. Quem já estiver com a tela aberta pode levar alguns minutos para ser desconectado.',
  naoEncerrou: 'Não foi possível encerrar agora. Tente de novo.',
  aviso: 'Se você perder o aplicativo, só a equipe da Lottus consegue remover a verificação, depois de confirmar sua identidade. O Lottus não gera códigos de recuperação.',
};

/* dd/mm/aaaa hh:mm em America/Sao_Paulo; data inválida ou ausente = '' (a linha não aparece) */
function dataHora(v, comHora) {
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const p = {};
  for (const x of new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year}` + (comHora ? ` ${p.hour}:${p.minute}` : '');
}
const grupos4 = (s) => String(s).replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');

const banner = (kind, text, ...extra) => h('div', { class: 'banner ' + kind, role: kind === 'danger' ? 'alert' : 'status' }, icon(kind === 'success' ? ICON.check : ICON.alerta, 'ico'), h('div', { class: 'grow' }, text), ...extra);
const esqueleto = (n = 2) => [h('span', { class: 'sr-only', role: 'status' }, 'Carregando'), ...Array.from({ length: n }, () => h('div', { class: 'skel pf-skel', 'aria-hidden': 'true' }))];
const retry = (fn) => h('button', { class: 'btn secondary sm', type: 'button', onclick: fn }, 'Tentar de novo');
const live = () => h('div', { class: 'sg-msg', 'aria-live': 'polite', tabindex: '-1' });
const dizer = (el, kind, txt, focar) => { setKids(el, txt && alertBox(kind, txt)); if (txt && focar) focusEl(el); };

export function render(ctx) {
  const st = { dead: false, ocupado: {}, enroll: null, fator: null };
  const api = ctx.api;
  const email = ctx.session && ctx.session.user ? ctx.session.user.email || '' : '';
  const card = (id, titulo, ...kids) => h('section', { class: 'card sx-card', 'aria-labelledby': id }, h('h2', { id, tabindex: '-1' }, titulo), ...kids);
  const morreu = async () => { await api.dropSession(); ctx.setFlash('sessao'); ctx.go('#/entrar', true); };

  /* ============================ Esta sessão ============================ */
  const boxSessao = h('div', { class: 'sx-body', 'aria-busy': 'true' }, ...esqueleto(2));
  const cSessao = card('seg-sessao', 'Esta sessão', boxSessao);
  async function carregarSessao() {
    setKids(boxSessao, ...esqueleto(2)); boxSessao.setAttribute('aria-busy', 'true');
    const r = await api.getUser();
    if (st.dead) return;
    boxSessao.removeAttribute('aria-busy');
    if (r.error) {
      if (classify(r.error) === 'sessao') { morreu(); return; }
      setKids(boxSessao, banner('danger', T.carregar, retry(carregarSessao)), sairBtn());
      return;
    }
    const u = r.user || {};
    const quando = dataHora(u.last_sign_in_at, true);
    setKids(boxSessao, h('p', { class: 'sx-linha' }, 'Conectado como ', h('strong', { class: 'sg-any' }, u.email || email)), quando ? h('p', { class: 'sx-linha muted' }, 'Último login registrado: ' + quando) : null, sairBtn());
  }
  const sairBtn = () => h('button', { class: 'btn secondary block-sm', type: 'button', onclick: async () => { await api.signOut(); ctx.go('#/entrar', true); } }, 'Sair desta sessão');

  /* ============================ Senha ============================ */
  const atual = pwField('atual', 'Senha atual', 'current-password', null, null, ['Mostrar senha', 'Ocultar senha']);
  const np = novasSenhas({ idNova: 'nova', idConf: 'confirma', labelNova: 'Nova senha', labelConf: 'Confirmar nova senha', onInput: () => {} });
  atual.input.addEventListener('input', () => setErr(atual, ''));
  const msgSenha = live();
  const btnSenha = h('button', { class: 'btn block-sm', type: 'submit' }, 'Salvar nova senha');
  const formSenha = h('form', { class: 'sg-form', novalidate: true, 'aria-label': 'Trocar a senha' }, atual.node, ...np.nodes, msgSenha, btnSenha);
  formSenha.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (st.ocupado.senha) return;
    dizer(msgSenha, 'err', '');
    const a = atual.input.value; const n = np.pw.input.value;
    if (!a) { setErr(atual, T.atualVazia); focusEl(atual.input); return; }
    const ruim = np.validar();
    if (ruim) { focusEl(ruim); return; }
    if (n === a) { setErr(np.pw, T.igual); focusEl(np.pw.input); return; }
    st.ocupado.senha = true; busy(btnSenha, true, 'Salvando…');
    const fim = () => { st.ocupado.senha = false; if (!st.dead) busy(btnSenha, false, 'Salvar nova senha'); };
    const c = await api.confirmPassword(email, a);
    if (st.dead) return;
    if (c.error) {
      fim();
      const k = classify(c.error);
      if (k === 'credenciais') { setErr(atual, T.atualErrada); focusEl(atual.input); return; }
      dizer(msgSenha, 'err', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.geral, true);
      return;
    }
    const { error } = await api.updatePassword(n);
    if (st.dead) return;
    if (error) {
      fim();
      const k = classify(error);
      if (k === 'sessao' || error.status === 403) { await morreu(); return; }
      if (k === 'mesma') { setErr(np.pw, T.igual); focusEl(np.pw.input); return; }
      if (k === 'senha') { setErr(np.pw, T.fraca); focusEl(np.pw.input); return; }
      dizer(msgSenha, 'err', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.geral, true);
      return;
    }
    atual.input.value = ''; np.limpar(); /* a senha sai do DOM assim que foi usada */
    const o = await api.signOutOthers();
    if (st.dead) return;
    fim();
    if (!o.error) { toast('Senha alterada.', null, 'ok'); return; }
    if (o.error.status === 401 || o.error.status === 403) { await morreu(); return; }
    setKids(msgSenha, banner('warn', T.falhaOutros)); focusEl(msgSenha); /* banner de atenção, nunca toast verde */
  });
  const cSenha = card('seg-senha', 'Senha', h('p', { class: 'sx-linha muted' }, 'Troque a senha da sua conta. Pedimos a senha atual para confirmar que é você.'), formSenha);

  /* ============================ Verificação em duas etapas ============================ */
  const boxMfa = h('div', { class: 'sx-body', 'aria-busy': 'true' }, ...esqueleto(2));
  const cMfa = card('seg-mfa', 'Verificação em duas etapas', boxMfa);
  const chip = (on) => h('span', { class: on ? 'tag success' : 'tag muted' }, icon(on ? ICON.check : ICON.circuloCortado, 'ico'), on ? 'Ativa' : 'Inativa');
  const titulo = () => cMfa.querySelector('h2');

  /* descarta o fator ainda não verificado (fechar o assistente ou sair da rota); melhor esforço */
  async function descartar() {
    const e = st.enroll; st.enroll = null;
    if (e && e.id) await api.mfaUnenroll(e.id);
  }
  async function carregarMfa(focar) {
    setKids(boxMfa, ...esqueleto(2)); boxMfa.setAttribute('aria-busy', 'true');
    const r = await api.mfaFactors();
    if (st.dead) return;
    boxMfa.removeAttribute('aria-busy');
    if (r.error) {
      if (classify(r.error) === 'sessao') { morreu(); return; }
      setKids(boxMfa, banner('danger', T.carregar, retry(() => carregarMfa())));
      return;
    }
    st.fator = r.all.find((f) => f.factor_type === 'totp' && f.status === 'verified') || null;
    st.pendentes = r.all.filter((f) => f.status !== 'verified');
    if (st.fator) desenharAtiva(); else desenharInativa();
    if (focar) focusEl(titulo());
  }
  function desenharInativa() {
    setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(false)),
      h('p', { class: 'sx-linha' }, 'Além da senha, a conta passa a pedir um código de 6 números de um aplicativo autenticador no celular.'),
      h('button', { class: 'btn block-sm', type: 'button', onclick: desenharAviso }, 'Ativar verificação em duas etapas'));
  }
  function desenharAviso() {
    setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(false)), banner('warn', T.aviso),
      h('div', { class: 'sx-acoes' }, h('button', { class: 'btn', type: 'button', onclick: iniciar }, 'Continuar'), h('button', { class: 'btn secondary', type: 'button', onclick: desenharInativa }, 'Cancelar')));
  }
  async function iniciar() {
    if (st.ocupado.enroll) return;
    st.ocupado.enroll = true;
    setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(false)), h('div', { class: 'spinner', role: 'status', 'aria-label': 'Preparando' }));
    const cur = await api.mfaFactors();
    if (!cur.error) for (const f of cur.all.filter((x) => x.status !== 'verified')) await api.mfaUnenroll(f.id); /* fatores esquecidos de tentativas anteriores */
    const e = await api.mfaEnroll();
    st.ocupado.enroll = false;
    if (st.dead) { if (e.id) api.mfaUnenroll(e.id); return; }
    if (e.error) {
      const k = classify(e.error);
      if (k === 'sessao') { morreu(); return; }
      setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(false)), banner('danger', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.geral), h('div', { class: 'sx-acoes' }, h('button', { class: 'btn secondary', type: 'button', onclick: desenharAviso }, 'Tentar de novo'), h('button', { class: 'btn secondary', type: 'button', onclick: desenharInativa }, 'Cancelar')));
      return;
    }
    st.enroll = { id: e.id };
    desenharQr(e);
  }
  function desenharQr(e) {
    const cod = campoCodigo('seg-codigo', 'Código de 6 dígitos');
    const msg = live();
    const btn = h('button', { class: 'btn block-sm', type: 'submit' }, 'Ativar');
    const secreto = h('code', { class: 'sx-secret' }, grupos4(e.secret));
    const copiar = h('button', { class: 'btn secondary sm', type: 'button' }, 'Copiar');
    let t = null; let copiou = false;
    const limparClip = () => { if (copiou) { copiou = false; try { navigator.clipboard.writeText('').catch(() => {}); } catch (x) { /* sem clipboard */ } } }; /* I1 da auditoria: o segredo não fica na área de transferência depois do uso */
    st.limpaClip = limparClip; /* também ao sair da rota (melhor esforço: sem gesto, o navegador pode recusar) */
    copiar.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(e.secret); copiou = true; copiar.textContent = 'Copiado'; clearTimeout(t); t = setTimeout(() => { copiar.textContent = 'Copiar'; }, 2000); } catch (x) {
        const r = document.createRange(); r.selectNodeContents(secreto); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); /* sem clipboard: o texto fica selecionado */
      }
    });
    /* O QR é um contêiner de 192 px com fundo branco: fora do teto de 32 px dos svg de ícone (CSS .sx-qr). É <img> montada por DOM, nunca HTML em texto. */
    const img = e.qr ? h('img', { class: 'sx-qr', src: e.qr, alt: 'QR code para o aplicativo autenticador', width: '192', height: '192' }) : null;
    const form = h('form', { class: 'sg-form', novalidate: true, 'aria-label': 'Confirmar o código' }, cod.node, msg, h('div', { class: 'sx-acoes' }, btn,
      h('button', { class: 'btn secondary', type: 'button', onclick: async () => { clearTimeout(t); limparClip(); await descartar(); if (!st.dead) desenharInativa(); focusEl(titulo()); } }, 'Cancelar')));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (st.ocupado.ativar) return;
      const v = cod.input.value;
      if (!codigoOk(v)) { setErr(cod, CODIGO.curto); focusEl(cod.input); return; }
      setErr(cod, ''); dizer(msg, 'err', '');
      st.ocupado.ativar = true; busy(btn, true, 'Ativando…');
      const r = await api.mfaVerify(e.id, v);
      st.ocupado.ativar = false;
      if (st.dead) return;
      busy(btn, false, 'Ativar');
      cod.input.value = '';
      if (!r.error) {
        st.enroll = null; clearTimeout(t); limparClip();
        e.secret = ''; e.qr = '';
        await carregarMfa(); /* o segredo e o QR saem do DOM: o cartão é redesenhado */
        toast('Verificação em duas etapas ativada.', null, 'ok');
        focusEl(titulo());
        return;
      }
      const k = classify(r.error);
      if (k === 'codigo') { setErr(cod, CODIGO.errado); focusEl(cod.input); return; }
      if (k === 'sessao') { morreu(); return; }
      dizer(msg, 'err', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.geral, true);
    });
    setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(false)),
      h('p', { class: 'sx-linha' }, '1. No aplicativo autenticador, leia o QR code.'),
      img ? h('div', { class: 'sx-qrbox' }, img) : null,
      h('p', { class: 'sx-linha muted' }, 'Não consegue ler o QR? Digite este código no aplicativo. Se usar Copiar, tentamos limpar a área de transferência quando você ativar, cancelar ou sair desta tela, mas o navegador pode não permitir: depois de colar, copie outra coisa por garantia.'),
      h('div', { class: 'sx-secline' }, secreto, copiar),
      h('p', { class: 'sx-linha' }, '2. Digite o código de 6 números que o aplicativo mostra.'), form);
    focusEl(img || secreto);
  }
  function desenharAtiva() {
    const quando = dataHora(st.fator.updated_at, false);
    setKids(boxMfa, h('div', { class: 'sx-estado' }, chip(true), quando ? h('span', { class: 'muted' }, 'Ativada em ' + quando) : null),
      h('p', { class: 'sx-linha' }, 'A conta pede um código do aplicativo autenticador a cada entrada.'),
      h('p', { class: 'sx-linha muted' }, T.aviso),
      h('button', { class: 'btn secondary danger-outline block-sm', type: 'button', onclick: desativar }, 'Desativar verificação em duas etapas'));
  }
  function desativar() {
    const cod = campoCodigo('seg-codigo-atual', 'Código de 6 dígitos atual');
    const msg = live();
    const ok = h('button', { class: 'btn danger', type: 'submit' }, 'Desativar');
    const cancel = h('button', { class: 'btn secondary', type: 'button' }, 'Cancelar');
    const form = h('form', { class: 'sg-form', novalidate: true, 'aria-label': 'Desativar a verificação em duas etapas' }, h('p', null, 'A conta volta a pedir só a senha. Digite o código atual do aplicativo para confirmar.'), cod.node, msg, h('div', { class: 'sx-acoes' }, cancel, ok));
    const m = modal({ title: 'Desativar verificação em duas etapas', body: form });
    cancel.addEventListener('click', () => m.close());
    let ocupado = false;
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (ocupado) return;
      const v = cod.input.value;
      if (!codigoOk(v)) { setErr(cod, CODIGO.curto); focusEl(cod.input); return; }
      setErr(cod, ''); dizer(msg, 'err', '');
      ocupado = true; busy(ok, true, 'Desativando…');
      const r = await api.mfaVerify(st.fator.id, v); /* eleva a sessão para aal2 (o Auth exige para remover o fator) */
      cod.input.value = '';
      let k = null;
      if (r.error) k = classify(r.error);
      else { const u = await api.mfaUnenroll(st.fator.id); if (u.error) k = classify(u.error) === 'codigo' ? 'geral' : classify(u.error); }
      ocupado = false;
      if (st.dead) { m.close(); return; }
      busy(ok, false, 'Desativar');
      if (!k) { m.close(); await carregarMfa(); toast('Verificação em duas etapas desativada.', null, 'ok'); focusEl(titulo()); return; }
      if (k === 'codigo') { setErr(cod, CODIGO.errado); focusEl(cod.input); return; }
      if (k === 'sessao') { m.close(); morreu(); return; }
      dizer(msg, 'err', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.geral, true);
    });
  }

  /* ============================ Outros aparelhos ============================ */
  const msgOutros = live();
  const btnOutros = h('button', { class: 'btn secondary block-sm', type: 'button' }, 'Sair de todos os outros aparelhos');
  btnOutros.addEventListener('click', async () => {
    if (st.ocupado.outros) return;
    if (!(await confirm('Sair dos outros aparelhos?', 'Todos os outros aparelhos e navegadores precisarão entrar de novo. Esta sessão continua.', 'Sair dos outros', true))) return;
    st.ocupado.outros = true; busy(btnOutros, true, 'Saindo…'); setKids(msgOutros, );
    const o = await api.signOutOthers();
    st.ocupado.outros = false;
    if (st.dead) return;
    busy(btnOutros, false, 'Sair de todos os outros aparelhos');
    if (!o.error) { setKids(msgOutros, banner('success', T.okOutros)); focusEl(msgOutros); return; }
    const s = o.error.status;
    if (s === 401 || s === 403) { await morreu(); return; }
    const k = classify(o.error);
    setKids(msgOutros, banner('danger', k === 'limite' ? T.limite : k === 'rede' ? T.rede : T.naoEncerrou)); focusEl(msgOutros); /* nunca sucesso falso */
  });
  const cOutros = card('seg-outros', 'Outros aparelhos',
    h('p', { class: 'sx-linha' }, 'O Lottus não mostra a lista de aparelhos conectados à sua conta. Você pode sair de todos os outros aparelhos e navegadores de uma vez; esta sessão continua aberta.'), btnOutros, msgOutros);

  setKids(ctx.view, pageHead('Conta', 'Seus dados, verificação e segurança.'), abasConta(ctx.route),
    h('div', { class: 'sx' }, h('div', { class: 'sx-col' }, cSessao, cSenha), h('div', { class: 'sx-col' }, cMfa, cOutros)));
  carregarSessao();
  carregarMfa();
  if (ctx.focoH1) focusEl(ctx.view.querySelector('h1'));
  if (api.takeNext && api.takeNext() === 'outros') focusEl(cOutros.querySelector('h2'));

  return () => { st.dead = true; if (st.limpaClip) st.limpaClip(); descartar(); };
}
