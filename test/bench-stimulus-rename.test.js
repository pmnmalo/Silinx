// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device or a terminal renamed is renamed in the project's stimulus files (#10016, core/bench-stimulus-rename.js): the text
// alone, then every rename that a stimulus follows: the MCP's edit_circuit and change_device, their run after it as before;
// a name corrected as the project opens; the browser edition's store, and a write that fails, all taken back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { renamedStimulus, stimuliRenamed } from '../core/bench-stimulus-rename.js';
import { renameSettingsIn } from '../core/project-entries.js';
import { openMigration } from '../core/project-open.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-stimulus-rename-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const ok = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
const BENCH = 'bench.circ.json';
const file = (o) => JSON.stringify({ format: 'silinx-stimulus', version: 1, ...o });
const partOf = async (name, label) => JSON.parse(await P.readFile(name, BENCH)).parts.find((p) => String(p.label || p.id) === label);
const rename = async (name, from, to) => ok('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'set', id: (await partOf(name, from)).id, label: to }] });

test('#10016 renamedStimulus: nodes, terminals and a board\'s own terminal follow; the rest of the text as it was written', () => {
  const text = `{ "format": "silinx-stimulus", "version": 1,
  "controls": [{ "node": "uno", "control": "D2", "value": 1, "at_ns": 100 },   { "node":"bench", "control": "uno", "on": true }],
  "type": [{ "terminal": "pc", "text": "\\"node\\": \\"uno\\" uno pc" }, { "terminal": "uno.usb", "text": "uno" }],
  "expect": [{ "node" : "uno2", "pin": "uno" }, { "terminal": "uno.usb", "text": "pc" }], "note": "uno" }\n`;
  assert.equal(renamedStimulus(text, [{ from: 'uno', to: 'avr' }, { from: 'pc', to: 'host' }]), text
    .replace('{ "node": "uno", "control": "D2"', '{ "node": "avr", "control": "D2"').replace('"terminal": "pc"', '"terminal": "host"').replaceAll('"uno.usb"', '"avr.usb"'));
  // (two that take each other's names: at once)
  const two = file({ controls: [{ node: 'a', control: 'D2' }, { node: 'b', control: 'D3' }] });
  assert.deepEqual(JSON.parse(renamedStimulus(two, [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }])).controls.map((c) => c.node), ['b', 'a']);
  // (a name written with an escape: the file made again, its names right)
  const escaped = file({ controls: [{ node: 'uno', control: 'D2' }] }).replace('"uno"', '"\\u0075no"');
  assert.deepEqual(JSON.parse(renamedStimulus(escaped, [{ from: 'uno', to: 'avr' }])), JSON.parse(file({ controls: [{ node: 'avr', control: 'D2' }] })));
  // (a key of the same name elsewhere is no step's: kept)
  const extra = file({ about: { node: 'uno' }, controls: [{ node: 'uno' }, null, 'uno', { node: 3 }] });
  assert.deepEqual(JSON.parse(renamedStimulus(extra, [{ from: 'uno', to: 'avr' }])), JSON.parse(file({ about: { node: 'uno' }, controls: [{ node: 'avr' }, null, 'uno', { node: 3 }] })));
});

test('#10016 renamedStimulus: nothing to write for a name it has not, a file that is no stimulus or of a later version', async () => {
  const uno = [{ from: 'uno', to: 'avr' }], step = { controls: [{ node: 'uno', control: 'D2' }] };
  for (const t of [file({ controls: [{ node: 'uno2' }], type: [{ terminal: 'pc' }] }), file({}), '{ not JSON', '{}', 'null', '[]', file({ controls: 'uno' }), file({ ...step, version: 2 })]) assert.equal(renamedStimulus(t, uno), null, t);
  assert.equal(renamedStimulus(file(step), []), null);
  const files = { 'a.stim.json': file(step), 'uno/b.stim.json': file({}), 'c.json': file(step) }, read = [];
  assert.deepEqual(await stimuliRenamed(Object.keys(files), async (f) => { read.push(f); return files[f]; }, uno), [{ path: 'a.stim.json', text: file(step).replace('uno', 'avr') }]);
  assert.deepEqual(read, ['a.stim.json', 'uno/b.stim.json']);
});

