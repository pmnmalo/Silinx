// Verilog translated to VHDL: a vector multiplied, divided or combined by an integer whose value the translator does not
// know, a parameter or an expression of one (#9779): numeric_std makes the integer a vector as wide as the other operand, so
// that operand is first resized to the width Verilog computes at. The expected values worked out here with JavaScript's
// integers, at 16 bits; the Verilog and its translation both simulated, the parameter at its default and at another value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

const CASES = [
  ['h * P', (h, P) => h * P], ['(P - 1) * h', (h, P) => (P - 1) * h], ['h * (P + 1) + 1', (h, P) => h * (P + 1) + 1], ['h * h * P', (h, P) => h * h * P],
  ['h / (P + 1)', (h, P) => Math.floor(h / (P + 1))], ['h % (P + 1)', (h, P) => h % (P + 1)], ['P / (h + 1)', (h, P) => Math.floor(P / (h + 1))],
  ['h | P', (h, P) => h | P], ['h ^ P', (h, P) => h ^ P], ['h & P', (h, P) => h & P], ['h * P > 100 ? 1 : 2', (h, P) => (h * P > 100 ? 1 : 2)],
  ['h * (5 << 5)', (h) => h * 160], ['h * (3 * 100)', (h) => h * 300], ['h + P', (h, P) => h + P], ['h - P', (h, P) => h - P],
];
const values = (path, text, P) => {
  const tb = `module tb; reg [2:0] h; wire [15:0] y; integer i; t #(.P(${P})) dut (.h(h), .y(y));
    initial begin for (i = 0; i < 8; i = i + 1) begin h = i; #10 $display("%0d", y); end $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual(r.errors, [], text);
  return r.sim.log.map((l) => String(l.text).trim()).filter((s) => /^\d+$/.test(s)).map(Number);
};

test('#9779 a vector and a parameter, or an expression of constants: at Verilog\'s width in the VHDL', () => {
  for (const [expr, f] of CASES) {
    const v = `module t #(parameter P = 160) (input [2:0] h, output [15:0] y);\n  assign y = ${expr};\nendmodule\n`;
    const t = translateSource(v, { path: 't.v', to: 'vhdl' });
    assert.deepEqual([t.ok, t.errors ?? []], [true, []], expr);
    for (const P of [160, 3]) {
      const want = [...Array(8)].map((_, h) => f(h, P) & 0xffff);
      assert.deepEqual(values('t.v', v, P), want, `${expr}, P = ${P}: the Verilog`);
      assert.deepEqual(values('t.vhd', t.text, P), want, `${expr}, P = ${P}: ${t.text}`);
    }
  }
});

test('#9793 a negated literal of 32 bits or more in a wider expression: at that width in the VHDL', () => {
  // (f is 0: each value 2^33 - 511 taken through the operator, by JavaScript's BigInt)
  const m = 2n ** 33n - 511n;
  for (const [expr, want] of [["(-'h1ff) + f", m], ["(-32'd511) + f", m], ["(-'h1ff) % 255 + f", m % 255n], ["(-'h1ff) / 255 + f", m / 255n], ["(-32'd511) % 32'd255 + f", m % 255n]]) {
    const v = `module t(input [32:0] f, output [32:0] y);\n  assign y = ${expr};\nendmodule\n`, t = translateSource(v, { path: 't.v', to: 'vhdl' });
    assert.deepEqual([t.ok, t.errors ?? []], [true, []], expr);
    const tb = 'module tb; reg [32:0] f = 0; wire [32:0] y; t dut (.f(f), .y(y)); initial begin #10 $display("%0d", y); $finish; end endmodule';
    for (const [path, text] of [['t.v', v], ['t.vhd', t.text]]) {
      const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, [], text);
      assert.equal(String(r.sim.log[0].text).trim(), String(want), `${expr}: ${path}`);
    }
  }
});
