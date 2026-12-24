// SystemVerilog's concatenation assigned to an unpacked array (IEEE 1800-2017 10.10, #10462): {x, q[0:2]}, its parts' elements
// left to right. It was taken as a concatenation of bits: an internal error in the simulation, a refusal in the synthesis.
// Each form simulated, against values worked out by hand, then its synthesis input too; a shift register's netlist against
// its source; the messages of what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const TB = { path: 'tb.v', text: `module tb;
  reg clk; reg [7:0] x; wire [31:0] a;
  c u(.clk(clk), .x(x), .a(a));
  initial begin
    clk = 0; x = 8'h01; #1 clk = 1; #1 clk = 0; x = 8'hb2; #1 clk = 1; #1 clk = 0; #1 $display("%h", a);
  end
endmodule
` };
const sv = (body) => ({ path: 'c.sv', text: `module c(input logic clk, input logic [7:0] x, output logic [31:0] a);
  ${body}
endmodule
` });
const elab = (body) => elaborate(compile([sv(body)]), 'c');
const messages = (d) => [...d.diags, ...designChecks(d)].map((e) => e.message);
function run(source) {
  const r = simulate([source, TB], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}
const Q = 'logic [7:0] q [0:3];', P = 'logic [7:0] p [0:1]; assign p[0] = x; assign p[1] = 8\'h07;', OUT = 'assign a = {q[0], q[1], q[2], q[3]};';
const START = 'initial q = \'{8\'h11, 8\'h22, 8\'h33, 8\'h44};';

const FORMS = {
  'a shift register': [`${Q} ${START} always_ff @(posedge clk) q <= {x, q[0:2]}; ${OUT}`, 'b2011122'],
  'a shift register, the range down': [`logic [7:0] q [3:0]; ${START} always_ff @(posedge clk) q <= {q[2:0], x}; ${OUT}`, 'b2014433'],
  'a blocking assignment': [`${Q} ${START} always_ff @(posedge clk) q = {q[1:3], x}; ${OUT}`, '334401b2'],
  'elements alone': [`${Q} always_comb q = {x, 8'h01, x, 8'h02}; ${OUT}`, 'b201b202'],
  'elements of other widths, sized as assigned': [`${Q} always_comb q = {x[3:0], 1, x + 8'h01, 9'h1ff}; ${OUT}`, '0201b3ff'],
  'elements with a sign': [`logic signed [7:0] q [0:3]; logic signed [3:0] s; assign s = x[3:0] ^ 4'hc; always_comb q = {s, s, s, s}; ${OUT}`, 'fefefefe'],
  'arrays': [`${Q} ${P} always_comb q = {p, p}; ${OUT}`, 'b207b207'],
  'arrays of the opposite direction': [`${Q} logic [7:0] p [1:0]; assign p[0] = x; assign p[1] = 8'h07; always_comb q = {p, p}; ${OUT}`, '07b207b2'],
  'a continuous assignment': [`${Q} ${P} assign q = {p, 8'h1, x}; ${OUT}`, 'b20701b2'],
  'to a slice': [`${Q} ${P} always_comb begin q[0] = 0; q[1:3] = {p, x}; end ${OUT}`, '00b207b2'],
  'a declaration\'s': [`logic [7:0] q [0:3] = {8'h01, 8'h02, 8'h03, 8'h04}; ${OUT}`, '01020304'],
  'integers': [`int q [0:3]; always_comb q = {x, 1, 2, 3}; assign a = {q[0][7:0], q[1][7:0], q[2][7:0], q[3][7:0]};`, 'b2010203'],
  'a concatenation of bits, as before': [`${Q} assign q[0] = x; assign a = {q[0], q[0], 8'h01, x};`, 'b2b201b2']
};
for (const [name, [body, expected]] of Object.entries(FORMS)) {
  test(`#10462 a concatenation assigned to an unpacked array: ${name}`, () => {
    assert.equal(run(sv(body)), expected);
    const d = elab(body);
    assert.deepEqual(d.diags.map((e) => e.message), []);
    assert.equal(run({ path: 'c.v', text: synthesisInput(d).text }), expected, 'the synthesis input');
  });
}

test('#10462 given to a function: simulated, and refused by the synthesis with its message', () => {
  const body = `function automatic logic [31:0] f(input logic [7:0] w [0:3]); return {w[0], w[1], w[2], w[3]}; endfunction ${P} assign a = f({p, 8'h03, x});`;
  assert.equal(run(sv(body)), 'b20703b2');
  assert.throws(() => synthesisInput(elab(body)), /a concatenation of arrays used as a whole value/);
});

test('#10462 a shift register\'s netlist against its source, no warnings', async () => {
  const d = elab(`${Q} ${START} always_ff @(posedge clk) q <= {x, q[0:2]}; ${OUT}`);
  assert.deepEqual(messages(d), []);
  const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
  assert.deepEqual(r.warnings.filter((l) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(l)), []);
  const same = compareNetlist(d, r, { name: 'shift register' });
  assert.equal(same.status, 'pass', same.report ?? same.reason);
});

const REFUSED = {
  'an array in a concatenation of bits': [`${Q} assign a = {q};`, 'an unpacked array in a concatenation of bits: only its elements can be'],
  'too few elements': [`${Q} always_comb q = {x, x}; ${OUT}`, 'a concatenation of 2 elements assigned to an array of 4'],
  'an array of other elements': [`${Q} logic [3:0] p [0:1]; always_comb q = {x, x, p}; ${OUT}`, "operand 3 of '{…}' has elements of 4 bits, and the array's have 8"]
};
for (const [name, [body, message]] of Object.entries(REFUSED)) {
  test(`#10462 an error at its line: ${name}`, () => {
    assert.deepEqual([...new Set(elab(body).diags.map((e) => `${e.severity} ${e.line}: ${e.message}`))], [`error 2: ${message}`]);
  });
}
