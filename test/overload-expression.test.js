// An overloaded VHDL subprogram given an expression (#10477): `not x`, `x and y`, `x & y` or a function's result, of
// std_logic_vectors, called the unsigned's alternative, with no message, since an operator's node has no type mark. Each
// alternative names itself, the three declared in both orders; simulated, and the choice kept in the synthesis input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';

const TB = { path: 'tb.v', text: `module tb;
  reg [7:0] x; wire [7:0] a;
  c u(.x(x), .a(a));
  initial begin x = 8'h01; #1 x = 8'hb2; #1 $display("%h", a); end
endmodule
` };
const TYPES = [['01', 'std_logic_vector'], ['02', 'unsigned'], ['03', 'signed']];
const f = ([name, type]) => `function f(v : ${type}) return std_logic_vector is begin return x"${name}"; end;`;
const design = (subprograms, body, lib = '') => ({ path: 'c.vhd', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
${lib}
entity c is port (x : in std_logic_vector(7 downto 0); a : out std_logic_vector(7 downto 0)); end;
architecture rtl of c is
  signal y : std_logic_vector(7 downto 0) := x"3c";
  signal z : std_logic_vector(15 downto 0) := x"1234";
  signal u : unsigned(7 downto 0) := x"5a";
  signal s : signed(7 downto 0) := x"a5";
  signal i : integer range 0 to 7 := 2;
  constant K : std_logic_vector(7 downto 0) := x"0f";
  constant KU : unsigned(7 downto 0) := "01010101";
  constant KS : signed(7 downto 0) := "01010101";
  function g(v : std_logic_vector) return std_logic_vector is begin return v; end;
  function gu(v : unsigned) return unsigned is begin return v; end;
  ${subprograms.join('\n  ')}
begin
  ${body}
end;
` });
function run(sources) {
  const r = simulate(sources, 'tb');
  assert.deepEqual([...r.errors, ...r.design.diags].map((e) => e.message), []);
  return r.sim.log.map((l) => l.text).join(' ');
}
// the design simulated, and its synthesis input in its place
function both(d) {
  const e = elaborate(compile([d]), 'c');
  assert.deepEqual(e.diags.map((x) => x.message), []);
  return [run([d, TB]), run([{ path: 'c_syn.v', text: synthesisInput(e).text }, TB])];
}

const SLV = {
  'a name': 'x', 'not': 'not x', 'and': 'x and y', 'xor, in brackets': '(x xor y)', 'nested': 'not (x and not y)', 'a literal beside it': 'x and "00001111"',
  'an & of slices': 'x(7 downto 4) & y(3 downto 0)', 'an & with a bit': 'x(6 downto 0) & y(7)', 'a slice': 'z(8 downto 1)',
  'a slice with moving bounds': 'z(i + 7 downto i)', 'its not': 'not z(i + 7 downto i)', 'a function\'s result': 'g(x)', 'a function\'s, constant': 'g(K)', 'a constant\'s not': 'not K',
  'a shift': '(x and y) sll 1', 'to_x01': 'to_x01(x and y)', 'a conversion': 'std_logic_vector(u)', '200 operators': Array(200).fill('x').join(' and '),
};
const UNSIGNED = {
  'not': 'not u', 'and': 'u and u', 'an &': 'u(7 downto 4) & u(3 downto 0)', '+ 1': 'u + 1', 'resize': 'resize(u, 8)', 'shift_left': 'shift_left(u and u, 1)',
  'a function\'s result': 'gu(u)', 'a conversion': 'unsigned(x and y)', 'a constant': 'KU', 'a constant\'s not': 'not KU',
};
const SIGNED = { 'minus': '- s', 'not': 'not s', 'an &': 's(7 downto 4) & s(3 downto 0)', '+ 1': 's + 1', 'a conversion': 'signed(not x)', 'a constant': 'KS', 'a constant\'s not': 'not KS' };
for (const [name, type, calls, lib] of [['01', 'std_logic_vector', SLV], ['02', 'unsigned', UNSIGNED], ['03', 'signed', SIGNED],
  ['01', 'std_logic_vector, with std_logic_unsigned', { 'not': 'not x', 'and': 'x and y', '+': 'x + y', '+ 1': 'x + 1', 'an &': 'x(7 downto 4) & y(3 downto 0)', 'a function\'s result': 'g(x)' }, 'use ieee.std_logic_unsigned.all;'],
  ['01', 'std_logic_vector, with std_logic_signed', { 'not': 'not x', 'and': 'x and y', '+': 'x + y' }, 'use ieee.std_logic_signed.all;']]) {
  for (const [what, arg] of Object.entries(calls)) {
    test(`#10477 f(${what}) of ${type}: the alternative of its type, in both orders`, () => {
      for (const alts of [TYPES, [...TYPES].reverse()]) assert.deepEqual(both(design(alts.map(f), `a <= f(${arg});`, lib)), [name, name]);
    });
  }
}

test('#10477 a procedure\'s alternatives, and the elements of an aggregate', () => {
  const p = ([name, type]) => `procedure p(v : ${type}; signal o : out std_logic_vector(7 downto 0)) is begin o <= x"${name}"; end;`;
  const w = ([name, type]) => `type t${name} is array (0 to 1) of ${type}(7 downto 0); function f(v : t${name}) return std_logic_vector is begin return x"${name}"; end;`;
  for (const alts of [TYPES, [...TYPES].reverse()]) {
    assert.deepEqual(both(design(alts.map(p), 'process (x, y) begin p(x and y, a); end process;')), ['01', '01']);
    // (simulated alone: an aggregate that is not constant is not synthesized, #10470)
    assert.equal(run([design(alts.map(w), 'a <= f((not x, x and y));'), TB]), '01');
    assert.equal(run([design(alts.map(w), 'a <= f((u, not u));'), TB]), '02');
  }
});

test('#10477 a chain of 3000 operators, simulated', () => {
  assert.equal(run([design(TYPES.map(f), `a <= f(${Array(3000).fill('x').join(' and ')});`), TB]), '01');
});

test('#10477 one alternative that takes the kind alone is still chosen, and a function with no overload is as it was', () => {
  const int = "function f(v : integer) return std_logic_vector is begin return x\"04\"; end;";
  assert.deepEqual(both(design([int, f(TYPES[1])], 'a <= f(u and u);')), ['02', '02']);
  assert.deepEqual(both(design([f(TYPES[0])], 'a <= f(x and y);')), ['01', '01']);
});
