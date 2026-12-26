// Verilog: what an instance or a defparam gives a parameter with a range or a type is computed as wide as the parameter, its carry
// kept, with a warning where ISE builds another value (part of #11137). The values are Icarus Verilog 13.0's but for the parameter with no range; Verilator's and XST's are cut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { flowFrontEnd } from '../core/synth-front.js';

const said = (name, mod, a, w, b, own) => `parameter '${name}' of '${mod}' is ${a}, its value computed at the parameter's ${w} bits; ISE builds ${b}, computed at the ${own} bits of the expression`;
const warned = (src, top = 'tb') => diags(src, top).map((d) => `${d.severity} ${d.line}: ${d.message}`);

test('#11137 what an instance gives, by name, in order, by defparam and in a generate; a parameter with no range takes the value as it is', () => {
  assert.deepEqual(outW(`module sub #(parameter [3:0] S = 0, parameter T = 0, parameter integer I = 0, parameter signed [5:0] G = 0)();
  initial $display("%0d %0d %0d %0d", S, T, I, G);
endmodule
module old; parameter [3:0] S = 0; initial $display("%0d", S); endmodule
module tb; parameter a = 3'd4; parameter b = 3'd5; localparam signed [3:0] g = 4'sd7; genvar k;
  sub #(.S(a + b), .T(a + b), .I(a + b), .G(g + g)) u();
  sub #(a + b, a + b, a + b, g + g) v();
  old o(); defparam o.S = a + b;
  generate for (k = 0; k < 2; k = k + 1) begin : n old #(.S(a + b + k)) w(); end endgenerate
endmodule`, [...[6, 7].flatMap((l) => [said('S', 'sub', 9, 4, 1, 3), said('I', 'sub', 9, 32, 1, 3), said('G', 'sub', 14, 6, -2, 4)].map((m) => `${l}: ${m}`)), `8: ${said('S', 'old', 9, 4, 1, 3)}`]).sort(),
  ['10', '9', '9', '9 1 9 14', '9 1 9 14']);
});

test('#11137 the warning at the override\'s own line, once: an array of instances, a loop, an instance made many times', () => {
  assert.deepEqual(warned(`module leaf; parameter [3:0] P = 0; endmodule
module mid; parameter a = 3'd4, b = 3'd5;
  leaf #(
    .P(a + b)
  ) u [3:0] ();
endmodule
module tb; genvar k; mid m1(); mid m2();
  generate for (k = 0; k < 3; k = k + 1) begin : g leaf #(.P(3'd6 + 3'd6)) w(); end endgenerate
endmodule`), [`warning 4: ${said('P', 'leaf', 9, 4, 1, 3)}`, `warning 8: ${said('P', 'leaf', 12, 4, 4, 3)}`]);
});

test('#11137 SystemVerilog\'s types; an operator each', () => {
  const one = (type, value) => warned(`module leaf #(parameter ${type} P = 0)(); endmodule\nmodule tb; localparam logic [2:0] a = 4, b = 5; localparam logic signed [2:0] n = -4;\n  leaf #(.P(${value})) u();\nendmodule`);
  assert.deepEqual(one('int', 'a + b'), [`warning 3: ${said('P', 'leaf', 9, 32, 1, 3)}`]);
  assert.deepEqual(one('logic [7:0]', 'a * b'), [`warning 3: ${said('P', 'leaf', 20, 8, 4, 3)}`]);
  assert.deepEqual(one('logic [3:0]', '~a'), [`warning 3: ${said('P', 'leaf', 11, 4, 3, 3)}`]);
  assert.deepEqual(one('logic [3:0]', 'a << 1'), [`warning 3: ${said('P', 'leaf', 8, 4, 0, 3)}`]);
  assert.deepEqual(one('logic signed [3:0]', '-n'), [`warning 3: ${said('P', 'leaf', 4, 4, -4, 3)}`]);
});

test('#11137 no warning where both widths give one value, nor with no width, a narrower parameter, a string or a real', () => {
  assert.deepEqual(warned(`module leaf #(parameter [3:0] P = 0, parameter Q = 0, parameter [1:0] R = 0, parameter N = "a", parameter real X = 0.0, parameter integer I = 0)(); endmodule
module tb; parameter a = 3'd4; parameter b = 3'd2; parameter W = 8;
  leaf #(.P(a + b), .Q(3'd7 + 3'd7), .R(3'd7 + 3'd7), .N("xyz"), .X(1.5), .I(W * 2 - 1)) u();
  leaf #(.P(4'd9), .I(a), .Q(W + 1)) v();
  leaf #(.P({a, 1'b0}), .I(a > b), .Q(-1)) w();
  leaf x(); defparam x.P = a + b, x.I = W + 1;
endmodule`), []);
});

test('#11137 the synthesis: the value simulated in its netlist, the warning in its log', () => {
  const r = flowFrontEnd([{ path: 'src/top.v', lang: 'verilog', text: `module leaf(output [3:0] y); parameter [3:0] P = 0; assign y = P; endmodule
module top(output [3:0] y, z);
  parameter a = 3'd4, b = 3'd5;
  leaf #(.P(a + b)) u(y);
  leaf v(z); defparam v.P = a + b;
endmodule` }], 'top');
  assert.deepEqual([r.errors, r.warnings], [[], [4, 5].map((l) => `"src/top.v" line ${l}: ${said('P', 'leaf', 9, 4, 1, 3)}`)]);
  assert.equal(r.input().text.match(/4'h9/g).length >= 2, true, r.input().text);
  assert.doesNotMatch(r.input().text, /4'h1/);
});
