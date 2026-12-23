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
/** The outputs that differ from their value: got(k, { c, a }) is output k's for the inputs. */
const wrong = (rows) => OUTS.flatMap((o, k) => INPUTS.map((v, j) => [rows[j][k], o.value(v.c, v.a), v]).filter(([got, want]) => got !== want).slice(0, 1)
  .map(([got, want, v]) => `${o.text}: ${got}, not ${want}, for c = ${v.c.toString(2).padStart(5, '0')}, a = ${v.a}`));

test('#9952 the simulator: a literal, a slice and a concatenation beside a signed', () => {
  const d = designOf(SOURCE, 't');
  assert.deepEqual(d.diags.map((x) => x.message), []);
  const s = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  const rows = INPUTS.map(({ c, a }, j) => {
    s.force(port.get('c'), V.fromInt(BigInt(c), 5, true)); s.force(port.get('u'), V.fromInt(BigInt(c), 5, false)); s.force(port.get('a'), V.fromInt(BigInt(a), 1, false));
    s.run((j + 1) * 1000);
    return OUTS.map((_, k) => Number(`0b${V.toBin(port.get(`y${k}`).val)}`));
  });
  assert.deepEqual(wrong(rows), []);
});

test('#9952 the synthesis Verilog, on the compiled engine', async () => {
  const s = await compiledOf(SOURCE, 't');
  const rows = INPUTS.map(({ c, a }) => { s.set('c', c); s.set('u', c); s.set('a', a); s.cycle(1); return OUTS.map((_, k) => Number(s.get(`y${k}`))); });
  assert.deepEqual(wrong(rows), []);
});

test('#9952 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-signed-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${INPUTS.map(({ c, a }) => `  s.c = ${c}; s.u = ${c}; s.a = ${a}; t_eval(&s);\n${OUTS.map((_, k) => `  printf("%u ", (unsigned)s.y${k});`).join('\n')}\n  printf("\\n");`).join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number));
    assert.deepEqual(wrong(rows), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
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
