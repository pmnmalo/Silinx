// Verilog: a parameter's own value, with a range or a type, is computed as wide as the parameter, its carry kept (#11137, IEEE
// 1800-2017 10.8, 11.6.1); with neither, by its own operands. The values are Verilator's; Icarus Verilog 13.0's but for those with
// no range, which it widens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf } from './compiled-diff.js';
import { outW } from './lang-util.js';

test('#11137 a parameter\'s own value: a sum, a product, a shift, a negation, a complement, signed ones; none with no range', () => {
  assert.deepEqual(outW(`module tb; parameter a = 3'd4; parameter b = 3'd5; parameter signed [3:0] g = 4'sd7;
  parameter [3:0] s = a + b; parameter r = a + b; parameter [7:0] m = a * b; parameter [7:0] sh = a << 2; parameter [3:0] n = -a; parameter [3:0] c = ~a;
  parameter signed [5:0] k = g + g; parameter [3:0] h = (a + b) >> 1; parameter integer i = a + b; parameter [7:0] q = 1 ? a + b : 0; parameter [7:0] cat = {a + b, 1'b1};
  parameter [2:0] cut = 4'd15 + 4'd2; parameter [15:0] str = "AB"; parameter [3:0] later = s + 1;
  localparam [3:0] l = a + b;
  initial $display("%0d %0d %0d %0d %0d %b %0d %0d %0d %0d %0d %0d %s %0d %0d", s, r, m, sh, n, c, k, h, i, q, cat, cut, str, later, l);
endmodule`), ['9 1 20 16 12 1011 14 4 9 9 3 1 AB 10 9']);
});

test('#11137 the synthesis takes the same constant', { timeout: 120000 }, async () => {
  const e = await compiledOf([{ path: 't.v', lang: 'verilog', text: `module t(input [3:0] d, output [3:0] p, output eq);
  parameter a = 3'd4; parameter b = 3'd5; parameter [3:0] s = a + b;
  assign p = d ^ s; assign eq = d == s;
endmodule` }], 't');
  for (let d = 0; d < 16; d++) { e.set('d', d); e.cycle(1); assert.deepEqual(['p', 'eq'].map(n => Number(e.get(n))), [d ^ 9, +(d === 9)], `d = ${d}`); }
});
