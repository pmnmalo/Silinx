// A Verilog case of a signed selector whose choices are wider than it (#11876): written at the selector's own width, so that Yosys sees when
// its choices are all the selector's values; the circuit against the simulator, and the exact latch warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const files = (sel, items, { kw = 'case', head = 'always @*' } = {}) => [{ path: 't.sv', lang: 'verilog', text: `module t(input clk, input [7:0] c, output reg [3:0] q);
  reg [3:0] r;
  ${head} begin ${kw} (${sel}) ${items} endcase q = r; end
endmodule
` }];
const S2 = '$signed(c[1:0])', EACH = '0: r = c[7:4]; 1: r = c[3:0]; -1: r = c[5:2]; -2: r = 4\'d0;';
const run = sources => diffSynth({ name: 't', sources, top: 't', sim: { cycles: 300 }, seed: 1 });
const latches = r => r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.*?)' from/.exec(w)?.[1] ?? w);

// [name, the design]: every value of the selector has its choice
const ALL = [
  ['plain numbers', files(S2, EACH)],
  ['in another order, with choices that are none of its values', files(S2, `-2: r = 4'd0; 5: r = 4'd1; 1, 2: r = c[3:0]; -3: r = 4'd2; -1: r = c[5:2]; 0: r = c[7:4];`)],
  ['a value said twice: the first one', files(S2, `${EACH} 4'sb1111: r = 4'd3;`)],
  ['casez', files(S2, EACH, { kw: 'casez' })],
  ['casex', files(S2, EACH, { kw: 'casex' })],
  ['one bit, 0 and -1', files('$signed(c[0])', '0: r = c[7:4]; -1: r = c[3:0];')],
  ['three bits', files('$signed(c[2:0])', `0, 1: r = c[7:4]; 2, 3: r = c[6:3]; -1, -2, -3: r = c[5:2]; -4: r = 4'd0;`)],
];
for (const [name, sources] of ALL) {
  test(`#11876 a signed selector with a choice for each value: ${name}: the right circuit, no latch`, async () => {
    const r = await run(sources);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(toVerilog(designOf(sources, 't')).warnings, []);
  });
}

test('#11876 a signed selector with a value of no choice: the latch it asks for; with a default, none', async () => {
  for (const [items, said] of [
    ["0: r = c[7:4]; 1: r = c[3:0]; -1: r = c[5:2];", ['r']],
    ["0: r = c[7:4]; 1: r = c[3:0]; -1: r = c[5:2]; default: r = 4'd9;", []],
    ["5: r = 4'd1; default: r = c[7:4];", []],
    ["5: r = 4'd1; 0: r = c[7:4];", ['r']],
  ]) {
    const r = await run(files(S2, items));
    assert.equal(r.status, 'pass', `${items} ${r.reason}`);
    assert.deepEqual(latches(r), said, items);
  }
});

test('#11876 in a clocked process, and a choice with a z, that stays as it is written', async () => {
  for (const sources of [
    files(S2, EACH, { head: 'always @(posedge clk)' }),
    files(S2, "3'sb0?0: r = c[7:4]; 1: r = c[3:0]; -1: r = c[5:2]; default: r = 4'd0;", { kw: 'casez' }),
  ]) {
    const r = await run(sources);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings, []);
  }
});

test('#11876 only the signed selector narrower than its choices is written at its own width', () => {
  const heads = (sel, items) => /case \((.*)\)\n/.exec(toVerilog(designOf(files(sel, items), 't')).text)[1];
  assert.equal(heads(S2, EACH), "$signed(2'(c >> 0))");
  assert.doesNotMatch(toVerilog(designOf(files(S2, "5: r = 4'd1; default: r = c[7:4];"), 't')).text, /\bcase\b/);   // (no choice left: its default alone)
  assert.match(heads('c[1:0]', "0: r = c[7:4]; 1: r = c[3:0]; 2: r = c[5:2]; 3: r = 4'd0;"), /^32'/);
  assert.match(heads(S2, "2'd0: r = c[7:4]; 1: r = c[3:0]; default: r = 4'd0;"), /^32'/);   // (one unsigned choice: all as unsigned)
});
