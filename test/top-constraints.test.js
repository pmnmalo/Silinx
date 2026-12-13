// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A constraints file per device and top module (#8302, core/top-constraints.js): its path, the rule Set as Top Module follows
// (the top's file as it is, else the device's file named after no module renamed, else none yet), a lone device's project's;
// an example's copy named after its top; the migration of a bench (a file renamed, one recorded, one kept with a warning); the
// opening's step (core/project-open.js: its version kept, the files renamed then the bench written, the console's lines; a
// rename that fails, everything put back, an ERROR line); every FPGA example as a project of before (format 1, its files at its
// root) opened until nothing is left to do, by the module alone and by the local server: each device's file its top's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { topConstraintsPath, topConstraints, projectTopConstraints, topNamedProject, constraintsMigration, renamedLine } from '../core/top-constraints.js';
import { openMigration } from '../core/project-open.js';
import { benchFromProject } from '../core/device-settings.js';
import { BENCH_PATH, FOLDER_BENCH_PATH, readBenchModel } from '../core/bench-doc.js';
import { nodeDevice } from '../core/bench-fpga-project.js';
import { scratchEnv } from './server-helpers.js';

const EX = path.join(import.meta.dirname, '..', 'examples');
const S3E = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
const A7 = { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' };

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-top-constraints-'); P = await import('../server/projects.js'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#8302 a top\'s constraints file: <folder>/constraints/<top><its family\'s extension>', () => {
  assert.equal(topConstraintsPath('basys2', 'counter', S3E), 'basys2/constraints/counter.ucf');
  assert.equal(topConstraintsPath('fpga', 'top', A7), 'fpga/constraints/top.xdc');
  assert.equal(topConstraintsPath('fpga', 'top', null), 'fpga/constraints/top.ucf');
  assert.equal(renamedLine('basys2', 'basys2/constraints/top.ucf', 'basys2/constraints/stopwatch.ucf', 'stopwatch'), 'basys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/stopwatch.ucf, its top stopwatch\'s (a constraints file per top module, #8302)');
});

