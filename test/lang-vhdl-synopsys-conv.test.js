// std_logic_arith's conversions (#10049), by the text of Synopsys's package: conv_unsigned, conv_signed and
// conv_std_logic_vector extend an UNSIGNED and a STD_ULOGIC with zeros and a SIGNED with its sign, whichever the function,
// and take the low bits for a shorter size; conv_integer reads them so; ext extends a std_logic_vector with zeros and sxt
// with its left bit, their result a std_logic_vector. Each for every input against its value worked out here from the
// bits, on the simulator, on the compiled engine (which reads Silinx's synthesis Verilog, as the emulated board does) and
// in View C Model's C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { Simulator } from '../core/simulator.js';
import { hdlToC } from '../core/hdl-c.js';
import * as V from '../core/values.js';

const low = (v, w) => v & ((1 << w) - 1);
const signOf = (v, w) => (low(v, w) >> (w - 1) ? low(v, w) - (1 << w) : low(v, w));   // two's complement
// the arguments: a unsigned, b signed, e std_logic_vector, all three of the same 4 bits, and z a std_logic; their values
const ARGS = { a: (x) => x, b: (x) => signOf(x, 4), z: (x, z) => z };
const SIZES = [6, 5, 4, 3, 1];   // longer, equal, shorter
const slv = (f) => `std_logic_vector(${f})`;
// each output: its text, its width, its value by the package
const vector = (text, w, value) => ({ text, w, value: (x, z) => low(value(x, z), w) });
const flag = (text, value) => ({ text, w: 1, cond: true, value: (x, z) => Number(value(x, z)) });
const CONV = [
  ...SIZES.flatMap((w) => Object.entries(ARGS).flatMap(([n, f]) => [
    vector(slv(`conv_unsigned(${n}, ${w})`), w, f), vector(slv(`conv_signed(${n}, ${w})`), w, f), vector(`conv_std_logic_vector(${n}, ${w})`, w, f)])),
  ...SIZES.flatMap((w) => [vector(`ext(e, ${w})`, w, (x) => x), vector(`sxt(e, ${w})`, w, (x) => signOf(x, 4))]),
  // of an expression and of an integer
  vector(slv("conv_unsigned(unsigned'(a + a), 6)"), 6, (x) => low(2 * x, 4)), vector(slv("conv_signed(signed'(b + b), 6)"), 6, (x) => signOf(2 * x, 4)),
  vector(slv('conv_unsigned(5, 6)'), 6, () => 5), vector(slv('conv_signed(-5, 6)'), 6, () => -5), vector('conv_std_logic_vector(-5, 6)', 6, () => -5),
  vector(slv('conv_unsigned(conv_integer(a), 6)'), 6, (x) => x), vector(slv('conv_signed(conv_integer(b), 6)'), 6, (x) => signOf(x, 4)),
  // the result's own type: what it is compared and extended as
  flag('conv_unsigned(b, 6) > 31', (x) => signOf(x, 4) < 0), flag('conv_signed(b, 6) < 0', (x) => signOf(x, 4) < 0), flag('conv_signed(a, 6) < 0', () => false),
  flag('conv_signed(a, 4) < 0', (x) => signOf(x, 4) < 0), flag('conv_unsigned(b, 4) > 7', (x) => signOf(x, 4) < 0),
  flag('conv_integer(a) = 9', (x) => x === 9), flag('conv_integer(b) = -7', (x) => x === 9), flag('conv_integer(z) = 1', (x, z) => z === 1),
];
// sxt's and ext's results are std_logic_vectors: = is bit by bit, and < with std_logic_signed by their sign
const EQUAL = [
  flag('g = sxt(e, 6)', () => true), flag('sxt(e, 6) = g', () => true), flag('h = ext(e, 6)', () => true), flag('g = ext(e, 6)', (x) => x < 8),
  flag('sxt(e, 6) = "111001"', (x) => x === 9),
];
const SIGNED = [
  flag('sxt(e, 6) < 0', (x) => signOf(x, 4) < 0), flag('sxt(e, 6) = g', () => true), flag('ext(e, 6) < 0', () => false), flag('ext(e, 4) < 0', (x) => signOf(x, 4) < 0),
  flag('conv_std_logic_vector(a, 4) < 0', (x) => signOf(x, 4) < 0), flag('conv_std_logic_vector(b, 6) < 0', (x) => signOf(x, 4) < 0),
  vector('sxt(e, 6) + g', 6, (x) => 2 * signOf(x, 4)), vector('conv_std_logic_vector(b, 6) + e', 6, (x) => 2 * signOf(x, 4)),
];
const UNSIGNED = [
  flag('sxt(e, 6) > 31', (x) => signOf(x, 4) < 0), flag('ext(e, 6) > 7', (x) => x > 7), flag('conv_std_logic_vector(b, 6) > 31', (x) => signOf(x, 4) < 0),
];
const source = (outs, use = '') => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.std_logic_arith.all;
${use}
entity t is port (a : in unsigned(3 downto 0); b : in signed(3 downto 0); e : in std_logic_vector(3 downto 0); z : in std_logic${outs.map((o, k) => `;\n  y${k} : out ${o.cond ? 'std_logic' : `std_logic_vector(${o.w - 1} downto 0)`}`).join('')}); end t;
architecture rtl of t is
  signal g, h : std_logic_vector(5 downto 0);
