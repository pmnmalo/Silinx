// The sign of VHDL's vectors in an expression (#9952), by numeric_std: a string literal beside a signed is a signed
// (c(3 downto 0) = "1000", c + "111"), a slice of a signed is one whatever its bounds, and so is a concatenation with a
// signed among its parts. Each expression for every input against its value worked out here from the bits, on the
// simulator, on the compiled engine (which reads Silinx's synthesis Verilog) and in View C Model's C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { example } from './examples-lib.mjs';
import { Simulator } from '../core/simulator.js';
import { compile, elaborate } from '../core/compile.js';
import { hdlToC } from '../core/hdl-c.js';
import * as V from '../core/values.js';

// the value of the low w bits of v, as an unsigned and as a signed (two's complement)
const U = (v, w) => v & ((1 << w) - 1), S = (v, w) => (U(v, w) >> (w - 1) ? U(v, w) - (1 << w) : U(v, w));
const OPS = [['=', (a, b) => a === b], ['/=', (a, b) => a !== b], ['<', (a, b) => a < b], ['<=', (a, b) => a <= b], ['>', (a, b) => a > b], ['>=', (a, b) => a >= b]];
// two operands and their values: c a signed and u an unsigned of the same 5 bits, a a bit
const PAIRS = [
  ['c(3 downto 0)', (c) => S(c, 4), '"1000"', () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), '"0111"', () => 7],
  ['"1000"', () => -8, 'c(3 downto 0)', (c) => S(c, 4)],
  ['c(3 downto 0)', (c) => S(c, 4), 'x"8"', () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), '"11000"', () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), 'K', () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), "signed'(\"1000\")", () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), '"10" & "00"', () => -8],
  ['c(3 downto 0)', (c) => S(c, 4), 'a & "000"', (c, a) => (a ? -8 : 0)],
  ['c', (c) => S(c, 5), '"11000"', () => -8],
  ['c(4 downto 1)(3 downto 2)', (c) => S(c >> 2, 2), '"10"', () => -2],
  ['r.f(3 downto 0)', (c) => S(c, 4), '"1000"', () => -8],
  ['m(1)(3 downto 0)', (c) => S(c, 4), '"1000"', () => -8],
  ['c(3 + i downto i)', (c, a) => S(c >> a, 4), '"1000"', () => -8],
  ['c(3 + i downto i)', (c, a) => S(c >> a, 4), '-8', () => -8],
  ['(c & a)', (c, a) => S((c << 1) | a, 6), '-8', () => -8],
  ['(a & c)', (c, a) => S((a << 5) | c, 6), '"111000"', () => -8],
  ['(c(3 downto 0) and "1100")', (c) => S(c & 12, 4), '"1000"', () => -8],
  ['(-c(3 downto 0))', (c) => S(-S(c, 4), 4), '"1000"', () => -8],
  // unsigned beside them
  ['u', (c) => U(c, 5), '"11000"', () => 24],
  ['u(3 downto 0)', (c) => U(c, 4), '"1000"', () => 8],
  ['"1000"', () => 8, 'u(3 downto 0)', (c) => U(c, 4)],
  ['u(3 + i downto i)', (c, a) => U(c >> a, 4), '"1000"', () => 8],
  ['(u & a)', (c, a) => U((c << 1) | a, 6), '"111000"', () => 56],
];
// a vector's value, 8 bits wide
const VALUES = [
  ['resize(c + "11111", 8)', (c) => S(S(c, 5) - 1, 5)],
  ['resize("111" + c, 8)', (c) => S(S(c, 5) - 1, 5)],
  ['resize(c - "111", 8)', (c) => S(S(c, 5) + 1, 5)],
  ['c * "111"', (c) => -S(c, 5)],
  ['resize(c / "11110", 8)', (c) => S(Math.trunc(S(c, 5) / -2), 5)],
  ['resize(c rem "11101", 8)', (c) => S(c, 5) % 3],
  ['resize(c and "11100", 8)', (c) => S(c & 28, 5)],
  ['resize(c(1 downto 0) & "00", 8)', (c) => S((c & 3) << 2, 4)],
  ['resize(c(3 + i downto i), 8)', (c, a) => S(c >> a, 4)],
  ['shift_right(resize(a & c(3 downto 0), 8), 1)', (c, a) => S((a << 4) | U(c, 4), 5) >> 1],
  ['to_signed(to_integer(c(1 downto 0) & "00"), 8)', (c) => S((c & 3) << 2, 4)],
  ['signed(resize(u + "111", 8))', (c) => U(U(c, 5) + 7, 5)],
];
const OUTS = [
  ...PAIRS.flatMap(([x, f, y, g]) => OPS.map(([o, h]) => ({ text: `${x} ${o} ${y}`, w: 1, value: (c, a) => Number(h(f(c, a), g(c, a))) }))),
  ...VALUES.map(([text, f]) => ({ text, w: 8, value: (c, a) => U(f(c, a), 8) })),
];
const SOURCE = [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is port (c : in signed(4 downto 0); u : in unsigned(4 downto 0); a : in std_logic${OUTS.map((o, k) => `;\n  y${k} : out ${o.w === 1 ? 'std_logic' : 'signed(7 downto 0)'}`).join('')}); end t;
architecture rtl of t is
  type rec is record f : signed(4 downto 0); end record;
  type arr is array (0 to 1) of signed(4 downto 0);
  signal r : rec;
  signal m : arr;
  signal i : integer range 0 to 1;
  constant K : signed(3 downto 0) := "1000";
begin
  r.f <= c; m(0) <= "00000"; m(1) <= c;
  i <= 1 when a = '1' else 0;
${OUTS.map((o, k) => (o.w === 1 ? `  y${k} <= '1' when ${o.text} else '0';` : `  y${k} <= ${o.text};`)).join('\n')}
end rtl;
` }];
const INPUTS = Array.from({ length: 64 }, (_, k) => ({ c: k & 31, a: k >> 5 }));
/** The outputs that differ from their value: rows[j][k] is output k's for the inputs j. */
const wrong = (rows, outs) => outs.flatMap((o, k) => INPUTS.map((v, j) => [rows[j][k], o.value(v.c, v.a), v]).filter(([got, want]) => got !== want).slice(0, 1)
  .map(([got, want, v]) => `${o.text}: ${got}, not ${want}, for c = ${v.c.toString(2).padStart(5, '0')}, a = ${v.a}`));

/** The tests of a design t's outputs (outs: { text, w, value }) on the three engines. */
function engineTests(what, source, outs) {
  test(`${what}: the simulator`, () => {
    const d = designOf(source, 't');
    assert.deepEqual(d.diags.map((x) => x.message), []);
    const s = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name, p.sig]));
    const rows = INPUTS.map(({ c, a }, j) => {
      s.force(port.get('c'), V.fromInt(BigInt(c), 5, !!port.get('c').t.s)); s.force(port.get('u'), V.fromInt(BigInt(c), 5, false)); s.force(port.get('a'), V.fromInt(BigInt(a), 1, false));
      s.run((j + 1) * 1000);
      return outs.map((_, k) => Number(`0b${V.toBin(port.get(`y${k}`).val)}`));
    });
    assert.deepEqual(wrong(rows, outs), []);
  });

  test(`${what}: the synthesis Verilog, on the compiled engine`, async () => {
    const s = await compiledOf(source, 't');
    const rows = INPUTS.map(({ c, a }) => { s.set('c', c); s.set('u', c); s.set('a', a); s.cycle(1); return outs.map((_, k) => Number(s.get(`y${k}`))); });
    assert.deepEqual(wrong(rows, outs), []);
  });

  test(`${what}: View C Model`, { skip: noCC }, () => {
    const m = hdlToC(designOf(source, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-signed-'));
    try {
      const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
      fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${INPUTS.map(({ c, a }) => `  s.c = ${c}; s.u = ${c}; s.a = ${a}; t_eval(&s);\n${outs.map((_, k) => `  printf("%u ", (unsigned)s.y${k});`).join('\n')}\n  printf("\\n");`).join('\n')}\n  return 0;\n}\n`);
      execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
      const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number));
      assert.deepEqual(wrong(rows, outs), []);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}

