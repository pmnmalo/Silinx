// A Verilog assignment drives its net strongly whatever it copies, a pulled net's 0 or 1 too (IEEE 1800-2017 10.3.4, #11202), and so does
// a tri-state buffer of a netlist (#11199); a connection of ports passes the pull as it is. The values are Icarus Verilog 13.0's for the
// same modules, its PULLUP and PULLDOWN made of pullup and pulldown, its OBUFT and IOBUF of bufif0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';

/** The nets `out` of the module h, of the statements `body`, after 5 units; both ways of running the plain connections. */
const run = (body, out = ['m'], more = '', vhdl = '') => {
  const src = [{ path: 'h.v', lang: 'verilog', text: `module h; wire n, m; reg e = 1; ${body}\ninitial #5 $display("${out.map(() => '%b').join('')}", ${out.join(', ')});\nendmodule\n${more}` },
    ...(vhdl ? [{ path: 'v.vhd', lang: 'vhdl', text: vhdl }] : [])];
  const [direct, stepped] = [true, false].map((d) => {
    const lib = compile([...primitiveSources(src), ...src]), design = elaborate(lib, 'h');
    assert.deepEqual([...lib.errors, ...design.diags].map((x) => x.message), [], body);
    const sim = new Simulator(design, { direct: d });
    sim.run(1e6);
    assert.equal(sim.log.length, 1, body);
    return sim.log[0].text;
  });
  assert.equal(stepped, direct, body);
  return direct;
};
const DOWN = 'PULLDOWN pn(.O(n));', UP = 'PULLUP pn(.O(n));';
// what else drives m: a 1, a 0, nothing, a pull-up, a pull-down
const OTHER = ["assign m = 1'b1;", "assign m = 1'b0;", '', 'PULLUP pm(.O(m));', 'PULLDOWN pm(.O(m));'];
const row = (body, more) => OTHER.map((o) => run(`${body} ${o}`, ['m'], more)).join('');

test('#11202 the issue: a conflict with a copy of a pulled net is x', () => {
  assert.equal(run(`${DOWN} assign m = n; wire q; assign q = 1'b1; assign q = m;`, ['q']), 'x');
});

const MODS = `module cp(input i, output o); assign o = i; endmodule
module rg(input i, output reg o); always @* o = i; endmodule
module nb(input i, output reg o); always @(i) o <= i; endmodule
module ini(input i, output reg o); initial #1 o = i; endmodule
module arr(input i, output o); reg r [0:1]; always @* r[1] = i; assign o = r[1]; endmodule
module io(inout a, input i); assign a = i; endmodule`;
const COPIES = { 'an assign': 'assign m = n;', "a module's": 'cp c(.i(n), .o(m));', 'an array of instances': 'cp c [0:0] (.i(n), .o(m));', 'an inout': 'io c(.a(m), .i(n));',
  'a concatenation': 'assign {m} = {n};', 'a part': 'wire [1:0] v; assign v = {2{n}}; assign m = v[1];', 'a tri-state': "assign m = e ? n : 1'bz;",
  'a delay': 'assign #1 m = n;', 'an always': 'rg c(.i(n), .o(m));', 'a non-blocking one': 'nb c(.i(n), .o(m));', 'an initial': 'ini c(.i(n), .o(m));', 'an array': 'arr c(.i(n), .o(m));',
  'a gate': 'buf c(m, n);', 'a tri-state gate': "bufif0 c(m, n, 1'b0);", 'an operator': "assign m = n & 1'b1;" };
for (const [name, copy] of Object.entries(COPIES)) {
  test(`#11202 a pulled net copied by ${name}: strong`, () => {
    assert.equal(row(`${DOWN} ${copy}`, MODS), 'x0000');
    assert.equal(row(`${UP} ${copy}`, MODS), '1x111');
  });
}

test('#11202 a declaration with its value, and a tri0 or a tri1 copied: strong', () => {
  assert.equal(run(`${DOWN} wire k = n; assign k = 1'b1;`, ['k']), 'x');
  for (const [kind, want] of [['tri0', 'x0000'], ['tri1', '1x111']]) assert.equal(row(`${kind} k; assign m = k;`), want);
});

