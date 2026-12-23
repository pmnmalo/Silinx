// Verilog translated to VHDL: a vector multiplied, divided or combined by an integer whose value the translator does not
// know, a parameter or an expression of one (#9779): numeric_std makes the integer a vector as wide as the other operand, so
// that operand is first resized to the width Verilog computes at. The expected values worked out here with JavaScript's
// integers, at 16 bits; expressions of constants only, at their own width and sign (#9782); the Verilog and its translation both simulated, the parameter at its default and at another value.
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

// [expression, y's width, its value of h (3 bits) and c (5 bits, signed)] at Verilog's widths, worked out by hand: 16'd1 - 16'd2 is ffff
const CONSTANTS = [
  ["h < 16'd1 - 16'd2", 1, () => 1], ["16'd1 - 16'd2 == 16'hffff", 1, () => 1], ["-1 < 5'd3", 1, () => 0], ['-1 < 3', 1, () => 1],
  ["(4'd0 - 4'd1) / 4'd2", 4, () => 7], ["(8'd0 - 8'd4) >> 1", 8, () => 126], ["16'd5 / -16'd1", 16, () => 0], ["(8'sd100 + 8'sd100) / 8'sd2", 8, () => -28],
  ["h * (3'd0 - 4'd1)", 16, h => h * 65535], ["h + (3'd0 - 4'd1)", 16, h => h + 65535], ["h / (3'd1 - 8'd4)", 8, () => 0], ["(h | 1) * (1 - 5)", 8, h => (h | 1) * -4],
  ["16'hbeef * 16'hbeef", 32, () => 0xbeef ** 2], ["33'd1 << 32", 33, () => 2 ** 32], ["(32'd1 << 40) + h", 33, h => h], ['(2147483647 + 1) < c', 1, () => 1],
  ["8'd200 + 8'd100 > 8'd50", 1, () => 0], ["c * (4'sb1000 <<< 5)", 12, (h, c) => c * -256], ["8'sh1 - c[0] * (4'sb1000 <<< 5)", 9, (h, c) => 1 + (c & 1) * 256], ["(-(4'sb1000 <<< 5)) * c", 9, (h, c) => c * 256],
  ["~4'sh1 <= c", 1, (h, c) => +(c >= -2)], ["$signed(1 | h[0]) + h", 8, h => 1 + h],
  ['h | (0 % 7)', 8, h => h], ['h ^ (3 - 3)', 8, h => h],
];
const bits = w => (w === 1 ? '' : `[${w - 1}:0] `);
test('#9782, #9880 an expression of constants, at its width and sign in Verilog; ~ of a signed literal, signed', () => {
  for (const [expr, w, f] of CONSTANTS) {
    const v = `module t(input [2:0] h, input signed [4:0] c, output ${bits(w)}y);\n  assign y = ${expr};\nendmodule\n`, t = translateSource(v, { path: 't.v', to: 'vhdl' });
    assert.deepEqual([t.ok, t.errors ?? []], [true, []], expr);
    const tb = `module tb; reg [2:0] h; reg signed [4:0] c; wire ${bits(w)}y; integer i; t dut (.h(h), .c(c), .y(y));
      initial begin for (i = 0; i < 32; i = i + 1) begin h = i; c = i; #10 $display("%0d", y); end $finish; end endmodule`;
    const want = [...Array(32)].map((_, i) => String(BigInt.asUintN(w, BigInt(f(i % 8, i > 15 ? i - 32 : i)))));
    for (const [path, text] of [['t.v', v], ['t.vhd', t.text]]) {
      const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
      assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
      assert.deepEqual(r.sim.log.map(l => String(l.text).trim()).filter(s => /^[\dx]+$/.test(s)), want, `${expr}: ${path}\n${text}`);
    }
  }
});

test('#9782 the VHDL written: a constant kept as it is where it is the same number', () => {
  const y = (e, w = 16) => /y <= (.*);/.exec(translateSource(`module t(input [15:0] a, output ${bits(w)}y);\n  assign y = ${e};\nendmodule\n`, { path: 't.v', to: 'vhdl' }).text)[1];
  assert.equal(y("a < 16'd1 - 16'd2", 1), "'1' when unsigned(a) < 65535 else '0'");
  assert.equal(y('a + (3 - 1)'), 'std_logic_vector(unsigned(a) + (3 - 1))');
});

test('#9690 ~^ of a condition in an expression of more than one bit: refused with its line, not given its low bit only', () => {
  const t = translateSource('module t(input [1:0] b, input [1:0] d, output y);\n  assign y = ((d == 1) ~^ (|b)) && 1;\n  wire [7:0] n = 1;\n  assign z = ((d % 2) ~^ (|b)) && 1;\nendmodule\n', { path: 't.v', to: 'vhdl' });
  assert.equal(t.ok, false);
  assert.deepEqual(t.errors.map(e => e.line), [4]);
});

test('#10008 a division by a constant 0, x in Verilog: refused with its line', () => {
  for (const e of ['4 / 0', "4'd3 % 2'd0", "-4'sd1 / 2'd0", 'a / 0', "a % 4'd0", "a / 40'd0", 'a + 4 / 0']) {
    for (const [v, line] of [[`  assign y = ${e};`, 2], [`  wire z;\n  assign y = ${e};`, 3], ...(e.includes('a') ? [] : [[`  wire z;\n  localparam signed [5:0] P = ${e};\n  assign y = P;`, 3], [`  wire z;\n  parameter P = ${e};\n  assign y = P;`, 3], [`  wire z;\n  reg [7:0] r = ${e};\n  assign y = r;`, 3]])]) {
      const t = translateSource(`module t(input [7:0] a, output [7:0] y);\n${v}\nendmodule\n`, { path: 't.v', to: 'vhdl' });
      assert.deepEqual([t.ok, t.errors], [false, [{ line, message: 'a division by a constant 0 cannot be translated to VHDL' }]], v);
    }
  }
  assert.equal(translateSource("module t(input [7:0] a, output [7:0] y);\n  assign y = a / 4'd2 + 0 / 3;\nendmodule\n", { path: 't.v', to: 'vhdl' }).ok, true);
});