engineTests('#9952 a literal, a slice and a concatenation beside a signed', SOURCE, OUTS);

// std_logic_signed's std_logic_vectors (#9955): whatever a vector is made of, its operators read a signed
const V6 = (c, a) => (c << 1) | a, B = 'conv_integer(\'0\' & a)';
const SLV = [
  ['(c & a) < 0', (c, a) => S(V6(c, a), 6) < 0],
  ['(c & a) = -8', (c, a) => S(V6(c, a), 6) === -8],
  ['(c & a) + 1 < 0', (c, a) => S(V6(c, a) + 1, 6) < 0],
  ['conv_integer(c & a) < 0', (c, a) => S(V6(c, a), 6) < 0],
  ['c > a & "000"', (c, a) => S(c, 5) > (a ? -8 : 0)],
  [`c(3 + ${B} downto ${B}) < 0`, (c, a) => S(c >> a, 4) < 0],
  ['(c and "11100") < 0', (c) => S(c & 28, 5) < 0],
  ['(not c) < 0', (c) => S(~c, 5) < 0],
  ['(not (c & a)) > 3', (c, a) => S(~V6(c, a), 6) > 3],
  ['(-c) < 0', (c) => S(-S(c, 5), 5) < 0],
  ['(abs c) = 5', (c) => Math.abs(S(c, 5)) === 5],
  ['c(3 downto 0) < 0', (c) => S(c, 4) < 0],
  ['c = "111"', (c) => S(c, 5) === -1],
  ['(c and u) < a & "00"', (c, a) => S(c, 5) < (a ? -4 : 0)],
  ['(c(4 downto 3) & u(2 downto 0)) < 5', (c) => S(c, 5) < 5],
  ['same(c) < 5', (c) => S(c, 5) < 5],
  ['same(c) < c(3 downto 0)', (c) => S(c, 5) < S(c, 4)],
  ['same(same(c)) + 1 < 0', (c) => S(S(c, 5) + 1, 5) < 0],
  ['(not same(c)) < 0', (c) => S(~c, 5) < 0],
  ['low(c) < 0', (c) => S(c, 4) < 0],
  ['fixed(c) < 0', (c) => S(c, 5) < 0],
  ['gate(1, c) < 0', (c) => S(c, 5) < 0],
].map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
// (functions returning a std_logic_vector: of their argument's length, of another, of their own subtype, of a natural)
const FUNCTIONS = `  function same(v : std_logic_vector) return std_logic_vector is begin return v; end same;
  function low(v : std_logic_vector(4 downto 0)) return std_logic_vector is begin return v(3 downto 0); end low;
  subtype five is std_logic_vector(4 downto 0);
  function fixed(v : std_logic_vector) return five is begin return v; end fixed;
  function gate(n : natural; v : std_logic_vector(4 downto 0)) return std_logic_vector is
    variable r : std_logic_vector(4 downto 0);
  begin
    r := v;
    if n = 0 then r := "00000"; end if;
    return r;
  end gate;`;
