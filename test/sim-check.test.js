// The weekly check of Silinx's simulator against the others (#11114, scripts/sim-check*.mjs): that it finds a wrong value, a missing line, a
// refused design and an outdated entry of the list, and that its driving bench is the same in every form. The other simulators are not
// needed: small programs stand for them here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { against, compareLines, compareWaves, knownProblems, readVcd, vhdlLine } from '../scripts/sim-check-compare.mjs';
import { cppMain, driveCompiled, plan, verilogBench, vhdlBench } from '../scripts/sim-check-drive.mjs';
import { addDesign } from '../scripts/sim-check-corpus.mjs';
import { checkDesign, verdict } from '../scripts/sim-check.mjs';
import { compile, elaborate, simulate } from '../core/compile.js';
import { compileDesign } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const known = (...designs) => ({ differences: [{ id: 'one', kind: 'tool', what: 'a reason', designs }] });

test('#11114 lines: a wrong value, a missing one, an x compared or not', () => {
  assert.equal(compareLines('text', ['a', 'T0 01x'], ['a', 'T0 01x']), null);
  assert.deepEqual(compareLines('text', ['a', 'b'], ['a', 'c']), { what: 'text', at: 2, silinx: 'b', other: 'c' });
  assert.deepEqual(compareLines('text', ['a', 'b'], ['a']), { what: 'text', at: 2, silinx: 'b', other: '(no line)' });
  assert.deepEqual(compareLines('text', [], ['a']), { what: 'text', at: 1, silinx: '(no line)', other: 'a' });
  assert.deepEqual(compareLines('text', ['T0 01x'], ['T0 010']), { what: 'text', at: 1, silinx: 'T0 01x', other: 'T0 010' });
  assert.equal(compareLines('text', ['T0 01x'], ['T0 010'], { known: true }), null);
  assert.deepEqual(compareLines('text', ['T0 01x'], ['T0 110'], { known: true }), { what: 'text', at: 1, silinx: 'T0 01x', other: 'T0 110' });
  assert.ok(compareLines('text', ['fox'], ['fo1'], { known: true }), 'a word that is not of bits is compared whole');
});

const vcd = (...changes) => `$timescale 1ns $end\n$scope module t $end\n$var wire 4 ! v [3:0] $end\n$scope module u $end\n$var wire 1 " c $end\n$upscope $end\n$upscope $end\n$enddefinitions $end\n${changes.join('\n')}\n`;
test('#11114 waves: the value at the end of each instant, the first difference, the signals of both', () => {
  const a = readVcd(vcd('#0', 'b1 !', '0"', '#5', 'b10 !', 'b11 !', '#7', '1"')), b = readVcd(vcd('#0', 'b0001 !', '0"', '#5', 'b0011 !', '#7', '1"'));
  assert.deepEqual([...a.keys()], ['t.v', 't.u.c']);
  assert.deepEqual(a.get('t.v'), { w: 4, t: [0, 5000], v: ['0001', '0011'] });
  assert.deepEqual(compareWaves(a, b), { common: 2, first: null });   // (two changes inside one instant: its last value alone)
  const c = readVcd(vcd('#0', 'b1 !', '0"', '#5', 'bx11 !', '#6', '1"'));
  assert.deepEqual(compareWaves(a, c).first, { what: 'wave of t.v', at: 5000, silinx: '0011', other: 'xx11' });
  assert.deepEqual(compareWaves(a, c, { known: true }).first, { what: 'wave of t.u.c', at: 6000, silinx: '0', other: '1' });
  assert.equal(compareWaves(a, c, { until: 5000 }).first, null);
  assert.deepEqual(compareWaves(a, c, { stripA: 't.u.', stripB: 't.u.' }), { common: 1, first: { what: 'wave of c', at: 6000, silinx: '0', other: '1' } });
  assert.equal(readVcd('').size, 0);
});

