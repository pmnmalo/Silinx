// Verilog's values: a condition takes a real by its own value, not by its rounded integer (#11141, IEEE 1800-2017 12.4), and a
// signed value whose top bit is z is extended with z (#11136, 11.8.4). The results are Icarus Verilog 13.0's; the reals'
// Verilator's too (Icarus stops on a real before a ?:).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const tb = (decls, body) => `module tb; ${decls} initial begin ${body} end endmodule`;

test('#11141 a real in a condition: an infinity, not a number and a fraction under a half are true, only 0.0 is false', () => {
  const decls = 'real zero = 0.0, inf, nan, third = 0.3, neg = -0.2, r = 0.3; integer k = 0;';
  const each = v => `$display("%b%b%b%b", !${v}, ${v} && 1, ${v} || 0, ${v} ? 1'b1 : 1'b0); if (${v}) $display("taken"); else $display("not taken");`;
  assert.deepEqual(outW(tb(decls, `inf = 1 / zero; nan = inf - inf; ${['inf', 'nan', 'third', 'neg', 'zero'].map(each).join(' ')}
  while (r) begin r = 0; k = k + 1; end $display("%0d", k);`)), [...Array(4).fill(['0111', 'taken']).flat(), '1000', 'not taken', '1']);
});

test('#11136 a signed value whose top bit is z, widened: z; x with an x, 0 when unsigned; up to 70 bits', () => {
  const show = 'reg signed [1:0] s; reg [1:0] u; reg [7:0] y; reg signed [69:0] w; reg signed [7:0] a; reg signed [3:0] b;';
  assert.deepEqual(outW(tb(show, `s = 2'bz0; y = s; $display("%b", y); y = 2'sdz; $display("%b", y);
  s = 2'bx1; y = s; $display("%b", y); u = 2'bz1; y = u; $display("%b", y); y = $signed(u); $display("%b", y); y = {u}; $display("%b", y);
  a = 8'bz; b = 4'bz; $display("%b", a === b); s = 2'bz1; w = s; $display("%b", w === {{69{1'bz}}, 1'b1});
  y = s + 8'sd0; $display("%b", y); y = s | 8'sd0; $display("%b", y); a = s; $display("%b", a >>> 1);`)),
  ['zzzzzzz0', 'zzzzzzzz', 'xxxxxxx1', '000000z1', 'zzzzzzz1', '000000z1', '1', '1', 'xxxxxxxx', 'xxxxxxx1', 'zzzzzzzz']);
});
