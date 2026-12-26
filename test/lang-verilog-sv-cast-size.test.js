// SystemVerilog's casts to a size that is a parameter or an expression, to a type named through its package, and to integer, time,
// logic and reg (#11173, IEEE 1800-2017 6.24.1). The results are Icarus Verilog 13.0's and Verilator 5.054's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { flowFrontEnd } from '../core/synth-front.js';

const PK = 'package pk; typedef logic [3:0] n_t; typedef logic signed [7:0] s_t; localparam W = 5; endpackage\n';
const show = (fmt, args, warnings = []) => outW(`${PK}module tb import pk::W; #(parameter Q = 4) (); localparam P = 6; logic [2:0] a = 4, b = 5; logic signed [3:0] s = -3;
  initial #1 $display("${fmt}", ${args}); endmodule`, warnings)[0];

test('#11173 a size: a parameter, in brackets, a system function, a condition; signed ones extended by their sign', () => {
  assert.equal(show('%0d %0d', "P'(a + b), (P+1)'(a * b)"), '9 20');
  assert.equal(show('%b %b', "P'(s), (P)'(s)"), '111101 111101');
  assert.equal(show('%b', "$clog2(40)'(s)", ['3: $clog2 is not supported by XST (ISE 14.7); use a constant function instead']), '111101');
  assert.equal(show('%b %b %b', "W'(a), pk::W'(3'b111), (Q*2)'(a - b)"), '00100 00111 11111111');
  assert.equal(show('%b %b', "{P'(a), 3'(b)}, (P > 3 ? 9 : 2)'(1'b1)"), '000100101 000000001');
  assert.equal(show('%0d %0d %0d', "Q'(s) + 0, $bits(P'(a)), 8'(P'(s))"), '-3 6 -3');
});

test('#11173 a type: its package\'s, integer, time, logic and reg', () => {
  assert.equal(show('%0d %0d', "integer'(a + b), pk::n_t'(a + b)"), '9 9');
  assert.equal(show('%0d %0d', "pk::s_t'(s), integer'(s)"), '-3 -3');
  assert.equal(show('%b %b %0d', "logic'(a), reg'(b), $bits(time'(a))"), '0 1 64');
});

test('#11173 a size that is none: 0, negative, unknown, a real, a string, a signal', () => {
  const said = (e) => diags(`module tb; localparam Z = 0, R = 1.5; logic [3:0] a; logic [7:0] b;\n  initial b = ${e};\nendmodule`).map((d) => `${d.severity} ${d.line}: ${d.message}`);
  for (const e of ["Z'(a)", "(-1)'(a)", "(1'bx)'(a)", "R'(a)", "\"s\"'(a)", "0'(a)"]) assert.deepEqual(said(e), ['error 2: the size of a cast is a number of bits, 1 or more'], e);
  assert.deepEqual(said("(a)'(a)"), ['error 2: the size of a cast is a constant expression']);
  assert.deepEqual(said("nn'(a)"), ["error 2: cast to 'nn' is not supported"]);
});

test('#11173 the synthesis: a parameter\'s size is the number\'s', () => {
  const text = (c) => { const r = flowFrontEnd([{ path: 't.sv', lang: 'verilog', text: `${PK}module top #(parameter P = 6)(input logic [2:0] a, b, input logic signed [3:0] s, output logic [7:0] y, z, w);
  assign y = ${c[0]}(a + b); assign z = ${c[1]}(s); assign w = ${c[2]}(a * b);
endmodule` }], 'top'); assert.deepEqual([r.errors, r.warnings], [[], []]); return r.input().text; };
  assert.equal(text(["P'", "(P+1)'", "pk::n_t'"]), text(["6'", "7'", "4'"]));
});
