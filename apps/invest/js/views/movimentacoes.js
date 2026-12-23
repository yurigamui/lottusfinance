/* Lottus Invest: Movimentações (#/movimentacoes), dentro da casca. Extrato de aportes, resgates e juros do investidor, com filtros (fundo, série, tipo, período),
   paginação, exportação CSV e impressão. Uma chamada (invest_movimentos) por escolha; o front não soma nem recalcula: desenha o que o servidor devolveu.
   Estados: carregando, vazio (sem movimentos / filtro sem resultado), erro, sucesso; sem permissão é do roteador e do 'forbidden' do servidor.
   Toda troca de filtro vai primeiro ao esqueleto; resposta de uma escolha superada é descartada. */
import { h, setKids, setTitle, focusEl } from '../lib/ui.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { montarCasca, seletorFundos, temSeletor, sincronizarSeletor, limparSeletor, atualizarPerfil, destruirCasca } from '../lib/casca.js?v=b11646b22e';
import { getFundoSelecionado, setFundoSelecionado, getMovFiltro, setMovFiltro, limparMovFiltro, getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { TX, textoErro } from '../lib/textos-painel.js?v=b11646b22e';
import { TXM } from '../lib/textos-movimentacoes.js?v=b11646b22e';
import { dataBr } from '../lib/painel-fmt.js?v=b11646b22e';
import { montarCsv, baixarCsv } from '../lib/csv.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';
import * as P from './movimentacoes-partes.js?v=b11646b22e';

const POR_PAGINA = 25;
const EXPORT_LOTE = 100;
const EXPORT_MAX = 2000;
const campo = (id, rotulo, ctl, extra) => h('div', { class: 'field' }, h('label', { for: id }, rotulo), ctl, extra || null);

export const movimentacoes = {
  render(ctx) {
    setTitle(TXM.titulo);
    const page = montarCasca(ctx, 'movimentacoes');
    let dead = false; let seq = 0; let codigo = null; let seqExp = 0;
    let funds = []; let ultimo = null; /* ultimo: { id, serie, tipo, de, ate } do que está na tela (CSV e impressão usam o mesmo filtro) */
    const sub = h('p', { class: 'page-sub' });
    const h1 = h('h1', { class: 'page-title', tabindex: '-1' }, TXM.titulo);
    const selSerie = h('select', { class: 'input input-sel', id: 'mov-serie', name: 'mov-serie' });
    const selTipo = h('select', { class: 'input input-sel', id: 'mov-tipo', name: 'mov-tipo' }, ...TXM.tipos.map(([v, t]) => h('option', { value: v }, t)));
    const inDe = h('input', { class: 'input', id: 'mov-de', name: 'mov-de', type: 'date' });
    const inAte = h('input', { class: 'input', id: 'mov-ate', name: 'mov-ate', type: 'date' });
    const aviso = h('p', { class: 'help mov-aviso', id: 'mov-aviso', role: 'alert' });
    const btnLimpar = h('button', { class: 'btn secondary', type: 'button' }, TXM.limpar);
    const btnCsv = h('button', { class: 'btn secondary', type: 'button', disabled: true }, TXM.exportar);
    const btnImp = h('button', { class: 'btn secondary', type: 'button', disabled: true }, TXM.imprimir);
    const msg = h('p', { class: 'mov-msg', role: 'status' });
    const estado = h('p', { class: 'mov-estado', role: 'status', 'aria-live': 'polite' });
    const filtros = h('div', { class: 'mov-filtros no-print' }, campo('mov-serie', TXM.serie, selSerie), campo('mov-tipo', TXM.tipo, selTipo), campo('mov-de', TXM.de, inDe), campo('mov-ate', TXM.ate, inAte));
    const acoes = h('div', { class: 'mov-acoes no-print' }, btnLimpar, btnCsv, btnImp);
    const impCab = h('div', { class: 'mov-print-cab' });
    const corpo = h('div', { class: 'mov', 'aria-busy': 'true' });
    setKids(page, h('div', { class: 'page-head' }, h1, sub), impCab, filtros, aviso, acoes, msg, corpo);

    const f0 = getMovFiltro();
    selTipo.value = f0.tipo; inDe.value = f0.de; inAte.value = f0.ate;

    const filtroAtivo = () => { const f = getMovFiltro(); return !!(f.serie || f.tipo || f.de || f.ate); };
    const periodoOk = () => { const f = getMovFiltro(); return !(f.de && f.ate && f.de > f.ate); };
    const aplicar = (p) => { if (dead) return; setMovFiltro({ ...p, pagina: 0 }); carregar(); };
    selSerie.addEventListener('change', () => aplicar({ serie: selSerie.value || null }));
    selTipo.addEventListener('change', () => aplicar({ tipo: selTipo.value }));
    const mudouData = () => {
      if (dead) return;
      setMovFiltro({ de: inDe.value, ate: inAte.value, pagina: 0 });
      carregar();
    };
    inDe.addEventListener('change', mudouData); inAte.addEventListener('change', mudouData);
    btnLimpar.addEventListener('click', () => { if (dead) return; limparMovFiltro(); selTipo.value = ''; inDe.value = ''; inAte.value = ''; carregar(); });
    btnImp.addEventListener('click', () => { if (typeof window.print === 'function') window.print(); });

    function subtitulo(selecionado, asOf) {
      const f = selecionado ? funds.find((x) => x.id === selecionado) : null;
      let rotulo;
      if (f) rotulo = TX.linhaFundo(f.name, '');
      else if (funds.length === 1) rotulo = TX.linhaFundo(funds[0].name, '');
      else if (funds.length > 1) rotulo = TX.linhaTodos('');
      else { setKids(sub); return; }
      if (asOf === null) { setKids(sub, rotulo); return; }
      const d = dataBr(asOf);
      setKids(sub, rotulo, d ? [' · ', TXM.posicaoEm, ' ', h('time', { datetime: asOf }, d)] : null);
    }

    function erroGlobal(r) {
      corpo.removeAttribute('aria-busy');
      setKids(corpo, h('div', { class: 'card painel-erro' },
        h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, textoErro(r)),
          h('button', { class: 'btn secondary', type: 'button', onclick: () => { carregar(); focusEl(h1); } }, TX.tentar)))));
    }

    function pedido(id, f, offset, limit) {
      return { funder: id, series: f.serie, from: f.de || null, to: f.ate || null, tipo: f.tipo || null, limit, offset };
    }

    async function carregar() {
      const meu = ++seq;
      const id = getFundoSelecionado(); const f = { ...getMovFiltro() };
      if (!periodoOk()) { aviso.textContent = TXM.periodoInvalido; inDe.setAttribute('aria-invalid', 'true'); inAte.setAttribute('aria-invalid', 'true'); return; } /* nada é pedido ao servidor com período invertido */
      aviso.textContent = ''; inDe.removeAttribute('aria-invalid'); inAte.removeAttribute('aria-invalid');
      corpo.setAttribute('aria-busy', 'true'); msg.textContent = ''; btnCsv.disabled = true; btnImp.disabled = true; ultimo = null;
      setKids(corpo, h('p', { class: 'iv-lead', role: 'status' }, TXM.carregando), ...P.esqueleto());
      subtitulo(id, null);
      if (!getPerfil()) ctx.api.me().then((m) => { if (!dead && m.kind === 'ok' && !m.me.pending.length) { setPerfil(m.me); atualizarPerfil(); } });
      const r = await ctx.api.movimentos(pedido(id, f, f.pagina * POR_PAGINA, POR_PAGINA));
      if (dead || meu !== seq) return; /* tela refeita ou outra escolha depois desta */
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.kind === 'forbidden') {
        if (f.serie) { setMovFiltro({ serie: null, pagina: 0 }); return carregar(); } /* série velha: uma tentativa sem ela */
        if (id) { setFundoSelecionado(null); return carregar(); } /* fundo velho: uma tentativa sem filtro */
        setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return;
      }
      if (r.kind === 'terms_pending') { setTermos([], '#/movimentacoes'); ctx.replace('#/termos'); return; }
      if (r.kind === 'mfa_required') {
        destruirCasca();
        codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace('#/movimentacoes'); } });
        return;
      }
      if (r.kind !== 'ok') { erroGlobal(r); return; }
      /* página além do fim (dados mudaram): volta à primeira, uma vez */
      if (!r.data.rows.length && r.data.total > 0 && f.pagina > 0) { setMovFiltro({ pagina: 0 }); return carregar(); }
      mostrar(r.data, id, f);
    }

    /* seletor de série: séries do escopo (fundo escolhido, ou todas); só aparece com 1 série ou mais */
    function seletorSerie(d, id, serie) {
      const escopo = id || (d.funds.length === 1 ? d.funds[0].id : null);
      const lista = escopo ? d.seriesList.filter((s) => s.fundId === escopo) : d.seriesList;
      const multi = !escopo && d.funds.length > 1;
      const ok = serie && lista.some((s) => s.seriesId === serie);
      if (serie && !ok) setMovFiltro({ serie: null });
      setKids(selSerie, h('option', { value: '' }, TXM.todasSeries), ...lista.map((s) => h('option', { value: s.seriesId }, multi && s.fund ? `${s.series} · ${s.fund}` : s.series)));
      selSerie.value = ok ? serie : '';
      selSerie.disabled = lista.length === 0;
    }

    function descricaoFiltros(id, f) {
      const partes = [];
      const fu = id ? funds.find((x) => x.id === id) : null;
      if (fu) partes.push(fu.name);
      if (f.serie) { const o = selSerie.selectedOptions[0]; if (o && o.value) partes.push(o.textContent); }
      if (f.tipo) { const t = TXM.tipos.find(([v]) => v === f.tipo); if (t) partes.push(t[1]); }
      if (f.de) partes.push(`${TXM.de.toLocaleLowerCase('pt-BR')} ${dataBr(f.de)}`);
      if (f.ate) partes.push(`${TXM.ate.toLocaleLowerCase('pt-BR')} ${dataBr(f.ate)}`);
      return partes;
    }

    function mostrar(d, id, f) {
      funds = d.funds;
      if (funds.length > 1) {
        if (!temSeletor()) seletorFundos({ funds, selecionado: id, todos: TX.todosFundos, rotulo: TX.fundo, onChange: (novo) => { if (dead) return; setFundoSelecionado(novo); setMovFiltro({ serie: null, pagina: 0 }); carregar(); } });
      } else limparSeletor();
      sincronizarSeletor(id);
      seletorSerie(d, id, f.serie);
      subtitulo(id, d.asOf);
      corpo.removeAttribute('aria-busy');
      const fa = getMovFiltro();
      ultimo = { id, serie: fa.serie, tipo: fa.tipo, de: fa.de, ate: fa.ate, asOf: d.asOf, total: d.total };
      setKids(impCab, h('h2', { class: 'mov-print-t' }, `${TXM.impressaoTitulo} · ${TXM.geradoEm} ${dataBr(d.asOf)}`), h('p', null, TXM.impressaoFiltros(descricaoFiltros(id, fa))));
      if (d.total === 0) {
        setKids(corpo, h('div', { class: 'card mov-vazio' }, h('p', { class: 'iv-info' }, filtroAtivo() ? TXM.vazioFiltro : TXM.vazio),
          filtroAtivo() ? h('button', { class: 'btn secondary no-print', type: 'button', onclick: () => btnLimpar.click() }, TXM.limpar) : null));
        return;
      }
      const multiFundo = funds.length > 1 && !id;
      const pag = P.paginacao({ total: d.total, limit: d.limit, offset: d.offset, estado, onIr: (p) => { if (dead) return; setMovFiltro({ pagina: p }); carregar().then(() => { if (!dead) focusEl(estado); }); } });
      estado.setAttribute('tabindex', '-1');
      setKids(corpo, P.resumo(d.summary), estado, ...P.lista(d.rows, multiFundo), pag);
      btnCsv.disabled = false; btnImp.disabled = false;
    }

    /* exportação: busca TODAS as páginas do mesmo filtro (até o teto), nunca só a da tela */
    btnCsv.addEventListener('click', async () => {
      if (dead || !ultimo || btnCsv.disabled) return;
      const meu = ++seqExp; const u = { ...ultimo };
      btnCsv.disabled = true; btnCsv.setAttribute('aria-busy', 'true'); msg.textContent = TXM.exportando;
      const todas = []; let falha = false; let total = u.total;
      for (let off = 0; off < Math.min(u.total, EXPORT_MAX); off += EXPORT_LOTE) {
        const r = await ctx.api.movimentos(pedido(u.id, u, off, EXPORT_LOTE));
        if (dead || meu !== seqExp) return;
        if (r.kind !== 'ok') { falha = true; break; }
        total = r.data.total; todas.push(...r.data.rows);
        if (!r.data.rows.length) break;
      }
      btnCsv.removeAttribute('aria-busy'); btnCsv.disabled = false;
      if (falha) { msg.textContent = TXM.exportarErro; return; }
      if (!todas.length) { msg.textContent = TXM.exportarVazio; return; }
      const ok = baixarCsv(TXM.arquivo(u.asOf), montarCsv(TXM.csvCab, P.linhasCsv(todas)));
      msg.textContent = !ok ? TXM.exportarErro : (total > todas.length ? TXM.exportadoParcial(todas.length, total) : TXM.exportado(todas.length));
    });

    carregar();

    return () => { dead = true; seq++; seqExp++; if (codigo) { codigo.stop(); codigo = null; } };
  },
};