test('#8302 Set as Top Module\'s rule: the top\'s file as it is; else the device\'s file named after no module renamed; else none yet', () => {
  const files = ['basys2/constraints/top.ucf', 'basys2/constraints/knight.ucf', 'basys2/src/top.vhd'];
  const at = (top, current, more = {}) => topConstraints({ folder: 'basys2', top, device: S3E, current, files, modules: ['top', 'knight', 'counter'], ...more });
  // (its file there: taken as it is, the other kept)
  assert.deepEqual(at('knight', 'basys2/constraints/top.ucf'), { constraints: 'basys2/constraints/knight.ucf', rename: null });
  assert.deepEqual(at('TOP', 'basys2/constraints/knight.ucf'), { constraints: 'basys2/constraints/top.ucf', rename: null });   // (in any case: the file's own name)
  // (none yet, the current one another module's: kept for it, the top's to be made)
  assert.deepEqual(at('counter', 'basys2/constraints/top.ucf'), { constraints: 'basys2/constraints/counter.ucf', rename: null });
  // (the current one named after no module, New Project's top.ucf before any module top: renamed, its pins kept)
  assert.deepEqual(at('counter', 'basys2/constraints/top.ucf', { modules: ['counter'] }), { constraints: 'basys2/constraints/counter.ucf', rename: { from: 'basys2/constraints/top.ucf', to: 'basys2/constraints/counter.ucf' } });
  // (a current one not on the disk, or none: nothing renamed)
  assert.deepEqual(at('counter', 'basys2/constraints/gone.ucf', { modules: ['counter'] }), { constraints: 'basys2/constraints/counter.ucf', rename: null });
  assert.deepEqual(at('counter', null, { modules: ['counter'] }), { constraints: 'basys2/constraints/counter.ucf', rename: null });
  // (a lone FPGA's project: its folder deviceDir's; none for a project with no device or no folder)
  const pj = { name: 'b', top: 'top', device: S3E, board: 'basys2', constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/top.vhd' }], onBench: [{ id: 'F1', kind: 'fpga', board: 'basys2' }] };
  assert.deepEqual(projectTopConstraints(pj, 'knight', { files, modules: ['top', 'knight'] }), { constraints: 'basys2/constraints/knight.ucf', rename: null });
  assert.equal(projectTopConstraints({ ...pj, onBench: [] }, 'knight', { files }), null);
  assert.equal(projectTopConstraints({ ...pj, onBench: [{ id: 'F1', kind: 'fpga' }, { id: 'F2', kind: 'fpga' }] }, 'knight', { files }), null);
  assert.equal(projectTopConstraints({ ...pj, constraints: null, files: [] }, 'knight', { files: [] }), null);
  assert.equal(projectTopConstraints(pj, '', { files }), null);
});

test('#8302 an example\'s copy: its constraints file named after its top, renamed when it is there', () => {
  const pj = { top: 'stopwatch', device: S3E, constraints: 'basys2/constraints/top.ucf' };
  assert.deepEqual(topNamedProject(pj, ['basys2/constraints/top.ucf']), { project: { ...pj, constraints: 'basys2/constraints/stopwatch.ucf' }, rename: { from: 'basys2/constraints/top.ucf', to: 'basys2/constraints/stopwatch.ucf' } });
  // (not written yet, another family's file to come: named so, nothing renamed)
  assert.deepEqual(topNamedProject({ ...pj, device: A7, constraints: 'basys2/constraints/top.xdc' }, []), { project: { ...pj, device: A7, constraints: 'basys2/constraints/stopwatch.xdc' }, rename: null });
  assert.equal(topNamedProject({ ...pj, constraints: 'basys2/constraints/stopwatch.ucf' }, ['basys2/constraints/stopwatch.ucf']), null);
  assert.equal(topNamedProject({ ...pj, top: '' }, ['basys2/constraints/top.ucf']), null);
  assert.equal(topNamedProject({ ...pj, constraints: 'top.ucf' }, ['top.ucf']), null);   // (in no device's folder)
});

// a bench of two Basys2 (basys2 and fpga) and an Arduino, their parts' settings `a` and `b`
const bench = (a, b) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts: [{ id: 'F1', type: 'fpga-basys2', label: 'basys2', variant: '250', lang: 'vhdl', ...a }, { id: 'F2', type: 'fpga-basys2', label: 'fpga', lang: 'vhdl', ...b }, { id: 'U1', type: 'arduino-uno', label: 'uno' }], wires: [] }, null, 2);

test('#8302 a bench\'s migration: a device\'s file renamed after its top, one naming none recording its top\'s, one whose top\'s file is there too kept with a warning', () => {
  const r = constraintsMigration(bench({ module: 'stopwatch', constraints: 'basys2/constraints/top.ucf' }, { module: 'top' }), ['basys2/constraints/top.ucf', 'fpga/constraints/top.ucf']);
  assert.deepEqual(r.renames, [{ from: 'basys2/constraints/top.ucf', to: 'basys2/constraints/stopwatch.ucf' }]);
  assert.deepEqual(r.lines, [renamedLine('basys2', 'basys2/constraints/top.ucf', 'basys2/constraints/stopwatch.ucf', 'stopwatch'), 'fpga: its constraints file fpga/constraints/top.ucf, its top top\'s, recorded (#8302)']);
  assert.deepEqual(JSON.parse(r.text).parts.map((p) => [p.label, p.constraints ?? null]), [['basys2', 'basys2/constraints/stopwatch.ucf'], ['fpga', 'fpga/constraints/top.ucf'], ['uno', null]]);
  // (named so already, or no top, or no file: nothing to do)
  assert.equal(constraintsMigration(bench({ module: 'top', constraints: 'basys2/constraints/top.ucf' }, {}), ['basys2/constraints/top.ucf']), null);
  assert.equal(constraintsMigration(bench({ constraints: 'basys2/constraints/top.ucf' }, { module: 'top' }), ['basys2/constraints/top.ucf']), null);
  assert.equal(constraintsMigration('not json', []), null);
  // (its top's file there too: kept, said once something else is done; alone, nothing)
  const both = ['basys2/constraints/top.ucf', 'basys2/constraints/stopwatch.ucf'];
  assert.equal(constraintsMigration(bench({ module: 'stopwatch', constraints: 'basys2/constraints/top.ucf' }, {}), both), null);
  const w = constraintsMigration(bench({ module: 'stopwatch', constraints: 'basys2/constraints/top.ucf' }, { module: 'top', constraints: 'fpga/x.ucf' }), [...both, 'fpga/x.ucf']);
  assert.deepEqual(w.lines, ['WARNING: basys2: its constraints file basys2/constraints/top.ucf is not named after its top, stopwatch, whose file basys2/constraints/stopwatch.ucf is there too: basys2/constraints/top.ucf kept as its constraints file (Set as Top Module on stopwatch takes basys2/constraints/stopwatch.ucf)', renamedLine('fpga', 'fpga/x.ucf', 'fpga/constraints/top.ucf', 'top')]);
});

