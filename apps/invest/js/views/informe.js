/* Informe de rendimentos (#/informe), dentro da casca. Uma chamada (invest_informe) por escolha de ano ou fundo. O front não soma nem calcula: desenha o que o servidor devolveu.
   Estados: carregando, vazio (ano sem saldo nem movimento), erro, sucesso; sem permissão é do roteador. O aviso "documento informativo, sem valor fiscal oficial" fica sempre visível.
   Toda troca de seletor vai primeiro ao esqueleto; resposta de uma escolha superada ou com eco diferente do pedido é descartada. */
import { h, setKids, setTitle, focusEl } from '../lib/ui.js?v=b46852538b';
import { alertBox } from '../lib/campos.js?v=b46852538b';
import { montarCasca, seletorFundos, temSeletor, sincronizarSeletor, limparSeletor, atualizarPerfil, destruirCasca } from '../lib/casca.js?v=b46852538b';
import { getFundoSelecionado, setFundoSelecionado, getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b46852538b';
import { setAviso } from '../lib/aviso.js?v=b46852538b';
import { TX, textoErro } from '../lib/textos-painel.js?v=b46852538b';
import { TXI } from '../lib/textos-informe.js?v=b46852538b';
import { mostrarCodigo } from './codigo.js?v=b46852538b';
import * as P from './informe-partes.js?v=b46852538b';

const PRIMEIRO_ANO = 2020;
/* ano corrente pela data de Brasília (o servidor também usa a data de Brasília; perto da virada o relógio do aparelho pode estar em outro ano) */
function anoBrasilia() {
  try { const a = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date())); if (Number.isInteger(a) && a >= PRIMEIRO_ANO) return a; } catch (e) { /* cai no ano local */ }
  return new Date().getFullYear();
}
let anoEscolhido = null; /* só nesta aba e só em memória */

