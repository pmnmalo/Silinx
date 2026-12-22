// Every module of a project is a part of the Circuit editor (#6839, core/circuit-modules.js): a DIP of its own, its inputs
// on its bottom row and its outputs on its top row, a pin a bit; modelled by its module: run live by Try it, instantiated
// by the circuit's HDL (a vector port's bits one by one in VHDL, joined in Verilog), in VHDL and in Verilog; its Check
// with no warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { modulePart, moduleParts, modulePartType, isModulePart, joinBits, pinKey } from '../core/circuit-modules.js';
import { setModuleParts, setProjectParts, partDef, projectParts } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { newCircuit, normalizeCircuit, circuitPorts } from '../core/circuit.js';
import { compile, simulate } from '../core/compile.js';
import { modelRunners } from '../core/circuit-live-model.js';
import { modulesFromLibrary } from '../core/schdoc-from-hdl.js';
import { circuitBench } from './circuit-helpers.mjs';

const VH = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
// a two-bit increment (y = a + 1), its carry out c when a is 3: vectors in and out, a scalar out
const MODS = {
  vhdl: [{ path: 'src/inc2.vhd', lang: 'vhdl', text: `${VH}entity inc2 is port (a : in std_logic_vector(1 downto 0); y : out std_logic_vector(1 downto 0); c : out std_logic); end entity;\narchitecture r of inc2 is\nbegin\n  y <= std_logic_vector(unsigned(a) + 1);\n  c <= a(1) and a(0);\nend architecture;\n` }],
  verilog: [{ path: 'src/inc2.v', lang: 'verilog', text: 'module inc2 (input [1:0] a, output [1:0] y, output c);\n  assign y = a + 2\'d1;\n  assign c = a[1] & a[0];\nendmodule\n' }],
};
const modulesOf = (srcs) => modulesFromLibrary(compile(srcs), { sources: Object.fromEntries(srcs.map((s) => [s.path, s.text])) });

test('a module\'s part: a DIP, its inputs on the bottom row (pin 1 on its left), its outputs on the top row, a pin a bit, msb first', () => {
  const { def } = modulePart({ name: 'inc2', ports: [{ name: 'a', dir: 'in', width: 2 }, { name: 'y', dir: 'out', width: 2 }, { name: 'c', dir: 'out', width: 1 }] }, 'src/inc2.v');
  assert.deepEqual([def.type, def.title, def.kind, def.module, def.dip, def.fromModule], ['module:inc2', 'inc2', 'model', 'inc2', 6, 'src/inc2.v']);
  assert.deepEqual(def.pins.map((q) => [q.n, q.name, q.dir, q.dx, q.dy]), [[1, 'a[1]', 'in', 0, 0], [2, 'a[0]', 'in', 1, 0],
    [4, 'c', 'out', 2, -3], [5, 'y[0]', 'out', 1, -3], [6, 'y[1]', 'out', 0, -3]]);
  assert.deepEqual(def.vectors, { a: [1, 0], y: [1, 0] });
  assert.equal(def.kicad.description, 'The project\'s module inc2 (src/inc2.v)');
  // (a VHDL range read from its type: 0 to 3 its indexes left to right)
  assert.deepEqual(modulePart({ name: 'up', ports: [{ name: 'd', dir: 'in', width: 4, type: 'STD_LOGIC_VECTOR (0 to 3)' }] }).def.pins.map((q) => q.name), ['d[0]', 'd[1]', 'd[2]', 'd[3]']);
  // (one with an inout port or none: no part, said)
  assert.deepEqual(modulePart({ name: 'bus', ports: [{ name: 'd', dir: 'inout', width: 1 }] }), { error: 'its port d is inout: a module part\'s pins are inputs or outputs' });
  assert.deepEqual(modulePart({ name: 'none', ports: [] }), { error: 'it has no port' });
  // (a circuit's module with none, #7716: a sub-circuit of the bench holding devices alone, a box of no pin; another's still none)
  assert.deepEqual(modulePart({ name: 'kit', ports: [] }, 'lib/kit.vhd', { circuit: true }).def.pins, []);
  // (its generated HDL's header says its devices; a circuit of none, an HDL module of none: no part)
  const text = generateCircuit({ ...newCircuit('kit'), parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }] }, 'vhdl').code;
  assert.match(text, /^-- Devices {5}: uno \(Arduino Uno\)$/m);
  assert.doesNotMatch(generateCircuit(newCircuit('empty'), 'vhdl').code, /Devices/);
  const mods = { kit: { name: 'kit', ports: [], file: 'lib/kit.vhd' }, empty: { name: 'empty', ports: [], file: 'src/empty.vhd' }, none: { name: 'none', ports: [], file: 'src/none.vhd' } };
  const r = moduleParts(mods, { sources: { 'lib/kit.vhd': text, 'src/empty.vhd': generateCircuit(newCircuit('empty'), 'vhdl').code, 'src/none.vhd': 'entity none is end;' } });
  assert.deepEqual([r.defs.map((d) => [d.type, d.pins.length]), r.skipped.map((x) => x.module)], [[['module:kit', 0]], ['empty', 'none']]);
  assert.deepEqual([modulePartType('Inc2'), isModulePart('module:inc2'), isModulePart('7400')], ['module:inc2', true, false]);
});