// an in-memory project's io (test/project-open.test.js's): its files' texts, what was done in order
function memIo(name, project, texts, { failRename = null, version = 6 } = {}) {
  const log = [], files = { ...texts };
  const io = {
    name, project, files: Object.keys(files), version: async () => version, older: async () => false,
    read: async (f) => { if (!(f in files)) throw new Error('none'); return files[f]; },
    keepVersion: async () => { log.push('version'); },
    writeProject: async (j) => { log.push('silinx.json'); io.saved = j; const sp = benchFromProject(j, files[BENCH_PATH] ?? null); if (sp?.bench) files[BENCH_PATH] = sp.bench; },
    writeFile: async (f, t) => { log.push(`write ${f}`); files[f] = t; },
    renameFile: async (from, to) => {
      if (from === failRename) throw new Error(`${from}: permission denied`);
      log.push(`rename ${from}`);
      for (const f of Object.keys(files)) if (f === from || f.startsWith(`${from}/`)) { files[to + f.slice(from.length)] = files[f]; delete files[f]; }
    },
    deleteFile: async (f) => { log.push(`delete ${f}`); delete files[f]; },
  };
  return { io, log, files };
}

test('#8302 the opening\'s step: its version kept, the files renamed, then its bench; the console\'s lines; opened again, nothing', async () => {
  const texts = { [BENCH_PATH]: bench({ module: 'stopwatch', constraints: 'basys2/constraints/top.ucf' }, { module: 'top' }), 'basys2/constraints/top.ucf': 'NET clk LOC = B8 ;\n', 'fpga/constraints/top.ucf': 'NET clk LOC = B8 ;\n' };
  const run = memIo('S', { name: 'S', version: 6 }, texts);
  const r = await openMigration(run.io);
  assert.deepEqual(r, { migrated: [], removed: [], refused: null, moved: [
    `Project "S": ${renamedLine('basys2', 'basys2/constraints/top.ucf', 'basys2/constraints/stopwatch.ucf', 'stopwatch')}, its version before kept.`,
    'Project "S": fpga: its constraints file fpga/constraints/top.ucf, its top top\'s, recorded (#8302), its version before kept.'].join('\n') });
  // (its description then written in format 7)
  assert.deepEqual(run.log, ['version', 'rename basys2/constraints/top.ucf', `write ${BENCH_PATH}`, 'silinx.json']);
  assert.equal(run.io.saved.version, 7);
  assert.equal(run.files['basys2/constraints/stopwatch.ucf'], 'NET clk LOC = B8 ;\n');
  assert.ok(!('basys2/constraints/top.ucf' in run.files));
  const again = memIo('S', run.io.saved, run.files, { version: 7 });
  assert.equal(await openMigration(again.io), null);
  assert.deepEqual(again.log, []);
  // (untrusted: left as it is)
  assert.equal(await openMigration(memIo('S', { name: 'S', version: 6, trusted: false }, texts).io), null);
});

