// The devices of a bench's sub-circuits (#7716, core/bench-flatten.js): a board, a chip or an instrument inside a circuit
// the bench holds, at any depth, a device of the bench's System; a Library's sub-circuit placed several times, each
// placement's devices named after it; one elsewhere once only. Read through readBenchModel and projectBenchModel as the
// projects read their System.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenBench, circuitsByName } from '../core/bench-flatten.js';
import { readBenchModel } from '../core/bench-doc.js';
import { projectBenchModel } from '../core/project-bench-model.js';

const circ = (name, parts, cables) => ({ format: 'silinx-circuit', version: 1, name, parts, wires: [], ...(cables ? { cables } : {}) });
// a sub-circuit of a microcontroller board and a Terminal joined by a cable
const station = (name = 'station') => circ(name, [
  { id: 'X1', type: 'arduino-uno', x: 2, y: 3, label: 'uno' },
  { id: 'T1', type: 'terminal', x: 30, y: 3, label: 'term' },
  { id: 'R1', type: 'resistor', x: 10, y: 10 },
], [{ id: 'C1', a: 'uno.Serial', b: 'term.serial' }]);
const bench = (...parts) => circ('bench', parts);
const at = (id, type, x = 0, y = 0, label) => ({ id, type, x, y, ...(label ? { label } : {}) });
const nodeIds = (r) => r.system.nodes.map((n) => n.id);

test('a sub-circuit out of the Library: its devices the bench\'s, their names kept, its cable the bench\'s (#7716)', () => {
  const r = flattenBench(bench(at('F1', 'fpga-basys2', 0, 0, 'F1'), at('U1', 'module:station', 40, 20)), { 'src/station.circ.json': JSON.stringify(station()) });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.within, { uno: 'U1', term: 'U1' });
  assert.deepEqual(r.model.parts.map((p) => [p.id, p.label ?? null, p.x, p.y]), [['F1', 'F1', 0, 0], ['U1', null, 40, 20], ['U1_X1', 'uno', 42, 23], ['U1_T1', 'term', 70, 23]]);
  assert.deepEqual(r.model.cables, [{ id: 'U1_C1', a: 'uno.Serial', b: 'term.serial' }]);
});

test('a Library sub-circuit placed twice: each placement\'s devices, cables and folders its own, U1_uno and U2_uno (#7716)', () => {
  const r = flattenBench(bench(at('U1', 'module:station', 0, 0), at('U2', 'module:station', 0, 40)), { 'lib/station.circ.json': station() });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.within, { u1_uno: 'U1', u1_term: 'U1', u2_uno: 'U2', u2_term: 'U2' });
  assert.deepEqual(r.model.cables, [{ id: 'U1_C1', a: 'U1_uno.Serial', b: 'U1_term.serial' }, { id: 'U2_C1', a: 'U2_uno.Serial', b: 'U2_term.serial' }]);
  const sys = readBenchModel(JSON.stringify(bench(at('U1', 'module:station'), at('U2', 'module:station', 0, 40))), { project: 'p', circuits: { 'lib/station.circ.json': JSON.stringify(station()) } });
  assert.deepEqual(nodeIds(sys), ['U1_uno', 'U1_term', 'U2_uno', 'U2_term', 'bench']);
  // (each with its placement, #7716's rows: (Arduino Uno, in U1))
  assert.deepEqual(sys.system.nodes.map((n) => n.within ?? null), ['U1', 'U1', 'U2', 'U2', null]);
  assert.deepEqual(sys.system.nodes.map((n) => n.kind), ['mcu', 'terminal', 'mcu', 'terminal', 'circuit']);
});

test('a sub-circuit out of the Library placed twice: the second left out, said (#7716)', () => {
  const r = flattenBench(bench(at('U1', 'module:station'), at('U2', 'module:station', 0, 40)), { 'station.circ.json': station() });
  assert.deepEqual(r.warnings, ['U2: station holds devices and is placed already (U1): move it to the Library to place it again']);
  assert.deepEqual(Object.keys(r.within), ['uno', 'term']);
});

