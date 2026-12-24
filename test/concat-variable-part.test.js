// A concatenation assigned with a part at a variable position (#10406): Yosys builds {q[k], q[7]} <= x wrong, with its
// warning "multiple conflicting drivers". The synthesis input writes its parts one by one: each form's netlist simulated
// against its source, non-blocking and blocking in a clocked process and in a combinational one, no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { compileDesign } from '../core/compiled-sim.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const FORMS = {
  'a bit, and a constant one of the same vector': '{q[k], q[7]} <= x[1:0];',
  'a part-select': '{q[k +: 2], q[7:6]} <= x[3:0];',
  'two vectors': '{r[k], q[1:0]} <= x[2:0];',
  'a struct\'s members, one part-select partly past its member': '{f.h[k], f.l[k +: 2]} <= x[2:0];',
  'a memory\'s word': '{m[k], r[1:0]} <= x[5:0];',
  'a concatenation in it': '{q[k], {r[k], q[7]}} <= x[2:0];',
  'a value that reads what it writes': '{q[k], r[0]} <= {r[0], q[k]};',
  'a part-select partly past its member, then a constant one': '{f.h[k +: 2], f.l[1:0]} <= x[3:0];',
  'a constant bit, then a part-select partly past its member': '{f.h[0], f.l[k +: 3]} <= x[3:0];',
  'a carry': '{r[0], q[k]} <= x[1:0] + x[3:2];',
  'a sum with its carry': '{f.h[3], f.l[k +: 2]} <= x[1:0] + x[3:2];',
  'under a condition': 'if (x[7]) {q[k], r[k]} <= x[1:0];',
};
const module = (name, head, blocking, write) => {
  const body = `q <= ~x; r <= x[7:4]; f <= x ^ 8'h3c; m[0] <= x[3:0]; m[1] <= x[4:1]; m[2] <= x[5:2]; m[3] <= x[6:3]; ${write}`;
  return `module ${name}(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [7:0] a);
  logic [7:0] q;
  logic [3:0] r, m [4];
  struct packed { logic [3:0] h, l; } f;
  ${head} begin ${blocking ? body.replaceAll('<=', '=') : body} end
  assign a = q ^ {r, r} ^ f ^ {m[0] ^ m[1], m[2] - m[3]};
endmodule
`;
};
const design = (text) => elaborate(compile([{ path: 'c.sv', text }]), 'c');
for (const [name, write] of Object.entries(FORMS)) {
  test(`#10406 ${name}: the netlist as the source, no warning`, async () => {
    const d = design(`${module('nb', 'always_ff @(posedge clk)', false, write)}${module('bl', 'always @(posedge clk)', true, write)}${module('cb', 'always_comb', true, write)}module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [23:0] a);
  nb u0(clk, k, x, a[7:0]);
  bl u1(clk, k, x, a[15:8]);
  cb u2(clk, k, x, a[23:16]);
endmodule
`);
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    // (the memory's four words are registers, said of any)
    assert.deepEqual(r.warnings.filter((l) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(l)), []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  });
}
test('#10406 in a function, in a task and in a VHDL aggregate: the netlist as the source, no warning', async () => {
  const sources = [{ path: 'c.sv', text: `module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [7:0] a, b, output logic [3:0] g);
  function automatic logic [7:0] put(input logic [1:0] n, input logic [7:0] v);
    logic [7:0] w;
    w = ~v;
    {w[n], w[7:6]} = {w[1:0], v[n]};
    return w;
  endfunction
  task automatic load(input logic [1:0] n, input logic [7:0] v, output logic [7:0] w);
    w = v;
    {w[n], w[7]} = v[3:2];
  endtask
  assign a = put(k, x);
  always_comb load(k, x, b);
  always_ff @(posedge clk) begin g <= x[3:0]; if (x[7]) {g[k], g[0]} <= x[5:4]; end
endmodule
` }];
  const vhdl = [{ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk : in std_logic; k : in std_logic_vector(1 downto 0); x : in std_logic_vector(7 downto 0); a : out std_logic_vector(3 downto 0)); end;
architecture rtl of c is
  signal q : std_logic_vector(3 downto 0);
  signal r : std_logic;
begin
  process (clk)
    variable v : std_logic_vector(3 downto 0);
    variable s : std_logic;
  begin
    if rising_edge(clk) then
      v := x(3 downto 0);
      (v(to_integer(unsigned(k))), s) := x(5 downto 4);
      q <= v;
      r <= s;
    end if;
  end process;
  a <= q(3 downto 1) & (q(0) xor r);
end;
` }];
  for (const files of [sources, vhdl]) {
    const d = elaborate(compile(files), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    assert.deepEqual(r.warnings, []);
    const same = compareNetlist(d, r, { name: files[0].path });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  }
});
// (each by values worked out by hand: the bits [place, value] of a = {f, q} it writes over zeros, x's bits by x(i))
const BY_HAND = [
  ['{f.h[k +: 2], f.l[1:0]} <= x[3:0];', (k, x) => [[12 + k, x(2)], ...(k < 3 ? [[13 + k, x(3)]] : []), [9, x(1)], [8, x(0)]]],
  ['{f.h[0], f.l[k +: 3]} <= x[3:0];', (k, x) => [[12, x(3)], ...[0, 1, 2].filter((i) => k + i < 4).map((i) => [8 + k + i, x(i)])]],
  ['{f.h[3], q[k]} <= x[0] + x[1];', (k, x) => [[15, x(0) & x(1)], [k, x(0) ^ x(1)]]],
];
test('#10406 a part-select partly past its member in a concatenation, and a carry: the netlist by values worked out by hand', async () => {
  for (const [write, bits] of BY_HAND) {
    const d = design(`module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [15:0] a);
  logic [7:0] q;
  struct packed { logic [3:0] h, l; } f;
  always_ff @(posedge clk) begin q <= 0; f <= 0; ${write} end
  assign a = {f, q};
endmodule
`);
    const sim = await compileDesign(d, { run: yosysNode });
    assert.deepEqual(sim.warnings, []);
    for (let k = 0; k < 4; k++) for (let x = 0; x < 16; x++) {
      sim.set('k', k); sim.set('x', x); sim.cycle(1);
      assert.equal(Number(sim.get('a')), bits(k, (i) => (x >> i) & 1).reduce((a, [at, v]) => a + v * 2 ** at, 0), `${write} k = ${k}, x = ${x}`);
    }
  }
});
const input = (write, blocking) => synthesisInput(design(module('c', 'always @(posedge clk)', blocking, write))).text;
test('#10406 a concatenation of constant parts is written as one', () => {
  assert.match(input('{q[7:4], r[1:0]} <= x[5:0];', false), /\{q\[7:4\], r\[1:0\]\} <= /);
});
test('#10406 a blocking one with an index that an earlier part of it assigns is refused; a non-blocking one is not', () => {
  assert.throws(() => input('{r[1:0], q[r[1:0]]} <= x[2:0];', true), /a concatenation assigned with an index that an earlier part of it assigns cannot be synthesized: assign the parts one by one/);
  assert.doesNotThrow(() => input('{r[1:0], q[r[1:0]]} <= x[2:0];', false));
});
