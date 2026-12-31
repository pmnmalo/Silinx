// An overloaded VHDL function called with what has no type of its own to look at (#12023), a string literal or an array's slice, or with a
// VHDL-2008 aggregate of slices (#11965): another argument, or the array sliced, says which function it is. The first one declared whose
// parameters are of the same kind was taken, with no message. In an assignment: in a report a string literal is a text, and was right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { diffSynth } from './diff-synth.js';
import { outW } from './lang-util.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const TY = 'type tc is array (0 to 1) of std_logic_vector(1 downto 0); type ta is array (natural range <>) of std_logic_vector(1 downto 0); type tu is array (natural range <>) of unsigned(1 downto 0); type t4 is array (0 to 3) of std_logic_vector(1 downto 0); type tr is array (0 to 1) of std_logic_vector(0 to 1); signal c : ta(0 to 2); signal d : tu(0 to 2);';
// (the overloads of g, by their parameters' types: the n-th gives n)
const g = (...q) => TY + q.map((p, i) => ` function g(${p.split(' ').map((t, k) => `${'xy'[k]} : ${t}`).join('; ')}) return std_logic_vector is begin return "${(i + 1).toString(2).padStart(4,'0')}"; end;`).join('');
// [what it is, its overloads, the call]: GHDL 6.1.0's answers (--std=08; and --std=93 where the call is VHDL-93's)
const CALLS = [
  ['four parts', g('unsigned unsigned', 'signed t4'), 'g(y => (v(1 downto 0), h(3 downto 2), "11", "10"), x => signed(h))'],
  ['four parts, strings first', g('unsigned unsigned', 'signed t4'), 'g(signed(h), ("11", "10", v(1 downto 0), h(3 downto 2)))'],
  ['a rising element', g('unsigned unsigned', 'signed tr'), 'g(signed(h), (v(1 downto 0), h(3 downto 2)))'],
  ['a rising part', g('unsigned unsigned', 'signed tr'), 'g(signed(h), (u(1 to 2), h(3 downto 2)))'],
  ['slices, beside one that decides', g('unsigned unsigned', 'signed tc'), 'g(y => (v(1 downto 0), "10"), x => signed(h))'],
  ['the same, by place', g('unsigned unsigned', 'signed tc'), 'g(signed(h), (v(1 downto 0), "10"))'],
  ['string parts', g('unsigned std_logic', 'signed std_logic_vector', 'integer std_logic_vector'), 'g(1, ("11", "10", b))'],
  ['a literal', g('signed signed', 'std_logic_vector unsigned'), 'g("1010", unsigned(v))'],
  ["an array's slice", g('tc signed', 'ta signed', 'tu signed'), 'g(c(0 to 1), signed(v))'],
  ["another's", g('ta signed', 'tu signed'), 'g(d(0 to 1), signed(v))'],
];
const LAST = { 'string parts': '3' };   // (the second one is GHDL's in the others)
const V93 = ['a literal', "an array's slice", "another's"];
const UNUSED = /^warning: (Input|Signal) <[^>]*(<[^>]*>)?> is (never used|assigned but never used)\./;   // (each call reads a part of them)
const body = ([, decls, call]) => `architecture a of t is ${decls} begin c <= (others => "11"); d <= (others => "10"); z <= ${call}; end;\n`;
const design = (c) => `${LIB}entity t is port (v, h : in std_logic_vector(3 downto 0); u : in std_logic_vector(0 to 3); b : in std_logic; z : out std_logic_vector(3 downto 0)); end;\n${body(c)}`;

test('#12023 #11965 the function called is GHDL\'s, with no warning', () => {
  const tb = `${LIB}entity tb is end;\narchitecture a of tb is signal z : std_logic_vector(3 downto 0); begin u1 : entity work.t port map ("1010", "0111", "1000", '1', z);
    process begin wait for 1 ns; report integer'image(to_integer(unsigned(z))); wait; end process; end;\n`;
  for (const c of CALLS) assert.deepEqual([c[0], ...outW(design(c) + tb)], [c[0], LAST[c[0]] ?? '2']);
});
test('#12023 Check Syntax says nothing of it, in VHDL-93 either', () => {
  for (const c of CALLS) for (const vhdl2008 of V93.includes(c[0]) ? [true, false] : [true]) {
    const sources = [{ path: 't.vhd', lang: 'vhdl', vhdl2008, text: design(c) }], lib = compile(sources), d = elaborate(lib, 't');
    assert.deepEqual([c[0], ...[...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].map((m) => `${m.severity}: ${m.message}`).filter((m) => !UNUSED.test(m))], [c[0]]);
  }
});
test('#12023 the netlist calls the same one', { timeout: 120000 }, async () => {
  for (const name of ['string parts', 'a literal']) {   // (the synthesis takes no slice of an array, nor an aggregate for an array's parameter)
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: design(CALLS.find((c) => c[0] === name)) }], top: 't', sim: { cycles: 10 } });
    assert.deepEqual([name, r.status, r.reason ?? null], [name, 'pass', null]);
  }
});
