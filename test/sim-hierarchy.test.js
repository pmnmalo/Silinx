// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's list (#8840, #8875, core/sim-hierarchy.js): the test benches, each with the module it tests (its unit
// under test: the instance named uut / dut, else the highest design module it instantiates) and its instances under it; a
// module that holds itself a leaf where it comes back; the same of a compiled library (an example's, a bench of several
// devices' by device), and as text, each test bench naming the module it tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { uutOf, simBenches, libSimBenches, simBenchLines } from '../core/sim-hierarchy.js';
import { compile } from '../core/compile.js';

// a design: top holds a (twice) and b, a holds leaf; tb_top tests top, tb_a tests a, tb_leaf tests leaf
const MODS = {
  top: [{ name: 'u_a1', module: 'a' }, { name: 'u_a2', module: 'a' }, { name: 'u_b', module: 'b' }],
  a: [{ name: 'l', module: 'leaf' }],
  b: [],
  leaf: [],
  spare: [],
  tb_top: [{ name: 'uut', module: 'top' }],
  tb_a: [{ name: 'dut', module: 'A' }],
  tb_leaf: [{ name: 'x', module: 'leaf' }],
  tb_none: [],
};
const instancesOf = (n) => MODS[String(n).toLowerCase()] ?? null;
const BENCHES = ['tb_a', 'tb_leaf', 'tb_none', 'tb_top'];
test('#8650 the unit under test: uut / dut by name first, else the highest design module, else the first; null with none', () => {
  const isDesign = (n) => !!instancesOf(n) && !/^tb_/i.test(n);
  // (named: dut even after another instance)
  const m1 = { tb: [{ name: 'clkgen', module: 'b' }, { name: 'dut_main', module: 'top' }] };
  assert.deepEqual(uutOf('tb', { instancesOf: (n) => m1[n] ?? instancesOf(n), isDesign }), { module: 'top', inst: 'dut_main' });
  // (the highest: top holds a, whatever their order)
  const m2 = { tb: [{ name: 'p', module: 'a' }, { name: 'q', module: 'top' }] };
  assert.deepEqual(uutOf('tb', { instancesOf: (n) => m2[n] ?? instancesOf(n), isDesign }), { module: 'top', inst: 'q' });
  // (two apart: the first)
  const m3 = { tb: [{ name: 'p', module: 'b' }, { name: 'q', module: 'leaf' }] };
  assert.deepEqual(uutOf('tb', { instancesOf: (n) => m3[n] ?? instancesOf(n), isDesign }), { module: 'b', inst: 'p' });
  // (a primitive, a test bench, a missing module: no unit under test)
  const m4 = { tb: [{ name: 'g', module: 'BUFG' }, { name: 'o', module: 'tb_top' }] };
  assert.equal(uutOf('tb', { instancesOf: (n) => m4[n] ?? instancesOf(n), isDesign }), null);
  // (a generate loop's instance named uut, label.uut)
  const m5 = { tb: [{ name: 'g.uut', module: 'b' }, { name: 'z', module: 'top' }] };
  assert.deepEqual(uutOf('tb', { instancesOf: (n) => m5[n] ?? instancesOf(n), isDesign }), { module: 'b', inst: 'g.uut' });
});

test('#8840 the Simulation tab\'s list: each test bench, its instances under it, its unit under test marked; one with none listed too', () => {
  const list = simBenches({ benches: BENCHES, instancesOf });
  assert.deepEqual(list.map((b) => [b.name, b.uut]), [['tb_a', { module: 'A', inst: 'dut' }], ['tb_leaf', { module: 'leaf', inst: 'x' }], ['tb_none', null], ['tb_top', { module: 'top', inst: 'uut' }]]);
  assert.deepEqual(simBenchLines(list), [
    'tb_a : A (test bench)', '  dut : A (unit under test)', '    l : leaf',
    'tb_leaf : leaf (test bench)', '  x : leaf (unit under test)',
    'tb_none (test bench)',
    'tb_top : top (test bench)', '  uut : top (unit under test)', '    u_a1 : a', '      l : leaf', '    u_a2 : a', '      l : leaf', '    u_b : b',
  ]);
  // (the unit under test's row alone marked)
  assert.deepEqual(list[3].children.map((c) => c.uut), [true]);
  assert.deepEqual(list[3].children[0].children.map((c) => c.uut), [false, false, false]);
  // (none: an empty list)
  assert.deepEqual(simBenches({ benches: [], instancesOf }), []);
  assert.deepEqual(simBenchLines([]), []);
});