test('#11114 the list: a new difference, an outdated entry, a design gone, a design that Silinx alone refuses', () => {
  const first = { what: 'text', at: 3, silinx: '1', other: '0' }, R = [{ id: 'a', tool: 'ghdl', status: 'different', first }, { id: 'b', tool: 'ghdl', status: 'same' }, { id: 'c', tool: 'icarus', status: 'silinx', why: 'e' }, { id: 'd', tool: 'icarus', status: 'refused', why: 'e' }];
  assert.deepEqual(against(R, known('a ghdl', 'c icarus')), { fresh: [], outdated: [], missing: [] });
  assert.deepEqual(against(R, known('b ghdl', 'gone ghdl')), { fresh: [R[0], R[2]], outdated: [{ design: 'b ghdl', entry: 'one' }], missing: [{ design: 'gone ghdl', entry: 'one' }] });
  assert.equal(verdict(R, known('a ghdl', 'c icarus')).ok, true);
  const v = verdict(R, known('b ghdl', 'gone ghdl'));
  assert.equal(v.ok, false);
  assert.deepEqual(v.lines, ['ghdl: different 1, ghdl: same 1, icarus: refused 1, icarus: silinx 1', 'NEW DIFFERENCE a ghdl, text at 3: Silinx "1", ghdl "0"', 'REFUSED BY SILINX ALONE c (icarus): e',
    'NO LONGER DIFFERENT b ghdl: take it out of one in test/sim-check/known.json', 'NOT RUN gone ghdl (one): its design is no more, or has changed']);
});

test('#11114 the repository\'s list is well formed: each entry has its kind, its reason and its designs, a fault its issue', () => {
  assert.deepEqual(knownProblems(JSON.parse(fs.readFileSync(path.join(ROOT, 'test/sim-check/known.json'), 'utf8'))), []);
  assert.deepEqual(knownProblems({ differences: [{ id: 'x', kind: 'fault', what: 'w', designs: ['a ghdl'] }, { id: 'y', kind: 'odd', designs: ['a ghdl'] }, { id: 'z', kind: 'tool', what: 'w', designs: [] }] }),
    ['x: a fault names its issue', 'y: no name or no reason', 'y: its kind is one of fault, choice, tool, undefined', 'a ghdl: in x and in y', 'z: no design']);
});

