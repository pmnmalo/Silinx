// VHDL-2008's aggregates of slices (#11965, #11966), the forms of #12029: the direction that a slice's range gives an aggregate with no bounds, a slice
// of one element in an overloaded call, a slice whose elements have the other direction, elements that take their bounds from a slice's.
// The values are GHDL 6.1.0's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { outW } from './lang-util.js';

const design = (set) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture x of tb is
  type ta is array (natural range <>) of std_logic_vector(1 downto 0); type tu is array (0 to 1) of unsigned(1 downto 0);
  type t8 is array (natural range <>) of std_logic_vector; type t9 is array (natural range <>) of t8;
  signal v : std_logic_vector(3 downto 0) := "0110"; signal b : std_logic := '1'; signal z : std_logic_vector(3 downto 0);
  signal d : ta(1 downto 0) := ("01", "10"); signal d8 : t8(1 downto 0)(1 downto 0) := ("01", "10");
  signal m : t9(0 to 1)(1 downto 0)(1 downto 0) := (("10", "01"), ("11", "10")); signal n : t9(0 to 1)(0 to 1)(1 downto 0);
  function ends(x : ta) return std_logic_vector is begin return x(x'left) & x(x'right); end;
  function ends8(x : t8) return std_logic_vector is begin return x(x'left) & x(x'right); end;
  function bits(x : std_logic_vector) return std_logic_vector is begin return x(x'left) & x(x'right) & "00"; end;
  function g(x : tu; y : std_logic_vector) return std_logic_vector is begin return std_logic_vector(x(0)) & std_logic_vector(x(1)); end;
  function g(x : tu; y : signed) return std_logic_vector is begin return "0000"; end;
begin
  ${set}
  process begin wait for 1 ns; report integer'image(to_integer(unsigned(z))); wait; end process;
end;\n`;
const checked = (set) => {
  const sources = [{ path: 'tb.vhd', lang: 'vhdl', vhdl2008: true, text: design(set) }], lib = compile(sources), e = elaborate(lib, 'tb');
  return [...lib.errors, ...e.diags, ...designChecks(lib, e, { sources })].map((x) => `${x.severity}: ${x.message}`).filter((x) => !/never used|never assigned/.test(x));
};
const all = (forms) => { for (const [set, want] of forms) { assert.deepEqual([set, ...outW(design(set))], [set, want]); assert.deepEqual([set, ...checked(set)], [set]); } };

test('an aggregate with no bounds of its own has the direction of its slice\'s range', () => all([
  ['z <= ends((0 => "11", 2 downto 1 => d));', '7'],
  ['z <= ends((0 => "11", 1 to 2 => d));', '14'],
  ['z <= ends((2 => "11", 1 downto 0 => d));', '14'],
  ['z <= ends((0 => "11", 1 downto 1 => d(1 downto 1)));', '7'],
  ['z <= ends((0 => "11", 1 to 1 => d(1 downto 1)));', '13'],
  ["z <= bits((0 => '1', 3 downto 1 => \"000\"));", '4'],
  ["z <= bits((0 => '1', 1 to 3 => \"000\"));", '8'],
  ["z <= bits((0 => '1', 3 downto 1 => '0'));", '8'],
]));

test('a slice of one element in an aggregate says which overloaded function is called', () => all([
  ['z <= g(((unsigned(v(0 downto 0)), b), "10"), v);', '6'],
  ['z <= g(y => v, x => ((unsigned(v(0 downto 0)), b), "10"));', '6'],
  ['z <= g(((unsigned(v(0 downto 0)), b), "10"), signed(v));', '0'],
]));

test('a slice whose elements have the other direction gives them from left to right', () => all([
  ['n <= (0 to 1 => m); z <= n(0)(0) & n(1)(1);', '10'],
  ['n <= m; z <= n(0)(0) & n(1)(1);', '10'],
]));

test('elements with no bounds take them from a slice\'s elements', () => {
  all([
    ['z <= ends8((1 downto 0 => d8));', '6'],
    ['z <= ends8((d8, "11"));', '7'],
    ['z <= ends8((0 => "11", 1 to 2 => d8));', '14'],
  ]);
  assert.deepEqual(checked('z <= ends8((d8, "111"));'), ["error: the elements that an aggregate gives 't8' are not of one length"]);
});
