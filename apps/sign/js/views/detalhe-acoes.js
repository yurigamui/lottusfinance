/* Seção 2.6: lembrar, cancelar e copiar o link (lazy; carregado pelo Detalhe no 1º clique ou ocioso). Só escreve por RPC existente e SEMPRE relê o envelope no fim.
   Uma ação por vez (trava de módulo). Nunca reexecuta sozinha. O token do link só existe em variável local e no campo da cópia manual; nada vai a storage, URL, data-*, aria-* nem console.
   Todo texto entra por DOM (h/textContent), nunca por HTML em texto. */
import { h, modal, toast, setKids } from '../lib/ui.js?v=20261203d';
import { statusDe, acoesDoEnvelope, lembreteDe, quandoBR, INTERVALO_LEMBRETE_H } from '../lib/detalhe.js?v=20261203d';
import { tipoErroAcao, MSG_ACAO, CURTO, TXT, tokenOk, linkDe, conflitoMsg } from '../lib/detalhe-acoes.js?v=20261203d';

let emVoo = false; let geracao = 0; let dlg = null; let campo = null;
/* A-04: um diálogo de ação não abre por cima de avisos pendentes (cobririam o rodapé a 320 px); o aviso da própria ação é mostrado DEPOIS de fechar */
const limpaAvisos = () => { const r = document.getElementById('toast-root'); if (r) for (const t of [...r.querySelectorAll('.toast')]) { const x = t.querySelector('.toast-close'); if (x) x.click(); else t.remove(); } };
const nomeDe = (s) => s.name || s.email || 'Signatário sem nome';
const par = (t) => h('p', { dir: 'auto' }, t);

/* RN-G11: no cleanup fecha o diálogo aberto (apagando o campo do link) e ignora o resultado tardio */
export function fechar() {
  geracao += 1; emVoo = false;
  if (campo) { campo.value = ''; campo = null; }
  if (dlg) { const d = dlg; dlg = null; d.close(); }
}

/* diálogo com confirmação: foco inicial em quem NÃO executa, botão ocupado, erro conhecido dentro. executar(ctl) devolve 'manter' (fica aberto), 'h1' (foco no título) ou nada (foco no botão de origem). */
function dialogo(host, { titulo, corpo, ok, ocupado, perigo, voltar, chave, executar }) {
  let aberto = true; let g = geracao;
  const erro = h('div', { class: 'det-dlg-erro' });
  const bV = h('button', { class: 'btn secondary', type: 'button', onclick: () => m.close() }, voltar);
  const bOk = h('button', { class: perigo ? 'btn danger' : 'btn', type: 'button', onclick: () => go() }, ok);
  const m = modal({ title: titulo, body: [corpo, erro].flat(), foot: [bV, bOk], onClose: () => { aberto = false; if (dlg === m) dlg = null; host.foco(chave); } });
  dlg = m; m.el.classList.add('det-dlg'); limpaAvisos(); bV.focus();
  const ctl = {
    fecha: () => { if (aberto) m.close(); },
    dentro: (msg) => { if (aberto) { setKids(erro, h('div', { class: 'banner danger', role: 'alert' }, h('div', { class: 'grow', dir: 'auto' }, msg))); } else host.res({ kind: 'danger', texto: msg, origem: chave }); },
  };
  async function go() {
    if (emVoo) return;
    emVoo = true; g = geracao; setKids(erro); host.ocupado(true);
    bOk.textContent = ocupado; bOk.setAttribute('aria-busy', 'true'); bOk.setAttribute('aria-disabled', 'true');
    let r;
    try { r = await executar(ctl); } catch (e) { r = 'manter'; ctl.dentro(MSG_ACAO.geral[chave.startsWith('a-cancelar') ? 'cancelar' : 'lembrar']); }
    if (g !== geracao) return; /* saiu da rota: nada é pintado */
    emVoo = false; host.ocupado(false);
    if (aberto) { bOk.textContent = ok; bOk.removeAttribute('aria-busy'); bOk.removeAttribute('aria-disabled'); }
    if (r === 'h1') host.focoH1(); else if (r !== 'manter') host.foco(chave);
  }
}