const COUNT = { verilog: { path: 'c.v', lang: 'verilog', text: `module c(input clk, input rst_n, input [39:0] d, output reg [39:0] q, output p);
always @(posedge clk) if (!rst_n) q <= 0; else q <= q + d; assign p = ^q; endmodule` }, vhdl: { path: 'c.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity c is port (clk, rst_n : in std_logic; d : in std_logic_vector(39 downto 0); q : out std_logic_vector(39 downto 0); p : out std_logic); end;
architecture a of c is signal r : unsigned(39 downto 0); begin
process (clk) begin if rising_edge(clk) then if rst_n = '0' then r <= (others => '0'); else r <= r + unsigned(d); end if; end if; end process;
q <= std_logic_vector(r); process (r) variable x : std_logic; begin x := '0'; for i in r'range loop x := x xor r(i); end loop; p <= x; end process; end;` } };
const DRIVE = { top: 'c', clock: 'clk', reset: 'rst_n', resetActive: 'low' };
test('#11114 the driving bench gives the same inputs in Verilog, in VHDL and to the compiled engine', async () => {
  const got = {};
  for (const lang of ['verilog', 'vhdl']) {
    const design = elaborate(compile([COUNT[lang]]), 'c'), p = plan(design.top.ports.map(x => ({ name: x.name, dir: x.dir, ...x.sig.t })), DRIVE);
    const bench = lang === 'vhdl' ? { path: 'tb.vhd', lang, text: vhdlBench(p, 20) } : { path: 'tb.v', lang, text: verilogBench(p, 20) };
    const r = simulate([COUNT[lang], bench], 'drive_tb', { until: 1e9 });
    assert.deepEqual([...r.errors, ...r.design.diags].filter(e => e.severity === 'error').map(e => e.message), []);
    got[lang] = r.sim.log.filter(e => e.kind === 'print').map(e => e.text);
    got[`${lang} compiled`] = driveCompiled(await compileDesign(design, { run: yosysNode, clock: 'clk' }), p, 20);
    if (lang === 'verilog') assert.match(cppMain(p, 20), /t->d = \(\(uint64_t\)\(s1_1 & 0xffu\) << 32\) \| s1_0;/);
  }
  assert.equal(got.verilog.length, 20);
  assert.equal(got.verilog[0], `T0 ${'0'.repeat(40)} 0`);
  assert.equal(new Set(got.verilog.map(l => l.split(' ')[1])).size, 20, 'new inputs each cycle');
  for (const k of ['vhdl', 'verilog compiled', 'vhdl compiled']) assert.deepEqual(got[k], got.verilog, k);
});

test('#11114 an integer port is driven in its range, the same in VHDL and in the compiled engine', async () => {
  const src = { path: 'i.vhd', lang: 'vhdl', text: `entity i is port (a : in integer range -100 to 99; n : in integer range 3 to 12; y : out integer range -200 to 200; z : out bit); end;
architecture r of i is begin y <= a + n; z <= '1' when a < 0 else '0'; end;` }, design = elaborate(compile([src]), 'i');
  const p = plan(design.top.ports.map(x => ({ name: x.name, dir: x.dir, ...x.sig.t })), { top: 'i', bits: true });
  const r = simulate([src, { path: 'tb.vhd', lang: 'vhdl', text: vhdlBench(p, 40) }], 'drive_tb', { until: 1e9 }), lines = r.sim.log.filter(e => e.kind === 'print').map(e => e.text);
  assert.equal(lines.length, 40);
  assert.deepEqual(driveCompiled(await compileDesign(design, { run: yosysNode, clock: null }), p, 40), lines);
  assert.ok(lines.some(l => l.endsWith(' 1')) && lines.some(l => l.endsWith(' 0')), 'negative and not');
});

test('#11114 a VHDL line: a time in fs, U as X, other words as they are', () => {
  assert.equal(vhdlLine('0 note 2500 ps UU0Z true USE \'U\''), "0 note 2500000 fs XX0Z true USE 'X'");
});

test('#11114 a design in a tool: the same, a wrong value, the tool\'s refusal, Silinx\'s refusal', { skip: process.platform === 'win32' && 'shell scripts stand for the tools' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-check-test-')), was = process.env.SILINX_SIMULATORS, bin = (n, s) => fs.writeFileSync(path.join(dir, 'bin', n), `#!/bin/sh\n${s}\n`, { mode: 0o755 });
  const tb = { path: 'tb.v', lang: 'verilog', text: 'module tb; initial begin $display("one"); $display("two"); $finish; end endmodule' }, d = { id: 'x', lang: 'verilog', sources: [tb], bench: { top: 'tb', until: 1e6 } };
  try {
    fs.mkdirSync(path.join(dir, 'bin'));
    process.env.SILINX_SIMULATORS = dir;
    bin('iverilog', 'exit 0');
    bin('vvp', 'echo one; echo two');
    assert.deepEqual(await checkDesign(d, ['icarus', 'ghdl']), [{ id: 'x', tool: 'icarus', status: 'same' }]);
    bin('vvp', 'echo one; echo 2');
    assert.deepEqual(await checkDesign(d, ['icarus']), [{ id: 'x', tool: 'icarus', status: 'different', first: { what: 'text', at: 2, silinx: 'two', other: '2' } }]);
    const [r] = await checkDesign({ ...d, sources: [{ ...tb, text: 'module tb; initial nothing(); endmodule' }] }, ['icarus']);
    assert.equal(r.status, 'silinx');
    bin('iverilog', 'echo "tb.v:1: error: no" >&2; exit 1');
    assert.deepEqual(await checkDesign(d, ['icarus']), [{ id: 'x', tool: 'icarus', status: 'refused', why: 'iverilog: tb.v:1: error: no' }]);
  } finally { if (was === undefined) delete process.env.SILINX_SIMULATORS; else process.env.SILINX_SIMULATORS = was; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#11114 the designs of the tests: each once, by its text; not those refused, with plusargs or of UVM', () => {
  const out = new Map(), s = [{ path: 'a.v', text: 'module a; endmodule' }, { path: 'm.hex', text: '00' }];
  addDesign(out, 'lang-x.test.js', { sources: s, top: 'a', until: 10 });
  addDesign(out, 'lang-x.test.js', { sources: s, top: 'a', until: 30 });
  for (const no of [{ errors: 1 }, { plusargs: ['+a'] }, { top: undefined }, { sources: [{ ...s[0], incdir: 'uvm' }] }]) addDesign(out, 'lang-x.test.js', { sources: s, top: 'a', until: 10, generics: { N: 2 }, ...no });
  assert.equal(out.size, 1);
  const [d] = out.values();
  assert.match(d.id, /^lang:x#[0-9a-f]{8}$/);
  assert.deepEqual([d.lang, d.bench, d.sources[1]], ['verilog', { top: 'a', until: 30, generics: undefined }, { path: 'm.hex', text: '00', lang: 'verilog', header: true }]);
});

test('#11114 a test run with the capture: what it simulates is written down, the test itself unchanged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-check-test-')), to = path.join(dir, 'out.jsonl');
  try {
    const r = spawnSync(process.execPath, ['--import', './scripts/sim-check-capture.mjs', 'test/lang-vhdl-block-names.test.js'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: '', SIM_CHECK_CAPTURE: to } });
    assert.equal(r.status, 0, r.stdout.slice(-500));
    const all = fs.readFileSync(to, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.ok(all.length > 0 && all.every(c => c.sources[0].text && c.top));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
