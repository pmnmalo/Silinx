// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The stimuli drawn on the modules of several devices (#11308, core/stimuli-place.js): two devices' modules of one name each
// keep their own; a project of before, whose stimuli are kept by the name alone, is read as it is; a module renamed, moved,
// copied, its device renamed or removed takes its own with it and leaves the others'; a drawing's signal renamed in them
// (#11528). On the model alone, then over the server's store and the MCP's tools. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { stimuliFollow, stimuliMoved, stimuliOf, stimuliWith, stimuliWithout } from '../core/stimuli-place.js';
import { stimuliRenamed } from '../core/stimuli.js';
import { severalDevices } from '../core/project-devices.js';

const tmp = await scratchEnv('silinx-stimuli-place-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { ok } = mcpTools(handle);

const GATE = 'module gate(input a, output y);\n  assign y = a;\nendmodule\n';
const AA = 'aa/src/gate.v', BB = 'bb/src/gate.v';
const m = (n) => ({ version: 1, cycles: n, inputs: { a: ['1'] }, expected: { y: [null] } });
// a project of the devices `ids`, each Basys2 with a module gate, its stimuli `stimuli`
async function bench(name, ids, stimuli = {}) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ids.map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const id of ids) await ok('write_file', { project: name, path: `${id}/src/gate.v`, text: GATE });
  await P.updateProject(name, (p) => ({ ...p, stimuli }));
  return () => P.readProject(name);
}
const kept = async (read) => (await read()).stimuli;

test('#11308 each device\'s module of a name has its own stimuli; those of a project of before are read by every one of the name', async () => {
  const pj = await (await bench('own', ['aa', 'bb'], { gate: m(1) }))();
  assert.equal(severalDevices(pj), true);
  assert.deepEqual([stimuliOf(pj, 'gate', AA), stimuliOf(pj, 'gate', BB), stimuliOf(pj, 'gate', null), stimuliOf(pj, 'other', AA)], [m(1), m(1), m(1), null]);
  // (aa's drawn: bb's as they were; then bb's)
  pj.stimuli = stimuliWith(pj, 'gate', AA, m(2), { shared: true });
  assert.deepEqual(pj.stimuli, { gate: m(1), 'aa/gate': m(2) });
  assert.deepEqual([stimuliOf(pj, 'gate', AA), stimuliOf(pj, 'gate', BB)], [m(2), m(1)]);
  pj.stimuli = stimuliWith(pj, 'gate', BB, m(3), { shared: true });
  assert.deepEqual([stimuliOf(pj, 'gate', AA), stimuliOf(pj, 'gate', BB)], [m(2), m(3)]);
  // (a name no other place has: the ones kept by the name are its own, now its place's)
  assert.deepEqual(stimuliWith({ ...pj, stimuli: { gate: m(1), x: m(9) } }, 'gate', AA, m(2)), { x: m(9), 'aa/gate': m(2) });
  // the bench's and the Library's; none any more
  assert.deepEqual(Object.keys(stimuliWith({ ...pj, stimuli: {} }, 'gate', 'src/gate.fsm.json', m(1))), ['bench/gate']);
  assert.deepEqual(Object.keys(stimuliWith({ ...pj, stimuli: {} }, 'gate', 'lib/gate.v', m(1))), ['lib/gate']);
  assert.deepEqual(stimuliWith(pj, 'gate', AA, null, { shared: true }), { gate: m(1), 'bb/gate': m(3) });
});

test('#11308 a project of one device keeps its stimuli by the module\'s name, as before', async () => {
  await P.createProject({ name: 'one', template: 'gates-fpga' });
  const pj = await P.readProject('one'), file = 'basys2/src/gates.sch.json';
  assert.deepEqual([severalDevices(pj), Object.keys(pj.stimuli)], [false, ['gates']]);
  assert.equal(stimuliOf(pj, 'gates', file), pj.stimuli.gates);
  assert.deepEqual(stimuliWith(pj, 'gates', file, m(2)), { gates: m(2) });
  // (the bench or the Library with a module of its name too: its own; left with one place, its own still)
  assert.deepEqual(Object.keys(stimuliWith(pj, 'gates', file, m(2), { shared: true })), ['gates', 'basys2/gates']);
  assert.deepEqual(stimuliWith({ ...pj, stimuli: { 'basys2/gates': m(1) } }, 'gates', file, m(2)), { 'basys2/gates': m(2) });
});

test('#11308 stimuli of other shapes, and none, are left as they are', () => {
  for (const s of [undefined, null, 5, []]) {
    assert.equal(stimuliMoved(s, 'aa', 'cc'), s);
    assert.equal(stimuliWithout(s, 'aa'), s);
  }
  assert.equal(stimuliOf({}, 'gate', AA), null);
  assert.equal(stimuliOf({ stimuli: {} }, 'constructor', AA), null);
  const pj = { stimuli: { x: m(1) } };
  assert.equal(stimuliFollow(pj, { module: 'gate', file: AA }, { module: 'nand1', file: AA }), pj.stimuli);
});