test('nested sub-circuits: a Library one in a Library one, its devices named after both placements (#7716)', () => {
  const rack = circ('rack', [at('U3', 'module:station', 5, 5), at('M1', 'mqtt-broker', 0, 0, 'mb')]);
  const r = flattenBench(bench(at('U1', 'module:rack', 100, 0)), { 'lib/rack.circ.json': rack, 'lib/station.circ.json': station() });
  assert.deepEqual(r.warnings, []);
  // (in the circuits' order: U3's devices, then the broker)
  assert.deepEqual(r.within, { u1_u3_uno: 'U1/U3', u1_u3_term: 'U1/U3', u1_mb: 'U1' });
  assert.deepEqual(r.model.parts.filter((p) => p.label).map((p) => [p.id, p.label, p.x, p.y]), [['U1_U3_X1', 'U1_U3_uno', 107, 8], ['U1_U3_T1', 'U1_U3_term', 135, 8], ['U1_M1', 'U1_mb', 100, 0]]);
  assert.deepEqual(r.model.cables, [{ id: 'U1_U3_C1', a: 'U1_U3_uno.Serial', b: 'U1_U3_term.serial' }]);
});

test('a sub-circuit with no device, or none at all: the bench as it is (#7716)', () => {
  const m = bench(at('F1', 'fpga-basys2', 0, 0, 'F1'), at('U1', 'module:logic'), at('U2', 'module:missing'));
  const r = flattenBench(m, { 'logic.circ.json': circ('logic', [at('G1', 'and2')]) });
  assert.equal(r.model, m);
  assert.deepEqual([r.within, r.warnings], [{}, []]);
  assert.equal(flattenBench(m).model, m);
});

test('a sub-circuit\'s device named as one on the bench: left out, said (#7716)', () => {
  const r = flattenBench(bench(at('X9', 'arduino-uno', 0, 0, 'uno'), at('U1', 'module:station')), { 'station.circ.json': station() });
  assert.deepEqual(r.warnings, ['U1: a device named uno is on the bench already: U1\'s left out']);
  assert.deepEqual(r.within, { term: 'U1' });
});

test('a circuit holding itself, through another: never followed round (#7716)', () => {
  const a = circ('a', [at('X1', 'arduino-uno', 0, 0, 'uno'), at('U9', 'module:b')]), b = circ('b', [at('U8', 'module:a')]);
  const r = flattenBench(bench(at('U1', 'module:a')), { 'a.circ.json': a, 'b.circ.json': b });
  assert.deepEqual(r.within, { uno: 'U1' });
  assert.deepEqual(r.warnings, []);
});

test('the project\'s circuits by name: a Library\'s marked, an unreadable one and a non-circuit left out (#7716)', () => {
  assert.deepEqual(Object.entries(circuitsByName({ 'lib/s.circ.json': station('S'), 'x.circ.json': '{', 'a.fsm.json': '{}', 'src/t.circ.json': JSON.stringify(station('t')) }))
    .map(([k, v]) => [k, v.path, v.lib]), [['s', 'lib/s.circ.json', true], ['t', 'src/t.circ.json', false]]);
});

test('a project\'s System: its bench\'s sub-circuits\' devices among its nodes when its circuits are read, each where it is (#7716)', async () => {
  const texts = { 'bench.circ.json': JSON.stringify(bench(at('F1', 'fpga-basys2', 0, 0, 'F1'), at('U1', 'module:station'))) };
  // (read as the stores read it, its bench's devices its circuits' too, #7925: not its kind)
  const { projectFromBench } = await import('../core/device-settings.js');
  const pj = { name: 'p', onBench: projectFromBench({ name: 'p' }, texts['bench.circ.json'], { 'src/station.circ.json': JSON.stringify(station()) }).onBench };
  assert.deepEqual(pj.onBench.map((d) => d.kind), ['fpga', 'mcu', 'instrument']);
  const files = ['silinx.json', 'bench.circ.json', 'src/station.circ.json'];
  assert.deepEqual(projectBenchModel(pj, { files, texts }).model.nodes.map((n) => n.id), ['F1', 'bench']);
  const full = { ...texts, 'src/station.circ.json': JSON.stringify(station()) };
  assert.deepEqual(projectBenchModel(pj, { files, texts: full }).model.nodes.map((n) => [n.id, n.within ?? null]), [['F1', null], ['uno', 'U1'], ['term', 'U1'], ['bench', null]]);
  // (the Design pane's and project_info's nodes the same, #7716)
  const { projectDeviceInfo } = await import('../core/project-device-info.js');
  assert.deepEqual(projectDeviceInfo(pj, { files, texts: full }).nodes.map((n) => [n.id, n.within ?? null]), [['F1', null], ['uno', 'U1'], ['term', 'U1'], ['bench', null]]);
});

