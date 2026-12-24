// The value that arrays and records start with, in the FPGA as in the simulation (#10465): with no initial value declared,
// VHDL's first value of each element's type, which the Silinx toolchain gave single signals alone; and a declared one of a
// process's, a function's or a procedure's array or record variable, which it left out with no message. Yosys's netlist of
// each against its source from power-up; subprograms by their synthesis input simulated; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const messages = (d) => [...d.diags, ...designChecks(d)].map((e) => e.message);
const K = 'to_integer(unsigned(k))', four = (v) => `a <= std_logic_vector(to_unsigned(${v}, 4));`;
const clocked = (decl, written, body, vars = '') => elaborate(compile([{ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk, w : in std_logic; k : in std_logic_vector(1 downto 0); a : out std_logic_vector(3 downto 0)); end;
architecture rtl of c is
  type ints is array (0 to 3) of integer range 5 to 12;
  type sints is array (0 to 3) of integer range -8 to 7;
  type zeros is array (0 to 3) of integer range 0 to 15;
  type colour is (red, green, blue);
  type colours is array (0 to 3) of colour;
  type rec is record p : integer range 5 to 12; v : std_logic_vector(1 downto 0); b : boolean; end record;
  type recs is array (0 to 3) of rec;
  type grid is array (0 to 1) of ints;
  ${decl}
begin
  process (clk) ${vars} begin if rising_edge(clk) then if w = '1' then ${written} end if; end if; end process;
  ${body}
end;
` }]), 'c');

const FORMS = {
  'integers': ['signal i : ints;', `i(${K}) <= 6;`, four(`i(${K})`)],
  'integers, never written': ['signal i : ints;', 'null;', four(`i(${K})`)],
  'negative integers': ['signal i : sints;', `i(${K}) <= 6;`, `a <= std_logic_vector(to_signed(i(${K}), 4));`],
  'integers that start at 0': ['signal i : zeros;', `i(${K}) <= 6;`, four(`i(${K})`)],
  'enumerations': ['signal i : colours;', `i(${K}) <= blue;`, four(`colour'pos(i(${K}))`)],
  'records': ['signal i : recs;', `i(${K}).p <= 6;`, four(`i(${K}).p`)],
  'a record': ['signal i : rec;', 'i.p <= 6;', four('i.p')],
  'arrays of arrays': ['signal i : grid;', `i(1)(${K}) <= 6;`, four(`i(0)(${K})`)],
  'a declared value, as before': ['signal i : ints := (others => 9);', `i(${K}) <= 6;`, four(`i(${K})`)],
  'a variable': ['', `${four(`v(${K})`)} v(1) := 6;`, '', 'variable v : ints;'],
  'a variable, a declared value': ['', `${four(`v(${K})`)} v(1) := 6;`, '', 'variable v : ints := (others => 9);'],
  'a record variable, a declared value': ['', `${four('v.p')} v.p := 6;`, '', 'variable v : rec := (9, "01", true);'],
  'driven with no clock': ['signal i : ints;', 'null;', `i(0) <= 5 when w = '1' else 6; i(1 to 3) <= (others => 7); ${four(`i(${K})`)}`]
};
for (const [name, form] of Object.entries(FORMS)) {
  test(`#10465 the start values, the netlist against the source: ${name}`, async () => {
    const d = clocked(...form);
    assert.deepEqual(messages(d), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    // (an array made of registers is said of any)
    assert.deepEqual(r.warnings.filter((l) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(l)), []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  });
}

test('#10465 an array of std_logic_vector with no initial value has none', () => {
  const text = synthesisInput(clocked('type words is array (0 to 3) of std_logic_vector(3 downto 0); signal i : words;', `i(${K}) <= "0110";`, `a <= i(${K});`)).text;
  assert.match(text, /logic \[3:0\] i \[0:3\];/);
  assert.doesNotMatch(text, /initial/);
});

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [31:0] a;
  c u(.x(x), .a(a));
  initial begin x = 8'h03; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const fn = (decls, body) => [`function f(w : std_logic_vector(7 downto 0)) return std_logic_vector is ${decls} begin ${body} end;`, 'a <= f(x);'];
const proc = (decls, body) => [`procedure p(w : in std_logic_vector(7 downto 0); variable o : out std_logic_vector(31 downto 0)) is ${decls} begin ${body} end;`,
  'process (all) variable v : std_logic_vector(31 downto 0); begin p(x, v); a <= v; end process;'];
const WORDS = 'variable z : words := (x"01", x"02", x"03", x"04");', PAIR = 'variable z : pair := (x"01", x"02");';
const SUBPROGRAMS = {
  'a function\'s array': [...fn(WORDS, 'z(1) := w; return z(0) & z(1) & z(2) & z(3);'), '01b20304'],
  'a function\'s record': [...fn(PAIR, 'z.n := w; return z.p & z.n & x"0000";'), '01b20000'],
  'a function\'s array with no initial value': [...fn('variable z : ints;', 'if w(0) = \'1\' then z(0) := 9; end if; return std_logic_vector(to_unsigned(z(0) + z(1), 32));'), '0000000a'],
  'a procedure\'s array': [...proc(WORDS, 'z(1) := w; o := z(0) & z(1) & z(2) & z(3);'), '01b20304'],
  'a procedure\'s record': [...proc(PAIR, 'z.n := w; o := z.p & z.n & x"0000";'), '01b20000']
};
for (const [name, [subprogram, body, expected]] of Object.entries(SUBPROGRAMS)) {
  test(`#10465 the start values, the synthesis input: ${name}`, () => {
    const c = { path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (x : in std_logic_vector(7 downto 0); a : out std_logic_vector(31 downto 0)); end;
architecture rtl of c is
  type words is array (0 to 3) of std_logic_vector(7 downto 0);
  type ints is array (0 to 1) of integer range 5 to 9;
  type pair is record p, n : std_logic_vector(7 downto 0); end record;
  ${subprogram}
begin
  ${body}
end;
` };
    const d = elaborate(compile([c]), 'c');
    assert.deepEqual(messages(d), []);
    for (const source of [c, { path: 'c.v', text: synthesisInput(d).text }]) {
      const r = simulate([source, TB], 'tb');
      assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
      assert.equal(r.sim.log.map((l) => l.text).join(' '), expected, source.path);
    }
  });
}
