// Verilog translated to VHDL, the sign and the width an expression gives its operands: a signed signal of one bit (#9960), a
// ?: inside an operation, a concatenation or a port (#9949, #9951, #9961), a constant shifted by a variable amount (#9950), a
// shift's amount (#9942), constants (#9782, #9880). Each Verilog and its translation simulated with no message, against values worked out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { checkVhdlTypes } from '../core/vhdl-types.js';

/** y, of 16 bits, for every e, s, c and d in turn. */
function values(path, text) {
  const tb = `module tb; reg e, s; reg [3:0] c, d; wire [15:0] y; integer i; t dut (.e(e), .s(s), .c(c), .d(d), .y(y));
    initial begin for (i = 0; i < 1024; i = i + 1) begin {e, s, c, d} = i; #10 $display("%b", y); end $finish; end endmodule`;
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([r.errors, r.warnings ?? []], [[], []], text);
  return r.sim.log.map(l => String(l.text).trim()).filter(s => /^[01xz]{16}$/.test(s));
}
const sg = (v, w = 4) => (v >> (w - 1) & 1 ? v - 2 ** w : v);
// what the check of the types of VHDL's expressions says of a text (#9697): the simulator takes more than the language does
const typesOf = text => { const r = checkVhdlTypes([{ path: 't.vhd', text }]); return [...r.unread, ...r.findings.map(x => x.message)]; };
/** f: (e, s, c, d) => y, c and d of four bits and s of one signed; the module's text after its ports, and other modules. */
function same(name, body, f, more = '') {
  const v = `module t(input e, input signed s, input signed [3:0] c, input signed [3:0] d, output [15:0] y);\n${body}\nendmodule\n${more}`;
  const r = translateSource(v, { path: 't.v', to: 'vhdl' });
  assert.deepEqual([r.ok, r.errors ?? []], [true, []], name);
  const want = Array.from({ length: 1024 }, (_, i) => (f(i >> 9, -(i >> 8 & 1), sg(i >> 4 & 15), sg(i & 15)) & 0xffff).toString(2).padStart(16, '0'));
  assert.deepEqual(values('t.v', v), want, `${name}: the Verilog`);
  assert.deepEqual(values('t.vhd', r.text), want, `${name}: ${r.text}`);
  assert.deepEqual(typesOf(r.text), [], `${name}, its types: ${r.text}`);
}
const all = cases => { for (const [name, body, f, more] of cases) same(name, body, f, more); };

test('#9960 a signed signal of one bit is -1 or 0 in a wider signed expression, 1 or 0 in an unsigned one', () => all([
  ['given', 'assign y = s;', (e, s) => s],
  ['a sum', 'assign y = c + s;', (e, s, c) => c + s],
  ['negated', 'assign y = -s;', (e, s) => -s],
  ['with an unsigned one', "assign y = s + 8'd4;", (e, s) => 4 - s],
  ['compared', 'assign y = (s < c ? 4 : 0) + (s == c ? 2 : 0) + (s > d ? 1 : 0);', (e, s, c, d) => (s < c) << 2 | (s === c) << 1 | s > d],
  ['two of them ordered', 'wire signed q = c[0]; assign y = (s < q ? 2 : 0) + (s >= q ? 1 : 0);', (e, s, c) => { const q = -(c & 1); return (s < q) << 1 | s >= q; }],
  ['shifted', "wire signed q = c[0]; assign y = q >= (s >> 1'b1) ? 1 : 0;", (e, s, c) => +(-(c & 1) >= 0)],
  ['a reg', 'reg signed q; reg [15:0] r; always @* begin q = c[0]; r = q; if (q < s) r = r + 3; end assign y = r;', (e, s, c) => { const q = -(c & 1); return q + (q < s ? 3 : 0); }],
  ['a function', 'function signed f(input signed [3:0] v); f = v[2]; endfunction\nassign y = f(c);', (e, s, c) => -(c >> 2 & 1)],
  ['an argument', 'function [15:0] f(input signed v); f = v; endfunction\nassign y = f(c[0]);', (e, s, c) => -(c & 1)],
  ['a memory', 'reg signed m [0:1]; reg [15:0] r; always @* begin m[0] = s; m[1] = c[0]; r = m[1] + m[0]; end assign y = r;', (e, s, c) => s - (c & 1)],
  ['localparams', "localparam A = 1'sb1, B = 4'shc; assign y = e ? A : B;", e => (e ? -1 : -4)],
  ['a case', 'reg [15:0] r; always @* case (s) -1: r = 5; default: r = 7; endcase\nassign y = r;', (e, s) => (s ? 5 : 7)],
  ['a port', 'u x(.p(s), .z(y));', (e, s) => s, 'module u(input signed p, output [15:0] z);\n assign z = p;\nendmodule\n'],
  ['two numbers, not signals', 'assign y = e ? c + (1 & 1) : (1 | 0) << d[1:0];', (e, s, c, d) => (e ? c + 1 : 1 << (d & 3))],
  ['on its own', 'assign y = {c, s, {3{s}}, d};', (e, s, c, d) => (c & 15) << 8 | (s & 15) << 4 | d & 15],
]));