/* tratamento comum dos erros de uma chamada (RN-G4 a G8). a = lembrar | cancelar | copiar; alvo = { id, nome } */
async function tratar(host, ctl, k, a, alvo) {
  if (k === 'sessao' || k === 'mfa') { ctl.fecha(); if (k === 'sessao') host.sessionEnded(); return 'x'; }
  if (k === 'limite' || k === 'geral' || k === 'resposta' || k === 'emailDest' || k === 'emailDono' || k === 'suspensa') { ctl.dentro(k === 'resposta' ? MSG_ACAO.resposta : k === 'geral' ? MSG_ACAO.geral[a] : MSG_ACAO[k]); return 'manter'; }
  ctl.fecha();
  const info = (texto, extra) => host.res({ kind: 'info', texto, ...extra });
  if (k === 'identidade') return host.res({ kind: 'danger', texto: MSG_ACAO.identidade, acao: { rotulo: TXT.verificar, href: '#/conta/verificacao?motivo=identity_required' } });
  if (k === 'negado') return host.res({ kind: 'danger', texto: MSG_ACAO.negado, acao: { rotulo: TXT.irDocs, href: '#/documentos' } });
  if (k === 'naoconfirmado') return host.res({ kind: 'danger', texto: MSG_ACAO.naoconfirmado, acao: { rotulo: TXT.irConta, href: '#/conta/perfil' } });
  if (k === 'rede' || k === 'indeterminado') { host.res({ kind: 'danger', texto: MSG_ACAO.indeterminado[a] }); await host.reler(); return; }
  const r = await host.reler();
  const e2 = host.env(); const st = statusDe(e2, Date.now()); const s2 = alvo ? e2.signers.find((s) => s.id === alvo.id) : null;
  if (k === 'intervalo') {
    const u = s2 ? Date.parse(s2.last_remind_at) : NaN; const q = r.ok && Number.isFinite(u) ? quandoBR(u + INTERVALO_LEMBRETE_H * 3600e3, Date.now()) : '';
    return info(q ? MSG_ACAO.intervalo.replace('{quando}', q) : MSG_ACAO.intervaloSem);
  }
  if (k === 'vez') return info(a === 'copiar' ? MSG_ACAO.vezCopiar : MSG_ACAO.vezLembrar);
  if (k === 'naoaberto') return info(r.ok ? conflitoMsg(a, st, a === 'lembrar' ? alvo && alvo.nome : s2 && s2.status) : MSG_ACAO.conflito.semLeitura);
  return info(MSG_ACAO.naoencontrado);
}

/* ---------------- lembrar ---------------- */
function lembrar(host, idx, chave, convite) {
  const env = host.env();
  const alvos = idx.map((i) => ({ id: env.signers[i].id, nome: nomeDe(env.signers[i]), email: env.signers[i].email }));
  const um = alvos.length === 1;
  dialogo(host, {
    titulo: convite ? TXT.tConvite1(alvos[0].nome) : um ? TXT.tLembrete1(alvos[0].nome) : TXT.tLembreteN(alvos.length),
    corpo: convite ? [par(TXT.corpoConvite(alvos[0].email)), par(TXT.linkConvite), par(TXT.prazoConvite)] : um ? [par(TXT.corpo1(alvos[0].email)), par(TXT.link1), par(TXT.prazo1)]
      : [par(TXT.corpoN), par(TXT.prazoN), par(TXT.linkN), h('ul', { class: 'det-dlg-lista' }, alvos.map((a) => h('li', { dir: 'auto' }, `${a.nome} · ${a.email}`)))], /* A-01: as consequências (prazo e link) ficam ANTES da lista, que é a parte que rola */
    ok: convite ? TXT.enviarConvite : TXT.enviar, ocupado: TXT.enviando, voltar: TXT.voltar, chave,
    executar: async (ctl) => {
      const falhas = []; let ok = 0; let corte = '';
      for (const a of alvos) { /* RN-L1: uma de cada vez; para na sessão ou no MFA */
        try { await host.api.envRemind(a.id); ok += 1; } catch (e) { const k = tipoErroAcao(e); if (k === 'sessao' || k === 'mfa') { corte = k; break; } falhas.push({ a, k }); }
      }
      if (corte) return tratar(host, ctl, corte, 'lembrar', null);
      if (um && falhas.length) return tratar(host, ctl, falhas[0].k, 'lembrar', alvos[0]);
      ctl.fecha();
      if (ok) toast(convite ? TXT.okConvite : um ? TXT.okLembrar1 : TXT.okLembrarN, um ? TXT.okLembrar1m(alvos[0].nome) : TXT.okLembrarNm(ok, alvos.length));
      if (falhas.length) host.res({ kind: 'danger', texto: TXT.falhaLote(falhas.map((f) => `${f.a.nome} (${CURTO[f.k] || CURTO.geral})`).join(', ')), origem: chave });
      await host.reler();
    },
  });
}

