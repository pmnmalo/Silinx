// Verilog's gates with an input at z, which they take as an x (IEEE 1364-2005 7.2 to 7.4, their truth tables, #11117): every
// gate, every value of its inputs, against those tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';

const L = ['0', '1', 'x', 'z'], not = a => ({ 0: '1', 1: '0' })[a] ?? 'x', in1 = a => (a === 'z' ? 'x' : a);
const and = (a, b) => (a === '0' || b === '0' ? '0' : a === '1' && b === '1' ? '1' : 'x'), or = (a, b) => not(and(not(a), not(b)));
const xor = (a, b) => (/[xz]/.test(a + b) ? 'x' : a === b ? '0' : '1');
const tri = (on, f) => (d, e) => (e === not(on) ? 'z' : e === on ? f(d) : 'x');   // (an unknown enable: L or H, an x here)
const GATES = { and, nand: (a, b) => not(and(a, b)), or, nor: (a, b) => not(or(a, b)), xor, xnor: (a, b) => not(xor(a, b)),
  bufif1: tri('1', in1), bufif0: tri('0', in1), notif1: tri('1', not), notif0: tri('0', not) };

test('#11117 every gate of two inputs, and buf, not and the gates of one input, at 0, 1, x and z', () => {
  const two = Object.keys(GATES), one = { buf: in1, not, and: in1, or: in1, xor: in1, nand: not };
  const src = `module tb; reg a, b; reg [1:0] v[0:3]; integer i, j; wire [${two.length - 1}:0] y; wire [${Object.keys(one).length - 1}:0] w;
  ${two.map((g, k) => `${g} g${k}(y[${k}], a, b);`).join(' ')} ${Object.keys(one).map((g, k) => `${g} h${k}(w[${k}], a);`).join(' ')}
  ${''}initial begin ${L.flatMap(a => L.map(b => `a = 1'b${a}; b = 1'b${b}; #1 $display("%b %b", y, w);`)).join(' ')} end endmodule`;
  const want = L.flatMap(a => L.map(b => `${two.map(g => GATES[g](a, b)).reverse().join('')} ${Object.values(one).map(f => f(a)).reverse().join('')}`));
  assert.deepEqual(outW(src), want);
});

test('#11117 a buf of several outputs, one with a delay, and one of an undriven net; an assign still copies a z', () => {
  assert.deepEqual(outW(`module tb; wire n, a, b, c, d; buf (a, b, n); buf #2 (c, n); assign d = n;
  initial begin #1 $display("%b %b %b", a, b, d); #2 $display("%b", c); end endmodule`), ['x x z', 'x']);
});

test('#11117 the synthesis takes a gate as it did: a buf a copy, a bufif1 a tri-state', async () => {
  const d = elaborate(compile([{ path: 't.v', lang: 'verilog', text: 'module top(input a, input e, output y, output t); buf (y, a); bufif1 (t, a, e); endmodule' }]), 'top');
  const { text, warnings } = await synthesisInput(d);
  assert.match(text, /\n {4}y = a;\n/);
  assert.match(text, /t = \(e \? a : 1'bz\);|t = .*\be\b.*a.*1'b?h?z/);
  assert.deepEqual(warnings, []);
});