test('#9949 a concatenation of one ?: is unsigned', () => all([
  ['wider', 'assign y = {(e ? c : d)};', (e, s, c, d) => (e ? c : d) & 15],
  ['compared', 'assign y = {(e ? c : d)} > 5 ? 1 : 0;', (e, s, c, d) => +(((e ? c : d) & 15) > 5)],
  ['of one bit', 'assign y = {(e ? s : c[0])};', (e, s, c) => (e ? s : c) & 1],
]));

test('#9951 a ?: inside an operation inside another has the sign and the width of the whole expression', () => all([
  ['signed', 'assign y = d[0] ? (c & (e ? s : c)) : c;', (e, s, c, d) => (d & 1 ? c & (e ? s : c) : c)],
  ['unsigned', "assign y = (d[3] ? 3'sb010 & (e ? s : c) : 2'sb11) ^ 4'd8;", (e, s, c, d) => (d < 0 ? 2 & (e ? s & 1 : c & 15) : 3) ^ 8],
  ['one of them', 'assign y = (e ? s : c) & d;', (e, s, c, d) => (e ? s : c) & d],
  ['of two bits', 'wire signed q = c[0]; assign y = (e ? s : q) - d;', (e, s, c, d) => (e ? s : -(c & 1)) - d],
  ['a reduction of one, in another', 'assign y = e ? c ^ {3{^(s ? c : d)}} : d;', (e, s, c, d) => { const x = (s ? c : d) & 15, r = (x ^ x >> 1 ^ x >> 2 ^ x >> 3) & 1; return e ? (c & 15) ^ 7 * r : d & 15; }],
  ['a sum', 'assign y = (e ? c + d : c) ^ d;', (e, s, c, d) => (e ? c + d : c) ^ d],
]));

const U = 'module u(input signed [7:0] p, output [15:0] z);\n assign z = p;\nendmodule\n';
test('#9961 a ?: connected to a wider port is written at the port\'s width', () => all([
  ['alone', 'u x(.p(e ? c : d), .z(y));', (e, s, c, d) => (e ? c : d), U],
  ['a sum', 'u x(.p(e ? c + d : c), .z(y));', (e, s, c, d) => (e ? c + d : c), U],
  ['in an operation', 'u x(.p((e ? c + d : c) ^ d), .z(y));', (e, s, c, d) => (e ? c + d : c) ^ d, U],
  ['an unsigned port', 'u x(.p(e ? c + d : c), .z(y));', (e, s, c, d) => (e ? c + d : c) & 255, U.replace('signed ', '')],
]));

test('#9950 a constant shifted left and then right by a variable amount loses the bits Verilog loses', () => all([
  ['signed', "assign y = ((8'shff << 2) << c[2:0]) >> c[2:0];", (e, s, c) => (-4 << (c & 7) & 0xffff) >> (c & 7)],
  ['unsigned', "assign y = (16'd40000 << c[2:0]) >> c[2:0];", (e, s, c) => (40000 << (c & 7) & 0xffff) >> (c & 7)],
]));

