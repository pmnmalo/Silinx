// VHDL slices whose bounds are not constants, assigned and read (#10628, #10632, #10633): a target whose length is known at run
// time only (x(k downto 0) <= …) keeps the bits past it, and an ascending vector's slice (z(k to k + 3)) is at its own
// place. Each statement for every input against its value worked out here, on the simulator, on the compiled engine (which
// reads Silinx's synthesis Verilog), in View C Model's C, and on Yosys's netlist.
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
import { toVerilog } from '../core/synth-verilog.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import * as V from '../core/values.js';

const ones = (n) => (n > 0 ? (1 << n) - 1 : 0);
// n bits of the vector o from its bit lo on, now v
const put = (o, n, lo, v) => (o & ~(ones(n) << lo)) | ((v & ones(n)) << lo);
// x (7 downto 0) and z (0 to 7) are the variables, c before the statement; k = 0 to 3; d the input; the value of x, or z
const X = [
  ['x(k downto 0) := d(k downto 0);', (c, d, k) => put(c, k + 1, 0, d)],
  ['x(k downto 0) := not d(k downto 0);', (c, d, k) => put(c, k + 1, 0, ~d)],
  ["x(k downto 0) := (others => '1');", (c, d, k) => put(c, k + 1, 0, 255)],
  ['x(k + 2 downto 2) := d(k downto 0);', (c, d, k) => put(c, k + 1, 2, d)],
  ['x(4 downto 4 - k) := d(k downto 0);', (c, d, k) => put(c, k + 1, 4 - k, d)],
  ['x(k downto 1) := d(k downto 1);', (c, d, k) => put(c, k, 1, d >> 1)],   // (null for k = 0)
  ['x(k downto 0) := x(k + 1 downto 1);', (c, d, k) => put(c, k + 1, 0, c >> 1)],   // (it reads what it writes)
  ['x(k + 3 downto k) := d(3 downto 0);', (c, d, k) => put(c, 4, k, d)],
  ['if k = 2 then x(k downto 0) := d(2 downto 0); end if;', (c, d, k) => (k === 2 ? put(c, 3, 0, d) : c)],
  ['for i in 0 to 1 loop x(4 * i + k downto 4 * i) := d(k downto 0); end loop;', (c, d, k) => put(put(c, k + 1, 0, d), k + 1, 4, d)],
  ['m(1)(k downto 0) := d(k downto 0); x := m(1);', (c, d, k) => put(c, k + 1, 0, d)],
  ['r.f(k downto 0) := d(k downto 0); x := r.f;', (c, d, k) => put(c, k + 1, 0, d)],
];
// the values made of slices of the same length, S of d and T of c: each its own bits in the target, by VHDL's rules
const S = 'd(k downto 0)', T = 'c(k downto 0)', num = (v, k) => v & ones(k + 1);
const MADE = [
  [`${S} and ${T}`, (c, d) => d & c], [`${S} xor ${T}`, (c, d) => d ^ c], [`${S} or not ${T}`, (c, d) => d | ~c], [`same(${S})`, (c, d) => d], [`same(not ${S})`, (c, d) => ~d],
  [`std_logic_vector(unsigned(${S}) + 1)`, (c, d) => d + 1], [`std_logic_vector(unsigned(${S}) - 1)`, (c, d) => d - 1], [`std_logic_vector(unsigned(${S}) + unsigned(${T}))`, (c, d) => d + c],
  [`std_logic_vector(-signed(${S}))`, (c, d) => -d], [`std_logic_vector(shift_left(unsigned(${S}), 1))`, (c, d) => d << 1], [`std_logic_vector(shift_right(unsigned(${S}), 1))`, (c, d, k) => num(d, k) >> 1],
].map(([x, f]) => [`x(k downto 0) := ${x};`, (c, d, k) => put(c, k + 1, 0, f(c, d, k))]);
MADE.push([`x(k + 1 downto 0) := ${S} & c(7);`, (c, d, k) => put(c, k + 2, 0, (d << 1) | (c >> 7))], [`x(k + 1 downto 0) := '0' & ${S};`, (c, d, k) => put(c, k + 2, 0, num(d, k))],
  [`x(k + 2 downto 0) := ${S} & "01";`, (c, d, k) => put(c, k + 3, 0, (d << 2) | 1)],
  // (a slice after another part, #9963)
  [`x(k + 1 downto 0) := c(7) & ${S};`, (c, d, k) => put(c, k + 2, 0, ((c >> 7) << (k + 1)) | num(d, k))], [`x(2 * k + 1 downto 0) := ${S} & ${T};`, (c, d, k) => put(c, 2 * k + 2, 0, (d << (k + 1)) | num(c, k))]);
