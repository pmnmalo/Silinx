// A Verilog case of an expression with an operation on constants, folded to its value at the choices' width, past its own (#11919)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth } from './diff-synth.js';

const run = body => diffSynth({ name: 't', sources: [{ path: 't.sv', lang: 'verilog', text: `module t(input [7:0] c, output reg [3:0] q);
  wire [1:0] s = c[1:0]; reg [3:0] v;
  always @(*) begin ${body} q = v; end
endmodule
` }], top: 't', sim: { cycles: 200 }, seed: 1 });
const FOUR = '0: v = c[7:4]; 1: v = c[3:0]; 2: v = c[5:2]; 3: v = c[6:3]; endcase';

for (const [sel, choices] of [["(2'd2 + 2'd3) | s", FOUR], ["c[7] ? -2'd1 : s", FOUR.replace(/(\d): v/g, "3'd$1: v")], ["-2'd1 ^ s", FOUR]]) {
  test(`#11919 case (${sel}): a value past its width has no choice, and the variable keeps its own`, async () => {
    const r = await run(`if (c[2]) v = c[7:4]; else case (${sel}) ${choices}`);
    assert.equal(r.status, 'pass', r.reason);
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /^Warning: Latch inferred for signal/);
  });
}

for (const sel of ["~2'd1 & s", "(2'd2 + 2'd3) & s", "(2'd1 + 2'd1) | s"]) {
  test(`#11919 case (${sel}): never past its width, every value given: no latch`, async () => {
    const r = await run(`case (${sel}) ${FOUR}`);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  });
}