begin
  g <= e(3) & e(3) & e; h <= "00" & e;
${outs.map((o, k) => (o.cond ? `  y${k} <= '1' when ${o.text} else '0';` : `  y${k} <= ${o.text};`)).join('\n')}
end rtl;
` }];
const DESIGNS = [['std_logic_arith', [...CONV, ...EQUAL], ''], ['with std_logic_signed', [...CONV, ...SIGNED], 'use ieee.std_logic_signed.all;'],
  ['with std_logic_unsigned', [...CONV, ...UNSIGNED], 'use ieee.std_logic_unsigned.all;']];
const INPUTS = Array.from({ length: 32 }, (_, k) => ({ x: k & 15, z: k >> 4 }));
/** The outputs that differ from their value, the first input of each. */
const wrong = (outs, rows) => outs.flatMap((o, k) => INPUTS.map((v, j) => [rows[j][k], o.value(v.x, v.z), v]).filter(([got, want]) => got !== want).slice(0, 1)
  .map(([got, want, v]) => `${o.text}: ${got.toString(2).padStart(o.w, '0')}, not ${want.toString(2).padStart(o.w, '0')}, for ${v.x.toString(2).padStart(4, '0')}, z = ${v.z}`));

for (const [name, outs, use] of DESIGNS) {
  test(`#10049 the simulator, ${name}: no warning, each conversion's value`, () => {
    const d = designOf(source(outs, use), 't');
    assert.deepEqual(d.diags.map((m) => m.message), []);
    const s = new Simulator(d, {}), port = new Map(d.top.ports.map((p) => [p.name, p.sig]));
    const rows = INPUTS.map(({ x, z }, j) => {
      for (const n of ['a', 'b', 'e']) s.force(port.get(n), V.fromInt(BigInt(x), 4, n === 'b'));
      s.force(port.get('z'), V.fromInt(BigInt(z), 1, false));
      s.run((j + 1) * 1000);
      return outs.map((_, k) => Number(`0b${V.toBin(port.get(`y${k}`).val)}`));
    });
    assert.deepEqual(wrong(outs, rows), []);
    assert.deepEqual(s.log.map((l) => l.text), []);
  });

  test(`#10049 the synthesis Verilog on the compiled engine, ${name}`, async () => {
    const s = await compiledOf(source(outs, use), 't');
    const rows = INPUTS.map(({ x, z }) => { for (const n of ['a', 'b', 'e']) s.set(n, x); s.set('z', z); s.cycle(1); return outs.map((_, k) => Number(s.get(`y${k}`))); });
    assert.deepEqual(wrong(outs, rows), []);
  });

  test(`#10049 View C Model, ${name}`, { skip: noCC }, () => {
    const m = hdlToC(designOf(source(outs, use), 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-conv-'));
    try {
      const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
      fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${INPUTS.map(({ x, z }) => `  s.a = ${x}; s.b = ${x}; s.e = ${x}; s.z = ${z}; t_eval(&s);\n${outs.map((o, k) => `  printf("%u ", (unsigned)(s.y${k} & ${(1 << o.w) - 1}));`).join('\n')}\n  printf("\\n");`).join('\n')}\n  return 0;\n}\n`);
      execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
      const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number));
      assert.deepEqual(wrong(outs, rows), []);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
}
