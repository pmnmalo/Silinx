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

test('#11210 what is not applied: a path to outside the module, a parameter of its own; a warning each, in Portuguese too', () => {
  const outside = "a path from the top module to outside this module is not applied", own = 'a parameter of its own module is not applied';
  assert.deepEqual(run('module j; s w (); defparam tb.v.P = 6; endmodule\nmodule tb; s v (); j c (); parameter A = 1; defparam A = 3; defparam tb.A = 4; defparam tb.nope.P = 5; endmodule',
    [`2: defparam 'tb.v.P': ${outside}`, `3: defparam 'A': ${own}`, `3: defparam 'tb.A': ${own}`, "3: defparam 'tb.nope.P': there is no such instance, ignored"]), ['tb.c.w 1 2', 'tb.v 1 2']);
  assert.equal(pt(`defparam 'tb.v.P': ${outside}`), "defparam 'tb.v.P': um caminho a partir do módulo de topo para fora deste módulo não é aplicado");
  assert.equal(pt(`defparam 'A': ${own}`), "defparam 'A': um parâmetro do próprio módulo não é aplicado");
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
