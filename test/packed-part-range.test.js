// A bit or a part-select written past its packed member (#10400): it landed in the next member. By IEEE 1800-2017 11.5.1 the
// bits out of range change nothing, and those in range are written. Values worked out by hand, blocking and non-blocking, at
// constant and at variable indices, a module variable's and an automatic one's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const TYPES = `typedef struct packed { logic [3:0] h, l; } rec;
  typedef struct packed { rec a, b; } outer;`;
function run(text) {
  const r = simulate([{ path: 't.sv', text }], 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text);
}
// [the variable, k, the write, its value after (from 0)]
const WRITES = [
  ['rec v', 7, 'v.l[k] = 1;', '00000000'], ['rec v', 3, 'v.l[k] = 1;', '00001000'], ['rec v', 4, 'v.h[k] = 1;', '00000000'],
  ['rec v', -1, 'v.h[k] = 1;', '00000000'], ['rec v', -1, 'v.l[k] = 1;', '00000000'],
  // (part-selects: out, over the top, over the bottom, wider than the member)
  ['rec v', 5, "v.l[k -: 2] = 2'b11;", '00000000'], ['rec v', 3, "v.l[k +: 2] = 2'b11;", '00001000'], ['rec v', 0, "v.h[k -: 2] = 2'b10;", '00010000'],
  ['rec v', 2, "v.l[k +: 4] = 4'b0110;", '00001000'], ['rec v', -1, "v.h[k +: 6] = 6'b101101;", '01100000'],
  ['logic [1:0][3:0] v', 7, 'v[0][k] = 1;', '00000000'], ['logic [1:0][3:0] v', 2, 'v[1][k] = 1;', '01000000'],
  // (nested: past the member, in the whole or in the member's own struct)
  ['outer v', 5, 'v.b.l[k] = 1;', '0000000000000000'], ['outer v', 4, 'v.b.h[k] = 1;', '0000000000000000'], ['outer v', 1, 'v.b.h[k] = 1;', '0000000000100000'],
  // (a concatenation's: the bits out of range take theirs all the same)
  ['rec v', 3, "{v.h[k +: 2], v.l[1:0]} = 4'b0110;", '10000010'],
  // (a vector's own, as before)
  ['logic [7:0] v', 9, 'v[k] = 1;', '00000000'], ['logic [7:0] v', 7, "v[k +: 2] = 2'b01;", '10000000'],
];
test('#10400 a bit or a part-select past a packed member writes nothing there, neither in the next member', () => {
  const name = (d) => d.replace(/ v$/, '');
  const all = (body) => run(`module tb;
  ${TYPES}
  int k;
  ${WRITES.map(([d], i) => `${name(d)} v${i};`).join('\n  ')}
  ${body}
endmodule
`);
  const want = WRITES.map((w) => w[3]), on = (t, i) => t.replaceAll(/\bv\b/g, `v${i}`);
  assert.deepEqual(all(`initial begin ${WRITES.map(([, k, w], i) => `v${i} = 0; k = ${k}; ${on(w, i)} $display("%b", v${i});`).join('\n    ')} end`), want, 'blocking');
  assert.deepEqual(all(`initial begin ${WRITES.map(([, k, w], i) => `v${i} = 0; k = ${k}; ${on(w, i).replace(' = ', ' <= ')} #1 $display("%b", v${i});`).join('\n    ')} end`), want, 'non-blocking');
  const constant = WRITES.map((w, i) => [w, i]).filter(([[, , w]]) => !w.startsWith('{'));
  assert.deepEqual(all(`initial begin ${constant.map(([[, k, w], i]) => `v${i} = 0; ${on(w, i).replace(/\bk\b/, `${k}`)} $display("%b", v${i});`).join('\n    ')} end`), constant.map(([w]) => w[3]), 'constant indices');
  assert.deepEqual(all(`initial begin ${WRITES.map(([d, k, w]) => `begin automatic ${name(d)} v = 0; k = ${k}; ${w} $display("%b", v); end`).join('\n    ')} end`), want, 'an automatic variable');
});
// the synthesis: Yosys's netlist against the simulation (test/diff-synth.js), the positions the index reaches past the member
// included, no warning
const NETLISTS = {
  'a part-select up and one down, partly past their members': 'q <= ~x; q.l[k +: 2] <= x[1:0]; q.h[k -: 2] <= x[3:2];',
  'one wider than its member, and a signed index': 'q <= ~x; q.l[k +: 6] <= x[5:0]; q.h[$signed(k) +: 3] <= x[7:5];',
  'an element at a variable index, its part-select at another': 'p <= ~x; p[k[0]][k +: 3] <= x[2:0];',
  'a bit, and constant ones': 'q <= ~x; q.l[{k[0], k}] <= x[0]; q.h[-1] <= x[1]; q.h[3 +: 2] <= x[3:2];',
};
for (const [name, body] of Object.entries(NETLISTS)) {
  test(`#10400 synthesized as it is simulated: ${name}`, async () => {
    const v = body[0], module = (n, process) => `module ${n}(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [7:0] a);
  struct packed { logic [3:0] h, l; } q;
  logic [1:0][3:0] p;
  ${process}
  assign a = ${v};
endmodule
`;
    const text = `${module('m0', `always_ff @(posedge clk) begin ${body} end`)}${module('m1', `always_comb begin ${body.replaceAll('<=', '=')} end`)}module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [15:0] a);
  m0 u0(clk, k, x, a[7:0]);
  m1 u1(clk, k, x, a[15:8]);
endmodule
`;
    const d = elaborate(compile([{ path: 'c.sv', text }]), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    assert.deepEqual(r.warnings, []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  });
}
test('#10400 a part-select whose index cannot take it out of its member is written once, with no test of its position', () => {
  const text = synthesisInput(elaborate(compile([{ path: 'c.sv', text: `module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [7:0] a);
  struct packed { logic [3:0] h, l; } q;
  always_ff @(posedge clk) begin q <= x; q.h[k[0] +: 2] <= x[1:0]; end
  assign a = q;
endmodule
` }]), 'c')).text;
  assert.equal(text.match(/q\[.*<=/g).length, 1);
  assert.doesNotMatch(text, /if \(32'/);
});
test('#10400 $sformat, $swrite and $random\'s seed write their variable\'s bits in range alone', () => {
  // ("A" is 8'h41)
  const log = run(`module tb;
  struct packed { logic [7:0] h, l; } q;
  struct packed { logic [31:0] h, l; } s;
  int k, r;
  logic [3:0] i;
  initial begin
    q = 0; k = 0; $sformat(q.l[k +: 8], "%s", "A"); $display("%h", q);
    q = 0; k = 6; $sformat(q.l[k +: 8], "%s", "A"); $display("%h", q);
    q = 0; k = 8; $swrite(q.l[k +: 8], "%s", "A"); $display("%h", q);
    q = 0; i = 'x; $swrite(q.l[i +: 8], "%s", "A"); $display("%h", q);
    s = 1; k = 32; r = $random(s.l[k +: 32]); $display("%h", s);
  end
endmodule
`);
  assert.deepEqual(log, ['0041', '0040', '0000', '0000', '0000000000000001']);
});