test('#8302 a rename that fails: the ones done put back, its bench as it was, an ERROR line; its version kept', async () => {
  const texts = { [BENCH_PATH]: bench({ module: 'stopwatch', constraints: 'basys2/constraints/top.ucf' }, { module: 'counter', constraints: 'fpga/constraints/top.ucf' }), 'basys2/constraints/top.ucf': 'a\n', 'fpga/constraints/top.ucf': 'b\n' };
  const run = memIo('F', { name: 'F', version: 6 }, texts, { failRename: 'fpga/constraints/top.ucf' });
  const r = await openMigration(run.io);
  assert.equal(r.moved, 'ERROR: Project "F": its constraints files not named after their tops (fpga/constraints/top.ucf: permission denied): left as they were, its version before kept.');
  assert.deepEqual(Object.keys(run.files).sort(), Object.keys(texts).sort());
  assert.equal(run.files[BENCH_PATH], texts[BENCH_PATH]);
  assert.equal(run.log[0], 'version');
});

// an example's files (its texts by path, no bench: a project of before, format 1, its files at its root) and its silinx.json
function ofBefore(name) {
  const dir = path.join(EX, name), texts = {};
  for (const f of fs.readdirSync(dir, { recursive: true }).map((x) => String(x).split(path.sep).join('/'))) {
    if (f !== 'silinx.json' && f !== BENCH_PATH && f !== FOLDER_BENCH_PATH && fs.statSync(path.join(dir, f)).isFile()) texts[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), was = BEFORE_8302[name];
  // (its constraints file named as it was before #8302, when the examples' were not named after their tops)
  if (was && json.constraints) {
    const to = json.constraints.replace(/[^/]+(\.\w+)$/, `${was}$1`);
    texts[to] = texts[json.constraints]; if (to !== json.constraints) delete texts[json.constraints];
    json.constraints = to;
  }
  return { json, texts };
}
// the examples' constraints files' names before #8302
const BEFORE_8302 = { 'clock-fpga': 'top', 'isqrt-fpga': 'top', 'lock-fpga': 'lock', 'micro80-fpga': 'top', 'pong-fpga': 'top', 'stopwatch-fpga': 'top',
  'traffic-fpga': 'traffic', 'uart-fpga': 'top', 'vga-fpga': 'top' };
// the FPGA devices of a bench (its text) whose top and constraints file are not its top's: [id, module, constraints]
const astray = (text, files) => readBenchModel(text, { path: BENCH_PATH }).system.nodes.filter((n) => n.kind === 'fpga' && n.module)
  .map((n) => [n.id, n.module, n.constraints ?? null]).filter(([id, m, c]) => c !== topConstraintsPath(id, m, nodeDevice(readBenchModel(text, { path: BENCH_PATH }).system.nodes.find((x) => x.id === id))) || !files.includes(c));

test('#8302 every FPGA example as a project of before, opened by the local server until nothing is left: each device\'s file its top\'s, said', async () => {
  const { migrateOnOpen } = await import('../server/bench-migrate.js');
  const fpga = fs.readdirSync(EX).sort().filter((n) => /-fpga$/.test(n) && JSON.parse(fs.readFileSync(path.join(EX, n, 'silinx.json'), 'utf8')).constraints);
  assert.ok(fpga.length >= 12, fpga.join(', '));
  let renamed = 0, n = 0;
  for (const name of fpga) {
    const old = ofBefore(name), pname = `Tc${++n}`, dir = P.projectDir(pname);
    for (const [f, t] of Object.entries(old.texts)) { await fsp.mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await fsp.writeFile(path.join(dir, f), t); }
    await fsp.writeFile(path.join(dir, 'silinx.json'), JSON.stringify({ ...old.json, name: pname }, null, 2));
    await P.trustProject(pname);
    // (its steps one per opening)
    const lines = [];
    for (let i = 0, r; i < 10 && (r = await migrateOnOpen(P, pname)); i++) if (r.moved) lines.push(...r.moved.split('\n'));
    const files = await P.fileTree(pname), text = await P.readFile(pname, BENCH_PATH);
    assert.deepEqual(astray(text, files), [], name);
    const top = JSON.parse(text).parts.find((p) => p.module)?.module, was = old.json.constraints.split('/').pop().replace(/\.\w+$/, '');
    // (a file named otherwise renamed after its top, said; one named so already, nothing said)
    const said = lines.filter((l) => l.startsWith(`Project "${pname}": `) && l.includes(' renamed ') && l.endsWith('(a constraints file per top module, #8302), its version before kept.'));
    assert.equal(said.length, was === top ? 0 : 1, `${name}: ${lines.join(' | ')}`);
    assert.deepEqual(lines.filter((l) => /^ERROR/.test(l) || (/^WARNING/.test(l) && l.includes('constraints'))), [], name);
    assert.equal((await P.readProject(pname)).constraints, topConstraintsPath('basys2', top, (await P.readProject(pname)).device), name);
    if (was !== top) renamed++;
  }
  assert.equal(renamed, fpga.length - 3, `${renamed} renamed`);   // (all but blinky-fpga, gates-fpga and selftest-fpga, named so)
});

test('#8302 a module\'s constraints files (Remove and Delete Files\'): each device\'s <module><ext>, any format, in any case; not another module\'s, not build/\'s', async () => {
  const { moduleConstraintsFiles, constraintsDeletedMessage } = await import('../core/top-constraints.js');
  const files = ['basys2/constraints/knight.ucf', 'fpga/constraints/Knight.xdc', 'basys2/constraints/top.ucf', 'build/constraints/knight.ucf', 'basys2/src/knight.vhd', 'knight.ucf', 'basys2/constraints/knight.txt'];
  assert.deepEqual(moduleConstraintsFiles(['knight'], files), ['basys2/constraints/knight.ucf', 'fpga/constraints/Knight.xdc']);
  assert.deepEqual(moduleConstraintsFiles(['counter', null], files), []);
  assert.equal(constraintsDeletedMessage(['a/constraints/k.ucf']), 'Deleted its constraints file a/constraints/k.ucf (moved to the workspace\'s .trash folder).');
  assert.equal(constraintsDeletedMessage(['a/constraints/k.ucf', 'b/constraints/k.ucf'], false), 'Deleted their constraints files a/constraints/k.ucf, b/constraints/k.ucf.');
});

test('#8302 a top\'s file named so in its device\'s folder, as a bench\'s device of before had it (fpga/uart.ucf): its own, kept; constraints/ first', async () => {
  const { topFileIn } = await import('../core/top-constraints.js');
  assert.equal(topFileIn('fpga', 'uart', ['fpga/uart.ucf', 'fpga/src/uart.vhd']), 'fpga/uart.ucf');
  assert.equal(topFileIn('fpga', 'uart', ['fpga/uart.ucf', 'fpga/constraints/UART.ucf']), 'fpga/constraints/UART.ucf');
  assert.equal(topFileIn('fpga', 'uart', ['fpga/x/uart.ucf', 'other/uart.ucf', 'fpga/uart.vhd']), null);
  assert.equal(constraintsMigration(bench({ module: 'uart', constraints: 'basys2/uart.ucf' }, {}), ['basys2/uart.ucf']), null);
  assert.deepEqual(topConstraints({ folder: 'fpga', top: 'uart', device: S3E, current: 'fpga/constraints/top.ucf', files: ['fpga/uart.ucf'], modules: ['uart', 'top'] }), { constraints: 'fpga/uart.ucf', rename: null });
  assert.equal(topNamedProject({ top: 'uart', device: S3E, constraints: 'fpga/uart.ucf' }, ['fpga/uart.ucf']), null);
});

test('#8302 an example\'s files as its copy is made: its constraints file renamed after its top; one so named, the same objects', async () => {
  const { topNamedFiles } = await import('../core/top-constraints.js');
  const pj = { top: 'pong', device: S3E, constraints: 'basys2/constraints/top.ucf' }, files = { 'basys2/constraints/top.ucf': 'NET', 'basys2/src/pong.vhd': 'x' };
  assert.deepEqual(topNamedFiles(pj, files), { project: { ...pj, constraints: 'basys2/constraints/pong.ucf' }, files: { 'basys2/constraints/pong.ucf': 'NET', 'basys2/src/pong.vhd': 'x' } });
  assert.deepEqual(files, { 'basys2/constraints/top.ucf': 'NET', 'basys2/src/pong.vhd': 'x' }, 'the files given left as they were');
  const own = { top: 'top', device: S3E, constraints: 'basys2/constraints/top.ucf' };
  const r = topNamedFiles(own, files);
  assert.ok(r.project === own && r.files === files);
});
