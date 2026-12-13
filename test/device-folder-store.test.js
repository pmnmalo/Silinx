// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The browser edition's store (web/js/project-store.js, #7013): a single device's project of before moved into its
// device's folder as it opens, its version kept first (beforeMigrate), the line that says it returned once; a new
// FPGA project made in its device's folder; a project laid out at its root moved as it opens (#7925: one layout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { BENCH_PATH } from '../core/bench-doc.js';

const ROOT = path.join(import.meta.dirname, '..');
// an example's files as a store holds them (its texts by path), silinx.json apart
function example(name) {
  const dir = path.join(ROOT, 'examples', name), files = {};
  const walk = (p, r) => { for (const x of fs.readdirSync(p, { withFileTypes: true })) { const rr = r ? `${r}/${x.name}` : x.name; if (x.isDirectory()) walk(path.join(p, x.name), rr); else if (rr !== 'silinx.json') files[rr] = fs.readFileSync(path.join(dir, rr), 'utf8'); } };
  walk(dir, '');
  return { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files };
}

test('#7013 the browser edition: a project of before moved into basys2/ as it opens, its version first, said once', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { calls.push([name, Object.keys((await store.load(name)).files).some((f) => f.startsWith('src/'))]); } });
  const { json, files } = example('traffic-fpga');
  await store.create('Tr', { ...json, name: 'Tr' }, files);
  const p = await ops.project('Tr');
  // (then, in the same opening, its constraints file named after its top, #8302)
  assert.equal(p.moved, 'Project "Tr": its files moved into its device\'s folder, basys2/ (constraints, sim, src), its version before kept.\nProject "Tr": basys2: its constraints file basys2/constraints/traffic.ucf renamed basys2/constraints/top.ucf, its top top\'s (a constraints file per top module, #8302), its version before kept.');
  assert.equal(p.constraints, 'basys2/constraints/top.ucf');
  assert.ok(p.files.every((f) => /^basys2\/(src|sim)\//.test(f.path)));
  assert.ok(p.fileTree.includes('basys2/src/traffic.fsm.json') && !p.fileTree.some((f) => /^(src|sim|constraints)\//.test(f)), p.fileTree.join(', '));
  const saved = await store.load('Tr', { fresh: true });
  assert.equal(JSON.parse(saved.files['basys2/src/traffic.fsm.json']).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(saved.files[BENCH_PATH]).parts.filter((x) => x.type === 'fpga-basys2').map((x) => x.label), ['basys2']);
  assert.deepEqual(calls, [['Tr', true]], 'its version kept first, once, as it was');
  const again = await ops.project('Tr');
  assert.equal(again.moved, undefined);
  assert.equal(calls.length, 1);
  // (a new FPGA project: in its device's folder, its bench's part named by it)
  await ops.create({ name: 'Nw', template: 'empty', board: 'basys2' });
  const nw = await store.load('Nw');
  assert.equal((await ops.load('Nw')).json.constraints, 'basys2/constraints/top.ucf');   // (on its bench's part, #7191)
  assert.deepEqual(JSON.parse(nw.files[BENCH_PATH]).parts.map((x) => [x.type, x.label]), [['fpga-basys2', 'basys2']]);
});

test('#7925 the browser edition: a project of format 5 laid out at its root (made where the device folders were off): moved into basys2/ as it opens, its version kept, said; a new project in its folder', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { calls.push(name); } });
  const { json, files } = example('pong-fpga');
  const { missingBench } = await import('../core/project-bench.js');
  await store.create('Po', { ...json, name: 'Po', version: 5 }, { ...files, [BENCH_PATH]: missingBench(json, Object.keys(files)).text });
  const p = await ops.project('Po');
  assert.match(p.moved, /^Project "Po": its files moved into its device's folder, basys2\/ /);
  assert.equal(p.constraints, 'basys2/constraints/pong.ucf');   // (named after its top in the same opening, #8302)
  assert.ok(!p.fileTree.some((f) => /^(src|sim|constraints)\//.test(f)), p.fileTree.join(', '));
  assert.deepEqual(calls, ['Po']);
  await ops.create({ name: 'Nw', template: 'empty', board: 'basys2' });
  assert.equal((await ops.load('Nw')).json.constraints, 'basys2/constraints/top.ucf');
});

test('#7013 the browser edition: a project made from an FPGA example in its device\'s folder at once, no version kept', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ex = example('traffic-fpga');
  const ops = projectOps(() => store, { 'traffic-fpga': ex }, { beforeMigrate: async (name) => { calls.push(name); } });
  await ops.create({ name: 'ExT', template: 'traffic-fpga' });
  const p = await store.load('ExT');
  assert.equal((await ops.load('ExT')).json.constraints, 'basys2/constraints/top.ucf');   // (on its bench's part, #7191; named after its top, #8302)
  assert.ok(Object.keys(p.files).includes('basys2/src/traffic.fsm.json') && !Object.keys(p.files).some((f) => /^(src|sim|constraints)\//.test(f)));
  assert.equal(JSON.parse(p.files['basys2/src/traffic.fsm.json']).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(p.files['bench.circ.json']).parts.map((x) => [x.type, x.label]), [['fpga-basys2', 'basys2']]);
  assert.equal((await ops.project('ExT')).moved, undefined);
  assert.deepEqual(calls, []);
});

test('#7297 the browser edition: a new project with no board in its default chip\'s folder, xc3s250e/, not device/; opened again, not moved', async () => {
  const store = browserStore(memStorage()), calls = [];
  const ops = projectOps(() => store, {}, { beforeMigrate: async (name) => { calls.push(name); } });
  await ops.create({ name: 'Nb', template: 'empty' });
  const p = await ops.project('Nb');
  assert.equal((await ops.load('Nb')).json.constraints, 'xc3s250e/constraints/top.ucf');
  assert.equal(p.moved, undefined, 'not moved again as it opens');
  assert.ok(!p.fileTree.some((f) => f.startsWith('device/')), p.fileTree.join(', '));
  assert.deepEqual(calls, []);
});
