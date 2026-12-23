// VHDL translated to Verilog by the declaration each operator and call is (#9759, #9992: core/translate-vhdl-types.js):
// std_logic_signed's and std_logic_arith's operators and conversions, functions of one name. The values are worked out by
// hand from the packages' text (the simulator has some of them wrong: #9955, #10049), the Verilog simulated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateSource } from '../core/translate.js';
import { elaborated, simulated } from './corpus/writers-sim.mjs';
import { parse } from '../core/vhdl/parser.js';
import { vhdlTypes } from '../core/vhdl-types-of.js';
import { chosenOf, functionsOf } from '../core/translate-vhdl-types.js';

const uses = pkgs => `library ieee;\nuse ieee.std_logic_1164.all;\n${pkgs.map(p => `use ieee.${p}.all;\n`).join('')}`;
const unit = (pkgs, ports, body, decls = '', generics = '') => `${uses(pkgs)}entity t is ${generics && `generic (${generics}); `}port (${ports}); end;\narchitecture r of t is\n${decls}begin\n${body}\nend;\n`;
const toVerilog = (text, sources = []) => translateSource(text, { path: 't.vhd', to: 'verilog', sources });
const good = (...args) => { const r = toVerilog(...args); assert.deepEqual(r.errors, []); return r.text; };
const message = (...args) => { const r = toVerilog(...args); assert.equal(r.ok, false, r.text); return r.errors.map(e => `${e.line}: ${e.message}`); };
// y of the Verilog for the values given
const value = (verilog, values) => simulated(elaborated('t.v', 'verilog', verilog, 't'), null, [values]).y[0];

const SLV = 'a, b : in std_logic_vector(3 downto 0); ', US = 'u : in unsigned(3 downto 0); s : in signed(3 downto 0); z : in std_logic; ';
const bit = e => `  y <= '1' when ${e} else '0';`;

test('std_logic_signed: a std_logic_vector is a signed number in its operators, conv_integer and abs', () => {
  const v = (e, w, values) => value(good(unit(['std_logic_arith', 'std_logic_signed'], `${SLV}y : out std_logic_vector(${w - 1} downto 0)`, `  y <= ${e};`)), values);
  const c = (e, values) => value(good(unit(['std_logic_arith', 'std_logic_signed'], `${SLV}y : out std_logic`, bit(e))), values);
  const m2_3 = { a: 0b1110n, b: 0b0011n };   // -2 and 3
  assert.deepEqual([c('a < b', m2_3), c('a + b > 2', m2_3), c('conv_integer(a) < 0', m2_3), c('a = -2', m2_3), c('a(1 downto 0) = a', m2_3), c('(a and a) = a', m2_3), c('(b(0) & a) < 0', m2_3)], ['1', '0', '1', '1', '1', '1', '1']);
  assert.deepEqual([v('a * b', 8, m2_3), v('(a and a) * b', 8, m2_3), v('a(2 downto 1) + b', 4, m2_3), v('abs a', 4, m2_3), v('-a', 4, m2_3), v("a + '1'", 4, m2_3)], ['11111010', '11111010', '0010', '0010', '0010', '1111']);
  // std_logic_unsigned beside: the same text, the other values
  const w = (e, n) => value(good(unit(['std_logic_unsigned'], `${SLV}y : out ${n ? `std_logic_vector(${n - 1} downto 0)` : 'std_logic'}`, n ? `  y <= ${e};` : bit(e))), m2_3);
  assert.deepEqual([w('a < b'), w('a + b > 2'), w('conv_integer(a) < 0'), w('a * b', 8), w('a(2 downto 1) + b', 4)], ['0', '0', '0', '00101010', '0110']);
});

test('std_logic_arith: an unsigned beside a signed is a signed one bit longer; a std_logic is 0 or 1', () => {
  const v = (e, w, values) => value(good(unit(['std_logic_arith'], `${US}y : out signed(${w - 1} downto 0)`, `  y <= ${e};`)), values);
  const c = (e, values) => value(good(unit(['std_logic_arith'], `${US}y : out std_logic`, bit(e))), values);
  const x = { u: 9n, s: 0b1110n, z: 1n };   // 9, -2, '1'
  assert.deepEqual([v('u + s', 5, x), v('s - u', 5, x), v('u * s', 9, x), v('unsigned(s) + s', 5, x), v('(s * s) + z', 8, x), v('(s * s) - z', 8, x)], ['00111', '10101', '111101110', '01100', '00000101', '00000011']);
  assert.deepEqual([c('u < s', x), c('u > s', x), c('s < u', x), c('u = s', { ...x, u: 0b1110n }), c("signed'(u + s) = 7", x)], ['0', '1', '1', '0', '1']);
  // (its result a std_logic_vector, where that is wanted)
  assert.equal(value(good(unit(['std_logic_arith'], `${US}y : out std_logic_vector(4 downto 0)`, '  y <= u + s;')), x), '00111');
});

test('std_logic_arith\'s conversions: extended by their argument\'s own sign', () => {
  const v = (e, t, w, values) => value(good(unit(['std_logic_arith'], `${US}a : in std_logic_vector(3 downto 0); y : out ${t}(${w - 1} downto 0)`, `  y <= ${e};`)), values);
  const x = { u: 9n, s: 9n, z: 1n, a: 9n };
  assert.deepEqual([v('conv_unsigned(u, 6)', 'unsigned', 6, x), v('conv_signed(u, 6)', 'signed', 6, x), v('conv_unsigned(s, 6)', 'unsigned', 6, x), v('conv_signed(s, 6)', 'signed', 6, x),
    v('conv_std_logic_vector(u, 6)', 'std_logic_vector', 6, x), v('conv_std_logic_vector(s, 6)', 'std_logic_vector', 6, x), v('ext(a, 6)', 'std_logic_vector', 6, x), v('sxt(a, 6)', 'std_logic_vector', 6, x),
    v('conv_unsigned(u, 3)', 'unsigned', 3, x), v('conv_signed(z, 3)', 'signed', 3, x), v('conv_unsigned(5, 6)', 'unsigned', 6, x), v('conv_signed(-3, 6)', 'signed', 6, x)],
  ['001001', '001001', '111001', '111001', '001001', '111001', '001001', '111001', '001', '001', '000101', '111101']);
});

