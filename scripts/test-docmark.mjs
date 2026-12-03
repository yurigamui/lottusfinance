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
r = DM.toggleInline('x', 1, 1, '*'); eq([r.value, r.s], ['x**', 2], 'sem seleção insere o par');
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
eq(DM.ensure('x'), DM.MARK + '\nx', 'ensure acrescenta o marcador'); eq(DM.ensure(DM.MARK + '\nx'), DM.MARK + '\nx', 'ensure não duplica');
// desempenho
for (const [nome, body] of [['uma linha', 'a **b** *c* __d__ \\* '.repeat(5000)], ['muitas linhas', '- **x** y\n'.repeat(10000)], ['marcas sem fecho', '*'.repeat(100000)]]) {
  const big = DM.MARK + '\n' + body.slice(0, 100000), t0 = performance.now(); DM.parse(big); DM.strip(big); const ms = performance.now() - t0;
  ok(ms < 200, `100 mil caracteres (${nome}) em ${ms.toFixed(0)} ms (limite 200)`);
}
// cópias idênticas
const same = (a, c) => ok(readFileSync(resolve(ROOT, a)).equals(readFileSync(resolve(ROOT, c))), `${a} e ${c} devem ser idênticos`);
same('apps/partners/js/docmark.js', 'apps/sign/js/docmark.js'); same('apps/partners/js/pdfdoc.js', 'apps/sign/js/pdfdoc.js');
console.info(`docmark: ${n - fails}/${n} verificações ok`);
process.exit(fails ? 1 : 0);