test('#9942 a shift amount of a negated constant, of ~ and of a signed remainder: unsigned, at its own width', () => all([
  ['a negated constant', "assign y = {c, d} >> (-(2'sb01));", (e, s, c, d) => ((c & 15) << 4 | d & 15) >> 3],
  ['a constant shifted by one', "assign y = 5'sb10001 << (-(2'b01));", () => -15 << 3],
  ['of ~', "assign y = c << ((~3'sd2) - 3'sd2);", (e, s, c) => c << 3],
  ['a signed remainder', "assign y = 16'hffff >> (c % 5'sd3);", (e, s, c) => (c % 3 < 0 ? 0 : 0xffff >> c % 3)],
]));

test('#9782, #9880 constants beside a comparison, and divided: the numbers they are in Verilog', () => all([
  ['a sum and a product', "assign y = ({c, d} < 8'hff + 4'd8 ? 2 : 0) + ({c, d} < 8'hff * 4'd8 ? 1 : 0);", (e, s, c, d) => { const a = (c & 15) << 4 | d & 15; return (a < 7) << 1 | a < 0xf8; }],
  ['a negation', "assign y = -(3'd7) < 1 ? 1 : 0;", () => 0],
  ['a quotient of a negated one', "assign y = (-(1)) / 3'd5;", () => 0x33333333],
  ['a quotient of ~, signed', "assign y = (~(1'sh0)) / 7;", () => 0],
]));

test('#9966 a constant and an initial value are computed at the width they are declared with', () => all([
  ['~', "localparam [5:0] P = ~4'd1; assign y = P;", () => 0b111110],
  ['a negation', "localparam [4:0] P = -{4'd11}; assign y = P;", () => 0b10101],
  ['a shift', "localparam [3:0] P = 2'sd1 << 4'd2; assign y = P;", () => 4],
  ['a sum', "localparam signed [5:0] P = 4'sd7 + 4'sd7; assign y = P;", () => 14],
  ['a reg', "reg [5:0] r = ~4'd1; assign y = r;", () => 0b111110],
]));

test('#10026 a signal made for an expression in a for generate is its own, one for each time round', () => {
  const each = (b, more = '') => `wire [3:0] h = c; wire [3:0] o; assign y = o; genvar i;\n${more}generate for (i = 0; i < 4; i = i + 1) begin : g\n${b}\nend endgenerate`;
  const U = 'module u(input p, output q);\n assign q = p;\nendmodule\n', x = (e, s, c) => (c ^ (e ? 15 : 0)) & 15;
  all([
    ['a port', each('u x(.p(h[i] ^ e), .q(o[i]));'), x, U],
    ['a ?:', each('assign o[i] = h[i] ^ (e ? d[i] : s);'), (e, s, c, d) => (c ^ (e ? d : s)) & 15],
    ['one in another', each('for (j = 0; j < 1; j = j + 1) begin : k\n u x(.p(h[i] ^ e), .q(o[i]));\n end', 'genvar j;\n'), x, U],
  ]);
});

