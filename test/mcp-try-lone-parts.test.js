// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The MCP's try_it of an FPGA alone on its bench (#11629) runs with the parts of its bench, as its Try it on the page: the
// same as the bench's, and as beside another device. Before, its board ran alone, with no message.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-try-lone-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const BENCH = 'bench.circ.json';
const file = (project, f) => path.join(process.env.SILINX_WORKSPACE, project, f);
const edit = (project, ...operations) => ok('edit_circuit', { project, path: BENCH, operations });
const partOf = (project, type) => JSON.parse(fs.readFileSync(file(project, BENCH), 'utf8')).parts.find(p => p.type === type).id;

// a Basys2 of the name `label` whose sw0 lights an LED of the bench, wired to JA1
async function lit(project, label) {
  await ok('new_project', { name: project, start: 'multi' });
  await edit(project, { op: 'add', type: 'fpga-basys2', at: [0, 0], label }, { op: 'add', type: 'led', at: [80, 0], label: 'D' });
  await ok('write_file', { project, path: `${label}/src/top.v`, text: 'module top(input a, output o);\n  assign o = a;\nendmodule\n' });
  await ok('set_top', { project, top: 'top' });
  await ok('pin_planning', { project, pins: { a: 'P11', o: 'B2' } });
  await edit(project, { op: 'wire', from: `${partOf(project, 'fpga-basys2')}.JA1`, to: `${partOf(project, 'led')}.1` });
}

test('an FPGA alone, an LED of its bench wired to it: try_it device runs it, as the bench\'s and as beside an Uno', async () => {
  const project = 'lit';
  await lit(project, 'fpga');
  const run = { project, time_ns: 5000, controls: [{ node: 'fpga', control: 'sw0', on: true, at_ns: 0 }] };
  const alone = await ok('try_it', { ...run, device: 'fpga' }), bench = await ok('try_it', { ...run, bench: true });
  assert.match(alone.text, new RegExp(`bench_${partOf(project, 'fpga-basys2')}_JA1 `), 'the LED\'s wire run');
  assert.equal(alone.text.replaceAll('Try it: fpga', 'Try it: bench'), bench.text);
  assert.deepEqual([alone.data.nodes, alone.data.warnings, bench.data.warnings], [['fpga', 'bench'], [], []]);
  // (by its part's id on the bench too, #9166)
  assert.equal((await ok('try_it', { ...run, device: partOf(project, 'fpga-basys2') })).text, alone.text);
  await edit(project, { op: 'add', type: 'arduino-uno', at: [600, 0], label: 'uno' });
  const beside = await ok('try_it', { ...run, device: 'fpga' });
  assert.equal(beside.text, alone.text);
  assert.deepEqual(beside.data.warnings, []);
});

test('a project of before, its files at its root, with no bench: its board alone, as before', async () => {
  const project = 'before', desc = { name: project, board: 'basys2', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-5' }, top: 'top', constraints: 'top.ucf', files: [{ path: 'src/top.v', lang: 'verilog', role: 'design' }] };
  fs.mkdirSync(file(project, 'src'), { recursive: true });
  fs.writeFileSync(file(project, 'src/top.v'), 'module top(input a, output o);\n  assign o = a;\nendmodule\n');
  fs.writeFileSync(file(project, 'top.ucf'), 'NET "a" LOC = "P11";\nNET "o" LOC = "B2";\n');
  fs.writeFileSync(file(project, 'silinx.json'), JSON.stringify(desc));
  const run = { project, device: 'fpga', time_ns: 5000, controls: [{ node: 'fpga', control: 'sw0', on: true, at_ns: 0 }] };
  const alone = await ok('try_it', run);
  assert.deepEqual([alone.data.nodes, alone.data.warnings], [['fpga'], []]);
});
