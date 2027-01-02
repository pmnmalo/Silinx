// A design with a logic loop on its critical path, synthesized (#11837): its warnings are exactly Yosys's `found logic loop`,
// with nothing of the engine's ("Maximum call stack size exceeded"); the same design with no loop: no warning, its critical
// path worked on. The steps alone: packages/silinx-fpga/test/synth-logic-loop.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

// s through 4 levels of logic, from itself (`s & x[0]`) or from a flip-flop only
const LOGIC = first => `module e(input clk, input [11:0] d, output reg q);
  reg [11:0] x;
  wire s;
  wire u = ${first} ^ x[1], v = (u | x[2]) ^ (x[3] & x[4]), w = (v & x[5]) ^ x[6];
  assign s = (w | x[7]) ^ (x[8] & x[9]);
  always @(posedge clk) begin x <= d; q <= (s & x[10]) ^ x[11]; end
endmodule
`;
const synth = (first, family, effort) => synthesizeOpen(elaborate(compile([{ path: 'e.v', lang: 'verilog', text: LOGIC(first) }]), 'e'), { family, run: yosysNode, effort });

for (const [family, effort] of [['spartan3e', 'high'], ['spartan3e', 'normal'], ['spartan3a', 'high'], ['spartan6', 'high']]) {
  test(`#11837 ${family}, effort ${effort}: a design with a logic loop warns of the loop only; with none, no warning`, { timeout: 120000 }, async () => {
    const r = await synth('(s & x[0])', family, effort);
    assert.deepEqual(r.warnings, ['Warning: found logic loop in module e:']);
    for (const l of r.log ?? []) assert.doesNotMatch(l, /call stack|could not be made shallower|could not be mapped again/);
    assert.equal(r.cells.FDRE, 13);
    // (the 4-input LUTs' critical path, not worked on)
    if (family !== 'spartan6' && effort === 'high') assert.deepEqual(r.depth.resynth, { kept: false, failed: 'the design has a logic loop' });
    const open = await synth('x[0]', family, effort);
    assert.deepEqual(open.warnings, []);
    assert.equal(open.depth?.resynth?.failed, undefined);
  });
}

test('#11837 two clocks, the loop on the path of the faster one: synthesized, its loop warned of only', { timeout: 120000 }, async () => {
  const text = LOGIC('(s & x[0])').replace('input clk,', 'input clk, clk2, input [15:0] m, n, output reg [15:0] p,')
    .replace('endmodule', '  reg [15:0] a, b;\n  always @(posedge clk2) begin a <= m; b <= n; p <= a * b + a; end\nendmodule');
  for (const effort of ['normal', 'high']) {
    const r = await synthesizeOpen(elaborate(compile([{ path: 'e.v', lang: 'verilog', text }]), 'e'), { family: 'spartan3e', run: yosysNode, effort });
    assert.deepEqual(r.warnings, ['Warning: found logic loop in module e:'], effort);
    assert.equal(Object.keys(r.cells).filter(t => /^MULT18X18/.test(t)).length, 1, JSON.stringify(r.cells));
  }
});
