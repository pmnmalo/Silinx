// Verilog's always blocks translated to VHDL, the values they compute: a combinational block that reads again what it
// assigned with = (#9780), a case item of another width than its selector (#9781), a bit given to a part-select that does
// not end at 0 (#9891), a part of a concatenation (#9924), a shift of constants (#9923), a shift's amount
// (#9942). Each Verilog and its translation simulated with no message, against values worked out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

const vhdl = text => { const r = translateSource(text, { path: 't.v', to: 'vhdl' }); assert.deepEqual([r.ok, r.errors ?? []], [true, []], text); return r.text; };
const refused = text => { const r = translateSource(text, { path: 't.v', to: 'vhdl' }); return [r.ok, r.errors]; };
/** y, of 8 bits, after each value of a from 0 to 63 in turn. */
function values(path, text) {
  const tb = `module tb; reg [5:0] a; wire [7:0] y; integer i; t dut (.a(a), .y(y));
    initial begin for (i = 0; i < 64; i = i + 1) begin a = i; #10 $display("%b", y); end $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
  return r.sim.log.map(l => String(l.text).trim()).filter(s => /^[01xz]{8}$/.test(s));
}
const HEAD = 'module t(input [5:0] a, output reg [7:0] y);\n';
function same(name, body, f) {
  const v = `${HEAD}${body}\nendmodule\n`, h = vhdl(v), want = Array.from({ length: 64 }, (_, a) => (f(a) & 255).toString(2).padStart(8, '0'));
  assert.deepEqual(values('t.v', v), want, `${name}: the Verilog`);
  assert.deepEqual(values('t.vhd', h), want, `${name}: ${h}`);
  return h;
}
const bit = (v, i) => (v >> i) & 1;

test('#9780 a combinational block that reads again what it assigned with =: the value just given, a variable of the block', () => {
  const h = same('y + 1', 'always @* begin y = a; y = y + 1; end', a => a + 1);
  assert.match(h, /process \(a\)\s+variable y_v : std_logic_vector\(7 downto 0\);\s+begin\s+y_v := [^;]*;\s+y_v := std_logic_vector\(unsigned\(y_v\) \+ 1\);\s+y <= y_v;\s+end process;/);
  assert.doesNotMatch(h, /signal/);
  same('its own output in the list', 'always @(a or y) begin y = a; y = y + 1; end', a => a + 1);
  same('a reg read outside too', 'reg [5:0] t; always @* begin t = a; t = t ^ (t >> 1); y = t; end wire [5:0] w = t;', a => a ^ (a >> 1));
  same('a loop', 'integer i; always @* begin y = a; for (i = 0; i < 2; i = i + 1) y[i] = y[7 - i] ^ y[i + 2]; end', a => (a & 0x3c) | bit(a, 2) | bit(a, 3) << 1);
  same('a condition', 'always @* begin y = a; if (y > 40) y = 0; else y[7] = y[0]; end', a => (a > 40 ? 0 : a | (a & 1) << 7));
  same('a memory', 'reg [7:0] m [0:1]; always @* begin m[0] = a; m[1] = m[0] + 3; y = m[1]; end wire [7:0] w = m[0];', a => a + 3);
  let y = 3; // (a latch, its initial value and the ones it keeps)
  same('a latch', 'initial y = 3; always @* begin if (a[0]) y = a; y[7] = ~y[1]; end', a => { if (a & 1) y = a; y = (y & 0x7f) | (bit(y, 1) ^ 1) << 7; return y; });
});

test('#9780 a block that reads nothing again keeps its signals; = and <= to one reg read again refused with its line', () => {
  assert.doesNotMatch(vhdl(`${HEAD}always @* begin y = 0; if (a[0]) y = a; end\nendmodule\n`), /variable/);
  assert.deepEqual(refused(`${HEAD}always @* begin\n y = a;\n y <= y + 1;\n end\nendmodule\n`), [false, [{ line: 4, message: "'y' assigned with = and with <= in one always block cannot be translated to VHDL" }]]);
});

const CASES = [
  ['-1 for 3 bits', 'case (a[2:0]) -1: y = 1; default: y = 0; endcase', () => 0],
  ['wider, in range or not', "case (a[2:0]) 4'd9: y = 1; 5'd6: y = 2; 8: y = 3; default: y = 0; endcase", a => ((a & 7) === 6 ? 2 : 0)],
  ['some of an item', "case (a[2:0]) 9, 1, 4'd12: y = 1; default: y = 0; endcase", a => +((a & 7) === 1)],
  ['given twice, the first taken', "case (a[2:0]) 3'd1: y = 5; 1, 2: y = 6; default: y = 0; endcase", a => ({ 1: 5, 2: 6 }[a & 7] ?? 0)],
  ['a bit', "case (a[0]) 2'd2: y = 1; 1'b1: y = 2; default: y = 3; endcase", a => (a & 1 ? 2 : 3)],
  ['signed, all of them', "case ($signed(a[4:0])) 4'sb1000: y = 1; -1: y = 2; default: y = 0; endcase", a => ({ 24: 1, 31: 2 }[a & 31] ?? 0)],
  ['signed with an unsigned one', "case ($signed(a[4:0])) 4'b1000: y = 1; -1: y = 2; default: y = 0; endcase", a => +((a & 31) === 8)],
  ['localparams', "case (a[2:0]) A: y = 1; B: y = 2; C: y = 3; D: y = 4; default: y = 0; endcase", a => ({ 1: 1, 5: 3 }[a & 7] ?? 0)],
  ['localparams of a range', "case (a[2:0]) C: y = 3; D: y = 4; E: y = 5; default: y = 0; endcase", a => ({ 5: 3, 2: 5 }[a & 7] ?? 0)],
];
test('#9781 a case item of another width than its selector: compared at Verilog\'s width, one that cannot match left out', () => {
  for (const [name, c, f] of CASES) same(name, `localparam A = 1, B = 9; localparam [2:0] C = 5; localparam [3:0] D = 12, E = 2;\nalways @* ${c}`, f);
});
test('#9781 a case item that is not a constant is refused with its line: VHDL has none', () => {
  assert.deepEqual(refused(`${HEAD}always @*\n case (a[2:0])\n a[5:3]: y = 1;\n default: y = 0;\n endcase\nendmodule\n`), [false, [{ line: 3, message: "a case item that is not a constant ('a') cannot be translated to VHDL" }]]);
});

test('#9891 a bit given to a part-select or a vector that does not end at 0: its last bit', () => {
  same('y[7:4]', 'always @* begin y = 0; y[7:4] = a[0]; end', a => (a & 1) << 4);
  same('y[4:4]', 'always @* begin y = 0; y[4:4] = a[0]; end', a => (a & 1) << 4);
  same('signed', 'reg signed [7:0] s; always @* begin s = 0; s[6:3] = a[0]; y = s; end', a => (a & 1) << 3);
  same('[11:4]', 'wire [11:4] w; assign w = a[0]; always @* y = w;', a => a & 1);
  same('[0:7]', 'wire [0:7] w; assign w = a[0]; always @* y = w;', a => a & 1);
  assert.match(vhdl('module t(input e, output [7:0] y);\nassign y[7:4] = e;\nassign y[3:0] = 0;\nendmodule\n'), /y\(7 downto 4\) <= "000" & e;/);
  // (either value of a ?:; a concatenation is refused)
  same('?:', 'always @* begin y = 0; y[7:4] = a[1] ? a[0] : 2; end', a => (a & 2 ? a & 1 : 2) << 4);
  assert.deepEqual(refused(`${HEAD}always @*\n {y[7:4], y[3:0]} = a[0];\nendmodule\n`), [false, [{ line: 3, message: 'an assignment to a concatenation cannot be translated to VHDL' }]]);
});

const OWN = [
  ['a remainder by a wider constant', '{a[1:0], a[3:0] % 6\'d9}', a => (a & 3) << 6 | (a & 15) % 9],
  ['in the middle', '{a[2:0], 2\'d0 % (a[5] | 1\'b1), a[2:0]}', a => (a & 7) << 5 | (a & 7)],
  ['a signed one', "{a[1:0], $signed(a[2:0]) % 6'sd3}", a => (a & 3) << 6 | (((a & 7) - (a & 4 ? 8 : 0)) % 3) & 63],
  ['a product', "{a[1:0], 6'd3 * a[2:0]}", a => (a & 3) << 6 | 3 * (a & 7)],
  ['a bit', "{a[1:0], 3'd0 | a[5], a[2:0]}", a => (a & 3) << 6 | bit(a, 5) << 3 | (a & 7)],
  ['a constant, repeated', "{a[1:0], {2{1'd1 % 3'd4}}}", a => (a & 3) << 6 | 9],
  ['repeated', "{2{a[1:0] % 4'd3}}", a => 17 * ((a & 3) % 3)],
];
test('#9924 a part of a concatenation and a replicated value are as wide as Verilog makes them, the parts before them in their places', () => {
  for (const [name, x, f] of OWN) same(name, `always @* y = ${x};`, f);
});
test('#9924 ~^ of a two-bit remainder and a condition is refused with its line, not made an equality', () => {
  assert.deepEqual(refused("module t(input e, input [3:0] a, input [3:0] b, output y);\n  assign y = ((2'sh0 % (e | 1'b1)) ~^ (a >= b)) ? 1'b1 : 1'b0;\nendmodule\n"),
    [false, [{ line: 2, message: '~^ of a condition in an expression of more than one bit cannot be translated to VHDL' }]]);
});

test('#9923 a shift of constants beside a bit: at its Verilog width, not cut to the bit', () => {
  same("| 1'b1", "always @* y = a % ((1 << 5) | 1'b1);", a => a % 33);
  same('| a one-bit wire', 'wire e = a[0]; always @* y = a % ((1 << 4) | e);', a => a % (16 | (a & 1)));
  same('to the right', "always @* y = a % ((64 >> 2) | 1'b1);", a => a % 17);
  same('a sum', "always @* y = a + ((1 << 5) | 1'b1);", a => a + 33);
});

const AMOUNT = [
  ['a product, of two bits', "a << (a[1:0] * 2'd3)", a => a << ((a & 3) * 3 & 3)],
  ['a product, to the right', "a >> (a[1:0] * 2'd3)", a => a >> ((a & 3) * 3 & 3)],
  ['a signed literal', "a >> 3'sd4", a => a >> 4],
  ['a signed sum of constants', "a[2:0] << (2'sd3 + 1'sd1)", a => (a & 7) << 2],
  ['a signed ?:', "a >> (a[0] ? 3'sd4 : 2'sd2)", a => a >> (a & 1 ? 4 : 6)],
];
test('#9942 a shift amount is the unsigned number Verilog reads, at its own width: a product, a signed one below 0', () => {
  for (const [name, x, f] of AMOUNT) same(name, `wire [7:0] w = ${x}; always @* y = w;`, f);
});
