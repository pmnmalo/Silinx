// A part of a part written and read (#10399), every form: a record's field, a nested record's, an array of records', a slice's
// alias, an alias of an alias, in VHDL; a packed struct's member, a nested one's, an array of structs', a packed array's
// element, in SystemVerilog; at fixed and at variable indices, in a clocked process and in a combinational one. The forms of
// one shape are the instances of one design (a Yosys run each): its netlist simulated against its source, the flip-flops of
// each instance counted, no latch, no warning. (The forms one by one: test/part-of-part-write.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { compileDesign } from '../core/compiled-sim.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

// shape: [every bit given a value, the writes after it, the outputs read, the flip-flops when clocked at least: the bits of
// the instances that differ, Yosys making one of equal ones]
const VHDL = {
  'a record\'s field': ['q.h <= x(7 downto 4); q.l <= x(3 downto 0);',
    ['', 'q.h(3) <= x(0); q.l(1 downto 0) <= x(7 downto 6);', 'q.h(to_integer(k)) <= x(0); q.l(to_integer(k)) <= x(1);'],
    ['q.h & q.l', 'q.h(3) & q.l(2 downto 0) & q.h(to_integer(k)) & q.l(to_integer(k)) & q.h(1 downto 0)'], 16],
  'a nested record\'s field': ['n.a.h <= x(7 downto 4); n.a.l <= x(3 downto 0); n.b.h <= not x(7 downto 4); n.b.l <= not x(3 downto 0);',
    ['', 'n.a.l(3) <= x(0); n.b.h(1 downto 0) <= x(7 downto 6);', 'n.b.h(to_integer(k)) <= x(0); n.a.l(to_integer(k)) <= x(1);'],
    ['(n.a.h & n.a.l) xor (n.b.l & n.b.h)', 'n.a.h(3) & n.b.l(2 downto 0) & n.b.h(to_integer(k)) & n.a.l(to_integer(k)) & n.b.h(1 downto 0)'], 24],
  'a field of an array of records': ['r(0).h <= x(7 downto 4); r(0).l <= x(3 downto 0); r(1).h <= not x(7 downto 4); r(1).l <= not x(3 downto 0);',
    ['', 'r(0).l(3) <= x(0); r(1).h(1 downto 0) <= x(7 downto 6);', 'r(1).h(to_integer(k)) <= x(0); r(to_integer(k(0 downto 0))).l(to_integer(k)) <= x(1);'],
    ['(r(0).h & r(0).l) xor (r(1).l & r(1).h)', 'r(0).h(3) & r(1).l(2 downto 0) & r(1).h(to_integer(k)) & r(to_integer(k(0 downto 0))).l(to_integer(k)) & r(1).h(1 downto 0)'], 28],
  'an alias of a slice': ['s <= x;', ['', 'o(5) <= x(0); o(1 downto 0) <= x(7 downto 6);', 'o(to_integer(k)) <= x(0);'],
    ['s', 'o(5) & o(2 downto 0) & o(to_integer(k)) & o(4 downto 2)'], 12],
  'an alias of an alias': ['s <= x;', ['', 'oo(0) <= x(0); oo(2 to 3) <= x(7 downto 6);', 'oo(to_integer(k)) <= x(0);'],
    ['s', 'oo(0) & oo(1 to 3) & oo(to_integer(k)) & o(4 downto 2)'], 12],
};
const SV = {
  'a struct\'s member': ['q <= x;', ['', 'q.h[3] <= x[0]; q.l[1:0] <= x[7:6];', 'q.h[k] <= x[0]; q.l[k] <= x[1];', 'q.h[k[0] +: 2] <= x[1:0];'],
    ['q', '{q.h[3], q.l[2:0], q.h[k], q.l[k], q.h[1:0]}'], 19],
  'a nested struct\'s member': ['n <= {x, ~x};', ['', 'n.a.l[3] <= x[0]; n.b.h[1:0] <= x[7:6];', 'n.b.h[k] <= x[0]; n.a.l[k] <= x[1];'],
    ['n.a ^ {n.b.l, n.b.h}', '{n.a.h[3], n.b.l[2:0], n.b.h[k], n.a.l[k], n.b.h[1:0]}'], 24],
  'a member of an array of structs': ['r[0] <= x; r[1] <= ~x;', ['', 'r[0].l[3] <= x[0]; r[1].h[1:0] <= x[7:6];', 'r[1].h[k] <= x[0]; r[k[0]].l[k] <= x[1];'],
    ['r[0] ^ {r[1].l, r[1].h}', '{r[0].h[3], r[1].l[2:0], r[1].h[k], r[k[0]].l[k], r[1].h[1:0]}'], 28],
  'a packed array\'s element': ['p <= x;', ['', 'p[1][3] <= x[0]; p[0][1:0] <= x[7:6];', 'p[1][k] <= x[0];', 'p[k[1]][k] <= x[0];'],
    ['p', '{p[1][3], p[0][2:0], p[1][k], p[k[0]][k], p[1][1:0]}'], 20],
};
const LIB = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
const PORTS = 'clk : in std_logic; k : in unsigned(1 downto 0); x : in std_logic_vector(7 downto 0)';
// (a comes from every output read, one after the other in the vector)
function vhdl([init, writes, reads], clocked) {
  const w = 8 * reads.length, sub = writes.map((write, i) => `${LIB}entity f${i} is port (${PORTS}; a : out std_logic_vector(${w - 1} downto 0)); end;
architecture rtl of f${i} is
  type rec is record h, l : std_logic_vector(3 downto 0); end record;
  type outer is record a, b : rec; end record;
  type recs is array (0 to 1) of rec;
  ${{ q: 'signal q : rec;', n: 'signal n : outer;', r: 'signal r : recs;', s: 'signal s : std_logic_vector(7 downto 0);\n  alias o : std_logic_vector(5 downto 0) is s(7 downto 2);\n  alias oo : std_logic_vector(0 to 3) is o(4 downto 1);' }[init[0]]}
begin
  ${clocked ? `process (clk) begin if rising_edge(clk) then ${init} ${write} end if; end process;` : `process (x, k) begin ${init} ${write} end process;`}
  ${reads.map((r, j) => `a(${8 * j + 7} downto ${8 * j}) <= ${r};`).join('\n  ')}
end;
`);
  return `${sub.join('')}${LIB}entity c is port (${PORTS}; a : out std_logic_vector(${w * writes.length - 1} downto 0)); end;
architecture rtl of c is
begin
  ${writes.map((_, i) => `u${i} : entity work.f${i} port map (clk, k, x, a(${w * i + w - 1} downto ${w * i}));`).join('\n  ')}
end;
`;
}
function sv([init, writes, reads], clocked) {
  const w = 8 * reads.length, ports = 'input logic clk, input logic [1:0] k, input logic [7:0] x';
  const now = (t) => (clocked ? t : t.replaceAll('<=', '='));
  const decl = { q: 'rec q;', n: 'outer n;', r: 'rec r [2];', p: 'logic [1:0][3:0] p;' }[init[0]];
  return `${writes.map((write, i) => `module f${i}(${ports}, output logic [${w - 1}:0] a);
  typedef struct packed { logic [3:0] h, l; } rec;
  typedef struct packed { rec a, b; } outer;
  ${decl}
  ${clocked ? 'always_ff @(posedge clk)' : 'always_comb'} begin ${now(init)} ${now(write)} end
  assign a = {${reads.join(', ')}};
endmodule
`).join('')}module c(${ports}, output logic [${w * writes.length - 1}:0] a);
  ${writes.map((_, i) => `f${i} u${i}(clk, k, x, a[${w * i} +: ${w}]);`).join('\n  ')}
endmodule
`;
}
for (const [language, shapes, write] of [['VHDL', VHDL, vhdl], ['SystemVerilog', SV, sv]]) {
  for (const [name, shape] of Object.entries(shapes)) {
    for (const clocked of [true, false]) {
      test(`#10399 ${language}, ${clocked ? 'clocked' : 'combinational'}: ${name}, its bits and slices written and read, the netlist as the source`, async () => {
        const d = elaborate(compile([{ path: `c.${language === 'VHDL' ? 'vhd' : 'sv'}`, text: write(shape, clocked) }]), 'c');
        assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
        const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
        // (an array of records is a memory: Yosys's warning of any one written at constant indices)
        assert.deepEqual(r.warnings.filter((l) => !(/array of (records|structs)/.test(name) && /^Warning: Replacing memory \\\S+ with list of registers\./.test(l))), []);
        const count = (re) => Object.entries(r.cells).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
        assert.equal(count(/^LD/), 0);
        if (!clocked) assert.equal(count(/^FD/), 0);
        else assert.ok(count(/^FD/) >= shape[3], `${count(/^FD/)} flip-flops`);
        const same = compareNetlist(d, r, { name });
        assert.equal(same.status, 'pass', same.report ?? same.reason);
      });
    }
  }
}
// (the compiled simulator, the Board Emulator's, reads the same description)
test('#10399 the compiled simulator: a record\'s field and a struct\'s member written by bits', async () => {
  for (const [path, text] of [
    ['c.vhd', `${LIB}entity c is port (${PORTS}; a : out std_logic_vector(7 downto 0)); end;
architecture rtl of c is
  type rec is record h, l : std_logic_vector(3 downto 0); end record;
  signal q : rec;
begin
  process (clk) begin if rising_edge(clk) then q.h(3) <= x(7); q.h(2 downto 0) <= x(6 downto 4); q.l <= x(3 downto 0); q.h(to_integer(k)) <= '1'; end if; end process;
  a <= q.h & q.l;
end;
`],
    ['c.sv', `module c(input logic clk, input logic [1:0] k, input logic [7:0] x, output logic [7:0] a);
  struct packed { logic [3:0] h, l; } q;
  always_ff @(posedge clk) begin q.h[3] <= x[7]; q.h[2:0] <= x[6:4]; q.l <= x[3:0]; q.h[k] <= 1'b1; end
  assign a = q;
endmodule
`]]) {
    const sim = await compileDesign(elaborate(compile([{ path, text }]), 'c'), { run: yosysNode });
    for (const [x, k, want] of [[0x00, 0, 0x10], [0x85, 2, 0xc5], [0x7a, 3, 0xfa]]) {
      sim.set('x', x); sim.set('k', k); sim.cycle(1);
      assert.equal(Number(sim.get('a')), want, `${path}: x ${x}, k ${k}`);
    }
  }
});

test('#10399 a constant index past its member: Yosys writes the bits in the member alone, no warning', async () => {
  // a after the clock, x all ones, worked out by hand
  const text = `module c(input logic clk, input logic [7:0] x, output logic [7:0] a, b);
  struct packed { logic [3:0] h, l; } q, r;
  always_ff @(posedge clk) begin q <= 0; q.l[7] <= x[0]; q.l[3 +: 2] <= x[1:0]; q.l[5 -: 2] <= x[1:0]; end
  always_ff @(posedge clk) begin r <= 0; r.h[0 -: 2] <= x[1:0]; r.h[-1] <= x[0]; end
  assign a = q;
  assign b = r;
endmodule
`;
  const sim = await compileDesign(elaborate(compile([{ path: 'c.sv', text }]), 'c'), { run: yosysNode });
  assert.deepEqual(sim.warnings, []);
  sim.set('x', 0xff); sim.cycle(1);
  assert.deepEqual([Number(sim.get('a')), Number(sim.get('b'))], [0b00001000, 0b00010000]);
});
