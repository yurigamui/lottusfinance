/* Parte 3: Evolução (#/evolucao), dentro da casca. Uma chamada (invest_evolucao) por escolha de fundo, período ou série.
   O front não soma nem recalcula: desenha o que o servidor devolveu. Estados: carregando, vazio (por fundo), erro, sucesso; sem permissão é do roteador.
   Toda troca de seletor vai primeiro ao esqueleto (nenhum valor de outra escolha sobrevive); resposta de uma escolha superada ou com eco diferente do pedido é descartada. */
import { h, setKids, setTitle, focusEl } from '../lib/ui.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { montarCasca, seletorFundos, temSeletor, sincronizarSeletor, limparSeletor, atualizarPerfil, destruirCasca } from '../lib/casca.js?v=b11646b22e';
import { getFundoSelecionado, setFundoSelecionado, getEvoFiltro, setEvoFiltro, getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { TX, textoErro } from '../lib/textos-painel.js?v=b11646b22e';
import { TXE } from '../lib/textos-evolucao.js?v=b11646b22e';
import { dataBr, dataIso } from '../lib/painel-fmt.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';
import * as P from './evolucao-partes.js?v=b11646b22e';

const campo = (id, rotulo, ctl, extra) => h('div', { class: 'field' }, h('label', { for: id }, rotulo), ctl, extra || null);

export const evolucao = {
  render(ctx) {
    setTitle(TXE.titulo);
    const page = montarCasca(ctx, 'evolucao');
    let dead = false; let seq = 0; let codigo = null; let ro = null;
    let funds = []; let graficos = [];
    const sub = h('p', { class: 'page-sub' });
    const h1 = h('h1', { class: 'page-title', tabindex: '-1' }, TXE.titulo);
    const selPeriodo = h('select', { class: 'input input-sel', id: 'sel-periodo', name: 'sel-periodo' }, ...TXE.periodos.map(([v, t]) => h('option', { value: v }, t)));
    selPeriodo.value = getEvoFiltro().periodo;
    const slotSerie = h('div', { class: 'evo-serie', hidden: true });
    const filtros = h('div', { class: 'evo-filtros' }, campo('sel-periodo', TXE.periodo, selPeriodo), slotSerie);
    const corpo = h('div', { class: 'evo', 'aria-busy': 'true' });
    setKids(page, h('div', { class: 'page-head' }, h1, sub), filtros, corpo);

    selPeriodo.addEventListener('change', () => { if (dead) return; setEvoFiltro({ periodo: selPeriodo.value }); carregar(); });

    function limparGraficos() {
      if (ro) { ro.disconnect(); ro = null; }
      for (const g of graficos) g.destruir();
      graficos = [];
    }

    function subtitulo(selecionado, asOf) {
      const f = selecionado ? funds.find((x) => x.id === selecionado) : null;
      let rotulo;
      if (f) rotulo = TX.linhaFundo(f.name, '');
      else if (funds.length === 1) rotulo = TX.linhaFundo(funds[0].name, '');
      else if (funds.length > 1) rotulo = TX.linhaTodos('');
      else { setKids(sub); return; }
      if (asOf === null) { setKids(sub, rotulo + ' · Posição em ', h('span', { class: 'skel skel-data', 'aria-hidden': 'true' })); return; }
      const d = dataBr(asOf);
      setKids(sub, rotulo, d ? [' · Posição em ', h('time', { datetime: dataIso(asOf) }, d)] : null);
    }

    function erroGlobal(r) {
      corpo.removeAttribute('aria-busy');
      setKids(corpo, h('div', { class: 'card painel-erro' },
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, textoErro(r)),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => { carregar(); focusEl(h1); } }, TX.tentar)))));
    }

    async function carregar() {
      const meu = ++seq;
      const id = getFundoSelecionado(); const { periodo, serie } = getEvoFiltro();
      limparGraficos();
      corpo.setAttribute('aria-busy', 'true');
      setKids(corpo, h('p', { class: 'iv-lead', role: 'status' }, TXE.carregando), ...P.esqueleto());
      subtitulo(id, null);
      if (!getPerfil()) ctx.api.me().then((m) => { if (!dead && m.kind === 'ok' && !m.me.pending.length) { setPerfil(m.me); atualizarPerfil(); } });
      const r = await ctx.api.evolucao({ funder: id, period: periodo, series: serie });
      if (dead || meu !== seq) return; /* tela refeita ou outra escolha depois desta */
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.kind === 'forbidden') {
        if (serie) { setEvoFiltro({ serie: null }); return carregar(); } /* série velha: uma tentativa sem ela */
        if (id) { setFundoSelecionado(null); return carregar(); } /* fundo velho: uma tentativa sem filtro */
        setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return;
      }
      if (r.kind === 'terms_pending') { setTermos([], '#/evolucao'); ctx.replace('#/termos'); return; }
      if (r.kind === 'mfa_required') {
        destruirCasca();
        codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace('#/evolucao'); } });
        return;
      }
      /* o eco precisa bater com o pedido: senão é erro, nunca dado */
      if (r.kind !== 'ok' || (r.data.selected || null) !== (id || null) || (r.data.selectedSeries || null) !== (serie || null) || r.data.period.key !== periodo) { erroGlobal(r.kind === 'ok' ? { kind: 'invalido' } : r); return; }
      mostrar(r.data, id, serie);
    }

    /* seletor de série: só com um fundo em escopo e duas séries ou mais; reconstruído só quando chega uma resposta */
    function seletorSerie(d, id, serie) {
      const escopo = id || (d.funds.length === 1 ? d.funds[0].id : null);
      const lista = escopo ? d.seriesList.filter((s) => s.fundId === escopo) : [];
      if (lista.length < 2) { slotSerie.hidden = true; setKids(slotSerie); if (serie) setEvoFiltro({ serie: null }); return; }
      const sel = h('select', { class: 'input input-sel', id: 'sel-serie', name: 'sel-serie' }, h('option', { value: '' }, TXE.todasSeries),
        ...lista.map((s) => h('option', { value: s.seriesId }, s.series + (TXE.encerrada && s.status === 'closed' ? ` (${TXE.encerrada})` : ''))));
      sel.value = serie && lista.some((s) => s.seriesId === serie) ? serie : '';
      sel.addEventListener('change', () => { if (dead) return; setEvoFiltro({ serie: sel.value || null }); carregar(); });
      setKids(slotSerie, campo('sel-serie', TXE.serie, sel, d.truncated.series && Number.isFinite(Number(d.limits.series)) ? h('p', { class: 'help' }, TXE.truncouSeries(Number(d.limits.series))) : null));
      slotSerie.hidden = false;
    }

    function mostrar(d, id, serie) {
      funds = d.funds;
      if (funds.length > 1) {
        if (!temSeletor()) seletorFundos({ funds, selecionado: id, todos: TX.todosFundos, rotulo: TX.fundo, onChange: (novo) => { if (dead) return; setFundoSelecionado(novo); setEvoFiltro({ serie: null }); carregar(); } });
      } else limparSeletor();
      sincronizarSeletor(id);
      seletorSerie(d, id, serie);
      subtitulo(id, d.asOf);
      const multi = d.blocos.length > 1;
      const feitos = d.blocos.map((b, k) => P.bloco({ b, k, multi, asOf: d.asOf, truncPontos: d.truncated.points, nPontos: d.period.points }));
      corpo.removeAttribute('aria-busy');
      setKids(corpo, ...feitos.map((f) => f.node));
      graficos = feitos.filter((f) => f.graf).map((f) => f.graf);
      for (const g of graficos) g.desenhar(true);
      if (graficos.length && typeof ResizeObserver === 'function') {
        let raf = 0;
        ro = new ResizeObserver(() => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!dead) for (const g of graficos) g.desenhar(false); }); });
        for (const g of graficos) ro.observe(g.plot);
      }
    }

    carregar();

    return () => { dead = true; seq++; limparGraficos(); if (codigo) { codigo.stop(); codigo = null; } };
  },
};
