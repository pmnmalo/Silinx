// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Design Properties' steps over a project store (#11713, core/design-target.js): the fields of a new target; the device's
// folder renamed with its board, its drawings' links and its bench with it, one the user renamed kept; gates-fpga's
// inverters drawn and taken away, its files and its stimuli back as they were; blinky's CLK_HZ the new board's; nothing
// written where there is nothing to change. The dialog's own (UI board-top, device-folder-board, device-change), the MCP's
// (mcp-settings, mcp-device-folder, example-levels).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import * as T from '../core/design-target.js';
import { resolveBoard } from '../core/devices.js';
import { changedBenchPart } from '../core/device-change.js';
import { normalizeCircuit } from '../core/circuit.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-design-target-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const filesOf = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
// the store with its writes counted
const counted = () => {
  const did = [], w = (k) => async (n, ...a) => { did.push(`${k} ${typeof a[0] === 'string' ? a[0] : ''}`.trim()); return P[k](n, ...a); };
  return { did, store: { ...P, writeFile: w('writeFile'), renameFile: w('renameFile'), deleteFile: w('deleteFile'), updateProject: w('updateProject') } };
};

test('#11713 targetFields: the board, the device, the toolchain kept where the device has it, the constraints in its format', () => {
  const nexys = resolveBoard('nexys2'), basys3 = resolveBoard('basys3');
  assert.deepEqual(T.targetFields({ synthTool: 'silinx', constraints: 'basys2/top.ucf' }, nexys),
    { board: 'nexys2', device: nexys.device, synthTool: 'silinx', constraints: 'basys2/top.ucf' });
  assert.equal(T.targetFields({ synthTool: 'silinx', constraints: 'basys2/top.ucf' }, basys3).constraints, 'basys2/top.xdc');
  // (no board, no constraints file: none named; a toolchain the device does not have: the device's first)
  const bare = T.targetFields({ synthTool: 'quartus' }, { device: nexys.device });
  assert.equal(bare.board, null);
  assert.equal(bare.synthTool, 'silinx');
  assert.ok(!('constraints' in bare));
});

test('#11713 folderWithTarget: the folder, the drawings\' links and the bench\'s device follow the board; a renamed one kept', async () => {
  const before = await P.createProject({ name: 'Gates', template: 'gates-fpga' }), r = resolveBoard('nexys2'), after = { board: 'nexys2', device: r.device };
  assert.deepEqual(await T.folderWithTarget(P, 'Gates', before, after), { from: 'basys2', to: 'nexys2' });
  const tree = await P.fileTree('Gates');
  assert.ok(tree.includes('nexys2/src/gates.sch.json') && !tree.some((f) => f.startsWith('basys2/')), tree.join(' '));
  assert.equal(JSON.parse(await P.readFile('Gates', 'nexys2/src/gates.sch.json')).generatedFile, 'nexys2/src/gates.vhd');
  assert.deepEqual(JSON.parse(await P.readFile('Gates', 'bench.circ.json')).parts.filter((p) => p.label === 'nexys2').length, 1);
  await P.renameFile('Gates', 'nexys2', 'mine');
  const { did, store } = counted();
  assert.equal(await T.folderWithTarget(store, 'Gates', await P.readProject('Gates'), { board: 'basys2', device: resolveBoard('basys2').device }), null);
  assert.deepEqual(did, []);
});

test('#11713 gatesOfProject: the inverters drawn for the Mimas V2, taken away for the Basys2, every file as it was', async () => {
  await P.createProject({ name: 'Inv', template: 'gates-fpga' });
  const was = await filesOf('Inv'), stimuli = (await P.readProject('Inv')).stimuli;
  const g = await T.gatesOfProject(P, 'Inv', resolveBoard('mimas-v2'));
  assert.deepEqual(g.changed, { sw: true });
  assert.match(await P.readFile('Inv', 'basys2/src/gates.sch.json'), /inv_sw/);
  assert.equal(await T.gatesOfProject(P, 'Inv', resolveBoard('mimas-v2')), null, 'so already');
  // (looked for by another name: none; no board: nothing)
  assert.equal(await T.gatesOfProject(P, 'Inv', resolveBoard('basys2'), { drawings: /none/ }), null);
  assert.equal(await T.gatesOfProject(P, 'Inv', null), null);
  assert.deepEqual((await T.gatesOfProject(P, 'Inv', resolveBoard('basys2'))).changed, { sw: false });
  const code = (t) => t.replace(/^-- silinx-sync:.*$/m, '').trimEnd();
  const now = await filesOf('Inv');
  for (const [f, text] of Object.entries(was)) if (/\.(vhd|sch\.json)$/.test(f)) assert.equal(code(now[f]), code(text), f);
  assert.deepEqual((await P.readProject('Inv')).stimuli, stimuli);
});

