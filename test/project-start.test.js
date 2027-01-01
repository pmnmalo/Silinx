// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a new project starts with (#6906's phase 2; #7925 A3: no mode nor profile, core/project-start.js): a circuit, a
// single device or multi-device (#7892: no kind of project); multi-device not in a release (#5202); a start that is none,
// or not in this build, refused with its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isAnalogCircuit } from '../core/circuit-analog.js';
import { normalizeCircuit } from '../core/circuit.js';
import { CIRCUIT_ORDER, SIM_ORDER, EXAMPLE_ORDER, PROCESSOR_ORDER, SYSTEM_ORDER, exampleCircuitType } from '../core/examples.js';
import { STARTS, START_IDS, CIRCUIT_TYPES, CIRCUIT_TYPE_IDS, circuitTypeRefusal, createRefusal, startById, startRefusal, requestStart, noDeviceStart, multiStart } from '../core/project-start.js';
import { newProjectJson } from '../core/project-defaults.js';
import { noDevice } from '../core/project-devices.js';


test('#7925 the starts: circuit, single, multi, each its card\'s name and words', () => {
  assert.deepEqual(START_IDS, ['circuit', 'single', 'multi']);
  assert.deepEqual(STARTS.map((s) => [s.id, s.label, s.short]), [
    ['circuit', 'Circuit', 'no device'],
    ['single', 'Single device', 'one device, the default'],
    ['multi', 'Multi-device', 'devices linked'],
  ]);
  for (const s of STARTS) assert.ok(s.about.length > 40, s.id);
  assert.ok(Object.isFrozen(STARTS));
  assert.equal(startById('single'), STARTS[1]);
  for (const id of ['board', 'system', 'mode', '', null, undefined]) assert.equal(startById(id), null, String(id));
});

test('startRefusal: no such start refused, multi-device too in every build (#9159); the project each start makes', () => {
  assert.deepEqual(START_IDS.map(startRefusal), [null, null, null]);
  // (the project each makes: a circuit no device on its bench, a multi-device one its bench empty till its devices are placed)
  assert.deepEqual(START_IDS.map((start) => newProjectJson('p', { start }).onBench), [[], undefined, []]);
  assert.deepEqual([null, 'single', 'circuit', 'multi'].map((start) => [noDevice(newProjectJson('p', { start })), noDeviceStart(start), multiStart(start)]),
    [[false, false, false], [false, false, false], [true, true, false], [true, false, true]]);   // (multi-device: its bench empty till its devices are placed)
  assert.equal(startRefusal('board'), 'no start \'board\' (the starts: circuit, single, multi)');
  assert.equal(startRefusal(undefined), 'no start \'undefined\' (the starts: circuit, single, multi)');
  for (const old of ['design', 'fpga', 'system', 'embedded', 'logic']) assert.equal(startRefusal(old), `no start '${old}' (the starts: circuit, single, multi)`, `${old}: a kind of before, no start`);
});

// #7892: a request to make a project asks its start alone; kind, its older name (#8645), no longer taken: POST
// /api/projects and the browser edition's store read it so (requestStart)
test('#7892 requestStart: start; kind no longer taken; no such start refused', () => {
  assert.deepEqual(['circuit', 'single', 'multi'].map((start) => requestStart({ start })), [{ start: 'circuit' }, { start: 'single' }, { start: 'multi' }]);
  assert.deepEqual([requestStart(), requestStart({}), requestStart({ start: null, kind: null }), requestStart({ start: '' })], [{ start: null }, { start: null }, { start: null }, { start: null }]);
  const KIND = { error: 'kind: no longer taken: give start (circuit, single, multi)' };
  for (const kind of ['design', 'system', 'fpga', 'logic']) assert.deepEqual(requestStart({ kind }), KIND, kind);
  assert.deepEqual(requestStart({ start: 'circuit', kind: 'design' }), KIND);
  assert.deepEqual(requestStart({ start: 'board' }), { error: "no start 'board' (the starts: circuit, single, multi)" });
});

test('#7892 no kind of project left: its names gone from project-start.js, its cards and starts no kind', async () => {
  const S = await import('../core/project-start.js');
  for (const n of ['DESIGN_KIND', 'SYSTEM_KIND', 'newSystemKind', 'newFpgaKind', 'startKind', 'requestKind']) assert.equal(n in S, false, n);
  for (const s of STARTS) assert.equal('kind' in s, false, s.id);
});