const slvDesign = (lib, outs, decls = FUNCTIONS) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.${lib}.all;
entity t is port (c, u : in std_logic_vector(4 downto 0); a : in std_logic${outs.map((o, k) => `;\n  y${k} : out std_logic`).join('')}); end t;
architecture rtl of t is
${decls}
begin
${outs.map((o, k) => `  y${k} <= '1' when ${o.text} else '0';`).join('\n')}
end rtl;
` }];
engineTests('#9955 std_logic_signed: a concatenation, a moving slice, not, and', slvDesign('std_logic_signed', SLV), SLV);

// numeric_std alone: std_logic_vectors of different lengths are never equal, made of others too; std_logic_unsigned's as they were
const PLAIN = [
  ['(c & a) = "1000"', () => false],
  ['(c and "11111") = "1000"', () => false],
  ['(c & a) = "001000"', (c, a) => V6(c, a) === 8],
  ['signed(c & a) < 0', (c) => c > 15],
  ['same(c) = "1000"', () => false],
  ['same(c) = "01000"', (c) => c === 8],
  ['same(std_logic_vector(signed(c))) = "001000"', () => false],
].map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
engineTests('#9955 std_logic_1164\'s equality', slvDesign('numeric_std', PLAIN), PLAIN);
const UNSIGNED = [['(c & a) > 40', (c, a) => V6(c, a) > 40], ['(not c) > "00111"', (c) => U(~c, 5) > 7], [`c(3 + ${B} downto ${B}) > 7`, (c, a) => U(c >> a, 4) > 7],
  ['same(c) > 7', (c) => c > 7], ['gate(1, c) > 7', (c) => c > 7], ['gate(1, c) > c(3 downto 0)', (c) => c > U(c, 4)]]
  .map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
engineTests('#9955 std_logic_unsigned', slvDesign('std_logic_unsigned', UNSIGNED), UNSIGNED);

// a vector made of a slice whose length is known at run time only (K = 1 or 2, the bits past the slice zeros: #9956):
// equal where the lengths and the bits are the same, not false for its type's width; different
// where the lengths and the values are, on both sides of = and /=, however deep the slice is
const movingCases = (K, signed) => {
  const s = `c(${K} downto 0)`, zeros = '(c(4 downto 3) = "00" and (a = \'1\' or c(2) = \'0\'))', fits = (c, a) => c < (a ? 8 : 4);
  const three = [[`('0' & ${s})`, 2], [`('0' & (not (not ${s})))`, 2], [`same('0' & ${s})`, 2], [`('0' & same(not (not ${s})))`, 2],
    [s, 3], [`(${s} and ${s})`, 3], [`same(${s})`, 3], [`same(not (not same(${s})))`, 3]];
  return three.flatMap(([x, n]) => {
    const at = n === 2 ? 0 : 1;   // (a: the K that gives x three bits)
    // (std_logic_signed: "111" = "11", both -1; a function's result has no length known, #10517)
    const minus1 = (c, a) => signed && n === 3 && !x.startsWith('same') && fits(c, a) && a === 1 && c === 7;
    const same3 = (c) => U(c, n) === 3, other = (c) => c >= 4;   // (the other K: four bits with the first a 1, or two)
    return [
      [`${zeros} and a = '${at}' and ${x} = "011"`, (c, a) => fits(c, a) && a === at && same3(c)],
      [`${zeros} and a = '${at}' and ${x} /= "011"`, (c, a) => fits(c, a) && a === at && !same3(c)],
      [`${zeros} and a = '1' and c(2) = '1' and ${x} = "11"`, minus1],
      [`${zeros} and a = '1' and c(2) = '1' and ${x} /= "11"`, (c, a) => fits(c, a) && a === 1 && other(c) && !minus1(c, a)],
      [`${zeros} and ${x} = ${x.replaceAll(s, `u(${K} downto 0)`)}`, (c, a) => fits(c, a)],
    ];
  }).map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
};
for (const [lib, K] of [['numeric_std', "to_integer(unsigned'('0' & a)) + 1"], ['std_logic_signed', "conv_integer('0' & a) + 1"], ['std_logic_unsigned', "conv_integer('0' & a) + 1"]]) {
  engineTests(`#9955 a vector made of a slice of a run-time length, ${lib}`, slvDesign(lib, movingCases(K, lib === 'std_logic_signed')), movingCases(K, lib === 'std_logic_signed'));
}

