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
import { benchFromProject, projectFromBench } from '../core/device-settings.js';
import { BENCH_PATH, FOLDER_BENCH_PATH, OLD_BENCH_PATH } from '../core/bench-doc.js';
import { newProjectJson } from '../core/project-defaults.js';
import { missingBench } from '../core/project-bench.js';
import { asSystemProject } from '../core/project-start.js';
import { browserStore, projectOps } from '../web/js/project-store.js';
import { memStorage } from './fixtures/mem-storage.js';
import { scratchEnv } from './server-helpers.js';

const EX = path.join(import.meta.dirname, '..', 'examples');

// an in-memory project's io: its files' texts by path, what was done in order (`log`)
function memIo(name, project, texts, { older = false, version, failRename = null } = {}) {
  const log = [], files = { ...texts };
  const io = {
    name, project, files: Object.keys(files),
    read: async (f) => { if (!(f in files)) throw new Error('none'); return files[f]; },
    older: async () => older,
    // (its format as stored, #7426: none said, a project of before)
    ...(version ? { version: async () => version } : {}),
    keepVersion: async () => { log.push('version'); },
    // (as the stores write it, #7191: a single device's settings onto its bench's part)
    writeProject: async (j) => { log.push('silinx.json'); io.saved = j; const sp = benchFromProject(j, files[BENCH_PATH] ?? null); if (sp?.bench) files[BENCH_PATH] = sp.bench; },
    writeFile: async (f, t) => { log.push(`write ${f}`); files[f] = t; },
    renameFile: async (from, to) => {
      // (a move that fails, #7925: the disk's refusal)
      if (from === failRename) throw new Error(`${from}: permission denied`);
      log.push(`rename ${from}`);
      for (const f of Object.keys(files)) if (f === from || f.startsWith(`${from}/`)) { files[to + f.slice(from.length)] = files[f]; delete files[f]; }
    },
    deleteFile: async (f) => { log.push(`delete ${f}`); delete files[f]; },
    migrated: async (m) => { log.push(`record ${JSON.stringify(m)}`); },
    // (the project as it is now, as the stores read it again after a step, #8302)
    refresh: async () => ({ project: io.saved ?? project, files: Object.keys(files) }),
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

// an example as a project of before (#6834, #7013): no bench (the examples' in bench/, format 3's); a single device's files
// at its root, as the examples' are
const ofBefore = ({ json, texts }) => ({ json, texts: Object.fromEntries(Object.entries(texts).filter(([f]) => f !== BENCH_PATH && f !== FOLDER_BENCH_PATH)) });

test('#7201 untrusted: left as it is, nothing read nor written', async () => {
  const { io, log } = memIo('U', { ...newProjectJson('U', { board: 'basys2' }), trusted: false }, { 'top.vhd': '' });
  io.read = () => assert.fail('read');
  assert.equal(await openMigration(io), null);
  assert.deepEqual(log, []);
});

test('#7201 a Circuit project with no bench: its bench, its version kept first, once; opened again, nothing', async () => {
  const pj = newProjectJson('C', { start: 'circuit' });
  const { io, log, files } = memIo('C', pj, {});
  assert.deepEqual(await openMigration(io), { migrated: [BENCH_PATH], removed: [], refused: null });
  assert.deepEqual(log, ['version', `write ${BENCH_PATH}`]);
  assert.equal(JSON.parse(files[BENCH_PATH]).name, 'bench');
  const again = memIo('C', pj, files, { version: 7 });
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
  assert.equal(run.io.saved.constraints, 'basys2/constraints/top.ucf');
  assert.equal(JSON.parse(run.files['basys2/src/traffic.fsm.json']).generatedFile, 'basys2/src/traffic.vhd');
  assert.deepEqual(JSON.parse(run.files[BENCH_PATH]).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['basys2']);
  assert.ok(!Object.keys(run.files).some((f) => /^(src|sim|constraints)\//.test(f)), Object.keys(run.files).join(', '));
  // (its silinx.json older: its version kept before anything moves too, once, #10610)
  const older = memIo('T', old.json, old.texts, { older: true });
  await openMigration(older.io);
  assert.deepEqual([older.log[0], older.log.filter((l) => l === 'version').length], ['version', 1]);
});

test('#7925 a move that fails: every move undone, every file rewritten put back, its version kept, an ERROR line that says why; opened again, moved', async () => {
  const old = ofBefore(example('traffic-fpga'));
  const run = memIo('T', old.json, old.texts, { failRename: 'src' });
  const r = await openMigration(run.io);
  assert.deepEqual(r, { migrated: [BENCH_PATH], removed: [], refused: null,
    moved: 'ERROR: Project "T": its files not moved into its device\'s folder, basys2/ (src: permission denied): left as they were, its version before kept.' });
  // (constraints and sim moved, then put back; no description written)
  assert.deepEqual(run.log.filter((l) => l.startsWith('rename') || l === 'silinx.json'), ['rename constraints', 'rename sim', 'rename basys2/sim', 'rename basys2/constraints']);
  assert.equal(run.log[0], 'version');
  assert.deepEqual(Object.keys(run.files).filter((f) => f !== BENCH_PATH).sort(), Object.keys(old.texts).sort());
  for (const f of Object.keys(old.texts)) assert.equal(run.files[f], old.texts[f], f);
  // (its bench made, its device's part as it was: its label not the folder's)
  assert.deepEqual(JSON.parse(run.files[BENCH_PATH]).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['fpga']);
  // (opened again with the disk writable: moved)
  const again = memIo('T', old.json, run.files);
  assert.match((await openMigration(again.io)).moved, /^Project "T": its files moved into its device's folder, basys2\/ /);
});

test('#7201 a processor board project\'s bench of before renamed, recorded; a System document that does not read refused, nothing written', async () => {
  const pj = { ...asSystemProject({ name: 'S' }), profile: 'system' };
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

test('#8043 regression: a multi-device project of before whose bench holds one FPGA, its terminal in its System document only: its System onto its bench, no file moved into a device\'s folder', async () => {
  // (as the server reads it, #7925 A3: its bench's one device on it, its description's profile kept as stored)
  const pj = { format: 'silinx-project', version: 6, name: 'E', profile: 'system', board: null, top: null, files: [], onBench: [{ id: 'fpga', kind: 'fpga' }] };
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 30, label: 'fpga' }, { id: 'S1', type: 'logic-switch', x: 8, y: 25 }], wires: [] };
  const sys = { format: 'silinx-system', version: 2, name: 'emu', nodes: [
    { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: {}, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }], x: 300, y: 0 },
    { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }], x: 0, y: 0 },
    { id: 'bench', kind: 'circuit', circuit: BENCH_PATH, interfaces: [], x: 300, y: 200 },
  ], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] };
  const run = memIo('E', pj, { 'emu.sys.json': JSON.stringify(sys), [BENCH_PATH]: JSON.stringify(bench), 'src/uart.vhd': '' }, { version: 5 });
  const r = await openMigration(run.io);
  assert.deepEqual([r?.migrated, r?.removed, r?.refused, r?.moved], [[BENCH_PATH], ['emu.sys.json'], null, undefined]);
  assert.deepEqual(JSON.parse(run.files[BENCH_PATH]).parts.map((p) => [p.id, p.type]), [['F1', 'fpga-basys2'], ['S1', 'logic-switch'], ['T1', 'terminal']]);
  assert.ok('src/uart.vhd' in run.files && !Object.keys(run.files).some((f) => f.startsWith('basys2/')), Object.keys(run.files).join(', '));
  // (one whose description said a single FPGA: its System document not migrated, as before)
  const single = { ...pj, profile: 'fpga' };
  assert.equal((await openMigration(memIo('E', single, { 'emu.sys.json': JSON.stringify(sys), [BENCH_PATH]: JSON.stringify(bench) }, { version: 5 }).io))?.removed?.length ?? 0, 0);
});