test('#10025 a port connected to something of another type: a signal of the port\'s type, in VHDL that is legal', () => {
  const U = 'module u(input signed [7:0] p, output [15:0] z);\n assign z = p;\nendmodule\n', W = U.replace('signed ', '');
  const O = 'module o(input signed [7:0] p, output signed [7:0] q);\n assign q = p;\nendmodule\n';
  const B = 'module b(input signed [0:0] p, output signed [0:0] q);\n assign q = p;\nendmodule\n';
  const cd = (e, s, c, d) => sg((c & 15) << 4 | d & 15, 8);
  all([
    ['a ?:', 'u x(.p(e ? c : d), .z(y));', (e, s, c, d) => (e ? c : d), U],
    ['a sum', 'u x(.p(c + d), .z(y));', (e, s, c, d) => c + d, U],
    ['a concatenation', 'u x(.p({c, d}), .z(y));', cd, U],
    ['a vector', 'wire [7:0] h = {c, d}; u x(.p(h), .z(y));', cd, U],
    ['a part-select', 'wire [15:0] h = {c, d, c, d}; u x(.p(h[11:4]), .z(y));', (e, s, c, d) => cd(e, s, d, c), U],
    ['a bit', 'u x(.p(e), .z(y));', e => e, U],
    ['a signed vector to an unsigned port', 'wire signed [7:0] h = {c, d}; w x(.p(h), .z(y));', (...v) => cd(...v) & 255, W.replace('module u', 'module w')],
    ['a port [0:7]', 'u x(.p(c + d), .z(y));', (e, s, c, d) => c + d, U.replace('7:0', '0:7')],
    ['an output', 'wire [7:0] h; o x(.p({c, d}), .q(h)); assign y = h;', (...v) => cd(...v) & 255, O],
    ['an output, a part-select', 'wire [15:0] h; o x(.p({c, d}), .q(h[7:0])); assign h[15:8] = 0; assign y = h;', (...v) => cd(...v) & 255, O],
    ['bits of one-bit vectors', 'wire [3:0] h = c, o; assign y = o; genvar i;\ngenerate for (i = 0; i < 4; i = i + 1) begin : g b x(.p(h[i]), .q(o[i])); end endgenerate', (e, s, c) => c & 15, B],
  ]);
  // (an inout cannot go through a signal)
  const r = translateSource('module t(inout [3:0] h);\n io x(.a(h));\nendmodule\nmodule io(inout signed [3:0] a);\nendmodule\n', { path: 't.v', to: 'vhdl' });
  assert.deepEqual([r.ok, r.errors.map(e => e.message)], [false, ["'h' connected to the inout port 'a' of 'x', of another type or width cannot be translated to VHDL"]]);
});

test('#10025 an operation of two numbers beside a signed value is a number, signed as they are', () => all([
  ['a sum', 'assign y = c + (1 & 1);', (e, s, c) => c + 1],
  ['a difference', 'assign y = c - (0 | 1);', (e, s, c) => c - 1],
  ['a product', 'assign y = c * (1 ^ 0);', (e, s, c) => c],
  ['a quotient', 'assign y = c / (1 | 1);', (e, s, c) => c],
  ['compared', 'assign y = c > (1 & 1) ? 1 : 0;', (e, s, c) => +(c > 1)],
  ['~', 'assign y = c + ~(1 & 1);', (e, s, c) => c - 2],
  ['negated', 'assign y = c + -(1 & 1);', (e, s, c) => c - 1],
  ['shifted', 'assign y = c + ((1 | 0) << d[1:0]);', (e, s, c, d) => c + (1 << (d & 3))],
  ['with a signed literal', "assign y = c + (1'sb0 | 1);", (e, s, c) => c + 1],
  ['with a localparam', 'localparam A = 1; assign y = c + (A & 1);', (e, s, c) => c + 1],
  ['in another', 'assign y = c + ((1 & 1) ^ (1 | 0));', (e, s, c) => c],
  ['two of them, given to a bit', 'wire q; assign q = (1 & 1) & (1 | 0); assign y = q;', () => 1],
]));

