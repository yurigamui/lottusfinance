/* Seções 2.4 a 2.7: Painel (#/painel), dentro da casca. Uma chamada (invest_painel) alimenta Resumo, Posições, Próximos pagamentos e Avisos.
   O front não soma nem recalcula: mostra o que o servidor devolveu. Estados: carregando, erro (global ou só de uma parte), vazio, sucesso; sem permissão é do roteador.
   Troca de fundo: o painel antigo sai do DOM ANTES da chamada; resposta de uma troca já superada é descartada (vence a última). Nada da resposta é guardado fora do DOM. */
import { h, setKids, setTitle } from '../lib/ui.js?v=b11646b22e';
import { alertBox } from '../lib/campos.js?v=b11646b22e';
import { montarCasca, seletorFundos, temSeletor, sincronizarSeletor, limparSeletor, atualizarPerfil, destruirCasca } from '../lib/casca.js?v=b11646b22e';
import { getFundoSelecionado, setFundoSelecionado, getPerfil, setPerfil, setSemAcesso, setTermos } from '../lib/estado.js?v=b11646b22e';
import { setAviso } from '../lib/aviso.js?v=b11646b22e';
import { TX, textoErro } from '../lib/textos-painel.js?v=b11646b22e';
import { dataBr, dataIso } from '../lib/painel-fmt.js?v=b11646b22e';
import { mostrarCodigo } from './codigo.js?v=b11646b22e';
import * as P from './painel-partes.js?v=b11646b22e';

export const painel = {
  render(ctx) {
    setTitle(TX.titulo);
    const page = montarCasca(ctx, 'painel');
    let dead = false; let seq = 0; let codigo = null;
    let funds = []; /* só os ids e nomes dos fundos (para o seletor e o subtítulo) */
    const sub = h('p', { class: 'page-sub' });
    const corpo = h('div', { class: 'painel', 'aria-busy': 'true' });
    setKids(page, h('div', { class: 'page-head' }, h('h1', { class: 'page-title', tabindex: '-1' }, TX.titulo), sub), corpo);

    /* subtítulo: "Fundo: {nome} · Posição em {data}" ou "Todos os fundos · …"; data null = esqueleto (troca de fundo em andamento) */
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
          h('button', { class: 'btn secondary', type: 'button', onclick: () => carregar(getFundoSelecionado()) }, TX.tentar)))));
    }

    async function carregar(id) {
      const meu = ++seq;
      corpo.setAttribute('aria-busy', 'true');
      /* nenhum valor do fundo anterior sobrevive: os nós saem antes de qualquer espera */
      setKids(corpo, h('p', { class: 'iv-lead', role: 'status' }, TX.carregando), ...P.esqueleto());
      subtitulo(id, null);
      /* se a leitura do perfil falhou antes (topbar sem nome), tenta de novo em paralelo; só preenche o nome */
      if (!getPerfil()) ctx.api.me().then((m) => { if (!dead && m.kind === 'ok' && !m.me.pending.length) { setPerfil(m.me); atualizarPerfil(); } });
      const r = await ctx.api.painel(id);
      if (dead || meu !== seq) return; /* tela refeita ou outra troca de fundo depois desta */
      if (r.kind === 'sessao') { setAviso('sessao'); await ctx.sair({ keepReturn: true }); return; }
      if (r.kind === 'forbidden') {
        if (id) { setFundoSelecionado(null); return carregar(null); } /* id velho (fundo que ficou inativo): uma tentativa sem filtro */
        setSemAcesso('padrao'); ctx.replace('#/sem-acesso'); return;
      }
      if (r.kind === 'terms_pending') { setTermos([], '#/painel'); ctx.replace('#/termos'); return; }
      if (r.kind === 'mfa_required') {
        destruirCasca();
        codigo = mostrarCodigo(ctx, { onOk: () => { if (!dead) ctx.replace('#/painel'); } });
        return;
      }
      if (r.kind !== 'ok' || (r.data.selected || null) !== (id || null)) { erroGlobal(r.kind === 'ok' ? { kind: 'invalido' } : r); return; }
      mostrar(r.data, id);
    }

    function mostrar(d, id) {
      funds = d.funds;
      if (funds.length > 1) {
        if (!temSeletor()) seletorFundos({ funds, selecionado: id, todos: TX.todosFundos, rotulo: TX.fundo, onChange: (novo) => { if (dead) return; setFundoSelecionado(novo); carregar(novo); } });
      } else limparSeletor();
      sincronizarSeletor(id);
      const emTela = id ? funds.filter((f) => f.id === id) : funds;
      const grupos = emTela.map((f) => ({ id: f.id, nome: f.name }));
      const multi = grupos.length > 1;
      subtitulo(id, d.asOf);
      const novo = () => carregar(getFundoSelecionado());
      const partes = [];
      const av = d.notices ? P.avisos({ notices: d.notices }) : null;
      if (av) partes.push(av);
      partes.push(d.totals ? P.resumo({ grupos, totais: d.totals, multi }) : h('section', { class: 'painel-sec', 'aria-labelledby': 'h-resumo' }, h('h2', { id: 'h-resumo', class: 'iv-h2' }, TX.resumo), P.erroParte(novo)));
      const pos = d.positions
        ? P.posicoes({ grupos, linhas: d.positions, multi, truncado: d.truncated.positions, limite: d.limits.positions })
        : h('section', { class: 'painel-sec', 'aria-labelledby': 'h-pos' }, h('h2', { id: 'h-pos', class: 'iv-h2' }, TX.posicoes), P.erroParte(novo));
      const prox = d.upcoming
        ? P.proximos({ itens: d.upcoming, multi, truncado: d.truncated.upcoming, limite: d.limits.upcoming })
        : h('section', { class: 'painel-sec', 'aria-labelledby': 'h-prox' }, h('h2', { id: 'h-prox', class: 'iv-h2' }, TX.proximos), P.erroParte(novo));
      partes.push(h('div', { class: 'painel-grid' }, pos, prox));
      corpo.removeAttribute('aria-busy');
      setKids(corpo, ...partes);
    }

    carregar(getFundoSelecionado());

    return () => { dead = true; seq++; if (codigo) { codigo.stop(); codigo = null; } };
  },
};
