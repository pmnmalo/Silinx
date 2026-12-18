// A project's own files, the server's (#6931, server/own-files.js): .silinx/'s (the snapshots, the versions, the last
// merge's backup) and build/'s (the reports, the FPGA view's cache) reached with no symbolic link on their way from the
// project's folder, read once open and checked, written whole beside then renamed over (a link at their place replaced,
// never written through); the ISE project file of Synchronize with ISE by the file routes' rules, and an exercise graded
// never a hidden one. A project folder put in the workspace by hand may hold links: each case one of them, the file
// outside the project left as it was. (Links to files need rights on Windows: those cases skipped there, as
// test/server-paths.test.js's.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp, HERE } from './server-helpers.js';
import { ownPath, readOwn, writeOwn, mkdirOwn, removeOwn } from '../server/own-files.js';

const skip = process.platform === 'win32' && 'no rights to make links to files';
let tmp, ws, app, P;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-own-files-'));
  ws = process.env.SILINX_WORKSPACE;
  P = await import('../server/projects.js');
  app = await startApp();
});
after(async () => {
  await app.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// a folder outside every project, with a file of the user's in it
const outside = (name, text = 'mine\n') => { const d = fs.mkdtempSync(path.join(tmp, `${name}-`)); fs.writeFileSync(path.join(d, 'file.json'), text); return d; };
const link = (target, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.rmSync(at, { recursive: true, force: true }); fs.symlinkSync(target, at); };
const escapes = { status: 400, message: 'path escapes project' };

test('#6931 ownPath, readOwn, writeOwn, mkdirOwn, removeOwn: a link on the way refused, one at the place replaced', { skip }, async () => {
  await P.createProject({ name: 'Own' });
  const dir = P.projectDir('Own'), out = outside('own');
  // ordinary files: written (the folders made), read, removed
  await writeOwn(dir, '.silinx/a/b.json', '{"a":1}');
  assert.equal(await readOwn(dir, '.silinx/a/b.json', 'utf8'), '{"a":1}');
  assert.equal(await ownPath(dir, '.silinx/a/none.json'), path.join(dir, '.silinx', 'a', 'none.json'));
  assert.equal(await mkdirOwn(dir, 'build/x'), path.join(dir, 'build', 'x'));
  await removeOwn(dir, '.silinx/a/b.json');
  assert.equal(fs.existsSync(path.join(dir, '.silinx', 'a', 'b.json')), false);
  for (const bad of ['', '.', '..', 'build/../x', './build']) await assert.rejects(ownPath(dir, bad), escapes, bad);
  // a link at the file's place: not read; written over (replaced), never through
  link(path.join(out, 'file.json'), path.join(dir, 'build', 'reports.json'));
  await assert.rejects(readOwn(dir, 'build/reports.json', 'utf8'), escapes);
  await writeOwn(dir, 'build/reports.json', '{}');
  assert.deepEqual([fs.readFileSync(path.join(out, 'file.json'), 'utf8'), fs.lstatSync(path.join(dir, 'build', 'reports.json')).isFile()], ['mine\n', true]);
  // a link on the way (a folder that is a link, out of the project or inside it): refused, whatever is asked
  link(out, path.join(dir, '.silinx'));
  for (const run of [() => ownPath(dir, '.silinx/v/1.json'), () => readOwn(dir, '.silinx/file.json'), () => writeOwn(dir, '.silinx/new.json', 'x'),
    () => mkdirOwn(dir, '.silinx/new'), () => removeOwn(dir, '.silinx/file.json')]) await assert.rejects(run(), escapes);
  link(path.join(dir, 'src'), path.join(dir, 'build'));
  await assert.rejects(writeOwn(dir, 'build/reports.json', '{}'), escapes);
  assert.deepEqual(fs.readdirSync(out), ['file.json']);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'reports.json')), false);
});