test('#10016 edit_circuit and change_device: the example\'s stimulus follows its micro:bit\'s name, and its run is as before', async () => {
  await ok('new_project_from_example', { example: 'uart-microbit', name: 'M1' });
  // (with what its terminal has received: the example's has no assertion)
  const o = JSON.parse(await P.readFile('M1', 'uart.stim.json'));
  await P.writeFile('M1', 'uart.stim.json', JSON.stringify({ ...o, expect: [{ terminal: 'microbit.repl', text: 'Hello from Silinx!', at_ns: 1000000000 }, { terminal: 'microbit.repl', text: 'Hi', at_ns: 1000000000 }] }, null, 2));
  const had = await P.readFile('M1', 'uart.stim.json'), first = (await ok('simulate', { project: 'M1' })).data;
  assert.deepEqual([first.assertions.passed.length, first.assertions.failed], [2, []]);
  const r = await rename('M1', 'microbit', 'bit');
  assert.doesNotMatch(r.text, /WARNING|ERROR/);
  assert.equal(await P.readFile('M1', 'uart.stim.json'), had.replaceAll('"microbit"', '"bit"').replaceAll('"microbit.repl"', '"bit.repl"'));
  const again = await ok('simulate', { project: 'M1' });
  assert.deepEqual(again.data.assertions, { passed: first.assertions.passed.map((l) => l.replace('microbit.repl', 'bit.repl')), failed: [] });
  assert.doesNotMatch(again.text, /WARNING|ERROR/);
  // (a board change that renames the device)
  await ok('new_project_from_example', { example: 'uart-avr', name: 'M2' });
  await P.writeFile('M2', 'uno/a.stim.json', file({ controls: [{ node: 'uno', control: 'D2', value: 1, at_ns: 0 }], expect: [{ node: 'fpga', pin: 'tx', value: 1, at_ns: 9 }] }));
  await ok('change_device', { project: 'M2', device: 'uno', board: 'arduino-nano' });
  assert.equal(await P.readFile('M2', 'nano/a.stim.json'), file({ controls: [{ node: 'nano', control: 'D2', value: 1, at_ns: 0 }], expect: [{ node: 'fpga', pin: 'tx', value: 1, at_ns: 9 }] }));
});

test('#10016 a device of a reserved name corrected as the project opens: its stimulus files with it', async () => {
  const files = {
    [BENCH]: JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [], parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'sim' }, { id: 'A2', type: 'arduino-uno', x: 400, y: 0, label: 'uno' }] }),
    'sim/sim.ino': 'void setup() {}\nvoid loop() {}\n', 'sim/a.stim.json': file({ controls: [{ node: 'sim', control: 'D2' }, { node: 'uno', control: 'D2' }] }),
  };
  const io = { name: 'R', project: { name: 'R', files: [], onBench: [{ id: 'A1', kind: 'mcu' }, { id: 'A2', kind: 'mcu' }] }, files: Object.keys(files), read: async (f) => files[f], older: async () => false, version: async () => 6,
    keepVersion: async () => {}, writeProject: async () => {}, writeFile: async (f, t) => { files[f] = t; }, deleteFile: async (f) => { delete files[f]; },
    renameFile: async (a, b) => { for (const f of Object.keys(files)) if (f === a || f.startsWith(`${a}/`)) { files[b + f.slice(a.length)] = files[f]; delete files[f]; } } };
  await openMigration(io);
  assert.deepEqual(JSON.parse(files['sim_2/a.stim.json']).controls.map((c) => c.node), ['sim_2', 'uno']);
});

test('#10016 the browser edition\'s store: the files written are told; one that cannot be written, the settings and the files as they were', async () => {
  const ops = projectOps(() => store, {}, {}), store = browserStore(memStorage());
  await ops.create({ name: 'B', start: 'circuit' });
  const board = (id, type, label) => ({ id, type, x: 0, y: 0, label });
  await ops.writeFile('B', BENCH, JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [], parts: [board('A1', 'arduino-uno', 'uno'), board('A2', 'arduino-uno', 'two')] }));
  const text = file({ controls: [{ node: 'uno', control: 'D2' }] });
  for (const f of ['a.stim.json', 'b.stim.json', 'c.stim.json']) await ops.writeFile('B', f, f[0] === 'b' ? text.replace('uno', 'two') : text);
  await ops.saveProject('B', { ...(await ops.project('B')), system: { simulate: { nodes: ['uno'], stimulus: 'a.stim.json' } } });
  let refuse = null;
  const page = { readProject: (n) => ops.project(n), fileTree: async (n) => (await ops.project(n)).fileTree, readFile: (n, f) => ops.readFile(n, f), updateProject: async (n, fn) => ops.saveProject(n, fn(await ops.project(n))),
    writeFile: async (n, f, t) => { if (f === refuse && t.includes('avr')) throw new Error('no room'); return ops.writeFile(n, f, t); }, deleteFile: (n, f) => ops.deleteFile(n, f) };
  const now = async () => [(await ops.project('B')).system.simulate.nodes, await ops.readFile('B', 'a.stim.json'), await ops.readFile('B', 'c.stim.json')];
  refuse = 'c.stim.json';
  await assert.rejects(renameSettingsIn(page, 'B', [{ from: 'uno', to: 'avr' }]), /^Error: no room\nNothing was changed: what was done before the error was taken back\.$/);
  assert.deepEqual(await now(), [['uno'], text, text]);
  refuse = null;
  assert.deepEqual(await renameSettingsIn(page, 'B', [{ from: 'uno', to: 'avr' }]), ['a.stim.json', 'c.stim.json']);
  assert.deepEqual(await now(), [['avr'], text.replace('uno', 'avr'), text.replace('uno', 'avr')]);
});
