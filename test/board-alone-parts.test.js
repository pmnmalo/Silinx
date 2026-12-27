// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A board run by itself runs with the parts of its bench, whatever other device stands there (#11285): its Try it and its
// Simulate Device give the same alone and with another device placed beside it; a device not run that something is wired
// to is said, once. Before, the bench was left out of the run, with no message.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { runningSystem } from '../core/bench-alone.js';
import { partPins } from '../core/circuit-parts.js';
import { normalizeSystem } from '../core/bench-doc.js';

const tmp = await scratchEnv('silinx-board-alone-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const BENCH = 'bench.circ.json';
const edit = (project, ...operations) => ok('edit_circuit', { project, path: BENCH, operations });
const benchOf = project => JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, project, BENCH), 'utf8'));
const deviceOf = async project => (await ok('project_info', { project })).data.devices[0].name;

test('blinky-pico\'s board alone and with an FPGA board, a bare FPGA or a second Pico beside it: the same Try it and Simulate Device, no warning', async () => {
  const project = 'pico_bench';
  await ok('new_project_from_example', { name: project, example: 'blinky-pico' });
  const device = await deviceOf(project);
  const runs = async () => [await ok('try_it', { project, device, time_ns: 20e6 }), await ok('simulate', { project, top: `#${device}`, time_ns: 20e6 })];
  const alone = await runs();
  assert.deepEqual(alone.map(r => r.data.warnings), [[], []]);
  assert.ok(alone[0].data.nodes.includes('bench'), alone[0].text);   // (its bench's parts run)
  let at = 600;
  for (const type of ['fpga-basys2', 'chip:xc3s250e-cp132', 'pico']) {
    await edit(project, { op: 'add', type, at: [at, 0], label: `z${at}` });
    at += 300;
    const beside = await runs();
    assert.deepEqual(beside.map(r => r.text), alone.map(r => r.text), type);
    assert.deepEqual(beside.map(r => r.data.warnings), [[], []], type);
  }
  // (a wire from the board to the Basys2, not run: said, once, the run the same otherwise)
  const [pico, basys] = ['pico', 'fpga-basys2'].map(type => benchOf(project).parts.find(p => p.type === type).id);
  await edit(project, { op: 'wire', from: `${pico}.GP28`, to: `${basys}.JA1` });
  const said = 'circuit bench: z600 is not run, what is wired to it is left open';
  assert.deepEqual((await runs()).map(r => r.data.warnings), [[`WARNING: Try it: ${device}: ${said}`], [`WARNING: Simulate Device ${device}: ${said}`]]);
});

test('an FPGA board alone and with an Arduino Uno beside it, an LED wired to it on the bench: the same Try it', async () => {
  const project = 'fpga_bench';
  await ok('new_project', { name: project, start: 'multi' });
  await edit(project, { op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'fpga' }, { op: 'add', type: 'led', at: [80, 0], label: 'D' });
  const device = await deviceOf(project);
  await ok('write_file', { project, path: `${device}/src/top.v`, text: 'module top(input clk, output o);\n  reg [3:0] n = 0;\n  always @(posedge clk) n <= n + 1;\n  assign o = n[3];\nendmodule\n' });
  await ok('set_top', { project, top: 'top' });
  await ok('pin_planning', { project, pins: { clk: 'B8', o: 'B2' } });
  const led = benchOf(project).parts.find(p => p.type === 'led').id, board = benchOf(project).parts.find(p => p.type === 'fpga-basys2').id;
  await edit(project, { op: 'wire', from: `${board}.JA1`, to: `${led}.1` });
  // (alone, its Try it is its bench's: web/js/try-it.js, the MCP's with `bench`)
  const alone = await ok('try_it', { project, bench: true, time_ns: 5000 });
  assert.match(alone.text, new RegExp(`bench_${board}_JA1 `), 'the LED\'s wire run');
  await edit(project, { op: 'add', type: 'arduino-uno', at: [600, 0], label: 'uno' });
  const beside = await ok('try_it', { project, device, time_ns: 5000 });
  assert.equal(beside.text.replaceAll(`Try it: ${device}`, 'Try it: bench'), alone.text);
  assert.deepEqual([beside.data.warnings, alone.data.warnings], [[], []]);
});

// two Unos, a wire from D2 of one to D3 of the other, and a bare FPGA wired to nothing
test('#11285 the bench cut to the devices that run: those off are named on it, one something is wired to said once', async () => {
  const pinAt = (part, name) => { const q = partPins(part).find(p => p.name === name); return [q.x, q.y]; };
  const parts = [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }, { id: 'A2', type: 'arduino-uno', x: 200, y: 0, label: 'other' }, { id: 'U1', type: 'chip:xc3s250e-cp132', x: 400, y: 0, label: 'c' }];
  const m = { parts, wires: [{ id: 'W1', points: [pinAt(parts[0], 'D2'), pinAt(parts[1], 'D3')] }], cables: [] };
  const sys = normalizeSystem({ name: 's', links: [], nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno' }, { id: 'other', kind: 'mcu', board: 'arduino-uno' }, { id: 'c', kind: 'fpga', board: null, chip: 'xc3s250e-cp132' }, { id: 'bench', kind: 'circuit', circuit: 'bench.circ.json', bench: true }] });
  const cut = ids => { const r = runningSystem(sys, ids, { circuits: { 'bench.circ.json': m } }); return [r.system.nodes.map(n => n.id), r.system.nodes.find(n => n.id === 'bench')?.off, r.warnings]; };
  assert.deepEqual(cut(['uno']), [['uno', 'bench'], ['other', 'c'], ['circuit bench: other is not run, what is wired to it is left open']]);
  assert.deepEqual(cut(['uno', 'other']), [['uno', 'other', 'bench'], ['c'], []]);
  assert.deepEqual(cut(['uno', 'other', 'c']), [['uno', 'other', 'c', 'bench'], undefined, []]);
});