test('#7716 a circuit holding devices placed: never in a device\'s circuit; out of the Library once, in no Library circuit; a Library one anywhere on the bench', async () => {
  const { subCircuitRefusal } = await import('../core/bench-flatten.js');
  const circuits = { 'src/station.circ.json': station(), 'lib/kit.circ.json': station('kit'), 'src/logic.circ.json': circ('logic', [at('G1', 'and2')]) };
  const empty = (name) => circ(name, []);
  // (a device's circuit: none of them)
  assert.equal(subCircuitRefusal('module:kit', empty('c'), 'basys2/src/c.circ.json', circuits, { inBench: false }), "kit: it holds devices, which a device's circuit holds none of (c.circ.json)");
  // (out of the Library: once in the project, in no Library circuit)
  assert.equal(subCircuitRefusal('module:station', empty('bench'), 'bench.circ.json', circuits), null);
  assert.equal(subCircuitRefusal('module:station', bench(at('U1', 'module:station')), 'bench.circ.json', circuits),
    'station: it holds devices and is placed already (U1 in bench.circ.json): move it to the Library to place it again');
  assert.equal(subCircuitRefusal('module:station', empty('rack'), 'src/rack.circ.json', { ...circuits, 'bench.circ.json': bench(at('U1', 'module:station')) }),
    'station: it holds devices and is placed already (U1 in bench.circ.json): move it to the Library to place it again');
  assert.equal(subCircuitRefusal('module:station', empty('shelf'), 'lib/shelf.circ.json', circuits),
    'station: it holds devices and is not in the Library: a Library circuit places it once for each of its placements; move it to the Library first');
  // (a Library one: as many times as wanted, in a Library circuit too)
  for (const p of ['bench.circ.json', 'src/rack.circ.json', 'lib/shelf.circ.json']) assert.equal(subCircuitRefusal('module:kit', bench(at('U1', 'module:kit')), p, circuits), null, p);
  // (a circuit with no device, another module, another part: no rule)
  assert.deepEqual(['module:logic', 'module:missing', 'led'].map((t) => subCircuitRefusal(t, bench(at('U1', t)), 'basys2/src/c.circ.json', circuits, { inBench: false })), [null, null, null]);
});

test('#7716 #5202 a release\'s single device counted on the flattened bench: a sub-circuit\'s devices, a Library one\'s each placement', async () => {
  const { benchDeviceCount } = await import('../core/bench-flatten.js');
  const { partRefusal } = await import('../core/mode-parts.js');
  const { setBuildChannel, buildChannel } = await import('../core/build-channel.js');
  const one = (name) => circ(name, [at('X1', 'arduino-uno', 0, 0, 'uno')]);
  const circuits = { 'bench.circ.json': bench(), 'src/station.circ.json': one('station'), 'lib/kit.circ.json': one('kit'), 'src/empty.circ.json': circ('empty', []) };
  // (the bench empty: its first device anywhere; a circuit holding one placed once)
  assert.equal(benchDeviceCount('arduino-uno', bench(), 'bench.circ.json', circuits), 1);
  assert.equal(benchDeviceCount('module:station', bench(), 'bench.circ.json', circuits), 1);
  assert.equal(benchDeviceCount('arduino-uno', circ('empty', []), 'src/empty.circ.json', circuits), 1);
  // (a second: a board beside a placed station, a Library kit placed twice, a board in a placed circuit, one in a circuit
  // not placed beside the bench's)
  assert.equal(benchDeviceCount('arduino-uno', bench(at('U1', 'module:station')), 'bench.circ.json', circuits), 2);
  assert.equal(benchDeviceCount('module:kit', bench(at('U1', 'module:kit')), 'bench.circ.json', circuits), 2);
  const placed = { ...circuits, 'bench.circ.json': bench(at('U1', 'module:station')) };
  assert.equal(benchDeviceCount('terminal', one('station'), 'src/station.circ.json', placed), 2);
  assert.equal(benchDeviceCount('arduino-uno', circ('empty', []), 'src/empty.circ.json', placed), 2);
  const was = buildChannel();
  setBuildChannel('release');
  try {
    const why = (title) => `${title}: a second device makes a multi-device project: A bench of several devices is not in this release yet: it is in the development build (the site's dev/) until it is stable.`;
    assert.equal(partRefusal('module:kit', bench(at('U1', 'module:kit')), 'bench.circ.json', { devices: 2 }), why('module:kit'));
    assert.equal(partRefusal('chip:atmega328p-pdip28', bench(at('U1', 'module:station')), 'bench.circ.json', { devices: 2 }), why('ATMEGA328P PDIP28'));
    assert.equal(partRefusal('module:station', bench(), 'bench.circ.json', { devices: 1 }), null);
    assert.equal(partRefusal('led', bench(at('U1', 'module:station')), 'bench.circ.json', { devices: 1 }), null);
  } finally { setBuildChannel(was); }
});
