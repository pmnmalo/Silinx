// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's list (#8840, #8875, core/sim-hierarchy.js): the test benches, each with the module it tests (its unit
// under test: the instance named uut / dut, else the highest design module it instantiates) and its instances under it; a
// module that holds itself a leaf where it comes back; the same of a compiled library (an example's, a bench of several
// devices' by device), and as text, each test bench naming the module it tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { uutOf, simBenches, libSimBenches, ownedSimBenches, simBenchLines } from '../core/sim-hierarchy.js';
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

const LANGS = {
  verilog: { ext: 'v', gate: (m) => `module ${m}(input a, output y);\n  assign y = a;\nendmodule\n`, tb: (n, m) => `module ${n};\n  reg a; wire y;\n  ${m} uut(.a(a), .y(y));\nendmodule\n`, none: (n) => `module ${n};\n  initial $finish;\nendmodule\n` },
  vhdl: { ext: 'vhd', gate: (m) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${m} is\n  port (a : in std_logic; y : out std_logic);\nend ${m};\narchitecture rtl of ${m} is\nbegin\n  y <= a;\nend rtl;\n`,
    tb: (n, m) => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${n} is\nend ${n};\narchitecture sim of ${n} is\n  signal a, y : std_logic;\nbegin\n  uut : entity work.${m} port map (a => a, y => y);\nend sim;\n`,
    none: (n) => `entity ${n} is\nend ${n};\narchitecture sim of ${n} is\nbegin\nend sim;\n` },
};
for (const [lang, L] of Object.entries(LANGS)) test(`#8875 #11282 #11308 the project's test benches by whose they are (${lang}): each device's in the devices' order, the bench's own, the Library's; one of a name in each place, each its own`, () => {
  const src = (p, text, role) => ({ path: `${p}.${L.ext}`, lang, role, text }), sim = (p, text) => src(p, text, 'sim');
  const twins = [src('fpga/src/top', L.gate('top'), 'design'), sim('fpga/sim/tb', L.tb('tb', 'top')), sim('fpga/sim/tb_b', L.none('tb_b')), src('alu/src/alu', L.gate('alu'), 'design'), sim('alu/sim/tb', L.tb('tb', 'alu')),
    src('src/glue', L.gate('glue'), 'design'), sim('sim/tb', L.tb('tb', 'glue')), src('lib/inv', L.gate('inv'), 'design'), sim('lib/sim/tb', L.tb('tb', 'inv'))];
  const of = (sources, opts) => ownedSimBenches({ sources, files: new Set(sources.filter((s) => s.role === 'sim').map((s) => s.path)), compiled: compile, ...opts });
  const short = (list) => list.map((b) => [b.device ?? null, b.place ?? null, b.name, b.uut?.module ?? null]);
  const list = of(twins, { ids: ['fpga', 'alu'] });
  assert.deepEqual(short(list), [['fpga', null, 'tb', 'top'], ['fpga', null, 'tb_b', null], ['alu', null, 'tb', 'alu'], [null, 'bench', 'tb', 'glue'], [null, 'lib', 'tb', 'inv']]);
  assert.deepEqual(simBenchLines(list, { top: 'p' }), ['p',
    '  fpga:', '    tb : top (test bench)', '      uut : top (unit under test)', '    tb_b (test bench)',
    '  alu:', '    tb : alu (test bench)', '      uut : alu (unit under test)',
    '  tb : glue (test bench)', '    uut : glue (unit under test)',
    '  Library (lib/):', '    tb : inv (test bench)', '      uut : inv (unit under test)']);
  // (one device: under it, the same way; none: the bench's under the project, the Library's under its row)
  const one = twins.filter((s) => !s.path.startsWith('alu/'));
  assert.deepEqual(short(of(one, { ids: ['fpga'], alone: 'fpga' })), [['fpga', null, 'tb', 'top'], ['fpga', null, 'tb_b', null], [null, 'bench', 'tb', 'glue'], [null, 'lib', 'tb', 'inv']]);
  assert.deepEqual(short(of(twins.slice(5), {})), [[null, null, 'tb', 'glue'], [null, 'lib', 'tb', 'inv']]);
  // (a project of before, its device with no folder: the files at the root the device's)
  assert.deepEqual(short(of(twins.slice(5, 7), { alone: 'basys2' })), [['basys2', null, 'tb', 'glue']]);
  assert.deepEqual(of([twins[0]], { ids: ['fpga'] }), []);
});

test('#9129 #9131 as text under the project\'s line: each test bench `tb : module`, its name alone when it tests none', () => {
  const of = (n) => ({ tb: [{ name: 'uut', module: 'main' }], tb_none: [], main: [] })[n] ?? null;
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb', 'tb_none'], instancesOf: of }), { top: 'proj' }),
    ['proj', '  tb : main (test bench)', '    uut : main (unit under test)', '  tb_none (test bench)']);
  // (with no project's line, as before)
  assert.deepEqual(simBenchLines(simBenches({ benches: ['tb_none'], instancesOf: of })), ['tb_none (test bench)']);
});