// slices whose length changes with a loop's variable (#10633): each turn's own
const turn = (s, r = '0 to 3') => `for i in ${r} loop if i = k then ${s} end if; end loop;`;
const LOOPS = [
  [turn('x(i downto 0) := d(i downto 0);'), (c, d, k) => put(c, k + 1, 0, d)],
  [turn("x(i downto 0) := (others => '1');"), (c, d, k) => put(c, k + 1, 0, 255)],
  [turn('x(i downto 0) := not d(i downto 0);', '3 downto 0'), (c, d, k) => put(c, k + 1, 0, ~d)],
  [turn('x(7 downto i) := d(7 downto i);'), (c, d, k) => put(c, 8 - k, k, d >> k)],   // (its first turn's the longest)
  [turn('x(i - 1 downto 0) := d(i - 1 downto 0);'), (c, d, k) => put(c, k, 0, d)],   // (null in its first turn)
  ['for i in 1 to 4 loop x(2 * i - 1 downto 0) := x(i - 1 downto 0) & d(i - 1 downto 0); end loop;', (c, d) => [1, 2, 3, 4].reduce((o, i) => put(o, 2 * i, 0, ((o & ones(i)) << i) | (d & ones(i))), c)],
  ['for i in 4 to 7 loop for j in 0 to 3 loop if i - 4 = k and j = 3 - k then x(i downto j) := d(i - j downto 0); end if; end loop; end loop;', (c, d, k) => put(c, 2 * k + 2, 3 - k, d)],
  [turn('x := std_logic_vector(resize(unsigned(d(i downto 0)), 8));'), (c, d, k) => num(d, k)],
  [turn('x := std_logic_vector(resize(signed(d(i downto 0)), 8));'), (c, d, k) => (num(d, k) << (31 - k)) >> (31 - k)],
  [turn('if d(i downto 0) = "101" then x := x"01"; else x := x"00"; end if;'), (c, d, k) => +(k === 2 && (d & 7) === 5)],
];
const Z = [
  [turn('z(0 to i) := d(i downto 0);'), (c, d, k) => put(c, k + 1, 7 - k, d)],
  ['z(0 to k) := d(k downto 0);', (c, d, k) => put(c, k + 1, 7 - k, d)],
  ["z(k to 7) := (others => '1');", (c, d, k) => put(c, 8 - k, 0, 255)],
  ['z(k to k + 3) := d(3 downto 0);', (c, d, k) => put(c, 4, 4 - k, d)],
  ['for i in 0 to 3 loop z(2 * i to 2 * i + 1) := d(2 * i + 1 downto 2 * i); end loop;', (c, d) => [0, 1, 2, 3].reduce((o, i) => put(o, 2, 6 - 2 * i, d >> (2 * i)), c)],
  // read
  ['z := "0000" & z(k to k + 3);', (c, d, k) => (c >> (4 - k)) & 15],
  ['z := std_logic_vector(resize(unsigned(z(0 to k)), 8));', (c, d, k) => c >> (7 - k)],
  ['z := std_logic_vector(resize(unsigned(z(k to 7)), 8));', (c, d, k) => c & ones(8 - k)],
];
const CASES = [...[...X, ...MADE, ...LOOPS].map(([s, f]) => ({ s, f, v: 'x' })), ...Z.map(([s, f]) => ({ s, f, v: 'z' }))];
const sourceOf = (cases) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is port (c, d : in std_logic_vector(7 downto 0); k : in integer range 0 to 3${cases.map((_, i) => `;\n  y${i} : out std_logic_vector(7 downto 0)`).join('')}); end t;
architecture a of t is
  type mt is array (0 to 1) of std_logic_vector(7 downto 0);
  type rt is record b : std_logic; f : std_logic_vector(7 downto 0); end record;
  function same(v : std_logic_vector) return std_logic_vector is begin return v; end same;
