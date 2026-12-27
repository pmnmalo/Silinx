// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The serial number of a device's board follows the device when it is renamed, and goes with it when it is removed (#11295):
// two boards of one kind (stand-ins: no USB, nothing programmed), each device matched to its own before and after one takes
// the other's name, by the MCP's edit_circuit in the local server, and in the browser edition. Before, it
// stayed under the old name: the device that took it was matched to the other's board.
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';
import { readBenchModel } from '../core/bench-doc.js';
import { boardLines, matchBoards, withSerials } from '../core/bench-usb.js';

const tmp = await scratchEnv('silinx-serial-follows-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok } = mcpTools(handle);
const P = await import('../server/projects.js');
const { localSerials, setLocalSerial } = await import('../server/board-serials.js');
const { boardSerials } = await import('../server/board-identify.js');
const BENCH = 'bench.circ.json', BOARD = 'fpga-icebreaker';
const USB = ['AAA', 'BBB'].map(serial => ({ vendor: '0403', product: '6010', serial, name: 'iCEBreaker V1.0e' }));
const part = (id, label, type = BOARD) => ({ id, type, x: 0, y: 0, label });
const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', parts, wires: [] });
// each device's board: { device: its serial number, or null }; the warnings of the match
function matched(text, serials) {
  const m = matchBoards(withSerials(readBenchModel(text, { path: BENCH }).system, serials), USB);
  return { boards: Object.fromEntries(m.nodes.map(n => [n.id, n.device?.serial ?? null])), warnings: boardLines(m, USB).filter(l => /^WARNING/.test(l)) };
}

test('two boards of one kind, one device renamed, the other given its name: each its own board; exchanged; removed', async () => {
  const project = 'pair';
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: BENCH, operations: ['d1', 'd2'].map((label, i) => ({ op: 'add', type: BOARD, at: [i * 300, 0], label })) });
  const remember = async (node, serial) => setLocalSerial(await P.readProject(project), project, node, serial);
  await remember('d1', 'AAA');
  await remember('d2', 'BBB');
  const now = async () => matched(await P.readFile(project, BENCH), localSerials(await P.readProject(project), project));
  assert.deepEqual(await now(), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
  const id = async label => JSON.parse(await P.readFile(project, BENCH)).parts.find(p => p.label === label).id;
  const [a, b] = [await id('d1'), await id('d2')], edit = (...operations) => ok('edit_circuit', { project, path: BENCH, operations });
  const before = await P.readFile(project, BENCH);
  await edit({ op: 'set', id: a, label: 'x' });
  assert.deepEqual(await now(), { boards: { x: 'AAA', d2: 'BBB' }, warnings: [] });
  await edit({ op: 'set', id: b, label: 'd1' });
  assert.deepEqual(await now(), { boards: { x: 'AAA', d1: 'BBB' }, warnings: [] });
  assert.deepEqual((await boardSerials(project)).serials, { x: 'AAA', d1: 'BBB' });
  // (the bench as it was, as Undo writes it)
  await P.writeFile(project, BENCH, before);
  assert.deepEqual(await now(), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
  // (one forgotten stays so under its new name)
  await remember('d2', null);
  await edit({ op: 'set', id: b, label: 'y' });
  assert.deepEqual((await boardSerials(project)).serials, { d1: 'AAA', y: null });
  // (removed: none for the device that takes its name, nor for itself brought back: its board asked for, two of its kind connected)
  const both = await P.readFile(project, BENCH);
  await edit({ op: 'delete', id: a });
  await P.writeFile(project, BENCH, both);
  const again = await now();
  assert.deepEqual(again.boards, { d1: null, y: null });
  assert.deepEqual(again.warnings, ['d1', 'y'].map(n => `WARNING: ${n}: 2 connected boards could be it (USB 0403:6010, serial AAA (iCEBreaker V1.0e); USB 0403:6010, serial BBB (iCEBreaker V1.0e)): give it its board's serial number`));
  await edit({ op: 'delete', id: a });
  assert.deepEqual((await boardSerials(project)).serials, { y: null });
  await edit({ op: 'add', type: BOARD, at: [0, 0], label: 'd1' });
  assert.deepEqual((await boardSerials(project)).serials, { y: null });
});

test('a bench not written since a build cannot be moved: the serial numbers as they were', async t => {
  const project = 'stuck';
  await P.createProject({ name: project });
  await P.writeFile(project, BENCH, bench(part('A', 'd1'), part('B', 'd2')));
  const pj = await P.readProject(project);
  await setLocalSerial(pj, project, 'd1', 'AAA');
  await setLocalSerial(pj, project, 'd2', 'BBB');
  fs.mkdirSync(path.join(P.projectDir(project), 'build', 'nodes', 'd1'), { recursive: true });
  const { default: fsp } = await import('node:fs/promises'), rename = fsp.rename;
  t.mock.method(fsp, 'rename', async (a, b) => { if (String(b).endsWith('d1-moving')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rename(a, b); });
  await assert.rejects(P.writeFile(project, BENCH, bench(part('A', 'd2'), part('B', 'd1'))), /could not be moved \(EBUSY\)/);
  t.mock.restoreAll();
  assert.deepEqual(localSerials(pj, project), { d1: 'AAA', d2: 'BBB' });
});

test('the browser edition: each device its own board after the names are exchanged; as they were when a build is not moved', async () => {
  const { browserStore, projectOps } = await import('../web/js/project-store.js');
  const { devicesMoved } = await import('../web/js/api-local-moves.js');
  const store = browserStore(memStorage()), own = {};
  const serials = { read: name => own[name] ?? {}, write: (name, s) => { own[name] = s; } };
  const ops = projectOps(() => store, {}, { devicesMoved: (name, moves) => devicesMoved(name, moves, { store, serials }) });
  await ops.create({ name: 'B' });
  await ops.writeFile('B', BENCH, bench(part('A', 'd1'), part('B', 'd2')));
  own.B = { d1: 'AAA', d2: 'BBB' };   // (stored once the devices are there)
  const now = async () => matched(await ops.readFile('B', BENCH), own.B);
  assert.deepEqual(await now(), { boards: { d1: 'AAA', d2: 'BBB' }, warnings: [] });
  await ops.writeFile('B', BENCH, bench(part('A', 'd2'), part('B', 'd1')));
  assert.deepEqual(await now(), { boards: { d2: 'AAA', d1: 'BBB' }, warnings: [] });
  const was = await ops.readFile('B', BENCH), renamePath = store.renamePath;
  store.renamePath = async () => { throw new Error('full'); };
  await assert.rejects(ops.writeFile('B', BENCH, bench(part('A', 'd1'), part('B', 'd2'))), /full/);
  store.renamePath = renamePath;
  assert.deepEqual([await ops.readFile('B', BENCH), own.B], [was, { d2: 'AAA', d1: 'BBB' }]);
  await ops.writeFile('B', BENCH, bench(part('B', 'd1')));
  assert.deepEqual(own.B, { d1: 'BBB' });
});

test('the browser edition\'s own storage: Remember, then the names exchanged, one removed', async () => {
  registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
    : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
  globalThis.localStorage = memStorage();
  const { api } = await import('../web/js/api-local.js');
  await api.createProject({ name: 'B' });
  await api.writeFile('B', BENCH, bench(part('A', 'd1'), part('B', 'd2')));
  await api.rememberBoard('B', 'd1', 'AAA');
  await api.rememberBoard('B', 'd2', 'BBB');
  await api.writeFile('B', BENCH, bench(part('A', 'd2'), part('B', 'd1')));
  assert.deepEqual((await api.boardSerials('B')).serials, { d2: 'AAA', d1: 'BBB' });
  await api.writeFile('B', BENCH, bench(part('B', 'd1')));
  assert.deepEqual((await api.boardSerials('B')).serials, { d1: 'BBB' });
});