// slices whose length is known at run time only (#9956), k = 0 to 3 of a and u's high bit: equal to a vector of their own
// length alone (std_logic_1164), and without the bits past it in the synthesis; numeric_std's of two lengths by their values
const KN = 'to_integer(unsigned\'(a & u(4)))', kn = (c, a) => a * 2 + (c >> 4), low = (c, a, n = kn(c, a) + 1) => U(c, n);
const RUNTIME = [
  [`c(${KN} downto 0) = "011"`, (c, a) => kn(c, a) === 2 && U(c, 3) === 3],
  [`c(${KN} downto 0) /= "011"`, (c, a) => kn(c, a) !== 2 || U(c, 3) !== 3],
  [`"00" = c(${KN} downto 0)`, (c, a) => kn(c, a) === 1 && U(c, 2) === 0],
  [`c(${KN} downto 0) = c(2 downto 0)`, (c, a) => kn(c, a) === 2],
  [`c(${KN} downto 0) = c(4 downto 4 - ${KN})`, (c, a) => low(c, a) === c >> (4 - kn(c, a))],
  [`c(${KN} downto 1) = "0"`, (c, a) => kn(c, a) === 1 && !(c & 2)],
  [`std_logic_vector(unsigned(c(${KN} downto 0))) = u(${KN} downto 0)`, () => true],
  [`std_logic_vector(resize(unsigned(c(${KN} downto 0)), 5)) = u`, (c, a) => low(c, a) === c],
  [`unsigned(c(${KN} downto 0)) = "011"`, (c, a) => low(c, a) === 3],
  [`unsigned(c(${KN} downto 0)) > 4`, (c, a) => low(c, a) > 4],
].map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
engineTests('#9956 slices of a run-time length', slvDesign('numeric_std', RUNTIME), RUNTIME);