test('#11713 genericsOfProject: the clock of the board in the top\'s generic; none to write, no top, no board: nothing written', async () => {
  await P.createProject({ name: 'Blink', template: 'blinky-fpga' });
  const board = resolveBoard('tangnano9k');
  const top = await T.genericsOfProject(P, 'Blink', board);
  assert.match(top.path, /^basys2\/src\//);
  assert.match(await P.readFile('Blink', top.path), new RegExp(`CLK_HZ[^\\n]*:=\\s*${String(top.values.CLK_HZ).replace(/\B(?=(\d{3})+$)/g, '_?')}`, 'i'));
  const { did, store } = counted();
  assert.equal(await T.genericsOfProject(store, 'Blink', board), null, 'so already');
  assert.equal(await T.genericsOfProject(store, 'Blink', null), null);
  await P.updateProject('Blink', (pj) => ({ ...pj, top: null }));
  assert.equal(await T.genericsOfProject(store, 'Blink', resolveBoard('basys2')), null);
  assert.deepEqual(did, []);
});

test('#11713 setTarget: a lone device another board and language: its fields, its folder, its drawings, its lines in order; the language alone; its own chip', async () => {
  const change = async (name, to, more) => { const m = normalizeCircuit(JSON.parse(await P.readFile(name, 'bench.circ.json'))); return changedBenchPart(m, m.parts.find((p) => p.label === 'basys2').id, to, { wasLang: 'vhdl-93', ...more }); };
  const make = (name, template) => P.createProject({ name, template });
  await make('Set', 'gates-fpga');
  assert.deepEqual(await T.setTarget(P, 'Set', await change('Set', { board: 'mimas-v2' }, { lang: 'verilog' })), [
    'Preferred Language: Verilog (1 drawing(s) now in it, their HDL made again in it).',
    'basys2/src/gates.sch.json: its HDL is now in Verilog, basys2/src/gates.v (basys2/src/gates.vhd removed)',
    'Its device\'s folder basys2/ renamed mimas_v2/ with its board.',
    'Device set to xc6slx9-2-csg324 (board mimas-v2).',
    "mimas_v2/src/gates.sch.json: an inverter, inv_sw, after the switches, which read '0' when on on the Numato Mimas V2; its test bench and its stimuli inverted with it.",
  ]);
  const pj = await P.readProject('Set');
  assert.deepEqual([pj.synthTool, pj.preferredLanguage, pj.files.map((f) => f.path).filter((f) => !f.startsWith('mimas_v2/'))], ['silinx', 'verilog', []]);
  await make('Lang', 'gates-fpga');
  const { did, store } = counted();
  assert.deepEqual(await T.setTarget(store, 'Lang', await change('Lang', { board: 'basys2' }, { lang: 'verilog' })), ['Preferred Language: Verilog (1 drawing(s) now in it, their HDL made again in it).', 'basys2/src/gates.sch.json: its HDL is now in Verilog, basys2/src/gates.v (basys2/src/gates.vhd removed)']);
  assert.ok(!did.some((d) => d.startsWith('renameFile')), did.join(', '));
  await make('Chip', 'blinky-fpga');
  const lines = await T.setTarget(P, 'Chip', await change('Chip', { device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' } }));
  assert.deepEqual(lines, ['Its device\'s folder basys2/ renamed xc3s500e/ with its device.', 'Device set to xc3s500e-4-fg320.']);
});
