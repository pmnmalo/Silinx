// A device's logic analyzer's settings on the bench (#11281): on its part, beside its constraints, alone or of several; read and
// written, renamed with it, copied into the build of its own device alone; a project of before, its silinx.json's settings, moved
// onto its part as it opens; what is not a logic analyzer's settings left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { changeNode } from '../core/bench-edit.js';
import { captureOf, keptCaptures } from '../core/capture-settings.js';
import { captureOf as before } from '../core/project-json.js';
import { benchFromProject, benchSettingsKey, projectFromBench } from '../core/device-settings.js';
import { nodeProject } from '../core/bench-fpga-project.js';
import { buildRecord, staleness } from '../core/bench-plan.js';
import { devicesMoved } from '../web/js/api-local-moves.js';
import { deviceMoves } from '../core/bench-device-moves.js';

const CAP = { probes: ['count'], clock: 'clk', depth: 64, pre: 4, trigger: { combine: 'and', conditions: [{ probe: 'count', op: '=', value: '3' }] } };
const OTHER = { ...CAP, depth: 128 };
const part = (label, more = {}) => ({ id: `F_${label}`, type: 'fpga-basys2', x: 0, y: 0, label, module: 'top', constraints: `${label}/top.ucf`, ...more });
const benchOf = (...parts) => JSON.stringify({ name: 'bench', parts, wires: [] });

test('#11281 on the part: kept by the circuit\'s and the System\'s normal forms, left out when it is none or not one', () => {
  assert.equal(before, captureOf, 'one check, for silinx.json and the bench');
  assert.deepEqual(normalizeCircuit({ parts: [part('aa', { capture: CAP })], wires: [] }).parts[0].capture, CAP);
  const node = (capture) => normalizeSystem({ nodes: [{ id: 'aa', kind: 'fpga', board: 'basys2', module: 'top', capture }] }).nodes[0];
  assert.deepEqual(node(CAP).capture, CAP);
  for (const bad of [undefined, null, {}, 'count', { probes: 'count' }, { ...CAP, depth: -1 }, { ...CAP, trigger: { conditions: [{}] } }]) assert.equal('capture' in node(bad), false, JSON.stringify(bad));
});

test('#11281 changed, cleared and refused as a field of its device; renamed with it', () => {
  const sys = normalizeSystem({ nodes: ['aa', 'bb'].map((id) => ({ id, kind: 'fpga', board: 'basys2', module: 'top' })) });
  const set = changeNode(sys, 'aa', { capture: CAP }).system;
  assert.deepEqual(set.nodes.map((n) => n.capture), [CAP, undefined]);
  assert.deepEqual(changeNode(set, 'aa', { id: 'cc' }).system.nodes.map((n) => [n.id, n.capture]), [['cc', CAP], ['bb', undefined]]);
  assert.equal('capture' in changeNode(set, 'aa', { capture: null }).system.nodes[0], false);
  assert.deepEqual(changeNode(set, 'aa', { capture: { depth: 4 } }), { error: 'aa: its capture is not a logic analyzer\'s settings' });
});

test('#11281 a device alone: its settings its part\'s, out of silinx.json, read back; cleared by null; kept when a write says none', () => {
  const pj = projectFromBench({ version: 7, files: [] }, benchOf(part('aa')));
  const w = benchFromProject({ ...pj, capture: CAP }, benchOf(part('aa')));
  assert.deepEqual(['capture' in w.json, JSON.parse(w.bench).parts[0].capture], [false, CAP]);
  const back = projectFromBench(w.json, w.bench);
  assert.deepEqual(back.capture, CAP);
  assert.notEqual(benchSettingsKey(w.bench), benchSettingsKey(benchOf(part('aa'))), 'part of the project\'s revision');
  const { capture: _, ...without } = back;
  assert.equal(benchFromProject(without, w.bench).bench, null);
  assert.equal('capture' in JSON.parse(benchFromProject({ ...back, capture: null }, w.bench).bench).parts[0], false);
  // (a second device placed: each part its own)
  const two = benchOf(...JSON.parse(w.bench).parts, part('bb'));
  assert.equal('capture' in projectFromBench(w.json, two), false, 'the project has none of its own');
});

test('#11281 each device\'s build has its own, never another\'s nor the project\'s of before; a change puts it out of date', () => {
  const aa = { id: 'aa', kind: 'fpga', board: 'basys2', module: 'top', capture: CAP }, bb = { id: 'bb', kind: 'fpga', board: 'basys2', module: 'top' };
  const pj = { name: 'p', files: [], capture: OTHER };
  assert.deepEqual([nodeProject(pj, aa, 'aa/top.ucf').capture, nodeProject(pj, bb, 'bb/top.ucf').capture], [CAP, undefined]);
  const rec = buildRecord(aa, [], {});
  assert.equal(staleness(aa, rec, [], {}), null);
  assert.equal(staleness({ ...aa, capture: OTHER }, rec, [], {}), 'its logic analyzer changed since its last build');
  assert.equal(staleness({ ...aa, capture: undefined }, rec, [], {}), 'its logic analyzer changed since its last build');
  // (a record of before, with none, still up to date)
  assert.equal(staleness(bb, { node: { kind: 'fpga', board: 'basys2', module: 'top' }, sources: {} }, [], {}), null);
});

test('#11281 the captures a session keeps: each project\'s by its file; a file named as what every object has is none; renamed with it', () => {
  const k = keptCaptures();
  k.keep('p', 'build/capture.json', 'one'); k.keep('p', 'build/nodes/aa/capture.json', 'aa');
  assert.deepEqual(['build/capture.json', 'build/nodes/aa/capture.json', 'constructor', 'toString', '__proto__', 'top.v'].map((f) => k.read('p', f)), ['one', 'aa', null, null, null, null]);
  assert.equal(k.read('q', 'constructor'), null);
  k.rename('p', 'q');
  assert.deepEqual([k.read('p', 'build/capture.json'), k.read('q', 'build/capture.json')], [null, 'one']);
});

test('#11281 a session\'s captures follow their devices: two names swapped, one taken off, one placed under a name of before; the project\'s own stays', async () => {
  const k = keptCaptures(), at = (n) => `build/nodes/${n}/capture.json`, all = (...n) => n.map((x) => k.read('p', at(x)));
  const store = { renamePath: async () => { throw Object.assign(new Error('none'), { status: 404 }); }, removePath: async () => {}, readText: async () => null, load: async () => ({ files: {} }) };
  const moved = (m) => devicesMoved('p', m, { store, captures: k, serials: { read: () => ({}), write: () => {} } });
  const moves = (was, now) => deviceMoves(benchOf(...was), benchOf(...now));
  await moved(moves([part('aa')], [{ ...part('aa'), label: 'cc' }]));   // (none kept: nothing)
  assert.deepEqual(all('aa', 'cc'), [null, null]);
  k.keep('p', 'build/capture.json', 'one'); k.keep('p', at('aa'), 'A'); k.keep('p', at('bb'), 'B');
  await moved(moves([part('aa'), part('bb')], [{ ...part('aa'), label: 'bb' }, { ...part('bb'), label: 'aa' }]));
  assert.deepEqual(all('aa', 'bb'), ['B', 'A']);
  await moved(moves([part('aa'), part('bb')], [{ ...part('aa'), label: 'left' }, { ...part('aa'), id: 'new' }]));
  assert.deepEqual([...all('aa', 'bb', 'left'), k.read('p', 'build/capture.json')], [null, null, 'B', 'one']);
});
