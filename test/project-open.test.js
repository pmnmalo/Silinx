// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before migrated when it opens, in one place (#7201, core/project-open.js): its steps on an in-memory
// project (a bench made, a single device's files moved into its folder, a System document's or an old bench's onto the
// bench, a refusal, an untrusted project left as it is), each with its version kept first, once; and every example as a
// project of before (its bench gone, its files at its root) opened by the local server (server/bench-migrate.js), by the
// browser edition's store (web/js/project-store.js) and by the module alone, the three giving the same project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { openMigration } from '../core/project-open.js';
import { benchFromProject } from '../core/device-settings.js';
import { BENCH_PATH, OLD_BENCH_PATH } from '../core/system-doc.js';
import { newProjectJson } from '../core/project-defaults.js';
import { asSystemProject } from '../core/project-kind.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv } from './server-helpers.js';

const EX = path.join(import.meta.dirname, '..', 'examples');

// an in-memory project's io: its files' texts by path, what was done in order (`log`)
function memIo(name, project, texts, { deviceFolders = true, older = false } = {}) {
  const log = [], files = { ...texts };
  const io = {
    name, project, files: Object.keys(files), deviceFolders,
    read: async (f) => { if (!(f in files)) throw new Error('none'); return files[f]; },
    older: async () => older,
    keepVersion: async () => { log.push('version'); },
    // (as the stores write it, #7191: a single device's settings onto its bench's part)
    writeProject: async (j) => { log.push('silinx.json'); io.saved = j; const sp = benchFromProject(j, files[BENCH_PATH] ?? null); if (sp?.bench) files[BENCH_PATH] = sp.bench; },
    writeFile: async (f, t) => { log.push(`write ${f}`); files[f] = t; },
    renameFile: async (from, to) => {
      log.push(`rename ${from}`);
      for (const f of Object.keys(files)) if (f === from || f.startsWith(`${from}/`)) { files[to + f.slice(from.length)] = files[f]; delete files[f]; }
    },
    deleteFile: async (f) => { log.push(`delete ${f}`); delete files[f]; },
    migrated: async (m) => { log.push(`record ${JSON.stringify(m)}`); },
  };
  return { io, log, files };
}

// an example's files (its texts by path) and its silinx.json
function example(name) {
  const dir = path.join(EX, name), texts = {};
  for (const f of fs.readdirSync(dir, { recursive: true }).map((x) => String(x).split(path.sep).join('/'))) {
    if (f !== 'silinx.json' && fs.statSync(path.join(dir, f)).isFile()) texts[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), texts };
}

// an example as a project of before (#6834, #7013): no bench; a single device's files at its root, as the examples' are
const ofBefore = ({ json, texts }) => ({ json, texts: Object.fromEntries(Object.entries(texts).filter(([f]) => f !== BENCH_PATH)) });

test('#7201 untrusted: left as it is, nothing read nor written', async () => {
  const { io, log } = memIo('U', { ...newProjectJson('U', { board: 'basys2' }), trusted: false }, { 'top.vhd': '' });
  io.read = () => assert.fail('read');
  assert.equal(await openMigration(io), null);
  assert.deepEqual(log, []);
});

test('#7201 a Circuit project with no bench: its bench, its version kept first, once; opened again, nothing', async () => {
  const pj = newProjectJson('C', { kind: 'design' });
  const { io, log, files } = memIo('C', pj, {});
  assert.deepEqual(await openMigration(io), { migrated: [BENCH_PATH], removed: [], refused: null });
  assert.deepEqual(log, ['version', `write ${BENCH_PATH}`]);
  assert.equal(JSON.parse(files[BENCH_PATH]).name, 'bench');
  const again = memIo('C', pj, files);
  assert.equal(await openMigration(again.io), null);
  assert.deepEqual(again.log, []);
});

