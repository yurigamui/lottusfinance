/* Lottus Invest: confirmação de saída em janela modal, usada pela Conta (1.6) e pelo menu do avatar da casca (2.3).
   Textos iguais nos dois lugares. O modal torna inerte tudo fora dele (host = ctx.root: casca inteira, link de pular e rodapé). */
import { abrirModal } from './modal.js?v=b11646b22e';

export const TS = Object.freeze({
  titulo: 'Sair da conta?',
  texto: 'Você precisará entrar de novo para ver seus investimentos.',
  ok: 'Sair',
  saindo: 'Saindo…',
});

/* o: { gatilho (recebe o foco ao fechar), titulo, texto, rotuloOk, perigo, antes() (roda ao confirmar), acao() (async), onCancelar() }
   Devolve { fechar() }. Confirmar mostra "Saindo…" e bloqueia Esc e Cancelar até a ação terminar. */
export function abrirConfirmacao(ctx, { gatilho, titulo, texto, rotuloOk, perigo, antes, acao, onCancelar }) {
  let saindo = false; let modal = null;
  modal = abrirModal({
    host: ctx.root, gatilho, titulo, texto, rotuloOk, perigo,
    onCancelar: () => { modal = null; if (onCancelar) onCancelar(); },
    onOk: async () => {
      if (saindo) return;
      saindo = true;
      if (antes) antes();
      modal.ocupado(true, TS.saindo);
      await acao();
      saindo = false;
    },
  });
  return { fechar() { if (modal) { const m = modal; modal = null; m.fechar(); } } };
}

/* "Sair" simples: encerra a sessão neste navegador e limpa tudo do Invest, depois vai a #/entrar (ctx.sair) */
export function confirmarSaida(ctx, gatilho, { onCancelar } = {}) {
  return abrirConfirmacao(ctx, { gatilho, titulo: TS.titulo, texto: TS.texto, rotuloOk: TS.ok, onCancelar, acao: () => ctx.sair({ limpar: true }) });
}
