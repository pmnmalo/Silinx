// Verilog: $bits, $size… of a port or a signal declared before it, in the value of a parameter or a localparam (#11252, IEEE
// 1800-2017 20.6, 20.7: the argument's type alone is asked). The values are Icarus Verilog 13.0's and Verilator's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { designOf } from './compiled-diff.js';
import { toVerilog } from '../core/synth-verilog.js';

const errors = (src) => diags(src).map((d) => `${d.severity}: ${d.message}`);

test('#11252 of a net, an integer, a memory, a part, a packed array, a struct and its member, a concatenation, a sum', () => {
  assert.deepEqual(outW(`module tb; localparam W2 = 3;
  typedef struct packed { logic [2:0] h; logic [4:0] l; } s_t; typedef struct { logic [3:0] a; logic [8:0] b; } u_t; typedef enum logic [2:0] {A, B} e_t;
  reg [6:0] r; wire [3:0] w; integer i; logic o; reg [7:0] m [0:15]; logic [1:0][3:0] pk; s_t s; logic signed [9:0] sg; reg [W2:0] v; u_t u; u_t ua [0:2]; e_t en;
  localparam p1 = $bits(r), p2 = $bits(w), p3 = $bits(i), p4 = $bits(o), p5 = $bits(m), p6 = $bits(m[0]), p7 = $bits(r[4:2]), p8 = $bits(pk), p9 = $bits(s);
  parameter q1 = $bits(s.h), q2 = $bits({r, w}), q3 = $bits(r + w), q4 = $bits(v), q5 = $bits(u.b), q6 = $bits(ua[1].a), q7 = $bits(en), q8 = $bits(m[0][$bits(w)-1:0]);
  localparam c1 = $size(m), c2 = $left(r), c3 = $right(m), c4 = $high(sg), c5 = $low(sg), c6 = $increment(m), c7 = $dimensions(m), c8 = $bits(r) * 2 - $size(pk);
  initial begin $display("%0d %0d %0d %0d %0d %0d %0d %0d %0d", p1, p2, p3, p4, p5, p6, p7, p8, p9); $display("%0d %0d %0d %0d %0d %0d %0d %0d", q1, q2, q3, q4, q5, q6, q7, q8);
  $display("%0d %0d %0d %0d %0d %0d %0d %0d", c1, c2, c3, c4, c5, c6, c7, c8); end endmodule`),
  ['7 4 32 1 128 8 3 8 8', '3 11 7 4 9 4 3 4', '16 6 15 9 0 -1 2 12']);
});

test('#11252 of a port whose width a parameter gives, of each instance; the width of a later declaration, a typedef; in a function', () => {
  assert.deepEqual(outW(`module sub #(parameter W = 4)(input [W-1:0] d, output [W-1:0] q); localparam H = $bits(d) / 2, B = $bits(q[H-1:0]); assign q = {d[H-1:0], d[W-1:H]}; initial #1 $display("%m %h %0d", q, B); endmodule
module old(a); input [6:0] a; parameter P = $bits(a); initial #2 $display("%0d", P); endmodule
module tb; reg [15:0] d = 16'h1234; wire [15:0] q; wire [3:0] n; reg [6:0] r; sub #(.W(16)) i(d, q); sub j(4'h9, n); old k(r); old #(.P(2)) l(r);
  typedef logic [$bits(r)-1:0] r_t; r_t rr; reg [$bits(d)+$bits(r)-1:0] x; localparam c = $bits(rr) + $bits(x);
  function integer f(input [2:0] r); f = $bits(r) + $bits(n); endfunction
  localparam g = f(0);
  generate if (c == 30) begin : b reg [11:0] r; localparam z = $bits(r), y = $bits(n); initial #3 $display("%0d %0d %0d %0d", c, g, z, y); end endgenerate
endmodule`), ['tb.i 3412 8', 'tb.j 6 2', '7', '2', '30 7 12 4']);
});

test('#11252 a signal of the module in place of a package\'s name; $clog2 of it, with its own warning', () => {
  assert.deepEqual(outW(`package pk; localparam int G = 9; endpackage
module tb; import pk::*; logic [2:0] G; localparam a = $bits(G); initial $display("%0d", a); endmodule`), ['3']);
  assert.deepEqual(outW(`module tb; reg [6:0] r; localparam a = $clog2($bits(r));
initial $display("%0d", a); endmodule`, ['1: $clog2 is not supported by XST (ISE 14.7); use a constant function instead']), ['3']);
});

test('#11252 the value of a signal is still an error, and so is a signal declared after', () => {
  const not = (n) => [`error: '${n}' is not declared`];
  assert.deepEqual(errors('module tb; reg [6:0] r; localparam p = r; endmodule'), not('r'));
  assert.deepEqual(errors('module tb; reg [6:0] r; localparam p = $bits(r) + r; endmodule'), not('r'));
  assert.deepEqual(errors('module tb; reg [6:0] r; parameter p = r[1]; endmodule'), not('r'));
  assert.deepEqual(errors('module tb; localparam p = $bits(r); reg [6:0] r; endmodule'), not('r'));
  assert.deepEqual(errors('module tb; parameter p = $bits(r); reg [6:0] r; endmodule'), not('r'));
  assert.deepEqual(errors('module tb #(parameter p = $bits(x))(input [6:0] x); endmodule'), not('x'));
  assert.deepEqual(errors('module tb; reg r; localparam p = $bits(zip); endmodule'), not('zip'));
});

test('#11252 no signal is made for it: the design and its Verilog for the synthesis as with the number', () => {
  const text = (n) => toVerilog(designOf([{ path: 't.v', lang: 'verilog', text: `module t(input clk, input [6:0] a, output reg [6:0] q);\nlocalparam N = ${n};\nalways @(posedge clk) q <= a + N;\nendmodule` }], 't')).text;
  assert.equal(text('$bits(a)'), text('7'));
});

test('#11252 $bits of a signal whose own declaration has an error, after the parameters: that error, not an internal one', () => {
  const said = diags({ 't.sv': 'module tb; logic [nope:0] v; integer n;\ninitial begin n = $bits(v); $display("%0d", n); end endmodule' }).map((d) => `${d.line} ${d.severity}: ${d.message}`);
  assert.deepEqual(said, ["1 error: 'nope' is not declared", "2 error: 'v' is not declared"]);
});
