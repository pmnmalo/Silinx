// VHDL functions that take a slice whose bounds are their parameters (#10547): one that returns it (v(n downto 0)) gives
// its caller its length too, and one that assigns it, compares it or converts it reads its own bits. Each form for every
// input against its value worked out here, on the simulator, on the compiled engine (which reads Silinx's synthesis
// Verilog) and in View C Model's C.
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

const ones = (n) => (n > 0 ? (1 << n) - 1 : 0), low = (c, k) => c & ones(k + 1);
const signed = (x, n) => ((x >> (n - 1)) & 1 ? x - (1 << n) : x);
const VN = 'v : std_logic_vector; n : natural', SLV = 'std_logic_vector';
const fn = (body, { sig = VN, ret = SLV, decl = '' } = {}) => `function f(${sig}) return ${ret} is ${decl} begin ${body} end f;`;
const SLICE = fn('return v(n downto 0);'), R8 = 'variable r : std_logic_vector(7 downto 0) := x"00";';
const wide = (e) => `std_logic_vector(resize(unsigned(${e}), 8))`, bit = (e) => `"0000000" & b(${e})`;
// the function, the 8-bit value made of its result, and what it is; c is 5 bits, k = 0 to 3
const CASES = [
  // what the caller reads of the result
  [SLICE, wide('f(c, k)'), low],
  [SLICE, bit('f(c, k) = "011"'), (c, k) => +(k === 2 && low(c, k) === 3)],
  [SLICE, bit('f(c, k) = c(2 downto 0)'), (c, k) => +(k === 2)],
  [SLICE, bit('f(c, k) = c(k downto 0)'), () => 1],
  [SLICE, bit('f(c, k) = f(c, 1)'), (c, k) => +(k === 1)],
  [SLICE, wide("f(c, k) & '1'"), (c, k) => low(c, k) * 2 + 1],
  [SLICE, wide('not f(c, k)'), (c, k) => ~c & ones(k + 1)],
  [SLICE, 'std_logic_vector(resize(signed(f(c, k)), 8))', (c, k) => signed(low(c, k), k + 1)],
  [SLICE, wide('f(f(c, k), 0) & f(c, k)'), (c, k) => low(c, k) | ((c & 1) << (k + 1))],
  [SLICE, '"0000000" & f(c, k)(0)', (c) => c & 1],
  // a constant argument: the length is a constant
  [SLICE, '"00000" & f(c, 2)', (c) => c & 7],
  [SLICE, bit('f(c, 2) = "011"'), (c) => +((c & 7) === 3)],
  [SLICE, wide('f(f(c, 3), k)'), low],
  // what it returns
  [fn('return not v(n downto 0);'), wide('f(c, k)'), (c, k) => ~c & ones(k + 1)],
  [fn("return '1' & v(n downto 0);"), wide('f(c, k)'), (c, k) => low(c, k) | (1 << (k + 1))],
  [fn('return v(n - 1 downto 0);'), wide("'1' & f(c, k)"), (c, k) => (c & ones(k)) | (1 << k)],   // (null for k = 0)
  [fn('return v(n downto 0);', { sig: 'v : signed; n : natural', ret: 'signed' }), 'std_logic_vector(resize(f(signed(c), k), 8))', (c, k) => signed(low(c, k), k + 1)],
  [fn('return v(n downto 0) + 1;', { sig: 'v : unsigned; n : natural', ret: 'unsigned' }), 'std_logic_vector(resize(f(unsigned(c), k), 8))', (c, k) => low(c + 1, k)],
  [fn("if v(0) = '1' then return v(n downto 0); else return v(n + 1 downto 0); end if;"), bit('f(c, k) = "011"'), (c, k) => +(k === 2 && (c & 7) === 3)],
  [fn('if v(0) = \'1\' then return v(n downto 0); else return "10"; end if;'), wide('f(c, k)'), (c, k) => (c & 1 ? low(c, k) : 2)],
  [fn('m := n; return v(m downto 0);', { decl: 'variable m : natural;' }), wide('f(c, k)'), low],
  [fn('return v(w - 1 downto 0);', { decl: 'variable w : natural := 4;' }), '"0000" & f(c, k)', (c) => c & 15],
  [`function g(${VN}) return ${SLV} is begin return v(n downto 0); end g; ${fn('return g(v, n);')}`, wide('f(c, k)'), low],
  [`impure ${fn('return c(n downto 0);', { sig: 'n : natural' })}`, wide("f(k) & '1'"), (c, k) => low(c, k) * 2 + 1],
  // two parameters its bounds (#10716)
  [fn('return v(a downto b);', { sig: 'v : std_logic_vector; a, b : natural' }), wide('f(c, k + 1, k / 2)'), (c, k) => (c >> (k >> 1)) & ones(k + 2 - (k >> 1))],
  // what it does with one inside
  [fn('r(n downto 0) := v(n downto 0); return r;', { decl: R8 }), 'f(c, k)', low],
  [fn('r := x"FF"; r(n + 1 downto 1) := v(n downto 0); return r;', { decl: R8 }), 'f(c, k)', (c, k) => (255 & ~(ones(k + 1) << 1)) | (low(c, k) << 1)],
  [fn('return std_logic_vector(resize(unsigned(v(n downto 0)), 8));'), 'f(c, k)', low],
  [fn('return to_integer(unsigned(v(n downto 0)));', { ret: 'integer' }), 'std_logic_vector(to_unsigned(f(c, k), 8))', low],
  [fn('return v(n downto 0) = "011";', { ret: 'boolean' }), bit('f(c, k)'), (c, k) => +(k === 2 && low(c, k) === 3)],
  // a width that does not depend on them
  [fn('return v(n + 1 downto n);'), '"000000" & f(c, k)', (c, k) => (c >> k) & 3],
];
const sourceOf = (cases) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
${cases.map(([f, e], i) => `entity e${i} is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3; y : out std_logic_vector(7 downto 0)); end e${i};
architecture a of e${i} is
  function b(x : boolean) return std_logic is begin if x then return '1'; end if; return '0'; end b;
  ${f}
begin
  y <= ${e};
end a;
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;`).join('\n')}
entity t is port (c : in std_logic_vector(4 downto 0); k : in integer range 0 to 3${cases.map((_, i) => `; y${i} : out std_logic_vector(7 downto 0)`).join('')}); end t;
architecture a of t is begin
${cases.map((_, i) => `  u${i} : entity work.e${i} port map (c, k, y${i});`).join('\n')}
end a;
` }];
const SOURCE = sourceOf(CASES), NAMES = ['c', 'k'];
const INPUTS = Array.from({ length: 128 }, (_, j) => [j >> 2, j & 3]);
const wrong = (rows) => CASES.flatMap(([f, e, want], i) => INPUTS.map((v, j) => [rows[j][i], want(...v) & 255, v]).filter(([got, w]) => got !== w).slice(0, 1)
  .map(([got, w, v]) => `${f} ${e}: ${got}, not ${w}, for c, k = ${v.join(', ')}`));

test('#10547 the simulator: functions that take a slice of their parameters\' bounds; no warnings', () => {
  const lib = compile(SOURCE), d = elaborate(lib, 't');
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
  const sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((p) => [p.name, p.sig]));
  assert.deepEqual(wrong(INPUTS.map((v, j) => {
    NAMES.forEach((n, i) => sim.force(ports.get(n), V.fromInt(BigInt(v[i]), ports.get(n).t.w, !!ports.get(n).t.s)));
    sim.run((j + 1) * 1000);
    return CASES.map((_, i) => parseInt(V.toBin(ports.get(`y${i}`).val), 2));
  })), []);
});

test('#10547 the synthesis Verilog, on the compiled engine; Yosys\'s warnings: none', { timeout: 300000 }, async () => {
  const e = await compiledOf(SOURCE, 't');
  assert.deepEqual(wrong(INPUTS.map((v) => {
    NAMES.forEach((n, i) => e.set(n, v[i]));
    e.cycle(1);
    return CASES.map((_, i) => Number(e.get(`y${i}`)));
  })), []);
  const { warnings } = await synthesizeOpen(designOf(SOURCE, 't'), { family: 'spartan3e', run: yosysNode, effort: 'normal' });
  assert.deepEqual(warnings, []);
});

test('#10547 View C Model', { skip: noCC }, () => {
  const m = hdlToC(designOf(SOURCE, 't')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-function-slices-'));
  try {
    const file = path.join(dir, 'm.c'), exe = path.join(dir, process.platform === 'win32' ? 'm.exe' : 'm');
    const calls = INPUTS.map((v) => `  ${NAMES.map((n, i) => `s.${n} = ${v[i]};`).join(' ')} t_eval(&s);\n${CASES.map((_, i) => `  printf("%u ", (unsigned)s.y${i});`).join('\n')}\n  printf("\\n");`);
    fs.writeFileSync(file, `${m.text}\n#include <stdio.h>\nint main(void) {\n  t_t s; t_init(&s);\n${calls.join('\n')}\n  return 0;\n}\n`);
    execFileSync(CC, ['-std=c99', '-w', '-O0', '-o', exe, file]);
    assert.deepEqual(wrong(lf(execFileSync(exe, { encoding: 'utf8' })).trim().split('\n').map((l) => l.trim().split(' ').map(Number))), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#10547 a function\'s message is given once, though its result\'s length is worked out apart; a constant of its result has its length', () => {
  const lib = compile([{ path: 'm.vhd', lang: 'vhdl', text: `library ieee;
use ieee.std_logic_1164.all;
entity m is end m;
architecture a of m is
  function f(v : std_logic_vector; n : natural) return std_logic_vector is
  begin
    report "taken";
    return v(n downto 0);
  end f;
  function g(v : std_logic_vector; n : natural) return std_logic_vector is begin return v(n downto 0); end g;
  constant C : std_logic_vector(4 downto 0) := "10110";
  constant K : std_logic_vector := g(C, 2);
  signal n : natural := 1;
begin
  process begin
    wait for 1 ns;
    if f(C, n) = "10" then report "equal"; end if;
    report integer'image(K'length);
    wait;
  end process;
end a;
` }]), d = elaborate(lib, 'm');
  assert.deepEqual([...lib.errors, ...d.diags].map((x) => x.message), []);
  const said = [], sim = new Simulator(d, { onLog: (x) => said.push(x.text ?? x.message ?? x) });
  sim.run(5000000);
  assert.deepEqual(said.map((x) => String(x).replace(/^.*?(taken|equal|\d+)$/, '$1')), ['taken', 'equal', '3']);
});
