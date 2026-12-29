// Verilog's defparam (IEEE 1800-2017 23.10.1): of one instance of an array of instances, and inside a generate block (#11138).
// The values are Icarus Verilog 13.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { outW } from './lang-util.js';
import { diffCycles } from './compiled-diff.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { hdlText: pt } = await import('../web/js/i18n-hdl.js');

const S = 'module s; parameter P = 1; parameter Q = 2; initial #1 $display("%m %0d %0d", P, Q); endmodule\n';
const run = (src, warnings) => outW({ 't.v': S + src }, warnings).sort();

test('#11138 the issue\'s case: one instance of an array, the other as its module says', () => {
  assert.deepEqual(run('module tb; s a (); s b [1:0] (); defparam a.P = 7; defparam b[1].P = 5; endmodule'), ['tb.a 7 2', 'tb.b[0] 1 2', 'tb.b[1] 5 2']);
});

test('#11138 an array in one of an array, a defparam of its own module\'s and one from above', () => {
  assert.deepEqual(run('module m; s c [0:1] (); defparam c[0].Q = 8; endmodule\nmodule tb; m k [1:0] (); defparam k[0].c[1].P = 4; endmodule'),
    ['tb.k[0].c[0] 1 8', 'tb.k[0].c[1] 4 2', 'tb.k[1].c[0] 1 8', 'tb.k[1].c[1] 1 2']);
});

test('#11138 the index a parameter or a genvar, blanks in it; in a generate block, and into one', () => {
  assert.deepEqual(run(`module tb; parameter N = 1; s b [2:0] (); defparam b[N].P = 5; defparam b[ 2 ] .P = 6;
    genvar g; generate for (g = 0; g < 2; g = g + 1) begin : G s c [1:0] (); s d (); defparam c[g].P = 10 + g; defparam d.Q = g; end endgenerate
    defparam G[1].c[0].P = 77; endmodule`),
  ['tb.G[0].c[0] 10 2', 'tb.G[0].c[1] 1 2', 'tb.G[0].d 1 0', 'tb.G[1].c[0] 77 2', 'tb.G[1].c[1] 11 2', 'tb.G[1].d 1 1', 'tb.b[0] 1 2', 'tb.b[1] 5 2', 'tb.b[2] 6 2']);
});

test('#11138 the array\'s own override and the defparam: the defparam\'s value, the other instance the array\'s', () => {
  assert.deepEqual(run('module tb; s #(.P(3)) b [1:0] (); defparam b[0].P = 9; endmodule'), ['tb.b[0] 9 2', 'tb.b[1] 3 2']);
});

test('#11138 a defparam that names no instance: a warning, in Portuguese too, the instances as they were', () => {
  const none = n => `2: defparam '${n}': there is no such instance, ignored`;
  assert.deepEqual(run('module tb; s b [1:0] (); defparam b[7].P = 5; defparam b.P = 6; defparam nope.P = 3; endmodule', ['b[7].P', 'b.P', 'nope.P'].map(none)), ['tb.b[0] 1 2', 'tb.b[1] 1 2']);
  assert.equal(pt("defparam 'b[7].P': there is no such instance, ignored"), "defparam 'b[7].P': não há nenhuma instância com esse nome, ignorado");
});

test('#11138 an instance in an array of instances one level down, used and unused', () => {
  const src = 'module m; s u (); endmodule\nmodule tb; m b [1:0] (); defparam b[1].u.P = 5; endmodule';
  assert.deepEqual(run(src), ['tb.b[0].u 1 2', 'tb.b[1].u 5 2']);
  assert.deepEqual(run(src.replace('b[1].u.P', 'b[2].u.P'), ["3: defparam 'b[2].u.P': there is no such instance, ignored"]), ['tb.b[0].u 1 2', 'tb.b[1].u 1 2']);
});

test('#11210 a path from the top module, in it and in a module below, and from the module\'s own name', () => {
  assert.deepEqual(run(`module m; s u (); defparam m.u.P = 5; endmodule
module k; s u (); defparam tb.b.u.P = 8; endmodule
module tb; s u (); m a (); k b (); defparam tb.u.P = 6; defparam tb.a.u.Q = 3;
genvar g; generate for (g = 0; g < 1; g = g + 1) begin : G s x (); defparam tb.G[0].x.P = 9; end endgenerate endmodule`),
  ['tb.G[0].x 9 2', 'tb.a.u 5 3', 'tb.b.u 8 2', 'tb.u 6 2']);
});

test('#11210 the issue\'s cases: an instance of another part of the design, a parameter of its own module', () => {
  assert.deepEqual(run('module j; s w (); defparam tb.v.P = 6; endmodule\nmodule tb; s v (); j c (); parameter A = 1; defparam A = 3; initial #1 $display("A %0d", A); endmodule'),
    ['A 3', 'tb.c.w 1 2', 'tb.v 6 2']);
  assert.deepEqual(run('module tb; parameter A = 1, B = A + 1; defparam tb.A = 4; wire [A-1:0] w; initial #1 $display("%0d %0d %0d", A, B, $bits(w)); endmodule'), ['4 5 4']);
});

test('#11210 upwards, in a generate block and an array, a value that another defparam gives; the last of two', () => {
  assert.deepEqual(run(`module far; parameter N = 6; defparam v1.P = N; defparam tb.g[1].x.P = 9; defparam tb.r[1].Q = 7; defparam tb.v3.P = 1; defparam tb.v3.P = 2; endmodule
module sets; defparam tb.f.N = 44; endmodule
module tb; s v1 (), v3 (); s r [1:0] (); far f (); sets e (); genvar k; generate for (k = 0; k < 2; k = k + 1) begin : g s x (); end endgenerate endmodule`),
  ['tb.g[0].x 1 2', 'tb.g[1].x 9 2', 'tb.r[0] 1 2', 'tb.r[1] 1 7', 'tb.v1 44 2', 'tb.v3 2 2']);
});

