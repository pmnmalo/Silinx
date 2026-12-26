// A Verilog module's non-ANSI port whose variable or net is declared before its direction (byte x; output x;): the port has its
// type (IEEE 1800-2017 23.2.2, #11139). The values are Icarus Verilog 13.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { outW } from './lang-util.js';
import { diffCycles } from './compiled-diff.js';

test('#11139 the issue\'s case: byte and longint before their directions', () => {
  assert.deepEqual(outW({ 't.sv': `module s(x, w); byte x; longint w; output x; output w; initial #1 $display("%0d %0d", $bits(x), $bits(w)); endmodule
module tb; wire [7:0] a; wire [63:0] b; s u(a, b); endmodule` }), ['8 64']);
});

test('#11139 an integer, a time, an enumeration and a structure, their values out of the module', () => {
  assert.deepEqual(outW({ 't.sv': `module s(x, p, i, m);
  typedef enum logic [2:0] {A, B, C} e; typedef struct packed { logic [3:0] h; logic [1:0] l; } st;
  integer x; time i; e p; st m; output x, i, p, m;
  initial begin x = -5; i = 64'd9; p = C; m = 6'b101101; #1 $display("%0d %0d %0d %b %b", x, i, p, m, m.h); end
endmodule
module tb; wire signed [31:0] a; wire [63:0] b; wire [2:0] c; wire [5:0] d; s u(a, c, b, d); initial #2 $display("%0d %0d %0d %b", a, b, c, d); endmodule` }),
  ['-5 9 2 101101 1011', '-5 9 2 101101']);
});

test('#11139 a range in both, a signed one, a net, an inout, a real; the direction first is as it was', () => {
  assert.deepEqual(outW({ 't.v': `module s(p, q, i, z, en, r);
  reg [3:0] p; reg signed [5:0] q; wire [2:0] i; wire z; real r;
  output [3:0] p; output signed [5:0] q; input [2:0] i; inout z; input en; output r;
  assign z = en ? 1'b1 : 1'bz;
  initial begin p = 9; q = -7; r = 2.5; #1 $display("%0d %0d %0d %b %f", p, q, i, z, r); end
endmodule
module o(p, q); output [3:0] p; output q; reg [3:0] p; logic signed [5:0] q; initial begin p = 9; q = -7; end endmodule
module tb; wire [3:0] c, c2; wire signed [5:0] d, d2; wire z; real r; s u(c, d, 3'b101, z, 1'b0, r); o v(c2, d2); assign z = 1'b0;
  initial #2 $display("%0d %0d %b %f %0d %0d", c, d, z, r, c2, d2);
endmodule` }), ['9 -7 5 0 2.500000', '9 -7 0 2.500000 9 -7']);
});

const CNT = `module cnt(clk, d, q, n); reg [7:0] q; wire [3:0] d; int n; input clk; input d; output q; output n;
  initial begin q = 0; n = 0; end always @(posedge clk) begin q <= q + d; n <= n - d; end endmodule`;

test('#11139 synthesized at its width, and in the C model as in the simulation', async () => {
  const lib = compile([{ path: 'cnt.sv', lang: 'verilog', text: CNT }]), d = elaborate(lib, 'cnt');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  const r = await synthesisInput(d);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(Object.fromEntries(d.top.ports.map(p => [p.name, p.t.w])), { clk: 1, d: 4, q: 8, n: 32 });
  const m = await diffCycles([{ path: 'cnt.sv', lang: 'verilog', text: CNT }], 'cnt', { cycles: 40, inputs: k => ({ d: (k * 7) % 16 }), clock: 'clk' });
  assert.deepEqual(m.mismatches, []);
  assert.equal(m.bits, 40 * 40);
});