// what is made of such a slice (#9963) has the length VHDL gives it: std_logic_1164's = tells it, and a value's extension
const S9 = `c(${KN} downto 0)`, U9 = `unsigned(${S9})`, G9 = `signed(${S9})`, sg = (c, a) => S(c, kn(c, a) + 1), len = (c, a) => kn(c, a) + 1;
const bitsOf = (v, n) => U(v, n).toString(2).padStart(n, '0').slice(-n);
// an expression, and its value as a text of bits, its length its own
const MADE = [
  [`'0' & ${S9}`, (c, a) => `0${bitsOf(c, len(c, a))}`], [`a & ${S9}`, (c, a) => a + bitsOf(c, len(c, a))], [`${S9} & a`, (c, a) => bitsOf(c, len(c, a)) + a],
  [`${S9} & ${S9}`, (c, a) => bitsOf(c, len(c, a)).repeat(2)], [`a & ${S9} & "01"`, (c, a) => `${a}${bitsOf(c, len(c, a))}01`],
  [`not ${S9}`, (c, a) => bitsOf(~c, len(c, a))], [`'0' & (not ${S9})`, (c, a) => `0${bitsOf(~c, len(c, a))}`], [`${S9} xor (not u(${KN} downto 0))`, (c, a) => '1'.repeat(len(c, a))],
  [`std_logic_vector(${U9} + 1)`, (c, a) => bitsOf(c + 1, len(c, a))], [`std_logic_vector(${U9} - 1)`, (c, a) => bitsOf(c - 1, len(c, a))],
  [`std_logic_vector(${U9} + unsigned(u(1 downto 0)))`, (c, a) => bitsOf(low(c, a) + (c & 3), Math.max(2, len(c, a)))],
  [`std_logic_vector(${U9} * 2)`, (c, a) => bitsOf(low(c, a) * 2, 2 * len(c, a))], [`std_logic_vector(${U9} / 3)`, (c, a) => bitsOf(Math.floor(low(c, a) / 3), len(c, a))],
  [`std_logic_vector(-${G9})`, (c, a) => bitsOf(-c, len(c, a))], [`std_logic_vector(abs ${G9})`, (c, a) => bitsOf(Math.abs(sg(c, a)), len(c, a))],
  [`std_logic_vector(shift_left(${U9}, 1))`, (c, a) => bitsOf(c << 1, len(c, a))], [`std_logic_vector(shift_right(${G9}, 1))`, (c, a) => bitsOf(sg(c, a) >> 1, len(c, a))],
  [`std_logic_vector(${U9} srl 1)`, (c, a) => bitsOf(low(c, a) >> 1, len(c, a))],
];
const MADE_OUTS = [
  ...MADE.flatMap(([x, f]) => ['011', '1', '0000'].flatMap((lit) => [[`(${x}) = "${lit}"`, (c, a) => f(c, a) === lit], [`(${x}) /= "${lit}"`, (c, a) => f(c, a) !== lit]])),
  ...MADE.map(([x, f]) => [`(${x}) = u(3 downto 0)`, (c, a) => f(c, a) === bitsOf(c, 4)]),
  [`(${S9} and "11") = "10"`, (c, a) => (low(c, a) & 3) === 2],
  [`(unsigned(c) + ${U9}) = 6`, (c, a) => U(c + low(c, a), 5) === 6],
  [`(${U9} rem 3) = 1`, (c, a) => low(c, a) % 3 === 1],
  [`${G9} < 0`, (c, a) => sg(c, a) < 0], [`${G9} = "11"`, (c, a) => sg(c, a) === -1], [`to_integer(${G9}) = -2`, (c, a) => sg(c, a) === -2],
  [`resize(${G9}, 8) = -2`, (c, a) => sg(c, a) === -2], [`resize(-${G9}, 8) = 1`, (c, a) => S(-sg(c, a), len(c, a)) === 1],
].map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
engineTests('#9963 what is made of a slice of a run-time length', slvDesign('numeric_std', MADE_OUTS), MADE_OUTS);

