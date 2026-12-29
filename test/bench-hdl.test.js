// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench has no target language (#8219, core/bench-hdl.js): a drawing of the bench, a module of a Circuit project's
// src/, has no HDL file; a single device's folder's drawings and a project of before's at the root theirs. A project of
// before opened (core/bench-hdl-migrate.js, openMigration's last step): its bench's drawings' HDL files removed, their
// drawings unlinked, a line each; one changed outside Silinx, or with no silinx-sync line, a WARNING (its text in the
// version kept first); its HDL test bench left out of the project, its file kept, a WARNING; a hand-written module kept
// (D3); opened again, nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isBenchDrawing, benchTestBenchRefusal, benchDrawingsOf } from '../core/bench-hdl.js';
import { benchHdlPlan } from '../core/bench-hdl-migrate.js';
import { openMigration } from '../core/project-open.js';
import { newProjectJson } from '../core/project-defaults.js';
import { benchFromProject } from '../core/device-settings.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { viewHdl } from '../core/view-hdl.js';
import { drawingHash, stampHdl } from '../core/hdl-cache.js';

const EX = path.join(import.meta.dirname, '..', 'examples', 'traffic-circuit');
const DRAWINGS = Object.fromEntries(fs.readdirSync(path.join(EX, 'src')).map((f) => [`src/${f}`, fs.readFileSync(path.join(EX, 'src', f), 'utf8')]));

// an in-memory project's io (as test/project-open.test.js's): its files' texts by path, what was done in order (`log`)
function memIo(name, project, texts) {
  const log = [], files = { ...texts };
  const io = {
    name, project, files: Object.keys(files),
    read: async (f) => { if (!(f in files)) throw new Error('none'); return files[f]; },
    version: async () => project.version,   // (its format as stored)
    keepVersion: async () => { log.push('version'); },
    writeProject: async (j) => { log.push('silinx.json'); io.saved = j; const sp = benchFromProject(j, files[BENCH_PATH] ?? null); if (sp?.bench) files[BENCH_PATH] = sp.bench; },
    writeFile: async (f, t) => { log.push(`write ${f}`); files[f] = t; },
    renameFile: async () => { throw new Error('no move expected'); },
    deleteFile: async (f) => { log.push(`delete ${f}`); delete files[f]; },
    migrated: async () => {},
  };
  return { io, log, files };
}

// a Circuit project of now (its bench made, format 6): its project and its files, opened until nothing is left to do
async function circuitProject(name, texts) {
  let pj = { ...newProjectJson(name, { start: 'circuit' }), trusted: true }, files = { ...texts };
  for (let i = 0; i < 5; i++) {
    const run = memIo(name, pj, files);
    if (!await openMigration(run.io)) return { pj, files };
    pj = run.io.saved ?? pj; files = run.files;
  }
  throw new Error('the project does not settle');
}

test('#8219 a drawing of the bench: a Circuit project\'s src/, not its bench\'s document; a single device\'s folder\'s its own', async () => {
  const { pj, files } = await circuitProject('C', DRAWINGS);
  const at = { files: Object.keys(files), texts: { [BENCH_PATH]: files[BENCH_PATH] } };   // (its bench says what the project is, #7925)
  assert.deepEqual(['src/traffic.fsm.json', 'src/crossing.sch.json', BENCH_PATH, 'src/hand.vhd', 'notes.txt'].map((f) => isBenchDrawing(pj, f, at)), [true, true, false, false, false]);
  // (a single device's: the drawings in its folder its own; the root's src/ the bench's, #7427)
  const one = { ...newProjectJson('F', { board: 'basys2', folder: 'basys2' }), trusted: true };
  const sf = { files: ['basys2/src/traffic.fsm.json', 'src/lamps.bool.json'] };
  assert.deepEqual(['basys2/src/traffic.fsm.json', 'src/lamps.bool.json'].map((f) => isBenchDrawing(one, f, sf)), [false, true]);
  // (the store's predicate, read once)
  const store = { readProject: async () => pj, fileTree: async () => Object.keys(files), readFile: async (_, f) => files[f] };
  const is = await benchDrawingsOf(store, 'C');
  assert.deepEqual([is('src/lamps.bool.json'), is(BENCH_PATH)], [true, false]);
  assert.equal(benchTestBenchRefusal('crossing'), 'crossing is a module of the bench, which has no HDL test bench: it is simulated by Try it (#8219).');
});