test('#11202 what stays weak: a pull through ports, one level or two, an inout, and nothing else drives it', () => {
  const more = 'module lf(output x); PULLDOWN p(.O(x)); endmodule\nmodule up(output x); lf l(.x(x)); endmodule\nmodule i1(inout x); i2 y(.x(x)); endmodule\nmodule i2(inout x); endmodule';
  for (const body of ['PULLDOWN p(.O(m));', 'lf l(.x(m));', 'up l(.x(m));', 'PULLDOWN p(.O(m)); i1 l(.x(m));']) assert.equal(row(body, more), '100x0', body);
});

test("#11202 a VHDL copy keeps the weak value, IEEE 1076's; the Verilog assign after it does not", () => {
  const vhdl = `library ieee;\nuse ieee.std_logic_1164.all;\nentity vc is\n  port (i : in std_logic; o : out std_logic);\nend entity;\narchitecture a of vc is\nbegin\n  o <= i;\nend architecture;\n`;
  assert.equal(run(`${DOWN} vc c(.i(n), .o(m)); assign m = 1'b1;`, ['m'], '', vhdl), '1');
  assert.equal(run(`${DOWN} wire k; vc c(.i(n), .o(k)); assign m = k; assign m = 1'b1;`, ['m'], '', vhdl), 'x');
});

test('#11199 a tri-state buffer drives a pulled input strongly, as the other buffers', () => {
  for (const [buf, off] of [['OBUF b(.I(n), .O(m));'], ["OBUFT b(.I(n), .T(1'b0), .O(m));", "OBUFT b(.I(n), .T(1'b1), .O(m));"], ["wire o; IOBUF b(.I(n), .T(1'b0), .O(o), .IO(m));", "wire o; IOBUF b(.I(n), .T(1'b1), .O(o), .IO(m));"],
    ["X_OBUFT b(.I(n), .CTL(1'b0), .O(m));", "X_OBUFT b(.I(n), .CTL(1'b1), .O(m));"], ["X_TRI b(.I(n), .CTL(1'b1), .O(m));", "X_TRI b(.I(n), .CTL(1'b0), .O(m));"]]) {
    assert.equal(row(`${DOWN} ${buf}`), 'x0000', buf);
    assert.equal(row(`${UP} ${buf}`), '1x111', buf);
    if (off) assert.equal(row(`${DOWN} ${off}`), '10z10', off);
  }
});

test('#11199 the other families\' tri-state buffers', () => {
  const pull = (n, v) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\n  port (o : out std_logic);\nend entity;\narchitecture a of ${n} is\nbegin\n  o <= '${v}';\nend architecture;\n`;
  const FAMILIES = { Gowin: 'TBUF b(.I(n), .OEN(1\'b0), .O(m));', 'Gowin, bidirectional': "wire o; IOBUF b(.I(n), .OEN(1'b0), .O(o), .IO(m));", ECP5: "OBZ b(.I(n), .T(1'b0), .O(m));", 'ECP5, bidirectional': "wire o; BB b(.I(n), .T(1'b0), .O(o), .B(m));",
    GateMate: "CC_TOBUF b(.A(n), .T(1'b0), .O(m));", 'GateMate, bidirectional': "wire o; CC_IOBUF b(.A(n), .T(1'b0), .Y(o), .IO(m));", iCE40: "SB_IO #(.PIN_TYPE(6'b011001)) b(.PACKAGE_PIN(m), .D_OUT_0(n));" };
  for (const [name, buf] of Object.entries(FAMILIES)) {
    assert.equal(run(`dn p(.o(n)); ${buf} assign m = 1'b1;`, ['m'], '', pull('dn', 'L')), 'x', name);
    assert.equal(run(`up p(.o(n)); ${buf} dn q(.o(m));`, ['m'], '', pull('dn', 'L') + pull('up', 'H')), '1', name);
  }
});
