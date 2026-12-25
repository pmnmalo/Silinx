// A bit repeated in the compiled engine (core/compiled-exprs.js's sig, #10627): 32 times, all ones is 4294967295, not the -1 of
// JavaScript's 32-bit operators; compared, ordered, chosen by a case, added; against the event simulator, for widths around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { compiledOf, designOf } from './compiled-diff.js';

const WIDTHS = [1, 2, 31, 32, 33, 64];
// of the bit s repeated w times (r), x its one-bit signed extended to w bits, a a word beside them
const FORMS = [
  ["(r == {W{1'b1}})", 1], ['(r > 5)', 1], ['(r >= a[W-1:0])', 1], ['(x == -1)', 1], ['(x < 0)', 1], ['(r != 0)', 1], ['(r === ~{W{1\'b0}})', 1],
  ['(r + 1)', 0], ['(r >> 1)', 0], ['(r ^ a[W-1:0])', 0], ['(r % 7)', 0], ['r', 0],
];
const source = (w) => `module t(input s, input [63:0] a, output [${FORMS.length - 1}:0] y${FORMS.map((_, i) => `, output [63:0] z${i}`).join('')}, output reg [1:0] k, output [63:0] c);
  localparam W = ${w};
  wire signed [0:0] b = s;
  wire [W-1:0] r = {W{s}};
  wire signed [W-1:0] x = b;
${FORMS.map(([f, one], i) => (one ? `  assign y[${i}] = ${f}; assign z${i} = 0;` : `  assign y[${i}] = 0; assign z${i} = ${f};`)).join('\n')}
  always @* case (x) -1: k = 1; 0: k = 2; default: k = 3; endcase
  assign c = {a[3:0], {W{s}}};
endmodule
`;

for (const w of WIDTHS) {
  test(`#10627 a bit repeated ${w} times: the compiled engine as the simulator`, async () => {
    const files = [{ path: 't.sv', lang: 'verilog', text: source(w) }], d = designOf(files, 't');
    const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig])), e = await compiledOf(files, 't');
    const outs = [...ports.keys()].filter((n) => n !== 's' && n !== 'a'), wrong = [];
    [0n, 1n, 0x7fffffffn, 0x80000000n, 0xffffffffn, 0x1234567890abcdefn, (1n << 64n) - 1n].flatMap((a) => [[0, a], [1, a]]).forEach(([s, a], i) => {
      sim.force(ports.get('s'), V.fromInt(BigInt(s), 1, false));
      sim.force(ports.get('a'), V.fromInt(a, 64, false));
      sim.run((i + 1) * 1000);
      e.set('s', s);
      e.set('a', a);
      e.cycle(1);
      for (const n of outs) {
        const want = BigInt(`0b${V.toBin(ports.get(n).val)}`), got = BigInt(e.get(n));
        if (got !== want) wrong.push(`${n}: ${got}, not ${want}, for s = ${s}, a = ${a}`);
      }
      // (and against the values themselves, for s = 1)
      if (s) assert.equal(BigInt(e.get(`z${FORMS.length - 1}`)), (1n << BigInt(w)) - 1n);
      assert.equal(Number(e.get('k')), s ? 1 : 2);
    });
    assert.deepEqual(wrong, []);
  });
}

test('#10627 a case on a one-bit signed argument, extended to 32 bits: the choice -1, not the default', async () => {
  const e = await compiledOf([{ path: 't.sv', lang: 'verilog', text: `module t(input s, output [2:0] y);
  function automatic [2:0] f(input signed [0:0] x); case (x) 1: f = 1; -1: f = 2; 0: f = 3; default: f = 4; endcase endfunction
  assign y = f(s);
endmodule
` }], 't');
  assert.deepEqual([0, 1].map((s) => { e.set('s', s); e.cycle(1); return Number(e.get('y')); }), [3, 2]);
});