// an example as a single device's project of before with its bench at `at` (made as the opening makes it), its files at its
// root
async function withBench(name, at) {
  const old = ofBefore(example(name)), b = missingBench(old.json, Object.keys(old.texts));
  return { json: old.json, texts: { ...old.texts, [at]: b.text } };
}

test('#7426 a project of format 3: its bench, bench/bench.circ.json, moved to its root, said; its version kept once with its files moved into its device\'s folder', async () => {
  const pj = { ...asSystemProject({ name: 'B', version: 3 }), profile: 'system' };
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [], wires: [] });
  const line = 'Project "B": its bench moved to its root, bench.circ.json (bench/bench.circ.json before), its version before kept.';
  const run = memIo('B', pj, { [FOLDER_BENCH_PATH]: bench, 'uno/main.c': '' }, { version: 3 });
  assert.deepEqual(await openMigration(run.io), { migrated: [BENCH_PATH], removed: [], refused: null, moved: line });
  assert.deepEqual(run.log, ['version', `rename ${FOLDER_BENCH_PATH}`]);
  assert.deepEqual(Object.keys(run.files).sort(), [BENCH_PATH, 'uno/main.c']);
  assert.equal(run.files[BENCH_PATH], bench);
  // (opened again: its description in format 6, #7925, a System's whose bench holds no device a circuit's, said; then nothing)
  const again = memIo('B', pj, run.files, { version: 4 });
  assert.deepEqual(await openMigration(again.io), { migrated: [], removed: [], refused: null, moved: ['Project "B": its description in format 6, what it is (its top, profile, board and device) read from its bench, bench.circ.json, its version before kept.',
    'WARNING: Project "B": its silinx.json said profile system, which its bench, bench.circ.json, does not hold: what it holds kept (no device).'].join('\n') });
  assert.deepEqual(again.log, ['version', 'silinx.json']);
  const six = memIo('B', pj, run.files, { version: 7 });
  assert.equal(await openMigration(six.io), null);
  assert.deepEqual(six.log, []);
  // a single device's project of format 3 (an example's: its bench in bench/, its files at its root): its bench rooted, its
  // files moved into basys2/, both said, its version kept once
  const ex = await withBench('traffic-fpga', FOLDER_BENCH_PATH);
  const one = memIo('T', ex.json, ex.texts, { version: 3 });
  const r = await openMigration(one.io);
  assert.deepEqual(r.moved.split('\n'), ['Project "T": its bench moved to its root, bench.circ.json (bench/bench.circ.json before), its version before kept.',
    'Project "T": its files moved into its device\'s folder, basys2/ (constraints, sim, src), its version before kept.']);
  assert.ok(r.migrated.includes(BENCH_PATH), r.migrated.join(', '));
  assert.deepEqual(one.log.filter((l) => l === 'version'), ['version']);
  assert.equal(one.log[1], `rename ${FOLDER_BENCH_PATH}`);
  assert.ok(BENCH_PATH in one.files && !(FOLDER_BENCH_PATH in one.files));
  assert.ok(!Object.keys(one.files).some((f) => /^(src|sim|constraints)\//.test(f)), Object.keys(one.files).join(', '));
});

