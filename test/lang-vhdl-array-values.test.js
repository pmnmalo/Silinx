// VHDL's values of arrays of vectors and of records, given by an aggregate in a port map (#12026), by an & with a string literal (#12027), by an &
// of arrays of the other direction (#12028). The values are GHDL 6.1.0's; found by random designs beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { diffSynth } from './diff-synth.js';
import { outW } from './lang-util.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const PACK = `${LIB}package pk is
  type ta is array (natural range <>) of std_logic_vector(1 downto 0); type tc is array (0 to 1) of std_logic_vector(1 downto 0);
  type tt is array (natural range <>) of ta(0 to 1); type rr is record x : std_logic; v : std_logic_vector(1 downto 0); end record;
end;\n`;
const PORTS = [['pa', 'tc'], ['pr', 'rr'], ['pg', 'ta(0 to n - 1)']].map(([n, t]) => `${LIB}use work.pk.all;\nentity ${n} is generic (n : integer := 2); port (i : in ${t}; o : out ${t}); end;\narchitecture a of ${n} is begin o <= i; end;\n`).join('');
const DECLS = 'signal a : tc; signal r : rr; signal q : ta(0 to 1); signal d : ta(1 downto 0); signal n : tt(0 to 1);';
const design = (set) => `${PACK}${PORTS}${LIB}use work.pk.all;\nentity t is port (v, h : in std_logic_vector(3 downto 0); b : in std_logic; z : out std_logic_vector(3 downto 0)); end;
architecture x of t is ${DECLS} begin ${set} end;\n`;
const values = (set) => outW(`${design(set)}${LIB}entity tb is end;\narchitecture x of tb is signal z : std_logic_vector(3 downto 0); begin u1 : entity work.t port map ("1010", "0111", '1', z);
  process begin wait for 1 ns; report integer'image(to_integer(unsigned(z))); wait; end process; end;\n`);
// the type check's messages, but those on what the statement leaves unused
const checked = (set, vhdl2008) => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', vhdl2008, text: design(set) }], lib = compile(sources), d = elaborate(lib, 't');
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].map((m) => `${m.severity}: ${m.message}`).filter((m) => !/^warning: (Input|Signal|Output) <.*(never used|never assigned)/.test(m));
};
const netlist = async (set) => { const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: design(set) }], top: 't', sim: { cycles: 20 } }); return [r.status, r.reason ?? null]; };

test('#12026 an aggregate in a port map, for an array\'s or a record\'s port: by places as by names', () => {
  const array = 'z <= a(0) & a(1);', record = "z <= r.x & r.v & '0';", generic = 'z <= q(0) & q(1);';
  for (const [set, want, v93] of [
    [`u : entity work.pa port map ((v(1 downto 0), h(1 downto 0)), a); ${array}`, '11'],
    [`u : entity work.pa port map (("01", "10"), a); ${array}`, '6', true],
    [`u : entity work.pa port map (i => (1 => v(1 downto 0), 0 => "10"), o => a); ${array}`, '10'],
    [`u : entity work.pr port map ((b, v(1 downto 0)), r); ${record}`, '12'],
    [`u : entity work.pr port map (('1', "01"), r); ${record}`, '10', true],
    [`u : entity work.pg generic map (2) port map ((v(1 downto 0), h(1 downto 0)), q); ${generic}`, '11'],
  ]) {
    assert.deepEqual([set, ...values(set)], [set, want]);
    for (const vhdl2008 of v93 ? [true, false] : [true]) assert.deepEqual([set, ...checked(set, vhdl2008)], [set]);
  }
});

test('#12027 an & of a string literal and a vector is two elements of an array of vectors, for the type check too', async () => {
  const read = 'z <= q(0) & q(1);';
  for (const [set, want] of [['q <= "10" & h(1 downto 0);', '11'], ['q <= h(1 downto 0) & "10";', '14'], ['a <= "10" & h(1 downto 0); q <= ta(a);', '11'], ['q <= "01" & "10";', '6']]) {
    assert.deepEqual([set, ...values(`${set} ${read}`)], [set, want]);
    for (const vhdl2008 of [true, false]) assert.deepEqual([set, ...checked(`${set} ${read}`, vhdl2008)], [set]);
  }
  assert.deepEqual(await netlist(`q <= "10" & h(1 downto 0); ${read}`), ['pass', null]);
  // (what is no such array is refused as before)
  assert.deepEqual(checked("r <= \"10\" & h(1 downto 0); z <= r.x & r.v & '0';", true), ['error: r is a rr, and "10" & h(1 downto 0) is a std_logic_vector: convert it.']);
});

test('#12028 an & of arrays as elements gives each from left to right, whatever its direction', () => {
  const set = (x) => `d <= (v(1 downto 0), h(1 downto 0)); n <= ${x}; z <= n(0)(0) & n(1)(1);`;
  // (d is (1 downto 0), an element of n (0 to 1): v is the left one)
  for (const x of ['d & d', '(d, d)', '(0 => d, 1 => d)']) {
    assert.deepEqual([x, ...values(set(x))], [x, '11']);
    for (const vhdl2008 of [true, false]) assert.deepEqual([x, ...checked(set(x), vhdl2008)], [x]);
  }
});
