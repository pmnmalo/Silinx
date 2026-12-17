// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's hierarchy (#8650, core/sim-hierarchy.js): the design's modules as the Design pane shows them, each
// test bench under the module it tests (its unit under test: the instance named uut / dut, else the highest design module
// it instantiates), one with none found loose; a module with no test bench still a row; a module that holds itself a leaf
// where it comes back; the same of a compiled library (an example's), and as text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { uutOf, simHierarchy, simBenches, libSimBenches, simBenchLines } from '../core/sim-hierarchy.js';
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
// (the rows as `depth name`, test benches `[name]`)
const lines = ({ rows, loose }) => {
  const out = [];
  const add = (n, d) => { out.push(`${'  '.repeat(d)}${n.inst ? `${n.inst} : ${n.module}` : n.module}`); for (const b of n.benches) out.push(`${'  '.repeat(d + 1)}[${b.name}]`); for (const c of n.children) add(c, d + 1); };
  for (const n of rows) add(n, 0);
  return [...out, ...loose.map((b) => `[${b.name}]`)];
};

test('#8650 a test bench under the module it tests, a submodule\'s under its first row; modules with none rows; one with no unit under test loose', () => {
  const t = simHierarchy({ roots: ['top', 'spare'], benches: BENCHES, instancesOf });
  assert.deepEqual(lines(t), [
    'top', '  [tb_top]',
    '  u_a1 : a', '    [tb_a]', '    l : leaf', '      [tb_leaf]',
    '  u_a2 : a', '    l : leaf',
    '  u_b : b',
    'spare',
    '[tb_none]',
  ]);
  assert.deepEqual(t.loose, [{ name: 'tb_none', uut: null }]);
  // (each test bench's instance of its unit under test, as its source names it)
  assert.deepEqual(t.rows[0].benches, [{ name: 'tb_top', inst: 'uut' }]);
  assert.deepEqual(t.rows[0].children[0].benches, [{ name: 'tb_a', inst: 'dut' }]);
});

test('#8650 a test bench whose unit under test has no row (a module not in the roots\' hierarchy) loose, its module said', () => {
  const t = simHierarchy({ roots: ['b'], benches: ['tb_top'], instancesOf });
  assert.deepEqual(lines(t), ['b', '[tb_top]']);
  assert.deepEqual(t.loose, [{ name: 'tb_top', uut: 'top' }]);
  // no roots (nothing compiled): every test bench loose
  assert.deepEqual(lines(simHierarchy({ roots: [], benches: ['tb_a'], instancesOf })), ['[tb_a]']);
});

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

test('#8650 a module that holds itself a leaf where it comes back; skipped modules (a circuit\'s parts) no rows nor units under test', () => {
  const m = { r: [{ name: 'again', module: 'r' }, { name: 'p', module: 'part' }], part: [], tb_r: [{ name: 'uut', module: 'r' }], tb_p: [{ name: 'uut', module: 'part' }] };
  const t = simHierarchy({ roots: ['r'], benches: ['tb_r', 'tb_p'], instancesOf: (n) => m[n] ?? null, skip: (n) => n === 'part' });
  assert.deepEqual(lines(t), ['r', '  [tb_r]', '  again : r', '[tb_p]']);
  // (a test bench among the roots or instantiated: no row of its own)
  const t2 = simHierarchy({ roots: ['tb_top', 'top'], benches: ['tb_top'], instancesOf: (n) => ({ top: [{ name: 'x', module: 'tb_top' }], tb_top: [{ name: 'uut', module: 'top' }] })[n] ?? null });
  assert.deepEqual(lines(t2), ['top', '  [tb_top]']);
});

test('#8840 the Simulation tab\'s list: each test bench, its instances under it, its unit under test marked; one with none listed too', () => {
  const list = simBenches({ benches: BENCHES, instancesOf });
  assert.deepEqual(list.map((b) => [b.name, b.uut]), [['tb_a', { module: 'A', inst: 'dut' }], ['tb_leaf', { module: 'leaf', inst: 'x' }], ['tb_none', null], ['tb_top', { module: 'top', inst: 'uut' }]]);
  assert.deepEqual(simBenchLines(list), [
    'tb_a (test bench)', '  dut : A (unit under test)', '    l : leaf',
    'tb_leaf (test bench)', '  x : leaf (unit under test)',
    'tb_none (test bench)',
    'tb_top (test bench)', '  uut : top (unit under test)', '    u_a1 : a', '      l : leaf', '    u_a2 : a', '      l : leaf', '    u_b : b',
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
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb'], instancesOf: of, skip: (m) => m === 'and2' })), ['tb (test bench)', '  r (unit under test)', '    again : r']);
});

test('#8840 a compiled library\'s list (stopwatch-fpga, a test bench added for a submodule), and as text', () => {
  const dir = path.resolve(import.meta.dirname, '../examples/stopwatch-fpga');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const sources = pj.files.map((f) => ({ path: f.path, lang: f.lang, role: f.role, text: fs.readFileSync(path.join(dir, f.path), 'utf8') }));
  sources.push({ path: 'sim/tb_debounce.vhd', lang: 'vhdl', role: 'sim', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nentity tb_debounce is\nend tb_debounce;\narchitecture sim of tb_debounce is\n  signal clk, i, o : std_logic := \'0\';\nbegin\n  uut: entity work.debounce port map (clk => clk, btn => i, press => o);\nend sim;\n' });
  const lib = compile(sources);
  assert.deepEqual(simBenchLines(libSimBenches(lib, { isBench: (f) => /^sim\//.test(f) })), [
    'tb_debounce (test bench)', '  uut : debounce (unit under test)',
    'tb_stopwatch (test bench)', '  uut : stopwatch (unit under test)', '    db0 : debounce', '    db1 : debounce', '    db2 : debounce', '    db3 : debounce', '    dec : to_decimal', '    display : sevenseg',
  ]);
});
