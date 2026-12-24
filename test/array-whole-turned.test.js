// An array copied whole to one of the opposite direction (#10271): its elements correspond left to right (IEEE 1076; IEEE
// 1800-2017 7.6), where they were reversed with no message, a value being kept from its lowest index. Every place that takes
// an array's value, simulated; its synthesis input simulated and Yosys's netlist where the synthesis takes it, the message
// where it does not. x is b2: a is the leftmost element's, x, and b the other's, not x: "b2 4d".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { primitiveSources } from '../core/unisim.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

await loadInterfaces();
const WANT = 'b2 4d';
const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [7:0] a, b;
  c u(.x(x), .a(a), .b(b));
  initial begin x = 8'h01; #1 x = 8'hb2; #1 $display("%h %h", a, b); end
endmodule
` };
const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\n';
// w (4 to 5) holds x and not x; K the same of b2, and s (1 downto 0) is to have its elements
const vhdl = (decl, body) => ({ path: 'c.vhd', text: `${LIB}package p is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  constant K : words(4 to 5) := (x"b2", x"4d");
  constant Q : words(1 downto 0) := K;
end;
${LIB}use work.p.all;
entity c is
  port (x : in std_logic_vector(7 downto 0); a, b : out std_logic_vector(7 downto 0));
end;
architecture rtl of c is
  signal w : words(4 to 5);
  signal s : words(1 downto 0);
  ${decl}
begin
  w(4) <= x;
  w(5) <= not x;
  ${body}
end;
` });
const OUT = 'a <= s(1); b <= s(0);';
const inProcess = (v, body) => `process (all) ${v} begin ${body} end process;`;
const sv = (body) => ({ path: 'c.sv', text: `module c(input logic [7:0] x, output logic [7:0] a, b);
  logic [7:0] w [4:5];
  assign w[4] = x;
  assign w[5] = ~x;
  ${body}
endmodule
` });
const SVOUT = 'assign a = s[1]; assign b = s[0];';

function run(sources, top = 'tb') {
  const r = simulate([...primitiveSources(sources), ...sources], top);
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}
const elab = (source) => elaborate(compile([source]), 'c');

// taken by the simulation and the synthesis
const TAKEN = {
  'a signal': vhdl('', `s <= w; ${OUT}`),
  'a constant given a constant': vhdl('', 'a <= Q(1) and x; b <= Q(0) or not x;'),
  'a signal\'s initial value': vhdl('signal t : words(1 downto 0) := K;', 'a <= t(1); b <= t(0);'),
  'a slice of an array': vhdl('signal t : words(3 downto 0);', 't(3 downto 2) <= w; t(1 downto 0) <= w(4 to 5); a <= t(3) and t(1); b <= t(2) and t(0);'),
  'a selected assignment': vhdl('', `with x(7) select s <= w when '1', Q when others; ${OUT}`),
  'a variable, there and back': vhdl('', inProcess('variable v : words(1 downto 0); variable u : words(0 to 1);', 'v := w; u := v; a <= v(1) and u(0); b <= v(0) and u(1);')),
  'a procedure\'s out parameter': vhdl(`procedure g (i : in std_logic_vector(7 downto 0); variable o : out words(0 to 1)) is
  begin
    o(0) := i;
    o(1) := not i;
  end;`, inProcess('variable v : words(3 downto 0);', 'v := (others => x"00"); g(x, v(2 downto 1)); a <= v(2); b <= v(1);')),
  'a procedure\'s inout parameter': vhdl(`procedure g (variable o : inout words(0 to 1)) is
  begin
    o(1) := not o(0);
  end;`, inProcess('variable v : words(1 downto 0);', 'v(1) := x; v(0) := x; g(v); a <= v(1); b <= v(0);')),
  'SystemVerilog: a net': sv(`logic [7:0] s [1:0]; assign s = w; ${SVOUT}`),
  'SystemVerilog: in always_comb, there and back': sv('logic [7:0] s [1:0], u [2]; always_comb begin s = w; u = s; end assign a = s[1] & u[0]; assign b = s[0] & u[1];'),
  'SystemVerilog: a task\'s output': sv('task automatic g(input logic [7:0] i, output logic [7:0] o [1:0]); o[1] = i; o[0] = ~i; endtask logic [7:0] u [0:1]; always_comb g(x, u); assign a = u[0]; assign b = u[1];'),
  'SystemVerilog: an array of arrays, both ranges': sv('logic [7:0] m [0:1][1:0], s [1:0][0:1]; assign m[0][1] = x; assign m[0][0] = ~x; assign m[1][1] = 1; assign m[1][0] = 2; assign s = m; assign a = s[1][0]; assign b = s[1][1];'),
  'SystemVerilog: an array of arrays, the inner range': sv('logic [7:0] m [0:1][0:1], s [0:1][1:0]; assign m[0][0] = x; assign m[0][1] = ~x; assign m[1][1] = 1; assign m[1][0] = 2; assign s = m; assign a = s[0][1]; assign b = s[0][0];'),
};
for (const [name, source] of Object.entries(TAKEN)) {
  test(`#10271 an array of the opposite direction: ${name}, its elements left to right`, async () => {
    const d = elab(source);
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    assert.equal(run([source, TB]), WANT);
    const r = synthesisInput(d);
    assert.deepEqual(r.warnings.map((w) => w.message ?? w), []);
    assert.equal(run([{ path: 'c.v', text: r.text }, TB]), WANT, 'the synthesis input');
  });
}

