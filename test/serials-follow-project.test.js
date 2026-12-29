// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The serial numbers of a project's devices' boards follow the project (#11631): renamed, it keeps them; deleted, another
// imported with its name has none of them; given an id (it is shared), it has them still. In the local server and in the
// browser edition. Before, a rename lost them, and the other project of the name had them. No USB, nothing programmed.
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';

const tmp = await scratchEnv('silinx-serials-project-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { setLocalSerial } = await import('../server/board-serials.js');
const { boardSerials } = await import('../server/board-identify.js');
const BENCH = 'bench.circ.json';
const PAIR = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'verilog', wires: [],
  parts: [['A', 'd1'], ['B', 'd2']].map(([id, label], i) => ({ id, type: 'fpga-basys2', x: i * 300, y: 0, label })) });
// (a project whose bench comes whole, as an imported one's: no device placed one by one)
const whole = async (name, more = {}) => {
  const dir = path.join(process.env.SILINX_WORKSPACE, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, BENCH), PAIR);
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ format: 6, name, files: [], ...more }));
};
const KEPT = { serials: { d1: 'AAA', d2: null }, ask: [] }, NONE = { serials: {}, ask: [] };
const remember = async name => { const pj = await P.readProject(name); await setLocalSerial(pj, name, 'd1', 'AAA', 'A'); await setLocalSerial(pj, name, 'd2', null, 'B'); };

test('the local server: a project renamed, its case alone too, and deleted', async () => {
  await whole('a');
  await remember('a');
  assert.deepEqual(await boardSerials('a'), KEPT);
  await P.renameProject('a', 'b');
  assert.deepEqual(await boardSerials('b'), KEPT);
  await P.renameProject('b', 'B');
  assert.deepEqual(await boardSerials('B'), KEPT);
  await whole('a');
  assert.deepEqual(await boardSerials('a'), NONE);
  await P.deleteProject('B');
  await whole('B');
  assert.deepEqual(await boardSerials('B'), NONE);
});

test('the local server: a rename that fails leaves them under the name it had', async () => {
  await whole('c');
  await remember('c');
  await assert.rejects(P.renameProject('c', 'd', { after: async () => { throw new Error('stopped'); } }), /stopped/);
  const now = fs.existsSync(path.join(process.env.SILINX_WORKSPACE, 'c')) ? 'c' : 'd';
  assert.deepEqual(await boardSerials(now), KEPT);
});

test('the local server: one that is given an id has them still, renamed too; what it keeps next is by its id', async () => {
  await whole('e');
  await remember('e');
  const id = '00000000-0000-4000-8000-000000000001';
  await whole('e', { id });
  assert.deepEqual(await boardSerials('e'), KEPT);
  await P.renameProject('e', 'f');
  assert.deepEqual(await boardSerials('f'), KEPT);
  await setLocalSerial(await P.readProject('f'), 'f', 'd2', 'BBB', 'B');
  assert.deepEqual(await boardSerials('f'), { serials: { d1: 'AAA', d2: 'BBB' }, ask: [] });
  await P.renameProject('f', 'g');
  assert.deepEqual((await boardSerials('g')).serials, { d1: 'AAA', d2: 'BBB' });
  await whole('f');
  assert.deepEqual(await boardSerials('f'), NONE);
});

test('the browser edition: renamed, and deleted', async () => {
  registerHooks({ resolve: (s, c, next) => (s === 'silinx-examples' ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
    : next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c)) });
  globalThis.localStorage = memStorage();
  const { api } = await import('../web/js/api-local.js');
  const make = async name => { await api.createProject({ name }); await api.writeFile(name, BENCH, PAIR); };
  await make('a');
  await api.rememberBoard('a', 'd1', 'AAA');
  await api.rememberBoard('a', 'd2', null);
  await api.renameProject('a', 'b');
  assert.deepEqual(await api.boardSerials('b'), KEPT);
  assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem('silinx.boardSerials'))), ['b']);
  await api.deleteProject('b');
  assert.deepEqual(JSON.parse(localStorage.getItem('silinx.boardSerials')), {});
});
