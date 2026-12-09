#!/usr/bin/env node
// Testes do formato de documentos (docmark.js) e da paridade das cópias Partners/Sign. Sem dependências.
// Uso: node scripts/test-docmark.mjs   (código 1 se algo falhar). O check.mjs chama este arquivo.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { dirname, resolve } from 'node:path';
const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const ctx = { window: {} }; vm.runInNewContext(readFileSync(resolve(ROOT, 'apps/partners/js/docmark.js'), 'utf8'), ctx);
const DM = ctx.window.DocMark;
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.error('FALHA docmark: ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}\n   obtido:   ${JSON.stringify(a)}\n   esperado: ${JSON.stringify(b)}`);
const runs = (body) => DM.parse(DM.MARK + '\n' + body)[0].runs.map((r) => [r.t, r.b ? 'b' : '', r.i ? 'i' : '', r.u ? 'u' : ''].join('|'));

// marcador
ok(DM.isFmt('%%fmt1%%\nx') && DM.isFmt('%%fmt1%%') && DM.isFmt('%%fmt1%%\r\nx'), 'isFmt reconhece a primeira linha');
ok(!DM.isFmt(' %%fmt1%%\nx') && !DM.isFmt('x\n%%fmt1%%') && !DM.isFmt('%%fmt1%%x') && !DM.isFmt('') && !DM.isFmt(null), 'isFmt só vale na linha exata');
// inline
eq(runs('a **b** c'), ['a |||', 'b|b||', ' c|||'], 'negrito');
eq(runs('*i*'), ['i||i|'], 'itálico'); eq(runs('__u__'), ['u|||u'], 'sublinhado');
eq(runs('***x***'), ['x|b|i|'], 'aninhamento *** = negrito e itálico');
eq(runs('**a *b* c**'), ['a |b||', 'b|b|i|', ' c|b||'], 'itálico dentro de negrito');
eq(runs('__**a**__'), ['a|b||u'], 'sublinhado e negrito');
eq(runs('**sem fim'), ['**sem fim|||'], 'marca sem fechamento é texto');
eq(runs('a * b * c'), ['a * b * c|||'], 'asterisco entre espaços é texto');
eq(runs('2*3'), ['2*3|||'], 'asterisco solto é texto');
eq(runs('\\*x\\*'), ['*x*|||'], 'escape de *'); eq(runs('\\\\ \\_\\_a'), ['\\ __a|||'], 'escape de barra e _'); eq(runs('a\\b'), ['a\\b|||'], 'barra antes de letra é literal');
eq(runs('Assine: ____________'), ['Assine: ____________|||'], 'linha de sublinhados é texto'); eq(runs('snake_case_name'), ['snake_case_name|||'], 'underscore simples é texto');
// linhas
const b = DM.parse(DM.MARK + '\n# Título\n## Sub\n- item\n3. terceiro\n\n::direita:: texto\n::centro:: - lista centrada\n::esquerda:: # t\n---\n[[assinaturas]]\n\\# não\n');
eq(b.map((x) => [x.type, x.align, x.n].join(':')), ['h1:center:0', 'h2::0', 'li::0', 'ol::3', 'p::0', 'p:right:0', 'li:center:0', 'h1:left:0', 'pb::0', 'sig::0', 'p::0', 'p::0'], 'tipos e alinhamentos');
eq(b[4].runs, [], 'linha vazia = espaço (p sem runs)'); eq(b[10].runs[0].t, '# não', 'escape de prefixo de linha');
// strip e texto puro
eq(DM.strip('**a** puro'), '**a** puro', 'strip: texto puro volta idêntico');
eq(DM.strip(DM.MARK + '\n# **T**\n- *a*\n2. b\n::centro:: __c__'), 'T\n• a\n2. b\nc', 'strip: sem marcas');
const pure = '# Isso é puro\n**não é negrito**\n  recuo\r\n\n---\n[[assinaturas]]\n'; let got;
DM.render({ set textContent(v) { got = v; } }, pure); eq(got, pure, 'render: texto puro sai idêntico via textContent');
eq(DM.parse(pure).length, 1, 'parse: texto puro é um bloco só');
// edição na textarea
let r = DM.toggleInline('ola mundo', 4, 9, '**'); eq([r.value, r.s, r.e], ['ola **mundo**', 6, 11], 'negrito na seleção');
r = DM.toggleInline(r.value, r.s, r.e, '**'); eq(r.value, 'ola mundo', 'negrito alterna (remove)');
r = DM.toggleInline('x', 1, 1, '*'); eq([r.value, r.s, r.e], ['*x*', 1, 2], 'sem seleção atua na palavra sob o cursor (nunca deixa par vazio)');
r = DM.toggleInline('a  b', 2, 2, '*'); eq(r.value, 'a  b', 'sem seleção e sem palavra: nada muda');
r = DM.toggleInline('***a***', 3, 4, '*'); eq(r.value, '**a**', 'tirar itálico de negrito+itálico');
r = DM.toggleInline('**a**', 2, 3, '*'); eq(r.value, '***a***', 'itálico sobre negrito');
r = DM.setLine('a\nb\nc', 0, 3, 'ol'); eq(r.value, '1. a\n2. b\nc', 'lista numerada nas linhas selecionadas');
r = DM.setLine(r.value, r.s, r.e, 'ol'); eq(r.value, 'a\nb\nc', 'lista numerada alterna');
r = DM.setLine('# t', 0, 0, 'c'); eq(r.value, '::centro:: # t', 'alinhar mantém o tipo'); r = DM.setLine(r.value, 0, 0, 'c'); eq(r.value, '# t', 'alinhar alterna');
r = DM.setLine(DM.MARK + '\nx', 0, 12, 'h2'); eq(r.value, DM.MARK + '\n## x', 'não mexe na linha do marcador');
// formatação depois de alinhamento/tipo: a marca envolve só o texto
const pf = (v, kind, inl) => { const x = DM.setLine(v, 0, v.length, kind); return DM.toggleInline(x.value, x.s, x.e, inl).value; };
eq(pf('Olá', 'c', '**'), '::centro:: **Olá**', 'centralizar + negrito'); eq(pf('Olá', 'h1', '**'), '# **Olá**', 'título + negrito');
eq(pf('Olá', 'ul', '**'), '- **Olá**', 'lista + negrito'); eq(pf('Olá', 'ol', '*'), '1. *Olá*', 'lista numerada + itálico');
{ let x = DM.setLine('texto', 0, 5, 'c'); x = DM.setLine(x.value, x.s, x.e, 'h1'); x = DM.setLine(x.value, x.s, x.e, 'ul'); x = DM.toggleInline(x.value, x.s, x.e, '__'); eq(x.value, '::centro:: - __texto__', 'centralizar + título + lista + sublinhado'); }
r = DM.toggleInline('::centro:: - __texto__', 0, 22, '__'); eq(r.value, '::centro:: - texto', 'sublinhado alterna com prefixo');
// várias linhas: a marca vai linha a linha, sem o prefixo, e a seleção continua valendo para o segundo clique e o Ctrl+Z
const all = (v, m) => DM.toggleInline(v, 0, v.length, m);
r = all('Linha um\nLinha dois', '**'); eq(r.value, '**Linha um**\n**Linha dois**', '2 linhas: negrito linha a linha');
{ const v = 'a\nb\nc'; let x = all(v, '*'); eq(x.value, '*a*\n*b*\n*c*', '3 linhas: itálico'); x = DM.toggleInline(x.value, x.s, x.e, '*'); eq(x.value, v, '3 linhas: segundo clique remove em todas'); }
{ let x = DM.setLine('Linha um\nLinha dois', 0, 17, 'c'); x = DM.setLine(x.value, x.s, x.e, 'ul'); x = DM.toggleInline(x.value, x.s, x.e, '**'); eq(x.value, '::centro:: - **Linha um**\n::centro:: - **Linha dois**', 'centro + lista + negrito em 2 linhas'); x = DM.toggleInline(x.value, x.s, x.e, '**'); eq(x.value, '::centro:: - Linha um\n::centro:: - Linha dois', 'e remove'); }
r = all('# Título\n- item\n3. numerada\n::direita:: texto', '__'); eq(r.value, '# __Título__\n- __item__\n3. __numerada__\n::direita:: __texto__', 'prefixos mistos');
r = all('a\n\nb', '**'); eq(r.value, '**a**\n\n**b**', 'linha vazia no meio é ignorada');
r = DM.toggleInline(DM.MARK + '\nx\ny', 0, 12, '**'); eq(r.value, DM.MARK + '\n**x**\n**y**', 'linha do marcador é ignorada');
r = DM.toggleInline('um dois tres\nquatro cinco seis\nsete oito nove', 3, 33, '**'); eq(r.value, 'um **dois tres**\n**quatro cinco seis**\n**se**te oito nove', 'começa no meio da linha 1 e termina no meio da linha 3');
r = DM.toggleInline('**a** b\n**c**', 0, 13, '**'); eq(r.value, '**a b**\n**c**', 'misto: aplica em todas sem duplicar marcas');
r = DM.toggleInline('**ab cd**', 3, 7, '**'); eq(r.value, '**a**b cd', 'tirar negrito de parte de um trecho em negrito');
r = DM.toggleInline('a *b* c', 0, 7, '*'); eq(r.value, '*a b c*', 'itálico sobre trecho com itálico no meio não deixa marcas soltas');
// escape de valores com quebra de linha (o banco escapa "- ", "n. ", "---" e "[[" no começo das linhas do valor)
eq(DM.parse(DM.MARK + '\n\\- a\n1\\. b\n\\---\n\\[[assinaturas]]\n\\# t').map((b) => b.type + ':' + b.runs.map((x) => x.t).join('')), ['p:- a', 'p:1. b', 'p:---', 'p:[[assinaturas]]', 'p:# t'], 'escapes de começo de linha viram texto');
// variáveis {{nome}}: blocos atômicos (A1)
const V = '{{cedente_razao}}', V2 = '{{valor_total}}', fm = (t) => DM.MARK + '\n' + t;
const vc = (t) => (t.match(/\{\{[a-z_]+\}\}/g) || []).join(',');
r = DM.toggleInline('Cedente: ' + V, 0, 7, '**'); eq(r.value, '**Cedente**: ' + V, 'A1: negrito na palavra antes da variável não escapa o _');
r = DM.toggleInline('Cedente: ' + V, 0, 7 + 2 + V.length, '**'); eq(r.value, '**Cedente: ' + V + '**', 'A1: seleção da linha toda com variável');
r = DM.toggleInline(V, 0, V.length, '**'); eq(r.value, '**' + V + '**', 'A1: linha só com variável');
r = DM.toggleInline(V, 0, V.length, '__'); eq(r.value, '__' + V + '__', 'A1: sublinhado em variável'); r = DM.toggleInline(r.value, r.s, r.e, '__'); eq(r.value, V, 'A1: sublinhado alterna');
r = DM.toggleInline(V, 0, V.length, '*'); eq(r.value, '*' + V + '*', 'A1: itálico em variável');
r = DM.toggleInline('a ' + V + ' b ' + V2 + ' c', 0, 100, '**'); eq(r.value, '**a ' + V + ' b ' + V2 + ' c**', 'A1: duas variáveis');
r = DM.toggleInline('x ' + V + ' y', 5, 8, '**'); eq(r.value, 'x **' + V + '** y', 'A1: seleção que corta a variável ao meio a inclui inteira');
r = DM.toggleInline('x ' + V + ' y', 4, 5, '*'); eq(r.value, 'x *' + V + '* y', 'A1: seleção dentro da variável');
r = DM.toggleInline('x ' + V, 3, 3, '**'); eq(r.value, 'x **' + V + '**', 'A1: cursor dentro da variável atua nela');
r = DM.toggleInline('**' + V + '**', 3, 6, '**'); eq(r.value, V, 'A1: remove negrito de variável');
r = DM.toggleInline('1 ' + V + '\n2 ' + V2 + '\nok', 0, 100, '**'); eq(r.value, '**1 ' + V + '**\n**2 ' + V2 + '**\n**ok**', 'A1: multilinha com variáveis');
r = DM.toggleInline('Linha ' + V + '\n' + V2 + ' fim', 4, 24, '*'); eq(vc(r.value), V + ',' + V2, 'A1: multilinha cortando variáveis: variáveis intactas');
eq(DM.setLine('Cedente: ' + V, 0, 5, 'h1').value, '# Cedente: ' + V, 'A1: título com variável');
for (const [kind, pre] of [['h1', '# '], ['ul', '- '], ['c', '::centro:: ']]) { const x = DM.setLine('Cedente: ' + V, 0, 3, kind); eq(DM.toggleInline(x.value, 0, 40, '**').value, pre + '**Cedente: ' + V + '**', 'A1: ' + kind + ' + negrito com variável'); }
r = DM.toggleInline('::centro:: - Cedente: ' + V, 0, 30, '__'); eq(r.value, '::centro:: - __Cedente: ' + V + '__', 'A1: prefixos + variável');
eq(runs('**' + V + '**'), [V + '|b||'], 'A1: parse: variável em negrito');
eq(runs('{{a__b}} e {{a_b}}'), ['{{a__b}} e {{a_b}}|||'], 'A1: __ dentro de chave não é marca (chave inválida é texto)');
eq(runs('__{{cedente_razao}}__ x_y'), ['{{cedente_razao}}|||u', ' x_y|||'], 'A1: _ dentro da variável não abre marca');
eq(runs('{{a_b}} *x* {{c_d}}'), ['{{a_b}} |||', 'x||i|', ' {{c_d}}|||'], 'A1: variável antes e depois de marca');
eq(runs('{{a_*b}}'), ['{{a_*b}}|||'], 'A1: chave inválida com * não interpreta');
eq(DM.strip(fm('**Cedente**: ' + V)), 'Cedente: ' + V, 'A1: strip mantém a variável literal');
// M1: valor vazio chega como U+200B; espaços nas pontas já saíram no servidor
eq(runs('*\u200b* a'), [' a|||'], 'M1: par com valor vazio some'); eq(runs('__\u200b__ a'), [' a|||'], 'M1: sublinhado vazio some'); eq(runs('**\u200b**'), [], 'M1: negrito vazio some');
eq(runs('**Nome: Acme**'), ['Nome: Acme|b||'], 'M1: valor aparado dentro de **'); eq(DM.strip(fm('Nome: \u200b')), 'Nome: ', 'M1: strip descarta U+200B');
// simulação do _render do servidor (mesmas regras da migração) para testar de ponta a ponta
const sim = (src, map) => {
  const f = DM.isFmt(src); let r = src;
  for (const [k, v0] of Object.entries(map)) {
    let v = v0;
    if (v === null) v = '[a preencher]';
    else if (f) {
      v = v.replace(/^\s+|\s+$/g, '').replace(/([\\*_#:])/g, '\\$1').replace(/(^|\n)([-.[])/g, '$1\\$2').replace(/(\d)\. /g, '$1\\. ');
      if (v === '') v = '\u200b';
    }
    r = r.split('{{' + k + '}}').join(v);
  }
  return r.replace(/\{\{[a-z_]+\}\}/g, '[a preencher]');
};
const visOf = (t) => DM.parse(t).map((x) => x.runs.map((y) => y.t).join('')).join('\n');
{
  const m = { cedente_razao: 'Acme Ltda', valor_total: 'R$ 1.000,00' };
  eq(visOf(sim(fm('**Cedente**: ' + V), m)), 'Cedente: Acme Ltda', 'A1 ponta a ponta: variável substituída após negrito');
  eq(visOf(sim(fm('**Nome: {{n}}**'), { n: ' Acme ' })), 'Nome: Acme', 'M1 ponta a ponta: espaços nas pontas');
  eq(visOf(sim(fm('x *{{a}}* y __{{a}}__ z **{{a}}**'), { a: '' })), 'x  y  z ', 'M1 ponta a ponta: valor vazio sem asteriscos');
  eq(DM.parse(sim(fm('{{a}}{{b}}'), { a: '-', b: ' x' })).map((b) => b.type + ':' + b.runs.map((y) => y.t).join('')), ['p:-x'], 'B1: "-" + " x" não vira lista');
  eq(DM.parse(sim(fm('{{a}}{{b}}'), { a: '1', b: '. x' })).map((b) => b.type + ':' + b.runs.map((y) => y.t).join('')), ['p:1. x'], 'B1: "1" + ". x" não vira numerada');
  eq(DM.parse(sim(fm('{{a}}{{b}}'), { a: '-', b: '--' })).map((b) => b.type + ':' + b.runs.map((y) => y.t).join('')), ['p:---'], 'B1: "-" + "--" não vira quebra de página');
  eq(DM.parse(sim(fm('{{a}}{{b}}'), { a: '1', b: '2. x' })).map((b) => b.type), ['p'], 'B1: "1" + "2. x" não vira numerada');
  eq(sim('{{a}} y', { a: ' x ' }), ' x  y', 'sem marcador: valor intacto (sem trim)');
}
// fuzz determinístico: sequências aleatórias de botões e seleções nunca deixam marca literal nem alteram o texto visível
{
  let seed = 20261204; const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  const W = ['Olá', 'mundo', 'cláusula', 'R$ 1.000,00', 'contrato', 'a', 'b c', '(x)', 'Acme', 'foo-bar', '12/03', V, V2, 'ced ' + V, V + ' e ' + V2, V + V2, V2 + ' fim'], PRE = ['', '', '', '# ', '## ', '- ', '1. ', '::centro:: ', '::direita:: - ', '::justificado:: # '];
  const BTN = ['b', 'i', 'u', 'h1', 'h2', 'ul', 'ol', 'c', 'r', 'j', 'l'], INL = { b: '**', i: '*', u: '__' };
  const vis = (v) => DM.parse(v).map((x) => x.runs.map((y) => y.t).join('')).join('\n');
  const t0 = performance.now(); let seqs = 0, badLit = 0, badTxt = 0, badVar = 0, badSim = 0, shown = 0;
  const MAPS = [{ cedente_razao: 'Acme Ltda', valor_total: 'R$ 1.000,00' }, { cedente_razao: ' Acme ', valor_total: '' }, { cedente_razao: '', valor_total: '   ' }, { cedente_razao: '-', valor_total: '--' }, { cedente_razao: '1', valor_total: '. x' }, { cedente_razao: null, valor_total: '2. y' }];
  for (; seqs < 6000; seqs++) {
    const nl = 1 + rnd(5); let v = Array.from({ length: nl }, () => (rnd(6) === 0 ? '' : PRE[rnd(PRE.length)] + Array.from({ length: 1 + rnd(4) }, () => W[rnd(W.length)]).join(' '))).join('\n');
    v = DM.ensure(v); const base = vis(v), vars0 = vc(v), mp = MAPS[rnd(MAPS.length)]; let cur = null;
    for (let st = 0; st < 6; st++) {
      let s = rnd(v.length + 1), e = rnd(v.length + 1); if (e < s) [s, e] = [e, s]; if (rnd(5) === 0) e = s; if (cur && rnd(2)) { s = cur.s; e = cur.e; }
      if (rnd(4) === 0) { s = 0; e = v.length; }
      const k = BTN[rnd(BTN.length)], out = INL[k] ? DM.toggleInline(v, s, e, INL[k]) : DM.setLine(v, s, e, k);
      v = out.value; cur = { s: out.s, e: out.e };
      const lit = DM.parse(v).some((b) => b.runs.some((x) => /[*_]/.test(x.t.replace(/\{\{[a-z_]+\}\}/g, ''))));
      if (lit) { badLit++; if (shown++ < 3) console.error('fuzz literal: ' + JSON.stringify(v)); }
      if (vc(v) !== vars0 || /\\[{}]|\{\{[a-z]*[*\\][^}]*\}\}/.test(v)) { badVar++; if (shown++ < 3) console.error('fuzz variável alterada: ' + JSON.stringify(v)); }
      const sm = sim(v, mp);
      if (/\{\{/.test(sm) || DM.parse(sm).some((b) => b.runs.some((x) => /[*_]/.test(x.t)))) { badSim++; if (shown++ < 3) console.error('fuzz substituição: ' + JSON.stringify(v) + ' -> ' + JSON.stringify(sm)); }
      if (vis(v) !== base) { badTxt++; if (shown++ < 3) console.error('fuzz texto mudou: ' + JSON.stringify(v)); }
    }
  }
  const ms = performance.now() - t0;
  ok(badLit === 0, `fuzz: ${badLit} resultados com * ou _ literais (de ${seqs} sequências)`); ok(badVar === 0, `fuzz: ${badVar} resultados com variável alterada ou escapada`); ok(badSim === 0, `fuzz: ${badSim} resultados com {{ ou marca literal após a substituição simulada`); ok(badTxt === 0, `fuzz: ${badTxt} resultados com texto visível alterado`); ok(ms < 5000, `fuzz: ${seqs} sequências em ${ms.toFixed(0)} ms (limite 5000)`);
}
eq(DM.ensure('x'), DM.MARK + '\nx', 'ensure acrescenta o marcador'); eq(DM.ensure(DM.MARK + '\nx'), DM.MARK + '\nx', 'ensure não duplica');
// desempenho
for (const [nome, body] of [['uma linha', 'a **b** *c* __d__ \\* '.repeat(5000)], ['muitas linhas', '- **x** y\n'.repeat(10000)], ['marcas sem fecho', '*'.repeat(100000)]]) {
  const big = DM.MARK + '\n' + body.slice(0, 100000), t0 = performance.now(); DM.parse(big); DM.strip(big); const ms = performance.now() - t0;
  ok(ms < 200, `100 mil caracteres (${nome}) em ${ms.toFixed(0)} ms (limite 200)`);
}
// insertBlock (quebra de página e bloco de assinaturas): sempre numa linha própria, sem apagar texto
{
  const M = DM.MARK, lines = (t) => t.split('\n');
  let x = DM.insertBlock(M + '\nOlá\nmundo', M.length + 1 + 3, M.length + 1 + 3, '---'); eq([x.value, x.s, x.e], [M + '\nOlá\n---\nmundo', M.length + 1 + 3 + 5, M.length + 1 + 3 + 5], 'insertBlock: cursor no fim da linha insere depois dela; cursor termina no começo da linha seguinte');
  x = DM.insertBlock(M + '\nOlá\nmundo', M.length + 1 + 4, M.length + 1 + 4, '---'); eq(x.value, M + '\nOlá\n---\nmundo', 'insertBlock: cursor no começo de uma linha com texto insere antes dela');
  x = DM.insertBlock(M + '\na\n\nb', M.length + 3, M.length + 3, '[[assinaturas]]'); eq([x.value, x.s], [M + '\na\n[[assinaturas]]\nb', M.length + 3 + 16], 'insertBlock: linha vazia é trocada pelo bloco');
  x = DM.insertBlock('a\nb', 1, 1, '---'); eq(x.value, M + '\na\n---\nb', 'insertBlock: texto puro ganha o marcador');
  x = DM.insertBlock(M + '\nabc', M.length + 4, M.length + 4, '[[assinaturas]]'); eq([x.value, x.s, x.e], [M + '\nabc\n[[assinaturas]]\n', (M + '\nabc\n[[assinaturas]]\n').length, (M + '\nabc\n[[assinaturas]]\n').length], 'insertBlock: no fim do texto termina com linha nova e o cursor depois do bloco');
  x = DM.insertBlock(M + '\nabc', 3, 3, '---'); eq(x.value, M + '\n---\nabc', 'insertBlock: cursor sobre o marcador insere depois dele');
  x = DM.insertBlock('', 0, 0, '---'); eq(x.value, M + '\n---\n', 'insertBlock: texto vazio');
  x = DM.insertBlock(M + '\nabc', 9, 11, '---'); eq(x.value, M + '\nabc\n---\n', 'insertBlock: com seleção usa o fim dela e não apaga nada');
  x = DM.insertBlock(M + '\r\nOlá\r\nmundo', M.length + 2 + 3, M.length + 2 + 3, '---'); eq(x.value, M + '\r\nOlá\r\n---\nmundo', 'insertBlock: texto com CRLF mantém as linhas');
  x = DM.insertBlock(M + '\nabc', 5, 5, '# x'); eq([x.value, x.s, x.e], [M + '\nabc', 5, 5], 'insertBlock: bloco desconhecido não muda nada');
  eq(DM.parse(DM.insertBlock(M + '\nOlá', 12, 12, '---').value).map((b) => b.type), ['p', 'pb', 'p'], 'insertBlock: o parser lê a quebra de página');
  eq(DM.parse(DM.insertBlock(M + '\nOlá', 12, 12, '[[assinaturas]]').value).map((b) => b.type), ['p', 'sig', 'p'], 'insertBlock: o parser lê o bloco de assinaturas');
  const before = M + '\n# Título\n- item **a**\n', r1 = DM.insertBlock(before, 12, 12, '---');
  eq(lines(r1.value).filter((l) => l !== '---'), lines(before), 'insertBlock: as outras linhas ficam intactas');
}
// clearFormat (Limpar formatação)
{
  const M = DM.MARK, vis2 = (t) => DM.parse(t).map((b) => b.runs.map((y) => y.t).join('')).join('\n');
  const all = (v) => DM.clearFormat(v, 0, v.length);
  let x = all(M + '\n::centro:: # **Olá** *mundo* __x__'); eq(x.value, M + '\nOlá mundo x', 'clearFormat: tira alinhamento, título e marcas inline');
  x = all(M + '\n- **{{cedente_razao}}** é *{{valor_total}}*'); eq(x.value, M + '\n{{cedente_razao}} é {{valor_total}}', 'clearFormat: variáveis ficam intactas');
  x = all(M + '\n1. a\n2. **b**\n::direita:: c'); eq(x.value, M + '\na\nb\nc', 'clearFormat: várias linhas');
  x = all('texto **puro** sem marcador'); eq(x.value, 'texto **puro** sem marcador', 'clearFormat: texto sem marcador não muda');
  const plain = M + '\nlinha ** solta e 2*3\n---\n[[assinaturas]]\n\nfim'; x = all(plain); eq(x.value, plain, 'clearFormat: linhas sem formatação, quebra, assinaturas, vazia e marcador ficam exatamente iguais');
  x = all(M + '\n# - a'); eq([x.value, vis2(x.value)], [M + '\n\\- a', '- a'], 'clearFormat: texto que viraria lista depois de limpar é protegido com barra');
  x = all(M + '\n**2 * 3**'); eq(vis2(x.value), '2 * 3', 'clearFormat: texto visível preservado com asterisco literal');
  const v3 = M + '\n**a**\n**b**\n**c**', mid = M.length + 1 + 6 + 2; x = DM.clearFormat(v3, mid, mid); eq(x.value, M + '\n**a**\nb\n**c**', 'clearFormat: sem seleção atua só na linha do cursor');
  x = DM.clearFormat(M + '\n**a**\nb', 0, 3); eq(x.value, M + '\n**a**\nb', 'clearFormat: seleção só no marcador não muda nada');
  x = all(M + '\r\n**a**\r\n# b'); eq(x.value, M + '\r\na\r\nb', 'clearFormat: CRLF');
  // fuzz: depois de limpar tudo, nenhuma linha tem alinhamento, tipo ou marca, o texto visível e as variáveis são os mesmos
  let seed = 4242; const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  const W = ['Olá', 'mundo', 'R$ 1.000,00', 'a', '(x)', 'foo-bar', V, V2, 'ced ' + V], PRE = ['', '', '# ', '## ', '- ', '1. ', '::centro:: ', '::direita:: - '], BT = ['b', 'i', 'u', 'h1', 'h2', 'ul', 'ol', 'c', 'r', 'j'], INL = { b: '**', i: '*', u: '__' };
  let bad = 0, shown = 0;
  for (let k = 0; k < 3000; k++) {
    let v = DM.ensure(Array.from({ length: 1 + rnd(4) }, () => PRE[rnd(PRE.length)] + Array.from({ length: 1 + rnd(3) }, () => W[rnd(W.length)]).join(' ')).join('\n'));
    const base = vis2(v), vars0 = vc(v);
    for (let st = 0; st < 4; st++) { let a = rnd(v.length + 1), z = rnd(v.length + 1); if (z < a) [a, z] = [z, a]; const b = BT[rnd(BT.length)], o = INL[b] ? DM.toggleInline(v, a, z, INL[b]) : DM.setLine(v, a, z, b); v = o.value; }
    const c = DM.clearFormat(v, 0, v.length), pr = DM.parse(c.value);
    const clean = pr.every((b) => b.type === 'p' && !b.align && b.runs.every((r) => !r.b && !r.i && !r.u));
    if (!clean || vis2(c.value) !== base || vc(c.value) !== vars0) { bad++; if (shown++ < 3) console.error('fuzz clearFormat: ' + JSON.stringify(v) + ' -> ' + JSON.stringify(c.value)); }
  }
  ok(bad === 0, `fuzz clearFormat: ${bad} resultados com formatação restante, texto ou variável alterados (de 3000)`);
}
// catálogo de variáveis (contractvars.js) × termVars/masterVars (docsmk.js) × variáveis de boletim
{
  const bctx = { window: { BO: null }, console, performance, Date, Math, String, Object, Array, JSON, Number, Set, Promise };
  const BO = new Proxy({ digits: (v) => String(v || '').replace(/\D/g, ''), fmtDoc: (v) => String(v || ''), brl: (v) => 'R$ ' + Number(v || 0).toFixed(2), serie: (a, b) => `${a} ${b}`, esc: (v) => String(v) }, { get: (t, k) => (k in t ? t[k] : () => ({})) });
  bctx.window.BO = BO; bctx.window.LOTTUS_CONFIG = {};
  vm.createContext(bctx);
  vm.runInContext(readFileSync(resolve(ROOT, 'apps/partners/js/contractvars.js'), 'utf8'), bctx);
  vm.runInContext(readFileSync(resolve(ROOT, 'apps/partners/js/docsmk.js'), 'utf8'), bctx);
  const B = bctx.window.BO, CAT = B.CONTRACT_VARS, U = BO.docUtil;
  ok(Array.isArray(CAT) && CAT.length > 0, 'catálogo existe');
  const keys = CAT.map((x) => x.key);
  ok(new Set(keys).size === keys.length, 'catálogo: sem chave duplicada');
  ok(CAT.every((x) => /^[a-z_]+$/.test(x.key) && x.label && x.group && x.example && Array.isArray(x.kinds) && x.kinds.length && x.kinds.every((k) => ['termo_operacao', 'contrato_mae', 'boletim'].includes(k))), 'catálogo: chave [a-z_], rótulo, grupo, exemplo e finalidades válidos');
  ok(CAT.every((x) => !/\{\{/.test(x.example) && !/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/.test(x.example.replace(/00\.000\.000\/0001-00/g, '')) && !/\d{3}\.\d{3}\.\d{3}-\d{2}/.test(x.example.replace(/000\.000\.000-00/g, ''))), 'catálogo: exemplos fictícios (sem CNPJ/CPF real, sem {{)');
  ok(CAT.every((x) => /[a-zà-ú]/i.test(x.label) && !/^[a-z]+(_[a-z]+)+$/.test(x.label)), 'catálogo: rótulos em português (não repetem a chave)');
  const data = { id: 'abcdef12-0000', gross: 100000, net: 95000, monthly_rate: 0.025, paid_at: '2026-12-08', series_id: 's1',
    items: [{ number: 1, due_date: '2027-01-10', amount: 8000, sacado: 'Cliente Exemplo', sacado_cnpj: '00000000000100' }, { number: 2, due_date: '2027-02-10', amount: 8000 }],
    cedente: { legal_name: 'Empresa Exemplo Ltda', cnpj: '00000000000100', email: 'a@exemplo.com', address: 'Rua Exemplo, 1, São Paulo, SP', representatives: [{ name: 'Maria Exemplo', cpf: '00000000000', email: 'm@exemplo.com' }] },
    escriturador: { legal_name: 'Escriturador Exemplo', cnpj: '00000000000100', representatives: [] } };
  const prof = { legal_name: 'Fundo Exemplo FIDC', trade_name: 'Fundo Exemplo', cnpj: '00000000000100', address: 'Rua Exemplo, 100, Centro, São Paulo - SP', accounts: [], signers: [{ id: 'x', name: 'Fulano Exemplo' }] };
  const ex = { numero: '1', avalistas: ['00000000000'], serie: '1ª única' };
  const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  let tv = null; try { tv = U.termVars('nota_comercial', data, prof, ex); } catch (e) { ok(false, 'termVars executa com dados fictícios: ' + e.message); }
  const termo = B.contractVarKeys('termo_operacao'), mae = B.contractVarKeys('contrato_mae'), bol = B.contractVarKeys('boletim');
  if (tv) {
    const tk = Object.keys(tv), miss = tk.filter((k) => !termo.includes(k)), extra = termo.filter((k) => !tk.includes(k));
    ok(!miss.length && !extra.length, `AC17: catálogo (termo_operacao) = chaves de termVars (${tk.length}). Faltam no catálogo: [${miss}] · sobram: [${extra}]`);
    for (const kind of ['ccb', 'cessao']) ok(sameSet(Object.keys(U.termVars(kind, data, prof, ex)), tk), `AC17: termVars('${kind}') devolve as mesmas chaves`);
  }
  const mv = U.masterVars({ legal_name: 'Empresa Exemplo Ltda', cnpj: '00000000000100', representatives: [{ name: 'Maria Exemplo', cpf: '00000000000' }] }, prof);
  ok(Object.keys(mv).length === 11 && sameSet(Object.keys(mv), mae), `AC17: catálogo (contrato_mae) = as 11 chaves de masterVars. Obtido [${mae}]`);
  eq(U.masterVars({ legal_name: 'X', representatives: [{ name: 'A' }, { name: 'B' }] }, prof, [{ name: 'B' }]).representante_nome, 'B', 'masterVars: lista de representantes opcional define o representante');
  ok(mae.every((k) => termo.includes(k)), 'contrato-mãe é subconjunto do termo');
  const BOL = ['fundo_razao', 'fundo_cnpj', 'investidor_nome', 'investidor_documento', 'investidor_endereco', 'quantidade', 'pu', 'valor_total', 'valor_bruto', 'iof', 'ir', 'valor_liquido', 'data_resgate'];
  ok(sameSet(bol, BOL), `AC17: catálogo (boletim) = as 13 variáveis de boletim. Obtido [${bol}]`);
  ok(CAT.every((x) => x.kinds.some((k) => ['termo_operacao', 'contrato_mae'].includes(k)) || BOL.includes(x.key)), 'toda chave do catálogo é gerada por alguma finalidade');
  eq(Object.keys(B.contractVarExample('contrato_mae')).length, 11, 'contractVarExample: um exemplo por chave da finalidade');
  eq(B.contractPurpose('contrato_mae') + B.contractPurpose('boletim_resgate') + B.contractPurpose('ccb'), 'contrato_maeboletimtermo_operacao', 'contractPurpose: tipo do modelo -> finalidade');
  // busca (AC2)
  const sk = (q, f) => B.searchVars(q, f).map((x) => x.key);
  const c1 = sk('cnpj', 'termo_operacao'), c2 = sk('CNPJ', 'termo_operacao');
  ok(c1.length > 3 && JSON.stringify(c1) === JSON.stringify(c2), 'AC2: "cnpj" e "CNPJ" dão o mesmo resultado');
  ok(c1.every((k) => /cnpj/.test(k) || /cnpj/i.test(CAT.find((x) => x.key === k).label)), 'AC2: "cnpj" só devolve quem tem cnpj na chave ou no rótulo');
  ok(c1.includes('cedente_cnpj') && c1.includes('cessionaria_cnpj') && !c1.includes('cedente_razao'), 'AC2: cnpj inclui CNPJs e exclui razão social');
  const ces = B.searchVars('ces', 'termo_operacao'); ok(ces.some((x) => x.label === 'Razão social da cessionária') && ces.some((x) => x.key === 'cessionaria_cnpj'), 'AC2: "ces" encontra Cessionária');
  ok(sk('CESSIONÁRIA', 'termo_operacao').includes('cessionaria_razao') && sk('razao social', 'termo_operacao').includes('cedente_razao'), 'AC2: sem acento e caixa; várias palavras');
  ok(sk('{{cedente_cnpj}}', 'termo_operacao').join() === 'cedente_cnpj', 'busca aceita a chave com chaves');
  eq(sk('', 'contrato_mae').length, 11, 'busca vazia devolve todas da finalidade'); eq(sk('zzzz', 'termo_operacao'), [], 'busca sem resultado é lista vazia');
  ok(!sk('cedente', 'boletim').length && sk('investidor', 'boletim').length === 3, 'busca respeita a finalidade (boletim sem cedente)');
  { const all2 = sk('', 'termo_operacao'), pos = sk('cnpj', 'termo_operacao').map((k) => all2.indexOf(k)); ok(pos.every((p, i) => i === 0 || p > pos[i - 1]), 'busca mantém a ordem do catálogo/grupos'); }
  { let worst = 0; const qs = ['', 'c', 'cnpj', 'CESSIONÁRIA', 'valor total', 'data', 'zzz', 'razão social']; for (let i = 0; i < 400; i++) { const t0 = performance.now(); B.searchVars(qs[i % qs.length], 'termo_operacao'); worst = Math.max(worst, performance.now() - t0); } ok(worst <= 50, `AC20: busca de variáveis em ${worst.toFixed(2)} ms no pior caso de 400 (limite 50)`); }
}
// cópias idênticas
const same = (a, c) => ok(readFileSync(resolve(ROOT, a)).equals(readFileSync(resolve(ROOT, c))), `${a} e ${c} devem ser idênticos`);
same('apps/partners/js/docmark.js', 'apps/sign/js/docmark.js'); same('apps/partners/js/pdfdoc.js', 'apps/sign/js/pdfdoc.js');
console.info(`docmark: ${n - fails}/${n} verificações ok`);
process.exit(fails ? 1 : 0);
