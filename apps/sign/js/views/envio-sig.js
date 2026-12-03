/* Seção 2.4: passo 2 do Novo envio (signatários, ordem e validade). Chamado por views/envio.js, que guarda o estado (S) em memória do módulo.
   A lista de campos só é redesenhada ao ADICIONAR, REMOVER ou MOVER uma linha (nunca a cada tecla): o foco e o cursor ficam no campo durante a digitação.
   Dados de terceiros (nome, e-mail, CPF) entram só por DOM (value/textContent), nunca por HTML. */
import { h, setKids, focusEl } from '../lib/ui.js?v=20261203c';
import { normName, normEmail, fmtCpf, onlyDigits, cpfOk } from '../lib/fmt.js?v=20261203c';
import { V, MSG, dupEmails, cp } from '../lib/envio.js?v=20261203c';

const T = {
  add: 'Adicionar signatário', eu: 'Incluir a mim como signatário', lim: 'Limite de 10 signatários.', ja: 'Você já está na lista.', perfil: 'Complete seu perfil (nome e CPF) para se incluir.', irPerfil: 'Ir para Perfil',
  contaErro: 'Não foi possível conferir sua conta agora.', tentar: 'Tentar de novo', semEmail: 'Confirme seu e-mail para enviar documentos.', irConta: 'Ir para Conta',
  como: 'Como assinam', juntos: 'Todos ao mesmo tempo', juntosAj: 'Todos recebem o convite agora.', seq: 'Em sequência', seqAj: 'Só o primeiro recebe o convite agora. Cada próximo recebe quando o anterior assinar.',
  dias: 'Validade em dias', diasAj: 'De 1 a 90 dias. Padrão: 30.', prev: 'Previsão de vencimento: ', cpfAj: 'O signatário vai confirmar este CPF para assinar.',
};