test('#11308 a module renamed takes its own stimuli, another device\'s of the name keeping its; from a project of before too', async () => {
  const own = await bench('ren', ['aa', 'bb'], { 'aa/gate': m(2), 'bb/gate': m(3) });
  await ok('rename_module', { project: 'ren', module: 'gate', to: 'inv', node: 'aa' });
  assert.deepEqual(await kept(own), { 'aa/inv': m(2), 'bb/gate': m(3) });
  const old = await bench('renold', ['aa', 'bb'], { gate: m(1) });
  await ok('rename_module', { project: 'renold', module: 'gate', to: 'inv', node: 'aa' });
  assert.deepEqual(await kept(old), { gate: m(1), 'aa/inv': m(1) });
  await ok('rename_module', { project: 'renold', module: 'gate', to: 'buf1' });
  assert.deepEqual(await kept(old), { 'aa/inv': m(1), 'bb/buf1': m(1) });
});

test('#11308 a module moved to another device, to the Library, and duplicated, its stimuli with it', async () => {
  const read = await bench('mov', ['aa', 'bb'], { 'aa/gate': m(2), 'bb/gate': m(3) });
  await ok('rename_module', { project: 'mov', module: 'gate', to: 'inv', node: 'aa' });
  await ok('move_module', { project: 'mov', module: 'inv', to: 'bb' });
  assert.deepEqual(await kept(read), { 'bb/gate': m(3), 'bb/inv': m(2) });
  await ok('move_to_library', { project: 'mov', module: 'inv' });
  assert.deepEqual(await kept(read), { 'bb/gate': m(3), 'lib/inv': m(2) });
  await ok('rename_file', { project: 'mov', from: BB, to: 'bb/src/gate2.v', copy: true });
  assert.deepEqual(await kept(read), { 'bb/gate': m(3), 'lib/inv': m(2), 'bb/gate2': m(3) });
});

test('#11308 a device renamed, its modules\' stimuli with it; a device\'s folder deleted, its own only', async () => {
  const read = await bench('dev', ['aa', 'bb'], { 'aa/gate': m(2), 'bb/gate': m(3), aa: m(4) });
  await ok('edit_circuit', { project: 'dev', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', label: 'cc' }] });
  assert.ok((await P.fileTree('dev')).includes('cc/src/gate.v'));
  assert.deepEqual(await kept(read), { 'cc/gate': m(2), 'bb/gate': m(3), aa: m(4) });
  assert.deepEqual(stimuliWithout(await kept(read), 'cc'), { 'bb/gate': m(3), aa: m(4) });
  assert.deepEqual(stimuliWithout({ 'aa/src': m(1) }, 'aa/src'), { 'aa/src': m(1) });
  await P.deleteFile('dev', 'cc');
  assert.deepEqual(await kept(read), { 'bb/gate': m(3), aa: m(4) });
});

test('#11528 a drawing\'s input, output and clock renamed in the stimuli drawn on it, one device\'s alone', async () => {
  const st = { version: 1, clock: 'clk', cycles: 2, inputs: { go: ['1', '0'] }, expected: { led: ['0', '1'] } };
  assert.deepEqual(stimuliRenamed(st, 'go', 'run'), { ...st, inputs: { run: ['1', '0'] } });
  assert.deepEqual(stimuliRenamed(st, 'led', 'lamp'), { ...st, expected: { lamp: ['0', '1'] } });
  assert.deepEqual(stimuliRenamed(st, 'clk', 'ck'), { ...st, clock: 'ck' });
  assert.equal(stimuliRenamed(st, 'cycles', 'x'), st);
  const read = await bench('sig', ['aa', 'bb'], { blink: st });
  const FSM = { name: 'blink', lang: 'vhdl', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'led', width: 1, default: '0' }],
    states: [{ id: 'a', name: 'A', x: 100, y: 100, outputs: {} }, { id: 'b', name: 'B', x: 300, y: 100, outputs: { led: '1' } }],
    transitions: [{ id: 't1', from: 'a', to: 'b', cond: 'go' }, { id: 't2', from: 'b', to: 'a', cond: '!go' }], initial: 'a' };
  for (const id of ['aa', 'bb']) await ok('write_file', { project: 'sig', path: `${id}/src/blink.fsm.json`, text: JSON.stringify(FSM) });
  await ok('rename_signal', { project: 'sig', file: 'aa/src/blink.fsm.json', from: 'go', to: 'run' });
  assert.deepEqual(await kept(read), { blink: st, 'aa/blink': { ...st, inputs: { run: ['1', '0'] } } });
});