test('#6931 the snapshots: a snapshot that is a link replaced (the file it names unchanged), .silinx a link: the copy refused', { skip }, async () => {
  const { exportProjectZip } = await import('../server/project-zip.js');
  const { listSnapshots, readSnapshot } = await import('../server/project-snapshots.js');
  await P.createProject({ name: 'Snap' });
  const dir = P.projectDir('Snap'), out = outside('snap');
  await P.writeFile('Snap', 'src/a.v', 'module a; endmodule\n');
  await exportProjectZip(P, 'Snap', 'silinx', { copy: true });
  const [s] = await listSnapshots(P, 'Snap'), file = path.join(dir, '.silinx', 'snapshots', `${s.rev}.json`);
  assert.equal((await readSnapshot(P, 'Snap', s.rev)).rev, s.rev);
  // (the same revision given again: its snapshot a link to the user's file now)
  link(path.join(out, 'file.json'), file);
  assert.equal(await readSnapshot(P, 'Snap', s.rev), null);
  await exportProjectZip(P, 'Snap', 'silinx', { copy: true });
  assert.equal(fs.readFileSync(path.join(out, 'file.json'), 'utf8'), 'mine\n');
  assert.ok(fs.lstatSync(file).isFile());
  assert.equal((await readSnapshot(P, 'Snap', s.rev)).rev, s.rev);
  // .silinx itself a link out of the project: nothing written there, the copy refused
  link(out, path.join(dir, '.silinx'));
  await assert.rejects(exportProjectZip(P, 'Snap', 'silinx', { copy: true }), escapes);
  assert.deepEqual(await listSnapshots(P, 'Snap'), []);
  assert.deepEqual(fs.readdirSync(out), ['file.json']);
});

test('#6931 the reports: build/reports.json a link (out of the project) is no report; a node\'s too', { skip }, async () => {
  const { projectReports } = await import('../server/impl-routes.js');
  await P.createProject({ name: 'Rep', template: 'blinky-fpga' });
  const out = outside('rep', '{"available":true,"secret":1}');
  link(path.join(out, 'file.json'), path.join(P.projectDir('Rep'), 'build', 'reports.json'));
  assert.equal((await projectReports('Rep')).secret, undefined);
  assert.equal((await app.call('GET', '/projects/Rep/reports')).body.secret, undefined);
  // (a link on the way: build itself)
  link(out, path.join(P.projectDir('Rep'), 'build'));
  fs.copyFileSync(path.join(out, 'file.json'), path.join(out, 'reports.json'));
  assert.equal((await projectReports('Rep')).secret, undefined);
  // a System's FPGA node's (build/nodes/<id>/build/reports.json)
  await P.createProject({ name: 'Sys', template: 'uart-zynq' });
  link(path.join(out, 'file.json'), path.join(P.projectDir('Sys'), 'build', 'nodes', 'zybo', 'build', 'reports.json'));
  assert.deepEqual(await projectReports('Sys', { node: 'zybo' }), { available: false, node: 'zybo', module: 'leds', dir: 'build/nodes/zybo/build' });
});