begin
${cases.map(({ s, v }, i) => `  process (c, d, k)
    variable x : std_logic_vector(7 downto 0); variable z : std_logic_vector(0 to 7);${s.startsWith('m(') ? ' variable m : mt;' : s.startsWith('r.') ? ' variable r : rt;' : ''}
  begin
    x := c; z := c; ${s.startsWith('m(') ? 'm(0) := c; m(1) := c;' : s.startsWith('r.') ? "r.b := '0'; r.f := c;" : ''}
    ${s}
    y${i} <= ${v};
  end process;`).join('\n')}
end a;
` }];
const SOURCE = sourceOf(CASES), C_CASES = CASES.filter(({ s }) => !/^(m\(|r\.)/.test(s));   // (View C Model takes no array or record of a process's own)
const INPUTS = Array.from({ length: 256 }, (_, j) => [(j * 37 + 5) & 255, (j * 91 + (j >> 3)) & 255, j & 3]), NAMES = ['c', 'd', 'k'];
const wrong = (rows, cases = CASES) => cases.flatMap(({ s, f }, i) => INPUTS.map((v, j) => [rows[j][i], f(...v) & 255, v]).filter(([got, want]) => got !== want).slice(0, 1)
  .map(([got, want, v]) => `${s} ${got}, not ${want}, for c, d, k = ${v.join(', ')}`));
// the outputs for every input on a simulator of the design d
const simulated = (d) => {
  const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  return INPUTS.map((v, j) => {
    NAMES.forEach((n, i) => { const { t } = ports.get(n); sim.force(ports.get(n), V.fromInt(BigInt(v[i]), t.w, !!t.s)); });
    sim.run((j + 1) * 1000);
    return CASES.map((_, i) => { return parseInt(V.toBin(ports.get(`y${i}`).val), 2); });
  });
};

test('#10628 #10632 the simulator: slices of bounds that are not constants, assigned and read; no warnings', () => {
  const lib = compile(SOURCE), d = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
  assert.deepEqual(wrong(simulated(d)), []);
});

test('#10628 #10632 the synthesis Verilog, on the compiled engine', async () => {
  const e = await compiledOf(SOURCE, 't');
  assert.deepEqual(wrong(INPUTS.map((v) => {
    NAMES.forEach((n, i) => e.set(n, v[i]));
    e.cycle(1);
    return CASES.map((_, i) => Number(e.get(`y${i}`)));
  })), []);
});

test('#10628 #10632 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(sourceOf(C_CASES), 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-slices-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    const calls = INPUTS.map((v) => `  ${NAMES.map((n, i) => `s.${n} = ${v[i]};`).join(' ')} t_eval(&s);\n${C_CASES.map((_, i) => `  printf("%u ", (unsigned)s.y${i});`).join('\n')}\n  printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    const rows = lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number));
    assert.deepEqual(wrong(rows, C_CASES), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#10628 a signal in a clocked process, and one in a combinational process on a condition: flip-flops for the one, no latch, no warnings', { timeout: 300000 }, async () => {
  const text = `library ieee;
use ieee.std_logic_1164.all;
entity s is port (clk, en : in std_logic; c : in std_logic_vector(7 downto 0); k : in integer range 0 to 3; q, y : out std_logic_vector(7 downto 0)); end s;
architecture a of s is signal r : std_logic_vector(7 downto 0) := x"00"; begin
  q <= r;
  process (clk) begin if rising_edge(clk) then if en = '1' then r(k downto 0) <= c(k downto 0); else r <= c; end if; end if; end process;
  process (c, k, en) begin y <= x"00"; if en = '1' then y(k downto 0) <= not c(k downto 0); end if; end process;
end a;
`;
  const lib = compile([{ path: 's.vhd', lang: 'vhdl', text }]), d = elaborate(lib, 's');
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
  const e = await compiledOf([{ path: 's.vhd', lang: 'vhdl', text }], 's');
  let r = 0;
  for (const [j, [c, , k]] of INPUTS.entries()) {
    const en = (j >> 2) & 1;
    for (const [n, v] of [['c', c], ['k', k], ['en', en]]) e.set(n, v);
    e.cycle(1);
    r = en ? put(r, k + 1, 0, c) : c;
    assert.deepEqual([Number(e.get('q')), Number(e.get('y'))], [r & 255, en ? ~c & ones(k + 1) : 0], `c, k, en = ${c}, ${k}, ${en}`);
  }
  const { files, warnings } = await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual(warnings, []);
  const net = Object.values(files).map(String).join('\n');
  assert.equal((net.match(/\bFD\w*\b/g) ?? []).length > 0, true);
  assert.doesNotMatch(net, /\bLD(?:CE|PE|E|C|P|CPE|_1)?\b/);
});

