// The initial values of a VHDL subprogram's variables and constants are evaluated at each call (#10460): one that read a
// parameter was refused, "expression is not constant", unless the call's arguments were constant. Simulated against values
// worked out by hand, then the synthesis input too where it takes the form; the messages of what stays refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { synthesisInput } from '../core/synth-front.js';

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [31:0] a;
  c u(.x(x), .a(a));
  initial begin x = 8'h03; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const vhdl = (subprogram, body) => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity c is port (x : in std_logic_vector(7 downto 0); a : out std_logic_vector(31 downto 0)); end;
architecture rtl of c is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  subtype four is words(0 to 3);
  type rec is record p, n : std_logic_vector(7 downto 0); end record;
  signal q : words(0 to 3);
  ${subprogram}
begin
  q(0) <= x; q(1) <= x"03"; q(2) <= x"04"; q(3) <= x"05";
  ${body}
end;
` });
const messages = (r) => [...r.errors, ...(r.design?.diags ?? [])].map((e) => e.message);
const log = (r) => r.sim.log.map((l) => l.text).join(' ');
const fn = (params, decls, body = 'return z(0) & z(1) & z(2) & z(3);') => `function f(${params}) return std_logic_vector is ${decls} begin ${body} end;`;
const X = 'to_integer(unsigned(x))', VEC = (v) => `return std_logic_vector(to_unsigned(${v}, 32));`;
const SYNTH = true;

const FORMS = {
  'an integer variable': [fn('w : integer', 'variable r : integer := w + 1;', `r := r + 1; ${VEC('r')}`), `a <= f(${X});`, '000000b4', SYNTH],
  'a vector variable': [fn('w : std_logic_vector(7 downto 0)', 'variable r : std_logic_vector(7 downto 0) := w;', `r(0) := '1'; return r & x"000000";`), 'a <= f(x);', 'b3000000', SYNTH],
  'a constant': [fn('w : std_logic_vector(7 downto 0)', 'constant r : std_logic_vector(7 downto 0) := not w;', 'return r & x"000000";'), 'a <= f(x);', '4d000000', SYNTH],
  'a constant of an unconstrained type': [fn('w : std_logic_vector', 'constant c : std_logic_vector := w;', 'return c & x"0000" & std_logic_vector(to_unsigned(c\'length, 8));'), 'a <= f(x);', 'b2000008', SYNTH],
  'each from the ones before it': [fn('w : integer', 'constant c : integer := w + 1; variable r, s : integer := c * 2;', `s := s + r; ${VEC('s')}`), `a <= f(${X});`, '000002cc', SYNTH],
  'evaluated at each call': [fn('w : integer', 'variable r : integer := w;', `r := r + 1; ${VEC('r')}`), `a <= f(${X}) xor f(${X} + 1);`, '00000007', SYNTH],
  'an array': [fn('w : four', 'variable z : four := w;', 'z(0) := z(1); return z(0) & z(1) & z(2) & z(3);'), 'a <= f(q);', '03030405'],
  'an array, of an unconstrained parameter': [fn('w : words', 'variable z : words(0 to 3) := w;'), 'a <= f(q);', 'b2030405'],
  'an array of the opposite direction': [fn('w : words', 'variable z : words(3 downto 0) := w;', 'return z(3) & z(2) & z(1) & z(0);'), 'a <= f(q);', 'b2030405'],
  'an array with the bounds of the parameter': [fn('w : words', 'variable z : words(w\'range) := w;'), 'a <= f(q);', 'b2030405'],
  'an aggregate': [fn('b : std_logic_vector(7 downto 0)', 'variable z : four := (1 => x"01", others => b);'), 'a <= f(x);', 'b201b2b2'],
  'a copy, not the parameter itself': [fn('w : four', 'variable y : four := w; variable z : four := y;', 'y(0) := x"00"; return z(0) & z(1) & z(2) & w(0);'), 'a <= f(q);', 'b20304b2'],
  'a record': ['function f(w : rec) return std_logic_vector is variable r : rec := w; begin r.n := x"77"; return r.p & r.n & w.n & x"00"; end;', 'a <= f((x, x));', 'b277b200'],
  'a procedure\'s': ['procedure p(w : in four; variable o : out std_logic_vector(31 downto 0)) is variable z : four := w; begin z(3) := x"99"; o := z(0) & z(1) & z(2) & z(3); end;',
    'process (all) variable v : std_logic_vector(31 downto 0); begin p(q, v); a <= v; end process;', 'b2030499'],
  'a function in a function': [fn('w : integer', 'variable r : integer := w; function g(k : integer) return integer is variable s : integer := k + r; begin return s; end;', `r := r + 1; ${VEC('g(r)')}`),
    `a <= f(${X});`, '00000166'],
  'constant arguments, as before': [fn('w : integer', 'variable r : integer := w + 1;', VEC('r')), 'a <= f(41);', '0000002a', SYNTH]
};
for (const [name, [subprogram, body, expected, synth]] of Object.entries(FORMS)) {
  test(`#10460 the initial values of a subprogram: ${name}`, () => {
    const c = vhdl(subprogram, body), r = simulate([c, TB], 'tb');
    assert.deepEqual(messages(r), []);
    assert.equal(log(r), expected);
    const d = elaborate(compile([c]), 'c');
    assert.deepEqual([...d.diags, ...designChecks(d)].map((e) => e.message), []);
    if (!synth) return;
    const s = simulate([{ path: 'c.v', text: synthesisInput(d).text }, TB], 'tb');
    assert.deepEqual(messages(s), []);
    assert.equal(log(s), expected, 'the synthesis input');
  });
}

test('#10460 a recursive function has its own at each call', () => {
  const r = simulate([{ path: 'tb.vhd', text: `entity tb is end;
architecture sim of tb is
  function f(w : integer) return integer is
    variable r : integer := w;
  begin
    if r <= 1 then return 1; end if;
    return f(r - 1) + r;
  end;
  signal s : integer := 2;
  signal o : integer;
begin
  o <= f(s);
  process begin s <= 4; wait for 1 ns; assert o = 10 report "wrong" severity failure; report "<" & integer'image(o) & ">"; wait; end process;
end;
` }], 'tb');
  assert.deepEqual(messages(r), []);
  assert.match(log(r), /<10>/);
});

const REFUSED = {
  'a constant assigned': [fn('w : integer', 'constant r : integer := w;', `r := 3; ${VEC('r')}`), "cannot assign to 'r'"],
  'bounds that are not constant': [fn('w : integer', 'variable r : unsigned(w downto 0) := (others => \'1\');', 'return x"0000000" & std_logic_vector(r);'), 'expression is not constant']
};
for (const [name, [subprogram, message]] of Object.entries(REFUSED)) {
  test(`#10460 still an error: ${name}`, () => {
    const d = elaborate(compile([vhdl(subprogram, `a <= f(${X});`)]), 'c');
    assert.deepEqual([...new Set(d.diags.map((e) => `${e.severity}: ${e.message}`))], [`error: ${message}`]);
  });
}
