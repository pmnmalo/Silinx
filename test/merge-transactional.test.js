// Merge Contribution and Undo Merge transactional (#4757, core/merge-apply.js on server/merge-projects.js): a merge
// that stops halfway keeps the project as it was before it (another merge refused until Undo Merge puts it back); an
// undo that stops halfway is done again until it ends; both hold the project's lock (another write waits for them);
// a binary file of the project is never merged, nor written back decoded as text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-merge-tx-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { exportProjectZip, importProjectEntries } = await import('../server/project-zip.js');
const { mergeStorage } = await import('../server/merge-projects.js');
const { applyMerge, undoMerge } = await import('../core/merge-apply.js');
const { mergeRecord, unfinishedUndo, undoMergeLines } = await import('../core/merge-undo.js');
const { contributionOf } = await import('../core/project-merge.js');
const { gateZip } = await import('../core/import-gate.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const S = mergeStorage(P);
const file = (name, rel) => fs.readFileSync(path.join(P.projectDir(name), rel), 'utf8');
const put = (name, rel, text) => fs.writeFileSync(path.join(P.projectDir(name), rel), text);
const contribution = async (zip) => contributionOf(await gateZip(zip, NODE_CODEC));
const tree = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, fs.readFileSync(path.join(P.projectDir(name), f)).toString('base64')])));
const BIN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80, 0xc3]);   // (no UTF-8 text)

// a teacher's project (gates, with a binary file), a student's copy changing two files, given back
async function setup(teacher) {
  await P.createProject({ name: teacher, template: 'gates-fpga' });
  fs.mkdirSync(path.join(P.projectDir(teacher), 'doc'), { recursive: true });
  fs.writeFileSync(path.join(P.projectDir(teacher), 'doc', 'logo.png'), BIN);
  const copy = (await exportProjectZip(P, teacher, 'silinx', { copy: true })).zip;
  const student = `${teacher}Copy`;
  await importProjectEntries(P, student, await gateZip(copy, NODE_CODEC), (m) => new Error(m));
  // (two text files no drawing makes: the test bench, the constraints)
  const srcs = ['basys2/sim/tb_gates.vhd', 'basys2/constraints/gates.ucf'];
  for (const f of srcs) put(student, f, `${file(student, f)}${f.endsWith('.ucf') ? '#' : '--'} the student's\n`);
  return { back: (await exportProjectZip(P, student, 'silinx', { copy: true })).zip, srcs };
}
// the storage, its writes failing at the n-th (once)
const failingAt = (n) => { let k = 0; return { ...S, write: (name, rel, text) => (++k === n ? Promise.reject(Object.assign(new Error('EIO: i/o error, write'), { code: 'EIO' })) : S.write(name, rel, text)) }; };

test('#4757 a merge that stops halfway: the project as it was kept; another merge refused until Undo Merge puts it back', async () => {
  const { back, srcs } = await setup('Half');
  const was = await tree('Half');
  await assert.rejects(applyMerge(failingAt(2), 'Half', await contribution(back)), /EIO/);
  assert.notDeepEqual(await tree('Half'), was, 'its first file written');
  // the merge done again: refused, the backup kept as it was
  await assert.rejects(applyMerge(S, 'Half', await contribution(back)), (e) => e.status === 409
    && e.message === "project 'Half': the last merge did not finish (some of its files may be written): Undo Merge puts the project back as it was before it, then merge again");
  const r = await undoMerge(S, 'Half');
  assert.ok(r.restored.length >= 1);
  assert.deepEqual(await tree('Half'), was, 'back as it was, byte for byte');
  const m = await applyMerge(S, 'Half', await contribution(back));
  assert.deepEqual(m.written.sort(), [...srcs].sort());
});

test('#4757 an undo that stops halfway: done again, it ends; the project as it was before the merge', async () => {
  const { back } = await setup('Undo');
  const was = await tree('Undo');
  const m = await applyMerge(S, 'Undo', await contribution(back));
  assert.equal(m.written.length, 2);
  await assert.rejects(undoMerge(failingAt(2), 'Undo'), /EIO/);
  const r = await undoMerge(S, 'Undo');
  assert.equal(r.restored.length, 1, 'the file the first undo did not put back');
  assert.deepEqual(await tree('Undo'), was);
  await assert.rejects(undoMerge(S, 'Undo'), (e) => e.status === 404, 'nothing left to undo');
  // an undo stopped halfway: a merge refused until it ends
  await applyMerge(S, 'Undo', await contribution(back));
  await assert.rejects(undoMerge(failingAt(1), 'Undo'), /EIO/);
  await assert.rejects(applyMerge(S, 'Undo', await contribution(back)), (e) => e.status === 409 && /the last Undo Merge did not finish: Undo Merge again, then merge$/.test(e.message));
  await undoMerge(S, 'Undo');
  assert.deepEqual(await tree('Undo'), was);
});