test('#7201 a single device project of before: its bench made, its files moved into basys2/, said; an older silinx.json its own version; the folders off, its bench alone', async () => {
  const old = ofBefore(example('traffic-fpga'));
  const run = memIo('T', old.json, old.texts);
  const r = await openMigration(run.io);
  assert.deepEqual(r, { migrated: [BENCH_PATH], removed: [], refused: null,
    moved: 'Project "T": its files moved into its device\'s folder, basys2/ (constraints, sim, src), its version before kept.' });
  assert.deepEqual([...run.log.slice(0, 2), run.log.at(-1)], ['version', `write ${BENCH_PATH}`, 'silinx.json']);   // (its description last, #7191)
  assert.equal(run.io.saved.constraints, 'basys2/constraints/traffic.ucf');
  assert.equal(JSON.parse(run.files['basys2/src/traffic.fsm.json']).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(run.files[BENCH_PATH]).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['basys2']);
  assert.ok(!Object.keys(run.files).some((f) => /^(src|sim|constraints)\//.test(f)), Object.keys(run.files).join(', '));
  // (its silinx.json older: its first write keeps that version, ours none)
  const older = memIo('T', old.json, old.texts, { older: true });
  await openMigration(older.io);
  assert.ok(!older.log.includes('version'), older.log.join(', '));
  // (the device folders off: its bench made, its files where they are)
  const off = memIo('T', old.json, old.texts, { deviceFolders: false });
  assert.deepEqual(await openMigration(off.io), { migrated: [BENCH_PATH], removed: [], refused: null });
  assert.deepEqual(off.log, ['version', `write ${BENCH_PATH}`]);
});

test('#7201 a processor board project\'s bench of before renamed, recorded; a System document that does not read refused, nothing written', async () => {
  const pj = asSystemProject({ name: 'S' });
  const bench = { format: 'silinx-circuit', version: 1, name: 'shield', parts: [], wires: [] };
  const run = memIo('S', pj, { [OLD_BENCH_PATH]: JSON.stringify(bench), 's.stim.json': '{"controls":[{"node":"shield"}]}', 'uno/main.c': '' });
  assert.deepEqual(await openMigration(run.io), { migrated: [BENCH_PATH, 's.stim.json'], removed: [OLD_BENCH_PATH], refused: null });
  assert.deepEqual(run.log, ['version', `write ${BENCH_PATH}`, 'write s.stim.json', `delete ${OLD_BENCH_PATH}`,
    `record ${JSON.stringify({ from: [OLD_BENCH_PATH], to: [BENCH_PATH, 's.stim.json'] })}`]);
  assert.equal(JSON.parse(run.files[BENCH_PATH]).name, 'bench');
  assert.equal(run.files['s.stim.json'], '{"controls":[{"node":"bench"}]}');
  const bad = memIo('S', pj, { 's.sys.json': '{ not json' });
  const r = await openMigration(bad.io);
  assert.ok(r.refused?.startsWith('s.sys.json: '), r.refused);
  assert.deepEqual([r.migrated, r.removed, bad.log], [[], [], []]);
  // (a multi-device project with neither: nothing)
  assert.equal(await openMigration(memIo('S', pj, { 'uno/main.c': '' }).io), null);
});

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-project-open-'); P = await import('../server/projects.js'); });
after(() => tmp && fsp.rm(tmp, { recursive: true, force: true }));

test('#7201 every example as a project of before: the local server, the browser edition\'s store and the module alone open it the same', async () => {
  const was = process.env.SILINX_DEVICE_FOLDERS;
  process.env.SILINX_DEVICE_FOLDERS = '1';
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  let n = 0;
  try {
    for (const name of fs.readdirSync(EX).sort()) {
      const old = ofBefore(example(name));
      const pname = `Ex${++n}`;
      // the module alone
      const mem = memIo(pname, { ...old.json, name: pname }, old.texts);
      const r = await openMigration(mem.io);
      // the browser edition's store
      const store = browserStore(memStorage()), ops = projectOps(() => store, {}, { beforeMigrate: async () => {}, deviceFolders: () => true });
      await store.create(pname, { ...old.json, name: pname }, old.texts);
      const b = await ops.project(pname), bf = (await store.load(pname, { fresh: true })).files;
      assert.equal(b.moved, r?.moved, name);
      assert.deepEqual(Object.keys(bf).sort(), Object.keys(mem.files).sort(), name);
      for (const f of Object.keys(bf)) assert.equal(bf[f], mem.files[f], `${name}: ${f}`);
      // the local server
      const dir = P.projectDir(pname);
      for (const [f, t] of Object.entries(old.texts)) { await fsp.mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await fsp.writeFile(path.join(dir, f), t); }
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, 'silinx.json'), JSON.stringify({ ...old.json, name: pname }, null, 2));
      await P.trustProject(pname);
      assert.deepEqual(await migrateOnOpen(P, pname), r, name);
      assert.deepEqual((await P.fileTree(pname)).sort(), Object.keys(mem.files).sort(), name);
      for (const f of Object.keys(mem.files)) assert.equal(await P.readFile(pname, f), mem.files[f], `${name}: ${f}`);
    }
  } finally {
    if (was === undefined) delete process.env.SILINX_DEVICE_FOLDERS; else process.env.SILINX_DEVICE_FOLDERS = was;
  }
  assert.ok(n >= 70, `${n} examples`);
});

// #7426: a multi-device project of before whose device is named lib (its folder lib/, now the Library's): renamed lib_2 as it
// opens, its folder and its drawing's link to its HDL with it, its bench's part, warned; its version kept first; opened
// again, nothing
test('#7426 a device named lib: renamed lib_2 as it opens, its folder and links with it, warned', async () => {
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'lib', module: 'top' }, { id: 'F2', type: 'fpga-nexys2', x: 80, y: 0, label: 'nexys2', module: 'top' }], wires: [] };
  const fsm = JSON.stringify({ format: 'silinx-fsm', generatedFile: 'lib/src/ctl.vhd' });
  const pj = asSystemProject({ ...newProjectJson('libdev'), files: [{ path: 'lib/src/top.vhd', lang: 'vhdl', role: 'design' }] });
  const { io, log, files } = memIo('libdev', pj, { [BENCH_PATH]: JSON.stringify(bench), 'lib/src/top.vhd': '-- top\n', 'lib/src/ctl.fsm.json': fsm, 'lib/src/ctl.vhd': '-- ctl\n', 'nexys2/src/top.vhd': '-- top\n' });
  const r = await openMigration(io);
  assert.deepEqual(r, { migrated: [], removed: [], refused: null, moved: 'WARNING: the device lib renamed lib_2: lib is a reserved name of the project (its root\'s src, sim, lib, constraints); its folder lib/ is lib_2/ now' });
  assert.deepEqual(log.slice(0, 2), ['version', 'rename lib']);
  assert.deepEqual(Object.keys(files).filter((f) => /^lib/.test(f)).sort(), ['lib_2/src/ctl.fsm.json', 'lib_2/src/ctl.vhd', 'lib_2/src/top.vhd']);
  assert.equal(JSON.parse(files['lib_2/src/ctl.fsm.json']).generatedFile, 'lib_2/src/ctl.vhd');
  assert.deepEqual(JSON.parse(files[BENCH_PATH]).parts.map((p) => p.label), ['lib_2', 'nexys2']);
  // (opened again: nothing of it)
  const again = memIo('libdev', pj, files);
  const r2 = await openMigration(again.io);
  assert.ok(!r2?.moved?.includes('reserved'), JSON.stringify(r2));
});
