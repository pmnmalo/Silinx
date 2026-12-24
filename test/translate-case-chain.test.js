// A Verilog case with an item that VHDL has no choice for translated as an if / elsif chain (#9982,
// core/translate-vhdl-case.js): the one-hot case (1'b1), an item that is a signal, casez's and casex's don't-care bits.
// Each Verilog and its translation simulated with no message, the values against ones worked out here; then random cases,
// the translation's values the Verilog's. And a constant case, which stays one, at Verilog's width (#10241).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';

const vhdl = text => { const r = translateSource(text, { path: 't.v', to: 'vhdl' }); assert.deepEqual([r.ok, r.errors ?? []], [true, []], text); return r.text; };
const refused = text => { const r = translateSource(text, { path: 't.v', to: 'vhdl' }); return [r.ok, r.errors]; };
const ALL = Array.from({ length: 64 }, (_, a) => a.toString(2).padStart(6, '0'));
/** y, of 8 bits, after each value of a (its bits as text), and the messages. */
function values(path, text, list = ALL) {
  const tb = `module tb; reg [5:0] a; wire [7:0] y; t dut (.a(a), .y(y));
    initial begin ${list.map(a => `a = 6'b${a}; #10 $display("%b", y);`).join(' ')} $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
  const got = r.sim.log.map(l => String(l.text).trim()).filter(s => /^[01xz]{8}$/i.test(s));
  assert.equal(got.length, list.length, text);
  return got;
}
const HEAD = 'module t(input [5:0] a, output reg [7:0] y);\n';
function same(name, body, f) {
  const v = `${HEAD}${body}\nendmodule\n`, h = vhdl(v), want = ALL.map(a => (f(parseInt(a, 2)) & 255).toString(2).padStart(8, '0'));
  assert.deepEqual(values('t.v', v), want, `${name}: the Verilog`);
  assert.deepEqual(values('t.vhd', h), want, `${name}: ${h}`);
  return h;
}
/** The conditions of the translation's chain, in order. */
const conds = h => [...h.matchAll(/^\s*(?:els)?if (.*) then$/gm)].map(m => m[1]);
const chain = body => conds(vhdl(`${HEAD}always @* ${body}\nendmodule\n`));

test('#9982 the one-hot case (1\'b1): an if / elsif chain, its first item that matches taken, the default last wherever written', () => {
  const f = a => (a & 1 ? 1 : a & 2 || a > 40 ? 2 : (a >> 2 & 3) === 1 ? 3 : 9);
  const h = same('one-hot', "always @* case (1'b1) a[0]: y = 1; default: y = 9; a[1], a > 40: y = 2; a[3:2]: y = 3; endcase", f);
  assert.deepEqual(conds(h), ["a(0) = '1'", "a(1) = '1' or unsigned(a) > 40", 'a(3 downto 2) = "01"']);
  assert.match(h, /else\s+y <= x"09";\s+end if;/);
  assert.doesNotMatch(h, /\bcase\b/);
  assert.deepEqual(conds(same("case (1'b0)", "always @* case (1'b0) a[0]: y = 1; a > 40: y = 2; default: y = 3; endcase", a => (a & 1 ? (a > 40 ? 3 : 2) : 1))),
    ["a(0) = '0'", 'not (unsigned(a) > 40)']);
  // (a selector of 32 bits; a localparam)
  assert.deepEqual(conds(same('case (1)', 'localparam ON = 1; always @* case (ON) a[0]: y = 1; a[2:1]: y = 2; default: y = 3; endcase', a => (a & 1 ? 1 : (a >> 1 & 3) === 1 ? 2 : 3))),
    ["a(0) = '1'", 'a(2 downto 1) = "01"']);
});

test('#9982 no default: the value kept, as the Verilog; a clocked block whose items change their selector', () => {
  let y = 0;
  const h = same('a latch', "reg [7:0] q; initial q = 0; always @* case (1'b1) a[0]: q = a; a[1]: q = 7; endcase\nalways @* y = q;", a => { if (a & 1) y = a; else if (a & 2) y = 7; return y; });
  assert.doesNotMatch(h, /\belse\b/);
  // (the selector's value before the block: s changed by the first item does not match the second)
  const v = `module t(input clk, input [1:0] a, output reg [1:0] s);\ninitial s = 0;\nalways @(posedge clk) case (s) a: s <= s + 1; a + 2'd1: s <= 0; default: s <= a; endcase\nendmodule\n`;
  const run = (path, text) => {
    const tb = `module tb; reg clk; reg [1:0] a; wire [1:0] s; integer i; t dut (.clk(clk), .a(a), .s(s));
      initial begin clk = 0; for (i = 0; i < 24; i = i + 1) begin a = i * 7 / 3; #5 clk = 1; #5 clk = 0; $display("%b", s); end $finish; end endmodule`;
    const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
    assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
    return r.sim.log.map(l => String(l.text).trim()).filter(x => /^[01]{2}$/.test(x)).map(x => parseInt(x, 2));
  };
  let s = 0;
  const want = Array.from({ length: 24 }, (_, i) => { const a = Math.floor(i * 7 / 3) & 3; s = s === a ? (s + 1) & 3 : s === ((a + 1) & 3) ? 0 : a; return s; });
  assert.deepEqual(run('t.v', v), want);
  assert.deepEqual(run('t.vhd', vhdl(v)), want);
});

