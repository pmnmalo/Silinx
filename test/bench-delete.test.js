// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Deleting bench.circ.json (#7923): a single device's bench holds its board, device and settings (format 5, #7892), which
// would go with it (the project made again a circuit): its deletion refused, as the local server's REST, the MCP's
// delete_file and the browser edition's store say it; the file and the project's board kept. A bench with no device is
// deleted as any file (made again as it opens).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { benchDeleteRefusal } from '../core/device-settings.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { CONSOLE_PT_PATTERNS } from '../web/js/i18n-console.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-bench-delete-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const REFUSED = `${BENCH_PATH} holds the project's device (its board, device and settings): not deleted; take the device off the bench first`;

test('#7923 benchDeleteRefusal: a bench whose one FPGA holds the settings, refused; no device, several, none to read: null', () => {
  const board = { id: 'B1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2' };
  assert.equal(benchDeleteRefusal(JSON.stringify({ parts: [board], wires: [] })), REFUSED);
  assert.equal(benchDeleteRefusal(JSON.stringify({ parts: [], wires: [] })), null);
  assert.equal(benchDeleteRefusal(JSON.stringify({ parts: [board, { ...board, id: 'B2', label: 'two' }], wires: [] })), null);
  assert.equal(benchDeleteRefusal('not json'), null);
  assert.equal(benchDeleteRefusal(null), null);
  // (in Portuguese)
  const pt = CONSOLE_PT_PATTERNS.find(([re]) => re.test(REFUSED));
  assert.equal(REFUSED.replace(pt[0], pt[1]), 'bench.circ.json tem o dispositivo do projeto (a sua placa, dispositivo e definições): não apagado; retire primeiro o dispositivo da bancada');
});

test('#7923 the local server and the MCP: a single device\'s bench not deleted, its board kept; a circuit\'s bench deleted', async () => {
  await ok('new_project', { name: 'one', start: 'single', board: 'basys2' });
  await assert.rejects(P.deleteFile('one', BENCH_PATH, { trash: true }), (e) => e.status === 409 && e.message === REFUSED);
  const r = await call('delete_file', { project: 'one', path: BENCH_PATH });
  assert.deepEqual([r.isError, r.text], [true, `delete_file: ${REFUSED}`]);
  assert.ok((await P.fileTree('one')).includes(BENCH_PATH));
  assert.equal((await P.readProject('one')).board, 'basys2');
  // (a circuit's: deleted, into the trash)
  await ok('new_project', { name: 'circ', start: 'circuit' });
  const d = await ok('delete_file', { project: 'circ', path: BENCH_PATH });
  assert.equal(d.data.deleted, BENCH_PATH);
});

test('#7923 the browser edition\'s store: the same refusal, the file kept', async () => {
  const store = browserStore(memStorage()), ops = projectOps(() => store, {});
  await ops.create({ name: 'Nw', template: 'empty', board: 'basys2' });
  await assert.rejects(ops.deleteFile('Nw', BENCH_PATH, { trash: true }), (e) => e.status === 409 && e.message === REFUSED);
  assert.ok((await store.load('Nw', { fresh: true })).files[BENCH_PATH]);
  assert.equal((await ops.load('Nw')).json.board ?? (await ops.project('Nw')).board, 'basys2');
});
