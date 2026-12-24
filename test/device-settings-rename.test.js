// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device renamed keeps what the project's settings hold under its name (#9826): its tick and its model in Try it
// Properties, its tick, its real board, its triggers and its breakpoints in the Simulation Properties. The function alone
// (core/project-entries.js), then every rename on the server: the MCP's edit_circuit on a bench of several devices, on a lone
// FPGA and on a lone processor board, change_device, set_design_properties' other board, rename_file of a lone device's folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { renameDeviceSettings, renameEntries, renameSettingsIn } from '../core/project-entries.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-settings-rename-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const ok = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return { text: r.content[0].text, data: r.structuredContent }; };
const BENCH = 'bench.circ.json';
const partOf = async (name, label) => JSON.parse(await P.readFile(name, BENCH)).parts.find((p) => String(p.label || p.id) === label);
const rename = async (name, from, to) => ok('edit_circuit', { project: name, path: BENCH, operations: [{ op: 'set', id: (await partOf(name, from)).id, label: to }] });
const systemOf = async (name) => (await P.readProject(name)).system;
const keep = (name, system) => P.updateProject(name, (pj) => ({ ...pj, system }));

test('#9826 renameDeviceSettings: the ids, the pins and the wires follow; the rest as it was, the project given not changed', () => {
  const pj = { name: 'x', system: {
    emulate: { nodes: ['fpga', 'uno'], models: { fpga: 'postsynth', fpga2: 'postpar' }, rate: 2 },
    simulate: { nodes: ['uno'], real: ['uno', 'fpga'], ms: 20, triggers: [{ kind: 'edge', on: 'uno.D13', edge: 'any' }, { kind: 'uart', on: 'serial_uno', byte: 65 },
      { kind: 'uart', on: 'serial' }, { kind: 'uart', on: 'other_uno' }, { kind: 'edge', on: 'uno2.D1', edge: 'any' }] } } };
  const was = structuredClone(pj);
  assert.deepEqual(renameDeviceSettings(pj, [{ from: 'uno', to: 'avr' }, { from: 'fpga', to: 'logic' }], ['serial']), { name: 'x', system: {
    emulate: { nodes: ['logic', 'avr'], models: { logic: 'postsynth', fpga2: 'postpar' }, rate: 2 },
    simulate: { nodes: ['avr'], real: ['avr', 'logic'], ms: 20, triggers: [{ kind: 'edge', on: 'avr.D13', edge: 'any' }, { kind: 'uart', on: 'serial_avr', byte: 65 },
      { kind: 'uart', on: 'serial' }, { kind: 'uart', on: 'other_uno' }, { kind: 'edge', on: 'uno2.D1', edge: 'any' }] } } });
  assert.deepEqual(pj, was);
  // (nothing kept under that name, no settings, no rename: the project itself, nothing to write)
  for (const [x, r] of [[pj, [{ from: 'pico', to: 'p' }]], [{ name: 'y' }, [{ from: 'uno', to: 'avr' }]], [pj, []]]) assert.equal(renameDeviceSettings(x, r), x);
  // (settings written by hand that are no lists: left as they are)
  const odd = { system: { emulate: { nodes: 'uno', models: null }, simulate: { triggers: [null, { on: 3 }] } } };
  assert.equal(renameDeviceSettings(odd, [{ from: 'uno', to: 'avr' }]), odd);
});

test('#9826 renameEntries: a breakpoint\'s file and the stimulus file follow a rename; a lone device\'s settings its folder, not a folder of a bench of several', () => {
  const pj = () => ({ files: [], system: { emulate: { models: { basys2: 'postsynth' } }, simulate: { stimulus: 'basys2/a.stim.json', breakpoints: [{ file: 'basys2/src/a.vhd', line: 3 }, { file: 'lib/b.vhd', line: 4 }] } } });
  const lone = renameEntries(pj(), 'basys2', 'lab');
  assert.deepEqual(lone.system, { emulate: { models: { lab: 'postsynth' } }, simulate: { stimulus: 'lab/a.stim.json', breakpoints: [{ file: 'lab/src/a.vhd', line: 3 }, { file: 'lib/b.vhd', line: 4 }] } });
  const two = renameEntries({ ...pj(), onBench: [{ id: 'A1', kind: 'fpga' }, { id: 'A2', kind: 'mcu' }] }, 'basys2', 'lab');
  assert.deepEqual(two.system.emulate, { models: { basys2: 'postsynth' } });
  assert.equal(two.system.simulate.breakpoints[0].file, 'lab/src/a.vhd');
  assert.equal(renameEntries({ files: [] }, 'a', 'b').system, undefined);
});

test('#9826 edit_circuit: devices of a bench renamed keep their tick, model, real board, triggers and breakpoints', async () => {
  await ok('new_project_from_example', { example: 'uart-avr', name: 'S1' });
  await ok('set_process_properties', { project: 'S1', try_nodes: ['fpga@postsynth'], simulation: { nodes: ['uno'], triggers: [{ kind: 'edge', on: 'uno.D13', edge: 'rising' }, { kind: 'uart', on: 'serial_uno' }], breakpoints: [{ file: 'uno/hello.asm', line: 3 }] } });
  await P.updateProject('S1', (pj) => ({ ...pj, system: { ...pj.system, simulate: { ...pj.system.simulate, real: ['uno'] } } }));
  await rename('S1', 'fpga', 'logic');
  const r = await rename('S1', 'uno', 'avr');
  assert.doesNotMatch(r.text, /WARNING|ERROR/);
  assert.deepEqual(await systemOf('S1'), { emulate: { nodes: ['logic'], models: { logic: 'postsynth' } },
    simulate: { nodes: ['avr'], triggers: [{ kind: 'edge', on: 'avr.D13', edge: 'rising' }, { kind: 'uart', on: 'serial_avr' }], breakpoints: [{ file: 'avr/hello.asm', line: 3 }], real: ['avr'] } });
});