test('#9982 an item that is not a constant: compared at the width and the sign of all the case\'s expressions', () => {
  const sx = (v, w) => (v & (1 << (w - 1)) ? v - (1 << w) : v);
  assert.deepEqual(conds(same('one width', 'always @* case (a[2:0]) a[5:3]: y = 1; 3\'d5: y = 2; default: y = 0; endcase', a => ((a & 7) === a >> 3 ? 1 : (a & 7) === 5 ? 2 : 0))),
    ['a(2 downto 0) = a(5 downto 3)', 'a(2 downto 0) = "101"']);
  same('a narrower item', 'always @* case (a[3:0]) a[5:4]: y = 1; default: y = 0; endcase', a => +((a & 15) === a >> 4));
  // (the carry of a sum, kept by the 4 bits of another item)
  same('a sum', "always @* case (a[2:0] + 1) a[5:3]: y = 1; 4'd8: y = 2; default: y = 0; endcase", a => ((a & 7) + 1 === a >> 3 ? 1 : (a & 7) === 7 ? 2 : 0));
  const S = 'wire signed [2:0] s = a[2:0]; wire signed [1:0] u = a[4:3];\n';
  same('signed, all of them', `${S}always @* case (s) u: y = 1; -4: y = 2; default: y = 0; endcase`, a => (sx(a & 7, 3) === sx(a >> 3 & 3, 2) ? 1 : (a & 7) === 4 ? 2 : 0));
  same('signed with an unsigned one', `${S}always @* case (s) u: y = 1; 3'd4: y = 2; default: y = 0; endcase`, a => ((a & 7) === (a >> 3 & 3) ? 1 : (a & 7) === 4 ? 2 : 0));
  // (constants that no value of the selector has: left out; one that both are: always taken, nothing after it)
  assert.deepEqual(chain("case (a[2:0]) 4'd9: y = 1; a[5:3]: y = 2; -1: y = 3; default: y = 0; endcase"), ['a(2 downto 0) = a(5 downto 3)']);
  assert.deepEqual(chain("case (1'b1) a[0]: y = 1; 1'b0: y = 2; 1'b1: y = 3; a[1]: y = 4; default: y = 5; endcase"), ["a(0) = '1'"]);
  same('always taken', "always @* case (1'b1) a[0]: y = 1; 1'b0: y = 2; 1'b1: y = 3; a[1]: y = 4; default: y = 5; endcase", a => (a & 1 ? 1 : 3));
  same('a loop\'s variable', 'integer i; always @* begin y = 0; for (i = 0; i < 4; i = i + 1) case (a[1:0]) i: y[i] = 1; default: y[i + 4] = 1; endcase end', a => (0xf0 & ~(16 << (a & 3))) | 1 << (a & 3));
});

test('#9982 casez and casex: a z, ? (casex: x) bit of an item not compared; a case\'s x and z compared as they are', () => {
  const pri = a => (a & 8 ? 1 : a & 4 ? 2 : (a & 10) === 2 ? 3 : 0);
  for (const [k, q] of [['casez', '?'], ['casez', 'z'], ['casex', 'x']])
    assert.deepEqual(conds(same(k, `always @* ${k} (a[3:0]) 4'b1${q.repeat(3)}: y = 1; 4'b01${q}${q}: y = 2; 4'b0${q}1${q}: y = 3; default: y = 0; endcase`, pri)),
      ["a(3) = '1'", 'a(3 downto 2) = "01"', '(a(3 downto 0) and "1010") = "0010"'], k);
  same('a localparam', "localparam [3:0] P = 4'b1??0; always @* casez (a[3:0]) P: y = 1; {2'b0?, 2'b11}: y = 2; default: y = 0; endcase", a => ((a & 9) === 8 ? 1 : (a & 11) === 3 ? 2 : 0));
  same('all of them', "always @* casez (a[3:0]) 4'b0001: y = 1; 4'b????: y = 2; 4'b0010: y = 3; default: y = 0; endcase", a => ((a & 15) === 1 ? 1 : 2));
  same('of another width', "always @* casez (a[1:0]) 4'b1?01: y = 1; 3'b?10: y = 2; default: y = 0; endcase", a => ((a & 3) === 2 ? 2 : 0));
  // x: === tells it from 0 and 1, and two x the same
  const v = `${HEAD}always @* case (a[2:0]) a[5:3]: y = 1; 3'b1x0: y = 2; default: y = 0; endcase\nendmodule\n`, xs = ['1x01x0', '0001x0', 'x01001', 'x0xx0x', '011011'];
  assert.deepEqual(values('t.v', v, xs), [1, 2, 0, 1, 1].map(n => n.toString(2).padStart(8, '0')));
  assert.deepEqual(values('t.vhd', vhdl(v), xs), values('t.v', v, xs));
});