// the drawing `f`'s HDL as Silinx made it before #8219: its text, stamped (its silinx-sync line) or not
async function hdlOf(f, { stamp = true } = {}) {
  const r = viewHdl(f, DRAWINGS[f], { linked: () => false, lang: 'vhdl' });
  return stamp ? stampHdl(r.text, await drawingHash(JSON.parse(DRAWINGS[f])), 'vhdl') : r.text;
}

test('#8219 a Circuit project of before opened: its bench\'s HDL files removed, a line each, a WARNING for one changed or with no line; its test bench left out; a hand-written module kept, its test bench too (D3); opened again, nothing', async () => {
  const { pj, files } = await circuitProject('B', DRAWINGS);
  // (as Silinx left it before: each drawing linked to its HDL file; lamps.vhd changed outside Silinx, crossing.vhd of before the line)
  const link = (f, g) => JSON.stringify({ ...JSON.parse(DRAWINGS[f]), generatedFile: g }, null, /\.sch\.json$/.test(f) ? 1 : 2);
  const old = {
    ...files,
    'src/traffic.fsm.json': link('src/traffic.fsm.json', 'src/traffic.vhd'), 'src/traffic.vhd': await hdlOf('src/traffic.fsm.json'),
    'src/lamps.bool.json': link('src/lamps.bool.json', 'src/lamps.vhd'), 'src/lamps.vhd': `-- edited\n${await hdlOf('src/lamps.bool.json')}`,
    'src/crossing.sch.json': link('src/crossing.sch.json', 'src/crossing.vhd'), 'src/crossing.vhd': await hdlOf('src/crossing.sch.json', { stamp: false }),
    'src/hand.vhd': 'entity hand is end;\narchitecture a of hand is begin end;\n',
    'sim/tb_crossing.vhd': 'entity tb_crossing is end;\narchitecture a of tb_crossing is begin\n  uut: entity work.crossing;\nend;\n',
    'sim/tb_hand.vhd': 'entity tb_hand is end;\narchitecture a of tb_hand is\n  component hand end component;\nbegin\n  uut: hand;\nend;\n',
  };
  const listed = ['src/traffic.vhd', 'src/lamps.vhd', 'src/crossing.vhd', 'src/hand.vhd'].map((p) => ({ path: p, lang: 'vhdl', role: 'design' }));
  const before = { ...pj, top: 'crossing', simTop: 'tb_crossing', files: [...listed, ...['sim/tb_crossing.vhd', 'sim/tb_hand.vhd'].map((p) => ({ path: p, lang: 'vhdl', role: 'sim' }))] };
  const run = memIo('B', before, old);
  const r = await openMigration(run.io);
  assert.deepEqual(r, { migrated: [], removed: [], refused: null, moved: [
    'WARNING: Project "B": src/crossing.vhd removed: src/crossing.sch.json is a module of the bench, which has no HDL (#8219); it was changed outside Silinx or has no silinx-sync line: its text is in the project\'s version before.',
    'WARNING: Project "B": src/lamps.vhd removed: src/lamps.bool.json is a module of the bench, which has no HDL (#8219); it was changed outside Silinx or has no silinx-sync line: its text is in the project\'s version before.',
    'Project "B": src/traffic.vhd removed: src/traffic.fsm.json is a module of the bench, which has no HDL (#8219).',
    'WARNING: Project "B": sim/tb_crossing.vhd left out of the project: a bench has no HDL test bench, its simulation is Try it\'s (#8219); its file is kept.'].join('\n') });
  // (its version first, once; the drawings rewritten unlinked, as they were; the HDL files deleted; silinx.json last)
  assert.equal(run.log[0], 'version');
  assert.equal(run.log.filter((l) => l === 'version').length, 1);
  assert.equal(run.log.at(-1), 'silinx.json');
  for (const f of Object.keys(DRAWINGS)) assert.equal(run.files[f], DRAWINGS[f].replace(/\n$/, ''), f);
  assert.deepEqual(Object.keys(run.files).filter((f) => /\.vhd$/.test(f)).sort(), ['sim/tb_crossing.vhd', 'sim/tb_hand.vhd', 'src/hand.vhd']);
  assert.deepEqual([run.io.saved.files, run.io.saved.simTop, run.io.saved.top], [[listed[3], before.files.at(-1)], '', 'crossing']);
  // opened again: nothing
  const again = memIo('B', run.io.saved, run.files);
  assert.equal(await openMigration(again.io), null);
  assert.deepEqual(again.log, []);
});