/* ---------------- cancelar ---------------- */
function cancelar(host) {
  const env = host.env();
  dialogo(host, {
    titulo: TXT.tCancelar, corpo: [par(TXT.cancelar1(env.name || 'Documento sem nome')), par(TXT.cancelar2), par(TXT.cancelar3), par(TXT.cancelar4)],
    ok: TXT.cancelar, ocupado: TXT.cancelando, perigo: true, voltar: TXT.manter, chave: 'a-cancelar',
    executar: async (ctl) => {
      try { await host.api.envCancel(host.id); } catch (e) { return tratar(host, ctl, tipoErroAcao(e), 'cancelar', null); }
      ctl.fecha(); toast(TXT.okCancelar, TXT.okCancelarm);
      await host.reler();
      return 'h1';
    },
  });
}

/* ---------------- copiar o meu link ---------------- */
function manual(host, link, chave) {
  const ta = h('textarea', { class: 'input det-link', id: 'det-link', readonly: true, rows: '5', autocomplete: 'off', spellcheck: 'false' });
  ta.value = link; campo = ta;
  const sel = () => { ta.focus(); ta.select(); };
  ta.addEventListener('focus', () => ta.select());
  const limpa = () => { ta.value = ''; campo = null; };
  const bS = h('button', { class: 'btn secondary', type: 'button', onclick: sel }, TXT.selecionar);
  const bF = h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, TXT.fechar);
  const m = modal({ title: TXT.tCopia, body: [par(TXT.copia1), par(TXT.copia2), h('div', { class: 'field' }, h('label', { for: 'det-link' }, TXT.campo), ta)], foot: [bS, bF], onClose: () => { limpa(); ta.remove(); if (dlg === m) dlg = null; host.foco(chave); } });
  dlg = m; m.el.classList.add('det-dlg'); limpaAvisos(); while (ta.scrollHeight > ta.clientHeight + 1 && ta.rows < 12) ta.rows += 1; /* A-03: o link inteiro à vista, sem rolar dentro do campo (sem .style: regra do AC18) */ sel();
}

async function copiar(host) {
  const env = host.env(); const s = env.signers.find((x) => x.is_me);
  if (!s || emVoo) return;
  emVoo = true; const g = geracao; host.ocupado(true);
  let link = ''; let erro = null;
  const pLink = host.api.envMyLink(s.id).then((t) => { if (!tokenOk(t)) { const e = new Error('resposta_invalida'); e.code = 'resposta_invalida'; throw e; } link = linkDe(location.origin, t); return link; });
  pLink.catch((e) => { erro = e; });
  let copiado = false;
  const cb = navigator.clipboard;
  try { /* nível 1: ClipboardItem com a promessa (mantém o gesto do usuário, inclusive no Safari) */
    if (cb && typeof cb.write === 'function' && typeof ClipboardItem === 'function') {
      const pBlob = pLink.then((l) => new Blob([l], { type: 'text/plain' })); pBlob.catch(() => {});
      await cb.write([new ClipboardItem({ 'text/plain': pBlob })]); copiado = true;
    }
  } catch (e) { /* recusado ou falha do servidor: tratado abaixo */ }
  try { await pLink; } catch (e) { /* guardado em `erro` */ }
  if (g !== geracao) { link = ''; return; }
  const ctl = { fecha() {}, dentro: (msg) => host.res({ kind: 'danger', texto: msg, origem: 'a-copiar-link' }) };
  if (erro) { link = ''; await tratar(host, ctl, tipoErroAcao(erro), 'copiar', { id: s.id, nome: nomeDe(s) }); } else {
    if (!copiado && cb && typeof cb.writeText === 'function') { try { await cb.writeText(link); copiado = true; } catch (e) { /* nível 3 */ } } /* nível 2 */
    if (g !== geracao) { link = ''; return; }
    if (copiado) toast(TXT.okCopiar, TXT.okCopiarm); else manual(host, link, 'a-copiar-link'); /* nível 3: diálogo de cópia manual */
    link = '';
    await host.reler();
  }
  if (g !== geracao) return;
  emVoo = false; host.ocupado(false); host.foco('a-copiar-link');
}

/* ponto de entrada: acao = lembrar | lembrar-signatario | cancelar | copiar-link. O espelho (acoesDoEnvelope) só evita diálogo inútil; o servidor decide. */
export function abrir(host, acao, i) {
  if (emVoo) return;
  const env = host.env(); const agora = Date.now(); const st = statusDe(env, agora);
  if (acao === 'lembrar-signatario') { const l = lembreteDe(env, st, i, agora); if (l.disponivel) lembrar(host, [i], 's' + i + '-lembrar', l.convite === true); return; }
  const a = acoesDoEnvelope(env, st, agora).find((x) => x.id === acao);
  if (!a || !a.disponivel) return;
  if (acao === 'lembrar') lembrar(host, a.alvos, 'a-lembrar'); else if (acao === 'cancelar') cancelar(host); else if (acao === 'copiar-link') copiar(host);
}