export function passo2(X) {
  const { S, ctx, vivo, campo, banner, novaLinha, linhaErros, dataFim } = X;
  const ep = S.erroPasso;
  const lista = h('div', { class: 'env-lista' + (S.seq ? ' seq' : '') });
  const anuncio = h('div', { class: 'sr-only', role: 'status' });
  const resumo = h('div', { class: 'env-resumo', role: 'alert', tabindex: '-1' });
  const msgs = h('div', { class: 'env-msgs', id: 'env-eu-msg' });
  const refs = new Map();
  const add = h('button', { class: 'btn secondary', type: 'button', id: 'env-add', onclick: () => adicionar() }, T.add);
  const eu = h('button', { class: 'btn secondary', type: 'button', id: 'env-eu', 'aria-describedby': 'env-eu-msg', onclick: () => incluirEu() }, T.eu);
  const ref = (r, i) => normName(r.nome) || `Signatário ${i + 1}`;

  /* ---- uma linha (fieldset). Erros guardados em row.e para sobreviver ao redesenho. ---- */
  function linha(r, i, n) {
    const mk = (k, rot, attrs, aj, ro) => campo(`env-${k}-${r.id}`, rot, h('input', { class: 'input', type: 'text', autocomplete: 'off', dir: 'auto', readonly: ro ? true : null, 'aria-readonly': ro ? 'true' : null, ...attrs }), aj);
    const F = {
      nome: mk('n', 'Nome', { value: r.nome }, null, r.voce),
      email: mk('e', 'E-mail', { value: r.email, inputmode: 'email', autocapitalize: 'off', spellcheck: 'false' }, null, r.voce),
      cpf: mk('c', 'CPF', { value: fmtCpf(r.cpf), inputmode: 'numeric' }, T.cpfAj, r.voce),
      papel: mk('p', 'Papel (opcional)', { value: r.papel }), /* o papel é sempre editável, inclusive na linha "Você" */
    };
    const val = { nome: () => V.sigNome(r.nome), email: () => V.sigEmail(r.email) || (dupEmails(S.sigs).includes(S.sigs.indexOf(r)) ? MSG.repetido : ''), cpf: () => V.sigCpf(r.cpf), papel: () => V.papel(r.papel) };
    for (const k of ['nome', 'email', 'cpf', 'papel']) {
      const f = F[k]; let tocou = false;
      f.set(r.e[k] || '');
      f.input.addEventListener('input', () => {
        tocou = true;
        if (k === 'cpf') mascara(f.input, r); else r[k] = f.input.value;
        if (f.input.hasAttribute('aria-invalid')) { r.e[k] = val[k](); f.set(r.e[k]); }
        if (k === 'email') atualizaAcoes();
      });
      f.input.addEventListener('blur', () => {
        if (!tocou || f.input.readOnly) return;
        if (k === 'email') marcaEmails(); else { r.e[k] = val[k](); f.set(r.e[k]); }
      });
    }
    const nome = ref(r, i);
    const b = (rot, aria, fn, extra) => h('button', { class: 'btn secondary sm ' + (extra || ''), type: 'button', 'aria-label': `${aria} ${nome}, posição ${i + 1} de ${n}`, onclick: fn }, rot);
    const up = i > 0 ? b('Subir', 'Subir', () => mover(r, -1), 'env-mover') : null;
    const down = i < n - 1 ? b('Descer', 'Descer', () => mover(r, 1), 'env-mover') : null;
    const rem = b('Remover', 'Remover', () => remover(r));
    if (n === 1) rem.disabled = true;
    refs.set(r.id, { ...F, up, down });
    return h('fieldset', { class: 'env-sig' }, h('legend', null, `Signatário ${i + 1}`, h('span', { class: 'env-pos' }, ` · ${i + 1}º`), r.voce ? h('span', { class: 'tag brand env-voce' }, 'Você') : null),
      h('div', { class: 'env-grid' }, F.nome.node, F.email.node, F.cpf.node, F.papel.node), h('div', { class: 'env-sig-acoes' }, up, down, rem));
  }
  /* máscara 000.000.000-00 só visual; o estado guarda os dígitos. O cursor fica no mesmo dígito. */
  function mascara(inp, r) {
    const antes = onlyDigits(inp.value.slice(0, inp.selectionStart == null ? inp.value.length : inp.selectionStart)).length;
    const f = fmtCpf(inp.value); r.cpf = onlyDigits(f);
    if (inp.value !== f) {
      inp.value = f;
      let c = 0; let i = 0;
      for (; i < f.length && c < antes; i++) if (/\d/.test(f[i])) c++;
      try { inp.setSelectionRange(i, i); } catch (e) { /* tipo sem seleção */ }
    }
  }
  /* e-mail repetido marca as DUAS linhas (sem diferenciar maiúsculas); linha vazia não ganha erro antes do Continuar */
  function marcaEmails() {
    S.sigs.forEach((r) => { const R = refs.get(r.id); const e = !r.email.trim() ? '' : V.sigEmail(r.email) || (dupEmails(S.sigs).includes(S.sigs.indexOf(r)) ? MSG.repetido : ''); r.e.email = e; R.email.set(e); });
  }
  function desenhar() {
    refs.clear();
    const n = S.sigs.length;
    setKids(lista, S.sigs.map((r, i) => linha(r, i, n)));
    lista.classList.toggle('seq', S.seq);
    atualizaAcoes();
  }
  function atualizaAcoes() {
    const n = S.sigs.length;
    const ja = S.sigs.some((r) => r.voce || (S.meEmail && normEmail(r.email) === S.meEmail));
    add.disabled = n >= 10; eu.disabled = n >= 10 || ja || eu.getAttribute('aria-busy') === 'true';
    if (S.euMsg) return; /* mensagem própria (perfil incompleto, erro de conta) tem prioridade */
    setKids(msgs, n >= 10 ? h('p', { class: 'help' }, T.lim) : null, ja ? h('p', { class: 'help' }, T.ja) : null);
  }
  function foca(r, nome) { const R = refs.get(r.id); if (R) focusEl(R[nome].input); }
  function adicionar() {
    if (S.sigs.length >= 10) return;
    const r = novaLinha(); S.sigs.push(r); S.euMsg = false; desenhar(); foca(r, 'nome');
  }
  function remover(r) {
    const i = S.sigs.indexOf(r); if (S.sigs.length < 2 || i < 0) return;
    S.sigs.splice(i, 1); S.euMsg = false; desenhar(); foca(S.sigs[Math.min(i, S.sigs.length - 1)], 'nome');
  }
  function mover(r, d) {
    const i = S.sigs.indexOf(r); const j = i + d;
    if (j < 0 || j >= S.sigs.length) return;
    S.sigs.splice(i, 1); S.sigs.splice(j, 0, r); desenhar();
    const R = refs.get(r.id);
    focusEl(d < 0 ? R.up || R.down : R.down || R.up); /* o botão usado; se sumiu por estar na ponta, o outro da mesma linha */
    anuncio.textContent = '';
    setTimeout(() => { anuncio.textContent = `${ref(r, j)} agora é o ${j + 1}º de ${S.sigs.length}`; }, 30);
  }
  /* "Incluir a mim": nome, e-mail e CPF vêm de sign_me (profiles), somente leitura; nada é copiado para outro lugar */
  async function incluirEu() {
    if (eu.disabled) return;
    eu.setAttribute('aria-busy', 'true'); eu.disabled = true; S.euMsg = false;
    let me;
    try { me = await ctx.api.me(); } catch (e) {
      if (!vivo()) return;
      eu.removeAttribute('aria-busy');
      const k = ctx.api.classify(e);
      if (k === 'sessao') { ctx.sessionEnded('sessaoEnvio'); return; }
      if (k === 'mfa') return;
      S.euMsg = true;
      setKids(msgs, k === 'naoconfirmado' ? [h('p', { class: 'help' }, T.semEmail), h('a', { class: 'btn secondary sm', href: '#/conta/perfil' }, T.irConta)]
        : banner('danger', T.contaErro, 'alert', h('button', { class: 'btn secondary sm', type: 'button', onclick: () => { S.euMsg = false; incluirEu(); } }, T.tentar)));
      atualizaAcoes(); return;
    }
    if (!vivo()) return;
    eu.removeAttribute('aria-busy');
    const nome = normName(me.name); const cpf = onlyDigits(me.cpf); const email = normEmail(me.email);
    S.meEmail = email;
    if (cp(nome) < 3 || !cpfOk(cpf)) {
      S.euMsg = true;
      setKids(msgs, h('p', { class: 'help' }, T.perfil), h('a', { class: 'btn secondary sm', href: '#/conta/perfil', onclick: () => X.preservar() }, T.irPerfil));
      atualizaAcoes(); return;
    }
    if (S.sigs.some((r) => normEmail(r.email) === email)) { atualizaAcoes(); return; }
    const r = novaLinha(); Object.assign(r, { voce: true, nome, email, cpf });
    S.sigs.push(r); desenhar(); foca(r, 'papel');
  }

  /* ---- ordem e validade ---- */
  const radio = (sequencial, t, aj) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'env-ordem', checked: S.seq === sequencial ? true : null, onchange: () => { S.seq = sequencial; lista.classList.toggle('seq', S.seq); } }), h('span', null, h('b', null, t), h('small', null, aj)));
  const rJuntos = radio(false, T.juntos, T.juntosAj); const rSeq = radio(true, T.seq, T.seqAj);
  const ordem = h('fieldset', { class: 'env-ordem' }, h('legend', null, T.como), h('div', { class: 'choices two' }, rJuntos, rSeq));
  const fDias = campo('env-dias', T.dias, h('input', { class: 'input', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: S.dias }), T.diasAj);
  const prev = h('p', { class: 'help env-prev' });
  const pintaPrev = () => { const e = V.dias(S.dias); prev.hidden = !!e; prev.textContent = e ? '' : T.prev + dataFim(S.dias); };
  fDias.input.addEventListener('input', () => { S.dias = fDias.input.value; if (fDias.input.hasAttribute('aria-invalid')) fDias.set(V.dias(S.dias)); pintaPrev(); });
  fDias.input.addEventListener('blur', () => fDias.set(V.dias(S.dias)));

  /* ---- validar tudo e seguir ---- */
  function validarTudo() {
    let primeiro = null;
    const dups = dupEmails(S.sigs);
    S.sigs.forEach((r, i) => {
      const e = linhaErros(r); if (!e.email && dups.includes(i)) e.email = MSG.repetido;
      r.e = e;
      const R = refs.get(r.id);
      for (const k of ['nome', 'email', 'cpf', 'papel']) { R[k].set(e[k]); if (e[k] && !primeiro) primeiro = R[k].input; }
    });
    const ed = V.dias(S.dias); fDias.set(ed); if (ed && !primeiro) primeiro = fDias.input;
    return primeiro;
  }
  function seguir(ev) {
    ev.preventDefault();
    const alvo = validarTudo();
    if (alvo) { setKids(resumo, 'Corrija os campos marcados para continuar.'); focusEl(alvo); return; }
    ctx.go('#/envio/novo/3');
  }

  desenhar(); pintaPrev();
  const form = h('form', { class: 'env-form', novalidate: true, onsubmit: seguir }, lista,
    h('div', { class: 'env-acoes' }, add, eu), msgs, ordem, h('div', { class: 'env-validade' }, fDias.node, prev), resumo, anuncio,
    h('div', { class: 'ob-actions' }, h('a', { class: 'btn secondary ob-back', href: '#/envio/novo/1' }, 'Voltar'), h('button', { class: 'btn', type: 'submit' }, 'Continuar')));
  const dupIdx = dupEmails(S.sigs)[0];
  const idx = ep && ep.idx >= 0 ? Math.min(ep.idx, S.sigs.length - 1) : -1;
  const primeiroInvalido = ep ? validarTudo() : null; /* erro vindo do servidor: marca também o que a tela já sabe recusar */
  const F0 = refs.get(S.sigs[0].id);
  return {
    nodes: [h('section', { class: 'card ob-card' }, form)],
    foca: { sig: F0.nome.input, ordem: rJuntos.querySelector('input'), add, dias: fDias.input, linha: idx >= 0 ? refs.get(S.sigs[idx].id).nome.input : primeiroInvalido, dup: dupIdx >= 0 ? refs.get(S.sigs[dupIdx].id).email.input : primeiroInvalido },
    validar: () => { validarTudo(); },
  };
}