test('#7925 a project of format 4 or 5 whose one FPGA\'s files sit at its root (made where the device folders were off): moved into basys2/, said, its version kept; opened again, nothing', async () => {
  // (its constraints file named as a project of before had it, traffic.ucf: the examples' are named after their tops since #8302)
  const b0 = await withBench('traffic-fpga', BENCH_PATH), texts = { ...b0.texts, 'constraints/traffic.ucf': b0.texts['constraints/top.ucf'] };
  delete texts['constraints/top.ucf'];
  const json = { ...b0.json, constraints: 'constraints/traffic.ucf' };
  for (const v of [4, 5]) {
    const run = memIo('F', { ...json, version: v }, texts, { version: v, older: v < 5 });
    const r = await openMigration(run.io);
    assert.deepEqual(r.moved.split('\n'), ['Project "F": its files moved into its device\'s folder, basys2/ (constraints, sim, src), its version before kept.',
      // (then, in the same opening, its constraints file named after its top, #8302)
      'Project "F": basys2: its constraints file basys2/constraints/traffic.ucf renamed basys2/constraints/top.ucf, its top top\'s (a constraints file per top module, #8302), its version before kept.'], v);
    assert.ok(!Object.keys(run.files).some((f) => /^(src|sim|constraints)\//.test(f)), Object.keys(run.files).join(', '));
    assert.equal(run.io.saved.constraints ?? JSON.parse(run.files[BENCH_PATH]).parts.find((p) => p.type === 'fpga-basys2').constraints, 'basys2/constraints/top.ucf');
    // (opened again, of format 7: nothing to move)
    const again = memIo('F', { ...run.io.saved, version: 7 }, run.files, { version: 7 });
    assert.equal(await openMigration(again.io), null, v);
  }
});

test('#7426 #7892 a project of format 4 whose one device is in its folder: its root src/ the bench\'s, nothing moved; its board and device onto its bench\'s part (format 5), its description first; of format 5, nothing done', async () => {
  // (its device's files in basys2/, as the opening of before laid it out; a module of the bench's own at the root)
  const { json, texts } = await withBench('traffic-fpga', BENCH_PATH);
  const laid = memIo('F', json, texts);
  await openMigration(laid.io);
  const pj = { ...laid.io.saved, board: json.board, device: json.device, version: 4 };
  const files = { ...laid.files, 'src/bench_top.vhd': 'entity bench_top is end;\n' };
  const run = memIo('F', pj, files, { version: 4, older: true });
  assert.deepEqual(await openMigration(run.io), { migrated: [], removed: [], refused: null, moved: `Project "F": its device's settings (board, device) on its bench's part, ${BENCH_PATH}, its version before kept.` });
  // (its description alone, its version before kept first, by the opening, #10853: its part holds its settings already, its
  // folder's layout's)
  assert.deepEqual(run.log, ['version', 'silinx.json']);
  assert.deepEqual([('board' in run.io.saved), ('device' in run.io.saved)], [false, false]);
  assert.deepEqual(projectFromBench(run.io.saved, run.files[BENCH_PATH]).device, json.device);
  assert.deepEqual(Object.keys(run.files).sort(), Object.keys(files).sort());
  assert.equal(run.files['src/bench_top.vhd'], files['src/bench_top.vhd']);
  // (of format 6: its description alone written in format 7, its constraints file its top's already, #8302; of format 7,
  // nothing to do)
  const named = memIo('F', { ...run.io.saved, version: 6 }, run.files, { version: 6 });
  assert.equal(await openMigration(named.io), null);
  assert.deepEqual(named.log, ['silinx.json']);
  const six = memIo('F', { ...named.io.saved, version: 7 }, named.files, { version: 7 });
  assert.equal(await openMigration(six.io), null);
  assert.deepEqual(six.log, []);
});

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-project-open-'); P = await import('../server/projects.js'); });
after(() => tmp && fsp.rm(tmp, { recursive: true, force: true }));

test('#7201 every example as a project of before: the local server, the browser edition\'s store and the module alone open it the same', async () => {
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  let n = 0;
  for (const name of fs.readdirSync(EX).sort()) {
    const old = ofBefore(example(name));
    const pname = `Ex${++n}`;
    // the module alone
    const mem = memIo(pname, { ...old.json, name: pname }, old.texts);
    const r = await openMigration(mem.io);
    // the browser edition's store
    const store = browserStore(memStorage()), ops = projectOps(() => store, {}, { beforeMigrate: async () => {} });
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
  assert.ok(n >= 70, `${n} examples`);
});

// #7426: a multi-device project of before whose device is named lib (its folder lib/, now the Library's): renamed lib_2 as it
// opens, its folder and its drawing's link to its HDL with it, its bench's part, warned; its version kept first; opened
// again, nothing
test('#7426 a device named lib: renamed lib_2 as it opens, its folder and links with it, warned', async () => {
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'lib', module: 'top' }, { id: 'F2', type: 'fpga-nexys2', x: 80, y: 0, label: 'nexys2', module: 'top' }], wires: [] };
  const fsm = JSON.stringify({ format: 'silinx-fsm', generatedFile: 'lib/src/ctl.vhd' });
  const pj = { ...asSystemProject({ ...newProjectJson('libdev'), files: [{ path: 'lib/src/top.vhd', lang: 'vhdl', role: 'design' }] }), profile: 'system', system: { emulate: { nodes: ['lib'], models: { lib: 'postsynth' } } } };
  const { io, log, files } = memIo('libdev', pj, { [BENCH_PATH]: JSON.stringify(bench), 'lib/src/top.vhd': '-- top\n', 'lib/src/ctl.fsm.json': fsm, 'lib/src/ctl.vhd': '-- ctl\n', 'nexys2/src/top.vhd': '-- top\n' });
  const r = await openMigration(io);
  assert.deepEqual(r, { migrated: [], removed: [], refused: null, moved: 'WARNING: the device lib renamed lib_2: lib is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs); its folder lib/ is lib_2/ now' });
  assert.deepEqual(log.slice(0, 3), ['version', 'silinx.json', 'rename lib']);
  assert.deepEqual(Object.keys(files).filter((f) => /^lib/.test(f)).sort(), ['lib_2/src/ctl.fsm.json', 'lib_2/src/ctl.vhd', 'lib_2/src/top.vhd']);
  assert.equal(JSON.parse(files['lib_2/src/ctl.fsm.json']).generatedFile, 'lib_2/src/ctl.vhd');
  assert.deepEqual(JSON.parse(files[BENCH_PATH]).parts.map((p) => p.label), ['lib_2', 'nexys2']);
  // (its tick and its model with it, #9826)
  assert.deepEqual(io.saved.system, { emulate: { nodes: ['lib_2'], models: { lib_2: 'postsynth' } } });
  // (opened again: nothing of it)
  const again = memIo('libdev', pj, files);
  const r2 = await openMigration(again.io);
  assert.ok(!r2?.moved?.includes('reserved'), JSON.stringify(r2));
});