test('#6931 the FPGA view\'s cache: build/fpga-view.json a link replaced, the file it named unchanged', { skip }, async () => {
  const FIX = path.join(HERE, '..', 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga');
  await P.createProject({ name: 'Fv' });
  await P.updateProject('Fv', pj => ({ ...pj, top: 'top' }));
  const build = path.join(P.projectDir('Fv'), 'build'), out = outside('fv');
  fs.mkdirSync(build, { recursive: true });
  for (const f of ['top.xdl', 'device.xdlrc']) fs.copyFileSync(path.join(FIX, f), path.join(build, f));
  fs.writeFileSync(path.join(build, 'top.ncd'), 'NCD');
  const at = (f, t) => fs.utimesSync(path.join(build, f), t, t);
  at('top.ncd', new Date(2026, 0, 1)); at('top.xdl', new Date(2026, 0, 2));
  link(path.join(out, 'file.json'), path.join(build, 'fpga-view.json'));
  const r = await app.call('GET', '/projects/Fv/fpga-view');
  assert.deepEqual([r.status, r.body.design?.name], [200, 'top']);
  assert.equal(fs.readFileSync(path.join(out, 'file.json'), 'utf8'), 'mine\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(build, 'fpga-view.json'), 'utf8')).model.design.name, 'top');
});

test('#6931 the versions and the last merge\'s backup: .silinx a link out of the project, nothing written nor read there', { skip }, async () => {
  const { saveVersion } = await import('../server/versions.js');
  const { mergeStorage } = await import('../server/merge-projects.js');
  await P.createProject({ name: 'Ver' });
  const out = outside('ver');
  link(out, path.join(P.projectDir('Ver'), '.silinx'));
  await assert.rejects(saveVersion(P, 'Ver', { reason: 'save' }), escapes);
  const backup = mergeStorage(P).backup;
  await assert.rejects(backup.set('Ver', { a: 1 }), escapes);
  fs.mkdirSync(path.join(out, 'merges'));
  fs.writeFileSync(path.join(out, 'merges', 'last.json'), '{"a":2}');
  assert.equal(await backup.get('Ver'), null);
  await assert.rejects(backup.set('Ver', null), escapes);
  assert.deepEqual([fs.readdirSync(out).sort(), fs.readFileSync(path.join(out, 'merges', 'last.json'), 'utf8')], [['file.json', 'merges'], '{"a":2}']);
});

test('#6931 Synchronize with ISE: a .xise that is a link to a hidden file or to silinx.json refused, nothing written', { skip }, async () => {
  await P.createProject({ name: 'Xs' });
  const dir = P.projectDir('Xs'), xise = path.join(dir, 'Xs.xise');
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[core]\n');
  link('.git/config', xise);
  let r = await app.call('POST', '/projects/Xs/sync-xise', { direction: 'export' });
  assert.deepEqual([r.status, r.body.error], [400, '\'Xs.xise\': not written: hidden file or folder (\'.git\')']);
  r = await app.call('POST', '/projects/Xs/sync-xise', { direction: 'import' });
  assert.deepEqual([r.status, r.body.error], [400, '\'Xs.xise\': not read: hidden file or folder (\'.git\')']);
  assert.equal(fs.readFileSync(path.join(dir, '.git', 'config'), 'utf8'), '[core]\n');
  const pj = fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8');
  link('silinx.json', xise);
  r = await app.call('POST', '/projects/Xs/sync-xise', { direction: 'export' });
  assert.deepEqual([r.status, r.body.error], [400, 'Xs.xise: not written: it is the project\'s silinx.json']);
  assert.equal(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'), pj);
  // an ordinary one: written, read back
  fs.rmSync(xise);
  r = await app.call('POST', '/projects/Xs/sync-xise', { direction: 'export' });
  assert.deepEqual([r.status, r.body.direction, fs.lstatSync(xise).isFile()], [200, 'export', true]);
  r = await app.call('POST', '/projects/Xs/sync-xise', { direction: 'import' });
  assert.deepEqual([r.status, r.body.direction, r.body.skipped], [200, 'import', []]);
});

test('#6931 grading: an exercise in a hidden folder is not read', async () => {
  await P.createProject({ name: 'Gr' });
  fs.mkdirSync(path.join(P.projectDir('Gr'), '.hidden'));
  fs.writeFileSync(path.join(P.projectDir('Gr'), '.hidden', 'a.exercise.json'), '{}');
  const r = await app.call('POST', '/projects/Gr/grade/synthesis', { exercise: '.hidden/a.exercise.json', test: 't' });
  assert.deepEqual([r.status, r.body.error], [400, '\'.hidden/a.exercise.json\': not read: hidden file or folder (\'.hidden\')']);
});

test('#6948 the bench migration\'s record: .silinx/bench-migrated.json a link replaced (the file it named unchanged), one to read not followed', { skip }, async () => {
  const { migrateOnOpen, migratedFrom } = await import('../server/bench-migrate.js');
  const { asSystemProject } = await import('../core/project-start.js');
  await P.createProject({ name: 'Mig' });
  // (a System of before, its description of format 5: what it is said there, #7925)
  const pj0 = JSON.parse(fs.readFileSync(path.join(P.projectDir('Mig'), 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(P.projectDir('Mig'), 'silinx.json'), JSON.stringify({ ...asSystemProject(pj0), profile: 'system', version: 5 }, null, 2));
  fs.rmSync(path.join(P.projectDir('Mig'), 'bench.circ.json'), { force: true });   // (its System its document, no bench yet)
  await P.writeFile('Mig', 'a.sys.json', JSON.stringify({ format: 'silinx-system', version: 2, name: 'a', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] }], links: [] }));
  const dir = P.projectDir('Mig'), rec = path.join(dir, '.silinx', 'bench-migrated.json'), out = outside('mig');
  link(path.join(out, 'file.json'), rec);
  assert.deepEqual(await migrateOnOpen(P, 'Mig'), { migrated: ['bench.circ.json'], removed: ['a.sys.json'], refused: null });
  assert.equal(fs.readFileSync(path.join(out, 'file.json'), 'utf8'), 'mine\n');
  assert.ok(fs.lstatSync(rec).isFile());
  assert.deepEqual(await migratedFrom(P, 'Mig'), ['a.sys.json']);
  // the record a link to a file outside the project that names a document: not read
  fs.writeFileSync(path.join(out, 'file.json'), '{"from":["x.sys.json"]}');
  link(path.join(out, 'file.json'), rec);
  assert.deepEqual(await migratedFrom(P, 'Mig'), []);
  // .silinx itself a link out of the project: nothing read there
  link(out, path.join(dir, '.silinx'));
  fs.copyFileSync(path.join(out, 'file.json'), path.join(out, 'bench-migrated.json'));
  assert.deepEqual(await migratedFrom(P, 'Mig'), []);
});