test('#7772 a circuit with no port whose devices are in its sub-circuits is a part, by the project\'s circuits as they are now; one with no device at any level none', async () => {
  const { deviceHolders } = await import('../core/bench-flatten.js');
  const chip = (id, name) => ({ id, type: `module:${name}`, x: 0, y: 0 }), uno = { id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' };
  const holding = (...names) => names.map((n, k) => chip(`U${k + 1}`, n));
  // (a header as every project has it: of the circuit's own devices alone, its sub-circuits' not said)
  const header = (name, lang = 'vhdl') => generateCircuit(newCircuit(name), lang).code;
  const list = (circuits, { drop = [], texts = {} } = {}) => {
    const docs = Object.fromEntries(Object.entries(circuits).map(([p, parts]) => [`${p}.circ.json`, JSON.stringify({ ...newCircuit(p.split('/').pop()), parts })]));
    const files = Object.keys(circuits).map((p, k) => [p.split('/').pop(), k % 2 ? `${p}.v` : `${p}.vhd`]);
    const sources = Object.fromEntries(files.map(([n, f]) => [f, texts[n] ?? header(n, /\.v$/.test(f) ? 'verilog' : 'vhdl')]));
    for (const p of drop) delete docs[`${p}.circ.json`];
    const r = moduleParts(Object.fromEntries(files.map(([n, f]) => [n, { name: n, ports: [], file: f }])), { sources, circuits: docs });
    return [r.defs.map((d) => d.title), r.skipped.map((x) => `${x.module}: ${x.reason}`)];
  };
  // (the issue's rack of two Library stations; its station the bench's own)
  assert.deepEqual(list({ 'lib/station': [uno], 'lib/rack': holding('station', 'station') }), [['rack', 'station'], []]);
  assert.deepEqual(list({ 'src/station': [uno], 'src/rack': holding('Station') }), [['rack', 'station'], []]);
  // (several levels, a device at the last; a chip and an instrument are devices too)
  assert.deepEqual(list({ 'lib/a': [uno], 'lib/b': holding('a'), 'src/c': holding('b'), 'src/d': holding('c'), 'src/e': holding('d') }), [['a', 'b', 'c', 'd', 'e'], []]);
  assert.deepEqual(list({ 'lib/s': [{ ...uno, type: 'chip:atmega328p-pdip28' }], 'lib/t': [{ ...uno, type: 'terminal' }], 'lib/u': holding('s'), 'lib/v': holding('t') }), [['s', 't', 'u', 'v'], []]);
  // (no device at any level, a sub-circuit not in the project: refused as before)
  assert.deepEqual(list({ 'lib/plain': [], 'lib/hollow': holding('plain', 'gone') }), [[], ['hollow: it has no port', 'plain: it has no port']]);
  // (a circuit holding itself, two holding each other: no device, none; one with a device beside, a part)
  assert.deepEqual(list({ 'lib/ring': holding('ring'), 'lib/p': holding('q'), 'lib/q': holding('p') }), [[], ['p: it has no port', 'q: it has no port', 'ring: it has no port']]);
  assert.deepEqual(list({ 'lib/p': holding('q'), 'lib/q': [chip('U1', 'p'), uno] }), [['p', 'q'], []]);
  // (forty levels, each holding the one below twice, no device: each circuit looked into once, #9695)
  const wide = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`lib/w${i}.circ.json`, { name: `w${i}`, parts: i ? holding(`w${i - 1}`, `w${i - 1}`) : [] }]));
  assert.equal(deviceHolders(wide)('w39'), false);
  // (a sub-circuit changed after its parent's HDL was made: the circuits as they are, not a header of before)
  const before = { station: generateCircuit({ ...newCircuit('station'), parts: [uno] }, 'vhdl').code };
  assert.match(before.station, /^-- Devices/m);
  assert.deepEqual(list({ 'lib/station': [], 'lib/rack': holding('station') }, { texts: before }), [[], ['rack: it has no port', 'station: it has no port']]);
  // (its circuit not in the project, its HDL alone: by its header)
  assert.deepEqual(list({ 'lib/station': [], 'lib/rack': holding('station') }, { texts: before, drop: ['lib/station', 'lib/rack'] }), [['station'], ['rack: it has no port']]);
  // (an HDL module of the project named as a circuit: not the circuit's)
  assert.deepEqual(list({ 'lib/station': [uno] }, { texts: { station: 'entity station is end;' } }), [[], ['station: it has no port']]);
  assert.deepEqual([deviceHolders({ 'lib/rack.circ.json': { name: 'rack', parts: [uno] } })('RACK'), deviceHolders({ 'lib/rack.circ.json': '{' })('rack'), deviceHolders()('rack'), deviceHolders(null)('rack')], [true, null, null, null]);
});

