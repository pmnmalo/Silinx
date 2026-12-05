// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's list of the modules placed in it from outside its folder (#7197, the maintainer's choice of 2026-12-05: a module
// used by several devices, each listing it on its bench part, its source never moved): the list's normal form, the files it
// adds to the device's build (core/system-node.js listedFiles, nodeProject); the MCP's edit_circuit set modules; the
// uart-avr example's FPGA node synthesized with its debounce moved out to src/: without the list, its module missing;
// listed, built from src/, said, the project's files not touched; a listed name no source has, warned.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob } from './server-helpers.js';
import { nodeModules, normalizeSystem, partNodeProps } from '../core/system-doc.js';
import { listedFiles, nodeProject } from '../core/system-node.js';
import { partDef } from '../core/circuit-parts.js';
import { setBuildChannel } from '../core/build-channel.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-modules-'); setBuildChannel('dev'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7197 a node\'s modules: names, once each whatever their case, a comma-separated text too; kept on its part', () => {
  assert.deepEqual(nodeModules(['traffic', 'Traffic', ' lamps ', '1bad', '']), ['traffic', 'lamps']);
  assert.deepEqual(nodeModules('a, b ,a'), ['a', 'b']);
  assert.deepEqual(nodeModules(null), []);
  const n = normalizeSystem({ nodes: [{ id: 'fpga', kind: 'fpga', board: 'basys2', modules: ['x', 'X', 'y'] }] }).nodes[0];
  assert.deepEqual(n.modules, ['x', 'y']);
  assert.equal('modules' in normalizeSystem({ nodes: [{ id: 'fpga', kind: 'fpga', board: 'basys2', modules: [] }] }).nodes[0], false, 'none: not written');
  const part = { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'fpga', modules: ['debounce'] };
  assert.deepEqual(partNodeProps(part, partDef(part.type)).modules, ['debounce']);
});

test('#7197 listedFiles and nodeProject: the listed modules\' files outside the folder added; one in it, or unknown, not', () => {
  const node = { id: 'fpga', kind: 'fpga', board: 'basys2', module: 'uart', modules: ['debounce', 'uart_rx', 'nothere'] };
  const mods = [{ name: 'debounce', file: 'src/debounce.vhd' }, { name: 'uart_rx', file: 'fpga/uart_rx.vhd' }, { name: 'uart', file: 'fpga/uart.vhd' }];
  assert.deepEqual(listedFiles(node, mods), { files: ['src/debounce.vhd'], missing: ['nothere'] });
  const pj = { files: [{ path: 'fpga/uart.vhd' }, { path: 'src/debounce.vhd' }, { path: 'src/other.vhd' }, { path: 'uno/hello.ino' }] };
  assert.deepEqual(nodeProject(pj, node, 'fpga/uart.ucf').files.map((f) => f.path), ['fpga/uart.vhd'], 'its folder alone, as before');
  assert.deepEqual(nodeProject(pj, node, 'fpga/uart.ucf', ['src/debounce.vhd']).files.map((f) => f.path), ['fpga/uart.vhd', 'src/debounce.vhd']);
});

test('#7197 the uart-avr FPGA node with its debounce in src/: missing unlisted; listed by edit_circuit, synthesized from it', { timeout: 900000 }, async () => {
  const P = await import('../server/projects.js');
  const jobs = await import('../server/jobs.js');
  const { startNodeImplementation } = await import('../server/system-implement.js');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'ua' })).isError, false);
  // (its debounce moved out of the FPGA's folder: a module of the project, in no device's folder)
  await P.renameFile('ua', 'fpga/debounce.vhd', 'src/debounce.vhd');
  const synth = async () => waitJob(jobs, (await startNodeImplementation('ua', { node: 'fpga', steps: ['synth'] })).id, { timeoutMs: 600000 });
  const before = await synth();
  assert.equal(before.status, 'error', 'debounce missing from its build');
  // (placed in the FPGA: its part's Modules, as its Properties set them)
  const set = await call('edit_circuit', { project: 'ua', path: 'bench/bench.circ.json', operations: [{ op: 'set', id: 'F1', modules: ['debounce', 'nothere'] }] });
  assert.equal(set.isError, false, set.text);
  assert.match(set.text, /^F1 \(node fpga\): modules \["debounce","nothere"\]$/m);
  const bench = JSON.parse(fs.readFileSync(path.join(P.projectDir('ua'), 'bench/bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.find((p) => p.id === 'F1').modules, ['debounce', 'nothere']);
  const j = await synth();
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.ok(j.lines.includes('WARNING: System node fpga: its module nothere (its Modules) is in no source of the project'), j.lines.join('\n'));
  assert.ok(j.lines.includes('System node fpga: its modules from outside its folder: src/debounce.vhd'), j.lines.join('\n'));
  assert.ok(fs.existsSync(path.join(P.projectDir('ua'), 'build/nodes/fpga/src/debounce.vhd')), 'copied into its build');
  assert.ok(fs.existsSync(path.join(P.projectDir('ua'), 'src/debounce.vhd')) && !fs.existsSync(path.join(P.projectDir('ua'), 'fpga/debounce.vhd')), 'its source not moved');
});

// #7193 step 3: a microcontroller's Modules set by the MCP's edit_circuit as an FPGA's; a bad name refused, as the System's
test('#7193 a microcontroller\'s Modules: set by edit_circuit on its part, kept; a bad name refused; none removing them', async () => {
  const P = await import('../server/projects.js');
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, isError: r.isError }; };
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'um' })).isError, false);
  const bench = () => JSON.parse(fs.readFileSync(path.join(P.projectDir('um'), 'bench/bench.circ.json'), 'utf8'));
  const uno = bench().parts.find((p) => /arduino-uno/.test(p.type));
  const set = await call('edit_circuit', { project: 'um', path: 'bench/bench.circ.json', operations: [{ op: 'set', id: uno.id, modules: ['traffic'] }] });
  assert.equal(set.isError, false, set.text);
  assert.deepEqual(bench().parts.find((p) => p.id === uno.id).modules, ['traffic']);
  const bad = await call('edit_circuit', { project: 'um', path: 'bench/bench.circ.json', operations: [{ op: 'set', id: uno.id, modules: ['9bad'] }] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /modules: 9bad: not a module's name/);
  await call('edit_circuit', { project: 'um', path: 'bench/bench.circ.json', operations: [{ op: 'set', id: uno.id, modules: [] }] });
  assert.equal('modules' in bench().parts.find((p) => p.id === uno.id), false);
});
