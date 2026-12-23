// Verilog's always blocks translated to VHDL, the values they compute: a bit given to a part-select that does
// not end at 0 (#9891). Each Verilog and its translation simulated with no message, against values worked out here.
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
