/* Lottus Invest: confirmação em janela modal acessível (seção 1.6).
   role=dialog + aria-modal + aria-labelledby/describedby; foco inicial em "Cancelar"; Tab e Shift+Tab ficam presos na janela;
   Esc e clique fora cancelam (menos durante a ação); o resto da página fica inerte; ao fechar, o foco volta ao gatilho.
   Só nós de texto (textContent). Devolve { fechar(), ocupado(on, rotulo) }. Quem chama fecha a janela ao sair da tela. */
import { h, focusEl } from './ui.js?v=b11646b22e';
import { busy } from './campos.js?v=b11646b22e';

let seq = 0;

/* o: { host (nó onde a janela entra), gatilho (nó que recebe o foco de volta), titulo, texto, rotuloOk, rotuloCancelar, perigo (ação destrutiva: botão em vermelho), onOk(), onCancelar() } */
export function abrirModal({ host, gatilho, titulo, texto, rotuloOk, rotuloCancelar, perigo, onOk, onCancelar }) {
  const n = ++seq;
  const idT = 'modal-t-' + n; const idD = 'modal-d-' + n;
  let fechado = false; let ocupado = false;
  const cancelar = h('button', { class: 'btn secondary lg', type: 'button' }, rotuloCancelar || 'Cancelar');
  const ok = h('button', { class: 'btn lg' + (perigo ? ' danger' : ''), type: 'button' }, rotuloOk);
  const dialog = h('div', { class: 'iv-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idT, 'aria-describedby': idD },
    h('h2', { id: idT, class: 'iv-modal-t' }, titulo),
    h('p', { id: idD, class: 'iv-lead' }, texto),
    h('div', { class: 'iv-modal-acoes' }, cancelar, ok));
  const back = h('div', { class: 'iv-modal-back' }, dialog);
  /* tudo fora da janela fica inerte: o conteúdo da tela e também o que está fora do host (link de pular, rodapé) */
  const irmaos = [...host.children, ...(host.parentElement ? [...host.parentElement.children].filter((e) => e !== host && e.tagName !== 'SCRIPT') : [])].filter((e) => e !== back);

  const fechar = () => {
    if (fechado) return;
    fechado = true;
    document.removeEventListener('keydown', tecla, true);
    irmaos.forEach((e) => e.removeAttribute('inert'));
    back.remove();
    if (gatilho && gatilho.isConnected) focusEl(gatilho);
  };
  const pedirCancelar = () => { if (ocupado) return; fechar(); if (onCancelar) onCancelar(); };
  function tecla(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); pedirCancelar(); return; }
    if (ev.key !== 'Tab') return;
    const itens = [cancelar, ok];
    const i = itens.indexOf(document.activeElement);
    ev.preventDefault();
    if (ev.shiftKey) itens[i <= 0 ? itens.length - 1 : i - 1].focus(); else itens[i < 0 || i === itens.length - 1 ? 0 : i + 1].focus();
  }
  cancelar.addEventListener('click', pedirCancelar);
  ok.addEventListener('click', () => { if (!ocupado && !fechado) onOk(); });
  back.addEventListener('click', (ev) => { if (ev.target === back) pedirCancelar(); });

  irmaos.forEach((e) => e.setAttribute('inert', ''));
  host.append(back);
  document.addEventListener('keydown', tecla, true);
  cancelar.focus();
  return {
    fechar,
    /* durante a ação: botão com aria-busy e rótulo novo; Esc e Cancelar ficam bloqueados */
    ocupado(on, rotulo) { ocupado = !!on; busy(ok, on, on ? rotulo : rotuloOk); if (on) cancelar.setAttribute('aria-disabled', 'true'); else cancelar.removeAttribute('aria-disabled'); },
  };
}