test('the project\'s modules\' parts: each module\'s, a circuit\'s own left out, those with no part said; set beside its KiCad parts', () => {
  const r = moduleParts({ inc2: { name: 'inc2', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, top: { name: 'top', ports: [{ name: 'a', dir: 'in', width: 1 }] }, bus: { name: 'bus', ports: [{ name: 'd', dir: 'inout', width: 1 }] } }, { exclude: ['TOP'] });
  assert.deepEqual(r.defs.map((d) => d.type), ['module:inc2']);
  assert.deepEqual(r.skipped, [{ module: 'bus', reason: 'its port d is inout: a module part\'s pins are inputs or outputs' }]);
  setProjectParts([{ type: 'parts/x.kicad_sym#X', title: 'X', kind: 'drawn', pins: [] }]);
  setModuleParts(r.defs);
  assert.deepEqual(projectParts().map((d) => d.type), ['parts/x.kicad_sym#X', 'module:inc2']);
  setProjectParts([]);   // (the KiCad parts set again: the modules' kept)
  assert.deepEqual(projectParts().map((d) => d.type), ['module:inc2']);
  setModuleParts([]);
  assert.equal(partDef('module:inc2'), null);
});

test('joinBits: VHDL\'s bits one by one, Verilog\'s a vector\'s bits joined in its declaration\'s order', () => {
  const map = [['c', 'n0'], ['y[0]', 'n1'], ['y[1]', 'n2'], ['a[1]', 'n3'], ['a[0]', 'n4']];
  assert.deepEqual(joinBits(map, 'vhdl'), [['c', 'n0'], ['y(0)', 'n1'], ['y(1)', 'n2'], ['a(1)', 'n3'], ['a(0)', 'n4']]);
  assert.deepEqual(joinBits(map, 'verilog', { y: [1, 0], a: [1, 0] }), [['c', 'n0'], ['y', '{n2, n1}'], ['a', '{n3, n4}']]);
  assert.deepEqual(joinBits(map, 'verilog'), [['c', 'n0'], ['y', '{n2, n1}'], ['a', '{n3, n4}']]);   // (msb first by default)
  assert.deepEqual([pinKey({ port: 'y', bit: 1 }), pinKey({ port: 'c' })], ['y[1]', 'c']);
});

// the module's part U1 at (20, 20); switches a1, a0 on its inputs; LEDs y1, y0, c on its outputs, their cathodes on the
// supply's −
function circuit(lang) {
  const m = newCircuit('mc', lang, { breadboard: false });
  m.parts.push({ id: 'P1', type: 'supply', x: 0, y: 0 }, { id: 'U1', type: 'module:inc2', x: 20, y: 20 },
    { id: 'S1', type: 'logic-switch', x: 10, y: 30, label: 'a1' }, { id: 'S2', type: 'logic-switch', x: 10, y: 34, label: 'a0' },
    { id: 'D1', type: 'led', x: 30, y: 5, label: 'y1' }, { id: 'D2', type: 'led', x: 34, y: 5, label: 'y0' }, { id: 'D3', type: 'led', x: 38, y: 5, label: 'c' });
  m.wires.push({ id: 'w1', points: [[10, 30], [20, 30], [20, 20]] }, { id: 'w2', points: [[10, 34], [21, 34], [21, 20]] },
    { id: 'w3', points: [[20, 17], [20, 5], [30, 5]] }, { id: 'w4', points: [[21, 17], [21, 8], [34, 8], [34, 5]] }, { id: 'w5', points: [[22, 17], [22, 10], [38, 10], [38, 5]] },
    { id: 'k1', points: [[31, 5], [31, 1], [0, 1]] }, { id: 'k2', points: [[35, 5], [0, 1]] }, { id: 'k3', points: [[39, 5], [0, 1]] });
  return normalizeCircuit(m);
}
const VECTORS = [{ a1: 0, a0: 0 }, { a1: 0, a0: 1 }, { a1: 1, a0: 0 }, { a1: 1, a0: 1 }];
const EXPECT = ['010', '100', '110', '001'];   // (y1 y0 c, the LEDs in their circuitPorts' order)

for (const lang of ['vhdl', 'verilog']) {
  test(`a module's part in a circuit (${lang}): checked with no warning, run live, its circuit's HDL simulated with it`, () => {
    const srcs = MODS[lang];
    setModuleParts(moduleParts(modulesOf(srcs)).defs);
    try {
      const m = circuit(lang);
      assert.deepEqual(checkCircuit(m, undefined, { modules: modulesOf(srcs), runner: modelRunners(compile(srcs)) }).map((d) => `${d.severity}: ${d.message}`), []);
      const { inputs, outputs } = circuitPorts(m);
      assert.deepEqual([inputs.map((x) => x.name), outputs.map((x) => x.name)], [['a1', 'a0'], ['y1', 'y0', 'c']]);
      const sim = createCircuitSim(m, { runner: modelRunners(compile(srcs)) });
      sim.run();
      assert.deepEqual(VECTORS.map((v) => { for (const i of inputs) sim.set(i.part, v[i.name] === 1); sim.run(); return outputs.map((o) => sim.outputs()[o.name]).join(''); }), EXPECT);
      // (the circuit's HDL: the module instantiated, its bits one by one in VHDL, joined in Verilog)
      const g = generateCircuit(m, lang);
      assert.deepEqual(g.errors ?? [], []);
      assert.match(g.code, lang === 'vhdl' ? /entity work\.inc2 port map \(.*a\(1\) => .*y\(0\) => / : /inc2 \w+ \([^;]*\.a\(\{[^}]+, [^}]+\}\)/);
      const file = lang === 'vhdl' ? 'mc.vhd' : 'mc.v';
      const r = simulate([...srcs, { path: file, text: g.code }, { path: 'tb.v', text: circuitBench(m, VECTORS, { ins: ['a1', 'a0'], outs: ['y1', 'y0', 'c'] }) }], 'tb', { until: 1e9 });
      assert.deepEqual(r.errors, []);
      assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((s) => /^[01xz]+$/.test(s)), EXPECT);
    } finally { setModuleParts([]); }
  });
}