// #8610: a device named build (its folder build/, the root's outputs' since) or labs (New Source's guided labs'): renamed
// build_2, labs_2 as its project opens, its folder with it, warned
test('#8610 devices named build and labs: renamed build_2 and labs_2 as their project opens, their folders with them, warned', async () => {
  const bench = { format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'build', module: 'top' }, { id: 'F2', type: 'fpga-nexys2', x: 80, y: 0, label: 'Labs', module: 'top' }], wires: [] };
  const pj = { ...asSystemProject({ ...newProjectJson('builddev'), files: [{ path: 'build/src/top.vhd', lang: 'vhdl', role: 'design' }] }), profile: 'system' };
  const { io, files } = memIo('builddev', pj, { [BENCH_PATH]: JSON.stringify(bench), 'build/src/top.vhd': '-- top\n', 'Labs/src/top.vhd': '-- top\n' });
  const r = await openMigration(io);
  assert.equal(r.moved, [
    'WARNING: the device build renamed build_2: build is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs); its folder build/ is build_2/ now',
    'WARNING: the device Labs renamed labs_2: labs is a reserved name of the project (its root\'s src, sim, lib, constraints, build, labs); its folder Labs/ is labs_2/ now'].join('\n'));
  assert.deepEqual(Object.keys(files).filter((f) => /\/src\//.test(f)).sort(), ['build_2/src/top.vhd', 'labs_2/src/top.vhd']);
  assert.deepEqual(JSON.parse(files[BENCH_PATH]).parts.map((p) => p.label), ['build_2', 'labs_2']);
});