test('#10027 a name connected to a port of another width goes through a signal of the port\'s width', () => {
  const U = 'module u(input signed [7:0] p, output [15:0] z);\n assign z = p;\nendmodule\n', W = U.replace('signed ', '');
  const O = "module o(input signed [3:0] p, output signed [7:0] q);\n assign q = p * 8'sd9;\nendmodule\n", h = '{c, d}';
  // (the last: the port given the name as it is, which the simulator takes)
  for (const [name, body, f, more, never] of [
    ['a signed one, wider', 'u x(.p(c), .z(y));', (e, s, c) => c, U, /p => c\b/],
    ['to an unsigned port', 'wire [3:0] h = c; u x(.p(h), .z(y));', (e, s, c) => c & 15, W, /p => h\b/],
    ['cut', `wire signed [11:0] h = {${h}, d}; u x(.p(h), .z(y));`, (e, s, c, d) => sg((d & 15) * 17, 8), U, /p => h\b/],
    ['a bit of it', 'module_b x(.p(c), .z(y[0])); assign y[15:1] = 0;', (e, s, c) => c & 1, 'module module_b(input p, output z);\n assign z = p;\nendmodule\n', /p => c\b/],
    ['an output, cut', 'wire [3:0] h; o x(.p(c), .q(h)); assign y = h;', (e, s, c) => c * 9 & 15, O, /q => h\b/],
    ['an output, extended with its sign', 'wire [11:0] h; o x(.p(c), .q(h)); assign y = h;', (e, s, c) => c * 9 & 0xfff, O, /q => h\b/],
  ]) {
    same(name, body, f, more);
    const r = translateSource(`module t(input e, input signed s, input signed [3:0] c, input signed [3:0] d, output [15:0] y);\n${body}\nendmodule\n${more}`, { path: 't.v', to: 'vhdl' });
    assert.doesNotMatch(r.text, never, name);
  }
});

test('#10028 a literal or an operation of constants connected to a wider port: its value at the port\'s width', () => {
  const U = 'module u(input signed [7:0] p, output [15:0] z);\n assign z = p;\nendmodule\n', W = U.replace('signed ', '');
  all([
    ['a signed port', "u x(.p(2'sb10), .z(y));", () => -2, U],
    ['an unsigned one', "u x(.p(2'sb10), .z(y));", () => 0xfe, W],
    ['one above 0', "u x(.p(3'sb010), .z(y));", () => 2, U],
    ['an unsigned literal', "u x(.p(2'b10), .z(y));", () => 2, U],
    ['a sum', "u x(.p(2'sb10 + 2'sb10), .z(y));", () => -4, U],
    ['a product', "u x(.p(4'd9 * 4'd9), .z(y));", () => 81, W],
    ['a longer one', "u x(.p(12'shf83), .z(y));", () => -125, U],
  ]);
});

test('#10033 a reduction of a single bit is the bit, or its negation', () => {
  const both = (o, a) => `(${o}${a} ? 2 : 0) + (${o}${a} ? 1 : 0)`, f = v => (v & 1) * 3;
  all([
    ['&', `assign y = ${both('&', 'e')};`, e => f(e)],
    ['~&', `assign y = ${both('~&', 's')};`, (e, s) => f(~s)],
    ['|', `assign y = ${both('|', 'c[1]')};`, (e, s, c) => f(c >> 1)],
    ['~|', `assign y = ${both('~|', 'e')};`, e => f(~e)],
    ['^', 'assign y = {^e, ^c[1], ^s};', (e, s, c) => e << 2 | (c >> 1 & 1) << 1 | s & 1],
    ['~^ and ^~', 'assign y = {~^e, ^~c[1]};', (e, s, c) => (~e & 1) << 1 | ~c >> 1 & 1],
    ['of an element', 'reg m [0:1]; always @* begin m[0] = e; m[1] = s; end assign y = {^m[0], ~^m[1]};', (e, s) => e << 1 | ~s & 1],
  ]);
  // (e(0) of a std_logic: not VHDL, though the check of the types says nothing of it)
  const r = translateSource('module t(input e, output y);\n assign y = ^e;\nendmodule', { path: 't.v', to: 'vhdl' });
  assert.match(r.text, /y <= e;/);
});

test('#10034 a negated literal is compared at the width of the comparison', () => all([
  ['with a number in the other operand', "wire [3:0] h = c; assign y = (1 & h) < -(4'shf) ? 1 : 0;", () => 1],
  ['the other way round', "wire [3:0] h = c; assign y = -(4'shf) > (3 & h) ? 1 : 0;", () => 1],
  ['at the width of both', "wire [3:0] h = c; assign y = h < -(4'd3) ? 1 : 0;", (e, s, c) => +((c & 15) < 13)],
]));