test('#7780 the project\'s bench is no part: left out of the modules\' parts, refused placed, a chip of it the Check\'s error', async () => {
  const { benchModule, BENCH_NOT_MODULE } = await import('../core/bench-flatten.js');
  const { subCircuitRefusal } = await import('../core/bench-flatten.js');
  const bench = { ...newCircuit('bench'), parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }] };
  assert.equal(BENCH_NOT_MODULE, "the project's bench is its root, not a module: no circuit nor schematic holds it");
  assert.deepEqual([benchModule({ 'bench.circ.json': JSON.stringify(bench) }), benchModule({ 'bench.circ.json': bench }), benchModule({}), benchModule({ 'bench.circ.json': '{' })], ['bench', 'bench', null, null]);
  // (its module, the interface's (its drawing its file) and its HDL at the root's: no part; a circuit named bench elsewhere one)
  const text = generateCircuit(bench, 'vhdl', { source: 'bench.circ.json' }).code, other = generateCircuit({ ...bench, name: 'bench2' }, 'vhdl', { source: 'bench2.circ.json' }).code;
  const mods = { bench: { name: 'bench', ports: [], file: 'bench.circ.json' }, benchv: { name: 'benchv', ports: [], file: 'bench.vhd' }, bench2: { name: 'bench2', ports: [], file: 'src/bench2.vhd' } };
  const r = moduleParts(mods, { sources: { 'bench.circ.json': text, 'bench.vhd': text, 'src/bench2.vhd': other } });
  assert.deepEqual([r.defs.map((d) => d.type), r.skipped], [['module:bench2'], [{ module: 'bench', reason: BENCH_NOT_MODULE }, { module: 'benchv', reason: BENCH_NOT_MODULE }]]);
  // (placed in a circuit, on the bench itself: refused)
  const texts = { 'bench.circ.json': JSON.stringify(bench) };
  assert.equal(subCircuitRefusal('module:bench', newCircuit('xpto'), 'fpga/xpto.circ.json', texts, { inBench: false }), `bench: ${BENCH_NOT_MODULE}`);
  assert.equal(subCircuitRefusal('module:Bench', bench, 'bench.circ.json', texts), `Bench: ${BENCH_NOT_MODULE}`);
  // (a circuit holding one already: the Check's error, not a part missing)
  const m = normalizeCircuit({ ...newCircuit('xpto'), parts: [{ id: 'U1', type: 'module:bench', x: 0, y: 0 }] });
  const errs = checkCircuit(m, undefined, { bench: 'bench' }).filter((d) => d.severity === 'error').map((d) => d.message);
  assert.deepEqual(errs, [`U1 (bench): ${BENCH_NOT_MODULE}`]);
  assert.deepEqual(checkCircuit(m).filter((d) => d.severity === 'error').map((d) => d.message), ["U1: no part 'module:bench' in the library"]);
});