test('#9826 a lone FPGA renamed, its board changed, its folder renamed: its model kept; one with no file yet too', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'S2' });
  await ok('project_info', { project: 'S2' });
  await keep('S2', { emulate: { models: { basys2: 'postsynth' } } });
  await ok('set_design_properties', { project: 'S2', board: 'nexys2' });
  assert.deepEqual(await systemOf('S2'), { emulate: { models: { nexys2: 'postsynth' } } });
  await rename('S2', 'nexys2', 'crossing');
  assert.deepEqual(await systemOf('S2'), { emulate: { models: { crossing: 'postsynth' } } });
  await ok('rename_file', { project: 'S2', from: 'crossing', to: 'lab3' });
  assert.deepEqual(await systemOf('S2'), { emulate: { models: { lab3: 'postsynth' } } });
  // (a board on a circuit, its folder only named: nothing moved, its name its new board's)
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', module: '', wires: [], parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2', constraints: 'basys2/constraints/top.ucf', lang: 'vhdl' }] };
  await ok('new_project', { name: 'S5', start: 'circuit' });
  await P.writeFile('S5', BENCH, JSON.stringify(bench));
  await keep('S5', { emulate: { models: { basys2: 'postsynth' } } });
  const r = await ok('set_design_properties', { project: 'S5', board: 'nexys2' });
  assert.ok(r.text.includes('Its device\'s folder basys2/ renamed nexys2/ with its board.'), r.text);
  const pj = await P.readProject('S5');
  assert.deepEqual([pj.board, pj.constraints, pj.system], ['nexys2', 'nexys2/constraints/top.ucf', { emulate: { models: { nexys2: 'postsynth' } } }]);
  assert.equal((await partOf('S5', 'nexys2')).type, 'fpga-nexys2');
});

test('#9826 a processor board renamed alone, and changed for another whose name it takes: its settings kept', async () => {
  await ok('new_project', { name: 'S3', start: 'single', board: 'pico' });
  await keep('S3', { simulate: { nodes: ['pico'], real: ['pico'] } });
  await rename('S3', 'pico', 'blinker');
  assert.deepEqual(await systemOf('S3'), { simulate: { nodes: ['blinker'], real: ['blinker'] } });
  await ok('new_project_from_example', { example: 'uart-avr', name: 'S4' });
  await keep('S4', { emulate: { nodes: ['uno'] }, simulate: { triggers: [{ kind: 'uart', on: 'serial_uno' }] } });
  await ok('change_device', { project: 'S4', device: 'uno', board: 'arduino-nano' });
  assert.deepEqual(await systemOf('S4'), { emulate: { nodes: ['nano'] }, simulate: { triggers: [{ kind: 'uart', on: 'serial_nano' }] } });
});

test('#9826 the browser edition\'s store: a lone device\'s folder renamed, its model with it; a bench of several renamed as its save does', async () => {
  const ops = projectOps(() => store, {}, {}), store = browserStore(memStorage());
  const board = (id, type, label) => ({ id, type, x: 0, y: 0, label });
  const make = async (name, parts, system, cables) => {
    await ops.create({ name, start: 'circuit' });
    await ops.writeFile(name, BENCH, JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [], ...(cables ? { cables } : {}) }));
    await ops.writeFile(name, 'basys2/src/a.vhd', '-- a\n');
    await ops.saveProject(name, { ...(await ops.project(name)), system });
  };
  await make('L', [board('F1', 'fpga-basys2', 'basys2')], { emulate: { models: { basys2: 'postsynth' } } });
  await ops.renameFile('L', 'basys2', 'lab');
  assert.deepEqual((await ops.project('L')).system, { emulate: { models: { lab: 'postsynth' } } });
  const cables = [{ id: 'serial', a: 'basys2.uart', b: 'uno.Serial' }];
  await make('M', [board('F1', 'fpga-basys2', 'basys2'), board('A1', 'arduino-uno', 'uno')], { emulate: { nodes: ['basys2'] }, simulate: { triggers: [{ kind: 'uart', on: 'serial_basys2' }] } }, cables);
  await ops.renameFile('M', 'basys2', 'lab');
  assert.deepEqual((await ops.project('M')).system.emulate, { nodes: ['basys2'] }, 'its name on the bench, not its folder\'s');
  const page = { readProject: (n) => ops.project(n), fileTree: async (n) => (await ops.project(n)).fileTree, readFile: (n, f) => ops.readFile(n, f), updateProject: async (n, fn) => ops.saveProject(n, fn(await ops.project(n))) };
  await renameSettingsIn(page, 'M', [{ from: 'basys2', to: 'lab' }], { cables });
  assert.deepEqual((await ops.project('M')).system, { emulate: { nodes: ['lab'] }, simulate: { triggers: [{ kind: 'uart', on: 'serial_lab' }] } });
});