test('#7892 core/project-kind.js moved: its names in project-start.js (a new project\'s rules) and project-devices.js (a bench with no device), devicesInFoldersOf in devices-in-folders.js, the module gone; New Project\'s modules renamed', async () => {
  const S = await import('../core/project-start.js'), D = await import('../core/project-devices.js');
  for (const n of ['SYSTEM_EXAMPLES', 'createRefusal', 'boardRefusal', 'asSystemProject', 'circuitExample', 'asDesignProject']) assert.equal(n in S, true, n);
  for (const n of ['systemOnBench', 'ownBench', 'DESIGN_ONLY_MESSAGES']) assert.equal(n in D, true, n);
  assert.equal(typeof (await import('../core/devices-in-folders.js')).devicesInFoldersOf, 'function');
  for (const f of ['core/project-kind.js', 'web/js/project-kind-step.js', 'web/js/project-kind-ui.js', 'web/js/project-kind-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), false, f);
  for (const f of ['web/js/project-start-step.js', 'web/js/project-start-ui.js', 'web/js/project-device-flag.js']) assert.equal(fs.existsSync(new URL(`../${f}`, import.meta.url)), true, f);
});

// #12125: the Circuit card's own choice
test('#12125 the Circuit Types: digital, the first, and analog; each Circuit example of examples/ of exactly one, its bench saying which', async () => {
  assert.deepEqual(CIRCUIT_TYPES, [{ id: 'digital', label: 'Digital' }, { id: 'analog', label: 'Analog' }]);
  assert.deepEqual(CIRCUIT_TYPE_IDS, ['digital', 'analog']);
  // (the folders, not the lists: a new example left out of both fails here)
  const at = new URL('../examples/', import.meta.url), dirs = fs.readdirSync(at).filter((n) => n.endsWith('-circuit')).sort();
  assert.deepEqual(dirs, [...CIRCUIT_ORDER].sort());
  const of = (type) => dirs.filter((n) => exampleCircuitType(n) === type);
  assert.deepEqual(of('digital'), ['blinky-circuit', 'breadboard-circuit', 'gates-circuit', 'lock-circuit', 'stopwatch-circuit', 'traffic-circuit']);
  assert.deepEqual(of('analog'), ['debounce-circuit', 'ladder-circuit', 'nightlight-circuit', 'oscillator-circuit', 'pwm-circuit', 'rc-circuit']);
  assert.equal(new Set(CIRCUIT_ORDER).size, CIRCUIT_ORDER.length, 'none in both');
  for (const n of dirs) {
    const f = new URL(`${n}/bench/bench.circ.json`, at);
    const analog = fs.existsSync(f) && isAnalogCircuit(normalizeCircuit(JSON.parse(fs.readFileSync(f, 'utf8'))));
    assert.equal(exampleCircuitType(n), analog ? 'analog' : 'digital', n);
  }
  assert.deepEqual(SIM_ORDER.map(exampleCircuitType), SIM_ORDER.map(() => 'digital'));
  assert.deepEqual([...EXAMPLE_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_ORDER, 'empty', undefined].filter((n) => exampleCircuitType(n) !== null), []);
});

test('#12125 a Circuit Type refused: none of them, another start, an example of the other type; none asked, as before', () => {
  for (const s of [...START_IDS, null, undefined]) assert.equal(circuitTypeRefusal(s), null, String(s));
  assert.deepEqual(CIRCUIT_TYPE_IDS.map((t) => circuitTypeRefusal('circuit', t)), [null, null]);
  for (const t of ['mixed', '', 'Analog', {}]) assert.equal(circuitTypeRefusal('circuit', t), `no circuit type '${t}' (the circuit types: digital, analog)`);
  for (const s of ['single', 'multi', null]) assert.equal(createRefusal(s, 'empty', 'analog'), 'circuit type analog: a circuit\'s alone (start circuit)', String(s));
  assert.deepEqual([createRefusal('circuit', 'empty', 'analog'), createRefusal('circuit', 'rc-circuit', 'analog'), createRefusal('circuit', 'isqrt-sim', 'digital'), createRefusal('circuit', 'rc-circuit')], [null, null, null, null]);
  assert.equal(createRefusal('circuit', 'rc-circuit', 'digital'), 'rc-circuit is an example of circuit type analog, not digital');
  assert.equal(createRefusal('circuit', 'isqrt-sim', 'analog'), 'isqrt-sim is an example of circuit type digital, not analog');
  // (an example no circuit starts from: that said first)
  assert.match(createRefusal('circuit', 'blinky-fpga', 'analog'), /^a circuit starts empty or from a Circuit or simulation-only example/);
});