// taken by the simulation; the synthesis says it does not take an array there (of any direction)
const COPIED = 'an array expression assigned to an array (only a constant, another array or a slice of one)';
const SIMULATED = {
  'a function\'s parameter': [vhdl('function f (n : words(1 downto 0); k : integer) return std_logic_vector is begin return n(k); end;', 'a <= f(w, 1); b <= f(w, 0);'), 'array w used as a whole value'],
  'a function\'s result': [vhdl('subtype down is words(1 downto 0); function f (n : words) return down is begin return n; end;', `s <= f(w); ${OUT}`), COPIED],
  'an unconstrained result, from two returns': [vhdl(`function f (i : std_logic_vector(7 downto 0)) return words is
    variable u : words(0 to 1);
    variable v : words(1 downto 0);
  begin
    u(0) := i;
    u(1) := not i;
    v := u;
    if i(0) = '1' then return u; end if;
    return v;
  end;`, `s <= f(x); ${OUT}`), COPIED],
  'a conditional assignment': [vhdl('', `s <= w when x(7) = '1' else K; ${OUT}`), COPIED],
  'a comparison': [vhdl('', 's <= w; a <= x when s = w else x"00"; b <= x"4d" when not (w /= s) else x"00";'), 'array s used as a whole value'],
  'a comparison of arrays reversed': [vhdl('', 's(1) <= not x; s(0) <= x; a <= x when s /= w else x"00"; b <= x"4d" when not (w = s) else x"00";'), 'array s used as a whole value'],
  'a slice of run-time bounds': [vhdl('', inProcess('variable v : words(3 downto 0); variable k : integer;', 'k := 1; v(k downto 0) := w(4 to 4 + k); a <= v(1); b <= v(0);')), 'assignment to an array slice of non-constant bounds is not supported by the open synthesis'],
  'SystemVerilog: a function\'s argument': [sv('typedef logic [7:0] t [1:0]; function automatic logic [7:0] f(input t n, input int k); return n[k]; endfunction assign a = f(w, 1); assign b = f(w, 0);'), 'array w used as a whole value'],
  'SystemVerilog: a conditional operator': [sv(`logic [7:0] s [1:0], z [1:0]; assign z[0] = 0; assign z[1] = 0; always_comb s = x[7] ? w : z; ${SVOUT}`), COPIED],
  'SystemVerilog: a comparison': [sv("logic [7:0] s [1:0]; assign s = w; assign a = s == w ? x : 0; assign b = w != s ? 0 : 8'h4d;"), 'array s used as a whole value'],
};
for (const [name, [source, refused]] of Object.entries(SIMULATED)) {
  test(`#10271 an array of the opposite direction: ${name}, simulated; the synthesis says it takes none`, () => {
    const d = elab(source);
    assert.deepEqual(d.diags.map((e) => e.message), []);
    assert.equal(run([source, TB]), WANT);
    assert.throws(() => synthesisInput(d), (e) => e.message.replace(/ \(line \d+\)$/, '') === refused || assert.fail(e.message));
  });
}