test('#4757 a binary file: never merged nor written back decoded as text; a merge and its undo keep it byte for byte', async () => {
  const { back } = await setup('Bin');
  const read = () => fs.readFileSync(path.join(P.projectDir('Bin'), 'doc', 'logo.png'));
  assert.equal((await S.read('Bin')).files['doc/logo.png'], undefined, 'not in what is merged');
  const m = await applyMerge(S, 'Bin', await contribution(back));
  assert.deepEqual(m.removed, []);
  assert.deepEqual(read(), BIN);
  await undoMerge(S, 'Bin');
  assert.deepEqual(read(), BIN);
});

test('#4757 a merge holds the project\'s lock: another write waits for it to end', async () => {
  const { back } = await setup('Locked');
  const order = [];
  let go;
  const paused = new Promise((r) => { go = r; });
  const slow = { ...S, write: async (name, rel, text) => { order.push(`merge ${rel}`); await paused; return S.write(name, rel, text); } };
  const merging = applyMerge(slow, 'Locked', await contribution(back));
  while (!order.length) await new Promise((r) => setTimeout(r, 5));
  const other = P.writeFile('Locked', 'basys2/src/other.vhd', '-- another tab\n').then(() => order.push('other write'));
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(order.filter((x) => x === 'other write'), [], 'waiting while the merge holds the project');
  go();
  await merging;
  await other;
  assert.equal(order.at(-1), 'other write');
  // and Undo Merge refused: the project changed since (the other write), as before
  await assert.rejects(undoMerge(S, 'Locked'), (e) => e.status === 409);
});

test('#6239 a merge that stops halfway: the project untrusted before its first write (the files it wrote never in a trusted project)', async () => {
  await P.createProject({ name: 'Early', template: 'gates-fpga' });
  fs.mkdirSync(path.join(P.projectDir('Early'), 'docs'), { recursive: true });
  put('Early', 'docs/a.txt', 'notes\n');
  const copy = (await exportProjectZip(P, 'Early', 'silinx', { copy: true })).zip;
  await importProjectEntries(P, 'EarlyCopy', await gateZip(copy, NODE_CODEC), (m) => new Error(m));
  // (the student's copy: a new file, and a file under the name of the project's docs/a.txt, a folder there)
  put('EarlyCopy', 'aaa.vhd', '-- the student\'s\n');
  fs.rmSync(path.join(P.projectDir('EarlyCopy'), 'docs', 'a.txt'));
  fs.mkdirSync(path.join(P.projectDir('EarlyCopy'), 'docs', 'a.txt'));
  put('EarlyCopy', 'docs/a.txt/b.vhd', '-- the student\'s\n');
  const back = (await exportProjectZip(P, 'EarlyCopy', 'silinx', { copy: true })).zip;
  assert.equal((await P.readProject('Early')).trusted, undefined, 'trusted before the merge');
  await assert.rejects(applyMerge(S, 'Early', await contribution(back)));
  assert.equal(file('Early', 'aaa.vhd'), '-- the student\'s\n', 'its first file written');
  const pj = await P.readProject('Early');
  assert.deepEqual([pj.trusted, pj.madeBy], [false, 'merge']);
});

