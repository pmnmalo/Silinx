// A Verilog case of an expression with no default (#11881): the selector is worked out at its choices' width, so s + 1 goes past two bits and
// a variable the case leaves as it was keeps its value; the circuit against the simulator, and the exact latch warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVerilog } from '../core/synth-verilog.js';
import { designOf } from './compiled-diff.js';
import { diffSynth } from './diff-synth.js';

const files = (sel, choices, kw = 'case') => [{ path: 't.sv', lang: 'verilog', text: `module t(input clk, input [7:0] c, output reg [3:0] q);
  localparam P = 3; wire [1:0] s = c[1:0], m = c[3:2]; reg [3:0] r;
  always @* begin ${kw} (${sel}) ${choices.split(' ').map((ch, i) => `${ch}: r = ${['c[7:4]', 'c[3:0]', 'c[5:2]', "4'd0"][i % 4]};`).join(' ')} endcase q = r; end
endmodule
` }];
const run = sources => diffSynth({ name: 't', sources, top: 't', sim: { cycles: 300 }, seed: 1 });
const latches = r => r.warnings.map(w => /Latch inferred for signal `\\t\.\\(.*?)' from/.exec(w)?.[1] ?? w);
const KEEPS = /the value r keeps/;
const text = sources => toVerilog(designOf(sources, 't')).text;

const PLAIN = '0 1 2 3', SIGNED = '0 1 -1 -2';
for (const [sel, choices, kw] of [
  ["s + 2'd1", PLAIN], ['-s', PLAIN], ['s << 1', PLAIN], ["c[7] ? s : s + 2'd1", PLAIN], ["$signed(s) + 2'sd1", SIGNED],
  ['s * m', PLAIN], ['~s', PLAIN], ['s ~^ m', PLAIN], ['-$signed(s)', SIGNED], ['$signed(s) >> c[7]', SIGNED],
  ["s + 2'd1", "3'd0 3'd1 3'd2 3'd3"], ["s + 2'd1", '0 1 2 P'], ["s + 2'd1", PLAIN, 'casez'], ["s + 2'd1", PLAIN, 'casex'],
]) {
  test(`#11881 ${kw ?? 'case'} (${sel}) ${choices}: past its operands' width the variable keeps its value`, async () => {
    const sources = files(sel, choices, kw), r = await run(sources);
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(latches(r), ['r']);
    assert.match(text(sources), KEEPS);
  });
}

test('#11881 a choice for every value the selector can have, at its own width or a greater one: no latch', async () => {
  for (const [sel, choices] of [
    ["s + 2'd1", "2'd0 2'd1 2'd2 2'd3"], ["$signed(s) + 2'sd1", "2'sd0 2'sd1 -2'sd1 -2'sd2"], ["{s + 2'd1}", PLAIN], ['s', PLAIN],
    ["s + 2'd1", "3'd0 3'd1 3'd2 3'd3 3'd4 3'd5 3'd6 3'd7"],
  ]) {
    const r = await run(files(sel, choices));
    assert.equal(r.status, 'pass', `${sel} ${r.reason}`);
    assert.deepEqual(r.warnings, [], sel);
  }
});

test('#11881 an operation that does not go past its operands\' width: the variable is given in every case, as before', () => {
  for (const [sel, choices] of [
    ['s & m', PLAIN], ['s | m', PLAIN], ['s ^ m', PLAIN], ['c[7] ? s : m', PLAIN], ['s >> c[7]', PLAIN], ['s / m', PLAIN], ['s % m', PLAIN],
    ['$signed(s) & $signed(m)', SIGNED], ['~$signed(s)', SIGNED], ['$signed(s) >>> c[7]', SIGNED],
  ]) assert.doesNotMatch(text(files(sel, choices)), KEEPS, sel);
  assert.match(text(files('$signed(s) / $signed(m)', SIGNED)), KEEPS);   // (-2 / -1 is 2)
});