test('#11210 instances that are there only with another defparam\'s value', () => {
  assert.deepEqual(run(`module deep; parameter N = 1; genvar g; generate for (g = 0; g < N; g = g + 1) begin : L s x (); end if (N == 3) begin : M s y (); end endgenerate endmodule
module late; defparam tb.d.N = 3; defparam tb.d.L[2].x.P = 30; defparam tb.d.M.y.P = 31; endmodule
module tb; deep d (); late l (); endmodule`), ['tb.d.L[0].x 1 2', 'tb.d.L[1].x 1 2', 'tb.d.L[2].x 30 2', 'tb.d.M.y 31 2']);
});

test('#11210 the order: the instance\'s #( ), its module\'s own defparam, that of a module nearer the top', () => {
  assert.deepEqual(run(`module own #(parameter A = 1, B = 2); localparam L = 7; defparam A = 3; defparam B = L; initial #1 $display("%m %0d %0d", A, B); endmodule
module tb; own o1 (); own #(.A(4)) o2 (); own #(4, 5) o3 (); defparam o3.A = 6; endmodule`), ['tb.o1 3 7', 'tb.o2 3 7', 'tb.o3 6 7']);
});

test('#11210 what is not applied: said, in Portuguese too', () => {
  const block = 'in a generate block, it reaches only the instances of that block, ignored', none = 'there is no such instance, ignored';
  assert.deepEqual(run('module tb; s v (), u ();\ngenvar k; generate for (k = 0; k < 1; k = k + 1) begin : g s x (); defparam v.P = 5; defparam tb.u.P = 6; defparam x.P = 7; end endgenerate\ndefparam tb.nope.P = 5; endmodule',
    [`4: defparam 'tb.nope.P': ${none}`, `3: defparam 'v.P': ${block}`, `3: defparam 'tb.u.P': ${block}`]), ['tb.g[0].x 7 2', 'tb.u 1 2', 'tb.v 1 2']);
  assert.equal(pt(`defparam 'v.P': ${block}`), "defparam 'v.P': num bloco generate, só alcança as instâncias desse bloco, ignorado");
  const errors = text => elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), 'tb').diags.map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errors('module tb; parameter A = 1;\ndefparam A = A + 1; endmodule'), ["error 2: defparam 'A': its value depends on itself"]);
  assert.equal(pt("defparam 'A': its value depends on itself"), "defparam 'A': o seu valor depende dele próprio");
  assert.deepEqual(errors('module s; parameter P = 1; endmodule\nmodule j; defparam tb.v.Z = 1; endmodule\nmodule tb; s v (); j c (); endmodule'), ["error 2: defparam: module 's' has no parameter 'Z'"]);
});

// (#11137's rule for what a defparam gives a parameter with a range, for one that is applied by elaborating the design again)
const LEAF = 'module leaf; parameter [3:0] A = 0; parameter integer I = 0; parameter T = 0; initial #1 $display("%m %0d %0d %0d", A, I, T); endmodule\n';
const wide = (line, name, mod, a, w, b) => `${line}: parameter '${name}' of '${mod}' is ${a}, its value computed at the parameter's ${w} bits; ISE builds ${b}, computed at the 3 bits of the expression`;

test('#11210 by a path, upwards and of its own module: computed as wide as the parameter, its warning once (#11137)', () => {
  assert.deepEqual(outW({ 't.v': `${LEAF}module far; parameter a = 3'd4, b = 3'd5;
defparam tb.v.A = a + b;
defparam v.I = a + b;
defparam tb.v.T = a + b; endmodule
module own; parameter a = 3'd4, b = 3'd5; parameter [3:0] A = 0;
defparam A = a + b; initial #1 $display("%m %0d", A); endmodule
module tb; leaf v (); far f (); own o (); endmodule` }, [wide(3, 'A', 'leaf', 9, 4, 1), wide(4, 'I', 'leaf', 9, 32, 1), wide(7, 'A', 'own', 9, 4, 1)]).sort(), ['tb.o 9', 'tb.v 9 9 1']);
});

test('#11210 a value whose carry alone changes with another defparam\'s: the last one (#11137)', () => {
  assert.deepEqual(outW({ 't.v': `${LEAF}module car; parameter [2:0] a = 0, b = 0;
defparam tb.w.A = a + b; endmodule
module set; defparam tb.c.a = 7; defparam tb.c.b = 1; endmodule
module tb; leaf w (); car c (); set s (); endmodule` }, [wide(3, 'A', 'leaf', 8, 4, 0)]), ['tb.w 8 0 0']);
});

const ADD = `module add(input clk, input [7:0] d, output reg [7:0] q); parameter K = 1; initial q = 0; always @(posedge clk) q <= q + d + K; endmodule
module two(input clk, input [7:0] d, output [15:0] q); add u [1:0] (.clk(clk), .d(d), .q(q)); defparam u[1].K = 5; endmodule`;

test('#11138 synthesized with its value, and in the C model as in the simulation', async () => {
  const src = [{ path: 'two.v', lang: 'verilog', text: ADD }], lib = compile(src), d = elaborate(lib, 'two');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  const r = await synthesisInput(d);
  assert.deepEqual(r.warnings, []);
  const m = await diffCycles(src, 'two', { cycles: 40, inputs: k => ({ d: (k * 37) % 256 }), clock: 'clk' });
  assert.deepEqual(m.mismatches, []);
  const last = new Map(d.top.children.map(c => [c.name, c.params.find(p => p.name === 'K').value.v]));
  assert.deepEqual([last.get('u[1]'), last.get('u[0]')], [5n, 1n]);
});
