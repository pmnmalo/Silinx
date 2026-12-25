// A single device project's bench of before, shield/shield.circ.json, renamed bench.circ.json as a multi-device project's (#6788,
// core/bench-migrate.js renameOldBench): its circuit named bench, its stimuli on the node bench; when it opens on the local
// server (its version kept first) and in the browser edition's stores.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { renameOldBench, migrateToBench } from '../core/bench-migrate.js';
import { OLD_BENCH_PATH, BENCH_PATH, benchFileOf } from '../core/bench-doc.js';
import { SHIELD_PATH, SHIELD_ID } from '../core/processor-shield.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { DEFAULT_DEVICE as DEFAULT } from '../core/project-defaults.js';
import { scratchEnv } from './server-helpers.js';

let tmp, P, V, handle;
before(async () => {
  tmp = await scratchEnv('silinx-bench-rename-');
  P = await import('../server/projects.js');
  V = await import('../server/versions.js');
  ({ handle } = await import('../server/mcp.js'));
});
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

const OLD = `${JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'shield', parts: [], wires: [] }, null, 2)}\n`;
const STIM = '{\n  "controls": [\n    { "node": "shield", "control": "BTN0" },\n    { "node": "uno", "control": "D2" }\n  ]\n}\n';

test('the bench\'s path and node a multi-device project\'s; an old one renamed, its name and its stimuli\'s node; kept when a bench is there', () => {
  assert.deepEqual([SHIELD_PATH, SHIELD_ID, OLD_BENCH_PATH], [BENCH_PATH, 'bench', 'shield/shield.circ.json']);
  const r = renameOldBench([OLD_BENCH_PATH, 'uart.stim.json', 'other.stim.json', 'uno/a.ino'], { [OLD_BENCH_PATH]: OLD, 'uart.stim.json': STIM, 'other.stim.json': '{}' });
  assert.deepEqual(r.removes, [OLD_BENCH_PATH]);
  assert.deepEqual(r.writes.map((w) => w.path), [BENCH_PATH, 'uart.stim.json']);
  assert.equal(JSON.parse(r.writes[0].text).name, 'bench');
  assert.deepEqual(JSON.parse(r.writes[1].text).controls.map((c) => c.node), ['bench', 'uno']);
  // (migrateToBench's, with no System document; text that does not read moved as it is)
  assert.deepEqual(migrateToBench([OLD_BENCH_PATH], { [OLD_BENCH_PATH]: 'x' }), { writes: [{ path: BENCH_PATH, text: 'x' }], removes: [OLD_BENCH_PATH], warnings: [] });
  assert.equal(renameOldBench([OLD_BENCH_PATH, BENCH_PATH], {}), null);
  assert.equal(renameOldBench(['uno/a.ino'], {}), null);
  // (read as the bench till it opens)
  assert.equal(benchFileOf([OLD_BENCH_PATH, 'uno/a.ino']), OLD_BENCH_PATH);
});

test('the local server: an old single device project\'s bench renamed when it opens, its version kept first; the MCP reading it, its old path too', async () => {
  await P.createProject({ name: 'OldUno', template: 'uart-arduino' });
  const dir = P.projectDir('OldUno'), stim = (await fs.readdir(dir)).find((f) => f.endsWith('.stim.json'));
  // (as it was before #6788)
  await fs.mkdir(path.join(dir, 'shield'));
  await fs.rename(path.join(dir, 'bench.circ.json'), path.join(dir, 'shield', 'shield.circ.json'));
  const was = await fs.readFile(path.join(dir, 'shield', 'shield.circ.json'), 'utf8');
  await fs.writeFile(path.join(dir, 'shield', 'shield.circ.json'), was.replace('"name": "bench"', '"name": "shield"'));
  await fs.writeFile(path.join(dir, stim), (await fs.readFile(path.join(dir, stim), 'utf8')).replaceAll('"node": "bench"', '"node": "shield"'));
  // (its description of then: format 5, what it is in it, #7925)
  const json = JSON.parse(await fs.readFile(path.join(dir, 'silinx.json'), 'utf8'));
  await fs.writeFile(path.join(dir, 'silinx.json'), JSON.stringify({ ...json, version: 5, profile: 'embedded', board: 'arduino-uno', top: '', device: DEFAULT }, null, 2));
  const info = await call('project_info', { project: 'OldUno' });
  assert.equal(info.isError, false, info.text);
  assert.deepEqual(info.data.deviceDetails.map((n) => n.id), ['uno', 'bench']);
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'bench.circ.json'), 'utf8')).name, 'bench');
  await assert.rejects(fs.stat(path.join(dir, 'shield', 'shield.circ.json')));
  assert.doesNotMatch(await fs.readFile(path.join(dir, stim), 'utf8'), /"node": "shield"/);
  assert.deepEqual((await V.serverVersions(P).list('OldUno')).map((v) => v.reason), ['before-migrate']);
  // (Check Bench: the bench's)
  const c = await call('check_drawing', { project: 'OldUno', file: 'shield/shield.circ.json' });
  assert.match(c.text, /^Process "Check Bench" of bench\.circ\.json completed successfully\.$/m);
  // (opened again: its description in format 6, #7925, a version kept first; then nothing more to do)
  await call('project_info', { project: 'OldUno' });
  assert.deepEqual((await V.serverVersions(P).list('OldUno')).map((v) => v.reason), ['before-migrate', 'before-migrate']);
  assert.equal('board' in JSON.parse(await fs.readFile(path.join(dir, 'silinx.json'), 'utf8')), false);
  assert.equal((await P.readProject('OldUno')).board, 'arduino-uno');
  await call('project_info', { project: 'OldUno' });
  assert.equal((await V.serverVersions(P).list('OldUno')).length, 2);
});

test('the browser edition: an old single device project\'s bench renamed when it opens, beforeMigrate first', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { calls.push([name, Object.keys((await store.load(name)).files).includes(OLD_BENCH_PATH)]); } });
  await ops.create({ name: 'OldPico', template: 'empty', start: 'multi' });
  await store.removePath('OldPico', BENCH_PATH);   // (a project of before: its bench in shield/ alone)
  // (its description of then: format 5, what it is in it, #7925)
  await store.saveJson('OldPico', { ...(await store.load('OldPico')).json, version: 5, profile: 'embedded', board: null, top: '', device: DEFAULT });
  await ops.writeFile('OldPico', OLD_BENCH_PATH, OLD);
  await ops.writeFile('OldPico', 'a.stim.json', STIM);
  const p = await ops.project('OldPico');
  assert.ok(p.fileTree.includes(BENCH_PATH) && !p.fileTree.includes(OLD_BENCH_PATH), p.fileTree.join(', '));
  assert.deepEqual(calls, [['OldPico', true]]);
  const files = (await store.load('OldPico', { fresh: true })).files;
  assert.equal(JSON.parse(files[BENCH_PATH]).name, 'bench');
  assert.doesNotMatch(files['a.stim.json'], /"shield"/);
});
