// A Verilog net declared with its assignment (IEEE 1800-2017 6.7, 10.3.1 and 10.3.3): a continuous assignment, of a non-ANSI
// output too (#11161). The values are Icarus Verilog 13.0's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { outW } from './lang-util.js';
import { diffCycles } from './compiled-diff.js';

test('#11161 the issue\'s case: an output\'s net with its assignment follows its inputs', () => {
  assert.deepEqual(outW({ 't.v': `module s(a, b, y); input a, b; output y; wire y = a & b; endmodule
module tb; reg a, b; wire y; s u(a, b, y);
  initial begin a = 0; b = 1; #1 $display("%b", y); a = 1; #1 $display("%b", y); b = 0; #1 $display("%b", y); end
endmodule` }), ['0', '1', '0']);
});

test('#11161 the net before its direction, a vector, an explicit port\'s; a variable\'s value is still its initial one', () => {
  assert.deepEqual(outW({ 't.v': `module s(a, y, .q(z), r); input [3:0] a; wire [3:0] y = a + 1; output [3:0] y; output [3:0] z; wire [3:0] z = ~a; output [3:0] r; reg [3:0] r = 6; endmodule
module tb; reg [3:0] a; wire [3:0] y, q, r; s u(.a(a), .y(y), .q(q), .r(r));
  initial begin a = 3; #1 $display("%0d %0d %0d", y, q, r); a = 9; #1 $display("%0d %0d %0d", y, q, r); end
endmodule` }), ['4 12 6', '10 6 6']);
});

test('#11161 the other kinds of net: tri, tri0, tri1, wand, wor and triand, a z on one left to its kind', () => {
  assert.deepEqual(outW({ 't.v': `module s1(a, y); input a; output y; tri1 y = a; endmodule
module s2(a, y); input a; output y; tri y = a; endmodule
module s3(a, b, y); input a, b; output y; wand y = a; assign y = b; endmodule
module s4(a, y); input a; output y; tri0 y = a; endmodule
module s5(a, b, y); input a, b; output [1:0] y; wor [1:0] y = {a, b}; assign y = 2'b01; endmodule
module s6(a, y); input a; output y; triand y = a; endmodule
module tb; reg a, b; wire y1, y2, y3, y4, y6; wire [1:0] y5; s1 u1(a, y1); s2 u2(a, y2); s3 u3(a, b, y3); s4 u4(a, y4); s5 u5(a, b, y5); s6 u6(a, y6);
  task show; #1 $display("%b %b %b %b %b %b", y1, y2, y3, y4, y5, y6); endtask
  initial begin a = 0; b = 1; show; a = 1; show; b = 0; a = 1'bz; show; end endmodule` }), ['0 0 0 0 01 0', '1 1 1 1 11 1', '1 z 0 0 01 z']);
});

const REG = `module m(clk, a, b, y, q); input clk; input [3:0] a, b; output [3:0] y; output [3:0] q; wire [3:0] y = a ^ b; reg [3:0] q = 0;
  always @(posedge clk) q <= q + y; endmodule`;
test('#11161 synthesized with no warning, and in the C model as in the simulation', async () => {
  const src = [{ path: 'm.v', lang: 'verilog', text: REG }], lib = compile(src), d = elaborate(lib, 'm');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []);
  assert.deepEqual((await synthesisInput(d)).warnings, []);
  const m = await diffCycles(src, 'm', { cycles: 40, inputs: k => ({ a: (k * 7) % 16, b: (k * 3) % 16 }), clock: 'clk' });
  assert.deepEqual(m.mismatches, []);
});