const INC = `  function f (x : integer) return integer is begin return x + 1; end function;
  function f (x : std_logic_vector(3 downto 0)) return integer is begin return 7; end function;\n`;
test('functions of one name: each its own Verilog name, each call the one it is of', () => {
  const text = good(unit(['numeric_std'], 'a : in std_logic_vector(3 downto 0); y : out unsigned(7 downto 0)', '  y <= to_unsigned(f(3) * 16 + f(a), 8);', INC));
  assert.deepEqual([...text.matchAll(/^ *function integer (\w+)\(/gm)].map(m => m[1]), ['f', 'f_2']);
  assert.equal(value(text, { a: 0n }), '01000111');
  // by the result alone; a name already there is not taken
  const two = `  signal f_2 : std_logic;\n  function f (x : std_logic) return std_logic is begin return not x; end function;\n  function f (x : std_logic) return integer is begin return 5; end function;\n`;
  const t2 = good(unit(['numeric_std'], 'a : in std_logic; y : out std_logic', "  f_2 <= f(a);\n  y <= f_2 when f(a) = 5 else 'X';", two));
  assert.deepEqual([...t2.matchAll(/^ *function .*?(\w+)\(input/gm)].map(m => m[1]), ['f', 'f_3']);
  assert.equal(value(t2, { a: 0n }), '1');
  // a lone function keeps its name
  assert.match(good(unit([], 'a : in std_logic; y : out std_logic', '  y <= g(a);', '  function g (x : std_logic) return std_logic is begin return not x; end function;\n')), /function g\(input x\);[\s\S]*assign y = g\(a\);/);
});

test('functions of one name in a package of another file', () => {
  const pkg = `library ieee;\nuse ieee.std_logic_1164.all;\npackage p is\n  function f (x : integer) return integer;\n  function f (x : std_logic_vector(3 downto 0)) return integer;\nend package;\npackage body p is\n${INC}end package body;\n`;
  const text = good(unit(['numeric_std'], 'a : in std_logic_vector(3 downto 0); y : out unsigned(7 downto 0)', '  y <= to_unsigned(f(3) * 16 + f(a), 8);').replace('entity t', 'use work.p.all;\nentity t'), [{ path: 'p.vhd', text: pkg }]);
  assert.equal(value(text, { a: 0n }), '01000111');
});

test('refused, with the reason: a call or an operation whose types are not known, an operator the design declares', () => {
  // (f of a name not declared: which f is not known)
  assert.deepEqual(message(unit(['numeric_std'], 'y : out integer', '  y <= f(nothere);', INC)), ["9: a call of 'f' (more than one function of that name, and which one this is of is not known) cannot be translated to Verilog"]);
  const own = '  function "+" (l, r : std_logic_vector) return std_logic_vector is begin return l xor r; end function;\n';
  assert.match(message(unit([], `${SLV}y : out std_logic_vector(3 downto 0)`, '  y <= a + b;', own)).join(), /^\d+: (the operator '\+' \(declared in the design\)|the function '"?\+"?' \(.*) cannot be translated to Verilog$/);
  // (std_logic_signed's xnor-like operators need no sign; its + of a design of another standard does)
  assert.deepEqual(message(unit(['std_logic_arith'], `${SLV}y : out std_logic_vector(3 downto 0)`, '  y <= a + b;')), ["7: an operation whose types are not known ('+'), its sign its package's, cannot be translated to Verilog"]);
  // with no such package it is written as before
  assert.match(good(unit([], `${SLV}y : out std_logic_vector(3 downto 0)`, '  y <= a + b;')), /assign y = a \+ b;/);
});

test('an unsigned sum of a generic\'s width beside an integer generic: written (#9992), its integer a natural', () => {
  const text = good(unit(['numeric_std'], 'u : in unsigned(W-1 downto 0); y : out unsigned(W downto 0)', '  y <= resize(u, W + 1) + K;', '', 'W : integer := 4; K : integer := 3'));
  assert.equal(value(text, { u: 15n }), '10010');
});

test('the walk: every operator and call of a unit, by the parameter each operand is given to', () => {
  const text = unit(['std_logic_arith'], `${US}y : out std_logic_vector(4 downto 0); q : out std_logic`, "  y <= (u + s) + (u + s);\n  q <= '1' when conv_integer(u) = 3 else '0';", INC);
  const { units } = parse(text, 't.vhd'), typed = [{ unit: units[0], file: 't.vhd' }], types = vhdlTypes([{ path: 't.vhd', text }]);
  const chosen = chosenOf(typed, types);
  const said = [...chosen].map(([e, c]) => `${e.o || e.name}: ${c.overload.params.map(p => p.name).join(', ')} -> ${c.base.name}`).sort();
  assert.deepEqual(said, ['+: integer, integer -> integer', '+: signed, signed -> std_logic_vector', '+: unsigned, signed -> signed', '+: unsigned, signed -> signed', '==: integer, integer -> boolean', 'conv_integer: unsigned -> integer']);
  const f = functionsOf(typed, chosen, types);
  assert.deepEqual([f.several('f'), f.several('g'), f.call({ op: 'apply', name: 'f', args: [] })], [true, false, null]);
});