test('#10853 a bench drawing\'s HDL file changed by hand, no version of the project kept: the file stays, said each time; removed once a version is', async () => {
  const { pj, files } = await circuitProject('K', DRAWINGS), f = 'src/lamps.bool.json', hdl = 'src/lamps.vhd', text = `-- edited\n${await hdlOf(f)}`;
  const old = { ...files, [f]: JSON.stringify({ ...JSON.parse(DRAWINGS[f]), generatedFile: hdl }, null, 2), [hdl]: text };
  const before = { ...pj, files: [{ path: hdl, lang: 'vhdl', role: 'design' }] };
  const run = memIo('K', before, old);
  run.io.keepVersion = async () => ({ error: 'disk full' });
  for (let i = 0; i < 2; i++) assert.deepEqual(await openMigration(run.io), { migrated: [], removed: [], refused: null, moved: [
    'WARNING: Project "K": its version before this opening\'s changes could not be kept (disk full).',
    'WARNING: Project "K": src/lamps.vhd changed outside Silinx or with no silinx-sync line: not removed from the bench, which has no HDL (#8219), its text being in no version.'].join('\n') });
  assert.deepEqual([run.log, run.files], [[], old], 'nothing written, nothing deleted');
  const kept = memIo('K', before, old);
  assert.match((await openMigration(kept.io)).moved, /^WARNING: Project "K": src\/lamps\.vhd removed: /);
  assert.ok(!(hdl in kept.files));
  // (one Silinx made, nothing of the user's in it: removed all the same)
  const made = memIo('K', before, { ...old, [hdl]: await hdlOf(f) });
  made.io.keepVersion = async () => ({ error: 'disk full' });
  assert.equal((await openMigration(made.io)).moved, ['WARNING: Project "K": its version before this opening\'s changes could not be kept (disk full).',
    'Project "K": src/lamps.vhd removed: src/lamps.bool.json is a module of the bench, which has no HDL (#8219).'].join('\n'));
  assert.ok(!(hdl in made.files));
});

test('#8219 benchHdlPlan: nothing to do for a bench with no HDL, a drawing made from its HDL (its base the HDL), a single device\'s drawings', async () => {
  const { pj, files } = await circuitProject('N', DRAWINGS);
  const read = async (f) => files[f];
  assert.equal(await benchHdlPlan(pj, Object.keys(files), read), null);
  // (a schematic made from its HDL file, its base the HDL: a view of the file, which stays)
  const view = { ...files, 'src/v.sch.json': JSON.stringify({ ...JSON.parse(DRAWINGS['src/crossing.sch.json']), name: 'v', base: 'hdl', generatedFile: 'src/v.vhd' }), 'src/v.vhd': 'entity v is end;\n' };
  assert.equal(await benchHdlPlan({ ...pj, files: [{ path: 'src/v.vhd', lang: 'vhdl', role: 'design' }] }, Object.keys(view), async (f) => view[f]), null);
  // (a single device's folder's drawing and its file: its own)
  const one = { ...newProjectJson('F', { board: 'basys2', folder: 'basys2' }), files: [{ path: 'basys2/src/traffic.vhd', lang: 'vhdl', role: 'design' }] };
  const dev = { 'basys2/src/traffic.fsm.json': JSON.stringify({ ...JSON.parse(DRAWINGS['src/traffic.fsm.json']), generatedFile: 'basys2/src/traffic.vhd' }), 'basys2/src/traffic.vhd': '' };
  assert.equal(await benchHdlPlan(one, Object.keys(dev), async (f) => dev[f]), null);
});

test('#9394 the clean-up of a bench drawing\'s link: a change another program makes while the version before is kept stays, the link gone', async () => {
  const { pj, files } = await circuitProject('C', DRAWINGS), f = 'src/traffic.fsm.json';
  const m = JSON.parse(files[f]), hdl = 'src/traffic.vhd', linked = { ...m, generatedFile: hdl };
  const run = memIo('C', { ...pj, files: [{ path: hdl, lang: 'vhdl', role: 'design' }] }, { ...files, [f]: JSON.stringify(linked, null, 2), [hdl]: '-- by hand\n' });
  run.io.refresh = async () => ({ project: run.io.project, files: Object.keys(run.files) });
  run.io.keepVersion = async () => { run.files[f] = JSON.stringify({ ...linked, note: 'theirs' }, null, 2); };
  await openMigration(run.io);
  const now = JSON.parse(run.files[f]);
  assert.equal(now.note, 'theirs');
  assert.equal(now.generatedFile, undefined);
  assert.ok(!(hdl in run.files));
});
