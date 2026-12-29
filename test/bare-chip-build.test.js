// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// An FPGA's own chip, with no board, built beside another device as alone on its bench (#11630): the same bitstream, the same
// warnings of a port with no pin, its place in Build All, its build out of date once its chip or its speed grade changes, in
// the local server (the MCP's tools) and in the browser edition. Before, its build was refused beside another device.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';
import { describedNode } from '../core/bench-plan.js';
import { nodeConstraints, nodeDevice, nodeRefusal, onWhat } from '../core/bench-fpga-project.js';

globalThis.localStorage ??= memStorage();
const tmp = await scratchEnv('silinx-bare-chip-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');
const { readBuildPlan } = await import('../server/bench-plan.js');
const { localNodeImplement } = await import('../web/js/api-local-device.js');
const BENCH = 'bench.circ.json', HDL = 'module top(input a, input b, output y);\n  assign y = a & b;\nendmodule\n';
const bytes = (project, f) => fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, project, f));
const said = r => r.text.match(/^(?:WARNING|ERROR).*$/gm) ?? [];
const place = (project, type, label, x = 0) => ok('edit_circuit', { project, path: BENCH, operations: [{ op: 'add', type, at: [x, 0], label }] });

async function chip(project, type, pins = null) {
  await ok('new_project', { name: project, start: 'multi' });
  await place(project, `chip:${type}`, 'c');
  await ok('write_file', { project, path: 'c/src/top.v', text: HDL });
  await ok('set_top', { project, top: 'top' });
  if (pins) await ok('pin_planning', { project, pins });
}
const build = (project, args = {}) => ok('run_process', { project, process: 'bitstream', toolchain: 'silinx', log_lines: 1000, ...args });

for (const [type, pins, ext] of [['ice40hx1k-tq144', { a: '1', b: '2', y: '3' }, 'bin'], ['xc3s250e-cp132', { a: 'P11', b: 'L3', y: 'M5' }, 'bit']]) {
  test(`${type}: its bitstream beside an Uno the one it has alone, no warning`, { timeout: 300000 }, async () => {
    const project = `p${type.slice(0, 5)}`;
    await chip(project, type, pins);
    assert.deepEqual(said(await build(project)), []);
    const alone = bytes(project, `build/top.${ext}`);
    await place(project, 'arduino-uno', 'uno', 400);
    const beside = await build(project, { node: 'c' });
    assert.deepEqual(said(beside), []);
    assert.match(beside.text, new RegExp(`^c: its module top on its own chip \\(${type.toUpperCase()}\\), its constraints c/constraints/top\\.\\w+, built in build/nodes/c/\\.$`, 'm'));
    assert.deepEqual(bytes(project, `build/nodes/c/build/top.${ext}`), alone);
    assert.equal((await readBuildPlan(project)).nodes.find(n => n.id === 'c').state, 'up to date');
  });
}

test('a port with no pin: placed by the tools beside an Uno as alone, the same warnings; built for Build All too', { timeout: 300000 }, async () => {
  const project = 'nopins';
  await chip(project, 'ice40hx1k-tq144');
  const alone = said(await build(project));
  const unplaced = ['a', 'b', 'y'].map(p => `WARNING:Place - the port ${p} has no pin (set_io in the PCF): nextpnr places it anywhere.`);
  assert.deepEqual([...new Set(alone)], [...unplaced, 'WARNING:Place - No PCF file specified; IO pins will be placed automatically']);
  await place(project, 'arduino-uno', 'uno', 400);
  const beside = await build(project, { node: 'c' });
  assert.deepEqual(said(beside), alone);
  assert.match(beside.text, /^c: its module top on its own chip \(ICE40HX1K-TQ144\), no constraints file, built in build\/nodes\/c\/\.$/m);
  const c = (await readBuildPlan(project)).nodes.find(n => n.id === 'c');
  assert.deepEqual([c.state, c.reason], ['up to date', null]);
});

test('its build of another chip, or of another speed grade, is out of date; a board\'s says neither', () => {
  const n = { id: 'c', kind: 'fpga', chip: 'xc3s250e-cp132', module: 'top' };
  assert.deepEqual([nodeRefusal(n, { pins: false }), nodeRefusal({ ...n, chip: 'nothing-x1' })], [null, 'c: an FPGA with no board']);
  assert.deepEqual(nodeDevice(n), { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.equal(nodeDevice({ ...n, speed: '-5' }).speed, '-5');
  assert.deepEqual([describedNode(n).chip, describedNode({ ...n, speed: '-5' }).chip, describedNode({ ...n, board: 'basys2' }).chip], ['xc3s250e-cp132', 'xc3s250e-cp132 -5', undefined]);
  assert.deepEqual([onWhat(n), onWhat({ board: 'basys2', variant: '250' }), onWhat({ board: 'icebreaker' })], ['its own chip (XC3S250E-CP132)', 'basys2 (250)', 'icebreaker']);
  assert.match(nodeConstraints({ ...n, pins: { a: 'p11' } }, [{ name: 'a', dir: 'in', width: 1 }]).text, /NET "a"\s+LOC = "P11"/);
});

test('the browser edition builds it too: its lines, its device, its record', async () => {
  const project = 'local', files = {}, jobs = new Map(), runs = [], written = {};
  await chip(project, 'xc3s250e-cp132', { a: 'P11', b: 'L3', y: 'M5' });
  await place(project, 'arduino-uno', 'uno', 400);
  for (const f of await P.fileTree(project)) files[f] = await P.readFile(project, f);
  const b = { files: {} }, json = await P.readProject(project);
  const implement = localNodeImplement({ load: async () => ({ json, files }), sources: n => P.readSources(n), addJob: j => { jobs.set(j.id, j); return j; }, jobId: () => 'j1',
    buildOf: () => b, writeFile: async (n, f, t) => { written[f] = t; }, reportsOf: (pj, r) => r, run: async o => { runs.push(o); return { ok: true }; } });
  const j = jobs.get((await implement(project, { node: 'c' })).job);
  for (let i = 0; j.status === 'running' && i < 500; i++) await new Promise(r => setTimeout(r, 10));
  assert.deepEqual([j.status, j.lines], ['ok', ['c: its module top on its own chip (XC3S250E-CP132), its constraints c/constraints/top.ucf, built in build/nodes/c/.', 'c: done.']]);
  assert.deepEqual([runs[0].project.board, runs[0].project.device], [null, { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }]);
  assert.equal(JSON.parse(written['build/nodes/c/built-from.json']).node.chip, 'xc3s250e-cp132');
});