test('#10628 such a slice among the targets of an aggregate: refused by the synthesis, with its line', () => {
  const text = `library ieee;
use ieee.std_logic_1164.all;
entity g is port (c : in std_logic_vector(8 downto 0); k : in integer range 0 to 3; q : out std_logic; y : out std_logic_vector(7 downto 0)); end g;
architecture a of g is begin
  process (c, k) begin
    y <= x"00";
    (q, y(k downto 0)) <= c(k + 1 downto 0);
  end process;
end a;
`;
  const d = elaborate(compile([{ path: 'g.vhd', lang: 'vhdl', text }], { vhdl2008: true }), 'g');
  assert.throws(() => toVerilog(d), /a slice whose length is known at run time only among the targets of an aggregate cannot be synthesized/);
});

test('no width warning where a length is known at run time only, in a function too (#10547); one where both are known', () => {
  const said = (body, stmt) => elaborate(compile([{ path: 'w.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
entity w is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 2; q : out std_logic_vector(2 downto 0)); end w;
architecture a of w is
  function f(v : std_logic_vector(4 downto 0); n : natural) return std_logic_vector is
    variable r : std_logic_vector(2 downto 0) := "000";
  begin
    ${body}
  end f;
begin
  process (c, k) begin
    q <= "000";
    ${stmt}
  end process;
end a;
` }]), 'w').diags.map((x) => x.message);
  const slice = 'return v(n downto 0);';
  for (const s of ['q(k downto 0) <= c(k downto 0);', 'q(k downto 0) <= not c(k downto 0);', 'q <= c(k downto 0);', 'q(k downto 0) <= c;']) assert.deepEqual(said(slice, s), [], s);
  for (const s of ['q <= f(c, k);', 'q <= not f(c, k);', 'q(k downto 0) <= f(c, k);']) assert.deepEqual(said(slice, s), [], s);
  for (const b of ['r := v(n downto 0); return r;', 'r := not v(n downto 0); return r;', 'r(n downto 0) := v(2 downto 0); return r;']) assert.deepEqual(said(b, 'q <= f(c, k);'), [], b);
  // (a constant argument: the length is known)
  assert.deepEqual(said(slice, 'q <= f(c, 1);'), ['width mismatch: target is 3 bits, value is 2 bits']);
});