// #7428: a multi-device project of format 3 whose Arduino lists a drawing of the root's src/ and its FPGA an HDL module of
// another device's folder: both moved into the Library, lib/, the drawing's link to its HDL followed, said with the bench's
// own move; its version kept once. One of format 4: its listing as it is (its build says what is no Library module)
test('#7428 a project of format 3: the modules its devices list from outside lib/ moved into its Library, said; one of format 4 as it is', async () => {
  const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [
    { id: 'U1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', modules: ['traffic'] }, { id: 'F1', type: 'fpga-basys2', x: 80, y: 0, label: 'fpga', module: 'top', modules: ['debounce'] }], wires: [] });
  const fsm = JSON.stringify({ name: 'traffic', generatedFile: 'src/traffic.vhd' }, null, 2);
  const texts = { [FOLDER_BENCH_PATH]: bench, 'src/traffic.fsm.json': fsm, 'src/traffic.vhd': '-- traffic\n', 'other/debounce.vhd': '-- debounce\n', 'fpga/top.vhd': '-- top\n', 'uno/uno.ino': '' };
  const pj = { ...asSystemProject({ name: 'L', version: 3 }), profile: 'system' };
  const run = memIo('L', pj, texts, { version: 3 });
  const r = await openMigration(run.io);
  assert.deepEqual(r.moved.split('\n'), ['Project "L": its bench moved to its root, bench.circ.json (bench/bench.circ.json before), its version before kept.',
    'Project "L": the modules its devices list moved into its Library, lib/ (traffic, debounce), its version before kept.']);
  assert.deepEqual(run.log.filter((l) => l === 'version'), ['version']);
  assert.deepEqual(Object.keys(run.files).sort(), [BENCH_PATH, 'fpga/top.vhd', 'lib/debounce.vhd', 'lib/traffic.fsm.json', 'lib/traffic.vhd', 'uno/uno.ino']);
  assert.equal(JSON.parse(run.files['lib/traffic.fsm.json']).generatedFile, 'lib/traffic.vhd');
  // (of format 4: nothing moved)
  const four = memIo('L4', { ...pj, version: 4 }, { ...texts, [BENCH_PATH]: bench, [FOLDER_BENCH_PATH]: undefined }, { version: 4 });
  delete four.files[FOLDER_BENCH_PATH];
  four.io.files = Object.keys(four.files);
  // (its description in format 6 alone, #7925)
  assert.deepEqual(await openMigration(four.io), { migrated: [], removed: [], refused: null, moved: 'Project "L4": its description in format 6, what it is (its top, profile, board and device) read from its bench, bench.circ.json, its version before kept.' });
  assert.deepEqual(four.log, ['version', 'silinx.json']);
});