test('#8840 the list: a module that holds itself a leaf where it comes back; skipped modules (a circuit\'s parts) no rows nor units under test; an instance named as its module its name alone', () => {
  const mods = { tb: [{ name: 'part1', module: 'and2' }, { name: 'r', module: 'r' }], r: [{ name: 'again', module: 'r' }], and2: [] };
  const of = (n) => mods[n] ?? null;
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb'], instancesOf: of, skip: (m) => m === 'and2' })), ['tb : r (test bench)', '  r (unit under test)', '    again : r']);
});

test('#8840 a compiled library\'s list (stopwatch-fpga, a test bench added for a submodule), and as text', () => {
  const dir = path.resolve(import.meta.dirname, '../examples/stopwatch-fpga');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const sources = pj.files.map((f) => ({ path: f.path, lang: f.lang, role: f.role, text: fs.readFileSync(path.join(dir, f.path), 'utf8') }));
  sources.push({ path: 'sim/tb_debounce.vhd', lang: 'vhdl', role: 'sim', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity tb_debounce is\nend tb_debounce;\narchitecture sim of tb_debounce is\n  signal clk, i, o : std_logic := \'0\';\nbegin\n  uut: entity work.debounce port map (clk => clk, btn => i, press => o);\nend sim;\n' });
  const lib = compile(sources);
  assert.deepEqual(simBenchLines(libSimBenches(lib, { isBench: (f) => /^sim\//.test(f) })), [
    'tb_debounce : debounce (test bench)', '  uut : debounce (unit under test)',
    'tb_stopwatch : stopwatch (test bench)', '  uut : stopwatch (unit under test)', '    db0 : debounce', '    db1 : debounce', '    db2 : debounce', '    db3 : debounce', '    dec : to_decimal', '    display : sevenseg',
  ]);
});

test('#8875 a bench of several devices\' list: each test bench its device, by the devices\' order then by name, as text under each device\'s line', () => {
  const sources = [
    ['fpga/src/top.v', 'module top(input a, output y);\n  assign y = a;\nendmodule\n', 'design'],
    ['fpga/sim/tb_top.v', 'module tb_top;\n  reg a; wire y;\n  top uut(.a(a), .y(y));\nendmodule\n', 'sim'],
    ['fpga/sim/tb_b.v', 'module tb_b;\n  initial $finish;\nendmodule\n', 'sim'],
    ['alu/src/alu.v', 'module alu(input a, output y);\n  assign y = ~a;\nendmodule\n', 'design'],
    ['alu/sim/tb_alu.v', 'module tb_alu;\n  reg a; wire y;\n  alu dut(.a(a), .y(y));\nendmodule\n', 'sim'],
    ['sim/tb_loose.v', 'module tb_loose;\n  initial $finish;\nendmodule\n', 'sim'],
  ].map(([p, text, role]) => ({ path: p, lang: 'verilog', role, text }));
  const lib = compile(sources);
  const ids = ['fpga', 'alu'];
  const deviceOf = (f) => ids.find((id) => f.startsWith(`${id}/`)) ?? null;
  const list = libSimBenches(lib, { isBench: (f) => /(^|\/)sim\//.test(f), deviceOf, devices: ids });
  assert.deepEqual(list.map((b) => [b.device, b.name, b.uut?.module ?? null]), [['fpga', 'tb_b', null], ['fpga', 'tb_top', 'top'], ['alu', 'tb_alu', 'alu'], [null, 'tb_loose', null]]);
  assert.deepEqual(simBenchLines(list), [
    'fpga:', '  tb_b (test bench)', '  tb_top : top (test bench)', '    uut : top (unit under test)',
    'alu:', '  tb_alu : alu (test bench)', '    dut : alu (unit under test)',
    'tb_loose (test bench)',
  ]);
  // (no deviceOf: no device, by name alone, as a single device's)
  assert.deepEqual(libSimBenches(lib, { isBench: (f) => /(^|\/)sim\//.test(f) }).map((b) => [b.name, 'device' in b]), [['tb_alu', false], ['tb_b', false], ['tb_loose', false], ['tb_top', false]]);
});

test('#9129 #9131 as text under the project\'s line: each test bench `tb : module`, its name alone when it tests none', () => {
  const of = (n) => ({ tb: [{ name: 'uut', module: 'main' }], tb_none: [], main: [] })[n] ?? null;
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb', 'tb_none'], instancesOf: of }), { top: 'proj' }),
    ['proj', '  tb : main (test bench)', '    uut : main (unit under test)', '  tb_none (test bench)']);
  // (with no project's line, as before)
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb_none'], instancesOf: of })), ['tb_none (test bench)']);
});