// std_logic_signed's: such a slice, and what is made of it, signed by its own first bit
const KS = "conv_integer('0' & a) + 1", SS = `c(${KS} downto 0)`, ss = (c, a) => S(c, a + 2);
const SIGNED_OUTS = [[`${SS} < 0`, (c, a) => ss(c, a) < 0], [`(not ${SS}) < 0`, (c, a) => ss(~c, a) < 0], [`(a & ${SS}) < 0`, (c, a) => a === 1], [`conv_integer(${SS}) = -2`, (c, a) => ss(c, a) === -2],
  [`(${SS} + 1) = -1`, (c, a) => ss(c + 1, a) === -1]].map(([text, f]) => ({ text, w: 1, value: (c, a) => Number(f(c, a)) }));
engineTests('#9963 std_logic_signed: a slice of a run-time length', slvDesign('std_logic_signed', SIGNED_OUTS), SIGNED_OUTS);

test('#9963 refused, with its line: a rotation of a slice of a run-time length', () => {
  for (const [text, o] of [[`rotate_left(${U9}, 1) = 4`, 'rotate_left'], [`rotate_right(${U9}, 1) = 4`, 'rotate_right'], [`(${U9} rol 1) = 4`, 'rol']]) {
    const source = slvDesign('numeric_std', [{ text }]), line = source[0].text.split('\n').findIndex((l) => l.includes('y0 <=')) + 1;
    const lib = compile(source), d = elaborate(lib, 't');
    assert.deepEqual([...lib.errors, ...d.diags].map((x) => [x.severity, x.line, x.message]), [['error', line,
      `'${o}' of a slice whose length is known at run time only is not supported (give the slice bounds a constant apart)`]], text);
  }
});

test('#9952 micro80-fpga\'s light8080: DAA, whose high nibble is a slice of a signed compared with "1001"', () => {
  const d = designOf(example('micro80-fpga').design.filter((f) => /light8080/.test(f.path)), 'light8080');
  const s = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  const set = (n, v) => s.force(port.get(n), V.fromInt(BigInt(v), port.get(n).t.w, false));
  const get = (n) => Number(`0b${V.toBin(port.get(n).val).replace(/[^01]/g, '0')}`);
  const accs = [0x00, 0x09, 0x0a, 0x99, 0x9a, 0x9f, 0xa0, 0xff];
  // mvi a,x; adi 0 (the carries clear); daa; out 1
  const program = accs.flatMap((x) => [0x3e, x, 0xc6, 0x00, 0x27, 0xd3, 0x01]), got = [];
  for (const [n, v] of [['reset', 1], ['intr', 0], ['data_in', 0]]) set(n, v);
  for (let k = 0, read = 0; k < 2000 && got.length < accs.length; k++) {
    set('clk', 0); if (k === 6) set('reset', 0);
    s.run(k * 10000 + 4000);
    if (k > 8 && get('wr') && get('io')) got.push(get('data_out'));
    if (get('rd') && !get('io')) read = program[get('addr_out')] ?? 0;
    set('clk', 1); s.run(k * 10000 + 9000); set('data_in', read);
  }
  // the 8080's rule: 6 to a low digit past 9, then 6 to a high digit past 9
  const daa = (x) => { const low = (x & 15) > 9 ? x + 6 : x; return U((low >> 4) > 9 ? low + 0x60 : low, 8); };
  assert.deepEqual(got, accs.map(daa));
});
