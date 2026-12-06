#!/usr/bin/env node
// Testes unitários de B.validate.cpf/cnpj (apps/partners/js/signup.js). Sem dependências: node scripts/test-partners-validate.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import vm from 'node:vm';

const file = resolve(dirname(new URL(import.meta.url).pathname), '../apps/partners/js/signup.js');
const win = { BO: { esc: (s) => s } };
vm.runInNewContext(readFileSync(file, 'utf8'), { window: win, document: {} });
const { cpf, cnpj, cnpjDv } = win.BO.validate;
let n = 0;
const ok = (fn, v, msg) => { n++; assert.equal(fn(v), true, msg || `deveria ser válido: ${v}`); };
const no = (fn, v, msg) => { n++; assert.equal(fn(v), false, msg || `deveria ser inválido: ${v}`); };

// CPF
ok(cpf, '529.982.247-25'); ok(cpf, '52998224725'); ok(cpf, '111.444.777-35');
no(cpf, '529.982.247-24'); no(cpf, '529.982.247-35'); no(cpf, '111.111.111-11'); no(cpf, '000.000.000-00');
no(cpf, '5299822472'); no(cpf, '529982247250'); no(cpf, ''); no(cpf, null); no(cpf, 'abcdefghijk');
// CNPJ numérico
ok(cnpj, '11.222.333/0001-81'); ok(cnpj, '11222333000181'); ok(cnpj, '00.000.000/0001-91');
no(cnpj, '11.222.333/0001-82'); no(cnpj, '11.222.333/0001-91'); no(cnpj, '00.000.000/0000-00'); no(cnpj, '11111111111111');
no(cnpj, '1122233300018'); no(cnpj, '112223330001811'); no(cnpj, ''); no(cnpj, undefined);
// CNPJ alfanumérico: valor de cada caractere = código ASCII - 48 (A = 17); pesos 5,4,3,2,9,8,7,6,5,4,3,2 e 6,5,4,3,2,9,8,7,6,5,4,3,2
// Base 12ABC34501DE: soma1 = 1*5+2*4+17*3+18*2+19*9+3*8+4*7+5*6+0*5+1*4+20*3+21*2 = 5+8+51+36+171+24+28+30+0+4+60+42 = 459; 459 mod 11 = 8 -> DV1 = 11-8 = 3
// com DV1: soma2 = 1*6+2*5+17*4+18*3+19*2+3*9+4*8+5*7+0*6+1*5+20*4+21*3+3*2 = 6+10+68+54+38+27+32+35+0+5+80+63+6 = 424; 424 mod 11 = 6 -> DV2 = 5
assert.equal(cnpjDv('12ABC34501DE'), '35');
ok(cnpj, '12.ABC.345/01DE-35'); ok(cnpj, '12abc34501de35', 'minúsculas valem (o campo envia maiúsculas)');
no(cnpj, '12.ABC.345/01DE-36'); no(cnpj, '12.ABC.345/01DE-53'); no(cnpj, '12.ABC.345/01DE-3A'); no(cnpj, '12.ABC.345/01DF-35');
ok(cnpj, `AB.CDE.FGH/IJKL-${cnpjDv('ABCDEFGHIJKL')}`);
// um caractere trocado quebra o DV, exceto quando a diferença de valor é múltipla de 11 (limite do módulo 11, vale também para o CNPJ numérico)
const base = '12ABC34501DE35'; const al = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
for (let i = 0; i < 12; i++) for (const ch of al) if (ch !== base[i] && (ch.charCodeAt(0) - base.charCodeAt(i)) % 11 !== 0) { n++; const t = base.slice(0, i) + ch + base.slice(i + 1); assert.equal(cnpj(t), false, `troca em ${i} por ${ch} deveria falhar: ${t}`); }
process.stdout.write(`ok: ${n} verificações\n`);