test('#11281 a project of today whose silinx.json has its logic analyzer\'s settings: moved to its device\'s part as it opens; once, never over the part\'s own, not of several devices', async () => {
  const cap = { probes: ['count'], clock: 'clk', depth: 16, pre: 2 }, other = { ...cap, depth: 64 };
  const part = (label, more = {}) => ({ id: `F_${label}`, type: 'fpga-basys2', x: 0, y: 0, label, module: 'top', ...more });
  const open = async (...parts) => {
    const texts = { [BENCH_PATH]: JSON.stringify({ name: 'bench', parts, wires: [] }), 'basys2/top.v': 'module top; endmodule\n' };
    const m = memIo('p', { version: 7, files: [], capture: cap }, texts, { version: 7 });
    const r = await openMigration(m.io);
    return { r, ...m, parts: JSON.parse(m.files[BENCH_PATH]).parts };
  };
  const one = await open(part('basys2'));
  assert.equal(one.r.moved, `Project "p": its device's settings (capture) on its bench's part, ${BENCH_PATH}, its version before kept.`);
  assert.deepEqual([one.log[0], one.parts[0].capture, 'capture' in one.io.saved], ['version', cap, false]);
  for (const parts of [[part('basys2', { capture: other })], [part('aa'), part('bb')]]) {
    const x = await open(...parts);
    assert.deepEqual([x.log, x.parts.map((p) => p.capture)], [[], parts.map((p) => p.capture)]);
  }
});
