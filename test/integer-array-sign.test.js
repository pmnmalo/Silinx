// An array of integers whose range has no negative value is an array of words with no sign (#10457): the Silinx toolchain
// declared it signed, so that a value using the top bit of its words was read as a negative one (193 of 0 to 255 as -63).
// Yosys's netlist of each form against its source, for ranges with and without negative values and for arrays of signed;
// the declarations of the synthesis input; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { FAST_SYNTH } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compareNetlist } from './diff-synth.js';

const K = 'to_integer(unsigned(k))', X = 'to_integer(unsigned(x))', SX = 'to_integer(signed(x))';
const natural = (v) => `a <= std_logic_vector(to_unsigned(${v}, 32));`, integer = (v) => `a <= std_logic_vector(to_signed(${v}, 32));`;
const elab = (decl, clocked, body, vars = '') => elaborate(compile([{ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (clk : in std_logic; k : in std_logic_vector(1 downto 0); x : in std_logic_vector(7 downto 0); a : out std_logic_vector(31 downto 0)); end;
architecture rtl of c is
  type bytes is array (0 to 3) of integer range 0 to 255;
  type sbytes is array (0 to 3) of integer range -128 to 127;
  type swords is array (0 to 3) of signed(7 downto 0);
  signal o : integer range -1023 to 1023;
  ${decl}
begin
  process (clk) ${vars} begin if rising_edge(clk) then ${clocked} end if; end process;
  ${body}
end;
` }]), 'c');

const FORMS = {
  'a signal': ['signal i : bytes;', `i(${K}) <= ${X};`, natural(`i(${K})`)],
  'a signal, compared': ['signal i : bytes;', `i(${K}) <= ${X};`, `a <= (0 => '1', others => '0') when i(${K}) > 100 else (others => '0');`],
  'a variable': ['', `v(${K}) := ${X}; o <= v(1) + v(2);`, natural('o'), 'variable v : bytes;'],
  'a shift register read at a variable tap': ['signal i : bytes;', `i(0) <= ${X}; i(1 to 3) <= i(0 to 2);`, natural(`i(${K})`)],
  'a constant': ['constant C0 : bytes := (200, 3, 255, 128);', `o <= C0(${K}) + ${X};`, natural('o')],
  'a constant of records': ['type rec is record p, n : integer range 0 to 255; end record; type recs is array (0 to 3) of rec; constant C0 : recs := ((200, 1), (255, 130), (3, 4), (128, 129));',
    `o <= C0(${K}).p + C0(1).n;`, natural('o')],
  'records': ['type rec is record p, n : integer range 0 to 255; end record; type recs is array (0 to 3) of rec; signal i : recs;',
    `i(${K}).p <= ${X}; i(${K}).n <= i(1).p;`, natural(`i(${K}).p + i(2).n`)],
  'an array of arrays': ['type grid is array (0 to 1) of bytes; signal i : grid;', `i(0)(${K}) <= ${X}; i(1)(${K}) <= i(0)(1);`, natural(`i(1)(${K}) + i(0)(2)`)],
  'negative values': ['signal i : sbytes := (others => 0);', `i(${K}) <= ${SX};`, integer(`i(${K})`)],
  'negative values, a shift register': ['signal i : sbytes := (others => 0);', `i(0) <= ${SX}; i(1 to 3) <= i(0 to 2);`, integer(`i(${K})`)],
  'negative values, a constant': ['constant C0 : sbytes := (-100, 3, 127, -128);', `o <= C0(${K}) + ${X};`, integer('o')],
  'signed vectors': ['signal i : swords;', `i(${K}) <= signed(x);`, `a <= std_logic_vector(resize(i(${K}), 32)) when i(1) < i(2) else (others => '0');`]
};
for (const [name, form] of Object.entries(FORMS)) {
  test(`#10457 an array of integers, the netlist against the source: ${name}`, async () => {
    const d = elab(...form);
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    const r = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, ...FAST_SYNTH });
    // (an array made of registers is said of any)
    assert.deepEqual(r.warnings.filter((l) => !/^Warning: Replacing memory \\\S+ with list of registers\./.test(l)), []);
    const same = compareNetlist(d, r, { name });
    assert.equal(same.status, 'pass', same.report ?? same.reason);
  });
}

test('#10457 the words of an array are declared with a sign only where its range has a negative value', () => {
  const decl = (type) => synthesisInput(elab(`signal i : ${type};`, `i(${K}) <= ${type === 'swords' ? 'signed(x)' : type === 'bytes' ? X : SX};`,
    type === 'swords' ? 'a <= std_logic_vector(resize(i(1), 32));' : integer('i(1)'))).text.match(/^ *logic (?:signed )?\[7:0\] i \[0:3\];/m)?.[0].trim();
  assert.equal(decl('bytes'), 'logic [7:0] i [0:3];');
  assert.equal(decl('sbytes'), 'logic signed [7:0] i [0:3];');
  assert.equal(decl('swords'), 'logic signed [7:0] i [0:3];');
});
