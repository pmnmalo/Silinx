// An aggregate where an unconstrained array of vectors, integers, records or enumerations is taken (#10459): a function's or a
// procedure's parameter, a function's result, a qualified expression. It was taken as a vector of bits, sometimes with no
// message (the sum of (1, 2, 3) was 0). Its bounds are those of an unconstrained constant's: from the index subtype's left
// one, or its choices'. Simulated against values worked out by hand; the messages of what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput } from '../core/synth-front.js';

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [31:0] a;
  c u(.x(x), .a(a));
  initial begin x = 8'h01; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const vhdl = (body) => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (x : in std_logic_vector(7 downto 0); a : out std_logic_vector(31 downto 0)); end;
architecture rtl of c is
  subtype small is integer range 3 downto 0;
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  type wdown is array (small range <>) of std_logic_vector(7 downto 0);
  type ints is array (natural range <>) of integer;
  type rec is record v : std_logic_vector(7 downto 0); b : std_logic; end record;
  type recs is array (natural range <>) of rec;
  type colour is (red, blue);
  type colours is array (natural range <>) of colour;
  constant K1 : words(0 to 1) := (x"56", x"78");
  -- the first and the last element, then the left and the right bound
  function f(w : words) return std_logic_vector is
  begin return w(w'left) & w(w'right) & std_logic_vector(to_unsigned(w'left, 8)) & std_logic_vector(to_unsigned(w'right, 8)); end;
  function fdown(w : wdown) return std_logic_vector is
  begin return w(w'left) & w(w'right) & std_logic_vector(to_unsigned(w'left, 8)) & std_logic_vector(to_unsigned(w'right, 8)); end;
  function sum(w : ints) return integer is variable t : integer := 0;
  begin for i in w'range loop t := t + w(i); end loop; return t; end;
  function vs(w : recs) return std_logic_vector is begin return w(0).v & w(1).v; end;
  function code(w : colours) return std_logic_vector is begin if w(0) = red and w(1) = blue then return x"01"; end if; return x"02"; end;
  function bits(w : std_logic_vector) return std_logic_vector is begin return '0' & w; end;
  function pair(p : std_logic_vector(7 downto 0)) return words is begin return (p, x"11"); end;
  function named(p : std_logic_vector(7 downto 0)) return words is begin return (4 => p, 5 => x"22"); end;
  function two(p, q : std_logic) return std_logic_vector is begin return (p, q); end;
  procedure p(w : in words; variable o : out std_logic_vector(31 downto 0)) is begin o := f(w); end;
begin
  ${body}
end;
` });
const messages = (r) => [...r.errors, ...(r.design?.diags ?? [])].map((e) => e.message);

const FORMS = {
  'positional': ['a <= f((x, K1(0), K1(1)));', 'b2780002'],
  'named, its choices the bounds': ['a <= f((4 => x, 5 => K1(1)));', 'b2780405'],
  'named, a range': ['a <= f((0 to 2 => x));', 'b2b20002'],
  'an index subtype that goes down': ['a <= fdown((x, K1(1)));', 'b2780302'],
  'associated by name': ['a <= f(w => (x, K1(1)));', 'b2780001'],
  'a procedure\'s': ['process (all) variable v : std_logic_vector(31 downto 0); begin p((x, K1(1)), v); a <= v; end process;', 'b2780001'],
  'a function\'s result': ['a <= f(pair(x));', 'b2110001'],
  'a function\'s result, named': ['a <= f(named(x));', 'b2220405'],
  'qualified': ['a <= f(words\'(x, K1(1)));', 'b2780001'],
  'qualified, a constant': ['b : block constant K2 : words := words\'(x"9a", x"bc", x"de"); begin a <= f(K2); end block;', '9ade0002'],
  'integers': ['a <= std_logic_vector(to_unsigned(sum((1, 2, 3)), 32));', '00000006'],
  'records': ['a <= x"0000" & vs(((x, \'1\'), (K1(0), \'0\')));', '0000b256'],
  'enumerations': ['a <= x"000000" & code((red, blue));', '00000001'],
  'a function\'s result of bits, as before': ['a <= x"0000000" & "00" & two(x(1), x(0));', '00000002'],
  'bits, as before': ['a <= x"0000000" & bits((x(1), x(0), \'1\'));', '00000005']
};
for (const [name, [body, expected]] of Object.entries(FORMS)) {
  test(`#10459 an aggregate where an unconstrained array is taken: ${name}`, () => {
    const c = vhdl(body), r = simulate([c, TB], 'tb');
    assert.deepEqual(messages(r), []);
    assert.equal(r.sim.log.map((l) => l.text).join(' '), expected);
    const d = elaborate(compile([c]), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
  });
}

test('#10459 of constants alone, it is synthesized: the sum of three integers', () => {
  const text = synthesisInput(elaborate(compile([vhdl(FORMS.integers[0])]), 'c')).text;
  const r = simulate([{ path: 'c.v', text }, TB], 'tb');
  assert.deepEqual(messages(r), []);
  assert.equal(r.sim.log.map((l) => l.text).join(' '), '00000006');
});

test('#10459 (others => x) has no bounds to take there: an error', () => {
  const d = elaborate(compile([vhdl('a <= f((others => x));')]), 'c');
  assert.ok(d.diags.length > 0);
  for (const e of d.diags) { assert.equal(e.severity, 'error'); assert.equal(e.message, 'aggregate with others needs a constrained target'); }
});