test('#10271 three dimensions, two of them turned: each element where it is left to right, in the synthesis too', () => {
  const at = (i, j, k) => (i * 6 + j * 3 + k) % 16;
  const n = [], want = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 3; k++) {
    n.push(`assign m[${i}][${1 - j}][${k}] = x[3:0] ^ ${at(i, j, k)};`);
    want.push((at(i, j, k) ^ 2).toString(16));
  }
  const source = { path: 'c.sv', text: `module c(input logic [7:0] x, output logic [71:0] y);
  logic [3:0] m [0:2][1:0][0:2], s [2:0][0:1][0:2];
  ${n.join('\n  ')}
  assign s = m;
  assign y = {${[2, 1, 0].flatMap((i) => [0, 1].flatMap((j) => [0, 1, 2].map((k) => `s[${i}][${j}][${k}]`))).join(', ')}};
endmodule
` };
  const tb = { path: 'tb.v', text: 'module tb; reg [7:0] x; wire [71:0] y; c u(.x(x), .y(y)); initial begin x = 8\'hb2; #1 $display("%h", y); end endmodule\n' };
  assert.equal(run([source, tb]), want.join(''));
  assert.equal(run([{ path: 'c.v', text: synthesisInput(elab(source)).text }, tb]), want.join(''));
});

test('#10271 a test bench\'s classes, dynamic arrays and queues take them left to right', () => {
  const log = (classes, body) => run([{ path: 't.sv', text: `${classes}\nmodule tb;\n  int m [0:1], d [1:0];\n  ${body}\nendmodule\n` }]);
  const C = `class C;
  int s [1:0];
  function new(int n [1:0]); s = n; endfunction
  function int f(input int n [1:0], input int k); return n[k]; endfunction
  task t(output int o [1:0]); o[1] = 7; o[0] = 8; endtask
endclass`;
  assert.equal(log(C, "C c; initial begin m = '{5, 6}; c = new(m); $display(\"%0d %0d\", c.s[1], c.s[0]); $display(\"%0d %0d\", c.f(m, 1), c.f(m, 0)); c.t(m); $display(\"%0d %0d\", m[0], m[1]); end"), '5 6 5 6 7 8');
  assert.equal(log('', "int v [], q [$]; initial begin d = '{5, 6}; v = d; q = d; $display(\"%0d %0d %0d %0d\", v[0], v[1], q[0], q[1]); v[0] = 9; d = v; $display(\"%0d %0d\", d[1], d[0]); end"), '5 6 5 6 9 6');
});

test('#10271 one direction, or one element: copied as before', () => {
  assert.equal(run([vhdl('signal t : words(0 to 1);', 't <= w; a <= t(0); b <= t(1);'), TB]), WANT);
  assert.equal(run([vhdl('signal t : words(7 downto 7); signal u : words(0 to 0);', 't(7) <= x; u <= t; a <= u(0); b <= not u(0);'), TB]), WANT);
});

// (the arrays Yosys says it makes registers of: a memory written at constant indices, as with ranges of one direction)
const YOSYS = {
  'a signal': ['s', 'w'], 'a variable, there and back': ['p2_v0', 'p2_v1', 'w'], 'a procedure\'s inout parameter': ['p2_g0_v0', 'p2_v0', 'w'],
  'SystemVerilog: an array of arrays, both ranges': ['m', 's', 'w'],
};
test('#10271 Yosys takes the copies: the eight inverters and the buffers alone, its warnings those of any array', async () => {
  for (const [name, arrays] of Object.entries(YOSYS)) {
    const r = await synthesizeOpen(elab(TAKEN[name]), { family: 'spartan3e', run: yosysNode });
    assert.deepEqual(r.warnings.map((w) => w.replace(/^Warning: Replacing memory \\(\w+) with list of registers\. See .*$/, '$1')).sort(), arrays, name);
    assert.deepEqual(r.cells, { INV: 8, OBUF: 16, IBUF: 8 }, name);
  }
});