const list = async (name) => (await P.readProject(name)).files.map((f) => f.path).sort();
test('#9323 a merge that stops halfway, then work: Undo Merge puts back what the merge wrote, and keeps and names what was made, changed or deleted since', async () => {
  const { back, srcs } = await setup('Worked');
  const was = await tree('Worked'), wasList = await list('Worked');
  await assert.rejects(applyMerge(failingAt(2), 'Worked', await contribution(back)), /EIO/);
  const wrote = srcs.filter((f) => Buffer.from(was[f], 'base64').toString() !== file('Worked', f));
  assert.equal(wrote.length, 1);
  const deleted = Object.keys(was).find((f) => /\.vhd$/.test(f) && !srcs.includes(f)), other = srcs.find((f) => !wrote.includes(f));
  await P.writeFile('Worked', 'basys2/src/new_work.vhd', 'days of work\n');
  await P.writeFile('Worked', other, 'my rewrite\n');
  await P.deleteFile('Worked', deleted);
  await P.updateProject('Worked', (j) => ({ ...j, description: 'written since' }));
  assert.ok((await list('Worked')).includes('basys2/src/new_work.vhd'));
  const r = await undoMerge(S, 'Worked');
  assert.deepEqual(r, { restored: wrote, removed: [], kept: ['basys2/src/new_work.vhd', other, deleted].sort() });
  const now = await tree('Worked');
  assert.equal(now[wrote[0]], was[wrote[0]], 'the merge\'s file as it was before it');
  assert.equal(file('Worked', 'basys2/src/new_work.vhd'), 'days of work\n');
  assert.equal(file('Worked', other), 'my rewrite\n');
  assert.equal(now[deleted], undefined);
  assert.deepEqual(await list('Worked'), [...wasList.filter((f) => f !== deleted), 'basys2/src/new_work.vhd'].sort());
  assert.equal((await P.readProject('Worked')).description, 'written since');
  assert.deepEqual(undoMergeLines('Worked', r), ["Undid the last merge of 'Worked': 1 file(s) put back, 0 removed.",
    `WARNING: Undo Merge: changed since the merge stopped, kept as now: ${r.kept.join(', ')}.`]);
  await assert.rejects(undoMerge(S, 'Worked'), (e) => e.status === 404, 'the undo ended');
});

test('#9323 an undo that stops halfway, then work: done again, it keeps the work', async () => {
  const { back } = await setup('UndoWorked');
  const was = await tree('UndoWorked');
  await applyMerge(S, 'UndoWorked', await contribution(back));
  await assert.rejects(undoMerge(failingAt(2), 'UndoWorked'), /EIO/);
  await P.writeFile('UndoWorked', 'basys2/src/new_work.vhd', 'days of work\n');
  const r = await undoMerge(S, 'UndoWorked');
  assert.deepEqual([r.restored.length, r.removed, r.kept], [1, [], ['basys2/src/new_work.vhd']]);
  const { 'basys2/src/new_work.vhd': mine, ...rest } = await tree('UndoWorked');
  assert.equal(Buffer.from(mine, 'base64').toString(), 'days of work\n');
  assert.deepEqual(rest, was);
});

test('#9323 unfinishedUndo: files added, renamed in case and removed by the merge, a drawing\'s HDL, a backup of before', () => {
  const files = { 'a.vhd': 'a', 'Cnt.vhd': 'c', 'old.vhd': 'o', 'd.sch.json': '{"generatedFile":"d.vhd"}', 'd.vhd': 'hdl' };
  const drawn = '{"generatedFile":"d.vhd","x":1}';
  const record = mergeRecord({ files, at: (p) => (p === 'Cnt.vhd' ? 'cnt.vhd' : p), plan: { write: { 'new.vhd': 'n', 'd.sch.json': drawn }, remove: ['old.vhd'] }, drawings: ['d.sch.json'], json: {} });
  const merged = { 'a.vhd': 'a', 'cnt.vhd': 'c', 'new.vhd': 'n', 'd.sch.json': drawn, 'd.vhd': 'hdl 2' };
  assert.deepEqual(unfinishedUndo({ files, record }, { files: merged }),
    { write: { 'Cnt.vhd': 'c', 'old.vhd': 'o', 'd.sch.json': files['d.sch.json'], 'd.vhd': 'hdl' }, remove: ['cnt.vhd', 'new.vhd'], kept: [] }, 'nothing changed since: all of it');
  // the renamed file, the added one and the drawing changed since: kept, the drawing's HDL with it
  assert.deepEqual(unfinishedUndo({ files, record }, { files: { ...merged, 'cnt.vhd': 'mine', 'new.vhd': 'mine', 'd.sch.json': '{"mine":1}' } }),
    { write: { 'old.vhd': 'o' }, remove: [], kept: ['cnt.vhd', 'd.sch.json', 'd.vhd', 'new.vhd'] });
  // a backup with no record (made by the version before): what it holds put back, a file added kept
  assert.deepEqual(unfinishedUndo({ files: { 'a.vhd': 'a' } }, { files: { 'a.vhd': 'x', 'b.vhd': 'b' } }), { write: { 'a.vhd': 'a' }, remove: [], kept: ['b.vhd'] });
});