export const informe = {
  render(ctx) {
    setTitle(TXI.titulo);
    const page = montarCasca(ctx, 'informe');
    let dead = false; let seq = 0; let codigo = null;
    const atual = anoBrasilia();
    const anos = []; for (let a = atual; a >= PRIMEIRO_ANO; a--) anos.push(a);
    const padrao = atual;
    if (anoEscolhido === null || !anos.includes(anoEscolhido)) anoEscolhido = anos.includes(atual - 1) ? atual - 1 : atual; /* padrão: último ano fechado */
    const selAno = h('select', { class: 'input input-sel', id: 'sel-ano', name: 'sel-ano' }, ...anos.map((a) => h('option', { value: String(a) }, String(a))));
    selAno.value = String(anoEscolhido);
    const btn = h('button', { class: 'btn secondary', type: 'button', hidden: true }, TXI.imprimir);
    btn.addEventListener('click', () => { if (!dead) window.print(); });
    const h1 = h('h1', { class: 'page-title', tabindex: '-1' }, TXI.titulo);
    const sub = h('p', { class: 'page-sub' });
    const aviso = h('p', { class: 'iv-alert info inf-aviso', role: 'note' }, TXI.aviso);
    const filtros = h('div', { class: 'evo-filtros inf-filtros' }, h('div', { class: 'field' }, h('label', { for: 'sel-ano' }, TXI.ano), selAno), h('div', { class: 'inf-acoes' }, btn));
    const corpoEl = h('div', { class: 'inf', 'aria-busy': 'true' });
    setKids(page, h('div', { class: 'page-head' }, h1, sub), aviso, filtros, corpoEl);
    selAno.addEventListener('change', () => { if (dead) return; anoEscolhido = Number(selAno.value); carregar(); });

    function erroGlobal(r) {
      corpoEl.removeAttribute('aria-busy'); btn.hidden = true;
      setKids(corpoEl, h('div', { class: 'card painel-erro' }, h('div', { class: 'iv-msg', role: 'alert' }, alertBox('err', h('span', null, textoErro(r)),
        h('button', { class: 'btn secondary', type: 'button', onclick: () => { carregar(); focusEl(h1); } }, TX.tentar)))));
    }

    async function carregar() {
      const meu = ++seq; const id = getFundoSelecionado(); const ano = anoEscolhido;
      btn.hidden = true; corpoEl.setAttribute('aria-busy', 'true');
      setKids(corpoEl, h('p', { class: 'iv-lead', role: 'status' }, TXI.carregando), ...P.esqueleto());
      setKids(sub);
      if (!getPerfil()) ctx.api.me().then((m) => { if (!dead && m.kind === 'ok' && !m.me.pending.length) { setPerfil(m.me); atualizarPerfil(); } });
      const r = await ctx.api.informe({ year: ano, funder: id });
      if (dead || meu !== seq) return;
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.kind === 'invalid_year' && ano !== padrao - 1 && anos.includes(padrao - 1)) { anoEscolhido = padrao - 1; selAno.value = String(anoEscolhido); return carregar(); } /* ano fora do que o servidor aceita: volta ao último ano fechado, uma tentativa */
      if (r.kind === 'forbidden') {
        if (id) { setFundoSelecionado(null); return carregar(); } /* fundo velho: uma tentativa sem filtro */
        setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return;
      }
      if (r.kind === 'terms_pending') { setTermos([], '#/informe'); ctx.replace('#/termos'); return; }
      if (r.kind === 'mfa_required') { destruirCasca(); codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace('#/informe'); } }); return; }
      if (r.kind !== 'ok' || (r.data.selected || null) !== (id || null) || r.data.year !== ano) { erroGlobal(r.kind === 'ok' ? { kind: 'invalido' } : r); return; }
      mostrar(r.data, id);
    }

    function mostrar(d, id) {
      if (d.funds.length > 1) {
        if (!temSeletor()) seletorFundos({ funds: d.funds, selecionado: id, todos: TX.todosFundos, rotulo: TX.fundo, onChange: (novo) => { if (dead) return; setFundoSelecionado(novo); carregar(); } });
      } else limparSeletor();
      sincronizarSeletor(id);
      const multi = d.funds.length > 1 && !id;
      const nomeSel = id ? (d.funds.find((f) => f.id === id) || {}).name : (d.funds.length === 1 ? d.funds[0].name : '');
      setKids(sub, TXI.periodo(d.year, d.period.to, d.period.partial));
      corpoEl.removeAttribute('aria-busy');
      const kids = [P.cabecalhoImpressao({ nome: nomeSel || (multi ? TX.todosFundos : ''), per: d.period, ano: d.year, asOf: d.asOf })];
      if (d.period.partial) kids.push(h('p', { class: 'iv-alert info' }, TXI.periodoParcial(d.period.to)));
      if (!d.series.length) { kids.push(h('p', { class: 'iv-info' }, TXI.vazio)); setKids(corpoEl, ...kids); btn.hidden = false; return; }
      const fundos = []; for (const s of d.series) if (!fundos.some((f) => f.fundId === s.fundId)) fundos.push({ fundId: s.fundId, fund: s.fund });
      for (const f of fundos) {
        const total = d.fundTotals.find((t) => t.fundId === f.fundId);
        kids.push(P.secaoFundo({ fundo: f.fund, series: d.series.filter((s) => s.fundId === f.fundId), total: total || d.totals, per: d.period, multi }));
      }
      if (multi || d.truncated) kids.push(h('article', { class: 'card inf-total' }, h('h2', { class: 'iv-h2' }, TXI.totalGeral), ...P.corpo(d.totals, d.period)));
      if (d.truncated && Number.isFinite(Number(d.limit))) kids.push(h('p', { class: 'help' }, TXI.truncou(Number(d.limit))));
      kids.push(h('p', { class: 'help' }, TXI.notaRegistro));
      kids.push(h('p', { class: 'inf-print-aviso' }, TXI.aviso));
      setKids(corpoEl, ...kids);
      btn.hidden = false;
    }

    carregar();
    return () => { dead = true; seq++; if (codigo) { codigo.stop(); codigo = null; } };
  },
};
