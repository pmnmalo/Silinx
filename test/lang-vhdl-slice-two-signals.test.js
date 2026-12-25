// VHDL slices whose bounds are two signals, c(h downto l) and a(l to h) (#10716): read in concurrent assignments and in a
// process, and written; null ones too; refused as a port's actual. For every h and l against the values worked out here, on the
// simulator, on the compiled engine (which reads Silinx's synthesis Verilog), in View C Model's C, and with Yosys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { designOf, compiledOf } from './compiled-diff.js';
import { CC, lf, noCC } from './c-helpers.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { hdlToC } from '../core/hdl-c.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

const ones = (n) => (n > 0 ? (1 << n) - 1 : 0), len = (h, l) => Math.max(0, h - l + 1);
const down = (v, h, l) => (v >> l) & ones(len(h, l)), up = (v, h, l) => (v >> (7 - h)) & ones(len(h, l));   // v(h downto l); v(l to h), v(0) its bit 7
const put = (o, n, lo, v) => (o & ~(ones(n) << lo)) | ((v & ones(n)) << lo);
const sign = (v, n) => (n && (v >> (n - 1)) & 1 ? v - (1 << n) : v);
const wide = (x) => `std_logic_vector(resize(unsigned(${x}), 8))`;
// c and d are (7 downto 0), a and b (0 to 7) with the same bits; the output's value
const READ = [   // concurrent assignments
  [wide('c(h downto l)'), (c, d, h, l) => down(c, h, l)],
  [wide('a(l to h)'), (c, d, h, l) => up(c, h, l)],
  ['std_logic_vector(resize(signed(c(h downto l)), 8))', (c, d, h, l) => sign(down(c, h, l), len(h, l))],
  ['std_logic_vector(resize(s(h downto l), 8))', (c, d, h, l) => sign(down(c, h, l), len(h, l))],
  [wide("'1' & c(h downto l)"), (c, d, h, l) => down(c, h, l) | (1 << len(h, l))],
  [wide('not a(l to h)'), (c, d, h, l) => up(~c, h, l)],
  ['x"01" when c(h downto l) = "101" else x"00"', (c, d, h, l) => +(h - l === 2 && down(c, h, l) === 5)],
  ['x"01" when c(h downto l) = d(h downto l) else x"00"', (c, d, h, l) => +(down(c, h, l) === down(d, h, l))],
];
const WRITTEN = [   // statements of a process: x (7 downto 0) and z (0 to 7) variables that start as c, sx and sz signals
  ['x(h downto l) := d(h downto l); y <= x;', (c, d, h, l) => put(c, len(h, l), l, d >> l)],
  ["x(h downto l) := (others => '1'); y <= x;", (c, d, h, l) => put(c, len(h, l), l, 255)],
  ['z(l to h) := b(l to h); y <= z;', (c, d, h, l) => put(c, len(h, l), 7 - h, d >> (7 - h))],
  ['x(h downto l) := not c(h downto l); y <= x;', (c, d, h, l) => put(c, len(h, l), l, ~c >> l)],
  ['y <= c; y(h downto l) <= d(h downto l);', (c, d, h, l) => put(c, len(h, l), l, d >> l)],
  [`x := ${wide('c(h downto l)')}; y <= x;`, (c, d, h, l) => down(c, h, l)],
  [`z := ${wide('a(l to h)')}; y <= z;`, (c, d, h, l) => up(c, h, l)],
];
const CASES = [...READ, ...WRITTEN];
const SOURCE = [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is port (c, d : in std_logic_vector(7 downto 0); h, l : in integer range 0 to 7${CASES.map((_, i) => `;\n  y${i} : out std_logic_vector(7 downto 0)`).join('')}); end t;
architecture r of t is
  signal a, b : std_logic_vector(0 to 7);
  signal s : signed(7 downto 0);
begin
  a <= c; b <= d; s <= signed(c);
${READ.map(([x], i) => `  y${i} <= ${x};`).join('\n')}
${WRITTEN.map(([s], i) => `  process (a, b, c, d, h, l)
    variable x : std_logic_vector(7 downto 0); variable z : std_logic_vector(0 to 7);
  begin
    x := c; z := c; ${s.replace(/\by\b/g, `y${READ.length + i}`)}
  end process;`).join('\n')}
end r;
` }];
const NAMES = ['c', 'd', 'h', 'l'];
const INPUTS = Array.from({ length: 512 }, (_, j) => [(j * 37 + 181) & 255, j % 5 ? (j * 91 + (j >> 3)) & 255 : (j * 37 + 181) & 255, j & 7, (j >> 3) & 7]);
const wrong = (rows) => CASES.flatMap(([s, f], i) => INPUTS.map((v, j) => [rows[j][i], f(...v), v]).filter(([got, want]) => got !== (want & 255)).slice(0, 1)
  .map(([got, want, v]) => `${s} ${got}, not ${want & 255}, for c, d, h, l = ${v.join(', ')}`));

test('#10716 the simulator: slices whose bounds are two signals, read and written; no warnings', () => {
  const lib = compile(SOURCE, { vhdl2008: true }), d = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
  const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  assert.deepEqual(wrong(INPUTS.map((v, j) => {
    NAMES.forEach((n, i) => { const { t } = ports.get(n); sim.force(ports.get(n), V.fromInt(BigInt(v[i]), t.w, !!t.s)); });
    sim.run((j + 1) * 1000);
    return CASES.map((_, i) => parseInt(V.toBin(ports.get(`y${i}`).val), 2));
  })), []);
});

test('#10716 the synthesis Verilog, on the compiled engine; Yosys: no warnings, no latch', { timeout: 300000 }, async () => {
  const e = await compiledOf(SOURCE, 't');
  assert.deepEqual(wrong(INPUTS.map((v) => {
    NAMES.forEach((n, i) => e.set(n, v[i]));
    e.cycle(1);
    return CASES.map((_, i) => Number(e.get(`y${i}`)));
  })), []);
  const { files, warnings } = await synthesizeOpen(designOf(SOURCE, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual(warnings, []);
  assert.doesNotMatch(Object.values(files).map(String).join('\n'), /\bLD(?:CE|PE|E|C|P|CPE|_1)?\b/);
});

test('#10716 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-two-signals-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    const calls = INPUTS.map((v) => `  ${NAMES.map((n, i) => `s.${n} = ${v[i]};`).join(' ')} t_eval(&s);\n${CASES.map((_, i) => `  printf("%u ", (unsigned)s.y${i});`).join('\n')}\n  printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    assert.deepEqual(wrong(lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((x) => x.trim().split(' ').map(Number))), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#10716 as a port\'s actual, refused: it is no static signal name (#2565); through a signal, it is right', () => {
  const said = (decl, stmt, actual) => { const lib = compile([{ path: 'p.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
entity three is port (i : in std_logic_vector(2 downto 0); o : out std_logic_vector(2 downto 0)); end three;
architecture a of three is begin o <= i; end a;
library ieee;
use ieee.std_logic_1164.all;
entity p is port (c : in std_logic_vector(7 downto 0); a : in std_logic_vector(0 to 7); h, l : in integer range 0 to 7; y : out std_logic_vector(2 downto 0)); end p;
architecture r of p is ${decl} begin
  ${stmt}
  u : entity work.three port map (${actual}, y);
end r;
` }]); const d = elaborate(lib, 'p'); return [d, [...lib.errors, ...d.diags].map((x) => x.message)]; };
  for (const x of ['c(h downto l)', 'a(l to h)']) assert.deepEqual(said('', '', x)[1], ["port 'i' of 'u': the actual is indexed by a signal, not a static signal name"], x);
  for (const x of ['c(h downto l)', 'a(l to h)']) {
    const [d, messages] = said('signal s : std_logic_vector(2 downto 0);', `s <= ${x};`, 's');
    assert.deepEqual(messages, [], x);
    const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
    const set = (n, v) => sim.force(ports.get(n), V.fromInt(BigInt(v), ports.get(n).t.w, !!ports.get(n).t.s));
    for (let l = 0; l < 6; l++) {
      set('c', 0b10110110); set('a', 0b10110110); set('h', l + 2); set('l', l);
      sim.run((l + 1) * 1000);
      assert.equal(parseInt(V.toBin(ports.get('y').val), 2), (x[0] === 'c' ? down : up)(0b10110110, l + 2, l), `${x}, l = ${l}`);
    }
  }
});
