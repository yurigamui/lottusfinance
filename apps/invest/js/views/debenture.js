/* Detalhe da debênture (#/debenture/<series_id>), dentro da casca. Uma chamada (invest_serie). O front não soma nem recalcula: desenha o que o servidor devolveu.
   Estados: carregando (esqueleto), erro (Tentar de novo), não encontrada (forbidden uniforme do servidor), vazio por parte, sucesso; sem permissão e sessão são do roteador/saída. */
import { h, setKids, setTitle, focusEl } from '../lib/ui.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { montarCasca, limparSeletor, atualizarPerfil, destruirCasca } from '../lib/casca.js?v=b11646b22e';
import { getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { textoErro } from '../lib/textos-painel.js?v=b11646b22e';
import { TXD } from '../lib/textos-debenture.js?v=b11646b22e';
import { dataBr, dataIso } from '../lib/painel-fmt.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';
import * as P from './debenture-partes.js?v=b11646b22e';

const idDe = (rota) => { const m = /^#\/debenture\/([0-9a-f-]{36})$/.exec(rota || ''); return m ? m[1] : ''; };

export const debenture = {
  render(ctx) {
    setTitle(TXD.titulo);
    const page = montarCasca(ctx, 'painel');
    limparSeletor();
    const id = idDe(ctx.route);
    let dead = false; let seq = 0; let codigo = null; let ro = null; let graf = null;
    const sub = h('p', { class: 'page-sub' });
    const h1 = h('h1', { class: 'page-title', tabindex: '-1' }, TXD.titulo);
    const voltar = h('a', { class: 'btn secondary dbt-voltar', href: '#/painel' }, TXD.voltar);
    const corpo = h('div', { class: 'painel', 'aria-busy': 'true' });
    setKids(page, h('div', { class: 'page-head' }, h1, sub), voltar, corpo);

    function limparGrafico() { if (ro) { ro.disconnect(); ro = null; } if (graf) { graf.destruir(); graf = null; } }

    function mensagem(r, naoAchou) {
      corpo.removeAttribute('aria-busy');
      limparGrafico();
      if (naoAchou) { setTitle(TXD.naoEncontradaTitulo); setKids(h1, TXD.naoEncontradaTitulo); setKids(sub); setKids(corpo, h('div', { class: 'card painel-erro' }, h('p', { class: 'iv-lead' }, TXD.naoEncontrada))); return; }
      setKids(corpo, h('div', { class: 'card painel-erro' },
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, textoErro(r)),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => { carregar(); focusEl(h1); } }, TXD.tentar)))));
    }

    async function carregar() {
      const meu = ++seq;
      limparGrafico();
      corpo.setAttribute('aria-busy', 'true');
      setKids(corpo, h('p', { class: 'iv-lead', role: 'status' }, TXD.carregando), ...P.esqueleto());
      if (!getPerfil()) ctx.api.me().then((m) => { if (!dead && m.kind === 'ok' && !m.me.pending.length) { setPerfil(m.me); atualizarPerfil(); } });
      const r = await ctx.api.serie(id);
      if (dead || meu !== seq) return;
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.kind === 'terms_pending') { setTermos([], ctx.route); ctx.replace('#/termos'); return; }
      if (r.kind === 'mfa_required') { destruirCasca(); codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace(ctx.route); } }); return; }
      if (r.kind === 'forbidden') { mensagem(r, true); return; }
      if (r.kind !== 'ok') { mensagem(r.kind === 'terms_unavailable' || r.kind === 'rede' ? r : { kind: 'invalido' }, false); return; }
      mostrar(r.data);
    }

    function mostrar(d) {
      const nome = d.serie.emission + ' · ' + d.serie.series;
      setTitle(nome);
      setKids(h1, nome);
      const dt = dataBr(d.asOf);
      setKids(sub, d.serie.fund, dt ? [d.serie.fund ? ' · ' : null, TXD.posicaoEm + ' ', h('time', { datetime: dataIso(d.asOf) }, dt)] : null);
      const novo = () => carregar();
      graf = P.historico(d.history, novo);
      const partes = [P.resumo(d), graf.el, P.aportes(d.subscriptions, d.truncated.subscriptions, novo), P.resgates(d.redemptions, d.truncated.redemptions, novo), P.juros(d.interest, d.truncated.interest, novo)];
      corpo.removeAttribute('aria-busy');
      setKids(corpo, ...partes);
      if (graf.caixa && typeof ResizeObserver === 'function') {
        let ultimo = 0;
        ro = new ResizeObserver(() => { const w = graf.caixa.clientWidth; if (w && w !== ultimo) { ultimo = w; graf.desenhar(); } });
        ro.observe(graf.caixa);
      } else if (graf.caixa) graf.desenhar();
    }

    carregar();

    return () => { dead = true; seq++; limparGrafico(); if (codigo) { codigo.stop(); codigo = null; } };
  },
};