test('#9982 a case whose items are all constant stays a case; what has no translation refused with its line', () => {
  for (const body of ["case (a[2:0]) 3'd1: y = 1; 2, 3: y = 2; default: y = 0; endcase", "casez (a[2:0]) 3'd1: y = 1; default: y = 0; endcase"]) {
    const h = vhdl(`${HEAD}always @* ${body}\nendmodule\n`);
    assert.match(h, /case a\(2 downto 0\) is/);
    assert.deepEqual(conds(h), []);
  }
  const no = (body, message) => assert.deepEqual(refused(`${HEAD}always @*\n ${body}\nendmodule\n`), [false, [{ line: 3, message: `${message} cannot be translated to VHDL` }]]);
  no("casez (a[2:0])\n 3'b1?? + 3'd1: y = 1; endcase", "a casez item with don't-care bits inside an expression");
  no("casez (3'b1??)\n a[2:0]: y = 1; endcase", "a casez on a constant with don't-care bits");
});

test('#10241 a constant case: a selector of ~ or - at the width of its items, an item with x or z bits above the selector\'s', () => {
  same('~', "always @* case (~a[1:0]) 3'd3: y = 1; 3'd7: y = 2; 3'd4: y = 3; default: y = 0; endcase", a => ({ 0: 2, 3: 3 }[a & 3] ?? 0));
  same('-', "always @* case (-a[1:0]) 3'd3: y = 1; 3'd7: y = 2; 3'd0: y = 3; default: y = 0; endcase", a => ({ 1: 2, 0: 3 }[a & 3] ?? 0));
  same('x above', "always @* case (a[0]) 3'b1x1: y = 1; 3'b0x1: y = 2; default: y = 3; endcase", () => 3);
  const v = `${HEAD}always @* case (a[1:0]) 3'b01x: y = 1; default: y = 0; endcase\nendmodule\n`, xs = ['00001x', '000011'];
  assert.deepEqual(values('t.vhd', vhdl(v), xs), ['00000001', '00000000']);
  assert.deepEqual(values('t.v', v, xs), ['00000001', '00000000']);
});

test('#9982 random cases: the translation\'s values are the Verilog\'s, or a refusal with its reason', () => {
  let seed = 9982, translated = 0;
  const r = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 2 ** 24; }, pick = l => l[Math.floor(r() * l.length)];
  const SEL = ["1'b1", "1'b0", '1', 'a[0]', 'a[2:0]', '$signed(a[3:0])', 's', 's[2:0]', 'b', 'sb', '{a[0], a[3:2]}', 'a[2:0] + 1', '~a[1:0]', 'i', 'r', 'a[1:0] == 2', 'm[a[1:0]]', '-s'];
  const ITEM = ['a[0]', 'b', 'sb', 'a[3:1]', 's', '-s', 'a[4:3]', 'a > 20', '!b', 'a[1:0] + 1', 'i', '{b, a[1]}', 'r', 'r[1:3]', 'm[0]', "1'b1", '0', "3'd5", '-1', "3'sd3", 'P', "4'b1???", "3'b?01", "3'sb1zz", "{1'b1, 2'b?0}", "8'd200"];
  for (let n = 0; n < 150; n++) {
    const items = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, j) => `${Array.from({ length: 1 + Math.floor(r() * 2) }, () => pick(ITEM)).join(', ')}: y = ${j + 1};`);
    if (r() < 0.8) items.splice(Math.floor(r() * (items.length + 1)), 0, 'default: y = 9;');
    const v = `${HEAD}localparam [2:0] P = 5; wire signed [3:0] s = a[3:0]; wire b = a[4]; wire signed sb = a[5]; wire [0:4] r = a[4:0]; wire [2:0] m [0:3];
assign m[0] = 1; assign m[1] = 3; assign m[2] = a[2:0]; assign m[3] = 0;\ninteger i; always @* i = a[3:0];
always @* begin y = 0; ${pick(['case', 'case', 'casez', 'casex'])} (${pick(SEL)}) ${items.join(' ')} endcase end\nendmodule\n`;
    const h = translateSource(v, { path: 't.v', to: 'vhdl' });
    if (!h.ok) { assert.match(h.errors[0].message, /^(a condition compared with a vector|an integer compared with don't-care or unknown bits|this value used as an integer|a case on a vector of a width not known) cannot be translated to VHDL$/, v); continue; }
    translated++;
    assert.deepEqual(values('t.vhd', h.text), values('t.v', v), `${v}${h.text}`);
  }
  assert.ok(translated >= 100, `${translated} of 150 translated`);
});
