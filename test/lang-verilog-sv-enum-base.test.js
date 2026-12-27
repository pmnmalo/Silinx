// SystemVerilog: an enumeration whose base type is a keyword of Verilog's (logic, reg, integer, time), declared with no typedef
// (#11316, IEEE 1800-2017 6.19). The values are Icarus Verilog 13.0's; in a block, which it does not read, the language's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import { diffSynth } from './diff-synth.js';

const E = '{IDLE, RUN = 2, DONE}';
// [declaration, statements, format, values, what is printed]
const ROWS = [
  [`enum logic [1:0] ${E} s, n;`, 's = RUN; n = s;', '%0d %0d %0d', 's, n, $bits(s)', '2 2 2'], [`enum reg [2:0] ${E} s;`, 's = DONE;', '%0d %0d', 's, $bits(s)', '3 3'],
  [`enum integer ${E} s;`, 's = DONE;', '%0d %0d', 's, $bits(s)', '3 32'], [`enum time ${E} s;`, 's = DONE;', '%0d %0d', 's, $bits(s)', '3 64'],
  ['enum logic signed [1:0] {A = -1, B} s;', 's = A;', '%0d', 's', '-1'], [`enum logic [1:0] ${E} s [0:1];`, 's[1] = RUN;', '%0d', 's[1]', '2'],
  [`enum logic [1:0] ${E} s;`, 's = RUN; s = s.next();', '%0d %s', 's, s.name()', '3 DONE'],
];
test('#11316 in a module, in a block and in a generate block; no warning', () => {
  for (const [decl, run, format, values, want] of ROWS) {
    const print = `#1 $display("${format}", ${values});`;
    assert.deepEqual(outW(`module tb;\n${decl}\ninitial begin ${run} ${print} end endmodule`), [want], decl);
    assert.deepEqual(outW(`module tb;\ninitial begin : b\n${decl} ${run} ${print} end endmodule`), [want], `in a block: ${decl}`);
    assert.deepEqual(outW(`module tb; for (genvar i = 0; i < 1; i++) begin : g\n${decl}\ninitial begin ${run} ${print} end end endmodule`), [want], `in a generate block: ${decl}`);
  }
  assert.deepEqual(outW('module tb; enum logic [1:0] {A, B, C} s = C; initial #1 $display("%0d", s); endmodule'), ['2']);
});

test('#11316 a port, a parameter and a function\'s result, as before; and a state machine, simulated against its netlist', { timeout: 300000 }, async () => {
  assert.deepEqual(outW('module s(input enum logic [1:0] {A, B, C} x, output logic [1:0] y); assign y = x; endmodule\nmodule tb; logic [1:0] a = 2, y; s u(a, y); initial #1 $display("%0d", y); endmodule'), ['2']);
  assert.deepEqual(outW('module tb; parameter enum logic [1:0] {A, B, C} P = B; initial #1 $display("%0d", P); endmodule'), ['1']);
  const text = `module t(input clk, rst, go, output logic [1:0] q);
  enum logic [1:0] {IDLE, RUN, DONE} state, next;
  always_ff @(posedge clk) if (rst) state <= IDLE; else state <= next;
  always_comb case (state) IDLE: next = go ? RUN : IDLE; RUN: next = go ? RUN : DONE; default: next = IDLE; endcase
  assign q = state;
endmodule\n`;
  const r = await diffSynth({ name: 'fsm', sources: [{ path: 't.sv', lang: 'verilog', text }], top: 't', sim: { cycles: 80 } });
  assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, [], false], r.reason);
});
